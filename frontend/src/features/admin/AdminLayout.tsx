import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChefHat, ExternalLink, LayoutGrid, LogOut, Menu as MenuIcon, ReceiptText, Settings, UtensilsCrossed } from 'lucide-react'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { api } from '@/lib/api'
import { keys, useSession } from '@/lib/queries'
import type { AdminOrderPage } from '@/lib/types'
import { cn } from '@/lib/utils'

function usePendingCount() {
  return useQuery({
    queryKey: ['admin', 'orders', 'pending-count'],
    queryFn: () =>
      api<AdminOrderPage>('/admin/orders', { params: { status: ['new', 'preparing', 'ready', 'out_for_delivery'], page_size: 1 } }),
    refetchInterval: 15_000,
    select: (d) => d.total,
  })
}

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const pending = usePendingCount().data
  const item = ({ isActive }: { isActive: boolean }) =>
    cn(
      'flex h-10 items-center gap-3 rounded-md px-3 text-[0.925rem] transition-colors',
      isActive ? 'bg-forest text-linen' : 'text-ink/75 hover:bg-black/[0.04] hover:text-ink',
    )
  return (
    <nav className="flex flex-col gap-1" aria-label="Dashboard">
      <NavLink to="/admin" end className={item} onClick={onNavigate}>
        <LayoutGrid className="size-4" /> Overview
      </NavLink>
      <NavLink to="/admin/orders" className={item} onClick={onNavigate}>
        <ReceiptText className="size-4" /> Orders
        {!!pending && (
          <span className="ml-auto rounded-full bg-brass px-2 py-0.5 text-xs font-semibold text-white tabular" aria-label={`${pending} active`}>
            {pending}
          </span>
        )}
      </NavLink>
      <NavLink to="/admin/menu" className={item} onClick={onNavigate}>
        <UtensilsCrossed className="size-4" /> Menu
      </NavLink>
      <NavLink to="/admin/settings" className={item} onClick={onNavigate}>
        <Settings className="size-4" /> Restaurant
      </NavLink>
      <div className="my-3 border-t" />
      <Link to="/kitchen" className="flex h-10 items-center gap-3 rounded-md px-3 text-[0.925rem] text-ink/75 hover:bg-black/[0.04] hover:text-ink">
        <ChefHat className="size-4" /> Kitchen board
      </Link>
      <a href="/" target="_blank" rel="noreferrer" className="flex h-10 items-center gap-3 rounded-md px-3 text-[0.925rem] text-ink/75 hover:bg-black/[0.04] hover:text-ink">
        <ExternalLink className="size-4" /> View website
      </a>
    </nav>
  )
}

function UserBox() {
  const { data: user } = useSession()
  const qc = useQueryClient()
  const navigate = useNavigate()
  return (
    <div className="flex items-center gap-3 border-t pt-4">
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-sage font-medium text-forest">
        {user?.full_name.slice(0, 1)}
      </div>
      <div className="min-w-0 flex-1 text-sm">
        <p className="truncate font-medium">{user?.full_name}</p>
        <p className="truncate text-muted-foreground">{user?.email}</p>
      </div>
      <button
        type="button"
        aria-label="Sign out"
        className="grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-black/[0.04] hover:text-ink"
        onClick={async () => {
          await api('/auth/logout', { method: 'POST' })
          qc.setQueryData(keys.me, null)
          qc.removeQueries({ queryKey: ['admin'] })
          navigate('/login', { replace: true })
        }}
      >
        <LogOut className="size-4" />
      </button>
    </div>
  )
}

export default function AdminLayout() {
  const [open, setOpen] = useState(false)
  return (
    <div className="theme-admin min-h-svh bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r bg-card px-4 py-5 lg:flex">
        <Link to="/admin" className="mb-8 px-3 font-display text-2xl">
          MESA <span className="font-sans text-sm text-muted-foreground">Manager</span>
        </Link>
        <Nav />
        <div className="mt-auto">
          <UserBox />
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-card px-4 lg:hidden">
        <Link to="/admin" className="font-display text-xl">
          MESA
        </Link>
        <button type="button" aria-label="Open navigation" onClick={() => setOpen(true)} className="grid size-10 place-items-center">
          <MenuIcon className="size-5" />
        </button>
      </header>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="theme-admin flex w-72 flex-col bg-card p-4" aria-describedby={undefined}>
          <SheetTitle className="mb-6 px-3 font-display text-2xl font-normal">MESA</SheetTitle>
          <Nav onNavigate={() => setOpen(false)} />
          <div className="mt-auto">
            <UserBox />
          </div>
        </SheetContent>
      </Sheet>

      <main className="lg:pl-64">
        <div className="mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl md:text-4xl">{title}</h1>
        {description && <p className="mt-1.5 text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
