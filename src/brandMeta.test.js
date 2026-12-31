import test from 'node:test'
import assert from 'node:assert/strict'
import {
  getCanonicalRouteForHtml,
  resolveProductionSiteOrigin,
  transformBrandMetadataHtml,
} from './brandMeta.js'
import { renderSiteFooter, renderSubpageHeader } from './navbar.js'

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
})

test('getCanonicalRouteForHtml maps public routes and skips private/dynamic pages', () => {
  assert.equal(getCanonicalRouteForHtml('C:\\repo\\frontend\\index.html'), '/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/repairs.html'), '/repairs/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/catalogue/index.html'), '/catalogue/')
  assert.equal(getCanonicalRouteForHtml('C:\\repo\\frontend\\categories\\index.html'), '/categories/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/about/index.html'), '/about/')
  assert.equal(getCanonicalRouteForHtml('C:\\repo\\frontend\\contact\\index.html'), '/contact/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/pricing/index.html'), '/pricing/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/terms/index.html'), '/terms/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/privacy/index.html'), '/privacy/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/refund-policy/index.html'), '/refund-policy/')
  assert.equal(getCanonicalRouteForHtml('/workspace/frontend/shipping-policy/index.html'), '/shipping-policy/')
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
  assert.ok(footerHtml.includes('Information &amp; Policies'))
  ;[
    '/about/',
    '/contact/',
    '/pricing/',
    '/terms/',
    '/privacy/',
    '/refund-policy/',
    '/shipping-policy/',
  ].forEach((href) => {
    assert.ok(footerHtml.includes(`href="${href}"`), `Footer missing link to ${href}`)
  })
  assert.ok(!footerHtml.includes('Guest &amp; Member Checkout'))
})
