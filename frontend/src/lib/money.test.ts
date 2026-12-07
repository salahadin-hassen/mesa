import { describe, expect, it } from 'vitest'
import { formatMenuPrice, formatMoney, toCents } from './money'

describe('money', () => {
  it('parses decimal strings into integer cents without float error', () => {
    expect(toCents('16.00')).toBe(1600)
    expect(toCents('0.1')).toBe(10)
    expect(toCents('4.99')).toBe(499)
    expect(toCents('1234.5')).toBe(123450)
    expect(toCents(7)).toBe(700)
    // 0.1 + 0.2 style errors never appear because we never sum floats.
    expect(toCents('0.10') + toCents('0.20')).toBe(30)
  })

  it('formats currency', () => {
    expect(formatMoney('60.97')).toBe('$60.97')
    expect(formatMoney(2850, undefined, { cents: true })).toBe('$28.50')
    expect(formatMoney('1800')).toBe('$1,800.00')
  })

  it('formats menu prices without trailing zeros', () => {
    expect(formatMenuPrice('16.00')).toBe('16')
    expect(formatMenuPrice('4.50')).toBe('4.50')
  })
})
