import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router'
import { ShoppingBag } from 'lucide-react'
import { BagSheet } from '@/features/cart/BagSheet'
import { cartCount, useCart } from '@/features/cart/cart-store'
import { BagContext } from '@/features/cart/bag-context'
import { groupHours } from '@/lib/format'
import { useRestaurant } from '@/lib/queries'
import { cn } from '@/lib/utils'

function useScrolledPast(px: number) {
  const [past, setPast] = useState(false)
  useEffect(() => {
    const onScroll = () => setPast(window.scrollY > px)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [px])
  return past
}

/** The guest site is the dining room after dark; staff pages keep their own light theme. */
function useSiteTheme() {
  useLayoutEffect(() => {
    document.documentElement.classList.add('theme-site')
    return () => document.documentElement.classList.remove('theme-site')
  }, [])
}

/** Bounces the bag button whenever its count goes up. */
function useBump(count: number) {
  const ref = useRef<HTMLButtonElement>(null)
  const prev = useRef(count)
  useEffect(() => {
    const el = ref.current
    if (el && count > prev.current) {
      el.classList.remove('bag-bump')
      void el.offsetWidth
      el.classList.add('bag-bump')
    }
    prev.current = count
  }, [count])
  return ref
}

export function SiteLayout() {
  useSiteTheme()
  const { pathname } = useLocation()
  // The bag remembers which page it was opened on, so navigating closes it without an effect.
  const [bagPath, setBagPath] = useState<string | null>(null)
  const bagOpen = bagPath === pathname
  const setBagOpen = (open: boolean) => setBagPath(open ? pathname : null)
  const count = cartCount(useCart())
  const bagRef = useBump(count)
  const scrolled = useScrolledPast(80)
  const overHero = (pathname === '/' || pathname === '/menu') && !scrolled
  const { data: r } = useRestaurant()

  const navLink = ({ isActive }: { isActive: boolean }) =>
    cn('transition-opacity hover:opacity-100', isActive ? 'opacity-100' : 'opacity-75')

  return (
    <BagContext.Provider value={{ open: () => setBagOpen(true) }}>
      <a
        href="#main"
        className="sr-only z-50 rounded bg-crust px-4 py-2 text-flour focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-[background-color,color,border-color] duration-500',
          overHero ? 'border-b border-transparent text-flour' : 'border-b border-crust/10 bg-flour/90 text-crust backdrop-blur-xl',
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between px-5 md:px-10">
          <Link
            to="/"
            className={cn(
              'display text-[2rem] leading-none transition-opacity duration-500',
              overHero && pathname === '/' && 'opacity-0 focus-visible:opacity-100',
            )}
            aria-label="MESA home"
          >
            MESA
          </Link>
          <nav className="flex items-center gap-6 text-[0.95rem] md:gap-10" aria-label="Main">
            <NavLink to="/menu" className={navLink}>
              Menu
            </NavLink>
            <Link to="/#visit" className="hidden opacity-75 transition-opacity hover:opacity-100 sm:inline">
              Visit
            </Link>
            <button
              ref={bagRef}
              type="button"
              data-bag-button
              onClick={() => setBagOpen(true)}
              className={cn(
                'inline-flex h-11 items-center gap-2.5 rounded-full px-5 font-semibold transition-colors',
                overHero ? 'bg-flour text-tomato hover:bg-white' : 'bg-tomato text-flour hover:bg-forest-deep',
              )}
              aria-label={`Open bag, ${count} ${count === 1 ? 'item' : 'items'}`}
            >
              <ShoppingBag className="size-4" aria-hidden />
              <span className="tabular">{count}</span>
            </button>
          </nav>
        </div>
      </header>

      <main id="main" className={cn('min-h-svh', pathname !== '/' && 'pt-16')}>
        <Outlet />
      </main>

      <footer className="overflow-hidden bg-crust text-flour">
        <div className="mx-auto max-w-[1480px] px-5 pt-20 md:px-10 md:pt-24">
          <div className="grid gap-12 md:grid-cols-[1.6fr_1fr_1fr]">
            <p className="display max-w-md text-5xl md:text-6xl">{r?.tagline}</p>
            <div className="space-y-1 text-flour/75">
              <h2 className="mb-3 font-semibold text-flour">Find us</h2>
              <p>{r?.street}</p>
              <p>
                {r?.city} {r?.postal_code}
              </p>
              {r?.phone && (
                <p className="pt-3">
                  <a className="hover:text-flour" href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`}>
                    {r.phone}
                  </a>
                </p>
              )}
              {r?.email && (
                <p>
                  <a className="hover:text-flour" href={`mailto:${r.email}`}>
                    {r.email}
                  </a>
                </p>
              )}
            </div>
            <div>
              <h2 className="mb-3 font-semibold">Hours</h2>
              <dl className="space-y-1 text-flour/75">
                {r &&
                  groupHours(r.hours).map((g) => (
                    <div key={g.days} className="flex justify-between gap-6">
                      <dt>{g.days}</dt>
                      <dd className="tabular text-flour">{g.hours}</dd>
                    </div>
                  ))}
              </dl>
            </div>
          </div>
          {/* The wordmark runs off the bottom of the page. Generated content, so it stays decorative. */}
          <div
            aria-hidden
            className="display pointer-events-none mt-14 h-[0.7em] select-none text-[57vw] leading-[0.8] text-tomato before:content-['MESA'] 2xl:text-[54rem]"
          />
        </div>
        <div className="relative border-t border-flour/15 bg-crust">
          <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-4 px-5 py-6 text-sm text-flour/75 md:px-10">
            <p>Food photography from Unsplash. MESA is a portfolio demonstration; orders are not fulfilled.</p>
            <Link to="/login" className="hover:text-flour">
              Staff sign in
            </Link>
          </div>
        </div>
      </footer>

      <BagSheet open={bagOpen} onOpenChange={setBagOpen} />
      <ScrollRestoration />
    </BagContext.Provider>
  )
}
