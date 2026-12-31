import { resolveMediaUrl, getPrimaryProductImage, getProductDisplayPricing } from './catalogueFilters.js'
import { getProductStockSummary } from './productVariants.js'
import { renderIconSvg } from './icons.js'

/**
 * Render one standardized product catalogue card element that links cleanly to `/products/<slug>/`.
 */
export function buildProductCardElement(product, { apiOrigin = '', doc = globalThis.document } = {}) {
  if (!doc || typeof doc.createElement !== 'function') {
    return null
  }

  const card = doc.createElement('article')
  card.className = 'product-card'
  card.tabIndex = 0
  card.setAttribute('role', 'link')
  card.setAttribute('aria-label', `${product?.name || 'Product'} details`)

  const productHref = `/products/${encodeURIComponent(product?.slug || '')}/`
  const navigateToProduct = () => {
    if (typeof globalThis.window !== 'undefined') {
      globalThis.window.location.href = productHref
    }
  }

  card.addEventListener('click', navigateToProduct)
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      navigateToProduct()
    }
  })

  const imageWrap = doc.createElement('div')
  imageWrap.className = 'product-image'

  const primaryImage = getPrimaryProductImage(product, apiOrigin)
  if (primaryImage?.url) {
    const img = doc.createElement('img')
    img.src = primaryImage.url
    img.alt = primaryImage.alt || product?.name || 'ISRA MOBILES device'
    img.loading = 'lazy'
    img.addEventListener('error', () => {
      img.remove()
      imageWrap.innerHTML = `
        <div class="product-image-fallback">
          ${renderIconSvg('smartphone', { size: 28 })}
          <span>Image unavailable</span>
        </div>
      `
    })
    imageWrap.appendChild(img)
  } else {
    imageWrap.innerHTML = `
      <div class="product-image-fallback">
        ${renderIconSvg('smartphone', { size: 28 })}
        <span>No product image</span>
      </div>
    `
  }

  const info = doc.createElement('div')
  info.className = 'product-info'

  const metaRow = doc.createElement('div')
  metaRow.className = 'product-card-meta'

  const categorySpan = doc.createElement('span')
  categorySpan.className = 'product-category'
  categorySpan.textContent =
    [product?.brand?.name, product?.category?.name].filter(Boolean).join(' · ') || 'Hardware'

  const stockSummary = getProductStockSummary(product)
  const stockBadge = doc.createElement('span')
  stockBadge.className = `product-stock-badge is-${stockSummary.stockStatus}`
  stockBadge.textContent = stockSummary.label

  metaRow.append(categorySpan, stockBadge)

  const titleEl = doc.createElement('h3')
  titleEl.textContent = product?.name || 'Unnamed device'

  const descEl = doc.createElement('p')
  descEl.className = 'product-card-desc'
  descEl.textContent =
    product?.description || 'View configurations, pricing and live stock details.'

  const footer = doc.createElement('div')
  footer.className = 'product-card-footer'

  const pricingBox = doc.createElement('div')
  pricingBox.className = 'product-card-pricing'

  const pricing = getProductDisplayPricing(product)
  const priceEl = doc.createElement('span')
  priceEl.className = 'price'
  priceEl.textContent = pricing.formattedPrice
  pricingBox.appendChild(priceEl)

  if (pricing.showCompareAtPrice && pricing.formattedCompareAtPrice) {
    const compareEl = doc.createElement('span')
    compareEl.className = 'compare-price-inline'
    compareEl.textContent = pricing.formattedCompareAtPrice
    pricingBox.appendChild(compareEl)
  }

  const ctaCue = doc.createElement('span')
  ctaCue.className = 'text-link'
  ctaCue.innerHTML = `Inspect ${renderIconSvg('arrowUpRight', { size: 14 })}`

  footer.append(pricingBox, ctaCue)

  info.append(metaRow, titleEl, descEl, footer)
  card.append(imageWrap, info)
  return card
}

/**
 * Safely resolve optional media logo URL for Brand cards.
 */
export function resolveBrandLogo(brand, apiOrigin = '') {
  return resolveMediaUrl(brand?.logo_url || '', apiOrigin)
}
