import { resolveApiOrigin } from './catalogueFilters.js'
import { renderIconSvg } from './icons.js'
import {
  addDaysToIsoDate,
  formatRepairAppointmentDate,
  formatRepairCurrency,
  formatRepairDuration,
  formatRepairTimeWindow,
  formatRepairWarranty,
  getAppointmentPriceSummary,
  getAppointmentPricingDisclaimer,
  getAppointmentStatusMeta,
  getIstTodayIsoDate,
  getRepairServiceDisplay,
  isBookableRepairService,
  mapRepairCategoryIcon,
  resolveRepairAssetUrl,
} from './repairHelpers.js'

const DEFAULT_STORE_MAP_URL = 'https://maps.app.goo.gl/PguY9VrjvK2APnUy8?g_st=ac'

const API_ORIGIN = resolveApiOrigin()

function createIconFallbackBox(iconName, className, fallbackText = '') {
  const box = document.createElement('div')
  box.className = className
  box.innerHTML = renderIconSvg(iconName, { size: 22 })
  if (fallbackText) {
    box.setAttribute('aria-hidden', 'true')
  }
  return box
}

function buildMediaOrIcon(
  imageUrl,
  altText,
  {
    wrapperClass,
    imgClass,
    fallbackClass,
    fallbackIcon,
    fallbackText = '',
  }
) {
  const wrap = document.createElement('div')
  wrap.className = wrapperClass

  const resolvedUrl = resolveRepairAssetUrl(imageUrl, API_ORIGIN)
  if (!resolvedUrl) {
    wrap.append(createIconFallbackBox(fallbackIcon, fallbackClass, fallbackText))
    return wrap
  }

  const img = document.createElement('img')
  img.className = imgClass
  img.src = resolvedUrl
  img.alt = altText
  img.loading = 'lazy'
  img.addEventListener('error', () => {
    wrap.replaceChildren(createIconFallbackBox(fallbackIcon, fallbackClass, fallbackText))
  })
  wrap.append(img)
  return wrap
}

function createStateBox({ eyebrow, title, message, buttonLabel = '', onAction = null, isError = false }) {
  const box = document.createElement('div')
  box.className = isError ? 'repair-state-box is-error' : 'repair-state-box'
  box.setAttribute('role', isError ? 'alert' : 'status')

  if (eyebrow) {
    const eb = document.createElement('p')
    eb.className = 'eyebrow'
    eb.textContent = eyebrow
    box.append(eb)
  }

  const heading = document.createElement('h3')
  heading.textContent = title
  box.append(heading)

  if (message) {
    const p = document.createElement('p')
    p.className = 'repair-state-message'
    p.textContent = message
    box.append(p)
  }

  if (buttonLabel && typeof onAction === 'function') {
    const actions = document.createElement('div')
    actions.className = 'repair-state-actions'
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'button button-dark'
    btn.textContent = buttonLabel
    btn.addEventListener('click', onAction)
    actions.append(btn)
    box.append(actions)
  }

  return box
}

export function renderRepairBrands(container, state, { onSelectBrand, onRetry } = {}) {
  container.replaceChildren()

  if (state.brandsLoading) {
    container.append(
      createStateBox({
        eyebrow: 'Loading Brands',
        title: 'Fetching supported device brands…',
        message: 'Checking active repair brands from ISRA MOBILES.',
      })
    )
    return
  }

  if (state.brandsError) {
    container.append(
      createStateBox({
        eyebrow: 'Connection Issue',
        title: 'Unable to load device brands',
        message: state.brandsError,
        buttonLabel: 'Retry Loading Brands',
        onAction: onRetry,
        isError: true,
      })
    )
    return
  }

  if (!Array.isArray(state.brands) || state.brands.length === 0) {
    container.append(
      createStateBox({
        eyebrow: 'No Brands Listed',
        title: 'No device brands are currently available',
        message: 'Please check back soon or contact ISRA MOBILES directly for repair inquiries.',
      })
    )
    return
  }

  const grid = document.createElement('div')
  grid.className = 'repair-brand-grid'
  grid.setAttribute('role', 'list')

  state.brands.forEach((brand) => {
    const isSelected = state.selectedBrand?.slug === brand.slug
    const cardBtn = document.createElement('button')
    cardBtn.type = 'button'
    cardBtn.className = `repair-brand-card${isSelected ? ' is-selected' : ''}`
    cardBtn.setAttribute('aria-pressed', String(isSelected))
    cardBtn.dataset.brandSlug = brand.slug

    const media = buildMediaOrIcon(brand.logo_url, `${brand.name} logo`, {
      wrapperClass: 'repair-brand-media',
      imgClass: 'repair-brand-logo',
      fallbackClass: 'repair-brand-fallback',
      fallbackIcon: 'smartphone',
    })

    const copy = document.createElement('div')
    copy.className = 'repair-brand-copy'
    const nameEl = document.createElement('strong')
    nameEl.className = 'repair-brand-name'
    nameEl.textContent = brand.name
    copy.append(nameEl)

    if (brand.description) {
      const desc = document.createElement('span')
      desc.className = 'repair-brand-desc'
      desc.textContent = brand.description
      copy.append(desc)
    }

    const indicator = document.createElement('span')
    indicator.className = 'repair-choice-indicator'
    if (isSelected) {
      indicator.innerHTML = `${renderIconSvg('check', { size: 14 })}<span>Selected</span>`
    } else {
      indicator.textContent = 'Select'
    }

    cardBtn.append(media, copy, indicator)
    cardBtn.addEventListener('click', () => {
      if (typeof onSelectBrand === 'function') {
        onSelectBrand(brand.slug)
      }
    })
    grid.append(cardBtn)
  })

  container.append(grid)
}

function getDeviceTypeIcon(deviceType) {
  if (deviceType === 'tablet' || deviceType === 'laptop') {
    return 'computing'
  }
  return 'smartphone'
}

