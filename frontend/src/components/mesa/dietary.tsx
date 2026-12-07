import { DIETARY_LABEL } from '@/lib/format'
import { cn } from '@/lib/utils'

export function DietaryTags({ tags, className }: { tags: string[]; className?: string }) {
  if (!tags.length) return null
  return (
    <p className={cn('text-xs text-muted-foreground', className)}>
      {tags.map((t) => DIETARY_LABEL[t] ?? t).join(', ')}
    </p>
  )
}
