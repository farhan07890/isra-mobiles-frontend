const PUBLIC_CANONICAL_PATHS = new Map([
  ['index.html', '/'],
  ['repairs.html', '/repairs/'],
  ['catalogue/index.html', '/catalogue/'],
  ['categories/index.html', '/categories/'],
  ['about/index.html', '/about/'],
  ['contact/index.html', '/contact/'],
  ['pricing/index.html', '/pricing/'],
  ['terms/index.html', '/terms/'],
  ['privacy/index.html', '/privacy/'],
  ['refund-policy/index.html', '/refund-policy/'],
  ['shipping-policy/index.html', '/shipping-policy/'],
])

const LOCALHOST_HOST_RE = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i

/**
 * Resolve a safe production HTTP(S) origin from build environment variables,
 * rejecting localhost or unconfigured values so localhost/fabricated domains never leak.
 */
export function resolveProductionSiteOrigin(env = process.env) {
  const candidates = [
    env?.VITE_SITE_URL,
    env?.URL,
    env?.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${String(env.VERCEL_PROJECT_PRODUCTION_URL).replace(/^https?:\/\//i, '')}`
      : '',
  ]

  for (const candidate of candidates) {
    const cleaned = String(candidate || '').trim().replace(/\/+$/, '')
    if (!cleaned || !/^https?:\/\//i.test(cleaned)) {
      continue
    }
    try {
      const parsed = new URL(cleaned)
      if (!LOCALHOST_HOST_RE.test(parsed.hostname)) {
        return `${parsed.protocol}//${parsed.host}`
      }
    } catch {
      // Ignore malformed URLs safely
    }
  }
  return ''
}

/**
 * Resolve canonical public route path for a Vite HTML entry filename, or '' if non-canonical.
 */
export function getCanonicalRouteForHtml(filename = '') {
  const normalized = String(filename || '').replace(/\\/g, '/').toLowerCase()
  const nestedMatch = normalized.match(
    /(?:^|\/)((?:catalogue|categories|about|contact|pricing|terms|privacy|refund-policy|shipping-policy)\/index\.html)$/
  )
  if (nestedMatch) {
    return PUBLIC_CANONICAL_PATHS.get(nestedMatch[1]) || ''
  }
  const baseName = normalized.split('/').pop()
  return PUBLIC_CANONICAL_PATHS.get(baseName) || ''
}

/**
 * Enrich built HTML metadata with absolute OG/Twitter image URLs and canonical URLs
 * whenever a real production domain is configured during build (e.g. Netlify CI URL).
 */
export function transformBrandMetadataHtml(html, { filename = '', siteOrigin = '' } = {}) {
  const cleanOrigin = resolveProductionSiteOrigin({ VITE_SITE_URL: siteOrigin })
  if (!cleanOrigin) {
    return html
  }

  const absOgImage = `${cleanOrigin}/og-image.png`
  const updatedHtml = String(html || '').replace(
    /content="\/og-image\.png"/g,
    `content="${absOgImage}"`
  )

  const canonicalPath = getCanonicalRouteForHtml(filename)
  if (!canonicalPath) {
    return updatedHtml
  }

  const canonicalUrl = `${cleanOrigin}${canonicalPath}`
  const extraTags = [
    {
      tag: 'link',
      attrs: { rel: 'canonical', href: canonicalUrl },
      injectTo: 'head',
    },
    {
      tag: 'meta',
      attrs: { property: 'og:url', content: canonicalUrl },
      injectTo: 'head',
    },
  ]

  return {
    html: updatedHtml,
    tags: extraTags,
  }
}