export function renderRepairModels(
  container,
  state,
  { onSelectModel, onFilterDeviceType, onRetry, onChangeBrand } = {}
) {
  container.replaceChildren()

  if (!state.selectedBrand) {
    return
  }

  if (state.modelsLoading) {
    container.append(
      createStateBox({
        eyebrow: state.selectedBrand.name,
        title: `Loading ${state.selectedBrand.name} models…`,
        message: 'Retrieving active device models from the repair catalogue.',
      })
    )
    return
  }

  if (state.modelsError) {
    container.append(
      createStateBox({
        eyebrow: state.selectedBrand.name,
        title: `Unable to load ${state.selectedBrand.name} models`,
        message: state.modelsError,
        buttonLabel: 'Retry Loading Models',
        onAction: onRetry,
        isError: true,
      })
    )
    return
  }

  if (!Array.isArray(state.models) || state.models.length === 0) {
    container.append(
      createStateBox({
        eyebrow: state.selectedBrand.name,
        title: `No repair models listed for ${state.selectedBrand.name}`,
        message: 'Choose another brand above or contact ISRA MOBILES for assistance with your model.',
        buttonLabel: 'Choose Another Brand',
        onAction: onChangeBrand,
      })
    )
    return
  }

  const distinctTypes = Array.from(
    new Map(
      state.models.map((m) => [m.device_type, m.device_type_display || m.device_type])
    ).entries()
  )
  if (distinctTypes.length > 1) {
    const filterRow = document.createElement('div')
    filterRow.className = 'repair-type-filters'
    filterRow.setAttribute('role', 'group')
    filterRow.setAttribute('aria-label', 'Filter models by device type')

    const allBtn = document.createElement('button')
    allBtn.type = 'button'
    const isAll = !state.deviceTypeFilter
    allBtn.className = `repair-filter-chip${isAll ? ' is-active' : ''}`
    allBtn.setAttribute('aria-pressed', String(isAll))
    allBtn.textContent = `All (${state.models.length})`
    allBtn.addEventListener('click', () => onFilterDeviceType?.(''))
    filterRow.append(allBtn)

    distinctTypes.forEach(([typeVal, typeLabel]) => {
      const active = state.deviceTypeFilter === typeVal
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = `repair-filter-chip${active ? ' is-active' : ''}`
      chip.setAttribute('aria-pressed', String(active))
      chip.textContent = typeLabel
      chip.addEventListener('click', () => onFilterDeviceType?.(typeVal))
      filterRow.append(chip)
    })

    container.append(filterRow)
  }

  const visibleModels = state.deviceTypeFilter
    ? state.models.filter((m) => m.device_type === state.deviceTypeFilter)
    : state.models

  const grid = document.createElement('div')
  grid.className = 'repair-model-grid'

  visibleModels.forEach((model) => {
    const isSelected = state.selectedModel?.slug === model.slug
    const cardBtn = document.createElement('button')
    cardBtn.type = 'button'
    cardBtn.className = `repair-model-card${isSelected ? ' is-selected' : ''}`
    cardBtn.setAttribute('aria-pressed', String(isSelected))
    cardBtn.dataset.modelSlug = model.slug

    const media = buildMediaOrIcon(model.image_url, `${state.selectedBrand.name} ${model.name}`, {
      wrapperClass: 'repair-model-media',
      imgClass: 'repair-model-image',
      fallbackClass: 'repair-model-fallback',
      fallbackIcon: getDeviceTypeIcon(model.device_type),
    })

    const body = document.createElement('div')
    body.className = 'repair-model-copy'

    const meta = document.createElement('span')
    meta.className = 'repair-model-meta'
    const typeLabel = model.device_type_display || model.device_type || 'Device'
    meta.textContent = model.release_year
      ? `${typeLabel} · ${model.release_year}`
      : typeLabel

    const title = document.createElement('strong')
    title.className = 'repair-model-name'
    title.textContent = model.name

    const indicator = document.createElement('span')
    indicator.className = 'repair-choice-indicator'
    if (isSelected) {
      indicator.innerHTML = `${renderIconSvg('check', { size: 14 })}<span>Selected</span>`
    } else {
      indicator.textContent = 'View Repair Prices'
    }

    body.append(meta, title, indicator)
    cardBtn.append(media, body)
    cardBtn.addEventListener('click', () => {
      if (typeof onSelectModel === 'function') {
        onSelectModel(model.slug)
      }
    })
    grid.append(cardBtn)
  })

  container.append(grid)
}

export function renderRepairServicesSection(
  container,
  state,
  { onRetry, onChangeModel, onChangeBrand, onSelectService } = {}
) {
  container.replaceChildren()

  if (!state.selectedModel) {
    return
  }

  const brandName = state.servicesPayload?.brand?.name || state.selectedBrand?.name || ''
  const modelObj = state.servicesPayload?.device_model || state.selectedModel

  const deviceSummary = document.createElement('div')
  deviceSummary.className = 'repair-selected-device-bar'

  const deviceIdentity = document.createElement('div')
  deviceIdentity.className = 'repair-selected-device-info'
  const devEyebrow = document.createElement('span')
  devEyebrow.className = 'eyebrow'
  const typeLabel = modelObj.device_type_display || modelObj.device_type || 'Device'
  devEyebrow.textContent = modelObj.release_year
    ? `${brandName} · ${typeLabel} · ${modelObj.release_year}`
    : `${brandName} · ${typeLabel}`
  const devTitle = document.createElement('h3')
  devTitle.textContent = `${brandName} ${modelObj.name}`.trim()
  deviceIdentity.append(devEyebrow, devTitle)

  const deviceActions = document.createElement('div')
  deviceActions.className = 'repair-selected-device-actions'

  const changeModelBtn = document.createElement('button')
  changeModelBtn.type = 'button'
  changeModelBtn.className = 'button button-light'
  changeModelBtn.textContent = 'Change Model'
  changeModelBtn.addEventListener('click', () => onChangeModel?.())

  const changeBrandBtn = document.createElement('button')
  changeBrandBtn.type = 'button'
  changeBrandBtn.className = 'repair-change-brand-btn text-link'
  changeBrandBtn.textContent = 'Change Brand'
  changeBrandBtn.addEventListener('click', () => onChangeBrand?.())

  deviceActions.append(changeModelBtn, changeBrandBtn)
  deviceSummary.append(deviceIdentity, deviceActions)
  container.append(deviceSummary)

  if (state.servicesLoading) {
    container.append(
      createStateBox({
        eyebrow: 'Loading Services',
        title: `Checking repair pricing for ${modelObj.name}…`,
        message: 'Resolving model-specific and general service pricing from ISRA MOBILES.',
      })
    )
    return
  }

  if (state.servicesError) {
    container.append(
      createStateBox({
        eyebrow: 'Pricing Unavailable',
        title: 'Unable to load repair pricing',
        message: state.servicesError,
        buttonLabel: 'Retry Pricing Lookup',
        onAction: onRetry,
        isError: true,
      })
    )
    return
  }

  const services = Array.isArray(state.services) ? state.services : []
  if (services.length === 0) {
    container.append(
      createStateBox({
        eyebrow: 'No Services Listed',
        title: 'No repair categories are currently listed for this model',
        message: 'Please choose another device model or contact ISRA MOBILES directly.',
        buttonLabel: 'Choose Another Model',
        onAction: onChangeModel,
      })
    )
    return
  }

  const displays = services.map((svc) => ({
    raw: svc,
    display: getRepairServiceDisplay(svc),
  }))

  const hasAnyNumericPrice = displays.some(({ display }) => display.hasNumericalPrice)
  if (!hasAnyNumericPrice) {
    const notice = document.createElement('div')
    notice.className = 'repair-pricing-notice'
    notice.setAttribute('role', 'status')
    notice.textContent =
      'Online pricing is not published numerically for the categories listed below. Services marked Inspection required or Price unavailable require in-store assessment or direct contact with ISRA MOBILES.'
    container.append(notice)
  }

  const list = document.createElement('div')
  list.className = 'repair-services-list'

  displays.forEach(({ raw: svc, display }) => {
    const bookable = isBookableRepairService(svc)
    const isSelectedService =
      bookable &&
      state.selectedService &&
      state.selectedService.repair_category_id === svc.repair_category_id
    const row = document.createElement('article')
    row.className = `repair-service-card ${display.toneClass}${isSelectedService ? ' is-selected' : ''}`
    row.dataset.categorySlug = svc.repair_category_slug

    const media = buildMediaOrIcon(
      svc.repair_category_image_url,
      `${svc.repair_category_name} repair`,
      {
        wrapperClass: 'repair-service-media',
        imgClass: 'repair-service-image',
        fallbackClass: 'repair-service-icon-fallback',
        fallbackIcon: mapRepairCategoryIcon(svc.repair_category_icon),
      }
    )

    const details = document.createElement('div')
    details.className = 'repair-service-details'

    const title = document.createElement('h4')
    title.className = 'repair-service-title'
    title.textContent = svc.repair_category_name
    details.append(title)

    if (svc.description) {
      const desc = document.createElement('p')
      desc.className = 'repair-service-desc'
      desc.textContent = svc.description
      details.append(desc)
    }

    const specs = []
    if (display.partQualityText) {
      specs.push({ label: 'Parts', value: display.partQualityText })
    }
    if (display.durationText) {
      specs.push({ label: 'Est. Time', value: display.durationText })
    }
    if (display.warrantyText) {
      specs.push({ label: 'Warranty', value: display.warrantyText })
    }

    if (specs.length > 0) {
      const specList = document.createElement('div')
      specList.className = 'repair-service-specs'
      specs.forEach(({ label, value }) => {
        const chip = document.createElement('span')
        chip.className = 'repair-spec-tag'
        chip.textContent = `${label}: ${value}`
        specList.append(chip)
      })
      details.append(specList)
    }

    const pricingCol = document.createElement('div')
    pricingCol.className = 'repair-service-pricing'

    const tierBadge = document.createElement('span')
    tierBadge.className = `repair-tier-badge ${display.toneClass}`
    tierBadge.textContent = display.tierBadgeText

    const priceEl = document.createElement('strong')
    priceEl.className = `repair-service-price ${display.hasNumericalPrice ? 'tabular-nums' : 'is-non-numeric'}`
    priceEl.textContent = display.primaryPriceText

    pricingCol.append(tierBadge, priceEl)

    if (display.supportingText) {
      const support = document.createElement('p')
      support.className = 'repair-service-support'
      support.textContent = display.supportingText
      pricingCol.append(support)
    }

    if (typeof onSelectService === 'function') {
      if (bookable) {
        const actionBtn = document.createElement('button')
        actionBtn.type = 'button'
        actionBtn.className = isSelectedService
          ? 'button button-accent repair-select-service-btn'
          : 'button button-dark repair-select-service-btn'
        actionBtn.setAttribute('aria-pressed', String(Boolean(isSelectedService)))
        actionBtn.dataset.categorySlug = svc.repair_category_slug
        actionBtn.textContent = isSelectedService ? 'Selected for Booking ✓' : 'Book Appointment'
        actionBtn.addEventListener('click', () => {
          onSelectService(svc.repair_category_slug || svc.repair_category_id)
        })
        pricingCol.append(actionBtn)
      } else {
        const unavailableNote = document.createElement('span')
        unavailableNote.className = 'repair-service-unavailable-tag'
        unavailableNote.textContent = 'Contact shop for quote'
        pricingCol.append(unavailableNote)
      }
    }

    row.append(media, details, pricingCol)
    list.append(row)
  })

  container.append(list)

  const walkInNote = document.createElement('div')
  walkInNote.className = 'repair-walkin-note'
  const noteEyebrow = document.createElement('span')
  noteEyebrow.className = 'eyebrow'
  noteEyebrow.textContent = 'In-Store Repair Desk'
  const noteText = document.createElement('p')
  noteText.textContent =
    typeof onSelectService === 'function'
      ? 'Select an active repair service above to pick a date and time slot (Asia/Kolkata) for your visit to ISRA MOBILES.'
      : 'Visit ISRA MOBILES with your device for physical diagnostics and final repair confirmation.'
  walkInNote.append(noteEyebrow, noteText)
  container.append(walkInNote)
}

