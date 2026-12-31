import test from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizeUpiReferenceInput,
  renderManualUpiSection,
  runRazorpayCheckoutFlow,
  submitManualUpiUtr,
} from './paymentHelpers.js'

function createMockFetch(routes) {
  return async (url, options = {}) => {
    const key = `${options.method || 'GET'} ${url}`
    const handler = routes[key]
    if (!handler) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ detail: `Unexpected route ${key}` }),
      }
    }
    const result = await handler(url, options)
    return {
      ok: result.status >= 200 && result.status < 300,
      status: result.status,
      json: async () => result.body,
    }
  }
}

test('runRazorpayCheckoutFlow opens checkout with public key and requires backend verification before marking paid', async () => {
  const events = []
  let capturedRazorpayOptions = null
  let verifyStarted = false

  const fetchImpl = createMockFetch({
    'POST /api/payments/create/': async (_url, options) => {
      assert.equal(options.headers['X-Order-Access-Token'], 'guest-secret-123')
      return {
        status: 201,
        body: {
          attempt_reference: 'PAY-20261224-01',
          gateway: 'razorpay',
          gateway_order_id: 'order_Rzp001',
          key_id: 'rzp_test_public123',
          amount: '25000.00',
          amount_paise: 2500000,
          currency: 'INR',
          order_number: 'IM-20261224-AAA111',
          prefill: { name: 'Amina', contact: '9876543210', email: '' },
        },
      }
    },
    'POST /api/payments/verify/': async (_url, options) => {
      verifyStarted = true
      const parsed = JSON.parse(options.body)
      assert.equal(parsed.razorpay_payment_id, 'pay_Ok123')
      return {
        status: 200,
        body: {
          verified: true,
          captured: true,
          attempt_reference: 'PAY-20261224-01',
          payment_status: 'paid',
          order: { order_number: 'IM-20261224-AAA111', payment_status: 'paid' },
        },
      }
    },
  })

  const result = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-20261224-AAA111',
    guestToken: 'guest-secret-123',
    csrfFn: async () => 'csrf-abc',
    fetchImpl,
    apiBase: '/api/payments',
    onStatusChange: (u) => events.push(u.state),
    createRazorpayInstance: (options) => {
      capturedRazorpayOptions = options
      return {
        on() {},
        open() {
          // Callback alone MUST emit verifying first, never captured before /verify/ completes
          options.handler({
            razorpay_order_id: 'order_Rzp001',
            razorpay_payment_id: 'pay_Ok123',
            razorpay_signature: 'sig_ok',
          })
        },
      }
    },
  })

  assert.equal(verifyStarted, true)
  assert.equal(result.ok, true)
  assert.equal(result.captured, true)
  assert.equal(capturedRazorpayOptions.key, 'rzp_test_public123')
  assert.equal(capturedRazorpayOptions.amount, 2500000)
  assert.equal(capturedRazorpayOptions.order_id, 'order_Rzp001')
  assert.deepEqual(events, ['initiating', 'checkout_open', 'verifying', 'captured'])
})

