import './style.css'
import heroStudioImage from './assets/hero.png'
import { initAuthNavbar } from './auth.js'
import { initCartSync } from './cart.js'
import {
  STOREFRONT_VERTICALS,
  buildCategoryFilterTabs,
  filterAndSortProducts,
  getCategoryFilterLabel,
  getPrimaryProductImage,
  getProductDisplayPricing,
  resolveApiOrigin,
} from './catalogueFilters.js'
import { renderIconSvg } from './icons.js'
import { loadSharedStoreConfig, renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import { getProductStockSummary } from './productVariants.js'
import { openAccessibleModal } from './toast.js'

const API_ORIGIN = resolveApiOrigin()

const catalogueState = {
  allProducts: [],
  loaded: false,
  loadError: '',
  categoryKey: 'all',
  query: '',
  sortBy: 'featured',
  inStockOnly: false,
}

const EDITORIAL_DIVISIONS = [
  {
    index: '01',
    title: 'New Smartphones',
    description:
      'Factory-sealed devices across verified storage configurations with transparent variant pricing.',
    filterKey: 'smartphones',
    ctaLabel: 'Filter Smartphones',
  },
  {
    index: '02',
    title: 'Refurbished Devices',
    description:
      'Bench-inspected handsets catalogued individually with clear condition and variant SKU tracking.',
    filterKey: 'refurbished',
    ctaLabel: 'View Refurbished',
  },
  {
    index: '03',
    title: 'Accessories & Components',
    description:
      'Genuine adapters, protective accessories, replacement display modules and power components.',
    filterKey: 'accessories',
    ctaLabel: 'Browse Parts',
  },
  {
    index: '04',
    title: 'Computers & Electronics',
    description:
      'Workstation laptops, tablets and desktop electronics ready for pickup or regional delivery.',
    filterKey: 'computing',
    ctaLabel: 'Explore Computing',
  },
]

const REPAIR_CAPABILITIES = [
  {
    num: '01',
    title: 'Display & Touch Assemblies',
    description:
      'Frame alignment, OLED and LCD module replacement, ambient sensor transfer and glass restoration.',
  },
  {
    num: '02',
    title: 'Battery & Power Delivery',
    description:
      'Cell replacement, fast-charging rail diagnostics and thermal inspection under load.',
  },
  {
    num: '03',
    title: 'Charging, Audio & Flex Modules',
    description:
      'USB-C sub-boards, ear-speaker flex harnesses, SIM trays and haptic actuator servicing.',
  },
  {
    num: '04',
    title: 'Board Inspection & Fault Isolation',
    description:
      'Microscopic fault tracing, liquid-ingress cleaning and component-level bench triage.',
  },
]

const OPERATIONAL_STANDARDS = [
  {
    index: '01',
    title: 'Server-Verified Stock & Pricing',
    description:
      'Every product variant carries live available stock. Checkout recalculates totals on the server before reserving inventory.',
  },
  {
    index: '02',
    title: 'Google Sign-In & Email OTP Account',
    description:
      'Sign in quickly with Google Sign-In or Gmail Email OTP to place orders and follow your live order timeline in My Orders.',
  },
  {
    index: '03',
    title: 'Verified Online Payments & Store Pickup',
    description:
      'Orders support online payments via Razorpay Checkout or PhonePe / UPI QR verification, with Store Pickup or serviceable PIN-zone delivery.',
  },
]

function buildShellHtml() {
  const categoryTilesHtml = STOREFRONT_VERTICALS.map(
    (vertical) => `
      <button
        type="button"
        class="category-tile"
        data-vertical-id="${vertical.id}"
        aria-pressed="false"
      >
        <div class="category-tile-top">
          <span class="category-tile-icon-wrap" aria-hidden="true">
            ${renderIconSvg(vertical.icon, { size: 19 })}
          </span>
          <span class="category-tile-num">${vertical.num}</span>
        </div>

        <div class="category-tile-body">
          <div class="category-tile-title">${vertical.title}</div>
          <p class="category-tile-desc">${vertical.description}</p>
        </div>

        <div class="category-tile-foot">
          <span class="category-tile-count" data-vertical-count="${vertical.id}">Browse category</span>
          ${renderIconSvg('arrowUpRight', { size: 14 })}
        </div>
      </button>
    `
  ).join('')

  const pillarsHtml = EDITORIAL_DIVISIONS.map(
    (pillar) => `
      <article class="editorial-pillar-card">
        <div class="editorial-pillar-index">${pillar.index}</div>
        <h3>${pillar.title}</h3>
        <p>${pillar.description}</p>
        <button
          type="button"
          class="pillar-action-btn"
          data-pillar-filter="${pillar.filterKey}"
        >
          <span>${pillar.ctaLabel}</span>
          ${renderIconSvg('arrowUpRight', { size: 15 })}
        </button>
      </article>
    `
  ).join('')

  const repairRowsHtml = REPAIR_CAPABILITIES.map(
    (item) => `
      <div class="repair-bench-row">
        <span class="repair-bench-num">${item.num}</span>
        <div>
          <h3>${item.title}</h3>
          <p>${item.description}</p>
        </div>
      </div>
    `
  ).join('')

  const assuranceHtml = OPERATIONAL_STANDARDS.map(
    (card) => `
      <article class="assurance-card">
        <div class="assurance-index">${card.index}</div>
        <h3>${card.title}</h3>
        <p>${card.description}</p>
      </article>
    `
  ).join('')

  return `
    ${renderSubpageHeader({ isHome: true, activeSection: 'catalogue' })}

    <main id="mainContent">
      <section class="hero-atelier" aria-labelledby="heroHeading">
        <div class="hero-atelier-inner">
          <div class="hero-editorial">
            <div class="hero-ticker-banner" aria-label="ISRA MOBILES highlights">
              <div class="hero-ticker-track">
                <div class="hero-ticker-group">
                  <span>ISRA MOBILES</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>SHOP NOW</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>LIVE OFFERS</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>MOBILE PHONES &amp; ACCESSORIES</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>ISRA MOBILES</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>SHOP NOW</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>LIVE OFFERS</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                  <span>MOBILE PHONES &amp; ACCESSORIES</span>
                  <span class="hero-ticker-sep" aria-hidden="true">|</span>
                </div>
                <div class="hero-ticker-group" aria-hidden="true">
                  <span>ISRA MOBILES</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>SHOP NOW</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>LIVE OFFERS</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>MOBILE PHONES &amp; ACCESSORIES</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>ISRA MOBILES</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>SHOP NOW</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>LIVE OFFERS</span>
                  <span class="hero-ticker-sep">|</span>
                  <span>MOBILE PHONES &amp; ACCESSORIES</span>
                  <span class="hero-ticker-sep">|</span>
                </div>
              </div>
            </div>

            <h1 id="heroHeading">Mobiles &amp; electronics. <span>Sales, parts &amp; repair.</span></h1>

            <p class="hero-lead">
              New and refurbished smartphones, verified hardware accessories, internal components,
              electronics and in-house diagnostics — presented with live variant stock and direct checkout.
            </p>

            <div class="hero-actions">
              <a href="#catalogue" class="button button-dark">
                Explore Catalogue
              </a>
              <a href="/repairs/" class="button button-light">
                Repair Pricing
              </a>
            </div>

            <div class="hero-spec-strip">
              <div class="hero-spec-item">
                <strong>Variant-Level Inventory</strong>
                <span>Real-time store availability checked per configuration.</span>
              </div>
              <div class="hero-spec-item">
                <strong>Pickup or Delivery</strong>
                <span>Choose courier fulfilment or in-store collection at checkout.</span>
              </div>
              <div class="hero-spec-item">
                <strong>Service Bench Access</strong>
                <span>Display, power and board diagnostics alongside retail hardware.</span>
              </div>
            </div>
          </div>

          <div class="hero-showcase" id="heroShowcaseCard" aria-roledescription="carousel" aria-label="Featured hardware showcase">
            <div class="hero-showcase-media">
              <span class="hero-showcase-plate" id="heroShowcasePlate">Studio Hardware</span>
              <span class="hero-showcase-counter" id="heroShowcaseCounter" hidden>01 / 01</span>
              <a href="#catalogue" class="hero-showcase-media-link" id="heroShowcaseMediaLink" aria-label="Inspect featured product">
                <img
                  id="heroShowcaseImage"
                  src="${heroStudioImage}"
                  alt="ISRA MOBILES flagship smartphone studio hardware"
                  loading="eager"
                />
              </a>
              <div class="hero-showcase-segments" id="heroShowcaseSegments" aria-label="Featured products selector" hidden></div>
            </div>
            <div class="hero-showcase-caption" id="heroShowcaseCaption">
              <div>
                <strong id="heroShowcaseTitle">Precision Retail Hardware</strong>
                <span id="heroShowcaseMeta">Inspect live catalogue variants & specifications</span>
              </div>
              <a href="#catalogue" class="hero-showcase-price text-link" id="heroShowcaseLink">
                View Stock ${renderIconSvg('arrowUpRight', { size: 14 })}
              </a>
            </div>
          </div>
        </div>
      </section>

      <section id="categories" class="category-index-section" aria-labelledby="categoriesHeading">
        <div class="category-index-container section" style="padding-bottom: 52px; padding-top: 52px;">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Browse By Department</p>
              <h2 id="categoriesHeading">Shop by <span>Category.</span></h2>
            </div>
            <p class="section-heading-copy">
              Choose a category below to filter our live catalogue directly or explore repair components.
            </p>
          </div>

          <div class="category-rail" id="categoryRail">
            ${categoryTilesHtml}
          </div>
        </div>
      </section>

      <section id="catalogue" class="section" aria-labelledby="catalogueHeading">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Live Store Inventory</p>
            <h2 id="catalogueHeading">Hardware <span>Catalogue</span></h2>
          </div>
          <p class="section-heading-copy tabular-nums" id="catalogueCountLabel">
            Loading live hardware catalogue…
          </p>
        </div>

        <div class="catalogue-controls" role="region" aria-label="Catalogue filters and sorting">
          <div class="catalogue-filter-pills" id="catalogueFilterTabs"></div>

          <div class="catalogue-right-controls">
            <input
              type="search"
              id="catalogueSearchInput"
              class="catalogue-search-input"
              placeholder="Filter by device, brand or SKU…"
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

        <div id="productGrid" class="product-grid" aria-live="polite">
          <div class="catalogue-empty-state">
            <p class="eyebrow">Fetching Storefront API</p>
            <h3>Loading available devices…</h3>
            <p>Connecting to live ISRA MOBILES inventory.</p>
          </div>
        </div>
      </section>

      <section id="divisions" class="section reveal-on-scroll" aria-labelledby="divisionsHeading">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Retail Architecture</p>
            <h2 id="divisionsHeading">Four Product <span>Disciplines.</span></h2>
          </div>
          <p class="section-heading-copy">
            Curated electronics structured cleanly by device lifecycle, component specification and use case.
          </p>
        </div>

        <div class="editorial-pillars">
          ${pillarsHtml}
        </div>
      </section>

      <section id="repair-studio" class="repair-studio reveal-on-scroll" aria-labelledby="repairHeading">
        <div class="repair-studio-inner">
          <div>
            <p class="eyebrow">Bench Workshop</p>
            <h2 id="repairHeading">Precision Mobile & Electronics Repair.</h2>
            <p class="repair-studio-lead">
              Dedicated diagnostic bench servicing displays, power delivery cells, charging modules
              and component-level faults alongside our retail store.
            </p>
            <div class="repair-studio-actions">
              <a href="/repairs/" class="button button-accent">
                Explore Repair Prices
              </a>
              <button type="button" class="button button-light" id="openRepairModalBtn" style="background: transparent; color: #F5F3EE; border-color: #3B423E;">
                Walk-In Bench Info
              </button>
            </div>
          </div>

          <div class="repair-bench-list">
            ${repairRowsHtml}
          </div>
        </div>
      </section>

      <section id="trust" class="section reveal-on-scroll" aria-labelledby="trustHeading">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Customer Standards</p>
            <h2 id="trustHeading">Built for <span>Transparency.</span></h2>
          </div>
          <p class="section-heading-copy">
            Real inventory reservations, server-calculated order totals and verified payment handling.
          </p>
        </div>

        <div class="assurances-grid">
          ${assuranceHtml}
        </div>
      </section>
    </main>

    ${renderSiteFooter()}
  `
}

let heroShowcaseTimerId = null
let heroShowcaseSwitchTimeoutId = null

function updateHeroShowcaseFromProducts(products) {
  if (heroShowcaseTimerId) {
    clearInterval(heroShowcaseTimerId)
    heroShowcaseTimerId = null
  }
  if (heroShowcaseSwitchTimeoutId) {
    clearTimeout(heroShowcaseSwitchTimeoutId)
    heroShowcaseSwitchTimeoutId = null
  }

  if (!Array.isArray(products) || products.length === 0) {
    return
  }

  // Show all listed products in rotation, prioritizing in-stock items first cleanly
  const slides = [...products].sort((a, b) => {
    const aInStock = getProductStockSummary(a).inStock ? 1 : 0
    const bInStock = getProductStockSummary(b).inStock ? 1 : 0
    if (bInStock !== aInStock) {
      return bInStock - aInStock
    }
    const aHasImg = getPrimaryProductImage(a, API_ORIGIN) ? 1 : 0
    const bHasImg = getPrimaryProductImage(b, API_ORIGIN) ? 1 : 0
    return bHasImg - aHasImg
  })

  const cardEl = document.getElementById('heroShowcaseCard')
  const imageEl = document.getElementById('heroShowcaseImage')
  const mediaLinkEl = document.getElementById('heroShowcaseMediaLink')
  const plateEl = document.getElementById('heroShowcasePlate')
  const counterEl = document.getElementById('heroShowcaseCounter')
  const segmentsEl = document.getElementById('heroShowcaseSegments')
  const captionEl = document.getElementById('heroShowcaseCaption')
  const titleEl = document.getElementById('heroShowcaseTitle')
  const metaEl = document.getElementById('heroShowcaseMeta')
  const linkEl = document.getElementById('heroShowcaseLink')

  let activeIndex = 0

  const applySlideContent = (product) => {
    const primaryImage = getPrimaryProductImage(product, API_ORIGIN)
    const pricing = getProductDisplayPricing(product)
    const stockSummary = getProductStockSummary(product)
    const productHref = product.slug
      ? `/products/${encodeURIComponent(product.slug)}/`
      : '#catalogue'

    if (imageEl) {
      imageEl.src = primaryImage?.url || heroStudioImage
      imageEl.alt = primaryImage?.alt || product.name || 'ISRA MOBILES device'
    }

    if (mediaLinkEl) {
      mediaLinkEl.href = productHref
      mediaLinkEl.setAttribute('aria-label', `Inspect ${product.name || 'hardware'}`)
    }

    if (plateEl) {
      plateEl.textContent = stockSummary.inStock
        ? 'Featured In Stock'
        : 'Catalogue Highlight'
    }

    if (counterEl) {
      counterEl.hidden = slides.length <= 1
      counterEl.textContent = `${String(activeIndex + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`
    }

    if (titleEl) {
      titleEl.textContent = product.name || 'Featured Hardware'
    }

    if (metaEl) {
      const parts = [product.brand?.name, product.category?.name].filter(Boolean)
      metaEl.textContent = parts.length > 0 ? parts.join(' · ') : stockSummary.label
    }

    if (linkEl) {
      linkEl.href = productHref
      linkEl.innerHTML = `${pricing.hasPrice ? pricing.formattedPrice : 'Inspect'} ${renderIconSvg('arrowUpRight', { size: 14 })}`
    }

    if (segmentsEl) {
      segmentsEl.querySelectorAll('.hero-showcase-segment').forEach((btn, idx) => {
        const current = idx === activeIndex
        btn.classList.toggle('is-active', current)
        btn.setAttribute('aria-pressed', String(current))
      })
    }
  }

  const showSlide = (nextIndex, animate = true) => {
    activeIndex = ((nextIndex % slides.length) + slides.length) % slides.length
    const product = slides[activeIndex]

    if (!animate) {
      applySlideContent(product)
      return
    }

    if (heroShowcaseSwitchTimeoutId) {
      clearTimeout(heroShowcaseSwitchTimeoutId)
    }

    imageEl?.classList.add('is-switching')
    captionEl?.classList.add('is-switching')

    heroShowcaseSwitchTimeoutId = setTimeout(() => {
      applySlideContent(product)
      imageEl?.classList.remove('is-switching')
      captionEl?.classList.remove('is-switching')
    }, 150)
  }

  const startAutoRotate = () => {
    if (heroShowcaseTimerId) {
      clearInterval(heroShowcaseTimerId)
    }
    if (slides.length <= 1) {
      return
    }
    heroShowcaseTimerId = setInterval(() => {
      const paused = cardEl?.dataset.paused === 'true'
      if (!paused && typeof document !== 'undefined' && !document.hidden) {
        showSlide(activeIndex + 1, true)
      }
    }, 2800)
  }

  if (segmentsEl) {
    segmentsEl.replaceChildren()
    segmentsEl.hidden = slides.length <= 1
    if (slides.length > 1) {
      slides.forEach((product, idx) => {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = `hero-showcase-segment${idx === 0 ? ' is-active' : ''}`
        btn.setAttribute('aria-label', `Show ${product.name || `product ${idx + 1}`}`)
        btn.setAttribute('aria-pressed', String(idx === 0))
        btn.addEventListener('click', () => {
          showSlide(idx, idx !== activeIndex)
          startAutoRotate()
        })
        segmentsEl.appendChild(btn)
      })
    }
  }

  if (cardEl && !cardEl.dataset.rotationBound) {
    cardEl.dataset.rotationBound = 'true'
    cardEl.dataset.paused = 'false'
    cardEl.addEventListener('mouseenter', () => {
      cardEl.dataset.paused = 'true'
    })
    cardEl.addEventListener('mouseleave', () => {
      cardEl.dataset.paused = 'false'
    })
    cardEl.addEventListener('focusin', () => {
      cardEl.dataset.paused = 'true'
    })
    cardEl.addEventListener('focusout', () => {
      cardEl.dataset.paused = 'false'
    })
  }

  showSlide(0, false)
  startAutoRotate()
}

function buildProductCardElement(product) {
  const card = document.createElement('article')
  card.className = 'product-card'
  card.tabIndex = 0
  card.setAttribute('role', 'link')
  card.setAttribute('aria-label', `${product.name || 'Product'} details`)

  const navigateToProduct = () => {
    window.location.href = `/products/${encodeURIComponent(product.slug)}/`
  }

  card.addEventListener('click', navigateToProduct)
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      navigateToProduct()
    }
  })

  const imageWrap = document.createElement('div')
  imageWrap.className = 'product-image'

  const primaryImage = getPrimaryProductImage(product, API_ORIGIN)
  if (primaryImage?.url) {
    const img = document.createElement('img')
    img.src = primaryImage.url
    img.alt = primaryImage.alt || product.name
    img.loading = 'lazy'
    img.addEventListener('error', () => {
      img.remove()
      imageWrap.innerHTML = `
        <div class="product-image-fallback">
          ${renderIconSvg('smartphone', { size: 28 })}
          <span>Image unavailable</span>
        </div>
      `
    })
    imageWrap.appendChild(img)
  } else {
    imageWrap.innerHTML = `
      <div class="product-image-fallback">
        ${renderIconSvg('smartphone', { size: 28 })}
        <span>No product image</span>
      </div>
    `
  }

  const info = document.createElement('div')
  info.className = 'product-info'

  const metaRow = document.createElement('div')
  metaRow.className = 'product-card-meta'

  const categorySpan = document.createElement('span')
  categorySpan.className = 'product-category'
  categorySpan.textContent = [product.brand?.name, product.category?.name].filter(Boolean).join(' · ') || 'Hardware'

  const stockSummary = getProductStockSummary(product)
  const stockBadge = document.createElement('span')
  stockBadge.className = `product-stock-badge is-${stockSummary.stockStatus}`
  stockBadge.textContent = stockSummary.label

  metaRow.appendChild(categorySpan)
  metaRow.appendChild(stockBadge)

  const titleEl = document.createElement('h3')
  titleEl.textContent = product.name || 'Unnamed device'

  const descEl = document.createElement('p')
  descEl.className = 'product-card-desc'
  descEl.textContent = product.description || 'View configurations, pricing and live stock details.'

  const footer = document.createElement('div')
  footer.className = 'product-card-footer'

  const pricingBox = document.createElement('div')
  pricingBox.className = 'product-card-pricing'

  const pricing = getProductDisplayPricing(product)
  const priceEl = document.createElement('span')
  priceEl.className = 'price'
  priceEl.textContent = pricing.formattedPrice
  pricingBox.appendChild(priceEl)

  if (pricing.showCompareAtPrice && pricing.formattedCompareAtPrice) {
    const compareEl = document.createElement('span')
    compareEl.className = 'compare-price-inline'
    compareEl.textContent = pricing.formattedCompareAtPrice
    pricingBox.appendChild(compareEl)
  }

  const ctaCue = document.createElement('span')
  ctaCue.className = 'text-link'
  ctaCue.innerHTML = `Inspect ${renderIconSvg('arrowUpRight', { size: 14 })}`

  footer.appendChild(pricingBox)
  footer.appendChild(ctaCue)

  info.appendChild(metaRow)
  info.appendChild(titleEl)
  info.appendChild(descEl)
  info.appendChild(footer)

  card.appendChild(imageWrap)
  card.appendChild(info)

  return card
}

