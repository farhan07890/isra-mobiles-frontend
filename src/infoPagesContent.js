import { renderIconSvg } from './icons.js'
import { BUSINESS_INFO, resolveBusinessDetails } from './businessInfo.js'

export const POLICY_PAGE_NAV = Object.freeze([
  { id: 'about', label: 'About Us', href: '/about/' },
  { id: 'contact', label: 'Contact Us', href: '/contact/' },
  { id: 'pricing', label: 'Pricing Details', href: '/pricing/' },
  { id: 'terms', label: 'Terms & Conditions', href: '/terms/' },
  { id: 'privacy', label: 'Privacy Policy', href: '/privacy/' },
  { id: 'refund-policy', label: 'Refund & Cancellation Policy', href: '/refund-policy/' },
  { id: 'shipping-policy', label: 'Shipping & Delivery Policy', href: '/shipping-policy/' },
])

export const INFO_PAGE_META = Object.freeze({
  about: {
    id: 'about',
    title: 'About ISRA MOBILES',
    breadcrumb: 'About Us',
    eyebrow: '01 · BUSINESS OVERVIEW',
    lead: 'ISRA MOBILES supplies smartphones, inspected refurbished devices, mobile accessories, computing components, and in-store mobile repair services.',
  },
  contact: {
    id: 'contact',
    title: 'Contact ISRA MOBILES',
    breadcrumb: 'Contact Us',
    eyebrow: '02 · STORE & SUPPORT DETAILS',
    lead: 'Verified store location details, online support channels, and self-service links for your orders and in-store repair appointments.',
  },
  pricing: {
    id: 'pricing',
    title: 'Pricing Details & Transparency',
    breadcrumb: 'Pricing Details',
    eyebrow: '03 · CATALOGUE, REPAIR & DELIVERY PRICING',
    lead: 'How hardware product prices, device repair estimates, Store Pickup fees, and PIN-zone Home Delivery charges are determined across ISRA MOBILES.',
  },
  terms: {
    id: 'terms',
    title: 'Terms and Conditions',
    breadcrumb: 'Terms & Conditions',
    eyebrow: '04 · PLATFORM TERMS OF SERVICE',
    lead: 'These terms govern customer accounts, online product orders, online payments, home delivery, store pickup, and in-store repair appointments on ISRA MOBILES.',
  },
  privacy: {
    id: 'privacy',
    title: 'Privacy Policy',
    breadcrumb: 'Privacy Policy',
    eyebrow: '05 · DATA COLLECTION & PROTECTION',
    lead: 'How ISRA MOBILES collects, uses, stores, and shares customer information required for authentication, orders, payments, and in-store repair scheduling.',
  },
  'refund-policy': {
    id: 'refund-policy',
    title: 'Refund and Cancellation Policy',
    breadcrumb: 'Refund & Cancellation Policy',
    eyebrow: '06 · CANCELLATIONS, VERIFICATION & REFUNDS',
    lead: 'Rules for cancelling unpaid orders and repair appointments, handling paid orders and late payments, and verifying manual refund settlements.',
  },
  'shipping-policy': {
    id: 'shipping-policy',
    title: 'Shipping and Delivery Policy',
    breadcrumb: 'Shipping & Delivery Policy',
    eyebrow: '07 · HOME DELIVERY & STORE PICKUP',
    lead: 'How Home Delivery PIN-code serviceability, delivery fees, free-delivery thresholds, and zero-fee Store Pickup work on ISRA MOBILES.',
  },
})

