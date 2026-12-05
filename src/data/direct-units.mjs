// Registry of apartments that accept direct bookings (via Hostex), keyed by the site apartment id
// (src/data/apartments.mjs). `unitId` is the id the shared booking API speaks
// (GET /api/booking/calendar, /api/booking/quote?unit=<unitId>), served by the amalfi.day Node service.
// Plain ESM, no secrets: numbers copied from the amalfi.day registry.
// maxGuests here rules for booking, even where apartments.mjs says otherwise.

export const DIRECT_UNITS = Object.freeze({
  'orange-room': Object.freeze({ unitId: 'orange', widgetListingId: 124653, directRatePlanId: 17528, maxGuests: 2, minNights: 2 }),
  'vintage-room': Object.freeze({ unitId: 'vintage', widgetListingId: 124652, directRatePlanId: 17528, maxGuests: 2, minNights: 2 }),
  'bunkbed-room': Object.freeze({ unitId: 'youth', widgetListingId: 124655, directRatePlanId: 17528, maxGuests: 2, minNights: 2 }),
  'solo-room': Object.freeze({ unitId: 'solo', widgetListingId: 124654, directRatePlanId: 17528, maxGuests: 1, minNights: 2 }),
  'central-room': Object.freeze({ unitId: 'central', widgetListingId: 124656, directRatePlanId: 17528, maxGuests: 2, minNights: 2 }),
  'awesome-view': Object.freeze({ unitId: 'awesome', widgetListingId: 124657, directRatePlanId: 17526, maxGuests: 2, minNights: 3 }),
})

// Display order (same as amalfi.day).
export const DIRECT_APARTMENT_IDS = Object.freeze([
  'orange-room', 'vintage-room', 'bunkbed-room', 'solo-room', 'central-room', 'awesome-view',
])

export function getDirectUnit(apartmentId) {
  if (typeof apartmentId !== 'string' || !Object.hasOwn(DIRECT_UNITS, apartmentId)) return null
  return DIRECT_UNITS[apartmentId]
}

// API unit id → site apartment id; null when unknown.
export function apartmentIdForUnit(unitId) {
  return DIRECT_APARTMENT_IDS.find((id) => DIRECT_UNITS[id].unitId === unitId) ?? null
}

// ---- Hostex checkout (booking mode 'instant') ----
export const HOSTEX_HOST_ID = '105929'
export const HOSTEX_CHECKOUT_BASE = 'https://w.hostexbooking.site/book/'
// Hostex widget language: 'en' as on amalfi.day. TODO confirm whether the widget offers Russian.
export const HOSTEX_CHECKOUT_LANG = 'en'

// Same URL as amalfi.day's BookingPanel; `origin` is encoded twice there too (encodeURIComponent, then URLSearchParams).
export function checkoutUrl({ apartmentId, checkIn, checkOut, guests, origin }) {
  const unit = getDirectUnit(apartmentId)
  if (!unit) return null
  const listing = String(unit.widgetListingId)
  const url = new URL(`${HOSTEX_CHECKOUT_BASE}${listing}`)
  url.search = new URLSearchParams({
    check_in: checkIn, check_out: checkOut,
    listing_id: listing, rate_plan_id: String(unit.directRatePlanId),
    host_id: HOSTEX_HOST_ID, site_type: '1', lang: HOSTEX_CHECKOUT_LANG,
    adults: String(guests), children: '0', infants: '0', pets: '0',
    origin: encodeURIComponent(origin),
  }).toString()
  return url.href
}
