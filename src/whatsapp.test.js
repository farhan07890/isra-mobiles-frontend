import test from 'node:test'
import assert from 'node:assert/strict'
import {
  WHATSAPP_ACCESSIBLE_LABEL,
  WHATSAPP_NUMBER,
  WHATSAPP_PREFILLED_MESSAGE,
  WHATSAPP_UNCONFIGURED_MESSAGE,
  buildWhatsAppUrl,
  createWhatsAppButtonElement,
  initFloatingWhatsAppButton,
  isWhatsAppNumberConfigured,
  shouldShowWhatsAppButton,
} from './whatsapp.js'

function createStubNode(tagName = 'div') {
  const attrs = new Map()
  const listeners = new Map()
  const classes = new Set()
  const children = []
  let innerHtmlValue = ''

  const node = {
    tagName: String(tagName).toUpperCase(),
    id: '',
    href: '',
    target: '',
    rel: '',
    type: '',
    dataset: {},
    children,
    set className(val) {
      classes.clear()
      String(val || '')
        .split(/\s+/)
        .filter(Boolean)
        .forEach((c) => classes.add(c))
    },
    get className() {
      return Array.from(classes).join(' ')
    },
    classList: {
      add: (...items) => items.forEach((c) => classes.add(c)),
      remove: (...items) => items.forEach((c) => classes.delete(c)),
      contains: (item) => classes.has(item),
    },
    setAttribute(name, val) {
      attrs.set(name, String(val))
    },
    getAttribute(name) {
      return attrs.get(name) ?? null
    },
    hasAttribute(name) {
      return attrs.has(name)
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, [])
      listeners.get(type).push(fn)
    },
    dispatchEvent(evt) {
      for (const fn of listeners.get(evt.type) || []) {
        fn(evt)
      }
    },
    append(...nodes) {
      nodes.forEach((n) => children.push(n))
    },
    remove() {
      node._removed = true
    },
    set innerHTML(val) {
      innerHtmlValue = String(val)
    },
    get innerHTML() {
      return innerHtmlValue
    },
  }
  return node
}

function createStubDocument() {
  const body = createStubNode('body')
  return {
    body,
    createElement: (tag) => createStubNode(tag),
    querySelector: (selector) => {
      if (selector === '#whatsappContactButton') {
        return body.children.find((el) => el.id === 'whatsappContactButton' && !el._removed) || null
      }
      return null
    },
  }
}

test('isWhatsAppNumberConfigured validates international numbers cleanly and rejects placeholders', () => {
  assert.equal(typeof WHATSAPP_NUMBER, 'string')
  assert.equal(isWhatsAppNumberConfigured('91XXXXXXXXXX'), false)
  assert.equal(isWhatsAppNumberConfigured(''), false)
  assert.equal(isWhatsAppNumberConfigured('+919876543210'), false)
  assert.equal(isWhatsAppNumberConfigured('91 9876543210'), false)
  assert.equal(isWhatsAppNumberConfigured('91-9876543210'), false)
  assert.equal(isWhatsAppNumberConfigured('0123456789'), false)
  assert.equal(isWhatsAppNumberConfigured('911234'), false)
  assert.equal(isWhatsAppNumberConfigured('919876543210'), true)
})

test('buildWhatsAppUrl encodes message cleanly only when configured with real number', () => {
  assert.equal(buildWhatsAppUrl({ number: '91XXXXXXXXXX' }), null)

  const url = buildWhatsAppUrl({ number: '919876543210' })
  assert.equal(
    url,
    `https://wa.me/919876543210?text=${encodeURIComponent(WHATSAPP_PREFILLED_MESSAGE)}`
  )
  assert.ok(url.includes('Hello%20ISRA%20MOBILES%2C%20I%20need%20assistance'))
})

