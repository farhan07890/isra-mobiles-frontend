import {
  getActiveVariants,
  getProductStockSummary,
  getVariantPricing,
  formatPrice,
} from './productVariants.js'

export const STOREFRONT_VERTICALS = [
  {
    id: 'smartphones',
    num: '01',
    title: 'Smartphones',
    description: 'Latest 5G models & everyday handsets across storage variants.',
    icon: 'smartphone',
    keywords: ['smartphone', 'smartphones', 'iphone', 'mobile', 'phone', 'pixel', 'oneplus', 'galaxy'],
  },
  {
    id: 'refurbished',
    num: '02',
    title: 'Refurbished Phones',
    description: 'Bench-tested pre-owned mobiles ready for immediate dispatch.',
    icon: 'refurbished',
    keywords: ['refurbished', 'refurb', 'pre-owned', 'preowned', 'certified used'],
  },
  {
    id: 'accessories',
    num: '03',
    title: 'Accessories',
    description: 'Fast chargers, braided cables, audio gear & protective cases.',
    icon: 'accessories',
    keywords: ['accessory', 'accessories', 'charger', 'cable', 'case', 'cover', 'audio', 'earbud', 'adapter'],
  },
  {
    id: 'components',
    num: '04',
    title: 'Repair Parts',
    description: 'Display assemblies, batteries & internal replacement modules.',
    icon: 'components',
    keywords: ['component', 'components', 'spare', 'display', 'screen', 'battery', 'motherboard', 'flex'],
  },
  {
    id: 'computing',
    num: '05',
    title: 'Laptops & Tech',
    description: 'Workstation laptops, tablets & personal desktop electronics.',
    icon: 'computing',
    keywords: ['laptop', 'laptops', 'computer', 'computers', 'electronics', 'macbook', 'desktop', 'tablet', 'ipad', 'pc'],
  },
]

const VERTICAL_MAP = new Map(STOREFRONT_VERTICALS.map((item) => [item.id, item]))

export function resolveApiOrigin(envOverride = '') {
  if (typeof envOverride === 'string' && envOverride.trim()) {
    return envOverride.trim().replace(/\/+$/, '')
  }

  try {
    if (
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.VITE_API_BASE_URL === 'string' &&
      import.meta.env.VITE_API_BASE_URL.trim()
    ) {
      return import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
    }
  } catch {
    // Safe fallback under Node test runner
  }

  return ''
}

export function resolveMediaUrl(rawPath, apiOrigin = '') {
  const path = typeof rawPath === 'string' ? rawPath.trim() : ''
  if (!path) {
    return ''
  }

  if (/^https?:\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return path
  }

  if (path.startsWith('/')) {
    return apiOrigin ? `${apiOrigin}${path}` : path
  }

  return apiOrigin ? `${apiOrigin}/${path}` : `/${path}`
}

export function getPrimaryProductImage(product, apiOrigin = '') {
  if (!product || !Array.isArray(product.images) || product.images.length === 0) {
    return null
  }

  const ordered = [...product.images].sort((a, b) => {
    if (Boolean(b?.is_primary) !== Boolean(a?.is_primary)) {
      return b?.is_primary ? 1 : -1
    }
    return Number(a?.display_order || 0) - Number(b?.display_order || 0)
  })

  const first = ordered.find((img) => typeof img?.image === 'string' && img.image.trim())
  if (!first) {
    return null
  }

  return {
    url: resolveMediaUrl(first.image, apiOrigin),
    alt: (first.alt_text || product.name || 'ISRA MOBILES product').trim(),
  }
}

