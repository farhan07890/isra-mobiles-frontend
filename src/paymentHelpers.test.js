import test from 'node:test'
import assert from 'node:assert/strict'
import { runRazorpayCheckoutFlow } from './paymentHelpers.js'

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

  // 4. Network error during create
  const networkErrRes = await runRazorpayCheckoutFlow({
    orderNumber: 'IM-2',
    csrfFn: async () => 'csrf',
    apiBase: '/api/payments',
    fetchImpl: async () => {
      throw new Error('Network unreachable')
    },
  })
  assert.equal(networkErrRes.ok, false)
  assert.equal(networkErrRes.outcome, 'init_error')
  assert.match(networkErrRes.error, /Network error/i)
})
