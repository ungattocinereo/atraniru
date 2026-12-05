// Pure helpers for the direct booking block on /apartments and the /book/<id> panel (atrani.ru).
// Ported from amalfi.day; guest-facing text in Russian. No DOM, no fetch: imported by page scripts and `node --test`.
// Calendar units are keyed by the API unit id (orange, vintage, youth, solo, central, awesome),
// not by the site apartment id: use calendarUnit() / unitIdFor() to go from one to the other.
// Data shape: GET /api/booking/calendar → units[id] = { maxGuests, nights: [{ d, b, p, m, a?, x? }] },
// `p` is the pre-discount nightly price in integer cents; `a: 1` closed on arrival, `x: 1` closed on departure.

import { DIRECT_UNITS, getDirectUnit } from '../data/direct-units.mjs'

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/
// Genitive short forms, fixed (no Intl) so tests are deterministic.
const MONTHS = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const CITY_TAX_CENTS_PER_PERSON_NIGHT = 250
// Same cap as the quote endpoint (longer stays are a 400 there).
const MAX_STAY_NIGHTS = 30

export function isIsoDate(value) {
  if (typeof value !== 'string') return false
  const m = ISO_RE.exec(value)
  if (!m) return false
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  return date.toISOString().slice(0, 10) === value
}

export function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10)
}

export function nightsBetween(from, to) {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)
  return Math.round(ms / 86400000)
}

export function cityTaxCents(guests, nights) {
  return CITY_TAX_CENTS_PER_PERSON_NIGHT * guests * nights
}

// Same rule as the server's quoteStay.
export function discounted(fullCents, discountPct) {
  return fullCents - Math.round((fullCents * discountPct) / 100)
}

const isOpen = (night) => night && night.b === 1

export function startingRateCents(nights, discountPct) {
  const prices = nights.filter(n => isOpen(n) && Number.isInteger(n.p) && n.p > 0).map(n => n.p)
  return prices.length ? discounted(Math.min(...prices), discountPct) : undefined
}

// Runs of consecutive open nights; `to` is the last open night (inclusive).
export function openWindows(nights) {
  const windows = []
  let current = null
  for (const night of nights) {
    if (!isOpen(night)) {
      current = null
      continue
    }
    if (current && addDaysIso(current.to, 1) === night.d) {
      current.to = night.d
    } else {
      current = { from: night.d, to: night.d }
      windows.push(current)
    }
  }
  return windows
}

export function unitState(unit, { from, to, guests, discountPct }) {
  if (!from || !to) {
    return {
      state: 'idle',
      fromCents: startingRateCents(unit.nights, discountPct),
      nextWindow: openWindows(unit.nights)[0],
    }
  }

  const byDate = new Map(unit.nights.map((n) => [n.d, n]))
  const count = nightsBetween(from, to)
  const stay = []
  for (let i = 0; i < count; i++) stay.push(byDate.get(addDaysIso(from, i)))

  const bookable = stay.length > 0 && stay.every((n) => isOpen(n) && typeof n.p === 'number')
  const arrival = byDate.get(from)
  const minStay = arrival && typeof arrival.m === 'number' ? arrival.m : 1
  const fullCents = bookable ? stay.reduce((sum, n) => sum + n.p, 0) : 0
  const totals = { fullCents, totalCents: discounted(fullCents, discountPct), nights: count }
  // Same refusals as the server's quoteStay: closed on arrival / closed on departure.
  const restricted = arrival?.a === 1 || byDate.get(to)?.x === 1

  if (guests > unit.maxGuests) {
    return bookable && !restricted && count >= minStay ? { state: 'guests', ...totals } : { state: 'guests' }
  }
  if (count < minStay) return { state: 'min_stay', minStay }
  if (!bookable || restricted) return { state: 'unavailable' }
  return { state: 'available', ...totals }
}

// The quote endpoint refuses stays over 30 nights; the panel says so before asking.
export function stayTooLong(from, to) {
  if (!isIsoDate(from) || !isIsoDate(to)) return false
  return nightsBetween(from, to) > MAX_STAY_NIGHTS
}

// Smallest minStay when every unit's state is min_stay; null otherwise (or when there are none).
export function minStayOnly(states) {
  const list = Object.values(states)
  if (list.length === 0 || !list.every((s) => s?.state === 'min_stay')) return null
  return Math.min(...list.map((s) => s.minStay))
}

export function selectableDates(units) {
  const dates = new Set()
  for (const unit of Object.values(units)) {
    for (const night of unit.nights) if (isOpen(night)) dates.add(night.d)
  }
  return dates
}

