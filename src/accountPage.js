import './style.css'
import {
  buildLoginRedirectUrl,
  extractApiError,
  fetchCurrentCustomer,
  initAuthNavbar,
  logoutCustomer,
  updateCustomerEmail,
} from './auth.js'
import { initCartSync } from './cart.js'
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

export function renderAccountPage(container, customer) {
  if (!container) {
    return
  }

  if (!customer || !customer.mobile_number) {
    if (typeof globalThis.window !== 'undefined') {
      globalThis.window.location.href = buildLoginRedirectUrl('/account/')
    }
    return
  }

  let currentCustomer = customer
  let isSubmitting = false

  container.replaceChildren()

  const layout = document.createElement('div')
  layout.className = 'account-layout'

  const profileCard = document.createElement('section')
  profileCard.className = 'account-card'
  profileCard.setAttribute('aria-label', 'Account details')

  const memberSince = formatMemberDate(currentCustomer.created_at)
  const displayName =
    typeof currentCustomer.name === 'string' && currentCustomer.name.trim()
      ? currentCustomer.name.trim()
      : ''

  profileCard.innerHTML = `
    <span class="eyebrow">CUSTOMER ACCOUNT</span>
    <h1>My Account</h1>
    <p class="account-member-meta">
      ${memberSince ? `Member since ${memberSince}` : 'Verified mobile account'}
    </p>

    <dl class="account-details-list">
      <div class="account-detail-item">
        <dt>Customer Name</dt>
        <dd id="accountCustomerName"></dd>
      </div>
      <div class="account-detail-item">
        <dt>Registered Mobile</dt>
        <dd id="accountCustomerMobile"></dd>
      </div>
      <div class="account-detail-item">
        <dt>Email Address</dt>
        <dd id="accountCustomerEmailDisplay"></dd>
      </div>
    </dl>

    <div id="accountMessageBanner" class="auth-message" role="status" aria-live="polite" hidden></div>

    <form id="accountEmailForm" class="account-email-form" novalidate>
      <div class="form-field">
        <label for="accountEmailInput">Add or Update Optional Email</label>
        <input
          id="accountEmailInput"
          name="email"
          type="email"
          autocomplete="email"
          placeholder="Optional — enter your email address"
        />
      </div>
      <button type="submit" id="saveAccountEmailBtn" class="button button-dark">
        Save Email
      </button>
    </form>
  `

  const nameEl = profileCard.querySelector('#accountCustomerName')
  nameEl.textContent = displayName || 'Not provided yet'

  const mobileEl = profileCard.querySelector('#accountCustomerMobile')
  mobileEl.textContent = `+91 ${currentCustomer.mobile_number}`

  const emailDisplayEl = profileCard.querySelector('#accountCustomerEmailDisplay')
  emailDisplayEl.textContent = currentCustomer.email || 'Not added (optional)'

  const emailInput = profileCard.querySelector('#accountEmailInput')
  emailInput.value = currentCustomer.email || ''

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

  sideColumn.append(ordersCard, sessionCard)
  layout.append(profileCard, sideColumn)
  container.append(layout)

  const messageBanner = profileCard.querySelector('#accountMessageBanner')
  const emailForm = profileCard.querySelector('#accountEmailForm')
  const saveBtn = profileCard.querySelector('#saveAccountEmailBtn')
  const logoutBtn = sessionCard.querySelector('#accountLogoutButton')

  function showMessage(message, isError = false) {
    if (!message) {
      messageBanner.hidden = true
      messageBanner.textContent = ''
      messageBanner.classList.remove('is-error', 'is-success')
      return
    }
    messageBanner.hidden = false
    messageBanner.textContent = message
    messageBanner.classList.toggle('is-error', isError)
    messageBanner.classList.toggle('is-success', !isError)
  }

  emailForm.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (isSubmitting) return
    showMessage('')

    const email = emailInput.value.trim()
    if (email && !EMAIL_REGEX.test(email)) {
      showMessage('Enter a valid email address or leave it blank.', true)
      return
    }

    isSubmitting = true
    saveBtn.disabled = true
    saveBtn.textContent = 'Saving...'

    try {
      const result = await updateCustomerEmail(email)
      if (!result.ok) {
        if (result.status === 401 || result.status === 403) {
          window.location.href = buildLoginRedirectUrl('/account/')
          return
        }
        showMessage(
          extractApiError(result.data, 'Unable to update email address.'),
          true
        )
        return
      }

      currentCustomer = result.data
      emailDisplayEl.textContent = currentCustomer.email || 'Not added (optional)'
      emailInput.value = currentCustomer.email || ''
      showMessage(
        email ? 'Email address saved.' : 'Optional email address cleared.',
        false
      )
    } catch {
      showMessage('Unable to connect to the server. Please try again.', true)
    } finally {
      isSubmitting = false
      saveBtn.disabled = false
      saveBtn.textContent = 'Save Email'
    }
  })

  logoutBtn.addEventListener('click', async () => {
    if (isSubmitting) return
    isSubmitting = true
    logoutBtn.disabled = true
    logoutBtn.textContent = 'Logging out...'

    try {
      await logoutCustomer()
      window.location.href = '/'
    } catch {
      showMessage('Unable to log out right now. Please try again.', true)
      isSubmitting = false
      logoutBtn.disabled = false
      logoutBtn.textContent = 'Log out'
    }
  })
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
