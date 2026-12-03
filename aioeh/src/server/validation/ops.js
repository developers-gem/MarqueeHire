// @ts-check
import { z } from 'zod';
import { ENQUIRY_STATUSES, ENQUIRY_SOURCES, EVENT_TYPES, QUOTE_STATUSES } from '#shared/ops';
import { ORDER_STATUSES, PAYMENT_STATUSES, PAYMENT_PURPOSES } from '../models/index.js';
import { listQuery, boolParam } from '../lib/listQuery.js';
import { objectId } from './common.js';

export { enquirySubmissionSchema, enquiryCreateSchema, enquiryUpdateSchema, followUpSchema, followUpUpdateSchema, quoteSchema, quoteStatusSchema, customerSchema } from '#shared/ops';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const enquiryListQuery = listQuery({
  sort: ['createdAt', 'eventDate', 'nextFollowUpAt', 'name', 'status', 'updatedAt'], defaultSort: '-createdAt', maxLimit: 200,
  filters: {
    status: z.enum(ENQUIRY_STATUSES), source: z.enum(ENQUIRY_SOURCES), eventType: z.enum(EVENT_TYPES),
    assignee: z.union([z.enum(['me', 'unassigned']), objectId]), followUp: z.enum(['overdue', 'today', 'due', 'week']),
    from: z.coerce.date(), to: z.coerce.date(), eventFrom: z.coerce.date(), eventTo: z.coerce.date(), customer: objectId, includeArchived: boolParam,
  },
});
export const followUpParams = z.object({ id: objectId, fid: objectId });

export const quoteListQuery = listQuery({ sort: ['createdAt', 'updatedAt', 'validUntil', 'number'], defaultSort: '-createdAt', filters: { status: z.enum(QUOTE_STATUSES), enquiry: objectId, customer: objectId } });
export const quoteSendBody = z.object({ message: z.string().trim().max(2000).optional() });
export const fromEnquiryBody = z.object({ enquiry: objectId });

export const customerListQuery = listQuery({ sort: ['name', 'email', 'createdAt', 'stats.lastActivityAt'], defaultSort: '-createdAt', filters: { tag: z.string().max(40), source: z.enum(['enquiry', 'order', 'staff', 'import']) } });
export const customerDeleteQuery = z.object({ withEnquiries: boolParam.optional() });

export const orderListQuery = listQuery({ sort: ['createdAt', 'hireDate', 'number'], defaultSort: '-createdAt', filters: { status: z.enum(ORDER_STATUSES), customer: objectId, hireFrom: day, hireTo: day } });
export const orderStatusBody = z.object({ status: z.enum(ORDER_STATUSES), note: z.string().trim().max(1000).optional(), notifyCustomer: z.boolean().default(true) });
export const paymentListQuery = listQuery({ sort: ['createdAt', 'paidAt', 'amountCents', 'reference'], defaultSort: '-createdAt', maxLimit: 200, filters: {
  status: z.enum([...PAYMENT_STATUSES, 'paid']), purpose: z.enum(PAYMENT_PURPOSES), provider: z.string().max(30), refund: z.enum(['none', 'pending', 'partial', 'full']),
  flagged: boolParam, order: z.string().max(40), customer: objectId, from: z.coerce.date(), to: z.coerce.date(),
} });
const euroCents = z.coerce.number().int().min(1, 'Enter an amount').max(1e9);
export const refundBody = z.object({ amountCents: euroCents, reason: z.string().trim().min(3, 'Give a reason').max(300) });
export const manualRefundBody = refundBody.extend({ reference: z.string().trim().max(60).optional() });
export const paymentRequestBody = z.object({
  amountCents: z.coerce.number().int().min(100, 'Minimum €1.00').max(1e9),
  reference: z.string().trim().max(40).optional(), description: z.string().trim().max(300).optional(),
  email: z.string().trim().toLowerCase().email('Enter a valid email').max(200).optional(), name: z.string().trim().max(120).optional(),
  kind: z.enum(['full', 'deposit', 'balance', 'other']).default('full'), order: z.string().max(40).optional(), quote: objectId.optional(),
  expiresInDays: z.coerce.number().int().min(1).max(90).optional(), send: z.boolean().default(true),
});
export const paymentRequestListQuery = listQuery({ sort: ['createdAt', 'expiresAt', 'amountCents'], defaultSort: '-createdAt', filters: { status: z.enum(['open', 'paid', 'expired', 'cancelled']), order: z.string().max(40) } });
export const orderPricingBody = z.object({
  deliveryFeeExVatCents: z.coerce.number().int().min(0).max(1e8).optional(),
  quoteItems: z.array(z.object({ id: z.string().max(20), unitPriceExVatCents: z.coerce.number().int().min(0).max(1e8) })).max(60).default([]),
  adjustments: z.array(z.object({ label: z.string().trim().min(1).max(80), amountExVatCents: z.coerce.number().int().min(-1e8).max(1e8) })).max(10).default([]),
});
export const orderPaymentRequestBody = z.object({ kind: z.enum(['full', 'deposit', 'balance']).default('balance'), amountCents: z.coerce.number().int().min(100).max(1e9).optional(), expiresInDays: z.coerce.number().int().min(1).max(90).optional() });
