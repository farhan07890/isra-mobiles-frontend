export const ORDER_STATUS_META = {
  pending: {
    label: 'Pending',
    message: 'Your order has been received and is awaiting confirmation.',
    tone: 'neutral',
  },
  confirmed: {
    label: 'Confirmed',
    message: 'Your order has been confirmed and queued for preparation.',
    tone: 'active',
  },
  processing: {
    label: 'Processing',
    message: 'Your order is being inspected, packed, and prepared.',
    tone: 'active',
  },
  ready_for_pickup: {
    label: 'Ready for Pickup',
    message: 'Your order is packed and ready for collection at ISRA MOBILES.',
    tone: 'active',
  },
  shipped: {
    label: 'Shipped',
    message: 'Your order has been dispatched for home delivery.',
    tone: 'active',
  },
  delivered: {
    label: 'Delivered',
    message: 'Your order has been delivered.',
    tone: 'success',
  },
  picked_up: {
    label: 'Picked Up',
    message: 'Your order has been picked up from ISRA MOBILES.',
    tone: 'success',
  },
  cancelled: {
    label: 'Cancelled',
    message: 'This order has been cancelled.',
    tone: 'danger',
  },
}

export function getOrderStatusMeta(status, displayLabel = '') {
  const key = String(status || '').trim().toLowerCase()
  const base = ORDER_STATUS_META[key] || {
    label: displayLabel || key || 'Unknown',
    message: 'Order status updated.',
    tone: 'neutral',
  }

  return {
    status: key,
    label: displayLabel || base.label,
    message: base.message,
    tone: base.tone,
  }
}

export function getCustomerOrderLifecycleBanner(order) {
  if (!order || typeof order !== 'object') {
    return getOrderStatusMeta('pending')
  }

  if (order.payment_reconciliation_required) {
    return {
      status: String(order.order_status || 'cancelled').toLowerCase(),
      label: 'Payment Under Review',
      message:
        'A late payment confirmation was received after this order expired or was cancelled. Our team is reviewing this transaction and will coordinate refund or next steps.',
      tone: 'warning',
    }
  }

  if (order.payment_reconciliation_status === 'resolved') {
    return {
      status: String(order.order_status || 'cancelled').toLowerCase(),
      label: order.is_expired ? 'Expired · Recovery Resolved' : 'Cancelled · Recovery Resolved',
      message:
        'The late payment recorded against this cancelled order has been reviewed and resolved by ISRA MOBILES.',
      tone: 'neutral',
    }
  }

  if (order.payment_outcome_unknown) {
    return {
      status: String(order.order_status || 'pending').toLowerCase(),
      label: 'Payment Confirmation Pending',
      message:
        'Payment gateway confirmation timed out or is awaiting reconciliation. Do not pay twice — check payment status again before retrying.',
      tone: 'warning',
    }
  }

  const orderStatus = String(order.order_status || 'pending').trim().toLowerCase()
  if (orderStatus === 'cancelled' && order.is_expired) {
    return {
      status: 'cancelled',
      label: 'Expired & Cancelled',
      message:
        'Payment was not completed within the checkout window, so this order expired and reserved stock was released.',
      tone: 'danger',
    }
  }

  const base = getOrderStatusMeta(orderStatus, order.order_status_display)
  if (orderStatus === 'cancelled' && order.cancellation_reason) {
    return {
      ...base,
      message: `${base.message} (${order.cancellation_reason})`,
    }
  }
  return base
}

export function formatOrderDateTime(isoString) {
  if (!isoString) return ''
  const date = new Date(isoString)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

/**
 * Build chronological timeline entries from an authenticated order-detail payload.
 * Never invents internal notes; handles legacy orders with empty status_history safely.
 */
export function buildTrackingTimeline(order) {
  const history = Array.isArray(order?.status_history) ? order.status_history : []

  if (history.length === 0) {
    const meta = getOrderStatusMeta(
      order?.order_status,
      order?.order_status_display
    )
    return {
      hasHistory: false,
      entries: [
        {
          status: meta.status,
          label: meta.label,
          timestampText: formatOrderDateTime(order?.created_at),
          message: meta.message,
          isCustomerNote: false,
          tone: meta.tone,
          isCurrent: true,
        },
      ],
    }
  }

  const entries = history.map((entry, index) => {
    const meta = getOrderStatusMeta(
      entry.new_status,
      entry.new_status_display
    )
    const customerMessage =
      typeof entry.message === 'string' && entry.message.trim()
        ? entry.message.trim()
        : ''

    return {
      status: meta.status,
      label: meta.label,
      timestampText: formatOrderDateTime(entry.created_at),
      message: customerMessage || meta.message,
      isCustomerNote: Boolean(customerMessage),
      tone: meta.tone,
      isCurrent: index === history.length - 1,
    }
  })

  return {
    hasHistory: true,
    entries,
  }
}
