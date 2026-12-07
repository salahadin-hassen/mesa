/** Money arrives from the API as decimal strings. Client-side math uses integer cents. */
export function toCents(value: string | number): number {
  const [whole, frac = ''] = String(value).split('.')
  const sign = whole.startsWith('-') ? -1 : 1
  return sign * (Math.abs(parseInt(whole || '0', 10)) * 100 + parseInt((frac + '00').slice(0, 2), 10))
}

const formatters = new Map<string, Intl.NumberFormat>()

export function formatMoney(value: string | number, currency = 'USD', { cents = false } = {}): string {
  const amount = cents ? Number(value) / 100 : toCents(value) / 100
  const key = currency
  if (!formatters.has(key)) {
    formatters.set(key, new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }))
  }
  return formatters.get(key)!.format(amount)
}

/** Menu prices read better without trailing zeros: 16 rather than $16.00. */
export function formatMenuPrice(value: string | number, { cents = false } = {}): string {
  const c = cents ? Number(value) : toCents(value)
  return c % 100 === 0 ? String(c / 100) : (c / 100).toFixed(2)
}