export function getProductDisplayPricing(product) {
  const activeVariants = getActiveVariants(product)
  const priced = activeVariants
    .map((variant) => ({
      variant,
      pricing: getVariantPricing(variant),
    }))
    .filter((entry) => entry.pricing.hasPrice)

  if (priced.length === 0) {
    return {
      hasPrice: false,
      lowestPrice: null,
      highestPrice: null,
      showCompareAtPrice: false,
      formattedPrice: 'Price unavailable',
      formattedCompareAtPrice: null,
      variantCount: activeVariants.length,
      hasMultiplePrices: false,
    }
  }

  priced.sort((a, b) => a.pricing.sellingPrice - b.pricing.sellingPrice)
  const lowest = priced[0].pricing
  const highest = priced[priced.length - 1].pricing
  const hasMultiplePrices = highest.sellingPrice > lowest.sellingPrice

  return {
    hasPrice: true,
    lowestPrice: lowest.sellingPrice,
    highestPrice: highest.sellingPrice,
    showCompareAtPrice: lowest.showCompareAtPrice,
    formattedPrice: hasMultiplePrices
      ? `From ${formatPrice(lowest.sellingPrice)}`
      : lowest.formattedPrice,
    formattedCompareAtPrice: lowest.formattedCompareAtPrice,
    variantCount: activeVariants.length,
    hasMultiplePrices,
  }
}

