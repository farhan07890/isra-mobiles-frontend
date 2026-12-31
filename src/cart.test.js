import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CART_STORAGE_KEY,
  addToCart,
  clearCart,
  getCartItemCount,
  getCartItemSubtotal,
  getCartItems,
  getCartSubtotal,
  reconcileCartWithProducts,
  removeFromCart,
  updateCartItemQuantity,
} from './cart.js'

function installMockLocalStorage() {
  const store = new Map()
  globalThis.localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null
    },
    setItem(key, value) {
      store.set(key, String(value))
    },
    removeItem(key) {
      store.delete(key)
    },
    clear() {
      store.clear()
    },
  }
  return store
}

const sampleProduct = {
  id: 1,
  name: 'Samsung Galaxy S22',
  slug: 'samsung-galaxy-s22',
  images: [
    { id: 1, image: 'http://127.0.0.1:8000/media/s22-alt.webp', is_primary: false },
    { id: 2, image: 'http://127.0.0.1:8000/media/s22-main.webp', is_primary: true },
  ],
}

const variant128 = {
  id: 10,
  sku: 'S22-128-BLK',
  attributes: { storage: '128GB', colour: 'Phantom Black' },
  price: '25000.00',
  compare_at_price: '32000.00',
  is_active: true,
}

const variant256 = {
  id: 11,
  sku: 'S22-256-GRN',
  attributes: { storage: '256GB', colour: 'Green' },
  price: '29000.00',
  compare_at_price: null,
  is_active: true,
}

test('addToCart stores all required fields, increments existing variant, and separates distinct variants', () => {
  installMockLocalStorage()

  // 1. Add first variant
  const res1 = addToCart(sampleProduct, variant128)
  assert.equal(res1.ok, true)
  assert.equal(res1.totalCount, 1)
  assert.equal(res1.items.length, 1)
  assert.deepEqual(res1.items[0], {
    productId: 1,
    productName: 'Samsung Galaxy S22',
    productSlug: 'samsung-galaxy-s22',
    productImage: 'http://127.0.0.1:8000/media/s22-main.webp',
    variantId: 10,
    variantAttributes: { storage: '128GB', colour: 'Phantom Black' },
    variantSku: 'S22-128-BLK',
    unitPrice: 25000,
    quantity: 1,
  })

  // 2. Add the same variant again -> increments quantity instead of duplicating
  const res2 = addToCart(sampleProduct, variant128)
  assert.equal(res2.ok, true)
  assert.equal(res2.items.length, 1)
  assert.equal(res2.items[0].quantity, 2)
  assert.equal(res2.totalCount, 2)

  // 3. Add another variant of the same product -> separate line item
  const res3 = addToCart(sampleProduct, variant256)
  assert.equal(res3.ok, true)
  assert.equal(res3.items.length, 2)
  assert.equal(res3.totalCount, 3)
  assert.equal(getCartSubtotal(res3.items), 79000)
})

test('addToCart rejects missing, inactive, or unpriced variants', () => {
  installMockLocalStorage()

  const noVariant = addToCart(sampleProduct, null)
  assert.equal(noVariant.ok, false)
  assert.equal(getCartItems().length, 0)

  const inactiveVariant = addToCart(sampleProduct, {
    ...variant128,
    id: 99,
    is_active: false,
  })
  assert.equal(inactiveVariant.ok, false)
  assert.equal(getCartItems().length, 0)

  const invalidPrice = addToCart(sampleProduct, {
    ...variant128,
    price: null,
  })
  assert.equal(invalidPrice.ok, false)
  assert.equal(getCartItems().length, 0)
})

test('updateCartItemQuantity, removeFromCart, subtotals, and persistence work accurately', () => {
  const backingStore = installMockLocalStorage()

  addToCart(sampleProduct, variant128)
  addToCart(sampleProduct, variant256)

  // Increase quantity
  let items = updateCartItemQuantity(1, 10, 3)
  assert.equal(items[0].quantity, 3)
  assert.equal(getCartItemSubtotal(items[0]), 75000)
  assert.equal(getCartSubtotal(items), 104000)
  assert.equal(getCartItemCount(items), 4)

  // Decrease quantity
  items = updateCartItemQuantity(1, 10, 2)
  assert.equal(items[0].quantity, 2)
  assert.equal(getCartSubtotal(items), 79000)
  assert.equal(getCartItemCount(items), 3)

  // Simulated browser refresh: reading from localStorage restores exact state
  const restored = getCartItems()
  assert.equal(restored.length, 2)
  assert.equal(getCartItemCount(restored), 3)
  assert.equal(getCartSubtotal(restored), 79000)
  assert.ok(backingStore.get(CART_STORAGE_KEY))

  // Remove item
  items = removeFromCart(1, 10)
  assert.equal(items.length, 1)
  assert.equal(items[0].variantId, 11)
  assert.equal(getCartItemCount(items), 1)
  assert.equal(getCartSubtotal(items), 29000)

  // Remove final item -> empty cart
  items = removeFromCart(1, 11)
  assert.deepEqual(items, [])
  assert.equal(getCartItemCount(), 0)
  assert.equal(getCartSubtotal(), 0)
})

