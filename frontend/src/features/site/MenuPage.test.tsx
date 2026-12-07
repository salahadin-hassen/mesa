import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { pizza, restaurant } from '@/test/fixtures'
import { jsonError, mockApi, renderRoute } from '@/test/utils'
import { MenuPage } from './MenuPage'

const menu = {
  categories: [
    { id: 1, name: 'Pizza', slug: 'pizza', description: '', position: 0, is_active: true, items: [pizza] },
    {
      id: 2, name: 'Desserts', slug: 'desserts', description: '', position: 1, is_active: true,
      items: [{ ...pizza, id: 2, category_id: 2, name: 'Lemon tart', slug: 'lemon-tart', is_available: false, is_featured: false, modifier_groups: [] }],
    },
  ],
}

describe('menu page', () => {
  it('lists dishes, marks sold-out ones, filters by category and search', async () => {
    mockApi({ 'GET /api/menu': menu, 'GET /api/restaurant': restaurant })
    const user = userEvent.setup()
    renderRoute(<MenuPage />, { path: '/menu', url: '/menu' })
    expect(await screen.findAllByTestId('dish-row')).toHaveLength(2)
    expect(screen.getByText('Sold out today')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Desserts' }))
    expect(screen.getAllByTestId('dish-row')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Everything' }))

    await user.type(screen.getByRole('searchbox'), 'zzz')
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument()
  })

  it('shows an error state with retry', async () => {
    mockApi({ 'GET /api/menu': jsonError(500, 'error', 'Server unavailable'), 'GET /api/restaurant': restaurant })
    renderRoute(<MenuPage />, { path: '/menu', url: '/menu' })
    expect(await screen.findByText('The menu didn’t load')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('shows a loading skeleton first, then an empty state for an empty menu', async () => {
    mockApi({ 'GET /api/menu': { categories: [] }, 'GET /api/restaurant': restaurant })
    renderRoute(<MenuPage />, { path: '/menu', url: '/menu' })
    expect(screen.getByLabelText('Loading')).toBeInTheDocument()
    expect(await screen.findByText('The menu is being written')).toBeInTheDocument()
  })
})
