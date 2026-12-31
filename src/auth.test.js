import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyNavbarAuthState,
  authenticateWithGoogle,
  buildLoginRedirectUrl,
  extractApiError,
  fetchAuthConfig,
  fetchCurrentCustomer,
  getCsrfToken,
  linkGoogleAccount,
  readCookie,
  requestEmailChangeOtp,
  requestOtp,
  resetAuthCache,
  resolveSafeRedirect,
  updateCustomerMobile,
  updateCustomerProfile,
  verifyEmailChangeOtp,
  verifyOtp,
} from './auth.js'
import {
  mountGoogleSignInButton,
  resetGoogleSignInLoaderForTests,
} from './googleSignIn.js'

test('resolveSafeRedirect and buildLoginRedirectUrl prevent open redirects', () => {
  assert.equal(resolveSafeRedirect('/checkout/'), '/checkout/')
  assert.equal(resolveSafeRedirect('/account/'), '/account/')
  assert.equal(resolveSafeRedirect('/my-orders/IM-123/'), '/my-orders/IM-123/')
  assert.equal(resolveSafeRedirect(''), '/')
  assert.equal(resolveSafeRedirect(null), '/')
  assert.equal(resolveSafeRedirect('/login/'), '/')
  assert.equal(resolveSafeRedirect('/login/?next=/checkout/'), '/')
  assert.equal(resolveSafeRedirect('https://evil.example.com/phish'), '/')
  assert.equal(resolveSafeRedirect('//evil.example.com'), '/')
  assert.equal(resolveSafeRedirect('javascript:alert(1)'), '/')

  assert.equal(buildLoginRedirectUrl('/account/'), '/login/?next=%2Faccount%2F')
  assert.equal(buildLoginRedirectUrl('/my-orders/'), '/login/?next=%2Fmy-orders%2F')
  assert.equal(buildLoginRedirectUrl('//evil.com'), '/login/?next=%2F')
  assert.equal(buildLoginRedirectUrl('/login/'), '/login/')
})

test('extractApiError picks detail or first field error cleanly', () => {
  assert.equal(extractApiError({ detail: 'Invalid OTP.' }, 'Fallback'), 'Invalid OTP.')
  assert.equal(
    extractApiError({ email: ['Enter a valid email address.'] }, 'Fallback'),
    'Enter a valid email address.'
  )
  assert.equal(
    extractApiError({ mobile_number: ['Invalid mobile number.'] }, 'Fallback'),
    'Invalid mobile number.'
  )
  assert.equal(extractApiError({}, 'Fallback'), 'Fallback')
})

test('readCookie and getCsrfToken read cookies or fetch /api/auth/csrf/', async () => {
  resetAuthCache()
  globalThis.document = {
    cookie: 'other=1; csrftoken=abc123token',
  }
  assert.equal(readCookie('csrftoken'), 'abc123token')
  assert.equal(await getCsrfToken(), 'abc123token')

  // Fallback to CSRF endpoint when cookie isn't directly readable
  globalThis.document = { cookie: '' }
  globalThis.fetch = async (url) => {
    assert.match(url, /\/api\/auth\/csrf\/$/)
    return {
      ok: true,
      json: async () => ({ csrfToken: 'fetched-csrf-token' }),
    }
  }
  assert.equal(await getCsrfToken(true), 'fetched-csrf-token')
})

test('fetchCurrentCustomer caches in-flight/resolved customer to avoid duplicate /me/ requests', async () => {
  resetAuthCache()
  let callCount = 0
  globalThis.fetch = async () => {
    callCount += 1
    return {
      ok: true,
      json: async () => ({ email: 'customer@gmail.com', mobile_number: '' }),
    }
  }

  const [first, second] = await Promise.all([
    fetchCurrentCustomer(),
    fetchCurrentCustomer(),
  ])
  const third = await fetchCurrentCustomer()

  assert.equal(callCount, 1)
  assert.equal(first.email, 'customer@gmail.com')
  assert.equal(second.email, 'customer@gmail.com')
  assert.equal(third.email, 'customer@gmail.com')

  await fetchCurrentCustomer({ force: true })
  assert.equal(callCount, 2)
})

test('requestOtp, verifyOtp, and updateCustomerMobile send email OTP and optional contact mobile payloads', async () => {
  resetAuthCache()
  globalThis.document = { cookie: 'csrftoken=csrf-test-token' }
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body || '{}') })
    if (url.endsWith('/request-otp/')) {
      return { ok: true, status: 200, json: async () => ({ cooldown_seconds: 60 }) }
    }
    if (url.endsWith('/verify-otp/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          customer: { email: 'user@gmail.com', mobile_number: '' },
          is_new_customer: true,
        }),
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ email: 'user@gmail.com', mobile_number: '9876543210' }),
    }
  }

  await requestOtp('user@gmail.com')
  await verifyOtp('user@gmail.com', '123456')
  await updateCustomerMobile('9876543210')

  assert.equal(calls.length, 3)
  assert.deepEqual(calls[0].body, { email: 'user@gmail.com' })
  assert.deepEqual(calls[1].body, { email: 'user@gmail.com', otp: '123456' })
  assert.deepEqual(calls[2].body, { mobile_number: '9876543210' })
})

