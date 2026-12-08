import { cutoutFor } from '@/lib/visual'
import { cn } from '@/lib/utils'

/**
 * A dish as an object on the page: its cut-out when there is one, otherwise the
 * photograph cropped round like a plate seen from above. Both cast a soft shadow.
 */
export function Plate({
  imageUrl,
  alt = '',
  className,
  loading = 'lazy',
  muted,
}: {
  imageUrl: string | null | undefined
  alt?: string
  className?: string
  loading?: 'lazy' | 'eager'
  muted?: boolean
}) {
  if (!imageUrl) return null
  const cut = cutoutFor(imageUrl)
  return (
    <img
      src={cut ?? imageUrl}
      alt={alt}
      loading={loading}
      draggable={false}
      className={cn(
        'plate-shadow select-none',
        cut ? 'object-contain' : 'aspect-square rounded-full object-cover',
        muted && 'opacity-50 grayscale',
        className,
      )}
    />
  )
}
