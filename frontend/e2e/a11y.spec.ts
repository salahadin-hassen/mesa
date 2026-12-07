import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { ADMIN, KITCHEN, login, placeOrder } from './helpers'

async function audit(page: Page, path: string) {
  await page.goto(path)
  await page.waitForLoadState('load')
  // Let entrance animations finish so contrast is measured on final colours.
  await page.waitForTimeout(1500)
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  const summary = violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)
  expect(summary, `${path} has accessibility violations`).toEqual([])
}

test('public pages pass automated WCAG 2.1 AA checks', async ({ page, request }) => {
  const order = await placeOrder(request, 'margherita', 'Grace Hopper')
  for (const path of ['/', '/menu', '/menu/margherita', '/checkout', '/login', `/track/${order.tracking_token}`]) {
    await audit(page, path)
  }
})

test('staff pages pass automated WCAG 2.1 AA checks', async ({ page, browser, request }) => {
  await placeOrder(request, 'margherita', 'Alan Turing')
  await login(page, ADMIN)
  for (const path of ['/admin', '/admin/orders', '/admin/menu', '/admin/menu/items/new', '/admin/settings']) {
    await audit(page, path)
  }
  const kitchen = await (await browser.newContext()).newPage()
  await login(kitchen, KITCHEN)
  await audit(kitchen, '/kitchen')
})