test('updateCustomerProfile, requestEmailChangeOtp, and verifyEmailChangeOtp handle profile and email updates', async () => {
  resetAuthCache()
  globalThis.document = { cookie: 'csrftoken=csrf-test-token' }
  const calls = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url, method: init.method, body: JSON.parse(init.body || '{}') })
    if (url.endsWith('/me/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          name: 'Syed Farhan',
          email: 'user@gmail.com',
          mobile_number: '9876543210',
        }),
      }
    }
    if (url.endsWith('/me/email/request-otp/')) {
      return { ok: true, status: 200, json: async () => ({ cooldown_seconds: 60 }) }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        detail: 'Email address verified and updated.',
        customer: {
          name: 'Syed Farhan',
          email: 'new@gmail.com',
          mobile_number: '9876543210',
        },
      }),
    }
  }

  await updateCustomerProfile({ name: 'Syed Farhan', mobile_number: '9876543210' })
  await requestEmailChangeOtp('new@gmail.com')
  const verifyRes = await verifyEmailChangeOtp('new@gmail.com', '654321')

  assert.equal(calls.length, 3)
  assert.deepEqual(calls[0].body, { name: 'Syed Farhan', mobile_number: '9876543210' })
  assert.match(calls[1].url, /\/api\/auth\/me\/email\/request-otp\/$/)
  assert.deepEqual(calls[1].body, { email: 'new@gmail.com' })
  assert.match(calls[2].url, /\/api\/auth\/me\/email\/verify\/$/)
  assert.deepEqual(calls[2].body, { email: 'new@gmail.com', otp: '654321' })
  assert.equal(verifyRes.data.customer.email, 'new@gmail.com')
})

test('applyNavbarAuthState toggles Login vs My Account link cleanly', () => {
  const attrs = {}
  const classes = new Set()
  const link = {
    textContent: '',
    href: '',
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => {
      attrs[k] = v
    },
  }
  const fakeRoot = {
    querySelector: (s) => (s === '.auth-nav-link' ? link : null),
  }

  globalThis.window = { location: { pathname: '/products/s22/', search: '' } }
  applyNavbarAuthState(fakeRoot, null)
  assert.equal(link.textContent, 'Login')
  assert.equal(link.href, '/login/?next=%2Fproducts%2Fs22%2F')
  assert.equal(classes.has('is-authenticated'), false)

  applyNavbarAuthState(fakeRoot, { email: 'customer@gmail.com', mobile_number: '' })
  assert.equal(link.textContent, 'My Account')
  assert.equal(link.href, '/account/')
  assert.equal(classes.has('is-authenticated'), true)
})

test('fetchAuthConfig, authenticateWithGoogle, and linkGoogleAccount send expected CSRF-protected requests', async () => {
  resetAuthCache()
  globalThis.document = { cookie: 'csrftoken=google-csrf-token' }
  const calls = []

  globalThis.fetch = async (url, init = {}) => {
    calls.push({
      url,
      method: init.method || 'GET',
      headers: init.headers || {},
      body: init.body ? JSON.parse(init.body) : null,
    })
    if (url.endsWith('/config/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          google_sign_in_enabled: true,
          google_oauth_client_id: 'client-123.apps.googleusercontent.com',
          email_otp_enabled: true,
        }),
      }
    }
    if (url.endsWith('/auth/google/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          customer: {
            email: 'guser@gmail.com',
            is_email_verified: true,
            has_google_linked: true,
            mobile_number: '',
          },
          is_new_customer: true,
        }),
      }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({
        detail: 'Google account linked successfully.',
        customer: {
          email: 'guser@gmail.com',
          is_email_verified: true,
          has_google_linked: true,
          mobile_number: '',
        },
      }),
    }
  }

  const cfg = await fetchAuthConfig()
  assert.equal(cfg.google_sign_in_enabled, true)
  assert.equal(cfg.google_oauth_client_id, 'client-123.apps.googleusercontent.com')

  const authRes = await authenticateWithGoogle('mock.google.jwt.credential')
  assert.equal(authRes.ok, true)
  assert.equal(authRes.data.customer.has_google_linked, true)

  const linkRes = await linkGoogleAccount('mock.google.link.jwt')
  assert.equal(linkRes.ok, true)
  assert.equal(calls.length, 3)
  assert.equal(calls[1].headers['X-CSRFToken'], 'google-csrf-token')
  assert.deepEqual(calls[1].body, { credential: 'mock.google.jwt.credential' })
  assert.match(calls[2].url, /\/api\/auth\/me\/google\/link\/$/)
  assert.equal(calls[2].headers['X-CSRFToken'], 'google-csrf-token')
})

test('mountGoogleSignInButton initializes Google Identity Services and forwards credentials', async () => {
  resetGoogleSignInLoaderForTests()
  let capturedConfig = null
  let renderedOptions = null
  const receivedCredentials = []
  const errors = []

  globalThis.window = {
    google: {
      accounts: {
        id: {
          initialize: (cfg) => {
            capturedConfig = cfg
          },
          renderButton: (_el, opts) => {
            renderedOptions = opts
          },
        },
      },
    },
  }
  globalThis.document = {}

  const fakeContainer = {
    isConnected: true,
    clientWidth: 360,
    replaceChildren: () => {},
  }

  const ok = await mountGoogleSignInButton({
    container: fakeContainer,
    clientId: 'client-123.apps.googleusercontent.com',
    text: 'continue_with',
    onCredential: (cred) => receivedCredentials.push(cred),
    onError: (msg) => errors.push(msg),
  })

  assert.equal(ok, true)
  assert.equal(capturedConfig.client_id, 'client-123.apps.googleusercontent.com')
  assert.equal(renderedOptions.text, 'continue_with')
  assert.equal(renderedOptions.logo_alignment, 'center')
  assert.equal(renderedOptions.width, 360)

  capturedConfig.callback({ credential: '' })
  assert.equal(errors.length, 1)

  capturedConfig.callback({ credential: 'valid.google.id_token' })
  assert.deepEqual(receivedCredentials, ['valid.google.id_token'])
})
