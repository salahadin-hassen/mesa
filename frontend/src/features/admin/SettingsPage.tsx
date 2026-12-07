import { useMemo } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { z } from 'zod'
import { ErrorState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { api, ApiError } from '@/lib/api'
import { WEEKDAYS } from '@/lib/format'
import { keys, useRestaurant } from '@/lib/queries'
import type { Restaurant } from '@/lib/types'
import { cn } from '@/lib/utils'
import { PageHeader } from './AdminLayout'

const money = z.string().trim().regex(/^\d{1,5}(\.\d{1,2})?$/, 'Use an amount like 4.99')
const hhmm = z.string().regex(/^\d{2}:\d{2}$/, 'Set a time')

const hoursSchema = z
  .object({ weekday: z.number(), is_closed: z.boolean(), opens_at: z.string(), closes_at: z.string() })
  .superRefine((h, ctx) => {
    if (h.is_closed) return
    if (!hhmm.safeParse(h.opens_at).success) ctx.addIssue({ code: 'custom', path: ['opens_at'], message: 'Set an opening time' })
    if (!hhmm.safeParse(h.closes_at).success) ctx.addIssue({ code: 'custom', path: ['closes_at'], message: 'Set a closing time' })
    if (h.opens_at === h.closes_at) ctx.addIssue({ code: 'custom', path: ['closes_at'], message: 'Opening and closing match' })
  })

const settingsSchema = z
  .object({
    name: z.string().trim().min(1, 'Enter a name').max(80),
    tagline: z.string().trim().max(160),
    description: z.string().trim().max(2000),
    street: z.string().trim().max(160),
    city: z.string().trim().max(80),
    postal_code: z.string().trim().max(20),
    phone: z.string().trim().max(40),
    email: z.union([z.literal(''), z.email('Enter a valid email')]),
    timezone: z.string().min(1),
    currency: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter code like USD'),
    accepting_orders: z.boolean(),
    enforce_opening_hours: z.boolean(),
    pickup_enabled: z.boolean(),
    delivery_enabled: z.boolean(),
    delivery_fee: money,
    minimum_order: money,
    tax_rate: z.string().trim().regex(/^\d{1,2}(\.\d{1,3})?$/, 'Use a rate like 8.875'),
    pickup_eta_minutes: z.number().int().min(5, 'At least 5 minutes').max(240),
    delivery_eta_minutes: z.number().int().min(5, 'At least 5 minutes').max(240),
    hours: z.array(hoursSchema).length(7),
  })
  .refine((v) => v.pickup_enabled || v.delivery_enabled, { path: ['pickup_enabled'], message: 'Keep pickup or delivery switched on' })

type Values = z.infer<typeof settingsSchema>

function toForm(r: Restaurant): Values {
  const hours = [...r.hours].sort((a, b) => a.weekday - b.weekday)
  return {
    name: r.name,
    tagline: r.tagline,
    description: r.description,
    street: r.street,
    city: r.city,
    postal_code: r.postal_code,
    phone: r.phone,
    email: r.email,
    timezone: r.timezone,
    currency: r.currency,
    accepting_orders: r.accepting_orders,
    enforce_opening_hours: r.enforce_opening_hours,
    pickup_enabled: r.pickup_enabled,
    delivery_enabled: r.delivery_enabled,
    delivery_fee: r.delivery_fee,
    minimum_order: r.minimum_order,
    tax_rate: String(Number(r.tax_rate)),
    pickup_eta_minutes: r.pickup_eta_minutes,
    delivery_eta_minutes: r.delivery_eta_minutes,
    hours: hours.map((h) => ({
      weekday: h.weekday,
      is_closed: h.is_closed,
      opens_at: h.opens_at?.slice(0, 5) ?? '',
      closes_at: h.closes_at?.slice(0, 5) ?? '',
    })),
  }
}

const inputCls = 'mt-1.5 h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring'

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-6 border-b py-8 first:pt-0 last:border-0 lg:grid-cols-[280px_minmax(0,1fr)]">
      <div>
        <h2 className="font-medium">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  )
}

