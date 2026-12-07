import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { toApiLines, type CartLine } from '@/features/cart/cart-store'
import { api } from './api'
import { setDefaultCurrency } from './money'
import type { CategoryWithItems, Fulfillment, MenuItem, PublicOrder, Quote, Restaurant, User } from './types'

export const keys = {
  restaurant: ['restaurant'] as const,
  menu: ['menu'] as const,
  item: (slug: string) => ['menu', 'item', slug] as const,
  me: ['me'] as const,
}

export function useRestaurant() {
  return useQuery({
    queryKey: keys.restaurant,
    queryFn: async () => {
      const r = await api<Restaurant>('/restaurant')
      setDefaultCurrency(r.currency)
      return r
    },
    staleTime: 60_000,
  })
}

export function useMenu() {
  return useQuery({
    queryKey: keys.menu,
    queryFn: () => api<{ categories: CategoryWithItems[] }>('/menu').then((d) => d.categories),
    staleTime: 30_000,
  })
}

export function useMenuItem(slug: string) {
  return useQuery({ queryKey: keys.item(slug), queryFn: () => api<MenuItem>(`/menu/items/${slug}`) })
}

export function useQuote(lines: CartLine[], fulfillment: Fulfillment) {
  const apiLines = toApiLines(lines)
  return useQuery({
    queryKey: ['quote', fulfillment, apiLines],
    queryFn: () => api<Quote>('/cart/quote', { method: 'POST', body: { fulfillment, lines: apiLines } }),
    enabled: lines.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  })
}

export function useTrackedOrder(token: string) {
  return useQuery({
    queryKey: ['track', token],
    queryFn: () => api<PublicOrder>(`/orders/track/${token}`),
    refetchInterval: (q) => {
      const s = q.state.data?.status
      return s === 'completed' || s === 'cancelled' ? false : 8_000
    },
    retry: (count, err) => (err as { status?: number }).status !== 404 && count < 3,
  })
}

export function useSession() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return await api<User>('/auth/me')
      } catch (e) {
        if ((e as { status?: number }).status === 401) return null
        throw e
      }
    },
    staleTime: 5 * 60_000,
  })
}
