import { z } from 'zod'

export const checkoutSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter your name').max(120),
    email: z.email('Enter a valid email address'),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9 ()\-.]{7,20}$/, 'Enter a valid phone number')
      .refine((v) => (v.match(/\d/g) ?? []).length >= 7, 'Enter a valid phone number'),
    fulfillment: z.enum(['pickup', 'delivery']),
    street: z.string().trim().max(160),
    unit: z.string().trim().max(40),
    city: z.string().trim().max(80),
    postalCode: z.string().trim().max(20),
    addressNotes: z.string().trim().max(300),
    instructions: z.string().trim().max(500),
    paymentMethod: z.enum(['cash', 'simulated_card']),
  })
  .superRefine((v, ctx) => {
    if (v.fulfillment !== 'delivery') return
    if (v.street.length < 3) ctx.addIssue({ code: 'custom', path: ['street'], message: 'Enter a street address' })
    if (v.city.length < 2) ctx.addIssue({ code: 'custom', path: ['city'], message: 'Enter a city' })
    if (v.postalCode.length < 3) ctx.addIssue({ code: 'custom', path: ['postalCode'], message: 'Enter a postal code' })
  })

export type CheckoutValues = z.infer<typeof checkoutSchema>
