import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRepairsBookingUrl,
  cancelMyRepairAppointment,
  clearRepairBookingDraft,
  createRepairAppointment,
  createRepairCatalogueController,
  fetchMyRepairAppointmentDetail,
  fetchMyRepairAppointments,
  fetchRepairAvailability,
  getIstTodayIsoDate,
  getRepairServiceDisplay,
  loadRepairBookingDraft,
  parseMyRepairAppointmentsRoute,
  saveRepairBookingDraft,
} from './repairHelpers.js'
import {
  renderRepairAppointmentDetail,
  renderRepairAppointmentHistoryList,
  renderRepairBookingConfirmation,
  renderRepairBookingSection,
  renderRepairBrands,
  renderRepairModels,
  renderRepairServicesSection,
} from './repairRenderers.js'

function createStubDomElement(tagName) {
  const listeners = new Map()
  const el = {
    tagName: tagName.toUpperCase(),
    className: '',
    textContent: '',
    hidden: false,
    disabled: false,
    dataset: {},
    attributes: {},
    children: [],
    style: {},
    _innerHTML: '',
    set innerHTML(val) {
      this._innerHTML = String(val)
    },
    get innerHTML() {
      return this._innerHTML
    },
    setAttribute(k, v) {
      this.attributes[k] = String(v)
    },
    getAttribute(k) {
      return this.attributes[k] ?? null
    },
    append(...nodes) {
      for (const node of nodes) {
        if (node !== null && node !== undefined) {
          this.children.push(node)
        }
      }
    },
    replaceChildren(...nodes) {
      this.children = []
      this.append(...nodes)
    },
    addEventListener(evt, cb) {
      if (!listeners.has(evt)) listeners.set(evt, [])
      listeners.get(evt).push(cb)
    },
    dispatchEvent(evt) {
      const cbs = listeners.get(evt.type) || []
      cbs.forEach((cb) => cb(evt))
    },
    findAll(pred) {
      const out = []
      if (pred(el)) out.push(el)
      for (const child of el.children) {
        if (child && typeof child.findAll === 'function') {
          out.push(...child.findAll(pred))
        }
      }
      return out
    },
    allText() {
      let txt = `${el.textContent || ''}`
      for (const child of el.children) {
        if (typeof child === 'string') {
          txt += ` ${child}`
        } else if (child && typeof child.allText === 'function') {
          txt += ` ${child.allText()}`
        }
      }
      return txt.trim()
    },
  }
  return el
}

function withStubDocument(fn) {
  const prevDoc = globalThis.document
  globalThis.document = {
    createElement: (tag) => createStubDomElement(tag),
  }
  try {
    return fn()
  } finally {
    globalThis.document = prevDoc
  }
}

test('getRepairServiceDisplay handles all 4 price types, nulls, and never leaks prices or claims unconfigured Original', () => {
  const fixed = getRepairServiceDisplay({
    price_type: 'fixed',
    price: '2500.00',
    warranty_days: 90,
    part_quality: 'original',
    part_quality_display: 'Original',
    estimated_duration_minutes: 45,
    is_available: true,
  })
  assert.equal(fixed.primaryPriceText, '₹2,500')
  assert.equal(fixed.tierBadgeText, 'Fixed Price')
  assert.equal(fixed.hasNumericalPrice, true)
  assert.equal(fixed.warrantyText, '90-day warranty')
  assert.equal(fixed.partQualityText, 'Original')
  assert.equal(fixed.durationText, '45 min')

  const starting = getRepairServiceDisplay({
    price_type: 'starting_from',
    price: '2500.00',
    warranty_days: null,
    part_quality: 'compatible',
    part_quality_display: 'Compatible',
    estimated_duration_minutes: 90,
    is_available: true,
  })
  assert.equal(starting.primaryPriceText, 'Starting from ₹2,500')
  assert.equal(starting.tierBadgeText, 'Starting Price')
  assert.equal(starting.warrantyText, null)
  assert.equal(starting.partQualityText, 'Compatible')
  assert.equal(starting.durationText, '1 hr 30 min')

  const inspection = getRepairServiceDisplay({
    price_type: 'inspection_required',
    price: null,
    warranty_days: null,
    part_quality: null,
    estimated_duration_minutes: 60,
    is_available: true,
  })
  assert.equal(inspection.primaryPriceText, 'Inspection required')
  assert.match(inspection.supportingText, /after physical inspection/i)
  assert.equal(inspection.hasNumericalPrice, false)
  assert.equal(inspection.warrantyText, null)
  assert.equal(inspection.partQualityText, null)

  const notConfigured = getRepairServiceDisplay({
    price_type: 'not_configured',
    price: null,
    warranty_days: null,
    part_quality: null,
    estimated_duration_minutes: null,
    is_available: false,
  })
  assert.equal(notConfigured.primaryPriceText, 'Price unavailable')
  assert.match(notConfigured.supportingText, /contact ISRA MOBILES/i)
  assert.equal(notConfigured.hasNumericalPrice, false)
  assert.equal(notConfigured.isAvailable, false)
})

