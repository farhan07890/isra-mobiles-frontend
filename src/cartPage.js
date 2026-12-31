import './style.css'
import { initAuthNavbar } from './auth.js'
import {
  getCartItemCount,
  getCartItemSubtotal,
  getCartItems,
  getCartSubtotal,
  initCartSync,
  reconcileCartWithProducts,
  removeFromCart,
  updateCartItemQuantity,
} from './cart.js'
import { resolveApiOrigin, resolveMediaUrl } from './catalogueFilters.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import { formatPrice, formatVariantLabel } from './productVariants.js'
import { showToast } from './toast.js'

const API_ORIGIN = resolveApiOrigin()

function formatItemCountLabel(count) {
  return count === 1 ? '1 item' : `${count} items`
}

function buildCartItemElement(item, itemMeta = null, onStockNotice = null) {
  const article = document.createElement('article')
  article.className = 'cart-item'
  article.setAttribute('role', 'listitem')
  article.dataset.productId = String(item.productId)
  article.dataset.variantId = String(item.variantId)

  const productHref = item.productSlug
    ? `/products/${encodeURIComponent(item.productSlug)}/`
    : ''

  const imageWrapper = document.createElement(productHref ? 'a' : 'div')
  imageWrapper.className = 'cart-item-image'
  if (productHref) {
    imageWrapper.href = productHref
  }

  const resolvedImage = resolveMediaUrl(item.productImage, API_ORIGIN)
  if (resolvedImage) {
    const img = document.createElement('img')
    img.src = resolvedImage
    img.alt = item.productName
    imageWrapper.append(img)
  } else {
    const placeholder = document.createElement('span')
    placeholder.className = 'cart-item-no-image'
    placeholder.textContent = 'No image'
    imageWrapper.append(placeholder)
  }

  const details = document.createElement('div')
  details.className = 'cart-item-details'

  const title = document.createElement('h3')
  title.className = 'cart-item-title'
  if (productHref) {
    const link = document.createElement('a')
    link.href = productHref
    link.textContent = item.productName
    title.append(link)
  } else {
    title.textContent = item.productName
  }

  const variantLine = document.createElement('p')
  variantLine.className = 'cart-item-variant'
  variantLine.textContent = formatVariantLabel({
    attributes: item.variantAttributes,
    sku: item.variantSku,
  })

  details.append(title, variantLine)

  const hasAttributes =
    item.variantAttributes &&
    Object.keys(item.variantAttributes).length > 0
  if (item.variantSku && hasAttributes) {
    const skuLine = document.createElement('p')
    skuLine.className = 'cart-item-sku'
    skuLine.textContent = `SKU: ${item.variantSku}`
    details.append(skuLine)
  }

  const availableCap =
    itemMeta && Number.isInteger(itemMeta.availableStock)
      ? itemMeta.availableStock
      : Number.isInteger(item.availableStock)
        ? item.availableStock
        : null

  const stockStatusKey = itemMeta?.status || (availableCap === 0 ? 'out_of_stock' : null)
  const hasStockIssue =
    stockStatusKey === 'out_of_stock' ||
    stockStatusKey === 'unavailable' ||
    stockStatusKey === 'adjusted'
  if (hasStockIssue) {
    article.classList.add('is-stock-issue')
  }

  const unitPriceLine = document.createElement('p')
  unitPriceLine.className = 'cart-item-unit-price'
  unitPriceLine.textContent = `Unit price: ${formatPrice(item.unitPrice)}`
  details.append(unitPriceLine)

  if (stockStatusKey === 'out_of_stock' || stockStatusKey === 'unavailable') {
    const badge = document.createElement('span')
    badge.className = `cart-item-stock-badge is-${stockStatusKey}`
    badge.textContent =
      stockStatusKey === 'unavailable'
        ? 'Unavailable — remove to checkout'
        : 'Out of stock — remove to checkout'
    details.append(badge)
  } else if (availableCap !== null && item.quantity >= availableCap) {
    const badge = document.createElement('span')
    badge.className = 'cart-item-stock-badge is-low_stock'
    badge.textContent = `Max available stock in bag (${availableCap})`
    details.append(badge)
  } else if (itemMeta?.status === 'low_stock' && itemMeta.message) {
    const badge = document.createElement('span')
    badge.className = 'cart-item-stock-badge is-low_stock'
    badge.textContent = itemMeta.message
    details.append(badge)
  }

  const actions = document.createElement('div')
  actions.className = 'cart-item-actions'

  const qtyControl = document.createElement('div')
  qtyControl.className = 'cart-qty-control'

  const decreaseButton = document.createElement('button')
  decreaseButton.type = 'button'
  decreaseButton.className = 'cart-qty-button cart-qty-decrease'
  decreaseButton.textContent = '−'
  decreaseButton.disabled = item.quantity <= 1
  decreaseButton.setAttribute(
    'aria-label',
    `Decrease quantity of ${item.productName}`
  )
  decreaseButton.addEventListener('click', () => {
    if (item.quantity > 1) {
      updateCartItemQuantity(item.productId, item.variantId, item.quantity - 1)
    }
  })

  const qtyValue = document.createElement('span')
  qtyValue.className = 'cart-qty-value'
  qtyValue.textContent = String(item.quantity)

  const increaseButton = document.createElement('button')
  increaseButton.type = 'button'
  increaseButton.className = 'cart-qty-button cart-qty-increase'
  increaseButton.textContent = '+'
  const atStockCap = availableCap !== null && item.quantity >= availableCap
  increaseButton.disabled = atStockCap || availableCap === 0
  increaseButton.setAttribute(
    'aria-label',
    `Increase quantity of ${item.productName}`
  )
  increaseButton.addEventListener('click', () => {
    if (availableCap !== null && item.quantity >= availableCap) {
      if (typeof onStockNotice === 'function') {
        onStockNotice(
          availableCap === 0
            ? `${item.productName} is out of stock.`
            : `Only ${availableCap} unit(s) available in stock for ${item.productName}.`
        )
      }
      return
    }
    updateCartItemQuantity(
      item.productId,
      item.variantId,
      item.quantity + 1,
      availableCap
    )
  })

  qtyControl.append(decreaseButton, qtyValue, increaseButton)

  const itemSubtotal = document.createElement('p')
  itemSubtotal.className = 'cart-item-subtotal'
  itemSubtotal.textContent = formatPrice(getCartItemSubtotal(item))

  const removeButton = document.createElement('button')
  removeButton.type = 'button'
  removeButton.className = 'cart-remove-button'
  removeButton.textContent = 'Remove'
  removeButton.setAttribute(
    'aria-label',
    `Remove ${item.productName} from bag`
  )
  removeButton.addEventListener('click', () => {
    removeFromCart(item.productId, item.variantId)
    showToast(`Removed ${item.productName || 'item'} from bag.`, { tone: 'info' })
  })

  actions.append(qtyControl, itemSubtotal, removeButton)
  article.append(imageWrapper, details, actions)
  return article
}

