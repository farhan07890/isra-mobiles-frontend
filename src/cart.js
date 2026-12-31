import {
  formatVariantLabel,
  getVariantStockInfo,
  parsePrice,
} from './productVariants.js'

export const CART_STORAGE_KEY = 'isra_mobiles_cart'
export const CART_UPDATED_EVENT = 'isra:cart-updated'

function getStorage() {
  if (typeof globalThis.localStorage === 'undefined') {
    return null
  }
  return globalThis.localStorage
}

function sanitizeAttributes(attributes) {
  if (!attributes || typeof attributes !== 'object' || Array.isArray(attributes)) {
    return {}
  }

  const cleaned = {}
  for (const [key, value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined && String(value).trim() !== '') {
      cleaned[key] = String(value).trim()
    }
  }
  return cleaned
}

function sanitizeCartItem(raw) {
  if (!raw || typeof raw !== 'object') {
    return null
  }

  if (
    raw.productId === null ||
    raw.productId === undefined ||
    raw.variantId === null ||
    raw.variantId === undefined
  ) {
    return null
  }

  const unitPrice = parsePrice(raw.unitPrice)
  const quantity = Number.parseInt(raw.quantity, 10)

  if (unitPrice === null || unitPrice < 0 || !Number.isInteger(quantity) || quantity < 1) {
    return null
  }

  const cleanItem = {
    productId: raw.productId,
    productName: String(raw.productName || 'Product'),
    productSlug: String(raw.productSlug || ''),
    productImage: String(raw.productImage || ''),
    variantId: raw.variantId,
    variantAttributes: sanitizeAttributes(raw.variantAttributes),
    variantSku: String(raw.variantSku || ''),
    unitPrice,
    quantity,
  }

  if (Number.isInteger(raw.availableStock) && raw.availableStock >= 0) {
    cleanItem.availableStock = raw.availableStock
  }

  return cleanItem
}

export function isSameCartItem(item, productId, variantId) {
  if (!item) {
    return false
  }
  return (
    String(item.productId) === String(productId) &&
    String(item.variantId) === String(variantId)
  )
}

/**
 * Read and validate cart items stored in localStorage.
 */
export function getCartItems() {
  const storage = getStorage()
  if (!storage) {
    return []
  }

  try {
    const rawValue = storage.getItem(CART_STORAGE_KEY)
    if (!rawValue) {
      return []
    }

    const parsed = JSON.parse(rawValue)
    if (!Array.isArray(parsed)) {
      return []
    }

    return parsed.map(sanitizeCartItem).filter(Boolean)
  } catch {
    return []
  }
}

/**
 * Persist sanitized cart items to localStorage and notify UI listeners.
 */
export function saveCartItems(items) {
  const sanitized = Array.isArray(items)
    ? items.map(sanitizeCartItem).filter(Boolean)
    : []

  const storage = getStorage()
  if (storage) {
    try {
      storage.setItem(CART_STORAGE_KEY, JSON.stringify(sanitized))
    } catch (error) {
      console.error('Failed to persist cart to localStorage:', error)
    }
  }

  updateCartCountUI(sanitized)

  if (typeof globalThis.window !== 'undefined' && typeof globalThis.CustomEvent === 'function') {
    globalThis.window.dispatchEvent(
      new globalThis.CustomEvent(CART_UPDATED_EVENT, {
        detail: {
          items: sanitized,
          totalCount: getCartItemCount(sanitized),
          subtotal: getCartSubtotal(sanitized),
        },
      })
    )
  }

  return sanitized
}

export function getCartItemCount(items = getCartItems()) {
  if (!Array.isArray(items)) {
    return 0
  }

  return items.reduce((total, item) => total + (Number(item?.quantity) || 0), 0)
}

export function getCartItemSubtotal(item) {
  const unitPrice = parsePrice(item?.unitPrice)
  const quantity = Number.parseInt(item?.quantity, 10)
  if (unitPrice === null || !Number.isInteger(quantity) || quantity < 1) {
    return 0
  }
  return Math.round(unitPrice * quantity * 100) / 100
}

