import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { groupHours, openingLine } from '@/lib/format'
import { formatMenuPrice } from '@/lib/money'
import { useMenu, useRestaurant } from '@/lib/queries'
import type { MenuItem, Restaurant } from '@/lib/types'
import { cn } from '@/lib/utils'

function Hero({ r }: { r?: Restaurant }) {
  return (
    <section className="relative isolate flex min-h-[100svh] flex-col justify-end overflow-hidden bg-forest-deep text-linen">
      <img
        src="/images/hero.webp"
        alt="Plates being served along a candlelit dining table"
        className="hero-fade absolute inset-0 -z-10 size-full object-cover"
        fetchPriority="high"
      />
      {/* Scrim keeps the type legible over any part of the photograph. */}
      <div className="absolute inset-0 -z-10 bg-[linear-gradient(to_top,rgb(16_26_20/0.92)_0%,rgb(16_26_20/0.55)_38%,rgb(16_26_20/0.15)_70%,rgb(16_26_20/0.35)_100%)]" />

      <div className="mx-auto w-full max-w-[1400px] px-5 pb-10 md:px-10 md:pb-14">
        <div className="flex flex-col gap-8 md:flex-row md:items-end md:justify-between">
          <div className="max-w-xl">
            <p className="hero-rise text-lg text-linen/85 [animation-delay:250ms] md:text-xl">
              {r?.tagline ?? 'Wood-fired cooking for the whole table.'}
            </p>
            <div className="hero-rise mt-6 flex flex-wrap items-center gap-3 [animation-delay:400ms]">
              <Button asChild size="lg" className="h-12 rounded-full bg-linen px-7 text-base text-ink hover:bg-white">
                <Link to="/menu">Start an order</Link>
              </Button>
              {r && (
                <span className="flex items-center gap-2 pl-2 text-sm text-linen/80">
                  <span
                    className={cn('size-2 rounded-full', r.is_open_now ? 'bg-[#9fd4a7]' : 'bg-linen/40')}
                    aria-hidden
                  />
                  {openingLine(r)}
                </span>
              )}
            </div>
          </div>
          <p className="hero-rise hidden max-w-[16rem] text-sm leading-relaxed text-linen/70 [animation-delay:550ms] md:block">
            Pickup in about {r?.pickup_eta_minutes ?? 20} minutes. Delivery across North Brooklyn in about{' '}
            {r?.delivery_eta_minutes ?? 45}.
          </p>
        </div>
        <h1 className="hero-rise pointer-events-none mt-6 -mb-[0.07em] -ml-[0.04em] font-display text-[30.5vw] leading-[0.8] tracking-[-0.035em] md:mt-8 2xl:text-[27rem]">
          MESA
        </h1>
      </div>
    </section>
  )
}

function Featured({ items }: { items: MenuItem[] }) {
  const [lead, ...rest] = items
  if (!lead) return null
  return (
    <section className="mx-auto max-w-[1400px] px-5 py-24 md:px-10 md:py-32" aria-labelledby="featured-heading">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <h2 id="featured-heading" className="max-w-2xl font-display text-display-lg">
          What people order first
        </h2>
        <Link to="/menu" className="text-base underline decoration-line underline-offset-[6px] hover:decoration-ink">
          See the full menu
        </Link>
      </div>

      <div className="mt-14 grid gap-x-10 gap-y-16 md:grid-cols-12">
        <FeaturedDish item={lead} className="md:col-span-7" large />
        <div className="grid gap-16 md:col-span-5">
          {rest.slice(0, 2).map((item) => (
            <FeaturedDish key={item.id} item={item} />
          ))}
        </div>
        {rest.slice(2, 5).map((item, _, row) => (
          <FeaturedDish
            key={item.id}
            item={item}
            className={row.length === 1 ? 'md:col-span-12' : row.length === 2 ? 'md:col-span-6' : 'md:col-span-4'}
          />
        ))}
      </div>
    </section>
  )
}

function FeaturedDish({ item, large, className }: { item: MenuItem; large?: boolean; className?: string }) {
  return (
    <Link to={`/menu/${item.slug}`} className={cn('group block', className)}>
      <div className={cn('overflow-hidden bg-bone', large ? 'aspect-[4/5] md:aspect-[5/6]' : 'aspect-[4/3]')}>
        {item.image_url && (
          <img
            src={item.image_url}
            alt={item.name}
            loading="lazy"
            className="size-full object-cover transition-transform duration-700 ease-out-soft group-hover:scale-[1.03]"
          />
        )}
      </div>
      <div className="mt-4 flex items-baseline justify-between gap-6">
        <h3 className={cn('font-display', large ? 'text-display-sm' : 'text-xl')}>{item.name}</h3>
        <span className="tabular text-lg">{formatMenuPrice(item.base_price)}</span>
      </div>
      <p className={cn('mt-1.5 max-w-prose text-muted-foreground', !large && 'line-clamp-2')}>{item.description}</p>
    </Link>
  )
}

