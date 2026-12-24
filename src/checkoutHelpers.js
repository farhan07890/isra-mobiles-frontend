import { getCartSubtotal } from './cart.js'
import { formatPrice, parsePrice } from './productVariants.js'

export const ORDER_CONFIRMATION_STORAGE_KEY = 'isra_mobiles_confirmed_order'

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/
const INDIAN_PIN_REGEX = /^[1-9]\d{5}$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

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

export function validateCheckoutForm(rawData) {
  const data = rawData || {}
  const errors = {}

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
  }

  const paymentMethod =
    data.payment_method === 'razorpay' ? 'razorpay' : 'pay_on_delivery'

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
  if (typeof globalThis.sessionStorage === 'undefined' || !order) {
    return false
  }
  try {
    globalThis.sessionStorage.setItem(
      ORDER_CONFIRMATION_STORAGE_KEY,
      JSON.stringify(order)
    )
    return true
  } catch {
    return false
  }
}

export function loadConfirmedOrder(expectedOrderNumber = '') {
  if (typeof globalThis.sessionStorage === 'undefined') {
    return null
  }
  try {
    const raw = globalThis.sessionStorage.getItem(ORDER_CONFIRMATION_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object' || !parsed.order_number) {
      return null
    }
    if (
      expectedOrderNumber &&
      parsed.order_number !== expectedOrderNumber
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}
