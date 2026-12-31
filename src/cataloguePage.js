import './style.css'
import { initAuthNavbar } from './auth.js'
import { initCartSync } from './cart.js'
import {
  buildBrandFilterTabs,
  buildCatalogueQueryString,
  buildCategoryFilterTabs,
  filterAndSortProducts,
  getCategoryFilterLabel,
  paginateProducts,
  parseCatalogueSearchParams,
  resolveApiOrigin,
} from './catalogueFilters.js'
import { renderIconSvg } from './icons.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import { buildProductCardElement } from './productCard.js'

const API_ORIGIN = resolveApiOrigin()
const PAGE_SIZE = 12

const initialUrlState =
  typeof globalThis.window !== 'undefined'
    ? parseCatalogueSearchParams(globalThis.window.location.search)
    : {
        categoryKey: 'all',
        brandKey: 'all',
        query: '',
        sortBy: 'featured',
        inStockOnly: false,
        page: 1,
      }

const state = {
  allProducts: [],
  loaded: false,
  loadError: '',
  ...initialUrlState,
}

function syncUrlQuery() {
  if (typeof globalThis.window === 'undefined' || !globalThis.window.history?.replaceState) {
    return
  }
  const qs = buildCatalogueQueryString(state)
  const target = `${globalThis.window.location.pathname}${qs}${globalThis.window.location.hash || ''}`
  globalThis.window.history.replaceState(null, '', target)
}

function buildShellHtml() {
  return `
    ${renderSubpageHeader({ isHome: false, activeSection: 'catalogue' })}

    <main id="mainContent" class="page-section catalogue-page-main">
      <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        <span>Catalogue</span>
      </nav>

      <header class="catalogue-page-header">
        <div>
          <span class="eyebrow">LIVE STORE INVENTORY</span>
          <h1>Full Hardware <span>Catalogue</span></h1>
          <p class="catalogue-page-lead">
            Filter all available smartphones, inspected refurbished handsets, accessories, components, and computing devices with real-time variant pricing and stock.
          </p>
        </div>
        <div class="catalogue-page-header-actions">
          <a href="/categories/" class="button button-light">
            Explore Categories ${renderIconSvg('arrowUpRight', { size: 15 })}
          </a>
        </div>
      </header>

      <section class="catalogue-controls-stack" aria-label="Catalogue filters and sorting">
        <div class="catalogue-controls">
          <div class="catalogue-filter-pills" id="catalogueFilterTabs"></div>

          <div class="catalogue-right-controls">
            <input
              type="search"
              id="catalogueSearchInput"
              class="catalogue-search-input"
              placeholder="Search model, brand or SKU..."
              aria-label="Filter hardware catalogue"
            />

            <select
              id="catalogueSortSelect"
              class="catalogue-sort-select"
              aria-label="Sort hardware catalogue"
            >
              <option value="featured">Sort: Availability</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="name-asc">Name: A to Z</option>
            </select>

            <label class="stock-toggle-label">
              <input type="checkbox" id="catalogueInStockOnly" />
              <span>In stock only</span>
            </label>
          </div>
        </div>

        <div class="catalogue-brand-bar" id="catalogueBrandBar" hidden>
          <span class="eyebrow catalogue-brand-bar-label">BRAND</span>
          <div class="catalogue-filter-pills" id="catalogueBrandTabs"></div>
        </div>
      </section>

      <div class="catalogue-meta-strip">
        <p class="catalogue-meta-count tabular-nums" id="catalogueCountLabel">
          Loading hardware catalogue...
        </p>
        <button type="button" id="catalogueClearFiltersBtn" class="text-link" hidden>
          Clear active filters
        </button>
      </div>

      <div id="productGrid" class="product-grid" aria-live="polite">
        <div class="catalogue-empty-state">
          <p class="eyebrow">Fetching Storefront API</p>
          <h3>Loading catalogue inventory...</h3>
          <p>Connecting to live ISRA MOBILES product availability.</p>
        </div>
      </div>

      <nav
        id="cataloguePagination"
        class="catalogue-pagination"
        aria-label="Catalogue pagination"
        hidden
      ></nav>
    </main>

    ${renderSiteFooter()}
  `
}