test('createRepairCatalogueController loads brands/models/services, clears downstream on brand change, and prevents stale race responses', async () => {
  let appleModelCalls = 0
  let resolveSlowBrandA
  let resolveFastBrandB

  const fetchMock = async (url) => {
    if (url.endsWith('/api/repairs/brands/')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 1, name: 'Apple', slug: 'apple', logo_url: '', description: '' },
          { id: 2, name: 'Samsung', slug: 'samsung', logo_url: '', description: '' },
        ],
      }
    }

    if (url.endsWith('/api/repairs/brands/apple/models/')) {
      appleModelCalls += 1
      const payload = {
        ok: true,
        status: 200,
        json: async () => [
          { id: 10, name: 'iPhone 14', slug: 'apple-iphone-14', device_type: 'smartphone' },
        ],
      }
      if (appleModelCalls === 1) {
        return new Promise((resolve) => {
          resolveSlowBrandA = () => resolve(payload)
        })
      }
      return payload
    }

    if (url.endsWith('/api/repairs/brands/samsung/models/')) {
      return new Promise((resolve) => {
        resolveFastBrandB = () =>
          resolve({
            ok: true,
            status: 200,
            json: async () => [
              { id: 20, name: 'Galaxy S23', slug: 'samsung-galaxy-s23', device_type: 'smartphone' },
            ],
          })
      })
    }

    if (url.endsWith('/api/repairs/models/samsung-galaxy-s23/services/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          brand: { id: 2, name: 'Samsung', slug: 'samsung' },
          device_model: { id: 20, name: 'Galaxy S23', slug: 'samsung-galaxy-s23', device_type: 'smartphone' },
          services: [
            {
              repair_category_id: 1,
              repair_category_name: 'Display Replacement',
              repair_category_slug: 'display-replacement',
              price_type: 'fixed',
              price: '9999.00',
              is_available: true,
            },
          ],
        }),
      }
    }

    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) }
  }

  const controller = createRepairCatalogueController({ fetchImpl: fetchMock })
  const brands = await controller.loadBrands()
  assert.equal(brands.length, 2)

  // Rapid brand selection: Apple initiated first (slow), Samsung selected second (fast)
  const slowPromise = controller.selectBrand('apple')
  const fastPromise = controller.selectBrand('samsung')

  resolveFastBrandB()
  await fastPromise

  // Now older slow Apple response resolves — MUST be discarded cleanly!
  resolveSlowBrandA()
  await slowPromise

  const stateAfterRace = controller.getState()
  assert.equal(stateAfterRace.selectedBrand.slug, 'samsung')
  assert.deepEqual(
    stateAfterRace.models.map((m) => m.slug),
    ['samsung-galaxy-s23']
  )

  // Select model and verify services loaded
  await controller.selectModel('samsung-galaxy-s23')
  assert.equal(controller.getState().selectedModel.slug, 'samsung-galaxy-s23')
  assert.equal(controller.getState().services.length, 1)

  // Switching to Apple clears previous model & services immediately before settling
  await controller.selectBrand('apple')
  const clearedState = controller.getState()
  assert.equal(clearedState.selectedBrand.slug, 'apple')
  assert.equal(clearedState.selectedModel, null)
  assert.equal(clearedState.services.length, 0)
  assert.deepEqual(
    clearedState.models.map((m) => m.slug),
    ['apple-iphone-14']
  )
})

test('createRepairCatalogueController surfaces network/404/500/malformed errors without fake data', async () => {
  const errController = createRepairCatalogueController({
    fetchImpl: async () => ({
      ok: false,
      status: 500,
      json: async () => ({ detail: 'Database temporarily unavailable.' }),
    }),
  })
  await errController.loadBrands()
  const s = errController.getState()
  assert.equal(s.brands.length, 0)
  assert.equal(s.brandsError, 'Database temporarily unavailable.')

  const badJsonController = createRepairCatalogueController({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ unexpected: true }),
    }),
  })
  await badJsonController.loadBrands()
  assert.match(badJsonController.getState().brandsError, /unexpected/i)
  assert.equal(badJsonController.getState().brands.length, 0)
})

