import './style.css'
import {
  authenticateWithGoogle,
  extractApiError,
  fetchAuthConfig,
  fetchCurrentCustomer,
  initAuthNavbar,
  logoutCustomer,
  requestOtp,
  resolveSafeRedirect,
  updateCustomerMobile,
  verifyOtp,
} from './auth.js'
import { initCartSync } from './cart.js'
import { normalizeIndianMobile } from './checkoutHelpers.js'
import { mountGoogleSignInButton } from './googleSignIn.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function renderLoginPage(container, initialCustomer = null, nextPath = '/') {
  if (!container) {
    return
  }

  const state = {
    step: initialCustomer ? 'authenticated' : 'email',
    email: initialCustomer?.email || '',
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
          Signed in as <strong id="authIdentityDisplay"></strong>.
        </p>

        <div id="authMessageBanner" class="auth-message" role="status" aria-live="polite" hidden></div>

        <form id="mobileUpdateForm" class="auth-form" novalidate>
          <div class="form-field">
            <label for="customerMobileInput">Contact Mobile Number (Optional for profile, required at checkout)</label>
            <div class="mobile-input-group">
              <span class="country-code-prefix" aria-hidden="true">+91</span>
              <input
                id="customerMobileInput"
                name="mobile_number"
                type="tel"
                inputmode="numeric"
                autocomplete="tel-national"
                maxlength="14"
                placeholder="10-digit mobile number"
              />
            </div>
          </div>
          <button type="submit" id="saveMobileButton" class="button button-dark auth-submit-button">
            Save Mobile Number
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

      const identityEl = card.querySelector('#authIdentityDisplay')
      identityEl.textContent =
        state.customer.email || `+91 ${state.customer.mobile_number}`

      const mobileInput = card.querySelector('#customerMobileInput')
      mobileInput.value = state.customer.mobile_number || ''

      const mobileForm = card.querySelector('#mobileUpdateForm')
      const saveMobileBtn = card.querySelector('#saveMobileButton')
      const logoutBtn = card.querySelector('#logoutButton')

      mobileForm.addEventListener('submit', async (event) => {
        event.preventDefault()
        if (state.isSubmitting) return

        const rawMobile = mobileInput.value.trim()
        let normalizedValue = ''
        if (rawMobile) {
          const check = normalizeIndianMobile(rawMobile)
          if (!check.valid) {
            showMessage(check.error, true)
            return
          }
          normalizedValue = check.value
        }

        state.isSubmitting = true
        saveMobileBtn.disabled = true
        saveMobileBtn.textContent = 'Saving...'
        showMessage('')

        try {
          const result = await updateCustomerMobile(normalizedValue)
          if (!result.ok) {
            showMessage(
              extractApiError(result.data, 'Unable to update mobile number.'),
              true
            )
            return
          }
          state.customer = result.data
          mobileInput.value = state.customer.mobile_number || ''
          showMessage(
            normalizedValue
              ? 'Contact mobile number saved.'
              : 'Saved mobile number cleared.',
            false
          )
        } catch {
          showMessage('Unable to connect to the server. Please try again.', true)
        } finally {
          state.isSubmitting = false
          saveMobileBtn.disabled = false
          saveMobileBtn.textContent = 'Save Mobile Number'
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
          state.email = ''
          state.step = 'email'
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

    if (state.step === 'email') {
      const isCheckoutRedirect =
        nextPath === '/checkout' || nextPath.startsWith('/checkout/')
      const subtitleCopy = isCheckoutRedirect
        ? 'Sign in with Google or receive a 6-digit email OTP to continue to checkout. Your shopping bag stays saved.'
        : 'Continue with your Google account or receive a 6-digit verification code by email.'
      card.innerHTML = `
        <span class="eyebrow">CUSTOMER SIGN IN</span>
        <h1>Sign in to ISRA MOBILES.</h1>
        <p class="auth-subtitle"></p>

        <div id="authMessageBanner" class="auth-message" role="alert" aria-live="polite" hidden></div>

        <section id="googleSignInSection" class="auth-google-section">
          <div id="googleSignInShell" class="auth-google-shell is-loading">
            <div id="googleSignInMount" class="auth-google-button-wrap"></div>
            <p id="googleSignInStatus" class="auth-google-hint">Loading Google Sign-In…</p>
          </div>
        </section>

        <div id="authMethodDivider" class="auth-divider">
          <span>OR CONTINUE WITH EMAIL OTP</span>
        </div>

        <form id="requestOtpForm" class="auth-form" novalidate>
          <div class="form-field">
            <label for="authEmailInput">Email Address</label>
            <input
              id="authEmailInput"
              name="email"
              type="email"
              inputmode="email"
              autocomplete="email"
              maxlength="254"
              required
              placeholder="you@gmail.com"
            />
          </div>

          <button type="submit" id="requestOtpButton" class="button button-dark auth-submit-button">
            Send OTP Code
          </button>
        </form>

        <p class="auth-footnote">
          We only ask for your mobile number at checkout so we can contact you about your order.
        </p>
      `

      container.append(card)

      const subtitleEl = card.querySelector('.auth-subtitle')
      if (subtitleEl) {
        subtitleEl.textContent = subtitleCopy
      }

      const emailInput = card.querySelector('#authEmailInput')
      emailInput.value = state.email

      const googleSection = card.querySelector('#googleSignInSection')
      const googleShell = card.querySelector('#googleSignInShell')
      const googleMount = card.querySelector('#googleSignInMount')
      const googleStatusEl = card.querySelector('#googleSignInStatus')
      const dividerEl = card.querySelector('#authMethodDivider')
      const form = card.querySelector('#requestOtpForm')
      const submitBtn = card.querySelector('#requestOtpButton')

      function renderGoogleSetupNotice(reasonText) {
        googleShell.classList.remove('is-ready', 'is-loading', 'is-verifying')
        googleShell.classList.add('is-unconfigured')
        googleMount.replaceChildren()
        googleStatusEl.hidden = true
        googleStatusEl.textContent = ''

        const notice = document.createElement('div')
        notice.className = 'auth-google-unavailable'
        notice.setAttribute('role', 'status')
        notice.innerHTML = `
          <div class="auth-google-unavailable-head">
            <span class="auth-google-unavailable-dot" aria-hidden="true"></span>
            <strong class="auth-google-unavailable-title">Continue with Google (Setup Pending)</strong>
          </div>
          <p class="auth-google-unavailable-copy"></p>
        `
        notice.querySelector('.auth-google-unavailable-copy').textContent = reasonText
        googleMount.append(notice)
      }

      async function handleGoogleCredential(credential) {
        if (state.isSubmitting) return
        state.isSubmitting = true
        emailInput.disabled = true
        submitBtn.disabled = true
        googleShell.classList.add('is-verifying')
        googleStatusEl.hidden = false
        googleStatusEl.textContent = 'Verifying Google sign-in…'
        showMessage('Signing in with Google…', false)

        try {
          const result = await authenticateWithGoogle(credential)
          if (!result.ok) {
            const code = result.data?.code
            if (code === 'google_link_required') {
              showMessage(
                extractApiError(
                  result.data,
                  'An existing account uses this email. Sign in with Email OTP below first, then link Google from My Account.'
                ),
                true
              )
              emailInput.focus()
            } else {
              showMessage(
                extractApiError(
                  result.data,
                  'Google sign-in could not be completed. You can sign in using Email OTP below.'
                ),
                true
              )
            }
            return
          }

          showMessage('Signed in with Google. Redirecting…', false)
          stopCountdown()
          window.location.href = resolveSafeRedirect(nextPath)
        } catch {
          showMessage(
            'Unable to reach the server for Google sign-in. You can use Email OTP below.',
            true
          )
        } finally {
          state.isSubmitting = false
          emailInput.disabled = false
          submitBtn.disabled = false
          googleShell.classList.remove('is-verifying')
          googleStatusEl.hidden = true
          googleStatusEl.textContent = ''
        }
      }

      fetchAuthConfig().then(async (authConfig) => {
        if (state.step !== 'email' || !googleSection.isConnected) {
          return
        }
        if (
          !authConfig?.google_sign_in_enabled ||
          !authConfig?.google_oauth_client_id
        ) {
          renderGoogleSetupNotice(
            'Google Sign-In activates here once your Google OAuth Client ID is configured. Use Email OTP below in the meantime.'
          )
          return
        }
        googleShell.classList.remove('is-unconfigured', 'is-loading')
        googleStatusEl.hidden = false
        googleStatusEl.textContent = 'Loading Google Sign-In…'

        const mounted = await mountGoogleSignInButton({
          container: googleMount,
          clientId: authConfig.google_oauth_client_id,
          text: 'continue_with',
          onCredential: handleGoogleCredential,
          onError: (errMsg) => {
            renderGoogleSetupNotice(
              errMsg ||
                'Google Sign-In could not be loaded right now. Use Email OTP below to continue.'
            )
          },
        })
        if (mounted) {
          googleShell.classList.add('is-ready')
          googleStatusEl.hidden = true
          googleStatusEl.textContent = ''
        }
      })

      form.addEventListener('submit', async (event) => {
        event.preventDefault()
        if (state.isSubmitting) return
        showMessage('')

        const cleanedEmail = emailInput.value.trim().toLowerCase()
        if (!cleanedEmail || !EMAIL_REGEX.test(cleanedEmail)) {
          showMessage('Enter a valid Gmail or email address.', true)
          return
        }

        state.isSubmitting = true
        submitBtn.disabled = true
        submitBtn.classList.add('is-submitting')
        submitBtn.textContent = 'Sending OTP...'

        try {
          const result = await requestOtp(cleanedEmail)
          if (!result.ok) {
            showMessage(
              extractApiError(result.data, 'Unable to send OTP. Please try again.'),
              true
            )
            return
          }

          state.email = cleanedEmail
          state.step = 'otp'
          const cooldown = result.data?.cooldown_seconds ?? 60
          render()
          startCountdown(cooldown)
        } catch {
          showMessage('Unable to connect to the server. Please try again.', true)
        } finally {
          state.isSubmitting = false
          if (state.step === 'email') {
            submitBtn.disabled = false
            submitBtn.classList.remove('is-submitting')
            submitBtn.textContent = 'Send OTP Code'
          }
        }
      })
      return
    }

    // Step 2: Verify OTP
    card.innerHTML = `
      <span class="eyebrow">ENTER VERIFICATION CODE</span>
      <h1>Check your email inbox.</h1>
      <p class="auth-subtitle">
        Enter the 6-digit verification code sent to <strong id="otpSentEmailDisplay"></strong>.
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
          Verify &amp; Continue
        </button>
      </form>

      <div class="auth-step-actions">
        <button type="button" id="resendOtpButton" class="auth-text-button" disabled>
          Resend OTP
        </button>
        <button type="button" id="changeEmailButton" class="auth-text-button">
          Change email address
        </button>
      </div>

      <p class="auth-footnote">
        Check your Inbox or Spam folder. In local development, the OTP is printed in the Django console.
      </p>
    `

    container.append(card)

    const sentEmailEl = card.querySelector('#otpSentEmailDisplay')
    sentEmailEl.textContent = state.email

    const otpInput = card.querySelector('#authOtpInput')
    const verifyForm = card.querySelector('#verifyOtpForm')
    const verifyBtn = card.querySelector('#verifyOtpButton')
    const resendBtn = card.querySelector('#resendOtpButton')
    const changeBtn = card.querySelector('#changeEmailButton')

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
      verifyBtn.classList.add('is-submitting')
      verifyBtn.textContent = 'Verifying...'

      try {
        const result = await verifyOtp(state.email, otpCode)
        if (!result.ok) {
          showMessage(
            extractApiError(result.data, 'OTP verification failed. Please try again.'),
            true
          )
          verifyBtn.disabled = false
          verifyBtn.classList.remove('is-submitting')
          verifyBtn.textContent = 'Verify & Continue'
          return
        }

        stopCountdown()
        window.location.href = resolveSafeRedirect(nextPath)
      } catch {
        showMessage('Unable to connect to the server. Please try again.', true)
        verifyBtn.disabled = false
        verifyBtn.classList.remove('is-submitting')
        verifyBtn.textContent = 'Verify & Continue'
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
        const result = await requestOtp(state.email)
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

        showMessage(`A new OTP has been sent to ${state.email}.`, false)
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
      state.step = 'email'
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
