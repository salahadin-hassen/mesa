import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ArrowLeft, Check } from 'lucide-react'
import { toast } from 'sonner'
import { DietaryTags } from '@/components/mesa/dietary'
import { QuantityStepper } from '@/components/mesa/quantity'
import { ErrorState } from '@/components/mesa/states'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useBag } from '@/features/cart/bag-context'
import { cart, useCart, type CartLine } from '@/features/cart/cart-store'
import { formatMenuPrice, formatMoney, toCents } from '@/lib/money'
import { useMenu, useMenuItem, useRestaurant } from '@/lib/queries'
import { cutoutFor, toneFor } from '@/lib/visual'
import { Plate } from '@/components/mesa/plate'
import type { MenuItem, ModifierGroup } from '@/lib/types'
import { groupError, groupRule } from './modifiers'
import { cn } from '@/lib/utils'

type Selection = Record<number, number[]>

/** A small copy of the dish photo arcs from the add button into the bag. */
function flyToBag(from: Element | null, src: string | null, cutout = false) {
  const to = document.querySelector('[data-bag-button]')
  if (!from || !to || !src || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const size = 96
  const ghost = document.createElement('img')
  ghost.src = src
  ghost.alt = ''
  Object.assign(ghost.style, {
    position: 'fixed',
    left: `${a.left + a.width / 2 - size / 2}px`,
    top: `${a.top + a.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
    objectFit: cutout ? 'contain' : 'cover',
    borderRadius: cutout ? '0' : '9999px',
    zIndex: '60',
    pointerEvents: 'none',
    filter: 'drop-shadow(0 12px 14px rgb(60 10 0 / 0.35))',
  })
  document.body.appendChild(ghost)
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const anim = ghost.animate(
    [
      { transform: 'translate(0, 0) scale(0.6)', opacity: 0 },
      { transform: `translate(${dx * 0.35}px, ${dy * 0.35 - 90}px) scale(1)`, opacity: 1, offset: 0.35 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.25)`, opacity: 0.9 },
    ],
    { duration: 850, easing: 'cubic-bezier(0.5, 0, 0.2, 1)' },
  )
  anim.onfinish = () => ghost.remove()
}

function initialSelection(item: MenuItem, editing?: CartLine): Selection {
  const sel: Selection = {}
  for (const g of item.modifier_groups) {
    const ids = new Set(g.options.map((o) => o.id))
    sel[g.id] = editing
      ? editing.optionIds.filter((id) => ids.has(id))
      : g.options.filter((o) => o.is_default && o.is_available).map((o) => o.id)
  }
  return sel
}