function normalizeCategoryKey(category) {
  if (!category) {
    return ''
  }
  const slug = typeof category.slug === 'string' ? category.slug.trim().toLowerCase() : ''
  if (slug) {
    return slug
  }
  const name = typeof category.name === 'string' ? category.name.trim().toLowerCase() : ''
  return name.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function matchesCategoryFilter(product, categoryKey = 'all') {
  const key = String(categoryKey || 'all').trim().toLowerCase()
  if (!key || key === 'all') {
    return true
  }

  if (key.startsWith('cat:')) {
    const expectedCatSlug = key.slice(4)
    return normalizeCategoryKey(product?.category) === expectedCatSlug
  }

  const vertical = VERTICAL_MAP.get(key)
  if (!vertical) {
    return normalizeCategoryKey(product?.category) === key
  }

  const haystack = [
    product?.category?.slug,
    product?.category?.name,
    product?.name,
    product?.slug,
    product?.description,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()

  return vertical.keywords.some((kw) => haystack.includes(kw))
}

export function buildCategoryFilterTabs(products = []) {
  const list = Array.isArray(products) ? products : []
  const tabs = [
    {
      key: 'all',
      label: 'All Hardware',
      count: list.length,
    },
  ]

  const categoryCounts = new Map()
  const categoryLabels = new Map()

  list.forEach((product) => {
    const slug = normalizeCategoryKey(product?.category)
    const name = typeof product?.category?.name === 'string' ? product.category.name.trim() : ''
    if (!slug || !name) {
      return
    }
    categoryCounts.set(slug, (categoryCounts.get(slug) || 0) + 1)
    if (!categoryLabels.has(slug)) {
      categoryLabels.set(slug, name)
    }
  })

  for (const [slug, label] of categoryLabels.entries()) {
    tabs.push({
      key: `cat:${slug}`,
      label,
      count: categoryCounts.get(slug) || 0,
    })
  }

  return tabs
}

export function getCategoryFilterLabel(filterKey, tabs = []) {
  const key = String(filterKey || 'all')
  if (key === 'all') {
    return 'All Hardware'
  }

  const matchedTab = tabs.find((tab) => tab.key === key)
  if (matchedTab) {
    return matchedTab.label
  }

  const vertical = VERTICAL_MAP.get(key)
  return vertical ? vertical.title : key
}

function normalizeBrandKey(brand) {
  if (!brand) {
    return ''
  }
  const slug = typeof brand.slug === 'string' ? brand.slug.trim().toLowerCase() : ''
  if (slug) {
    return slug
  }
  const name = typeof brand.name === 'string' ? brand.name.trim().toLowerCase() : ''
  return name.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function buildBrandFilterTabs(products = [], { categoryKey = 'all' } = {}) {
  const list = (Array.isArray(products) ? products : []).filter((p) =>
    matchesCategoryFilter(p, categoryKey)
  )
  const tabs = [
    {
      key: 'all',
      label: 'All Brands',
      count: list.length,
      logoUrl: '',
    },
  ]

  const brandMap = new Map()
  list.forEach((product) => {
    const slug = normalizeBrandKey(product?.brand)
    const name = typeof product?.brand?.name === 'string' ? product.brand.name.trim() : ''
    if (!slug || !name) {
      return
    }
    const existing = brandMap.get(slug)
    if (existing) {
      existing.count += 1
    } else {
      brandMap.set(slug, {
        key: slug,
        slug,
        label: name,
        count: 1,
        logoUrl: String(product?.brand?.logo_url || '').trim(),
      })
    }
  })

  for (const entry of brandMap.values()) {
    tabs.push(entry)
  }
  return tabs
}

export function filterAndSortProducts(
  products = [],
  {
    categoryKey = 'all',
    brandKey = 'all',
    query = '',
    sortBy = 'featured',
    inStockOnly = false,
  } = {}
) {
  const list = Array.isArray(products) ? products : []
  const normalizedQuery = String(query || '').trim().toLowerCase()
  const normalizedBrand = String(brandKey || 'all').trim().toLowerCase()

  const filtered = list.filter((product) => {
    if (!matchesCategoryFilter(product, categoryKey)) {
      return false
    }

    if (normalizedBrand && normalizedBrand !== 'all') {
      const targetSlug = normalizedBrand.startsWith('brand:')
        ? normalizedBrand.slice(6)
        : normalizedBrand
      if (normalizeBrandKey(product?.brand) !== targetSlug) {
        return false
      }
    }

    if (inStockOnly && !getProductStockSummary(product).inStock) {
      return false
    }

    if (!normalizedQuery) {
      return true
    }

    const variantText = getActiveVariants(product)
      .map((variant) => `${variant.sku || ''} ${JSON.stringify(variant.attributes || {})}`)
      .join(' ')

    const searchText = [
      product?.name,
      product?.slug,
      product?.brand?.name,
      product?.category?.name,
      product?.description,
      variantText,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return searchText.includes(normalizedQuery)
  })

  const decorated = filtered.map((product, originalIndex) => ({
    product,
    originalIndex,
    stock: getProductStockSummary(product),
    pricing: getProductDisplayPricing(product),
  }))

  decorated.sort((a, b) => {
    if (sortBy === 'price-asc') {
      const pa = a.pricing.hasPrice ? a.pricing.lowestPrice : Number.POSITIVE_INFINITY
      const pb = b.pricing.hasPrice ? b.pricing.lowestPrice : Number.POSITIVE_INFINITY
      if (pa !== pb) {
        return pa - pb
      }
    } else if (sortBy === 'price-desc') {
      const pa = a.pricing.hasPrice ? a.pricing.lowestPrice : Number.NEGATIVE_INFINITY
      const pb = b.pricing.hasPrice ? b.pricing.lowestPrice : Number.NEGATIVE_INFINITY
      if (pa !== pb) {
        return pb - pa
      }
    } else if (sortBy === 'name-asc') {
      const cmp = String(a.product?.name || '').localeCompare(String(b.product?.name || ''))
      if (cmp !== 0) {
        return cmp
      }
    } else {
      // 'featured': keep in-stock hardware ahead of out-of-stock while preserving catalogue order
      if (Boolean(b.stock.inStock) !== Boolean(a.stock.inStock)) {
        return b.stock.inStock ? 1 : -1
      }
    }

    return a.originalIndex - b.originalIndex
  })

  return decorated.map((entry) => entry.product)
}

export function paginateProducts(products = [], { page = 1, pageSize = 12 } = {}) {
  const list = Array.isArray(products) ? products : []
  const safeSize = Math.max(1, Number.parseInt(pageSize, 10) || 12)
  const totalItems = list.length
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize))
  const parsedPage = Number.parseInt(page, 10)
  const currentPage = Number.isFinite(parsedPage)
    ? Math.min(totalPages, Math.max(1, parsedPage))
    : 1

  const startOffset = (currentPage - 1) * safeSize
  const items = list.slice(startOffset, startOffset + safeSize)

  return {
    items,
    page: currentPage,
    pageSize: safeSize,
    totalItems,
    totalPages,
    hasPrevious: currentPage > 1,
    hasNext: currentPage < totalPages,
    startIndex: totalItems === 0 ? 0 : startOffset + 1,
    endIndex: startOffset + items.length,
  }
}

export function getTopHomepageProducts(products = [], limit = 8) {
  const maxItems = Math.max(1, Number.parseInt(limit, 10) || 8)
  return filterAndSortProducts(products, { sortBy: 'featured' }).slice(0, maxItems)
}

export function buildCategoriesDirectory(products = [], apiOrigin = '') {
  const list = Array.isArray(products) ? products : []

  const verticals = STOREFRONT_VERTICALS.map((vertical) => {
    const matching = filterAndSortProducts(list, { categoryKey: vertical.id })
    const inStockCount = matching.filter((p) => getProductStockSummary(p).inStock).length
    return {
      ...vertical,
      count: matching.length,
      inStockCount,
      href: `/catalogue/?category=${encodeURIComponent(vertical.id)}`,
    }
  })

  const categoriesMap = new Map()
  const brandsMap = new Map()

  list.forEach((product) => {
    const inStock = getProductStockSummary(product).inStock
    const primaryImg = getPrimaryProductImage(product, apiOrigin)

    const catSlug = normalizeCategoryKey(product?.category)
    const catName = typeof product?.category?.name === 'string' ? product.category.name.trim() : ''
    if (catSlug && catName) {
      const existing = categoriesMap.get(catSlug)
      if (existing) {
        existing.count += 1
        if (inStock) existing.inStockCount += 1
        if (!existing.previewImage && primaryImg?.url) {
          existing.previewImage = primaryImg.url
        }
      } else {
        categoriesMap.set(catSlug, {
          slug: catSlug,
          filterKey: `cat:${catSlug}`,
          name: catName,
          description: String(product?.category?.description || '').trim(),
          count: 1,
          inStockCount: inStock ? 1 : 0,
          previewImage: primaryImg?.url || '',
          href: `/catalogue/?category=${encodeURIComponent(`cat:${catSlug}`)}`,
        })
      }
    }

    const brandSlug = normalizeBrandKey(product?.brand)
    const brandName = typeof product?.brand?.name === 'string' ? product.brand.name.trim() : ''
    if (brandSlug && brandName) {
      const existingBrand = brandsMap.get(brandSlug)
      if (existingBrand) {
        existingBrand.count += 1
        if (inStock) existingBrand.inStockCount += 1
      } else {
        brandsMap.set(brandSlug, {
          slug: brandSlug,
          name: brandName,
          logoUrl: resolveMediaUrl(product?.brand?.logo_url || '', apiOrigin),
          count: 1,
          inStockCount: inStock ? 1 : 0,
          href: `/catalogue/?brand=${encodeURIComponent(brandSlug)}`,
        })
      }
    }
  })

  return {
    verticals,
    categories: Array.from(categoriesMap.values()),
    brands: Array.from(brandsMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

export function parseCatalogueSearchParams(search = '') {
  const params = new URLSearchParams(String(search || '').replace(/^\?/, ''))
  const validSorts = new Set(['featured', 'price-asc', 'price-desc', 'name-asc'])
  const rawSort = (params.get('sort') || 'featured').trim()
  const rawPage = Number.parseInt(params.get('page') || '1', 10)
  const rawStock = (params.get('in_stock') || '').trim().toLowerCase()

  return {
    categoryKey: (params.get('category') || 'all').trim().toLowerCase() || 'all',
    brandKey: (params.get('brand') || 'all').trim().toLowerCase() || 'all',
    query: (params.get('q') || '').trim(),
    sortBy: validSorts.has(rawSort) ? rawSort : 'featured',
    inStockOnly: rawStock === '1' || rawStock === 'true',
    page: Number.isFinite(rawPage) && rawPage > 0 ? rawPage : 1,
  }
}

export function buildCatalogueQueryString({
  categoryKey = 'all',
  brandKey = 'all',
  query = '',
  sortBy = 'featured',
  inStockOnly = false,
  page = 1,
} = {}) {
  const params = new URLSearchParams()
  if (categoryKey && categoryKey !== 'all') {
    params.set('category', categoryKey)
  }
  if (brandKey && brandKey !== 'all') {
    params.set('brand', brandKey)
  }
  if (query && String(query).trim()) {
    params.set('q', String(query).trim())
  }
  if (sortBy && sortBy !== 'featured') {
    params.set('sort', sortBy)
  }
  if (inStockOnly) {
    params.set('in_stock', '1')
  }
  if (page && Number(page) > 1) {
    params.set('page', String(page))
  }
  const str = params.toString()
  return str ? `?${str}` : ''
}
