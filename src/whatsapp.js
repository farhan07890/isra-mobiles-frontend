import { showToast } from './toast.js'

/**
 * Owner WhatsApp Business number in international E.164 digit format WITHOUT
 * '+', spaces, or hyphens (for example, '919876543210' for an Indian mobile number).
 * Replace '91XXXXXXXXXX' with the verified shop owner WhatsApp number before launch.
 */
export const WHATSAPP_NUMBER = '918970218481'

export const WHATSAPP_PREFILLED_MESSAGE =
  'Hello ISRA MOBILES, I need assistance with your products or repair services.'

export const WHATSAPP_ACCESSIBLE_LABEL = 'Chat with ISRA MOBILES on WhatsApp'
export const WHATSAPP_UNCONFIGURED_MESSAGE =
  'WhatsApp contact is not configured yet. Please visit our store or use our online order and repair pages.'

const EXCLUDED_ROUTE_PREFIXES = ['/login', '/checkout', '/order-confirmation']

/**
 * Validate that the configured WhatsApp number is a real international digit string
 * (8–15 digits, no '+', spaces, hyphens, or placeholder 'X' characters).
 */
export function isWhatsAppNumberConfigured(number = WHATSAPP_NUMBER) {
  const cleaned = String(number ?? '').trim()
  if (!cleaned || /x/i.test(cleaned)) {
    return false
  }
  return /^[1-9][0-9]{7,14}$/.test(cleaned)
}

/**
 * Build a WhatsApp Click-to-Chat URL when a valid number is configured; otherwise null.
 */
export function buildWhatsAppUrl({
  number = WHATSAPP_NUMBER,
  message = WHATSAPP_PREFILLED_MESSAGE,
} = {}) {
  if (!isWhatsAppNumberConfigured(number)) {
    return null
  }
  const cleanNumber = String(number).trim()
  const cleanMessage = String(message ?? WHATSAPP_PREFILLED_MESSAGE)
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(cleanMessage)}`
}

/**
 * Suppress the floating contact button on login, checkout, and payment confirmation flows
 * so critical form, OTP, and payment interactions remain distraction-free.
 */
export function shouldShowWhatsAppButton(pathname = '/') {
  const cleanPath = String(pathname || '/').split('?')[0].split('#')[0].trim().toLowerCase() || '/'
  return !EXCLUDED_ROUTE_PREFIXES.some(
    (prefix) => cleanPath === prefix || cleanPath.startsWith(`${prefix}/`) || cleanPath === `${prefix}.html`
  )
}

/**
 * Return the crisp white inline SVG WhatsApp emblem (no emoji icons).
 */
export function renderWhatsAppIconSvg({ size = 28 } = {}) {
  return `<svg class="whatsapp-fab-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4.55 15.72A9 9 0 1 1 8.28 19.45L3.5 20.5Z" stroke="#FFFFFF" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" /><path d="M10.1 8.4C9.7 8.4 9.1 8.8 9 9.5C8.8 11.1 9.8 13.1 11.1 14.4C12.4 15.7 14.4 16.7 16 16.5C16.7 16.4 17.1 15.8 17.1 15.4L16.9 14.1C16.8 13.7 16.4 13.5 16 13.6L14.7 13.9C14.4 14 14.1 13.9 13.9 13.7L11.8 11.6C11.6 11.4 11.5 11.1 11.6 10.8L11.9 9.5C12 9.1 11.8 8.7 11.4 8.6L10.1 8.4Z" fill="#FFFFFF" /></svg>`
}

/**
 * Create the accessible floating WhatsApp link (when configured) or safe notice button (placeholder).
 */
export function createWhatsAppButtonElement({
  doc = globalThis.document,
  number = WHATSAPP_NUMBER,
  message = WHATSAPP_PREFILLED_MESSAGE,
  onNotify = showToast,
} = {}) {
  if (!doc || typeof doc.createElement !== 'function') {
    return null
  }

  const chatUrl = buildWhatsAppUrl({ number, message })
  const el = doc.createElement(chatUrl ? 'a' : 'button')
  el.id = 'whatsappContactButton'
  el.className = 'whatsapp-fab'
  el.setAttribute('aria-label', WHATSAPP_ACCESSIBLE_LABEL)
  el.setAttribute('title', WHATSAPP_ACCESSIBLE_LABEL)

  if (chatUrl) {
    el.href = chatUrl
    el.target = '_blank'
    el.rel = 'noopener noreferrer'
    el.dataset.whatsappConfigured = 'true'
  } else {
    el.type = 'button'
    el.dataset.whatsappConfigured = 'false'
    el.addEventListener('click', (evt) => {
      evt.preventDefault?.()
      if (typeof onNotify === 'function') {
        onNotify(WHATSAPP_UNCONFIGURED_MESSAGE, { tone: 'info', durationMs: 4200 })
      }
    })
  }

  el.innerHTML = renderWhatsAppIconSvg({ size: 28 })
  return el
}

/**
 * Mount the floating WhatsApp button once per eligible page via the shared layout setup.
 */
export function initFloatingWhatsAppButton(
  root = globalThis.document,
  {
    pathname = globalThis.window?.location?.pathname || '/',
    number = WHATSAPP_NUMBER,
    message = WHATSAPP_PREFILLED_MESSAGE,
    onNotify = showToast,
  } = {}
) {
  if (!root || !root.body || typeof root.createElement !== 'function') {
    return null
  }

  const existing = root.querySelector?.('#whatsappContactButton')
  if (!shouldShowWhatsAppButton(pathname)) {
    if (existing && typeof existing.remove === 'function') {
      existing.remove()
    }
    root.body.classList?.remove('has-whatsapp-fab')
    return null
  }

  if (existing) {
    root.body.classList?.add('has-whatsapp-fab')
    return existing
  }

  const buttonEl = createWhatsAppButtonElement({
    doc: root,
    number,
    message,
    onNotify,
  })
  if (!buttonEl) {
    return null
  }

  root.body.append(buttonEl)
  root.body.classList?.add('has-whatsapp-fab')
  return buttonEl
}