export function renderCartPage(
  container,
  countTextEl,
  items = getCartItems(),
  validationState = null
) {
  if (!container) {
    return
  }

  const totalCount = getCartItemCount(items)
  const subtotal = getCartSubtotal(items)

  if (countTextEl) {
    countTextEl.textContent = formatItemCountLabel(totalCount)
  }

  container.replaceChildren()

  if (!items || items.length === 0) {
    const emptyState = document.createElement('div')
    emptyState.className = 'cart-empty-state'

    const eyebrow = document.createElement('span')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'YOUR BAG IS EMPTY'

    const heading = document.createElement('h2')
    heading.textContent = 'Nothing in your bag yet.'

    const copy = document.createElement('p')
    copy.textContent =
      'Explore our quality-checked smartphones, electronics, and accessories to add items to your bag.'

    const browseLink = document.createElement('a')
    browseLink.href = '/#latestProducts'
    browseLink.className = 'button button-dark'
    browseLink.textContent = 'Explore products ↗'

    emptyState.append(eyebrow, heading, copy, browseLink)
    container.append(emptyState)
    return
  }

  const layout = document.createElement('div')
  layout.className = 'cart-layout'

  const leftCol = document.createElement('div')

  const stockAlert = document.createElement('div')
  stockAlert.id = 'cartStockAlert'
  stockAlert.className = 'cart-stock-alert'
  stockAlert.setAttribute('role', 'alert')

  const issues = Array.isArray(validationState?.issues)
    ? validationState.issues
    : []
  if (issues.length > 0) {
    issues.forEach((message) => {
      const p = document.createElement('p')
      p.textContent = message
      stockAlert.append(p)
    })
  } else {
    stockAlert.hidden = true
  }

  function showInlineStockNotice(message) {
    if (!message) return
    stockAlert.replaceChildren()
    const p = document.createElement('p')
    p.textContent = message
    stockAlert.append(p)
    stockAlert.hidden = false
  }

  const itemsList = document.createElement('div')
  itemsList.className = 'cart-items-list'
  itemsList.setAttribute('role', 'list')

  const metaByKey = validationState?.metaByKey || {}
  items.forEach((item) => {
    const key = `${item.productId}:${item.variantId}`
    itemsList.append(
      buildCartItemElement(item, metaByKey[key] || null, showInlineStockNotice)
    )
  })

  leftCol.append(stockAlert, itemsList)

  const summary = document.createElement('aside')
  summary.className = 'cart-summary'
  summary.setAttribute('aria-label', 'Order summary')

  const summaryEyebrow = document.createElement('span')
  summaryEyebrow.className = 'eyebrow'
  summaryEyebrow.textContent = 'ORDER SUMMARY'

  const summaryHeading = document.createElement('h2')
  summaryHeading.textContent = 'Bag Summary'

  const itemsRow = document.createElement('div')
  itemsRow.className = 'cart-summary-row'

  const itemsLabel = document.createElement('span')
  itemsLabel.textContent = `Items (${totalCount})`

  const itemsValue = document.createElement('span')
  itemsValue.textContent = formatPrice(subtotal)
  itemsRow.append(itemsLabel, itemsValue)

  const subtotalRow = document.createElement('div')
  subtotalRow.className = 'cart-summary-row cart-summary-total'

  const subtotalLabel = document.createElement('span')
  subtotalLabel.textContent = 'Cart Subtotal'

  const subtotalValue = document.createElement('strong')
  subtotalValue.className = 'cart-subtotal-value'
  subtotalValue.textContent = formatPrice(subtotal)
  subtotalRow.append(subtotalLabel, subtotalValue)

  const summaryNote = document.createElement('p')
  summaryNote.className = 'cart-summary-note'
  summaryNote.textContent =
    'Guest checkout is available — no account or login required.'

  const isCheckoutBlocked = Boolean(validationState?.blockedCheckout)
  let checkoutControl
  if (isCheckoutBlocked) {
    checkoutControl = document.createElement('button')
    checkoutControl.type = 'button'
    checkoutControl.disabled = true
    checkoutControl.setAttribute('aria-disabled', 'true')
    checkoutControl.className = 'button button-dark cart-checkout-button is-disabled'
    checkoutControl.textContent = 'Remove Out-of-Stock Items to Checkout'
  } else {
    checkoutControl = document.createElement('a')
    checkoutControl.href = '/checkout/'
    checkoutControl.className = 'button button-dark cart-checkout-button'
    checkoutControl.textContent = 'Proceed to Checkout ↗'
  }

  const continueLink = document.createElement('a')
  continueLink.href = '/#latestProducts'
  continueLink.className = 'button button-light cart-continue-button'
  continueLink.textContent = 'Continue shopping ↗'

  summary.append(
    summaryEyebrow,
    summaryHeading,
    itemsRow,
    subtotalRow,
    summaryNote,
    checkoutControl,
    continueLink
  )

  layout.append(leftCol, summary)
  container.append(layout)
}

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section cart-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <span>Shopping Bag</span>
        </nav>

        <div class="cart-page-header">
          <div>
            <span class="eyebrow">YOUR SHOPPING BAG</span>
            <h1>Your Bag</h1>
          </div>
          <span class="cart-item-count-text" id="cartItemCountText">0 items</span>
        </div>

        <div id="cartContent"></div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)
    initAuthNavbar(document)

    const cartContent = document.querySelector('#cartContent')
    const countTextEl = document.querySelector('#cartItemCountText')

    let liveProducts = null
    let stickyNoticesByKey = {}

    const computeValidationState = (items) => {
      if (!liveProducts || !items.length) {
        return null
      }
      const reconciled = reconcileCartWithProducts(liveProducts, items, {
        persist: false,
      })
      const activeKeys = new Set(
        items.map((item) => `${item.productId}:${item.variantId}`)
      )
      const activeSticky = Object.entries(stickyNoticesByKey)
        .filter(([key]) => activeKeys.has(key))
        .map(([, msg]) => msg)
      const mergedIssues = Array.from(
        new Set([...activeSticky, ...reconciled.issues])
      )
      return {
        ...reconciled,
        issues: mergedIssues,
      }
    }

    initCartSync((items) => {
      renderCartPage(
        cartContent,
        countTextEl,
        items,
        computeValidationState(items)
      )
    })

    if (getCartItems().length > 0 && typeof fetch === 'function') {
      fetch(`${API_ORIGIN}/api/products/`)
        .then((res) => (res.ok ? res.json() : null))
        .then((products) => {
          if (!Array.isArray(products)) return
          liveProducts = products
          const reconciled = reconcileCartWithProducts(products, getCartItems(), {
            persist: true,
          })
          stickyNoticesByKey = {}
          Object.entries(reconciled.metaByKey).forEach(([key, meta]) => {
            if (meta.status === 'adjusted' && meta.message) {
              stickyNoticesByKey[key] = meta.message
            }
          })
          renderCartPage(cartContent, countTextEl, reconciled.items, reconciled)
        })
        .catch(() => {})
    }
  }
}
