import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { cart } from '@/features/cart/cart-store'
import { pizza, restaurant } from '@/test/fixtures'
import { jsonError, mockApi, renderRoute } from '@/test/utils'
import { ItemPage } from './ItemPage'

describe('product page', () => {
  beforeEach(() => cart.clear())

  it('updates the price as options and quantity change, and adds the configured dish', async () => {
    mockApi({ 'GET /api/menu/items/margherita': pizza, 'GET /api/restaurant': restaurant })
    const user = userEvent.setup()
    renderRoute(<ItemPage />, { path: '/menu/:slug', url: '/menu/margherita' })

    const total = await screen.findByTestId('item-total')
    expect(total).toHaveTextContent('$16.00')

    // Required size not chosen: submitting shows the rule instead of adding.
    await user.click(screen.getByRole('button', { name: /add to bag/i }))
    expect(await screen.findByText('Choose size')).toBeInTheDocument()
    expect(cart.get().lines).toHaveLength(0)

    await user.click(screen.getByRole('radio', { name: /16-inch/ }))
    await user.click(screen.getByRole('checkbox', { name: /burrata/i }))
    expect(total).toHaveTextContent('$28.00')
    await user.click(screen.getByRole('button', { name: 'Increase' }))
    expect(total).toHaveTextContent('$56.00')

    // Unavailable options can't be picked; max 2 extras disables the rest.
    expect(screen.getByRole('checkbox', { name: /truffle/i })).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: /chilli/i }))
    expect(total).toHaveTextContent('$59.00')

    await user.type(screen.getByLabelText(/notes for the kitchen/i), 'well done')
    await user.click(screen.getByRole('button', { name: /add to bag/i }))
    const [line] = cart.get().lines
    expect(line).toMatchObject({ menuItemId: 1, quantity: 2, optionIds: [101, 110, 111], instructions: 'well done' })
  })

  it('shows sold-out dishes without an add button', async () => {
    mockApi({ 'GET /api/menu/items/margherita': { ...pizza, is_available: false }, 'GET /api/restaurant': restaurant })
    renderRoute(<ItemPage />, { path: '/menu/:slug', url: '/menu/margherita' })
    expect(await screen.findByText('Sold out today')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /add to bag/i })).not.toBeInTheDocument()
  })

  it('shows a not-found state for a removed dish', async () => {
    mockApi({ 'GET /api/menu/items/gone': jsonError(404, 'not_found', 'Menu item not found'), 'GET /api/restaurant': restaurant })
    renderRoute(<ItemPage />, { path: '/menu/:slug', url: '/menu/gone' })
    expect(await screen.findByText(/isn’t on the menu/)).toBeInTheDocument()
  })

  it('edits an existing bag line in place', async () => {
    cart.add({ menuItemId: 1, slug: 'margherita', name: 'Margherita', imageUrl: null, quantity: 1, optionIds: [100], optionNames: ['12-inch'], instructions: '', unitPriceCents: 1600 })
    const id = cart.get().lines[0].id
    mockApi({ 'GET /api/menu/items/margherita': pizza, 'GET /api/restaurant': restaurant })
    const user = userEvent.setup()
    renderRoute(<ItemPage />, { path: '/menu/:slug', url: `/menu/margherita?edit=${id}` })
    expect(await screen.findByRole('radio', { name: /12-inch/ })).toBeChecked()
    await user.click(screen.getByRole('radio', { name: /16-inch/ }))
    await user.click(screen.getByRole('button', { name: /update bag/i }))
    await waitFor(() => expect(cart.get().lines[0].optionIds).toEqual([101]))
    expect(cart.get().lines).toHaveLength(1)
  })
})
