import test from 'node:test'
import assert from 'node:assert/strict'
import {
  formatNotificationBadgeCount,
  getNotificationTargetUrl,
  markAllNotificationsRead,
  markNotificationRead,
  renderNotificationItems,
  renderNotificationsPage,
  syncNavbarNotifications,
} from './notifications.js'

function createFakeElement(tagName = 'div') {
  const listeners = new Map()
  const attrs = new Map()
  const classes = new Set()
  const el = {
    tagName: tagName.toUpperCase(),
    className: '',
    textContent: '',
    href: '',
    hidden: false,
    disabled: false,
    dataset: {},
    children: [],
    parentNode: null,
    get childElementCount() {
      return el.children.length
    },
    classList: {
      add: (...names) => names.forEach((n) => classes.add(n)),
      remove: (...names) => names.forEach((n) => classes.delete(n)),
      contains: (n) => classes.has(n) || el.className.split(/\s+/).includes(n),
    },
    setAttribute(k, v) {
      attrs.set(k, String(v))
    },
    getAttribute(k) {
      return attrs.get(k) || null
    },
    append(...nodes) {
      nodes.forEach((node) => {
        if (node && typeof node === 'object') {
          node.parentNode = el
          el.children.push(node)
        }
      })
    },
    insertBefore(newNode, refNode) {
      newNode.parentNode = el
      const idx = el.children.indexOf(refNode)
      if (idx === -1) {
        el.children.push(newNode)
      } else {
        el.children.splice(idx, 0, newNode)
      }
    },
    replaceChildren(...nodes) {
      el.children = []
      el.append(...nodes)
    },
    remove() {
      if (el.parentNode) {
        el.parentNode.children = el.parentNode.children.filter((c) => c !== el)
        el.parentNode = null
      }
    },
    addEventListener(type, fn) {
      const list = listeners.get(type) || []
      list.push(fn)
      listeners.set(type, list)
    },
    async trigger(type, evt = {}) {
      const event = {
        stopPropagation() {},
        preventDefault() {},
        ...evt,
      }
      for (const fn of listeners.get(type) || []) {
        await fn(event)
      }
    },
    querySelector(selector) {
      return el.querySelectorAll(selector)[0] || null
    },
    querySelectorAll(selector) {
      const classMatch = selector.startsWith('.') ? selector.slice(1) : null
      const idMatch = selector.startsWith('#') ? selector.slice(1) : null
      const matches = []
      const walk = (node) => {
        for (const child of node.children || []) {
          const hit = classMatch
            ? child.className.split(/\s+/).includes(classMatch) || child.classList.contains(classMatch)
            : idMatch
              ? child.id === idMatch
              : child.tagName.toLowerCase() === selector.toLowerCase()
          if (hit) matches.push(child)
          walk(child)
        }
      }
      walk(el)
      return matches
    },
  }
  return el
}

function createFakeDocument() {
  const docListeners = new Map()
  return {
    cookie: 'csrftoken=fake-csrf-token',
    createElement: (tag) => createFakeElement(tag),
    addEventListener(type, fn) {
      const list = docListeners.get(type) || []
      list.push(fn)
      docListeners.set(type, list)
    },
    querySelectorAll() {
      return []
    },
  }
}

test('notification formatters and order navigation URL helpers work cleanly', () => {
  assert.equal(formatNotificationBadgeCount(0), '')
  assert.equal(formatNotificationBadgeCount(7), '7')
  assert.equal(formatNotificationBadgeCount(120), '99+')

  assert.equal(
    getNotificationTargetUrl({ order_number: 'IM-2026-01', order_url: '/my-orders/IM-2026-01/' }),
    '/my-orders/IM-2026-01/'
  )
  assert.equal(
    getNotificationTargetUrl({ order_number: 'IM 1' }),
    '/my-orders/IM%201/'
  )
  assert.equal(getNotificationTargetUrl({ title: 'No order' }), '')
})

