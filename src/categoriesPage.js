import './style.css'
import { initAuthNavbar } from './auth.js'
import { initCartSync } from './cart.js'
import {
  buildCategoriesDirectory,
  resolveApiOrigin,
} from './catalogueFilters.js'
import { renderIconSvg } from './icons.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'

const API_ORIGIN = resolveApiOrigin()

function buildShellHtml() {
  return `
    ${renderSubpageHeader({ isHome: false, activeSection: 'categories' })}

    <main id="mainContent" class="page-section categories-page-main">
      <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
        <a href="/">Home</a>
        <span aria-hidden="true">/</span>
        <span>Categories</span>
      </nav>

      <header class="catalogue-page-header">
        <div>
          <span class="eyebrow">STORE DEPARTMENTS</span>
          <h1>Categories &amp; <span>Brands</span></h1>
          <p class="catalogue-page-lead">
            Select a hardware vertical, live store category, or manufacturer below to open the filtered ISRA MOBILES product catalogue.
          </p>
        </div>
        <div class="catalogue-page-header-actions">
          <a href="/catalogue/" class="button button-dark">
            Browse Full Catalogue ${renderIconSvg('arrowUpRight', { size: 15 })}
          </a>
        </div>
      </header>

      <div id="categoriesDirectoryStatus" class="catalogue-meta-strip">
        <span class="catalogue-meta-count" id="categoriesStatusLabel">Loading live categories...</span>
      </div>

      <section class="categories-directory-section" aria-labelledby="verticalsDirHeading">
        <div class="categories-directory-head">
          <span class="eyebrow">01 · HARDWARE VERTICALS</span>
          <h2 id="verticalsDirHeading">Shop by Department</h2>
        </div>
        <div class="category-rail" id="verticalsDirectoryGrid"></div>
      </section>

      <section class="categories-directory-section" id="liveCategoriesSection" aria-labelledby="liveCatsHeading" hidden>
        <div class="categories-directory-head">
          <span class="eyebrow">02 · CATALOGUE CATEGORIES</span>
          <h2 id="liveCatsHeading">Active Store Categories</h2>
        </div>
        <div class="categories-card-grid" id="liveCategoriesGrid"></div>
      </section>

      <section class="categories-directory-section" id="liveBrandsSection" aria-labelledby="liveBrandsHeading" hidden>
        <div class="categories-directory-head">
          <span class="eyebrow">03 · MANUFACTURERS</span>
          <h2 id="liveBrandsHeading">Shop by Brand</h2>
        </div>
        <div class="brands-directory-grid" id="liveBrandsGrid"></div>
      </section>

      <section class="categories-repair-callout" aria-label="Device Repair Services">
        <div>
          <span class="eyebrow">NEED A DEVICE REPAIRED?</span>
          <h2>Browse Model-Specific Repair Prices</h2>
          <p>
            Inspect screen, battery, charging, and diagnostic pricing by device brand and model or schedule an in-store repair visit.
          </p>
        </div>
        <a href="/repairs/" class="button button-accent">
          Open Repair Catalogue ${renderIconSvg('arrowUpRight', { size: 15 })}
        </a>
      </section>
    </main>

    ${renderSiteFooter()}
  `
}

function renderVerticalCards(verticals = []) {
  const grid = document.getElementById('verticalsDirectoryGrid')
  if (!grid) return
  grid.replaceChildren()

  verticals.forEach((vertical) => {
    const link = document.createElement('a')
    link.href = vertical.href
    link.className = 'category-tile'

    const countText =
      vertical.count > 0
        ? `${vertical.count} ${vertical.count === 1 ? 'listing' : 'listings'}`
        : 'View catalogue'

    link.innerHTML = `
      <div class="category-tile-top">
        <span class="category-tile-icon-wrap" aria-hidden="true">
          ${renderIconSvg(vertical.icon, { size: 19 })}
        </span>
        <span class="category-tile-num">${vertical.num}</span>
      </div>
      <div class="category-tile-body">
        <div class="category-tile-title"></div>
        <p class="category-tile-desc"></p>
      </div>
      <div class="category-tile-foot">
        <span class="category-tile-count">${countText}</span>
        ${renderIconSvg('arrowUpRight', { size: 14 })}
      </div>
    `
    link.querySelector('.category-tile-title').textContent = vertical.title
    link.querySelector('.category-tile-desc').textContent = vertical.description
    grid.append(link)
  })
}

