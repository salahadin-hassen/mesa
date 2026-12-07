import { describe, expect, it } from 'vitest'
import { ticketAction } from '@/features/kitchen/ticketAction'
import { nextActions } from '@/features/admin/orderActions'
import { pizza } from '@/test/fixtures'
import { checkoutSchema } from './checkout-schema'
import { groupError, groupRule } from './modifiers'
import { stepsFor } from './track-steps'

const valid = {
  fullName: 'Grace Hopper',
  email: 'grace@example.com',
  phone: '(718) 555-0101',
  fulfillment: 'pickup' as const,
  street: '',
  unit: '',
  city: '',
  postalCode: '',
  addressNotes: '',
  instructions: '',
  paymentMethod: 'cash' as const,
}

describe('modifier rules', () => {
  const [size, extras] = pizza.modifier_groups
  it('describes and validates groups', () => {
    expect(groupRule(size)).toBe('Choose one')
    expect(groupRule(extras)).toBe('Optional, up to 2')
    expect(groupError(size, [])).toBe('Choose size')
    expect(groupError(size, [100])).toBeNull()
    expect(groupError(extras, [110, 111, 112])).toBe('Choose up to 2')
  })
})

describe('checkout schema', () => {
  it('accepts a pickup order without an address', () => {
    expect(checkoutSchema.safeParse(valid).success).toBe(true)
  })
  it('requires an address for delivery', () => {
    const r = checkoutSchema.safeParse({ ...valid, fulfillment: 'delivery' })
    expect(r.success).toBe(false)
    expect(r.error?.issues.map((i) => i.path[0])).toEqual(['street', 'city', 'postalCode'])
  })
  it('rejects bad contact details', () => {
    expect(checkoutSchema.safeParse({ ...valid, email: 'nope' }).success).toBe(false)
    expect(checkoutSchema.safeParse({ ...valid, phone: '12' }).success).toBe(false)
    expect(checkoutSchema.safeParse({ ...valid, fullName: ' ' }).success).toBe(false)
  })
})

describe('order flow', () => {
  it('tracks pickup and delivery with different steps', () => {
    expect(stepsFor({ fulfillment: 'pickup' }).map((s) => s.status)).toEqual(['new', 'preparing', 'ready', 'completed'])
    expect(stepsFor({ fulfillment: 'delivery' }).map((s) => s.status)).toContain('out_for_delivery')
  })
  it('kitchen and admin offer the same next step as the server allows', () => {
    expect(ticketAction({ status: 'new', fulfillment: 'pickup' })?.to).toBe('preparing')
    expect(ticketAction({ status: 'ready', fulfillment: 'pickup' })?.to).toBe('completed')
    expect(ticketAction({ status: 'ready', fulfillment: 'delivery' })?.to).toBe('out_for_delivery')
    expect(ticketAction({ status: 'out_for_delivery', fulfillment: 'delivery' })).toBeNull()
    expect(nextActions('out_for_delivery', 'delivery')[0].to).toBe('completed')
    expect(nextActions('cancelled', 'pickup')).toEqual([])
  })
})
