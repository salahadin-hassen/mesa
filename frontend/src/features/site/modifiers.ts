import type { ModifierGroup } from '@/lib/types'

export function groupRule(g: ModifierGroup): string {
  if (g.min_select === 1 && g.max_select === 1) return 'Choose one'
  if (g.min_select === 0 && g.max_select === 1) return 'Optional'
  if (g.min_select === 0) return `Optional, up to ${g.max_select}`
  if (g.min_select === g.max_select) return `Choose ${g.min_select}`
  return `Choose ${g.min_select} to ${g.max_select}`
}

export function groupError(g: ModifierGroup, chosen: number[]): string | null {
  if (chosen.length < g.min_select) return g.min_select === 1 ? `Choose ${g.name.toLowerCase()}` : `Choose at least ${g.min_select}`
  if (chosen.length > g.max_select) return `Choose up to ${g.max_select}`
  return null
}