test('runRazorpayCheckoutFlow prevents false success when verification fails or is only authorized', async () => {
  const eventsAuthorized = []
  const authorizedResult = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-1',
    csrfFn: async () => 'csrf',
    apiBase: '/api/payments',
    onStatusChange: (u) => eventsAuthorized.push(u.state),
    fetchImpl: createMockFetch({
      'POST /api/payments/create/': async () => ({
        status: 201,
        body: {
          gateway_order_id: 'order_RzpAuth',
          key_id: 'rzp_test_pub',
          amount_paise: 10000,
          currency: 'INR',
          order_number: 'IM-1',
          prefill: {},
        },
      }),
      'POST /api/payments/verify/': async () => ({
        status: 200,
        body: {
          verified: true,
          captured: false,
          payment_status: 'pending',
          order: { order_number: 'IM-1', payment_status: 'pending' },
        },
      }),
    }),
    createRazorpayInstance: (options) => ({
      on() {},
      open() {
        options.handler({
          razorpay_order_id: 'order_RzpAuth',
          razorpay_payment_id: 'pay_Auth',
          razorpay_signature: 'sig',
        })
      },
    }),
  })

  assert.equal(authorizedResult.captured, false)
  assert.equal(authorizedResult.outcome, 'authorized')
  assert.ok(!eventsAuthorized.includes('captured'))

  const eventsFailedVerify = []
  const rejectResult = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-1',
    csrfFn: async () => 'csrf',
    apiBase: '/api/payments',
    onStatusChange: (u) => eventsFailedVerify.push(u.state),
    fetchImpl: createMockFetch({
      'POST /api/payments/create/': async () => ({
        status: 201,
        body: {
          gateway_order_id: 'order_RzpTamper',
          key_id: 'rzp_test_pub',
          amount_paise: 10000,
          currency: 'INR',
          order_number: 'IM-1',
          prefill: {},
        },
      }),
      'POST /api/payments/verify/': async () => ({
        status: 400,
        body: { detail: 'Payment signature verification failed.', verified: false },
      }),
    }),
    createRazorpayInstance: (options) => ({
      on() {},
      open() {
        options.handler({
          razorpay_order_id: 'order_RzpTamper',
          razorpay_payment_id: 'pay_Tamper',
          razorpay_signature: 'bad',
        })
      },
    }),
  })

  assert.equal(rejectResult.ok, false)
  assert.equal(rejectResult.outcome, 'verify_failed')
  assert.ok(!eventsFailedVerify.includes('captured'))
})

test('runRazorpayCheckoutFlow handles checkout dismissal, payment failure, retry, and network failures', async () => {
  const failureCalls = []
  let openAttempts = 0

  const fetchWithRetry = createMockFetch({
    'POST /api/payments/create/': async () => ({
      status: 200,
      body: {
        gateway_order_id: 'order_RzpRetry',
        key_id: 'rzp_test_pub',
        amount_paise: 2500000,
        currency: 'INR',
        order_number: 'IM-2',
        prefill: {},
      },
    }),
    'POST /api/payments/failure/': async (_url, options) => {
      failureCalls.push(JSON.parse(options.body))
      return { status: 200, body: { recorded: true, payment_status: 'failed' } }
    },
    'POST /api/payments/verify/': async () => ({
      status: 200,
      body: {
        verified: true,
        captured: true,
        order: { order_number: 'IM-2', payment_status: 'paid' },
      },
    }),
  })

  // 1. Checkout dismissal
  const dismissRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-2',
    csrfFn: async () => 'csrf',
    fetchImpl: fetchWithRetry,
    apiBase: '/api/payments',
    createRazorpayInstance: (options) => ({
      on() {},
      open() {
        options.modal.ondismiss()
      },
    }),
  })
  assert.equal(dismissRes.ok, false)
  assert.equal(dismissRes.outcome, 'dismissed')

  // 2. Payment failed event
  const failRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-2',
    csrfFn: async () => 'csrf',
    fetchImpl: fetchWithRetry,
    apiBase: '/api/payments',
    createRazorpayInstance: (options) => {
      let failedHandler = null
      return {
        on(evt, fn) {
          if (evt === 'payment.failed') failedHandler = fn
        },
        open() {
          openAttempts += 1
          failedHandler({
            error: {
              code: 'BAD_REQUEST_ERROR',
              description: 'Card declined by issuer',
              metadata: { payment_id: 'pay_Declined' },
            },
          })
        },
      }
    },
  })
  assert.equal(failRes.ok, false)
  assert.equal(failRes.outcome, 'failed')
  assert.equal(failureCalls.length, 1)
  assert.equal(failureCalls[0].razorpay_payment_id, 'pay_Declined')

  // 3. Retry succeeds
  const retryRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-2',
    csrfFn: async () => 'csrf',
    fetchImpl: fetchWithRetry,
    apiBase: '/api/payments',
    createRazorpayInstance: (options) => ({
      on() {},
      open() {
        openAttempts += 1
        options.handler({
          razorpay_order_id: 'order_RzpRetry',
          razorpay_payment_id: 'pay_RetryOk',
          razorpay_signature: 'sig_retry',
        })
      },
    }),
  })
  assert.equal(retryRes.ok, true)
  assert.equal(retryRes.captured, true)
  assert.equal(openAttempts, 2)

  // 4. Network error during create returns safe unknown outcome rather than false failed/init error
  const networkErrRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-2',
    csrfFn: async () => 'csrf',
    apiBase: '/api/payments',
    fetchImpl: async () => {
      throw new Error('Network unreachable')
    },
  })
  assert.equal(networkErrRes.ok, false)
  assert.equal(networkErrRes.outcome, 'unknown')
  assert.equal(networkErrRes.unknown, true)
  assert.match(networkErrRes.error, /timed out|Check Payment Status/i)
})

