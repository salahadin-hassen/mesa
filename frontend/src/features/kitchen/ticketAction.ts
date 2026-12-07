import type { KitchenOrder, OrderStatus } from '@/lib/types'

/** The single next step a kitchen tablet offers for a ticket. */
export function ticketAction(o: Pick<KitchenOrder, 'status' | 'fulfillment'>): { to: OrderStatus; label: string } | null {
  if (o.status === 'new') return { to: 'preparing', label: 'Start' }
  if (o.status === 'preparing') return { to: 'ready', label: 'Ready' }
  if (o.status === 'ready')
    return o.fulfillment === 'delivery' ? { to: 'out_for_delivery', label: 'Hand to driver' } : { to: 'completed', label: 'Picked up' }
  return null
}
