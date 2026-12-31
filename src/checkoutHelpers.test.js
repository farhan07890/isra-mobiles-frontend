import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildCheckoutLoginUrl,
  buildOrderPayload,
  calculateCheckoutTotals,
  clearCheckoutIdempotencyKey,
  fetchDeliveryQuote,
  formatPickupDateDisplay,
  formatPickupTime12h,
  getOrCreateCheckoutIdempotencyKey,
  getShopDateTimeParts,
  isCustomerAuthenticated,
  normalizeIndianMobile,
  resolveCheckoutEntryUrl,
  validateCheckoutForm,
  validateIndianPinCode,
} from './checkoutHelpers.js'

test('normalizeIndianMobile validates and normalizes Indian mobile formats', () => {
  assert.deepEqual(normalizeIndianMobile('9876543210'), {
    valid: true,
    value: '9876543210',
    error: '',
  })
  assert.equal(normalizeIndianMobile('+91 98765-43210').value, '9876543210')
  assert.equal(normalizeIndianMobile('09876543210').value, '9876543210')

  assert.equal(normalizeIndianMobile('1234567890').valid, false)
  assert.equal(normalizeIndianMobile('5987654321').valid, false)
  assert.equal(normalizeIndianMobile('98765').valid, false)
})

test('validateIndianPinCode accepts 6-digit Indian PIN codes and rejects invalid ones', () => {
  assert.equal(validateIndianPinCode('411001').valid, true)
  assert.equal(validateIndianPinCode('011001').valid, false)
  assert.equal(validateIndianPinCode('4110').valid, false)
})

