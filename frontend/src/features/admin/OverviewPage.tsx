import { useState } from 'react'
import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ErrorState } from '@/components/mesa/states'
import { Skeleton } from '@/components/ui/skeleton'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { formatMoney, toCents } from '@/lib/money'
import { useSession } from '@/lib/queries'
import type { Overview, PeriodTotals } from '@/lib/types'
import { cn } from '@/lib/utils'
import { PageHeader } from './AdminLayout'
import { StatusBadge } from './StatusBadge'

const RANGES = [7, 30, 90] as const

function change(current: number, previous: number): { text: string; tone: 'up' | 'down' | 'flat' } | null {
  if (previous === 0) return current === 0 ? null : { text: 'New this period', tone: 'up' }
  const pct = ((current - previous) / previous) * 100
  if (Math.abs(pct) < 0.5) return { text: 'No change', tone: 'flat' }
  return { text: `${pct > 0 ? '+' : ''}${pct.toFixed(0)}% vs previous`, tone: pct > 0 ? 'up' : 'down' }
}

function Stat({
  label,
  value,
  delta,
  hint,
  to,
}: {
  label: string
  value: string
  delta?: ReturnType<typeof change>
  hint?: string
  to?: string
}) {
  const body = (
    <>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 font-display text-3xl tabular" data-testid={`stat-${label}`}>
        {value}
      </p>
      <p
        className={cn(
          'mt-2 text-sm',
          delta?.tone === 'up' && 'text-forest',
          delta?.tone === 'down' && 'text-ember',
          (!delta || delta.tone === 'flat') && 'text-muted-foreground',
        )}
      >
        {delta?.text ?? hint ?? ' '}
      </p>
    </>
  )
  const cls = 'block rounded-xl border bg-card p-5'
  return to ? (
    <Link to={to} className={cn(cls, 'transition-colors hover:border-ink/25')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  )
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso))