export function HomePage() {
  const { data: r } = useRestaurant()
  const menu = useMenu()
  const featured = (menu.data ?? []).flatMap((c) => c.items).filter((i) => i.is_featured && i.is_available)

  return (
    <>
      <Hero r={r} />

      {/* Story: one big statement beside the kitchen photograph. */}
      <section className="grid md:grid-cols-2">
        <div className="flex flex-col justify-center px-5 py-20 md:px-10 md:py-28 lg:pl-[max(2.5rem,calc((100vw-1400px)/2+2.5rem))] lg:pr-20">
          <p className="font-display text-display-md">
            One long table, one wood-fired oven, and a kitchen that makes its pasta before the doors open.
          </p>
          <p className="mt-8 max-w-lg text-lg leading-relaxed text-muted-foreground">{r?.description}</p>
        </div>
        <figure className="relative min-h-[420px] md:min-h-[640px]">
          <img
            src="/images/kitchen.webp"
            alt="A cook working over a flaring pan on the line"
            loading="lazy"
            className="absolute inset-0 size-full object-cover"
          />
        </figure>
      </section>

      {menu.isLoading ? (
        <div className="mx-auto grid max-w-[1400px] gap-10 px-5 py-24 md:grid-cols-3 md:px-10">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[4/3] w-full" />
          ))}
        </div>
      ) : (
        <Featured items={featured} />
      )}

      {/* Menu index: categories as a printed contents list. */}
      {menu.data && menu.data.length > 0 && (
        <section className="border-y border-line bg-paper" aria-labelledby="menu-index-heading">
          <div className="mx-auto grid max-w-[1400px] gap-12 px-5 py-20 md:grid-cols-[1fr_2fr] md:px-10 md:py-28">
            <div>
              <h2 id="menu-index-heading" className="font-display text-display-md">
                The menu
              </h2>
              <p className="mt-4 max-w-xs text-muted-foreground">
                Everything we cook in the dining room, ready for pickup or delivery.
              </p>
            </div>
            <ul className="border-t border-line">
              {menu.data.map((c) => (
                <li key={c.id} className="border-b border-line">
                  <Link
                    to={`/menu?category=${c.slug}`}
                    className="group flex items-baseline justify-between gap-6 py-5 transition-colors hover:text-forest"
                  >
                    <span className="font-display text-2xl md:text-3xl">{c.name}</span>
                    <span className="hidden flex-1 text-muted-foreground md:block">{c.description}</span>
                    <span className="tabular text-sm text-muted-foreground">
                      {c.items.length} {c.items.length === 1 ? 'dish' : 'dishes'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Visit */}
      <section id="visit" className="scroll-mt-16" aria-labelledby="visit-heading">
        <div className="grid md:grid-cols-2">
          <figure className="relative order-last min-h-[380px] md:order-first md:min-h-[600px]">
            <img
              src="/images/room.webp"
              alt="The dining room with long tables under factory windows"
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
          </figure>
          <div className="px-5 py-20 md:px-14 md:py-28">
            <h2 id="visit-heading" className="font-display text-display-md">
              Come and sit with us
            </h2>
            {r ? (
              <div className="mt-10 grid gap-10 sm:grid-cols-2">
                <div>
                  <h3 className="font-medium">Address</h3>
                  <address className="mt-2 not-italic leading-relaxed text-muted-foreground">
                    {r.street}
                    <br />
                    {r.city} {r.postal_code}
                  </address>
                  <a
                    className="mt-3 inline-block underline decoration-line underline-offset-4 hover:decoration-ink"
                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.street}, ${r.city} ${r.postal_code}`)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Get directions
                  </a>
                  <h3 className="mt-8 font-medium">Contact</h3>
                  <p className="mt-2 text-muted-foreground">
                    <a href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`} className="hover:text-ink">
                      {r.phone}
                    </a>
                    <br />
                    <a href={`mailto:${r.email}`} className="hover:text-ink">
                      {r.email}
                    </a>
                  </p>
                </div>
                <div>
                  <h3 className="font-medium">Opening hours</h3>
                  <dl className="mt-2 space-y-1.5 text-muted-foreground">
                    {groupHours(r.hours).map((g) => (
                      <div key={g.days} className="flex justify-between gap-4">
                        <dt>{g.days}</dt>
                        <dd className="tabular text-ink">{g.hours}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            ) : (
              <Skeleton className="mt-10 h-40 w-full" />
            )}
          </div>
        </div>
      </section>

      {/* Closing call to action */}
      <section className="bg-forest text-linen">
        <div className="mx-auto flex max-w-[1400px] flex-col gap-8 px-5 py-20 md:flex-row md:items-end md:justify-between md:px-10 md:py-24">
          <p className="max-w-3xl font-display text-display-md">
            Pickup in about {r?.pickup_eta_minutes ?? 20} minutes, or we’ll bring it to you.
          </p>
          <Button asChild size="lg" className="h-12 shrink-0 rounded-full bg-linen px-7 text-base text-ink hover:bg-white">
            <Link to="/menu">Order now</Link>
          </Button>
        </div>
      </section>
    </>
  )
}
