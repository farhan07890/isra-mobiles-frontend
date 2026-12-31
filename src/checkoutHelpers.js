import { getCartSubtotal } from './cart.js'
import { formatPrice, parsePrice } from './productVariants.js'

export const ORDER_CONFIRMATION_STORAGE_KEY = 'isra_mobiles_confirmed_order'
export const CHECKOUT_IDEMPOTENCY_STORAGE_KEY = 'isra_mobiles_checkout_idempotency'
export const STORE_TIMEZONE = 'Asia/Kolkata'

const API_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || ''

export const ORDERS_API_BASE = `${API_ORIGIN}/api/orders`

let memoryIdempotencyState = null

export function isCustomerAuthenticated(customer) {
  return Boolean(
    customer &&
      typeof customer === 'object' &&
      (customer.email || customer.mobile_number) &&
      customer.is_active !== false
  )
}

export function buildCheckoutLoginUrl() {
  return '/login/?next=%2Fcheckout%2F'
}

export function resolveCheckoutEntryUrl(customer) {
  return isCustomerAuthenticated(customer)
    ? '/checkout/'
    : buildCheckoutLoginUrl()
}

const INDIAN_MOBILE_REGEX = /^[6-9]\d{9}$/
const INDIAN_PIN_REGEX = /^[1-9]\d{5}$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/

export function getShopDateTimeParts(date = new Date()) {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: STORE_TIMEZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    const parts = {}
    formatter.formatToParts(date).forEach((part) => {
      if (part.type !== 'literal') {
        parts[part.type] = part.value
      }
    })
    const year = Number.parseInt(parts.year, 10)
    const month = Number.parseInt(parts.month, 10)
    const day = Number.parseInt(parts.day, 10)
    const hour24 = Number.parseInt(parts.hour, 10) % 24
    const minute = Number.parseInt(parts.minute, 10)
    if (
      Number.isInteger(year) &&
      Number.isInteger(month) &&
      Number.isInteger(day) &&
      Number.isInteger(hour24) &&
      Number.isInteger(minute)
    ) {
      return {
        isoDate: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        timeHm: `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
        year,
        monthIndex: month - 1,
        day,
      }
    }
  } catch {
    // Fallback to fixed +05:30 IST offset below
  }

  const istDate = new Date(date.getTime() + (5 * 60 + 30) * 60 * 1000)
  const year = istDate.getUTCFullYear()
  const monthIndex = istDate.getUTCMonth()
  const day = istDate.getUTCDate()
  const hourStr = String(istDate.getUTCHours()).padStart(2, '0')
  const minuteStr = String(istDate.getUTCMinutes()).padStart(2, '0')
  return {
    isoDate: `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    timeHm: `${hourStr}:${minuteStr}`,
    year,
    monthIndex,
    day,
  }
}

export function getTodayLocalIsoDate(date = new Date()) {
  return getShopDateTimeParts(date).isoDate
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
  const shopNow = getShopDateTimeParts(
    options.now instanceof Date ? options.now : new Date()
  )
  const todayIso = options.todayIso || shopNow.isoDate
  const currentTimeHm =
    options.currentTimeHm !== undefined
      ? options.currentTimeHm
      : options.todayIso && options.todayIso !== shopNow.isoDate
        ? null
        : shopNow.timeHm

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
        if (options.deliveryQuote && options.deliveryQuote.serviceable === false) {
          errors.pin_code =
            options.deliveryQuote.message ||
            'Home delivery is not currently available for this PIN code.'
        }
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
      const normalizedHm = rawPickupTime.slice(0, 5)
      if (
        !errors.pickup_date &&
        pickupDate === todayIso &&
        currentTimeHm &&
        normalizedHm <= currentTimeHm
      ) {
        errors.pickup_time =
          'Selected pickup timing has already passed today (IST). Please choose an upcoming time.'
      } else {
        pickupTime = normalizedHm
      }
    }

    pickupNote = String(data.pickup_note || '').trim().slice(0, 500)
  }

  let paymentMethod = ''
  if (data.payment_method === 'razorpay' || data.payment_method === 'upi_qr') {
    paymentMethod = data.payment_method
  } else {
    errors.payment_method =
      'Please choose an online payment method (Razorpay or PhonePe / UPI QR). Pay on Delivery is unavailable.'
  }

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

