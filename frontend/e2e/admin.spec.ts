import { expect, test } from '@playwright/test'
import { ADMIN, login, placeOrder } from './helpers'

test('admin signs in, sees live analytics, creates a dish and toggles availability', async ({ page, request }) => {
  await login(page, ADMIN)
  await expect(page).toHaveURL(/\/admin$/)
  await expect(page.getByRole('heading', { name: /Rosa/ })).toBeVisible()
  // Analytics come from the database: a new order moves the count by exactly one.
  const stat = page.getByTestId('stat-Orders')
  await expect(stat).toHaveText(/^\d+$/)
  const before = Number(await stat.textContent())
  await placeOrder(request, 'margherita', 'Dana Scully')
  await page.reload()
  await expect(stat).toHaveText(String(before + 1))
  await expect(page.getByText('Most ordered dishes')).toBeVisible()
  await expect(page.getByText('Margherita').first()).toBeVisible()

  // Create a dish with a required choice.
  await page.getByRole('link', { name: 'Menu', exact: true }).click()
  await page.getByRole('link', { name: 'New dish' }).click()
  await page.getByLabel('Name').fill('Clam pizza')
  await page.getByRole('combobox', { name: 'Category', exact: true }).selectOption({ label: 'Wood-fired pizza' })
  await page.getByLabel('Price (USD)').fill('24')
  await page.getByLabel('Description').fill('Littleneck clams, garlic, pecorino and parsley.')
  await page.getByRole('button', { name: 'Add group' }).click()
  const group = page.getByTestId('modifier-group')
  await group.getByLabel('Group name').fill('Size')
  await group.getByLabel('Min').fill('1')
  await group.getByLabel('Option name').fill('12-inch')
  await group.getByRole('button', { name: 'Add option' }).click()
  await group.getByLabel('Option name').nth(1).fill('16-inch')
  await group.getByLabel('Extra cost').nth(1).fill('8')
  await page.getByRole('button', { name: 'Add to menu' }).click()
  await expect(page.getByText('Clam pizza added to the menu')).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/menu\/items\/\d+$/)

  // It is live on the website with its options.
  const item = await (await request.get('/api/menu/items/clam-pizza')).json()
  expect(item.base_price).toBe('24.00')
  expect(item.modifier_groups[0].options.map((o: { name: string }) => o.name)).toEqual(['12-inch', '16-inch'])

  // Mark it sold out from the menu table.
  await page.getByRole('link', { name: 'Menu', exact: true }).first().click()
  await page.getByPlaceholder('Search dishes').fill('clam')
  await page.getByRole('switch', { name: 'Clam pizza available' }).click()
  await expect(page.getByText('Clam pizza is marked sold out')).toBeVisible()
  const after = await (await request.get('/api/menu/items/clam-pizza')).json()
  expect(after.is_available).toBe(false)
})

test('admin finds, processes and cancels orders', async ({ page, request }) => {
  const a = await placeOrder(request, 'verde', 'Fox Mulder')
  const b = await placeOrder(request, 'tiramisu', 'Walter Skinner')
  await login(page, ADMIN)
  await page.getByRole('link', { name: /^Orders/ }).click()
  await page.getByPlaceholder('Order number, name, email or phone').fill(a.reference)
  await expect(page.getByTestId('order-row')).toHaveCount(1)
  await page.getByTestId('order-row').click()

  await expect(page.getByRole('heading', { name: `#${a.reference}` })).toBeVisible()
  await expect(page.getByText('Fox Mulder')).toBeVisible()
  await page.getByRole('button', { name: 'Start preparing' }).click()
  await expect(page.getByText(/Preparing by Rosa Delgado/)).toBeVisible()
  await page.getByRole('button', { name: 'Mark ready' }).click()
  await page.getByRole('button', { name: 'Mark picked up' }).click()
  await expect(page.getByText('Completed').first()).toBeVisible()
  await expect(page.getByText('cash on pickup, paid', { exact: false })).toBeVisible()

  // Cancel another order with a reason; the customer sees it.
  await page.goto('/admin/orders?status=new')
  await page.getByTestId('order-row').filter({ hasText: b.reference }).click()
  await page.getByRole('button', { name: 'Cancel order' }).click()
  await page.getByRole('button', { name: 'Item ran out' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel order' }).click()
  await expect(page.getByText(/Cancelled\./)).toBeVisible()
  await page.goto(`/track/${b.tracking_token}`)
  await expect(page.getByRole('heading', { name: 'This order was cancelled.' })).toBeVisible()
  await expect(page.getByText('Item ran out')).toBeVisible()
})

test('restaurant settings save and pause ordering on the website', async ({ page }) => {
  await login(page, ADMIN)
  await page.goto('/admin/settings')
  const accepting = page.getByRole('switch', { name: 'Accepting online orders' })
  try {
    await expect(accepting).toHaveAttribute('aria-checked', 'true')
    await accepting.click()
    await page.getByRole('button', { name: 'Save settings' }).click()
    await expect(page.getByText('Restaurant settings saved')).toBeVisible()
    await page.goto('/menu/margherita')
    await expect(page.getByText('We’re not taking online orders right now.')).toBeVisible()
    await expect(page.getByRole('button', { name: /add to bag/i })).toBeDisabled()
  } finally {
    // Always reopen ordering so a failure here cannot cascade into later tests.
    await page.goto('/admin/settings')
    if ((await accepting.getAttribute('aria-checked')) !== 'true') {
      await accepting.click()
      await page.getByRole('button', { name: 'Save settings' }).click()
      await expect(page.getByText('Restaurant settings saved')).toBeVisible()
    }
  }
})
