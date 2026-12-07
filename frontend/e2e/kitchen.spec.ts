import { expect, test } from '@playwright/test'
import { ADMIN, KITCHEN, login, placeOrder } from './helpers'

test('kitchen receives, prepares and completes an order; customer and admin see every step', async ({ page, browser, request }) => {
  const order = await placeOrder(request, 'pappardelle-beef-ragu', 'Jean-Luc Picard')

  // Customer keeps the tracking page open in a separate browser context.
  const customer = await (await browser.newContext()).newPage()
  await customer.goto(`/track/${order.tracking_token}`)
  await expect(customer.getByTestId('step-new')).toHaveAttribute('data-state', 'current')

  await login(page, KITCHEN)
  await expect(page).toHaveURL(/\/kitchen$/)
  const ticket = page.getByTestId('ticket').filter({ hasText: order.reference })
  await expect(page.getByTestId('column-new').getByTestId('ticket').filter({ hasText: order.reference })).toBeVisible()
  await expect(ticket.getByText('Pappardelle, beef ragù')).toBeVisible()

  await ticket.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByTestId('column-preparing').getByTestId('ticket').filter({ hasText: order.reference })).toBeVisible()
  await expect(customer.getByRole('heading', { name: 'Your food is being cooked.' })).toBeVisible({ timeout: 15_000 })

  await ticket.getByRole('button', { name: 'Ready' }).click()
  await expect(page.getByTestId('column-ready').getByTestId('ticket').filter({ hasText: order.reference })).toBeVisible()
  await expect(customer.getByRole('heading', { name: 'Ready. Come and collect it.' })).toBeVisible({ timeout: 15_000 })

  await ticket.getByRole('button', { name: 'Picked up' }).click()
  await expect(page.getByTestId('ticket').filter({ hasText: order.reference })).toHaveCount(0)
  await expect(customer.getByRole('heading', { name: 'Collected. Enjoy your meal.' })).toBeVisible({ timeout: 15_000 })
  await expect(customer.getByTestId('step-completed')).toHaveAttribute('data-state', 'done')

  // Admin sees the kitchen's work, attributed to the kitchen account.
  const adminPage = await (await browser.newContext()).newPage()
  await login(adminPage, ADMIN)
  await adminPage.goto(`/admin/orders?q=${order.reference}`)
  await adminPage.getByTestId('order-row').click()
  await expect(adminPage.getByText(/Ready by Theo Marchetti/)).toBeVisible()
  await expect(adminPage.getByText(/Completed by Theo Marchetti/)).toBeVisible()
})

test('a new order appears on the kitchen board without reloading', async ({ page, request }) => {
  await login(page, KITCHEN)
  await expect(page.getByTestId('column-new')).toBeVisible()
  const order = await placeOrder(request, 'margherita', 'Kathryn Janeway')
  await expect(page.getByTestId('column-new').getByTestId('ticket').filter({ hasText: order.reference })).toBeVisible({ timeout: 12_000 })
})
