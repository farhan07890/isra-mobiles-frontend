import assert from 'node:assert/strict'
import test from 'node:test'
import {
  STOREFRONT_VERTICALS,
  buildBrandFilterTabs,
  buildCatalogueQueryString,
  buildCategoriesDirectory,
  buildCategoryFilterTabs,
  filterAndSortProducts,
  getCategoryFilterLabel,
  getPrimaryProductImage,
  getProductDisplayPricing,
  getTopHomepageProducts,
  matchesCategoryFilter,
  paginateProducts,
  parseCatalogueSearchParams,
  resolveMediaUrl,
} from './catalogueFilters.js'

const SAMPLE_PRODUCTS = [
  {
    id: 1,
    name: 'iPhone 17',
    slug: 'iphone-17',
    category: { id: 1, name: 'SmartPhones', slug: 'smartphones' },
    brand: { id: 1, name: 'Apple', slug: 'apple' },
    description: 'Latest generation flagship smartphone.',
    images: [
      { id: 10, image: '/media/products/iphone_17_alt.webp', alt_text: 'Side', is_primary: false, display_order: 2 },
      { id: 11, image: '/media/products/iphone_17.webp', alt_text: 'Front', is_primary: true, display_order: 1 },
    ],
    variants: [
      {
        id: 101,
        sku: 'IPH17-128-BLK',
        attributes: { storage: '128GB', color: 'Obsidian' },
        price: '79900.00',
        compare_at_price: '84900.00',
        is_active: true,
        stock_status: 'in_stock',
        in_stock: true,
        available_stock: 5,
      },
      {
        id: 102,
        sku: 'IPH17-256-BLK',
        attributes: { storage: '256GB', color: 'Obsidian' },
        price: '89900.00',
        compare_at_price: null,
        is_active: true,
        stock_status: 'in_stock',
        in_stock: true,
        available_stock: 2,
      },
    ],
  },
  {
    id: 2,
    name: 'Samsung Galaxy S22 (Refurbished)',
    slug: 'samsung-galaxy-s22-refurbished',
    category: { id: 1, name: 'SmartPhones', slug: 'smartphones' },
    brand: { id: 2, name: 'Samsung', slug: 'samsung' },
    description: 'Bench-tested pre-owned flagship handset.',
    images: [],
    variants: [
      {
        id: 201,
        sku: 'S22-REF-128',
        attributes: { storage: '128GB', grade: 'Grade A' },
        price: '28999.00',
        compare_at_price: '34999.00',
        is_active: true,
        stock_status: 'low_stock',
        in_stock: true,
        low_stock: true,
        available_stock: 1,
      },
    ],
  },
  {
    id: 3,
    name: 'ThinkPad WorkStation 14',
    slug: 'thinkpad-workstation-14',
    category: { id: 2, name: 'Laptops', slug: 'laptops' },
    brand: { id: 3, name: 'Lenovo', slug: 'lenovo' },
    description: 'Compact Intel computing workstation.',
    images: [],
    variants: [
      {
        id: 301,
        sku: 'TP14-512',
        attributes: { ram: '16GB', ssd: '512GB' },
        price: '62000.00',
        compare_at_price: null,
        is_active: true,
        stock_status: 'out_of_stock',
        in_stock: false,
        available_stock: 0,
      },
    ],
  },
]

test('five storefront verticals are defined without hardcoded product prices', () => {
  assert.equal(STOREFRONT_VERTICALS.length, 5)
  assert.deepEqual(
    STOREFRONT_VERTICALS.map((v) => v.id),
    ['smartphones', 'refurbished', 'accessories', 'components', 'computing']
  )
})

test('resolveMediaUrl handles relative and absolute media paths cleanly', () => {
  assert.equal(resolveMediaUrl('/media/products/a.webp', ''), '/media/products/a.webp')
  assert.equal(
    resolveMediaUrl('/media/products/a.webp', 'http://127.0.0.1:8000'),
    'http://127.0.0.1:8000/media/products/a.webp'
  )
  assert.equal(
    resolveMediaUrl('https://cdn.example.com/a.webp', 'http://127.0.0.1:8000'),
    'https://cdn.example.com/a.webp'
  )
})

test('getPrimaryProductImage prefers primary image then lower display order', () => {
  const image = getPrimaryProductImage(SAMPLE_PRODUCTS[0])
  assert.equal(image.url, '/media/products/iphone_17.webp')
  assert.equal(image.alt, 'Front')
  assert.equal(getPrimaryProductImage(SAMPLE_PRODUCTS[1]), null)
})

test('getProductDisplayPricing derives lowest variant price and compare-at price cleanly', () => {
  const pricing = getProductDisplayPricing(SAMPLE_PRODUCTS[0])
  assert.equal(pricing.hasPrice, true)
  assert.equal(pricing.lowestPrice, 79900)
  assert.equal(pricing.hasMultiplePrices, true)
  assert.equal(pricing.formattedPrice, 'From ₹79,900')
  assert.equal(pricing.showCompareAtPrice, true)
  assert.equal(pricing.formattedCompareAtPrice, '₹84,900')

  const singleVariantPricing = getProductDisplayPricing(SAMPLE_PRODUCTS[1])
  assert.equal(singleVariantPricing.hasMultiplePrices, false)
  assert.equal(singleVariantPricing.formattedPrice, '₹28,999')
})