function GroupFieldset({
  group,
  chosen,
  onChange,
  showError,
}: {
  group: ModifierGroup
  chosen: number[]
  onChange: (ids: number[]) => void
  showError: boolean
}) {
  const single = group.max_select === 1
  const error = groupError(group, chosen)
  const full = chosen.length >= group.max_select
  return (
    <fieldset className="border-t border-line py-6" aria-describedby={`g-${group.id}-rule`}>
      <legend className="sr-only">{group.name}</legend>
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-display text-xl" aria-hidden>
          {group.name}
        </h3>
        <span
          id={`g-${group.id}-rule`}
          className={cn('text-sm', showError && error ? 'font-medium text-ember' : 'text-muted-foreground')}
        >
          {showError && error ? error : groupRule(group)}
        </span>
      </div>
      <div className="mt-3 grid gap-2">
        {group.options.map((o) => {
          const checked = chosen.includes(o.id)
          const disabled = !o.is_available || (!single && !checked && full)
          return (
            <label
              key={o.id}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-md border px-4 py-2.5 transition-colors',
                checked ? 'border-tallow/70 bg-tallow/[0.06]' : 'border-tallow/12 hover:border-tallow/35',
                disabled && 'cursor-not-allowed opacity-50 hover:border-tallow/12',
              )}
            >
              <input
                type={single ? 'radio' : 'checkbox'}
                name={`group-${group.id}`}
                className="peer sr-only"
                checked={checked}
                disabled={disabled}
                onChange={() => {
                  if (single) onChange([o.id])
                  else onChange(checked ? chosen.filter((id) => id !== o.id) : [...chosen, o.id])
                }}
                onClick={() => {
                  // Radios can't normally be unchecked; allow it for optional single-choice groups.
                  if (single && checked && group.min_select === 0) onChange([])
                }}
              />
              <span
                aria-hidden
                className={cn(
                  'grid size-5 shrink-0 place-items-center border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring',
                  single ? 'rounded-full' : 'rounded-[4px]',
                  checked ? 'border-forest bg-forest text-linen' : 'border-input bg-paper',
                )}
              >
                {checked && (single ? <span className="size-2 rounded-full bg-linen" /> : <Check className="size-3.5" />)}
              </span>
              <span className="flex-1">{o.name}</span>
              <span className="tabular text-sm text-muted-foreground">
                {!o.is_available ? 'Unavailable' : toCents(o.price_delta) > 0 ? `+${formatMoney(o.price_delta)}` : ''}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}

function ItemDetail({ item, editing }: { item: MenuItem; editing?: CartLine }) {
  const navigate = useNavigate()
  const bag = useBag()
  const { data: restaurant } = useRestaurant()
  const { data: menu } = useMenu()
  const categoryIndex = menu?.findIndex((c) => c.id === item.category_id) ?? -1
  const category = categoryIndex >= 0 ? menu![categoryIndex] : undefined
  const tone = toneFor(category?.slug ?? '', Math.max(0, categoryIndex))
  const [selection, setSelection] = useState<Selection>(() => initialSelection(item, editing))
  const [quantity, setQuantity] = useState(editing?.quantity ?? 1)
  const [instructions, setInstructions] = useState(editing?.instructions ?? '')
  const [attempted, setAttempted] = useState(false)

  const options = useMemo(() => new Map(item.modifier_groups.flatMap((g) => g.options.map((o) => [o.id, o] as const))), [item])
  const chosenIds = item.modifier_groups.flatMap((g) => selection[g.id] ?? [])
  const unitCents = toCents(item.base_price) + chosenIds.reduce((s, id) => s + toCents(options.get(id)?.price_delta ?? '0'), 0)
  const errors = item.modifier_groups.map((g) => groupError(g, selection[g.id] ?? [])).filter(Boolean)
  const canOrder = restaurant?.can_order_now !== false

  const submit = (button: Element | null) => {
    setAttempted(true)
    if (errors.length) {
      document.querySelector('[data-group-error="true"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    const line = {
      menuItemId: item.id,
      slug: item.slug,
      name: item.name,
      imageUrl: item.image_url,
      quantity,
      optionIds: chosenIds,
      optionNames: chosenIds.map((id) => options.get(id)!.name),
      instructions: instructions.trim(),
      unitPriceCents: unitCents,
    }
    if (editing) {
      cart.replace(editing.id, line)
      toast.success('Bag updated')
      navigate(-1)
      bag.open()
    } else {
      flyToBag(button, cutoutFor(item.image_url) ?? item.image_url, !!cutoutFor(item.image_url))
      cart.add(line)
      toast.success(`${quantity} × ${item.name} added`, { action: { label: 'View bag', onClick: bag.open } })
    }
  }

  return (
    <div className="grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      {/* The dish on its category's colour, like a plate set down on a painted table. */}
      <div
        className={cn(
          'relative flex aspect-[5/4] items-center justify-center overflow-hidden sm:aspect-[16/10] lg:sticky lg:top-16 lg:aspect-auto lg:h-[calc(100svh-4rem)]',
          tone.bg,
          tone.fg,
        )}
      >
        <span
          aria-hidden
          className="display pointer-events-none absolute inset-x-0 bottom-[-0.12em] select-none text-center text-[clamp(6rem,18vw,16rem)] leading-none opacity-15"
        >
          {category?.name}
        </span>
        {item.image_url && (
          <span className="bob relative block w-[min(60%,34rem)] [animation-duration:7s] lg:w-[min(78%,34rem)]">
            <Plate
              imageUrl={item.image_url}
              alt={item.name}
              loading="eager"
              muted={!item.is_available}
              className="land max-h-[70svh] w-full -rotate-6"
            />
          </span>
        )}
        {item.image_credit && <p className="absolute bottom-3 left-4 text-xs font-medium">{item.image_credit}</p>}
      </div>

      <div className="px-5 pb-32 pt-8 md:px-10 lg:px-14 lg:pb-16 lg:pt-12">
        <Link to="/menu" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-ink">
          <ArrowLeft className="size-4" /> Menu
        </Link>
        <div className="mt-6 flex items-start justify-between gap-6">
          <h1 className="display text-[clamp(3.5rem,7vw,6.5rem)]">{item.name}</h1>
          <p className="tabular mt-2 shrink-0 rounded-full bg-crust px-4 py-1.5 text-2xl font-semibold text-flour">{formatMenuPrice(item.base_price)}</p>
        </div>
        <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">{item.description}</p>
        <DietaryTags tags={item.dietary_tags} className="mt-3 text-sm" />

        {!item.is_available ? (
          <div className="mt-10 rounded-md border border-ember/30 bg-ember/5 p-5">
            <p className="font-medium text-ember">Sold out today</p>
            <p className="mt-1 text-muted-foreground">The kitchen has run out. Have a look at the rest of the menu.</p>
            <Button asChild variant="outline" className="mt-4 rounded-full">
              <Link to="/menu">Back to the menu</Link>
            </Button>
          </div>
        ) : (
          <form
            className="mt-8"
            onSubmit={(e) => {
              e.preventDefault()
              submit((e.nativeEvent as SubmitEvent).submitter ?? null)
            }}
          >
            {item.modifier_groups.map((g) => (
              <div key={g.id} data-group-error={attempted && !!groupError(g, selection[g.id] ?? [])}>
                <GroupFieldset
                  group={g}
                  chosen={selection[g.id] ?? []}
                  showError={attempted}
                  onChange={(ids) => setSelection((s) => ({ ...s, [g.id]: ids }))}
                />
              </div>
            ))}

            <div className="border-t border-line py-6">
              <label htmlFor="instructions" className="font-display text-xl">
                Notes for the kitchen
              </label>
              <textarea
                id="instructions"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value.slice(0, 300))}
                rows={2}
                placeholder="Allergies or small changes, e.g. no onions"
                className="mt-3 w-full resize-none rounded-md border border-input bg-paper px-4 py-3 outline-none placeholder:text-muted-foreground focus-visible:border-ring"
              />
              <p className="mt-1 text-right text-xs text-muted-foreground tabular">{instructions.length}/300</p>
            </div>

            {/* Sticky on mobile so the action is always in reach. */}
            <div className="fixed inset-x-0 bottom-0 z-30 flex items-center gap-4 border-t border-line bg-linen/95 px-5 py-3 backdrop-blur-md lg:static lg:mt-2 lg:border-0 lg:bg-transparent lg:p-0">
              <QuantityStepper value={quantity} onChange={setQuantity} />
              <Button
                type="submit"
                size="lg"
                className="h-12 flex-1 justify-between rounded-full px-6 text-base"
                disabled={!canOrder}
              >
                <span>{editing ? 'Update bag' : 'Add to bag'}</span>
                <span className="tabular" data-testid="item-total">
                  {formatMoney(unitCents * quantity, undefined, { cents: true })}
                </span>
              </Button>
            </div>
            {!canOrder && <p className="mt-3 text-sm text-ember">{restaurant?.closed_reason}</p>}
          </form>
        )}
      </div>
    </div>
  )
}

export function ItemPage() {
  const { slug = '' } = useParams()
  const [params] = useSearchParams()
  const { lines } = useCart()
  const { data, isLoading, isError, error, refetch } = useMenuItem(slug)
  const editing = lines.find((l) => l.id === params.get('edit'))

  if (isLoading)
    return (
      <div className="grid lg:grid-cols-2">
        <Skeleton className="aspect-[4/3] rounded-none lg:h-[calc(100svh-4rem)]" />
        <div className="space-y-4 p-10">
          <Skeleton className="h-12 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      </div>
    )
  if (isError)
    return (
      <ErrorState
        title={(error as { status?: number }).status === 404 ? 'That dish isn’t on the menu' : 'This dish didn’t load'}
        error={(error as { status?: number }).status === 404 ? new Error('It may have been taken off the menu.') : error}
        onRetry={(error as { status?: number }).status === 404 ? undefined : () => refetch()}
      />
    )
  // Key on the edited line so switching between edits resets the form.
  return data ? <ItemDetail key={editing?.id ?? 'new'} item={data} editing={editing} /> : null
}