function appendDetailRow(listEl, term, valText) {
  const row = document.createElement('div')
  row.className = 'repair-summary-row'
  const dt = document.createElement('dt')
  dt.textContent = term
  const dd = document.createElement('dd')
  dd.textContent = valText
  row.append(dt, dd)
  listEl.append(row)
}

function buildConfirmedSpecsText(appointment) {
  const parts = []
  if (appointment.part_quality) {
    parts.push(
      `Parts: ${appointment.part_quality.charAt(0).toUpperCase()}${appointment.part_quality.slice(1)}`
    )
  }
  const dur = formatRepairDuration(appointment.estimated_duration_minutes)
  if (dur) parts.push(`Est. Time: ${dur}`)
  const warranty = formatRepairWarranty(appointment.warranty_days)
  if (warranty) parts.push(`Warranty: ${warranty}`)
  return parts
}

export function renderRepairBookingConfirmation(
  container,
  appointment,
  { storeConfig = null, onBookAnother = null } = {}
) {
  container.replaceChildren()
  if (!appointment) return

  const card = document.createElement('div')
  card.className = 'confirmation-card repair-confirmation-card'

  const header = document.createElement('div')
  header.className = 'confirmation-header'

  const badge = document.createElement('div')
  badge.className = 'confirmation-badge'
  const dot = document.createElement('span')
  dot.className = 'note-dot'
  badge.append(dot, 'Appointment Booked')

  const heading = document.createElement('h3')
  heading.className = 'repair-confirmation-title'
  heading.textContent = 'Your in-store repair appointment is scheduled.'

  const refLine = document.createElement('p')
  refLine.className = 'confirmation-order-number'
  refLine.textContent = 'Appointment Reference: '
  const refStrong = document.createElement('strong')
  refStrong.id = 'repairConfirmedReference'
  refStrong.textContent = appointment.reference_number
  refLine.append(refStrong)

  const statusMeta = getAppointmentStatusMeta(
    appointment.status,
    appointment.status_display
  )
  const statusRow = document.createElement('div')
  statusRow.className = 'confirmation-status-row'
  const statusPill = document.createElement('span')
  statusPill.className = `confirmation-status-pill is-tone-${statusMeta.tone}`
  statusPill.textContent = `Status: ${statusMeta.label}`
  const visitPill = document.createElement('span')
  visitPill.className = 'confirmation-status-pill'
  visitPill.textContent = 'Visit Type: In-Store Desk'
  statusRow.append(statusPill, visitPill)

  header.append(badge, heading, refLine, statusRow)

  const detailsGrid = document.createElement('div')
  detailsGrid.className = 'confirmation-details-grid'

  const deviceBox = document.createElement('div')
  deviceBox.className = 'confirmation-detail-box'
  const deviceLabel = document.createElement('span')
  deviceLabel.className = 'eyebrow'
  deviceLabel.textContent = 'DEVICE & SERVICE'
  const deviceTitle = document.createElement('strong')
  deviceTitle.textContent = `${appointment.brand_name || ''} ${appointment.device_model_name || ''}`.trim()
  const svcName = document.createElement('p')
  svcName.textContent = appointment.repair_category_name || ''
  deviceBox.append(deviceLabel, deviceTitle, svcName)
  if (appointment.issue_description) {
    const issueP = document.createElement('p')
    issueP.className = 'repair-confirmation-issue'
    issueP.textContent = `Issue Note: ${appointment.issue_description}`
    deviceBox.append(issueP)
  }

  const slotBox = document.createElement('div')
  slotBox.className = 'confirmation-detail-box'
  const slotLabel = document.createElement('span')
  slotLabel.className = 'eyebrow'
  slotLabel.textContent = 'SHOP VISIT SCHEDULE (IST)'
  const dateStrong = document.createElement('strong')
  dateStrong.textContent = formatRepairAppointmentDate(appointment.appointment_date)
  const timeP = document.createElement('p')
  timeP.textContent = `${formatRepairTimeWindow(appointment.start_time, appointment.end_time)} (Asia/Kolkata)`
  const locP = document.createElement('p')
  locP.textContent =
    storeConfig?.store_pickup_location ||
    'Please visit ISRA MOBILES in person with your device and reference number.'
  const mapLink = document.createElement('a')
  mapLink.href = storeConfig?.store_pickup_map_url || DEFAULT_STORE_MAP_URL
  mapLink.target = '_blank'
  mapLink.rel = 'noopener noreferrer'
  mapLink.className = 'pickup-map-link'
  mapLink.textContent = 'Open Store Location in Google Maps ↗'
  slotBox.append(slotLabel, dateStrong, timeP, locP, mapLink)

  const pricingBox = document.createElement('div')
  pricingBox.className = 'confirmation-detail-box repair-confirmation-pricing-box'
  const priceLabel = document.createElement('span')
  priceLabel.className = 'eyebrow'
  priceLabel.textContent = 'SAVED PRICING SNAPSHOT'
  const priceSummary = getAppointmentPriceSummary(appointment)
  const priceStrong = document.createElement('strong')
  priceStrong.className = 'tabular-nums'
  priceStrong.textContent = `${priceSummary.primaryText} (${priceSummary.badgeText})`
  pricingBox.append(priceLabel, priceStrong)
  if (appointment.pricing_description) {
    const descP = document.createElement('p')
    descP.textContent = appointment.pricing_description
    pricingBox.append(descP)
  }
  const specs = buildConfirmedSpecsText(appointment)
  if (specs.length > 0) {
    const specsP = document.createElement('p')
    specsP.className = 'repair-confirmation-specs'
    specsP.textContent = specs.join(' · ')
    pricingBox.append(specsP)
  }

  const noticeBox = document.createElement('div')
  noticeBox.className = 'repair-booking-disclaimer'
  noticeBox.setAttribute('role', 'note')
  noticeBox.textContent = getAppointmentPricingDisclaimer(appointment.price_type)

  detailsGrid.append(deviceBox, slotBox, pricingBox)

  const actions = document.createElement('div')
  actions.className = 'confirmation-actions'
  const historyLink = document.createElement('a')
  historyLink.href = `/my-repair-appointments/${encodeURIComponent(appointment.reference_number)}/`
  historyLink.className = 'button button-dark'
  historyLink.textContent = 'View Appointment History ↗'

  const bookAnotherBtn = document.createElement('button')
  bookAnotherBtn.type = 'button'
  bookAnotherBtn.id = 'bookAnotherRepairBtn'
  bookAnotherBtn.className = 'button button-light'
  bookAnotherBtn.textContent = 'Book Another Repair'
  bookAnotherBtn.addEventListener('click', () => {
    if (typeof onBookAnother === 'function') {
      onBookAnother()
    }
  })

  actions.append(historyLink, bookAnotherBtn)
  card.append(header, detailsGrid, noticeBox, actions)
  container.append(card)
}

