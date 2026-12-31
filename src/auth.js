import { syncNavbarNotifications } from './notifications.js'

const API_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || ''

export const AUTH_API_BASE = `${API_ORIGIN}/api/auth`
export const ORDERS_API_BASE = `${API_ORIGIN}/api/orders`
export const AUTH_CHANGED_EVENT = 'isra:auth-changed'

let cachedCsrfToken = ''
let cachedAuthConfig = null
let hasResolvedCustomer = false
let cachedCustomer = null
let inFlightCustomerPromise = null
let navbarSyncBound = false

export function resetAuthCache() {
  cachedCsrfToken = ''
  cachedAuthConfig = null
  hasResolvedCustomer = false
  cachedCustomer = null
  inFlightCustomerPromise = null
  navbarSyncBound = false
}

function setCachedCustomer(customer) {
  hasResolvedCustomer = true
  cachedCustomer = customer || null
  if (
    typeof globalThis.window !== 'undefined' &&
    typeof globalThis.window.dispatchEvent === 'function' &&
    typeof globalThis.CustomEvent === 'function'
  ) {
    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent(AUTH_CHANGED_EVENT, {
        detail: { customer: cachedCustomer },
      })
    )
  }
}

export function readCookie(name) {
  if (typeof globalThis.document === 'undefined' || !globalThis.document.cookie) {
    return ''
  }

  const prefix = `${name}=`
  const parts = globalThis.document.cookie.split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return ''
}

export async function getCsrfToken(forceRefresh = false) {
  if (!forceRefresh) {
    const fromCookie = readCookie('csrftoken')
    if (fromCookie) {
      cachedCsrfToken = fromCookie
      return fromCookie
    }
    if (cachedCsrfToken) {
      return cachedCsrfToken
    }
  }

  const response = await fetch(`${AUTH_API_BASE}/csrf/`, {
    method: 'GET',
    credentials: 'include',
  })

  if (!response.ok) {
    return readCookie('csrftoken') || cachedCsrfToken
  }

  const data = await response.json().catch(() => ({}))
  const token = data?.csrfToken || readCookie('csrftoken') || ''
  if (token) {
    cachedCsrfToken = token
  }
  return token
}

async function apiJsonRequest(url, options = {}) {
  const method = (options.method || 'GET').toUpperCase()
  const headers = { ...(options.headers || {}) }

  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = headers['Content-Type'] || 'application/json'
    const csrfToken = await getCsrfToken()
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken
    }
  }

  const response = await fetch(url, {
    ...options,
    method,
    headers,
    credentials: 'include',
  })

  const data = await response.json().catch(() => ({}))
  return { ok: response.ok, status: response.status, data }
}

export function resolveSafeRedirect(rawNext) {
  const candidate = String(rawNext || '').trim()
  if (!candidate || !candidate.startsWith('/') || candidate.startsWith('//')) {
    return '/'
  }
  if (candidate === '/login' || candidate.startsWith('/login/')) {
    return '/'
  }
  return candidate
}

export function buildLoginRedirectUrl(targetPath) {
  const safePath =
    targetPath && String(targetPath).startsWith('/') && !String(targetPath).startsWith('//')
      ? String(targetPath)
      : '/'
  if (safePath === '/login' || safePath.startsWith('/login/')) {
    return '/login/'
  }
  return `/login/?next=${encodeURIComponent(safePath)}`
}

export function extractApiError(data, fallbackMessage) {
  if (!data || typeof data !== 'object') {
    return fallbackMessage
  }
  if (typeof data.detail === 'string' && data.detail.trim()) {
    return data.detail
  }
  for (const value of Object.values(data)) {
    if (Array.isArray(value) && value.length > 0) {
      return String(value[0])
    }
    if (typeof value === 'string' && value.trim()) {
      return value
    }
  }
  return fallbackMessage
}

export async function fetchCurrentCustomer({ force = false } = {}) {
  if (!force && hasResolvedCustomer) {
    return cachedCustomer
  }

  if (!force && inFlightCustomerPromise) {
    return inFlightCustomerPromise
  }

  inFlightCustomerPromise = (async () => {
    try {
      const result = await apiJsonRequest(`${AUTH_API_BASE}/me/`, {
        method: 'GET',
      })
      const customer =
        result.ok &&
        result.data &&
        (result.data.email || result.data.mobile_number)
          ? result.data
          : null
      hasResolvedCustomer = true
      cachedCustomer = customer
      return customer
    } catch {
      hasResolvedCustomer = false
      cachedCustomer = null
      return null
    } finally {
      inFlightCustomerPromise = null
    }
  })()

  return inFlightCustomerPromise
}

export async function fetchAuthConfig({ force = false } = {}) {
  if (!force && cachedAuthConfig) {
    return cachedAuthConfig
  }
  const envClientId =
    (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GOOGLE_OAUTH_CLIENT_ID) || ''
  try {
    const result = await apiJsonRequest(`${AUTH_API_BASE}/config/`, {
      method: 'GET',
    })
    if (result.ok && result.data) {
      const clientId = String(result.data.google_oauth_client_id || envClientId || '').trim()
      cachedAuthConfig = {
        google_sign_in_enabled: Boolean(result.data.google_sign_in_enabled && clientId),
        google_oauth_client_id: clientId,
        email_otp_enabled: result.data.email_otp_enabled !== false,
      }
      return cachedAuthConfig
    }
  } catch {
    // Fallback cleanly when config request fails transiently
  }
  return {
    google_sign_in_enabled: Boolean(envClientId),
    google_oauth_client_id: String(envClientId || '').trim(),
    email_otp_enabled: true,
  }
}