test('shouldShowWhatsAppButton displays on public shopping/repair routes and excludes login/checkout', () => {
  assert.equal(shouldShowWhatsAppButton('/'), true)
  assert.equal(shouldShowWhatsAppButton('/products/iphone-17/'), true)
  assert.equal(shouldShowWhatsAppButton('/repairs/'), true)
  assert.equal(shouldShowWhatsAppButton('/cart/'), true)
  assert.equal(shouldShowWhatsAppButton('/account/'), true)
  assert.equal(shouldShowWhatsAppButton('/my-orders/'), true)
  assert.equal(shouldShowWhatsAppButton('/my-repair-appointments/'), true)
  assert.equal(shouldShowWhatsAppButton('/notifications/'), true)

  assert.equal(shouldShowWhatsAppButton('/login/'), false)
  assert.equal(shouldShowWhatsAppButton('/login.html'), false)
  assert.equal(shouldShowWhatsAppButton('/checkout/'), false)
  assert.equal(shouldShowWhatsAppButton('/checkout.html'), false)
  assert.equal(shouldShowWhatsAppButton('/order-confirmation/'), false)
})

test('createWhatsAppButtonElement renders safe placeholder button without broken wa.me href or exposed number', () => {
  const doc = createStubDocument()
  const notices = []
  const btn = createWhatsAppButtonElement({
    doc,
    number: '91XXXXXXXXXX',
    onNotify: (msg, opts) => notices.push({ msg, opts }),
  })

  assert.equal(btn.tagName, 'BUTTON')
  assert.equal(btn.type, 'button')
  assert.equal(btn.href, '')
  assert.equal(btn.getAttribute('aria-label'), WHATSAPP_ACCESSIBLE_LABEL)
  assert.equal(btn.getAttribute('title'), WHATSAPP_ACCESSIBLE_LABEL)
  assert.equal(btn.dataset.whatsappConfigured, 'false')
  assert.ok(btn.innerHTML.includes('<svg'))
  assert.equal(btn.innerHTML.includes('91XXXXXXXXXX'), false)

  btn.dispatchEvent({ type: 'click', preventDefault() {} })
  assert.equal(notices.length, 1)
  assert.equal(notices[0].msg, WHATSAPP_UNCONFIGURED_MESSAGE)
})

test('createWhatsAppButtonElement renders external safe anchor when test WhatsApp number is configured', () => {
  const doc = createStubDocument()
  const link = createWhatsAppButtonElement({
    doc,
    number: '919876543210',
  })

  assert.equal(link.tagName, 'A')
  assert.equal(
    link.href,
    `https://wa.me/919876543210?text=${encodeURIComponent(WHATSAPP_PREFILLED_MESSAGE)}`
  )
  assert.equal(link.target, '_blank')
  assert.equal(link.rel, 'noopener noreferrer')
  assert.equal(link.getAttribute('aria-label'), WHATSAPP_ACCESSIBLE_LABEL)
  assert.equal(link.getAttribute('title'), WHATSAPP_ACCESSIBLE_LABEL)
  assert.equal(link.innerHTML.includes('919876543210'), false)
  assert.equal(link.getAttribute('aria-label').includes('919876543210'), false)
})

test('initFloatingWhatsAppButton mounts once on eligible pages and skips excluded routes', () => {
  const doc = createStubDocument()
  const first = initFloatingWhatsAppButton(doc, { pathname: '/repairs/' })
  const second = initFloatingWhatsAppButton(doc, { pathname: '/repairs/' })

  assert.ok(first)
  assert.equal(first, second)
  assert.equal(doc.body.children.filter((c) => !c._removed).length, 1)
  assert.equal(doc.body.classList.contains('has-whatsapp-fab'), true)

  const suppressed = initFloatingWhatsAppButton(doc, { pathname: '/checkout/' })
  assert.equal(suppressed, null)
  assert.equal(doc.body.children.filter((c) => !c._removed).length, 0)
  assert.equal(doc.body.classList.contains('has-whatsapp-fab'), false)
})