export function renderRepairBookingSection(
  container,
  state,
  {
    customer = null,
    authChecked = false,
    storeConfig = null,
    onDateChange = null,
    onRefreshAvailability = null,
    onSelectSlot = null,
    onIssueInput = null,
    onConfirmBooking = null,
    onRequestLogin = null,
    onChangeService = null,
    onBookAnother = null,
  } = {}
) {
  container.replaceChildren()

  if (!state.selectedService || !state.selectedModel) {
    return
  }

  if (state.confirmedAppointment) {
    renderRepairBookingConfirmation(container, state.confirmedAppointment, {
      storeConfig,
      onBookAnother,
    })
    return
  }

  const brandName = state.servicesPayload?.brand?.name || state.selectedBrand?.name || ''
  const modelObj = state.servicesPayload?.device_model || state.selectedModel
  const svc = state.selectedService
  const display = getRepairServiceDisplay(svc)
  const istToday = state.minBookingDate || getIstTodayIsoDate()
  const istTomorrow = addDaysToIsoDate(istToday, 1)
  const canPickTomorrow = !state.maxBookingDate || istTomorrow <= state.maxBookingDate

  const layout = document.createElement('div')
  layout.className = 'repair-booking-layout'

  const mainCol = document.createElement('div')
  mainCol.className = 'repair-booking-main'

  // 1. Selected Service Summary Card
  const serviceBar = document.createElement('div')
  serviceBar.className = 'repair-selected-device-bar repair-booking-service-bar'

  const svcIdentity = document.createElement('div')
  svcIdentity.className = 'repair-selected-device-info'
  const svcEyebrow = document.createElement('span')
  svcEyebrow.className = 'eyebrow'
  svcEyebrow.textContent = `${brandName} ${modelObj.name}`.trim()
  const svcHeading = document.createElement('h3')
  svcHeading.textContent = svc.repair_category_name

  const svcMeta = document.createElement('div')
  svcMeta.className = 'repair-booking-price-inline'
  const tierBadge = document.createElement('span')
  tierBadge.className = `repair-tier-badge ${display.toneClass}`
  tierBadge.textContent = display.tierBadgeText
  const priceText = document.createElement('strong')
  priceText.className = 'tabular-nums'
  priceText.textContent = display.primaryPriceText
  svcMeta.append(tierBadge, priceText)

  svcIdentity.append(svcEyebrow, svcHeading, svcMeta)

  const changeSvcBtn = document.createElement('button')
  changeSvcBtn.type = 'button'
  changeSvcBtn.id = 'repairChangeServiceBtn'
  changeSvcBtn.className = 'button button-light'
  changeSvcBtn.textContent = 'Change Service'
  changeSvcBtn.addEventListener('click', () => onChangeService?.())

  serviceBar.append(svcIdentity, changeSvcBtn)
  mainCol.append(serviceBar)

  // 2. Date Selection Card
  const scheduleCard = document.createElement('div')
  scheduleCard.className = 'repair-booking-card'

  const dateHeader = document.createElement('div')
  dateHeader.className = 'repair-booking-card-head'
  const dateEyebrow = document.createElement('span')
  dateEyebrow.className = 'eyebrow'
  dateEyebrow.textContent = 'A · APPOINTMENT DATE (ASIA/KOLKATA)'
  const dateHeading = document.createElement('h3')
  dateHeading.textContent = 'Choose Your Visit Date & Time Slot'
  dateHeader.append(dateEyebrow, dateHeading)

  const dateControls = document.createElement('div')
  dateControls.className = 'repair-date-controls'

  const dateField = document.createElement('div')
  dateField.className = 'form-field repair-date-field'
  const dateLabel = document.createElement('label')
  dateLabel.setAttribute('for', 'repairBookingDateInput')
  dateLabel.textContent = 'Appointment Date (IST)'

  const dateInputRow = document.createElement('div')
  dateInputRow.className = 'repair-date-input-row'

  const dateInput = document.createElement('input')
  dateInput.id = 'repairBookingDateInput'
  dateInput.name = 'appointment_date'
  dateInput.type = 'date'
  dateInput.value = state.bookingDate || istToday
  dateInput.min = istToday
  if (state.maxBookingDate) {
    dateInput.max = state.maxBookingDate
  }
  dateInput.addEventListener('change', (evt) => {
    onDateChange?.(evt.target.value)
  })

  const refreshBtn = document.createElement('button')
  refreshBtn.type = 'button'
  refreshBtn.id = 'repairRefreshSlotsBtn'
  refreshBtn.className = 'button button-light'
  refreshBtn.textContent = state.availabilityLoading ? 'Checking…' : 'Refresh Slots'
  refreshBtn.disabled = Boolean(state.availabilityLoading)
  refreshBtn.addEventListener('click', () => {
    onRefreshAvailability?.(dateInput.value || state.bookingDate || istToday)
  })

  dateInputRow.append(dateInput, refreshBtn)
  dateField.append(dateLabel, dateInputRow)

  const quickDates = document.createElement('div')
  quickDates.className = 'repair-quick-dates'
  quickDates.setAttribute('role', 'group')
  quickDates.setAttribute('aria-label', 'Quick appointment date shortcuts')

  const todayBtn = document.createElement('button')
  todayBtn.type = 'button'
  const isTodaySelected = state.bookingDate === istToday
  todayBtn.className = `repair-filter-chip${isTodaySelected ? ' is-active' : ''}`
  todayBtn.dataset.quickDate = istToday
  todayBtn.textContent = `Today (${formatRepairAppointmentDate(istToday)})`
  todayBtn.addEventListener('click', () => onDateChange?.(istToday))
  quickDates.append(todayBtn)

  if (canPickTomorrow) {
    const tomorrowBtn = document.createElement('button')
    tomorrowBtn.type = 'button'
    const isTmrwSelected = state.bookingDate === istTomorrow
    tomorrowBtn.className = `repair-filter-chip${isTmrwSelected ? ' is-active' : ''}`
    tomorrowBtn.dataset.quickDate = istTomorrow
    tomorrowBtn.textContent = `Tomorrow (${formatRepairAppointmentDate(istTomorrow)})`
    tomorrowBtn.addEventListener('click', () => onDateChange?.(istTomorrow))
    quickDates.append(tomorrowBtn)
  }

  if (state.bookingWindowDays) {
    const windowHint = document.createElement('p')
    windowHint.className = 'repair-field-hint'
    windowHint.textContent = `Open slots can be booked up to ${state.bookingWindowDays} days ahead in Asia/Kolkata time.`
    dateField.append(windowHint)
  }

  dateControls.append(dateField, quickDates)
  scheduleCard.append(dateHeader, dateControls)

  if (state.slotNotice) {
    const noticeBanner = document.createElement('div')
    noticeBanner.className = 'repair-pricing-notice'
    noticeBanner.setAttribute('role', 'status')
    noticeBanner.textContent = state.slotNotice
    scheduleCard.append(noticeBanner)
  }

  const slotsArea = document.createElement('div')
  slotsArea.className = 'repair-slots-area'
  slotsArea.setAttribute('aria-live', 'polite')

  if (state.availabilityLoading) {
    slotsArea.append(
      createStateBox({
        eyebrow: 'Checking Schedule',
        title: `Loading time slots for ${formatRepairAppointmentDate(state.bookingDate || istToday)}…`,
        message: 'Fetching live shop slot availability in Asia/Kolkata.',
      })
    )
  } else if (state.availabilityError) {
    slotsArea.append(
      createStateBox({
        eyebrow: 'Availability Unavailable',
        title: 'Cannot load slots for this date',
        message: state.availabilityError,
        buttonLabel: 'Retry Availability Check',
        onAction: () => onRefreshAvailability?.(state.bookingDate || istToday),
        isError: true,
      })
    )
  } else if (state.availabilityPayload) {
    const avail = state.availabilityPayload
    if (!avail.is_open) {
      slotsArea.append(
        createStateBox({
          eyebrow: `${avail.weekday || 'Selected Day'} · Closed`,
          title: 'The repair desk is closed on this date',
          message: avail.reason || 'Please select another working date above.',
          buttonLabel: canPickTomorrow && state.bookingDate !== istTomorrow ? 'Check Tomorrow' : '',
          onAction: canPickTomorrow && state.bookingDate !== istTomorrow ? () => onDateChange?.(istTomorrow) : null,
        })
      )
    } else if (!Array.isArray(avail.slots) || avail.slots.length === 0) {
      slotsArea.append(
        createStateBox({
          eyebrow: `${avail.weekday || 'Schedule'}`,
          title: 'No upcoming time slots available',
          message: avail.reason || 'All repair slots for this date have passed or are unavailable. Please choose another date.',
          buttonLabel: canPickTomorrow && state.bookingDate !== istTomorrow ? 'Check Tomorrow' : '',
          onAction: canPickTomorrow && state.bookingDate !== istTomorrow ? () => onDateChange?.(istTomorrow) : null,
        })
      )
    } else {
      const slotHeader = document.createElement('div')
      slotHeader.className = 'repair-slot-header'
      const slotHeading = document.createElement('strong')
      slotHeading.textContent = `${avail.weekday} · Select a Time Slot (IST)`
      const durSpan = document.createElement('span')
      durSpan.className = 'repair-section-meta'
      durSpan.textContent = avail.slot_duration_minutes
        ? `${avail.slot_duration_minutes}-minute bench slots`
        : 'Asia/Kolkata'
      slotHeader.append(slotHeading, durSpan)

      const slotGrid = document.createElement('div')
      slotGrid.className = 'repair-slot-grid'
      slotGrid.setAttribute('role', 'group')
      slotGrid.setAttribute('aria-label', 'Available repair time slots')

      avail.slots.forEach((slot) => {
        const isSelected = Boolean(
          slot.is_available && state.selectedSlotStartTime === slot.start_time
        )
        const slotBtn = document.createElement('button')
        slotBtn.type = 'button'
        slotBtn.className = `repair-slot-card${isSelected ? ' is-selected' : ''}${
          !slot.is_available ? ' is-unavailable' : ''
        }`
        slotBtn.dataset.startTime = slot.start_time
        slotBtn.disabled = !slot.is_available
        slotBtn.setAttribute('aria-pressed', String(isSelected))

        const labelStrong = document.createElement('strong')
        labelStrong.className = 'repair-slot-label tabular-nums'
        labelStrong.textContent = slot.label || formatRepairTimeWindow(slot.start_time, slot.end_time)

        const metaSpan = document.createElement('span')
        metaSpan.className = 'repair-slot-capacity'
        const hasRemaining = Number.isInteger(slot.remaining_capacity)
        if (!slot.is_available) {
          metaSpan.textContent = hasRemaining && slot.remaining_capacity === 0 ? 'Fully booked' : 'Unavailable'
        } else if (hasRemaining) {
          metaSpan.textContent =
            slot.remaining_capacity === 1
              ? '1 spot remaining'
              : `${slot.remaining_capacity} spots remaining`
        } else {
          metaSpan.textContent = isSelected ? 'Selected' : 'Available'
        }

        slotBtn.append(labelStrong, metaSpan)
        if (slot.is_available) {
          slotBtn.addEventListener('click', () => onSelectSlot?.(slot.start_time))
        }
        slotGrid.append(slotBtn)
      })

      slotsArea.append(slotHeader, slotGrid)
    }
  }

  scheduleCard.append(slotsArea)
  mainCol.append(scheduleCard)

  // 3. Issue Description Card
  const issueCard = document.createElement('div')
  issueCard.className = 'repair-booking-card'
  const issueEyebrow = document.createElement('span')
  issueEyebrow.className = 'eyebrow'
  issueEyebrow.textContent = 'B · DEVICE SYMPTOMS (OPTIONAL)'
  const issueField = document.createElement('div')
  issueField.className = 'form-field repair-issue-field'
  const issueLabel = document.createElement('label')
  issueLabel.setAttribute('for', 'repairIssueInput')
  issueLabel.textContent = 'Problem Summary or Additional Notes'
  const issueInput = document.createElement('textarea')
  issueInput.id = 'repairIssueInput'
  issueInput.name = 'issue_description'
  issueInput.rows = 3
  issueInput.maxLength = 1500
  issueInput.value = state.issueDescription || ''
  issueInput.placeholder =
    'Describe symptoms or physical damage (e.g., screen flickering after drop, battery drains rapidly).'
  issueInput.addEventListener('input', (evt) => {
    onIssueInput?.(evt.target.value)
  })
  const issueHint = document.createElement('p')
  issueHint.className = 'repair-field-hint'
  issueHint.textContent =
    'For your security, do not enter device passcodes, PINs, passwords, or screen unlock patterns.'
  issueField.append(issueLabel, issueInput, issueHint)
  issueCard.append(issueEyebrow, issueField)
  mainCol.append(issueCard)

  // 4. Right Column — Review & Auth / Confirmation Action
  const sideCol = document.createElement('aside')
  sideCol.className = 'repair-booking-summary'
  sideCol.setAttribute('aria-label', 'Repair appointment summary')

  const sumEyebrow = document.createElement('span')
  sumEyebrow.className = 'eyebrow'
  sumEyebrow.textContent = 'C · REVIEW & CONFIRM'
  const sumTitle = document.createElement('h3')
  sumTitle.textContent = 'Appointment Summary'

  const matchedSlot = (state.availabilityPayload?.slots || []).find(
    (s) => s.start_time === state.selectedSlotStartTime && s.is_available === true
  )

  const sumList = document.createElement('dl')
  sumList.className = 'repair-summary-list'
  appendDetailRow(sumList, 'Visit Type', 'In-store shop visit')
  appendDetailRow(sumList, 'Device', `${brandName} ${modelObj.name}`.trim())
  appendDetailRow(sumList, 'Repair Service', svc.repair_category_name)
  appendDetailRow(sumList, 'Quote / Estimate', display.primaryPriceText)
  appendDetailRow(
    sumList,
    'Date (IST)',
    state.bookingDate ? formatRepairAppointmentDate(state.bookingDate) : 'Not selected'
  )
  appendDetailRow(
    sumList,
    'Time Slot',
    matchedSlot
      ? matchedSlot.label || formatRepairTimeWindow(matchedSlot.start_time, matchedSlot.end_time)
      : 'Select an available slot'
  )

  const issueRow = document.createElement('div')
  issueRow.className = 'repair-summary-row'
  const issueDt = document.createElement('dt')
  issueDt.textContent = 'Notes'
  const issueDd = document.createElement('dd')
  issueDd.id = 'repairSummaryIssueValue'
  issueDd.textContent = state.issueDescription?.trim() || 'None provided'
  issueRow.append(issueDt, issueDd)
  sumList.append(issueRow)

  const storeNoteBox = document.createElement('div')
  storeNoteBox.className = 'repair-store-visit-box'
  const storeTitle = document.createElement('strong')
  storeTitle.textContent = 'ISRA MOBILES Repair Desk'
  const storeAddr = document.createElement('p')
  storeAddr.textContent =
    storeConfig?.store_pickup_location ||
    'Bring your device to ISRA MOBILES during your selected slot.'
  const storeMap = document.createElement('a')
  storeMap.href = storeConfig?.store_pickup_map_url || DEFAULT_STORE_MAP_URL
  storeMap.target = '_blank'
  storeMap.rel = 'noopener noreferrer'
  storeMap.className = 'pickup-map-link'
  storeMap.textContent = 'Open Store Location in Google Maps ↗'
  storeNoteBox.append(storeTitle, storeAddr, storeMap)

  const disclaimer = document.createElement('p')
  disclaimer.className = 'repair-booking-disclaimer'
  disclaimer.textContent = getAppointmentPricingDisclaimer(display.priceType)

  sideCol.append(sumEyebrow, sumTitle, sumList, storeNoteBox, disclaimer)

  if (state.bookingError) {
    const errBox = document.createElement('div')
    errBox.id = 'repairBookingErrorBanner'
    errBox.className = 'auth-message is-error'
    errBox.setAttribute('role', 'alert')
    errBox.textContent = state.bookingError
    if (state.bookingErrorCode === 'duplicate_booking') {
      const linkWrap = document.createElement('div')
      linkWrap.className = 'repair-error-link-wrap'
      const myLink = document.createElement('a')
      myLink.href = '/my-repair-appointments/'
      myLink.className = 'text-link'
      myLink.textContent = 'View My Repair Appointments ↗'
      linkWrap.append(myLink)
      errBox.append(linkWrap)
    }
    sideCol.append(errBox)
  }

  const requiresReauth = state.bookingErrorCode === 'auth_required'
  if (!authChecked) {
    const checkingMsg = document.createElement('p')
    checkingMsg.className = 'repair-auth-status-note'
    checkingMsg.textContent = 'Checking customer session…'
    sideCol.append(checkingMsg)
  } else if (!customer || requiresReauth) {
    const authBox = document.createElement('div')
    authBox.className = 'repair-auth-gate-box'
    const authTitle = document.createElement('strong')
    authTitle.textContent = 'Email OTP Sign-In Required'
    const authCopy = document.createElement('p')
    authCopy.textContent =
      'Please sign in with your Gmail or email OTP to confirm this appointment. Your selected device, service, date, and slot are preserved automatically.'
    const loginBtn = document.createElement('button')
    loginBtn.type = 'button'
    loginBtn.id = 'repairLoginToBookBtn'
    loginBtn.className = 'button button-accent repair-confirm-btn'
    loginBtn.textContent = 'Sign In with Email OTP to Book'
    loginBtn.addEventListener('click', () => onRequestLogin?.())
    authBox.append(authTitle, authCopy, loginBtn)
    sideCol.append(authBox)
  } else {
    const authedMeta = document.createElement('p')
    authedMeta.className = 'repair-auth-status-note is-authenticated'
    const identity = customer.email || `+91 ${customer.mobile_number}`
    authedMeta.textContent = `Signed in as ${identity}`

    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.id = 'repairConfirmBookingBtn'
    confirmBtn.className = 'button button-accent repair-confirm-btn'
    confirmBtn.disabled = Boolean(
      state.bookingSubmitting || state.availabilityLoading || !matchedSlot
    )
    confirmBtn.textContent = state.bookingSubmitting
      ? 'Confirming Appointment…'
      : 'Confirm Repair Appointment'
    confirmBtn.addEventListener('click', () => onConfirmBooking?.())

    const helperNote = document.createElement('p')
    helperNote.className = 'repair-field-hint'
    helperNote.textContent = matchedSlot
      ? 'No online payment is charged at booking; repair charges are confirmed in-store.'
      : 'Select an available time slot to enable appointment confirmation.'

    sideCol.append(authedMeta, confirmBtn, helperNote)
  }

  layout.append(mainCol, sideCol)
  container.append(layout)
}

