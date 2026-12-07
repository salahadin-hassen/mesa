import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router'
import { X } from 'lucide-react'
import { QuantityStepper } from '@/components/mesa/quantity'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { formatMoney } from '@/lib/money'
import { useQuote, useRestaurant } from '@/lib/queries'
import { BagTotals, FulfillmentToggle } from './BagSummary'
import { cart, useCart } from './cart-store'

export function BagSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { lines, fulfillment } = useCart()
  const { data: restaurant } = useRestaurant()
  const quote = useQuote(lines, fulfillment)
  const navigate = useNavigate()
  const q = quote.data && quote.data.lines.length === lines.length ? quote.data : undefined
  const canOrder = restaurant?.can_order_now !== false
  const ready = !!q && q.ok && canOrder && !quote.isFetching

  // Checkout is split into its own chunk; fetch it while the guest reviews the bag.
  useEffect(() => {
    if (open) void import('@/features/site/CheckoutPage')
  }, [open])

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-md" aria-describedby={undefined}>
        <SheetHeader className="border-b px-6 py-5">
          <SheetTitle className="font-display text-2xl font-normal">Your bag</SheetTitle>
          <SheetDescription className="sr-only">Review items before checkout</SheetDescription>
        </SheetHeader>

        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <p className="font-display text-2xl">Nothing here yet</p>
            <p className="mt-2 text-muted-foreground">Pick something from the menu and it will wait for you here.</p>
            <Button asChild className="mt-6 rounded-full px-6">
              <Link to="/menu">Browse the menu</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5">
              <FulfillmentToggle
                value={fulfillment}
                onChange={cart.setFulfillment}
                pickupEnabled={restaurant?.pickup_enabled ?? true}
                deliveryEnabled={restaurant?.delivery_enabled ?? true}
              />
              <ul className="mt-6 divide-y">
                {lines.map((line, i) => {
                  const priced = q?.lines[i]
                  return (
                    <li key={line.id} className="flex gap-4 py-5 first:pt-0" data-testid="bag-line">
                      {line.imageUrl && (
                        <img src={line.imageUrl} alt="" className="size-16 shrink-0 rounded-sm object-cover" loading="lazy" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-3">
                          <p className="font-medium leading-snug">{line.name}</p>
                          <p className="tabular text-sm">
                            {priced && !priced.error
                              ? formatMoney(priced.line_total)
                              : formatMoney(line.unitPriceCents * line.quantity, undefined, { cents: true })}
                          </p>
                        </div>
                        {line.optionNames.length > 0 && (
                          <p className="mt-0.5 text-sm text-muted-foreground">{line.optionNames.join(', ')}</p>
                        )}
                        {line.instructions && <p className="mt-0.5 text-sm italic text-muted-foreground">“{line.instructions}”</p>}
                        {priced?.error && (
                          <p className="mt-2 text-sm font-medium text-ember" role="alert">
                            {priced.error}
                          </p>
                        )}
                        <div className="mt-3 flex items-center gap-4">
                          <QuantityStepper
                            size="sm"
                            value={line.quantity}
                            min={0}
                            onChange={(n) => cart.setQuantity(line.id, n)}
                            label={`Quantity of ${line.name}`}
                          />
                          {!priced?.error && (
                            <Link
                              to={`/menu/${line.slug}?edit=${line.id}`}
                              className="text-sm underline-offset-4 hover:underline"
                              onClick={() => onOpenChange(false)}
                            >
                              Edit
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => cart.remove(line.id)}
                            className="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                          >
                            <X className="size-3.5" aria-hidden /> Remove
                          </button>
                        </div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>

            <div className="space-y-4 border-t bg-card px-6 py-5">
              {quote.isError && <p className="text-sm text-ember">We couldn’t price your bag. Check your connection.</p>}
              {q && <BagTotals quote={q} fulfillment={fulfillment} />}
              {q?.blocking.map((b) => (
                <p key={b} className="text-sm text-ember">
                  {b}
                </p>
              ))}
              {!canOrder && <p className="text-sm text-ember">{restaurant?.closed_reason}</p>}
              <Button
                size="lg"
                className="h-12 w-full justify-between rounded-full px-6 text-base"
                disabled={!ready}
                onClick={() => {
                  onOpenChange(false)
                  navigate('/checkout')
                }}
              >
                <span>{q && !quote.isFetching ? 'Go to checkout' : 'Checking prices…'}</span>
                {q && <span className="tabular">{formatMoney(q.total)}</span>}
              </Button>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
