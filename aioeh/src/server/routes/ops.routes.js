// @ts-check
import { resource } from '../lib/apiRouter.js';
import * as c from '../controllers/ops.controller.js';
import { publicWriteLimiter } from '../middleware/security.js';
import { idParams, noteBody } from '../validation/common.js';
import * as v from '../validation/ops.js';

export const enquiries = resource('/enquiries', { tag: 'Enquiries', description: 'Enquiry capture and management. Visitors submit via POST /api/enquiries (public, rate-limited) or the website’s CMS forms; staff manage status, assignment, follow-ups, notes and export. Every change is added to the enquiry history.' });
enquiries.post('/', { auth: 'public', summary: 'Submit an enquiry (website visitors)', description: 'Fields: name, email, phone, eventType, eventLocation, eventDate, guestCount, marqueeRequirements, additionalRequirements, message, consent (must be true). Honeypot `company_website`; Turnstile token when configured.', pre: [publicWriteLimiter], body: v.enquirySubmissionSchema, responses: { 201: 'Received (returns reference number)', 422: 'Validation error', 429: 'Rate limited' } }, c.submitEnquiry);
enquiries.post('/manual', { auth: 'enquiries.write', summary: 'Log an enquiry taken by phone/email/walk-in', body: v.enquiryCreateSchema }, c.createEnquiry);
enquiries.get('/', { auth: 'enquiries.read', summary: 'List enquiries', description: 'Filters: status, source, eventType, assignee (me|unassigned|userId), followUp (overdue|today|due|week), from/to (received), eventFrom/eventTo, customer, includeArchived; q searches number, name, email, phone, message, location, AIO reference.', query: v.enquiryListQuery }, c.listEnquiries);
enquiries.get('/export.csv', { auth: ['enquiries.read', 'customers.read'], summary: 'Export enquiries as CSV (same filters as the list)', description: 'Spreadsheet-formula injection safe; logged as a security event (personal data).', query: v.enquiryListQuery, produces: 'text/csv' }, c.exportEnquiries);
enquiries.get('/:id', { auth: 'enquiries.read', summary: 'Enquiry with notes, follow-ups, history, customer and quotes', params: idParams }, c.getEnquiry);
enquiries.get('/:id/history', { auth: 'enquiries.read', summary: 'Enquiry history timeline (newest first)', params: idParams }, c.enquiryHistory);
enquiries.patch('/:id', { auth: 'enquiries.write', summary: 'Change status, assignee or details', params: idParams, body: v.enquiryUpdateSchema }, c.updateEnquiry);
enquiries.post('/:id/notes', { auth: 'enquiries.write', summary: 'Add an internal note', params: idParams, body: noteBody }, c.addEnquiryNote);
enquiries.post('/:id/follow-ups', { auth: 'enquiries.write', summary: 'Schedule a follow-up', params: idParams, body: v.followUpSchema }, c.addFollowUp);
enquiries.patch('/:id/follow-ups/:fid', { auth: 'enquiries.write', summary: 'Complete or reschedule a follow-up', params: v.followUpParams, body: v.followUpUpdateSchema }, c.updateFollowUp);
enquiries.delete('/:id', { auth: 'enquiries.delete', summary: 'Delete an enquiry (GDPR erasure)', params: idParams, responses: { 204: 'Deleted' } }, c.deleteEnquiry);

export const quotes = resource('/quotes', { tag: 'Quotes', description: 'Quotations with server-computed totals (VAT per line, discount, deposit). Workflow: draft → sent → accepted/declined/expired. Editing a sent quote returns it to draft; accepting marks the enquiry won.' });
quotes.get('/', { auth: 'quotes.read', summary: 'List quotes', query: v.quoteListQuery }, c.listQuotes);
quotes.get('/:id', { auth: 'quotes.read', summary: 'Get a quote', params: idParams }, c.getQuote);
quotes.post('/', { auth: 'quotes.write', summary: 'Create a quote', body: v.quoteSchema }, c.createQuote);
quotes.post('/from-enquiry', { auth: 'quotes.write', summary: 'Draft a quote prefilled from an enquiry', body: v.fromEnquiryBody }, c.quoteFromEnquiry);
quotes.put('/:id', { auth: 'quotes.write', summary: 'Update a quote (not accepted/declined)', params: idParams, body: v.quoteSchema }, c.updateQuote);
quotes.post('/:id/send', { auth: 'quotes.publish', summary: 'Email the quote to the customer', params: idParams, body: v.quoteSendBody }, c.sendQuote);
quotes.post('/:id/status', { auth: 'quotes.write', summary: 'Mark accepted, declined, expired or back to draft', params: idParams, body: v.quoteStatusSchema }, c.setQuoteStatus);
quotes.post('/:id/duplicate', { auth: 'quotes.write', summary: 'Create a revised copy', params: idParams }, c.duplicateQuote);
quotes.delete('/:id', { auth: 'quotes.delete', summary: 'Delete a draft/declined/expired quote', params: idParams, responses: { 204: 'Deleted' } }, c.deleteQuote);