test('DOM renderers handle missing/broken images, null warranty/part quality, pricing tiers, loading, and errors cleanly', () => {
  withStubDocument(() => {
    const brandsContainer = createStubDomElement('div')
    renderRepairBrands(brandsContainer, {
      brandsLoading: false,
      brandsError: '',
      selectedBrand: { slug: 'apple', name: 'Apple' },
      brands: [
        { id: 1, name: 'Apple', slug: 'apple', logo_url: '/media/repairs/brands/broken.png' },
        { id: 2, name: 'OnePlus', slug: 'oneplus', logo_url: '' },
      ],
    })
    const brandImgs = brandsContainer.findAll((el) => el.tagName === 'IMG')
    assert.equal(brandImgs.length, 1)
    // Simulate image load error -> gracefully replaces img with fallback icon box
    brandImgs[0].dispatchEvent({ type: 'error' })
    assert.equal(brandsContainer.findAll((el) => el.tagName === 'IMG').length, 0)
    assert.equal(
      brandsContainer.findAll((el) => el.className === 'repair-brand-fallback').length,
      2
    )

    // Render models with null image URL cleanly
    const modelsContainer = createStubDomElement('div')
    renderRepairModels(modelsContainer, {
      selectedBrand: { name: 'Apple', slug: 'apple' },
      modelsLoading: false,
      modelsError: '',
      selectedModel: { slug: 'apple-iphone-14' },
      models: [
        {
          id: 5,
          name: 'iPhone 14',
          slug: 'apple-iphone-14',
          device_type: 'smartphone',
          device_type_display: 'Smartphone',
          release_year: 2022,
          image_url: '',
        },
      ],
    })
    assert.match(modelsContainer.allText(), /Smartphone · 2022/)
    assert.equal(
      modelsContainer.findAll((el) => el.className === 'repair-model-fallback').length,
      1
    )

    // Render services section with all 4 pricing tiers and verify null specs & non-numeric restrictions
    const servicesContainer = createStubDomElement('div')
    renderRepairServicesSection(servicesContainer, {
      selectedBrand: { name: 'Apple', slug: 'apple' },
      selectedModel: {
        name: 'iPhone 14',
        slug: 'apple-iphone-14',
        device_type: 'smartphone',
        device_type_display: 'Smartphone',
        release_year: 2022,
      },
      servicesLoading: false,
      servicesError: '',
      services: [
        {
          repair_category_id: 1,
          repair_category_name: 'Display Replacement',
          repair_category_slug: 'display-replacement',
          price_type: 'fixed',
          price: '12499.00',
          warranty_days: 90,
          part_quality: 'original',
          part_quality_display: 'Original',
          estimated_duration_minutes: 60,
          is_available: true,
        },
        {
          repair_category_id: 2,
          repair_category_name: 'Battery Replacement',
          repair_category_slug: 'battery-replacement',
          price_type: 'starting_from',
          price: '1499.00',
          warranty_days: null,
          part_quality: 'compatible',
          part_quality_display: 'Compatible',
          estimated_duration_minutes: null,
          is_available: true,
        },
        {
          repair_category_id: 3,
          repair_category_name: 'Water Damage Inspection',
          repair_category_slug: 'water-damage-inspection',
          price_type: 'inspection_required',
          price: null,
          warranty_days: null,
          part_quality: null,
          estimated_duration_minutes: null,
          is_available: true,
        },
        {
          repair_category_id: 4,
          repair_category_name: 'Motherboard Repair',
          repair_category_slug: 'motherboard-repair',
          price_type: 'not_configured',
          price: null,
          warranty_days: null,
          part_quality: null,
          estimated_duration_minutes: null,
          is_available: false,
        },
      ],
    })

    const serviceCards = servicesContainer.findAll((el) =>
      el.className.startsWith('repair-service-card')
    )
    assert.equal(serviceCards.length, 4)

    // Fixed card has warranty + Original + duration + ₹12,499
    const fixedText = serviceCards[0].allText()
    assert.match(fixedText, /₹12,499/)
    assert.match(fixedText, /Warranty: 90-day warranty/)
    assert.match(fixedText, /Parts: Original/)

    // Starting card has Compatible, Starting from ₹1,499, and NO Warranty/Original claim
    const startingText = serviceCards[1].allText()
    assert.match(startingText, /Starting from ₹1,499/)
    assert.match(startingText, /Parts: Compatible/)
    assert.doesNotMatch(startingText, /Warranty:/)
    assert.doesNotMatch(startingText, /Original/)

    // Inspection card has Inspection required + NO currency symbol/digits
    const inspText = serviceCards[2].allText()
    assert.match(inspText, /Inspection required/)
    assert.match(inspText, /after physical inspection/i)
    assert.doesNotMatch(inspText, /₹/)

    // Not configured card has Price unavailable + contact message
    const unconfText = serviceCards[3].allText()
    assert.match(unconfText, /Price unavailable/)
    assert.match(unconfText, /contact ISRA MOBILES/i)
    assert.doesNotMatch(unconfText, /₹/)

    // Loading & Error states render cleanly and Retry invokes callback
    const loadingBox = createStubDomElement('div')
    renderRepairBrands(loadingBox, { brandsLoading: true, brandsError: '', brands: [] })
    assert.match(loadingBox.allText(), /Fetching supported device brands/)

    let retried = false
    const errBox = createStubDomElement('div')
    renderRepairBrands(
      errBox,
      {
        brandsLoading: false,
        brandsError: 'Server offline',
        brands: [],
      },
      { onRetry: () => { retried = true } }
    )
    assert.match(errBox.allText(), /Retry Loading Brands/)
    const retryBtn = errBox.findAll((el) => el.tagName === 'BUTTON')[0]
    retryBtn.dispatchEvent({ type: 'click' })
    assert.equal(retried, true)
  })
})

function createMemoryStorage() {
  const map = new Map()
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      map.set(k, String(v))
    },
    removeItem: (k) => {
      map.delete(k)
    },
  }
}

