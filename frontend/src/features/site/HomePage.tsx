import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Plate } from '@/components/mesa/plate'
import { Skeleton } from '@/components/ui/skeleton'
import { groupHours, openingLine } from '@/lib/format'
import { formatMenuPrice } from '@/lib/money'
import { useMenu, useRestaurant } from '@/lib/queries'
import type { CategoryWithItems, MenuItem, Restaurant } from '@/lib/types'
import { toneFor } from '@/lib/visual'
import { cn } from '@/lib/utils'

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Scroll progress (0–1) through a tall element whose child is sticky. */
function useScrollProgress<T extends HTMLElement>(onProgress: (p: number) => void) {
  const ref = useRef<T>(null)
  const cb = useRef(onProgress)
  useLayoutEffect(() => {
    cb.current = onProgress
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    let frame = 0
    const update = () => {
      frame = 0
      const r = el.getBoundingClientRect()
      const total = r.height - window.innerHeight
      cb.current(total > 0 ? Math.min(1, Math.max(0, -r.top / total)) : 0)
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])
  return ref
}

/* ------------------------------------------------------------------ hero */

type HeroDish = {
  slug: string
  /** Centre of the dish in % of the hero, width in vw, depth for parallax. */
  x: number
  y: number
  w: number
  depth: number
  tilt: number
  front?: boolean
  /** Only on wider screens. */
  wide?: boolean
  /** Phone composition: centre in %, width in vw. */
  m?: { x: number; y: number; w: number }
}

// Composed by hand: the big pizza anchors the right, the rest orbit the wordmark.
const HERO_DISHES: HeroDish[] = [
  { slug: 'pappardelle-beef-ragu', x: 22, y: 30, w: 21, depth: 0.5, tilt: -8, m: { x: 20, y: 22, w: 44 } },
  { slug: 'house-lemonade', x: 88, y: 22, w: 11, depth: 0.8, tilt: 7, wide: true },
  { slug: 'prawn-spaghetti', x: 58, y: 24, w: 17, depth: 0.35, tilt: 12, wide: true },
  { slug: 'margherita', x: 76, y: 74, w: 33, depth: 1.25, tilt: -6, front: true, m: { x: 82, y: 30, w: 62 } },
  { slug: 'tiramisu', x: 41, y: 86, w: 19, depth: 1, tilt: 5, front: true, m: { x: 70, y: 61, w: 50 } },
  { slug: 'flat-white', x: 6, y: 62, w: 12, depth: 1.5, tilt: -14, front: true, wide: true },
]

function Hero({ r, items }: { r?: Restaurant; items: Map<string, MenuItem> }) {
  const ref = useRef<HTMLElement>(null)

  // Pointer parallax and scroll scatter, written as CSS variables that each dish reads.
  useEffect(() => {
    const el = ref.current
    if (!el || reducedMotion()) return
    const cur = { x: 0, y: 0 }
    const target = { x: 0, y: 0 }
    let frame = 0
    const tick = () => {
      cur.x += (target.x - cur.x) * 0.08
      cur.y += (target.y - cur.y) * 0.08
      const scroll = Math.min(1, window.scrollY / el.offsetHeight)
      el.style.setProperty('--px', cur.x.toFixed(4))
      el.style.setProperty('--py', cur.y.toFixed(4))
      el.style.setProperty('--sp', scroll.toFixed(4))
      frame = requestAnimationFrame(tick)
    }
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1
      target.y = (e.clientY / window.innerHeight) * 2 - 1
    }
    const io = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) frame = requestAnimationFrame(tick)
    })
    io.observe(el)
    window.addEventListener('pointermove', onMove)
    return () => {
      io.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onMove)
    }
  }, [])

  const dishes = HERO_DISHES.flatMap((d) => {
    const item = items.get(d.slug)
    return item ? [{ ...d, item }] : []
  })

  return (
    <section
      ref={ref}
      className="relative isolate h-[100svh] min-h-[620px] overflow-hidden bg-tomato text-flour [--px:0] [--py:0] [--sp:0]"
    >
      <h1 className="display pointer-events-none absolute inset-x-0 top-[50%] z-10 -translate-y-1/2 select-none text-center text-[44vw] leading-[0.8] md:top-[54%] md:text-[41vw] 2xl:text-[38rem]">
        <span className="hero-rise inline-block [animation-delay:150ms]">MESA</span>
      </h1>

      {dishes.map((d, i) => (
        <div
          key={d.slug}
          className={cn(
            'absolute left-(--mx) top-(--my) w-(--mw) md:left-(--x) md:top-(--y) md:w-(--w)',
            d.front ? 'z-20' : 'z-0',
            d.wide && 'hidden md:block',
          )}
          style={{
            ['--x' as string]: `${d.x}%`,
            ['--y' as string]: `${d.y}%`,
            ['--w' as string]: `min(${d.w}vw, ${d.w * 15}px)`,
            ['--mx' as string]: `${d.m?.x ?? d.x}%`,
            ['--my' as string]: `${d.m?.y ?? d.y}%`,
            ['--mw' as string]: `${d.m?.w ?? d.w * 1.35}vw`,
            transform: `translate(-50%, -50%) translate3d(calc(var(--px) * ${d.depth * 26}px), calc(var(--py) * ${d.depth * 20}px + var(--sp) * ${d.depth * -320}px), 0) rotate(calc(${d.tilt}deg + var(--sp) * ${d.tilt * 6}deg))`,
          }}
        >
          <Link
            to={`/menu/${d.slug}`}
            className="land group relative block outline-offset-8"
            style={{ animationDelay: `${450 + i * 110}ms` }}
          >
            <span className="bob block" style={{ animationDelay: `${i * -1.3}s`, animationDuration: `${5 + (i % 3)}s` }}>
              <Plate
                imageUrl={d.item.image_url}
                loading="eager"
                className="w-full transition-transform duration-500 ease-out-soft group-hover:scale-[1.07] group-hover:-rotate-3"
              />
            </span>
            {/* A sticker with the dish name and price appears on hover and focus. */}
            <span className="pointer-events-none absolute left-1/2 top-[8%] -translate-x-1/2 -rotate-6 scale-75 whitespace-nowrap rounded-full bg-flour px-4 py-2 text-sm font-semibold text-crust opacity-0 shadow-lg transition-[opacity,scale] duration-300 ease-out-soft group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100">
              {d.item.name} <span className="text-tomato">{formatMenuPrice(d.item.base_price)}</span>
            </span>
          </Link>
        </div>
      ))}

      <div className="absolute inset-x-0 bottom-0 z-30 mx-auto flex max-w-[1480px] flex-col gap-5 px-5 pb-7 md:px-10 md:pb-9">
        <div className="hero-rise [animation-delay:900ms]">
          <p className="max-w-[17ch] text-xl font-medium leading-snug md:text-2xl">
            {r?.tagline ?? 'Wood-fired cooking for the whole table.'}
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              to="/menu"
              className="inline-flex h-14 items-center rounded-full bg-flour px-8 text-lg font-semibold text-tomato shadow-[0_10px_30px_-10px_rgb(60_10_0/0.6)] transition-transform hover:-translate-y-0.5 hover:bg-white"
            >
              Start an order
            </Link>
            {r && (
              <span className="inline-flex h-14 items-center gap-2.5 rounded-full border-2 border-flour/40 px-5 font-medium">
                <span className={cn('size-2.5 rounded-full', r.is_open_now ? 'bg-lemon' : 'bg-flour/50')} aria-hidden />
                {openingLine(r)}
              </span>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------- the oven */

/** Pinned while you scroll: the pizza turns like it is in the oven, three facts change beside it. */
function Oven({ r, pizza }: { r?: Restaurant; pizza?: MenuItem }) {
  const [step, setStep] = useState(0)
  const pizzaRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const ref = useScrollProgress<HTMLElement>((p) => {
    setStep(Math.min(2, Math.floor(p * 3)))
    if (pizzaRef.current && !reducedMotion()) pizzaRef.current.style.transform = `rotate(${p * 240}deg) scale(${0.9 + p * 0.15})`
    if (barRef.current) barRef.current.style.scale = `${p} 1`
  })

  const steps = [
    { big: '48 hours', text: 'Every pizza dough rests for two days before it meets the fire.' },
    { big: '450°', text: 'The oak-fired oven blisters the crust in a couple of minutes.' },
    { big: `${r?.pickup_eta_minutes ?? 20} minutes`, text: 'From our oven to the counter when you order for pickup.' },
  ]

  return (
    <section ref={ref} className="relative h-[300vh] bg-flour" aria-labelledby="oven-heading">
      <div className="sticky top-0 flex h-svh items-center overflow-hidden">
        <div className="mx-auto grid w-full max-w-[1480px] items-center gap-12 px-5 md:grid-cols-[1fr_1.1fr] md:gap-6 md:px-10">
          <div className="relative z-10 order-2 md:order-1">
            <h2 id="oven-heading" className="text-lg font-semibold text-tomato">
              How the pizza gets made
            </h2>
            <ol className="relative mt-4 h-[11rem] md:h-[17rem]">
              {steps.map((s, i) => (
                <li
                  key={s.big}
                  aria-current={step === i ? 'step' : undefined}
                  className={cn(
                    'absolute inset-0 transition-[opacity,translate] duration-500 ease-out-soft',
                    step === i ? 'opacity-100' : i < step ? '-translate-y-6 opacity-0' : 'translate-y-6 opacity-0',
                  )}
                >
                  <p className="display text-[clamp(4rem,10vw,10rem)] text-crust">{s.big}</p>
                  <p className="mt-4 max-w-sm text-lg text-cocoa md:text-xl">{s.text}</p>
                </li>
              ))}
            </ol>
            <div className="mt-8 flex items-center gap-4 text-sm font-semibold text-cocoa">
              <span className="tabular">
                {step + 1} of {steps.length}
              </span>
              <div className="h-1 w-40 overflow-hidden rounded-full bg-crust/10">
                <div ref={barRef} className="h-full origin-left scale-x-0 rounded-full bg-tomato" />
              </div>
            </div>
          </div>
          <div className="relative order-1 flex justify-center md:order-2">
            {/* Oven glow behind the pizza. */}
            <div className="absolute inset-[8%] rounded-full bg-[radial-gradient(circle,rgb(242_178_51/0.55),transparent_68%)] blur-2xl" />
            <div ref={pizzaRef} className="relative w-[min(78vw,44vh)] will-change-transform md:w-[min(46vw,72vh)]">
              <Plate imageUrl={pizza?.image_url ?? '/media/menu/seed-margherita.webp'} className="w-full" />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------- the favourites */

type Favourite = MenuItem & { category: string; categorySlug: string; categoryIndex: number }

/** House favourites ride past sideways while the page scrolls down, one coloured stage each. */
function Favourites({ items }: { items: Favourite[] }) {
  const trackRef = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(0)
  const ref = useScrollProgress<HTMLElement>((p) => {
    const track = trackRef.current
    if (!track) return
    const distance = track.scrollWidth - window.innerWidth
    track.style.transform = `translate3d(${-p * distance}px,0,0)`
    setCount(Math.min(items.length - 1, Math.round(p * (items.length - 1))))
  })
  if (items.length === 0) return null

  return (
    <section ref={ref} style={{ height: `${items.length * 100}svh` }} className="relative" aria-labelledby="featured-heading">
      <div className="sticky top-0 h-svh overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 top-20 z-10 mx-auto flex max-w-[1480px] justify-between px-5 md:top-24 md:px-10">
          <h2 id="featured-heading" className="rounded-full bg-flour px-4 py-2 text-sm font-semibold text-crust">
            What people order first
          </h2>
          <span className="tabular rounded-full bg-flour px-4 py-2 text-sm font-semibold text-crust" aria-hidden>
            {count + 1} / {items.length}
          </span>
        </div>
        <div ref={trackRef} className="flex h-full will-change-transform">
          {items.map((item) => {
            const tone = toneFor(item.categorySlug, item.categoryIndex)
            return (
              <article key={item.id} className={cn('relative flex h-full w-screen shrink-0 items-center', tone.bg, tone.fg)}>
                <div className="mx-auto grid w-full max-w-[1480px] items-center gap-6 px-5 pt-16 md:grid-cols-[1fr_1fr] md:px-10">
                  <div className="order-2 md:order-1">
                    <p className="text-lg font-semibold">{item.category}</p>
                    <h3 className="display mt-3 text-[clamp(3.5rem,9vw,9.5rem)]">{item.name}</h3>
                    <p className="mt-5 max-w-md text-lg md:text-xl">{item.description}</p>
                    <Link
                      to={`/menu/${item.slug}`}
                      className="mt-7 inline-flex h-14 items-center gap-3 rounded-full bg-flour px-7 text-lg font-semibold text-crust transition-transform hover:-translate-y-0.5"
                    >
                      See the dish
                      <span className="tabular text-tomato">{formatMenuPrice(item.base_price)}</span>
                    </Link>
                  </div>
                  <div className="order-1 flex justify-center md:order-2">
                    <Plate imageUrl={item.image_url} className="w-[min(70vw,40vh)] -rotate-6 md:w-[min(42vw,66vh)]" />
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}

/* ------------------------------------------------------------ menu bands */

function MenuBands({ categories }: { categories: CategoryWithItems[] }) {
  return (
    <section aria-labelledby="menu-index-heading" className="bg-flour">
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-end justify-between gap-6 px-5 pb-10 pt-28 md:px-10 md:pt-36">
        <h2 id="menu-index-heading" className="display text-[clamp(4rem,11vw,11rem)] text-tomato">
          The menu
        </h2>
        <p className="max-w-xs text-lg text-cocoa">Everything we cook in the dining room, ready for pickup or delivery.</p>
      </div>
      <ul>
        {categories.map((c, i) => {
          const tone = toneFor(c.slug, i)
          const plates = c.items.filter((it) => it.image_url).slice(0, 3)
          return (
            <li key={c.id} className={cn(tone.bg, tone.fg)}>
              <Link
                to={`/menu?category=${c.slug}`}
                className="group relative mx-auto flex max-w-[1480px] items-center gap-6 px-5 py-7 md:px-10 md:py-9"
              >
                <span className="display relative z-10 text-[clamp(2.75rem,7.5vw,7.5rem)] transition-transform duration-500 ease-out-soft group-hover:translate-x-4">
                  {c.name}
                </span>
                {/* Plates fan out over the band on hover. */}
                <span aria-hidden className="pointer-events-none absolute left-[62%] top-1/2 z-20 hidden md:block">
                  {plates.map((it, j) => (
                    <span
                      key={it.id}
                      className="absolute block w-40 scale-50 opacity-0 transition-[opacity,scale,translate,rotate] duration-500 ease-out-soft group-hover:scale-100 group-hover:opacity-100"
                      style={{
                        transitionDelay: `${j * 60}ms`,
                        translate: `${(j - 1) * 105 - 50}% -50%`,
                        rotate: `${(j - 1) * 12}deg`,
                      }}
                    >
                      <Plate imageUrl={it.image_url} className="w-full" />
                    </span>
                  ))}
                </span>
                <span className="ml-auto hidden max-w-[16rem] text-right font-medium transition-opacity duration-300 group-hover:opacity-0 lg:block">
                  {c.description}
                </span>
                <span className="tabular ml-auto shrink-0 rounded-full border-2 border-current px-4 py-1.5 text-sm font-semibold lg:ml-0">
                  {c.items.length} {c.items.length === 1 ? 'dish' : 'dishes'}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/* ------------------------------------------------------------------ page */

export function HomePage() {
  const { data: r } = useRestaurant()
  const menu = useMenu()

  const bySlug = useMemo(() => new Map((menu.data ?? []).flatMap((c) => c.items.map((i) => [i.slug, i] as const))), [menu.data])
  const favourites: Favourite[] = useMemo(
    () =>
      (menu.data ?? []).flatMap((c, ci) =>
        c.items
          // The margherita already has the oven section to itself.
          .filter((i) => i.is_featured && i.is_available && i.slug !== 'margherita')
          .map((i) => ({ ...i, category: c.name, categorySlug: c.slug, categoryIndex: ci })),
      ),
    [menu.data],
  )

  return (
    <>
      <Hero r={r} items={bySlug} />
      <Oven r={r} pizza={bySlug.get('margherita')} />

      {menu.isLoading ? (
        <div className="mx-auto max-w-[1480px] space-y-6 px-5 py-24 md:px-10">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : (
        <Favourites items={favourites} />
      )}

      {menu.data && menu.data.length > 0 && <MenuBands categories={menu.data} />}

      <section id="visit" className="scroll-mt-16 bg-flour text-crust" aria-labelledby="visit-heading">
        <div className="mx-auto max-w-[1480px] px-5 py-28 md:px-10 md:py-36">
          <h2 id="visit-heading" className="display max-w-[10ch] text-[clamp(4rem,10vw,10rem)] text-tomato">
            Come and sit with us
          </h2>
          {r ? (
            <div className="mt-16 grid gap-12 md:mt-20 md:grid-cols-3">
              <div>
                <h3 className="font-semibold text-cocoa">Address</h3>
                <address className="display mt-3 text-4xl not-italic leading-[0.95] md:text-5xl">
                  {r.street}
                  <br />
                  {r.city} {r.postal_code}
                </address>
                <a
                  className="mt-5 inline-block font-semibold underline decoration-tomato decoration-2 underline-offset-[6px] hover:text-tomato"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r.street}, ${r.city} ${r.postal_code}`)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Get directions
                </a>
              </div>
              <div>
                <h3 className="font-semibold text-cocoa">Opening hours</h3>
                <dl className="mt-3 space-y-2 text-lg">
                  {groupHours(r.hours).map((g) => (
                    <div key={g.days} className="flex justify-between gap-4 border-b-2 border-crust/10 pb-2">
                      <dt>{g.days}</dt>
                      <dd className="tabular font-semibold">{g.hours}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <div className="flex flex-col">
                <h3 className="font-semibold text-cocoa">Book or ask</h3>
                <p className="mt-3 text-lg leading-relaxed">
                  <a href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`} className="hover:text-tomato">
                    {r.phone}
                  </a>
                  <br />
                  <a href={`mailto:${r.email}`} className="hover:text-tomato">
                    {r.email}
                  </a>
                </p>
                <Link
                  to="/menu"
                  className="mt-8 inline-flex h-14 w-fit items-center rounded-full bg-tomato px-8 text-lg font-semibold text-flour transition-transform hover:-translate-y-0.5 md:mt-auto"
                >
                  Order for pickup or delivery
                </Link>
              </div>
            </div>
          ) : (
            <Skeleton className="mt-16 h-40 w-full" />
          )}
        </div>
      </section>
    </>
  )
}
