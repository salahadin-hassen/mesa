import { useSyncExternalStore } from 'react'
import type { CartLineIn, Fulfillment } from '@/lib/types'

export type CartLine = {
  id: string
  menuItemId: number
  slug: string
  name: string
  imageUrl: string | null
  quantity: number
  optionIds: number[]
  optionNames: string[]
  instructions: string
  /** Client-side estimate for instant feedback only. The server quote is authoritative. */
  unitPriceCents: number
}

export type CartState = { lines: CartLine[]; fulfillment: Fulfillment }

const KEY = 'mesa.bag.v1'
const MAX_QTY = 50
const EMPTY: CartState = { lines: [], fulfillment: 'pickup' }

function read(): CartState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return EMPTY
    const parsed = JSON.parse(raw) as CartState
    if (!Array.isArray(parsed.lines)) return EMPTY
    return { lines: parsed.lines, fulfillment: parsed.fulfillment === 'delivery' ? 'delivery' : 'pickup' }
  } catch {
    return EMPTY
  }
}

let state: CartState = typeof localStorage === 'undefined' ? EMPTY : read()
const listeners = new Set<() => void>()

function commit(next: CartState) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* storage full or disabled: cart still works for this tab */
  }
  listeners.forEach((l) => l())
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      state = read()
      listeners.forEach((l) => l())
    }
  })
}

const sameConfig = (a: Omit<CartLine, 'id' | 'quantity'>, b: CartLine) =>
  a.menuItemId === b.menuItemId &&
  a.instructions.trim() === b.instructions.trim() &&
  [...a.optionIds].sort().join() === [...b.optionIds].sort().join()

export const cart = {
  get: () => state,
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => listeners.delete(listener)
  },
  add(line: Omit<CartLine, 'id'>) {
    const existing = state.lines.find((l) => sameConfig(line, l))
    if (existing) {
      commit({
        ...state,
        lines: state.lines.map((l) =>
          l.id === existing.id ? { ...l, quantity: Math.min(MAX_QTY, l.quantity + line.quantity) } : l,
        ),
      })
    } else {
      commit({ ...state, lines: [...state.lines, { ...line, id: crypto.randomUUID() }] })
    }
  },
  replace(id: string, line: Omit<CartLine, 'id'>) {
    commit({ ...state, lines: state.lines.map((l) => (l.id === id ? { ...line, id } : l)) })
  },
  setQuantity(id: string, quantity: number) {
    if (quantity <= 0) return cart.remove(id)
    commit({
      ...state,
      lines: state.lines.map((l) => (l.id === id ? { ...l, quantity: Math.min(MAX_QTY, quantity) } : l)),
    })
  },
  remove(id: string) {
    commit({ ...state, lines: state.lines.filter((l) => l.id !== id) })
  },
  setFulfillment(fulfillment: Fulfillment) {
    commit({ ...state, fulfillment })
  },
  clear() {
    commit({ ...state, lines: [] })
  },
}

export function useCart() {
  return useSyncExternalStore(cart.subscribe, cart.get, cart.get)
}

export function toApiLines(lines: CartLine[]): CartLineIn[] {
  return lines.map((l) => ({
    menu_item_id: l.menuItemId,
    quantity: l.quantity,
    option_ids: l.optionIds,
    instructions: l.instructions.trim() || null,
  }))
}

export const cartCount = (s: CartState) => s.lines.reduce((n, l) => n + l.quantity, 0)