function makeCatalogueAndAvailabilityFetchMock({
  todayIso = '2026-12-30',
  maxDateIso = '2027-01-29',
  bookingHandlers = {},
} = {}) {
  return async (url, init = {}) => {
    if (url.endsWith('/api/repairs/brands/')) {
      return {
        ok: true,
        status: 200,
        json: async () => [{ id: 1, name: 'Apple', slug: 'apple', logo_url: '', description: '' }],
      }
    }
    if (url.endsWith('/api/repairs/brands/apple/models/')) {
      return {
        ok: true,
        status: 200,
        json: async () => [
          { id: 10, name: 'iPhone 15', slug: 'apple-iphone-15', device_type: 'smartphone', release_year: 2023 },
        ],
      }
    }
    if (url.endsWith('/api/repairs/models/apple-iphone-15/services/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          brand: { id: 1, name: 'Apple', slug: 'apple' },
          device_model: { id: 10, name: 'iPhone 15', slug: 'apple-iphone-15', device_type: 'smartphone' },
          services: [
            {
              repair_category_id: 1,
              repair_category_name: 'Display Replacement',
              repair_category_slug: 'display-replacement',
              price_type: 'fixed',
              price: '9499.00',
              warranty_days: 90,
              part_quality: 'original',
              part_quality_display: 'Original',
              estimated_duration_minutes: 60,
              is_available: true,
            },
            {
              repair_category_id: 2,
              repair_category_name: 'Water Damage Inspection',
              repair_category_slug: 'water-damage-inspection',
              price_type: 'inspection_required',
              price: null,
              warranty_days: null,
              part_quality: null,
              estimated_duration_minutes: 45,
              is_available: true,
            },
            {
              repair_category_id: 3,
              repair_category_name: 'Motherboard Repair',
              repair_category_slug: 'motherboard-repair',
              price_type: 'not_configured',
              price: null,
              is_available: false,
            },
          ],
        }),
      }
    }
    if (url.includes('/api/repairs/availability/?date=')) {
      const requested = decodeURIComponent(url.split('date=')[1])
      if (requested === '2026-12-30') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            date: '2026-12-30',
            weekday: 'Wednesday',
            timezone: 'Asia/Kolkata',
            min_date: todayIso,
            max_date: maxDateIso,
            booking_window_days: 30,
            is_open: true,
            slot_duration_minutes: 30,
            max_bookings_per_slot: 2,
            reason: '',
            slots: [
              {
                start_time: '10:00:00',
                end_time: '10:30:00',
                label: '10:00 AM - 10:30 AM',
                capacity: 2,
                booked_count: 2,
                remaining_capacity: 0,
                is_available: false,
              },
              {
                start_time: '10:30:00',
                end_time: '11:00:00',
                label: '10:30 AM - 11:00 AM',
                capacity: 2,
                booked_count: 1,
                remaining_capacity: 1,
                is_available: true,
              },
            ],
          }),
        }
      }
      if (requested === '2026-12-31') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            date: '2026-12-31',
            weekday: 'Thursday',
            timezone: 'Asia/Kolkata',
            min_date: todayIso,
            max_date: maxDateIso,
            booking_window_days: 30,
            is_open: false,
            slot_duration_minutes: null,
            max_bookings_per_slot: null,
            reason: 'Public Holiday',
            slots: [],
          }),
        }
      }
      if (requested === '2027-01-02') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            date: '2027-01-02',
            weekday: 'Saturday',
            timezone: 'Asia/Kolkata',
            min_date: todayIso,
            max_date: maxDateIso,
            booking_window_days: 30,
            is_open: true,
            slot_duration_minutes: 30,
            max_bookings_per_slot: 2,
            reason: '',
            slots: [
              {
                start_time: '11:00:00',
                end_time: '11:30:00',
                label: '11:00 AM - 11:30 AM',
                is_available: true,
              },
            ],
          }),
        }
      }
    }
    if (url.endsWith('/api/repairs/appointments/') && init.method === 'POST') {
      if (typeof bookingHandlers.onPost === 'function') {
        return bookingHandlers.onPost(JSON.parse(init.body || '{}'), init)
      }
    }
    return { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) }
  }
}

test('getIstTodayIsoDate calculates Asia/Kolkata date consistently regardless of UTC hour', () => {
  // 2026-12-30T19:00:00Z is 2026-12-31 00:30 IST (+05:30)
  const lateUtcDate = new Date('2026-12-30T19:00:00.000Z')
  assert.equal(getIstTodayIsoDate(lateUtcDate), '2026-12-31')
})

