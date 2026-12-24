import './style.css'
import { initAuthNavbar } from './auth.js'
import { addToCart, initCartSync } from './cart.js'
import { resolveApiOrigin, resolveMediaUrl } from './catalogueFilters.js'
import { renderIconSvg } from './icons.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import {
  createProductVariantState,
  formatPrice,
  formatVariantLabel,
  getVariantAttributeEntries,
  getVariantPricing,
  getVariantStockInfo,
  selectVariantById,
} from './productVariants.js'
import { showToast } from './toast.js'

const API_ORIGIN = resolveApiOrigin()

let productState = createProductVariantState(null)

export function getSelectedVariant() {
  return productState.selectedVariant
}

export function getProductState() {
  return productState
}

function buildProductGallery(product) {
  const gallery = document.createElement('div')
  gallery.className = 'product-detail-gallery'

  const images = Array.isArray(product.images) ? product.images : []

  const stage = document.createElement('div')
  stage.className = 'product-main-stage'

  if (images.length === 0) {
    stage.innerHTML = `
      <div class="product-image-fallback">
        ${renderIconSvg('smartphone', { size: 32 })}
        <span>No product image available</span>
      </div>
    `
    gallery.append(stage)
    return gallery
  }

  const mainImage = document.createElement('img')
  mainImage.className = 'main-product-image'
  stage.append(mainImage)

  const thumbnails = document.createElement('div')
  thumbnails.className = 'product-thumbnails'

  const primaryIndex = images.findIndex((image) => image.is_primary)
  const initialIndex = primaryIndex >= 0 ? primaryIndex : 0

  function showImage(index) {
    mainImage.src = resolveMediaUrl(images[index].image, API_ORIGIN)
    mainImage.alt = images[index].alt_text || product.name

    thumbnails.querySelectorAll('button').forEach((button, i) => {
      const isCurrent = i === index
      button.classList.toggle('active', isCurrent)
      button.setAttribute('aria-pressed', String(isCurrent))
    })
  }

  images.forEach((image, index) => {
    const thumbnailButton = document.createElement('button')
    thumbnailButton.type = 'button'
    thumbnailButton.className = 'product-thumbnail'
    thumbnailButton.setAttribute(
      'aria-label',
      image.alt_text || `${product.name} image ${index + 1}`
    )

    const thumbnailImage = document.createElement('img')
    thumbnailImage.src = resolveMediaUrl(image.image, API_ORIGIN)
    thumbnailImage.alt = image.alt_text || product.name

    thumbnailButton.append(thumbnailImage)
    thumbnailButton.addEventListener('click', () => {
      showImage(index)
    })

    thumbnails.append(thumbnailButton)
  })

  gallery.append(stage)
  if (images.length > 1) {
    gallery.append(thumbnails)
  }
  showImage(initialIndex)

  return gallery
}

