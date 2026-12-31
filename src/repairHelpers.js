import { readCookie } from './auth.js'
import { resolveApiOrigin, resolveMediaUrl } from './catalogueFilters.js'

export const REPAIR_BOOKING_DRAFT_STORAGE_KEY = 'isra_mobiles_repair_booking_draft'

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const IST_DATE_FORMATTER =
  typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      })
    : null

export const APPOINTMENT_STATUS_META = {
  pending: {
    label: 'Pending',
    tone: 'neutral',
    message:
      'Your appointment request has been received and is pending confirmation from ISRA MOBILES.',
  },
  confirmed: {
    label: 'Confirmed',
    tone: 'active',
    message:
      'Your repair slot is confirmed. Please visit the ISRA MOBILES repair desk at your scheduled time.',
  },
  completed: {
    label: 'Completed',
    tone: 'success',
    message: 'This repair appointment has been marked as completed.',
  },
  cancelled: {
    label: 'Cancelled',
    tone: 'danger',
    message: 'This repair appointment has been cancelled.',
  },
  no_show: {
    label: 'No Show',
    tone: 'danger',
    message: 'This appointment was marked as a no-show.',
  },
}

const INR_FORMATTER_WHOLE = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
})

const INR_FORMATTER_DECIMALS = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function buildApiUrl(path, apiOriginOverride = '') {
  const origin = resolveApiOrigin(apiOriginOverride)
  return `${origin}${path}`
}

function extractResponseError(data, fallbackMessage) {
  if (data && typeof data === 'object') {
    if (typeof data.detail === 'string' && data.detail.trim()) {
      return data.detail.trim()
    }
    for (const val of Object.values(data)) {
      if (Array.isArray(val) && val.length > 0) {
        return String(val[0])
      }
      if (typeof val === 'string' && val.trim()) {
        return val.trim()
      }
    }
  }
  return fallbackMessage
}

async function fetchJsonSafely(
  url,
  { fetchImpl = fetch, signal, credentials = 'same-origin', errorLabel = 'data' } = {}
) {
  let response
  try {
    response = await fetchImpl(url, {
      method: 'GET',
      credentials,
      signal,
    })
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, aborted: true, status: 0, code: 'aborted', error: '', data: null }
    }
    return {
      ok: false,
      aborted: false,
      status: 0,
      code: 'network_error',
      error: `Unable to reach ISRA MOBILES server while loading ${errorLabel}. Check your connection and try again.`,
      data: null,
    }
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const fallback =
      response.status === 404
        ? `The requested ${errorLabel} could not be found or is currently inactive.`
        : `Server error (${response.status}) while loading ${errorLabel}. Please try again.`
    return {
      ok: false,
      aborted: false,
      status: response.status,
      code: (data && typeof data.code === 'string' && data.code) || '',
      error: extractResponseError(data, fallback),
      data,
    }
  }

  return {
    ok: true,
    aborted: false,
    status: response.status,
    code: '',
    error: '',
    data,
  }
}

async function resolveRepairCsrfToken({
  fetchImpl = fetch,
  apiOrigin = '',
  forceRefresh = false,
  readCookieFn = readCookie,
} = {}) {
  if (!forceRefresh) {
    const fromCookie = readCookieFn('csrftoken')
    if (fromCookie) {
      return fromCookie
    }
  }
  try {
    const res = await fetchImpl(buildApiUrl('/api/auth/csrf/', apiOrigin), {
      method: 'GET',
      credentials: 'include',
    })
    if (!res.ok) {
      return readCookieFn('csrftoken') || ''
    }
    const data = await res.json().catch(() => ({}))
    return data?.csrfToken || readCookieFn('csrftoken') || ''
  } catch {
    return readCookieFn('csrftoken') || ''
  }
}

function isCsrfFailure(responseStatus, data) {
  if (responseStatus !== 403) return false
  const detail = String(data?.detail || '').toLowerCase()
  return detail.includes('csrf')
}

async function postAuthenticatedRepairJson(
  path,
  bodyObj,
  {
    fetchImpl = fetch,
    apiOrigin = '',
    readCookieFn = readCookie,
    errorLabel = 'repair appointment',
  } = {}
) {
  const url = buildApiUrl(path, apiOrigin)
  let csrfToken = await resolveRepairCsrfToken({
    fetchImpl,
    apiOrigin,
    forceRefresh: false,
    readCookieFn,
  })

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const headers = {
      'Content-Type': 'application/json',
    }
    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken
    }

    let response
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify(bodyObj ?? {}),
      })
    } catch {
      return {
        ok: false,
        status: 0,
        code: 'network_error',
        authRequired: false,
        error: `Unable to reach ISRA MOBILES server while submitting your ${errorLabel}. Check your connection and try again.`,
        data: null,
      }
    }

    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }

    if (attempt === 0 && isCsrfFailure(response.status, data)) {
      csrfToken = await resolveRepairCsrfToken({
        fetchImpl,
        apiOrigin,
        forceRefresh: true,
        readCookieFn,
      })
      if (csrfToken) {
        continue
      }
    }

    if (response.ok) {
      return {
        ok: true,
        status: response.status,
        code: '',
        authRequired: false,
        error: '',
        data,
      }
    }

    const csrfError = isCsrfFailure(response.status, data)
    const serverCode = (data && typeof data.code === 'string' && data.code) || ''
    const authRequired =
      !csrfError &&
      (response.status === 401 ||
        (response.status === 403 && serverCode !== 'inactive_customer'))

    const fallback = csrfError
      ? 'Security verification (CSRF) failed. Please refresh the page and try again.'
      : authRequired
        ? 'Your customer session expired. Sign in with your email OTP to continue.'
        : `Unable to complete ${errorLabel} (${response.status}). Please try again.`

    return {
      ok: false,
      status: response.status,
      code: csrfError ? 'csrf_failed' : serverCode || (authRequired ? 'auth_required' : 'server_error'),
      authRequired,
      error: extractResponseError(data, fallback),
      data,
    }
  }

  return {
    ok: false,
    status: 403,
    code: 'csrf_failed',
    authRequired: false,
    error: 'Security verification (CSRF) failed. Please refresh the page and try again.',
    data: null,
  }
}