test('fetchRepairAvailability validates date format and prevents stale availability responses from overwriting newer selections', async () => {
  const invalid = await fetchRepairAvailability('30-12-2026')
  assert.equal(invalid.ok, false)
  assert.equal(invalid.code, 'invalid_date')

  let resolveSlowToday
  let resolveFastTomorrow
  const fetchMock = async (url) => {
    if (url.endsWith('/api/repairs/brands/')) {
      return { ok: true, status: 200, json: async () => [{ id: 1, name: 'Apple', slug: 'apple' }] }
    }
    if (url.endsWith('/api/repairs/brands/apple/models/')) {
      return { ok: true, status: 200, json: async () => [{ id: 10, name: 'iPhone 15', slug: 'apple-iphone-15', device_type: 'smartphone' }] }
    }
    if (url.endsWith('/api/repairs/models/apple-iphone-15/services/')) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          brand: { id: 1, name: 'Apple', slug: 'apple' },
          device_model: { id: 10, name: 'iPhone 15', slug: 'apple-iphone-15', device_type: 'smartphone' },
          services: [{ repair_category_id: 1, repair_category_name: 'Display Replacement', repair_category_slug: 'display-replacement', price_type: 'fixed', price: '5000.00', is_available: true }],
        }),
      }
    }
    if (url.includes('date=2026-12-30')) {
      return new Promise((resolve) => {
        resolveSlowToday = () =>
          resolve({
            ok: true,
            status: 200,
            json: async () => ({
              date: '2026-12-30',
              weekday: 'Wednesday',
              is_open: true,
              slots: [{ start_time: '09:00:00', end_time: '09:30:00', label: '09:00 AM - 09:30 AM', is_available: true }],
            }),
          })
      })
    }
    if (url.includes('date=2026-12-31')) {
      return new Promise((resolve) => {
        resolveFastTomorrow = () =>
          resolve({
            ok: true,
            status: 200,
            json: async () => ({
              date: '2026-12-31',
              weekday: 'Thursday',
              min_date: '2026-12-30',
              max_date: '2027-01-29',
              booking_window_days: 30,
              is_open: true,
              slots: [{ start_time: '14:00:00', end_time: '14:30:00', label: '02:00 PM - 02:30 PM', remaining_capacity: 2, is_available: true }],
            }),
          })
      })
    }
    return { ok: false, status: 404, json: async () => ({}) }
  }

  const controller = createRepairCatalogueController({
    fetchImpl: fetchMock,
    todayIstFn: () => '2026-12-30',
  })
  await controller.loadBrands()
  await controller.selectBrand('apple')
  await controller.selectModel('apple-iphone-15')

  const pSlow = controller.selectService('display-replacement', { initialDate: '2026-12-30' })
  const pFast = controller.loadAvailability('2026-12-31')

  resolveFastTomorrow()
  await pFast
  resolveSlowToday()
  await pSlow

  const finalState = controller.getState()
  assert.equal(finalState.bookingDate, '2026-12-31')
  assert.equal(finalState.availabilityPayload.slots[0].start_time, '14:00:00')
  assert.equal(finalState.maxBookingDate, '2027-01-29')
  assert.equal(finalState.bookingWindowDays, 30)

  // Selecting past date or beyond server booking window is rejected locally cleanly
  await controller.loadAvailability('2026-12-29')
  assert.equal(controller.getState().availabilityErrorCode, 'past_date')
  await controller.loadAvailability('2027-02-15')
  assert.equal(controller.getState().availabilityErrorCode, 'unavailable_date')
})