test('syncNavbarNotifications mounts bell when authenticated, tracks unread count, and removes when logged out', async () => {
  const doc = createFakeDocument()
  const root = createFakeElement('header')
  const navActions = createFakeElement('div')
  navActions.className = 'nav-actions'
  const cartLink = createFakeElement('a')
  cartLink.className = 'cart-link'
  navActions.append(cartLink)
  root.append(navActions)
  root.ownerDocument = doc

  let unreadCalls = 0
  let listCalls = 0
  const markedIds = []
  let markedAllCalled = false

  const sampleItems = [
    {
      id: 101,
      title: 'Order IM-1001 shipped',
      message: 'Your order has been dispatched.',
      order_number: 'IM-1001',
      order_url: '/my-orders/IM-1001/',
      is_read: false,
      created_at: '2026-12-24T13:00:00Z',
    },
    {
      id: 102,
      title: 'Order IM-1000 delivered',
      message: 'Delivered.',
      order_number: 'IM-1000',
      order_url: '/my-orders/IM-1000/',
      is_read: true,
      created_at: '2026-12-24T12:00:00Z',
    },
  ]

  // Logged-out guest does NOT mount bell or fire unread fetches
  syncNavbarNotifications(root, null, {
    fetchUnreadFn: async () => {
      unreadCalls += 1
      return { ok: true, data: { unread_count: 1 } }
    },
  })
  assert.equal(unreadCalls, 0)
  assert.equal(navActions.querySelector('.notif-bell-wrap'), null)

  // Logged-in customer mounts bell & fetches unread count
  const wrap = syncNavbarNotifications(
    root,
    { email: 'customer@gmail.com', mobile_number: '' },
    {
      fetchUnreadFn: async () => {
        unreadCalls += 1
        return { ok: true, data: { unread_count: 1 } }
      },
      fetchListFn: async () => {
        listCalls += 1
        return {
          ok: true,
          data: { unread_count: 1, results: sampleItems.map((x) => ({ ...x })) },
        }
      },
      markReadFn: async (id) => {
        markedIds.push(id)
        return { ok: true, data: { unread_count: 0 } }
      },
      markAllFn: async () => {
        markedAllCalled = true
        return { ok: true, data: { unread_count: 0 } }
      },
    }
  )
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(unreadCalls, 1)
  const badge = wrap.querySelector('.notif-count')
  assert.equal(badge.textContent, '1')
  assert.equal(badge.hidden, false)

  // Open dropdown -> fetches list and renders items + order link
  const bellBtn = wrap.querySelector('.notif-bell-button')
  await bellBtn.trigger('click')
  await new Promise((r) => setTimeout(r, 10))
  assert.equal(listCalls, 1)

  const items = wrap.querySelectorAll('.notif-item')
  assert.equal(items.length, 2)
  assert.equal(wrap.querySelector('.notif-order-link').href, '/my-orders/IM-1001/')

  // Mark one notification read
  const markReadBtn = wrap.querySelector('.notif-mark-read-btn')
  await markReadBtn.trigger('click')
  assert.deepEqual(markedIds, [101])
  assert.equal(badge.hidden, true)

  // Mark all read on logout / teardown cleanly removes bell
  const markAllBtn = wrap.querySelector('.notif-mark-all-btn')
  assert.equal(markAllBtn.disabled, true)
  syncNavbarNotifications(root, null)
  assert.equal(navActions.querySelector('.notif-bell-wrap'), null)
  assert.equal(markedAllCalled, false)
})

