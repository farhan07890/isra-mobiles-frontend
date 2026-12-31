import './style.css'
import { initAuthNavbar } from './auth.js'
import { resolveApiOrigin, resolveMediaUrl } from './catalogueFilters.js'
import {
  clearCart,
  getCartItemCount,
  getCartItemSubtotal,
  getCartItems,
  initCartSync,
  reconcileCartWithProducts,
} from './cart.js'
import {
  buildOrderPayload,
  calculateCheckoutTotals,
  saveConfirmedOrder,
  validateCheckoutForm,
} from './checkoutHelpers.js'
import { fetchWithCsrfRetry } from './csrf.js'
import {
  mountPickupCalendarWidget,
  mountPickupClockWidget,
} from './pickupScheduler.js'
import { renderIconSvg } from './icons.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import { runRazorpayCheckoutFlow } from './paymentHelpers.js'
import { formatPrice, formatVariantLabel } from './productVariants.js'

const API_ORIGIN = resolveApiOrigin()

const ORDERS_API_BASE = `${API_ORIGIN}/api/orders`
const DEFAULT_STORE_PICKUP_MAP_URL =
  'https://maps.app.goo.gl/PguY9VrjvK2APnUy8?g_st=ac'

function formatErrorValue(value) {
  if (Array.isArray(value)) {
    return value.map(formatErrorValue).filter(Boolean).join(' ')
  }
  if (value && typeof value === 'object') {
    return Object.values(value).map(formatErrorValue).filter(Boolean).join(' ')
  }
  return value ? String(value) : ''
}

