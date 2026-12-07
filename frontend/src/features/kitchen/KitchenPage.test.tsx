import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { KitchenOrder } from '@/lib/types'
import { restaurant } from '@/test/fixtures'
import { mockApi, renderRoute } from '@/test/utils'
import KitchenPage from './KitchenPage'

const ticket = (id: number, status: KitchenOrder['status'], fulfillment: KitchenOrder['fulfillment'] = 'pickup'): KitchenOrder => ({
  id, reference: `REF${id}`, status, fulfillment, payment_method: 'cash', payment_status: 'unpaid', customer_name: 'Ada Lovelace',
  delivery_street: null, delivery_unit: null, delivery_city: null, delivery_postal_code: null, instructions: 'Nut allergy',
  subtotal: '16.00', delivery_fee: '0.00', tax: '1.42', total: '17.42', created_at: new Date().toISOString(),
  estimated_ready_at: null, cancel_reason: null, history: [],
  items: [{ id: id * 10, menu_item_id: 1, item_name: 'Margherita', unit_price: '16.00', quantity: 2, line_total: '32.00', instructions: 'No basil',
    modifiers: [{ group_name: 'Size', option_name: '16-inch', price_delta: '7.00' }] }],
})

describe('kitchen board', () => {
  it('sorts tickets into columns and advances with the expected status', async () => {
    const { calls } = mockApi({
      'GET /api/kitchen/orders': { server_time: new Date().toISOString(), orders: [ticket(1, 'new'), ticket(2, 'preparing'), ticket(3, 'ready', 'delivery')] },
      'GET /api/restaurant': restaurant,
      'GET /api/auth/me': { id: 2, email: 'k@x', full_name: 'Kit', role: 'kitchen' },
      'POST /api/kitchen/orders/1/status': { ...ticket(1, 'preparing') },
    })
    const user = userEvent.setup()
    renderRoute(<KitchenPage />, { path: '/kitchen', url: '/kitchen' })

    const newCol = await screen.findByTestId('column-new')
    const t1 = within(newCol).getByRole('article', { name: 'Order REF1' })
    expect(within(t1).getByText('16-inch')).toBeInTheDocument()
    expect(within(t1).getByText('No basil')).toBeInTheDocument()
    expect(within(t1).getByText('Nut allergy')).toBeInTheDocument()
    expect(within(screen.getByTestId('column-ready')).getByRole('button', { name: 'Hand to driver' })).toBeInTheDocument()

    await user.click(within(t1).getByRole('button', { name: 'Start' }))
    await waitFor(() => expect(calls.some((c) => c.path === '/api/kitchen/orders/1/status')).toBe(true))
    const post = calls.find((c) => c.path === '/api/kitchen/orders/1/status')!
    expect(post.body).toEqual({ to_status: 'preparing', expected_status: 'new' })
    expect(post.headers['X-MESA-Client']).toBe('web')
  })
})