export async function fetchRepairBrands({
  fetchImpl = fetch,
  apiOrigin = '',
  signal,
} = {}) {
  const result = await fetchJsonSafely(buildApiUrl('/api/repairs/brands/', apiOrigin), {
    fetchImpl,
    signal,
    errorLabel: 'device brands',
  })
  if (!result.ok) {
    return { ...result, brands: [] }
  }
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      aborted: false,
      status: result.status,
      error: 'Received unexpected brand directory format from server.',
      brands: [],
    }
  }
  return {
    ok: true,
    aborted: false,
    status: result.status,
    error: '',
    brands: result.data,
  }
}

export async function fetchRepairBrandModels(
  brandSlug,
  { deviceType = '', fetchImpl = fetch, apiOrigin = '', signal } = {}
) {
  const cleanSlug = String(brandSlug || '').trim()
  if (!cleanSlug) {
    return {
      ok: false,
      aborted: false,
      status: 400,
      error: 'A valid brand must be selected first.',
      models: [],
    }
  }

  const query = deviceType ? `?device_type=${encodeURIComponent(deviceType)}` : ''
  const result = await fetchJsonSafely(
    buildApiUrl(`/api/repairs/brands/${encodeURIComponent(cleanSlug)}/models/${query}`, apiOrigin),
    {
      fetchImpl,
      signal,
      errorLabel: 'device models',
    }
  )
  if (!result.ok) {
    return { ...result, models: [] }
  }
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      aborted: false,
      status: result.status,
      error: 'Received unexpected device models format from server.',
      models: [],
    }
  }
  return {
    ok: true,
    aborted: false,
    status: result.status,
    error: '',
    models: result.data,
  }
}

export async function fetchRepairCategories({
  fetchImpl = fetch,
  apiOrigin = '',
  signal,
} = {}) {
  const result = await fetchJsonSafely(buildApiUrl('/api/repairs/categories/', apiOrigin), {
    fetchImpl,
    signal,
    errorLabel: 'repair categories',
  })
  if (!result.ok) {
    return { ...result, categories: [] }
  }
  if (!Array.isArray(result.data)) {
    return {
      ok: false,
      aborted: false,
      status: result.status,
      error: 'Received unexpected repair categories format from server.',
      categories: [],
    }
  }
  return {
    ok: true,
    aborted: false,
    status: result.status,
    error: '',
    categories: result.data,
  }
}

export async function fetchModelRepairServices(
  modelSlug,
  { fetchImpl = fetch, apiOrigin = '', signal } = {}
) {
  const cleanSlug = String(modelSlug || '').trim()
  if (!cleanSlug) {
    return {
      ok: false,
      aborted: false,
      status: 400,
      error: 'A valid device model must be selected first.',
      payload: null,
    }
  }

  const result = await fetchJsonSafely(
    buildApiUrl(`/api/repairs/models/${encodeURIComponent(cleanSlug)}/services/`, apiOrigin),
    {
      fetchImpl,
      signal,
      errorLabel: 'repair services',
    }
  )
  if (!result.ok) {
    return { ...result, payload: null }
  }
  if (
    !result.data ||
    typeof result.data !== 'object' ||
    !Array.isArray(result.data.services) ||
    !result.data.device_model
  ) {
    return {
      ok: false,
      aborted: false,
      status: result.status,
      error: 'Received unexpected repair services payload from server.',
      payload: null,
    }
  }
  return {
    ok: true,
    aborted: false,
    status: result.status,
    error: '',
    payload: result.data,
  }
}

export function formatRepairCurrency(rawAmount) {
  if (rawAmount === null || rawAmount === undefined || rawAmount === '') {
    return ''
  }
  const num = Number(rawAmount)
  if (!Number.isFinite(num) || num < 0) {
    return ''
  }
  const hasFraction = Math.round(num * 100) % 100 !== 0
  const formatted = hasFraction
    ? INR_FORMATTER_DECIMALS.format(num)
    : INR_FORMATTER_WHOLE.format(num)
  return `₹${formatted}`
}

export function formatRepairDuration(minutes) {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes) || minutes <= 0) {
    return null
  }
  const whole = Math.round(minutes)
  if (whole < 60) {
    return `${whole} min`
  }
  const hrs = Math.floor(whole / 60)
  const mins = whole % 60
  return mins === 0 ? `${hrs} hr` : `${hrs} hr ${mins} min`
}

export function formatRepairWarranty(warrantyDays) {
  if (typeof warrantyDays !== 'number' || !Number.isFinite(warrantyDays) || warrantyDays < 0) {
    return null
  }
  const days = Math.round(warrantyDays)
  if (days === 0) {
    return '0-day warranty'
  }
  return days === 1 ? '1-day warranty' : `${days}-day warranty`
}

