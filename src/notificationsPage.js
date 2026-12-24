import './style.css'
import {
  buildLoginRedirectUrl,
  fetchCurrentCustomer,
  initAuthNavbar,
} from './auth.js'
import { initCartSync } from './cart.js'
import {
  renderAccountSectionNav,
  renderSiteFooter,
  renderSubpageHeader,
  setupNavbarMenu,
} from './navbar.js'
import { showToast } from './toast.js'
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  renderNotificationsPage,
} from './notifications.js'

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section orders-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <a href="/account/">My Account</a>
          <span aria-hidden="true">/</span>
          <span>Notifications</span>
        </nav>

        ${renderAccountSectionNav('notifications')}

        <div class="cart-page-header">
          <div>
            <span class="eyebrow">UPDATES</span>
            <h1>Notifications</h1>
          </div>
          <a href="/my-orders/" class="text-link">View My Orders</a>
        </div>

        <div id="notificationsContent"></div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)
    initCartSync()

    const container = document.querySelector('#notificationsContent')
    let activePage = 1

    async function loadPage(page = 1) {
      activePage = page
      renderNotificationsPage(container, null, { isLoading: true })

      const res = await fetchNotifications(page)
      if (res.status === 401 || res.status === 403) {
        window.location.href = buildLoginRedirectUrl('/notifications/')
        return
      }
      if (!res.ok) {
        renderNotificationsPage(container, null, {
          errorMessage: 'Unable to load your notifications right now.',
          onRetry: () => loadPage(activePage),
        })
        return
      }

      const payload = res.data
      const renderWithHandlers = (currentPayload) => {
        renderNotificationsPage(container, currentPayload, {
          onPageChange: (nextPage) => loadPage(nextPage),
          onMarkRead: async (item) => {
            const readRes = await markNotificationRead(item.id)
            if (readRes.ok) {
              item.is_read = true
              currentPayload.unread_count = readRes.data?.unread_count ?? 0
              renderWithHandlers(currentPayload)
            }
          },
          onMarkAllRead: async () => {
            const allRes = await markAllNotificationsRead()
            if (allRes.ok) {
              currentPayload.unread_count = 0
              currentPayload.results = (currentPayload.results || []).map((n) => ({
                ...n,
                is_read: true,
              }))
              renderWithHandlers(currentPayload)
              showToast('All notifications marked as read.', { tone: 'success' })
            }
          },
        })
      }

      renderWithHandlers(payload)
    }

    initAuthNavbar(document).then(async (customer) => {
      if (!customer) {
        const verifiedCustomer = await fetchCurrentCustomer({ force: true })
        if (!verifiedCustomer) {
          window.location.href = buildLoginRedirectUrl('/notifications/')
          return
        }
      }
      loadPage(1)
    })
  }
}
