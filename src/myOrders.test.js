import test from 'node:test'
import assert from 'node:assert/strict'
import { renderOrderDetail, renderOrdersList } from './myOrdersView.js'

function createFakeElement(tagName = 'div') {
  const listeners = new Map()
  const attrs = new Map()
  const classes = new Set()
  const el = {
    tagName: String(tagName).toUpperCase(),
    id: '',
    className: '',
    textContent: '',
    value: '',
    href: '',
    src: '',
    alt: '',
    type: '',
    maxLength: null,
    placeholder: '',
    hidden: false,
    disabled: false,
    focused: false,
    dataset: {},
    children: [],
    parentNode: null,
    focus() {
      el.focused = true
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
    replaceChildren(...nodes) {
      el.children = []
      el.append(...nodes)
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
            ? child.classList.contains(classMatch)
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

function collectText(node) {
  if (!node || typeof node !== 'object') return ''
  return [node.textContent || '', ...(node.children || []).map(collectText)]
    .filter(Boolean)
    .join(' ')
}

function makeFakeOrder(overrides = {}) {
  return {
    order_number: 'IM-2026-000101',
    created_at: '2026-12-31T10:00:00Z',
    order_status: 'pending',
    order_status_display: 'Pending',
    payment_method: 'razorpay',
    payment_method_display: 'Online Payment (Razorpay)',
    payment_status: 'pending',
    payment_status_display: 'Pending',
    payment_expires_at: '2026-12-31T10:30:00Z',
    is_expired: false,
    can_cancel: true,
    cancellation_reason: '',
    payment_reconciliation_required: false,
    payment_reconciliation_status: 'none',
    fulfilment_method: 'home_delivery',
    fulfilment_method_display: 'Home Delivery',
    customer_name: 'Amina Khan',
    customer_mobile: '9876543210',
    building_details: '12B Residency',
    street_locality: 'MG Road',
    area: 'Central',
    city: 'Bengaluru',
    state: 'Karnataka',
    pin_code: '560001',
    subtotal: '25000.00',
    delivery_charge: null,
    total: '25000.00',
    items: [
      {
        product_name: 'Samsung Galaxy S22',
        product_slug: 'samsung-galaxy-s22',
        variant_sku: 'S22-128-BLK',
        variant_attributes: { storage: '128GB', colour: 'Phantom Black' },
        quantity: 1,
        unit_price: '25000.00',
        line_subtotal: '25000.00',
      },
    ],
    status_history: [
      {
        previous_status: '',
        new_status: 'pending',
        new_status_display: 'Pending',
        message: 'Order placed.',
        created_at: '2026-12-31T10:00:00Z',
      },
    ],
    ...overrides,
  }
}

test('renderOrdersList displays expired and Payment Under Review pills without leaking internal metadata', () => {
  globalThis.document = { createElement: createFakeElement }
  const container = createFakeElement('div')

  renderOrdersList(container, {
    page: 1,
    total_pages: 1,
    results: [
      {
        order_number: 'IM-2026-000999',
        created_at: '2026-12-31T09:00:00Z',
        order_status: 'cancelled',
        order_status_display: 'Cancelled',
        is_expired: true,
        payment_status: 'failed',
        payment_status_display: 'Failed',
        payment_reconciliation_required: true,
        payment_reconciliation_status: 'pending_review',
        fulfilment_method: 'home_delivery',
        total: '25000.00',
        item_summary: [
          {
            product_name: 'Samsung Galaxy S22',
            variant_sku: 'S22-128-BLK',
            variant_attributes: { storage: '128GB' },
            quantity: 1,
          },
        ],
      },
    ],
  })

  const fullText = collectText(container)
  assert.match(fullText, /Order: Expired & Cancelled/)
  assert.match(fullText, /Payment Under Review/)
  assert.doesNotMatch(fullText, /pay_secret/i)
})

test('renderOrderDetail shows unpaid cancel controls only when can_cancel is true', () => {
  globalThis.document = { createElement: createFakeElement }

  const nonCancellableContainer = createFakeElement('div')
  renderOrderDetail(
    nonCancellableContainer,
    makeFakeOrder({
      order_status: 'confirmed',
      payment_status: 'paid',
      can_cancel: false,
      payment_expires_at: null,
    })
  )
  assert.equal(nonCancellableContainer.querySelector('#orderCancelSection'), null)

  const cancellableContainer = createFakeElement('div')
  renderOrderDetail(cancellableContainer, makeFakeOrder({ can_cancel: true }))
  assert.ok(cancellableContainer.querySelector('#orderCancelSection'))
  assert.ok(cancellableContainer.querySelector('#openCancelOrderButton'))
  const confirmBox = cancellableContainer.querySelector('#cancelOrderConfirmBox')
  assert.ok(confirmBox)
  assert.equal(confirmBox.hidden, true)
  assert.match(collectText(cancellableContainer), /Payment window deadline:/)
})

test('renderOrderDetail handles 2-step confirmation, keep order abort, loading lock against double click, and refresh on confirm', async () => {
  globalThis.document = { createElement: createFakeElement }
  const container = createFakeElement('div')

  let resolveCancel = null
  const cancelCalls = []
  const cancelFn = (orderNumber, reason) => {
    cancelCalls.push({ orderNumber, reason })
    return new Promise((resolve) => {
      resolveCancel = resolve
    })
  }

  renderOrderDetail(container, makeFakeOrder({ can_cancel: true }), { cancelFn })

  const openBtn = container.querySelector('#openCancelOrderButton')
  const confirmBox = container.querySelector('#cancelOrderConfirmBox')
  const abortBtn = container.querySelector('#abortCancelOrderButton')
  const confirmBtn = container.querySelector('#confirmCancelOrderButton')
  const reasonInput = container.querySelector(`#cancelReason-IM-2026-000101`)

  await openBtn.trigger('click')
  assert.equal(confirmBox.hidden, false)
  assert.equal(openBtn.hidden, true)
  assert.equal(reasonInput.focused, true)

  await abortBtn.trigger('click')
  assert.equal(confirmBox.hidden, true)
  assert.equal(openBtn.hidden, false)
  assert.equal(cancelCalls.length, 0)

  await openBtn.trigger('click')
  reasonInput.value = 'Ordered wrong storage size'

  // Trigger two clicks concurrently to verify double-click guard
  const firstClick = confirmBtn.trigger('click')
  const secondClick = confirmBtn.trigger('click')

  assert.equal(cancelCalls.length, 1)
  assert.equal(cancelCalls[0].orderNumber, 'IM-2026-000101')
  assert.equal(cancelCalls[0].reason, 'Ordered wrong storage size')
  assert.equal(confirmBtn.disabled, true)
  assert.equal(abortBtn.disabled, true)
  assert.equal(confirmBtn.textContent, 'Cancelling order...')

  resolveCancel({
    ok: true,
    status: 200,
    data: {
      order: makeFakeOrder({
        order_status: 'cancelled',
        order_status_display: 'Cancelled',
        can_cancel: false,
        cancellation_reason: 'Ordered wrong storage size',
        status_history: [
          {
            previous_status: 'pending',
            new_status: 'cancelled',
            new_status_display: 'Cancelled',
            message: 'Cancelled by customer.',
            created_at: '2026-12-31T10:05:00Z',
          },
        ],
      }),
    },
  })
  await Promise.all([firstClick, secondClick])

  assert.equal(container.querySelector('#orderCancelSection'), null)
  const feedback = container.querySelector('#orderActionFeedbackBanner')
  assert.ok(feedback)
  assert.match(collectText(feedback), /Order cancelled and any reserved inventory has been released/)
  assert.match(collectText(container.querySelector('#orderLifecycleBanner')), /Ordered wrong storage size/)
})

test('renderOrderDetail refreshes state on 409 conflict and renders neutral reconciliation notice without leaking internal IDs', async () => {
  globalThis.document = { createElement: createFakeElement }
  const container = createFakeElement('div')

  const cancelFn = async () => ({
    ok: false,
    status: 409,
    data: {
      detail: 'Payment was already captured for this order.',
      order: makeFakeOrder({
        order_status: 'cancelled',
        is_expired: true,
        payment_status: 'failed',
        can_cancel: false,
        payment_reconciliation_required: true,
        payment_reconciliation_status: 'pending_review',
      }),
    },
  })

  renderOrderDetail(container, makeFakeOrder({ can_cancel: true }), { cancelFn })
  await container.querySelector('#openCancelOrderButton').trigger('click')
  await container.querySelector('#confirmCancelOrderButton').trigger('click')

  assert.equal(container.querySelector('#orderCancelSection'), null)
  const feedback = container.querySelector('#orderActionFeedbackBanner')
  assert.ok(feedback)
  assert.match(collectText(feedback), /Payment was already captured for this order/)
  const banner = container.querySelector('#orderLifecycleBanner')
  assert.ok(banner)
  assert.match(collectText(banner), /Payment Under Review/)
  assert.match(collectText(banner), /late payment confirmation/i)
})