export function calculateCheckoutTotals(
  items,
  fulfilmentMethod,
  config,
  deliveryQuote = null
) {
  const subtotal = getCartSubtotal(items)

  if (fulfilmentMethod === 'store_pickup') {
    return {
      subtotal,
      deliveryCharge: 0,
      deliveryConfigured: true,
      deliveryServiceable: true,
      deliveryLabel: '₹0 (Store Pickup)',
      zoneName: '',
      freeDeliveryApplied: false,
      estimatedDeliveryText: '',
      total: subtotal,
    }
  }

  if (deliveryQuote && typeof deliveryQuote === 'object') {
    if (deliveryQuote.serviceable) {
      const quotedCharge = parsePrice(deliveryQuote.delivery_charge) ?? 0
      const deliveryLabel =
        quotedCharge === 0 && deliveryQuote.free_delivery_applied
          ? '₹0 (Free Delivery)'
          : formatPrice(quotedCharge)
      return {
        subtotal,
        deliveryCharge: quotedCharge,
        deliveryConfigured: true,
        deliveryServiceable: true,
        deliveryLabel,
        zoneName: deliveryQuote.zone_name || '',
        freeDeliveryApplied: Boolean(deliveryQuote.free_delivery_applied),
        estimatedDeliveryText: deliveryQuote.estimated_delivery_text || '',
        total: Math.round((subtotal + quotedCharge) * 100) / 100,
      }
    }

    return {
      subtotal,
      deliveryCharge: null,
      deliveryConfigured: false,
      deliveryServiceable: false,
      deliveryLabel:
        deliveryQuote.code === 'delivery_zones_not_configured'
          ? 'Not yet configured'
          : 'Not serviceable',
      zoneName: '',
      freeDeliveryApplied: false,
      estimatedDeliveryText: '',
      total: subtotal,
    }
  }

  const configuredCharge = parsePrice(config?.delivery_charge)
  if (config?.delivery_charge_configured && configuredCharge !== null) {
    return {
      subtotal,
      deliveryCharge: configuredCharge,
      deliveryConfigured: true,
      deliveryServiceable: true,
      deliveryLabel: formatPrice(configuredCharge),
      zoneName: '',
      freeDeliveryApplied: false,
      estimatedDeliveryText: '',
      total: Math.round((subtotal + configuredCharge) * 100) / 100,
    }
  }

  return {
    subtotal,
    deliveryCharge: null,
    deliveryConfigured: false,
    deliveryServiceable: null,
    deliveryLabel: config?.delivery_zones_configured
      ? 'Enter 6-digit PIN'
      : 'Not yet configured',
    zoneName: '',
    freeDeliveryApplied: false,
    estimatedDeliveryText: '',
    total: subtotal,
  }
}

export async function fetchDeliveryQuote(
  pinCode,
  subtotal,
  fulfilmentMethod = 'home_delivery',
  { fetchImpl = fetch, apiBase = ORDERS_API_BASE } = {}
) {
  const params = new URLSearchParams({
    fulfilment_method:
      fulfilmentMethod === 'store_pickup' ? 'store_pickup' : 'home_delivery',
    pin_code: String(pinCode || '').trim(),
    subtotal: Number(subtotal || 0).toFixed(2),
  })
  try {
    const response = await fetchImpl(`${apiBase}/delivery-quote/?${params.toString()}`, {
      method: 'GET',
      credentials: 'include',
    })
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) {
      return {
        ok: false,
        quote: null,
        error: data?.detail || 'Unable to verify delivery serviceability for this PIN code.',
      }
    }
    return { ok: true, quote: data, error: '' }
  } catch {
    return {
      ok: false,
      quote: null,
      error: 'Unable to check PIN code delivery availability right now.',
    }
  }
}

