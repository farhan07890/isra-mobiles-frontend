const API_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || ''

export const NOTIFICATIONS_API_BASE = `${API_ORIGIN}/api/notifications`
export const NOTIFICATIONS_UPDATED_EVENT = 'isra:notifications-updated'

function readCsrfCookie() {
  if (typeof globalThis.document === 'undefined' || !globalThis.document.cookie) {
    return ''
  }
  const prefix = 'csrftoken='
  const parts = globalThis.document.cookie.split(';')
  for (const part of parts) {
    const trimmed = part.trim()
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length))
    }
  }
  return ''
}

async function resolveCsrfToken(fetchImpl = fetch) {
  const fromCookie = readCsrfCookie()
  if (fromCookie) {
    return fromCookie
  }
  try {
    const res = await fetchImpl(`${API_ORIGIN}/api/auth/csrf/`, {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) return ''
    const data = await res.json().catch(() => ({}))
    return data?.csrfToken || readCsrfCookie() || ''
  } catch {
    return ''
  }
}

export function formatNotificationBadgeCount(count) {
  const parsed = Number.parseInt(count, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return ''
  }
  return parsed > 99 ? '99+' : String(parsed)
}

export function formatNotificationTime(isoString) {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function getNotificationTargetUrl(notification) {
  if (notification && typeof notification.order_url === 'string' && notification.order_url) {
    return notification.order_url
  }
  if (notification && notification.order_number) {
    return `/my-orders/${encodeURIComponent(notification.order_number)}/`
  }
  return ''
}

function dispatchNotificationsUpdated(detail) {
  if (
    typeof globalThis.window !== 'undefined' &&
    typeof globalThis.window.dispatchEvent === 'function' &&
    typeof globalThis.CustomEvent === 'function'
  ) {
    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent(NOTIFICATIONS_UPDATED_EVENT, { detail })
    )
  }
}

export async function fetchNotifications(
  page = 1,
  { fetchImpl = fetch, apiBase = NOTIFICATIONS_API_BASE } = {}
) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  try {
    const response = await fetchImpl(`${apiBase}/?page=${safePage}`, {
      method: 'GET',
      credentials: 'include',
    })
    const data = await response.json().catch(() => ({}))
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: { detail: 'Unable to connect.' } }
  }
}

export async function fetchUnreadNotificationCount({
  fetchImpl = fetch,
  apiBase = NOTIFICATIONS_API_BASE,
} = {}) {
  try {
    const response = await fetchImpl(`${apiBase}/unread-count/`, {
      method: 'GET',
      credentials: 'include',
    })
    const data = await response.json().catch(() => ({}))
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: { unread_count: 0 } }
  }
}

export async function markNotificationRead(
  notificationId,
  {
    fetchImpl = fetch,
    apiBase = NOTIFICATIONS_API_BASE,
    csrfToken = '',
  } = {}
) {
  try {
    const token = csrfToken || (await resolveCsrfToken(fetchImpl))
    const headers = { 'Content-Type': 'application/json' }
    if (token) {
      headers['X-CSRFToken'] = token
    }

    const response = await fetchImpl(
      `${apiBase}/${encodeURIComponent(notificationId)}/read/`,
      {
        method: 'POST',
        headers,
        credentials: 'include',
      }
    )
    const data = await response.json().catch(() => ({}))
    if (response.ok) {
      dispatchNotificationsUpdated({
        unreadCount: data.unread_count,
        markedId: notificationId,
      })
    }
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: { detail: 'Unable to mark read.' } }
  }
}

export async function markAllNotificationsRead({
  fetchImpl = fetch,
  apiBase = NOTIFICATIONS_API_BASE,
  csrfToken = '',
} = {}) {
  try {
    const token = csrfToken || (await resolveCsrfToken(fetchImpl))
    const headers = { 'Content-Type': 'application/json' }
    if (token) {
      headers['X-CSRFToken'] = token
    }

    const response = await fetchImpl(`${apiBase}/read-all/`, {
      method: 'POST',
      headers,
      credentials: 'include',
    })
    const data = await response.json().catch(() => ({}))
    if (response.ok) {
      dispatchNotificationsUpdated({ unreadCount: 0, markedAll: true })
    }
    return { ok: response.ok, status: response.status, data }
  } catch {
    return { ok: false, status: 0, data: { detail: 'Unable to mark all read.' } }
  }
}

