import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { cart } from '@/features/cart/cart-store'
import { quoteFor, restaurant } from '@/test/fixtures'
import { jsonError, mockApi, renderRoute } from '@/test/utils'
import { CheckoutPage } from './CheckoutPage'

const quoteLine = {
  index: 0, menu_item_id: 1, name: 'Margherita', slug: 'margherita', quantity: 2, base_price: '16.00',
  unit_price: '28.00', line_total: '56.00', modifiers: [], instructions: null, image_url: null, error_code: null, error: null,
}

async function fillContact(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Full name'), 'Grace Hopper')
  await user.type(screen.getByLabelText('Email'), 'grace@example.com')
  await user.type(screen.getByLabelText('Phone'), '(718) 555-0101')
}

describe('checkout', () => {
  beforeEach(() => {
    cart.clear()
    cart.setFulfillment('pickup')
    cart.add({ menuItemId: 1, slug: 'margherita', name: 'Margherita', imageUrl: null, quantity: 2, optionIds: [101], optionNames: ['16-inch'], instructions: '', unitPriceCents: 2300 })
  })

  it('validates, submits once with an idempotency key, and opens tracking', async () => {
    const { calls } = mockApi({
      'GET /api/restaurant': restaurant,
      'POST /api/cart/quote': quoteFor('60.97', { lines: [quoteLine], subtotal: '56.00', tax: '4.97' }),
      'POST /api/orders': { reference: 'K7P2QX', tracking_token: 'tok_123', total: '60.97', status: 'new' },
    })
    const user = userEvent.setup()
    const { router } = renderRoute(<CheckoutPage />, { path: '/checkout', url: '/checkout', extra: [{ path: '/track/:token', element: <p>tracking page</p> }] })

    await screen.findByText('$60.97', { selector: '[data-testid="bag-total"]' })
    await user.click(screen.getByRole('button', { name: /place order/i }))
    expect(await screen.findByText('Enter your name')).toBeInTheDocument()
    expect(calls.filter((c) => c.path === '/api/orders')).toHaveLength(0)

    await fillContact(user)
    await user.click(screen.getByRole('button', { name: /place order/i }))
    await waitFor(() => expect(router.state.location.pathname).toBe('/track/tok_123'))

    const order = calls.find((c) => c.path === '/api/orders')!
    expect(order.headers['Idempotency-Key']).toMatch(/^[a-f0-9]{32}$/)
    expect(order.body).toMatchObject({
      customer: { full_name: 'Grace Hopper', email: 'grace@example.com' },
      fulfillment: 'pickup',
      address: null,
      expected_total: '60.97',
      lines: [{ menu_item_id: 1, quantity: 2, option_ids: [101] }],
    })
    expect(cart.get().lines).toHaveLength(0)
  })

  it('asks for an address when delivery is chosen', async () => {
    mockApi({ 'GET /api/restaurant': restaurant, 'POST /api/cart/quote': quoteFor('65.96', { lines: [quoteLine] }) })
    const user = userEvent.setup()
    renderRoute(<CheckoutPage />, { path: '/checkout', url: '/checkout' })
    await user.click(await screen.findByRole('radio', { name: 'Delivery' }))
    await fillContact(user)
    await user.click(screen.getByRole('button', { name: /place order/i }))
    expect(await screen.findByText('Enter a street address')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /cash on delivery/i })).toBeInTheDocument()
  })

  it('blocks checkout when the server flags an unavailable item', async () => {
    mockApi({
      'GET /api/restaurant': restaurant,
      'POST /api/cart/quote': quoteFor('0.00', {
        ok: false,
        lines: [{ ...quoteLine, error_code: 'item_unavailable', error: 'Margherita is sold out right now' }],
      }),
    })
    renderRoute(<CheckoutPage />, { path: '/checkout', url: '/checkout' })
    expect(await screen.findByText('Margherita is sold out right now')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /place order/i })).toBeDisabled()
  })

  it('surfaces a server price change instead of charging a different total', async () => {
    mockApi({
      'GET /api/restaurant': restaurant,
      'POST /api/cart/quote': quoteFor('60.97', { lines: [quoteLine] }),
      'POST /api/orders': jsonError(409, 'price_changed', 'Prices changed since you opened checkout. Review the new total.'),
    })
    const user = userEvent.setup()
    renderRoute(<CheckoutPage />, { path: '/checkout', url: '/checkout' })
    await screen.findByTestId('bag-total')
    await fillContact(user)
    await user.click(screen.getByRole('button', { name: /place order/i }))
    expect(await screen.findByText(/prices changed/i)).toBeInTheDocument()
    expect(cart.get().lines).toHaveLength(1)
  })

  it('shows an empty state with no items', async () => {
    cart.clear()
    mockApi({ 'GET /api/restaurant': restaurant })
    renderRoute(<CheckoutPage />, { path: '/checkout', url: '/checkout' })
    expect(await screen.findByText('Your bag is empty')).toBeInTheDocument()
  })
})