export function getCartSubtotal(items = getCartItems()) {
  if (!Array.isArray(items)) {
    return 0
  }

  const total = items.reduce(
    (sum, item) => sum + getCartItemSubtotal(item),
    0
  )
  return Math.round(total * 100) / 100
}

function resolveProductImage(product) {
  const images = Array.isArray(product?.images) ? product.images : []
  const selected = images.find((img) => img && img.is_primary) || images[0]
  return typeof selected?.image === 'string' ? selected.image : ''
}

/**
 * Add a selected product + variant to the cart, incrementing quantity if already present.
 */
export function addToCart(product, variant, quantity = 1) {
  const currentItems = getCartItems()
  const parsedQty = Number.parseInt(quantity, 10)

  if (!product || product.id === null || product.id === undefined) {
    return {
      ok: false,
      error: 'Product details are unavailable.',
      items: currentItems,
      totalCount: getCartItemCount(currentItems),
    }
  }

  if (
    !variant ||
    variant.id === null ||
    variant.id === undefined ||
    variant.is_active === false
  ) {
    return {
      ok: false,
      error: 'Please select an available variant before adding to bag.',
      items: currentItems,
      totalCount: getCartItemCount(currentItems),
    }
  }

  const unitPrice = parsePrice(variant.price)
  if (unitPrice === null || unitPrice < 0) {
    return {
      ok: false,
      error: 'This variant does not have a valid price.',
      items: currentItems,
      totalCount: getCartItemCount(currentItems),
    }
  }

  if (!Number.isInteger(parsedQty) || parsedQty < 1) {
    return {
      ok: false,
      error: 'Quantity must be at least 1.',
      items: currentItems,
      totalCount: getCartItemCount(currentItems),
    }
  }

  const stockInfo = getVariantStockInfo(variant)
  if (!stockInfo.inStock || stockInfo.availableStock === 0) {
    return {
      ok: false,
      error: 'This product variant is currently out of stock.',
      items: currentItems,
      totalCount: getCartItemCount(currentItems),
    }
  }

  const nextItems = currentItems.map((item) => ({ ...item }))
  const existingIndex = nextItems.findIndex((item) =>
    isSameCartItem(item, product.id, variant.id)
  )
  const existingQty = existingIndex >= 0 ? nextItems[existingIndex].quantity : 0
  const requestedTotal = existingQty + parsedQty

  if (
    stockInfo.availableStock !== null &&
    requestedTotal > stockInfo.availableStock
  ) {
    return {
      ok: false,
      error:
        existingQty > 0
          ? `Only ${stockInfo.availableStock} unit(s) available in stock (${existingQty} already in your bag).`
          : `Only ${stockInfo.availableStock} unit(s) available in stock.`,
      items: currentItems,
      totalCount: getCartItemCount(currentItems),
    }
  }

  const itemSnapshot = {
    productId: product.id,
    productName: String(product.name || 'Product'),
    productSlug: String(product.slug || ''),
    productImage: resolveProductImage(product),
    variantId: variant.id,
    variantAttributes: sanitizeAttributes(variant.attributes),
    variantSku: String(variant.sku || ''),
    unitPrice,
  }
  if (stockInfo.availableStock !== null) {
    itemSnapshot.availableStock = stockInfo.availableStock
  }

  let savedItem
  if (existingIndex >= 0) {
    savedItem = {
      ...nextItems[existingIndex],
      ...itemSnapshot,
      quantity: requestedTotal,
    }
    nextItems[existingIndex] = savedItem
  } else {
    savedItem = {
      ...itemSnapshot,
      quantity: parsedQty,
    }
    nextItems.push(savedItem)
  }

  const persistedItems = saveCartItems(nextItems)
  return {
    ok: true,
    item: savedItem,
    items: persistedItems,
    totalCount: getCartItemCount(persistedItems),
  }
}

/**
 * Update an item's quantity in the cart; removes the item if quantity drops below 1
 * and caps increases to known available stock when present.
 */
