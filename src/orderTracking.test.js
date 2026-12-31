import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildTrackingTimeline,
  formatOrderDateTime,
  getCustomerOrderLifecycleBanner,
  getOrderStatusMeta,
} from './orderTracking.js'

test('getOrderStatusMeta returns helpful labels and messages for all lifecycle statuses', () => {
  const statuses = [
    'pending',
    'confirmed',
    'processing',
    'ready_for_pickup',
    'shipped',
    'delivered',
    'picked_up',
    'cancelled',
  ]

  statuses.forEach((status) => {
    const meta = getOrderStatusMeta(status)
    assert.ok(meta.label.length > 0)
    assert.ok(meta.message.length > 10)
  })

  assert.equal(getOrderStatusMeta('ready_for_pickup').label, 'Ready for Pickup')
  assert.equal(getOrderStatusMeta('picked_up').tone, 'success')
  assert.equal(getOrderStatusMeta('cancelled').tone, 'danger')
})

test('formatOrderDateTime formats valid timestamps and handles invalid input safely', () => {
  assert.equal(formatOrderDateTime(''), '')
  assert.equal(formatOrderDateTime('invalid-date'), '')
  const formatted = formatOrderDateTime('2026-12-24T12:30:00Z')
  assert.match(formatted, /2026/)
})

test('buildTrackingTimeline builds chronological timeline with customer-visible notes and fallback for empty history', () => {
  const emptyHistoryOrder = {
    order_status: 'pending',
    order_status_display: 'Pending',
    created_at: '2026-12-24T10:00:00Z',
    status_history: [],
  }

  const fallback = buildTrackingTimeline(emptyHistoryOrder)
  assert.equal(fallback.hasHistory, false)
  assert.equal(fallback.entries.length, 1)
  assert.equal(fallback.entries[0].label, 'Pending')
  assert.equal(fallback.entries[0].isCurrent, true)

  const trackedOrder = {
    order_status: 'shipped',
    order_status_display: 'Shipped',
    status_history: [
      {
        previous_status: '',
        new_status: 'pending',
        new_status_display: 'Pending',
        message: 'Order placed.',
        created_at: '2026-12-24T10:00:00Z',
      },
      {
        previous_status: 'pending',
        new_status: 'confirmed',
        new_status_display: 'Confirmed',
        message: '', // Internal note stripped by backend -> falls back to default description
        created_at: '2026-12-24T11:00:00Z',
      },
      {
        previous_status: 'confirmed',
        new_status: 'shipped',
        new_status_display: 'Shipped',
        message: 'Handed over for local delivery.',
        created_at: '2026-12-24T12:00:00Z',
      },
    ],
  }

  const timeline = buildTrackingTimeline(trackedOrder)
  assert.equal(timeline.hasHistory, true)
  assert.equal(timeline.entries.length, 3)
  assert.equal(timeline.entries[0].isCurrent, false)
  assert.equal(timeline.entries[1].isCustomerNote, false)
  assert.match(timeline.entries[1].message, /confirmed/)
  assert.equal(timeline.entries[2].isCurrent, true)
  assert.equal(timeline.entries[2].isCustomerNote, true)
  assert.equal(timeline.entries[2].message, 'Handed over for local delivery.')
})

test('getCustomerOrderLifecycleBanner handles reconciliation, expiry, and customer cancellation cleanly', () => {
  const reviewBanner = getCustomerOrderLifecycleBanner({
    order_status: 'cancelled',
    is_expired: true,
    payment_reconciliation_required: true,
    payment_reconciliation_status: 'pending_review',
  })
  assert.equal(reviewBanner.label, 'Payment Under Review')
  assert.equal(reviewBanner.tone, 'warning')
  assert.match(reviewBanner.message, /late payment confirmation/i)

  const resolvedBanner = getCustomerOrderLifecycleBanner({
    order_status: 'cancelled',
    is_expired: true,
    payment_reconciliation_required: false,
    payment_reconciliation_status: 'resolved',
  })
  assert.equal(resolvedBanner.label, 'Expired · Recovery Resolved')
  assert.equal(resolvedBanner.tone, 'neutral')

  const expiredBanner = getCustomerOrderLifecycleBanner({
    order_status: 'cancelled',
    is_expired: true,
  })
  assert.equal(expiredBanner.label, 'Expired & Cancelled')
  assert.equal(expiredBanner.tone, 'danger')
  assert.match(expiredBanner.message, /released/i)

  const cancelledWithReason = getCustomerOrderLifecycleBanner({
    order_status: 'cancelled',
    is_expired: false,
    cancellation_reason: 'Customer changed storage choice',
  })
  assert.equal(cancelledWithReason.label, 'Cancelled')
  assert.match(cancelledWithReason.message, /Customer changed storage choice/)

  const unknownPaymentBanner = getCustomerOrderLifecycleBanner({
    order_status: 'pending',
    payment_outcome_unknown: true,
  })
  assert.equal(unknownPaymentBanner.label, 'Payment Confirmation Pending')
  assert.equal(unknownPaymentBanner.tone, 'warning')
  assert.match(unknownPaymentBanner.message, /Do not pay twice/i)
})
