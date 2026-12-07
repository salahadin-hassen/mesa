import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MoreHorizontal, Plus, Search } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/mesa/states'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, ApiError } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import type { AdminCategory, MenuItem } from '@/lib/types'
import { cn } from '@/lib/utils'
import { PageHeader } from './AdminLayout'

type CategoryDraft = { id?: number; name: string; description: string; position: number; is_active: boolean }

function useInvalidateMenu() {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: ['admin', 'menu'] })
    qc.invalidateQueries({ queryKey: ['menu'] })
  }
}

function CategoryDialog({ draft, onClose }: { draft: CategoryDraft | null; onClose: () => void }) {
  const invalidate = useInvalidateMenu()
  const [form, setForm] = useState<CategoryDraft | null>(draft)
  const [prev, setPrev] = useState(draft)
  if (draft !== prev) {
    setPrev(draft)
    setForm(draft)
  }
  const save = useMutation({
    mutationFn: (d: CategoryDraft) =>
      d.id
        ? api(`/admin/menu/categories/${d.id}`, { method: 'PATCH', body: { ...d, id: undefined } })
        : api('/admin/menu/categories', { method: 'POST', body: d }),
    onSuccess: () => {
      invalidate()
      toast.success(form?.id ? 'Category saved' : 'Category added')
      onClose()
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not save'),
  })
  return (
    <Dialog open={!!draft} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="theme-admin">
        <DialogHeader>
          <DialogTitle>{form?.id ? 'Edit category' : 'New category'}</DialogTitle>
        </DialogHeader>
        {form && (
          <form
            id="category-form"
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              if (form.name.trim()) save.mutate({ ...form, name: form.name.trim() })
            }}
          >
            <label className="block text-sm">
              <span className="font-medium">Name</span>
              <input
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 outline-none focus-visible:border-ring"
              />
            </label>
            <label className="block text-sm">
              <span className="font-medium">Description</span>
              <input
                maxLength={500}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 outline-none focus-visible:border-ring"
              />
            </label>
            <div className="flex items-end gap-6">
              <label className="block text-sm">
                <span className="font-medium">Position</span>
                <input
                  type="number"
                  min={0}
                  value={form.position}
                  onChange={(e) => setForm({ ...form, position: Number(e.target.value) })}
                  className="mt-1.5 h-10 w-24 rounded-md border border-input bg-background px-3"
                />
              </label>
              <label className="flex h-10 items-center gap-3 text-sm">
                <Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
                Shown on the menu
              </label>
            </div>
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="category-form" disabled={save.isPending || !form?.name.trim()}>
            {form?.id ? 'Save category' : 'Add category'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function MenuAdminPage() {
  const [params, setParams] = useSearchParams()
  const categoryId = params.get('category')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<CategoryDraft | null>(null)
  const [deleting, setDeleting] = useState<{ kind: 'category' | 'item'; id: number; name: string } | null>(null)
  const invalidate = useInvalidateMenu()
  const qc = useQueryClient()

  const cats = useQuery({ queryKey: ['admin', 'menu', 'categories'], queryFn: () => api<AdminCategory[]>('/admin/menu/categories') })
  const items = useQuery({ queryKey: ['admin', 'menu', 'items'], queryFn: () => api<MenuItem[]>('/admin/menu/items') })

  const patch = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Partial<Pick<MenuItem, 'is_available' | 'is_featured'>> }) =>
      api<MenuItem>(`/admin/menu/items/${id}`, { method: 'PATCH', body }),
    onMutate: async ({ id, body }) => {
      await qc.cancelQueries({ queryKey: ['admin', 'menu', 'items'] })
      const prev = qc.getQueryData<MenuItem[]>(['admin', 'menu', 'items'])
      qc.setQueryData<MenuItem[]>(['admin', 'menu', 'items'], (old) => old?.map((i) => (i.id === id ? { ...i, ...body } : i)))
      return { prev }
    },
    onError: (e, _v, ctx) => {
      qc.setQueryData(['admin', 'menu', 'items'], ctx?.prev)
      toast.error(e instanceof ApiError ? e.message : 'Could not update')
    },
    onSuccess: (item, { body }) => {
      if ('is_available' in body) toast.success(`${item.name} is ${item.is_available ? 'back on' : 'marked sold out'}`)
      invalidate()
    },
  })

  const remove = useMutation({
    mutationFn: (d: { kind: 'category' | 'item'; id: number }) =>
      api(d.kind === 'item' ? `/admin/menu/items/${d.id}` : `/admin/menu/categories/${d.id}`, { method: 'DELETE' }),
    onSuccess: (_r, d) => {
      toast.success(d.kind === 'item' ? 'Dish deleted' : 'Category deleted')
      if (d.kind === 'category' && String(d.id) === categoryId) setParams({})
      invalidate()
      setDeleting(null)
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : 'Could not delete')
      setDeleting(null)
    },
  })

  const catName = new Map(cats.data?.map((c) => [c.id, c.name]))
  const shown = (items.data ?? []).filter(
    (i) =>
      (!categoryId || String(i.category_id) === categoryId) &&
      (!query || i.name.toLowerCase().includes(query.toLowerCase())),
  )

  return (
    <>
      <PageHeader
        title="Menu"
        description="Changes appear on the website straight away."
        actions={
          <Button asChild>
            <Link to={`/admin/menu/items/new${categoryId ? `?category=${categoryId}` : ''}`}>
              <Plus className="size-4" /> New dish
            </Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <section className="self-start rounded-xl border bg-card p-3" aria-labelledby="cats-h">
          <div className="flex items-center justify-between px-2 pb-2">
            <h2 id="cats-h" className="text-sm font-medium">
              Categories
            </h2>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setEditing({ name: '', description: '', position: cats.data?.length ?? 0, is_active: true })}
            >
              <Plus className="size-4" /> Add
            </Button>
          </div>
          {cats.isLoading && <Skeleton className="h-48" />}
          {cats.isError && <ErrorState error={cats.error} onRetry={() => cats.refetch()} className="py-6" />}
          <ul className="space-y-0.5">
            <li>
              <button
                onClick={() => setParams({})}
                className={cn('flex h-9 w-full items-center justify-between rounded-md px-2 text-sm', !categoryId ? 'bg-muted font-medium' : 'hover:bg-muted/60')}
              >
                All dishes <span className="tabular text-muted-foreground">{items.data?.length ?? ''}</span>
              </button>
            </li>
            {cats.data?.map((c) => (
              <li key={c.id} className="group flex items-center">
                <button
                  onClick={() => setParams({ category: String(c.id) })}
                  className={cn(
                    'flex h-9 min-w-0 flex-1 items-center justify-between rounded-md px-2 text-left text-sm',
                    categoryId === String(c.id) ? 'bg-muted font-medium' : 'hover:bg-muted/60',
                  )}
                >
                  <span className={cn('truncate', !c.is_active && 'text-muted-foreground line-through')}>{c.name}</span>
                  <span className="tabular text-muted-foreground">{c.item_count}</span>
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted" aria-label={`${c.name} options`}>
                      <MoreHorizontal className="size-4" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="theme-admin">
                    <DropdownMenuItem onSelect={() => setEditing(c)}>Edit</DropdownMenuItem>
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ kind: 'category', id: c.id, name: c.name })}>
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
          {cats.data?.length === 0 && <p className="px-2 py-4 text-sm text-muted-foreground">Add a category to start your menu.</p>}
        </section>

        <section className="overflow-hidden rounded-xl border bg-card" aria-label="Dishes">
          <div className="border-b p-3">
            <label className="relative block max-w-sm">
              <span className="sr-only">Search dishes</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search dishes"
                className="h-9 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none focus-visible:border-ring"
              />
            </label>
          </div>
          {items.isLoading ? (
            <div className="space-y-3 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-14" />
              ))}
            </div>
          ) : items.isError ? (
            <ErrorState error={items.error} onRetry={() => items.refetch()} />
          ) : shown.length === 0 ? (
            <div className="py-16 text-center">
              <p className="font-medium">{query ? 'No dishes match your search' : 'No dishes here yet'}</p>
              <Button asChild variant="outline" className="mt-4">
                <Link to={`/admin/menu/items/new${categoryId ? `?category=${categoryId}` : ''}`}>Add a dish</Link>
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/50 text-left text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Dish</th>
                    <th className="hidden px-4 py-2.5 font-medium md:table-cell">Category</th>
                    <th className="px-4 py-2.5 text-right font-medium">Price</th>
                    <th className="px-4 py-2.5 font-medium">Available</th>
                    <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Featured</th>
                    <th className="px-2 py-2.5">
                      <span className="sr-only">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {shown.map((i) => (
                    <tr key={i.id} data-testid="admin-item-row">
                      <td className="px-4 py-2.5">
                        <Link to={`/admin/menu/items/${i.id}`} className="flex items-center gap-3 hover:underline">
                          {i.image_url ? (
                            <img src={i.image_url} alt="" className="size-11 shrink-0 rounded-md object-cover" loading="lazy" />
                          ) : (
                            <span className="size-11 shrink-0 rounded-md bg-muted" />
                          )}
                          <span className="font-medium">{i.name}</span>
                        </Link>
                      </td>
                      <td className="hidden px-4 py-2.5 text-muted-foreground md:table-cell">{catName.get(i.category_id)}</td>
                      <td className="px-4 py-2.5 text-right tabular">{formatMoney(i.base_price)}</td>
                      <td className="px-4 py-2.5">
                        <Switch
                          checked={i.is_available}
                          onCheckedChange={(v) => patch.mutate({ id: i.id, body: { is_available: v } })}
                          aria-label={`${i.name} available`}
                        />
                      </td>
                      <td className="hidden px-4 py-2.5 sm:table-cell">
                        <Switch
                          checked={i.is_featured}
                          onCheckedChange={(v) => patch.mutate({ id: i.id, body: { is_featured: v } })}
                          aria-label={`${i.name} featured`}
                        />
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-muted" aria-label={`${i.name} options`}>
                              <MoreHorizontal className="size-4" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="theme-admin">
                            <DropdownMenuItem asChild>
                              <Link to={`/admin/menu/items/${i.id}`}>Edit</Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <a href={`/menu/${i.slug}`} target="_blank" rel="noreferrer">
                                View on website
                              </a>
                            </DropdownMenuItem>
                            <DropdownMenuItem variant="destructive" onSelect={() => setDeleting({ kind: 'item', id: i.id, name: i.name })}>
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <CategoryDialog draft={editing} onClose={() => setEditing(null)} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent className="theme-admin">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.kind === 'item'
                ? 'It disappears from the menu. Past orders keep their record of it. To hide it for today, mark it sold out instead.'
                : 'Only empty categories can be deleted. Move or delete its dishes first.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault()
                if (deleting) remove.mutate(deleting)
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