export function renderRepairAppointmentHistoryList(
  container,
  payload,
  { onPageChange } = {}
) {
  container.replaceChildren()

  const results = Array.isArray(payload?.results) ? payload.results : []
  if (results.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'cart-empty-state'
    const eb = document.createElement('span')
    eb.className = 'eyebrow'
    eb.textContent = 'NO REPAIR APPOINTMENTS'
    const heading = document.createElement('h2')
    heading.textContent = "You haven't booked any repair appointments yet."
    const copy = document.createElement('p')
    copy.textContent =
      'Browse supported device brands, check transparent repair pricing, and reserve an in-store repair slot.'
    const browseBtn = document.createElement('a')
    browseBtn.href = '/repairs/'
    browseBtn.className = 'button button-dark'
    browseBtn.textContent = 'Book a Repair Appointment ↗'
    empty.append(eb, heading, copy, browseBtn)
    container.append(empty)
    return
  }

  const list = document.createElement('div')
  list.className = 'orders-list'
  list.setAttribute('role', 'list')

  results.forEach((appt) => {
    const card = document.createElement('article')
    card.className = 'order-history-card repair-history-card'
    card.setAttribute('role', 'listitem')

    const topRow = document.createElement('div')
    topRow.className = 'order-history-top'

    const identity = document.createElement('div')
    const refEl = document.createElement('strong')
    refEl.className = 'order-history-number'
    refEl.textContent = appt.reference_number

    const deviceEl = document.createElement('span')
    deviceEl.className = 'order-history-date'
    deviceEl.textContent = `${appt.brand_name || ''} ${appt.device_model_name || ''}`.trim()
    identity.append(refEl, deviceEl)

    const statusMeta = getAppointmentStatusMeta(appt.status, appt.status_display)
    const statusBadge = document.createElement('span')
    statusBadge.className = `confirmation-status-pill is-tone-${statusMeta.tone}`
    statusBadge.textContent = statusMeta.label

    topRow.append(identity, statusBadge)

    const serviceLine = document.createElement('p')
    serviceLine.className = 'order-history-items-preview'
    const dateLabel = formatRepairAppointmentDate(appt.appointment_date)
    const timeLabel = formatRepairTimeWindow(appt.start_time, appt.end_time)
    serviceLine.textContent = `${appt.repair_category_name} · ${dateLabel} · ${timeLabel} IST`

    const bottomRow = document.createElement('div')
    bottomRow.className = 'order-history-bottom'

    const priceSummary = getAppointmentPriceSummary(appt)
    const quoteWrap = document.createElement('div')
    quoteWrap.className = 'order-history-meta'
    const typeSpan = document.createElement('span')
    typeSpan.className = 'order-history-fulfilment'
    typeSpan.textContent = priceSummary.badgeText
    const priceStrong = document.createElement('strong')
    priceStrong.className = 'order-history-total tabular-nums'
    priceStrong.textContent = priceSummary.primaryText
    quoteWrap.append(typeSpan, priceStrong)

    const detailLink = document.createElement('a')
    detailLink.href = `/my-repair-appointments/${encodeURIComponent(appt.reference_number)}/`
    detailLink.className = 'button button-light order-detail-link'
    detailLink.textContent = 'View Details ↗'

    bottomRow.append(quoteWrap, detailLink)
    card.append(topRow, serviceLine, bottomRow)
    list.append(card)
  })

  container.append(list)

  const currentPage = Number(payload?.page) || 1
  const totalPages = Number(payload?.total_pages) || 1
  const hasPrev = Boolean(payload?.previous)
  const hasNext = Boolean(payload?.next)

  if (totalPages > 1 || hasPrev || hasNext) {
    const pagination = document.createElement('nav')
    pagination.className = 'orders-pagination'
    pagination.setAttribute('aria-label', 'Repair appointment history pagination')

    const prevBtn = document.createElement('button')
    prevBtn.type = 'button'
    prevBtn.className = 'button button-light orders-page-btn'
    prevBtn.textContent = '← Previous'
    prevBtn.disabled = !hasPrev
    prevBtn.addEventListener('click', () => {
      if (hasPrev && typeof onPageChange === 'function') {
        onPageChange(currentPage - 1)
      }
    })

    const indicator = document.createElement('span')
    indicator.className = 'orders-page-indicator'
    indicator.textContent = `Page ${currentPage} of ${totalPages}`

    const nextBtn = document.createElement('button')
    nextBtn.type = 'button'
    nextBtn.className = 'button button-light orders-page-btn'
    nextBtn.textContent = 'Next →'
    nextBtn.disabled = !hasNext
    nextBtn.addEventListener('click', () => {
      if (hasNext && typeof onPageChange === 'function') {
        onPageChange(currentPage + 1)
      }
    })

    pagination.append(prevBtn, indicator, nextBtn)
    container.append(pagination)
  }
}