export async function authenticateWithGoogle(credential) {
  const result = await apiJsonRequest(`${AUTH_API_BASE}/google/`, {
    method: 'POST',
    body: JSON.stringify({ credential }),
  })
  if (result.ok) {
    cachedCsrfToken = ''
    setCachedCustomer(result.data?.customer || null)
  }
  return result
}

export async function linkGoogleAccount(credential) {
  const result = await apiJsonRequest(`${AUTH_API_BASE}/me/google/link/`, {
    method: 'POST',
    body: JSON.stringify({ credential }),
  })
  if (result.ok && result.data?.customer) {
    setCachedCustomer(result.data.customer)
  }
  return result
}

export async function requestOtp(email) {
  return apiJsonRequest(`${AUTH_API_BASE}/request-otp/`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function verifyOtp(email, otp) {
  const result = await apiJsonRequest(`${AUTH_API_BASE}/verify-otp/`, {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  })
  if (result.ok) {
    cachedCsrfToken = ''
    setCachedCustomer(result.data?.customer || null)
  }
  return result
}

export async function logoutCustomer() {
  const result = await apiJsonRequest(`${AUTH_API_BASE}/logout/`, {
    method: 'POST',
  })
  if (result.ok) {
    cachedCsrfToken = ''
    setCachedCustomer(null)
  }
  return result
}

export async function updateCustomerProfile(profilePayload = {}) {
  const result = await apiJsonRequest(`${AUTH_API_BASE}/me/`, {
    method: 'PATCH',
    body: JSON.stringify(profilePayload),
  })
  if (result.ok) {
    setCachedCustomer(result.data)
  }
  return result
}

export async function updateCustomerMobile(mobileNumber) {
  return updateCustomerProfile({ mobile_number: mobileNumber })
}

export async function requestEmailChangeOtp(email) {
  return apiJsonRequest(`${AUTH_API_BASE}/me/email/request-otp/`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

export async function verifyEmailChangeOtp(email, otp) {
  const result = await apiJsonRequest(`${AUTH_API_BASE}/me/email/verify/`, {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  })
  if (result.ok && result.data?.customer) {
    setCachedCustomer(result.data.customer)
  }
  return result
}

export async function fetchMyOrders(page = 1) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  return apiJsonRequest(`${ORDERS_API_BASE}/my/?page=${safePage}`, {
    method: 'GET',
  })
}

export async function fetchMyOrderDetail(orderNumber) {
  return apiJsonRequest(
    `${ORDERS_API_BASE}/my/${encodeURIComponent(orderNumber)}/`,
    { method: 'GET' }
  )
}

export async function cancelMyOrder(orderNumber, reason = '') {
  const cleanedReason = String(reason || '').trim()
  return apiJsonRequest(
    `${ORDERS_API_BASE}/my/${encodeURIComponent(orderNumber)}/cancel/`,
    {
      method: 'POST',
      body: JSON.stringify(
        cleanedReason ? { reason: cleanedReason } : {}
      ),
    }
  )
}

export function applyNavbarAuthState(root, customer) {
  if (!root) {
    return
  }

  const authLink = root.querySelector('.auth-nav-link')
  if (!authLink) {
    return
  }

  if (customer && (customer.email || customer.mobile_number)) {
    const identityLabel = customer.email || `+91 ${customer.mobile_number}`
    authLink.textContent = 'My Account'
    authLink.href = '/account/'
    authLink.classList.add('is-authenticated')
    authLink.setAttribute('aria-label', `My Account (${identityLabel})`)
  } else {
    const currentPath =
      typeof globalThis.window !== 'undefined'
        ? `${globalThis.window.location.pathname || '/'}${globalThis.window.location.search || ''}`
        : '/'
    authLink.textContent = 'Login'
    authLink.href = buildLoginRedirectUrl(currentPath)
    authLink.classList.remove('is-authenticated')
    authLink.setAttribute('aria-label', 'Sign in to your account')
  }

  syncNavbarNotifications(root, customer)
}

export async function initAuthNavbar(root = globalThis.document, options = {}) {
  if (!root || typeof globalThis.fetch !== 'function') {
    return null
  }

  if (!navbarSyncBound && typeof globalThis.window !== 'undefined') {
    navbarSyncBound = true
    globalThis.window.addEventListener(AUTH_CHANGED_EVENT, (event) => {
      applyNavbarAuthState(globalThis.document, event?.detail?.customer || null)
    })
    globalThis.window.addEventListener('pageshow', (event) => {
      if (event?.persisted) {
        fetchCurrentCustomer({ force: true }).then((freshCustomer) => {
          applyNavbarAuthState(globalThis.document, freshCustomer)
        })
      }
    })
  }

  const customer = await fetchCurrentCustomer(options)
  applyNavbarAuthState(root, customer)
  return customer
}
