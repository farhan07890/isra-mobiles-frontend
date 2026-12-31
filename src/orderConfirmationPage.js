import './style.css'
import { initAuthNavbar } from './auth.js'
import { initCartSync } from './cart.js'
import {
  formatPickupDateDisplay,
  formatPickupTime12h,
  loadConfirmedOrder,
  saveConfirmedOrder,
} from './checkoutHelpers.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import {
  fetchOrderPaymentStatus,
  renderManualUpiSection,
  runRazorpayCheckoutFlow,
  submitManualUpiUtr,
} from './paymentHelpers.js'
import { formatPrice, formatVariantLabel } from './productVariants.js'
import { getCustomerOrderLifecycleBanner } from './orderTracking.js'

function buildConfirmedItemRow(item) {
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
  title.textContent = item.product_name

  const variantMeta = document.createElement('span')
  variantMeta.className = 'checkout-summary-item-meta'
  variantMeta.textContent = formatVariantLabel({
    attributes: item.variant_attributes,
    sku: item.variant_sku,
  })

  const priceMeta = document.createElement('span')
  priceMeta.className = 'checkout-summary-item-meta'
  priceMeta.textContent = `Qty ${item.quantity} × ${formatPrice(item.unit_price)}`

  info.append(title, variantMeta, priceMeta)

  const lineSubtotal = document.createElement('span')
  lineSubtotal.className = 'checkout-summary-item-subtotal'
  lineSubtotal.textContent = formatPrice(item.line_subtotal)

  row.append(imgBox, info, lineSubtotal)
  return row
}