function syncCategoryControlsUI() {
  const categoryTiles = document.querySelectorAll('.category-tile[data-vertical-id]')
  categoryTiles.forEach((tile) => {
    const isActive = tile.dataset.verticalId === catalogueState.categoryKey
    tile.classList.toggle('is-active', isActive)
    tile.setAttribute('aria-pressed', isActive ? 'true' : 'false')
  })

  const tabsContainer = document.getElementById('catalogueFilterTabs')
  if (!tabsContainer) {
    return
  }

  const tabs = buildCategoryFilterTabs(catalogueState.allProducts)
  const isVerticalSelected =
    catalogueState.categoryKey !== 'all' &&
    !tabs.some((tab) => tab.key === catalogueState.categoryKey)

  if (isVerticalSelected) {
    tabs.splice(1, 0, {
      key: catalogueState.categoryKey,
      label: getCategoryFilterLabel(catalogueState.categoryKey, tabs),
      count: null,
    })
  }

  tabsContainer.innerHTML = ''
  tabs.forEach((tab) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = `filter-tab${catalogueState.categoryKey === tab.key ? ' is-active' : ''}`
    button.dataset.filterKey = tab.key
    button.textContent =
      typeof tab.count === 'number' ? `${tab.label} (${tab.count})` : tab.label

    button.addEventListener('click', () => {
      catalogueState.categoryKey = tab.key
      syncCategoryControlsUI()
      renderCatalogueGrid()
    })

    tabsContainer.appendChild(button)
  })
}