function renderFilterBars() {
  const categoryTabsEl = document.getElementById('catalogueFilterTabs')
  if (categoryTabsEl) {
    const tabs = buildCategoryFilterTabs(state.allProducts)
    const missingSelected =
      state.categoryKey !== 'all' && !tabs.some((tab) => tab.key === state.categoryKey)
    if (missingSelected) {
      tabs.splice(1, 0, {
        key: state.categoryKey,
        label: getCategoryFilterLabel(state.categoryKey, tabs),
        count: null,
      })
    }

    categoryTabsEl.replaceChildren()
    tabs.forEach((tab) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = `filter-tab${state.categoryKey === tab.key ? ' is-active' : ''}`
      btn.textContent =
        typeof tab.count === 'number' ? `${tab.label} (${tab.count})` : tab.label
      btn.addEventListener('click', () => {
        state.categoryKey = tab.key
        state.brandKey = 'all'
        state.page = 1
        syncUrlQuery()
        renderCatalogue()
      })
      categoryTabsEl.append(btn)
    })
  }

  const brandBarEl = document.getElementById('catalogueBrandBar')
  const brandTabsEl = document.getElementById('catalogueBrandTabs')
  if (brandBarEl && brandTabsEl) {
    const brandTabs = buildBrandFilterTabs(state.allProducts, {
      categoryKey: state.categoryKey,
    })
    const hasCustomBrand =
      state.brandKey !== 'all' && !brandTabs.some((b) => b.key === state.brandKey)
    if (hasCustomBrand) {
      brandTabs.push({ key: state.brandKey, label: state.brandKey, count: null })
    }

    if (brandTabs.length <= 2 && state.brandKey === 'all') {
      brandBarEl.hidden = true
      brandTabsEl.replaceChildren()
    } else {
      brandBarEl.hidden = false
      brandTabsEl.replaceChildren()
      brandTabs.forEach((tab) => {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = `filter-tab${state.brandKey === tab.key ? ' is-active' : ''}`
        btn.textContent =
          typeof tab.count === 'number' ? `${tab.label} (${tab.count})` : tab.label
        btn.addEventListener('click', () => {
          state.brandKey = tab.key
          state.page = 1
          syncUrlQuery()
          renderCatalogue()
        })
        brandTabsEl.append(btn)
      })
    }
  }
}

function renderPagination(paged) {
  const nav = document.getElementById('cataloguePagination')
  if (!nav) return

  if (!paged || paged.totalPages <= 1) {
    nav.hidden = true
    nav.replaceChildren()
    return
  }

  nav.hidden = false
  nav.replaceChildren()

  const prevBtn = document.createElement('button')
  prevBtn.type = 'button'
  prevBtn.className = 'button button-light catalogue-page-btn'
  prevBtn.disabled = !paged.hasPrevious
  prevBtn.textContent = 'Previous'
  prevBtn.addEventListener('click', () => {
    if (paged.hasPrevious) {
      state.page = paged.page - 1
      syncUrlQuery()
      renderCatalogue({ scrollToTop: true })
    }
  })

  const pagesWrap = document.createElement('div')
  pagesWrap.className = 'catalogue-page-numbers'
  for (let i = 1; i <= paged.totalPages; i += 1) {
    const pageBtn = document.createElement('button')
    pageBtn.type = 'button'
    pageBtn.className = `filter-tab catalogue-page-num${i === paged.page ? ' is-active' : ''}`
    pageBtn.textContent = String(i)
    if (i === paged.page) {
      pageBtn.setAttribute('aria-current', 'page')
    }
    pageBtn.addEventListener('click', () => {
      state.page = i
      syncUrlQuery()
      renderCatalogue({ scrollToTop: true })
    })
    pagesWrap.append(pageBtn)
  }

  const nextBtn = document.createElement('button')
  nextBtn.type = 'button'
  nextBtn.className = 'button button-light catalogue-page-btn'
  nextBtn.disabled = !paged.hasNext
  nextBtn.textContent = 'Next'
  nextBtn.addEventListener('click', () => {
    if (paged.hasNext) {
      state.page = paged.page + 1
      syncUrlQuery()
      renderCatalogue({ scrollToTop: true })
    }
  })

  nav.append(prevBtn, pagesWrap, nextBtn)
}

function resetAllFilters() {
  state.categoryKey = 'all'
  state.brandKey = 'all'
  state.query = ''
  state.sortBy = 'featured'
  state.inStockOnly = false
  state.page = 1

  const searchInput = document.getElementById('catalogueSearchInput')
  if (searchInput) searchInput.value = ''
  const sortSelect = document.getElementById('catalogueSortSelect')
  if (sortSelect) sortSelect.value = 'featured'
  const stockCheckbox = document.getElementById('catalogueInStockOnly')
  if (stockCheckbox) stockCheckbox.checked = false

  syncUrlQuery()
  renderCatalogue()
}