test('HTTP 504 gateway timeouts during create and verify emit neutral unknown state without showing payment failed', async () => {
  const createEvents = []
  const createTimeoutRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-504',
    csrfFn: async () => 'csrf',
    apiBase: '/api/payments',
    onStatusChange: (u) => createEvents.push(u),
    fetchImpl: async () => ({
      ok: false,
      status: 504,
      async json() {
        return {
          code: 'gateway_timeout',
          outcome_unknown: true,
          detail: 'Payment gateway timed out while creating order. Check status before retrying.',
        }
      },
    }),
  })
  assert.equal(createTimeoutRes.ok, false)
  assert.equal(createTimeoutRes.outcome, 'unknown')
  assert.equal(createTimeoutRes.unknown, true)
  assert.ok(createEvents.some((u) => u.state === 'unknown'))
  assert.ok(!createEvents.some((u) => u.state === 'failed'))

  const verifyEvents = []
  const verifyTimeoutRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-504-V',
    csrfFn: async () => 'csrf',
    apiBase: '/api/payments',
    onStatusChange: (u) => verifyEvents.push(u),
    fetchImpl: createMockFetch({
      'POST /api/payments/create/': async () => ({
        status: 201,
        body: {
          gateway_order_id: 'order_RzpTimeoutV',
          key_id: 'rzp_test_pub',
          amount_paise: 10000,
          currency: 'INR',
          order_number: 'IM-504-V',
          prefill: {},
        },
      }),
      'POST /api/payments/verify/': async () => ({
        status: 504,
        body: {
          code: 'gateway_timeout',
          outcome_unknown: true,
          detail: 'Payment gateway confirmation timed out. Do not pay twice — check status.',
        },
      }),
    }),
    createRazorpayInstance: (options) => ({
      on() {},
      open() {
        options.handler({
          razorpay_order_id: 'order_RzpTimeoutV',
          razorpay_payment_id: 'pay_TimeoutV',
          razorpay_signature: 'sig_ok',
        })
      },
    }),
  })
  assert.equal(verifyTimeoutRes.ok, false)
  assert.equal(verifyTimeoutRes.outcome, 'unknown')
  assert.equal(verifyTimeoutRes.unknown, true)
  assert.ok(verifyEvents.some((u) => u.state === 'unknown'))
  assert.ok(!verifyEvents.some((u) => u.state === 'failed'))
})

test('normalizeUpiReferenceInput accepts 12-digit and alphanumeric UPI/PhonePe refs and rejects placeholders', () => {
  assert.deepEqual(normalizeUpiReferenceInput(' 4360 1234 5678 '), {
    valid: true,
    value: '436012345678',
    error: '',
  })
  assert.deepEqual(normalizeUpiReferenceInput('t26122615301234567890'), {
    valid: true,
    value: 'T26122615301234567890',
    error: '',
  })

  for (const invalid of ['', '1234', 'PAIDNOWW', '000000000000', 'bad ref!']) {
    assert.equal(normalizeUpiReferenceInput(invalid).valid, false)
  }
})

