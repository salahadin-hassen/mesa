import { expect, test } from '@playwright/test'
import { ADMIN } from './helpers'

test('customer browses, customises, checks out and gets a tracking link', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'MESA', level: 1 })).toBeVisible()
  await page.getByRole('link', { name: 'Start an order' }).click()

  await expect(page).toHaveURL(/\/menu$/)
  await page.getByRole('button', { name: 'Wood-fired pizza' }).click()
  await page.getByTestId('dish-row').filter({ hasText: 'Margherita' }).click()

  await expect(page.getByRole('heading', { name: 'Margherita', level: 1 })).toBeVisible()
  const total = page.getByTestId('item-total')
  await expect(total).toHaveText('$16.00')
  await page.getByText('16-inch, to share').click()
  await page.getByText('Burrata').click()
  await page.getByRole('button', { name: 'Increase' }).click()
  await expect(total).toHaveText('$56.00')
  await page.getByLabel('Notes for the kitchen').fill('Extra crispy')
  await page.getByRole('button', { name: /add to bag/i }).click()

  // The bag prices the cart on the server.
  await page.getByRole('button', { name: /open bag, 2 items/i }).click()
  const bag = page.getByRole('dialog', { name: 'Your bag' })
  await expect(bag.getByTestId('bag-line')).toHaveCount(1)
  await expect(bag.getByTestId('bag-total')).toHaveText('$60.97') // 56.00 + 8.875% tax
  await bag.getByRole('button', { name: /go to checkout/i }).click()

  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible()
  await page.getByLabel('Full name').fill('Grace Hopper')
  await page.getByLabel('Email').fill('grace.e2e@example.com')
  await page.getByLabel('Phone').fill('(718) 555-0101')
  await page.getByText('Cash on pickup').click()

  // Double-click the button: the idempotency key must still yield exactly one order.
  await page.getByRole('button', { name: /place order/i }).dblclick()
  await expect(page).toHaveURL(/\/track\/[\w-]+$/)
  await expect(page.getByText(/^Order #/)).toBeVisible()
  await expect(page.getByRole('heading', { name: /Thanks, Grace/ })).toBeVisible()
  await expect(page.getByTestId('step-new')).toHaveAttribute('data-state', 'current')

  // The bag is empty after ordering and persists across reloads otherwise.
  await expect(page.getByRole('button', { name: /open bag, 0 items/i })).toBeVisible()

  const admin = await request.post('/api/auth/login', { data: ADMIN })
  expect(admin.ok()).toBeTruthy()
  const orders = await (await request.get('/api/admin/orders', { params: { q: 'grace.e2e@example.com' } })).json()
  expect(orders.total).toBe(1)
  expect(orders.items[0].total).toBe('60.97')
})

test('the bag survives a reload and flags sold-out dishes', async ({ page }) => {
  await page.goto('/menu/tiramisu')
  await page.getByRole('button', { name: /add to bag/i }).click()
  await page.reload()
  await expect(page.getByRole('button', { name: /open bag, 1 item/i })).toBeVisible()
  await page.goto('/menu/lemon-meringue-tart')
  await expect(page.getByText('Sold out today')).toBeVisible()
  await expect(page.getByRole('button', { name: /add to bag/i })).toHaveCount(0)
})

test('delivery checkout requires an address and enforces the minimum', async ({ page }) => {
  await page.goto('/menu/flat-white')
  await page.getByRole('button', { name: /add to bag/i }).click()
  await page.goto('/checkout')
  await page.getByRole('radio', { name: 'Delivery' }).click()
  await expect(page.getByText(/Delivery orders start at 20.00/).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /place order/i })).toBeDisabled()
})
