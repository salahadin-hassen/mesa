import { Minus, Plus } from 'lucide-react'
import { cn } from '@/lib/utils'

export function QuantityStepper({
  value,
  onChange,
  min = 1,
  max = 50,
  size = 'md',
  label = 'Quantity',
}: {
  value: number
  onChange: (n: number) => void
  min?: number
  max?: number
  size?: 'sm' | 'md'
  label?: string
}) {
  const btn = cn(
    'grid place-items-center rounded-full text-foreground transition-colors hover:bg-foreground/8 disabled:opacity-30 disabled:hover:bg-transparent',
    size === 'sm' ? 'size-7' : 'size-10',
  )
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('inline-flex items-center rounded-full border border-input', size === 'sm' ? 'gap-1 p-0.5' : 'gap-2 p-1')}
    >
      <button type="button" className={btn} onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Decrease">
        <Minus className={size === 'sm' ? 'size-3.5' : 'size-4'} />
      </button>
      <span className={cn('tabular min-w-[2ch] text-center font-medium', size === 'sm' && 'text-sm')} aria-live="polite">
        {value}
      </span>
      <button type="button" className={btn} onClick={() => onChange(value + 1)} disabled={value >= max} aria-label="Increase">
        <Plus className={size === 'sm' ? 'size-3.5' : 'size-4'} />
      </button>
    </div>
  )
}
