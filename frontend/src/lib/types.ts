export type Money = string // decimal string from the API, e.g. "16.00"

export type Option = { id: number; name: string; price_delta: Money; is_default: boolean; is_available: boolean }
export type ModifierGroup = { id: number; name: string; min_select: number; max_select: number; options: Option[] }
export type DietaryTag = 'vegetarian' | 'vegan' | 'gluten-free' | 'spicy' | 'contains-nuts' | 'dairy-free'

export type MenuItem = {
  id: number
  category_id: number
  name: string
  slug: string
  description: string
  base_price: Money
  image_url: string | null
  image_credit: string
  dietary_tags: DietaryTag[]
  is_available: boolean
  is_featured: boolean
  position: number
  modifier_groups: ModifierGroup[]
}

export type Category = { id: number; name: string; slug: string; description: string; position: number; is_active: boolean }
export type CategoryWithItems = Category & { items: MenuItem[] }
export type AdminCategory = Category & { item_count: number }

export type Hours = { weekday: number; is_closed: boolean; opens_at: string | null; closes_at: string | null }

export type Restaurant = {
  name: string
  tagline: string
  description: string
  street: string
  city: string
  postal_code: string
  phone: string
  email: string
  timezone: string
  currency: string
  accepting_orders: boolean
  enforce_opening_hours: boolean
  pickup_enabled: boolean
  delivery_enabled: boolean
  delivery_fee: Money
  minimum_order: Money
  tax_rate: Money
  pickup_eta_minutes: number
  delivery_eta_minutes: number
  hours: Hours[]
  is_open_now: boolean
  can_order_now: boolean
  closed_reason: string | null
}

export type Fulfillment = 'pickup' | 'delivery'
export type PaymentMethod = 'cash' | 'simulated_card'
export type PaymentStatus = 'unpaid' | 'paid' | 'voided'
export type OrderStatus = 'new' | 'preparing' | 'ready' | 'out_for_delivery' | 'completed' | 'cancelled'

export type CartLineIn = { menu_item_id: number; quantity: number; option_ids: number[]; instructions?: string | null }

export type OrderModifier = { group_name: string; option_name: string; price_delta: Money }

export type QuoteLine = {
  index: number
  menu_item_id: number
  name: string
  slug: string
  quantity: number
  base_price: Money
  unit_price: Money
  line_total: Money
  modifiers: OrderModifier[]
  instructions: string | null
  image_url: string | null
  error_code: string | null
  error: string | null
}

export type Quote = {
  lines: QuoteLine[]
  subtotal: Money
  delivery_fee: Money
  tax: Money
  tax_rate: Money
  total: Money
  blocking: string[]
  ok: boolean
}

export type OrderItem = {
  id: number
  menu_item_id: number | null
  item_name: string
  unit_price: Money
  quantity: number
  line_total: Money
  instructions: string | null
  modifiers: OrderModifier[]
}

export type StatusEvent = { to_status: OrderStatus; from_status: OrderStatus | null; note: string | null; created_at: string }

export type PublicOrder = {
  reference: string
  status: OrderStatus
  fulfillment: Fulfillment
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  customer_name: string
  delivery_street: string | null
  delivery_unit: string | null
  delivery_city: string | null
  delivery_postal_code: string | null
  instructions: string | null
  subtotal: Money
  delivery_fee: Money
  tax: Money
  total: Money
  created_at: string
  estimated_ready_at: string | null
  cancel_reason: string | null
  items: OrderItem[]
  history: StatusEvent[]
}

export type OrderCreated = { reference: string; tracking_token: string; total: Money; status: OrderStatus }

export type User = { id: number; email: string; full_name: string; role: 'admin' | 'kitchen' }

export type AdminOrderRow = {
  id: number
  reference: string
  status: OrderStatus
  fulfillment: Fulfillment
  payment_method: PaymentMethod
  payment_status: PaymentStatus
  customer_name: string
  customer_phone: string
  total: Money
  item_count: number
  created_at: string
}

export type AdminOrderPage = { items: AdminOrderRow[]; total: number; page: number; page_size: number }

export type AdminOrder = Omit<PublicOrder, 'history'> & {
  id: number
  customer_email: string
  customer_phone: string
  delivery_notes: string | null
  tax_rate: Money
  updated_at: string
  tracking_path: string
  history: (StatusEvent & { changed_by_name: string | null })[]
  customer: {
    id: number
    full_name: string
    email: string
    phone: string
    order_count: number
    lifetime_value: Money
    first_order_at: string | null
    recent_orders: AdminOrderRow[]
  }
}

export type KitchenOrder = PublicOrder & { id: number }
export type KitchenBoard = { server_time: string; orders: KitchenOrder[] }

export type PeriodTotals = {
  orders: number
  revenue: Money
  average_order_value: Money
  completed: number
  cancelled: number
  pickup: number
  delivery: number
}

export type Overview = {
  days: number
  timezone: string
  currency: string
  period: PeriodTotals
  previous_period: PeriodTotals
  today_orders: number
  today_revenue: Money
  pending_orders: number
  lifetime_orders: number
  series: { date: string; orders: number; revenue: Money }[]
  popular_items: { name: string; quantity: number; revenue: Money }[]
  recent_orders: AdminOrderRow[]
}
