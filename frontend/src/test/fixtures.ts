import type { MenuItem, Quote, Restaurant } from '@/lib/types'

export const restaurant: Restaurant = {
  name: 'MESA',
  tagline: 'Wood-fired cooking for the whole table.',
  description: 'A neighbourhood kitchen.',
  street: '118 Calder Street',
  city: 'Brooklyn, NY',
  postal_code: '11211',
  phone: '(718) 555-0148',
  email: 'hello@mesa.example',
  timezone: 'America/New_York',
  currency: 'USD',
  accepting_orders: true,
  enforce_opening_hours: false,
  pickup_enabled: true,
  delivery_enabled: true,
  delivery_fee: '4.99',
  minimum_order: '20.00',
  tax_rate: '8.875',
  pickup_eta_minutes: 20,
  delivery_eta_minutes: 45,
  hours: Array.from({ length: 7 }, (_, d) => ({ weekday: d, is_closed: d === 0, opens_at: d ? '17:00:00' : null, closes_at: d ? '22:00:00' : null })),
  is_open_now: true,
  can_order_now: true,
  closed_reason: null,
}

export const pizza: MenuItem = {
  id: 1,
  category_id: 1,
  name: 'Margherita',
  slug: 'margherita',
  description: 'Tomato, fior di latte, basil.',
  base_price: '16.00',
  image_url: null,
  image_credit: '',
  dietary_tags: ['vegetarian'],
  is_available: true,
  is_featured: true,
  position: 0,
  modifier_groups: [
    {
      id: 10,
      name: 'Size',
      min_select: 1,
      max_select: 1,
      options: [
        { id: 100, name: '12-inch', price_delta: '0.00', is_default: false, is_available: true },
        { id: 101, name: '16-inch', price_delta: '7.00', is_default: false, is_available: true },
      ],
    },
    {
      id: 11,
      name: 'Extras',
      min_select: 0,
      max_select: 2,
      options: [
        { id: 110, name: 'Burrata', price_delta: '5.00', is_default: false, is_available: true },
        { id: 111, name: 'Chilli', price_delta: '1.50', is_default: false, is_available: true },
        { id: 112, name: 'Truffle', price_delta: '9.00', is_default: false, is_available: false },
      ],
    },
  ],
}

export function quoteFor(total: string, overrides: Partial<Quote> = {}): Quote {
  return {
    lines: [],
    subtotal: total,
    delivery_fee: '0.00',
    tax: '0.00',
    tax_rate: '8.875',
    total,
    blocking: [],
    ok: true,
    ...overrides,
  }
}
