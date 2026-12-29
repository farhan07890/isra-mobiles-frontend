import './style.css'
import {
  AUTH_CHANGED_EVENT,
  applyNavbarAuthState,
  buildLoginRedirectUrl,
  initAuthNavbar,
  resetAuthCache,
} from './auth.js'
import { initCartSync } from './cart.js'
import { resolveApiOrigin } from './catalogueFilters.js'
import {
  loadSharedStoreConfig,
  renderSiteFooter,
  renderSubpageHeader,
  setupNavbarMenu,
} from './navbar.js'
import {
  buildRepairsBookingUrl,
  clearRepairBookingDraft,
  createRepairCatalogueController,
  loadRepairBookingDraft,
  saveRepairBookingDraft,
} from './repairHelpers.js'
import {
  renderRepairBookingSection,
  renderRepairBrands,
  renderRepairModels,
  renderRepairServicesSection,
} from './repairRenderers.js'

const API_ORIGIN = resolveApiOrigin()

function focusElementCleanly(el) {
  if (!el || typeof el.focus !== 'function') return
  try {
    el.focus({ preventScroll: false })
  } catch {
    el.focus()
  }
}

export function initRepairsPage(
  rootDoc = globalThis.document,
  { fetchImpl = fetch, storage = globalThis.sessionStorage } = {}
) {
  const app = rootDoc?.querySelector('#app')
  if (!app) {
    return null
  }

  const win = rootDoc.defaultView || globalThis.window
  rootDoc.title = 'Repair Services & Appointment Booking | ISRA MOBILES'

  app.innerHTML = `
    ${renderSubpageHeader({ isHome: false, activeSection: 'repairs' })}

    <main class="section subpage-main repairs-page" id="repairsPageMain">
      <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
        <a href="/">Storefront</a>
        <span aria-hidden="true">/</span>
        <span>Repair Services</span>
      </nav>

      <section class="repair-hero" aria-labelledby="repairsHeroHeading">
        <div class="repair-hero-main">
          <p class="eyebrow">ISRA MOBILES // REPAIR DESK &amp; BOOKING</p>
          <h1 id="repairsHeroHeading">Expert Repairs. Honest Pricing.</h1>
          <p class="repair-hero-lead">
            Explore transparent model pricing and reserve an in-store repair bench slot at ISRA MOBILES.
          </p>
          <div class="repair-hero-actions">
            <button type="button" class="button button-accent" id="findRepairCta">
              Find Your Repair
            </button>
            <a href="/my-repair-appointments/" class="button button-light">
              My Repair Appointments
            </a>
          </div>
        </div>

        <div class="repair-hero-ledger" aria-label="Pricing and appointment highlights">
          <div class="repair-ledger-row">
            <span class="repair-ledger-num">01</span>
            <div>
              <strong>Model-Specific Rates</strong>
              <p>Exact repair prices shown whenever configured for your specific model.</p>
            </div>
          </div>
          <div class="repair-ledger-row">
            <span class="repair-ledger-num">02</span>
            <div>
              <strong>Live In-Store Slots (IST)</strong>
              <p>Real-time shop schedule and availability checked in Asia/Kolkata time.</p>
            </div>
          </div>
          <div class="repair-ledger-row">
            <span class="repair-ledger-num">03</span>
            <div>
              <strong>Honest Price Snapshots</strong>
              <p>Starting and inspection quotes stay transparent until bench confirmation.</p>
            </div>
          </div>
        </div>
      </section>

      <ol class="checkout-steps-bar repair-steps-bar" aria-label="Repair booking progress">
        <li class="checkout-step-item is-active" id="repairStepBrand">
          <button type="button" class="checkout-step-trigger" id="repairStepBrandBtn">
            <span class="checkout-step-num">01</span>
            <span class="checkout-step-label">Select Brand</span>
          </button>
        </li>
        <li class="checkout-step-item" id="repairStepModel">
          <button type="button" class="checkout-step-trigger" id="repairStepModelBtn" disabled>
            <span class="checkout-step-num">02</span>
            <span class="checkout-step-label">Choose Model</span>
          </button>
        </li>
        <li class="checkout-step-item" id="repairStepServices">
          <button type="button" class="checkout-step-trigger" id="repairStepServicesBtn" disabled>
            <span class="checkout-step-num">03</span>
            <span class="checkout-step-label">Repair Service</span>
          </button>
        </li>
        <li class="checkout-step-item" id="repairStepBooking">
          <button type="button" class="checkout-step-trigger" id="repairStepBookingBtn" disabled>
            <span class="checkout-step-num">04</span>
            <span class="checkout-step-label">Schedule Visit</span>
          </button>
        </li>
      </ol>

      <section class="repair-catalogue-section" id="repairBrandSection" aria-labelledby="repairBrandsHeading">
        <div class="repair-section-header">
          <div>
            <p class="eyebrow">Step 01 · Manufacturer</p>
            <h2 id="repairBrandsHeading" tabindex="-1">Choose Your Device Brand</h2>
          </div>
          <span class="repair-section-meta" id="repairBrandsCount"></span>
        </div>
        <div id="repairBrandsContainer" aria-live="polite"></div>
      </section>

      <section class="repair-catalogue-section" id="repairModelSection" aria-labelledby="repairModelsHeading" hidden>
        <div class="repair-section-header">
          <div>
            <p class="eyebrow">Step 02 · Device Model</p>
            <h2 id="repairModelsHeading" tabindex="-1">Select Your Model</h2>
          </div>
          <button type="button" class="repair-change-brand-btn text-link" id="repairChangeBrandBtn">Change Brand</button>
        </div>
        <div id="repairModelsContainer" aria-live="polite"></div>
      </section>

      <section class="repair-catalogue-section" id="repairServicesSection" aria-labelledby="repairServicesHeading" hidden>
        <div class="repair-section-header">
          <div>
            <p class="eyebrow">Step 03 · Services &amp; Pricing</p>
            <h2 id="repairServicesHeading" tabindex="-1">Available Repair Services</h2>
          </div>
        </div>
        <div id="repairServicesContainer" aria-live="polite"></div>
      </section>

      <section class="repair-catalogue-section" id="repairBookingSection" aria-labelledby="repairBookingHeading" hidden>
        <div class="repair-section-header">
          <div>
            <p class="eyebrow">Step 04 · In-Store Appointment</p>
            <h2 id="repairBookingHeading" tabindex="-1">Book Your Shop Visit</h2>
          </div>
        </div>
        <div id="repairBookingContainer" aria-live="polite"></div>
      </section>
    </main>

    ${renderSiteFooter()}
  `

  setupNavbarMenu(rootDoc)
  initCartSync()

  let currentCustomer = null
  let authChecked = false
  let storeConfig = null
  let isRestoringDraft = false

  const brandSection = rootDoc.querySelector('#repairBrandSection')
  const brandHeading = rootDoc.querySelector('#repairBrandsHeading')
  const brandsContainer = rootDoc.querySelector('#repairBrandsContainer')
  const brandsCountEl = rootDoc.querySelector('#repairBrandsCount')

  const modelSection = rootDoc.querySelector('#repairModelSection')
  const modelHeading = rootDoc.querySelector('#repairModelsHeading')
  const modelsContainer = rootDoc.querySelector('#repairModelsContainer')

  const servicesSection = rootDoc.querySelector('#repairServicesSection')
  const servicesHeading = rootDoc.querySelector('#repairServicesHeading')
  const servicesContainer = rootDoc.querySelector('#repairServicesContainer')

  const bookingSection = rootDoc.querySelector('#repairBookingSection')
  const bookingHeading = rootDoc.querySelector('#repairBookingHeading')
  const bookingContainer = rootDoc.querySelector('#repairBookingContainer')

  const stepBrandLi = rootDoc.querySelector('#repairStepBrand')
  const stepModelLi = rootDoc.querySelector('#repairStepModel')
  const stepServicesLi = rootDoc.querySelector('#repairStepServices')
  const stepBookingLi = rootDoc.querySelector('#repairStepBooking')
  const stepBrandBtn = rootDoc.querySelector('#repairStepBrandBtn')
  const stepModelBtn = rootDoc.querySelector('#repairStepModelBtn')
  const stepServicesBtn = rootDoc.querySelector('#repairStepServicesBtn')
  const stepBookingBtn = rootDoc.querySelector('#repairStepBookingBtn')

  function buildDraftFromState(state) {
    return {
      brandSlug: state.selectedBrand?.slug || '',
      modelSlug: state.selectedModel?.slug || '',
      categorySlug: state.selectedService?.repair_category_slug || '',
      appointmentDate: state.bookingDate || '',
      startTime: state.selectedSlotStartTime || '',
      issueDescription: state.issueDescription || '',
    }
  }

  function syncDraftAndUrl(state) {
    if (isRestoringDraft) {
      return
    }

    if (state.confirmedAppointment) {
      clearRepairBookingDraft({ storage })
      if (win?.history?.replaceState) {
        win.history.replaceState(null, '', '/repairs/')
      }
      return
    }

    const draft = buildDraftFromState(state)
    if (draft.brandSlug) {
      saveRepairBookingDraft(draft, { storage })
    } else {
      clearRepairBookingDraft({ storage })
    }

    if (win?.history?.replaceState) {
      const targetUrl = buildRepairsBookingUrl(draft, { includeHash: false })
      win.history.replaceState(null, '', targetUrl)
    }

    applyNavbarAuthState(rootDoc, currentCustomer)
  }

  function updateStepProgress(state) {
    const hasBrand = Boolean(state.selectedBrand)
    const hasModel = Boolean(state.selectedModel)
    const hasService = Boolean(state.selectedService)
    const isConfirmed = Boolean(state.confirmedAppointment)

    stepBrandLi.className = `checkout-step-item${!hasBrand ? ' is-active' : ' is-complete'}`
    stepModelLi.className = `checkout-step-item${
      hasBrand && !hasModel ? ' is-active' : hasModel ? ' is-complete' : ''
    }`
    stepServicesLi.className = `checkout-step-item${
      hasModel && !hasService ? ' is-active' : hasService ? ' is-complete' : ''
    }`
    stepBookingLi.className = `checkout-step-item${
      isConfirmed ? ' is-complete' : hasService ? ' is-active' : ''
    }`

    stepBrandBtn.querySelector('.checkout-step-label').textContent = hasBrand
      ? `Brand: ${state.selectedBrand.name}`
      : 'Select Brand'
    stepModelBtn.disabled = !hasBrand
    stepModelBtn.querySelector('.checkout-step-label').textContent = hasModel
      ? `Model: ${state.selectedModel.name}`
      : 'Choose Model'
    stepServicesBtn.disabled = !hasModel
    stepServicesBtn.querySelector('.checkout-step-label').textContent = hasService
      ? `Service: ${state.selectedService.repair_category_name}`
      : 'Repair Service'
    stepBookingBtn.disabled = !hasService
  }

  function renderAll(state) {
    updateStepProgress(state)
    syncDraftAndUrl(state)

    if (brandsCountEl) {
      brandsCountEl.textContent =
        !state.brandsLoading && !state.brandsError && state.brands.length > 0
          ? `${state.brands.length} active brand${state.brands.length === 1 ? '' : 's'}`
          : ''
    }

    renderRepairBrands(brandsContainer, state, {
      onSelectBrand: async (slug) => {
        await controller.selectBrand(slug)
        if (controller.getState().selectedBrand?.slug === slug) {
          modelSection.hidden = false
          modelSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          focusElementCleanly(modelHeading)
        }
      },
      onRetry: () => controller.loadBrands({ force: true }),
    })

    if (state.selectedBrand) {
      modelSection.hidden = false
      modelHeading.textContent = `Select Your ${state.selectedBrand.name} Model`
      renderRepairModels(modelsContainer, state, {
        onSelectModel: async (modelSlug) => {
          await controller.selectModel(modelSlug)
          if (controller.getState().selectedModel?.slug === modelSlug) {
            servicesSection.hidden = false
            servicesSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
            focusElementCleanly(servicesHeading)
          }
        },
        onFilterDeviceType: (deviceType) => controller.setDeviceTypeFilter(deviceType),
        onRetry: () => controller.selectBrand(state.selectedBrand.slug, { force: true }),
        onChangeBrand: () => {
          brandSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          focusElementCleanly(brandHeading)
        },
      })
    } else {
      modelSection.hidden = true
      modelsContainer.replaceChildren()
    }

    if (state.selectedModel) {
      servicesSection.hidden = false
      renderRepairServicesSection(servicesContainer, state, {
        onRetry: () => controller.selectModel(state.selectedModel.slug, { force: true }),
        onChangeModel: () => {
          modelSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          focusElementCleanly(modelHeading)
        },
        onChangeBrand: () => {
          brandSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          focusElementCleanly(brandHeading)
        },
        onSelectService: async (serviceKey) => {
          const picked = await controller.selectService(serviceKey)
          if (picked) {
            bookingSection.hidden = false
            bookingSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
            focusElementCleanly(bookingHeading)
          }
        },
      })
    } else {
      servicesSection.hidden = true
      servicesContainer.replaceChildren()
    }

    if (state.selectedService) {
      bookingSection.hidden = false
      renderRepairBookingSection(bookingContainer, state, {
        customer: currentCustomer,
        authChecked,
        storeConfig,
        onDateChange: (nextDate) => controller.loadAvailability(nextDate),
        onRefreshAvailability: (targetDate) => controller.loadAvailability(targetDate),
        onSelectSlot: (startTime) => controller.selectSlot(startTime),
        onIssueInput: (text) => {
          controller.setIssueDescription(text, { emitChange: false })
          const previewEl = bookingContainer.querySelector('#repairSummaryIssueValue')
          if (previewEl) {
            previewEl.textContent = text.trim() || 'None provided'
          }
          saveRepairBookingDraft(buildDraftFromState(controller.getState()), { storage })
        },
        onRequestLogin: () => {
          const currentState = controller.getState()
          const draft = buildDraftFromState(currentState)
          saveRepairBookingDraft(draft, { storage })
          const nextUrl = buildRepairsBookingUrl(draft, { includeHash: true })
          if (win?.location) {
            win.location.href = buildLoginRedirectUrl(nextUrl)
          }
        },
        onConfirmBooking: async () => {
          const res = await controller.submitBooking()
          if (res?.code === 'auth_required') {
            currentCustomer = null
            resetAuthCache()
            applyNavbarAuthState(rootDoc, null)
            renderAll(controller.getState())
          } else if (res?.ok && res?.appointment) {
            clearRepairBookingDraft({ storage })
            bookingSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
            focusElementCleanly(bookingHeading)
          }
        },
        onChangeService: () => {
          servicesSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          focusElementCleanly(servicesHeading)
        },
        onBookAnother: () => {
          controller.resetAfterConfirmation()
          servicesSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
          focusElementCleanly(servicesHeading)
        },
      })
    } else {
      bookingSection.hidden = true
      bookingContainer.replaceChildren()
    }
  }

  const controller = createRepairCatalogueController({
    fetchImpl,
    apiOrigin: API_ORIGIN,
    onStateChange: renderAll,
  })

  rootDoc.querySelector('#findRepairCta')?.addEventListener('click', () => {
    brandSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    const firstBrandBtn = brandsContainer.querySelector('button.repair-brand-card')
    focusElementCleanly(firstBrandBtn || brandHeading)
  })

  rootDoc.querySelector('#repairChangeBrandBtn')?.addEventListener('click', () => {
    brandSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    const activeBrandBtn =
      brandsContainer.querySelector('button.repair-brand-card.is-selected') ||
      brandsContainer.querySelector('button.repair-brand-card')
    focusElementCleanly(activeBrandBtn || brandHeading)
  })

  stepBrandBtn?.addEventListener('click', () => {
    brandSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    focusElementCleanly(brandHeading)
  })
  stepModelBtn?.addEventListener('click', () => {
    if (!modelSection.hidden) {
      modelSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      focusElementCleanly(modelHeading)
    }
  })
  stepServicesBtn?.addEventListener('click', () => {
    if (!servicesSection.hidden) {
      servicesSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      focusElementCleanly(servicesHeading)
    }
  })
  stepBookingBtn?.addEventListener('click', () => {
    if (!bookingSection.hidden) {
      bookingSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
      focusElementCleanly(bookingHeading)
    }
  })

  if (win && typeof win.addEventListener === 'function') {
    win.addEventListener(AUTH_CHANGED_EVENT, (event) => {
      currentCustomer = event?.detail?.customer || null
      authChecked = true
      renderAll(controller.getState())
    })
  }

  initAuthNavbar(rootDoc).then((customer) => {
    currentCustomer = customer || null
    authChecked = true
    renderAll(controller.getState())
  })

  loadSharedStoreConfig().then((cfg) => {
    if (cfg) {
      storeConfig = cfg
      renderAll(controller.getState())
    }
  })

  const initialDraft = loadRepairBookingDraft({
    searchString: win?.location?.search || '',
    storage,
  })
  isRestoringDraft = true
  void controller.restoreFromDraft(initialDraft).finally(() => {
    isRestoringDraft = false
    const finalState = controller.getState()
    renderAll(finalState)
    if (initialDraft.categorySlug && finalState.selectedService && !bookingSection.hidden) {
      bookingSection.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
    }
  })

  return controller
}

if (typeof globalThis.document !== 'undefined' && globalThis.document.querySelector('#app')) {
  initRepairsPage(globalThis.document)
}