export function buildInfoPageSections(pageId, storeConfig = null) {
  const details = resolveBusinessDetails(storeConfig)

  switch (pageId) {
    case 'about':
      return {
        meta: INFO_PAGE_META.about,
        actions: [
          { label: 'Browse Hardware Catalogue', href: '/catalogue/', variant: 'dark' },
          { label: 'Explore Repair Services', href: '/repairs/', variant: 'light' },
        ],
        sections: [
          {
            heading: 'Who We Are',
            paragraphs: [
              'ISRA MOBILES operates as a mobile electronics retail storefront and precision repair studio. Our digital platform connects live catalogue inventory, transparent variant selection, online payments, and in-store repair scheduling in one place.',
            ],
          },
          {
            heading: 'Products We Offer',
            items: [
              'New mobile phones and smartphones listed across verified storage, colour, and configuration variants.',
              'Inspected refurbished mobile devices where individually catalogued and in stock.',
              'Mobile accessories, chargers, audio gear, and replacement or computing components.',
              'Live inventory tracking per variant so customers see real stock availability before adding items to their bag.',
            ],
          },
          {
            heading: 'In-Store Mobile Repair Services',
            paragraphs: [
              'Alongside retail sales, ISRA MOBILES provides hands-on device servicing through our repair desk. Customers can browse repair categories by device brand and model on the Repairs page before booking an in-store visit.',
            ],
            items: [
              'Display and touch assembly replacements, battery servicing, charging and audio module repairs, and diagnostic fault inspection.',
              'Appointments scheduled online are strictly for in-store visits at ISRA MOBILES.',
            ],
          },
          {
            heading: 'Online Ordering & Store Pickup',
            paragraphs: [
              'Signed-in customers can reserve hardware online with Home Delivery to serviceable Indian PIN-code zones or choose Store Pickup with ₹0 delivery charge by picking a convenient visit date and time.',
              'All orders use online payment methods supported at checkout and remain trackable from your My Orders timeline.',
            ],
          },
        ],
      }

    case 'contact': {
      const addressValue = details.shopAddress
        ? details.shopAddress
        : ''
      const phoneValue = details.supportPhone
        ? details.supportPhone
        : '9743823608'
      const emailValue = details.supportEmail
        ? details.supportEmail
        : 'isramobilessupport@gmail.com'
      const hoursValue = details.businessHours
        ? details.businessHours
        : `Store operating hours are 9AM to 6PM IST. Timezone: ${details.timezone}. Live repair slot availability can be checked on the Repairs page.`

      return {
        meta: INFO_PAGE_META.contact,
        actions: [
          ...(details.whatsappUrl
            ? [
                {
                  label: 'Chat on WhatsApp',
                  href: details.whatsappUrl,
                  external: true,
                  variant: 'accent',
                },
              ]
            : []),
          { label: 'View My Orders', href: '/my-orders/', variant: 'light' },
        ],
        contactCards: [
          {
            label: 'Business Name',
            value: details.legalEntityName
              ? `${details.brandName} (${details.legalEntityName})`
              : `${details.brandName} `,
          },
          {
            label: 'Store Address',
            value: addressValue,
            link: details.storePickupMapUrl
              ? {
                  label: 'Open Store Location in Google Maps',
                  href: details.storePickupMapUrl,
                  external: true,
                }
              : null,
          },
          {
            label: 'Customer Support Phone',
            value: phoneValue,
            link: details.supportPhone
              ? {
                  label: `Call ${details.supportPhone}`,
                  href: `tel:${details.supportPhone.replace(/[^+\d]/g, '')}`,
                  external: false,
                }
              : null,
          },
          {
            label: 'Customer Support Email',
            value: emailValue,
          },
          {
            label: 'Business Hours',
            value: hoursValue,
            link: {
              label: 'Check Repair Slot Schedule',
              href: '/repairs/',
              external: false,
            },
          },
        ],
        sections: [
          {
            heading: 'Order & Repair Support Guidance',
            items: [
              'For existing orders, payment verification status, or eligible cancellations, visit My Orders while signed in so your order number and timeline are available immediately.',
              'For upcoming in-store repair bookings, visit Repair Appointments in your account portal to review slot timings or cancel an eligible booking.',
              'Never share card numbers, CVV codes, UPI PINs, or device screen-lock passcodes when contacting support.',
            ],
          },
        ],
      }
    }

    case 'pricing':
      return {
        meta: INFO_PAGE_META.pricing,
        actions: [
          { label: 'View Live Product Prices', href: '/catalogue/', variant: 'dark' },
          { label: 'View Live Repair Catalogue', href: '/repairs/', variant: 'light' },
        ],
        sections: [
          {
            heading: 'Product Pricing',
            paragraphs: [
              'All product prices shown across the storefront and individual product detail pages reflect the selected active variant (such as storage capacity, colour, or condition) stored in our backend catalogue.',
              'When an item has a higher compare-at price, both the current selling price and compare-at price are displayed on the product page. No static or estimated prices are listed on this page because active pricing is always loaded live from the catalogue.',
            ],
          },
          {
            heading: 'Repair Services Pricing',
            paragraphs: [
              'Repair pricing on the Repair Services page is resolved per selected device brand, model, and repair category using a priority system configured by ISRA MOBILES:',
            ],
            items: [
              'Model-Specific Fixed Price: Exact price configured for your specific device model and selected service.',
              'Starting From Price: Baseline starting estimate configured at the device-type or repair-category level when a model-specific quote is not set.',
              'Physical Inspection Required: Displayed when damage assessment or component evaluation at our store bench is needed before quoting a price.',
              'Not Configured: Shown if pricing for a specific combination has not yet been published; starting or inspection-based figures are never guaranteed final repair charges.',
            ],
          },
          {
            heading: 'Delivery Charges & Store Pickup',
            items: [
              'Store Pickup: ₹0 delivery charge applies when collecting your order in person from ISRA MOBILES.',
              'Home Delivery: Calculated automatically from Admin-configured serviceable Indian PIN-code zones rather than a guessed flat fee.',
              'Free Delivery Rules: Where an administrator configures either a ₹0 delivery zone or a free-delivery minimum order subtotal for a serviceable PIN zone, qualifying orders automatically receive ₹0 delivery during checkout.',
            ],
          },
          {
            heading: 'Final Confirmation at Checkout',
            paragraphs: [
              'Before payment, ISRA MOBILES refreshes live product prices, stock levels, and PIN-zone delivery charges directly on the server. If a catalogue price or delivery charge changed after an item was added to your bag, the updated breakdown is clearly displayed for your explicit review and confirmation prior to order placement.',
            ],
          },
        ],
      }

    case 'terms':
      return {
        meta: INFO_PAGE_META.terms,
        sections: [
          {
            heading: '1. Customer Accounts & Authentication',
            paragraphs: [
              'Accessing checkout, order tracking, notifications, and in-store repair bookings requires an active ISRA MOBILES customer account authenticated using Google Sign-In or Gmail/Email OTP.',
              'You are responsible for maintaining accurate account details and for activity performed while signed into your session. Existing Email OTP accounts cannot be merged automatically without explicit verification and account linking.',
            ],
          },
          {
            heading: '2. Product Listings & Availability',
            paragraphs: [
              'Hardware products, variants, images, and stock counts are displayed from live backend records. Inactive or out-of-stock variants cannot be added or purchased, and stock limits are enforced at checkout.',
            ],
          },
          {
            heading: '3. Product Orders & Checkout Validation',
            paragraphs: [
              'All unit prices, subtotals, delivery charges, and final order totals are computed authoritatively by the ISRA MOBILES backend at order creation. Checkout requires an authenticated session, a valid 10-digit Indian mobile number for order coordination, and confirmation of any updated live pricing.',
            ],
          },
          {
            heading: '4. Online Payment Methods (Online Payments Only)',
            paragraphs: [
              'ISRA MOBILES accepts online payments only for product orders. Cash on Delivery (Pay on Delivery) is not available for new orders—whether you select Home Delivery or Store Pickup.',
              'Supported online methods at checkout include Razorpay online checkout (UPI, cards, and netbanking where enabled) and PhonePe / UPI QR manual reference submission (UTR), depending on storefront payment configuration.',
            ],
          },
          {
            heading: '5. Order Confirmation & Payment Verification',
            items: [
              'Placing an order creates a time-limited stock reservation for payment completion. Orders unpaid past the configured window may expire automatically and release reserved stock.',
              'Razorpay transactions require server-side signature and gateway status verification before an order becomes Paid.',
              'PhonePe / UPI QR UTR submissions remain in Pending Verification until authorised store staff confirm actual receipt of funds. Submitting a UTR or closing a payment popup does not itself mark an order Paid.',
            ],
          },
          {
            heading: '6. Home Delivery & Store Pickup',
            paragraphs: [
              'Home Delivery is limited to valid Indian PIN codes active in configured delivery zones. Store Pickup requires selecting a future pickup date and time slot (IST) and collecting the order in person once ready.',
            ],
          },
          {
            heading: '7. Customer Responsibilities',
            items: [
              'Provide accurate contact numbers, delivery addresses, and 6-digit PIN codes.',
              'Submit truthful payment references (UTRs) corresponding only to genuine completed transfers for the exact payable order amount.',
              'Inspect devices and packaging at pickup or delivery and keep order references handy for support inquiries.',
            ],
          },
          {
            heading: '8. Cancellations & Refunds',
            paragraphs: [
              'Eligibility for cancelling unpaid orders, paid order review, late payments, and repair appointment cancellations is governed by our Refund & Cancellation Policy. No automated online refunds are issued without staff payment verification.',
            ],
          },
          {
            heading: '9. Repair Appointments',
            paragraphs: [
              'Repair bookings create in-store appointment reservations only; we do not collect or ship devices from doorsteps via the repair booking portal. Customers must not enter device lock passcodes, PINs, or unlock patterns into online notes. Starting estimates or inspection-required diagnostics are finalized only after physical inspection at the bench.',
            ],
          },
          {
            heading: '10. Changes to Terms, Support & Disputes',
            paragraphs: [
              'ISRA MOBILES may revise these Terms & Conditions on this page as services evolve. Confirmed orders remain governed by the pricing and order snapshots recorded at creation. For disputes or order assistance, reach out through our Contact Us details with your order or appointment reference.',
            ],
          },
        ],
      }

    case 'privacy':
      return {
        meta: INFO_PAGE_META.privacy,
        sections: [
          {
            heading: '1. Information We Collect',
            items: [
              'Account & Identity Details: Customer name, email address, email verification timestamp, optional account mobile number, and Google account unique subject identifier (`sub`) when using Google Sign-In (Google OAuth access/refresh tokens are not stored).',
              'Order & Delivery Information: Full name, required 10-digit Indian mobile number at checkout, optional email, delivery street/building/area/city/state/PIN code for Home Delivery, and pickup date, time, and visit notes for Store Pickup.',
              'Order & Repair Records: Ordered items, variant selections, pricing snapshots, fulfilment status timelines, device brand/model/service selections, appointment slots, and customer-provided repair issue descriptions (never device PINs or passwords).',
              'Payment References: Gateway order/payment IDs, UPI UTR transaction references submitted by you, verification status, staff reconciliation notes, and verified refund references/amounts/timestamps. Full card numbers, CVVs, and UPI PINs are never collected or stored by ISRA MOBILES.',
            ],
          },
          {
            heading: '2. Security Cookies & Browser Storage',
            items: [
              'HTTP-only session cookie (`sessionid`) and CSRF protection token cookie (`csrftoken`) to keep your customer login secure and protect form submissions.',
              'Browser `localStorage` to retain your shopping bag items across refreshes, and `sessionStorage` to prevent accidental duplicate checkout submissions (`Idempotency-Key`) or restore temporary selections after login redirects.',
              'Request IP addresses and rate-limiting timestamps recorded in server security checks for OTP abuse prevention, checkout throttling, and webhook integrity.',
            ],
          },
          {
            heading: '3. Why We Use Your Information',
            items: [
              'Authenticating your customer session cleanly via Google Sign-In or Email OTP.',
              'Calculating serviceable PIN-zone delivery fees, reserving stock, verifying payments, and fulfilling deliveries or store pickups.',
              'Managing in-store repair bookings and communicating slot confirmations, status updates, payment verification outcomes, or late-payment reconciliation notices.',
              'Preventing duplicate order creation, protecting against unauthorized account merging or payment tampering, and maintaining transaction audit trails.',
            ],
          },
          {
            heading: '4. Third-Party Services Processing Relevant Data',
            paragraphs: [
              'ISRA MOBILES does not sell customer data, and only shares or processes necessary information with service providers that operate core features of the platform:',
            ],
            items: [
              'Google Identity Services: Verifies authentication tokens when you sign in or link via Google, and opens store directions if you click our Google Maps link.',
              'Razorpay: Processes online payments (UPI, cards, netbanking) and communicates transaction verification/webhook outcomes.',
              'Transactional Email Delivery Providers: Delivers login OTPs, order confirmations, payment notifications, and repair status updates (such as Brevo or configured email relays).',
              'Hosting, Database & Media Infrastructure: Static website hosting, application servers, managed PostgreSQL databases, and cloud media storage used to run ISRA MOBILES safely.',
            ],
          },
          {
            heading: '5. Data Retention, Updates & Privacy Requests',
            paragraphs: [
              'Completed orders, payment attempts, UPI verification records, and audit history may be retained as needed for customer support, reconciliation, fraud prevention, and accounting obligations.',
              'Signed-in customers can review and update their profile name, email, or phone number inside My Account (`/account/`). To request account deactivation, data clarification, or deletion inquiries, contact ISRA MOBILES via our Contact Us page.',
            ],
          },
        ],
      }

    case 'refund-policy':
      return {
        meta: INFO_PAGE_META['refund-policy'],
        sections: [
          {
            heading: '1. Eligible Unpaid Order Cancellations',
            paragraphs: [
              'Authenticated customers can cancel eligible unpaid orders directly from My Orders (`/my-orders/`) without contacting support when ALL of the following apply:',
            ],
            items: [
              'The order is still in Pending status and has not entered Processing, Ready for Pickup, Shipped, Delivered, or Picked Up.',
              'Payment status is still Pending or Failed (not Paid, Pending Verification, or Refunded).',
              'No manual UPI UTR submission is awaiting staff verification, and no Razorpay authorization or Unknown gateway confirmation check is currently in flight.',
            ],
            paragraphsAfter: [
              'Cancelling an eligible unpaid order marks the order Cancelled and releases its reserved stock.',
            ],
          },
          {
            heading: '2. Paid Orders & In-Progress Verification',
            paragraphs: [
              'Online self-cancellation is disabled once an order is Paid, awaiting UPI UTR verification (`Pending Verification`), or past initial order intake. If you need to request cancellation after payment, contact ISRA MOBILES directly via the Contact Us page with your order number before dispatch or collection so staff can review eligibility.',
            ],
          },
          {
            heading: '3. Razorpay Payment Interruptions & Unknown Outcomes',
            paragraphs: [
              'If a gateway timeout or network interruption occurs during payment creation or verification, the payment state is held as Unknown rather than failed. Self-cancellation and duplicate payment attempts are paused temporarily while you or our team confirm the final gateway status using Check Payment Status or server reconciliation.',
            ],
          },
          {
            heading: '4. Manual PhonePe / UPI QR Verification',
            paragraphs: [
              'Orders placed using PhonePe / UPI QR remain Pending Verification after you submit a UTR reference until an authorised store administrator verifies the actual incoming credit in the merchant bank/UPI account. If a submitted reference is rejected (for example, uncredited or mismatched amount), the order remains unpaid and is not dispatched.',
            ],
          },
          {
            heading: '5. Late Payments After Cancellation or Expiry',
            paragraphs: [
              'Unpaid online orders carry a reservation deadline. If payment is captured or submitted after an order has already expired or been cancelled, the cancelled order is NOT automatically reactivated and released inventory is NOT re-reserved automatically.',
              'Instead, the payment is flagged for Late Payment Reconciliation (`Needs Recovery`), and store staff review the verified transaction with you to arrange either a replacement order (subject to current stock) or a verified manual refund.',
            ],
          },
          {
            heading: '6. Refund Process, Verification & Partial vs Full Refunds',
            items: [
              'No Automatic Refunds: ISRA MOBILES does not currently issue automatic instant refunds through the website. Requesting cancellation or contacting support does not constitute a completed refund.',
              'Verification Required: Refunds are resolved manually only after authorised ISRA MOBILES staff verify confirmed payment receipt in gateway or bank records and record structured provider refund evidence (refund reference ID, verified refund amount, and confirmation timestamp).',
              'Full or Partial Refunds: Where approved after staff review (for example, cancelled order, unavailable stock, or agreed adjustment), recorded refund amounts are strictly bounded above ₹0 up to the verified payment amount.',
              'Settlement Confirmation: Once processed by our team, the refund reference is recorded against your order audit history and reflected as Refunded where full settlement applies. Actual bank or card credit timing depends on the underlying payment provider/bank and is not fixed as an automated SLA on this website.',
            ],
          },
          {
            heading: '7. Repair Appointment Cancellations',
            paragraphs: [
              'Customers can cancel active Pending or Confirmed repair appointments from Repair Appointments (`/my-repair-appointments/`), which immediately releases the booked workshop time slot. Completed, already Cancelled, or No Show appointments cannot be cancelled online. Because booking a repair slot collects no upfront online payment, no booking-fee refund is required.',
            ],
          },
        ],
      }

    case 'shipping-policy':
      return {
        meta: INFO_PAGE_META['shipping-policy'],
        actions: [
          { label: 'Go to Shopping Bag', href: '/cart/', variant: 'light' },
          { label: 'Contact Store', href: '/contact/', variant: 'light' },
        ],
        sections: [
          {
            heading: '1. Fulfilment Options Available',
            items: [
              'Home Delivery: Available for verified serviceable Indian PIN codes configured by ISRA MOBILES.',
              'Store Pickup (₹0 Delivery Fee): Free in-person collection from ISRA MOBILES during your selected preferred visit date and time (IST).',
            ],
          },
          {
            heading: '2. PIN-Code Serviceability & Delivery Zones',
            paragraphs: [
              'Home Delivery eligibility is controlled through Admin-managed Delivery Zones and Serviceable 6-digit Indian PIN codes. During checkout, entering your PIN code checks live serviceability and calculates any applicable delivery fee before you place your order.',
            ],
          },
          {
            heading: '3. Delivery Charges & Free Delivery',
            items: [
              'Delivery charges are displayed transparently in the Checkout Order Summary after entering your PIN code.',
              'Store Pickup always carries a ₹0 delivery charge.',
              'Free Home Delivery applies automatically at checkout if an administrator has configured a ₹0 zone charge or an order subtotal threshold (`free_delivery_min_order`) for your PIN zone and your order meets that requirement.',
              'No flat rate is added outside configured zones, and delivery quotes are always verified by the server when placing the order.',
            ],
          },
          {
            heading: '4. Estimated Delivery Information',
            paragraphs: [
              'When an administrator configures an estimated delivery message for a specific PIN zone, that estimate appears beside the PIN quote at checkout and in your order summary. Dispatch begins only after online payment is confirmed as Paid (including staff verification for UPI QR payments).',
            ],
          },
          {
            heading: '5. When Home Delivery May Be Unavailable',
            items: [
              'Delivery zones or serviceable PIN codes have not been configured yet by store administration, or your entered 6-digit PIN code falls outside active delivery zones.',
              'An item in your bag becomes unavailable or lacks sufficient stock prior to reservation.',
              'Payment remains pending, under manual UPI verification, or flagged for gateway reconciliation.',
            ],
            paragraphsAfter: [
              `Store location for Pickup Orders (${details.shopAddress || 'configured in store settings'}) can also be opened on Google Maps from checkout or our Contact Us page.`,
            ],
          },
        ],
      }

    default:
      return {
        meta: {
          id: 'about',
          title: BUSINESS_INFO.brandName,
          breadcrumb: 'Information',
          eyebrow: 'ISRA MOBILES',
          lead: 'Official storefront information and policies.',
        },
        sections: [],
      }
  }
}