function buildSummaryItemRow(item) {
  const row = document.createElement('div')
  row.className = 'checkout-summary-item'

  const productUrl = item.productSlug
    ? `/products/${encodeURIComponent(item.productSlug)}/`
    : ''

  let imgBox
  if (productUrl) {
    imgBox = document.createElement('a')
    imgBox.href = productUrl
    imgBox.className = 'checkout-summary-item-image checkout-summary-item-image-link'
    imgBox.setAttribute('aria-label', `View ${item.productName}`)
  } else {
    imgBox = document.createElement('div')
    imgBox.className = 'checkout-summary-item-image'
  }

  const resolvedImage = resolveMediaUrl(item.productImage, API_ORIGIN)
  if (resolvedImage) {
    const img = document.createElement('img')
    img.src = resolvedImage
    img.alt = item.productName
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
  if (productUrl) {
    const titleLink = document.createElement('a')
    titleLink.href = productUrl
    titleLink.className = 'checkout-summary-item-title-link'
    titleLink.textContent = item.productName
    title.append(titleLink)
  } else {
    title.textContent = item.productName
  }

  const variantText = document.createElement('span')
  variantText.className = 'checkout-summary-item-meta'
  variantText.textContent = formatVariantLabel({
    attributes: item.variantAttributes,
    sku: item.variantSku,
  })

  const qtyPrice = document.createElement('span')
  qtyPrice.className = 'checkout-summary-item-meta'
  qtyPrice.textContent = `Qty ${item.quantity} × ${formatPrice(item.unitPrice)}`

  info.append(title, variantText, qtyPrice)

  const subtotal = document.createElement('span')
  subtotal.className = 'checkout-summary-item-subtotal'
  subtotal.textContent = formatPrice(getCartItemSubtotal(item))

  row.append(imgBox, info, subtotal)
  return row
}

export function renderOnlinePaymentPanel(
  root,
  order,
  { runCheckoutFlow = runRazorpayCheckoutFlow } = {}
) {
  if (!root || !order) return

  root.replaceChildren()

  const panel = document.createElement('section')
  panel.id = 'onlinePaymentPanel'
  panel.className = 'checkout-card payment-pending-panel'

  const eyebrow = document.createElement('span')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = '03 · COMPLETE ONLINE PAYMENT'

  const heading = document.createElement('h2')
  heading.textContent = `Order ${order.order_number} Reserved`

  const amountRow = document.createElement('p')
  amountRow.className = 'payment-payable-summary'
  amountRow.textContent = 'Payable Amount: '
  const amountStrong = document.createElement('strong')
  amountStrong.id = 'onlinePayableAmount'
  amountStrong.textContent = formatPrice(order.total)
  amountRow.append(amountStrong)

  const reserveNote = document.createElement('p')
  reserveNote.className = 'checkout-payment-note'
  reserveNote.textContent =
    'Your order items have been reserved cleanly. Complete payment with Razorpay below — payment will only be marked Paid after server verification.'

  const statusBox = document.createElement('div')
  statusBox.id = 'onlinePaymentStatusBanner'
  statusBox.className = 'payment-status-banner is-state-initiating'
  statusBox.setAttribute('role', 'status')
  statusBox.setAttribute('aria-live', 'polite')
  statusBox.textContent = 'Preparing Razorpay checkout...'

  const actions = document.createElement('div')
  actions.className = 'payment-panel-actions'

  const payButton = document.createElement('button')
  payButton.type = 'button'
  payButton.id = 'retryOnlinePaymentButton'
  payButton.className = 'button button-dark'
  payButton.textContent = `Pay ${formatPrice(order.total)} Now`

  const confirmationLink = document.createElement('a')
  confirmationLink.href =
    `/order-confirmation/?order=${encodeURIComponent(order.order_number)}`
  confirmationLink.className = 'button button-light'
  confirmationLink.textContent = 'View Order Status ↗'

  actions.append(payButton, confirmationLink)
  panel.append(eyebrow, heading, amountRow, reserveNote, statusBox, actions)
  root.append(panel)

  let paymentInFlight = false

  function updateStatusUI(update) {
    const state = update?.state || 'info'
    statusBox.className = `payment-status-banner is-state-${state}`
    statusBox.textContent = update?.message || ''

    if (state === 'initiating' || state === 'verifying' || state === 'checkout_open') {
      payButton.disabled = true
      payButton.textContent =
        state === 'verifying' ? 'Verifying Payment...' : 'Payment In Progress...'
    } else if (state === 'captured') {
      payButton.disabled = true
      payButton.textContent = 'Payment Verified'
    } else if (state === 'expired') {
      payButton.disabled = true
      payButton.textContent = 'Order Payment Expired'
    } else {
      payButton.disabled = false
      payButton.textContent = `Retry Payment (${formatPrice(order.total)})`
    }
  }

  async function startPayment() {
    if (paymentInFlight) return
    paymentInFlight = true
    const result = await runCheckoutFlow({
      orderNumber: order.order_number,
      guestToken: order.guest_access_token || '',
      description: `ISRA MOBILES Order ${order.order_number}`,
      onStatusChange: updateStatusUI,
    })
    paymentInFlight = false

    if (result?.order) {
      saveConfirmedOrder({
        ...result.order,
        ...(order.guest_access_token
          ? { guest_access_token: order.guest_access_token }
          : {}),
      })
    }

    if (result?.ok && result?.captured && typeof window !== 'undefined') {
      window.location.href =
        `/order-confirmation/?order=${encodeURIComponent(order.order_number)}`
    }
  }

  payButton.addEventListener('click', startPayment)
  startPayment()
}

export function renderCheckoutPage(root, initialConfig = null) {
  const items = getCartItems()
  const configState = {
    store_pickup_location: initialConfig?.store_pickup_location || null,
    store_pickup_map_url:
      initialConfig?.store_pickup_map_url || DEFAULT_STORE_PICKUP_MAP_URL,
    delivery_charge: initialConfig?.delivery_charge ?? null,
    delivery_charge_configured: Boolean(
      initialConfig?.delivery_charge_configured
    ),
    online_payment_enabled: Boolean(initialConfig?.online_payment_enabled),
    online_payment_mode: initialConfig?.online_payment_mode || 'test',
    payment_currency: initialConfig?.payment_currency || 'INR',
    upi_qr_enabled: Boolean(initialConfig?.upi_qr_enabled),
    upi_qr_merchant_name: initialConfig?.upi_qr_merchant_name || '',
    upi_qr_vpa: initialConfig?.upi_qr_vpa || '',
    upi_qr_image_url: initialConfig?.upi_qr_image_url || '',
    upi_qr_instructions: initialConfig?.upi_qr_instructions || '',
  }

  root.replaceChildren()

  if (items.length === 0) {
    const emptyState = document.createElement('div')
    emptyState.className = 'cart-empty-state'

    const eyebrow = document.createElement('span')
    eyebrow.className = 'eyebrow'
    eyebrow.textContent = 'BAG EMPTY'

    const heading = document.createElement('h2')
    heading.textContent = 'Your bag is empty.'

    const copy = document.createElement('p')
    copy.textContent =
      'Add at least one item to your bag before proceeding to checkout.'

    const actions = document.createElement('div')
    actions.className = 'checkout-empty-actions'

    const exploreLink = document.createElement('a')
    exploreLink.href = '/#latestProducts'
    exploreLink.className = 'button button-dark'
    exploreLink.textContent = 'Explore products ↗'

    const backToBag = document.createElement('a')
    backToBag.href = '/cart/'
    backToBag.className = 'button button-light'
    backToBag.textContent = 'Back to bag'

    actions.append(exploreLink, backToBag)
    emptyState.append(eyebrow, heading, copy, actions)
    root.append(emptyState)
    return { updateConfig() {}, updateCustomer() {} }
  }

  const layout = document.createElement('div')
  layout.className = 'checkout-layout'

  const form = document.createElement('form')
  form.id = 'checkoutForm'
  form.className = 'checkout-form'
  form.noValidate = true

  form.innerHTML = `
    <div class="checkout-card" id="checkoutContactSection" data-step-section="01">
      <span class="eyebrow">01 · CONTACT DETAILS</span>
      <h2>Customer Information</h2>
      <p id="checkoutAuthBanner" class="checkout-auth-banner">
        Checking out as guest. <a href="/login/?next=/checkout/" class="text-link">Login with email OTP (optional)</a>
      </p>

      <div class="checkout-form-grid">
        <div class="form-field form-field-full">
          <label for="customer_name">Full Name <span aria-hidden="true">*</span></label>
          <input id="customer_name" name="customer_name" type="text" autocomplete="name" required placeholder="Enter your full name" />
          <p class="field-error" data-error-for="customer_name" hidden></p>
        </div>

        <div class="form-field">
          <label for="customer_mobile">Mobile Number (India) <span aria-hidden="true">*</span></label>
          <input id="customer_mobile" name="customer_mobile" type="tel" inputmode="numeric" autocomplete="tel" required placeholder="10-digit mobile (e.g. 9876543210)" />
          <p class="field-error" data-error-for="customer_mobile" hidden></p>
        </div>

        <div class="form-field">
          <label for="customer_email">Email Address (Optional)</label>
          <input id="customer_email" name="customer_email" type="email" autocomplete="email" placeholder="Optional — receive order confirmation email" />
          <p class="field-error" data-error-for="customer_email" hidden></p>
        </div>
      </div>
    </div>

    <div class="checkout-card" id="checkoutFulfilmentSection" data-step-section="02">
      <span class="eyebrow">02 · FULFILMENT METHOD</span>
      <h2>How would you like to receive your order?</h2>

      <div class="fulfilment-options" role="radiogroup" aria-label="Fulfilment method">
        <label class="fulfilment-option active" data-fulfilment-card="home_delivery">
          <input type="radio" name="fulfilment_method" value="home_delivery" checked />
          <span class="fulfilment-option-title">Home Delivery</span>
          <span class="fulfilment-option-desc">Deliver directly to your address</span>
        </label>

        <label class="fulfilment-option" data-fulfilment-card="store_pickup">
          <input type="radio" name="fulfilment_method" value="store_pickup" />
          <span class="fulfilment-option-title">Store Pickup</span>
          <span class="fulfilment-option-desc">Collect in person from ISRA MOBILES</span>
        </label>
      </div>

      <div id="deliveryAddressFields" class="checkout-form-grid checkout-conditional-panel">
        <div class="form-field form-field-full">
          <label for="building_details">House / Flat / Building Details <span aria-hidden="true">*</span></label>
          <input id="building_details" name="building_details" type="text" autocomplete="address-line1" placeholder="House No., Flat, Building Name" />
          <p class="field-error" data-error-for="building_details" hidden></p>
        </div>

        <div class="form-field">
          <label for="street_locality">Street / Locality <span aria-hidden="true">*</span></label>
          <input id="street_locality" name="street_locality" type="text" autocomplete="address-line2" placeholder="Street, Road, Locality" />
          <p class="field-error" data-error-for="street_locality" hidden></p>
        </div>

        <div class="form-field">
          <label for="area">Area <span aria-hidden="true">*</span></label>
          <input id="area" name="area" type="text" placeholder="Area or Neighbourhood" />
          <p class="field-error" data-error-for="area" hidden></p>
        </div>

        <div class="form-field">
          <label for="city">City <span aria-hidden="true">*</span></label>
          <input id="city" name="city" type="text" autocomplete="address-level2" placeholder="City" />
          <p class="field-error" data-error-for="city" hidden></p>
        </div>

        <div class="form-field">
          <label for="state">State <span aria-hidden="true">*</span></label>
          <input id="state" name="state" type="text" autocomplete="address-level1" placeholder="State" />
          <p class="field-error" data-error-for="state" hidden></p>
        </div>

        <div class="form-field">
          <label for="pin_code">PIN Code <span aria-hidden="true">*</span></label>
          <input id="pin_code" name="pin_code" type="text" inputmode="numeric" maxlength="6" autocomplete="postal-code" placeholder="6-digit PIN code" />
          <p class="field-error" data-error-for="pin_code" hidden></p>
        </div>

        <div class="form-field form-field-full">
          <label for="delivery_instructions">Delivery Instructions (Optional)</label>
          <textarea id="delivery_instructions" name="delivery_instructions" rows="2" placeholder="Optional landmark or delivery timing notes"></textarea>
        </div>
      </div>

      <div id="storePickupInfo" class="pickup-info-card" hidden>
        <div class="pickup-location-banner">
          <span class="eyebrow">STORE PICKUP ADDRESS</span>
          <p id="pickupLocationText"></p>
          <a
            id="pickupMapLink"
            class="pickup-map-link"
            href="${DEFAULT_STORE_PICKUP_MAP_URL}"
            target="_blank"
            rel="noopener noreferrer"
          >
            Open Store Location in Google Maps ↗
          </a>
        </div>

        <div class="pickup-scheduler-grid">
          <div class="pickup-widget-card" id="pickupCalendarWidget" data-widget-for="pickup_date">
            <div class="pickup-widget-head">
              <label for="pickup_date" class="pickup-label-with-icon">
                ${renderIconSvg('calendar', { size: 15 })}
                <span>Pickup / Visit Date <span aria-hidden="true">*</span></span>
              </label>
            </div>
            <input type="hidden" id="pickup_date" name="pickup_date" value="" />
            <div id="pickupCalendarMount"></div>
            <p class="field-error" data-error-for="pickup_date" hidden></p>
          </div>

          <div class="pickup-widget-card" id="pickupClockWidget" data-widget-for="pickup_time">
            <div class="pickup-widget-head">
              <label for="pickup_time" class="pickup-label-with-icon">
                ${renderIconSvg('clock', { size: 15 })}
                <span>Preferred Timing <span aria-hidden="true">*</span></span>
              </label>
            </div>
            <input type="hidden" id="pickup_time" name="pickup_time" value="" />
            <div id="pickupClockMount"></div>
            <p class="field-error" data-error-for="pickup_time" hidden></p>
          </div>
        </div>

        <div class="form-field pickup-note-field">
          <label for="pickup_note">Note for Store Visit (Optional)</label>
          <textarea id="pickup_note" name="pickup_note" rows="2" maxlength="500" placeholder="Optional note (e.g., friend collecting, screen check)"></textarea>
          <p class="field-error" data-error-for="pickup_note" hidden></p>
        </div>
      </div>
    </div>

    <div class="checkout-card" id="checkoutPaymentSection" data-step-section="03">
      <span class="eyebrow">03 · PAYMENT & CONFIRMATION</span>
      <h2>Payment Method</h2>

      <div class="fulfilment-options payment-method-options" role="radiogroup" aria-label="Payment method">
        <label class="fulfilment-option" data-payment-card="upi_qr">
          <input type="radio" name="payment_method" value="upi_qr" />
          <span class="fulfilment-option-title">PhonePe / UPI QR</span>
          <span class="fulfilment-option-desc" id="upiQrOptionDesc">Scan QR &amp; submit UTR (Manual verification)</span>
        </label>

        <label class="fulfilment-option" data-payment-card="razorpay">
          <input type="radio" name="payment_method" value="razorpay" />
          <span class="fulfilment-option-title">Pay Online (Razorpay)</span>
          <span class="fulfilment-option-desc" id="razorpayOptionDesc">UPI, Cards & Netbanking (Test Mode)</span>
        </label>

        <label class="fulfilment-option active" data-payment-card="pay_on_delivery">
          <input type="radio" name="payment_method" value="pay_on_delivery" checked />
          <span class="fulfilment-option-title">Pay on Delivery / Store Pickup</span>
          <span class="fulfilment-option-desc">Creates your order with Payment Status: Pending</span>
        </label>
      </div>

      <p id="checkoutPayableSummary" class="checkout-payment-note">
        Payable amount: <strong id="checkoutPayableAmount">₹0</strong>.
      </p>

      <div id="checkoutErrorBanner" class="checkout-error-banner" role="alert" hidden></div>

      <button type="submit" id="placeOrderButton" class="button button-dark checkout-submit-button">
        Place Order
      </button>
    </div>
  `

  const summary = document.createElement('aside')
  summary.id = 'checkoutSummary'
  summary.className = 'checkout-summary'
  summary.setAttribute('aria-label', 'Order summary')

  const summaryEyebrow = document.createElement('span')
  summaryEyebrow.className = 'eyebrow'
  summaryEyebrow.textContent = 'ORDER SUMMARY'

  const summaryHeading = document.createElement('h2')
  summaryHeading.textContent = `Items (${getCartItemCount(items)})`

  const stockAlertBox = document.createElement('div')
  stockAlertBox.id = 'checkoutStockAlert'
  stockAlertBox.className = 'checkout-stock-alert'
  stockAlertBox.setAttribute('role', 'alert')
  stockAlertBox.hidden = true

  const summaryItemsList = document.createElement('div')
  summaryItemsList.className = 'checkout-summary-items'
  function renderSummaryItems(currentItems) {
    summaryHeading.textContent = `Items (${getCartItemCount(currentItems)})`
    summaryItemsList.replaceChildren()
    currentItems.forEach((item) => {
      summaryItemsList.append(buildSummaryItemRow(item))
    })
  }
  renderSummaryItems(items)

  const totalsBox = document.createElement('div')
  totalsBox.className = 'checkout-totals'

  const subtotalRow = document.createElement('div')
  subtotalRow.className = 'cart-summary-row'
  const subtotalLabel = document.createElement('span')
  subtotalLabel.textContent = 'Cart Subtotal'
  const subtotalVal = document.createElement('span')
  subtotalVal.id = 'summarySubtotal'
  subtotalRow.append(subtotalLabel, subtotalVal)

  const deliveryRow = document.createElement('div')
  deliveryRow.className = 'cart-summary-row'
  const deliveryLabel = document.createElement('span')
  deliveryLabel.textContent = 'Delivery Charge'
  const deliveryVal = document.createElement('span')
  deliveryVal.id = 'summaryDeliveryCharge'
  deliveryRow.append(deliveryLabel, deliveryVal)

  const totalRow = document.createElement('div')
  totalRow.className = 'cart-summary-row cart-summary-total'
  const totalLabel = document.createElement('span')
  totalLabel.textContent = 'Final Order Total'
  const totalVal = document.createElement('strong')
  totalVal.id = 'summaryTotal'
  totalRow.append(totalLabel, totalVal)

  const deliveryNote = document.createElement('p')
  deliveryNote.id = 'summaryDeliveryNote'
  deliveryNote.className = 'cart-summary-note'

  totalsBox.append(subtotalRow, deliveryRow, totalRow, deliveryNote)
  summary.append(
    summaryEyebrow,
    summaryHeading,
    stockAlertBox,
    summaryItemsList,
    totalsBox
  )

  layout.append(form, summary)
  root.append(layout)

  const deliveryPanel = form.querySelector('#deliveryAddressFields')
  const pickupPanel = form.querySelector('#storePickupInfo')
  const pickupLocationText = form.querySelector('#pickupLocationText')
  const pickupMapLink = form.querySelector('#pickupMapLink')
  const pickupDateInput = form.querySelector('#pickup_date')
  const pickupTimeInput = form.querySelector('#pickup_time')
  const pickupCalendarMount = form.querySelector('#pickupCalendarMount')
  const pickupClockMount = form.querySelector('#pickupClockMount')
  const errorBanner = form.querySelector('#checkoutErrorBanner')
  const submitButton = form.querySelector('#placeOrderButton')
  const razorpayRadio = form.querySelector('input[name="payment_method"][value="razorpay"]')
  const upiQrRadio = form.querySelector('input[name="payment_method"][value="upi_qr"]')
  const podRadio = form.querySelector('input[name="payment_method"][value="pay_on_delivery"]')
  const razorpayOptionDesc = form.querySelector('#razorpayOptionDesc')
  const upiQrOptionDesc = form.querySelector('#upiQrOptionDesc')
  const payableSummaryEl = form.querySelector('#checkoutPayableSummary')

  let checkoutBlockedByStock = false

  function getSelectedFulfilment() {
    const checked = form.querySelector('input[name="fulfilment_method"]:checked')
    return checked ? checked.value : 'home_delivery'
  }

  function getSelectedPaymentMethod() {
    const checked = form.querySelector('input[name="payment_method"]:checked')
    return checked ? checked.value : 'pay_on_delivery'
  }

  function clearFieldErrors() {
    errorBanner.hidden = true
    errorBanner.textContent = ''
    form.querySelectorAll('.field-error').forEach((el) => {
      el.hidden = true
      el.textContent = ''
    })
    form.querySelectorAll('.has-error').forEach((el) => {
      el.classList.remove('has-error')
    })
  }

  function clearSingleFieldError(fieldName) {
    const errorEl = form.querySelector(`[data-error-for="${fieldName}"]`)
    if (errorEl) {
      errorEl.hidden = true
      errorEl.textContent = ''
    }
    form
      .querySelectorAll(`[name="${fieldName}"], [data-widget-for="${fieldName}"]`)
      .forEach((el) => el.classList.remove('has-error'))
  }

  function applyFieldErrors(errors) {
    Object.entries(errors).forEach(([fieldName, message]) => {
      const errorEl = form.querySelector(`[data-error-for="${fieldName}"]`)
      if (errorEl) {
        errorEl.hidden = false
        errorEl.textContent = formatErrorValue(message)
      }
      form
        .querySelectorAll(`[name="${fieldName}"], [data-widget-for="${fieldName}"]`)
        .forEach((el) => el.classList.add('has-error'))
    })
  }

  function syncFulfilmentAndSummary() {
    const method = getSelectedFulfilment()
    const isDelivery = method === 'home_delivery'

    deliveryPanel.hidden = !isDelivery
    pickupPanel.hidden = isDelivery

    form.querySelectorAll('[data-fulfilment-card]').forEach((card) => {
      card.classList.toggle(
        'active',
        card.dataset.fulfilmentCard === method
      )
    })

    if (configState.store_pickup_location) {
      pickupLocationText.textContent = configState.store_pickup_location
    } else {
      pickupLocationText.textContent =
        'Collect in person from ISRA MOBILES. Open Google Maps below for directions.'
    }
    if (pickupMapLink) {
      pickupMapLink.href =
        configState.store_pickup_map_url || DEFAULT_STORE_PICKUP_MAP_URL
    }

    const latestItems = getCartItems()
    const totals = calculateCheckoutTotals(latestItems, method, configState)
    subtotalVal.textContent = formatPrice(totals.subtotal)
    deliveryVal.textContent = totals.deliveryLabel
    totalVal.textContent = formatPrice(totals.total)

    if (!isDelivery) {
      deliveryNote.textContent = 'No delivery charge applies for store pickup.'
    } else if (!totals.deliveryConfigured) {
      deliveryNote.textContent =
        'Delivery charge is not yet configured; final total currently reflects item subtotal.'
    } else {
      deliveryNote.textContent = 'Includes configured delivery charge.'
    }

    if (upiQrRadio) {
      upiQrRadio.disabled = !configState.upi_qr_enabled
      if (!configState.upi_qr_enabled && upiQrRadio.checked && podRadio) {
        podRadio.checked = true
      }
      if (upiQrOptionDesc) {
        upiQrOptionDesc.textContent = configState.upi_qr_enabled
          ? 'Scan merchant PhonePe QR & submit UTR (Admin verifies before dispatch)'
          : 'Currently unavailable (Merchant QR not active)'
      }
    }

    if (razorpayRadio) {
      razorpayRadio.disabled = !configState.online_payment_enabled
      if (!configState.online_payment_enabled && razorpayRadio.checked && podRadio) {
        podRadio.checked = true
      }
      if (razorpayOptionDesc) {
        if (!configState.online_payment_enabled) {
          razorpayOptionDesc.textContent = 'Online payment unavailable right now'
        } else {
          razorpayOptionDesc.textContent =
            configState.online_payment_mode === 'live'
              ? 'UPI, Cards & Netbanking (Secured by Razorpay)'
              : 'UPI, Cards & Netbanking (Test Mode)'
        }
      }
    }

    const paymentMethod = getSelectedPaymentMethod()
    form.querySelectorAll('[data-payment-card]').forEach((card) => {
      card.classList.toggle(
        'active',
        card.dataset.paymentCard === paymentMethod
      )
      card.classList.toggle(
        'is-disabled',
        (card.dataset.paymentCard === 'razorpay' && !configState.online_payment_enabled) ||
          (card.dataset.paymentCard === 'upi_qr' && !configState.upi_qr_enabled)
      )
    })

    if (payableSummaryEl) {
      payableSummaryEl.textContent =
        paymentMethod === 'razorpay'
          ? `Payable online via Razorpay: ${formatPrice(totals.total)}. Payment is verified on the server before marking Paid.`
          : paymentMethod === 'upi_qr'
            ? `Payable via PhonePe / UPI QR: ${formatPrice(totals.total)}. Your order stays Pending Verification until confirmed against our merchant statement.`
            : `Payable amount: ${formatPrice(totals.total)} (Payment Status: Pending on order creation).`
    }

    if (!checkoutBlockedByStock) {
      submitButton.disabled = false
      submitButton.textContent =
        paymentMethod === 'razorpay'
          ? 'Place Order & Pay Online'
          : paymentMethod === 'upi_qr'
            ? 'Place Order & View UPI QR'
            : 'Place Order'
    }
  }

  mountPickupCalendarWidget(pickupCalendarMount, pickupDateInput, () => {
    clearSingleFieldError('pickup_date')
  })
  mountPickupClockWidget(pickupClockMount, pickupTimeInput, () => {
    clearSingleFieldError('pickup_time')
  })

  form.querySelectorAll('input[name="fulfilment_method"], input[name="payment_method"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      clearFieldErrors()
      syncFulfilmentAndSummary()
    })
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    clearFieldErrors()

    const latestItems = getCartItems()
    if (latestItems.length === 0) {
      renderCheckoutPage(root, configState)
      return
    }

    const rawValues = {}
    form.querySelectorAll('input, textarea').forEach((field) => {
      if (!field.name) return
      if (field.type === 'radio') {
        if (field.checked) rawValues[field.name] = field.value
      } else {
        rawValues[field.name] = field.value
      }
    })

    const validation = validateCheckoutForm(rawValues)
    if (!validation.valid) {
      applyFieldErrors(validation.errors)
      errorBanner.hidden = false
      errorBanner.textContent = 'Please fix the highlighted fields before placing your order.'
      return
    }

    const payload = buildOrderPayload(validation.sanitized, latestItems)

    submitButton.disabled = true
    submitButton.textContent = 'Placing order...'

    try {
      const { response, data } = await fetchWithCsrfRetry(
        `${ORDERS_API_BASE}/`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          body: JSON.stringify(payload),
        },
        { apiOrigin: API_ORIGIN }
      )

      if (!response.ok) {
        const knownFields = new Set([
          'customer_name',
          'customer_mobile',
          'customer_email',
          'building_details',
          'street_locality',
          'area',
          'city',
          'state',
          'pin_code',
          'pickup_date',
          'pickup_time',
          'pickup_note',
        ])
        const fieldErrors = {}
        const generalMessages = []

        if (data && typeof data === 'object') {
          for (const [key, value] of Object.entries(data)) {
            if (knownFields.has(key)) {
              fieldErrors[key] = value
            } else {
              const formatted = formatErrorValue(value)
              if (formatted) generalMessages.push(formatted)
            }
          }
        }

        if (Object.keys(fieldErrors).length > 0) {
          applyFieldErrors(fieldErrors)
        }

        errorBanner.hidden = false
        errorBanner.textContent =
          generalMessages.join(' ') ||
          'Unable to place your order. Please check your details and try again.'

        if (data?.items) {
          refreshLiveStock()
        }

        submitButton.disabled = false
        submitButton.textContent =
          validation.sanitized.payment_method === 'razorpay'
            ? 'Place Order & Pay Online'
            : validation.sanitized.payment_method === 'upi_qr'
              ? 'Place Order & View UPI QR'
              : 'Place Order'
        return
      }

      // Clear cart ONLY after backend confirms successful order creation (and stock reservation)
      saveConfirmedOrder(data)
      clearCart()

      if (data.payment_method === 'razorpay') {
        root.dataset.onlinePaymentActive = 'true'
        renderOnlinePaymentPanel(root, data)
        return
      }

      window.location.href =
        `/order-confirmation/?order=${encodeURIComponent(data.order_number)}`
    } catch (error) {
      console.error('Checkout submission failed:', error)
      errorBanner.hidden = false
      errorBanner.textContent =
        'Unable to connect to the server to place your order. Your bag has been preserved — please try again.'
      submitButton.disabled = false
      submitButton.textContent =
        validation.sanitized.payment_method === 'razorpay'
          ? 'Place Order & Pay Online'
          : validation.sanitized.payment_method === 'upi_qr'
            ? 'Place Order & View UPI QR'
            : 'Place Order'
    }
  })

  function applyStockReconciliation(result) {
    if (!result) return
    renderSummaryItems(result.items)
    syncFulfilmentAndSummary()

    if (result.issues.length > 0) {
      stockAlertBox.replaceChildren()
      result.issues.forEach((msg) => {
        const line = document.createElement('p')
        line.textContent = msg
        stockAlertBox.append(line)
      })
      const bagLink = document.createElement('a')
      bagLink.href = '/cart/'
      bagLink.className = 'text-link'
      bagLink.textContent = 'Review bag'
      stockAlertBox.append(bagLink)
      stockAlertBox.hidden = false
    } else {
      stockAlertBox.hidden = true
      stockAlertBox.replaceChildren()
    }

    checkoutBlockedByStock = Boolean(result.blockedCheckout)
    if (result.blockedCheckout) {
      submitButton.disabled = true
      submitButton.textContent = 'Stock Issue — Review Bag'
    } else {
      submitButton.disabled = false
      syncFulfilmentAndSummary()
    }
  }

  async function refreshLiveStock() {
    if (typeof fetch !== 'function') return
    try {
      const response = await fetch(`${API_ORIGIN}/api/products/`, {
        credentials: 'include',
      })
      if (!response.ok) return
      const products = await response.json()
      const reconciled = reconcileCartWithProducts(products, getCartItems(), {
        persist: true,
      })
      applyStockReconciliation(reconciled)
    } catch {
      // Backend checkout validation remains authoritative even if live preview fetch fails.
    }
  }

  syncFulfilmentAndSummary()
  refreshLiveStock()

  return {
    refreshStock: refreshLiveStock,
    applyStockReconciliation,
    updateCustomer(customer) {
      const banner = form.querySelector('#checkoutAuthBanner')
      const mobileInput = form.querySelector('#customer_mobile')
      const emailInput = form.querySelector('#customer_email')
      if (!banner) return

      if (customer && (customer.email || customer.mobile_number)) {
        const nameInput = form.querySelector('#customer_name')
        const identityText = customer.email
          ? customer.email
          : `+91 ${customer.mobile_number}`
        banner.replaceChildren()
        banner.append(
          `Signed in as ${identityText}. This order will be linked to your account.`
        )
        banner.classList.add('is-authenticated')

        if (nameInput && !nameInput.value.trim() && customer.name) {
          nameInput.value = customer.name
        }
        if (mobileInput && !mobileInput.value.trim() && customer.mobile_number) {
          mobileInput.value = customer.mobile_number
        }
        if (emailInput && !emailInput.value.trim() && customer.email) {
          emailInput.value = customer.email
        }
      }
    },
    updateConfig(newConfig) {
      if (!newConfig || typeof newConfig !== 'object') return
      configState.store_pickup_location =
        newConfig.store_pickup_location || null
      configState.store_pickup_map_url =
        newConfig.store_pickup_map_url || DEFAULT_STORE_PICKUP_MAP_URL
      configState.delivery_charge = newConfig.delivery_charge ?? null
      configState.delivery_charge_configured = Boolean(
        newConfig.delivery_charge_configured
      )
      configState.online_payment_enabled = Boolean(
        newConfig.online_payment_enabled
      )
      configState.online_payment_mode =
        newConfig.online_payment_mode || 'test'
      configState.payment_currency = newConfig.payment_currency || 'INR'
      configState.upi_qr_enabled = Boolean(newConfig.upi_qr_enabled)
      configState.upi_qr_merchant_name = newConfig.upi_qr_merchant_name || ''
      configState.upi_qr_vpa = newConfig.upi_qr_vpa || ''
      configState.upi_qr_image_url = newConfig.upi_qr_image_url || ''
      configState.upi_qr_instructions = newConfig.upi_qr_instructions || ''
      syncFulfilmentAndSummary()
    },
  }
}

