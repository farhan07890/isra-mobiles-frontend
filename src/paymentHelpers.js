import { getCsrfToken } from './auth.js'

const API_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || ''

export const PAYMENTS_API_BASE = `${API_ORIGIN}/api/payments`
export const RAZORPAY_CHECKOUT_SCRIPT_URL = 'https://checkout.razorpay.com/v1/checkout.js'

let checkoutScriptPromise = null

export function resetRazorpayScriptCache() {
  checkoutScriptPromise = null
}

/**
 * Load Razorpay Standard Checkout script lazily in the browser.
 */
export function loadRazorpayCheckoutScript() {
  if (
    typeof globalThis.window !== 'undefined' &&
    typeof globalThis.window.Razorpay === 'function'
  ) {
    return Promise.resolve(globalThis.window.Razorpay)
  }

  if (typeof globalThis.document === 'undefined') {
    return Promise.reject(new Error('Razorpay checkout requires a browser environment.'))
  }

  if (checkoutScriptPromise) {
    return checkoutScriptPromise
  }

  checkoutScriptPromise = new Promise((resolve, reject) => {
    const existing = globalThis.document.querySelector(
      `script[src="${RAZORPAY_CHECKOUT_SCRIPT_URL}"]`
    )
    if (existing && typeof globalThis.window?.Razorpay === 'function') {
      resolve(globalThis.window.Razorpay)
      return
    }

    const script = existing || globalThis.document.createElement('script')
    script.src = RAZORPAY_CHECKOUT_SCRIPT_URL
    script.async = true

    const handleLoad = () => {
      if (typeof globalThis.window?.Razorpay === 'function') {
        resolve(globalThis.window.Razorpay)
      } else {
        checkoutScriptPromise = null
        reject(new Error('Razorpay checkout script loaded without initializing Razorpay.'))
      }
    }

    const handleError = () => {
      checkoutScriptPromise = null
      reject(new Error('Unable to load Razorpay payment checkout. Check your connection and try again.'))
    }

    script.addEventListener('load', handleLoad, { once: true })
    script.addEventListener('error', handleError, { once: true })

    if (!existing) {
      globalThis.document.head.appendChild(script)
    }
  })

  return checkoutScriptPromise
}

function parseErrorDetail(data, fallback) {
  if (data && typeof data === 'object') {
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail.trim()
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim()
    }
  }
  return fallback
}

async function paymentJsonFetch(
  url,
  {
    method = 'POST',
    body = null,
    guestToken = '',
    fetchImpl = fetch,
    csrfFn = getCsrfToken,
  } = {}
) {
  const headers = {}
  if (guestToken) {
    headers['X-Order-Access-Token'] = guestToken
  }
  if (method !== 'GET' && method !== 'HEAD') {
    headers['Content-Type'] = 'application/json'
    const csrfToken = await csrfFn()
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken
    }
  }

  const response = await fetchImpl(url, {
    method,
    headers,
    credentials: 'include',
    ...(body !== null ? { body: JSON.stringify(body) } : {}),
  })

  const data = await response.json().catch(() => ({}))
  return { response, data }
}

export async function initiateOnlinePayment(
  orderNumber,
  {
    guestToken = '',
    fetchImpl = fetch,
    csrfFn = getCsrfToken,
    apiBase = PAYMENTS_API_BASE,
  } = {}
) {
  try {
    const { response, data } = await paymentJsonFetch(`${apiBase}/create/`, {
      method: 'POST',
      body: { order_number: orderNumber },
      guestToken,
      fetchImpl,
      csrfFn,
    })

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        expired: response.status === 410 || data?.code === 'order_payment_expired',
        error: parseErrorDetail(
          data,
          'Unable to start online payment right now. Please try again.'
        ),
      }
    }

    return {
      ok: true,
      status: response.status,
      paymentData: data,
    }
  } catch {
    return {
      ok: false,
      status: 0,
      expired: false,
      error: 'Network error while connecting to the payment server. Please check your connection and retry.',
    }
  }
}