function renderCatalogueGrid() {
  const gridEl = document.getElementById('productGrid')
  const countEl = document.getElementById('catalogueCountLabel')
  if (!gridEl) {
    return
  }

  if (catalogueState.loadError) {
    if (countEl) {
      countEl.textContent = 'Storefront connection interrupted'
    }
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
    if (errTextEl) {
      errTextEl.textContent = catalogueState.loadError
    }
    document.getElementById('retryCatalogueLoadBtn')?.addEventListener('click', () => {
      void fetchCatalogueProducts()
    })
    return
  }

  if (!catalogueState.loaded) {
    return
  }

  const visibleProducts = filterAndSortProducts(catalogueState.allProducts, {
    categoryKey: catalogueState.categoryKey,
    query: catalogueState.query,
    sortBy: catalogueState.sortBy,
    inStockOnly: catalogueState.inStockOnly,
  })

  const totalCount = catalogueState.allProducts.length
  if (countEl) {
    const activeFilterLabel = getCategoryFilterLabel(
      catalogueState.categoryKey,
      buildCategoryFilterTabs(catalogueState.allProducts)
    )
    countEl.textContent =
      catalogueState.categoryKey === 'all' && !catalogueState.query && !catalogueState.inStockOnly
        ? `${totalCount} ${totalCount === 1 ? 'device' : 'devices'} in store catalogue`
        : `Showing ${visibleProducts.length} of ${totalCount} (${activeFilterLabel})`
  }

  gridEl.innerHTML = ''

  if (visibleProducts.length === 0) {
    const emptyState = document.createElement('div')
    emptyState.className = 'catalogue-empty-state'

    const eyebrow = document.createElement('p')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'No Matching Hardware'

    const heading = document.createElement('h3')
    heading.textContent = 'No active items match this filter'

    const copy = document.createElement('p')
    copy.textContent =
      'No devices currently match the selected vertical, stock filter or search term in our live inventory.'

    const actions = document.createElement('div')
    actions.className = 'orders-state-actions'

    const resetBtn = document.createElement('button')
    resetBtn.type = 'button'
    resetBtn.className = 'button button-dark'
    resetBtn.textContent = 'Show All Hardware'
    resetBtn.addEventListener('click', () => {
      resetCatalogueFilters()
    })

    const repairLink = document.createElement('a')
    repairLink.href = '#repair-studio'
    repairLink.className = 'button button-light'
    repairLink.textContent = 'Repair Studio'

    actions.appendChild(resetBtn)
    actions.appendChild(repairLink)

    emptyState.appendChild(eyebrow)
    emptyState.appendChild(heading)
    emptyState.appendChild(copy)
    emptyState.appendChild(actions)
    gridEl.appendChild(emptyState)
    return
  }

  const fragment = document.createDocumentFragment()
  visibleProducts.forEach((product) => {
    fragment.appendChild(buildProductCardElement(product))
  })
  gridEl.appendChild(fragment)
}