test('submitManualUpiUtr posts normalized UTR with CSRF & guest token and keeps Pending Verification status', async () => {
  let capturedRequest = null
  const fetchMock = async (url, options = {}) => {
    capturedRequest = { url, options }
    if (options.body && JSON.parse(options.body).utr_number === 'DUPLICATE1234') {
      return {
        ok: false,
        status: 409,
        json: async () => ({
          detail: 'This UPI / UTR reference has already been submitted for another order.',
        }),
      }
    }
    return {
      ok: true,
      status: 201,
      json: async () => ({
        submitted: true,
        payment_status: 'pending_verification',
        manual_upi_payment: {
          reference: 'UPI-20261226-ABC12345',
          utr_number: 'T261226153099887766',
          status: 'pending_verification',
        },
        order: {
          order_number: 'IM-20261226-XYZ123',
          payment_status: 'pending_verification',
        },
      }),
    }
  }

  const badClientCheck = await submitManualUpiUtr('IM-20261226-XYZ123', {
    utrNumber: 'TEST1234',
    fetchImpl: fetchMock,
  })
  assert.equal(badClientCheck.ok, false)
  assert.equal(capturedRequest, null)

  const okRes = await submitManualUpiUtr('IM-20261226-XYZ123', {
    utrNumber: ' t261226153099887766 ',
    payerNote: 'Paid via PhonePe',
    guestToken: 'guest-tok-99',
    csrfFn: async () => 'csrf-tok-1',
    fetchImpl: fetchMock,
    apiBase: '/api/payments',
  })
  assert.equal(okRes.ok, true)
  assert.equal(okRes.paymentStatus, 'pending_verification')
  assert.equal(capturedRequest.url, '/api/payments/upi-qr/submit-utr/')
  assert.equal(capturedRequest.options.headers['X-Order-Access-Token'], 'guest-tok-99')
  assert.equal(capturedRequest.options.headers['X-CSRFToken'], 'csrf-tok-1')
  assert.equal(JSON.parse(capturedRequest.options.body).utr_number, 'T261226153099887766')

  const dupRes = await submitManualUpiUtr('IM-20261226-XYZ123', {
    utrNumber: 'DUPLICATE1234',
    csrfFn: async () => 'csrf-tok-1',
    fetchImpl: fetchMock,
    apiBase: '/api/payments',
  })
  assert.equal(dupRes.ok, false)
  assert.equal(dupRes.status, 409)
  assert.match(dupRes.error, /already been submitted/i)
})

