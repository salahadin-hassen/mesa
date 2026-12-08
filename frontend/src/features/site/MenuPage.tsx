import { useDeferredValue, useEffect, useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Search, X } from 'lucide-react'
import { DietaryTags } from '@/components/mesa/dietary'
import { Plate } from '@/components/mesa/plate'
import { EmptyState, ErrorState, LinesSkeleton } from '@/components/mesa/states'
import { formatMenuPrice } from '@/lib/money'
import { useMenu, useRestaurant } from '@/lib/queries'
import type { MenuItem } from '@/lib/types'
import { toneFor } from '@/lib/visual'
import { cn } from '@/lib/utils'

function DishRow({ item }: { item: MenuItem }) {
  const soldOut = !item.is_available
  return (
    <li>
      <Link
        to={`/menu/${item.slug}`}
        className="group grid grid-cols-[6.5rem_1fr] items-center gap-5 rounded-[2rem] p-3 transition-colors hover:bg-bone sm:grid-cols-[8.5rem_1fr] sm:gap-7"
        data-testid="dish-row"
      >
        <div className="grid aspect-square place-items-center">
          {/* Spun a little on hover, like a plate turned towards you. */}
          <Plate
            imageUrl={item.image_url}
            muted={soldOut}
            className="max-h-full w-full transition-transform duration-700 ease-out-soft group-hover:rotate-[18deg] group-hover:scale-105"
          />
        </div>
        <div className="min-w-0">
          <div className="flex items-start justify-between gap-4">
            <h3 className={cn('display text-[1.9rem] sm:text-[2.3rem]', soldOut && 'text-muted-foreground line-through decoration-2')}>
              {item.name}
            </h3>
            <span className="tabular mt-1 shrink-0 rounded-full bg-crust px-3 py-1 text-base font-semibold text-flour">
              {formatMenuPrice(item.base_price)}
            </span>
          </div>
          <p className="mt-2 line-clamp-2 max-w-[52ch] leading-relaxed text-muted-foreground">{item.description}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {soldOut && <span className="text-xs font-bold text-ember">Sold out today</span>}
            {item.is_featured && !soldOut && (
              <span className="rounded-full bg-tomato px-2.5 py-0.5 text-xs font-bold text-flour">House favourite</span>
            )}
            <DietaryTags tags={item.dietary_tags} />
          </div>
        </div>
      </Link>
    </li>
  )
}

