import {
  buildLoginRedirectUrl,
  cancelMyOrder,
  extractApiError,
  fetchMyOrderDetail,
  fetchMyOrders,
  initAuthNavbar,
} from './auth.js'
import { initCartSync } from './cart.js'
import {
  formatPickupDateDisplay,
  formatPickupTime12h,
} from './checkoutHelpers.js'
import {
  renderAccountSectionNav,
  renderSiteFooter,
  renderSubpageHeader,
  setupNavbarMenu,
} from './navbar.js'
import {
  buildTrackingTimeline,
  formatOrderDateTime,
  getCustomerOrderLifecycleBanner,
  getOrderStatusMeta,
} from './orderTracking.js'
import { renderManualUpiSection } from './paymentHelpers.js'
import { formatPrice, formatVariantLabel } from './productVariants.js'

export function parseMyOrdersRoute(pathname = '/') {
  const cleaned = String(pathname || '/').replace(/\/+$/, '') || '/'
  if (cleaned === '/my-orders') {
    return { mode: 'list', orderNumber: '' }
  }

  const prefix = '/my-orders/'
  if (cleaned.startsWith(prefix)) {
    const segment = cleaned.slice(prefix.length).split('/')[0]
    if (segment) {
      let decoded = segment
      try {
        decoded = decodeURIComponent(segment)
      } catch {
        decoded = segment
      }
      return {
        mode: 'detail',
        orderNumber: decoded,
      }
    }
  }

  return { mode: 'list', orderNumber: '' }
}

