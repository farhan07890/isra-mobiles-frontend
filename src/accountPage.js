import './style.css'
import {
  buildLoginRedirectUrl,
  extractApiError,
  fetchAuthConfig,
  initAuthNavbar,
  linkGoogleAccount,
  logoutCustomer,
  requestEmailChangeOtp,
  updateCustomerProfile,
  verifyEmailChangeOtp,
} from './auth.js'
import { initCartSync } from './cart.js'
import { normalizeIndianMobile } from './checkoutHelpers.js'
import { mountGoogleSignInButton } from './googleSignIn.js'
import {
  renderAccountSectionNav,
  renderSiteFooter,
  renderSubpageHeader,
  setupNavbarMenu,
} from './navbar.js'

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function formatMemberDate(isoString) {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function setBannerState(banner, message, isError = false) {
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

export function renderAccountPage(container, customer) {
  if (!container) {
    return null
  }

  if (!customer || (!customer.email && !customer.mobile_number)) {
    if (typeof globalThis.window !== 'undefined') {
      globalThis.window.location.href = buildLoginRedirectUrl('/account/')
    }
    return null
  }

  let currentCustomer = customer
  let isProfileSubmitting = false
  let isEmailSubmitting = false
  let pendingNewEmail = ''
  let cooldownRemaining = 0
  let emailTimerId = null

  function stopEmailCountdown() {
    if (emailTimerId !== null) {
      clearInterval(emailTimerId)
      emailTimerId = null
    }
  }

  container.replaceChildren()

  const layout = document.createElement('div')
  layout.className = 'account-layout'

  const mainColumn = document.createElement('div')
  mainColumn.className = 'account-main-column'

  const profileCard = document.createElement('section')
  profileCard.id = 'accountProfileCard'
  profileCard.className = 'account-card'
  profileCard.setAttribute('aria-label', 'Profile details')

  const memberSince = formatMemberDate(currentCustomer.created_at)
  const displayName =
    typeof currentCustomer.name === 'string' && currentCustomer.name.trim()
      ? currentCustomer.name.trim()
      : ''

  profileCard.innerHTML = `
    <span class="eyebrow">PROFILE DETAILS</span>
    <h1>My Account</h1>
    <p class="account-member-meta">
      ${memberSince ? `Member since ${memberSince}` : 'Verified customer account'}
    </p>

    <dl class="account-details-list">
      <div class="account-detail-item">
        <dt>Full Name</dt>
        <dd id="accountCustomerName"></dd>
      </div>
      <div class="account-detail-item">
        <dt>Phone Number</dt>
        <dd id="accountCustomerMobile"></dd>
      </div>
      <div class="account-detail-item">
        <dt>Sign-In Email</dt>
        <dd id="accountCustomerEmailDisplay"></dd>
      </div>
    </dl>

    <div id="accountMessageBanner" class="auth-message" role="status" aria-live="polite" hidden></div>

    <form id="accountProfileForm" class="account-email-form" novalidate>
      <div class="form-field">
        <label for="accountNameInput">Full Name (Optional)</label>
        <input
          id="accountNameInput"
          name="name"
          type="text"
          autocomplete="name"
          maxlength="150"
          placeholder="Enter your full name"
        />
      </div>

      <div class="form-field">
        <label for="accountMobileInput">Phone Number (Optional in profile, required at checkout)</label>
        <div class="mobile-input-group">
          <span class="country-code-prefix" aria-hidden="true">+91</span>
          <input
            id="accountMobileInput"
            name="mobile_number"
            type="tel"
            inputmode="numeric"
            autocomplete="tel-national"
            maxlength="14"
            placeholder="10-digit mobile number"
          />
        </div>
        <p class="account-field-hint">
          Saving your mobile number here pre-fills checkout so our store team can reach you quickly.
        </p>
      </div>

      <button type="submit" id="saveAccountProfileBtn" class="button button-dark">
        Save Profile
      </button>
    </form>
  `

  const emailCard = document.createElement('section')
  emailCard.id = 'accountEmailCard'
  emailCard.className = 'account-card'
  emailCard.setAttribute('aria-label', 'Email settings')
  emailCard.innerHTML = `
    <span class="eyebrow">EMAIL ADDRESS</span>
    <h2 class="account-section-title">Sign-In &amp; Order Email</h2>
    <p class="account-card-copy">
      Used for passwordless 6-digit OTP sign-in and optional order updates. Updating your email requires OTP verification on the new inbox.
    </p>

    <div class="account-email-status-row">
      <div>
        <span class="account-email-label">Current Email</span>
        <strong id="accountSectionEmailValue" class="account-email-value"></strong>
      </div>
      <span id="accountEmailVerifiedBadge" class="account-verified-badge" hidden>Verified</span>
    </div>

    <div id="accountGoogleLinkBox" class="account-google-box">
      <div class="account-google-header">
        <div>
          <span class="account-email-label">Google Sign-In</span>
          <strong id="accountGoogleStatusValue" class="account-email-value">Checking status…</strong>
        </div>
        <span id="accountGoogleLinkedBadge" class="account-verified-badge" hidden>Linked</span>
      </div>
      <p id="accountGoogleHelpText" class="account-field-hint"></p>
      <div id="accountGoogleLinkBanner" class="auth-message" role="status" aria-live="polite" hidden></div>
      <div id="accountGoogleLinkMount" class="auth-google-button-wrap" hidden></div>
    </div>

    <div id="accountEmailMessageBanner" class="auth-message" role="status" aria-live="polite" hidden></div>

    <form id="accountEmailRequestForm" class="account-email-form" novalidate>
      <div class="form-field">
        <label for="accountNewEmailInput">Add or Change Email Address</label>
        <input
          id="accountNewEmailInput"
          name="email"
          type="email"
          inputmode="email"
          autocomplete="email"
          maxlength="254"
          placeholder="newemail@gmail.com"
        />
      </div>
      <button type="submit" id="sendEmailChangeOtpBtn" class="button button-dark">
        Send Verification Code
      </button>
    </form>

    <form id="accountEmailVerifyForm" class="account-email-form account-email-verify-box" hidden novalidate>
      <p class="account-card-copy">
        Enter the 6-digit verification code sent to <strong id="accountPendingEmailDisplay"></strong>.
      </p>
      <div class="form-field">
        <label for="accountEmailOtpInput">6-Digit Verification Code</label>
        <input
          id="accountEmailOtpInput"
          name="otp"
          type="text"
          inputmode="numeric"
          autocomplete="one-time-code"
          maxlength="6"
          placeholder="Enter 6-digit code"
          class="otp-code-input"
        />
      </div>
      <button type="submit" id="verifyEmailChangeBtn" class="button button-dark">
        Verify &amp; Save Email
      </button>
      <div class="account-inline-actions">
        <button type="button" id="resendEmailChangeOtpBtn" class="auth-text-button" disabled>
          Resend OTP
        </button>
        <button type="button" id="cancelEmailChangeBtn" class="auth-text-button">
          Cancel
        </button>
      </div>
    </form>
  `

  const sideColumn = document.createElement('aside')
  sideColumn.className = 'account-actions-column'

  const ordersCard = document.createElement('section')
  ordersCard.className = 'account-card account-orders-card'
  ordersCard.innerHTML = `
    <span class="eyebrow">ORDER HISTORY</span>
    <h2>My Orders</h2>
    <p class="account-card-copy">
      Review your placed orders, fulfilment method, payment status, and item details.
    </p>
    <a href="/my-orders/" class="button button-dark account-orders-link">
      View My Orders ↗
    </a>
    <a href="/my-repair-appointments/" class="button button-light account-orders-link">
      My Repair Appointments ↗
    </a>
    <a href="/notifications/" class="button button-light account-orders-link">
      View Notifications ↗
    </a>
  `

  const sessionCard = document.createElement('section')
  sessionCard.className = 'account-card account-session-card'
  sessionCard.innerHTML = `
    <span class="eyebrow">SESSION</span>
    <h2>Sign Out</h2>
    <p class="account-card-copy">
      Log out of your ISRA MOBILES session on this browser.
    </p>
    <button type="button" id="accountLogoutButton" class="button button-light account-logout-btn">
      Log out
    </button>
  `

  mainColumn.append(profileCard, emailCard)
  sideColumn.append(ordersCard, sessionCard)
  layout.append(mainColumn, sideColumn)
  container.append(layout)

  const nameEl = profileCard.querySelector('#accountCustomerName')
  const mobileEl = profileCard.querySelector('#accountCustomerMobile')
  const emailDisplayEl = profileCard.querySelector('#accountCustomerEmailDisplay')
  const nameInput = profileCard.querySelector('#accountNameInput')
  const mobileInput = profileCard.querySelector('#accountMobileInput')
  const profileMessageBanner = profileCard.querySelector('#accountMessageBanner')
  const profileForm = profileCard.querySelector('#accountProfileForm')
  const saveProfileBtn = profileCard.querySelector('#saveAccountProfileBtn')

  const sectionEmailValueEl = emailCard.querySelector('#accountSectionEmailValue')
  const verifiedBadgeEl = emailCard.querySelector('#accountEmailVerifiedBadge')
  const googleStatusValueEl = emailCard.querySelector('#accountGoogleStatusValue')
  const googleLinkedBadgeEl = emailCard.querySelector('#accountGoogleLinkedBadge')
  const googleHelpTextEl = emailCard.querySelector('#accountGoogleHelpText')
  const googleLinkBanner = emailCard.querySelector('#accountGoogleLinkBanner')
  const googleLinkMount = emailCard.querySelector('#accountGoogleLinkMount')
  const emailMessageBanner = emailCard.querySelector('#accountEmailMessageBanner')
  const emailRequestForm = emailCard.querySelector('#accountEmailRequestForm')
  const newEmailInput = emailCard.querySelector('#accountNewEmailInput')
  const sendEmailOtpBtn = emailCard.querySelector('#sendEmailChangeOtpBtn')
  const emailVerifyForm = emailCard.querySelector('#accountEmailVerifyForm')
  const pendingEmailEl = emailCard.querySelector('#accountPendingEmailDisplay')
  const emailOtpInput = emailCard.querySelector('#accountEmailOtpInput')
  const verifyEmailBtn = emailCard.querySelector('#verifyEmailChangeBtn')
  const resendEmailOtpBtn = emailCard.querySelector('#resendEmailChangeOtpBtn')
  const cancelEmailChangeBtn = emailCard.querySelector('#cancelEmailChangeBtn')

  const logoutBtn = sessionCard.querySelector('#accountLogoutButton')

  let isGoogleLinking = false
  let cachedGoogleClientId = ''

  function refreshGoogleLinkUi() {
    const currentEmail = currentCustomer.email || ''
    const hasVerifiedEmail = Boolean(
      currentEmail && currentCustomer.is_email_verified === true
    )

    if (currentCustomer.has_google_linked) {
      googleStatusValueEl.textContent = currentEmail || 'Connected'
      googleLinkedBadgeEl.hidden = false
      googleHelpTextEl.textContent =
        'You can sign in with either Continue with Google or Email OTP.'
      googleLinkMount.hidden = true
      googleLinkMount.replaceChildren()
      return
    }

    googleLinkedBadgeEl.hidden = true
    if (!hasVerifiedEmail) {
      googleStatusValueEl.textContent = 'Not linked'
      googleHelpTextEl.textContent =
        'Verify your email address with OTP below before linking a Google account.'
      googleLinkMount.hidden = true
      return
    }

    if (!cachedGoogleClientId) {
      googleStatusValueEl.textContent = 'Unavailable'
      googleHelpTextEl.textContent =
        'Google Sign-In is not configured for this environment yet.'
      googleLinkMount.hidden = true
      return
    }

    googleStatusValueEl.textContent = 'Not linked'
    googleHelpTextEl.textContent = `Link your Google account (${currentEmail}) explicitly below for one-click sign-in next time.`
    googleLinkMount.hidden = false

    mountGoogleSignInButton({
      container: googleLinkMount,
      clientId: cachedGoogleClientId,
      text: 'continue_with',
      onCredential: async (credential) => {
        if (isGoogleLinking) return
        isGoogleLinking = true
        setBannerState(googleLinkBanner, 'Verifying & linking Google account…', false)
        try {
          const res = await linkGoogleAccount(credential)
          if (!res.ok) {
            if (res.status === 401 && res.data?.code !== 'invalid_google_token') {
              window.location.href = buildLoginRedirectUrl('/account/')
              return
            }
            setBannerState(
              googleLinkBanner,
              extractApiError(res.data, 'Unable to link Google account.'),
              true
            )
            return
          }
          if (res.data?.customer) {
            currentCustomer = res.data.customer
          }
          syncCustomerDisplay()
          setBannerState(googleLinkBanner, 'Google account linked successfully.', false)
        } catch {
          setBannerState(
            googleLinkBanner,
            'Unable to connect to the server to link Google.',
            true
          )
        } finally {
          isGoogleLinking = false
        }
      },
      onError: (msg) => {
        setBannerState(googleLinkBanner, msg, true)
      },
    })
  }

  function syncCustomerDisplay() {
    const cleanName =
      typeof currentCustomer.name === 'string' && currentCustomer.name.trim()
        ? currentCustomer.name.trim()
        : ''

    nameEl.textContent = cleanName || 'Not provided yet'
    nameInput.value = cleanName

    mobileEl.textContent = currentCustomer.mobile_number
      ? `+91 ${currentCustomer.mobile_number}`
      : 'Not saved yet (required at checkout)'
    mobileInput.value = currentCustomer.mobile_number || ''

    const currentEmail = currentCustomer.email || ''
    const isVerified = Boolean(currentEmail && currentCustomer.is_email_verified === true)
    emailDisplayEl.textContent = currentEmail || 'Not linked yet'
    sectionEmailValueEl.textContent = currentEmail || 'Not added yet'
    verifiedBadgeEl.hidden = !currentEmail
    verifiedBadgeEl.textContent = isVerified ? 'Verified' : 'Unverified'
    verifiedBadgeEl.classList.toggle('is-unverified', !isVerified)
    refreshGoogleLinkUi()
  }

  function updateResendButton() {
    if (cooldownRemaining > 0) {
      resendEmailOtpBtn.disabled = true
      resendEmailOtpBtn.textContent = `Resend OTP in ${cooldownRemaining}s`
    } else {
      resendEmailOtpBtn.disabled = isEmailSubmitting
      resendEmailOtpBtn.textContent = 'Resend OTP'
    }
  }

  function startEmailCountdown(seconds = 60) {
    stopEmailCountdown()
    cooldownRemaining = Math.max(0, Number(seconds) || 0)
    updateResendButton()

    if (cooldownRemaining > 0) {
      emailTimerId = setInterval(() => {
        cooldownRemaining = Math.max(0, cooldownRemaining - 1)
        updateResendButton()
        if (cooldownRemaining <= 0) {
          stopEmailCountdown()
        }
      }, 1000)
    }
  }

  function resetEmailChangeStep() {
    stopEmailCountdown()
    cooldownRemaining = 0
    pendingNewEmail = ''
    emailOtpInput.value = ''
    emailVerifyForm.hidden = true
    emailRequestForm.hidden = false
  }

  syncCustomerDisplay()
  if (displayName) {
    nameEl.textContent = displayName
  }

  fetchAuthConfig().then((cfg) => {
    if (cfg?.google_sign_in_enabled && cfg?.google_oauth_client_id) {
      cachedGoogleClientId = cfg.google_oauth_client_id
    }
    refreshGoogleLinkUi()
  })

  profileForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (isProfileSubmitting) return
    setBannerState(profileMessageBanner, '')

    const rawName = nameInput.value.trim().replace(/\s+/g, ' ')
    const rawMobile = mobileInput.value.trim()
    let normalizedMobile = ''
    if (rawMobile) {
      const check = normalizeIndianMobile(rawMobile)
      if (!check.valid) {
        setBannerState(profileMessageBanner, check.error, true)
        return
      }
      normalizedMobile = check.value
    }

    isProfileSubmitting = true
    saveProfileBtn.disabled = true
    saveProfileBtn.textContent = 'Saving...'

    try {
      const result = await updateCustomerProfile({
        name: rawName,
        mobile_number: normalizedMobile,
      })
      if (!result.ok) {
        if (result.status === 401 || result.status === 403) {
          window.location.href = buildLoginRedirectUrl('/account/')
          return
        }
        setBannerState(
          profileMessageBanner,
          extractApiError(result.data, 'Unable to update profile details.'),
          true
        )
        return
      }

      currentCustomer = result.data
      syncCustomerDisplay()
      setBannerState(
        profileMessageBanner,
        normalizedMobile
          ? 'Profile details and phone number saved.'
          : 'Profile details saved.',
        false
      )
    } catch {
      setBannerState(
        profileMessageBanner,
        'Unable to connect to the server. Please try again.',
        true
      )
    } finally {
      isProfileSubmitting = false
      saveProfileBtn.disabled = false
      saveProfileBtn.textContent = 'Save Profile'
    }
  })

  emailRequestForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (isEmailSubmitting) return
    setBannerState(emailMessageBanner, '')

    const candidateEmail = newEmailInput.value.trim().toLowerCase()
    if (!candidateEmail || !EMAIL_REGEX.test(candidateEmail)) {
      setBannerState(
        emailMessageBanner,
        'Enter a valid Gmail or email address.',
        true
      )
      return
    }

    if (
      currentCustomer.email &&
      currentCustomer.email.toLowerCase() === candidateEmail
    ) {
      setBannerState(
        emailMessageBanner,
        'This is already your current verified email address.',
        true
      )
      return
    }

    isEmailSubmitting = true
    sendEmailOtpBtn.disabled = true
    sendEmailOtpBtn.textContent = 'Sending code...'

    try {
      const result = await requestEmailChangeOtp(candidateEmail)
      if (!result.ok) {
        if (result.status === 401 || result.status === 403) {
          window.location.href = buildLoginRedirectUrl('/account/')
          return
        }
        setBannerState(
          emailMessageBanner,
          extractApiError(result.data, 'Unable to send verification code.'),
          true
        )
        return
      }

      pendingNewEmail = candidateEmail
      pendingEmailEl.textContent = candidateEmail
      emailOtpInput.value = ''
      emailRequestForm.hidden = true
      emailVerifyForm.hidden = false
      startEmailCountdown(result.data?.cooldown_seconds ?? 60)
      setBannerState(
        emailMessageBanner,
        `Verification code sent to ${candidateEmail}.`,
        false
      )
    } catch {
      setBannerState(
        emailMessageBanner,
        'Unable to connect to the server. Please try again.',
        true
      )
    } finally {
      isEmailSubmitting = false
      sendEmailOtpBtn.disabled = false
      sendEmailOtpBtn.textContent = 'Send Verification Code'
    }
  })

  emailVerifyForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (isEmailSubmitting || !pendingNewEmail) return
    setBannerState(emailMessageBanner, '')

    const otpCode = emailOtpInput.value.trim()
    if (!/^\d{6}$/.test(otpCode)) {
      setBannerState(emailMessageBanner, 'Enter a valid 6-digit OTP.', true)
      return
    }

    isEmailSubmitting = true
    verifyEmailBtn.disabled = true
    verifyEmailBtn.textContent = 'Verifying...'

    try {
      const result = await verifyEmailChangeOtp(pendingNewEmail, otpCode)
      if (!result.ok) {
        if (result.status === 401 || result.status === 403) {
          window.location.href = buildLoginRedirectUrl('/account/')
          return
        }
        setBannerState(
          emailMessageBanner,
          extractApiError(result.data, 'Unable to verify OTP. Please try again.'),
          true
        )
        return
      }

      if (result.data?.customer) {
        currentCustomer = result.data.customer
      } else {
        currentCustomer = { ...currentCustomer, email: pendingNewEmail }
      }
      newEmailInput.value = ''
      resetEmailChangeStep()
      syncCustomerDisplay()
      setBannerState(
        emailMessageBanner,
        'Email address verified and updated.',
        false
      )
    } catch {
      setBannerState(
        emailMessageBanner,
        'Unable to connect to the server. Please try again.',
        true
      )
    } finally {
      isEmailSubmitting = false
      verifyEmailBtn.disabled = false
      verifyEmailBtn.textContent = 'Verify & Save Email'
    }
  })

  resendEmailOtpBtn.addEventListener('click', async () => {
    if (isEmailSubmitting || cooldownRemaining > 0 || !pendingNewEmail) return
    setBannerState(emailMessageBanner, '')
    isEmailSubmitting = true
    resendEmailOtpBtn.disabled = true
    resendEmailOtpBtn.textContent = 'Sending...'

    try {
      const result = await requestEmailChangeOtp(pendingNewEmail)
      if (!result.ok) {
        setBannerState(
          emailMessageBanner,
          extractApiError(result.data, 'Unable to resend verification code.'),
          true
        )
        if (result.data?.retry_after) {
          startEmailCountdown(result.data.retry_after)
        } else {
          updateResendButton()
        }
        return
      }

      setBannerState(
        emailMessageBanner,
        `A new code has been sent to ${pendingNewEmail}.`,
        false
      )
      startEmailCountdown(result.data?.cooldown_seconds ?? 60)
    } catch {
      setBannerState(
        emailMessageBanner,
        'Unable to connect to the server. Please try again.',
        true
      )
      updateResendButton()
    } finally {
      isEmailSubmitting = false
      updateResendButton()
    }
  })

  cancelEmailChangeBtn.addEventListener('click', () => {
    if (isEmailSubmitting) return
    resetEmailChangeStep()
    setBannerState(emailMessageBanner, '')
  })

  logoutBtn.addEventListener('click', async () => {
    if (isProfileSubmitting || isEmailSubmitting) return
    isProfileSubmitting = true
    logoutBtn.disabled = true
    logoutBtn.textContent = 'Logging out...'

    try {
      stopEmailCountdown()
      await logoutCustomer()
      window.location.href = '/'
    } catch {
      setBannerState(
        profileMessageBanner,
        'Unable to log out right now. Please try again.',
        true
      )
      isProfileSubmitting = false
      logoutBtn.disabled = false
      logoutBtn.textContent = 'Log out'
    }
  })

  return {
    cleanup: stopEmailCountdown,
  }
}

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section account-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <span>My Account</span>
        </nav>

        ${renderAccountSectionNav('account')}

        <div id="accountContent">
          <div class="orders-state-box">
            <p class="auth-loading">Loading account profile…</p>
          </div>
        </div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)
    initCartSync()

    const accountContent = document.querySelector('#accountContent')
    initAuthNavbar(document).then((customer) => {
      if (!customer) {
        window.location.href = buildLoginRedirectUrl('/account/')
        return
      }
      renderAccountPage(accountContent, customer)
    })
  }
}
