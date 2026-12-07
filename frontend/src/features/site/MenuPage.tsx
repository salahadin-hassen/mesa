import { useDeferredValue, useEffect, useMemo, useRef } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Search, X } from 'lucide-react'
import { DietaryTags } from '@/components/mesa/dietary'
import { EmptyState, ErrorState, LinesSkeleton } from '@/components/mesa/states'
import { formatMenuPrice } from '@/lib/money'
import { useMenu, useRestaurant } from '@/lib/queries'
import type { MenuItem } from '@/lib/types'
import { cn } from '@/lib/utils'

function DishRow({ item }: { item: MenuItem }) {
  const soldOut = !item.is_available
  return (
    <li>
      <Link
        to={`/menu/${item.slug}`}
        className="group grid grid-cols-[5.5rem_1fr] gap-4 py-5 sm:grid-cols-[7rem_1fr] sm:gap-5"
        data-testid="dish-row"
        aria-label={`${item.name}, ${formatMenuPrice(item.base_price)}${soldOut ? ', sold out' : ''}`}
      >
        <div className="aspect-square overflow-hidden rounded-[3px] bg-bone">
          {item.image_url && (
            <img
              src={item.image_url}
              alt=""
              loading="lazy"
              className={cn(
                'size-full object-cover transition-transform duration-500 ease-out-soft group-hover:scale-105',
                soldOut && 'opacity-45 grayscale',
              )}
            />
          )}
        </div>
        <div className="min-w-0 pt-0.5">
          <div className="flex items-baseline gap-3">
            <h3 className={cn('font-display text-xl leading-tight group-hover:text-forest', soldOut && 'text-muted-foreground')}>
              {item.name}
            </h3>
            <span className="mb-1 flex-1 self-end border-b border-dotted border-line" aria-hidden />
            <span className="tabular text-lg">{formatMenuPrice(item.base_price)}</span>
          </div>
          <p className="mt-1.5 line-clamp-2 text-[0.95rem] leading-relaxed text-muted-foreground">{item.description}</p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            {soldOut && <span className="text-xs font-semibold text-ember">Sold out today</span>}
            {item.is_featured && !soldOut && <span className="text-xs font-semibold text-brass">House favourite</span>}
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

  const picks = useMemo(
    () => (data ?? []).flatMap((c) => c.items).filter((i) => i.is_featured && i.is_available),
    [data],
  )
  const showPicks = active === 'all' && !deferred && picks.length > 0

  return (
    <div className="pb-24">
      <div className="mx-auto max-w-[1400px] px-5 pt-14 md:px-10 md:pt-20">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="font-display text-display-lg">Menu</h1>
            {restaurant && (
              <p className="mt-3 max-w-xl text-muted-foreground">
                {restaurant.can_order_now
                  ? `Pickup in about ${restaurant.pickup_eta_minutes} minutes, delivery in about ${restaurant.delivery_eta_minutes}.`
                  : restaurant.closed_reason}
              </p>
            )}
          </div>
          <label className="relative block w-full md:w-80">
            <span className="sr-only">Search the menu</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              type="search"
              value={query}
              onChange={(e) => setParam('q', e.target.value)}
              placeholder="Search dishes or ingredients"
              className="h-11 w-full rounded-full border border-input bg-paper pl-10 pr-10 outline-none placeholder:text-muted-foreground focus-visible:border-ring"
            />
            {query && (
              <button
                type="button"
                onClick={() => setParam('q', null)}
                className="absolute right-3 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full hover:bg-bone"
                aria-label="Clear search"
              >
                <X className="size-4" />
              </button>
            )}
          </label>
        </div>
      </div>

      {/* Category filter: sticky under the header */}
      <nav
        aria-label="Menu categories"
        className="sticky top-16 z-30 mt-10 border-y border-line bg-linen/95 backdrop-blur-md"
      >
        <ul ref={navRef} className="mx-auto flex max-w-[1400px] gap-1 overflow-x-auto px-3 py-2 [scrollbar-width:none] md:px-8">
          {[{ slug: 'all', name: 'Everything' }, ...(data ?? [])].map((c) => (
            <li key={c.slug}>
              <button
                type="button"
                onClick={() => setParam('category', c.slug === 'all' ? null : c.slug)}
                aria-pressed={active === c.slug}
                className={cn(
                  'h-9 whitespace-nowrap rounded-full px-4 text-sm transition-colors',
                  active === c.slug ? 'bg-forest text-linen' : 'text-ink/75 hover:bg-bone hover:text-ink',
                )}
              >
                {c.name}
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mx-auto max-w-[1400px] px-5 md:px-10">
        {isLoading && <LinesSkeleton rows={6} className="mt-12 max-w-3xl" />}
        {isError && <ErrorState title="The menu didn’t load" error={error} onRetry={() => refetch()} />}

        {showPicks && (
          <section className="mt-14" aria-labelledby="picks-heading">
            <h2 id="picks-heading" className="font-display text-display-sm">
              House favourites
            </h2>
            <ul className="mt-6 grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-4 lg:grid-cols-5">
              {picks.map((item) => (
                <li key={item.id}>
                  <Link to={`/menu/${item.slug}`} className="group block">
                    <div className="aspect-[4/5] overflow-hidden bg-bone">
                      {item.image_url && (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          loading="lazy"
                          className="size-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.04]"
                        />
                      )}
                    </div>
                    <div className="mt-3 flex items-baseline justify-between gap-3">
                      <span className="font-display text-lg leading-tight">{item.name}</span>
                      <span className="tabular">{formatMenuPrice(item.base_price)}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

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

        {sections.map((c) => (
          <section key={c.id} id={c.slug} className="mt-16 scroll-mt-32 md:mt-20" aria-labelledby={`cat-${c.slug}`}>
            <div className="grid gap-x-16 md:grid-cols-[minmax(0,1fr)_minmax(0,2.4fr)]">
              <header className="md:sticky md:top-36 md:self-start">
                <h2 id={`cat-${c.slug}`} className="font-display text-display-md">
                  {c.name}
                </h2>
                {c.description && <p className="mt-3 max-w-xs text-muted-foreground">{c.description}</p>}
              </header>
              <ul className="mt-4 grid gap-x-10 divide-y divide-line md:mt-0 lg:grid-cols-2 lg:divide-y-0">
                {c.items.map((item) => (
                  <DishRow key={item.id} item={item} />
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