export function formatOrderDate(isoString) {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function formatItemSummaryLine(order) {
  const summary = Array.isArray(order.item_summary) ? order.item_summary : []
  if (summary.length === 0) {
    const count = Number(order.item_count) || 0
    return count === 1 ? '1 item' : `${count} items`
  }

  const first = summary[0]
  const label = formatVariantLabel({
    attributes: first.variant_attributes,
    sku: first.variant_sku,
  })
  const firstText = `${first.product_name} (${label}) × ${first.quantity}`
  if (summary.length === 1) {
    return firstText
  }
  return `${firstText} + ${summary.length - 1} more item(s)`
}

function renderLoadingState(container, message = 'Loading your orders...') {
  container.replaceChildren()
  const box = document.createElement('div')
  box.className = 'orders-state-box'
  const text = document.createElement('p')
  text.textContent = message
  box.append(text)
  container.append(box)
}

function renderErrorState(container, message, onRetry = null, backHref = '/account/') {
  container.replaceChildren()
  const box = document.createElement('div')
  box.className = 'orders-state-box is-error'

  const eyebrow = document.createElement('span')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = 'UNABLE TO LOAD'

  const heading = document.createElement('h2')
  heading.textContent = 'Something went wrong.'

  const copy = document.createElement('p')
  copy.textContent = message

  const actions = document.createElement('div')
  actions.className = 'orders-state-actions'

  if (typeof onRetry === 'function') {
    const retryBtn = document.createElement('button')
    retryBtn.type = 'button'
    retryBtn.className = 'button button-dark'
    retryBtn.textContent = 'Try again'
    retryBtn.addEventListener('click', onRetry)
    actions.append(retryBtn)
  }

  const backLink = document.createElement('a')
  backLink.href = backHref
  backLink.className = 'button button-light'
  backLink.textContent =
    backHref === '/my-orders/' ? 'Back to My Orders' : 'Back to My Account'
  actions.append(backLink)

  box.append(eyebrow, heading, copy, actions)
  container.append(box)
}

export function renderOrdersList(container, payload, onPageChange) {
  container.replaceChildren()

  const results = Array.isArray(payload?.results) ? payload.results : []
  if (results.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'cart-empty-state'

    const eyebrow = document.createElement('span')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'NO ORDERS YET'

    const heading = document.createElement('h2')
    heading.textContent = "You haven't placed any orders yet."

    const copy = document.createElement('p')
    copy.textContent =
      'Browse our quality-checked smartphones, electronics, and accessories to place your first order.'

    const browseLink = document.createElement('a')
    browseLink.href = '/#latestProducts'
    browseLink.className = 'button button-dark'
    browseLink.textContent = 'Browse products ↗'

    empty.append(eyebrow, heading, copy, browseLink)
    container.append(empty)
    return
  }

  const list = document.createElement('div')
  list.className = 'orders-list'
  list.setAttribute('role', 'list')

  results.forEach((order) => {
    const card = document.createElement('article')
    card.className = 'order-history-card'
    card.setAttribute('role', 'listitem')

    const topRow = document.createElement('div')
    topRow.className = 'order-history-top'

    const identity = document.createElement('div')
    const numberEl = document.createElement('strong')
    numberEl.className = 'order-history-number'
    numberEl.textContent = order.order_number

    const dateEl = document.createElement('span')
    dateEl.className = 'order-history-date'
    dateEl.textContent = formatOrderDate(order.created_at)

    identity.append(numberEl, dateEl)

    const statuses = document.createElement('div')
    statuses.className = 'order-history-statuses'

    const orderStatusBadge = document.createElement('span')
    const listIsExpired = order.order_status === 'cancelled' && Boolean(order.is_expired)
    orderStatusBadge.className = listIsExpired
      ? 'confirmation-status-pill is-tone-danger'
      : 'confirmation-status-pill'
    orderStatusBadge.textContent = listIsExpired
      ? 'Order: Expired & Cancelled'
      : `Order: ${order.order_status_display || order.order_status}`

    const paymentStatusBadge = document.createElement('span')
    paymentStatusBadge.className = 'confirmation-status-pill'
    paymentStatusBadge.textContent = `Payment: ${order.payment_status_display || order.payment_status}`

    statuses.append(orderStatusBadge, paymentStatusBadge)
    if (order.payment_reconciliation_required) {
      const reviewBadge = document.createElement('span')
      reviewBadge.className = 'confirmation-status-pill is-tone-danger'
      reviewBadge.textContent = 'Payment Under Review'
      statuses.append(reviewBadge)
    } else if (order.payment_outcome_unknown) {
      const pendingBadge = document.createElement('span')
      pendingBadge.className = 'confirmation-status-pill is-tone-active'
      pendingBadge.textContent = 'Payment Confirmation Pending'
      statuses.append(pendingBadge)
    }
    topRow.append(identity, statuses)

    const summaryLine = document.createElement('p')
    summaryLine.className = 'order-history-items-preview'
    summaryLine.textContent = formatItemSummaryLine(order)

    const bottomRow = document.createElement('div')
    bottomRow.className = 'order-history-bottom'

    const meta = document.createElement('div')
    meta.className = 'order-history-meta'

    const fulfilmentSpan = document.createElement('span')
    fulfilmentSpan.className = 'order-history-fulfilment'
    const formattedPickupDate = formatPickupDateDisplay(order.pickup_date)
    const formattedPickupTime = formatPickupTime12h(order.pickup_time)
    const baseFulfilment =
      order.fulfilment_method_display ||
      (order.fulfilment_method === 'store_pickup'
        ? 'Store Pickup'
        : 'Home Delivery')
    fulfilmentSpan.textContent =
      order.fulfilment_method === 'store_pickup' && (formattedPickupDate || formattedPickupTime)
        ? [baseFulfilment, formattedPickupDate, formattedPickupTime].filter(Boolean).join(' · ')
        : baseFulfilment

    const totalStrong = document.createElement('strong')
    totalStrong.className = 'order-history-total'
    totalStrong.textContent = formatPrice(order.total)

    meta.append(fulfilmentSpan, totalStrong)

    const detailLink = document.createElement('a')
    detailLink.href = `/my-orders/${encodeURIComponent(order.order_number)}/`
    detailLink.className = 'button button-light order-detail-link'
    detailLink.textContent = 'View Details ↗'

    bottomRow.append(meta, detailLink)
    card.append(topRow, summaryLine, bottomRow)
    list.append(card)
  })

  container.append(list)

  const currentPage = Number(payload.page) || 1
  const totalPages = Number(payload.total_pages) || 1
  const hasPrev = Boolean(payload.previous)
  const hasNext = Boolean(payload.next)

  if (totalPages > 1 || hasPrev || hasNext) {
    const pagination = document.createElement('nav')
    pagination.className = 'orders-pagination'
    pagination.setAttribute('aria-label', 'Order history pagination')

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

export function renderOrderDetail(
  container,
  order,
  {
    cancelFn = cancelMyOrder,
    fetchDetailFn = fetchMyOrderDetail,
    noticeMessage = '',
    noticeTone = 'success',
  } = {}
) {
  container.replaceChildren()

  const card = document.createElement('div')
  card.className = 'confirmation-card order-detail-card'

  const header = document.createElement('div')
  header.className = 'confirmation-header'

  const eyebrow = document.createElement('span')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = 'ORDER DETAILS'

  const heading = document.createElement('h1')
  heading.textContent = order.order_number

  const placedDate = document.createElement('p')
  placedDate.className = 'confirmation-order-number'
  const formattedDate = formatOrderDate(order.created_at)
  placedDate.textContent = formattedDate
    ? `Placed on ${formattedDate}`
    : 'Order summary'

  const statusRow = document.createElement('div')
  statusRow.className = 'confirmation-status-row'

  const lifecycleMeta = getCustomerOrderLifecycleBanner(order)
  const rawOrderStatusMeta = getOrderStatusMeta(
    order.order_status,
    order.order_status_display
  )

  const orderStatusPill = document.createElement('span')
  const orderPillTone =
    order.order_status === 'cancelled' && order.is_expired
      ? 'danger'
      : rawOrderStatusMeta.tone
  orderStatusPill.className = `confirmation-status-pill is-tone-${orderPillTone}`
  orderStatusPill.textContent =
    order.order_status === 'cancelled' && order.is_expired
      ? 'Order Status: Expired & Cancelled'
      : `Order Status: ${rawOrderStatusMeta.label}`

  const paymentStatusBadgeClass =
    order.payment_status === 'paid'
      ? 'confirmation-status-pill is-tone-success'
      : order.payment_status === 'failed'
        ? 'confirmation-status-pill is-tone-danger'
        : order.payment_status === 'pending_verification'
          ? 'confirmation-status-pill is-tone-active'
          : 'confirmation-status-pill'

  const paymentStatusPill = document.createElement('span')
  paymentStatusPill.className = paymentStatusBadgeClass
  paymentStatusPill.textContent = `Payment Status: ${order.payment_status_display || order.payment_status}`

  statusRow.append(orderStatusPill, paymentStatusPill)
  if (order.payment_reconciliation_required) {
    const recPill = document.createElement('span')
    recPill.className = 'confirmation-status-pill is-tone-danger'
    recPill.textContent = 'Payment Under Review'
    statusRow.append(recPill)
  }

  const statusBanner = document.createElement('div')
  statusBanner.id = 'orderLifecycleBanner'
  statusBanner.className = `tracking-status-banner is-tone-${lifecycleMeta.tone}`
  const statusBannerTitle = document.createElement('strong')
  statusBannerTitle.textContent = lifecycleMeta.label
  const statusBannerText = document.createElement('p')
  statusBannerText.textContent = lifecycleMeta.message
  statusBanner.append(statusBannerTitle, statusBannerText)

  if (
    order.order_status === 'pending' &&
    order.payment_status !== 'paid' &&
    order.payment_expires_at &&
    (order.payment_method === 'razorpay' || order.payment_method === 'upi_qr')
  ) {
    const expiryHint = document.createElement('p')
    expiryHint.className = 'order-expiry-hint'
    expiryHint.textContent = `Payment window deadline: ${formatOrderDateTime(order.payment_expires_at)}`
    statusBanner.append(expiryHint)
  }

  header.append(eyebrow, heading, placedDate, statusRow, statusBanner)

  if (noticeMessage) {
    const feedbackBanner = document.createElement('div')
    feedbackBanner.id = 'orderActionFeedbackBanner'
    feedbackBanner.className = `tracking-status-banner is-tone-${noticeTone}`
    feedbackBanner.setAttribute('role', 'status')
    const fbP = document.createElement('p')
    fbP.textContent = noticeMessage
    feedbackBanner.append(fbP)
    header.append(feedbackBanner)
  }

  const timelineSection = document.createElement('section')
  timelineSection.className = 'tracking-timeline-section'
  timelineSection.setAttribute('aria-label', 'Order tracking timeline')

  const timelineHeading = document.createElement('h2')
  timelineHeading.textContent = 'Order Tracking Timeline'
  timelineSection.append(timelineHeading)

  const timelineData = buildTrackingTimeline(order)
  const timelineList = document.createElement('ol')
  timelineList.className = 'tracking-timeline'

  timelineData.entries.forEach((entry) => {
    const item = document.createElement('li')
    item.className = `tracking-timeline-item is-tone-${entry.tone}`
    if (entry.isCurrent) {
      item.classList.add('is-current')
    }

    const dot = document.createElement('span')
    dot.className = 'tracking-timeline-dot'
    dot.setAttribute('aria-hidden', 'true')

    const content = document.createElement('div')
    content.className = 'tracking-timeline-content'

    const topLine = document.createElement('div')
    topLine.className = 'tracking-timeline-top'

    const title = document.createElement('strong')
    title.className = 'tracking-timeline-status'
    title.textContent = entry.label

    const time = document.createElement('span')
    time.className = 'tracking-timeline-time'
    time.textContent = entry.timestampText || 'Recorded'

    topLine.append(title, time)

    const message = document.createElement('p')
    message.className = 'tracking-timeline-message'
    if (entry.isCustomerNote) {
      message.classList.add('is-customer-note')
    }
    message.textContent = entry.message

    content.append(topLine, message)
    item.append(dot, content)
    timelineList.append(item)
  })

  timelineSection.append(timelineList)

  if (!timelineData.hasHistory) {
    const legacyNote = document.createElement('p')
    legacyNote.className = 'tracking-legacy-note'
    legacyNote.textContent =
      'Detailed step-by-step history is not available for this earlier order.'
    timelineSection.append(legacyNote)
  }

  const detailsGrid = document.createElement('div')
  detailsGrid.className = 'confirmation-details-grid'

  const customerBox = document.createElement('div')
  customerBox.className = 'confirmation-detail-box'
  const custEyebrow = document.createElement('span')
  custEyebrow.className = 'eyebrow'
  custEyebrow.textContent = 'CUSTOMER'
  const custName = document.createElement('strong')
  custName.textContent = order.customer_name
  const custMobile = document.createElement('p')
  custMobile.textContent = `Mobile: ${order.customer_mobile}`
  customerBox.append(custEyebrow, custName, custMobile)
  if (order.customer_email) {
    const custEmail = document.createElement('p')
    custEmail.textContent = `Email: ${order.customer_email}`
    customerBox.append(custEmail)
  }

  const fulfilmentBox = document.createElement('div')
  fulfilmentBox.className = 'confirmation-detail-box'
  const fulEyebrow = document.createElement('span')
  fulEyebrow.className = 'eyebrow'
  fulEyebrow.textContent = 'FULFILMENT'
  const fulTitle = document.createElement('strong')
  fulTitle.textContent =
    order.fulfilment_method_display ||
    (order.fulfilment_method === 'store_pickup'
      ? 'Store Pickup'
      : 'Home Delivery')
  fulfilmentBox.append(fulEyebrow, fulTitle)

  if (order.fulfilment_method === 'store_pickup') {
    const pickupNote = document.createElement('p')
    pickupNote.textContent =
      order.pickup_location ||
      'Collect in person from ISRA MOBILES.'
    fulfilmentBox.append(pickupNote)

    const mapLink = document.createElement('a')
    mapLink.href =
      order.store_pickup_map_url ||
      'https://maps.app.goo.gl/PguY9VrjvK2APnUy8?g_st=ac'
    mapLink.target = '_blank'
    mapLink.rel = 'noopener noreferrer'
    mapLink.className = 'pickup-map-link'
    mapLink.textContent = 'Open Store Location in Google Maps ↗'
    fulfilmentBox.append(mapLink)

    const formattedDate = formatPickupDateDisplay(order.pickup_date)
    const formattedTime = formatPickupTime12h(order.pickup_time)
    if (formattedDate || formattedTime) {
      const scheduleLine = document.createElement('p')
      scheduleLine.textContent = [
        formattedDate ? `Scheduled Date: ${formattedDate}` : '',
        formattedTime ? `Timing: ${formattedTime}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
      fulfilmentBox.append(scheduleLine)
    }

    if (order.pickup_note) {
      const customerPickupNote = document.createElement('p')
      customerPickupNote.textContent = `Note: ${order.pickup_note}`
      fulfilmentBox.append(customerPickupNote)
    }
  } else {
    const addr1 = document.createElement('p')
    addr1.textContent = [order.building_details, order.street_locality]
      .filter(Boolean)
      .join(', ')
    const addr2 = document.createElement('p')
    addr2.textContent = [order.area, order.city, order.state]
      .filter(Boolean)
      .join(', ')
    fulfilmentBox.append(addr1, addr2)
    if (order.pin_code) {
      const pinLine = document.createElement('p')
      pinLine.textContent = `PIN Code: ${order.pin_code}`
      fulfilmentBox.append(pinLine)
    }
    if (order.delivery_zone_name) {
      const zoneLine = document.createElement('p')
      zoneLine.textContent = `Delivery Zone: ${order.delivery_zone_name}`
      fulfilmentBox.append(zoneLine)
    }
    if (order.delivery_instructions) {
      const notes = document.createElement('p')
      notes.textContent = `Instructions: ${order.delivery_instructions}`
      fulfilmentBox.append(notes)
    }
  }

  detailsGrid.append(customerBox, fulfilmentBox)

  const itemsSection = document.createElement('div')
  itemsSection.className = 'confirmation-items-section'
  const itemsHeading = document.createElement('h2')
  itemsHeading.textContent = 'Ordered Items'

  const itemsList = document.createElement('div')
  itemsList.className = 'checkout-summary-items'

  ;(Array.isArray(order.items) ? order.items : []).forEach((item) => {
    const row = document.createElement('div')
    row.className = 'checkout-summary-item'

    const imgBox = document.createElement('div')
    imgBox.className = 'checkout-summary-item-image'
    if (item.product_image) {
      const img = document.createElement('img')
      img.src = item.product_image
      img.alt = item.product_name
      imgBox.append(img)
    } else {
      const placeholder = document.createElement('span')
      placeholder.className = 'cart-item-no-image'
      placeholder.textContent = 'No image'
      imgBox.append(placeholder)
    }

    const info = document.createElement('div')
    info.className = 'checkout-summary-item-info'

    const title = document.createElement('strong')
    title.className = 'checkout-summary-item-title'
    if (item.product_slug) {
      const link = document.createElement('a')
      link.href = `/products/${encodeURIComponent(item.product_slug)}/`
      link.textContent = item.product_name
      title.append(link)
    } else {
      title.textContent = item.product_name
    }

    const variantMeta = document.createElement('span')
    variantMeta.className = 'checkout-summary-item-meta'
    variantMeta.textContent = formatVariantLabel({
      attributes: item.variant_attributes,
      sku: item.variant_sku,
    })

    const qtyMeta = document.createElement('span')
    qtyMeta.className = 'checkout-summary-item-meta'
    qtyMeta.textContent = `Qty ${item.quantity} × ${formatPrice(item.unit_price)}`

    info.append(title, variantMeta, qtyMeta)

    const subtotal = document.createElement('span')
    subtotal.className = 'checkout-summary-item-subtotal'
    subtotal.textContent = formatPrice(item.line_subtotal)

    row.append(imgBox, info, subtotal)
    itemsList.append(row)
  })

  itemsSection.append(itemsHeading, itemsList)

  const totals = document.createElement('div')
  totals.className = 'checkout-totals confirmation-totals'

  const subRow = document.createElement('div')
  subRow.className = 'cart-summary-row'
  const subLabel = document.createElement('span')
  subLabel.textContent = 'Subtotal'
  const subVal = document.createElement('span')
  subVal.textContent = formatPrice(order.subtotal)
  subRow.append(subLabel, subVal)

  const delRow = document.createElement('div')
  delRow.className = 'cart-summary-row'
  const delLabel = document.createElement('span')
  delLabel.textContent = 'Delivery Charge'
  const delVal = document.createElement('span')
  if (order.fulfilment_method === 'store_pickup') {
    delVal.textContent = '₹0 (Store Pickup)'
  } else if (order.delivery_charge !== null && order.delivery_charge !== undefined) {
    const numCharge = Number.parseFloat(order.delivery_charge)
    delVal.textContent =
      numCharge === 0 ? '₹0 (Free Delivery)' : formatPrice(order.delivery_charge)
  } else {
    delVal.textContent = 'Not yet configured'
  }
  delRow.append(delLabel, delVal)

  const totRow = document.createElement('div')
  totRow.className = 'cart-summary-row cart-summary-total'
  const totLabel = document.createElement('span')
  totLabel.textContent = 'Order Total'
  const totVal = document.createElement('strong')
  totVal.textContent = formatPrice(order.total)
  totRow.append(totLabel, totVal)

  totals.append(subRow, delRow, totRow)

  const actions = document.createElement('div')
  actions.className = 'confirmation-actions'
  const backOrdersBtn = document.createElement('a')
  backOrdersBtn.href = '/my-orders/'
  backOrdersBtn.className = 'button button-light'
  backOrdersBtn.textContent = '← Back to My Orders'
  actions.append(backOrdersBtn)

  let cancelSection = null
  if (order.can_cancel === true) {
    cancelSection = document.createElement('section')
    cancelSection.id = 'orderCancelSection'
    cancelSection.className = 'order-cancel-box'
    cancelSection.setAttribute('aria-label', 'Cancel unpaid order')

    const cancelInfo = document.createElement('div')
    cancelInfo.className = 'order-cancel-copy'
    const cancelTitle = document.createElement('strong')
    cancelTitle.textContent = 'Need to cancel this unpaid order?'
    const cancelDesc = document.createElement('p')
    cancelDesc.textContent =
      'Cancelling releases reserved inventory immediately and closes this order.'
    cancelInfo.append(cancelTitle, cancelDesc)

    const openCancelBtn = document.createElement('button')
    openCancelBtn.type = 'button'
    openCancelBtn.id = 'openCancelOrderButton'
    openCancelBtn.className = 'button button-light order-cancel-trigger-btn'
    openCancelBtn.textContent = 'Cancel Unpaid Order'

    const confirmBox = document.createElement('div')
    confirmBox.id = 'cancelOrderConfirmBox'
    confirmBox.className = 'order-cancel-confirm-panel'
    confirmBox.hidden = true

    const confirmPrompt = document.createElement('p')
    confirmPrompt.className = 'order-cancel-confirm-prompt'
    confirmPrompt.textContent = `Confirm cancelling unpaid order ${order.order_number}? This action cannot be undone.`

    const reasonField = document.createElement('div')
    reasonField.className = 'form-field'
    const reasonLabel = document.createElement('label')
    reasonLabel.setAttribute('for', `cancelReason-${order.order_number}`)
    reasonLabel.textContent = 'Optional reason'
    const reasonInput = document.createElement('input')
    reasonInput.type = 'text'
    reasonInput.id = `cancelReason-${order.order_number}`
    reasonInput.maxLength = 180
    reasonInput.placeholder = 'Optional (e.g. Ordered a different storage option)'
    reasonField.append(reasonLabel, reasonInput)

    const cancelError = document.createElement('div')
    cancelError.id = 'cancelOrderErrorBanner'
    cancelError.className = 'checkout-error-banner'
    cancelError.setAttribute('role', 'alert')
    cancelError.hidden = true

    const confirmActions = document.createElement('div')
    confirmActions.className = 'order-cancel-confirm-actions'

    const confirmBtn = document.createElement('button')
    confirmBtn.type = 'button'
    confirmBtn.id = 'confirmCancelOrderButton'
    confirmBtn.className = 'button button-dark order-cancel-confirm-btn'
    confirmBtn.textContent = 'Confirm Cancellation'

    const abortBtn = document.createElement('button')
    abortBtn.type = 'button'
    abortBtn.id = 'abortCancelOrderButton'
    abortBtn.className = 'button button-light'
    abortBtn.textContent = 'Keep Order'

    confirmActions.append(confirmBtn, abortBtn)
    confirmBox.append(confirmPrompt, reasonField, cancelError, confirmActions)

    let cancelling = false
    openCancelBtn.addEventListener('click', () => {
      confirmBox.hidden = false
      openCancelBtn.hidden = true
      cancelError.hidden = true
      cancelError.textContent = ''
      reasonInput.focus()
    })

    abortBtn.addEventListener('click', () => {
      if (cancelling) return
      confirmBox.hidden = true
      openCancelBtn.hidden = false
      cancelError.hidden = true
      cancelError.textContent = ''
    })

    confirmBtn.addEventListener('click', async () => {
      if (cancelling) return
      cancelling = true
      confirmBtn.disabled = true
      abortBtn.disabled = true
      confirmBtn.textContent = 'Cancelling order...'
      cancelError.hidden = true
      cancelError.textContent = ''

      try {
        const res = await cancelFn(order.order_number, reasonInput.value)
        if (res.status === 401 || res.status === 403) {
          cancelling = false
          confirmBtn.disabled = false
          abortBtn.disabled = false
          confirmBtn.textContent = 'Confirm Cancellation'
          cancelError.hidden = false
          cancelError.textContent =
            'Your sign-in session expired. Please sign in again to cancel this order.'
          return
        }
        if (!res.ok) {
          const msg = extractApiError(
            res.data,
            'This order can no longer be cancelled.'
          )
          const updatedFromServer =
            res.data?.order ||
            (typeof fetchDetailFn === 'function'
              ? await fetchDetailFn(order.order_number)
                  .then((d) => (d.ok ? d.data : null))
                  .catch(() => null)
              : null)
          cancelling = false
          if (updatedFromServer) {
            renderOrderDetail(container, updatedFromServer, {
              cancelFn,
              fetchDetailFn,
              noticeMessage: msg,
              noticeTone: 'danger',
            })
            return
          }
          confirmBtn.disabled = false
          abortBtn.disabled = false
          confirmBtn.textContent = 'Confirm Cancellation'
          cancelError.hidden = false
          cancelError.textContent = msg
          return
        }

        const refreshedOrder =
          res.data?.order ||
          (await fetchDetailFn(order.order_number)
            .then((d) => (d.ok ? d.data : null))
            .catch(() => null))
        cancelling = false
        if (refreshedOrder) {
          renderOrderDetail(container, refreshedOrder, {
            cancelFn,
            fetchDetailFn,
            noticeMessage:
              'Order cancelled and any reserved inventory has been released.',
            noticeTone: 'success',
          })
        } else {
          renderOrderDetail(
            container,
            {
              ...order,
              order_status: 'cancelled',
              order_status_display: 'Cancelled',
              can_cancel: false,
            },
            {
              cancelFn,
              fetchDetailFn,
              noticeMessage:
                'Order cancelled and any reserved inventory has been released.',
              noticeTone: 'success',
            }
          )
        }
      } catch {
        cancelling = false
        confirmBtn.disabled = false
        abortBtn.disabled = false
        confirmBtn.textContent = 'Confirm Cancellation'
        cancelError.hidden = false
        cancelError.textContent =
          'Network error while cancelling your order. Please try again.'
      }
    })

    cancelSection.append(cancelInfo, openCancelBtn, confirmBox)
  }

  const manualUpiSection = renderManualUpiSection(order, {
    merchantUpiQr: order.merchant_upi_qr || null,
    latestManualUpi: order.latest_manual_upi || null,
    onOrderUpdated: (res) => {
      if (res?.order) {
        renderOrderDetail(
          container,
          {
            ...order,
            ...res.order,
            status_history: res.order.status_history || order.status_history,
            merchant_upi_qr: res.merchantUpiQr || order.merchant_upi_qr,
            latest_manual_upi: res.manualUpiPayment || order.latest_manual_upi,
          },
          { cancelFn, fetchDetailFn }
        )
      }
    },
  })

  card.append(
    header,
    timelineSection,
    detailsGrid,
    itemsSection,
    totals,
    ...(manualUpiSection ? [manualUpiSection] : []),
    ...(cancelSection ? [cancelSection] : []),
    actions
  )
  container.append(card)
}

export async function loadMyOrdersView(container, route, currentPath) {
  const loginRedirect = buildLoginRedirectUrl(currentPath)

  if (route.mode === 'detail') {
    renderLoadingState(container, 'Loading order details...')
    try {
      const result = await fetchMyOrderDetail(route.orderNumber)
      if (result.status === 401 || result.status === 403) {
        window.location.href = loginRedirect
        return
      }
      if (!result.ok) {
        const message =
          result.status === 404
            ? 'Order not found or you do not have permission to view it.'
            : extractApiError(result.data, 'Unable to load order details.')
        renderErrorState(
          container,
          message,
          () => loadMyOrdersView(container, route, currentPath),
          '/my-orders/'
        )
        return
      }

      document.title = `Order ${result.data.order_number} | ISRA MOBILES`
      renderOrderDetail(container, result.data)
    } catch {
      renderErrorState(
        container,
        'Unable to connect to the server. Please try again.',
        () => loadMyOrdersView(container, route, currentPath),
        '/my-orders/'
      )
    }
    return
  }

  async function loadPage(pageNumber) {
    renderLoadingState(container, 'Loading your orders...')
    try {
      const result = await fetchMyOrders(pageNumber)
      if (result.status === 401 || result.status === 403) {
        window.location.href = loginRedirect
        return
      }
      if (!result.ok) {
        renderErrorState(
          container,
          extractApiError(result.data, 'Unable to load your orders.'),
          () => loadPage(pageNumber),
          '/account/'
        )
        return
      }

      renderOrdersList(container, result.data, (nextPage) => {
        if (typeof window.history?.pushState === 'function') {
          window.history.pushState(null, '', `/my-orders/?page=${nextPage}`)
        }
        loadPage(nextPage)
      })
    } catch {
      renderErrorState(
        container,
        'Unable to connect to the server. Please try again.',
        () => loadPage(pageNumber),
        '/account/'
      )
    }
  }

  const params = new URLSearchParams(window.location.search || '')
  const initialPage = Math.max(1, Number.parseInt(params.get('page'), 10) || 1)
  await loadPage(initialPage)
}

export function initMyOrdersPage() {
  if (typeof document === 'undefined') return
  const app = document.querySelector('#app')
  if (app) {
    const route = parseMyOrdersRoute(window.location.pathname)
    const currentPath = `${window.location.pathname || '/my-orders/'}${window.location.search || ''}`

    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section orders-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <a href="/account/">My Account</a>
          <span aria-hidden="true">/</span>
          ${
            route.mode === 'detail'
              ? `<a href="/my-orders/">My Orders</a><span aria-hidden="true">/</span><span id="myOrdersBreadcrumbOrderNumber"></span>`
              : `<span>My Orders</span>`
          }
        </nav>

        ${renderAccountSectionNav('orders')}

        ${
          route.mode === 'list'
            ? `<div class="cart-page-header">
                 <div>
                   <span class="eyebrow">ORDER HISTORY</span>
                   <h1>My Orders</h1>
                 </div>
               </div>`
            : '<div class="orders-detail-spacer"></div>'
        }

        <div id="myOrdersContent">
          <div class="orders-state-box">
            <p class="auth-loading">Checking customer session…</p>
          </div>
        </div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)
    initCartSync()

    if (route.mode === 'detail') {
      const breadcrumbOrderEl = document.querySelector(
        '#myOrdersBreadcrumbOrderNumber'
      )
      if (breadcrumbOrderEl) {
        breadcrumbOrderEl.textContent = route.orderNumber
      }
    }

    const content = document.querySelector('#myOrdersContent')
    initAuthNavbar(document).then((customer) => {
      if (!customer) {
        window.location.href = buildLoginRedirectUrl(currentPath)
        return
      }
      loadMyOrdersView(content, route, currentPath)
    })
  }
}

