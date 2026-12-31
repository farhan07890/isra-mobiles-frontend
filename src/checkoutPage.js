import './style.css'
import {
  buildLoginRedirectUrl,
  extractApiError,
  getCsrfToken,
  initAuthNavbar,
  resetAuthCache,
} from './auth.js'
import {
  clearCart,
  getCartItemCount,
  getCartItemSubtotal,
  getCartItems,
  getCartSubtotal,
  initCartSync,
  reconcileCartWithProducts,
  saveCartItems,
} from './cart.js'
import {
  buildOrderPayload,
  calculateCheckoutTotals,
  clearCheckoutIdempotencyKey,
  fetchDeliveryQuote,
  getOrCreateCheckoutIdempotencyKey,
  isCustomerAuthenticated,
  saveConfirmedOrder,
  validateCheckoutForm,
  validateIndianPinCode,
} from './checkoutHelpers.js'
import {
  mountPickupCalendarWidget,
  mountPickupClockWidget,
} from './pickupScheduler.js'
import { renderIconSvg } from './icons.js'
import { renderSiteFooter, renderSubpageHeader, setupNavbarMenu } from './navbar.js'
import { getCustomerOrderLifecycleBanner } from './orderTracking.js'
import {
  fetchOrderPaymentStatus,
  runRazorpayCheckoutFlow,
} from './paymentHelpers.js'
import { formatPrice, formatVariantLabel } from './productVariants.js'

