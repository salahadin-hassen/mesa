import { beforeEach, describe, expect, it } from 'vitest'
import { cart, cartCount, toApiLines } from './cart-store'

const line = (over = {}) => ({
  menuItemId: 1,
  slug: 'margherita',
  name: 'Margherita',
  imageUrl: null,
  quantity: 1,
  optionIds: [101, 110],
  optionNames: ['16-inch', 'Burrata'],
  instructions: '',
  unitPriceCents: 2800,
  ...over,
})

describe('cart store', () => {
  beforeEach(() => cart.clear())

  it('merges identical customisations regardless of option order', () => {
    cart.add(line())
    cart.add(line({ quantity: 2, optionIds: [110, 101] }))
    expect(cart.get().lines).toHaveLength(1)
    expect(cart.get().lines[0].quantity).toBe(3)
  })

  it('keeps different customisations or notes as separate lines', () => {
    cart.add(line())
    cart.add(line({ optionIds: [100] }))
    cart.add(line({ instructions: 'no basil' }))
    expect(cart.get().lines).toHaveLength(3)
    expect(cartCount(cart.get())).toBe(3)
  })

  it('clamps quantity and removes lines at zero', () => {
    cart.add(line())
    const id = cart.get().lines[0].id
    cart.setQuantity(id, 99)
    expect(cart.get().lines[0].quantity).toBe(50)
    cart.setQuantity(id, 0)
    expect(cart.get().lines).toHaveLength(0)
  })

  it('persists to localStorage', () => {
    cart.add(line())
    cart.setFulfillment('delivery')
    const saved = JSON.parse(localStorage.getItem('mesa.bag.v1')!)
    expect(saved.fulfillment).toBe('delivery')
    expect(saved.lines[0].name).toBe('Margherita')
  })

  it('sends only ids and quantities to the API, never prices', () => {
    cart.add(line({ instructions: '  ' }))
    const [apiLine] = toApiLines(cart.get().lines)
    expect(apiLine).toEqual({ menu_item_id: 1, quantity: 1, option_ids: [101, 110], instructions: null })
    expect(JSON.stringify(apiLine)).not.toContain('2800')
  })
})