test('booking draft persists non-sensitive selection through login redirect and restores full state cleanly', async () => {
  const storage = createMemoryStorage()
  const draft = {
    brandSlug: 'apple',
    modelSlug: 'apple-iphone-15',
    categorySlug: 'display-replacement',
    appointmentDate: '2026-12-30',
    startTime: '10:30:00',
    issueDescription: 'Top corner glass hairline crack.',
  }
  saveRepairBookingDraft(draft, { storage })
  const nextUrl = buildRepairsBookingUrl(draft, { includeHash: true })
  assert.match(nextUrl, /^\/repairs\/\?brand=apple&model=apple-iphone-15&service=display-replacement&date=2026-12-30&slot=10%3A30%3A00#repairBookingSection$/)
  // Sensitive notes stay out of URL query params
  assert.doesNotMatch(nextUrl, /hairline/i)

  const parsed = loadRepairBookingDraft({
    searchString: nextUrl.split('?')[1].split('#')[0],
    storage,
  })
  assert.equal(parsed.issueDescription, 'Top corner glass hairline crack.')

  const controller = createRepairCatalogueController({
    fetchImpl: makeCatalogueAndAvailabilityFetchMock(),
    todayIstFn: () => '2026-12-30',
  })
  await controller.restoreFromDraft(parsed)
  const restored = controller.getState()
  assert.equal(restored.selectedBrand.slug, 'apple')
  assert.equal(restored.selectedModel.slug, 'apple-iphone-15')
  assert.equal(restored.selectedService.repair_category_slug, 'display-replacement')
  assert.equal(restored.bookingDate, '2026-12-30')
  assert.equal(restored.selectedSlotStartTime, '10:30:00')
  assert.equal(restored.issueDescription, 'Top corner glass hairline crack.')

  clearRepairBookingDraft({ storage })
  const afterClear = loadRepairBookingDraft({ searchString: '', storage })
  assert.equal(afterClear.brandSlug, '')
})

test('booking submission enforces exact server payload, blocks duplicate clicks, refreshes availability on 409 slot_full, and retries CSRF once', async () => {
  const postPayloads = []
  let resolveSlowBooking
  let postCallCount = 0

  const controller = createRepairCatalogueController({
    fetchImpl: makeCatalogueAndAvailabilityFetchMock({
      bookingHandlers: {
        onPost: async (body, init) => {
          postCallCount += 1
          postPayloads.push({ body, csrf: init.headers['X-CSRFToken'] })
          if (postCallCount === 1) {
            return new Promise((resolve) => {
              resolveSlowBooking = () =>
                resolve({
                  ok: true,
                  status: 201,
                  json: async () => ({
                    reference_number: 'IM-REP-20261230-ABC123',
                    status: 'pending',
                    status_display: 'Pending',
                    appointment_date: '2026-12-30',
                    start_time: '10:30:00',
                    end_time: '11:00:00',
                    brand_name: 'Apple',
                    device_model_name: 'iPhone 15',
                    repair_category_name: 'Display Replacement',
                    price_type: 'fixed',
                    price_type_display: 'Fixed Price',
                    quoted_price: '9499.00',
                    pricing_source: 'model_specific',
                    pricing_description: 'OEM OLED',
                    issue_description: body.issue_description,
                  }),
                })
            })
          }
          return { ok: false, status: 500, json: async () => ({ detail: 'Server busy' }) }
        },
      },
    }),
    todayIstFn: () => '2026-12-30',
    readCookieFn: (name) => (name === 'csrftoken' ? 'csrf-cookie-123' : ''),
  })

  await controller.loadBrands()
  await controller.selectBrand('apple')
  await controller.selectModel('apple-iphone-15')
  // Selecting not_configured service must be rejected cleanly
  assert.equal(await controller.selectService('motherboard-repair'), null)
  await controller.selectService('display-replacement', { initialDate: '2026-12-30' })

  // Full slot (10:00:00, is_available: false) cannot be selected
  assert.equal(controller.selectSlot('10:00:00'), false)
  assert.equal(controller.selectSlot('10:30:00'), true)
  controller.setIssueDescription('Display tint issue')

  // Fire 2 rapid submitBooking calls -> second is ignored while in-flight
  const firstSubmit = controller.submitBooking()
  const secondSubmit = controller.submitBooking()
  assert.equal(await secondSubmit, null)
  resolveSlowBooking()
  const confirmed = await firstSubmit
  assert.equal(confirmed.ok, true)
  assert.equal(controller.getState().confirmedAppointment.reference_number, 'IM-REP-20261230-ABC123')
  assert.equal(postPayloads.length, 1)
  // Verify exact contract and no client-authoritative price/status fields
  assert.deepEqual(postPayloads[0].body, {
    device_model_id: 10,
    repair_category_id: 1,
    appointment_date: '2026-12-30',
    start_time: '10:30:00',
    issue_description: 'Display tint issue',
  })
  assert.equal(postPayloads[0].csrf, 'csrf-cookie-123')

  // Test 409 slot_full refreshes availability and clears stale slot cleanly
  let availCalls = 0
  const raceController = createRepairCatalogueController({
    fetchImpl: async (url, init = {}) => {
      if (url.includes('/api/repairs/availability/')) {
        availCalls += 1
        return {
          ok: true,
          status: 200,
          json: async () => ({
            date: '2026-12-30',
            weekday: 'Wednesday',
            is_open: true,
            slots: [
              {
                start_time: '10:30:00',
                end_time: '11:00:00',
                label: '10:30 AM - 11:00 AM',
                remaining_capacity: availCalls === 1 ? 1 : 0,
                is_available: availCalls === 1,
              },
            ],
          }),
        }
      }
      if (url.endsWith('/api/repairs/appointments/') && init.method === 'POST') {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            detail: 'This appointment slot is already full. Please select another time slot.',
            code: 'slot_full',
            start_time: ['This appointment slot is already full.'],
          }),
        }
      }
      return makeCatalogueAndAvailabilityFetchMock()(url, init)
    },
    todayIstFn: () => '2026-12-30',
    readCookieFn: () => 'tok-1',
  })
  await raceController.loadBrands()
  await raceController.selectBrand('apple')
  await raceController.selectModel('apple-iphone-15')
  await raceController.selectService('display-replacement', { initialDate: '2026-12-30' })
  assert.equal(raceController.selectSlot('10:30:00'), true)
  const fullRes = await raceController.submitBooking()
  assert.equal(fullRes.ok, false)
  assert.equal(fullRes.code, 'slot_full')
  const afterFullState = raceController.getState()
  assert.equal(afterFullState.selectedSlotStartTime, '')
  assert.equal(afterFullState.availabilityPayload.slots[0].is_available, false)
  assert.match(afterFullState.bookingError, /already full/i)

  // Test CSRF 403 triggers single /api/auth/csrf/ refresh + retry cleanly
  let csrfRefreshCount = 0
  let appointmentPostCount = 0
  const csrfOk = await createRepairAppointment(
    {
      deviceModelId: 10,
      repairCategoryId: 1,
      appointmentDate: '2026-12-30',
      startTime: '10:30:00',
    },
    {
      readCookieFn: () => 'stale-csrf',
      fetchImpl: async (url, init = {}) => {
        if (url.endsWith('/api/auth/csrf/')) {
          csrfRefreshCount += 1
          return { ok: true, status: 200, json: async () => ({ csrfToken: 'fresh-csrf' }) }
        }
        if (url.endsWith('/api/repairs/appointments/')) {
          appointmentPostCount += 1
          if (appointmentPostCount === 1) {
            return { ok: false, status: 403, json: async () => ({ detail: 'CSRF Failed: CSRF token incorrect.' }) }
          }
          assert.equal(init.headers['X-CSRFToken'], 'fresh-csrf')
          return {
            ok: true,
            status: 201,
            json: async () => ({
              reference_number: 'IM-REP-20261230-RETRY1',
              status: 'pending',
              price_type: 'fixed',
              quoted_price: '500.00',
            }),
          }
        }
        return { ok: false, status: 500, json: async () => ({}) }
      },
    }
  )
  assert.equal(csrfRefreshCount, 1)
  assert.equal(appointmentPostCount, 2)
  assert.equal(csrfOk.ok, true)

  // Network error on submit returns clean user message
  const netFail = await createRepairAppointment(
    {
      deviceModelId: 10,
      repairCategoryId: 1,
      appointmentDate: '2026-12-30',
      startTime: '10:30:00',
    },
    {
      readCookieFn: () => 'tok',
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED')
      },
    }
  )
  assert.equal(netFail.ok, false)
  assert.equal(netFail.code, 'network_error')
  assert.match(netFail.error, /Unable to reach ISRA MOBILES/)
})