export function queryString({ from, to, guests } = {}) {
  const params = new URLSearchParams()
  if (from) params.set('from', from)
  if (to) params.set('to', to)
  if (guests) params.set('guests', String(guests))
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

// Site apartment id → API unit id; null for apartments without direct booking.
export function unitIdFor(apartmentId) {
  return getDirectUnit(apartmentId)?.unitId ?? null
}

// The calendar entry of a site apartment: calendarUnit(data.units, 'orange-room') → units.orange.
export function calendarUnit(units, apartmentId) {
  const unitId = unitIdFor(apartmentId)
  return unitId && units && Object.hasOwn(units, unitId) ? units[unitId] : null
}

// Calendar units re-keyed by site apartment id (only registry apartments present in the data).
export function unitsByApartment(units) {
  const out = {}
  for (const id of Object.keys(DIRECT_UNITS)) {
    const unit = calendarUnit(units, id)
    if (unit) out[id] = unit
  }
  return out
}

// `id` is the site apartment id; the site uses trailingSlash: 'never'.
export function bookUrl(id, params = {}) {
  const search = new URLSearchParams()
  if (params.from) search.set('check_in', params.from)
  if (params.to) search.set('check_out', params.to)
  if (params.guests) search.set('adults', String(params.guests))
  return `/book/${id}${search.size ? '?' + search : ''}`
}

const STATE_ORDER = { available: 0, guests: 1, min_stay: 2, unavailable: 3 }

// Stable: keeps the given order inside each state group.
export function sortByState(ids, states) {
  const rank = (id) => STATE_ORDER[states[id]] ?? 4
  return ids
    .map((id, index) => ({ id, index }))
    .sort((a, b) => rank(a.id) - rank(b.id) || a.index - b.index)
    .map(({ id }) => id)
}

// Reads ?from&to&guests (or check_in/check_out/adults); invalid values are dropped silently.
export function parseQuery(search, bounds) {
  const params = new URLSearchParams(search || '')
  const inBounds = (d) => !bounds || (d >= bounds.today && d <= bounds.horizon)
  const out = {}
  const from = params.get('from') ?? params.get('check_in')
  const to = params.get('to') ?? params.get('check_out')
  if (isIsoDate(from) && inBounds(from)) out.from = from
  if (isIsoDate(to) && inBounds(to) && (!out.from || to > out.from)) out.to = to
  const guests = params.get('guests') ?? params.get('adults')
  if (guests === '1' || guests === '2') out.guests = Number(guests)
  return out
}

// Russian number style without Intl: non-breaking space between thousands, comma for decimals.
const NBSP = ' '
function euro(cents, decimals) {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const whole = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
  const frac = decimals ? ',' + String(abs % 100).padStart(2, '0') : ''
  return `${sign}${whole}${frac}${NBSP}€`
}

// "75 €" for whole euros, "74,70 €" otherwise (non-breaking spaces).
export function formatEuro(cents) {
  return euro(cents, cents % 100 === 0 ? 0 : 2)
}

// Totals always carry two decimals: "149,40 €".
export function formatEuroTotal(cents) {
  return euro(cents, 2)
}

function dayMonth(iso) {
  const [, m, d] = iso.split('-').map(Number)
  return { day: d, month: MONTHS[m - 1] }
}

// "15 дек"
export function formatDate(iso) {
  const { day, month } = dayMonth(iso)
  return `${day} ${month}`
}

// "15 дек – 8 янв", or "20–22 дек" within one month.
export function formatRange(from, to) {
  if (from === to) return formatDate(from)
  const a = dayMonth(from)
  const b = dayMonth(to)
  if (from.slice(0, 7) === to.slice(0, 7)) return `${a.day}–${b.day} ${b.month}`
  return `${formatDate(from)} – ${formatDate(to)}`
}

// ---- /book/<id> panel: every number below is read from the server quote ----
// Quote shape: GET /api/booking/quote?unit=<unitId>&from&to&guests → { unit, checkIn, checkOut, guests, ok, nights,
// perNight: [{ date, priceCents }], subtotalCents, discountCents, totalCents, cityTaxCents,
// freeCancellationUntil, chargeDate, payNow, refundable, discountPct } or { ok: false, reason, minStay? }.

// Contact form `service` option for stays (src/pages/contacts.astro).
const CONTACT_SERVICE = 'apartments'

// Russian plural: forms = [1, 2–4, 5+], e.g. ['ночь', 'ночи', 'ночей'].
export function pluralRu(n, forms) {
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return forms[0]
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return forms[1]
  return forms[2]
}
const NIGHTS = ['ночь', 'ночи', 'ночей']
const GUESTS = ['гость', 'гостя', 'гостей']
const count = (n, forms) => `${n} ${pluralRu(n, forms)}`
// "до 1 гостя / до 2 гостей": genitive after «до».
const upTo = (n) => `до ${n} ${n % 10 === 1 && n % 100 !== 11 ? 'гостя' : 'гостей'}`

// "13 дек 2026"
export function formatDateLong(iso) {
  return `${formatDate(iso)} ${iso.slice(0, 4)}`
}

// "20–22 дек 2026" within one month, "28 ноя – 3 дек 2026" within one year, "28 дек 2026 – 3 янв 2027" across years.
export function formatStayRange(from, to) {
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8, 10))}–${formatDateLong(to)}`
  if (from.slice(0, 4) === to.slice(0, 4)) return `${formatDate(from)} – ${formatDateLong(to)}`
  return `${formatDateLong(from)} – ${formatDateLong(to)}`
}

// "20–22 дек 2026 · 2 ночи · 2 гостя"
export function stayLine(quote) {
  return [
    formatStayRange(quote.checkIn, quote.checkOut),
    count(quote.nights, NIGHTS),
    count(quote.guests, GUESTS),
  ].join(' · ')
}

// Rows of the price block: runs of consecutive nights at one price, discount, total, city tax.
export function priceLines(quote) {
  const runs = []
  for (const { priceCents } of quote.perNight) {
    const last = runs[runs.length - 1]
    if (last && last.priceCents === priceCents) last.count += 1
    else runs.push({ priceCents, count: 1 })
  }
  const derivedPct = quote.subtotalCents > 0 ? Math.round((quote.discountCents / quote.subtotalCents) * 100) : 0
  const pct = Number.isInteger(quote.discountPct) ? quote.discountPct : derivedPct
  const taxNights = quote.guests * quote.nights
  const taxRate = taxNights > 0 ? Math.round(quote.cityTaxCents / taxNights) : 0
  return {
    runs: runs.map(({ priceCents, count: n }) => ({
      label: `${formatEuro(priceCents)} × ${count(n, NIGHTS)}`,
      amount: formatEuroTotal(priceCents * n),
    })),
    discount:
      quote.discountCents > 0
        ? { label: `Скидка за прямое бронирование −${pct}%`, amount: `−${formatEuroTotal(quote.discountCents)}` }
        : null,
    total: { label: 'Итого', amount: formatEuroTotal(quote.totalCents) },
    cityTax: {
      label: `Туристический налог, оплата на месте (${formatEuroTotal(taxRate)} × ${count(quote.guests, GUESTS)} × ${count(quote.nights, NIGHTS)})`,
      amount: formatEuroTotal(quote.cityTaxCents),
    },
  }
}

// mode: 'request' (the guest sends a request; we confirm by message) or 'instant' (online payment).
export function policyText(quote, mode = 'instant') {
  if (mode === 'request') {
    const due = 'Оплата — после подтверждения.'
    if (!quote.refundable) {
      return `После того как мы подтвердим заявку, бронирование не возвращается, кроме случаев, предусмотренных законом. ${due}`
    }
    const until = `После подтверждения заявки: бесплатная отмена до ${formatDateLong(quote.freeCancellationUntil)}`
    if (quote.payNow) return `${until}. ${due}`
    return `${until}, оплата — ${formatDateLong(quote.chargeDate)}. Сейчас платить ничего не нужно.`
  }
  if (!quote.refundable) return 'Бронирование невозвратное, кроме случаев, предусмотренных законом.'
  const until = `Бесплатная отмена до ${formatDateLong(quote.freeCancellationUntil)}.`
  if (quote.payNow) return `${until} Оплата при бронировании.`
  return `${until} Сегодня вы ничего не платите: списание с карты ${formatDateLong(quote.chargeDate)}.`
}

// Guest-facing text for an ok:false quote; null when the quote is bookable.
export function quoteMessage(quote, maxGuests) {
  if (quote.ok) return null
  switch (quote.reason) {
    case 'min_stay':
      return `На эти даты минимальный срок — ${count(quote.minStay, NIGHTS)}.`
    case 'too_many_guests':
      return `Здесь можно разместить ${upTo(maxGuests)}.`
    case 'unavailable':
      return 'Эти даты заняты. Попробуйте другие.'
    case 'closed_arrival':
      return 'В этот день заезд невозможен.'
    case 'closed_departure':
      return 'В этот день выезд невозможен.'
    default:
      return 'Выберите корректные даты.'
  }
}

// "Request to book" → the contact form, prefilled. contacts.astro reads `service` and `apartment`
// (the latter starts the message, max 80 chars); `message` carries the full stay for later use.
export function requestUrl(apartmentName, quote) {
  const range = formatStayRange(quote.checkIn, quote.checkOut)
  const params = new URLSearchParams()
  params.set('service', CONTACT_SERVICE)
  params.set('apartment', `${apartmentName}, ${range}`)
  params.set(
    'message',
    `Заявка на прямое бронирование: ${apartmentName}, ${range}, ${count(quote.nights, NIGHTS)}, ${count(quote.guests, GUESTS)}. ` +
      `Итого ${formatEuroTotal(quote.totalCents)} + ${formatEuroTotal(quote.cityTaxCents)} туристический налог на месте.`,
  )
  return `/contacts?${params.toString()}#contact-form`
}

// Screen-reader summary of a bookable quote: "Итого 149,40 € за 2 ночи."
export function quoteSummary(quote) {
  return `Итого ${formatEuroTotal(quote.totalCents)} за ${count(quote.nights, NIGHTS)}.`
}

// Guests from the query string, kept within 1..maxGuests; undefined stays undefined.
export function clampGuests(guests, maxGuests) {
  if (guests === undefined) return undefined
  return Math.min(Math.max(1, guests), maxGuests)
}
