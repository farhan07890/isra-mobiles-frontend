import './style.css'
import { initAuthNavbar } from './auth.js'
import { initCartSync } from './cart.js'
import { renderInfoPageContent } from './infoPagesContent.js'
import {
  loadSharedStoreConfig,
  renderSiteFooter,
  renderSubpageHeader,
  setupNavbarMenu,
} from './navbar.js'

export function initInfoPage() {
  const app = document.querySelector('#app')
  if (!app) return

  const pageId =
    app.dataset.infoPage ||
    document.body.dataset.infoPage ||
    'about'

  app.innerHTML = `
    ${renderSubpageHeader({ isHome: false, activeSection: pageId })}
    <main id="mainContent" class="page-section info-page-main">
      <div id="infoPageContent"></div>
    </main>
    ${renderSiteFooter()}
  `

  setupNavbarMenu(document)
  initAuthNavbar()
  initCartSync()

  const contentMount = app.querySelector('#infoPageContent')
  renderInfoPageContent(contentMount, pageId, { storeConfig: null })

  if (pageId === 'contact' || pageId === 'shipping-policy') {
    loadSharedStoreConfig().then((cfg) => {
      if (cfg) {
        renderInfoPageContent(contentMount, pageId, { storeConfig: cfg })
      }
    })
  }
}

if (typeof document !== 'undefined' && document.querySelector('#app')) {
  initInfoPage()
}
