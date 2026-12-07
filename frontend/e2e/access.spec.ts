import { expect, test } from '@playwright/test'
import { KITCHEN, login, submitLogin } from './helpers'

test('signed-out visitors are sent to sign in', async ({ page }) => {
  await page.goto('/admin/orders')
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Forders/)
  await page.goto('/kitchen')
  await expect(page).toHaveURL(/\/login/)
})

test('kitchen staff cannot open the admin dashboard or its API', async ({ page }) => {
  await login(page, KITCHEN)
  await expect(page).toHaveURL(/\/kitchen$/)
  await page.goto('/admin')
  await expect(page.getByRole('heading', { name: 'This area is for managers' })).toBeVisible()
  const status = await page.evaluate(async () => (await fetch('/api/admin/orders')).status)
  expect(status).toBe(403)
})

test('wrong passwords are rejected with a clear message', async ({ page }) => {
  await submitLogin(page, { email: 'admin@mesa.demo', password: 'not-the-password' })
  await expect(page.getByRole('alert')).toHaveText('Email or password is incorrect')
})

test('a guessed tracking link reveals nothing', async ({ page }) => {
  await page.goto('/track/not-a-real-token')
  await expect(page.getByRole('heading', { name: 'We can’t find that order' })).toBeVisible()
})