function SettingsForm({ restaurant }: { restaurant: Restaurant }) {
  const qc = useQueryClient()
  const zones = useMemo(() => Intl.supportedValuesOf('timeZone'), [])
  const { register, control, handleSubmit, formState, reset } = useForm<Values>({
    resolver: zodResolver(settingsSchema),
    defaultValues: toForm(restaurant),
  })
  const e = formState.errors
  const hours = useWatch({ control, name: 'hours' })

  const save = useMutation({
    mutationFn: (v: Values) =>
      api<Restaurant>('/admin/restaurant', {
        method: 'PUT',
        body: {
          ...v,
          hours: v.hours.map((h) => ({
            weekday: h.weekday,
            is_closed: h.is_closed,
            opens_at: h.is_closed ? null : h.opens_at,
            closes_at: h.is_closed ? null : h.closes_at,
          })),
        },
      }),
    onSuccess: (r) => {
      qc.setQueryData(keys.restaurant, r)
      reset(toForm(r))
      toast.success('Restaurant settings saved')
    },
    onError: (err) => toast.error(err instanceof ApiError ? err.message : 'Could not save'),
  })

  const toggle = (name: 'accepting_orders' | 'enforce_opening_hours' | 'pickup_enabled' | 'delivery_enabled', label: string, hint: string) => (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label className="flex items-start justify-between gap-6 rounded-lg border p-4 text-sm">
          <span>
            <span className="block font-medium">{label}</span>
            <span className="text-muted-foreground">{hint}</span>
          </span>
          <Switch checked={field.value} onCheckedChange={field.onChange} aria-label={label} />
        </label>
      )}
    />
  )

  return (
    <form noValidate onSubmit={handleSubmit((v) => save.mutate(v))} className="rounded-xl border bg-card p-6">
      <Section title="Ordering" description="Pause online orders instantly on a busy night.">
        {toggle('accepting_orders', 'Accepting online orders', 'When off, customers can browse but not check out.')}
        {toggle('enforce_opening_hours', 'Only during opening hours', 'Refuse orders while the restaurant is closed.')}
        <div className="grid gap-4 sm:grid-cols-2">
          {toggle('pickup_enabled', 'Pickup', 'Customers collect from the restaurant.')}
          {toggle('delivery_enabled', 'Delivery', 'You deliver to the customer.')}
        </div>
        {e.pickup_enabled && <p className="text-sm text-ember">{e.pickup_enabled.message}</p>}
      </Section>

      <Section title="Fees and timing" description="Used to price every order on the server.">
        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="font-medium">Delivery fee</span>
            <input inputMode="decimal" className={inputCls} {...register('delivery_fee')} />
            {e.delivery_fee && <span className="mt-1 block text-ember">{e.delivery_fee.message}</span>}
          </label>
          <label className="block text-sm">
            <span className="font-medium">Delivery minimum</span>
            <input inputMode="decimal" className={inputCls} {...register('minimum_order')} />
            {e.minimum_order && <span className="mt-1 block text-ember">{e.minimum_order.message}</span>}
          </label>
          <label className="block text-sm">
            <span className="font-medium">Sales tax (%)</span>
            <input inputMode="decimal" className={inputCls} {...register('tax_rate')} />
            {e.tax_rate && <span className="mt-1 block text-ember">{e.tax_rate.message}</span>}
          </label>
          <label className="block text-sm">
            <span className="font-medium">Pickup time (minutes)</span>
            <input type="number" className={inputCls} {...register('pickup_eta_minutes', { valueAsNumber: true })} />
            {e.pickup_eta_minutes && <span className="mt-1 block text-ember">{e.pickup_eta_minutes.message}</span>}
          </label>
          <label className="block text-sm">
            <span className="font-medium">Delivery time (minutes)</span>
            <input type="number" className={inputCls} {...register('delivery_eta_minutes', { valueAsNumber: true })} />
            {e.delivery_eta_minutes && <span className="mt-1 block text-ember">{e.delivery_eta_minutes.message}</span>}
          </label>
          <label className="block text-sm">
            <span className="font-medium">Currency</span>
            <input className={inputCls} maxLength={3} {...register('currency')} />
            {e.currency && <span className="mt-1 block text-ember">{e.currency.message}</span>}
          </label>
        </div>
      </Section>

      <Section title="Opening hours" description="Shown on the website. Overnight hours, like 6pm to 1am, are fine.">
        <div className="divide-y rounded-lg border">
          {hours.map((h, i) => (
            <div key={h.weekday} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="w-28 font-medium">{WEEKDAYS[h.weekday]}</span>
              <Controller
                control={control}
                name={`hours.${i}.is_closed`}
                render={({ field }) => (
                  <label className="flex items-center gap-2">
                    <Switch checked={!field.value} onCheckedChange={(v) => field.onChange(!v)} aria-label={`Open on ${WEEKDAYS[h.weekday]}`} />
                    <span className="w-14 text-muted-foreground">{field.value ? 'Closed' : 'Open'}</span>
                  </label>
                )}
              />
              <div className={cn('flex items-center gap-2', h.is_closed && 'invisible')}>
                <input type="time" aria-label={`${WEEKDAYS[h.weekday]} opens`} className="h-9 rounded-md border border-input bg-background px-2" {...register(`hours.${i}.opens_at`)} />
                <span className="text-muted-foreground">to</span>
                <input type="time" aria-label={`${WEEKDAYS[h.weekday]} closes`} className="h-9 rounded-md border border-input bg-background px-2" {...register(`hours.${i}.closes_at`)} />
              </div>
              {e.hours?.[i] && (
                <span className="text-ember">{e.hours[i]?.opens_at?.message ?? e.hours[i]?.closes_at?.message}</span>
              )}
            </div>
          ))}
        </div>
        <label className="block max-w-sm text-sm">
          <span className="font-medium">Time zone</span>
          <select className={inputCls} {...register('timezone')}>
            {zones.map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </label>
      </Section>

      <Section title="Restaurant profile" description="Appears across the website and footer.">
        <label className="block text-sm">
          <span className="font-medium">Name</span>
          <input className={inputCls} {...register('name')} />
          {e.name && <span className="mt-1 block text-ember">{e.name.message}</span>}
        </label>
        <label className="block text-sm">
          <span className="font-medium">Tagline</span>
          <input className={inputCls} {...register('tagline')} />
        </label>
        <label className="block text-sm">
          <span className="font-medium">About the restaurant</span>
          <textarea rows={4} className={cn(inputCls, 'h-auto py-2')} {...register('description')} />
        </label>
      </Section>

      <Section title="Address and contact">
        <label className="block text-sm">
          <span className="font-medium">Street</span>
          <input className={inputCls} {...register('street')} />
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium">City</span>
            <input className={inputCls} {...register('city')} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Postal code</span>
            <input className={inputCls} {...register('postal_code')} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Phone</span>
            <input className={inputCls} {...register('phone')} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Email</span>
            <input type="email" className={inputCls} {...register('email')} />
            {e.email && <span className="mt-1 block text-ember">{e.email.message}</span>}
          </label>
        </div>
      </Section>

      <div className="sticky bottom-0 -mx-6 -mb-6 flex items-center justify-end gap-3 rounded-b-xl border-t bg-card/95 px-6 py-4 backdrop-blur">
        {formState.isDirty && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
        <Button type="button" variant="outline" disabled={!formState.isDirty} onClick={() => reset()}>
          Discard
        </Button>
        <Button type="submit" disabled={!formState.isDirty || save.isPending}>
          {save.isPending ? 'Saving…' : 'Save settings'}
        </Button>
      </div>
    </form>
  )
}

export default function SettingsPage() {
  const r = useRestaurant()
  return (
    <>
      <PageHeader title="Restaurant" description="Business details, ordering rules and hours." />
      {r.isLoading && <Skeleton className="h-[60vh] rounded-xl" />}
      {r.isError && <ErrorState error={r.error} onRetry={() => r.refetch()} />}
      {r.data && <SettingsForm restaurant={r.data} />}
    </>
  )
}
