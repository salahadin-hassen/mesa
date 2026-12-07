import { useRef } from 'react'
import { Controller, useFieldArray, useForm, useWatch, type Control, type UseFormRegister } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, ImagePlus, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { z } from 'zod'
import { ErrorState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, ApiError } from '@/lib/api'
import { DIETARY_LABEL } from '@/lib/format'
import type { AdminCategory, MenuItem } from '@/lib/types'
import { cn } from '@/lib/utils'

const price = z.string().trim().regex(/^\d{1,5}(\.\d{1,2})?$/, 'Use a price like 12 or 12.50')

const optionSchema = z.object({
  id: z.number().optional(),
  name: z.string().trim().min(1, 'Name the option').max(80),
  price_delta: price,
  is_default: z.boolean(),
  is_available: z.boolean(),
})
const groupSchema = z
  .object({
    id: z.number().optional(),
    name: z.string().trim().min(1, 'Name the group').max(80),
    min_select: z.number().int().min(0).max(20),
    max_select: z.number().int().min(1).max(20),
    options: z.array(optionSchema).min(1, 'Add at least one option'),
  })
  .superRefine((g, ctx) => {
    if (g.min_select > g.max_select) ctx.addIssue({ code: 'custom', path: ['min_select'], message: 'Minimum is above maximum' })
    if (g.min_select > g.options.length) ctx.addIssue({ code: 'custom', path: ['min_select'], message: 'Requires more choices than offered' })
    if (g.options.filter((o) => o.is_default).length > g.max_select)
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Too many options are selected by default' })
  })

const itemSchema = z.object({
  name: z.string().trim().min(1, 'Name the dish').max(120),
  category_id: z.number({ message: 'Choose a category' }).int().positive('Choose a category'),
  description: z.string().trim().max(1000),
  base_price: price,
  dietary_tags: z.array(z.string()),
  is_available: z.boolean(),
  is_featured: z.boolean(),
  position: z.number().int().min(0).max(10000),
  image_credit: z.string().max(160),
  modifier_groups: z.array(groupSchema).max(10),
})
type ItemForm = z.infer<typeof itemSchema>

const inputCls = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring'

function toForm(item?: MenuItem, categoryId?: number): ItemForm {
  return {
    name: item?.name ?? '',
    category_id: item?.category_id ?? categoryId ?? 0,
    description: item?.description ?? '',
    base_price: item?.base_price ?? '',
    dietary_tags: item?.dietary_tags ?? [],
    is_available: item?.is_available ?? true,
    is_featured: item?.is_featured ?? false,
    position: item?.position ?? 0,
    image_credit: item?.image_credit ?? '',
    modifier_groups:
      item?.modifier_groups.map((g) => ({
        id: g.id,
        name: g.name,
        min_select: g.min_select,
        max_select: g.max_select,
        options: g.options.map((o) => ({ id: o.id, name: o.name, price_delta: o.price_delta, is_default: o.is_default, is_available: o.is_available })),
      })) ?? [],
  }
}