function resetCatalogueFilters() {
  catalogueState.categoryKey = 'all'
  catalogueState.query = ''
  catalogueState.inStockOnly = false

  const searchInput = document.getElementById('catalogueSearchInput')
  if (searchInput) {
    searchInput.value = ''
  }

  const stockCheckbox = document.getElementById('catalogueInStockOnly')
  if (stockCheckbox) {
    stockCheckbox.checked = false
  }

  syncCategoryControlsUI()
  renderCatalogueGrid()
}

function selectVerticalAndScroll(verticalId) {
  const alreadySelected = catalogueState.categoryKey === verticalId
  catalogueState.categoryKey = alreadySelected ? 'all' : verticalId
  syncCategoryControlsUI()
  renderCatalogueGrid()

  const catalogueSection = document.getElementById('catalogue')
  if (catalogueSection) {
    catalogueSection.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

async function fetchCatalogueProducts() {
  catalogueState.loadError = ''

  try {
    const response = await fetch(`${API_ORIGIN}/api/products/`, {
      credentials: 'include',
    })

    if (!response.ok) {
      throw new Error(`Storefront returned HTTP ${response.status}`)
    }

    const payload = await response.json()
    const products = Array.isArray(payload) ? payload : payload.results || []

    catalogueState.allProducts = products
    catalogueState.loaded = true

    STOREFRONT_VERTICALS.forEach((vertical) => {
      const countEl = document.querySelector(`[data-vertical-count="${vertical.id}"]`)
      if (!countEl) return
      const matchingCount = filterAndSortProducts(products, {
        categoryKey: vertical.id,
      }).length
      countEl.textContent =
        matchingCount > 0
          ? `${matchingCount} ${matchingCount === 1 ? 'listing' : 'listings'}`
          : 'Browse category'
    })

    updateHeroShowcaseFromProducts(products)
    syncCategoryControlsUI()
    renderCatalogueGrid()
  } catch (error) {
    catalogueState.loaded = true
    catalogueState.loadError = error?.message || 'Could not reach storefront backend.'
    renderCatalogueGrid()
  }
}

async function openRepairInquiryModal(triggerEl) {
  const config = await loadSharedStoreConfig()
  const pickupAddress = config?.store_pickup_location || ''

  const body = document.createElement('div')
  body.style.display = 'grid'
  body.style.gap = '16px'

  const intro = document.createElement('p')
  intro.style.color = 'var(--secondary)'
  intro.style.fontSize = '14px'
  intro.style.lineHeight = '1.65'
  intro.textContent =
    'Online repair booking is not active on this portal yet. Bring your device directly to the ISRA MOBILES service counter or prepare a fault note before visiting.'

  const storeCard = document.createElement('div')
  storeCard.className = 'pickup-info-card'
  storeCard.innerHTML = `
    <p class="eyebrow" style="margin-bottom: 6px;">Store Service Counter</p>
    <p style="font-size: 14px; font-weight: 600;">${
      pickupAddress ? pickupAddress : 'Store pickup location available during verified pickup confirmation.'
    }</p>
  `

  const checklist = document.createElement('div')
  checklist.className = 'confirmation-detail-box'
  checklist.innerHTML = `
    <h3>Walk-in Diagnostic Preparation</h3>
    <p>Back up personal data prior to hardware diagnostics.</p>
    <p>Specify device model, symptom history and any prior liquid or drop exposure.</p>
  `

  const actions = document.createElement('div')
  actions.className = 'orders-state-actions'
  actions.style.marginTop = '4px'

  const browseBtn = document.createElement('a')
  browseBtn.href = '#catalogue'
  browseBtn.className = 'button button-dark'
  browseBtn.textContent = 'View Hardware Catalogue'

  const closeBtn = document.createElement('button')
  closeBtn.type = 'button'
  closeBtn.className = 'button button-light'
  closeBtn.textContent = 'Close'

  actions.appendChild(browseBtn)
  actions.appendChild(closeBtn)

  body.appendChild(intro)
  body.appendChild(storeCard)
  body.appendChild(checklist)
  body.appendChild(actions)

  const modal = openAccessibleModal({
    eyebrow: 'ISRA MOBILES // Bench Support',
    title: 'Workshop Assessment & Walk-In Bench',
    bodyEl: body,
    triggerEl,
  })

  browseBtn.addEventListener('click', () => {
    modal.close()
  })
  closeBtn.addEventListener('click', () => {
    modal.close()
  })
}

function setupScrollReveal() {
  const targets = document.querySelectorAll('.reveal-on-scroll')
  if (targets.length === 0) {
    return
  }

  if (typeof IntersectionObserver === 'undefined') {
    targets.forEach((el) => el.classList.add('is-revealed'))
    return
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-revealed')
          observer.unobserve(entry.target)
        }
      })
    },
    { threshold: 0.12 }
  )

  targets.forEach((el) => observer.observe(el))
}