test('booking & confirmation UI renders auth gate, remaining capacity only when exposed, closed days, and honest pricing disclaimers', () => {
  withStubDocument(() => {
    // 1. Unauthenticated view shows Email OTP Sign-In CTA and preserves booking prompt
    const unauthContainer = createStubDomElement('div')
    let loginClicked = false
    renderRepairBookingSection(
      unauthContainer,
      {
        selectedBrand: { name: 'Apple', slug: 'apple' },
        selectedModel: { id: 10, name: 'iPhone 15', slug: 'apple-iphone-15' },
        selectedService: {
          repair_category_id: 2,
          repair_category_name: 'Battery Replacement',
          repair_category_slug: 'battery-replacement',
          price_type: 'starting_from',
          price: '1999.00',
          is_available: true,
        },
        bookingDate: '2026-12-30',
        minBookingDate: '2026-12-30',
        maxBookingDate: '2027-01-29',
        bookingWindowDays: 30,
        availabilityPayload: {
          weekday: 'Wednesday',
          is_open: true,
          slot_duration_minutes: 30,
          slots: [
            { start_time: '10:00:00', end_time: '10:30:00', label: '10:00 AM - 10:30 AM', remaining_capacity: 0, is_available: false },
            { start_time: '10:30:00', end_time: '11:00:00', label: '10:30 AM - 11:00 AM', is_available: true },
          ],
        },
        selectedSlotStartTime: '10:30:00',
        issueDescription: '',
      },
      {
        customer: null,
        authChecked: true,
        onRequestLogin: () => {
          loginClicked = true
        },
      }
    )

    const slotBtns = unauthContainer.findAll((el) => el.className.includes('repair-slot-card'))
    assert.equal(slotBtns.length, 2)
    assert.equal(slotBtns[0].disabled, true)
    assert.match(slotBtns[0].allText(), /Fully booked/)
    // remaining_capacity omitted on 2nd slot -> shows 'Selected' without inventing spot count
    assert.doesNotMatch(slotBtns[1].allText(), /spots? remaining/i)
    assert.match(unauthContainer.allText(), /Email OTP Sign-In Required/)
    assert.match(unauthContainer.allText(), /not guaranteed final repair costs/i)

    const loginBtn = unauthContainer.findAll((el) => el.id === 'repairLoginToBookBtn')[0]
    loginBtn.dispatchEvent({ type: 'click' })
    assert.equal(loginClicked, true)

    // 2. Closed date renders clean holiday message
    const closedContainer = createStubDomElement('div')
    renderRepairBookingSection(
      closedContainer,
      {
        selectedBrand: { name: 'Apple', slug: 'apple' },
        selectedModel: { id: 10, name: 'iPhone 15', slug: 'apple-iphone-15' },
        selectedService: {
          repair_category_id: 1,
          repair_category_name: 'Display Replacement',
          price_type: 'fixed',
          price: '9499.00',
          is_available: true,
        },
        bookingDate: '2026-12-31',
        minBookingDate: '2026-12-30',
        availabilityPayload: {
          weekday: 'Thursday',
          is_open: false,
          reason: 'Public Holiday',
          slots: [],
        },
      },
      { customer: { email: 'cust@gmail.com' }, authChecked: true }
    )
    assert.match(closedContainer.allText(), /Public Holiday/)
    assert.match(closedContainer.allText(), /closed on this date/i)

    // 3. Confirmation view renders real reference, visit schedule, and starting-price disclaimer
    const confContainer = createStubDomElement('div')
    renderRepairBookingConfirmation(confContainer, {
      reference_number: 'IM-REP-20261231-XYZ999',
      status: 'pending',
      status_display: 'Pending',
      appointment_date: '2026-12-31',
      start_time: '11:00:00',
      end_time: '11:30:00',
      brand_name: 'Apple',
      device_model_name: 'iPhone 15',
      repair_category_name: 'Battery Replacement',
      price_type: 'starting_from',
      price_type_display: 'Starting From',
      quoted_price: '1999.00',
      pricing_description: 'Starting rate',
    })
    const confText = confContainer.allText()
    assert.match(confText, /IM-REP-20261231-XYZ999/)
    assert.match(confText, /Starting from ₹1,999/)
    assert.match(confText, /Asia\/Kolkata/)
    assert.match(confText, /in-store repair visit/i)
  })
})