function OptionsEditor({ control, register, gi }: { control: Control<ItemForm>; register: UseFormRegister<ItemForm>; gi: number }) {
  const { fields, append, remove } = useFieldArray({ control, name: `modifier_groups.${gi}.options` })
  return (
    <div className="mt-3">
      <div className="hidden grid-cols-[1fr_7rem_5rem_5rem_2.5rem] gap-2 px-1 pb-1 text-xs text-muted-foreground sm:grid">
        <span>Option</span>
        <span>Extra cost</span>
        <span>Default</span>
        <span>In stock</span>
        <span />
      </div>
      <div className="space-y-2">
        {fields.map((f, oi) => (
          <div key={f.id} className="grid grid-cols-[1fr_6rem_2.5rem] items-center gap-2 sm:grid-cols-[1fr_7rem_5rem_5rem_2.5rem]">
            <input aria-label="Option name" className={inputCls} {...register(`modifier_groups.${gi}.options.${oi}.name`)} />
            <input aria-label="Extra cost" inputMode="decimal" className={inputCls} {...register(`modifier_groups.${gi}.options.${oi}.price_delta`)} />
            <Controller
              control={control}
              name={`modifier_groups.${gi}.options.${oi}.is_default`}
              render={({ field }) => (
                <label className="hidden items-center sm:flex">
                  <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Selected by default" />
                </label>
              )}
            />
            <Controller
              control={control}
              name={`modifier_groups.${gi}.options.${oi}.is_available`}
              render={({ field }) => (
                <label className="hidden items-center sm:flex">
                  <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="In stock" />
                </label>
              )}
            />
            <button
              type="button"
              onClick={() => remove(oi)}
              className="grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-ember"
              aria-label="Remove option"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
      </div>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="mt-2"
        onClick={() => append({ name: '', price_delta: '0', is_default: false, is_available: true })}
      >
        <Plus className="size-4" /> Add option
      </Button>
    </div>
  )
}

function ImageField({ item }: { item?: MenuItem }) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const done = (i: MenuItem) => {
    qc.setQueryData(['admin', 'menu', 'item', String(i.id)], i)
    qc.invalidateQueries({ queryKey: ['admin', 'menu', 'items'] })
    qc.invalidateQueries({ queryKey: ['menu'] })
  }
  const upload = useMutation({
    mutationFn: (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      return api<MenuItem>(`/admin/menu/items/${item!.id}/image`, { method: 'POST', body: fd })
    },
    onSuccess: (i) => {
      done(i)
      toast.success('Photo updated')
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Upload failed'),
  })
  const removeImg = useMutation({
    mutationFn: () => api<MenuItem>(`/admin/menu/items/${item!.id}/image`, { method: 'DELETE' }),
    onSuccess: (i) => {
      done(i)
      toast.success('Photo removed')
    },
  })
  return (
    <section className="rounded-xl border bg-card p-5">
      <h2 className="font-medium">Photo</h2>
      <div className="mt-3 aspect-[4/3] overflow-hidden rounded-lg bg-muted">
        {item?.image_url ? (
          <img src={item.image_url} alt="" className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center px-6 text-center text-sm text-muted-foreground">
            {item ? 'No photo yet. Dishes with photos sell better.' : 'Save the dish first, then add a photo.'}
          </div>
        )}
      </div>
      {item && (
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="Upload photo"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) upload.mutate(f)
              e.target.value = ''
            }}
          />
          <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
            <ImagePlus className="size-4" /> {upload.isPending ? 'Uploading…' : item.image_url ? 'Replace photo' : 'Upload photo'}
          </Button>
          {item.image_url && (
            <Button type="button" variant="ghost" size="sm" onClick={() => removeImg.mutate()} disabled={removeImg.isPending}>
              Remove
            </Button>
          )}
          <p className="w-full text-xs text-muted-foreground">JPEG, PNG or WebP up to 5 MB. Converted to WebP automatically.</p>
        </div>
      )}
    </section>
  )
}

export default function ItemEditorPage() {
  const { id = 'new' } = useParams()
  const [params] = useSearchParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const qc = useQueryClient()

  const cats = useQuery({ queryKey: ['admin', 'menu', 'categories'], queryFn: () => api<AdminCategory[]>('/admin/menu/categories') })
  const item = useQuery({
    queryKey: ['admin', 'menu', 'item', id],
    queryFn: () => api<MenuItem>(`/admin/menu/items/${id}`),
    enabled: !isNew,
  })

  if (!isNew && item.isLoading) return <Skeleton className="h-[70vh] rounded-xl" />
  if (!isNew && item.isError) return <ErrorState title="This dish didn’t load" error={item.error} onRetry={() => item.refetch()} />

  return (
    <Editor
      key={item.data?.id ?? 'new'}
      item={item.data}
      categories={cats.data ?? []}
      defaultCategory={Number(params.get('category')) || cats.data?.[0]?.id}
      onSaved={(saved, created) => {
        qc.setQueryData(['admin', 'menu', 'item', String(saved.id)], saved)
        qc.invalidateQueries({ queryKey: ['admin', 'menu'] })
        qc.invalidateQueries({ queryKey: ['menu'] })
        toast.success(created ? `${saved.name} added to the menu` : 'Changes saved')
        if (created) navigate(`/admin/menu/items/${saved.id}`, { replace: true })
      }}
    />
  )
}