/**
 * Render notification items inside a container element (dropdown or notifications page).
 */
export function renderNotificationItems(
  listEl,
  items,
  {
    compact = false,
    onMarkRead = null,
    onNavigate = null,
    doc = globalThis.document,
  } = {}
) {
  if (!listEl || !doc) return
  listEl.replaceChildren()

  items.forEach((item) => {
    const row = doc.createElement('article')
    row.className = `notif-item ${item.is_read ? 'is-read' : 'is-unread'}`
    if (compact) {
      row.classList.add('is-compact')
    }
    row.dataset.notificationId = String(item.id)

    const top = doc.createElement('div')
    top.className = 'notif-item-top'

    const statusBadge = doc.createElement('span')
    statusBadge.className = `notif-item-state ${item.is_read ? 'is-read' : 'is-unread'}`
    statusBadge.textContent = item.is_read ? 'Read' : 'Unread'

    const timeEl = doc.createElement('span')
    timeEl.className = 'notif-item-time'
    timeEl.textContent = formatNotificationTime(item.created_at)

    top.append(statusBadge, timeEl)

    const title = doc.createElement('strong')
    title.className = 'notif-item-title'
    title.textContent = item.title

    const message = doc.createElement('p')
    message.className = 'notif-item-message'
    message.textContent = item.message

    const actions = doc.createElement('div')
    actions.className = 'notif-item-actions'

    const targetUrl = getNotificationTargetUrl(item)
    if (targetUrl) {
      const orderLink = doc.createElement('a')
      orderLink.href = targetUrl
      orderLink.className = 'notif-order-link'
      orderLink.textContent = compact ? 'View Order ↗' : `View Order ${item.order_number} ↗`
      orderLink.addEventListener('click', async (event) => {
        if (typeof onNavigate === 'function') {
          event.preventDefault()
          await onNavigate(item, targetUrl)
          return
        }
        if (!item.is_read && typeof onMarkRead === 'function') {
          event.preventDefault()
          await onMarkRead(item)
          if (typeof globalThis.window !== 'undefined') {
            globalThis.window.location.href = targetUrl
          }
        }
      })
      actions.append(orderLink)
    }

    if (!item.is_read && typeof onMarkRead === 'function') {
      const markBtn = doc.createElement('button')
      markBtn.type = 'button'
      markBtn.className = 'notif-mark-read-btn'
      markBtn.textContent = 'Mark read'
      markBtn.addEventListener('click', async (event) => {
        event.stopPropagation()
        markBtn.disabled = true
        await onMarkRead(item)
      })
      actions.append(markBtn)
    }

    row.append(top, title, message)
    if (actions.childElementCount > 0) {
      row.append(actions)
    }
    listEl.append(row)
  })
}

let outsideClickBound = false

/**
 * Mount or tear down the authenticated navbar notification bell without firing requests when logged out.
 */
