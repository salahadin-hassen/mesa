import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, BellOff, LogOut } from 'lucide-react'
import { toast } from 'sonner'
import { api, ApiError } from '@/lib/api'
import { formatTime, minutesSince } from '@/lib/format'
import { keys, useRestaurant, useSession } from '@/lib/queries'
import type { KitchenBoard, KitchenOrder, OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ticketAction } from './ticketAction'

const COLUMNS: { status: OrderStatus; title: string; empty: string }[] = [
  { status: 'new', title: 'New', empty: 'No new orders' },
  { status: 'preparing', title: 'Preparing', empty: 'Nothing on the stove' },
  { status: 'ready', title: 'Ready', empty: 'Nothing waiting at the pass' },
]

function useNow(ms = 15_000) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms)
    return () => clearInterval(t)
  }, [ms])
  return now
}

function chime() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.18].forEach((delay, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = i ? 1320 : 990
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay)
      gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + delay + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.35)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + delay)
      osc.stop(ctx.currentTime + delay + 0.4)
    })
    setTimeout(() => ctx.close(), 1000)
  } catch {
    /* audio unavailable */
  }
}

function Ticket({
  order,
  now,
  fresh,
  busy,
  onAdvance,
  lateAfter,
  tz,
}: {
  order: KitchenOrder
  now: number
  fresh: boolean
  busy: boolean
  onAdvance: () => void
  lateAfter: number
  tz?: string
}) {
  const age = minutesSince(order.created_at, now)
  const late = order.status !== 'ready' && age >= lateAfter
  const warn = !late && order.status === 'new' && age >= 5
  const action = ticketAction(order)
  return (
    <article
      className={cn('flex flex-col rounded-lg bg-card text-card-foreground shadow-[0_1px_0_rgb(0_0_0/0.4)]', fresh && 'ticket-arrive')}
      aria-label={`Order ${order.reference}`}
      data-testid="ticket"
      data-reference={order.reference}
    >
      <header className="flex items-start justify-between gap-3 border-b border-dashed border-line px-4 pb-3 pt-4">
        <div>
          <p className="font-display text-3xl leading-none tabular">#{order.reference}</p>
          <p className="mt-1.5 text-sm text-stone">
            {order.fulfillment === 'delivery' ? 'Delivery' : 'Pickup'} for {order.customer_name.split(' ')[0]}
          </p>
        </div>
        <div className="text-right">
          <p
            className={cn(
              'rounded-md px-2 py-1 text-lg font-semibold leading-none tabular',
              late ? 'bg-ember text-white' : warn ? 'bg-[#f3d58a] text-ink' : 'bg-bone text-ink',
            )}
            title={`Placed at ${formatTime(order.created_at, tz)}`}
          >
            {age} min
          </p>
          <p className="mt-1.5 text-xs text-stone tabular">{formatTime(order.created_at, tz)}</p>
        </div>
      </header>

      <ul className="flex-1 space-y-3 px-4 py-3">
        {order.items.map((it) => (
          <li key={it.id} className="flex gap-3">
            <span className="w-8 shrink-0 text-xl font-bold leading-tight tabular">{it.quantity}×</span>
            <div className="min-w-0">
              <p className="text-lg font-semibold leading-tight">{it.item_name}</p>
              {it.modifiers.length > 0 && (
                <p className="mt-0.5 text-[0.95rem] leading-snug text-ink/75">{it.modifiers.map((m) => m.option_name).join(', ')}</p>
              )}
              {it.instructions && (
                <p className="mt-1 inline-block rounded bg-[#f3d58a] px-1.5 py-0.5 text-[0.95rem] font-semibold leading-snug">
                  {it.instructions}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>

      {order.instructions && (
        <p className="mx-4 mb-3 rounded-md border border-[#e6c56b] bg-[#fbf0cf] px-3 py-2 text-sm">
          <span className="font-semibold">Note:</span> {order.instructions}
        </p>
      )}

      {action && (
        <button
          type="button"
          onClick={onAdvance}
          disabled={busy}
          className={cn(
            'm-2 mt-0 h-14 rounded-md text-lg font-semibold transition-colors disabled:opacity-50',
            order.status === 'new' && 'bg-forest text-linen hover:bg-forest-deep',
            order.status === 'preparing' && 'bg-[#2f6b4a] text-white hover:bg-[#275a3e]',
            order.status === 'ready' && 'bg-ink text-linen hover:bg-black',
          )}
        >
          {busy ? 'Saving…' : action.label}
        </button>
      )}
    </article>
  )
}

export default function KitchenPage() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { data: user } = useSession()
  const { data: restaurant } = useRestaurant()
  const now = useNow()
  const [sound, setSound] = useState(() => localStorage.getItem('mesa.kds.sound') !== 'off')
  const [fresh, setFresh] = useState<Set<number>>(new Set())
  const [mobileCol, setMobileCol] = useState<OrderStatus>('new')
  const seen = useRef<Set<number> | null>(null)

  const board = useQuery({
    queryKey: ['kitchen', 'board'],
    queryFn: () => api<KitchenBoard>('/kitchen/orders'),
    refetchInterval: 5_000,
    refetchIntervalInBackground: true,
  })

  // Detect tickets we haven't seen before: pulse them and chime once.
  useEffect(() => {
    const orders = board.data?.orders
    if (!orders) return
    if (seen.current) {
      const known = seen.current
      const arrived = orders.filter((o) => o.status === 'new' && !known.has(o.id)).map((o) => o.id)
      if (arrived.length) {
        setFresh(new Set(arrived))
        if (sound) chime()
        setTimeout(() => setFresh(new Set()), 3000)
      }
    }
    seen.current = new Set(orders.map((o) => o.id))
  }, [board.data, sound])

  const advance = useMutation({
    mutationFn: ({ order, to }: { order: KitchenOrder; to: OrderStatus }) =>
      api<KitchenOrder>(`/kitchen/orders/${order.id}/status`, {
        method: 'POST',
        body: { to_status: to, expected_status: order.status },
      }),
    onMutate: async ({ order, to }) => {
      await qc.cancelQueries({ queryKey: ['kitchen', 'board'] })
      const prev = qc.getQueryData<KitchenBoard>(['kitchen', 'board'])
      qc.setQueryData<KitchenBoard>(['kitchen', 'board'], (b) =>
        b
          ? {
              ...b,
              orders: b.orders
                .map((o) => (o.id === order.id ? { ...o, status: to } : o))
                .filter((o) => ['new', 'preparing', 'ready'].includes(o.status)),
            }
          : b,
      )
      return { prev }
    },
    onError: (e, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(['kitchen', 'board'], ctx.prev)
      toast.error(e instanceof ApiError ? e.message : 'Could not update the ticket')
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ['kitchen', 'board'] }),
  })

  const orders = board.data?.orders ?? []
  const lastSync = board.dataUpdatedAt ? formatTime(new Date(board.dataUpdatedAt).toISOString()) : '—'
  const offline = board.isError

  return (
    <div className="theme-kitchen flex min-h-svh flex-col bg-background text-foreground">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 md:px-6">
        <div className="flex items-baseline gap-3">
          <span className="font-display text-2xl">MESA</span>
          <span className="text-muted-foreground">Kitchen</span>
        </div>
        <div className="flex items-center gap-2 text-sm md:gap-4">
          <span className={cn('flex items-center gap-2', offline ? 'text-[#f3a38f]' : 'text-muted-foreground')} role="status">
            <span className={cn('size-2 rounded-full', offline ? 'bg-[#f3a38f]' : 'bg-[#8fd19e]')} aria-hidden />
            {offline ? `Reconnecting, last update ${lastSync}` : `Live, updated ${lastSync}`}
          </span>
          <button
            type="button"
            onClick={() => {
              const next = !sound
              localStorage.setItem('mesa.kds.sound', next ? 'on' : 'off')
              setSound(next)
              if (next) chime()
            }}
            className="flex h-10 items-center gap-2 rounded-md px-3 hover:bg-white/5"
            aria-pressed={sound}
          >
            {sound ? <Bell className="size-4" /> : <BellOff className="size-4" />}
            <span className="hidden sm:inline">{sound ? 'Sound on' : 'Sound off'}</span>
          </button>
          {user?.role === 'admin' && (
            <Link to="/admin" className="flex h-10 items-center rounded-md px-3 hover:bg-white/5">
              Dashboard
            </Link>
          )}
          <button
            type="button"
            className="flex h-10 items-center gap-2 rounded-md px-3 hover:bg-white/5"
            onClick={async () => {
              await api('/auth/logout', { method: 'POST' })
              qc.setQueryData(keys.me, null)
              navigate('/login', { replace: true })
            }}
          >
            <LogOut className="size-4" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </header>

      {/* Phones: one column at a time. Tablets and up: all three side by side. */}
      <div className="grid grid-cols-3 gap-1 border-b p-2 md:hidden" role="tablist">
        {COLUMNS.map((c) => (
          <button
            key={c.status}
            role="tab"
            aria-selected={mobileCol === c.status}
            onClick={() => setMobileCol(c.status)}
            className={cn('h-11 rounded-md font-medium', mobileCol === c.status ? 'bg-linen text-ink' : 'text-muted-foreground')}
          >
            {c.title} <span className="tabular">{orders.filter((o) => o.status === c.status).length}</span>
          </button>
        ))}
      </div>

      {board.isLoading ? (
        <div className="grid flex-1 place-items-center text-muted-foreground">Loading orders…</div>
      ) : (
        <div className="grid flex-1 items-start gap-4 p-3 md:grid-cols-3 md:p-4">
          {COLUMNS.map((c) => {
            const col = orders.filter((o) => o.status === c.status)
            return (
              <section
                key={c.status}
                className={cn('flex flex-col rounded-xl bg-white/[0.03] p-3', mobileCol !== c.status && 'hidden md:flex')}
                aria-labelledby={`col-${c.status}`}
                data-testid={`column-${c.status}`}
              >
                <h2 id={`col-${c.status}`} className="mb-3 flex items-baseline justify-between px-1 text-lg font-semibold">
                  {c.title}
                  <span className="tabular text-muted-foreground">{col.length}</span>
                </h2>
                <div className="space-y-3">
                  {col.length === 0 && <p className="px-1 py-10 text-center text-muted-foreground">{c.empty}</p>}
                  {col.map((o) => (
                    <Ticket
                      key={o.id}
                      order={o}
                      now={now}
                      tz={restaurant?.timezone}
                      fresh={fresh.has(o.id)}
                      busy={advance.isPending && advance.variables?.order.id === o.id}
                      lateAfter={
                        o.fulfillment === 'delivery'
                          ? Math.max(15, (restaurant?.delivery_eta_minutes ?? 45) - 15)
                          : (restaurant?.pickup_eta_minutes ?? 20)
                      }
                      onAdvance={() => {
                        const a = ticketAction(o)
                        if (a) advance.mutate({ order: o, to: a.to })
                      }}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
