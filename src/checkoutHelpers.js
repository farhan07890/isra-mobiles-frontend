import { getCartSubtotal } from './cart.js'
import { formatPrice, parsePrice } from './productVariants.js'

export const ORDER_CONFIRMATION_STORAGE_KEY = 'isra_mobiles_confirmed_order'

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/
const INDIAN_PIN_REGEX = /^[1-9]\d{5}$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/

export function getTodayLocalIsoDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatPickupDateDisplay(isoDate) {
  if (!isoDate || !ISO_DATE_REGEX.test(String(isoDate).trim())) {
    return ''
  }
  const [y, m, d] = String(isoDate).trim().split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  if (Number.isNaN(dt.getTime())) return String(isoDate)
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatPickupTime12h(timeValue) {
  if (!timeValue || !TIME_24H_REGEX.test(String(timeValue).trim())) {
    return ''
  }
  const [hourStr, minuteStr] = String(timeValue).trim().split(':')
  const hour24 = Number.parseInt(hourStr, 10)
  const period = hour24 >= 12 ? 'PM' : 'AM'
  const hour12 = hour24 % 12 || 12
  return `${String(hour12).padStart(2, '0')}:${minuteStr} ${period}`
}

export function normalizeIndianMobile(rawValue) {
  let cleaned = String(rawValue || '')
    .trim()
    .replace(/[\s\-().]+/g, '')

  if (cleaned.startsWith('+91')) {
    cleaned = cleaned.slice(3)
  } else if (cleaned.startsWith('91') && cleaned.length === 12) {
    cleaned = cleaned.slice(2)
  } else if (cleaned.startsWith('0') && cleaned.length === 11) {
    cleaned = cleaned.slice(1)
  }

  if (!INDIAN_MOBILE_REGEX.test(cleaned)) {
    return {
      valid: false,
      value: cleaned,
      error:
        'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.',
    }
  }

  return { valid: true, value: cleaned, error: '' }
}

export function validateIndianPinCode(rawValue) {
  const cleaned = String(rawValue || '').trim()
  if (!INDIAN_PIN_REGEX.test(cleaned)) {
    return {
      valid: false,
      value: cleaned,
      error: 'Enter a valid 6-digit Indian PIN code.',
    }
  }
  return { valid: true, value: cleaned, error: '' }
}

export function validateCheckoutForm(rawData, options = {}) {
  const data = rawData || {}
  const errors = {}
  const todayIso = options.todayIso || getTodayLocalIsoDate()

  const customerName = String(data.customer_name || '').trim()
  if (!customerName) {
    errors.customer_name = 'Full name is required.'
  }

  const mobileCheck = normalizeIndianMobile(data.customer_mobile)
  if (!mobileCheck.valid) {
    errors.customer_mobile = mobileCheck.error
  }

  const customerEmail = String(data.customer_email || '').trim()
  if (customerEmail && !EMAIL_REGEX.test(customerEmail)) {
    errors.customer_email = 'Enter a valid email address or leave this blank.'
  }

  const fulfilmentMethod =
    data.fulfilment_method === 'store_pickup'
      ? 'store_pickup'
      : 'home_delivery'

  let buildingDetails = ''
  let streetLocality = ''
  let area = ''
  let city = ''
  let state = ''
  let pinCode = ''
  let deliveryInstructions = ''
  let pickupDate = null
  let pickupTime = null
  let pickupNote = ''

  if (fulfilmentMethod === 'home_delivery') {
    buildingDetails = String(data.building_details || '').trim()
    streetLocality = String(data.street_locality || '').trim()
    area = String(data.area || '').trim()
    city = String(data.city || '').trim()
    state = String(data.state || '').trim()
    deliveryInstructions = String(data.delivery_instructions || '').trim()

    if (!buildingDetails) {
      errors.building_details = 'House / building details are required.'
    }
    if (!streetLocality) {
      errors.street_locality = 'Street / locality is required.'
    }
    if (!area) {
      errors.area = 'Area is required.'
    }
    if (!city) {
      errors.city = 'City is required.'
    }
    if (!state) {
      errors.state = 'State is required.'
    }

    const pinRaw = String(data.pin_code || '').trim()
    if (!pinRaw) {
      errors.pin_code = 'PIN code is required.'
    } else {
      const pinCheck = validateIndianPinCode(pinRaw)
      if (!pinCheck.valid) {
        errors.pin_code = pinCheck.error
      } else {
        pinCode = pinCheck.value
      }
    }
  } else {
    const rawPickupDate = String(data.pickup_date || '').trim()
    if (!rawPickupDate) {
      errors.pickup_date = 'Select a pickup / store visit date.'
    } else if (!ISO_DATE_REGEX.test(rawPickupDate) || rawPickupDate < todayIso) {
      errors.pickup_date = 'Pickup date must be today or a future date.'
    } else {
      pickupDate = rawPickupDate
    }

    const rawPickupTime = String(data.pickup_time || '').trim()
    if (!rawPickupTime) {
      errors.pickup_time = 'Select a preferred pickup timing.'
    } else if (!TIME_24H_REGEX.test(rawPickupTime)) {
      errors.pickup_time = 'Enter a valid pickup timing.'
    } else {
      pickupTime = rawPickupTime.slice(0, 5)
    }

    pickupNote = String(data.pickup_note || '').trim().slice(0, 500)
  }

  const paymentMethod =
    data.payment_method === 'razorpay'
      ? 'razorpay'
      : data.payment_method === 'upi_qr'
        ? 'upi_qr'
        : 'pay_on_delivery'

  return {
    valid: Object.keys(errors).length === 0,
    errors,
    sanitized: {
      customer_name: customerName,
      customer_mobile: mobileCheck.valid ? mobileCheck.value : '',
      customer_email: customerEmail,
      fulfilment_method: fulfilmentMethod,
      payment_method: paymentMethod,
      building_details: buildingDetails,
      street_locality: streetLocality,
      area,
      city,
      state,
      pin_code: pinCode,
      delivery_instructions: deliveryInstructions,
      pickup_date: pickupDate,
      pickup_time: pickupTime,
      pickup_note: pickupNote,
    },
  }
}

export function calculateCheckoutTotals(items, fulfilmentMethod, config) {
  const subtotal = getCartSubtotal(items)

  if (fulfilmentMethod === 'store_pickup') {
    return {
      subtotal,
      deliveryCharge: 0,
      deliveryConfigured: true,
      deliveryLabel: '₹0 (Store Pickup)',
      total: subtotal,
    }
  }

  const configuredCharge = parsePrice(config?.delivery_charge)
  if (config?.delivery_charge_configured && configuredCharge !== null) {
    return {
      subtotal,
      deliveryCharge: configuredCharge,
      deliveryConfigured: true,
      deliveryLabel: formatPrice(configuredCharge),
      total: Math.round((subtotal + configuredCharge) * 100) / 100,
    }
  }

  return {
    subtotal,
    deliveryCharge: null,
    deliveryConfigured: false,
    deliveryLabel: 'Not yet configured',
    total: subtotal,
  }
}

export function buildOrderPayload(sanitizedForm, cartItems) {
  return {
    ...sanitizedForm,
    items: (Array.isArray(cartItems) ? cartItems : []).map((item) => ({
      product_id: item.productId,
      variant_id: item.variantId,
      quantity: item.quantity,
    })),
  }
}

export function saveConfirmedOrder(order) {
  if (typeof globalThis.sessionStorage === 'undefined') {
    return
  }
  try {
    globalThis.sessionStorage.setItem(
      ORDER_CONFIRMATION_STORAGE_KEY,
      JSON.stringify(order)
    )
  } catch {
    // Ignore sessionStorage errors cleanly
  }
}

export function loadConfirmedOrder(expectedOrderNumber = '') {
  if (typeof globalThis.sessionStorage === 'undefined') {
    return null
  }
  try {
    const raw = globalThis.sessionStorage.getItem(ORDER_CONFIRMATION_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return null
    if (
      expectedOrderNumber &&
      parsed.order_number &&
      parsed.order_number !== expectedOrderNumber
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}