export function buildOrderPayload(sanitizedForm, cartItems, options = {}) {
  const includeExpectedPrices = Boolean(options?.includeExpectedPrices)
  const items = (Array.isArray(cartItems) ? cartItems : []).map((item) => {
    const entry = {
      product_id: item.productId,
      variant_id: item.variantId,
      quantity: item.quantity,
    }
    if (includeExpectedPrices) {
      const expectedPrice = parsePrice(item.unitPrice)
      if (expectedPrice !== null) {
        entry.expected_unit_price = expectedPrice.toFixed(2)
      }
    }
    return entry
  })

  const payload = {
    ...sanitizedForm,
    items,
  }

  if (includeExpectedPrices && options.expectedTotal !== undefined && options.expectedTotal !== null) {
    const expectedTotal = parsePrice(options.expectedTotal)
    if (expectedTotal !== null) {
      payload.expected_total = expectedTotal.toFixed(2)
    }
  }

  return payload
}

function generateIdempotencyKey() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `chk-${globalThis.crypto.randomUUID()}`
  }
  const randomPart = Math.random().toString(16).slice(2, 10)
  return `chk-${Date.now().toString(36)}-${randomPart}`
}

export function computeCheckoutAttemptFingerprint(payload) {
  const safe = payload || {}
  const items = (Array.isArray(safe.items) ? safe.items : [])
    .map((item) => ({
      product_id: item.product_id ?? null,
      variant_id: item.variant_id,
      quantity: item.quantity,
      expected_unit_price: item.expected_unit_price ?? null,
    }))
    .sort((a, b) => Number(a.variant_id) - Number(b.variant_id))

  return JSON.stringify({
    customer_name: safe.customer_name || '',
    customer_mobile: safe.customer_mobile || '',
    customer_email: safe.customer_email || '',
    fulfilment_method: safe.fulfilment_method || 'home_delivery',
    payment_method: safe.payment_method || '',
    building_details: safe.building_details || '',
    street_locality: safe.street_locality || '',
    area: safe.area || '',
    city: safe.city || '',
    state: safe.state || '',
    pin_code: safe.pin_code || '',
    delivery_instructions: safe.delivery_instructions || '',
    pickup_date: safe.pickup_date || null,
    pickup_time: safe.pickup_time || null,
    pickup_note: safe.pickup_note || '',
    expected_total: safe.expected_total ?? null,
    items,
  })
}

function readStoredIdempotencyState() {
  if (typeof globalThis.sessionStorage !== 'undefined') {
    try {
      const raw = globalThis.sessionStorage.getItem(
        CHECKOUT_IDEMPOTENCY_STORAGE_KEY
      )
      if (!raw) return null
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed.key === 'string' && typeof parsed.fingerprint === 'string') {
        return parsed
      }
    } catch {
      // Fallback to in-memory copy
    }
  }
  return memoryIdempotencyState
}

function writeStoredIdempotencyState(state) {
  memoryIdempotencyState = state
  if (typeof globalThis.sessionStorage !== 'undefined') {
    try {
      globalThis.sessionStorage.setItem(
        CHECKOUT_IDEMPOTENCY_STORAGE_KEY,
        JSON.stringify(state)
      )
    } catch {
      // Ignore storage quota / privacy errors
    }
  }
}

export function getOrCreateCheckoutIdempotencyKey(payload) {
  const fingerprint = computeCheckoutAttemptFingerprint(payload)
  const stored = readStoredIdempotencyState()
  if (stored && stored.key && stored.fingerprint === fingerprint) {
    return stored.key
  }
  const key = generateIdempotencyKey()
  writeStoredIdempotencyState({ key, fingerprint })
  return key
}

export function clearCheckoutIdempotencyKey() {
  memoryIdempotencyState = null
  if (typeof globalThis.sessionStorage !== 'undefined') {
    try {
      globalThis.sessionStorage.removeItem(CHECKOUT_IDEMPOTENCY_STORAGE_KEY)
    } catch {
      // Ignore storage errors
    }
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
