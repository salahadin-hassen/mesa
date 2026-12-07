import { useState } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'
import { EmptyState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import { BagTotals, FulfillmentToggle } from '@/features/cart/BagSummary'
import { cart, toApiLines, useCart } from '@/features/cart/cart-store'
import { api, ApiError, newIdempotencyKey } from '@/lib/api'
import { formatMoney } from '@/lib/money'
import { useQuote, useRestaurant } from '@/lib/queries'
import type { OrderCreated } from '@/lib/types'
import { cn } from '@/lib/utils'

export const checkoutSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your name').max(120),
    email: z.email('Enter a valid email address'),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()\-.]{7,20}$/, 'Enter a valid phone number')
      .refine((v) => (v.match(/\d/g) ?? []).length >= 7, 'Enter a valid phone number'),
    fulfillment: z.enum(['pickup', 'delivery']),
    street: z.string().trim().max(160),
    unit: z.string().trim().max(40),
    city: z.string().trim().max(80),
    postalCode: z.string().trim().max(20),
    addressNotes: z.string().trim().max(300),
    instructions: z.string().trim().max(500),
    paymentMethod: z.enum(['cash', 'simulated_card']),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment !== 'delivery') return
    if (v.street.length < 3) ctx.addIssue({ code: 'custom', path: ['street'], message: 'Enter a street address' })
    if (v.city.length < 2) ctx.addIssue({ code: 'custom', path: ['city'], message: 'Enter a city' })
    if (v.postalCode.length < 3) ctx.addIssue({ code: 'custom', path: ['postalCode'], message: 'Enter a postal code' })
  })

export type CheckoutValues = z.infer<typeof checkoutSchema>

const SERVER_FIELD: Record<string, keyof CheckoutValues> = {
  'customer.full_name': 'fullName',
  'customer.email': 'email',
  'customer.phone': 'phone',
  'address.street': 'street',
  'address.city': 'city',
  'address.postal_code': 'postalCode',
  instructions: 'instructions',
}

function Field({
  label,
  error,
  children,
  hint,
  className,
}: {
  label: string
  error?: string
  hint?: string
  children: React.ReactNode
  className?: string
}) {
  return (
    <div className={className}>
      <label className="block">
        <span className="text-sm font-medium">{label}</span>
        <div className="mt-1.5">{children}</div>
      </label>
      {error ? (
        <p className="mt-1.5 text-sm text-ember" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p>
      )}
    </div>
  )
}

const inputCls = (invalid?: boolean) =>
  cn(
    'h-12 w-full rounded-md border bg-paper px-4 outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring',
    invalid ? 'border-ember' : 'border-input',
  )