export function getRepairServiceDisplay(service) {
  if (!service || typeof service !== 'object') {
    return {
      priceType: 'not_configured',
      primaryPriceText: 'Price unavailable',
      supportingText: 'Please contact ISRA MOBILES for pricing.',
      tierBadgeText: 'Unavailable',
      toneClass: 'is-not-configured',
      hasNumericalPrice: false,
      durationText: null,
      warrantyText: null,
      partQualityText: null,
      isAvailable: false,
    }
  }

  const priceType = String(service.price_type || 'not_configured')
  const durationText =
    priceType === 'not_configured'
      ? null
      : formatRepairDuration(service.estimated_duration_minutes)
  const warrantyText =
    priceType === 'not_configured'
      ? null
      : formatRepairWarranty(service.warranty_days)

  let partQualityText = null
  if (
    priceType !== 'not_configured' &&
    typeof service.part_quality === 'string' &&
    service.part_quality &&
    service.part_quality !== 'not_applicable'
  ) {
    partQualityText =
      service.part_quality_display ||
      `${service.part_quality.charAt(0).toUpperCase()}${service.part_quality.slice(1)}`
  }

  const formattedAmount = formatRepairCurrency(service.price)

  if (priceType === 'fixed' && formattedAmount) {
    return {
      priceType: 'fixed',
      primaryPriceText: formattedAmount,
      supportingText: '',
      tierBadgeText: 'Fixed Price',
      toneClass: 'is-fixed',
      hasNumericalPrice: true,
      durationText,
      warrantyText,
      partQualityText,
      isAvailable: Boolean(service.is_available),
    }
  }

  if (priceType === 'starting_from' && formattedAmount) {
    return {
      priceType: 'starting_from',
      primaryPriceText: `Starting from ${formattedAmount}`,
      supportingText: 'Final amount depends on exact component inspection.',
      tierBadgeText: 'Starting Price',
      toneClass: 'is-starting-from',
      hasNumericalPrice: true,
      durationText,
      warrantyText,
      partQualityText,
      isAvailable: Boolean(service.is_available),
    }
  }

  if (priceType === 'inspection_required') {
    return {
      priceType: 'inspection_required',
      primaryPriceText: 'Inspection required',
      supportingText: 'Final repair cost will be confirmed after physical inspection.',
      tierBadgeText: 'Inspection Needed',
      toneClass: 'is-inspection-required',
      hasNumericalPrice: false,
      durationText,
      warrantyText,
      partQualityText,
      isAvailable: Boolean(service.is_available),
    }
  }

  return {
    priceType: 'not_configured',
    primaryPriceText: 'Price unavailable',
    supportingText: 'Please contact ISRA MOBILES for pricing.',
    tierBadgeText: 'Not Configured',
    toneClass: 'is-not-configured',
    hasNumericalPrice: false,
    durationText: null,
    warrantyText: null,
    partQualityText: null,
    isAvailable: false,
  }
}

export function resolveRepairAssetUrl(rawUrl, apiOrigin = '') {
  return resolveMediaUrl(rawUrl, resolveApiOrigin(apiOrigin))
}

export function mapRepairCategoryIcon(rawIcon = '') {
  const token = String(rawIcon || '').trim().toLowerCase()
  if (token.includes('display') || token.includes('screen') || token.includes('glass')) {
    return 'smartphone'
  }
  if (token.includes('battery') || token.includes('power') || token.includes('charging')) {
    return 'sliders'
  }
  if (token.includes('water') || token.includes('shield') || token.includes('software')) {
    return 'shieldCheck'
  }
  if (token.includes('board') || token.includes('chip') || token.includes('component')) {
    return 'components'
  }
  return 'repair'
}

/**
 * Return current YYYY-MM-DD calendar date in Asia/Kolkata regardless of visitor device timezone.
 */
export function getIstTodayIsoDate(date = new Date()) {
  if (IST_DATE_FORMATTER) {
    const formatted = IST_DATE_FORMATTER.format(date)
    if (ISO_DATE_RE.test(formatted)) {
      return formatted
    }
  }
  const istMillis = date.getTime() + 330 * 60 * 1000
  const ist = new Date(istMillis)
  const y = ist.getUTCFullYear()
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0')
  const d = String(ist.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function addDaysToIsoDate(isoDate, days = 0) {
  if (!ISO_DATE_RE.test(String(isoDate || '').trim())) {
    return ''
  }
  const [y, m, d] = String(isoDate).trim().split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + Number(days || 0)))
  const ry = dt.getUTCFullYear()
  const rm = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const rd = String(dt.getUTCDate()).padStart(2, '0')
  return `${ry}-${rm}-${rd}`
}

export function formatRepairAppointmentDate(isoDate) {
  if (!ISO_DATE_RE.test(String(isoDate || '').trim())) {
    return String(isoDate || '')
  }
  const [y, m, d] = String(isoDate).trim().split('-').map(Number)
  const utcDate = new Date(Date.UTC(y, m - 1, d))
  return utcDate.toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatRepairTime12h(timeStr) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(String(timeStr || '').trim())
  if (!match) {
    return String(timeStr || '')
  }
  const hour24 = Number.parseInt(match[1], 10)
  const mins = match[2]
  const period = hour24 >= 12 ? 'PM' : 'AM'
  const hour12 = hour24 % 12 || 12
  return `${String(hour12).padStart(2, '0')}:${mins} ${period}`
}

export function formatRepairTimeWindow(startTime, endTime) {
  const startLabel = formatRepairTime12h(startTime)
  const endLabel = formatRepairTime12h(endTime)
  if (startLabel && endLabel) {
    return `${startLabel} - ${endLabel}`
  }
  return startLabel || endLabel || ''
}

export function isBookableRepairService(service) {
  return Boolean(
    service &&
      typeof service === 'object' &&
      service.is_available !== false &&
      service.price_type &&
      service.price_type !== 'not_configured' &&
      service.repair_category_id
  )
}

export function getAppointmentStatusMeta(statusValue, displayLabel = '') {
  const key = String(statusValue || '').trim().toLowerCase()
  const base = APPOINTMENT_STATUS_META[key] || {
    label: displayLabel || key || 'Pending',
    tone: 'neutral',
    message: 'Repair appointment status updated.',
  }
  return {
    status: key,
    label: displayLabel || base.label,
    tone: base.tone,
    message: base.message,
  }
}