function DailyChart({ data, metric }: { data: Overview['series']; metric: 'revenue' | 'orders' }) {
  const rows = data.map((d) => ({ date: d.date, value: metric === 'revenue' ? toCents(d.revenue) / 100 : d.orders }))
  const fmt = (v: number) => (metric === 'revenue' ? formatMoney(v.toFixed(2)) : `${v} ${v === 1 ? 'order' : 'orders'}`)
  return (
    <div className="h-72" role="img" aria-label={`Daily ${metric}. Use “Show as table” for exact values.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke="#ebe6dc" />
          <XAxis
            dataKey="date"
            tickFormatter={shortDate}
            tickLine={false}
            axisLine={{ stroke: '#d9d3c6' }}
            tick={{ fill: '#66655b', fontSize: 12 }}
            minTickGap={24}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={metric === 'revenue' ? 60 : 30}
            tick={{ fill: '#66655b', fontSize: 12 }}
            tickFormatter={(v: number) => (metric === 'revenue' ? formatMoney(v, undefined, { cents: false }).replace(/\.00$/, '') : String(v))}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: 'rgba(30,58,43,0.06)' }}
            content={({ active, payload, label }) =>
              active && payload?.length ? (
                <div className="rounded-md border bg-card px-3 py-2 text-sm shadow-md">
                  <p className="text-muted-foreground">{shortDate(String(label))}</p>
                  <p className="font-medium tabular">{fmt(Number(payload[0].value))}</p>
                </div>
              ) : null
            }
          />
          <Bar dataKey="value" fill="#1e3a2b" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

function SeriesTable({ data }: { data: Overview['series'] }) {
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer text-muted-foreground hover:text-ink">Show as table</summary>
      <div className="mt-3 max-h-64 overflow-auto rounded-md border">
        <table className="w-full">
          <thead className="sticky top-0 bg-muted text-left">
            <tr>
              <th className="px-3 py-2 font-medium">Date</th>
              <th className="px-3 py-2 text-right font-medium">Orders</th>
              <th className="px-3 py-2 text-right font-medium">Revenue</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {[...data].reverse().map((d) => (
              <tr key={d.date}>
                <td className="px-3 py-1.5">{shortDate(d.date)}</td>
                <td className="px-3 py-1.5 text-right tabular">{d.orders}</td>
                <td className="px-3 py-1.5 text-right tabular">{formatMoney(d.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
}

export default function OverviewPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(30)
  const [metric, setMetric] = useState<'revenue' | 'orders'>('revenue')
  const { data: user } = useSession()
  const q = useQuery({
    queryKey: ['admin', 'overview', days],
    queryFn: () => api<Overview>('/admin/analytics/overview', { params: { days } }),
    refetchInterval: 30_000,
  })
  const o = q.data

  const delta = (k: keyof PeriodTotals, money = false) =>
    o
      ? change(
          money ? toCents(String(o.period[k])) : Number(o.period[k]),
          money ? toCents(String(o.previous_period[k])) : Number(o.previous_period[k]),
        )
      : null

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user?.full_name.split(' ')[0] ?? ''}`}
        description={
          o
            ? `Today so far: ${o.today_orders} ${o.today_orders === 1 ? 'order' : 'orders'}, ${formatMoney(o.today_revenue)} in sales.`
            : 'Loading today’s numbers…'
        }
        actions={
          <div role="radiogroup" aria-label="Date range" className="inline-flex rounded-lg border bg-card p-1 text-sm">
            {RANGES.map((r) => (
              <button
                key={r}
                role="radio"
                aria-checked={days === r}
                onClick={() => setDays(r)}
                className={cn('h-8 rounded-md px-3 transition-colors', days === r ? 'bg-forest text-linen' : 'text-muted-foreground hover:text-ink')}
              >
                {r} days
              </button>
            ))}
          </div>
        }
      />

      {q.isError ? (
        <ErrorState title="The dashboard didn’t load" error={q.error} onRetry={() => q.refetch()} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            {!o ? (
              Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[134px] rounded-xl" />)
            ) : (
              <>
                <Stat label={`Revenue, last ${days} days`} value={formatMoney(o.period.revenue)} delta={delta('revenue', true)} />
                <Stat label="Orders" value={String(o.period.orders)} delta={delta('orders')} />
                <Stat label="Average order" value={formatMoney(o.period.average_order_value)} delta={delta('average_order_value', true)} />
                <Stat
                  label="Active right now"
                  value={String(o.pending_orders)}
                  hint={o.pending_orders ? 'Open the order queue' : 'Nothing waiting'}
                  to="/admin/orders?status=active"
                />
              </>
            )}
          </div>

          <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="rounded-xl border bg-card p-5" aria-labelledby="chart-h">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 id="chart-h" className="font-medium">
                    {metric === 'revenue' ? 'Revenue per day' : 'Orders per day'}
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {o ? `${o.period.completed} completed, ${o.period.cancelled} cancelled (not counted).` : ' '}
                  </p>
                </div>
                <div role="radiogroup" aria-label="Chart metric" className="inline-flex rounded-lg bg-muted p-1 text-sm">
                  {(['revenue', 'orders'] as const).map((m) => (
                    <button
                      key={m}
                      role="radio"
                      aria-checked={metric === m}
                      onClick={() => setMetric(m)}
                      className={cn('h-7 rounded-md px-3 capitalize', metric === m ? 'bg-card shadow-sm' : 'text-muted-foreground')}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              {!o ? (
                <Skeleton className="h-72" />
              ) : o.period.orders === 0 ? (
                <div className="grid h-72 place-items-center text-center text-muted-foreground">
                  No orders in this period yet. Sales will appear here as orders come in.
                </div>
              ) : (
                <>
                  <DailyChart data={o.series} metric={metric} />
                  <SeriesTable data={o.series} />
                </>
              )}
            </section>

            <section className="rounded-xl border bg-card p-5" aria-labelledby="popular-h">
              <h2 id="popular-h" className="font-medium">
                Most ordered dishes
              </h2>
              <p className="text-sm text-muted-foreground">Portions sold, last {days} days</p>
              {!o ? (
                <Skeleton className="mt-4 h-60" />
              ) : o.popular_items.length === 0 ? (
                <p className="mt-10 text-center text-muted-foreground">No dishes sold in this period.</p>
              ) : (
                <ol className="mt-5 space-y-4">
                  {o.popular_items.map((p) => (
                    <li key={p.name}>
                      <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span className="truncate font-medium">{p.name}</span>
                        <span className="shrink-0 tabular text-muted-foreground">
                          {p.quantity} sold, {formatMoney(p.revenue)}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 rounded-full bg-muted" aria-hidden>
                        <div className="h-2 rounded-full bg-forest" style={{ width: `${(p.quantity / o.popular_items[0].quantity) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {o && (
                <div className="mt-6 grid grid-cols-2 gap-3 border-t pt-4 text-sm">
                  <div>
                    <p className="text-muted-foreground">Pickup</p>
                    <p className="font-medium tabular">{o.period.pickup} orders</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground">Delivery</p>
                    <p className="font-medium tabular">{o.period.delivery} orders</p>
                  </div>
                </div>
              )}
            </section>
          </div>

          <section className="mt-6 rounded-xl border bg-card" aria-labelledby="recent-h">
            <div className="flex items-center justify-between p-5 pb-3">
              <h2 id="recent-h" className="font-medium">
                Recent orders
              </h2>
              <Link to="/admin/orders" className="text-sm text-muted-foreground hover:text-ink">
                All orders
              </Link>
            </div>
            {o && o.recent_orders.length === 0 ? (
              <p className="px-5 pb-8 text-muted-foreground">No orders yet. Share your menu link to get the first one.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-y bg-muted/50 text-left text-muted-foreground">
                    <tr>
                      <th className="px-5 py-2.5 font-medium">Order</th>
                      <th className="px-5 py-2.5 font-medium">Customer</th>
                      <th className="px-5 py-2.5 font-medium">Placed</th>
                      <th className="px-5 py-2.5 font-medium">Status</th>
                      <th className="px-5 py-2.5 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(o?.recent_orders ?? []).map((r) => (
                      <tr key={r.id} className="hover:bg-muted/40">
                        <td className="px-5 py-3">
                          <Link to={`/admin/orders/${r.id}`} className="font-medium tabular hover:underline">
                            #{r.reference}
                          </Link>
                        </td>
                        <td className="px-5 py-3">{r.customer_name}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-muted-foreground">{formatDateTime(r.created_at, o?.timezone)}</td>
                        <td className="px-5 py-3">
                          <StatusBadge status={r.status} />
                        </td>
                        <td className="px-5 py-3 text-right tabular">{formatMoney(r.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </>
  )
}
