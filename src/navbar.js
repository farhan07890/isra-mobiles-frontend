import { renderIconSvg } from './icons.js'
import { DEFAULT_STORE_PICKUP_MAP_URL } from './businessInfo.js'
import { resolveApiOrigin, resolveMediaUrl } from './catalogueFilters.js'
import { formatPrice, getActiveVariants, getVariantStockInfo } from './productVariants.js'
import { initFloatingWhatsAppButton } from './whatsapp.js'

const API_ORIGIN = resolveApiOrigin()

let cachedSearchProducts = null
let cachedStoreConfig = null

async function loadProductsForSearch() {
  if (cachedSearchProducts) return cachedSearchProducts
  try {
    const res = await fetch(`${API_ORIGIN}/api/products/`)
    if (!res.ok) return []
    const data = await res.json()
    cachedSearchProducts = Array.isArray(data) ? data : []
    return cachedSearchProducts
  } catch {
    return []
  }
}

export async function loadSharedStoreConfig() {
  if (cachedStoreConfig) return cachedStoreConfig
  try {
    const res = await fetch(`${API_ORIGIN}/api/orders/config/`, {
      credentials: 'include',
    })
    if (!res.ok) return null
    cachedStoreConfig = await res.json()
    return cachedStoreConfig
  } catch {
    return null
  }
}

/**
 * Render consistent Announcement Bar + Header Navigation across every page.
 */
export function renderSubpageHeader({ isHome = false, activeSection = '' } = {}) {
  const studioHref = isHome ? '#repair-studio' : '/#repair-studio'
  const isHomeCurrent = isHome || activeSection === 'home'

  return `
    <div class="announcement">
      <span>ISRA MOBILES · Refurbished &amp; New Electronics · Precision Repair Desk</span>
    </div>

    <header class="navbar" id="siteHeader">
      <div class="navbar-inner">
        <div class="navbar-left">
          <button
            class="menu-toggle"
            id="menuToggle"
            type="button"
            aria-label="Open menu"
            aria-expanded="false"
            aria-controls="navLinks"
          >
            ${renderIconSvg('menu', { size: 20 })}
          </button>

          <a href="/" class="logo" title="ISRA MOBILES Home">
            <img
              src="/brand-logo-navbar.png"
              alt="ISRA MOBILES"
              class="brand-logo-img navbar-brand-img"
              width="615"
              height="281"
              decoding="async"
            />
          </a>
        </div>

        <nav class="nav-links" id="navLinks" aria-label="Primary navigation">
          <div class="nav-drawer-header">
            <span class="eyebrow">NAVIGATION</span>
            <button type="button" class="isra-icon-button nav-drawer-close" id="navDrawerClose" aria-label="Close navigation">
              ${renderIconSvg('close', { size: 18 })}
            </button>
          </div>
          <a href="/" class="${isHomeCurrent ? 'is-current' : ''}"${isHomeCurrent ? ' aria-current="page"' : ''}>Home</a>
          <a href="/catalogue/" class="${!isHome && activeSection === 'catalogue' ? 'is-current' : ''}"${!isHome && activeSection === 'catalogue' ? ' aria-current="page"' : ''}>Catalogue</a>
          <a href="/categories/" class="${!isHome && activeSection === 'categories' ? 'is-current' : ''}"${!isHome && activeSection === 'categories' ? ' aria-current="page"' : ''}>Categories</a>
          <a href="/repairs/" class="${activeSection === 'repairs' ? 'is-current' : ''}"${activeSection === 'repairs' ? ' aria-current="page"' : ''}>Repairs</a>
          <a href="${studioHref}">Studio</a>
        </nav>

        <div class="nav-actions">
          <button
            class="search-button"
            id="headerSearchButton"
            type="button"
            aria-label="Search products"
            aria-expanded="false"
            aria-controls="headerSearchPanel"
          >
            ${renderIconSvg('search', { size: 18 })}
            <span class="nav-action-label">Search</span>
          </button>

          <a href="/login/" class="auth-nav-link">Login</a>

          <a href="/cart/" class="cart-link" aria-label="Shopping bag with 0 items">
            ${renderIconSvg('bag', { size: 18 })}
            <span class="nav-action-label">Bag</span>
            <span class="cart-count">0</span>
          </a>
        </div>
      </div>

      <div class="header-search-panel" id="headerSearchPanel" hidden>
        <div class="header-search-inner">
          <div class="header-search-input-wrap">
            ${renderIconSvg('search', { size: 18, className: 'header-search-icon' })}
            <input
              id="headerSearchInput"
              type="search"
              autocomplete="off"
              placeholder="Search smartphones, laptops, refurbished models, or SKU..."
              aria-label="Search ISRA MOBILES catalogue"
            />
            <button
              type="button"
              id="headerSearchClose"
              class="isra-icon-button"
              aria-label="Close search"
            >
              ${renderIconSvg('close', { size: 18 })}
            </button>
          </div>
          <div class="header-search-results" id="headerSearchResults" aria-live="polite"></div>
        </div>
      </div>
    </header>
  `
}