export function updateCartItemQuantity(
  productId,
  variantId,
  nextQuantity,
  maxStock = null
) {
  const parsedQty = Number.parseInt(nextQuantity, 10)
  if (!Number.isInteger(parsedQty) || parsedQty < 1) {
    return removeFromCart(productId, variantId)
  }

  const currentItems = getCartItems()
  const nextItems = currentItems.map((item) => {
    if (!isSameCartItem(item, productId, variantId)) {
      return item
    }

    const stockCap =
      Number.isInteger(maxStock) && maxStock >= 0
        ? maxStock
        : Number.isInteger(item.availableStock) && item.availableStock >= 0
          ? item.availableStock
          : null

    let boundedQty = parsedQty
    if (stockCap === 0) {
      boundedQty = item.quantity
    } else if (stockCap !== null && boundedQty > stockCap) {
      boundedQty = stockCap
    }

    return {
      ...item,
      quantity: boundedQty,
      ...(stockCap !== null ? { availableStock: stockCap } : {}),
    }
  })

  return saveCartItems(nextItems)
}

/**
 * Reconcile stored cart items against live product catalogue data.
 * Clamps quantities that exceed live stock and flags out-of-stock/unavailable items.
 */
export function reconcileCartWithProducts(
  products,
  currentItems = getCartItems(),
  { persist = true } = {}
) {
  if (!Array.isArray(products)) {
    return {
      items: currentItems,
      issues: [],
      priceChanges: [],
      hasPriceChanges: false,
      blockedCheckout: false,
      metaByKey: {},
    }
  }

  const productsById = new Map()
  products.forEach((product) => {
    if (product && product.id !== undefined && product.id !== null) {
      productsById.set(String(product.id), product)
    }
  })

  const issues = []
  const priceChanges = []
  const metaByKey = {}
  let blockedCheckout = false
  let changed = false

  const nextItems = currentItems.map((item) => {
    const key = `${item.productId}:${item.variantId}`
    const variantLabel = formatVariantLabel({
      attributes: item.variantAttributes,
      sku: item.variantSku,
    })

    const product = productsById.get(String(item.productId))
    const liveVariant =
      product && Array.isArray(product.variants)
        ? product.variants.find(
            (v) => v && v.is_active !== false && String(v.id) === String(item.variantId)
          )
        : null

    if (!product || product.is_active === false || !liveVariant) {
      blockedCheckout = true
      const message = `${item.productName} (${variantLabel}) is no longer available. Remove it from your bag to proceed.`
      issues.push(message)
      metaByKey[key] = {
        status: 'unavailable',
        availableStock: 0,
        message,
        priceChanged: false,
      }
      if (item.availableStock !== 0) {
        changed = true
      }
      return { ...item, availableStock: 0 }
    }

    const updatedItem = { ...item }

    if (typeof product.name === 'string' && product.name.trim() && product.name.trim() !== item.productName) {
      updatedItem.productName = product.name.trim()
      changed = true
    }
    if (typeof product.slug === 'string' && product.slug.trim() && product.slug.trim() !== item.productSlug) {
      updatedItem.productSlug = product.slug.trim()
      changed = true
    }
    const liveImage = resolveProductImage(product)
    if (liveImage && liveImage !== item.productImage) {
      updatedItem.productImage = liveImage
      changed = true
    }
    if (typeof liveVariant.sku === 'string' && liveVariant.sku.trim() && liveVariant.sku.trim() !== item.variantSku) {
      updatedItem.variantSku = liveVariant.sku.trim()
      changed = true
    }
    if (liveVariant.attributes && typeof liveVariant.attributes === 'object') {
      const cleanedAttrs = sanitizeAttributes(liveVariant.attributes)
      if (JSON.stringify(cleanedAttrs) !== JSON.stringify(item.variantAttributes || {})) {
        updatedItem.variantAttributes = cleanedAttrs
        changed = true
      }
    }

    const updatedVariantLabel = formatVariantLabel({
      attributes: updatedItem.variantAttributes,
      sku: updatedItem.variantSku,
    })

    const previousPrice = parsePrice(item.unitPrice)
    const livePrice = parsePrice(liveVariant.price)
    let itemPriceChanged = false
    if (
      livePrice !== null &&
      livePrice >= 0 &&
      (previousPrice === null || Math.abs(livePrice - previousPrice) > 0.001)
    ) {
      updatedItem.unitPrice = livePrice
      changed = true
      if (previousPrice !== null) {
        itemPriceChanged = true
        priceChanges.push({
          key,
          productId: item.productId,
          variantId: item.variantId,
          productName: updatedItem.productName,
          variantLabel: updatedVariantLabel,
          sku: updatedItem.variantSku,
          previousPrice,
          currentPrice: livePrice,
        })
      }
    }

    const stockInfo = getVariantStockInfo(liveVariant)
    const availableStock = stockInfo.availableStock

    if (availableStock !== null && item.availableStock !== availableStock) {
      updatedItem.availableStock = availableStock
      changed = true
    }

    const priceMeta = itemPriceChanged
      ? {
          priceChanged: true,
          previousPrice,
          currentPrice: livePrice,
        }
      : { priceChanged: false }

    if (!stockInfo.inStock || availableStock === 0) {
      blockedCheckout = true
      const message = `${updatedItem.productName} (${updatedVariantLabel}) is now out of stock. Remove it to proceed to checkout.`
      issues.push(message)
      metaByKey[key] = {
        ...priceMeta,
        status: 'out_of_stock',
        availableStock: 0,
        message,
      }
      return updatedItem
    }

    if (availableStock !== null && item.quantity > availableStock) {
      const previousQty = item.quantity
      updatedItem.quantity = availableStock
      changed = true
      const message = `Stock for ${updatedItem.productName} (${updatedVariantLabel}) changed to ${availableStock} available unit(s); quantity adjusted from ${previousQty} to ${availableStock}.`
      issues.push(message)
      metaByKey[key] = {
        ...priceMeta,
        status: 'adjusted',
        availableStock,
        message,
      }
      return updatedItem
    }

    metaByKey[key] = {
      ...priceMeta,
      status: stockInfo.stockStatus,
      availableStock,
      message: stockInfo.lowStock
        ? `Only ${availableStock} left in stock`
        : '',
    }
    return updatedItem
  })

  const finalItems =
    changed && persist ? saveCartItems(nextItems) : nextItems

  return {
    items: finalItems,
    issues,
    priceChanges,
    hasPriceChanges: priceChanges.length > 0,
    blockedCheckout,
    metaByKey,
  }
}

