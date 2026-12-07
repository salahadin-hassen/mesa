import { expect, type APIRequestContext, type Page } from '@playwright/test'

export const ADMIN = { email: 'admin@mesa.demo', password: 'mesa-admin-demo' }
export const KITCHEN = { email: 'kitchen@mesa.demo', password: 'mesa-kitchen-demo' }

export async function submitLogin(page: Page, who: typeof ADMIN) {
  await page.goto('/login')
  await page.getByLabel('Email').fill(who.email)
  await page.getByLabel('Password').fill(who.password)
  await page.getByRole('button', { name: 'Sign in' }).click()
}

export async function login(page: Page, who: typeof ADMIN) {
  await submitLogin(page, who)
  // Wait for the session cookie and redirect before the caller navigates on.
  await expect(page).not.toHaveURL(/\/login/)
}

type MenuItem = { id: number; slug: string; is_available: boolean; modifier_groups: { min_select: number; options: { id: number; is_default: boolean }[] }[] }

/** Place a real order through the public API, the same way the website does. */
export async function placeOrder(request: APIRequestContext, slug = 'margherita', name = 'Ada Lovelace') {
  const item: MenuItem = await (await request.get(`/api/menu/items/${slug}`)).json()
  const option_ids = item.modifier_groups.filter((g) => g.min_select > 0).map((g) => (g.options.find((o) => o.is_default) ?? g.options[0]).id)
  const lines = [{ menu_item_id: item.id, quantity: 1, option_ids }]
  const quote = await (await request.post('/api/cart/quote', { data: { fulfillment: 'pickup', lines } })).json()
  const res = await request.post('/api/orders', {
    headers: { 'Idempotency-Key': crypto.randomUUID().replaceAll('-', '') },
    data: {
      customer: { full_name: name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, phone: '(718) 555-0123' },
      fulfillment: 'pickup',
      payment_method: 'cash',
      lines,
      expected_total: quote.total,
    },
  })
  expect(res.status()).toBe(201)
  return (await res.json()) as { reference: string; tracking_token: string; total: string }
}
