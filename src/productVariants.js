const UPPERCASE_ATTRIBUTE_WORDS = new Set([
  'ram',
  'cpu',
  'gpu',
  'ssd',
  'hdd',
  'imei',
  'sim',
  'os',
  'usb',
  'nfc',
])

/**
 * Return only active variants from an API product payload.
 */
export function getActiveVariants(product) {
  if (!product || !Array.isArray(product.variants)) {
    return []
  }

  return product.variants.filter(
    (variant) => variant && variant.is_active !== false
  )
}

/**
 * Format an attribute key (e.g. "battery_health" -> "Battery Health", "ram" -> "RAM").
 */
export function formatAttributeKey(key) {
  const normalized = String(key || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()

  if (!normalized) {
    return ''
  }

  return normalized
    .split(/\s+/)
    .map((word) => {
      const lower = word.toLowerCase()
      if (UPPERCASE_ATTRIBUTE_WORDS.has(lower)) {
        return lower.toUpperCase()
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1)
    })
    .join(' ')
}

/**
 * Extract displayable key-value attribute pairs from a variant object.
 */
export function getVariantAttributeEntries(variant) {
  const attrs = variant?.attributes
  if (!attrs || typeof attrs !== 'object' || Array.isArray(attrs)) {
    return []
  }

  return Object.entries(attrs)
    .filter(([, value]) => {
      if (value === null || value === undefined) {
        return false
      }
      return String(value).trim() !== ''
    })
    .map(([key, value]) => ({
      key,
      label: formatAttributeKey(key) || key,
      value: String(value).trim(),
    }))
}

/**
 * Build a clear display label for a variant using its attributes or SKU fallback.
 */
export function formatVariantLabel(variant, fallbackIndex = 0) {
  const entries = getVariantAttributeEntries(variant)
  if (entries.length > 0) {
    return entries
      .map((entry) => `${entry.label}: ${entry.value}`)
      .join(' · ')
  }

  const sku = typeof variant?.sku === 'string' ? variant.sku.trim() : ''
  if (sku) {
    return sku
  }

  return `Option ${fallbackIndex + 1}`
}

/**
 * Parse a decimal string or number into a finite number, or null if absent/invalid.
 */
export function parsePrice(value) {
  if (
    value === null ||
    value === undefined ||
    value === '' ||
    typeof value === 'boolean'
  ) {
    return null
  }

  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

/**
 * Format a numeric price in INR with clean grouping.
 */
export function formatPrice(value) {
  const amount = parsePrice(value)
  if (amount === null) {
    return 'Price unavailable'
  }

  const hasFraction = Math.abs(amount % 1) > 0.001
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(amount)

  return `₹${formatted}`
}

/**
 * Compute selling price, compare-at visibility, and discount percentage for a variant.
 */
export function getVariantPricing(variant) {
  if (!variant) {
    return {
      hasPrice: false,
      sellingPrice: null,
      compareAtPrice: null,
      showCompareAtPrice: false,
      formattedPrice: 'Price unavailable',
      formattedCompareAtPrice: null,
      discountPercentage: null,
    }
  }

  const sellingPrice = parsePrice(variant.price)
  const compareAtPrice = parsePrice(variant.compare_at_price)
  const showCompareAtPrice =
    sellingPrice !== null &&
    compareAtPrice !== null &&
    compareAtPrice > sellingPrice

  let discountPercentage = null
  if (showCompareAtPrice && compareAtPrice > 0) {
    const pct = Math.round(
      ((compareAtPrice - sellingPrice) / compareAtPrice) * 100
    )
    if (pct > 0) {
      discountPercentage = pct
    }
  }

  return {
    hasPrice: sellingPrice !== null,
    sellingPrice,
    compareAtPrice,
    showCompareAtPrice,
    formattedPrice: formatPrice(sellingPrice),
    formattedCompareAtPrice: showCompareAtPrice
      ? formatPrice(compareAtPrice)
      : null,
    discountPercentage,
  }
}

/**
 * Return customer-safe stock state and label for a variant payload.
 */
export function getVariantStockInfo(variant) {
  if (!variant || variant.is_active === false) {
    return {
      stockStatus: 'out_of_stock',
      inStock: false,
      lowStock: false,
      availableStock: 0,
      hasStockMetadata: true,
      label: 'Out of stock',
    }
  }

  const hasStockMetadata =
    typeof variant.stock_status === 'string' ||
    typeof variant.in_stock === 'boolean' ||
    Number.isInteger(variant.available_stock)

  if (!hasStockMetadata) {
    return {
      stockStatus: 'in_stock',
      inStock: true,
      lowStock: false,
      availableStock: null,
      hasStockMetadata: false,
      label: 'In stock',
    }
  }

  const available = Number.isInteger(variant.available_stock)
    ? Math.max(0, variant.available_stock)
    : variant.in_stock
      ? 1
      : 0

  const rawStatus =
    typeof variant.stock_status === 'string'
      ? variant.stock_status
      : available <= 0
        ? 'out_of_stock'
        : variant.low_stock
          ? 'low_stock'
          : 'in_stock'

  const inStock =
    available > 0 &&
    variant.in_stock !== false &&
    rawStatus !== 'out_of_stock'

  const stockStatus = !inStock
    ? 'out_of_stock'
    : rawStatus === 'low_stock' || variant.low_stock
      ? 'low_stock'
      : 'in_stock'

  const lowStock = stockStatus === 'low_stock'

  let label = 'Out of stock'
  if (stockStatus === 'low_stock') {
    label = available > 0 ? `Low stock — only ${available} left` : 'Low stock'
  } else if (stockStatus === 'in_stock') {
    label = 'In stock'
  }

  return {
    stockStatus,
    inStock,
    lowStock,
    availableStock: available,
    hasStockMetadata: true,
    label,
  }
}

/**
 * Aggregate active variant stock status for product listing cards.
 */
export function getProductStockSummary(product) {
  const variants = getActiveVariants(product)
  if (variants.length === 0) {
    return {
      stockStatus: 'out_of_stock',
      inStock: false,
      lowStock: false,
      label: 'Unavailable',
    }
  }

  const infos = variants.map((variant) => getVariantStockInfo(variant))
  const inStockInfos = infos.filter((info) => info.inStock)

  if (inStockInfos.length === 0) {
    return {
      stockStatus: 'out_of_stock',
      inStock: false,
      lowStock: false,
      label: 'Out of stock',
    }
  }

  const allInStockAreLow = inStockInfos.every((info) => info.lowStock)
  if (allInStockAreLow) {
    return {
      stockStatus: 'low_stock',
      inStock: true,
      lowStock: true,
      label: 'Low stock',
    }
  }

  return {
    stockStatus: 'in_stock',
    inStock: true,
    lowStock: false,
    label: 'In stock',
  }
}

/**
 * Initialize product variant state with the first active in-stock variant selected by default.
 */
export function createProductVariantState(product) {
  const variants = getActiveVariants(product)
  const firstInStock = variants.find((variant) => getVariantStockInfo(variant).inStock)
  return {
    product: product || null,
    variants,
    selectedVariant: firstInStock || (variants.length > 0 ? variants[0] : null),
  }
}

/**
 * Update selectedVariant on state by matching an active variant ID.
 */
export function selectVariantById(state, variantId) {
  if (!state || !Array.isArray(state.variants)) {
    return null
  }

  const matched = state.variants.find(
    (variant) => String(variant.id) === String(variantId)
  )

  if (!matched) {
    return state.selectedVariant
  }

  state.selectedVariant = matched
  return matched
}