const API_ORIGIN =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || ''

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

  if (item.productImage) {
    const img = document.createElement('img')
    img.src = item.productImage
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
  {
    runCheckoutFlow = runRazorpayCheckoutFlow,
    checkStatusFn = fetchOrderPaymentStatus,
  } = {}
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
  statusBox.className = order.payment_outcome_unknown
    ? 'payment-status-banner is-state-unknown'
    : 'payment-status-banner is-state-initiating'
  statusBox.setAttribute('role', 'status')
  statusBox.setAttribute('aria-live', 'polite')
  statusBox.textContent = order.payment_outcome_unknown
    ? getCustomerOrderLifecycleBanner(order).message
    : 'Preparing Razorpay checkout...'

  const actions = document.createElement('div')
  actions.className = 'payment-panel-actions'

  const payButton = document.createElement('button')
  payButton.type = 'button'
  payButton.id = 'retryOnlinePaymentButton'
  payButton.className = 'button button-dark'
  payButton.textContent = order.payment_outcome_unknown
    ? 'Check Payment Status First'
    : `Pay ${formatPrice(order.total)} Now`
  if (order.payment_outcome_unknown) {
    payButton.disabled = true
  }

  const checkStatusButton = document.createElement('button')
  checkStatusButton.type = 'button'
  checkStatusButton.id = 'checkOnlinePaymentStatusButton'
  checkStatusButton.className = 'button button-light'
  checkStatusButton.textContent = 'Check Payment Status'
  checkStatusButton.hidden = !order.payment_outcome_unknown

  const confirmationLink = document.createElement('a')
  confirmationLink.href =
    `/order-confirmation/?order=${encodeURIComponent(order.order_number)}`
  confirmationLink.className = 'button button-light'
  confirmationLink.textContent = 'View Order Status ↗'

  actions.append(payButton, checkStatusButton, confirmationLink)
  panel.append(eyebrow, heading, amountRow, reserveNote, statusBox, actions)
  root.append(panel)

  let paymentInFlight = false
  let statusCheckInFlight = false

  function updateStatusUI(update) {
    const state = update?.state || 'info'
    statusBox.className = `payment-status-banner is-state-${state}`
    statusBox.textContent = update?.message || ''

    if (state === 'initiating' || state === 'verifying' || state === 'checkout_open') {
      payButton.disabled = true
      payButton.textContent =
        state === 'verifying' ? 'Verifying Payment...' : 'Payment In Progress...'
      checkStatusButton.hidden = true
    } else if (state === 'captured') {
      payButton.disabled = true
      payButton.textContent = 'Payment Verified'
      checkStatusButton.hidden = true
    } else if (state === 'expired') {
      payButton.disabled = true
      payButton.textContent = 'Order Payment Expired'
      checkStatusButton.hidden = false
    } else if (state === 'unknown' || state === 'verify_failed' || state === 'authorized') {
      payButton.disabled = true
      payButton.textContent = 'Check Payment Status First'
      checkStatusButton.hidden = false
    } else {
      payButton.disabled = false
      checkStatusButton.hidden = false
      payButton.textContent = `Retry Payment (${formatPrice(order.total)})`
    }
  }

  async function runStatusCheck() {
    if (statusCheckInFlight || paymentInFlight) return
    statusCheckInFlight = true
    checkStatusButton.disabled = true
    checkStatusButton.textContent = 'Checking status...'

    const statusRes = await checkStatusFn(order.order_number, {
      guestToken: order.guest_access_token || '',
    })

    statusCheckInFlight = false
    checkStatusButton.disabled = false
    checkStatusButton.textContent = 'Check Payment Status'

    if (!statusRes.ok || !statusRes.data) {
      updateStatusUI({
        state: 'unknown',
        message:
          'Unable to verify latest payment status right now. Do not pay twice — try Check Payment Status again in a moment.',
      })
      return
    }

    const statusData = statusRes.data
    if (statusData.payment_status === 'paid') {
      const updatedOrder = {
        ...order,
        payment_status: 'paid',
        payment_status_display: statusData.payment_status_display || 'Paid',
        order_status: statusData.order_status || order.order_status,
        order_status_display:
          statusData.order_status_display || order.order_status_display,
        payment_outcome_unknown: false,
      }
      saveConfirmedOrder(updatedOrder)
      updateStatusUI({
        state: 'captured',
        message: 'Payment confirmed! Redirecting to order confirmation...',
      })
      if (typeof window !== 'undefined') {
        window.location.href =
          `/order-confirmation/?order=${encodeURIComponent(order.order_number)}`
      }
      return
    }

    if (statusData.order_status === 'cancelled' || statusData.is_expired) {
      updateStatusUI({
        state: 'expired',
        message:
          'This order is cancelled or its payment window expired. Do not retry payment.',
      })
      return
    }

    if (statusData.payment_outcome_unknown || statusData.latest_attempt?.is_outcome_unknown) {
      updateStatusUI({
        state: 'unknown',
        message:
          'Gateway confirmation is still pending for an earlier attempt. Do not pay twice — check again shortly or view My Orders.',
      })
      return
    }

    updateStatusUI({
      state: 'info',
      message:
        'No completed payment was recorded yet. You can safely retry payment or choose PhonePe / UPI QR.',
    })
    payButton.disabled = false
    payButton.textContent = `Pay ${formatPrice(order.total)} Now`
  }

  async function startPayment() {
    if (paymentInFlight || statusCheckInFlight) return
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
  checkStatusButton.addEventListener('click', runStatusCheck)
  if (!order.payment_outcome_unknown) {
    startPayment()
  }
}

export function renderCheckoutPage(
  root,
  initialConfig = null,
  initialCustomer = null
) {
  const items = getCartItems()
  const configState = {
    store_pickup_location: initialConfig?.store_pickup_location || null,
    store_pickup_map_url:
      initialConfig?.store_pickup_map_url || DEFAULT_STORE_PICKUP_MAP_URL,
    delivery_charge: initialConfig?.delivery_charge ?? null,
    delivery_charge_configured: Boolean(
      initialConfig?.delivery_charge_configured
    ),
    delivery_zones_configured: Boolean(
      initialConfig?.delivery_zones_configured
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
      <p id="checkoutAuthBanner" class="checkout-auth-banner is-authenticated">
        Signed in to your ISRA MOBILES customer account. This order will be saved to My Orders.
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
          <p id="pinQuoteStatus" class="checkout-pin-quote-status" aria-live="polite" hidden></p>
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

      <div class="fulfilment-options payment-method-options" role="radiogroup" aria-label="Online payment method">
        <label class="fulfilment-option" data-payment-card="razorpay">
          <input type="radio" name="payment_method" value="razorpay" checked />
          <span class="fulfilment-option-title">Pay Online (Razorpay)</span>
          <span class="fulfilment-option-desc" id="razorpayOptionDesc">UPI, Cards &amp; Netbanking</span>
        </label>

        <label class="fulfilment-option" data-payment-card="upi_qr">
          <input type="radio" name="payment_method" value="upi_qr" />
          <span class="fulfilment-option-title">PhonePe / UPI QR</span>
          <span class="fulfilment-option-desc" id="upiQrOptionDesc">Scan QR &amp; submit UTR (Admin verifies before dispatch)</span>
        </label>
      </div>

      <div id="onlinePaymentUnavailableBanner" class="checkout-error-banner" role="alert" hidden></div>
      <p class="field-error" data-error-for="payment_method" hidden></p>

      <p id="checkoutPayableSummary" class="checkout-payment-note">
        Payable amount: <strong id="checkoutPayableAmount">₹0</strong>.
      </p>

      <div id="checkoutPriceConfirmBox" class="checkout-price-confirm-box" role="region" aria-label="Updated price confirmation" hidden>
        <strong class="checkout-price-confirm-title">Catalogue prices or delivery charges updated</strong>
        <div id="checkoutPriceChangeList" class="checkout-price-confirm-list"></div>
        <label class="checkout-price-confirm-check" for="confirmPriceChangeCheckbox">
          <input type="checkbox" id="confirmPriceChangeCheckbox" name="confirm_price_change" />
          <span>I have reviewed the updated price(s) and final total, and confirm placing this order.</span>
        </label>
      </div>

      <div id="checkoutErrorBanner" class="checkout-error-banner" role="alert" hidden></div>

      <p class="checkout-policy-notice" role="note" aria-label="Store policies">
        By placing this order, you agree to our
        <a href="/terms/" target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a>,
        <a href="/privacy/" target="_blank" rel="noopener noreferrer">Privacy Policy</a>,
        <a href="/refund-policy/" target="_blank" rel="noopener noreferrer">Refund &amp; Cancellation Policy</a>, and
        <a href="/shipping-policy/" target="_blank" rel="noopener noreferrer">Shipping &amp; Delivery Policy</a>.
      </p>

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

  const priceAlertBox = document.createElement('div')
  priceAlertBox.id = 'checkoutPriceAlert'
  priceAlertBox.className = 'checkout-price-alert'
  priceAlertBox.setAttribute('role', 'status')
  priceAlertBox.hidden = true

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
    priceAlertBox,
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
  const priceConfirmBox = form.querySelector('#checkoutPriceConfirmBox')
  const priceChangeListEl = form.querySelector('#checkoutPriceChangeList')
  const confirmPriceCheckbox = form.querySelector('#confirmPriceChangeCheckbox')
  const submitButton = form.querySelector('#placeOrderButton')
  const pinInput = form.querySelector('#pin_code')
  const pinQuoteStatus = form.querySelector('#pinQuoteStatus')
  const paymentUnavailableBanner = form.querySelector('#onlinePaymentUnavailableBanner')
  const razorpayRadio = form.querySelector('input[name="payment_method"][value="razorpay"]')
  const upiQrRadio = form.querySelector('input[name="payment_method"][value="upi_qr"]')
  const razorpayOptionDesc = form.querySelector('#razorpayOptionDesc')
  const upiQrOptionDesc = form.querySelector('#upiQrOptionDesc')
  const payableSummaryEl = form.querySelector('#checkoutPayableSummary')

  let checkoutBlockedByStock = false
  let pendingPriceChanges = []
  let priceChangesConfirmed = false
  let submitInFlight = false
  let deliveryQuoteState = null
  let quoteRequestSeq = 0
  let lastQuotedKey = ''
  let configHydrated = Boolean(
    initialConfig &&
      (initialConfig.delivery_charge !== undefined ||
        initialConfig.delivery_charge_configured !== undefined ||
        initialConfig.delivery_zones_configured !== undefined ||
        initialConfig.online_only_payments !== undefined)
  )

  function getDefaultSubmitLabel(paymentMethod = getSelectedPaymentMethod()) {
    return paymentMethod === 'razorpay'
      ? 'Place Order & Pay Online'
      : 'Place Order & View UPI QR'
  }

  function formatPriceChangeLine(change) {
    if (change?.message) return change.message
    const label = change.variantLabel ? ` (${change.variantLabel})` : ''
    const skuText = !change.variantLabel && change.sku ? ` (${change.sku})` : ''
    return `${change.productName}${label}${skuText}: ${formatPrice(change.previousPrice)} → ${formatPrice(change.currentPrice)}`
  }

  function showPriceConfirmation(changes = []) {
    if (!Array.isArray(changes) || changes.length === 0) return
    pendingPriceChanges = changes
    priceChangesConfirmed = false
    if (confirmPriceCheckbox) {
      confirmPriceCheckbox.checked = false
    }

    const lines = changes.map(formatPriceChangeLine)
    if (priceChangeListEl) {
      priceChangeListEl.replaceChildren()
      lines.forEach((text) => {
        const p = document.createElement('p')
        p.textContent = text
        priceChangeListEl.append(p)
      })
    }
    if (priceConfirmBox) {
      priceConfirmBox.hidden = false
    }

    priceAlertBox.replaceChildren()
    const lead = document.createElement('strong')
    lead.textContent = 'Live Price Update'
    priceAlertBox.append(lead)
    lines.forEach((text) => {
      const p = document.createElement('p')
      p.textContent = text
      priceAlertBox.append(p)
    })
    priceAlertBox.hidden = false
  }

  if (confirmPriceCheckbox) {
    confirmPriceCheckbox.addEventListener('change', () => {
      priceChangesConfirmed = Boolean(confirmPriceCheckbox.checked)
      if (priceChangesConfirmed && !errorBanner.hidden) {
        errorBanner.hidden = true
        errorBanner.textContent = ''
      }
    })
  }

  function getSelectedFulfilment() {
    const checked = form.querySelector('input[name="fulfilment_method"]:checked')
    return checked ? checked.value : 'home_delivery'
  }

  function getSelectedPaymentMethod() {
    const checked = form.querySelector('input[name="payment_method"]:checked')
    if (checked && !checked.disabled) return checked.value
    if (razorpayRadio && !razorpayRadio.disabled) return 'razorpay'
    if (upiQrRadio && !upiQrRadio.disabled) return 'upi_qr'
    return ''
  }

  function renderPinQuoteStatus(quote, customText = '') {
    if (!pinQuoteStatus) return
    if (customText) {
      pinQuoteStatus.className = 'checkout-pin-quote-status'
      pinQuoteStatus.textContent = customText
      pinQuoteStatus.hidden = false
      return
    }
    if (!quote) {
      pinQuoteStatus.className = 'checkout-pin-quote-status'
      pinQuoteStatus.textContent = ''
      pinQuoteStatus.hidden = true
      return
    }

    if (quote.serviceable) {
      const feeText =
        Number.parseFloat(quote.delivery_charge || '0') === 0 && quote.free_delivery_applied
          ? 'Free Delivery'
          : `Delivery ${formatPrice(quote.delivery_charge)}`
      const etaPart = quote.estimated_delivery_text
        ? ` · ${quote.estimated_delivery_text}`
        : ''
      pinQuoteStatus.className = 'checkout-pin-quote-status is-serviceable'
      pinQuoteStatus.textContent = `Serviceable: ${quote.zone_name || 'Delivery Zone'} · ${feeText}${etaPart}`
      pinQuoteStatus.hidden = false
    } else {
      pinQuoteStatus.className = 'checkout-pin-quote-status is-unserviceable'
      pinQuoteStatus.textContent =
        quote.message || 'Home delivery is not currently available for this PIN code.'
      pinQuoteStatus.hidden = false
    }
  }

  async function refreshDeliveryQuote({ force = false } = {}) {
    const method = getSelectedFulfilment()
    if (method !== 'home_delivery') {
      deliveryQuoteState = null
      lastQuotedKey = ''
      renderPinQuoteStatus(null)
      syncFulfilmentAndSummary()
      return null
    }

    const rawPin = pinInput ? pinInput.value.trim() : ''
    const pinCheck = validateIndianPinCode(rawPin)
    if (!pinCheck.valid) {
      deliveryQuoteState = null
      lastQuotedKey = ''
      renderPinQuoteStatus(null)
      syncFulfilmentAndSummary()
      return null
    }

    const currentSubtotal = getCartSubtotal(getCartItems())
    const key = `${pinCheck.value}:${currentSubtotal.toFixed(2)}`
    if (!force && lastQuotedKey === key && deliveryQuoteState) {
      renderPinQuoteStatus(deliveryQuoteState)
      syncFulfilmentAndSummary()
      return deliveryQuoteState
    }

    if (typeof fetch !== 'function') {
      return deliveryQuoteState
    }

    const seq = ++quoteRequestSeq
    renderPinQuoteStatus(null, `Checking delivery zone for PIN ${pinCheck.value}...`)
    const res = await fetchDeliveryQuote(
      pinCheck.value,
      currentSubtotal,
      'home_delivery'
    )
    if (seq !== quoteRequestSeq) {
      return deliveryQuoteState
    }

    if (!res.ok || !res.quote) {
      deliveryQuoteState = null
      lastQuotedKey = ''
      renderPinQuoteStatus(
        null,
        res.error || 'Could not verify PIN code delivery rate right now.'
      )
      syncFulfilmentAndSummary()
      return null
    }

    deliveryQuoteState = res.quote
    lastQuotedKey = key
    clearSingleFieldError('pin_code')
    renderPinQuoteStatus(res.quote)
    syncFulfilmentAndSummary()
    return res.quote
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
    const totals = calculateCheckoutTotals(
      latestItems,
      method,
      configState,
      method === 'home_delivery' ? deliveryQuoteState : null
    )
    subtotalVal.textContent = formatPrice(totals.subtotal)
    deliveryVal.textContent = totals.deliveryLabel
    totalVal.textContent = formatPrice(totals.total)

    if (!isDelivery) {
      deliveryNote.textContent =
        'No delivery charge applies for store pickup. Online payment is required to place your order.'
    } else if (deliveryQuoteState && deliveryQuoteState.serviceable) {
      const zonePart = totals.zoneName ? `Delivery zone: ${totals.zoneName}` : 'PIN delivery available'
      const etaPart = totals.estimatedDeliveryText
        ? ` · ${totals.estimatedDeliveryText}`
        : ''
      const freePart = totals.freeDeliveryApplied ? ' · Free delivery applied' : ''
      deliveryNote.textContent = `${zonePart}${freePart}${etaPart}.`
    } else if (deliveryQuoteState && deliveryQuoteState.serviceable === false) {
      deliveryNote.textContent =
        deliveryQuoteState.message || 'This PIN code is outside configured delivery zones.'
    } else if (configHydrated && !configState.delivery_zones_configured) {
      deliveryNote.textContent =
        'Home delivery zones are not configured yet. Please check Store Pickup or contact us.'
    } else {
      deliveryNote.textContent =
        'Enter your 6-digit PIN code above to calculate zone delivery charges.'
    }

    if (razorpayRadio) {
      razorpayRadio.disabled = !configState.online_payment_enabled
      if (!configState.online_payment_enabled && razorpayRadio.checked) {
        razorpayRadio.checked = false
        if (upiQrRadio && configState.upi_qr_enabled) {
          upiQrRadio.checked = true
        }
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

    if (upiQrRadio) {
      upiQrRadio.disabled = !configState.upi_qr_enabled
      if (!configState.upi_qr_enabled && upiQrRadio.checked) {
        upiQrRadio.checked = false
        if (razorpayRadio && configState.online_payment_enabled) {
          razorpayRadio.checked = true
        }
      }
      if (upiQrOptionDesc) {
        upiQrOptionDesc.textContent = configState.upi_qr_enabled
          ? 'Scan merchant PhonePe QR & submit UTR (Admin verifies before dispatch)'
          : 'Currently unavailable (Merchant QR not active)'
      }
    }

    const noOnlineMethods =
      configHydrated &&
      !configState.online_payment_enabled &&
      !configState.upi_qr_enabled

    if (paymentUnavailableBanner) {
      paymentUnavailableBanner.hidden = !noOnlineMethods
      paymentUnavailableBanner.textContent = noOnlineMethods
        ? 'Online payment methods (Razorpay and PhonePe / UPI QR) are currently unavailable. Please contact ISRA MOBILES before ordering.'
        : ''
    }

    const paymentMethod = getSelectedPaymentMethod()
    form.querySelectorAll('[data-payment-card]').forEach((card) => {
      card.classList.toggle(
        'active',
        Boolean(paymentMethod) && card.dataset.paymentCard === paymentMethod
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
            : 'Choose an available online payment method above.'
    }

    const unserviceablePinBlock =
      isDelivery &&
      deliveryQuoteState &&
      deliveryQuoteState.serviceable === false

    if (checkoutBlockedByStock) {
      submitButton.disabled = true
      submitButton.textContent = 'Stock Issue — Review Bag'
    } else if (noOnlineMethods) {
      submitButton.disabled = true
      submitButton.textContent = 'Payment Unavailable'
    } else {
      submitButton.disabled = Boolean(unserviceablePinBlock)
      submitButton.textContent = paymentMethod
        ? getDefaultSubmitLabel(paymentMethod)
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
      if (radio.name === 'fulfilment_method') {
        refreshDeliveryQuote()
      } else {
        syncFulfilmentAndSummary()
      }
    })
  })

  if (pinInput) {
    const handlePinChange = () => {
      clearSingleFieldError('pin_code')
      const cleaned = pinInput.value.trim()
      if (validateIndianPinCode(cleaned).valid) {
        refreshDeliveryQuote()
      } else {
        deliveryQuoteState = null
        lastQuotedKey = ''
        renderPinQuoteStatus(null)
        syncFulfilmentAndSummary()
      }
    }
    pinInput.addEventListener('input', handlePinChange)
    pinInput.addEventListener('change', handlePinChange)
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (submitInFlight) return
    clearFieldErrors()

    const currentBag = getCartItems()
    if (currentBag.length === 0) {
      renderCheckoutPage(root, configState)
      return
    }

    const rawValues = {}
    form.querySelectorAll('input, textarea').forEach((field) => {
      if (!field.name) return
      if (field.type === 'radio') {
        if (field.checked) rawValues[field.name] = field.value
      } else if (field.type !== 'checkbox') {
        rawValues[field.name] = field.value
      }
    })

    if (
      rawValues.fulfilment_method !== 'store_pickup' &&
      validateIndianPinCode(rawValues.pin_code).valid
    ) {
      await refreshDeliveryQuote()
    }

    const validation = validateCheckoutForm(rawValues, {
      deliveryQuote:
        rawValues.fulfilment_method === 'store_pickup' ? null : deliveryQuoteState,
    })
    if (!validation.valid) {
      applyFieldErrors(validation.errors)
      errorBanner.hidden = false
      errorBanner.textContent = 'Please fix the highlighted fields before placing your order.'
      return
    }

    if (pendingPriceChanges.length > 0 && !priceChangesConfirmed) {
      errorBanner.hidden = false
      errorBanner.textContent =
        'Catalogue prices or delivery charges updated. Please review the updated summary and tick confirmation before placing your order.'
      confirmPriceCheckbox?.focus()
      return
    }

    submitInFlight = true
    submitButton.disabled = true
    submitButton.textContent = 'Verifying prices & stock...'

    const restoreSubmitButton = (paymentMethod) => {
      submitInFlight = false
      if (checkoutBlockedByStock) {
        submitButton.disabled = true
        submitButton.textContent = 'Stock Issue — Review Bag'
      } else {
        submitButton.disabled = false
        submitButton.textContent = getDefaultSubmitLabel(paymentMethod)
      }
    }

    try {
      const preSubmitRefresh = await refreshLiveStock({ isPreSubmit: true })
      if (preSubmitRefresh?.blocked) {
        errorBanner.hidden = false
        errorBanner.textContent =
          'One or more items in your bag are currently unavailable or out of stock. Review your bag before ordering.'
        restoreSubmitButton(validation.sanitized.payment_method)
        return
      }
      if (preSubmitRefresh?.priceChanged) {
        errorBanner.hidden = false
        errorBanner.textContent =
          'Prices updated from our live catalogue. Review the updated total and confirm above to continue.'
        restoreSubmitButton(validation.sanitized.payment_method)
        confirmPriceCheckbox?.focus()
        return
      }

      const latestItems = getCartItems()
      if (latestItems.length === 0) {
        submitInFlight = false
        renderCheckoutPage(root, configState)
        return
      }

      if (validation.sanitized.fulfilment_method === 'home_delivery') {
        const refreshedQuote = await refreshDeliveryQuote({ force: true })
        if (refreshedQuote && refreshedQuote.serviceable === false) {
          applyFieldErrors({ pin_code: refreshedQuote.message })
          errorBanner.hidden = false
          errorBanner.textContent = refreshedQuote.message
          restoreSubmitButton(validation.sanitized.payment_method)
          return
        }
      }

      const totals = calculateCheckoutTotals(
        latestItems,
        validation.sanitized.fulfilment_method,
        configState,
        validation.sanitized.fulfilment_method === 'home_delivery'
          ? deliveryQuoteState
          : null
      )
      const payload = buildOrderPayload(validation.sanitized, latestItems, {
        includeExpectedPrices: true,
        expectedTotal: totals.total,
      })
      const idempotencyKey = getOrCreateCheckoutIdempotencyKey(payload)

      submitButton.textContent = 'Placing order...'

      const headers = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      }
      const csrfToken = await getCsrfToken()
      if (csrfToken) {
        headers['X-CSRFToken'] = csrfToken
      }

      const response = await fetch(`${ORDERS_API_BASE}/`, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(payload),
      })

      const data = await response.json().catch(() => ({}))

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          resetAuthCache()
          const sessionMsg =
            response.status === 401
              ? 'Your sign-in session has expired. Your shopping bag is preserved — please sign in again to place your order.'
              : extractApiError(
                  data,
                  'Your account cannot complete checkout right now. Please sign in with an active customer account.'
                )
          errorBanner.replaceChildren()
          errorBanner.append(
            document.createTextNode(`${sessionMsg} `),
            Object.assign(document.createElement('a'), {
              href: buildLoginRedirectUrl('/checkout/'),
              className: 'text-link',
              textContent: 'Sign in again ↗',
            })
          )
          errorBanner.hidden = false
          restoreSubmitButton(validation.sanitized.payment_method)
          initAuthNavbar(document)
          return
        }

        if (response.status === 409 && data?.code === 'price_changed') {
          await applyServerPriceChangeResponse(data)
          errorBanner.hidden = false
          errorBanner.textContent =
            extractApiError(
              data,
              'Prices changed while submitting your order. Review the updated summary and confirm before continuing.'
            )
          restoreSubmitButton(validation.sanitized.payment_method)
          confirmPriceCheckbox?.focus()
          return
        }

        if (response.status === 409 && data?.code === 'idempotency_conflict') {
          clearCheckoutIdempotencyKey()
          errorBanner.hidden = false
          errorBanner.textContent =
            extractApiError(
              data,
              'Your order details changed from a previous submission attempt. Please click Place Order again to submit the updated details.'
            )
          restoreSubmitButton(validation.sanitized.payment_method)
          return
        }

        if (response.status === 429) {
          errorBanner.hidden = false
          errorBanner.textContent =
            extractApiError(
              data,
              'Too many order attempts right now. Please wait a moment and try again without losing your bag.'
            )
          restoreSubmitButton(validation.sanitized.payment_method)
          return
        }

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
          'payment_method',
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

        restoreSubmitButton(validation.sanitized.payment_method)
        return
      }

      // Clear cart and idempotency key ONLY after backend confirms order creation (201 Created or 200 idempotent replay)
      clearCheckoutIdempotencyKey()
      saveConfirmedOrder(data)
      clearCart()
      submitInFlight = false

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
        'Unable to connect to the server to place your order. Your bag and submission safety key are preserved — please retry.'
      restoreSubmitButton(validation.sanitized.payment_method)
    }
  })

  function applyConfigUpdate(newConfig, { trackDeliveryChange = false } = {}) {
    if (!newConfig || typeof newConfig !== 'object') return null

    const previousConfigured = Boolean(configState.delivery_charge_configured)
    const previousCharge = configState.delivery_charge ?? null

    configState.store_pickup_location =
      newConfig.store_pickup_location || null
    configState.store_pickup_map_url =
      newConfig.store_pickup_map_url || DEFAULT_STORE_PICKUP_MAP_URL
    configState.delivery_charge = newConfig.delivery_charge ?? null
    configState.delivery_charge_configured = Boolean(
      newConfig.delivery_charge_configured
    )
    configState.delivery_zones_configured = Boolean(
      newConfig.delivery_zones_configured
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

    let deliveryChangeNotice = null
    if (
      trackDeliveryChange &&
      configHydrated &&
      getSelectedFulfilment() === 'home_delivery' &&
      (previousConfigured !== configState.delivery_charge_configured ||
        String(previousCharge ?? '') !== String(configState.delivery_charge ?? ''))
    ) {
      const oldLabel =
        previousConfigured && previousCharge !== null
          ? formatPrice(previousCharge)
          : 'Not configured'
      const newLabel =
        configState.delivery_charge_configured && configState.delivery_charge !== null
          ? formatPrice(configState.delivery_charge)
          : 'Not configured'
      deliveryChangeNotice = {
        message: `Delivery charge updated: ${oldLabel} → ${newLabel}`,
      }
    }
    configHydrated = true
    return deliveryChangeNotice
  }

  async function applyServerPriceChangeResponse(serverData) {
    const serverChanges = Array.isArray(serverData?.price_changes)
      ? serverData.price_changes
      : []

    if (serverData && 'current_delivery_charge' in serverData) {
      const nextCharge = serverData.current_delivery_charge
      if (deliveryQuoteState && typeof deliveryQuoteState === 'object') {
        deliveryQuoteState = {
          ...deliveryQuoteState,
          delivery_charge: nextCharge,
          zone_name:
            serverData.delivery_zone_name || deliveryQuoteState.zone_name || '',
          serviceable: true,
        }
      } else if (nextCharge !== null && nextCharge !== undefined) {
        deliveryQuoteState = {
          serviceable: true,
          delivery_charge: nextCharge,
          zone_name: serverData.delivery_zone_name || '',
          free_delivery_applied: Number.parseFloat(nextCharge) === 0,
        }
      }
      renderPinQuoteStatus(deliveryQuoteState)
    }

    const changeByVariantId = new Map()
    serverChanges.forEach((change) => {
      if (change && change.variant_id !== undefined) {
        changeByVariantId.set(String(change.variant_id), change)
      }
    })

    const currentItems = getCartItems()
    if (changeByVariantId.size > 0) {
      const updatedItems = currentItems.map((item) => {
        const match = changeByVariantId.get(String(item.variantId))
        if (!match) return item
        const parsedCurrent = Number.parseFloat(match.current_unit_price)
        if (!Number.isFinite(parsedCurrent) || parsedCurrent < 0) return item
        return { ...item, unitPrice: parsedCurrent }
      })
      saveCartItems(updatedItems)
      renderSummaryItems(updatedItems)
    } else {
      renderSummaryItems(currentItems)
    }

    syncFulfilmentAndSummary()

    const normalizedChanges = serverChanges.map((change) => ({
      productName: change.product_name || 'Item',
      sku: change.variant_sku || '',
      previousPrice: Number.parseFloat(change.expected_unit_price),
      currentPrice: Number.parseFloat(change.current_unit_price),
    }))
    if (
      normalizedChanges.length === 0 &&
      serverData?.expected_total &&
      serverData?.current_total
    ) {
      normalizedChanges.push({
        message: `Order total updated: ${formatPrice(serverData.expected_total)} → ${formatPrice(serverData.current_total)}`,
      })
    }
    if (normalizedChanges.length > 0) {
      showPriceConfirmation(normalizedChanges)
    }
  }

  function applyStockReconciliation(result, extraPriceChanges = []) {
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

    const combinedPriceChanges = [
      ...(Array.isArray(result.priceChanges) ? result.priceChanges : []),
      ...(Array.isArray(extraPriceChanges) ? extraPriceChanges : []),
    ]
    if (combinedPriceChanges.length > 0) {
      showPriceConfirmation(combinedPriceChanges)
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

  async function refreshLiveStock({ isPreSubmit = false } = {}) {
    if (typeof fetch !== 'function') {
      return { ok: false, blocked: checkoutBlockedByStock, priceChanged: false }
    }
    try {
      const requests = [
        fetch(`${API_ORIGIN}/api/products/`, { credentials: 'include' }),
      ]
      if (isPreSubmit) {
        requests.push(
          fetch(`${ORDERS_API_BASE}/config/`, { credentials: 'include' })
        )
      }

      const [productsRes, configRes] = await Promise.all(requests)
      const extraPriceChanges = []

      if (isPreSubmit && configRes && configRes.ok) {
        const freshConfig = await configRes.json().catch(() => null)
        const deliveryChange = applyConfigUpdate(freshConfig, {
          trackDeliveryChange: true,
        })
        if (deliveryChange) {
          extraPriceChanges.push(deliveryChange)
        }
      }

      if (!productsRes || !productsRes.ok) {
        if (extraPriceChanges.length > 0) {
          showPriceConfirmation(extraPriceChanges)
          syncFulfilmentAndSummary()
          return { ok: true, blocked: checkoutBlockedByStock, priceChanged: true }
        }
        return { ok: false, blocked: checkoutBlockedByStock, priceChanged: false }
      }

      const products = await productsRes.json()
      const reconciled = reconcileCartWithProducts(products, getCartItems(), {
        persist: true,
      })
      applyStockReconciliation(reconciled, extraPriceChanges)

      const hasChanges =
        Boolean(reconciled.hasPriceChanges) || extraPriceChanges.length > 0
      return {
        ok: true,
        blocked: Boolean(reconciled.blockedCheckout),
        priceChanged: hasChanges,
      }
    } catch {
      // Backend checkout validation remains authoritative even if live preview fetch fails.
      return { ok: false, blocked: checkoutBlockedByStock, priceChanged: false }
    }
  }

  function applyCustomerDetails(customer) {
    const banner = form.querySelector('#checkoutAuthBanner')
    const mobileInput = form.querySelector('#customer_mobile')
    const emailInput = form.querySelector('#customer_email')
    if (!banner) return

    if (isCustomerAuthenticated(customer)) {
      const nameInput = form.querySelector('#customer_name')
      const identityText = customer.email
        ? customer.email
        : `+91 ${customer.mobile_number}`
      banner.replaceChildren()
      banner.append(
        `Signed in as ${identityText}. This order will be saved to My Orders.`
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
  }

  applyCustomerDetails(initialCustomer)
  syncFulfilmentAndSummary()
  refreshLiveStock()

  return {
    refreshStock: refreshLiveStock,
    applyStockReconciliation,
    updateCustomer: applyCustomerDetails,
    updateConfig(newConfig) {
      applyConfigUpdate(newConfig, { trackDeliveryChange: false })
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
            <span class="eyebrow">CUSTOMER CHECKOUT</span>
            <h1>Checkout</h1>
          </div>
          <span class="cart-item-count-text" id="checkoutAuthHeaderBadge" style="display: inline-flex; align-items: center; gap: 6px;">
            ${renderIconSvg('shieldCheck', { size: 15 })}
            <span>Checking session…</span>
          </span>
        </div>

        <ol class="checkout-steps-bar" id="checkoutStepsBar" aria-label="Checkout sections" hidden>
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

        <div id="checkoutContent">
          <div class="orders-state-box">
            <p class="auth-loading">Checking customer session…</p>
          </div>
        </div>
      </main>

      ${renderSiteFooter()}
    `

    setupNavbarMenu(document)

    const checkoutContent = document.querySelector('#checkoutContent')
    const stepsBar = document.querySelector('#checkoutStepsBar')
    const authHeaderBadge = document.querySelector('#checkoutAuthHeaderBadge')
    const loginUrl = buildLoginRedirectUrl('/checkout/')

    initAuthNavbar(document).then((customer) => {
      if (!isCustomerAuthenticated(customer)) {
        if (stepsBar) stepsBar.hidden = true
        if (authHeaderBadge) {
          const span = authHeaderBadge.querySelector('span')
          if (span) span.textContent = 'Sign-in required'
        }
        checkoutContent.replaceChildren()
        const authBox = document.createElement('div')
        authBox.className = 'orders-state-box'
        const title = document.createElement('h2')
        title.textContent = 'Sign in to complete checkout.'
        const copy = document.createElement('p')
        copy.textContent =
          'Your shopping bag stays saved. Redirecting you to Google Sign-In / Gmail OTP login…'
        const cta = document.createElement('a')
        cta.href = loginUrl
        cta.className = 'button button-dark'
        cta.textContent = 'Continue to Sign In ↗'
        authBox.append(title, copy, cta)
        checkoutContent.append(authBox)

        if (typeof window !== 'undefined') {
          window.location.href = loginUrl
        }
        return
      }

      if (authHeaderBadge) {
        const span = authHeaderBadge.querySelector('span')
        if (span) span.textContent = 'Signed-in checkout'
      }
      if (stepsBar) {
        stepsBar.hidden = getCartItems().length === 0
      }

      let controller = renderCheckoutPage(checkoutContent, null, customer)
      setupCheckoutStepsBar(document)

      initCartSync(() => {
        if (stepsBar && checkoutContent.dataset.onlinePaymentActive !== 'true') {
          stepsBar.hidden = getCartItems().length === 0
        }
        if (
          getCartItems().length === 0 &&
          checkoutContent.dataset.onlinePaymentActive !== 'true'
        ) {
          controller = renderCheckoutPage(checkoutContent, null, customer)
          setupCheckoutStepsBar(document)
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
    })
  }
}