export function syncNavbarNotifications(
  root = globalThis.document,
  customer = null,
  {
    fetchUnreadFn = fetchUnreadNotificationCount,
    fetchListFn = fetchNotifications,
    markReadFn = markNotificationRead,
    markAllFn = markAllNotificationsRead,
  } = {}
) {
  if (!root || typeof root.querySelector !== 'function') {
    return null
  }

  const navActions = root.querySelector('.nav-actions')
  if (!navActions) {
    return null
  }

  const existingWrap = navActions.querySelector('.notif-bell-wrap')

  if (!customer || (!customer.email && !customer.mobile_number)) {
    if (existingWrap) {
      existingWrap.remove()
    }
    return null
  }

  const doc = root.ownerDocument || (typeof root.createElement === 'function' ? root : globalThis.document)
  if (!doc || typeof doc.createElement !== 'function') {
    return null
  }

  if (existingWrap) {
    // Already mounted for this navbar; refresh unread badge cleanly
    if (typeof existingWrap._refreshUnread === 'function') {
      existingWrap._refreshUnread()
    }
    return existingWrap
  }

  const wrap = doc.createElement('div')
  wrap.className = 'notif-bell-wrap'

  const bellBtn = doc.createElement('button')
  bellBtn.type = 'button'
  bellBtn.className = 'notif-bell-button'
  bellBtn.setAttribute('aria-label', 'Notifications')
  bellBtn.setAttribute('aria-expanded', 'false')
  bellBtn.setAttribute('aria-haspopup', 'true')

  const iconSpan = doc.createElement('span')
  iconSpan.className = 'notif-bell-icon'
  iconSpan.setAttribute('aria-hidden', 'true')
  if (typeof doc.createElementNS === 'function') {
    const svgNs = 'http://www.w3.org/2000/svg'
    const svg = doc.createElementNS(svgNs, 'svg')
    svg.setAttribute('width', '18')
    svg.setAttribute('height', '18')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1.6')
    svg.setAttribute('stroke-linecap', 'square')
    svg.setAttribute('stroke-linejoin', 'miter')
    const p1 = doc.createElementNS(svgNs, 'path')
    p1.setAttribute('d', 'M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8')
    const p2 = doc.createElementNS(svgNs, 'path')
    p2.setAttribute('d', 'M13.73 21a2 2 0 0 1-3.46 0')
    svg.append(p1, p2)
    iconSpan.append(svg)
  }

  const badge = doc.createElement('span')
  badge.className = 'notif-count'
  badge.hidden = true

  bellBtn.append(iconSpan, badge)

  const panel = doc.createElement('div')
  panel.className = 'notif-dropdown'
  panel.setAttribute('role', 'region')
  panel.setAttribute('aria-label', 'Recent notifications')
  panel.hidden = true

  const panelHeader = doc.createElement('div')
  panelHeader.className = 'notif-dropdown-header'

  const panelTitle = doc.createElement('strong')
  panelTitle.textContent = 'Notifications'

  const markAllBtn = doc.createElement('button')
  markAllBtn.type = 'button'
  markAllBtn.className = 'notif-mark-all-btn'
  markAllBtn.textContent = 'Mark all read'

  panelHeader.append(panelTitle, markAllBtn)

  const panelBody = doc.createElement('div')
  panelBody.className = 'notif-dropdown-body'

  const panelFooter = doc.createElement('div')
  panelFooter.className = 'notif-dropdown-footer'
  const viewAllLink = doc.createElement('a')
  viewAllLink.href = '/notifications/'
  viewAllLink.className = 'text-link'
  viewAllLink.textContent = 'View all notifications ↗'
  panelFooter.append(viewAllLink)

  panel.append(panelHeader, panelBody, panelFooter)
  wrap.append(bellBtn, panel)

  const cartLink = navActions.querySelector('.cart-link')
  if (cartLink) {
    navActions.insertBefore(wrap, cartLink)
  } else {
    navActions.append(wrap)
  }

  let unreadCount = 0
  let isOpen = false
  let loadedItems = null

  function setBadge(count) {
    unreadCount = Math.max(0, Number.parseInt(count, 10) || 0)
    const label = formatNotificationBadgeCount(unreadCount)
    badge.textContent = label
    badge.hidden = !label
    bellBtn.setAttribute(
      'aria-label',
      unreadCount > 0 ? `Notifications (${unreadCount} unread)` : 'Notifications'
    )
    markAllBtn.disabled = unreadCount === 0
  }

  function renderPanelState({ loading = false, error = '', items = null } = {}) {
    panelBody.replaceChildren()

    if (loading) {
      const loadingEl = doc.createElement('p')
      loadingEl.className = 'notif-state-text'
      loadingEl.textContent = 'Loading notifications...'
      panelBody.append(loadingEl)
      return
    }

    if (error) {
      const errEl = doc.createElement('p')
      errEl.className = 'notif-state-text is-error'
      errEl.textContent = error
      const retryBtn = doc.createElement('button')
      retryBtn.type = 'button'
      retryBtn.className = 'notif-mark-read-btn'
      retryBtn.textContent = 'Retry'
      retryBtn.addEventListener('click', loadDropdownNotifications)
      panelBody.append(errEl, retryBtn)
      return
    }

    if (!items || items.length === 0) {
      const emptyEl = doc.createElement('p')
      emptyEl.className = 'notif-state-text'
      emptyEl.textContent = 'No notifications yet.'
      panelBody.append(emptyEl)
      return
    }

    renderNotificationItems(panelBody, items.slice(0, 6), {
      compact: true,
      doc,
      onMarkRead: async (targetItem) => {
        const res = await markReadFn(targetItem.id)
        if (res.ok) {
          targetItem.is_read = true
          setBadge(res.data?.unread_count ?? Math.max(0, unreadCount - 1))
          renderPanelState({ items: loadedItems })
        }
      },
    })
  }

  async function loadDropdownNotifications() {
    renderPanelState({ loading: true })
    const res = await fetchListFn(1)
    if (!res.ok) {
      renderPanelState({ error: 'Unable to load notifications.' })
      return
    }
    loadedItems = Array.isArray(res.data?.results) ? res.data.results : []
    setBadge(res.data?.unread_count ?? 0)
    renderPanelState({ items: loadedItems })
  }

  async function refreshUnread() {
    const res = await fetchUnreadFn()
    if (res.ok) {
      setBadge(res.data?.unread_count ?? 0)
    }
  }

  wrap._refreshUnread = refreshUnread

  function closePanel() {
    if (!isOpen) return
    isOpen = false
    panel.hidden = true
    bellBtn.setAttribute('aria-expanded', 'false')
  }

  bellBtn.addEventListener('click', (event) => {
    event.stopPropagation()
    isOpen = !isOpen
    panel.hidden = !isOpen
    bellBtn.setAttribute('aria-expanded', String(isOpen))
    if (isOpen) {
      loadDropdownNotifications()
    }
  })

  panel.addEventListener('click', (event) => {
    event.stopPropagation()
  })

  markAllBtn.addEventListener('click', async () => {
    if (unreadCount === 0) return
    markAllBtn.disabled = true
    const res = await markAllFn()
    if (res.ok) {
      setBadge(0)
      if (Array.isArray(loadedItems)) {
        loadedItems = loadedItems.map((item) => ({ ...item, is_read: true }))
        renderPanelState({ items: loadedItems })
      }
    } else {
      markAllBtn.disabled = false
    }
  })

  if (typeof globalThis.window !== 'undefined') {
    globalThis.window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, (event) => {
      if (event?.detail?.unreadCount !== undefined) {
        setBadge(event.detail.unreadCount)
      }
      if (Array.isArray(loadedItems)) {
        if (event?.detail?.markedAll) {
          loadedItems = loadedItems.map((item) => ({ ...item, is_read: true }))
        } else if (event?.detail?.markedId !== undefined) {
          loadedItems = loadedItems.map((item) =>
            String(item.id) === String(event.detail.markedId)
              ? { ...item, is_read: true }
              : item
          )
        }
        if (isOpen) {
          renderPanelState({ items: loadedItems })
        }
      }
    })

    if (!outsideClickBound && doc) {
      outsideClickBound = true
      doc.addEventListener('click', () => {
        doc.querySelectorAll('.notif-dropdown').forEach((dropdown) => {
          dropdown.hidden = true
        })
        doc.querySelectorAll('.notif-bell-button').forEach((btn) => {
          btn.setAttribute('aria-expanded', 'false')
        })
      })
      doc.addEventListener('keydown', (evt) => {
        if (evt.key === 'Escape') {
          doc.querySelectorAll('.notif-dropdown').forEach((dropdown) => {
            dropdown.hidden = true
          })
          doc.querySelectorAll('.notif-bell-button').forEach((btn) => {
            btn.setAttribute('aria-expanded', 'false')
          })
        }
      })
    }
  }

  refreshUnread()
  return wrap
}