export function renderProductDetail(container, product) {
  productState = createProductVariantState(product)
  let selectedQuantity = 1
  document.title = `${product.name} | ISRA MOBILES`

  const breadcrumbTitle = document.getElementById('productBreadcrumbTitle')
  if (breadcrumbTitle) {
    breadcrumbTitle.textContent = product.name
  }

  container.replaceChildren()

  const layout = document.createElement('div')
  layout.className = 'product-detail-layout'

  const gallery = buildProductGallery(product)

  const info = document.createElement('div')
  info.className = 'product-detail-info'

  const meta = document.createElement('div')
  meta.className = 'product-detail-meta'

  if (product.category?.name) {
    const category = document.createElement('span')
    category.className = 'product-category'
    category.textContent = product.category.name
    meta.append(category)
  }

  if (product.brand?.name) {
    const brand = document.createElement('span')
    brand.className = 'product-brand'
    brand.textContent = product.brand.name
    meta.append(brand)
  }

  const name = document.createElement('h1')
  name.textContent = product.name

  const priceBlock = document.createElement('div')
  priceBlock.className = 'product-price-block'
  priceBlock.setAttribute('aria-live', 'polite')

  const sellingPriceEl = document.createElement('h2')
  sellingPriceEl.className = 'product-selling-price'

  const compareAtPriceEl = document.createElement('del')
  compareAtPriceEl.className = 'product-compare-price'
  compareAtPriceEl.hidden = true

  const discountBadgeEl = document.createElement('span')
  discountBadgeEl.className = 'product-discount-badge'
  discountBadgeEl.hidden = true

  priceBlock.append(sellingPriceEl, compareAtPriceEl, discountBadgeEl)

  const stockStatusEl = document.createElement('p')
  stockStatusEl.className = 'product-stock-status'
  stockStatusEl.setAttribute('aria-live', 'polite')

  const description = document.createElement('p')
  description.className = 'product-detail-description'
  description.textContent = product.description || 'No description available.'

  const variantSection = document.createElement('section')
  variantSection.className = 'variant-selector'
  variantSection.setAttribute('aria-label', 'Product variants')

  const variantHeader = document.createElement('div')
  variantHeader.className = 'variant-selector-header'

  const variantLabel = document.createElement('span')
  variantLabel.className = 'variant-selector-label'
  variantLabel.textContent = 'Select Variant'

  const selectedSkuEl = document.createElement('span')
  selectedSkuEl.className = 'variant-selected-sku'
  selectedSkuEl.hidden = true

  variantHeader.append(variantLabel, selectedSkuEl)
  variantSection.append(variantHeader)

  const variantButtons = []

  const qtyRow = document.createElement('div')
  qtyRow.className = 'product-qty-row'

  const qtyLabel = document.createElement('span')
  qtyLabel.className = 'product-qty-label'
  qtyLabel.textContent = 'Quantity'

  const qtyControl = document.createElement('div')
  qtyControl.className = 'cart-qty-control'

  const qtyDecreaseBtn = document.createElement('button')
  qtyDecreaseBtn.type = 'button'
  qtyDecreaseBtn.className = 'cart-qty-button'
  qtyDecreaseBtn.textContent = '−'
  qtyDecreaseBtn.setAttribute('aria-label', 'Decrease quantity')

  const qtyValueEl = document.createElement('span')
  qtyValueEl.className = 'cart-qty-value'
  qtyValueEl.textContent = '1'

  const qtyIncreaseBtn = document.createElement('button')
  qtyIncreaseBtn.type = 'button'
  qtyIncreaseBtn.className = 'cart-qty-button'
  qtyIncreaseBtn.textContent = '+'
  qtyIncreaseBtn.setAttribute('aria-label', 'Increase quantity')

  qtyControl.append(qtyDecreaseBtn, qtyValueEl, qtyIncreaseBtn)
  qtyRow.append(qtyLabel, qtyControl)

  const purchaseActions = document.createElement('div')
  purchaseActions.className = 'product-purchase-actions'

  const addToCartButton = document.createElement('button')
  addToCartButton.type = 'button'
  addToCartButton.className = 'button button-dark add-to-cart-button'
  addToCartButton.textContent = 'Add to Bag'

  const viewCartLink = document.createElement('a')
  viewCartLink.href = '/cart/'
  viewCartLink.className = 'button button-light view-cart-link'
  viewCartLink.innerHTML = `View Bag ${renderIconSvg('arrowUpRight', { size: 14 })}`
  viewCartLink.hidden = true

  purchaseActions.append(addToCartButton, viewCartLink)

  const specsTable = document.createElement('dl')
  specsTable.className = 'product-specs-table'
  specsTable.setAttribute('aria-label', 'Hardware specifications')

  const cartFeedbackEl = document.createElement('p')
  cartFeedbackEl.className = 'cart-feedback'
  cartFeedbackEl.setAttribute('role', 'status')
  cartFeedbackEl.setAttribute('aria-live', 'polite')
  cartFeedbackEl.hidden = true

  function setCartFeedback(message, isError = false) {
    if (!message) {
      cartFeedbackEl.hidden = true
      cartFeedbackEl.textContent = ''
      cartFeedbackEl.classList.remove('is-error')
      return
    }

    cartFeedbackEl.hidden = false
    cartFeedbackEl.textContent = message
    cartFeedbackEl.classList.toggle('is-error', isError)
  }

  function syncSelectedVariantUI() {
    const selected = productState.selectedVariant
    const pricing = getVariantPricing(selected)
    const stockInfo = getVariantStockInfo(selected)

    sellingPriceEl.textContent = pricing.formattedPrice

    if (pricing.showCompareAtPrice) {
      compareAtPriceEl.hidden = false
      compareAtPriceEl.textContent = pricing.formattedCompareAtPrice
      compareAtPriceEl.setAttribute(
        'aria-label',
        `Compare at price ${pricing.formattedCompareAtPrice}`
      )
    } else {
      compareAtPriceEl.hidden = true
      compareAtPriceEl.textContent = ''
      compareAtPriceEl.removeAttribute('aria-label')
    }

    if (pricing.showCompareAtPrice && pricing.discountPercentage) {
      discountBadgeEl.hidden = false
      discountBadgeEl.textContent = `Save ${pricing.discountPercentage}%`
    } else {
      discountBadgeEl.hidden = true
      discountBadgeEl.textContent = ''
    }

    const sku = typeof selected?.sku === 'string' ? selected.sku.trim() : ''
    if (sku) {
      selectedSkuEl.hidden = false
      selectedSkuEl.textContent = `SKU: ${sku}`
    } else {
      selectedSkuEl.hidden = true
      selectedSkuEl.textContent = ''
    }

    const canAddToCart = Boolean(
      selected &&
      selected.is_active !== false &&
      pricing.hasPrice &&
      stockInfo.inStock
    )
    addToCartButton.disabled = !canAddToCart
    addToCartButton.setAttribute('aria-disabled', String(!canAddToCart))
    addToCartButton.textContent = canAddToCart
      ? 'Add to Bag'
      : productState.variants.length === 0
        ? 'Currently Unavailable'
        : !stockInfo.inStock
          ? 'Out of Stock'
          : 'Select a Valid Variant'

    stockStatusEl.className = `product-stock-status is-${stockInfo.stockStatus}`
    stockStatusEl.textContent =
      productState.variants.length === 0 ? 'Currently unavailable' : stockInfo.label

    const maxPurchasable =
      !canAddToCart
        ? 1
        : Number.isInteger(stockInfo.availableStock)
          ? Math.max(1, stockInfo.availableStock)
          : 99

    if (selectedQuantity > maxPurchasable) {
      selectedQuantity = maxPurchasable
    }
    if (selectedQuantity < 1) {
      selectedQuantity = 1
    }

    qtyRow.hidden = !canAddToCart
    qtyValueEl.textContent = String(selectedQuantity)
    qtyDecreaseBtn.disabled = !canAddToCart || selectedQuantity <= 1
    qtyIncreaseBtn.disabled = !canAddToCart || selectedQuantity >= maxPurchasable

    specsTable.replaceChildren()
    const specPairs = [
      product.brand?.name ? ['Brand', product.brand.name] : null,
      product.category?.name ? ['Category', product.category.name] : null,
      sku ? ['Variant SKU', sku] : null,
      ...getVariantAttributeEntries(selected).map((entry) => [entry.label, entry.value]),
      ['Availability', productState.variants.length === 0 ? 'Currently unavailable' : stockInfo.label],
    ].filter(Boolean)

    specPairs.forEach(([labelText, valueText]) => {
      const row = document.createElement('div')
      row.className = 'product-spec-row'
      const dt = document.createElement('dt')
      dt.textContent = labelText
      const dd = document.createElement('dd')
      dd.textContent = valueText
      row.append(dt, dd)
      specsTable.append(row)
    })

    variantButtons.forEach((button) => {
      const isSelected = Boolean(
        selected && String(button.dataset.variantId) === String(selected.id)
      )
      button.classList.toggle('active', isSelected)
      button.setAttribute('aria-pressed', String(isSelected))
    })

    container.dataset.selectedVariantId = selected ? String(selected.id) : ''
    container.dispatchEvent(
      new CustomEvent('isra:variant-change', {
        detail: {
          product: productState.product,
          selectedVariant: selected,
          stockInfo,
        },
      })
    )
  }

  qtyDecreaseBtn.addEventListener('click', () => {
    if (selectedQuantity > 1) {
      selectedQuantity -= 1
      syncSelectedVariantUI()
    }
  })

  qtyIncreaseBtn.addEventListener('click', () => {
    const stockInfo = getVariantStockInfo(productState.selectedVariant)
    const maxAllowed = Number.isInteger(stockInfo.availableStock)
      ? Math.max(1, stockInfo.availableStock)
      : 99
    if (selectedQuantity < maxAllowed) {
      selectedQuantity += 1
      syncSelectedVariantUI()
    }
  })

  addToCartButton.addEventListener('click', () => {
    const result = addToCart(
      productState.product,
      productState.selectedVariant,
      selectedQuantity
    )
    if (!result.ok) {
      setCartFeedback(result.error, true)
      showToast(result.error, { tone: 'error' })
      return
    }

    const variantLabel = formatVariantLabel(productState.selectedVariant)
    const qtyNote =
      result.item.quantity > 1
        ? ` (${result.item.quantity} in bag)`
        : ''
    const message = `Added ${productState.product.name} (${variantLabel}) to your bag${qtyNote}.`
    setCartFeedback(message)
    showToast(message, {
      tone: 'success',
      actionHref: '/cart/',
      actionLabel: 'View Bag',
    })
    viewCartLink.hidden = false
  })

  if (productState.variants.length > 0) {
    const optionsGrid = document.createElement('div')
    optionsGrid.className = 'variant-options'
    optionsGrid.setAttribute('role', 'group')
    optionsGrid.setAttribute('aria-label', 'Available variants')

    productState.variants.forEach((variant, index) => {
      const optionButton = document.createElement('button')
      optionButton.type = 'button'
      optionButton.className = 'variant-option'
      optionButton.dataset.variantId = String(variant.id)

      const optionStock = getVariantStockInfo(variant)
      if (!optionStock.inStock) {
        optionButton.classList.add('is-out-of-stock')
      }

      const optionLabel = document.createElement('span')
      optionLabel.className = 'variant-option-label'
      optionLabel.textContent = formatVariantLabel(variant, index)

      const optionPrice = document.createElement('span')
      optionPrice.className = 'variant-option-price'
      optionPrice.textContent = formatPrice(variant.price)

      optionButton.append(optionLabel, optionPrice)

      if (!optionStock.inStock || optionStock.lowStock) {
        const optionStockBadge = document.createElement('span')
        optionStockBadge.className = `variant-option-stock is-${optionStock.stockStatus}`
        optionStockBadge.textContent = !optionStock.inStock
          ? 'Out of stock'
          : optionStock.availableStock !== null
            ? `Only ${optionStock.availableStock} left`
            : 'Low stock'
        optionButton.append(optionStockBadge)
      }
      optionButton.addEventListener('click', () => {
        selectVariantById(productState, variant.id)
        setCartFeedback('')
        syncSelectedVariantUI()
      })

      variantButtons.push(optionButton)
      optionsGrid.append(optionButton)
    })

    variantSection.append(optionsGrid)
  } else {
    const emptyState = document.createElement('p')
    emptyState.className = 'variant-empty-state'
    emptyState.textContent =
      'No variants are currently available for this product.'
    variantSection.append(emptyState)
  }

  if (meta.childElementCount > 0) {
    info.append(meta)
  }
  info.append(
    name,
    priceBlock,
    stockStatusEl,
    description,
    variantSection,
    qtyRow,
    purchaseActions,
    cartFeedbackEl,
    specsTable
  )
  layout.append(gallery, info)
  container.append(layout)

  syncSelectedVariantUI()
}

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader({ activeSection: 'catalogue' })}

      <main class="section product-detail-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <span id="productBreadcrumbTitle">Hardware Detail</span>
        </nav>

        <div id="productDetail">
          <div class="catalogue-empty-state">
            <p class="eyebrow">Fetching Specifications</p>
            <h3>Loading product details…</h3>
          </div>
        </div>
      </main>

      ${renderSiteFooter()}
    `
    setupNavbarMenu(document)
    initCartSync()
    initAuthNavbar(document)
  }

  async function loadProduct() {
    const container = document.querySelector('#productDetail')
    if (!container) {
      return
    }

    // Get the product slug from the current URL
    const pathParts = window.location.pathname.split('/')
    const slug = pathParts.filter(Boolean).pop()

    try {
      const response = await fetch(
        `${API_ORIGIN}/api/products/${encodeURIComponent(slug)}/`,
        { credentials: 'include' }
      )

      if (!response.ok) {
        throw new Error('Product not found')
      }

      const product = await response.json()
      renderProductDetail(container, product)
    } catch (error) {
      console.error(error)
      productState = createProductVariantState(null)
      container.dataset.selectedVariantId = ''
      container.innerHTML = `
        <div class="catalogue-empty-state">
          <p class="eyebrow">Unavailable</p>
          <h3>Unable to load this hardware listing</h3>
          <p>The requested product may have been archived or removed from the active store catalogue.</p>
          <div class="orders-state-actions">
            <a href="/" class="button button-dark">Return to Storefront</a>
          </div>
        </div>
      `
    }
  }

  loadProduct()
}

