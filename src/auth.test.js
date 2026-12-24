import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyNavbarAuthState,
  buildLoginRedirectUrl,
  extractApiError,
  fetchCurrentCustomer,
  getCsrfToken,
  readCookie,
  resetAuthCache,
  resolveSafeRedirect,
} from './auth.js'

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
      json: async () => ({ mobile_number: '9876543210', email: '' }),
    }
  }

  const [first, second] = await Promise.all([
    fetchCurrentCustomer(),
    fetchCurrentCustomer(),
  ])
  const third = await fetchCurrentCustomer()

  assert.equal(callCount, 1)
  assert.equal(first.mobile_number, '9876543210')
  assert.equal(second.mobile_number, '9876543210')
  assert.equal(third.mobile_number, '9876543210')

  await fetchCurrentCustomer({ force: true })
  assert.equal(callCount, 2)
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

  applyNavbarAuthState(fakeRoot, { mobile_number: '9876543210' })
  assert.equal(link.textContent, 'My Account')
  assert.equal(link.href, '/account/')
  assert.equal(classes.has('is-authenticated'), true)
})