test('matchesCategoryFilter handles live backend category slugs and 5 verticals', () => {
  assert.equal(matchesCategoryFilter(SAMPLE_PRODUCTS[0], 'all'), true)
  assert.equal(matchesCategoryFilter(SAMPLE_PRODUCTS[0], 'cat:smartphones'), true)
  assert.equal(matchesCategoryFilter(SAMPLE_PRODUCTS[0], 'cat:laptops'), false)
  assert.equal(matchesCategoryFilter(SAMPLE_PRODUCTS[1], 'refurbished'), true)
  assert.equal(matchesCategoryFilter(SAMPLE_PRODUCTS[2], 'computing'), true)
})

test('filterAndSortProducts supports search, stock toggle, and sorting', () => {
  const tabs = buildCategoryFilterTabs(SAMPLE_PRODUCTS)
  assert.equal(tabs[0].key, 'all')
  assert.equal(tabs[0].count, 3)
  assert.equal(getCategoryFilterLabel('cat:laptops', tabs), 'Laptops')
  assert.equal(getCategoryFilterLabel('refurbished', tabs), 'Refurbished Phones')

  const searchMatches = filterAndSortProducts(SAMPLE_PRODUCTS, { query: 'S22-REF-128' })
  assert.deepEqual(
    searchMatches.map((p) => p.slug),
    ['samsung-galaxy-s22-refurbished']
  )

  const inStockOnly = filterAndSortProducts(SAMPLE_PRODUCTS, { inStockOnly: true })
  assert.deepEqual(
    inStockOnly.map((p) => p.slug),
    ['iphone-17', 'samsung-galaxy-s22-refurbished']
  )

  const priceAsc = filterAndSortProducts(SAMPLE_PRODUCTS, { sortBy: 'price-asc' })
  assert.deepEqual(
    priceAsc.map((p) => p.slug),
    ['samsung-galaxy-s22-refurbished', 'thinkpad-workstation-14', 'iphone-17']
  )

  const priceDesc = filterAndSortProducts(SAMPLE_PRODUCTS, { sortBy: 'price-desc' })
  assert.deepEqual(
    priceDesc.map((p) => p.slug),
    ['iphone-17', 'thinkpad-workstation-14', 'samsung-galaxy-s22-refurbished']
  )

  const brandTabs = buildBrandFilterTabs(SAMPLE_PRODUCTS)
  assert.deepEqual(
    brandTabs.map((b) => b.key),
    ['all', 'apple', 'samsung', 'lenovo']
  )
  const appleOnly = filterAndSortProducts(SAMPLE_PRODUCTS, { brandKey: 'apple' })
  assert.deepEqual(appleOnly.map((p) => p.slug), ['iphone-17'])
})

test('top 8 homepage preview, pagination, categories directory, and URL query sync work cleanly', () => {
  const many = Array.from({ length: 15 }, (_, idx) => ({
    ...SAMPLE_PRODUCTS[0],
    id: idx + 1,
    name: `Device ${idx + 1}`,
    slug: `device-${idx + 1}`,
  }))
  const top8 = getTopHomepageProducts(many, 8)
  assert.equal(top8.length, 8)

  const page1 = paginateProducts(many, { page: 1, pageSize: 12 })
  assert.equal(page1.items.length, 12)
  assert.equal(page1.totalPages, 2)
  assert.equal(page1.hasNext, true)
  assert.equal(page1.hasPrevious, false)

  const page2 = paginateProducts(many, { page: 2, pageSize: 12 })
  assert.equal(page2.items.length, 3)
  assert.equal(page2.hasNext, false)
  assert.equal(page2.hasPrevious, true)
  assert.equal(page2.startIndex, 13)
  assert.equal(page2.endIndex, 15)

  const dir = buildCategoriesDirectory(SAMPLE_PRODUCTS)
  assert.equal(dir.verticals.length, 5)
  assert.equal(dir.categories.length, 2)
  assert.equal(dir.brands.length, 3)
  assert.equal(dir.categories[0].href, '/catalogue/?category=cat%3Asmartphones')

  const parsed = parseCatalogueSearchParams('?category=refurbished&brand=samsung&q=s22&sort=price-asc&in_stock=1&page=2')
  assert.deepEqual(parsed, {
    categoryKey: 'refurbished',
    brandKey: 'samsung',
    query: 's22',
    sortBy: 'price-asc',
    inStockOnly: true,
    page: 2,
  })
  assert.equal(
    buildCatalogueQueryString(parsed),
    '?category=refurbished&brand=samsung&q=s22&sort=price-asc&in_stock=1&page=2'
  )
  assert.equal(buildCatalogueQueryString({ categoryKey: 'all', page: 1 }), '')
})