export async function verifyOnlinePayment(
  orderNumber,
  gatewayPayload,
  {
    guestToken = '',
    fetchImpl = fetch,
    csrfFn = getCsrfToken,
    apiBase = PAYMENTS_API_BASE,
  } = {}
) {
  try {
    const { response, data } = await paymentJsonFetch(`${apiBase}/verify/`, {
      method: 'POST',
      body: {
        order_number: orderNumber,
        razorpay_order_id: gatewayPayload?.razorpay_order_id || '',
        razorpay_payment_id: gatewayPayload?.razorpay_payment_id || '',
        razorpay_signature: gatewayPayload?.razorpay_signature || '',
      },
      guestToken,
      fetchImpl,
      csrfFn,
    })

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        expired: response.status === 410 || data?.code === 'order_payment_expired',
        verified: false,
        captured: false,
        error: parseErrorDetail(
          data,
          'Payment verification failed on server. Do not retry until you check your order status.'
        ),
      }
    }

    return {
      ok: true,
      verified: Boolean(data?.verified),
      captured: Boolean(data?.captured),
      idempotent: Boolean(data?.idempotent),
      paymentStatus: data?.payment_status || '',
      attemptReference: data?.attempt_reference || '',
      order: data?.order || null,
    }
  } catch {
    return {
      ok: false,
      status: 0,
      expired: false,
      verified: false,
      captured: false,
      error: 'Network error while verifying payment with the server. Click Retry / Check Status before paying again.',
    }
  }
}

export async function reportOnlinePaymentFailure(
  orderNumber,
  razorpayOrderId,
  failureInfo = {},
  {
    guestToken = '',
    fetchImpl = fetch,
    csrfFn = getCsrfToken,
    apiBase = PAYMENTS_API_BASE,
  } = {}
) {
  try {
    const { response, data } = await paymentJsonFetch(`${apiBase}/failure/`, {
      method: 'POST',
      body: {
        order_number: orderNumber,
        razorpay_order_id: razorpayOrderId || '',
        razorpay_payment_id: failureInfo?.metadata?.payment_id || '',
        error_code: failureInfo?.code || '',
        error_description: failureInfo?.description || '',
      },
      guestToken,
      fetchImpl,
      csrfFn,
    })
    return { ok: response.ok, data }
  } catch {
    return { ok: false, data: null }
  }
}

export async function fetchOrderPaymentStatus(
  orderNumber,
  {
    guestToken = '',
    fetchImpl = fetch,
    apiBase = PAYMENTS_API_BASE,
  } = {}
) {
  try {
    const { response, data } = await paymentJsonFetch(
      `${apiBase}/orders/${encodeURIComponent(orderNumber)}/status/`,
      {
        method: 'GET',
        guestToken,
        fetchImpl,
      }
    )
    if (!response.ok) {
      return { ok: false, status: response.status, data: null }
    }
    return { ok: true, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: null }
  }
}

/**
 * Execute the full Razorpay Standard Checkout flow with server-side creation and verification.
 */