function renderLiveCategories(categories = []) {
  const section = document.getElementById('liveCategoriesSection')
  const grid = document.getElementById('liveCategoriesGrid')
  if (!section || !grid) return

  if (categories.length === 0) {
    section.hidden = true
    grid.replaceChildren()
    return
  }

  section.hidden = false
  grid.replaceChildren()

  categories.forEach((cat) => {
    const card = document.createElement('a')
    card.href = cat.href
    card.className = 'directory-category-card'

    const title = document.createElement('h3')
    title.textContent = cat.name

    const meta = document.createElement('span')
    meta.className = 'directory-count-mono'
    meta.textContent = `${cat.count} ${cat.count === 1 ? 'product' : 'products'} · ${cat.inStockCount} in stock`

    const desc = document.createElement('p')
    desc.textContent =
      cat.description || `Browse all active ${cat.name} devices and variants in stock.`

    const footer = document.createElement('span')
    footer.className = 'text-link'
    footer.innerHTML = `View ${renderIconSvg('arrowUpRight', { size: 14 })}`

    card.append(title, meta, desc, footer)
    grid.append(card)
  })
}

function renderLiveBrands(brands = []) {
  const section = document.getElementById('liveBrandsSection')
  const grid = document.getElementById('liveBrandsGrid')
  if (!section || !grid) return

  if (brands.length === 0) {
    section.hidden = true
    grid.replaceChildren()
    return
  }

  section.hidden = false
  grid.replaceChildren()

  brands.forEach((brand) => {
    const card = document.createElement('a')
    card.href = brand.href
    card.className = 'directory-brand-card'

    if (brand.logoUrl) {
      const logoWrap = document.createElement('span')
      logoWrap.className = 'directory-brand-logo'
      const img = document.createElement('img')
      img.src = brand.logoUrl
      img.alt = brand.name
      img.loading = 'lazy'
      logoWrap.append(img)
      card.append(logoWrap)
    }

    const body = document.createElement('div')
    body.className = 'directory-brand-meta'

    const title = document.createElement('strong')
    title.textContent = brand.name

    const count = document.createElement('span')
    count.textContent = `${brand.count} ${brand.count === 1 ? 'device' : 'devices'}`

    body.append(title, count)
    card.append(body)

    const arrow = document.createElement('span')
    arrow.className = 'directory-brand-arrow'
    arrow.setAttribute('aria-hidden', 'true')
    arrow.innerHTML = renderIconSvg('arrowUpRight', { size: 14 })
    card.append(arrow)

    grid.append(card)
  })
}

async function loadDirectory() {
  const statusEl = document.getElementById('categoriesStatusLabel')
  renderVerticalCards(buildCategoriesDirectory([], API_ORIGIN).verticals)

  try {
    const res = await fetch(`${API_ORIGIN}/api/products/`, { credentials: 'include' })
    if (!res.ok) {
      throw new Error(`Storefront returned HTTP ${res.status}`)
    }
    const payload = await res.json()
    const products = Array.isArray(payload) ? payload : payload.results || []
    const dir = buildCategoriesDirectory(products, API_ORIGIN)

    renderVerticalCards(dir.verticals)
    renderLiveCategories(dir.categories)
    renderLiveBrands(dir.brands)

    if (statusEl) {
      statusEl.textContent = `${products.length} total active ${products.length === 1 ? 'product' : 'products'} across ${dir.categories.length} ${dir.categories.length === 1 ? 'category' : 'categories'} & ${dir.brands.length} ${dir.brands.length === 1 ? 'brand' : 'brands'}`
    }
  } catch (error) {
    if (statusEl) {
      statusEl.textContent =
        error?.message || 'Unable to fetch live inventory counts; choose a department below.'
    }
  }
}

function initCategoriesPage() {
  const app = document.querySelector('#app')
  if (!app) return

  app.innerHTML = buildShellHtml()
  setupNavbarMenu(document)
  initCartSync()
  void initAuthNavbar(document)
  void loadDirectory()
}

if (typeof document !== 'undefined' && document.querySelector('#app')) {
  initCategoriesPage()
}
