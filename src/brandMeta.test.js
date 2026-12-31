import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import {
  getCanonicalRouteForHtml,
  resolveProductionSiteOrigin,
  transformBrandMetadataHtml,
} from './brandMeta.js'
import { renderSiteFooter, renderSubpageHeader } from './navbar.js'
import { resolveMpaTarget } from '../vite.config.js'

test('resolveProductionSiteOrigin resolves Netlify/Vercel/VITE origins and rejects localhost', () => {
  assert.equal(resolveProductionSiteOrigin({}), '')
  assert.equal(resolveProductionSiteOrigin({ VITE_SITE_URL: 'http://localhost:5173' }), '')
  assert.equal(resolveProductionSiteOrigin({ URL: 'https://127.0.0.1:8000/' }), '')
  assert.equal(
    resolveProductionSiteOrigin({ URL: 'https://example-store.netlify.app/' }),
    'https://example-store.netlify.app'
  )
  assert.equal(
    resolveProductionSiteOrigin({
      VITE_SITE_URL: 'https://custom.example.com/',
      URL: 'https://fallback.netlify.app',
    }),
    'https://custom.example.com'
  )
  assert.equal(
    resolveProductionSiteOrigin({ VERCEL_PROJECT_PRODUCTION_URL: 'shop.example.org' }),
    'https://shop.example.org'
  )
  assert.equal(
    resolveProductionSiteOrigin({ CF_PAGES_URL: 'https://isra-mobiles.pages.dev/' }),
    'https://isra-mobiles.pages.dev'
  )
  assert.equal(
    resolveProductionSiteOrigin({
      VITE_SITE_URL: 'https://isramobiles.in/',
      CF_PAGES_URL: 'https://isra-mobiles.pages.dev',
    }),
    'https://isramobiles.in'
  )
})

test('getCanonicalRouteForHtml maps public routes and skips private/dynamic pages', () => {
  assert.equal(getCanonicalRouteForHtml('C:\\repo\\frontend\\index.html'), '/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/repairs.html'), '/repairs/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/product.html'), '')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/checkout.html'), '')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/login.html'), '')
})

test('transformBrandMetadataHtml rewrites OG image and injects canonical + og:url when origin is set', () => {
  const sampleHtml = '<head><meta property="og:image" content="/og-image.png" /><meta name="twitter:image" content="/og-image.png" /></head>'

  const untouched = transformBrandMetadataHtml(sampleHtml, {
    filename: 'index.html',
    siteOrigin: '',
  })
  assert.equal(untouched, sampleHtml)

  const transformed = transformBrandMetadataHtml(sampleHtml, {
    filename: 'frontend/index.html',
    siteOrigin: 'https://brand.example.com/',
  })
  assert.ok(transformed.html.includes('content="https://brand.example.com/og-image.png"'))
  assert.equal(transformed.tags.length, 2)
  assert.deepEqual(transformed.tags[0], {
    tag: 'link',
    attrs: { rel: 'canonical', href: 'https://brand.example.com/' },
    injectTo: 'head',
  })
  assert.deepEqual(transformed.tags[1], {
    tag: 'meta',
    attrs: { property: 'og:url', content: 'https://brand.example.com/' },
    injectTo: 'head',
  })
})

test('renderSubpageHeader and renderSiteFooter embed official logo assets linking home with original aspect ratios', () => {
  const headerHtml = renderSubpageHeader({ isHome: true })
  assert.ok(headerHtml.includes('src="/brand-logo-navbar.png"'))
  assert.ok(headerHtml.includes('width="615"'))
  assert.ok(headerHtml.includes('height="281"'))
  assert.ok(headerHtml.includes('href="/" class="logo"'))

  const footerHtml = renderSiteFooter()
  assert.ok(footerHtml.includes('src="/brand-logo-footer.png"'))
  assert.ok(footerHtml.includes('width="411"'))
  assert.ok(footerHtml.includes('height="150"'))
})