/**
 * Shared Account portal section tabs for Profile, Orders and Notifications.
 */
export function renderAccountSectionNav(activeTab = 'account') {
  const tabs = [
    { id: 'account', label: 'Profile & Email', href: '/account/' },
    { id: 'orders', label: 'My Orders', href: '/my-orders/' },
    { id: 'repairs', label: 'Repair Appointments', href: '/my-repair-appointments/' },
    { id: 'notifications', label: 'Notifications', href: '/notifications/' },
  ]

  return `
    <nav class="account-section-nav" aria-label="Account sections">
      ${tabs
        .map(
          (tab) =>
            `<a href="${tab.href}" class="account-section-link${activeTab === tab.id ? ' is-current' : ''}"${activeTab === tab.id ? ' aria-current="page"' : ''}>${tab.label}</a>`
        )
        .join('')}
    </nav>
  `
}

/**
 * Shared architectural 4-column footer present cleanly on every page.
 */
export function renderSiteFooter() {
  const year = new Date().getFullYear()
  return `
    <footer class="site-footer" id="siteFooter">
      <div class="site-footer-inner">
        <div class="footer-brand-col">
          <a href="/" class="logo footer-logo" title="ISRA MOBILES Home">
            <img
              src="/brand-logo-footer.png"
              alt="ISRA MOBILES — Precision Devices &amp; Repair Studio"
              class="brand-logo-img footer-brand-img"
              width="411"
              height="150"
              loading="lazy"
              decoding="async"
            />
          </a>
          <p class="footer-tagline">
            Smartphones, inspected refurbished devices, computing essentials, components, and precision repair services.
          </p>
        </div>

        <div class="footer-col">
          <span class="footer-col-title">Storefront</span>
          <a href="/catalogue/">Hardware Catalogue</a>
          <a href="/categories/">Categories &amp; Brands</a>
          <a href="/#divisions">Product Disciplines</a>
          <a href="/repairs/">Repair Catalogue &amp; Pricing</a>
        </div>

        <div class="footer-col">
          <span class="footer-col-title">Customer Services</span>
          <a href="/cart/">Shopping Bag</a>
          <a href="/checkout/">Online Checkout</a>
          <a href="/my-orders/">My Orders &amp; Tracking</a>
          <a href="/my-repair-appointments/">Repair Appointments</a>
          <a href="/notifications/">Notifications</a>
          <a href="/account/">My Account</a>
        </div>

        <div class="footer-col">
          <span class="footer-col-title">Information &amp; Policies</span>
          <a href="/about/">About Us</a>
          <a href="/contact/">Contact Us</a>
          <a href="/pricing/">Pricing Details</a>
          <a href="/terms/">Terms &amp; Conditions</a>
          <a href="/privacy/">Privacy Policy</a>
          <a href="/refund-policy/">Refund &amp; Cancellation Policy</a>
          <a href="/shipping-policy/">Shipping &amp; Delivery Policy</a>
        </div>

        <div class="footer-col">
          <span class="footer-col-title">Store &amp; Pickup</span>
          <p class="footer-store-location" id="footerStoreLocation">
            Store pickup location appears here once configured.
          </p>
          <a href="/login/">Customer Sign In</a>
          <a href="/#repair-studio">Walk-In Bench Overview</a>
        </div>
      </div>

      <div class="site-footer-bottom">
        <span>© ${year} ISRA MOBILES. All rights reserved.</span>
        <span class="footer-mono">HARDWARE · BENCH DIAGNOSTICS · ORDER PORTAL</span>
      </div>
    </footer>
  `
}

/**
 * Hydrate mobile navigation drawer, global product search drawer, and footer location cleanly.
 */