function createStubDomElement(tag = 'div') {
  const listeners = new Map()
  const attrs = new Map()
  const el = {
    tagName: tag.toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    src: '',
    alt: '',
    type: '',
    name: '',
    value: '',
    placeholder: '',
    hidden: false,
    disabled: false,
    required: false,
    children: [],
    setAttribute(k, v) {
      attrs.set(k, String(v))
    },
    append(...nodes) {
      nodes.forEach((n) => {
        if (n && typeof n === 'object') el.children.push(n)
      })
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    async trigger(type, event = { preventDefault() {} }) {
      for (const fn of listeners.get(type) || []) {
        await fn(event)
      }
    },
    focus() {},
    findAll(pred, out = []) {
      if (pred(el)) out.push(el)
      el.children.forEach((c) => c.findAll?.(pred, out))
      return out
    },
  }
  return el
}

test('renderManualUpiSection shows merchant QR, exact payable amount, hides form once Pending Verification, and shows rejection feedback cleanly', () => {
  const prevDoc = globalThis.document
  globalThis.document = {
    createElement: (tag) => createStubDomElement(tag),
  }
  try {
    const nonQr = renderManualUpiSection({ payment_method: 'pay_on_delivery' })
    assert.equal(nonQr, null)

    const qrOrder = {
      order_number: 'IM-20261226-QR01',
      payment_method: 'upi_qr',
      payment_status: 'pending',
      order_status: 'pending',
      total: '19999.00',
    }
    const merchantConfig = {
      enabled: true,
      merchant_name: 'ISRA MOBILES',
      upi_id: 'isramobiles@ybl',
      qr_image_url: 'https://res.cloudinary.com/demo/image/upload/isra_mobiles/payment_qr/qr.png',
    }

    const pendingPanel = renderManualUpiSection(qrOrder, {
      merchantUpiQr: merchantConfig,
      latestManualUpi: null,
    })
    const imgs = pendingPanel.findAll((el) => el.tagName === 'IMG')
    assert.equal(imgs.length, 1)
    assert.equal(imgs[0].src, merchantConfig.qr_image_url)
    assert.equal(pendingPanel.findAll((el) => el.tagName === 'FORM').length, 1)
    const vpaCodes = pendingPanel.findAll((el) => el.className === 'manual-upi-vpa-code')
    assert.equal(vpaCodes[0].textContent, 'isramobiles@ybl')

    const awaitingReviewPanel = renderManualUpiSection(
      { ...qrOrder, payment_status: 'pending_verification' },
      {
        merchantUpiQr: merchantConfig,
        latestManualUpi: {
          reference: 'UPI-20261226-11223344',
          utr_number: 'T261226153099887766',
          expected_amount: '19999.00',
          status: 'pending_verification',
          status_display: 'Pending Verification',
        },
      }
    )
    assert.equal(awaitingReviewPanel.findAll((el) => el.tagName === 'FORM').length, 0)

    const rejectedPanel = renderManualUpiSection(
      { ...qrOrder, payment_status: 'failed' },
      {
        merchantUpiQr: merchantConfig,
        latestManualUpi: {
          reference: 'UPI-20261226-11223344',
          utr_number: '436000001111',
          status: 'rejected',
          status_display: 'Rejected',
          rejection_reason: 'UTR not found in PhonePe Business settlement.',
        },
      }
    )
    assert.equal(rejectedPanel.findAll((el) => el.tagName === 'FORM').length, 1)

    const recoveryPanel = renderManualUpiSection(
      { ...qrOrder, order_status: 'cancelled' },
      {
        merchantUpiQr: merchantConfig,
        latestManualUpi: {
          reference: 'UPI-20261226-99887766',
          utr_number: '436099887766',
          status: 'needs_recovery',
          status_display: 'Late Payment (Recovery Needed)',
        },
      }
    )
    assert.equal(recoveryPanel.findAll((el) => el.tagName === 'FORM').length, 0)
    const recoveryBanner = recoveryPanel.findAll(
      (el) => el.className === 'payment-status-banner is-state-expired'
    )
    assert.equal(recoveryBanner.length, 1)
    assert.match(recoveryBanner[0].textContent, /manual recovery review/i)

    const resolvedPanel = renderManualUpiSection(
      { ...qrOrder, order_status: 'cancelled' },
      {
        merchantUpiQr: merchantConfig,
        latestManualUpi: {
          reference: 'UPI-20261226-99887766',
          utr_number: '436099887766',
          status: 'recovery_resolved',
          status_display: 'Late Payment Recovery Resolved',
        },
      }
    )
    assert.equal(resolvedPanel.findAll((el) => el.tagName === 'FORM').length, 0)
    const resolvedBanner = resolvedPanel.findAll(
      (el) => el.className === 'payment-status-banner is-state-info'
    )
    assert.equal(resolvedBanner.length, 1)
    assert.match(resolvedBanner[0].textContent, /resolved/i)
  } finally {
    globalThis.document = prevDoc
  }
})

test('submitManualUpiUtr propagates HTTP 410 expired recovery payload cleanly', async () => {
  const result = await submitManualUpiUtr('IM-20261226-EXP1', {
    utrNumber: '436088887777',
    guestToken: 'guest-tok-1',
    csrfFn: async () => 'csrf-tok',
    fetchImpl: async () => ({
      ok: false,
      status: 410,
      async json() {
        return {
          code: 'order_payment_expired',
          detail: 'Payment window expired; late reference flagged for manual recovery.',
          manual_upi_payment: {
            reference: 'UPI-20261226-EXP1',
            utr_number: '436088887777',
            status: 'needs_recovery',
          },
          order: {
            order_number: 'IM-20261226-EXP1',
            order_status: 'cancelled',
            payment_status: 'pending',
          },
        }
      },
    }),
  })

  assert.equal(result.ok, false)
  assert.equal(result.status, 410)
  assert.equal(result.expired, true)
  assert.equal(result.code, 'order_payment_expired')
  assert.equal(result.manualUpiPayment?.status, 'needs_recovery')
  assert.equal(result.order?.order_status, 'cancelled')
})