export function setupCheckoutStepsBar(root = globalThis.document) {
  if (!root || typeof root.querySelectorAll !== 'function') {
    return
  }

  const stepItems = Array.from(root.querySelectorAll('.checkout-step-item'))
  if (stepItems.length === 0) return

  function setActiveStep(stepNum) {
    stepItems.forEach((item) => {
      const btn = item.querySelector('.checkout-step-trigger')
      const matches = btn?.dataset?.stepNum === stepNum
      item.classList.toggle('is-active', Boolean(matches))
      if (btn) {
        btn.setAttribute('aria-current', matches ? 'step' : 'false')
      }
    })
  }

  root.querySelectorAll('.checkout-step-trigger').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.stepTarget
      const stepNum = btn.dataset.stepNum
      const sectionEl = targetId ? root.querySelector(`#${targetId}`) : null
      if (stepNum) setActiveStep(stepNum)
      if (!sectionEl) return

      if (typeof sectionEl.scrollIntoView === 'function') {
        sectionEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
      const focusable = sectionEl.querySelector(
        'input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), button:not([disabled])'
      )
      if (focusable && typeof focusable.focus === 'function') {
        focusable.focus({ preventScroll: true })
      }
    })
  })

  const checkoutForm = root.querySelector('#checkoutForm')
  if (checkoutForm) {
    const syncSectionFromEvent = (evt) => {
      const card = evt.target?.closest?.('[data-step-section]')
      if (card?.dataset?.stepSection) {
        setActiveStep(card.dataset.stepSection)
      }
    }
    checkoutForm.addEventListener('focusin', syncSectionFromEvent)
    checkoutForm.addEventListener('click', syncSectionFromEvent)
  }
}