export function MenuPage() {
  const [params, setParams] = useSearchParams()
  const { data, isLoading, isError, error, refetch } = useMenu()
  const { data: restaurant } = useRestaurant()
  const active = params.get('category') ?? 'all'
  const query = params.get('q') ?? ''
  const deferred = useDeferredValue(query.trim().toLowerCase())

  const navRef = useRef<HTMLUListElement>(null)
  useEffect(() => {
    navRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
  }, [active, data])

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const sections = useMemo(() => {
    const cats = data ?? []
    return cats
      .map((c, index) => ({ ...c, index }))
      .filter((c) => active === 'all' || c.slug === active)
      .map((c) => ({
        ...c,
        items: c.items.filter(
          (i) =>
            !deferred ||
            i.name.toLowerCase().includes(deferred) ||
            i.description.toLowerCase().includes(deferred) ||
            i.dietary_tags.some((t) => t.includes(deferred)),
        ),
      }))
      .filter((c) => c.items.length > 0)
  }, [data, active, deferred])

  const heroPlate = data?.flatMap((c) => c.items).find((i) => i.slug === 'margherita') ?? data?.[0]?.items[0]

  return (
    <div className="pb-28">
      <header className="relative -mt-16 overflow-hidden bg-tomato pt-16 text-flour">
        {heroPlate && (
          <Plate
            imageUrl={heroPlate.image_url}
            loading="eager"
            className="pointer-events-none absolute -right-[10vw] top-[60%] hidden w-[min(42vw,600px)] -translate-y-1/2 -rotate-12 md:block"
          />
        )}
        <div className="relative mx-auto max-w-[1480px] px-5 pb-12 pt-14 md:px-10 md:pb-16 md:pt-20">
          <h1 className="display text-[clamp(6rem,19vw,17rem)] leading-[0.78]">Menu</h1>
          <div className="mt-8 flex flex-col gap-6 md:max-w-[52%] md:flex-row md:items-end md:justify-between">
            {restaurant && (
              <p className="max-w-sm text-lg font-medium">
                {restaurant.can_order_now
                  ? `Pickup in about ${restaurant.pickup_eta_minutes} minutes, delivery in about ${restaurant.delivery_eta_minutes}.`
                  : restaurant.closed_reason}
              </p>
            )}
            <label className="relative block w-full md:w-80">
              <span className="sr-only">Search the menu</span>
              <Search className="pointer-events-none absolute left-5 top-1/2 size-4 -translate-y-1/2 text-crust/70" />
              <input
                type="search"
                value={query}
                onChange={(e) => setParam('q', e.target.value)}
                placeholder="Search dishes or ingredients"
                className="h-13 w-full rounded-full bg-flour pl-12 pr-11 font-medium text-crust outline-none placeholder:text-crust/60 focus-visible:ring-4 focus-visible:ring-lemon [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setParam('q', null)}
                  className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-crust hover:bg-bone"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              )}
            </label>
          </div>
        </div>
      </header>

      {/* Category filter: sticky under the header. The active pill wears its category's colour. */}
      <nav aria-label="Menu categories" className="sticky top-16 z-30 border-b border-crust/10 bg-flour/92 backdrop-blur-xl">
        <ul ref={navRef} className="mx-auto flex max-w-[1480px] gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none] md:px-10">
          {[{ slug: 'all', name: 'Everything' }, ...(data ?? [])].map((c, i) => {
            const on = active === c.slug
            const tone = c.slug === 'all' ? { bg: 'bg-crust', fg: 'text-flour' } : toneFor(c.slug, i - 1)
            return (
              <li key={c.slug}>
                <button
                  type="button"
                  onClick={() => setParam('category', c.slug === 'all' ? null : c.slug)}
                  aria-pressed={on}
                  className={cn(
                    'h-11 whitespace-nowrap rounded-full px-5 font-semibold transition-[background-color,color,scale] duration-300 active:scale-95',
                    on ? cn(tone.bg, tone.fg) : 'text-crust hover:bg-bone',
                  )}
                >
                  {c.name}
                </button>
              </li>
            )
          })}
        </ul>
      </nav>

      <div className="mx-auto max-w-[1480px] px-5 md:px-10">
        {isLoading && <LinesSkeleton rows={6} className="mt-12 max-w-3xl" />}
        {isError && <ErrorState title="The menu didn’t load" error={error} onRetry={() => refetch()} />}

        {data && sections.length === 0 && (
          <EmptyState
            title={deferred ? `Nothing matches “${query.trim()}”` : 'The menu is being written'}
            action={
              deferred ? (
                <button className="underline underline-offset-4" onClick={() => setParam('q', null)}>
                  Clear the search
                </button>
              ) : undefined
            }
          >
            {deferred ? 'Try a dish name or an ingredient.' : 'Check back soon for dishes you can order.'}
          </EmptyState>
        )}
      </div>

      {sections.map((c) => {
        const tone = toneFor(c.slug, c.index)
        return (
          <section key={c.id} id={c.slug} className="mt-14 scroll-mt-32 md:mt-20" aria-labelledby={`cat-${c.slug}`}>
            <div className={cn(tone.bg, tone.fg)}>
              <div className="mx-auto flex max-w-[1480px] flex-wrap items-end justify-between gap-x-8 gap-y-3 px-5 py-8 md:px-10 md:py-10">
                <h2 id={`cat-${c.slug}`} className="display text-[clamp(3.25rem,8vw,7.5rem)]">
                  {c.name}
                </h2>
                {c.description && <p className="max-w-sm pb-2 text-lg font-medium">{c.description}</p>}
              </div>
            </div>
            <ul className="mx-auto mt-6 grid max-w-[1480px] gap-x-8 gap-y-2 px-2 md:px-7 lg:grid-cols-2">
              {c.items.map((item) => (
                <DishRow key={item.id} item={item} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
