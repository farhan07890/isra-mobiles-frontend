import './style.css'
import {
  buildLoginRedirectUrl,
  extractApiError,
  initAuthNavbar,
} from './auth.js'
import { initCartSync } from './cart.js'
import {
  loadSharedStoreConfig,
  renderAccountSectionNav,
  renderSiteFooter,
  renderSubpageHeader,
  setupNavbarMenu,
} from './navbar.js'
import {
  cancelMyRepairAppointment,
  fetchMyRepairAppointmentDetail,
  fetchMyRepairAppointments,
  parseMyRepairAppointmentsRoute,
} from './repairHelpers.js'
import {
  renderRepairAppointmentDetail,
  renderRepairAppointmentHistoryList,
} from './repairRenderers.js'
import { showToast } from './toast.js'

export { parseMyRepairAppointmentsRoute }

function renderLoadingBox(container, message = 'Loading your repair appointments…') {
  container.replaceChildren()
  const box = document.createElement('div')
  box.className = 'orders-state-box'
  const p = document.createElement('p')
  p.textContent = message
  box.append(p)
  container.append(box)
}

function renderErrorBox(
  container,
  message,
  { eyebrow = 'UNABLE TO LOAD', title = 'Something went wrong.', onRetry = null, backHref = '/account/' } = {}
) {
  container.replaceChildren()
  const box = document.createElement('div')
  box.className = 'orders-state-box is-error'

  const eb = document.createElement('span')
  eb.className = 'eyebrow'
  eb.textContent = eyebrow

  const h2 = document.createElement('h2')
  h2.textContent = title

  const p = document.createElement('p')
  p.textContent = message

  const actions = document.createElement('div')
  actions.className = 'orders-state-actions'

  if (typeof onRetry === 'function') {
    const retryBtn = document.createElement('button')
    retryBtn.type = 'button'
    retryBtn.className = 'button button-dark'
    retryBtn.textContent = 'Try again'
    retryBtn.addEventListener('click', onRetry)
    actions.append(retryBtn)
  }

  const backLink = document.createElement('a')
  backLink.href = backHref
  backLink.className = 'button button-light'
  backLink.textContent =
    backHref === '/my-repair-appointments/'
      ? 'Back to Repair Appointments'
      : 'Back to My Account'
  actions.append(backLink)

  box.append(eb, h2, p, actions)
  container.append(box)
}

