import type { Fulfillment, OrderStatus } from '@/lib/types'

/** Mirrors the server's state machine for button rendering. The server stays the authority. */
export function nextActions(status: OrderStatus, fulfillment: Fulfillment): { to: OrderStatus; label: string }[] {
  switch (status) {
    case 'new':
      return [{ to: 'preparing', label: 'Start preparing' }]
    case 'preparing':
      return [{ to: 'ready', label: 'Mark ready' }]
    case 'ready':
      return fulfillment === 'delivery'
        ? [{ to: 'out_for_delivery', label: 'Hand to driver' }]
        : [{ to: 'completed', label: 'Mark picked up' }]
    case 'out_for_delivery':
      return [{ to: 'completed', label: 'Mark delivered' }]
    default:
      return []
  }
}

export const canCancel = (s: OrderStatus) => s !== 'completed' && s !== 'cancelled'