export function getAppointmentPricingDisclaimer(priceType) {
  if (priceType === 'fixed') {
    return 'This booking is for an in-store repair visit at ISRA MOBILES. Quoted fixed pricing applies to the selected repair unless bench inspection reveals additional hardware faults approved by you.'
  }
  if (priceType === 'starting_from') {
    return 'This booking is for an in-store repair visit at ISRA MOBILES. Starting prices are indicative minimum estimates only and are not guaranteed final repair costs; your final quote will be confirmed after physical inspection.'
  }
  if (priceType === 'inspection_required') {
    return 'This booking is for an in-store repair visit at ISRA MOBILES. Physical bench inspection is required before a repair quote can be confirmed.'
  }
  return 'This booking is for an in-store repair visit at ISRA MOBILES. Final repair charges will be confirmed at the repair desk after inspection.'
}

export function getAppointmentPriceSummary(appointment) {
  if (!appointment || typeof appointment !== 'object') {
    return { primaryText: 'Price unavailable', hasNumeric: false, badgeText: 'Not Configured' }
  }
  const priceType = String(appointment.price_type || 'not_configured')
  const rawPrice = appointment.quoted_price ?? appointment.price ?? null
  const formatted = formatRepairCurrency(rawPrice)

  if (priceType === 'fixed' && formatted) {
    return {
      primaryText: formatted,
      hasNumeric: true,
      badgeText: appointment.price_type_display || 'Fixed Price',
    }
  }
  if (priceType === 'starting_from' && formatted) {
    return {
      primaryText: `Starting from ${formatted}`,
      hasNumeric: true,
      badgeText: appointment.price_type_display || 'Starting From',
    }
  }
  if (priceType === 'inspection_required') {
    return {
      primaryText: 'Inspection required',
      hasNumeric: false,
      badgeText: appointment.price_type_display || 'Inspection Required',
    }
  }
  return {
    primaryText: 'Price not configured',
    hasNumeric: false,
    badgeText: appointment.price_type_display || 'Not Configured',
  }
}

export function readRepairBookingDraftFromUrl(searchString = '') {
  const raw = String(searchString || '').trim()
  if (!raw) {
    return { brandSlug: '', modelSlug: '', categorySlug: '', appointmentDate: '', startTime: '' }
  }
  const params = new URLSearchParams(raw.startsWith('?') ? raw.slice(1) : raw)
  const rawDate = (params.get('date') || '').trim()
  return {
    brandSlug: (params.get('brand') || '').trim(),
    modelSlug: (params.get('model') || '').trim(),
    categorySlug: (params.get('service') || '').trim(),
    appointmentDate: ISO_DATE_RE.test(rawDate) ? rawDate : '',
    startTime: (params.get('slot') || '').trim(),
  }
}

export function saveRepairBookingDraft(draft, { storage = globalThis.sessionStorage } = {}) {
  if (!storage || typeof storage.setItem !== 'function') {
    return
  }
  if (!draft || typeof draft !== 'object') {
    return
  }
  const normalized = {
    brandSlug: String(draft.brandSlug || '').trim(),
    modelSlug: String(draft.modelSlug || '').trim(),
    categorySlug: String(draft.categorySlug || '').trim(),
    appointmentDate: ISO_DATE_RE.test(String(draft.appointmentDate || '').trim())
      ? String(draft.appointmentDate).trim()
      : '',
    startTime: String(draft.startTime || '').trim(),
    issueDescription: String(draft.issueDescription || '').slice(0, 1500),
  }
  if (!normalized.brandSlug) {
    return
  }
  try {
    storage.setItem(REPAIR_BOOKING_DRAFT_STORAGE_KEY, JSON.stringify(normalized))
  } catch {
    // Ignore storage quota or private-mode restriction safely
  }
}

export function loadRepairBookingDraft({
  searchString = '',
  storage = globalThis.sessionStorage,
} = {}) {
  const urlDraft = readRepairBookingDraftFromUrl(searchString)
  let stored = null
  if (storage && typeof storage.getItem === 'function') {
    try {
      const raw = storage.getItem(REPAIR_BOOKING_DRAFT_STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') {
          stored = parsed
        }
      }
    } catch {
      stored = null
    }
  }

  const brandSlug = urlDraft.brandSlug || String(stored?.brandSlug || '').trim()
  const modelSlug = urlDraft.modelSlug || String(stored?.modelSlug || '').trim()
  const categorySlug = urlDraft.categorySlug || String(stored?.categorySlug || '').trim()
  const appointmentDate =
    urlDraft.appointmentDate ||
    (ISO_DATE_RE.test(String(stored?.appointmentDate || '').trim())
      ? String(stored.appointmentDate).trim()
      : '')
  const startTime = urlDraft.startTime || String(stored?.startTime || '').trim()

  const sameServiceAsStored =
    stored &&
    (!modelSlug || !stored.modelSlug || stored.modelSlug === modelSlug) &&
    (!categorySlug || !stored.categorySlug || stored.categorySlug === categorySlug)

  return {
    brandSlug,
    modelSlug,
    categorySlug,
    appointmentDate,
    startTime,
    issueDescription: sameServiceAsStored
      ? String(stored?.issueDescription || '').slice(0, 1500)
      : '',
  }
}

export function clearRepairBookingDraft({ storage = globalThis.sessionStorage } = {}) {
  if (!storage || typeof storage.removeItem !== 'function') {
    return
  }
  try {
    storage.removeItem(REPAIR_BOOKING_DRAFT_STORAGE_KEY)
  } catch {
    // Ignore safely
  }
}