export async function runRazorpayCheckoutFlow({
  orderNumber,
  guestToken = '',
  description = 'ISRA MOBILES Order Payment',
  onStatusChange = null,
  loadScript = loadRazorpayCheckoutScript,
  createRazorpayInstance = null,
  fetchImpl = fetch,
  csrfFn = getCsrfToken,
  apiBase = PAYMENTS_API_BASE,
} = {}) {
  const notify = (payload) => {
    if (typeof onStatusChange === 'function') {
      onStatusChange(payload)
    }
  }

  notify({
    state: 'initiating',
    message: 'Connecting to Razorpay to prepare your payment...',
  })

  const initResult = await initiateOnlinePayment(orderNumber, {
    guestToken,
    fetchImpl,
    csrfFn,
    apiBase,
  })

  if (!initResult.ok) {
    const nextState = initResult.expired ? 'expired' : 'error'
    notify({
      state: nextState,
      expired: initResult.expired,
      message: initResult.error,
    })
    return {
      ok: false,
      outcome: initResult.expired ? 'expired' : 'init_error',
      expired: initResult.expired,
      error: initResult.error,
    }
  }

  const paymentData = initResult.paymentData

  let RazorpayConstructor = null
  try {
    RazorpayConstructor =
      typeof createRazorpayInstance === 'function'
        ? null
        : await loadScript()
  } catch (err) {
    const message =
      err?.message || 'Unable to load Razorpay Checkout. Please retry.'
    notify({ state: 'error', message })
    return { ok: false, outcome: 'script_error', error: message }
  }

  notify({
    state: 'checkout_open',
    message: 'Complete your payment inside the Razorpay window...',
    paymentData,
  })

  return new Promise((resolve) => {
    let settled = false
    let paymentFailedHandled = false

    const finish = (result) => {
      if (settled) return
      settled = true
      resolve(result)
    }

    const rzpOptions = {
      key: paymentData.key_id,
      amount: paymentData.amount_paise,
      currency: paymentData.currency || 'INR',
      name: 'ISRA MOBILES',
      description,
      order_id: paymentData.gateway_order_id,
      prefill: {
        name: paymentData.prefill?.name || '',
        contact: paymentData.prefill?.contact || '',
        email: paymentData.prefill?.email || '',
      },
      notes: {
        order_number: paymentData.order_number,
        attempt_reference: paymentData.attempt_reference,
      },
      theme: {
        color: '#141414',
      },
      modal: {
        ondismiss: () => {
          if (settled || paymentFailedHandled) return
          const dismissMessage =
            'Payment window was closed before completing payment. Your order and stock remain reserved temporarily — click Retry Payment to continue.'
          notify({
            state: 'dismissed',
            message: dismissMessage,
            paymentData,
          })
          finish({
            ok: false,
            outcome: 'dismissed',
            error: dismissMessage,
          })
        },
      },
      handler: async (callbackResponse) => {
        // NEVER mark payment successful from browser callback alone — require backend verification!
        notify({
          state: 'verifying',
          message: 'Confirming payment signature and capture status with ISRA MOBILES server...',
          paymentData,
        })

        const verifyRes = await verifyOnlinePayment(orderNumber, callbackResponse, {
          guestToken,
          fetchImpl,
          csrfFn,
          apiBase,
        })

        if (!verifyRes.ok) {
          notify({
            state: verifyRes.expired ? 'expired' : 'verify_failed',
            expired: verifyRes.expired,
            message: verifyRes.error,
            paymentData,
          })
          finish({
            ok: false,
            outcome: verifyRes.expired ? 'expired' : 'verify_failed',
            expired: verifyRes.expired,
            error: verifyRes.error,
          })
          return
        }

        if (verifyRes.verified && verifyRes.captured) {
          notify({
            state: 'captured',
            message: 'Payment confirmed and verified!',
            order: verifyRes.order,
            paymentData,
          })
          finish({
            ok: true,
            outcome: 'captured',
            captured: true,
            order: verifyRes.order,
            attemptReference: verifyRes.attemptReference,
          })
          return
        }

        const authMessage =
          'Payment is authorized and awaiting capture confirmation. Do not pay twice — check your order status in a moment.'
        notify({
          state: 'authorized',
          message: authMessage,
          order: verifyRes.order,
          paymentData,
        })
        finish({
          ok: true,
          outcome: 'authorized',
          captured: false,
          order: verifyRes.order,
          attemptReference: verifyRes.attemptReference,
        })
      },
    }

    let rzp
    try {
      rzp =
        typeof createRazorpayInstance === 'function'
          ? createRazorpayInstance(rzpOptions)
          : new RazorpayConstructor(rzpOptions)
    } catch {
      const initErr = 'Unable to open Razorpay payment dialog. Please try again.'
      notify({ state: 'error', message: initErr })
      finish({ ok: false, outcome: 'checkout_open_error', error: initErr })
      return
    }

    if (typeof rzp?.on === 'function') {
      rzp.on('payment.failed', async (failureEvent) => {
        paymentFailedHandled = true
        const errObj = failureEvent?.error || {}
        const safeDescription =
          errObj.description ||
          errObj.reason ||
          'Payment failed in Razorpay. Please retry or choose another payment option.'

        await reportOnlinePaymentFailure(
          orderNumber,
          paymentData.gateway_order_id,
          errObj,
          { guestToken, fetchImpl, csrfFn, apiBase }
        )

        notify({
          state: 'failed',
          message: safeDescription,
          paymentData,
        })
        finish({
          ok: false,
          outcome: 'failed',
          error: safeDescription,
        })
      })
    }

    if (typeof rzp?.open === 'function') {
      rzp.open()
    } else {
      const openErr = 'Razorpay checkout failed to initialize.'
      notify({ state: 'error', message: openErr })
      finish({ ok: false, outcome: 'checkout_open_error', error: openErr })
    }
  })
}