export function renderOrderConfirmation(
  container,
  order,
  {
    onlinePaymentEnabled = false,
    merchantUpiQr = null,
    latestManualUpi = null,
    runCheckoutFlow = runRazorpayCheckoutFlow,
    submitManualUpiFn = submitManualUpiUtr,
  } = {}
) {
  if (!container) {
    return
  }

  container.replaceChildren()

  if (!order) {
    const emptyState = document.createElement('div')
    emptyState.className = 'cart-empty-state'

    const eyebrow = document.createElement('span')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'ORDER CONFIRMATION'

    const heading = document.createElement('h2')
    heading.textContent = 'No recent order found.'

    const copy = document.createElement('p')
    copy.textContent =
      'If you just placed an order in another tab or cleared session data, return to the store to continue browsing.'

    const homeLink = document.createElement('a')
    homeLink.href = '/'
    homeLink.className = 'button button-dark'
    homeLink.textContent = 'Back to store ↗'

    emptyState.append(eyebrow, heading, copy, homeLink)
    container.append(emptyState)
    return
  }

  const card = document.createElement('div')
  card.className = 'confirmation-card'

  const header = document.createElement('div')
  header.className = 'confirmation-header'

  const badge = document.createElement('div')
  badge.className = 'confirmation-badge'
  const dot = document.createElement('span')
  dot.className = 'note-dot'
  badge.append(dot, 'Order Placed')

  const heading = document.createElement('h1')
  heading.textContent = 'Thank you for your order.'

  const orderNumberLine = document.createElement('p')
  orderNumberLine.className = 'confirmation-order-number'
  orderNumberLine.textContent = 'Order Number: '
  const orderNumberStrong = document.createElement('strong')
  orderNumberStrong.textContent = order.order_number
  orderNumberLine.append(orderNumberStrong)

  const statusRow = document.createElement('div')
  statusRow.className = 'confirmation-status-row'

  const orderStatusPill = document.createElement('span')
  orderStatusPill.className = 'confirmation-status-pill'
  orderStatusPill.textContent = `Order Status: ${order.order_status_display || order.order_status}`

  const paymentStatusPill = document.createElement('span')
  const payStatus = String(order.payment_status || 'pending').toLowerCase()
  const payTone =
    payStatus === 'paid'
      ? 'success'
      : payStatus === 'failed'
        ? 'danger'
        : payStatus === 'pending_verification'
          ? 'active'
          : 'neutral'
  paymentStatusPill.className = `confirmation-status-pill is-tone-${payTone}`
  paymentStatusPill.textContent = `Payment Status: ${order.payment_status_display || order.payment_status}`

  statusRow.append(orderStatusPill, paymentStatusPill)
  if (order.payment_reconciliation_required) {
    const recPill = document.createElement('span')
    recPill.className = 'confirmation-status-pill is-tone-danger'
    recPill.textContent = 'Payment Under Review'
    statusRow.append(recPill)
  } else if (order.payment_outcome_unknown) {
    const unkPill = document.createElement('span')
    unkPill.className = 'confirmation-status-pill is-tone-active'
    unkPill.textContent = 'Payment Confirmation Pending'
    statusRow.append(unkPill)
  }

  header.append(badge, heading, orderNumberLine, statusRow)

  if (
    order.payment_reconciliation_required ||
    order.payment_outcome_unknown ||
    (order.order_status === 'cancelled' && order.is_expired)
  ) {
    const lifecycleMeta = getCustomerOrderLifecycleBanner(order)
    const lifecycleBanner = document.createElement('div')
    lifecycleBanner.className = `tracking-status-banner is-tone-${lifecycleMeta.tone}`
    lifecycleBanner.setAttribute('role', 'status')
    const lbTitle = document.createElement('strong')
    lbTitle.textContent = lifecycleMeta.label
    const lbText = document.createElement('p')
    lbText.textContent = lifecycleMeta.message
    lifecycleBanner.append(lbTitle, lbText)
    header.append(lifecycleBanner)
  }

  const detailsGrid = document.createElement('div')
  detailsGrid.className = 'confirmation-details-grid'

  const customerBox = document.createElement('div')
  customerBox.className = 'confirmation-detail-box'
  const customerLabel = document.createElement('span')
  customerLabel.className = 'eyebrow'
  customerLabel.textContent = 'CUSTOMER'
  const customerName = document.createElement('strong')
  customerName.textContent = order.customer_name
  const customerMobile = document.createElement('p')
  customerMobile.textContent = `Mobile: ${order.customer_mobile}`
  customerBox.append(customerLabel, customerName, customerMobile)
  if (order.customer_email) {
    const customerEmail = document.createElement('p')
    customerEmail.textContent = `Email: ${order.customer_email}`
    customerBox.append(customerEmail)
  }

  const fulfilmentBox = document.createElement('div')
  fulfilmentBox.className = 'confirmation-detail-box'
  const fulfilmentLabel = document.createElement('span')
  fulfilmentLabel.className = 'eyebrow'
  fulfilmentLabel.textContent = 'FULFILMENT'
  const fulfilmentTitle = document.createElement('strong')
  fulfilmentTitle.textContent =
    order.fulfilment_method_display ||
    (order.fulfilment_method === 'store_pickup'
      ? 'Store Pickup'
      : 'Home Delivery')
  fulfilmentBox.append(fulfilmentLabel, fulfilmentTitle)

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
      const noteLine = document.createElement('p')
      noteLine.textContent = `Note: ${order.pickup_note}`
      fulfilmentBox.append(noteLine)
    }
  } else {
    const line1 = document.createElement('p')
    line1.textContent = [order.building_details, order.street_locality]
      .filter(Boolean)
      .join(', ')
    const line2 = document.createElement('p')
    line2.textContent = [order.area, order.city, order.state]
      .filter(Boolean)
      .join(', ')
    const pinLine = document.createElement('p')
    pinLine.textContent = order.pin_code ? `PIN Code: ${order.pin_code}` : ''
    fulfilmentBox.append(line1, line2)
    if (pinLine.textContent) fulfilmentBox.append(pinLine)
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
    itemsList.append(buildConfirmedItemRow(item))
  })
  itemsSection.append(itemsHeading, itemsList)

  const totals = document.createElement('div')
  totals.className = 'checkout-totals confirmation-totals'

  const subRow = document.createElement('div')
  subRow.className = 'cart-summary-row'
  subRow.innerHTML = '<span>Subtotal</span>'
  const subVal = document.createElement('span')
  subVal.textContent = formatPrice(order.subtotal)
  subRow.append(subVal)

  const delRow = document.createElement('div')
  delRow.className = 'cart-summary-row'
  delRow.innerHTML = '<span>Delivery Charge</span>'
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
  delRow.append(delVal)

  const totRow = document.createElement('div')
  totRow.className = 'cart-summary-row cart-summary-total'
  totRow.innerHTML = '<span>Order Total</span>'
  const totVal = document.createElement('strong')
  totVal.textContent = formatPrice(order.total)
  totRow.append(totVal)

  totals.append(subRow, delRow, totRow)

  const actions = document.createElement('div')
  actions.className = 'confirmation-actions'

  const canPayOnline =
    onlinePaymentEnabled &&
    order.payment_method === 'razorpay' &&
    payStatus !== 'paid' &&
    order.order_status !== 'cancelled' &&
    (!order.payment_expires_at ||
      Date.now() < new Date(order.payment_expires_at).getTime())

  let paymentFeedbackBox = null
  if (canPayOnline) {
    const isUnknownOutcome = Boolean(order.payment_outcome_unknown)
    paymentFeedbackBox = document.createElement('div')
    paymentFeedbackBox.className = isUnknownOutcome
      ? 'payment-status-banner is-state-unknown'
      : 'payment-status-banner is-state-info'
    paymentFeedbackBox.setAttribute('role', 'status')
    paymentFeedbackBox.textContent = isUnknownOutcome
      ? getCustomerOrderLifecycleBanner(order).message
      : payStatus === 'failed'
        ? `Previous payment attempt failed. Payable amount: ${formatPrice(order.total)}.`
        : `Online payment pending. Payable amount: ${formatPrice(order.total)}.`

    const payNowButton = document.createElement('button')
    payNowButton.type = 'button'
    payNowButton.id = 'confirmationPayOnlineButton'
    payNowButton.className = 'button button-dark'
    payNowButton.disabled = isUnknownOutcome
    payNowButton.textContent = isUnknownOutcome
      ? 'Check Payment Status First'
      : payStatus === 'failed'
        ? `Retry Online Payment (${formatPrice(order.total)})`
        : `Pay Online Now (${formatPrice(order.total)})`

    const checkStatusBtn = document.createElement('button')
    checkStatusBtn.type = 'button'
    checkStatusBtn.id = 'confirmationCheckPaymentStatusButton'
    checkStatusBtn.className = 'button button-light'
    checkStatusBtn.textContent = 'Check Payment Status'
    checkStatusBtn.hidden = !isUnknownOutcome

    let inFlight = false
    checkStatusBtn.addEventListener('click', async () => {
      if (inFlight) return
      inFlight = true
      checkStatusBtn.disabled = true
      checkStatusBtn.textContent = 'Checking status...'

      const statusRes = await fetchOrderPaymentStatus(order.order_number, {
        guestToken: order.guest_access_token || '',
      })
      inFlight = false
      checkStatusBtn.disabled = false
      checkStatusBtn.textContent = 'Check Payment Status'

      if (!statusRes.ok || !statusRes.data) {
        paymentFeedbackBox.className = 'payment-status-banner is-state-unknown'
        paymentFeedbackBox.textContent =
          'Unable to verify latest payment status right now. Do not pay twice — check again shortly.'
        return
      }

      const sd = statusRes.data
      if (sd.payment_status === 'paid') {
        const merged = {
          ...order,
          payment_status: 'paid',
          payment_status_display: sd.payment_status_display || 'Paid',
          order_status: sd.order_status || order.order_status,
          order_status_display: sd.order_status_display || order.order_status_display,
          payment_outcome_unknown: false,
        }
        saveConfirmedOrder(merged)
        renderOrderConfirmation(container, merged, {
          onlinePaymentEnabled,
          merchantUpiQr,
          latestManualUpi,
          runCheckoutFlow,
          submitManualUpiFn,
        })
        return
      }

      if (sd.payment_outcome_unknown || sd.latest_attempt?.is_outcome_unknown) {
        paymentFeedbackBox.className = 'payment-status-banner is-state-unknown'
        paymentFeedbackBox.textContent =
          'Payment confirmation is still awaiting gateway verification. Do not pay twice — check again shortly.'
        payNowButton.disabled = true
        payNowButton.textContent = 'Check Payment Status First'
        return
      }

      paymentFeedbackBox.className = 'payment-status-banner is-state-info'
      paymentFeedbackBox.textContent =
        'No completed payment was found. You may safely click Pay Online Now below.'
      payNowButton.disabled = false
      payNowButton.textContent = `Pay Online Now (${formatPrice(order.total)})`
    })

    payNowButton.addEventListener('click', async () => {
      if (inFlight) return
      inFlight = true
      const result = await runCheckoutFlow({
        orderNumber: order.order_number,
        guestToken: order.guest_access_token || '',
        description: `ISRA MOBILES Order ${order.order_number}`,
        onStatusChange: (update) => {
          paymentFeedbackBox.className = `payment-status-banner is-state-${update.state || 'info'}`
          paymentFeedbackBox.textContent = update.message || ''
          if (
            update.state === 'initiating' ||
            update.state === 'verifying' ||
            update.state === 'checkout_open'
          ) {
            payNowButton.disabled = true
            payNowButton.textContent =
              update.state === 'verifying' ? 'Verifying Payment...' : 'Payment In Progress...'
            checkStatusBtn.hidden = true
          } else if (update.state === 'expired') {
            payNowButton.disabled = true
            payNowButton.textContent = 'Payment Window Expired'
            checkStatusBtn.hidden = false
          } else if (
            update.state === 'unknown' ||
            update.state === 'verify_failed' ||
            update.state === 'authorized'
          ) {
            payNowButton.disabled = true
            payNowButton.textContent = 'Check Payment Status First'
            checkStatusBtn.hidden = false
          } else if (update.state !== 'captured') {
            payNowButton.disabled = false
            checkStatusBtn.hidden = false
            payNowButton.textContent = `Retry Online Payment (${formatPrice(order.total)})`
          }
        },
      })
      inFlight = false

      if (result?.order) {
        const merged = {
          ...result.order,
          ...(order.guest_access_token
            ? { guest_access_token: order.guest_access_token }
            : {}),
        }
        saveConfirmedOrder(merged)
        renderOrderConfirmation(container, merged, {
          onlinePaymentEnabled,
          runCheckoutFlow,
        })
      }
    })

    actions.append(payNowButton, checkStatusBtn)
  }

  const continueBtn = document.createElement('a')
  continueBtn.href = '/'
  continueBtn.className = canPayOnline ? 'button button-light' : 'button button-dark'
  continueBtn.textContent = 'Continue shopping ↗'
  actions.append(continueBtn)

  card.append(header, detailsGrid, itemsSection, totals)

  const manualUpiSection = renderManualUpiSection(order, {
    merchantUpiQr: merchantUpiQr || order.merchant_upi_qr || null,
    latestManualUpi: latestManualUpi || order.latest_manual_upi || null,
    guestToken: order.guest_access_token || '',
    submitFn: submitManualUpiFn,
    onOrderUpdated: (res) => {
      const updatedOrder = res?.order || order
      const merged = {
        ...updatedOrder,
        ...(order.guest_access_token
          ? { guest_access_token: order.guest_access_token }
          : {}),
      }
      saveConfirmedOrder(merged)
      renderOrderConfirmation(container, merged, {
        onlinePaymentEnabled,
        merchantUpiQr: res?.merchantUpiQr || merchantUpiQr || merged.merchant_upi_qr,
        latestManualUpi:
          res?.manualUpiPayment || merged.latest_manual_upi || null,
        runCheckoutFlow,
        submitManualUpiFn,
      })
    },
  })
  if (manualUpiSection) {
    card.append(manualUpiSection)
  }

  if (paymentFeedbackBox) {
    card.append(paymentFeedbackBox)
  }
  card.append(actions)
  container.append(card)
}

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section confirmation-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <span>Order Confirmation</span>
        </nav>

        <div id="orderConfirmationContent"></div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)
    initCartSync()
    initAuthNavbar(document)

    const params = new URLSearchParams(window.location.search || '')
    const orderNumber = params.get('order') || ''
    const cachedOrder = loadConfirmedOrder(orderNumber)
    const content = document.querySelector('#orderConfirmationContent')
    renderOrderConfirmation(content, cachedOrder)

    if (orderNumber && typeof fetch === 'function') {
      fetchOrderPaymentStatus(orderNumber, {
        guestToken: cachedOrder?.guest_access_token || '',
      }).then((res) => {
        if (res.ok && res.data?.order) {
          const merged = {
            ...res.data.order,
            ...(cachedOrder?.guest_access_token
              ? { guest_access_token: cachedOrder.guest_access_token }
              : {}),
          }
          saveConfirmedOrder(merged)
          renderOrderConfirmation(content, merged, {
            onlinePaymentEnabled: Boolean(res.data.online_payment_enabled),
            merchantUpiQr: res.data.merchant_upi_qr || merged.merchant_upi_qr || null,
            latestManualUpi:
              res.data.latest_manual_upi || merged.latest_manual_upi || null,
          })
        }
      })
    }
  }
}