/**
 * Render the standalone notifications management page view (loading, empty, error, list, pagination).
 */
export function renderNotificationsPage(
  container,
  payload,
  {
    onMarkRead = null,
    onMarkAllRead = null,
    onPageChange = null,
    onRetry = null,
    isLoading = false,
    errorMessage = '',
    doc = globalThis.document,
  } = {}
) {
  if (!container || !doc) return
  container.replaceChildren()

  if (isLoading) {
    const stateBox = doc.createElement('div')
    stateBox.className = 'orders-state-box'
    stateBox.textContent = 'Loading your notifications...'
    container.append(stateBox)
    return
  }

  if (errorMessage) {
    const errorBox = doc.createElement('div')
    errorBox.className = 'orders-state-box is-error'

    const msg = doc.createElement('p')
    msg.textContent = errorMessage

    const retryBtn = doc.createElement('button')
    retryBtn.type = 'button'
    retryBtn.className = 'button button-dark'
    retryBtn.textContent = 'Try again'
    retryBtn.addEventListener('click', () => {
      if (typeof onRetry === 'function') onRetry()
    })

    errorBox.append(msg, retryBtn)
    container.append(errorBox)
    return
  }

  const results = Array.isArray(payload?.results) ? payload.results : []
  const unreadCount = Number(payload?.unread_count) || 0

  if (results.length === 0) {
    const emptyState = doc.createElement('div')
    emptyState.className = 'cart-empty-state'

    const eyebrow = doc.createElement('span')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'INBOX CLEAR'

    const heading = doc.createElement('h2')
    heading.textContent = 'No notifications yet.'

    const copy = doc.createElement('p')
    copy.textContent =
      'Updates on your order status and online payments will appear here.'

    const actions = doc.createElement('div')
    actions.className = 'confirmation-actions'

    const ordersLink = doc.createElement('a')
    ordersLink.href = '/my-orders/'
    ordersLink.className = 'button button-dark'
    ordersLink.textContent = 'View My Orders ↗'

    const shopLink = doc.createElement('a')
    shopLink.href = '/#latestProducts'
    shopLink.className = 'button button-light'
    shopLink.textContent = 'Browse products'

    actions.append(ordersLink, shopLink)
    emptyState.append(eyebrow, heading, copy, actions)
    container.append(emptyState)
    return
  }

  const toolbar = doc.createElement('div')
  toolbar.className = 'notif-page-toolbar'

  const summary = doc.createElement('span')
  summary.className = 'notif-page-summary'
  summary.textContent =
    unreadCount > 0 ? `${unreadCount} unread notification(s)` : 'All caught up'

  const markAllBtn = doc.createElement('button')
  markAllBtn.type = 'button'
  markAllBtn.id = 'markAllNotificationsReadBtn'
  markAllBtn.className = 'button button-light'
  markAllBtn.textContent = 'Mark all as read'
  markAllBtn.disabled = unreadCount === 0
  markAllBtn.addEventListener('click', () => {
    if (typeof onMarkAllRead === 'function') {
      markAllBtn.disabled = true
      onMarkAllRead()
    }
  })

  toolbar.append(summary, markAllBtn)

  const listEl = doc.createElement('div')
  listEl.className = 'notif-page-list'
  renderNotificationItems(listEl, results, {
    compact: false,
    doc,
    onMarkRead,
  })

  container.append(toolbar, listEl)

  const currentPage = Number(payload?.page) || 1
  const totalPages = Number(payload?.total_pages) || 1
  const hasPrev = Boolean(payload?.previous)
  const hasNext = Boolean(payload?.next)

  if (totalPages > 1 || hasPrev || hasNext) {
    const pagination = doc.createElement('nav')
    pagination.className = 'orders-pagination'
    pagination.setAttribute('aria-label', 'Notifications pagination')

    const prevBtn = doc.createElement('button')
    prevBtn.type = 'button'
    prevBtn.className = 'button button-light orders-page-btn'
    prevBtn.textContent = '← Previous'
    prevBtn.disabled = !hasPrev
    prevBtn.addEventListener('click', () => {
      if (hasPrev && typeof onPageChange === 'function') {
        onPageChange(currentPage - 1)
      }
    })

    const indicator = doc.createElement('span')
    indicator.className = 'orders-page-indicator'
    indicator.textContent = `Page ${currentPage} of ${totalPages}`

    const nextBtn = doc.createElement('button')
    nextBtn.type = 'button'
    nextBtn.className = 'button button-light orders-page-btn'
    nextBtn.textContent = 'Next →'
    nextBtn.disabled = !hasNext
    nextBtn.addEventListener('click', () => {
      if (hasNext && typeof onPageChange === 'function') {
        onPageChange(currentPage + 1)
      }
    })

    pagination.append(prevBtn, indicator, nextBtn)
    container.append(pagination)
  }
}
