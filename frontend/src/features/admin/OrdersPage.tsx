import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import { ErrorState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { formatMoney } from '@/lib/money'
import { useRestaurant } from '@/lib/queries'
import type { AdminOrderPage, OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { PageHeader } from './AdminLayout'
import { StatusBadge } from './StatusBadge'

const FILTERS: { key: string; label: string; statuses?: OrderStatus[] }[] = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active', statuses: ['new', 'preparing', 'ready', 'out_for_delivery'] },
  { key: 'new', label: 'New', statuses: ['new'] },
  { key: 'preparing', label: 'Preparing', statuses: ['preparing'] },
  { key: 'ready', label: 'Ready', statuses: ['ready'] },
  { key: 'out_for_delivery', label: 'Out for delivery', statuses: ['out_for_delivery'] },
  { key: 'completed', label: 'Completed', statuses: ['completed'] },
  { key: 'cancelled', label: 'Cancelled', statuses: ['cancelled'] },
]
const PAGE_SIZE = 20

export default function OrdersPage() {
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const { data: restaurant } = useRestaurant()
  const status = params.get('status') ?? 'all'
  const page = Math.max(1, Number(params.get('page') ?? 1))
  const dateFrom = params.get('from') ?? ''
  const dateTo = params.get('to') ?? ''
  const fulfillment = params.get('type') ?? ''
  const [search, setSearch] = useState(params.get('q') ?? '')
  const q = params.get('q') ?? ''

  const update = (patch: Record<string, string | null>, resetPage = true) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    if (resetPage) next.delete('page')
    setParams(next, { replace: true })
  }

  // Debounce the search box into the URL.
  useEffect(() => {
    const t = setTimeout(() => {
      if (search !== q) update({ q: search.trim() || null })
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const statuses = FILTERS.find((f) => f.key === status)?.statuses
  const orders = useQuery({
    queryKey: ['admin', 'orders', { status, page, dateFrom, dateTo, q, fulfillment }],
    queryFn: () =>
      api<AdminOrderPage>('/admin/orders', {
        params: { status: statuses, page, page_size: PAGE_SIZE, date_from: dateFrom, date_to: dateTo, q, fulfillment },
      }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
  })
  const d = orders.data
  const pages = d ? Math.max(1, Math.ceil(d.total / PAGE_SIZE)) : 1
  const filtered = status !== 'all' || q || dateFrom || dateTo || fulfillment

  return (
    <>
      <PageHeader title="Orders" description="Search, filter and process every order." />

      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3">
        <div className="flex flex-wrap gap-1" role="tablist" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={status === f.key}
              onClick={() => update({ status: f.key === 'all' ? null : f.key })}
              className={cn(
                'h-8 rounded-md px-3 text-sm transition-colors',
                status === f.key ? 'bg-forest text-linen' : 'text-muted-foreground hover:bg-muted hover:text-ink',
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto]">
          <label className="relative">
            <span className="sr-only">Search orders</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Order number, name, email or phone"
              className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:border-ring"
            />
          </label>
          <select
            aria-label="Pickup or delivery"
            value={fulfillment}
            onChange={(e) => update({ type: e.target.value || null })}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">Pickup and delivery</option>
            <option value="pickup">Pickup only</option>
            <option value="delivery">Delivery only</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            From
            <input
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => update({ from: e.target.value || null })}
              className="h-10 rounded-md border border-input bg-background px-2 text-ink"
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            To
            <input
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => update({ to: e.target.value || null })}
              className="h-10 rounded-md border border-input bg-background px-2 text-ink"
            />
          </label>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border bg-card">
        {orders.isError ? (
          <ErrorState title="Orders didn’t load" error={orders.error} onRetry={() => orders.refetch()} />
        ) : !d ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : d.items.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium">{filtered ? 'No orders match these filters' : 'No orders yet'}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {filtered ? 'Try a wider date range or another status.' : 'New orders from the website will appear here.'}
            </p>
            {filtered && (
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setSearch('')
                  setParams({}, { replace: true })
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        ) : (
          <div className={cn('overflow-x-auto transition-opacity', orders.isPlaceholderData && 'opacity-60')}>
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-left text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Order</th>
                  <th className="px-4 py-2.5 font-medium">Customer</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Type</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Items</th>
                  <th className="px-4 py-2.5 font-medium">Placed</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {d.items.map((r) => (
                  <tr
                    key={r.id}
                    className="cursor-pointer hover:bg-muted/40"
                    onClick={() => navigate(`/admin/orders/${r.id}`)}
                    data-testid="order-row"
                  >
                    <td className="px-4 py-3">
                      <Link to={`/admin/orders/${r.id}`} className="font-medium tabular hover:underline" onClick={(e) => e.stopPropagation()}>
                        #{r.reference}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <p>{r.customer_name}</p>
                      <p className="text-xs text-muted-foreground">{r.customer_phone}</p>
                    </td>
                    <td className="hidden px-4 py-3 capitalize md:table-cell">{r.fulfillment}</td>
                    <td className="hidden px-4 py-3 tabular md:table-cell">{r.item_count}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(r.created_at, restaurant?.timezone)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="px-4 py-3 text-right tabular">{formatMoney(r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {d && d.total > 0 && (
          <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
            <p className="text-muted-foreground">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, d.total)} of {d.total}
            </p>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, false)}>
                <ChevronLeft className="size-4" /> Previous
              </Button>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => update({ page: String(page + 1) }, false)}>
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
