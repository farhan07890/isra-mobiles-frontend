import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  DEFAULT_STORE_PICKUP_MAP_URL,
  getMissingBusinessFields,
  resolveBusinessDetails,
} from './businessInfo.js'
import {
  INFO_PAGE_META,
  POLICY_PAGE_NAV,
  buildInfoPageSections,
  renderInfoPageContent,
} from './infoPagesContent.js'

const SRC_DIR = path.dirname(fileURLToPath(import.meta.url))
const FRONTEND_DIR = path.resolve(SRC_DIR, '..')

function createStubElement(tagName) {
  const el = {
    tagName: tagName.toUpperCase(),
    className: '',
    textContent: '',
    innerHTML: '',
    href: '',
    target: '',
    rel: '',
    attributes: {},
    children: [],
    setAttribute(k, v) {
      this.attributes[k] = String(v)
    },
    append(...nodes) {
      nodes.forEach((n) => {
        if (typeof n === 'string') {
          this.textContent += n
        } else if (n) {
          this.children.push(n)
        }
      })
    },
    replaceChildren(...nodes) {
      this.children = []
      this.textContent = ''
      this.append(...nodes)
    },
    findAll(pred, out = []) {
      if (pred(this)) out.push(this)
      this.children.forEach((c) => c.findAll?.(pred, out))
      return out
    },
  }
  return el
}

test('all seven Razorpay public business and policy HTML entries and scripts exist cleanly', () => {
  assert.equal(POLICY_PAGE_NAV.length, 7)
  const expectedSlugs = [
    'about',
    'contact',
    'pricing',
    'terms',
    'privacy',
    'refund-policy',
    'shipping-policy',
  ]
  assert.deepEqual(
    POLICY_PAGE_NAV.map((item) => item.id),
    expectedSlugs
  )

  expectedSlugs.forEach((slug) => {
    const htmlPath = path.join(FRONTEND_DIR, slug, 'index.html')
    assert.ok(fs.existsSync(htmlPath), `Missing ${slug}/index.html`)
    const html = fs.readFileSync(htmlPath, 'utf8')
    assert.ok(html.includes(`data-info-page="${slug}"`))
    assert.ok(html.includes('/src/infoPage.js'))
    assert.ok(!html.includes('noindex'))
    assert.ok(html.includes('ISRA MOBILES'))
  })

  const robotsPath = path.join(FRONTEND_DIR, 'public', 'robots.txt')
  assert.ok(fs.existsSync(robotsPath))
  const robots = fs.readFileSync(robotsPath, 'utf8')
  assert.ok(robots.includes('Allow: /catalogue/'))
  assert.ok(robots.includes('Allow: /categories/'))
  expectedSlugs.forEach((slug) => {
    assert.ok(robots.includes(`Allow: /${slug}/`))
  })
  assert.ok(!robots.includes('http://'))
  assert.ok(!robots.includes('https://'))
})

test('policy contents enforce online-only payments, manual refund verification, and zero fabricated facts', () => {
  const pricingText = JSON.stringify(buildInfoPageSections('pricing'))
  assert.ok(pricingText.includes('₹0'))
  assert.ok(!pricingText.includes('Flat ₹'))

  const termsText = JSON.stringify(buildInfoPageSections('terms')).toLowerCase()
  assert.ok(termsText.includes('online payments only'))
  assert.ok(termsText.includes('cash on delivery (pay on delivery) is not available'))
  assert.ok(!termsText.includes('cash on delivery is supported'))

  const refundText = JSON.stringify(buildInfoPageSections('refund-policy')).toLowerCase()
  assert.ok(refundText.includes('does not currently issue automatic instant refunds'))
  assert.ok(refundText.includes('needs recovery'))
  assert.ok(refundText.includes('repair appointments'))

  const privacyText = JSON.stringify(buildInfoPageSections('privacy'))
  assert.ok(privacyText.includes('Google Identity Services'))
  assert.ok(privacyText.includes('Razorpay'))
  assert.ok(privacyText.includes('Brevo'))

  const shippingText = JSON.stringify(buildInfoPageSections('shipping-policy'))
  assert.ok(shippingText.includes('Serviceable'))
  assert.ok(shippingText.includes('₹0 delivery charge'))
})

test('businessInfo merges live /api/orders/config/ data without fabricating missing business details', () => {
  const missingDefault = getMissingBusinessFields(null)
  assert.ok(missingDefault.includes('Official business/legal name'))
  assert.ok(missingDefault.includes('Customer support email'))
  assert.ok(!missingDefault.includes('Customer support phone number'))

  const resolvedDefault = resolveBusinessDetails(null)
  assert.equal(resolvedDefault.supportPhone, '+91 9743823608')

  const resolvedWithBackend = resolveBusinessDetails({
    store_pickup_location: 'Main Road Electronics Plaza, Shop 4',
    store_pickup_map_url: DEFAULT_STORE_PICKUP_MAP_URL,
    store_timezone: 'Asia/Kolkata',
  })
  assert.equal(resolvedWithBackend.shopAddress, 'Main Road Electronics Plaza, Shop 4')
  assert.equal(resolvedWithBackend.storePickupMapUrl, DEFAULT_STORE_PICKUP_MAP_URL)
  assert.equal(resolvedWithBackend.supportEmail, '')
})

test('renderInfoPageContent renders accessible heading, sidebar links, and contact cards cleanly', () => {
  const fakeDoc = {
    createElement: (tag) => createStubElement(tag),
  }
  Object.keys(INFO_PAGE_META).forEach((pageId) => {
    const root = createStubElement('div')
    root.ownerDocument = fakeDoc
    renderInfoPageContent(root, pageId, {
      storeConfig: {
        store_pickup_location: 'Verified Store Address',
        store_pickup_map_url: DEFAULT_STORE_PICKUP_MAP_URL,
      },
    })
    const h1s = root.findAll((el) => el.tagName === 'H1')
    assert.equal(h1s.length, 1)
    assert.equal(h1s[0].textContent, INFO_PAGE_META[pageId].title)
    const navLinks = root.findAll((el) => el.className?.includes('info-sidebar-link'))
    assert.equal(navLinks.length, 7)
  })
})
