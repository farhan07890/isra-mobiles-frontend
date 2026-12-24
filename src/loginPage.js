import './style.css'
import {
  extractApiError,
  fetchCurrentCustomer,
  initAuthNavbar,
  logoutCustomer,
  requestOtp,
  resolveSafeRedirect,
  updateCustomerEmail,
  verifyOtp,
} from './auth.js'
import { initCartSync } from './cart.js'
import { normalizeIndianMobile } from './checkoutHelpers.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function renderLoginPage(container, initialCustomer = null, nextPath = '/') {
  if (!container) {
    return
  }

  const state = {
    step: initialCustomer ? 'authenticated' : 'mobile',
    mobileNumber: initialCustomer?.mobile_number || '',
    customer: initialCustomer,
    cooldownRemaining: 0,
    isSubmitting: false,
    timerId: null,
  }

  function stopCountdown() {
    if (state.timerId !== null) {
      clearInterval(state.timerId)
      state.timerId = null
    }
  }

  function startCountdown(seconds = 60) {
    stopCountdown()
    state.cooldownRemaining = Math.max(0, Number(seconds) || 0)

    const updateButton = () => {
      const resendBtn = container.querySelector('#resendOtpButton')
      if (!resendBtn) {
        return
      }
      if (state.cooldownRemaining > 0) {
        resendBtn.disabled = true
        resendBtn.textContent = `Resend OTP in ${state.cooldownRemaining}s`
      } else {
        resendBtn.disabled = state.isSubmitting
        resendBtn.textContent = 'Resend OTP'
      }
    }

    updateButton()

    if (state.cooldownRemaining > 0) {
      state.timerId = setInterval(() => {
        state.cooldownRemaining = Math.max(0, state.cooldownRemaining - 1)
        updateButton()
        if (state.cooldownRemaining <= 0) {
          stopCountdown()
        }
      }, 1000)
    }
  }

  function showMessage(message, isError = true) {
    const banner = container.querySelector('#authMessageBanner')
    if (!banner) return
    if (!message) {
      banner.hidden = true
      banner.textContent = ''
      banner.classList.remove('is-error', 'is-success')
      return
    }
    banner.hidden = false
    banner.textContent = message
    banner.classList.toggle('is-error', isError)
    banner.classList.toggle('is-success', !isError)
  }

  function render() {
    stopCountdown()
    container.replaceChildren()

    const card = document.createElement('div')
    card.className = 'auth-card'

    if (state.step === 'authenticated' && state.customer) {
      card.innerHTML = `
        <span class="eyebrow">CUSTOMER ACCOUNT</span>
        <h1>You're signed in.</h1>
        <p class="auth-subtitle">
          Authenticated via mobile OTP as <strong>+91 ${state.customer.mobile_number}</strong>.
        </p>

        <div id="authMessageBanner" class="auth-message" role="status" aria-live="polite" hidden></div>

        <form id="emailUpdateForm" class="auth-form" novalidate>
          <div class="form-field">
            <label for="customerEmailInput">Email Address (Optional)</label>
            <input
              id="customerEmailInput"
              name="email"
              type="email"
              autocomplete="email"
              placeholder="Add an optional email address"
            />
          </div>
          <button type="submit" id="saveEmailButton" class="button button-dark auth-submit-button">
            Save Email
          </button>
        </form>

        <div class="auth-authenticated-actions">
          <a href="/" class="button button-light">Back to store ↗</a>
          <button type="button" id="logoutButton" class="button button-light auth-logout-button">
            Log out
          </button>
        </div>
      `

      container.append(card)

      const emailInput = card.querySelector('#customerEmailInput')
      emailInput.value = state.customer.email || ''

      const emailForm = card.querySelector('#emailUpdateForm')
      const saveEmailBtn = card.querySelector('#saveEmailButton')
      const logoutBtn = card.querySelector('#logoutButton')

      emailForm.addEventListener('submit', async (event) => {
        event.preventDefault()
        if (state.isSubmitting) return

        const email = emailInput.value.trim()
        if (email && !EMAIL_REGEX.test(email)) {
          showMessage('Enter a valid email address or leave it blank.', true)
          return
        }

        state.isSubmitting = true
        saveEmailBtn.disabled = true
        saveEmailBtn.textContent = 'Saving...'
        showMessage('')

        try {
          const result = await updateCustomerEmail(email)
          if (!result.ok) {
            showMessage(
              extractApiError(result.data, 'Unable to update email address.'),
              true
            )
            return
          }
          state.customer = result.data
          showMessage(
            email
              ? 'Email address updated.'
              : 'Optional email address cleared.',
            false
          )
        } catch {
          showMessage('Unable to connect to the server. Please try again.', true)
        } finally {
          state.isSubmitting = false
          saveEmailBtn.disabled = false
          saveEmailBtn.textContent = 'Save Email'
        }
      })

      logoutBtn.addEventListener('click', async () => {
        if (state.isSubmitting) return
        state.isSubmitting = true
        logoutBtn.disabled = true
        logoutBtn.textContent = 'Logging out...'

        try {
          await logoutCustomer()
          state.customer = null
          state.mobileNumber = ''
          state.step = 'mobile'
          render()
          initAuthNavbar(document)
        } catch {
          showMessage('Unable to log out right now. Please try again.', true)
          logoutBtn.disabled = false
          logoutBtn.textContent = 'Log out'
        } finally {
          state.isSubmitting = false
        }
      })
      return
    }

    if (state.step === 'mobile') {
      card.innerHTML = `
        <span class="eyebrow">PASSWORDLESS SIGN IN</span>
        <h1>Sign in with your mobile.</h1>
        <p class="auth-subtitle">
          Enter your Indian mobile number. New customers get an account automatically — no password needed.
        </p>

        <div id="authMessageBanner" class="auth-message" role="alert" aria-live="polite" hidden></div>

        <form id="requestOtpForm" class="auth-form" novalidate>
          <div class="form-field">
            <label for="authMobileInput">Mobile Number</label>
            <div class="mobile-input-group">
              <span class="country-code-prefix" aria-hidden="true">+91</span>
              <input
                id="authMobileInput"
                name="mobile_number"
                type="tel"
                inputmode="numeric"
                autocomplete="tel-national"
                maxlength="14"
                required
                placeholder="10-digit mobile number"
              />
            </div>
          </div>

          <button type="submit" id="requestOtpButton" class="button button-dark auth-submit-button">
            Continue
          </button>
        </form>

        <p class="auth-footnote">
          Email is optional and never required to sign in or place orders.
        </p>
      `

      container.append(card)

      const mobileInput = card.querySelector('#authMobileInput')
      mobileInput.value = state.mobileNumber

      const form = card.querySelector('#requestOtpForm')
      const submitBtn = card.querySelector('#requestOtpButton')

      form.addEventListener('submit', async (event) => {
        event.preventDefault()
        if (state.isSubmitting) return
        showMessage('')

        const check = normalizeIndianMobile(mobileInput.value)
        if (!check.valid) {
          showMessage(check.error, true)
          return
        }

        state.isSubmitting = true
        submitBtn.disabled = true
        submitBtn.textContent = 'Sending OTP...'

        try {
          const result = await requestOtp(check.value)
          if (!result.ok) {
            showMessage(
              extractApiError(result.data, 'Unable to send OTP. Please try again.'),
              true
            )
            return
          }

          state.mobileNumber = check.value
          state.step = 'otp'
          const cooldown = result.data?.cooldown_seconds ?? 60
          render()
          startCountdown(cooldown)
        } catch {
          showMessage('Unable to connect to the server. Please try again.', true)
        } finally {
          state.isSubmitting = false
          if (state.step === 'mobile') {
            submitBtn.disabled = false
            submitBtn.textContent = 'Continue'
          }
        }
      })
      return
    }

    // Step 2: Verify OTP
    card.innerHTML = `
      <span class="eyebrow">ENTER VERIFICATION CODE</span>
      <h1>Verify your mobile.</h1>
      <p class="auth-subtitle">
        Enter the 6-digit OTP sent to <strong>+91 ${state.mobileNumber}</strong>.
      </p>

      <div id="authMessageBanner" class="auth-message" role="alert" aria-live="polite" hidden></div>

      <form id="verifyOtpForm" class="auth-form" novalidate>
        <div class="form-field">
          <label for="authOtpInput">6-Digit OTP</label>
          <input
            id="authOtpInput"
            name="otp"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            maxlength="6"
            required
            placeholder="Enter 6-digit code"
            class="otp-code-input"
          />
        </div>

        <button type="submit" id="verifyOtpButton" class="button button-dark auth-submit-button">
          Verify
        </button>
      </form>

      <div class="auth-step-actions">
        <button type="button" id="resendOtpButton" class="auth-text-button" disabled>
          Resend OTP
        </button>
        <button type="button" id="changeMobileButton" class="auth-text-button">
          Change mobile number
        </button>
      </div>

      <p class="auth-footnote">
        In local development, check the Django server console output for your OTP.
      </p>
    `

    container.append(card)

    const otpInput = card.querySelector('#authOtpInput')
    const verifyForm = card.querySelector('#verifyOtpForm')
    const verifyBtn = card.querySelector('#verifyOtpButton')
    const resendBtn = card.querySelector('#resendOtpButton')
    const changeBtn = card.querySelector('#changeMobileButton')

    verifyForm.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (state.isSubmitting) return
      showMessage('')

      const otpCode = otpInput.value.trim()
      if (!/^\d{6}$/.test(otpCode)) {
        showMessage('Enter a valid 6-digit OTP.', true)
        return
      }

      state.isSubmitting = true
      verifyBtn.disabled = true
      verifyBtn.textContent = 'Verifying...'

      try {
        const result = await verifyOtp(state.mobileNumber, otpCode)
        if (!result.ok) {
          showMessage(
            extractApiError(result.data, 'OTP verification failed. Please try again.'),
            true
          )
          verifyBtn.disabled = false
          verifyBtn.textContent = 'Verify'
          return
        }

        stopCountdown()
        window.location.href = resolveSafeRedirect(nextPath)
      } catch {
        showMessage('Unable to connect to the server. Please try again.', true)
        verifyBtn.disabled = false
        verifyBtn.textContent = 'Verify'
      } finally {
        state.isSubmitting = false
      }
    })

    resendBtn.addEventListener('click', async () => {
      if (state.isSubmitting || state.cooldownRemaining > 0) return
      showMessage('')
      state.isSubmitting = true
      resendBtn.disabled = true
      resendBtn.textContent = 'Sending...'

      try {
        const result = await requestOtp(state.mobileNumber)
        if (!result.ok) {
          showMessage(
            extractApiError(result.data, 'Unable to resend OTP right now.'),
            true
          )
          if (result.data?.retry_after) {
            startCountdown(result.data.retry_after)
          } else {
            resendBtn.disabled = false
            resendBtn.textContent = 'Resend OTP'
          }
          return
        }

        showMessage(`A new OTP has been sent to +91 ${state.mobileNumber}.`, false)
        startCountdown(result.data?.cooldown_seconds ?? 60)
      } catch {
        showMessage('Unable to connect to the server. Please try again.', true)
        resendBtn.disabled = false
        resendBtn.textContent = 'Resend OTP'
      } finally {
        state.isSubmitting = false
      }
    })

    changeBtn.addEventListener('click', () => {
      if (state.isSubmitting) return
      stopCountdown()
      state.step = 'mobile'
      render()
    })
  }

  render()
  return {
    getState: () => state,
    cleanup: stopCountdown,
  }
}

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section auth-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <span>Sign In</span>
        </nav>

        <div id="loginContainer">
          <div class="orders-state-box">
            <p class="auth-loading">Checking customer session…</p>
          </div>
        </div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)
    initCartSync()

    const params = new URLSearchParams(window.location.search || '')
    const nextPath = resolveSafeRedirect(params.get('next'))
    const loginContainer = document.querySelector('#loginContainer')

    fetchCurrentCustomer().then((customer) => {
      if (customer) {
        window.location.href = nextPath !== '/' ? nextPath : '/account/'
        return
      }
      renderLoginPage(loginContainer, null, nextPath)
      initAuthNavbar(document)
    })
  }
}