test('getCartItems recovers safely from corrupted localStorage data', () => {
  const store = installMockLocalStorage()
  store.set(CART_STORAGE_KEY, '{not-valid-json')
  assert.deepEqual(getCartItems(), [])

  store.set(
    CART_STORAGE_KEY,
    JSON.stringify([{ productId: 1 }, { productId: 2, variantId: 3, unitPrice: 100, quantity: 2 }])
  )
  const items = getCartItems()
  assert.equal(items.length, 1)
  assert.equal(items[0].productId, 2)

  clearCart()
  assert.deepEqual(getCartItems(), [])
})

test('stock limits prevent adding out-of-stock or over-stock items and reconcile stock drops', () => {
  installMockLocalStorage()

  const outVariant = {
    ...variant128,
    stock_status: 'out_of_stock',
    in_stock: false,
    available_stock: 0,
  }
  const outRes = addToCart(sampleProduct, outVariant, 1)
  assert.equal(outRes.ok, false)
  assert.match(outRes.error, /out of stock/i)
  assert.equal(getCartItems().length, 0)

  const cappedVariant = {
    ...variant128,
    stock_status: 'low_stock',
    in_stock: true,
    low_stock: true,
    available_stock: 2,
  }
  assert.equal(addToCart(sampleProduct, cappedVariant, 2).ok, true)

  const overAdd = addToCart(sampleProduct, cappedVariant, 1)
  assert.equal(overAdd.ok, false)
  assert.match(overAdd.error, /Only 2 unit\(s\) available/)
  assert.equal(getCartItems()[0].quantity, 2)

  // Quantity update respects stored availableStock cap
  const cappedUpdate = updateCartItemQuantity(1, 10, 5)
  assert.equal(cappedUpdate[0].quantity, 2)

  // Stock drops to 1 on server -> reconciliation adjusts quantity cleanly with warning
  const liveDrop = reconcileCartWithProducts([
    {
      id: 1,
      name: 'Samsung Galaxy S22',
      is_active: true,
      variants: [
        {
          ...variant128,
          stock_status: 'low_stock',
          in_stock: true,
          low_stock: true,
          available_stock: 1,
        },
      ],
    },
  ])
  assert.equal(liveDrop.items[0].quantity, 1)
  assert.equal(liveDrop.blockedCheckout, false)
  assert.equal(liveDrop.issues.length, 1)
  assert.match(liveDrop.issues[0], /adjusted from 2 to 1/i)

  // Stock drops to 0 on server -> checkout is blocked with actionable alert
  const liveZero = reconcileCartWithProducts([
    {
      id: 1,
      name: 'Samsung Galaxy S22',
      is_active: true,
      variants: [
        {
          ...variant128,
          stock_status: 'out_of_stock',
          in_stock: false,
          low_stock: false,
          available_stock: 0,
        },
      ],
    },
  ])
  assert.equal(liveZero.blockedCheckout, true)
  assert.match(liveZero.issues[0], /out of stock/i)
})

test('reconcileCartWithProducts refreshes prices live, detects changes cleanly, and preserves bag on unavailable variants', () => {
  localStorage.clear()
  addToCart(
    {
      id: 10,
      name: 'OnePlus 13',
      slug: 'oneplus-13',
      images: [{ image: 'https://cdn.example/op13.png', is_primary: true }],
    },
    {
      id: 101,
      sku: 'OP13-256',
      attributes: { storage: '256GB' },
      price: '45000.00',
      is_active: true,
      stock_status: 'in_stock',
      in_stock: true,
      available_stock: 5,
    },
    2
  )
  addToCart(
    {
      id: 20,
      name: 'Archived Charger',
      slug: 'archived-charger',
      images: [],
    },
    {
      id: 201,
      sku: 'CHG-30W',
      attributes: {},
      price: '1200.00',
      is_active: true,
      stock_status: 'in_stock',
      in_stock: true,
      available_stock: 3,
    },
    1
  )

  const reconciled = reconcileCartWithProducts([
    {
      id: 10,
      name: 'OnePlus 13 Updated',
      slug: 'oneplus-13',
      images: [{ image: 'https://cdn.example/op13-v2.png', is_primary: true }],
      is_active: true,
      variants: [
        {
          id: 101,
          sku: 'OP13-256',
          attributes: { storage: '256GB' },
          price: '47500.00',
          is_active: true,
          stock_status: 'in_stock',
          in_stock: true,
          available_stock: 4,
        },
      ],
    },
  ])

  assert.equal(reconciled.items.length, 2)
  assert.equal(reconciled.items[0].unitPrice, 47500)
  assert.equal(reconciled.items[0].productName, 'OnePlus 13 Updated')
  assert.equal(reconciled.hasPriceChanges, true)
  assert.equal(reconciled.priceChanges.length, 1)
  assert.equal(reconciled.priceChanges[0].previousPrice, 45000)
  assert.equal(reconciled.priceChanges[0].currentPrice, 47500)
  assert.equal(reconciled.metaByKey['10:101'].priceChanged, true)

  // Archived / unavailable item stays visible with warning instead of silently vanishing valid items
  assert.equal(reconciled.blockedCheckout, true)
  assert.equal(reconciled.metaByKey['20:201'].status, 'unavailable')
  assert.equal(reconciled.items[0].quantity, 2)
})