function Editor({
  item,
  categories,
  defaultCategory,
  onSaved,
}: {
  item?: MenuItem
  categories: AdminCategory[]
  defaultCategory?: number
  onSaved: (i: MenuItem, created: boolean) => void
}) {
  const { register, control, handleSubmit, formState, reset } = useForm<ItemForm>({
    resolver: zodResolver(itemSchema),
    defaultValues: toForm(item, defaultCategory),
  })
  const groups = useFieldArray({ control, name: 'modifier_groups' })
  const errors = formState.errors
  const tags = useWatch({ control, name: 'dietary_tags' })

  const save = useMutation({
    mutationFn: (v: ItemForm) =>
      item
        ? api<MenuItem>(`/admin/menu/items/${item.id}`, { method: 'PUT', body: v })
        : api<MenuItem>('/admin/menu/items', { method: 'POST', body: v }),
    onSuccess: (saved) => {
      reset(toForm(saved))
      onSaved(saved, !item)
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Could not save'),
  })

  const groupErrors = errors.modifier_groups

  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))}>
      <Link to="/admin/menu" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-ink">
        <ArrowLeft className="size-4" /> Menu
      </Link>
      <div className="mb-8 mt-4 flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-3xl md:text-4xl">{item ? item.name : 'New dish'}</h1>
        <div className="flex gap-2">
          {item && (
            <Button type="button" variant="outline" asChild>
              <a href={`/menu/${item.slug}`} target="_blank" rel="noreferrer">
                View on website
              </a>
            </Button>
          )}
          <Button type="submit" disabled={save.isPending || (!!item && !formState.isDirty)}>
            {save.isPending ? 'Saving…' : item ? 'Save changes' : 'Add to menu'}
          </Button>
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <section className="space-y-4 rounded-xl border bg-card p-5">
            <h2 className="font-medium">Details</h2>
            <label className="block text-sm">
              <span className="font-medium">Name</span>
              <input className={cn(inputCls, 'mt-1.5', errors.name && 'border-ember')} {...register('name')} />
              {errors.name && <span className="mt-1 block text-ember">{errors.name.message}</span>}
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="block text-sm sm:col-span-2">
                <span className="font-medium">Category</span>
                <select className={cn(inputCls, 'mt-1.5')} {...register('category_id', { valueAsNumber: true })}>
                  <option value={0} disabled>
                    Choose a category
                  </option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {errors.category_id && <span className="mt-1 block text-ember">{errors.category_id.message}</span>}
              </label>
              <label className="block text-sm">
                <span className="font-medium">Price (USD)</span>
                <input inputMode="decimal" className={cn(inputCls, 'mt-1.5', errors.base_price && 'border-ember')} {...register('base_price')} />
                {errors.base_price && <span className="mt-1 block text-ember">{errors.base_price.message}</span>}
              </label>
            </div>
            <label className="block text-sm">
              <span className="font-medium">Description</span>
              <textarea rows={3} className={cn(inputCls, 'mt-1.5 h-auto py-2')} {...register('description')} />
            </label>
            <fieldset>
              <legend className="text-sm font-medium">Dietary notes</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(DIETARY_LABEL).map(([value, label]) => (
                  <label
                    key={value}
                    className={cn(
                      'cursor-pointer rounded-full border px-3 py-1.5 text-sm transition-colors',
                      tags.includes(value) ? 'border-forest bg-sage text-forest' : 'hover:border-ink/30',
                    )}
                  >
                    <input type="checkbox" value={value} className="sr-only" {...register('dietary_tags')} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          </section>

          <section className="rounded-xl border bg-card p-5" aria-labelledby="mods-h">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="mods-h" className="font-medium">
                  Choices and add-ons
                </h2>
                <p className="text-sm text-muted-foreground">Sizes, cooking preferences and extras. Prices add to the base price.</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  groups.append({
                    name: '',
                    min_select: 0,
                    max_select: 1,
                    options: [{ name: '', price_delta: '0', is_default: false, is_available: true }],
                  })
                }
              >
                <Plus className="size-4" /> Add group
              </Button>
            </div>
            {groups.fields.length === 0 && <p className="mt-6 text-sm text-muted-foreground">This dish has no choices. Customers add it as it is.</p>}
            <div className="mt-4 space-y-4">
              {groups.fields.map((g, gi) => {
                const ge = groupErrors?.[gi]
                return (
                  <div key={g.id} className="rounded-lg border p-4" data-testid="modifier-group">
                    <div className="grid gap-3 sm:grid-cols-[1fr_6rem_6rem_auto] sm:items-end">
                      <label className="block text-sm">
                        <span className="font-medium">Group name</span>
                        <input placeholder="e.g. Size" className={cn(inputCls, 'mt-1.5')} {...register(`modifier_groups.${gi}.name`)} />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium">Min</span>
                        <input type="number" min={0} className={cn(inputCls, 'mt-1.5')} {...register(`modifier_groups.${gi}.min_select`, { valueAsNumber: true })} />
                      </label>
                      <label className="block text-sm">
                        <span className="font-medium">Max</span>
                        <input type="number" min={1} className={cn(inputCls, 'mt-1.5')} {...register(`modifier_groups.${gi}.max_select`, { valueAsNumber: true })} />
                      </label>
                      <Button type="button" variant="ghost" size="sm" onClick={() => groups.remove(gi)} className="text-muted-foreground hover:text-ember">
                        <Trash2 className="size-4" /> Remove group
                      </Button>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">Min 1 and max 1 means the customer must pick exactly one.</p>
                    {ge && (
                      <p className="mt-2 text-sm text-ember" role="alert">
                        {ge.name?.message ?? ge.min_select?.message ?? ge.options?.message ?? ge.options?.root?.message ?? 'Check the options in this group'}
                      </p>
                    )}
                    <OptionsEditor control={control} register={register} gi={gi} />
                  </div>
                )
              })}
            </div>
          </section>
        </div>

        <aside className="space-y-6">
          <section className="space-y-4 rounded-xl border bg-card p-5">
            <h2 className="font-medium">Visibility</h2>
            <Controller
              control={control}
              name="is_available"
              render={({ field }) => (
                <label className="flex items-start justify-between gap-4 text-sm">
                  <span>
                    <span className="block font-medium">Available to order</span>
                    <span className="text-muted-foreground">Turn off to show it as sold out.</span>
                  </span>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </label>
              )}
            />
            <Controller
              control={control}
              name="is_featured"
              render={({ field }) => (
                <label className="flex items-start justify-between gap-4 text-sm">
                  <span>
                    <span className="block font-medium">House favourite</span>
                    <span className="text-muted-foreground">Featured on the home page and menu.</span>
                  </span>
                  <Switch checked={field.value} onCheckedChange={field.onChange} />
                </label>
              )}
            />
            <label className="block text-sm">
              <span className="font-medium">Position in category</span>
              <input type="number" min={0} className={cn(inputCls, 'mt-1.5 w-28')} {...register('position', { valueAsNumber: true })} />
            </label>
          </section>
          <ImageField item={item} />
          {item && (
            <label className="block rounded-xl border bg-card p-5 text-sm">
              <span className="font-medium">Photo credit</span>
              <input className={cn(inputCls, 'mt-1.5')} {...register('image_credit')} />
            </label>
          )}
        </aside>
      </div>
    </form>
  )
}
