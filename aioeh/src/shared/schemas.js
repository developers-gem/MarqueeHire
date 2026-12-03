// @ts-check
import { z } from './zod-config.js';
import { EIRCODE_RE, PHONE_RE } from './forms.js';
import { AIO_REF_RE, IRISH_COUNTIES, formatEUR } from './money.js';

/** Checkout details — shared by the checkout page (React Hook Form) and the API. */
export const checkoutSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(80),
  lastName: z.string().trim().min(1, 'Last name is required').max(80),
  company: z.string().trim().max(120).optional().or(z.literal('')),
  email: z.string().trim().email('Enter a valid email address'),
  phone: z.string().trim().regex(PHONE_RE, 'Enter a valid phone number'),
  address1: z.string().trim().min(1, 'Address is required').max(160),
  address2: z.string().trim().max(160).optional().or(z.literal('')),
  town: z.string().trim().min(1, 'Town is required').max(80),
  county: z.enum(IRISH_COUNTIES, { message: 'Choose your county' }),
  eircode: z.string().trim().regex(EIRCODE_RE, 'Enter a valid Eircode, e.g. Y35 XXXX'),
  notes: z.string().trim().max(2000).optional().or(z.literal('')),
  // delivery / event location (used when delivery is requested)
  deliverySameAsBilling: z.boolean().default(true),
  deliveryAddress1: z.string().trim().max(160).optional().or(z.literal('')),
  deliveryAddress2: z.string().trim().max(160).optional().or(z.literal('')),
  deliveryTown: z.string().trim().max(80).optional().or(z.literal('')),
  deliveryCounty: z.enum(IRISH_COUNTIES).optional().or(z.literal('')),
  deliveryEircode: z.string().trim().regex(EIRCODE_RE, 'Enter a valid Eircode, e.g. Y35 XXXX').optional().or(z.literal('')),
  siteNotes: z.string().trim().max(1000).optional().or(z.literal('')),
  contactOnDay: z.string().trim().max(120).optional().or(z.literal('')),
  terms: z.literal(true, { message: 'Please accept the hire terms to continue' }),
  marketing: z.boolean().optional(),
}).superRefine((d, ctx) => {
  if (d.deliverySameAsBilling === false) {
    if (!d.deliveryAddress1) ctx.addIssue({ code: 'custom', path: ['deliveryAddress1'], message: 'Enter the delivery address' });
    if (!d.deliveryTown) ctx.addIssue({ code: 'custom', path: ['deliveryTown'], message: 'Enter the town' });
    if (!d.deliveryCounty) ctx.addIssue({ code: 'custom', path: ['deliveryCounty'], message: 'Choose the county' });
  }
});

/** Pay-online (pay against an AIO reference) — limits come from CMS payment settings. */
export function payOnlineSchema({ minAmountCents, maxAmountCents }) {
  return z.object({
    reference: z.string().trim().toUpperCase().regex(AIO_REF_RE, 'Your reference should begin with AIO, e.g. AIO12345'),
    amount: z.coerce
      .number({ message: 'Enter the amount to pay' })
      .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'Use at most 2 decimal places')
      .refine((v) => v >= minAmountCents / 100, `The minimum payment is ${formatEUR(minAmountCents)}`)
      .refine((v) => v <= maxAmountCents / 100, `For payments over ${formatEUR(maxAmountCents)} please call us`),
    name: z.string().trim().min(1, 'Full name is required').max(120),
    email: z.string().trim().email('Enter a valid email address'),
    phone: z.string().trim().regex(PHONE_RE, 'Enter a valid phone number'),
    address: z.string().trim().min(1, 'Address is required').max(200),
    town: z.string().trim().min(1, 'Town is required').max(80),
    county: z.enum(IRISH_COUNTIES, { message: 'Choose your county' }),
    eircode: z.string().trim().regex(EIRCODE_RE, 'Enter a valid Eircode, e.g. Y35 XXXX'),
    message: z.string().trim().max(1000).optional().or(z.literal('')),
  });
}