function createActionElement(doc, action) {
  const link = doc.createElement('a')
  link.href = action.href
  link.className = `button button-${action.variant || 'light'}`
  if (action.external) {
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
  }
  link.textContent = action.label
  return link
}

export function renderInfoPageContent(
  root,
  pageId,
  { storeConfig = null } = {}
) {
  if (!root) return

  const data = buildInfoPageSections(pageId, storeConfig)
  const doc = root.ownerDocument || globalThis.document
  if (!doc || typeof doc.createElement !== 'function') return

  root.replaceChildren()

  const shell = doc.createElement('div')
  shell.className = 'info-page-shell'

  const breadcrumb = doc.createElement('nav')
  breadcrumb.className = 'subpage-breadcrumb'
  breadcrumb.setAttribute('aria-label', 'Breadcrumb')
  const homeLink = doc.createElement('a')
  homeLink.href = '/'
  homeLink.textContent = 'Home'
  const sep1 = doc.createElement('span')
  sep1.setAttribute('aria-hidden', 'true')
  sep1.textContent = '/'
  const groupSpan = doc.createElement('span')
  groupSpan.textContent = 'Information & Policies'
  const sep2 = doc.createElement('span')
  sep2.setAttribute('aria-hidden', 'true')
  sep2.textContent = '/'
  const currentSpan = doc.createElement('span')
  currentSpan.textContent = data.meta.breadcrumb
  breadcrumb.append(homeLink, sep1, groupSpan, sep2, currentSpan)
  shell.append(breadcrumb)

  const header = doc.createElement('header')
  header.className = 'info-page-header'

  const eyebrow = doc.createElement('span')
  eyebrow.className = 'eyebrow'
  eyebrow.textContent = data.meta.eyebrow

  const title = doc.createElement('h1')
  title.className = 'info-page-title'
  title.textContent = data.meta.title

  const lead = doc.createElement('p')
  lead.className = 'info-page-lead'
  lead.textContent = data.meta.lead

  header.append(eyebrow, title, lead)

  if (Array.isArray(data.actions) && data.actions.length > 0) {
    const actionRow = doc.createElement('div')
    actionRow.className = 'info-page-actions'
    data.actions.forEach((act) => actionRow.append(createActionElement(doc, act)))
    header.append(actionRow)
  }

  shell.append(header)

  const layout = doc.createElement('div')
  layout.className = 'info-page-layout'

  const sidebar = doc.createElement('aside')
  sidebar.className = 'info-page-sidebar'
  sidebar.setAttribute('aria-label', 'Information and policy pages')

  const sidebarTitle = doc.createElement('span')
  sidebarTitle.className = 'eyebrow info-sidebar-eyebrow'
  sidebarTitle.textContent = 'INFORMATION & POLICIES'

  const navList = doc.createElement('nav')
  navList.className = 'info-sidebar-nav'
  navList.setAttribute('aria-label', 'Policy navigation')

  POLICY_PAGE_NAV.forEach((entry) => {
    const navLink = doc.createElement('a')
    navLink.href = entry.href
    navLink.className = `info-sidebar-link${entry.id === pageId ? ' is-current' : ''}`
    if (entry.id === pageId) {
      navLink.setAttribute('aria-current', 'page')
    }
    const labelSpan = doc.createElement('span')
    labelSpan.textContent = entry.label
    navLink.append(labelSpan)
    const iconHolder = doc.createElement('span')
    iconHolder.className = 'info-sidebar-arrow'
    iconHolder.setAttribute('aria-hidden', 'true')
    iconHolder.innerHTML = renderIconSvg('arrowUpRight', { size: 14 })
    navLink.append(iconHolder)
    navList.append(navLink)
  })

  sidebar.append(sidebarTitle, navList)

  const article = doc.createElement('article')
  article.className = 'info-page-article'

  if (Array.isArray(data.contactCards) && data.contactCards.length > 0) {
    const cardsGrid = doc.createElement('div')
    cardsGrid.className = 'info-contact-grid'
    data.contactCards.forEach((card) => {
      const cardEl = doc.createElement('div')
      cardEl.className = 'info-contact-card'

      const cardLabel = doc.createElement('span')
      cardLabel.className = 'eyebrow'
      cardLabel.textContent = card.label

      const cardVal = doc.createElement('p')
      cardVal.className = 'info-contact-value'
      cardVal.textContent = card.value

      cardEl.append(cardLabel, cardVal)
      if (card.link?.href) {
        const cardLink = doc.createElement('a')
        cardLink.href = card.link.href
        cardLink.className = 'text-link info-contact-link'
        if (card.link.external) {
          cardLink.target = '_blank'
          cardLink.rel = 'noopener noreferrer'
        }
        cardLink.textContent = `${card.link.label}${card.link.external ? ' ↗' : ''}`
        cardEl.append(cardLink)
      }
      cardsGrid.append(cardEl)
    })
    article.append(cardsGrid)
  }

  ;(data.sections || []).forEach((section) => {
    const secEl = doc.createElement('section')
    secEl.className = 'info-content-section'

    const h2 = doc.createElement('h2')
    h2.textContent = section.heading
    secEl.append(h2)

    ;(section.paragraphs || []).forEach((paraText) => {
      const p = doc.createElement('p')
      p.textContent = paraText
      secEl.append(p)
    })

    if (Array.isArray(section.items) && section.items.length > 0) {
      const ul = doc.createElement('ul')
      ul.className = 'info-content-list'
      section.items.forEach((itemText) => {
        const li = doc.createElement('li')
        li.textContent = itemText
        ul.append(li)
      })
      secEl.append(ul)
    }

    ;(section.paragraphsAfter || []).forEach((paraText) => {
      const p = doc.createElement('p')
      p.textContent = paraText
      secEl.append(p)
    })

    article.append(secEl)
  })

  layout.append(sidebar, article)
  shell.append(layout)
  root.append(shell)
}
