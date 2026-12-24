import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createProductVariantState,
  formatAttributeKey,
  formatPrice,
  formatVariantLabel,
  getActiveVariants,
  getProductStockSummary,
  getVariantPricing,
  getVariantStockInfo,
  selectVariantById,
} from './productVariants.js'

test('getActiveVariants excludes inactive variants and handles missing variants', () => {
  assert.deepEqual(getActiveVariants(null), [])
  assert.deepEqual(getActiveVariants({}), [])
  assert.deepEqual(getActiveVariants({ variants: [] }), [])

  const variants = getActiveVariants({
    variants: [
      { id: 1, sku: 'A', price: '1000.00' },
      { id: 2, sku: 'B', price: '2000.00', is_active: false },
      { id: 3, sku: 'C', price: '3000.00', is_active: true },
    ],
  })

  assert.deepEqual(
    variants.map((v) => v.id),
    [1, 3]
  )
})

test('formatAttributeKey and formatVariantLabel handle attributes and empty-attribute SKU fallback', () => {
  assert.equal(formatAttributeKey('battery_health'), 'Battery Health')
  assert.equal(formatAttributeKey('ram'), 'RAM')

  assert.equal(
    formatVariantLabel({
      sku: 'S22-128-BLK',
      attributes: { storage: '128GB', colour: 'Phantom Black' },
    }),
    'Storage: 128GB · Colour: Phantom Black'
  )

  assert.equal(
    formatVariantLabel({
      sku: '128GB Phantom Black',
      attributes: {},
    }),
    '128GB Phantom Black'
  )

  assert.equal(formatVariantLabel({ sku: '', attributes: {} }, 2), 'Option 3')
})

test('getVariantPricing compares numeric prices accurately and displays compare_at_price only when greater', () => {
  // String comparison bug guard: "9999.00" > "12000.00" is true lexicographically, false numerically
  const lowerCompare = getVariantPricing({
    price: '12000.00',
    compare_at_price: '9999.00',
  })
  assert.equal(lowerCompare.showCompareAtPrice, false)
  assert.equal(lowerCompare.formattedPrice, '₹12,000')
  assert.equal(lowerCompare.formattedCompareAtPrice, null)

  const equalCompare = getVariantPricing({
    price: '25000.00',
    compare_at_price: '25000.00',
  })
  assert.equal(equalCompare.showCompareAtPrice, false)

  const greaterCompare = getVariantPricing({
    price: '25000.00',
    compare_at_price: '30000.00',
  })
  assert.equal(greaterCompare.showCompareAtPrice, true)
  assert.equal(greaterCompare.formattedPrice, '₹25,000')
  assert.equal(greaterCompare.formattedCompareAtPrice, '₹30,000')
  assert.equal(greaterCompare.discountPercentage, 17)

  const noVariant = getVariantPricing(null)
  assert.equal(noVariant.hasPrice, false)
  assert.equal(noVariant.formattedPrice, 'Price unavailable')
  assert.equal(noVariant.showCompareAtPrice, false)
})

test('formatPrice handles decimals and invalid values gracefully', () => {
  assert.equal(formatPrice('25000.00'), '₹25,000')
  assert.equal(formatPrice('24999.50'), '₹24,999.50')
  assert.equal(formatPrice(null), 'Price unavailable')
})

test('createProductVariantState and selectVariantById maintain selectedVariant state cleanly', () => {
  const emptyState = createProductVariantState({ name: 'Cable', variants: [] })
  assert.equal(emptyState.selectedVariant, null)

  const product = {
    name: 'Samsung Galaxy S22',
    variants: [
      { id: 10, sku: 'S22-128', price: '25000.00', compare_at_price: '29999.00' },
      { id: 11, sku: 'S22-256', price: '29000.00', compare_at_price: null },
      { id: 12, sku: 'S22-512', price: '35000.00', is_active: false },
    ],
  }

  const state = createProductVariantState(product)
  assert.equal(state.variants.length, 2)
  assert.equal(state.selectedVariant.id, 10)

  const selected = selectVariantById(state, 11)
  assert.equal(selected.id, 11)
  assert.equal(state.selectedVariant.id, 11)

  // Selecting an inactive/unknown variant ID leaves state unchanged
  const unchanged = selectVariantById(state, 12)
  assert.equal(unchanged.id, 11)
  assert.equal(state.selectedVariant.id, 11)
})

test('getVariantStockInfo, getProductStockSummary, and default selection handle stock status cleanly', () => {
  const outInfo = getVariantStockInfo({
    id: 1,
    stock_status: 'out_of_stock',
    in_stock: false,
    low_stock: false,
    available_stock: 0,
  })
  assert.equal(outInfo.inStock, false)
  assert.equal(outInfo.stockStatus, 'out_of_stock')
  assert.equal(outInfo.label, 'Out of stock')

  const lowInfo = getVariantStockInfo({
    id: 2,
    stock_status: 'low_stock',
    in_stock: true,
    low_stock: true,
    available_stock: 2,
  })
  assert.equal(lowInfo.inStock, true)
  assert.equal(lowInfo.lowStock, true)
  assert.equal(lowInfo.label, 'Low stock — only 2 left')

  // Prefers first in-stock variant when first variant is out of stock
  const product = {
    name: 'Pixel 8',
    variants: [
      { id: 1, sku: 'P8-BLK', price: '40000.00', stock_status: 'out_of_stock', in_stock: false, available_stock: 0 },
      { id: 2, sku: 'P8-BLU', price: '42000.00', stock_status: 'low_stock', in_stock: true, low_stock: true, available_stock: 2 },
    ],
  }
  const state = createProductVariantState(product)
  assert.equal(state.selectedVariant.id, 2)

  assert.equal(getProductStockSummary(product).stockStatus, 'low_stock')
  assert.equal(
    getProductStockSummary({
      name: 'Empty',
      variants: [
        { id: 1, stock_status: 'out_of_stock', in_stock: false, available_stock: 0 },
      ],
    }).label,
    'Out of stock'
  )
  assert.equal(
    getProductStockSummary({ name: 'NoVariants', variants: [] }).label,
    'Unavailable'
  )
})
