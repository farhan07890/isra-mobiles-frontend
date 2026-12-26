import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildOrderPayload,
  calculateCheckoutTotals,
  formatPickupDateDisplay,
  formatPickupTime12h,
  normalizeIndianMobile,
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
      pickup_date: '2026-12-27',
      pickup_time: '15:30',
      pickup_note: '  Friend will collect after work  ',
    },
    { todayIso: '2026-12-26' }
  )
  assert.equal(pickupResult.valid, true)
  assert.equal(pickupResult.sanitized.customer_mobile, '9876543210')
  assert.equal(pickupResult.sanitized.building_details, '')
  assert.equal(pickupResult.sanitized.pickup_date, '2026-12-27')
  assert.equal(pickupResult.sanitized.pickup_time, '15:30')
  assert.equal(pickupResult.sanitized.pickup_note, 'Friend will collect after work')
  assert.equal(formatPickupTime12h('15:30'), '03:30 PM')
  assert.ok(formatPickupDateDisplay('2026-12-27').includes('2026'))

  const badDelivery = validateCheckoutForm({
    customer_name: 'Amina Khan',
    customer_mobile: '9876543210',
    fulfilment_method: 'home_delivery',
    pin_code: '012345',
  })
  assert.equal(badDelivery.valid, false)
  assert.ok(badDelivery.errors.building_details)
  assert.ok(badDelivery.errors.street_locality)
  assert.ok(badDelivery.errors.area)
  assert.ok(badDelivery.errors.city)
  assert.ok(badDelivery.errors.state)
  assert.ok(badDelivery.errors.pin_code)

  const goodDelivery = validateCheckoutForm({
    customer_name: 'Amina Khan',
    customer_mobile: '9876543210',
    customer_email: 'amina@example.com',
    fulfilment_method: 'home_delivery',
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

test('calculateCheckoutTotals handles unconfigured vs configured delivery charge and store pickup', () => {
  const items = [{ unitPrice: 25000, quantity: 2 }]

  const unconfigured = calculateCheckoutTotals(items, 'home_delivery', {
    delivery_charge: null,
    delivery_charge_configured: false,
  })
  assert.equal(unconfigured.subtotal, 50000)
  assert.equal(unconfigured.deliveryCharge, null)
  assert.equal(unconfigured.deliveryLabel, 'Not yet configured')
  assert.equal(unconfigured.total, 50000)

  const configured = calculateCheckoutTotals(items, 'home_delivery', {
    delivery_charge: '150.00',
    delivery_charge_configured: true,
  })
  assert.equal(configured.deliveryCharge, 150)
  assert.equal(configured.total, 50150)

  const pickup = calculateCheckoutTotals(items, 'store_pickup', {
    delivery_charge: '150.00',
    delivery_charge_configured: true,
  })
  assert.equal(pickup.deliveryCharge, 0)
  assert.equal(pickup.total, 50000)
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