if (typeof document !== 'undefined') {
  const app = document.querySelector('#app')
  if (app) {
    app.innerHTML = `
      ${renderSubpageHeader()}

      <main class="section checkout-page">
        <nav class="subpage-breadcrumb" aria-label="Breadcrumb">
          <a href="/">Catalogue</a>
          <span aria-hidden="true">/</span>
          <a href="/cart/">Bag</a>
          <span aria-hidden="true">/</span>
          <span>Checkout</span>
        </nav>

        <div class="cart-page-header">
          <div>
            <span class="eyebrow">GUEST & CUSTOMER CHECKOUT</span>
            <h1>Checkout</h1>
          </div>
          <span class="cart-item-count-text" style="display: inline-flex; align-items: center; gap: 6px;">
            ${renderIconSvg('shieldCheck', { size: 15 })}
            No account required
          </span>
        </div>

        <ol class="checkout-steps-bar" aria-label="Checkout sections">
          <li class="checkout-step-item is-active">
            <button type="button" class="checkout-step-trigger" data-step-target="checkoutContactSection" data-step-num="01" aria-current="step">
              <span class="checkout-step-num">01</span>
              <span>Contact Details</span>
            </button>
          </li>
          <li class="checkout-step-item">
            <button type="button" class="checkout-step-trigger" data-step-target="checkoutFulfilmentSection" data-step-num="02" aria-current="false">
              <span class="checkout-step-num">02</span>
              <span>Fulfilment Option</span>
            </button>
          </li>
          <li class="checkout-step-item">
            <button type="button" class="checkout-step-trigger" data-step-target="checkoutPaymentSection" data-step-num="03" aria-current="false">
              <span class="checkout-step-num">03</span>
              <span>Payment &amp; Confirmation</span>
            </button>
          </li>
        </ol>

        <div id="checkoutContent"></div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)

    const checkoutContent = document.querySelector('#checkoutContent')
    let controller = renderCheckoutPage(checkoutContent)
    setupCheckoutStepsBar(document)

    initCartSync(() => {
      if (
        getCartItems().length === 0 &&
        checkoutContent.dataset.onlinePaymentActive !== 'true'
      ) {
        controller = renderCheckoutPage(checkoutContent)
        setupCheckoutStepsBar(document)
      }
    })

    initAuthNavbar(document).then((customer) => {
      if (customer) {
        controller.updateCustomer(customer)
      }
    })

    if (getCartItems().length > 0 && typeof fetch === 'function') {
      fetch(`${ORDERS_API_BASE}/config/`, { credentials: 'include' })
        .then((res) => (res.ok ? res.json() : null))
        .then((config) => {
          if (config) {
            controller.updateConfig(config)
          }
        })
        .catch(() => {})
    }
  }
}
