import { formatMoney } from '@/lib/money'
import type { Quote } from '@/lib/types'

export function BagTotals({ quote, fulfillment }: { quote: Quote; fulfillment: 'pickup' | 'delivery' }) {
  const row = 'flex justify-between gap-4'
  return (
    <dl className="space-y-1.5 text-sm">
      <div className={row}>
        <dt className="text-muted-foreground">Subtotal</dt>
        <dd className="tabular">{formatMoney(quote.subtotal)}</dd>
      </div>
      {fulfillment === 'delivery' && (
        <div className={row}>
          <dt className="text-muted-foreground">Delivery</dt>
          <dd className="tabular">{formatMoney(quote.delivery_fee)}</dd>
        </div>
      )}
      <div className={row}>
        <dt className="text-muted-foreground">Tax ({Number(quote.tax_rate)}%)</dt>
        <dd className="tabular">{formatMoney(quote.tax)}</dd>
      </div>
      <div className={`${row} border-t pt-3 text-base font-semibold`}>
        <dt>Total</dt>
        <dd className="tabular" data-testid="bag-total">
          {formatMoney(quote.total)}
        </dd>
      </div>
    </dl>
  )
}

export function FulfillmentToggle({
  value,
  onChange,
  pickupEnabled = true,
  deliveryEnabled = true,
}: {
  value: 'pickup' | 'delivery'
  onChange: (v: 'pickup' | 'delivery') => void
  pickupEnabled?: boolean
  deliveryEnabled?: boolean
}) {
  const opts = [
    { v: 'pickup' as const, label: 'Pickup', enabled: pickupEnabled },
    { v: 'delivery' as const, label: 'Delivery', enabled: deliveryEnabled },
  ]
  return (
    <div role="radiogroup" aria-label="Pickup or delivery" className="grid grid-cols-2 rounded-full bg-muted p-1 text-sm">
      {opts.map((o) => (
        <button
          key={o.v}
          type="button"
          role="radio"
          aria-checked={value === o.v}
          disabled={!o.enabled}
          onClick={() => onChange(o.v)}
          className={
            'h-9 rounded-full font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ' +
            (value === o.v ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground')
          }
        >
          {o.label}
          {!o.enabled && <span className="sr-only"> (unavailable)</span>}
        </button>
      ))}
    </div>
  )
}
