import { useLocation, useParams, Link } from 'react-router'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatTime } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { useRestaurant, useTrackedOrder } from '@/lib/queries'
import type { OrderStatus, PublicOrder } from '@/lib/types'
import { cn } from '@/lib/utils'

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

function headline(o: PublicOrder): string {
  const first = o.customer_name.split(' ')[0]
  switch (o.status) {
    case 'new':
      return `Thanks, ${first}. The kitchen has your order.`
    case 'preparing':
      return 'Your food is being cooked.'
    case 'ready':
      return o.fulfillment === 'pickup' ? 'Ready. Come and collect it.' : 'Packed and waiting for the driver.'
    case 'out_for_delivery':
      return 'On its way to you.'
    case 'completed':
      return o.fulfillment === 'pickup' ? 'Collected. Enjoy your meal.' : 'Delivered. Enjoy your meal.'
    case 'cancelled':
      return 'This order was cancelled.'
  }
}

export function TrackPage() {
  const { token = '' } = useParams()
  const { state } = useLocation() as { state?: { placed?: boolean } }
  const { data: order, isLoading, isError, error, refetch, dataUpdatedAt } = useTrackedOrder(token)
  const { data: restaurant } = useRestaurant()
  const tz = restaurant?.timezone

  if (isLoading)
    return (
      <div className="mx-auto max-w-4xl space-y-6 px-5 py-20">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  if (isError) {
    if ((error as { status?: number }).status === 404)
      return (
        <EmptyState className="py-32" title="We can’t find that order">
          Check the link in your confirmation. Tracking links are private to each order.
        </EmptyState>
      )
    return <ErrorState error={error} onRetry={() => refetch()} />
  }
  if (!order) return null

  const steps = stepsFor(order)
  const reached = new Map(order.history.map((e) => [e.to_status, e.created_at]))
  const currentIndex = steps.findIndex((s) => s.status === order.status)
  const cancelled = order.status === 'cancelled'
  const done = order.status === 'completed' || cancelled

  return (
    <div className="mx-auto max-w-5xl px-5 pb-24 pt-12 md:px-10 md:pt-16">
      {state?.placed && (
        <p className="mb-8 rounded-md bg-sage px-4 py-3 text-sm" role="status">
          Order placed. Keep this page’s link to check on it later.
        </p>
      )}
      <p className="text-muted-foreground">
        Order <span className="tabular font-semibold text-ink">#{order.reference}</span>, placed at{' '}
        {formatTime(order.created_at, tz)}
      </p>
      <h1 className="mt-3 max-w-3xl font-display text-display-lg" aria-live="polite">
        {headline(order)}
      </h1>
      {!done && order.estimated_ready_at && (
        <p className="mt-4 text-lg text-muted-foreground">
          {order.fulfillment === 'pickup' ? 'Expected ready by ' : 'Expected to arrive by '}
          <span className="font-medium text-ink">{formatTime(order.estimated_ready_at, tz)}</span>
        </p>
      )}

      <div className="mt-14 grid gap-14 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section aria-labelledby="progress-h">
          <h2 id="progress-h" className="sr-only">
            Progress
          </h2>
          {cancelled ? (
            <div className="rounded-md border border-ember/30 bg-ember/5 p-5">
              <p className="font-medium text-ember">Cancelled at {formatTime(reached.get('cancelled') ?? order.created_at, tz)}</p>
              {order.cancel_reason && <p className="mt-1">{order.cancel_reason}</p>}
              <p className="mt-3 text-sm text-muted-foreground">
                {order.payment_status === 'voided' ? 'Your simulated payment was voided. ' : ''}
                Questions? Call us on {restaurant?.phone}.
              </p>
            </div>
          ) : (
            <ol className="relative">
              {steps.map((s, i) => {
                const at = reached.get(s.status)
                const complete = i < currentIndex || (i === currentIndex && order.status === 'completed')
                const current = i === currentIndex && order.status !== 'completed'
                return (
                  <li key={s.status} className="relative flex gap-5 pb-9 last:pb-0" data-testid={`step-${s.status}`} data-state={complete ? 'done' : current ? 'current' : 'todo'}>
                    {i < steps.length - 1 && (
                      <span
                        aria-hidden
                        className={cn('absolute left-[13px] top-8 h-[calc(100%-2rem)] w-px', i < currentIndex ? 'bg-forest' : 'bg-line')}
                      />
                    )}
                    <span
                      aria-hidden
                      className={cn(
                        'relative grid size-7 shrink-0 place-items-center rounded-full border-2 transition-colors',
                        complete && 'border-forest bg-forest text-linen',
                        current && 'border-forest bg-linen',
                        !complete && !current && 'border-line bg-linen',
                      )}
                    >
                      {complete && <Check className="size-4" />}
                      {current && <span className="size-2.5 animate-pulse rounded-full bg-forest" />}
                    </span>
                    <div className="pt-0.5">
                      <p className={cn('font-medium', !complete && !current && 'text-muted-foreground')}>
                        {s.label}
                        {current && <span className="sr-only"> (current step)</span>}
                      </p>
                      <p className="tabular text-sm text-muted-foreground">{at ? formatTime(at, tz) : '—'}</p>
                    </div>
                  </li>
                )
              })}
            </ol>
          )}
          <p className="mt-10 text-sm text-muted-foreground">
            {done ? 'This order is finished.' : 'This page updates by itself.'} Last checked{' '}
            {formatTime(new Date(dataUpdatedAt).toISOString())}.
          </p>
          <Button
            variant="outline"
            className="mt-4 rounded-full"
            onClick={() => {
              navigator.clipboard
                .writeText(window.location.href)
                .then(() => toast.success('Tracking link copied'))
                .catch(() => toast.error('Copy the address from your browser bar instead'))
            }}
          >
            <Copy className="size-4" /> Copy tracking link
          </Button>
        </section>

        <section aria-labelledby="items-h" className="rounded-lg border border-line bg-paper p-6">
          <h2 id="items-h" className="font-display text-2xl">
            {order.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'} order
          </h2>
          {order.fulfillment === 'pickup' ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Collect from {restaurant?.street}, {restaurant?.city}
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              To {order.delivery_street}
              {order.delivery_unit ? `, ${order.delivery_unit}` : ''}, {order.delivery_city} {order.delivery_postal_code}
            </p>
          )}
          <ul className="mt-5 divide-y divide-line">
            {order.items.map((it) => (
              <li key={it.id} className="flex gap-3 py-3 text-sm">
                <span className="tabular w-6 shrink-0 text-muted-foreground">{it.quantity}×</span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{it.item_name}</p>
                  {it.modifiers.length > 0 && (
                    <p className="text-muted-foreground">{it.modifiers.map((m) => m.option_name).join(', ')}</p>
                  )}
                  {it.instructions && <p className="italic text-muted-foreground">“{it.instructions}”</p>}
                </div>
                <span className="tabular">{formatMoney(it.line_total)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-4 space-y-1.5 border-t border-line pt-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular">{formatMoney(order.subtotal)}</dd>
            </div>
            {order.fulfillment === 'delivery' && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Delivery</dt>
                <dd className="tabular">{formatMoney(order.delivery_fee)}</dd>
              </div>
            )}
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Tax</dt>
              <dd className="tabular">{formatMoney(order.tax)}</dd>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular">{formatMoney(order.total)}</dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-muted-foreground">
            {order.payment_method === 'simulated_card'
              ? `Simulated card payment, ${order.payment_status === 'paid' ? 'paid' : order.payment_status}.`
              : `${order.fulfillment === 'pickup' ? 'Cash on pickup' : 'Cash on delivery'}, ${order.payment_status === 'paid' ? 'paid' : 'due on hand-off'}.`}
          </p>
          <Button asChild variant="link" className="mt-2 px-0">
            <Link to="/menu">Order something else</Link>
          </Button>
        </section>
      </div>
    </div>
  )
}