export function buildRepairsBookingUrl(draft = {}, { includeHash = false } = {}) {
  const params = new URLSearchParams()
  if (draft.brandSlug) params.set('brand', String(draft.brandSlug).trim())
  if (draft.modelSlug) params.set('model', String(draft.modelSlug).trim())
  if (draft.categorySlug) params.set('service', String(draft.categorySlug).trim())
  if (draft.appointmentDate && ISO_DATE_RE.test(String(draft.appointmentDate).trim())) {
    params.set('date', String(draft.appointmentDate).trim())
  }
  if (draft.startTime) params.set('slot', String(draft.startTime).trim())

  const query = params.toString()
  const hash = includeHash && draft.categorySlug ? '#repairBookingSection' : ''
  return query ? `/repairs/?${query}${hash}` : '/repairs/'
}

export function parseMyRepairAppointmentsRoute(pathname = '/') {
  const cleaned = String(pathname || '/').replace(/\/+$/, '') || '/'
  if (cleaned === '/my-repair-appointments') {
    return { mode: 'list', referenceNumber: '' }
  }

  const prefix = '/my-repair-appointments/'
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
        referenceNumber: decoded,
      }
    }
  }

  return { mode: 'list', referenceNumber: '' }
}

export async function fetchRepairAvailability(
  dateIso,
  { fetchImpl = fetch, apiOrigin = '', signal } = {}
) {
  const cleanDate = String(dateIso || '').trim()
  if (!ISO_DATE_RE.test(cleanDate)) {
    return {
      ok: false,
      aborted: false,
      status: 400,
      code: 'invalid_date',
      error: 'Enter a valid appointment date in YYYY-MM-DD format.',
      payload: null,
    }
  }

  const result = await fetchJsonSafely(
    buildApiUrl(`/api/repairs/availability/?date=${encodeURIComponent(cleanDate)}`, apiOrigin),
    {
      fetchImpl,
      signal,
      errorLabel: 'appointment availability',
    }
  )

  if (!result.ok) {
    return {
      ok: false,
      aborted: result.aborted,
      status: result.status,
      code: result.code || 'unavailable_date',
      error: result.error,
      payload: null,
    }
  }

  if (
    !result.data ||
    typeof result.data !== 'object' ||
    typeof result.data.is_open !== 'boolean' ||
    !Array.isArray(result.data.slots)
  ) {
    return {
      ok: false,
      aborted: false,
      status: result.status,
      code: 'invalid_payload',
      error: 'Received unexpected appointment availability format from server.',
      payload: null,
    }
  }

  return {
    ok: true,
    aborted: false,
    status: result.status,
    code: '',
    error: '',
    payload: result.data,
  }
}

export async function createRepairAppointment(
  {
    deviceModelId,
    deviceModelSlug = '',
    repairCategoryId,
    repairCategorySlug = '',
    appointmentDate,
    startTime,
    issueDescription = '',
  } = {},
  { fetchImpl = fetch, apiOrigin = '', readCookieFn = readCookie } = {}
) {
  const requestBody = {
    ...(deviceModelId ? { device_model_id: Number(deviceModelId) } : {}),
    ...(deviceModelSlug ? { device_model_slug: String(deviceModelSlug).trim() } : {}),
    ...(repairCategoryId ? { repair_category_id: Number(repairCategoryId) } : {}),
    ...(repairCategorySlug ? { repair_category_slug: String(repairCategorySlug).trim() } : {}),
    appointment_date: String(appointmentDate || '').trim(),
    start_time: String(startTime || '').trim(),
    issue_description: String(issueDescription || '').trim().slice(0, 1500),
  }

  const res = await postAuthenticatedRepairJson('/api/repairs/appointments/', requestBody, {
    fetchImpl,
    apiOrigin,
    readCookieFn,
    errorLabel: 'appointment booking',
  })

  if (!res.ok) {
    return { ...res, appointment: null }
  }

  if (!res.data || typeof res.data !== 'object' || !res.data.reference_number) {
    return {
      ok: false,
      status: res.status,
      code: 'invalid_response',
      authRequired: false,
      error: 'Received unexpected confirmation payload from server.',
      data: res.data,
      appointment: null,
    }
  }

  return {
    ...res,
    appointment: res.data,
  }
}

export async function fetchMyRepairAppointments(
  page = 1,
  { fetchImpl = fetch, apiOrigin = '', signal } = {}
) {
  const safePage = Math.max(1, Number.parseInt(page, 10) || 1)
  const res = await fetchJsonSafely(
    buildApiUrl(`/api/repairs/appointments/?page=${safePage}`, apiOrigin),
    {
      fetchImpl,
      signal,
      credentials: 'include',
      errorLabel: 'your repair appointments',
    }
  )

  const authRequired = res.status === 401 || res.status === 403
  if (!res.ok) {
    return { ...res, authRequired, payload: null }
  }

  return {
    ...res,
    authRequired: false,
    payload: res.data,
  }
}

export async function fetchMyRepairAppointmentDetail(
  referenceNumber,
  { fetchImpl = fetch, apiOrigin = '', signal } = {}
) {
  const cleanRef = String(referenceNumber || '').trim()
  if (!cleanRef) {
    return {
      ok: false,
      aborted: false,
      status: 400,
      authRequired: false,
      notFound: true,
      error: 'Missing appointment reference number.',
      appointment: null,
    }
  }

  const res = await fetchJsonSafely(
    buildApiUrl(`/api/repairs/appointments/${encodeURIComponent(cleanRef)}/`, apiOrigin),
    {
      fetchImpl,
      signal,
      credentials: 'include',
      errorLabel: 'repair appointment details',
    }
  )

  const authRequired = res.status === 401 || res.status === 403
  if (!res.ok) {
    return {
      ...res,
      authRequired,
      notFound: res.status === 404,
      appointment: null,
    }
  }

  return {
    ...res,
    authRequired: false,
    notFound: false,
    appointment: res.data,
  }
}