test('Vite middleware and Cloudflare Pages _redirects handle direct navigation and refresh of all nested MPA routes', () => {
  const routeChecks = [
    ['/products/iphone-17/', '/product.html'],
    ['/products/samsung-galaxy-s22-ultra/', '/product.html'],
    ['/cart', '/cart.html'],
    ['/cart/', '/cart.html'],
    ['/checkout', '/checkout.html'],
    ['/checkout/', '/checkout.html'],
    ['/order-confirmation', '/order-confirmation.html'],
    ['/order-confirmation/', '/order-confirmation.html'],
    ['/login', '/login.html'],
    ['/login/', '/login.html'],
    ['/account', '/account.html'],
    ['/account/', '/account.html'],
    ['/notifications', '/notifications.html'],
    ['/notifications/', '/notifications.html'],
    ['/repairs', '/repairs.html'],
    ['/repairs/', '/repairs.html'],
    ['/repairs/apple/', '/repairs.html'],
    ['/my-orders', '/my-orders.html'],
    ['/my-orders/', '/my-orders.html'],
    ['/my-orders/IM-20261231-ABC123/', '/my-orders.html'],
    ['/my-repair-appointments', '/my-repair-appointments.html'],
    ['/my-repair-appointments/', '/my-repair-appointments.html'],
    ['/my-repair-appointments/IM-REP-20261231-001/', '/my-repair-appointments.html'],
  ]

  for (const [pathname, expectedHtml] of routeChecks) {
    assert.equal(resolveMpaTarget(pathname), expectedHtml, `Vite rewrite mismatch for ${pathname}`)
  }

  const srcDir = path.dirname(fileURLToPath(import.meta.url))
  const frontendDir = path.resolve(srcDir, '..')
  const redirectsContent = fs.readFileSync(
    path.join(frontendDir, 'public', '_redirects'),
    'utf-8'
  )
  const headersContent = fs.readFileSync(
    path.join(frontendDir, 'public', '_headers'),
    'utf-8'
  )

  // Verify no external /api/* Netlify proxy assumption exists in _redirects
  assert.doesNotMatch(redirectsContent, /\/api\/\*/)

  const redirectLines = redirectsContent
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))

  const redirectMap = new Map()
  for (const line of redirectLines) {
    const [src, target, statusCode] = line.split(/\s+/)
    assert.equal(statusCode, '200', `Expected 200 rewrite status for ${src}`)
    const htmlFile = target.replace(/^\//, '')
    assert.ok(
      fs.existsSync(path.join(frontendDir, htmlFile)),
      `Redirect target ${htmlFile} missing in frontend/`
    )
    redirectMap.set(src, target)
  }

  for (const expectedRule of [
    ['/products/*', '/product.html'],
    ['/my-orders/*', '/my-orders.html'],
    ['/my-repair-appointments/*', '/my-repair-appointments.html'],
    ['/repairs/*', '/repairs.html'],
    ['/cart/', '/cart.html'],
    ['/checkout/', '/checkout.html'],
    ['/order-confirmation/', '/order-confirmation.html'],
    ['/login/', '/login.html'],
    ['/account/', '/account.html'],
    ['/notifications/', '/notifications.html'],
  ]) {
    assert.equal(redirectMap.get(expectedRule[0]), expectedRule[1])
  }

  // Verify Cloudflare Pages _headers preserves required security headers from netlify.toml
  for (const expectedHeader of [
    'X-Frame-Options: DENY',
    'X-Content-Type-Options: nosniff',
    'Referrer-Policy: strict-origin-when-cross-origin',
    'Permissions-Policy: camera=(), microphone=(), geolocation=()',
    'Strict-Transport-Security: max-age=31536000; includeSubDomains',
    "Content-Security-Policy: frame-ancestors 'none'; object-src 'none'; base-uri 'self';",
  ]) {
    assert.ok(headersContent.includes(expectedHeader), `Missing header: ${expectedHeader}`)
  }
})