export function setupNavbarMenu(root = globalThis.document) {
  if (!root || typeof root.querySelector !== 'function') {
    return
  }

  const menuToggle = root.querySelector('#menuToggle')
  const navLinks = root.querySelector('#navLinks')
  const navClose = root.querySelector('#navDrawerClose')

  const closeMenu = () => {
    if (!navLinks || !menuToggle) return
    navLinks.classList.remove('active')
    menuToggle.setAttribute('aria-expanded', 'false')
  }

  if (menuToggle && navLinks) {
    menuToggle.addEventListener('click', (evt) => {
      evt.stopPropagation()
      const isOpen = navLinks.classList.toggle('active')
      menuToggle.setAttribute('aria-expanded', String(isOpen))
    })

    if (navClose) {
      navClose.addEventListener('click', closeMenu)
    }

    navLinks.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', closeMenu)
    })

    if (
      typeof globalThis.window !== 'undefined' &&
      typeof globalThis.window.matchMedia === 'function'
    ) {
      const desktopMq = globalThis.window.matchMedia('(min-width: 961px)')
      const syncDesktopNav = (evt) => {
        if (evt.matches) {
          closeMenu()
        }
      }
      if (typeof desktopMq.addEventListener === 'function') {
        desktopMq.addEventListener('change', syncDesktopNav)
      }
    }
  }

  // Interactive Header Search Drawer
  const searchBtn = root.querySelector('#headerSearchButton')
  const searchPanel = root.querySelector('#headerSearchPanel')
  const searchInput = root.querySelector('#headerSearchInput')
  const searchClose = root.querySelector('#headerSearchClose')
  const searchResults = root.querySelector('#headerSearchResults')

  if (searchBtn && searchPanel && searchInput && searchResults) {
    const renderSearchMatches = async (query) => {
      const cleaned = query.trim().toLowerCase()
      searchResults.replaceChildren()

      if (!cleaned) {
        const hint = root.createElement('p')
        hint.className = 'search-empty-hint'
        hint.textContent = 'Type a device name, brand, category, or SKU to search.'
        searchResults.append(hint)
        return
      }

      const loading = root.createElement('p')
      loading.className = 'search-empty-hint'
      loading.textContent = 'Searching catalogue...'
      searchResults.append(loading)

      const products = await loadProductsForSearch()
      searchResults.replaceChildren()

      const matches = products.filter((p) => {
        const haystack = [
          p.name,
          p.description,
          p.category?.name,
          p.brand?.name,
          ...(Array.isArray(p.variants) ? p.variants.map((v) => v.sku) : []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(cleaned)
      })

      if (matches.length === 0) {
        const none = root.createElement('p')
        none.className = 'search-empty-hint'
        none.textContent = `No products matching "${query.trim()}".`
        searchResults.append(none)
        return
      }

      const list = root.createElement('div')
      list.className = 'search-results-grid'

      matches.slice(0, 6).forEach((product) => {
        const link = root.createElement('a')
        link.href = `/products/${encodeURIComponent(product.slug)}/`
        link.className = 'search-result-item'

        const imgWrap = root.createElement('div')
        imgWrap.className = 'search-result-thumb'
        const imgObj =
          product.images?.find((img) => img.is_primary) || product.images?.[0]
        if (imgObj?.image) {
          const img = root.createElement('img')
          img.src = resolveMediaUrl(imgObj.image, API_ORIGIN)
          img.alt = product.name
          imgWrap.append(img)
        } else {
          imgWrap.innerHTML = renderIconSvg('smartphone', { size: 20 })
        }

        const meta = root.createElement('div')
        meta.className = 'search-result-info'
        const title = root.createElement('strong')
        title.textContent = product.name

        const variants = getActiveVariants(product)
        const preferred =
          variants.find((v) => getVariantStockInfo(v).inStock) || variants[0]
        const priceText = preferred ? formatPrice(preferred.price) : 'Price unavailable'
        const sub = root.createElement('span')
        sub.textContent = `${product.category?.name || 'Product'} · ${priceText}`

        meta.append(title, sub)
        link.append(imgWrap, meta)
        list.append(link)
      })

      searchResults.append(list)
    }

    const openSearch = () => {
      closeMenu()
      searchPanel.hidden = false
      searchBtn.setAttribute('aria-expanded', 'true')
      renderSearchMatches(searchInput.value)
      requestAnimationFrame(() => searchInput.focus())
    }

    const closeSearch = () => {
      searchPanel.hidden = true
      searchBtn.setAttribute('aria-expanded', 'false')
    }

    searchBtn.addEventListener('click', (evt) => {
      evt.stopPropagation()
      if (searchPanel.hidden) {
        openSearch()
      } else {
        closeSearch()
      }
    })

    if (searchClose) {
      searchClose.addEventListener('click', closeSearch)
    }

    searchPanel.addEventListener('click', (evt) => evt.stopPropagation())
    searchInput.addEventListener('input', () => {
      renderSearchMatches(searchInput.value)
    })

    root.addEventListener('keydown', (evt) => {
      if (evt.key === 'Escape') {
        closeSearch()
        closeMenu()
      }
    })
    root.addEventListener('click', (evt) => {
      if (!searchPanel.hidden && !searchPanel.contains(evt.target) && evt.target !== searchBtn) {
        closeSearch()
      }
    })
  }

  // Hydrate footer store address dynamically if configured on backend
  const footerLocationEl = root.querySelector('#footerStoreLocation')
  if (footerLocationEl && typeof fetch === 'function') {
    loadSharedStoreConfig().then((cfg) => {
      footerLocationEl.replaceChildren()
      const addrText = cfg?.store_pickup_location || 'ISRA MOBILES Storefront'
      footerLocationEl.append(addrText, document.createElement('br'))
      const mapLink = document.createElement('a')
      mapLink.href =
        cfg?.store_pickup_map_url || DEFAULT_STORE_PICKUP_MAP_URL
      mapLink.target = '_blank'
      mapLink.rel = 'noopener noreferrer'
      mapLink.textContent = 'View Store on Google Maps ↗'
      footerLocationEl.append(mapLink)
    })
  }

  initFloatingWhatsAppButton(root)
}
