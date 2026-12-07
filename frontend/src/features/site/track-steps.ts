import type { OrderStatus, PublicOrder } from '@/lib/types'

type Step = { status: OrderStatus; label: string }

export function stepsFor(order: Pick<PublicOrder, 'fulfillment'>): Step[] {
  return order.fulfillment === 'delivery'
    ? [
        { status: 'new', label: 'Order received' },
        { status: 'preparing', label: 'In the kitchen' },
        { status: 'ready', label: 'Packed and ready' },
        { status: 'out_for_delivery', label: 'Out for delivery' },
        { status: 'completed', label: 'Delivered' },
      ]
    : [
        { status: 'new', label: 'Order received' },
        { status: 'preparing', label: 'In the kitchen' },
        { status: 'ready', label: 'Ready for pickup' },
        { status: 'completed', label: 'Picked up' },
      ]
}
