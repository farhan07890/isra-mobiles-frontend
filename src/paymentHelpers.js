import { getCsrfToken } from './auth.js'
import { formatPrice } from './productVariants.js'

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
      const isExpired = response.status === 410 || data?.code === 'order_payment_expired'
      const isUnknown =
        response.status === 504 ||
        data?.outcome_unknown === true ||
        data?.code === 'gateway_timeout' ||
        data?.code === 'payment_outcome_unknown'
      return {
        ok: false,
        status: response.status,
        expired: isExpired,
        unknown: isUnknown,
        code: data?.code || '',
        error: parseErrorDetail(
          data,
          isUnknown
            ? 'Payment gateway confirmation timed out. Do not pay twice — check your payment status before retrying.'
            : 'Unable to start online payment right now. Please try again.'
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
      unknown: true,
      code: 'network_timeout',
      error:
        'Gateway communication timed out or network was interrupted. Do not pay twice — click Check Payment Status before retrying.',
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
      const isExpired = response.status === 410 || data?.code === 'order_payment_expired'
      const isUnknown =
        response.status === 504 ||
        data?.outcome_unknown === true ||
        data?.code === 'gateway_timeout' ||
        data?.code === 'payment_outcome_unknown'
      return {
        ok: false,
        status: response.status,
        expired: isExpired,
        unknown: isUnknown,
        code: data?.code || '',
        verified: false,
        captured: false,
        order: data?.order || null,
        error: parseErrorDetail(
          data,
          isUnknown
            ? 'Payment gateway confirmation timed out. Do not pay twice — click Check Payment Status to verify whether payment succeeded.'
            : 'Payment verification could not be completed. Click Check Payment Status before paying again.'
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
      unknown: true,
      code: 'network_timeout',
      verified: false,
      captured: false,
      order: null,
      error:
        'Network interrupted while confirming payment with the server. Do not pay twice — click Check Payment Status before paying again.',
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
    const nextState = initResult.expired
      ? 'expired'
      : initResult.unknown
        ? 'unknown'
        : 'error'
    notify({
      state: nextState,
      expired: initResult.expired,
      unknown: Boolean(initResult.unknown),
      code: initResult.code || '',
      message: initResult.error,
    })
    return {
      ok: false,
      outcome:
        nextState === 'unknown'
          ? 'unknown'
          : initResult.expired
            ? 'expired'
            : 'init_error',
      expired: initResult.expired,
      unknown: Boolean(initResult.unknown),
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
          const nextState = verifyRes.expired
            ? 'expired'
            : verifyRes.unknown
              ? 'unknown'
              : 'verify_failed'
          notify({
            state: nextState,
            expired: verifyRes.expired,
            unknown: Boolean(verifyRes.unknown),
            code: verifyRes.code || '',
            order: verifyRes.order || null,
            message: verifyRes.error,
            paymentData,
          })
          finish({
            ok: false,
            outcome: nextState,
            expired: verifyRes.expired,
            unknown: Boolean(verifyRes.unknown),
            order: verifyRes.order || null,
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

const UTR_REFERENCE_REGEX = /^[A-Z0-9][A-Z0-9._-]{7,49}$/
const DISALLOWED_UTR_PLACEHOLDERS = new Set([
  'TEST1234',
  'TEST0000',
  'PAIDNOWW',
  'PAYMENT1',
  'COMPLETED',
  'SCREENSHOT',
  'PENDING1',
  'NOTAVAILABLE',
])

export function normalizeUpiReferenceInput(rawValue) {
  const cleaned = String(rawValue || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase()

  if (!cleaned) {
    return {
      valid: false,
      value: '',
      error: 'Enter your UPI transaction / UTR reference number.',
    }
  }

  if (!UTR_REFERENCE_REGEX.test(cleaned)) {
    return {
      valid: false,
      value: cleaned,
      error:
        'Enter a valid UPI / bank reference (8 to 50 letters, numbers, hyphens, dots, or underscores).',
    }
  }

  const core = cleaned.replace(/[-_.]/g, '')
  if (
    core.length < 8 ||
    new Set(core).size < 2 ||
    DISALLOWED_UTR_PLACEHOLDERS.has(cleaned)
  ) {
    return {
      valid: false,
      value: cleaned,
      error:
        'Please enter the actual UPI transaction / UTR reference shown in your payment app.',
    }
  }

  return { valid: true, value: cleaned, error: '' }
}

export async function submitManualUpiUtr(
  orderNumber,
  {
    utrNumber = '',
    payerNote = '',
    guestToken = '',
    fetchImpl = fetch,
    csrfFn = getCsrfToken,
    apiBase = PAYMENTS_API_BASE,
  } = {}
) {
  const check = normalizeUpiReferenceInput(utrNumber)
  if (!check.valid) {
    return {
      ok: false,
      status: 400,
      error: check.error,
      manualUpiPayment: null,
      merchantUpiQr: null,
      order: null,
    }
  }

  try {
    const { response, data } = await paymentJsonFetch(
      `${apiBase}/upi-qr/submit-utr/`,
      {
        method: 'POST',
        body: {
          order_number: orderNumber,
          utr_number: check.value,
          payer_note: String(payerNote || '').trim(),
        },
        guestToken,
        fetchImpl,
        csrfFn,
      }
    )

    if (!response.ok) {
      const isExpired =
        response.status === 410 || data?.code === 'order_payment_expired'
      return {
        ok: false,
        status: response.status,
        expired: isExpired,
        code: data?.code || '',
        error: parseErrorDetail(
          data,
          'Unable to submit payment reference right now. Please double-check and try again.'
        ),
        paymentStatus: data?.payment_status || '',
        manualUpiPayment: data?.manual_upi_payment || null,
        merchantUpiQr: data?.merchant_upi_qr || null,
        order: data?.order || null,
      }
    }

    return {
      ok: true,
      status: response.status,
      expired: false,
      code: '',
      error: '',
      paymentStatus: data?.payment_status || '',
      manualUpiPayment: data?.manual_upi_payment || null,
      merchantUpiQr: data?.merchant_upi_qr || null,
      order: data?.order || null,
    }
  } catch {
    return {
      ok: false,
      status: 0,
      expired: false,
      code: '',
      error:
        'Network error while submitting your payment reference. Please check your connection and try again.',
      manualUpiPayment: null,
      merchantUpiQr: null,
      order: null,
    }
  }
}

export function renderManualUpiSection(
  order,
  {
    merchantUpiQr = null,
    latestManualUpi = null,
    guestToken = '',
    onOrderUpdated = null,
    submitFn = submitManualUpiUtr,
  } = {}
) {
  if (!order || order.payment_method !== 'upi_qr' || typeof document === 'undefined') {
    return null
  }

  const qrConfig = merchantUpiQr || order.merchant_upi_qr || null
  const submission = latestManualUpi || order.latest_manual_upi || null
  const payStatus = String(order.payment_status || 'pending').toLowerCase()
  const orderStatus = String(order.order_status || 'pending').toLowerCase()

  const section = document.createElement('section')
  section.id = 'manualUpiPaymentSection'
  section.className = 'manual-upi-panel'
  section.setAttribute('aria-label', 'PhonePe UPI QR Payment Details')

  const eyebrow = document.createElement('span')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = 'PHONEPE / UPI QR · MANUAL VERIFICATION'

  const heading = document.createElement('h2')
  heading.textContent =
    payStatus === 'paid'
      ? 'UPI Payment Verified'
      : submission?.status === 'needs_recovery'
        ? 'Late Payment Reference Under Manual Review'
        : submission?.status === 'recovery_resolved'
          ? 'Late Payment Recovery Resolved'
          : submission?.status === 'pending_verification' ||
              payStatus === 'pending_verification'
            ? 'Payment Reference Submitted (Pending Verification)'
            : 'Pay via PhonePe / UPI Merchant QR'

  const banner = document.createElement('div')
  banner.setAttribute('role', 'status')
  if (payStatus === 'paid') {
    banner.className = 'payment-status-banner is-state-captured'
    banner.textContent =
      'Payment verified against our merchant statement and marked Paid. Your order can now proceed to confirmation and fulfilment.'
  } else if (submission?.status === 'needs_recovery') {
    banner.className = 'payment-status-banner is-state-expired'
    banner.textContent = `Reference ${submission?.utr_number || ''} was received after this order expired or was cancelled, so reserved stock was released. It has been flagged for manual recovery review by ISRA MOBILES — if payment was debited, our team will verify it and arrange a refund or replacement order.`
  } else if (submission?.status === 'recovery_resolved') {
    banner.className = 'payment-status-banner is-state-info'
    banner.textContent = `Late payment recovery for reference ${submission?.utr_number || ''} has been reviewed and resolved by ISRA MOBILES.`
  } else if (orderStatus === 'cancelled') {
    banner.className = 'payment-status-banner is-state-expired'
    banner.textContent =
      'This order has been cancelled. Payment submissions are closed for cancelled orders.'
  } else if (
    submission?.status === 'pending_verification' ||
    payStatus === 'pending_verification'
  ) {
    banner.className = 'payment-status-banner is-state-authorized'
    banner.textContent = `Reference ${submission?.utr_number || ''} submitted and locked for verification. Payment stays Pending Verification until our team confirms the exact credit in our merchant account.`
  } else if (submission?.status === 'rejected' || payStatus === 'failed') {
    banner.className = 'payment-status-banner is-state-failed'
    const reasonText = submission?.rejection_reason
      ? ` Reason: ${submission.rejection_reason}`
      : ''
    banner.textContent = `Previous reference ${submission?.utr_number || ''} could not be verified.${reasonText} Double-check your receipt and submit a valid reference below.`
  } else {
    banner.className = 'payment-status-banner is-state-info'
    banner.textContent = `Scan the merchant QR or pay to the Merchant UPI ID for exact Order Total ${formatPrice(order.total)}, then submit your UPI transaction / UTR reference below.`
  }

  const amountMeta = document.createElement('div')
  amountMeta.className = 'manual-upi-amount-bar'
  const orderRefBox = document.createElement('div')
  const orderRefLabel = document.createElement('span')
  orderRefLabel.className = 'manual-upi-meta-label'
  orderRefLabel.textContent = 'ORDER NUMBER'
  const orderRefVal = document.createElement('strong')
  orderRefVal.textContent = order.order_number
  orderRefBox.append(orderRefLabel, orderRefVal)

  const payableBox = document.createElement('div')
  const payableLabel = document.createElement('span')
  payableLabel.className = 'manual-upi-meta-label'
  payableLabel.textContent = 'EXACT PAYABLE AMOUNT'
  const payableVal = document.createElement('strong')
  payableVal.id = 'manualUpiExpectedAmount'
  payableVal.textContent = formatPrice(order.total)
  payableBox.append(payableLabel, payableVal)

  amountMeta.append(orderRefBox, payableBox)
  section.append(eyebrow, heading, banner, amountMeta)

  if (submission) {
    const subCard = document.createElement('div')
    subCard.className = 'manual-upi-submission-card'

    const subHeader = document.createElement('div')
    subHeader.className = 'manual-upi-submission-top'
    const refTitle = document.createElement('strong')
    refTitle.textContent = `Submission ${submission.reference || ''}`
    const badge = document.createElement('span')
    badge.className = `confirmation-status-pill is-tone-${
      submission.status === 'verified'
        ? 'success'
        : submission.status === 'rejected' || submission.status === 'needs_recovery'
          ? 'danger'
          : submission.status === 'pending_verification'
            ? 'active'
            : 'neutral'
    }`
    badge.textContent = submission.status_display || submission.status
    subHeader.append(refTitle, badge)

    const utrRow = document.createElement('p')
    utrRow.className = 'manual-upi-submission-detail'
    utrRow.textContent = `Submitted UTR / Ref: ${submission.utr_number}`

    const amtRow = document.createElement('p')
    amtRow.className = 'manual-upi-submission-detail'
    amtRow.textContent = `Expected Amount: ${formatPrice(submission.expected_amount || order.total)}`

    subCard.append(subHeader, utrRow, amtRow)

    if (submission.rejection_reason) {
      const rejRow = document.createElement('p')
      rejRow.className = 'manual-upi-rejection-note'
      rejRow.textContent = `Verification note: ${submission.rejection_reason}`
      subCard.append(rejRow)
    }

    section.append(subCard)
  }

  const canSubmitUtr =
    payStatus !== 'paid' &&
    orderStatus !== 'cancelled' &&
    submission?.status !== 'pending_verification' &&
    submission?.status !== 'needs_recovery' &&
    submission?.status !== 'recovery_resolved'

  if (canSubmitUtr) {
    const payGrid = document.createElement('div')
    payGrid.className = 'manual-upi-grid'

    const qrColumn = document.createElement('div')
    qrColumn.className = 'manual-upi-qr-card'

    if (qrConfig?.qr_image_url) {
      const qrImg = document.createElement('img')
      qrImg.src = qrConfig.qr_image_url
      qrImg.alt = qrConfig.merchant_name
        ? `${qrConfig.merchant_name} PhonePe Merchant QR`
        : 'ISRA MOBILES Merchant UPI QR'
      qrImg.className = 'manual-upi-qr-image'
      qrColumn.append(qrImg)
    } else {
      const qrMissing = document.createElement('p')
      qrMissing.className = 'manual-upi-qr-fallback'
      qrMissing.textContent =
        'Merchant QR image is currently unavailable. Please contact ISRA MOBILES before transferring.'
      qrColumn.append(qrMissing)
    }

    if (qrConfig?.merchant_name) {
      const merchName = document.createElement('strong')
      merchName.className = 'manual-upi-merchant-name'
      merchName.textContent = qrConfig.merchant_name
      qrColumn.append(merchName)
    }

    if (qrConfig?.upi_id) {
      const vpaWrap = document.createElement('div')
      vpaWrap.className = 'manual-upi-vpa-row'

      const vpaTextWrap = document.createElement('div')
      const vpaLabel = document.createElement('span')
      vpaLabel.className = 'manual-upi-meta-label'
      vpaLabel.textContent = 'MERCHANT UPI ID'
      const vpaVal = document.createElement('code')
      vpaVal.className = 'manual-upi-vpa-code'
      vpaVal.textContent = qrConfig.upi_id
      vpaTextWrap.append(vpaLabel, vpaVal)

      const copyBtn = document.createElement('button')
      copyBtn.type = 'button'
      copyBtn.className = 'button button-light manual-upi-copy-btn'
      copyBtn.textContent = 'Copy UPI ID'
      copyBtn.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(qrConfig.upi_id)
          copyBtn.textContent = 'Copied'
          setTimeout(() => {
            copyBtn.textContent = 'Copy UPI ID'
          }, 1800)
        } catch {
          copyBtn.textContent = qrConfig.upi_id
        }
      })

      vpaWrap.append(vpaTextWrap, copyBtn)
      qrColumn.append(vpaWrap)
    }

    const galleryTip = document.createElement('p')
    galleryTip.className = 'manual-upi-tip'
    galleryTip.textContent =
      'Tip for orders above ₹2,000: UPI apps limit saved-gallery QR scans to ₹2,000. On mobile, tap Copy UPI ID and pay via "Pay to UPI ID", or scan this QR using your camera from a second screen.'
    qrColumn.append(galleryTip)

    const formColumn = document.createElement('form')
    formColumn.className = 'manual-upi-utr-form'
    formColumn.noValidate = true

    const formTitle = document.createElement('h3')
    formTitle.textContent =
      submission?.status === 'rejected'
        ? 'Submit Corrected UPI Reference / UTR'
        : 'Submit UPI Payment Reference (UTR)'

    const instrCopy = document.createElement('p')
    instrCopy.className = 'manual-upi-instructions'
    instrCopy.textContent =
      qrConfig?.instructions ||
      'After completing the payment in PhonePe / GPay / Paytm, enter your transaction reference or UTR number below so our team can verify it against our merchant account.'

    const utrField = document.createElement('div')
    utrField.className = 'form-field'
    const utrLabel = document.createElement('label')
    utrLabel.setAttribute('for', `upiUtrInput-${order.order_number}`)
    utrLabel.textContent = 'UPI Transaction / UTR Reference *'
    const utrInput = document.createElement('input')
    utrInput.type = 'text'
    utrInput.id = `upiUtrInput-${order.order_number}`
    utrInput.name = 'utr_number'
    utrInput.required = true
    utrInput.maxLength = 50
    utrInput.autocomplete = 'off'
    utrInput.placeholder = 'e.g. 436012345678 or T2612261530...'
    const utrHint = document.createElement('p')
    utrHint.className = 'account-field-hint'
    utrHint.textContent =
      'Enter the UTR / RRN or Transaction ID from your payment app (8–50 letters/numbers).'
    utrField.append(utrLabel, utrInput, utrHint)

    const noteField = document.createElement('div')
    noteField.className = 'form-field'
    const noteLabel = document.createElement('label')
    noteLabel.setAttribute('for', `upiNoteInput-${order.order_number}`)
    noteLabel.textContent = 'Optional Payment Note'
    const noteInput = document.createElement('input')
    noteInput.type = 'text'
    noteInput.id = `upiNoteInput-${order.order_number}`
    noteInput.name = 'payer_note'
    noteInput.maxLength = 255
    noteInput.placeholder = 'Optional (e.g. Paid via PhonePe)'
    noteField.append(noteLabel, noteInput)

    const errorEl = document.createElement('div')
    errorEl.className = 'checkout-error-banner'
    errorEl.setAttribute('role', 'alert')
    errorEl.hidden = true

    const submitBtn = document.createElement('button')
    submitBtn.type = 'submit'
    submitBtn.id = 'submitUpiUtrButton'
    submitBtn.className = 'button button-dark'
    submitBtn.textContent = 'Submit Reference for Verification'

    let submitting = false
    formColumn.addEventListener('submit', async (evt) => {
      evt.preventDefault()
      if (submitting) return
      errorEl.hidden = true
      errorEl.textContent = ''

      const check = normalizeUpiReferenceInput(utrInput.value)
      if (!check.valid) {
        errorEl.hidden = false
        errorEl.textContent = check.error
        utrInput.focus()
        return
      }

      submitting = true
      submitBtn.disabled = true
      submitBtn.textContent = 'Submitting reference...'

      const res = await submitFn(order.order_number, {
        utrNumber: check.value,
        payerNote: noteInput.value,
        guestToken: guestToken || order.guest_access_token || '',
      })

      submitting = false
      if (!res.ok) {
        submitBtn.disabled = false
        submitBtn.textContent = 'Submit Reference for Verification'
        errorEl.hidden = false
        errorEl.textContent = res.error
        if (res.expired && res.order && typeof onOrderUpdated === 'function') {
          onOrderUpdated(res)
        }
        return
      }

      if (typeof onOrderUpdated === 'function') {
        onOrderUpdated(res)
      }
    })

    formColumn.append(formTitle, instrCopy, utrField, noteField, errorEl, submitBtn)
    payGrid.append(qrColumn, formColumn)
    section.append(payGrid)
  }

  return section
}
