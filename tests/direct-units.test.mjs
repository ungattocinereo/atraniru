import test from 'node:test'
import assert from 'node:assert/strict'
import {
  DIRECT_UNITS,
  DIRECT_APARTMENT_IDS,
  getDirectUnit,
  apartmentIdForUnit,
  checkoutUrl,
  HOSTEX_CHECKOUT_LANG,
} from '../src/data/direct-units.mjs'
import { apartments } from '../src/data/apartments.mjs'

test('registry id list matches registry keys', () => {
  assert.deepEqual(new Set(DIRECT_APARTMENT_IDS), new Set(Object.keys(DIRECT_UNITS)))
})

test('every direct apartment exists in apartments.mjs', () => {
  const ids = new Set(apartments.map((a) => a.id))
  for (const id of DIRECT_APARTMENT_IDS) assert.ok(ids.has(id), id)
})

test('six direct units mapped to API ids', () => {
  assert.deepEqual(
    DIRECT_APARTMENT_IDS.map((id) => DIRECT_UNITS[id].unitId),
    ['orange', 'vintage', 'youth', 'solo', 'central', 'awesome'],
  )
  assert.equal(getDirectUnit('central-room').widgetListingId, 124656)
  assert.equal(getDirectUnit('casa-carina'), null)
  assert.equal(getDirectUnit('__proto__'), null)
  assert.equal(apartmentIdForUnit('youth'), 'bunkbed-room')
  assert.equal(apartmentIdForUnit('nope'), null)
})

test('guest limits and minimum nights', () => {
  assert.equal(DIRECT_UNITS['solo-room'].maxGuests, 1)
  for (const id of ['orange-room', 'vintage-room', 'bunkbed-room', 'central-room', 'awesome-view']) {
    assert.equal(DIRECT_UNITS[id].maxGuests, 2)
  }
  assert.equal(DIRECT_UNITS['awesome-view'].minNights, 3)
  assert.equal(DIRECT_UNITS['awesome-view'].directRatePlanId, 17526)
})

test('checkoutUrl reproduces the amalfi.day Hostex checkout URL', () => {
  const href = checkoutUrl({
    apartmentId: 'orange-room', checkIn: '2026-12-20', checkOut: '2026-12-22', guests: 2,
    origin: 'https://atrani.ru/book/orange-room?check_in=2026-12-20',
  })
  // Built the same way as BookingPanel.astro on amalfi.day.
  const expected = new URL('https://w.hostexbooking.site/book/124653')
  expected.search = new URLSearchParams({
    check_in: '2026-12-20', check_out: '2026-12-22',
    listing_id: '124653', rate_plan_id: '17528',
    host_id: '105929', site_type: '1', lang: 'en',
    adults: '2', children: '0', infants: '0', pets: '0',
    origin: encodeURIComponent('https://atrani.ru/book/orange-room?check_in=2026-12-20'),
  }).toString()
  assert.equal(href, expected.href)
  assert.ok(href.includes('origin=https%253A%252F%252Fatrani.ru'))
  assert.equal(HOSTEX_CHECKOUT_LANG, 'en')
  assert.equal(checkoutUrl({ apartmentId: 'villa-ravello', checkIn: 'x', checkOut: 'y', guests: 1, origin: '' }), null)
})