export async function loadMyRepairAppointmentsView(
  container,
  route,
  currentPath = '/my-repair-appointments/',
  {
    fetchImpl = fetch,
    storeConfig = null,
    redirectFn = (url) => {
      if (typeof globalThis.window !== 'undefined') {
        globalThis.window.location.href = url
      }
    },
    historyPushFn = (nextUrl) => {
      if (
        typeof globalThis.window !== 'undefined' &&
        typeof globalThis.window.history?.pushState === 'function'
      ) {
        globalThis.window.history.pushState(null, '', nextUrl)
      }
    },
    initialSearch = typeof globalThis.window !== 'undefined'
      ? globalThis.window.location.search || ''
      : '',
  } = {}
) {
  const loginRedirect = buildLoginRedirectUrl(currentPath)

  if (route.mode === 'detail') {
    const cancelState = {
      open: false,
      submitting: false,
      reason: '',
      error: '',
    }
    let loadedAppointment = null

    function renderDetailView() {
      renderRepairAppointmentDetail(container, loadedAppointment, {
        storeConfig,
        cancelState: { ...cancelState },
        onOpenCancel: () => {
          cancelState.open = true
          cancelState.error = ''
          renderDetailView()
        },
        onCloseCancel: () => {
          cancelState.open = false
          cancelState.reason = ''
          cancelState.error = ''
          renderDetailView()
        },
        onReasonChange: (val) => {
          cancelState.reason = val
        },
        onConfirmCancel: async () => {
          if (cancelState.submitting || !loadedAppointment) return
          cancelState.submitting = true
          cancelState.error = ''
          renderDetailView()

          const res = await cancelMyRepairAppointment(
            loadedAppointment.reference_number,
            cancelState.reason,
            { fetchImpl }
          )

          cancelState.submitting = false
          if (res.authRequired) {
            redirectFn(loginRedirect)
            return
          }

          if (!res.ok) {
            cancelState.error = res.error || 'Unable to cancel this appointment.'
            renderDetailView()
            return
          }

          loadedAppointment = res.appointment
          cancelState.open = false
          cancelState.reason = ''
          cancelState.error = ''

          // Refresh detail from backend so rendered info reflects authoritative persisted state
          const refreshed = await fetchMyRepairAppointmentDetail(
            loadedAppointment.reference_number,
            { fetchImpl }
          )
          if (refreshed.ok && refreshed.appointment) {
            loadedAppointment = refreshed.appointment
          }

          renderDetailView()
          showToast('Repair appointment cancelled.', { tone: 'success' })
        },
      })
    }

    async function loadDetail() {
      renderLoadingBox(container, 'Loading appointment details…')
      const res = await fetchMyRepairAppointmentDetail(route.referenceNumber, {
        fetchImpl,
      })

      if (res.authRequired) {
        redirectFn(loginRedirect)
        return
      }

      if (!res.ok) {
        if (res.notFound) {
          renderErrorBox(container, 'No matching repair appointment was found in your account.', {
            eyebrow: 'NOT FOUND',
            title: 'Appointment not found.',
            backHref: '/my-repair-appointments/',
          })
          return
        }
        renderErrorBox(
          container,
          res.error || 'Unable to load repair appointment details.',
          {
            onRetry: loadDetail,
            backHref: '/my-repair-appointments/',
          }
        )
        return
      }

      loadedAppointment = res.appointment
      renderDetailView()
    }

    await loadDetail()
    return
  }

  async function loadPage(pageNumber) {
    renderLoadingBox(container, 'Loading your repair appointments…')
    const res = await fetchMyRepairAppointments(pageNumber, { fetchImpl })
    if (res.authRequired) {
      redirectFn(loginRedirect)
      return
    }
    if (!res.ok) {
      renderErrorBox(
        container,
        res.error || extractApiError(res.data, 'Unable to load your repair appointments.'),
        {
          onRetry: () => loadPage(pageNumber),
          backHref: '/account/',
        }
      )
      return
    }

    renderRepairAppointmentHistoryList(container, res.payload, {
      onPageChange: (nextPage) => {
        historyPushFn(`/my-repair-appointments/?page=${nextPage}`)
        loadPage(nextPage)
      },
    })
  }

  const params = new URLSearchParams(initialSearch)
  const initialPage = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  await loadPage(initialPage)
}

if (typeof globalThis.document !== 'undefined') {
  const app = globalThis.document.querySelector('#app')
  if (app) {
    const route = parseMyRepairAppointmentsRoute(globalThis.window.location.pathname)
    const currentPath = `${
      globalThis.window.location.pathname || '/my-repair-appointments/'
    }${globalThis.window.location.search || ''}`

    app.innerHTML = `
      ${renderSubpageHeader({ activeSection: 'repairs' })}

      <main class="section orders-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <a href="/account/">My Account</a>
          <span aria-hidden="true">/</span>
          ${
            route.mode === 'detail'
              ? '<a href="/my-repair-appointments/">Repair Appointments</a><span aria-hidden="true">/</span><span id="repairBreadcrumbCurrent"></span>'
              : '<span>Repair Appointments</span>'
          }
        </nav>

        ${renderAccountSectionNav('repairs')}

        ${
          route.mode === 'list'
            ? `<div class="cart-page-header">
                 <div>
                   <span class="eyebrow">IN-STORE VISITS</span>
                   <h1>My Repair Appointments</h1>
                 </div>
                 <a href="/repairs/" class="button button-dark">Book New Repair ↗</a>
               </div>`
            : '<div class="orders-detail-spacer"></div>'
        }

        <div id="myRepairAppointmentsContent">
          <div class="orders-state-box">
            <p class="auth-loading">Checking customer session…</p>
          </div>
        </div>
      </main>

      ${renderSiteFooter()}
    `

    const breadcrumbCurrent = globalThis.document?.getElementById('repairBreadcrumbCurrent')
    if (breadcrumbCurrent && route.mode === 'detail') {
      breadcrumbCurrent.textContent = route.referenceNumber
    }

    setupNavbarMenu(globalThis.document)
    initCartSync()

    const content = globalThis.document.querySelector('#myRepairAppointmentsContent')
    Promise.all([initAuthNavbar(globalThis.document), loadSharedStoreConfig()]).then(
      ([customer, storeConfig]) => {
        if (!customer) {
          globalThis.window.location.href = buildLoginRedirectUrl(currentPath)
          return
        }
        loadMyRepairAppointmentsView(content, route, currentPath, { storeConfig })
      }
    )
  }
}