export function renderRepairAppointmentDetail(
  container,
  appointment,
  {
    storeConfig = null,
    cancelState = { open: false, submitting: false, reason: '', error: '' },
    onOpenCancel = null,
    onCloseCancel = null,
    onReasonChange = null,
    onConfirmCancel = null,
  } = {}
) {
  container.replaceChildren()
  if (!appointment) return

  const card = document.createElement('div')
  card.className = 'confirmation-card order-detail-card'

  const header = document.createElement('div')
  header.className = 'confirmation-header'
  const eyebrow = document.createElement('span')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = 'REPAIR APPOINTMENT DETAILS'
  const heading = document.createElement('h1')
  heading.textContent = appointment.reference_number

  const statusMeta = getAppointmentStatusMeta(
    appointment.status,
    appointment.status_display
  )
  const statusRow = document.createElement('div')
  statusRow.className = 'confirmation-status-row'
  const statusPill = document.createElement('span')
  statusPill.className = `confirmation-status-pill is-tone-${statusMeta.tone}`
  statusPill.textContent = `Status: ${statusMeta.label}`
  const visitPill = document.createElement('span')
  visitPill.className = 'confirmation-status-pill'
  visitPill.textContent = 'In-Store Repair Desk'
  statusRow.append(statusPill, visitPill)

  const statusBanner = document.createElement('div')
  statusBanner.className = `tracking-status-banner is-tone-${statusMeta.tone}`
  const bannerTitle = document.createElement('strong')
  bannerTitle.textContent = statusMeta.label
  const bannerText = document.createElement('p')
  bannerText.textContent = statusMeta.message
  statusBanner.append(bannerTitle, bannerText)

  header.append(eyebrow, heading, statusRow, statusBanner)

  const detailsGrid = document.createElement('div')
  detailsGrid.className = 'confirmation-details-grid'

  const deviceBox = document.createElement('div')
  deviceBox.className = 'confirmation-detail-box'
  const devLabel = document.createElement('span')
  devLabel.className = 'eyebrow'
  devLabel.textContent = 'DEVICE & REPAIR SERVICE'
  const devStrong = document.createElement('strong')
  devStrong.textContent = `${appointment.brand_name || ''} ${appointment.device_model_name || ''}`.trim()
  const catP = document.createElement('p')
  catP.textContent = appointment.repair_category_name || ''
  deviceBox.append(devLabel, devStrong, catP)
  if (appointment.issue_description) {
    const issueP = document.createElement('p')
    issueP.textContent = `Reported Issue: ${appointment.issue_description}`
    deviceBox.append(issueP)
  }

  const slotBox = document.createElement('div')
  slotBox.className = 'confirmation-detail-box'
  const slotLabel = document.createElement('span')
  slotLabel.className = 'eyebrow'
  slotLabel.textContent = 'SCHEDULE & SHOP LOCATION'
  const dateStrong = document.createElement('strong')
  dateStrong.textContent = formatRepairAppointmentDate(appointment.appointment_date)
  const timeP = document.createElement('p')
  timeP.textContent = `${formatRepairTimeWindow(appointment.start_time, appointment.end_time)} (Asia/Kolkata)`
  const locP = document.createElement('p')
  locP.textContent =
    storeConfig?.store_pickup_location ||
    'ISRA MOBILES Repair Desk — bring your device and appointment reference.'
  const mapLink = document.createElement('a')
  mapLink.href = storeConfig?.store_pickup_map_url || DEFAULT_STORE_MAP_URL
  mapLink.target = '_blank'
  mapLink.rel = 'noopener noreferrer'
  mapLink.className = 'pickup-map-link repair-detail-map-link'
  mapLink.textContent = 'Open Store Location in Google Maps ↗'
  slotBox.append(slotLabel, dateStrong, timeP, locP, mapLink)

  const priceBox = document.createElement('div')
  priceBox.className = 'confirmation-detail-box'
  const priceLabel = document.createElement('span')
  priceLabel.className = 'eyebrow'
  priceLabel.textContent = 'SAVED PRICING SNAPSHOT'
  const priceSummary = getAppointmentPriceSummary(appointment)
  const priceStrong = document.createElement('strong')
  priceStrong.className = 'tabular-nums'
  priceStrong.textContent = `${priceSummary.primaryText} (${priceSummary.badgeText})`
  priceBox.append(priceLabel, priceStrong)
  if (appointment.pricing_description) {
    const pDesc = document.createElement('p')
    pDesc.textContent = appointment.pricing_description
    priceBox.append(pDesc)
  }
  const specs = buildConfirmedSpecsText(appointment)
  if (specs.length > 0) {
    const pSpecs = document.createElement('p')
    pSpecs.textContent = specs.join(' · ')
    priceBox.append(pSpecs)
  }

  detailsGrid.append(deviceBox, slotBox, priceBox)

  if (appointment.status === 'cancelled' && (appointment.cancellation_reason || appointment.cancelled_at)) {
    const cancelInfoBox = document.createElement('div')
    cancelInfoBox.className = 'confirmation-detail-box'
    const cLabel = document.createElement('span')
    cLabel.className = 'eyebrow'
    cLabel.textContent = 'CANCELLATION DETAILS'
    cancelInfoBox.append(cLabel)
    if (appointment.cancellation_reason) {
      const cReason = document.createElement('p')
      cReason.textContent = `Reason: ${appointment.cancellation_reason}`
      cancelInfoBox.append(cReason)
    }
    if (appointment.cancelled_at) {
      const dt = new Date(appointment.cancelled_at)
      const cTime = document.createElement('p')
      cTime.textContent = Number.isNaN(dt.getTime())
        ? ''
        : `Cancelled on ${dt.toLocaleString('en-IN')}`
      if (cTime.textContent) cancelInfoBox.append(cTime)
    }
    detailsGrid.append(cancelInfoBox)
  }

  const disclaimer = document.createElement('p')
  disclaimer.className = 'repair-booking-disclaimer'
  disclaimer.textContent = getAppointmentPricingDisclaimer(appointment.price_type)

  card.append(header, detailsGrid, disclaimer)

  const canCancel =
    appointment.status === 'pending' || appointment.status === 'confirmed'

  if (canCancel) {
    if (cancelState?.open) {
      const confirmBox = document.createElement('div')
      confirmBox.className = 'repair-cancel-confirm-box'
      confirmBox.setAttribute('role', 'region')
      confirmBox.setAttribute('aria-label', 'Confirm appointment cancellation')

      const cTitle = document.createElement('h3')
      cTitle.textContent = 'Cancel this repair appointment?'
      const cText = document.createElement('p')
      cText.textContent =
        'Cancelling releases your reserved repair desk slot for other customers and cannot be undone.'

      if (cancelState.error) {
        const errEl = document.createElement('div')
        errEl.className = 'auth-message is-error'
        errEl.setAttribute('role', 'alert')
        errEl.textContent = cancelState.error
        confirmBox.append(errEl)
      }

      const reasonField = document.createElement('div')
      reasonField.className = 'form-field'
      const reasonLabel = document.createElement('label')
      reasonLabel.setAttribute('for', 'repairCancelReasonInput')
      reasonLabel.textContent = 'Cancellation Reason (Optional)'
      const reasonInput = document.createElement('textarea')
      reasonInput.id = 'repairCancelReasonInput'
      reasonInput.rows = 2
      reasonInput.maxLength = 500
      reasonInput.value = cancelState.reason || ''
      reasonInput.placeholder = 'Optional note (e.g., Need to reschedule for next week)'
      reasonInput.addEventListener('input', (evt) => onReasonChange?.(evt.target.value))
      reasonField.append(reasonLabel, reasonInput)

      const cancelActions = document.createElement('div')
      cancelActions.className = 'confirmation-actions'

      const confirmCancelBtn = document.createElement('button')
      confirmCancelBtn.type = 'button'
      confirmCancelBtn.id = 'confirmRepairCancelBtn'
      confirmCancelBtn.className = 'button button-danger'
      confirmCancelBtn.disabled = Boolean(cancelState.submitting)
      confirmCancelBtn.textContent = cancelState.submitting
        ? 'Cancelling Appointment…'
        : 'Confirm Cancellation'
      confirmCancelBtn.addEventListener('click', () => onConfirmCancel?.())

      const keepBtn = document.createElement('button')
      keepBtn.type = 'button'
      keepBtn.id = 'keepRepairApptBtn'
      keepBtn.className = 'button button-light'
      keepBtn.disabled = Boolean(cancelState.submitting)
      keepBtn.textContent = 'Keep Appointment'
      keepBtn.addEventListener('click', () => onCloseCancel?.())

      cancelActions.append(confirmCancelBtn, keepBtn)
      confirmBox.append(cTitle, cText, reasonField, cancelActions)
      card.append(confirmBox)
    }
  }

  const footerActions = document.createElement('div')
  footerActions.className = 'confirmation-actions'

  const backLink = document.createElement('a')
  backLink.href = '/my-repair-appointments/'
  backLink.className = 'button button-light'
  backLink.textContent = '← All Repair Appointments'

  const bookNewLink = document.createElement('a')
  bookNewLink.href = '/repairs/'
  bookNewLink.className = 'button button-dark'
  bookNewLink.textContent = 'Book Another Repair ↗'

  footerActions.append(backLink, bookNewLink)

  if (canCancel && !cancelState?.open) {
    const startCancelBtn = document.createElement('button')
    startCancelBtn.type = 'button'
    startCancelBtn.id = 'openRepairCancelBtn'
    startCancelBtn.className = 'button button-light-danger'
    startCancelBtn.textContent = 'Cancel Appointment'
    startCancelBtn.addEventListener('click', () => onOpenCancel?.())
    footerActions.append(startCancelBtn)
  }

  card.append(footerActions)
  container.append(card)
}