export const customers = resource('/customers', { tag: 'Customers', description: 'Customer records (unique by email), linked from enquiries, quotes, orders and payments.' });
customers.get('/', { auth: 'customers.read', summary: 'List customers', query: v.customerListQuery }, c.listCustomers);
customers.get('/:id', { auth: 'customers.read', summary: 'Customer with enquiries, quotes, orders and payments', params: idParams }, c.getCustomer);
customers.post('/', { auth: 'customers.write', summary: 'Create a customer', body: v.customerSchema }, c.createCustomer);
customers.put('/:id', { auth: 'customers.write', summary: 'Update a customer', params: idParams, body: v.customerSchema }, c.updateCustomer);
customers.post('/:id/notes', { auth: 'customers.write', summary: 'Add a staff note', params: idParams, body: noteBody }, c.addCustomerNote);
customers.delete('/:id', { auth: 'customers.delete', summary: 'Delete a customer (GDPR); refused while they have orders', params: idParams, query: v.customerDeleteQuery, responses: { 204: 'Deleted', 409: 'Has orders' } }, c.deleteCustomer);

export const orders = resource('/orders', { tag: 'Orders', description: 'Online request-to-book orders. Created by the website checkout; staff move them through pending_confirmation → confirmed → ready → out → returned → closed (or unavailable/cancelled).' });
orders.get('/', { auth: 'orders.read', summary: 'List orders', query: v.orderListQuery }, c.listOrders);
orders.get('/:id', { auth: 'orders.read', summary: 'Order with payments and allowed next statuses', params: idParams }, c.getOrder);
orders.patch('/:id/status', { auth: 'orders.write', summary: 'Move an order to its next status (optionally emailing the customer)', params: idParams, body: v.orderStatusBody, responses: { 200: 'Updated', 409: 'Transition not allowed' } }, c.setOrderStatus);
orders.post('/:id/notes', { auth: 'orders.write', summary: 'Add a staff note', params: idParams, body: noteBody }, c.addOrderNote);
orders.put('/:id/pricing', { auth: 'orders.write', summary: 'Confirm prices the website could not calculate (quote-only items, delivery) and adjustments', description: 'Charges are recomputed on the server; clears “price to be confirmed”.', params: idParams, body: v.orderPricingBody }, c.confirmOrderPricing);
orders.post('/:id/payment-request', { auth: ['orders.write', 'payments.write'], summary: 'Email the customer a secure payment link for this order (balance, deposit or full)', params: idParams, body: v.orderPaymentRequestBody, responses: { 201: 'Link created and emailed', 409: 'Price not confirmed / nothing due' } }, c.orderPaymentRequest);

export const payments = resource('/payments', { tag: 'Payments', description: 'Transaction records. Statuses are set only by the provider (signed webhooks + server-side verification), never by staff or browsers. Refunds through the provider API need payments.publish; recording an external refund needs payments.write.' });
payments.get('/', { auth: 'payments.read', summary: 'List payments', description: 'Filters: status (or "paid"), purpose, provider, refund (none|pending|partial|full), flagged, order, customer, from/to; q searches reference, payer, provider reference, last 4.', query: v.paymentListQuery }, c.listPayments);
payments.get('/summary', { auth: 'payments.read', summary: 'Dashboard figures: received today/30 days, failures, pending, refunds, open payment links, recent webhooks, provider' }, c.paymentSummary);
payments.get('/export.csv', { auth: 'payments.read', summary: 'Export payments as CSV (same filters as the list)', query: v.paymentListQuery, produces: 'text/csv' }, c.exportPayments);
payments.post('/reconcile', { auth: 'payments.write', summary: 'Re-check every pending payment with the provider now' }, c.reconcilePayments);
payments.get('/:id', { auth: 'payments.read', summary: 'Payment with refunds, status history, webhook events and linked order/customer/payment link', params: idParams }, c.getPayment);
payments.post('/:id/verify', { auth: 'payments.write', summary: 'Check the payment’s status with the provider (server-to-server)', params: idParams }, c.verifyPayment);
payments.post('/:id/refunds', { auth: 'payments.publish', summary: 'Refund through the provider (full or partial)', description: 'Send an Idempotency-Key header; repeating it returns the same refund. The refund is confirmed by the provider’s webhook.', params: idParams, body: v.refundBody, responses: { 201: 'Refund requested', 409: 'Not refundable', 422: 'Too large / unsupported' } }, c.refundPayment);
payments.post('/:id/manual-refunds', { auth: 'payments.write', summary: 'Record a refund made outside the API (provider dashboard, bank transfer)', params: idParams, body: v.manualRefundBody }, c.manualRefund);

export const paymentRequestsR = resource('/payment-requests', { tag: 'Payment links', description: 'Secure pay links (/pay/{token}) with a fixed amount and reference, emailed to the customer. Tokens are stored hashed; resending issues a new link and disables the old one.' });
paymentRequestsR.get('/', { auth: 'payments.read', summary: 'List payment links', query: v.paymentRequestListQuery }, c.listPaymentRequests);
paymentRequestsR.post('/', { auth: 'payments.write', summary: 'Create (and email) a payment link — for an AIO reference, order or quote', body: v.paymentRequestBody }, c.createPaymentRequest);
paymentRequestsR.post('/:id/resend', { auth: 'payments.write', summary: 'Re-send with a fresh link', params: idParams }, c.resendPaymentRequest);
paymentRequestsR.post('/:id/cancel', { auth: 'payments.write', summary: 'Cancel an open link', params: idParams }, c.cancelPaymentRequest);