function renderCatalogue({ scrollToTop = false } = {}) {
  const gridEl = document.getElementById('productGrid')
  const countEl = document.getElementById('catalogueCountLabel')
  const clearBtn = document.getElementById('catalogueClearFiltersBtn')
  if (!gridEl) return

  if (state.loadError) {
    if (countEl) countEl.textContent = 'Storefront connection interrupted'
    if (clearBtn) clearBtn.hidden = true
    gridEl.innerHTML = `
      <div class="catalogue-empty-state">
        <p class="eyebrow">Connection Error</p>
        <h3>Unable to load hardware catalogue</h3>
        <p id="catalogueLoadErrorText"></p>
        <div class="orders-state-actions">
          <button type="button" class="button button-dark" id="retryCatalogueLoadBtn">
            Retry Catalogue
          </button>
        </div>
      </div>
    `
    const errTextEl = document.getElementById('catalogueLoadErrorText')
    if (errTextEl) errTextEl.textContent = state.loadError
    document.getElementById('retryCatalogueLoadBtn')?.addEventListener('click', () => {
      void fetchCatalogue()
    })
    renderPagination(null)
    return
  }

  if (!state.loaded) return

  renderFilterBars()

  const filtered = filterAndSortProducts(state.allProducts, {
    categoryKey: state.categoryKey,
    brandKey: state.brandKey,
    query: state.query,
    sortBy: state.sortBy,
    inStockOnly: state.inStockOnly,
  })
  const paged = paginateProducts(filtered, { page: state.page, pageSize: PAGE_SIZE })
  if (paged.page !== state.page) {
    state.page = paged.page
    syncUrlQuery()
  }

  const hasActiveFilters =
    state.categoryKey !== 'all' ||
    state.brandKey !== 'all' ||
    Boolean(state.query) ||
    state.inStockOnly ||
    state.sortBy !== 'featured'
  if (clearBtn) {
    clearBtn.hidden = !hasActiveFilters
  }

  if (countEl) {
    if (paged.totalItems === 0) {
      countEl.textContent = `0 matching items (${state.allProducts.length} total in catalogue)`
    } else if (paged.totalPages > 1) {
      countEl.textContent = `Showing ${paged.startIndex}–${paged.endIndex} of ${paged.totalItems} matching ${paged.totalItems === 1 ? 'device' : 'devices'}`
    } else {
      countEl.textContent = `Showing ${paged.totalItems} ${paged.totalItems === 1 ? 'device' : 'devices'}`
    }
  }

  gridEl.replaceChildren()
  if (paged.items.length === 0) {
    const emptyState = document.createElement('div')
    emptyState.className = 'catalogue-empty-state'

    const eyebrow = document.createElement('p')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'No Matching Hardware'

    const heading = document.createElement('h3')
    heading.textContent = 'No active items match this filter'

    const copy = document.createElement('p')
    copy.textContent =
      'No devices currently match the selected category, brand, stock filter or search term in our live inventory.'

    const actions = document.createElement('div')
    actions.className = 'orders-state-actions'

    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.className = 'button button-dark'
    resetBtn.textContent = 'Show All Hardware'
    resetBtn.addEventListener('click', resetAllFilters)

    const catLink = document.createElement('a')
    catLink.href = '/categories/'
    catLink.className = 'button button-light'
    catLink.textContent = 'Browse Categories'

    actions.append(resetBtn, catLink)
    emptyState.append(eyebrow, heading, copy, actions)
    gridEl.append(emptyState)
    renderPagination(null)
    return
  }

  const fragment = document.createDocumentFragment()
  paged.items.forEach((product) => {
    const card = buildProductCardElement(product, { apiOrigin: API_ORIGIN, doc: document })
    if (card) fragment.append(card)
  })
  gridEl.append(fragment)
  renderPagination(paged)

  if (scrollToTop && typeof globalThis.window?.scrollTo === 'function') {
    globalThis.window.scrollTo({ top: 0, behavior: 'smooth' })
  }
}

async function fetchCatalogue() {
  state.loadError = ''
  try {
    const response = await fetch(`${API_ORIGIN}/api/products/`, {
      credentials: 'include',
    })
    if (!response.ok) {
      throw new Error(`Storefront returned HTTP ${response.status}`)
    }
    const payload = await response.json()
    state.allProducts = Array.isArray(payload) ? payload : payload.results || []
    state.loaded = true
    renderCatalogue()
  } catch (error) {
    state.loaded = true
    state.loadError = error?.message || 'Could not reach storefront backend.'
    renderCatalogue()
  }
}

function initCataloguePage() {
  const app = document.querySelector('#app')
  if (!app) return

  app.innerHTML = buildShellHtml()
  setupNavbarMenu(document)
  initCartSync()
  void initAuthNavbar(document)

  const searchInput = document.getElementById('catalogueSearchInput')
  const sortSelect = document.getElementById('catalogueSortSelect')
  const stockCheckbox = document.getElementById('catalogueInStockOnly')
  const clearBtn = document.getElementById('catalogueClearFiltersBtn')

  if (searchInput) searchInput.value = state.query
  if (sortSelect) sortSelect.value = state.sortBy
  if (stockCheckbox) stockCheckbox.checked = state.inStockOnly

  searchInput?.addEventListener('input', (event) => {
    state.query = event.target.value
    state.page = 1
    syncUrlQuery()
    renderCatalogue()
  })

  sortSelect?.addEventListener('change', (event) => {
    state.sortBy = event.target.value
    state.page = 1
    syncUrlQuery()
    renderCatalogue()
  })

  stockCheckbox?.addEventListener('change', (event) => {
    state.inStockOnly = Boolean(event.target.checked)
    state.page = 1
    syncUrlQuery()
    renderCatalogue()
  })

  clearBtn?.addEventListener('click', resetAllFilters)

  void fetchCatalogue()
}

if (typeof document !== 'undefined' && document.querySelector('#app')) {
  initCataloguePage()
}
