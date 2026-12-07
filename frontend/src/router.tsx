import { lazy, Suspense } from 'react'
import { createBrowserRouter, Link } from 'react-router'
import { RequireRole } from '@/features/auth/RequireRole'
import { HomePage } from '@/features/site/HomePage'
import { ItemPage } from '@/features/site/ItemPage'
import { MenuPage } from '@/features/site/MenuPage'
import { SiteLayout } from '@/features/site/SiteLayout'

// Form-heavy pages (zod, react-hook-form) load on demand; browsing stays light.
const CheckoutPage = lazy(() => import('@/features/site/CheckoutPage').then((m) => ({ default: m.CheckoutPage })))
const TrackPage = lazy(() => import('@/features/site/TrackPage').then((m) => ({ default: m.TrackPage })))
const LoginPage = lazy(() => import('@/features/auth/LoginPage').then((m) => ({ default: m.LoginPage })))

// Staff surfaces are split out so customers never download them.
const AdminLayout = lazy(() => import('@/features/admin/AdminLayout'))
const OverviewPage = lazy(() => import('@/features/admin/OverviewPage'))
const OrdersPage = lazy(() => import('@/features/admin/OrdersPage'))
const OrderDetailPage = lazy(() => import('@/features/admin/OrderDetailPage'))
const MenuAdminPage = lazy(() => import('@/features/admin/MenuAdminPage'))
const ItemEditorPage = lazy(() => import('@/features/admin/ItemEditorPage'))
const SettingsPage = lazy(() => import('@/features/admin/SettingsPage'))
const KitchenPage = lazy(() => import('@/features/kitchen/KitchenPage'))

const fallback = <div className="grid min-h-[50vh] place-items-center text-muted-foreground">Loading…</div>
const wrap = (node: React.ReactNode) => <Suspense fallback={fallback}>{node}</Suspense>

function NotFound() {
  return (
    <div className="mx-auto max-w-md py-32 text-center">
      <h1 className="font-display text-4xl">Not on the menu</h1>
      <p className="mt-3 text-muted-foreground">That page doesn’t exist.</p>
      <Link to="/" className="mt-6 inline-block underline underline-offset-4">
        Back to MESA
      </Link>
    </div>
  )
}

export const router = createBrowserRouter([
  {
    element: <SiteLayout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/menu', element: <MenuPage /> },
      { path: '/menu/:slug', element: <ItemPage /> },
      { path: '/checkout', element: wrap(<CheckoutPage />) },
      { path: '/track/:token', element: wrap(<TrackPage />) },
      { path: '*', element: <NotFound /> },
    ],
  },
  { path: '/login', element: wrap(<LoginPage />) },
  {
    path: '/admin',
    element: <RequireRole roles={['admin']}>{wrap(<AdminLayout />)}</RequireRole>,
    children: [
      { index: true, element: wrap(<OverviewPage />) },
      { path: 'orders', element: wrap(<OrdersPage />) },
      { path: 'orders/:id', element: wrap(<OrderDetailPage />) },
      { path: 'menu', element: wrap(<MenuAdminPage />) },
      { path: 'menu/items/:id', element: wrap(<ItemEditorPage />) },
      { path: 'settings', element: wrap(<SettingsPage />) },
    ],
  },
  { path: '/kitchen', element: <RequireRole roles={['admin', 'kitchen']}>{wrap(<KitchenPage />)}</RequireRole> },
])