test('appointment history routing, APIs, list/detail renderers, and cancellation restrictions work cleanly', async () => {
  assert.deepEqual(parseMyRepairAppointmentsRoute('/my-repair-appointments/'), {
    mode: 'list',
    referenceNumber: '',
  })
  assert.deepEqual(parseMyRepairAppointmentsRoute('/my-repair-appointments/IM-REP-20261231-ABC123/'), {
    mode: 'detail',
    referenceNumber: 'IM-REP-20261231-ABC123',
  })

  // Unauthenticated list request flags authRequired
  const unauthList = await fetchMyRepairAppointments(1, {
    fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Auth required' }) }),
  })
  assert.equal(unauthList.authRequired, true)

  // Detail 404 flags notFound cleanly
  const notFoundRes = await fetchMyRepairAppointmentDetail('IM-REP-OTHER', {
    fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({ detail: 'Not found.' }) }),
  })
  assert.equal(notFoundRes.notFound, true)

  // Cancel POST calls /cancel/ with CSRF and reason
  const cancelRes = await cancelMyRepairAppointment('IM-REP-20261231-ABC123', 'Schedule changed', {
    readCookieFn: () => 'csrf-xyz',
    fetchImpl: async (url, init) => {
      assert.match(url, /\/api\/repairs\/appointments\/IM-REP-20261231-ABC123\/cancel\/$/)
      assert.deepEqual(JSON.parse(init.body), { reason: 'Schedule changed' })
      return {
        ok: true,
        status: 200,
        json: async () => ({
          reference_number: 'IM-REP-20261231-ABC123',
          status: 'cancelled',
          status_display: 'Cancelled',
          cancellation_reason: 'Schedule changed',
        }),
      }
    },
  })
  assert.equal(cancelRes.ok, true)
  assert.equal(cancelRes.appointment.status, 'cancelled')

  withStubDocument(() => {
    const listWrap = createStubDomElement('div')
    renderRepairAppointmentHistoryList(listWrap, {
      count: 1,
      page: 1,
      total_pages: 1,
      next: null,
      previous: null,
      results: [
        {
          reference_number: 'IM-REP-20261231-ABC123',
          brand_name: 'Apple',
          device_model_name: 'iPhone 15',
          repair_category_name: 'Display Replacement',
          appointment_date: '2026-12-31',
          start_time: '10:00:00',
          end_time: '10:30:00',
          status: 'confirmed',
          status_display: 'Confirmed',
          price_type: 'fixed',
          price_type_display: 'Fixed Price',
          quoted_price: '9499.00',
        },
      ],
    })
    assert.match(listWrap.allText(), /IM-REP-20261231-ABC123/)
    assert.match(listWrap.allText(), /₹9,499/)

    // Eligible status offers Cancel Appointment -> opens confirmation box
    const detailWrap = createStubDomElement('div')
    let openedConfirm = false
    renderRepairAppointmentDetail(
      detailWrap,
      {
        reference_number: 'IM-REP-20261231-ABC123',
        brand_name: 'Apple',
        device_model_name: 'iPhone 15',
        repair_category_name: 'Display Replacement',
        appointment_date: '2026-12-31',
        start_time: '10:00:00',
        end_time: '10:30:00',
        status: 'pending',
        status_display: 'Pending',
        price_type: 'fixed',
        quoted_price: '9499.00',
      },
      {
        cancelState: { open: false },
        onOpenCancel: () => {
          openedConfirm = true
        },
      }
    )
    const cancelBtn = detailWrap.findAll((el) => el.id === 'openRepairCancelBtn')[0]
    assert.ok(cancelBtn)
    cancelBtn.dispatchEvent({ type: 'click' })
    assert.equal(openedConfirm, true)

    // Completed status MUST NOT offer Cancel button or admin status controls
    const completedWrap = createStubDomElement('div')
    renderRepairAppointmentDetail(completedWrap, {
      reference_number: 'IM-REP-20261231-DONE1',
      brand_name: 'Apple',
      device_model_name: 'iPhone 15',
      repair_category_name: 'Battery Replacement',
      appointment_date: '2026-12-20',
      start_time: '10:00:00',
      end_time: '10:30:00',
      status: 'completed',
      status_display: 'Completed',
      price_type: 'fixed',
      quoted_price: '2999.00',
    })
    assert.equal(completedWrap.findAll((el) => el.id === 'openRepairCancelBtn').length, 0)
  })
})

test('parseMyRepairAppointmentsRoute handles malformed percent encodings without throwing URIError', () => {
  assert.deepEqual(parseMyRepairAppointmentsRoute('/my-repair-appointments/%E0%A4%A/'), {
    mode: 'detail',
    referenceNumber: '%E0%A4%A',
  })
  assert.deepEqual(
    parseMyRepairAppointmentsRoute('/my-repair-appointments/IM-REP-20261231-XYZ999/'),
    {
      mode: 'detail',
      referenceNumber: 'IM-REP-20261231-XYZ999',
    }
  )
})

test('renderRepairAppointmentDetail adds repair-detail-map-link class for 44px mobile touch target', () => {
  const prevDoc = globalThis.document
  globalThis.document = {
    createElement: (tag) => createStubDomElement(tag),
  }
  try {
    const detailWrap = createStubDomElement('div')
    renderRepairAppointmentDetail(detailWrap, {
      reference_number: 'IM-REP-20261231-MAP1',
      brand_name: 'Apple',
      device_model_name: 'iPhone 15',
      repair_category_name: 'Display Replacement',
      appointment_date: '2026-12-31',
      start_time: '10:00:00',
      end_time: '10:30:00',
      status: 'confirmed',
      status_display: 'Confirmed',
      price_type: 'fixed',
      quoted_price: '9499.00',
    })
    const mapLinks = detailWrap.findAll(
      (el) => el.tagName === 'A' && String(el.className).includes('pickup-map-link')
    )
    assert.equal(mapLinks.length, 1)
    assert.ok(String(mapLinks[0].className).includes('repair-detail-map-link'))
  } finally {
    globalThis.document = prevDoc
  }
})