test('validateCheckoutForm enforces required fields per fulfilment option including pickup calendar, clock, and note', () => {
  const missingSchedule = validateCheckoutForm(
    {
      customer_name: 'Amina Khan',
      customer_mobile: '+91 9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'razorpay',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(missingSchedule.valid, false)
  assert.ok(missingSchedule.errors.pickup_date)
  assert.ok(missingSchedule.errors.pickup_time)

  const pastDateResult = validateCheckoutForm(
    {
      customer_name: 'Amina Khan',
      customer_mobile: '+91 9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'razorpay',
      pickup_date: '2026-12-25',
      pickup_time: '14:30',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(pastDateResult.valid, false)
  assert.ok(pastDateResult.errors.pickup_date)

  const pickupResult = validateCheckoutForm(
    {
      customer_name: 'Amina Khan',
      customer_mobile: '+91 9876543210',
      customer_email: '',
      fulfilment_method: 'store_pickup',
      payment_method: 'upi_qr',
      pickup_date: '2026-12-27',
      pickup_time: '15:30',
      pickup_note: '  Friend will collect after work  ',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(pickupResult.valid, true)
  assert.equal(pickupResult.sanitized.payment_method, 'upi_qr')
  assert.equal(pickupResult.sanitized.customer_mobile, '9876543210')
  assert.equal(pickupResult.sanitized.building_details, '')
  assert.equal(pickupResult.sanitized.pickup_date, '2026-12-27')
  assert.equal(pickupResult.sanitized.pickup_time, '15:30')
  assert.equal(pickupResult.sanitized.pickup_note, 'Friend will collect after work')
  assert.equal(formatPickupTime12h('15:30'), '03:30 PM')
  assert.ok(formatPickupDateDisplay('2026-12-27').includes('2026'))

  const podRejected = validateCheckoutForm(
    {
      customer_name: 'Amina Khan',
      customer_mobile: '9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'pay_on_delivery',
      pickup_date: '2026-12-27',
      pickup_time: '15:30',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(podRejected.valid, false)
  assert.ok(podRejected.errors.payment_method)

  const badDelivery = validateCheckoutForm({
    customer_name: 'Amina Khan',
    customer_mobile: '9876543210',
    fulfilment_method: 'home_delivery',
    payment_method: 'razorpay',
    pin_code: '012345',
  })
  assert.equal(badDelivery.valid, false)
  assert.ok(badDelivery.errors.building_details)
  assert.ok(badDelivery.errors.street_locality)
  assert.ok(badDelivery.errors.area)
  assert.ok(badDelivery.errors.city)
  assert.ok(badDelivery.errors.state)
  assert.ok(badDelivery.errors.pin_code)

  const unserviceablePinDelivery = validateCheckoutForm(
    {
      customer_name: 'Amina Khan',
      customer_mobile: '9876543210',
      fulfilment_method: 'home_delivery',
      payment_method: 'razorpay',
      building_details: 'Flat 10',
      street_locality: 'MG Road',
      area: 'Camp',
      city: 'Pune',
      state: 'Maharashtra',
      pin_code: '411001',
    },
    {
      deliveryQuote: {
        serviceable: false,
        message: 'Home delivery is not currently available for PIN code 411001.',
      },
    }
  )
  assert.equal(unserviceablePinDelivery.valid, false)
  assert.match(unserviceablePinDelivery.errors.pin_code, /411001/)

  const goodDelivery = validateCheckoutForm({
    customer_name: 'Amina Khan',
    customer_mobile: '9876543210',
    customer_email: 'amina@example.com',
    fulfilment_method: 'home_delivery',
    payment_method: 'razorpay',
    building_details: 'Flat 10',
    street_locality: 'MG Road',
    area: 'Camp',
    city: 'Pune',
    state: 'Maharashtra',
    pin_code: '411001',
    delivery_instructions: 'Ring bell',
    pickup_date: '2026-12-27',
    pickup_time: '15:30',
    pickup_note: 'Should clear for delivery',
  })
  assert.equal(goodDelivery.valid, true)
  assert.equal(goodDelivery.sanitized.pin_code, '411001')
  assert.equal(goodDelivery.sanitized.pickup_date, null)
  assert.equal(goodDelivery.sanitized.pickup_time, null)
  assert.equal(goodDelivery.sanitized.pickup_note, '')
})

test('calculateCheckoutTotals handles PIN-zone delivery quotes, free delivery threshold, unserviceable PINs, and store pickup', async () => {
  const items = [{ unitPrice: 25000, quantity: 2 }]

  const unconfigured = calculateCheckoutTotals(items, 'home_delivery', {
    delivery_charge: null,
    delivery_charge_configured: false,
    delivery_zones_configured: false,
  })
  assert.equal(unconfigured.subtotal, 50000)
  assert.equal(unconfigured.deliveryCharge, null)
  assert.equal(unconfigured.deliveryLabel, 'Not yet configured')
  assert.equal(unconfigured.total, 50000)

  const awaitPin = calculateCheckoutTotals(items, 'home_delivery', {
    delivery_zones_configured: true,
  })
  assert.equal(awaitPin.deliveryCharge, null)
  assert.equal(awaitPin.deliveryLabel, 'Enter 6-digit PIN')

  const quoted = calculateCheckoutTotals(
    items,
    'home_delivery',
    { delivery_zones_configured: true },
    {
      serviceable: true,
      zone_name: 'Outer Bengaluru',
      delivery_charge: '149.00',
      free_delivery_applied: false,
      estimated_delivery_text: 'Next business day',
    }
  )
  assert.equal(quoted.deliveryCharge, 149)
  assert.equal(quoted.total, 50149)
  assert.equal(quoted.zoneName, 'Outer Bengaluru')

  const freeZone = calculateCheckoutTotals(
    items,
    'home_delivery',
    { delivery_zones_configured: true },
    {
      serviceable: true,
      zone_name: 'Local Zone',
      delivery_charge: '0.00',
      free_delivery_applied: true,
    }
  )
  assert.equal(freeZone.deliveryCharge, 0)
  assert.equal(freeZone.deliveryLabel, '₹0 (Free Delivery)')
  assert.equal(freeZone.total, 50000)

  const unserviceable = calculateCheckoutTotals(
    items,
    'home_delivery',
    { delivery_zones_configured: true },
    { serviceable: false, code: 'pin_not_serviceable' }
  )
  assert.equal(unserviceable.deliveryCharge, null)
  assert.equal(unserviceable.deliveryServiceable, false)
  assert.equal(unserviceable.deliveryLabel, 'Not serviceable')

  const unconfiguredQuote = calculateCheckoutTotals(
    items,
    'home_delivery',
    { delivery_zones_configured: false },
    { serviceable: false, code: 'delivery_zones_not_configured' }
  )
  assert.equal(unconfiguredQuote.deliveryLabel, 'Not yet configured')

  const pickup = calculateCheckoutTotals(items, 'store_pickup', {
    delivery_charge: '150.00',
    delivery_charge_configured: true,
  })
  assert.equal(pickup.deliveryCharge, 0)
  assert.equal(pickup.total, 50000)

  let requestedUrl = ''
  const quoteRes = await fetchDeliveryQuote('560001', 50000, 'home_delivery', {
    apiBase: '/api/orders',
    fetchImpl: async (url) => {
      requestedUrl = url
      return {
        ok: true,
        status: 200,
        async json() {
          return { serviceable: true, zone_name: 'Local', delivery_charge: '49.00' }
        },
      }
    },
  })
  assert.equal(quoteRes.ok, true)
  assert.match(requestedUrl, /pin_code=560001/)
  assert.match(requestedUrl, /subtotal=50000\.00/)
})

test('buildOrderPayload sends only product_id, variant_id, and quantity without trusting client prices', () => {
  const payload = buildOrderPayload(
    { customer_name: 'Test', customer_mobile: '9876543210', fulfilment_method: 'store_pickup' },
    [{ productId: 1, variantId: 10, unitPrice: 25000, quantity: 2 }]
  )
  assert.deepEqual(payload.items, [{ product_id: 1, variant_id: 10, quantity: 2 }])

  const onlineValidated = validateCheckoutForm(
    {
      customer_name: 'Amina',
      customer_mobile: '9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'razorpay',
      pickup_date: '2026-12-27',
      pickup_time: '15:30',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(onlineValidated.valid, true)
  assert.equal(onlineValidated.sanitized.payment_method, 'razorpay')

  const upiQrValidated = validateCheckoutForm(
    {
      customer_name: 'Amina',
      customer_mobile: '9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'upi_qr',
      pickup_date: '2026-12-27',
      pickup_time: '15:30',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(upiQrValidated.valid, true)
  assert.equal(upiQrValidated.sanitized.payment_method, 'upi_qr')
})

test('mandatory checkout authentication helpers route unauthenticated and inactive users to login', () => {
  assert.equal(isCustomerAuthenticated(null), false)
  assert.equal(isCustomerAuthenticated(undefined), false)
  assert.equal(isCustomerAuthenticated({}), false)
  assert.equal(
    isCustomerAuthenticated({ email: 'inactive@gmail.com', is_active: false }),
    false
  )
  assert.equal(
    isCustomerAuthenticated({ email: 'active@gmail.com', is_active: true }),
    true
  )
  assert.equal(
    isCustomerAuthenticated({ mobile_number: '9876543210' }),
    true
  )

  assert.equal(buildCheckoutLoginUrl(), '/login/?next=%2Fcheckout%2F')
  assert.equal(resolveCheckoutEntryUrl(null), '/login/?next=%2Fcheckout%2F')
  assert.equal(
    resolveCheckoutEntryUrl({ email: 'inactive@gmail.com', is_active: false }),
    '/login/?next=%2Fcheckout%2F'
  )
  assert.equal(
    resolveCheckoutEntryUrl({ email: 'buyer@gmail.com', is_active: true }),
    '/checkout/'
  )
})

test('Asia/Kolkata pickup schedule validation rejects UTC-yesterday and same-day past times cleanly', () => {
  // 2026-12-31 18:45 UTC === 2027-01-01 00:15 IST (already next day in Asia/Kolkata!)
  const utcBoundaryDate = new Date('2026-12-31T18:45:00Z')
  const shopParts = getShopDateTimeParts(utcBoundaryDate)
  assert.equal(shopParts.isoDate, '2027-01-01')
  assert.equal(shopParts.timeHm, '00:15')

  // Date that is yesterday in IST must fail
  const yesterdayInIst = validateCheckoutForm(
    {
      customer_name: 'Amina',
      customer_mobile: '9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'razorpay',
      pickup_date: '2026-12-31',
      pickup_time: '23:30',
    },
    { now: utcBoundaryDate }
  )
  assert.equal(yesterdayInIst.valid, false)
  assert.ok(yesterdayInIst.errors.pickup_date)

  // Today in IST with a time that has already passed (00:10 or exact minute 00:15) must fail
  for (const pastHm of ['00:10', '00:15']) {
    const pastTimeToday = validateCheckoutForm(
      {
        customer_name: 'Amina',
        customer_mobile: '9876543210',
        fulfilment_method: 'store_pickup',
        payment_method: 'razorpay',
        pickup_date: '2027-01-01',
        pickup_time: pastHm,
      },
      { now: utcBoundaryDate }
    )
    assert.equal(pastTimeToday.valid, false)
    assert.ok(pastTimeToday.errors.pickup_time)
  }

  // Upcoming time today in IST succeeds
  const laterToday = validateCheckoutForm(
    {
      customer_name: 'Amina',
      customer_mobile: '9876543210',
      fulfilment_method: 'store_pickup',
      payment_method: 'razorpay',
      pickup_date: '2027-01-01',
      pickup_time: '11:30',
    },
    { now: utcBoundaryDate }
  )
  assert.equal(laterToday.valid, true)
  assert.equal(laterToday.sanitized.pickup_date, '2027-01-01')
  assert.equal(laterToday.sanitized.pickup_time, '11:30')

  // Home delivery ignores pickup dates/times completely
  const delivery = validateCheckoutForm(
    {
      customer_name: 'Amina',
      customer_mobile: '9876543210',
      fulfilment_method: 'home_delivery',
      payment_method: 'upi_qr',
      building_details: 'Flat 202',
      street_locality: 'MG Road',
      area: 'Camp',
      city: 'Pune',
      state: 'Maharashtra',
      pin_code: '411001',
      pickup_date: '2020-01-01',
      pickup_time: '00:01',
    },
    { now: utcBoundaryDate }
  )
  assert.equal(delivery.valid, true)
  assert.equal(delivery.sanitized.pickup_date, null)
  assert.equal(delivery.sanitized.pickup_time, null)
})

test('idempotency key persists across retries, rotates on changes/confirmations, and buildOrderPayload appends non-authoritative expectations when requested', () => {
  const storageMap = new Map()
  const prevStorage = globalThis.sessionStorage
  globalThis.sessionStorage = {
    getItem(k) {
      return storageMap.has(k) ? storageMap.get(k) : null
    },
    setItem(k, v) {
      storageMap.set(k, String(v))
    },
    removeItem(k) {
      storageMap.delete(k)
    },
  }

  try {
    clearCheckoutIdempotencyKey()
    const form = {
      customer_name: 'Amina',
      customer_mobile: '9876543210',
      customer_email: 'amina@gmail.com',
      fulfilment_method: 'store_pickup',
      payment_method: 'razorpay',
      pickup_date: '2027-01-02',
      pickup_time: '15:00',
      pickup_note: '',
    }
    const items = [{ productId: 5, variantId: 55, unitPrice: 12000, quantity: 2 }]

    const payload = buildOrderPayload(form, items, {
      includeExpectedPrices: true,
      expectedTotal: 24000,
    })
    assert.equal(payload.expected_total, '24000.00')
    assert.equal(payload.items[0].expected_unit_price, '12000.00')

    // Retry of exact same logical attempt returns identical key
    const k1 = getOrCreateCheckoutIdempotencyKey(payload)
    const k2 = getOrCreateCheckoutIdempotencyKey(payload)
    assert.ok(k1.startsWith('chk-'))
    assert.equal(k1, k2)

    // Confirmed price update or changed quantity rotates cleanly to a fresh key
    const updatedPayload = buildOrderPayload(
      form,
      [{ productId: 5, variantId: 55, unitPrice: 13500, quantity: 2 }],
      { includeExpectedPrices: true, expectedTotal: 27000 }
    )
    const k3 = getOrCreateCheckoutIdempotencyKey(updatedPayload)
    assert.notEqual(k3, k1)

    // Clearing after confirmed order mints a new key even for an identical repeat order
    clearCheckoutIdempotencyKey()
    const k4 = getOrCreateCheckoutIdempotencyKey(updatedPayload)
    assert.notEqual(k4, k3)
  } finally {
    globalThis.sessionStorage = prevStorage
  }
})
