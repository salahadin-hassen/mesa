import { expect, test } from '@playwright/test'
import { ADMIN, login } from './helpers'

const viewports = [
  { name: 'phone', width: 390, height: 844 },
  { name: 'tablet', width: 820, height: 1180 },
  { name: 'desktop', width: 1440, height: 900 },
]

for (const vp of viewports) {
  test(`${vp.name}: public pages fit the screen without sideways scrolling`, async ({ page }) => {
    await page.setViewportSize(vp)
    for (const path of ['/', '/menu', '/menu/margherita', '/checkout', '/login']) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
      expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(0)
    }
  })
}

test('phone: the add-to-bag bar stays in reach on a long product page', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/menu/margherita')
  const add = page.getByRole('button', { name: /add to bag/i })
  await expect(add).toBeInViewport()
  await page.mouse.wheel(0, 2000)
  await expect(add).toBeInViewport()
})

test('tablet: kitchen board shows all three columns; phone uses tabs', async ({ page }) => {
  await login(page, { email: 'kitchen@mesa.demo', password: 'mesa-kitchen-demo' })
  await page.setViewportSize({ width: 1024, height: 768 })
  for (const c of ['new', 'preparing', 'ready']) await expect(page.getByTestId(`column-${c}`)).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.getByTestId('column-preparing')).toBeHidden()
  await page.getByRole('tab', { name: /Preparing/ }).click()
  await expect(page.getByTestId('column-preparing')).toBeVisible()
})

test('phone: admin navigation collapses into a menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page, ADMIN)
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('link', { name: /^Orders/ }).click()
  await expect(page.getByRole('heading', { name: 'Orders' })).toBeVisible()
})
