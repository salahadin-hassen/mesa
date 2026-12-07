import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Copy, Mail, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Skeleton } from '@/components/ui/skeleton'
import { api, ApiError } from '@/lib/api'
import { formatDateTime, formatTime, STATUS_LABEL } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { useRestaurant } from '@/lib/queries'
import type { AdminOrder, OrderStatus } from '@/lib/types'
import { canCancel, nextActions } from './orderActions'
import { StatusBadge } from './StatusBadge'

const CANCEL_REASONS = ['Customer asked to cancel', 'Item ran out', 'Kitchen closing early', 'Delivery address out of range']

export default function OrderDetailPage() {
  const { id } = useParams()
  const qc = useQueryClient()
  const { data: restaurant } = useRestaurant()
  const tz = restaurant?.timezone
  const [cancelOpen, setCancelOpen] = useState(false)
  const [reason, setReason] = useState('')

  const q = useQuery({
    queryKey: ['admin', 'order', id],
    queryFn: () => api<AdminOrder>(`/admin/orders/${id}`),
    refetchInterval: 10_000,
  })

  const move = useMutation({
    mutationFn: ({ to, note }: { to: OrderStatus; note?: string }) =>
      api<AdminOrder>(`/admin/orders/${id}/status`, {
        method: 'POST',
        body: { to_status: to, expected_status: q.data?.status, note: note ?? null },
      }),
    onSuccess: (order) => {
      qc.setQueryData(['admin', 'order', id], order)
      qc.invalidateQueries({ queryKey: ['admin', 'orders'] })
      qc.invalidateQueries({ queryKey: ['admin', 'overview'] })
      toast.success(`Order #${order.reference}: ${STATUS_LABEL[order.status].toLowerCase()}`)
      setCancelOpen(false)
      setReason('')
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : 'Could not update the order')
      q.refetch()
    },
  })

  if (q.isLoading)
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-96" />
      </div>
    )
  if (q.isError || !q.data) return <ErrorState title="This order didn’t load" error={q.error} onRetry={() => q.refetch()} />
  const o = q.data
  const actions = nextActions(o.status, o.fulfillment)

  return (
    <>
      <Link to="/admin/orders" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-ink">
        <ArrowLeft className="size-4" /> Orders
      </Link>
      <div className="mb-8 mt-4 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-display text-3xl tabular md:text-4xl">#{o.reference}</h1>
            <StatusBadge status={o.status} className="text-sm" />
          </div>
          <p className="mt-1.5 text-muted-foreground">
            {o.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'} order placed {formatDateTime(o.created_at, tz)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canCancel(o.status) && (
            <Button variant="outline" onClick={() => setCancelOpen(true)} disabled={move.isPending}>
              Cancel order
            </Button>
          )}
          {actions.map((a) => (
            <Button key={a.to} onClick={() => move.mutate({ to: a.to })} disabled={move.isPending}>
              {a.label}
            </Button>
          ))}
        </div>
      </div>

      {o.status === 'cancelled' && (
        <div className="mb-6 rounded-xl border border-ember/25 bg-ember/5 p-4 text-sm">
          <span className="font-medium text-ember">Cancelled.</span> {o.cancel_reason}
          {o.payment_status === 'voided' && ' The simulated payment was voided.'}
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="rounded-xl border bg-card" aria-labelledby="items-h">
            <h2 id="items-h" className="border-b px-5 py-4 font-medium">
              Items
            </h2>
            <ul className="divide-y">
              {o.items.map((it) => (
                <li key={it.id} className="flex gap-4 px-5 py-4">
                  <span className="tabular w-8 shrink-0 font-semibold">{it.quantity}×</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{it.item_name}</p>
                    {it.modifiers.length > 0 && (
                      <ul className="mt-1 text-sm text-muted-foreground">
                        {it.modifiers.map((m, i) => (
                          <li key={i}>
                            {m.group_name}: {m.option_name}
                            {Number(m.price_delta) > 0 && ` (+${formatMoney(m.price_delta)})`}
                          </li>
                        ))}
                      </ul>
                    )}
                    {it.instructions && <p className="mt-1 text-sm font-medium text-brass">Note: {it.instructions}</p>}
                  </div>
                  <div className="text-right text-sm">
                    <p className="tabular font-medium">{formatMoney(it.line_total)}</p>
                    <p className="tabular text-muted-foreground">{formatMoney(it.unit_price)} each</p>
                  </div>
                </li>
              ))}
            </ul>
            <dl className="space-y-1.5 border-t px-5 py-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular">{formatMoney(o.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Delivery fee</dt>
                <dd className="tabular">{formatMoney(o.delivery_fee)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Tax ({Number(o.tax_rate)}%)</dt>
                <dd className="tabular">{formatMoney(o.tax)}</dd>
              </div>
              <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <dt>Total</dt>
                <dd className="tabular">{formatMoney(o.total)}</dd>
              </div>
              <div className="flex justify-between pt-1">
                <dt className="text-muted-foreground">Payment</dt>
                <dd>
                  {o.payment_method === 'simulated_card' ? 'Simulated card' : o.fulfillment === 'delivery' ? 'Cash on delivery' : 'Cash on pickup'}
                  , <span className={o.payment_status === 'paid' ? 'text-forest' : 'text-muted-foreground'}>{o.payment_status}</span>
                </dd>
              </div>
            </dl>
          </section>

          {(o.instructions || o.fulfillment === 'delivery') && (
            <section className="grid gap-6 rounded-xl border bg-card p-5 sm:grid-cols-2">
              {o.fulfillment === 'delivery' && (
                <div>
                  <h2 className="font-medium">Deliver to</h2>
                  <address className="mt-2 text-sm not-italic leading-relaxed text-muted-foreground">
                    {o.delivery_street}
                    {o.delivery_unit && `, ${o.delivery_unit}`}
                    <br />
                    {o.delivery_city} {o.delivery_postal_code}
                  </address>
                  {o.delivery_notes && <p className="mt-2 text-sm">{o.delivery_notes}</p>}
                </div>
              )}
              {o.instructions && (
                <div>
                  <h2 className="font-medium">Order notes</h2>
                  <p className="mt-2 text-sm">{o.instructions}</p>
                </div>
              )}
            </section>
          )}

          <section className="rounded-xl border bg-card p-5" aria-labelledby="history-h">
            <h2 id="history-h" className="font-medium">
              History
            </h2>
            <ol className="mt-4 space-y-3">
              {o.history.map((e, i) => (
                <li key={i} className="flex gap-4 text-sm">
                  <span className="tabular w-20 shrink-0 text-muted-foreground">{formatTime(e.created_at, tz)}</span>
                  <div>
                    <p>
                      <span className="font-medium">{STATUS_LABEL[e.to_status]}</span>
                      {e.changed_by_name ? <span className="text-muted-foreground"> by {e.changed_by_name}</span> : !e.from_status && <span className="text-muted-foreground"> online</span>}
                    </p>
                    {e.note && e.from_status && <p className="text-muted-foreground">{e.note}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-xl border bg-card p-5" aria-labelledby="customer-h">
            <h2 id="customer-h" className="font-medium">
              Customer
            </h2>
            <p className="mt-3 text-lg">{o.customer_name}</p>
            <div className="mt-2 space-y-1.5 text-sm">
              <a href={`tel:${o.customer_phone}`} className="flex items-center gap-2 text-muted-foreground hover:text-ink">
                <Phone className="size-4" /> {o.customer_phone}
              </a>
              <a href={`mailto:${o.customer_email}`} className="flex items-center gap-2 text-muted-foreground hover:text-ink">
                <Mail className="size-4" /> {o.customer_email}
              </a>
            </div>
            <dl className="mt-5 grid grid-cols-2 gap-3 border-t pt-4 text-sm">
              <div>
                <dt className="text-muted-foreground">Orders</dt>
                <dd className="font-medium tabular">{o.customer.order_count}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Lifetime spend</dt>
                <dd className="font-medium tabular">{formatMoney(o.customer.lifetime_value)}</dd>
              </div>
            </dl>
            {o.customer.recent_orders.length > 0 && (
              <div className="mt-5 border-t pt-4">
                <h3 className="text-sm text-muted-foreground">Previous orders</h3>
                <ul className="mt-2 divide-y text-sm">
                  {o.customer.recent_orders.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                      <Link to={`/admin/orders/${r.id}`} className="tabular hover:underline">
                        #{r.reference}
                      </Link>
                      <span className="text-muted-foreground">{formatDateTime(r.created_at, tz)}</span>
                      <span className="tabular">{formatMoney(r.total)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-xl border bg-card p-5">
            <h2 className="font-medium">Customer tracking page</h2>
            <p className="mt-1 text-sm text-muted-foreground">Share it if the customer lost their link.</p>
            <div className="mt-3 flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={o.tracking_path} target="_blank" rel="noreferrer">
                  Open
                </a>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  navigator.clipboard
                    .writeText(window.location.origin + o.tracking_path)
                    .then(() => toast.success('Tracking link copied'))
                    .catch(() => toast.error('Could not copy'))
                }
              >
                <Copy className="size-3.5" /> Copy link
              </Button>
            </div>
          </section>
        </aside>
      </div>

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent className="theme-admin">
          <DialogHeader>
            <DialogTitle>Cancel order #{o.reference}?</DialogTitle>
            <DialogDescription>
              The customer sees the reason on their tracking page.
              {o.payment_status === 'paid' && ' The simulated payment will be voided.'}
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-wrap gap-2">
            {CANCEL_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className="rounded-full border px-3 py-1.5 text-sm hover:border-ink/30 aria-pressed:border-forest aria-pressed:bg-sage"
                aria-pressed={reason === r}
              >
                {r}
              </button>
            ))}
          </div>
          <label className="block text-sm">
            <span className="font-medium">Reason</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value.slice(0, 300))}
              rows={3}
              className="mt-1.5 w-full rounded-md border border-input bg-background px-3 py-2 outline-none focus-visible:border-ring"
            />
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              Keep order
            </Button>
            <Button
              variant="destructive"
              disabled={!reason.trim() || move.isPending}
              onClick={() => move.mutate({ to: 'cancelled', note: reason.trim() })}
            >
              Cancel order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