export async function cancelMyRepairAppointment(
  referenceNumber,
  reason = '',
  { fetchImpl = fetch, apiOrigin = '', readCookieFn = readCookie } = {}
) {
  const cleanRef = String(referenceNumber || '').trim()
  if (!cleanRef) {
    return {
      ok: false,
      status: 400,
      code: 'missing_reference',
      authRequired: false,
      error: 'Missing appointment reference number.',
      appointment: null,
    }
  }

  const res = await postAuthenticatedRepairJson(
    `/api/repairs/appointments/${encodeURIComponent(cleanRef)}/cancel/`,
    { reason: String(reason || '').trim().slice(0, 500) },
    {
      fetchImpl,
      apiOrigin,
      readCookieFn,
      errorLabel: 'appointment cancellation',
    }
  )

  return {
    ...res,
    appointment: res.ok ? res.data : null,
  }
}

/**
 * Stateful repair catalogue & booking controller with response caching and stale-response cancellation.
 */
export function createRepairCatalogueController({
  fetchImpl = fetch,
  apiOrigin = '',
  onStateChange = null,
  todayIstFn = getIstTodayIsoDate,
  readCookieFn = readCookie,
} = {}) {
  const state = {
    brands: [],
    brandsLoading: false,
    brandsError: '',
    selectedBrand: null,

    models: [],
    deviceTypeFilter: '',
    modelsLoading: false,
    modelsError: '',
    selectedModel: null,

    servicesPayload: null,
    services: [],
    servicesLoading: false,
    servicesError: '',

    selectedService: null,
    bookingDate: '',
    minBookingDate: todayIstFn(),
    maxBookingDate: '',
    bookingWindowDays: null,
    availabilityLoading: false,
    availabilityError: '',
    availabilityErrorCode: '',
    availabilityPayload: null,
    selectedSlotStartTime: '',
    slotNotice: '',
    issueDescription: '',
    bookingSubmitting: false,
    bookingError: '',
    bookingErrorCode: '',
    confirmedAppointment: null,
  }

  let brandsLoadedOnce = false
  const modelsCache = new Map()
  const servicesCache = new Map()

  let brandsSeq = 0
  let modelsSeq = 0
  let servicesSeq = 0
  let availabilitySeq = 0

  let modelsAbort = null
  let servicesAbort = null
  let availabilityAbort = null

  function emit() {
    if (typeof onStateChange === 'function') {
      onStateChange({ ...state })
    }
  }

  function abortIfActive(controller) {
    if (controller && typeof controller.abort === 'function') {
      controller.abort()
    }
  }

  function resetBookingFields() {
    availabilitySeq += 1
    abortIfActive(availabilityAbort)
    availabilityAbort = null
    state.selectedService = null
    state.bookingDate = ''
    state.availabilityLoading = false
    state.availabilityError = ''
    state.availabilityErrorCode = ''
    state.availabilityPayload = null
    state.selectedSlotStartTime = ''
    state.slotNotice = ''
    state.issueDescription = ''
    state.bookingSubmitting = false
    state.bookingError = ''
    state.bookingErrorCode = ''
    state.confirmedAppointment = null
  }

  async function loadBrands({ force = false } = {}) {
    if (!force && brandsLoadedOnce && !state.brandsError) {
      return state.brands
    }

    const reqSeq = ++brandsSeq
    state.brandsLoading = true
    state.brandsError = ''
    emit()

    const result = await fetchRepairBrands({ fetchImpl, apiOrigin })
    if (reqSeq !== brandsSeq) {
      return state.brands
    }

    state.brandsLoading = false
    if (!result.ok) {
      if (!result.aborted) {
        state.brandsError = result.error
      }
      emit()
      return []
    }

    brandsLoadedOnce = true
    state.brands = result.brands
    state.brandsError = ''
    emit()
    return state.brands
  }

  async function selectBrand(brandSlug, { force = false } = {}) {
    const cleanSlug = String(brandSlug || '').trim()
    const targetBrand = state.brands.find((b) => b.slug === cleanSlug) || null
    if (!targetBrand) {
      return []
    }

    const alreadySelected = state.selectedBrand?.slug === cleanSlug
    if (!force && alreadySelected && !state.modelsError) {
      return state.models
    }

    // Invalidate any in-flight models, services, and availability requests cleanly
    const reqSeq = ++modelsSeq
    servicesSeq += 1
    abortIfActive(modelsAbort)
    abortIfActive(servicesAbort)
    modelsAbort = typeof AbortController === 'function' ? new AbortController() : null
    servicesAbort = null

    state.selectedBrand = targetBrand
    state.selectedModel = null
    state.deviceTypeFilter = ''
    state.models = []
    state.modelsError = ''
    state.servicesPayload = null
    state.services = []
    state.servicesError = ''
    state.servicesLoading = false
    resetBookingFields()

    if (!force && modelsCache.has(cleanSlug)) {
      state.models = modelsCache.get(cleanSlug)
      state.modelsLoading = false
      emit()
      return state.models
    }

    state.modelsLoading = true
    emit()

    const result = await fetchRepairBrandModels(cleanSlug, {
      fetchImpl,
      apiOrigin,
      signal: modelsAbort?.signal,
    })

    if (reqSeq !== modelsSeq || state.selectedBrand?.slug !== cleanSlug) {
      return []
    }

    state.modelsLoading = false
    if (!result.ok) {
      if (!result.aborted) {
        state.modelsError = result.error
      }
      emit()
      return []
    }

    modelsCache.set(cleanSlug, result.models)
    state.models = result.models
    state.modelsError = ''
    emit()
    return state.models
  }

  async function selectModel(modelSlug, { force = false } = {}) {
    const cleanSlug = String(modelSlug || '').trim()
    const targetModel = state.models.find((m) => m.slug === cleanSlug) || null
    if (!targetModel) {
      return null
    }

    const alreadySelected = state.selectedModel?.slug === cleanSlug
    if (!force && alreadySelected && !state.servicesError && state.servicesPayload) {
      return state.servicesPayload
    }

    const reqSeq = ++servicesSeq
    abortIfActive(servicesAbort)
    servicesAbort = typeof AbortController === 'function' ? new AbortController() : null

    state.selectedModel = targetModel
    state.servicesPayload = null
    state.services = []
    state.servicesError = ''
    resetBookingFields()

    if (!force && servicesCache.has(cleanSlug)) {
      const cached = servicesCache.get(cleanSlug)
      state.servicesPayload = cached
      state.services = cached.services || []
      state.servicesLoading = false
      emit()
      return cached
    }

    state.servicesLoading = true
    emit()

    const result = await fetchModelRepairServices(cleanSlug, {
      fetchImpl,
      apiOrigin,
      signal: servicesAbort?.signal,
    })

    if (reqSeq !== servicesSeq || state.selectedModel?.slug !== cleanSlug) {
      return null
    }

    state.servicesLoading = false
    if (!result.ok) {
      if (!result.aborted) {
        state.servicesError = result.error
      }
      emit()
      return null
    }

    servicesCache.set(cleanSlug, result.payload)
    state.servicesPayload = result.payload
    state.services = result.payload.services || []
    state.servicesError = ''
    emit()
    return result.payload
  }

  function setDeviceTypeFilter(deviceType = '') {
    state.deviceTypeFilter = String(deviceType || '').trim()
    emit()
  }

  function clearModelSelection() {
    servicesSeq += 1
    abortIfActive(servicesAbort)
    servicesAbort = null
    state.selectedModel = null
    state.servicesPayload = null
    state.services = []
    state.servicesLoading = false
    state.servicesError = ''
    resetBookingFields()
    emit()
  }

  function clearBrandSelection() {
    modelsSeq += 1
    servicesSeq += 1
    abortIfActive(modelsAbort)
    abortIfActive(servicesAbort)
    modelsAbort = null
    servicesAbort = null
    state.selectedBrand = null
    state.models = []
    state.deviceTypeFilter = ''
    state.modelsLoading = false
    state.modelsError = ''
    state.selectedModel = null
    state.servicesPayload = null
    state.services = []
    state.servicesLoading = false
    state.servicesError = ''
    resetBookingFields()
    emit()
  }

  async function loadAvailability(
    dateIso,
    { preferredSlot = '', preserveSelectedSlot = false } = {}
  ) {
    const cleanDate = String(dateIso || '').trim() || state.bookingDate || state.minBookingDate
    const istToday = todayIstFn()
    state.minBookingDate = state.minBookingDate && state.minBookingDate >= istToday ? state.minBookingDate : istToday

    const desiredSlot = preserveSelectedSlot
      ? state.selectedSlotStartTime
      : String(preferredSlot || '').trim()

    if (!ISO_DATE_RE.test(cleanDate)) {
      state.bookingDate = cleanDate
      state.availabilityLoading = false
      state.availabilityPayload = null
      state.selectedSlotStartTime = ''
      state.availabilityError = 'Choose a valid appointment date in YYYY-MM-DD format.'
      state.availabilityErrorCode = 'invalid_date'
      emit()
      return null
    }

    if (cleanDate < state.minBookingDate) {
      state.bookingDate = cleanDate
      state.availabilityLoading = false
      state.availabilityPayload = null
      state.selectedSlotStartTime = ''
      state.availabilityError = 'Past dates cannot be booked.'
      state.availabilityErrorCode = 'past_date'
      emit()
      return null
    }

    if (state.maxBookingDate && cleanDate > state.maxBookingDate) {
      state.bookingDate = cleanDate
      state.availabilityLoading = false
      state.availabilityPayload = null
      state.selectedSlotStartTime = ''
      state.availabilityError = state.bookingWindowDays
        ? `Appointments can be booked up to ${state.bookingWindowDays} days in advance.`
        : 'Selected date is outside the configured booking window.'
      state.availabilityErrorCode = 'unavailable_date'
      emit()
      return null
    }

    const reqSeq = ++availabilitySeq
    abortIfActive(availabilityAbort)
    availabilityAbort = typeof AbortController === 'function' ? new AbortController() : null

    state.bookingDate = cleanDate
    state.availabilityLoading = true
    state.availabilityError = ''
    state.availabilityErrorCode = ''
    state.availabilityPayload = null
    state.selectedSlotStartTime = ''
    state.slotNotice = ''
    state.bookingError = ''
    state.bookingErrorCode = ''
    emit()

    const result = await fetchRepairAvailability(cleanDate, {
      fetchImpl,
      apiOrigin,
      signal: availabilityAbort?.signal,
    })

    if (reqSeq !== availabilitySeq || state.bookingDate !== cleanDate) {
      return null
    }

    state.availabilityLoading = false
    if (!result.ok) {
      if (!result.aborted) {
        state.availabilityError = result.error
        state.availabilityErrorCode = result.code || 'availability_error'
      }
      emit()
      return null
    }

    const payload = result.payload
    state.availabilityPayload = payload
    state.availabilityError = ''
    state.availabilityErrorCode = ''

    if (ISO_DATE_RE.test(payload.min_date || '')) {
      state.minBookingDate = payload.min_date
    }
    if (ISO_DATE_RE.test(payload.max_date || '')) {
      state.maxBookingDate = payload.max_date
    }
    if (typeof payload.booking_window_days === 'number') {
      state.bookingWindowDays = payload.booking_window_days
    }

    if (desiredSlot) {
      const matched = payload.slots.find(
        (s) => s.start_time === desiredSlot && s.is_available === true
      )
      if (matched) {
        state.selectedSlotStartTime = matched.start_time
        state.slotNotice = ''
      } else {
        state.selectedSlotStartTime = ''
        state.slotNotice =
          'Your previously selected time slot is no longer available on this date. Please choose another available slot.'
      }
    }

    emit()
    return payload
  }

  async function selectService(
    categorySlugOrId,
    { initialDate = '', preferredSlot = '', initialIssue = '' } = {}
  ) {
    const cleanKey = String(categorySlugOrId ?? '').trim()
    const targetService = state.services.find(
      (svc) =>
        svc.repair_category_slug === cleanKey || String(svc.repair_category_id) === cleanKey
    )
    if (!isBookableRepairService(targetService)) {
      return null
    }

    const istToday = todayIstFn()
    state.minBookingDate = istToday
    const candidateDate =
      ISO_DATE_RE.test(initialDate) && initialDate >= istToday ? initialDate : istToday

    state.selectedService = targetService
    state.confirmedAppointment = null
    state.bookingError = ''
    state.bookingErrorCode = ''
    state.slotNotice = ''
    if (typeof initialIssue === 'string' && initialIssue) {
      state.issueDescription = initialIssue.slice(0, 1500)
    }

    await loadAvailability(candidateDate, { preferredSlot })
    return state.selectedService
  }

  function clearServiceSelection() {
    resetBookingFields()
    emit()
  }

  function selectSlot(startTime) {
    const cleanSlot = String(startTime || '').trim()
    const slots = state.availabilityPayload?.slots || []
    const targetSlot = slots.find((s) => s.start_time === cleanSlot)
    if (!targetSlot || targetSlot.is_available !== true) {
      return false
    }
    state.selectedSlotStartTime = targetSlot.start_time
    state.slotNotice = ''
    state.bookingError = ''
    state.bookingErrorCode = ''
    emit()
    return true
  }

  function setIssueDescription(text, { emitChange = true } = {}) {
    state.issueDescription = String(text ?? '').slice(0, 1500)
    if (emitChange) {
      emit()
    }
  }

  async function submitBooking() {
    if (state.bookingSubmitting) {
      return null
    }

    if (!state.selectedModel || !isBookableRepairService(state.selectedService)) {
      state.bookingError = 'Please select a valid device model and active repair service.'
      state.bookingErrorCode = 'missing_service'
      emit()
      return { ok: false, code: 'missing_service', error: state.bookingError }
    }

    if (!state.bookingDate || !ISO_DATE_RE.test(state.bookingDate)) {
      state.bookingError = 'Please choose an appointment date.'
      state.bookingErrorCode = 'missing_date'
      emit()
      return { ok: false, code: 'missing_date', error: state.bookingError }
    }

    const activeSlot = (state.availabilityPayload?.slots || []).find(
      (s) => s.start_time === state.selectedSlotStartTime && s.is_available === true
    )
    if (!activeSlot) {
      state.bookingError = 'Please choose an available time slot before confirming.'
      state.bookingErrorCode = 'missing_slot'
      emit()
      return { ok: false, code: 'missing_slot', error: state.bookingError }
    }

    state.bookingSubmitting = true
    state.bookingError = ''
    state.bookingErrorCode = ''
    emit()

    const result = await createRepairAppointment(
      {
        deviceModelId: state.selectedModel.id,
        repairCategoryId: state.selectedService.repair_category_id,
        appointmentDate: state.bookingDate,
        startTime: activeSlot.start_time,
        issueDescription: state.issueDescription,
      },
      { fetchImpl, apiOrigin, readCookieFn }
    )

    state.bookingSubmitting = false
    if (!result.ok) {
      state.bookingError = result.error
      state.bookingErrorCode = result.code || 'booking_failed'
      const shouldRefreshSlots =
        result.status === 409 ||
        ['slot_full', 'duplicate_booking', 'past_slot', 'invalid_slot', 'closed_date', 'past_date'].includes(
          result.code
        )
      if (shouldRefreshSlots && result.code !== 'duplicate_booking') {
        state.selectedSlotStartTime = ''
      }
      emit()
      if (shouldRefreshSlots) {
        const preservedErr = state.bookingError
        const preservedCode = state.bookingErrorCode
        await loadAvailability(state.bookingDate)
        state.bookingError = preservedErr
        state.bookingErrorCode = preservedCode
        emit()
      }
      return result
    }

    state.confirmedAppointment = result.appointment
    state.bookingError = ''
    state.bookingErrorCode = ''
    state.slotNotice = ''
    emit()
    return result
  }

  function resetAfterConfirmation() {
    state.confirmedAppointment = null
    state.selectedSlotStartTime = ''
    state.slotNotice = ''
    state.issueDescription = ''
    state.bookingError = ''
    state.bookingErrorCode = ''
    if (state.bookingDate) {
      void loadAvailability(state.bookingDate)
    } else {
      emit()
    }
  }

  async function restoreFromDraft(draft) {
    if (!draft || !draft.brandSlug) {
      await loadBrands()
      return
    }
    await loadBrands()
    if (!state.brands.some((b) => b.slug === draft.brandSlug)) {
      return
    }
    await selectBrand(draft.brandSlug)
    if (!draft.modelSlug || !state.models.some((m) => m.slug === draft.modelSlug)) {
      return
    }
    await selectModel(draft.modelSlug)
    if (!draft.categorySlug) {
      return
    }
    await selectService(draft.categorySlug, {
      initialDate: draft.appointmentDate || '',
      preferredSlot: draft.startTime || '',
      initialIssue: draft.issueDescription || '',
    })
  }

  return {
    getState: () => ({ ...state }),
    loadBrands,
    selectBrand,
    selectModel,
    setDeviceTypeFilter,
    clearModelSelection,
    clearBrandSelection,
    selectService,
    clearServiceSelection,
    loadAvailability,
    selectSlot,
    setIssueDescription,
    submitBooking,
    resetAfterConfirmation,
    restoreFromDraft,
  }
}