function initHomepage() {
  const app = document.querySelector('#app')
  if (!app) {
    return
  }

  app.innerHTML = buildShellHtml()

  setupNavbarMenu(document)
  initCartSync()
  void initAuthNavbar(document)
  setupScrollReveal()

  document.querySelectorAll('.category-tile[data-vertical-id]').forEach((tile) => {
    tile.addEventListener('click', () => {
      selectVerticalAndScroll(tile.dataset.verticalId)
    })
  })

  document.querySelectorAll('[data-pillar-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectVerticalAndScroll(btn.dataset.pillarFilter)
    })
  })

  const searchInput = document.getElementById('catalogueSearchInput')
  searchInput?.addEventListener('input', (event) => {
    catalogueState.query = event.target.value
    renderCatalogueGrid()
  })

  const sortSelect = document.getElementById('catalogueSortSelect')
  sortSelect?.addEventListener('change', (event) => {
    catalogueState.sortBy = event.target.value
    renderCatalogueGrid()
  })

  const stockCheckbox = document.getElementById('catalogueInStockOnly')
  stockCheckbox?.addEventListener('change', (event) => {
    catalogueState.inStockOnly = Boolean(event.target.checked)
    renderCatalogueGrid()
  })

  const repairBtn = document.getElementById('openRepairModalBtn')
  repairBtn?.addEventListener('click', () => {
    void openRepairInquiryModal(repairBtn)
  })

  void fetchCatalogueProducts()
}

initHomepage()