/**
 * Remove a specific product variant item from the cart.
 */
export function removeFromCart(productId, variantId) {
  const currentItems = getCartItems()
  const nextItems = currentItems.filter(
    (item) => !isSameCartItem(item, productId, variantId)
  )
  return saveCartItems(nextItems)
}

export function clearCart() {
  return saveCartItems([])
}

/**
 * Update every navbar .cart-count badge in the current document.
 */
export function updateCartCountUI(items = getCartItems()) {
  if (typeof globalThis.document === 'undefined') {
    return 0
  }

  const count = getCartItemCount(items)
  globalThis.document.querySelectorAll('.cart-count').forEach((badge) => {
    badge.textContent = String(count)
  })

  globalThis.document.querySelectorAll('.cart-link').forEach((link) => {
    const label = count === 1 ? 'Shopping bag with 1 item' : `Shopping bag with ${count} items`
    link.setAttribute('aria-label', label)
  })

  return count
}

/**
 * Sync navbar cart count on initial load, back/forward navigation, and storage updates.
 */
export function initCartSync(onChange) {
  const handleSync = () => {
    const items = getCartItems()
    updateCartCountUI(items)
    if (typeof onChange === 'function') {
      onChange(items)
    }
  }

  handleSync()

  if (typeof globalThis.window === 'undefined') {
    return () => {}
  }

  const onStorage = (event) => {
    if (!event || event.key === null || event.key === CART_STORAGE_KEY) {
      handleSync()
    }
  }

  const onCartUpdated = (event) => {
    const items = event?.detail?.items || getCartItems()
    updateCartCountUI(items)
    if (typeof onChange === 'function') {
      onChange(items)
    }
  }

  globalThis.window.addEventListener('storage', onStorage)
  globalThis.window.addEventListener('pageshow', handleSync)
  globalThis.window.addEventListener(CART_UPDATED_EVENT, onCartUpdated)

  return () => {
    globalThis.window.removeEventListener('storage', onStorage)
    globalThis.window.removeEventListener('pageshow', handleSync)
    globalThis.window.removeEventListener(CART_UPDATED_EVENT, onCartUpdated)
  }
}
