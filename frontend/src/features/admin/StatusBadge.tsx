import { STATUS_LABEL } from '@/lib/format'
import type { OrderStatus } from '@/lib/types'
import { cn } from '@/lib/utils'

const STYLE: Record<OrderStatus, string> = {
  new: 'bg-[#fdf1d8] text-[#7a4f0d] ring-[#ecd39a]',
  preparing: 'bg-[#e4edf6] text-[#1f4a73] ring-[#bfd2e6]',
  ready: 'bg-sage text-forest ring-[#c3d1c0]',
  out_for_delivery: 'bg-[#ece6f5] text-[#4b3577] ring-[#d3c8e6]',
  completed: 'bg-muted text-stone ring-border',
  cancelled: 'bg-ember/8 text-ember ring-ember/25',
}

export function StatusBadge({ status, className }: { status: OrderStatus; className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset',
        STYLE[status],
        className,
      )}
    >
      {STATUS_LABEL[status]}
    </span>
  )
}
