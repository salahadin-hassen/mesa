import { useEffect, useState } from 'react'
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

export function SiteLayout() {
  const { pathname } = useLocation()
  // The bag remembers which page it was opened on, so navigating closes it without an effect.
  const [bagPath, setBagPath] = useState<string | null>(null)
  const bagOpen = bagPath === pathname
  const setBagOpen = (open: boolean) => setBagPath(open ? pathname : null)
  const count = cartCount(useCart())
  const scrolled = useScrolledPast(80)
  const overHero = pathname === '/' && !scrolled
  const { data: r } = useRestaurant()

  const navLink = ({ isActive }: { isActive: boolean }) =>
    cn('transition-opacity hover:opacity-100', isActive ? 'opacity-100' : 'opacity-75')

  return (
    <BagContext.Provider value={{ open: () => setBagOpen(true) }}>
      <a
        href="#main"
        className="sr-only z-50 rounded bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 transition-[background-color,color,border-color] duration-300',
          overHero
            ? 'border-b border-transparent text-linen'
            : 'border-b border-line/80 bg-linen/92 text-ink backdrop-blur-md',
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1400px] items-center justify-between px-5 md:px-10">
          <Link
            to="/"
            className={cn(
              'font-display text-[1.65rem] leading-none tracking-tight transition-opacity duration-300',
              overHero && 'opacity-0 focus-visible:opacity-100',
            )}
            aria-label="MESA home"
          >
            MESA
          </Link>
          <nav className="flex items-center gap-6 text-[0.95rem] md:gap-9" aria-label="Main">
            <NavLink to="/menu" className={navLink}>
              Menu
            </NavLink>
            <Link to="/#visit" className="hidden opacity-75 transition-opacity hover:opacity-100 sm:inline">
              Visit
            </Link>
            <button
              type="button"
              onClick={() => setBagOpen(true)}
              className={cn(
                'inline-flex h-10 items-center gap-2 rounded-full px-4 font-medium transition-colors',
                overHero ? 'bg-linen text-ink hover:bg-white' : 'bg-forest text-linen hover:bg-forest-deep',
              )}
              aria-label={`Open bag, ${count} ${count === 1 ? 'item' : 'items'}`}
            >
              <ShoppingBag className="size-4" aria-hidden />
              <span className="tabular">{count}</span>
            </button>
          </nav>
        </div>
      </header>

      <main id="main" className={cn(pathname !== '/' && 'pt-16')}>
        <Outlet />
      </main>

      <footer className="bg-forest-deep text-linen">
        <div className="mx-auto grid max-w-[1400px] gap-12 px-5 py-16 md:grid-cols-[1.4fr_1fr_1fr] md:px-10 md:py-20">
          <div>
            <p className="font-display text-5xl md:text-6xl">MESA</p>
            <p className="mt-4 max-w-xs text-linen/70">{r?.tagline}</p>
          </div>
          <div className="space-y-1 text-linen/85">
            <h2 className="mb-3 font-display text-lg text-linen">Find us</h2>
            <p>{r?.street}</p>
            <p>
              {r?.city} {r?.postal_code}
            </p>
            {r?.phone && (
              <p className="pt-3">
                <a className="underline-offset-4 hover:underline" href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`}>
                  {r.phone}
                </a>
              </p>
            )}
            {r?.email && (
              <p>
                <a className="underline-offset-4 hover:underline" href={`mailto:${r.email}`}>
                  {r.email}
                </a>
              </p>
            )}
          </div>
          <div>
            <h2 className="mb-3 font-display text-lg">Hours</h2>
            <dl className="space-y-1 text-linen/85">
              {r &&
                groupHours(r.hours).map((g) => (
                  <div key={g.days} className="flex justify-between gap-6">
                    <dt>{g.days}</dt>
                    <dd className="tabular">{g.hours}</dd>
                  </div>
                ))}
            </dl>
          </div>
        </div>
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 border-t border-linen/15 px-5 py-6 text-sm text-linen/60 md:px-10">
          <p>Food photography from Unsplash. MESA is a portfolio demonstration; orders are not fulfilled.</p>
          <Link to="/login" className="hover:text-linen">
            Staff sign in
          </Link>
        </div>
      </footer>

      <BagSheet open={bagOpen} onOpenChange={setBagOpen} />
      <ScrollRestoration />
    </BagContext.Provider>
  )
}
