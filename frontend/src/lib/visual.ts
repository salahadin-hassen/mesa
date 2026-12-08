/**
 * Visual helpers for the guest site: cut-out dish images and per-category colours.
 *
 * Cut-outs are background-removed copies of the seed photographs, stored in
 * /public/images/cutouts under the same file name. Dishes without a clean cut-out
 * (or with a photo uploaded later in the admin) fall back to their photograph.
 */
const CUTOUTS = new Set([
  'seed-margherita',
  'seed-verde',
  'seed-smoked-chicken-pizza',
  'seed-pappardelle-ragu',
  'seed-prawn-spaghetti',
  'seed-penne-arrabbiata',
  'seed-pesto-farfalle',
  'seed-pork-chop',
  'seed-salmon',
  'seed-grain-bowl',
  'seed-green-bowl',
  'seed-tiramisu',
  'seed-lemon-tart',
  'seed-brownie',
  'seed-gelato',
  'seed-lemonade',
  'seed-iced-tea',
  'seed-flat-white',
  'seed-panzanella',
  'seed-tomato-soup',
  'seed-strawberry-soda',
])

export function cutoutFor(imageUrl: string | null | undefined): string | null {
  const name = imageUrl?.match(/\/media\/menu\/([\w-]+)\.webp$/)?.[1]
  return name && CUTOUTS.has(name) ? `/images/cutouts/${name}.webp` : null
}

export type Tone = { bg: string; fg: string; soft: string }

/** Each category takes a colour from its food; text colours meet WCAG AA on each. */
const TONES: Record<string, Tone> = {
  'small-plates': { bg: 'bg-tile', fg: 'text-crust', soft: 'bg-tile/25' },
  'wood-fired-pizza': { bg: 'bg-tomato', fg: 'text-flour', soft: 'bg-tomato/12' },
  pasta: { bg: 'bg-saffron', fg: 'text-crust', soft: 'bg-saffron/25' },
  'from-the-grill': { bg: 'bg-crust', fg: 'text-flour', soft: 'bg-crust/10' },
  'bowls-salads': { bg: 'bg-basil', fg: 'text-flour', soft: 'bg-basil/15' },
  desserts: { bg: 'bg-rose', fg: 'text-crust', soft: 'bg-rose/35' },
  drinks: { bg: 'bg-lemon', fg: 'text-crust', soft: 'bg-lemon/35' },
}
const CYCLE = Object.values(TONES)

export function toneFor(slug: string, index = 0): Tone {
  return TONES[slug] ?? CYCLE[index % CYCLE.length]
}