export function CheckoutPage() {
  const { lines, fulfillment } = useCart()
  const { data: restaurant } = useRestaurant()
  const quote = useQuote(lines, fulfillment)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  // One key per checkout attempt: retries and double-clicks resolve to the same order.
  const [idempotencyKey] = useState(newIdempotencyKey)

  const form = useForm<CheckoutValues>({
    resolver: zodResolver(checkoutSchema),
    defaultValues: {
      fullName: '',
      email: '',
      phone: '',
      fulfillment,
      street: '',
      unit: '',
      city: restaurant?.city ?? '',
      postalCode: '',
      addressNotes: '',
      instructions: '',
      paymentMethod: 'simulated_card',
    },
  })
  const { register, handleSubmit, formState, setValue, setError, control } = form
  const errors = formState.errors
  const payment = useWatch({ control, name: 'paymentMethod' })

  const q = quote.data && quote.data.lines.length === lines.length ? quote.data : undefined

  const place = useMutation({
    mutationFn: (v: CheckoutValues) =>
      api<OrderCreated>('/orders', {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: {
          customer: { full_name: v.fullName, email: v.email, phone: v.phone },
          fulfillment: v.fulfillment,
          address:
            v.fulfillment === 'delivery'
              ? {
                  street: v.street,
                  unit: v.unit || null,
                  city: v.city,
                  postal_code: v.postalCode,
                  notes: v.addressNotes || null,
                }
              : null,
          instructions: v.instructions || null,
          payment_method: v.paymentMethod,
          lines: toApiLines(lines),
          expected_total: q?.total,
        },
      }),
    onSuccess: (order) => {
      cart.clear()
      queryClient.removeQueries({ queryKey: ['quote'] })
      navigate(`/track/${order.tracking_token}`, { replace: true, state: { placed: true } })
    },
    onError: (err) => {
      if (!(err instanceof ApiError)) return toast.error('Something went wrong. Try again.')
      if (err.code === 'validation_error' && Array.isArray(err.details)) {
        for (const d of err.details as { field: string; message: string }[]) {
          const key = SERVER_FIELD[d.field]
          if (key) setError(key, { message: d.message })
        }
      }
      if (['price_changed', 'cart_invalid', 'checkout_blocked'].includes(err.code)) {
        queryClient.invalidateQueries({ queryKey: ['quote'] })
        queryClient.invalidateQueries({ queryKey: ['menu'] })
      }
      toast.error(err.message)
    },
  })

  if (lines.length === 0) {
    return (
      <EmptyState
        className="py-32"
        title="Your bag is empty"
        action={
          <Button asChild className="rounded-full px-6">
            <Link to="/menu">Browse the menu</Link>
          </Button>
        }
      >
        Add a few dishes, then come back to check out.
      </EmptyState>
    )
  }

  const blocked = !q || !q.ok || quote.isFetching || restaurant?.can_order_now === false
  const cashLabel = fulfillment === 'delivery' ? 'Cash on delivery' : 'Cash on pickup'

  return (
    <div className="mx-auto max-w-[1200px] px-5 pb-24 pt-12 md:px-10 md:pt-16">
      <h1 className="font-display text-display-lg">Checkout</h1>
      <p className="mt-3 text-muted-foreground">No account needed. We’ll send you a link to follow your order.</p>

      <form
        noValidate
        onSubmit={handleSubmit((v) => place.mutate(v))}
        className="mt-12 grid gap-14 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
      >
        <div className="space-y-12">
          <section aria-labelledby="contact-h">
            <h2 id="contact-h" className="font-display text-2xl">
              Your details
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Field label="Full name" error={errors.fullName?.message} className="sm:col-span-2">
                <input autoComplete="name" className={inputCls(!!errors.fullName)} {...register('fullName')} />
              </Field>
              <Field label="Email" error={errors.email?.message} hint="For your order confirmation">
                <input type="email" autoComplete="email" className={inputCls(!!errors.email)} {...register('email')} />
              </Field>
              <Field label="Phone" error={errors.phone?.message} hint="In case the kitchen needs to reach you">
                <input type="tel" autoComplete="tel" className={inputCls(!!errors.phone)} {...register('phone')} />
              </Field>
            </div>
          </section>

          <section aria-labelledby="fulfil-h">
            <h2 id="fulfil-h" className="font-display text-2xl">
              Pickup or delivery
            </h2>
            <div className="mt-5 max-w-sm">
              <FulfillmentToggle
                value={fulfillment}
                onChange={(v) => {
                  cart.setFulfillment(v)
                  setValue('fulfillment', v)
                }}
                pickupEnabled={restaurant?.pickup_enabled ?? true}
                deliveryEnabled={restaurant?.delivery_enabled ?? true}
              />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {fulfillment === 'pickup'
                ? `Ready in about ${restaurant?.pickup_eta_minutes ?? 20} minutes at ${restaurant?.street ?? 'the restaurant'}.`
                : `Arrives in about ${restaurant?.delivery_eta_minutes ?? 45} minutes.`}
            </p>
            {fulfillment === 'delivery' && (
              <div className="mt-6 grid gap-5 sm:grid-cols-6">
                <Field label="Street address" error={errors.street?.message} className="sm:col-span-4">
                  <input autoComplete="address-line1" className={inputCls(!!errors.street)} {...register('street')} />
                </Field>
                <Field label="Apt, suite" className="sm:col-span-2">
                  <input autoComplete="address-line2" className={inputCls()} {...register('unit')} />
                </Field>
                <Field label="City" error={errors.city?.message} className="sm:col-span-4">
                  <input autoComplete="address-level2" className={inputCls(!!errors.city)} {...register('city')} />
                </Field>
                <Field label="Postal code" error={errors.postalCode?.message} className="sm:col-span-2">
                  <input autoComplete="postal-code" className={inputCls(!!errors.postalCode)} {...register('postalCode')} />
                </Field>
                <Field label="Directions for the driver" className="sm:col-span-6">
                  <input placeholder="Buzzer, gate code, floor" className={inputCls()} {...register('addressNotes')} />
                </Field>
              </div>
            )}
          </section>

          <section aria-labelledby="notes-h">
            <h2 id="notes-h" className="font-display text-2xl">
              Order notes
            </h2>
            <Field label="Anything else we should know?" error={errors.instructions?.message} className="mt-5">
              <textarea
                rows={3}
                placeholder="Allergies, cutlery, a birthday candle"
                className={cn(inputCls(!!errors.instructions), 'h-auto py-3')}
                {...register('instructions')}
              />
            </Field>
          </section>

          <section aria-labelledby="pay-h">
            <h2 id="pay-h" className="font-display text-2xl">
              Payment
            </h2>
            <div className="mt-5 grid gap-3" role="radiogroup" aria-labelledby="pay-h">
              {(
                [
                  {
                    v: 'simulated_card',
                    title: 'Simulated card payment',
                    body: 'Demo only. No card details are asked for or stored; the order is marked as paid.',
                  },
                  {
                    v: 'cash',
                    title: cashLabel,
                    body: fulfillment === 'delivery' ? 'Pay the driver when your food arrives.' : 'Pay at the counter when you collect.',
                  },
                ] as const
              ).map((o) => (
                <label
                  key={o.v}
                  className={cn(
                    'flex cursor-pointer gap-4 rounded-md border p-4 transition-colors',
                    payment === o.v ? 'border-forest bg-sage/60' : 'border-line hover:border-ink/40',
                  )}
                >
                  <input type="radio" value={o.v} className="mt-1 size-4 accent-forest" {...register('paymentMethod')} />
                  <span>
                    <span className="block font-medium">{o.title}</span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">{o.body}</span>
                  </span>
                </label>
              ))}
            </div>
          </section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start" aria-labelledby="summary-h">
          <div className="rounded-lg border border-line bg-paper p-6">
            <h2 id="summary-h" className="font-display text-2xl">
              Your order
            </h2>
            <ul className="mt-5 divide-y divide-line">
              {lines.map((line, i) => {
                const priced = q?.lines[i]
                return (
                  <li key={line.id} className="flex gap-3 py-3 text-sm">
                    <span className="tabular w-6 shrink-0 text-muted-foreground">{line.quantity}×</span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{line.name}</p>
                      {line.optionNames.length > 0 && <p className="text-muted-foreground">{line.optionNames.join(', ')}</p>}
                      {priced?.error && <p className="mt-1 font-medium text-ember">{priced.error}</p>}
                    </div>
                    <span className="tabular">{priced && !priced.error ? formatMoney(priced.line_total) : ''}</span>
                  </li>
                )
              })}
            </ul>
            <div className="mt-4 border-t border-line pt-4">
              {q ? <BagTotals quote={q} fulfillment={fulfillment} /> : <p className="text-sm text-muted-foreground">Checking prices…</p>}
            </div>
            {q?.blocking.map((b) => (
              <p key={b} className="mt-3 text-sm text-ember">
                {b}
              </p>
            ))}
            {restaurant?.can_order_now === false && <p className="mt-3 text-sm text-ember">{restaurant.closed_reason}</p>}
            <Button
              type="submit"
              size="lg"
              className="mt-6 h-12 w-full justify-between rounded-full px-6 text-base"
              disabled={blocked || place.isPending}
            >
              <span>{place.isPending ? 'Placing order…' : 'Place order'}</span>
              {q && <span className="tabular">{formatMoney(q.total)}</span>}
            </Button>
            <p className="mt-3 text-center text-xs text-muted-foreground">
              Prices are confirmed by the restaurant when you place the order.
            </p>
          </div>
        </aside>
      </form>
    </div>
  )
}