test('renderNotificationItems, markNotificationRead, and markAllNotificationsRead handle API and page states', async () => {
  const doc = createFakeDocument()
  const container = createFakeElement('div')

  // 1. Empty state
  renderNotificationsPage(container, { results: [], unread_count: 0 }, { doc })
  assert.match(container.querySelector('.cart-empty-state').children[1].textContent, /No notifications yet/i)

  // 2. Error state
  let retried = false
  renderNotificationsPage(container, null, {
    doc,
    errorMessage: 'Failed to load.',
    onRetry: () => {
      retried = true
    },
  })
  const errBox = container.querySelector('.orders-state-box')
  assert.equal(errBox.children[0].textContent, 'Failed to load.')
  await errBox.children[1].trigger('click')
  assert.equal(retried, true)

  // 3. List + mark all read handler
  let allReadTriggered = false
  renderNotificationsPage(
    container,
    {
      unread_count: 1,
      page: 1,
      total_pages: 1,
      results: [
        {
          id: 55,
          title: 'Payment received',
          message: 'Order paid.',
          order_number: 'IM-55',
          order_url: '/my-orders/IM-55/',
          is_read: false,
          created_at: '2026-12-24T13:15:00Z',
        },
      ],
    },
    {
      doc,
      onMarkAllRead: () => {
        allReadTriggered = true
      },
    }
  )
  await container.querySelector('#markAllNotificationsReadBtn').trigger('click')
  assert.equal(allReadTriggered, true)

  // 4. Direct API helper calls verify CSRF header & JSON handling
  const calls = []
  const fakeFetch = async (url, opts) => {
    calls.push({ url, opts })
    return {
      ok: true,
      status: 200,
      json: async () => ({ unread_count: 0, marked_read: 1 }),
    }
  }
  const r1 = await markNotificationRead(55, {
    fetchImpl: fakeFetch,
    apiBase: '/api/notifications',
    csrfToken: 'tok-1',
  })
  assert.equal(r1.ok, true)
  assert.equal(calls[0].opts.headers['X-CSRFToken'], 'tok-1')

  const r2 = await markAllNotificationsRead({
    fetchImpl: fakeFetch,
    apiBase: '/api/notifications',
    csrfToken: 'tok-1',
  })
  assert.equal(r2.ok, true)
  assert.match(calls[1].url, /\/read-all\/$/)

  // Ensure renderNotificationItems can render read items cleanly without mark-read button
  const plainList = createFakeElement('div')
  renderNotificationItems(
    plainList,
    [
      {
        id: 1,
        title: 'Delivered',
        message: 'Done',
        is_read: true,
        order_number: 'IM-1',
        order_url: '/my-orders/IM-1/',
      },
    ],
    { doc }
  )
  assert.equal(plainList.querySelector('.notif-mark-read-btn'), null)
  assert.equal(plainList.querySelector('.notif-item-state').textContent, 'Read')

  // 5. Notification mutations refresh CSRF once on confirmed CSRF 403 and skip retry on 401/permission 403
  let notifCsrfRefreshes = 0
  let markReadAttempts = 0
  const prevDoc = globalThis.document
  globalThis.document = { cookie: '' }
  try {
    const csrfRetryRes = await markNotificationRead(88, {
      apiBase: 'https://isramobileshops.onrender.com/api/notifications',
      fetchImpl: async (url, init = {}) => {
        if (url.endsWith('/api/auth/csrf/')) {
          notifCsrfRefreshes += 1
          return {
            ok: true,
            status: 200,
            json: async () => ({
              csrfToken: notifCsrfRefreshes === 1 ? 'stale-notif-csrf' : 'fresh-notif-csrf',
            }),
          }
        }
        markReadAttempts += 1
        if (markReadAttempts === 1) {
          return {
            ok: false,
            status: 403,
            json: async () => ({ detail: 'CSRF Failed: CSRF token incorrect.' }),
          }
        }
        assert.equal(init.headers['X-CSRFToken'], 'fresh-notif-csrf')
        assert.equal(init.credentials, 'include')
        return {
          ok: true,
          status: 200,
          json: async () => ({ unread_count: 0 }),
        }
      },
    })
    assert.equal(csrfRetryRes.ok, true)
    assert.equal(notifCsrfRefreshes, 2)
    assert.equal(markReadAttempts, 2)

    let nonCsrfCalls = 0
    const permRes = await markAllNotificationsRead({
      apiBase: 'https://isramobileshops.onrender.com/api/notifications',
      csrfToken: 'valid-csrf',
      fetchImpl: async () => {
        nonCsrfCalls += 1
        return {
          ok: false,
          status: 403,
          json: async () => ({ detail: 'Inactive customer account.' }),
        }
      },
    })
    assert.equal(permRes.ok, false)
    assert.equal(permRes.status, 403)
    assert.equal(nonCsrfCalls, 1)
  } finally {
    globalThis.document = prevDoc
  }
})
