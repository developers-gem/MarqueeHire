// @ts-check
/**
 * Transactional email.
 *
 *   EMAIL_TRANSPORT=smtp  (production)  SMTP_URL=smtps://user:pass@smtp.example.com:465  EMAIL_FROM="All in One Event Hire <bookings@…>"
 *   EMAIL_TRANSPORT=outbox (development/test): messages are rendered and stored in MongoDB only.
 *
 * Every message is rendered (HTML + plain text) and recorded in the `outboxes` collection, which is also the retry queue:
 * failed SMTP sends are retried with backoff (retryOutbox, every 5 minutes) up to 6 attempts. Rendering never puts
 * secrets in the record beyond what the email itself contains (reset links expire in 30 minutes and are single-use).
 */
import { Outbox, Order, Payment } from '../models/index.js';
import { logger } from '../lib/logger.js';
import { config } from '../config.js';

const MAX_ATTEMPTS = 6;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const euro = (c) => `€${(Number(c || 0) / 100).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }) : '');
const site = () => config.SITE_URL.replace(/\/$/, '');

/** @typedef {{ heading: string, intro?: string, rows?: [string, string][], cta?: { label: string, href: string }, outro?: string, list?: string[] }} Content */

async function orderContent(orderId) {
  const o = orderId ? await Order.findById(orderId).lean() : null;
  if (!o) return { rows: [] };
  const rows = /** @type {[string, string][]} */ ([
    ['Order', o.number],
    ['Hire', [day(o.hireStart || o.hireDate), o.hireEnd && day(o.hireEnd)].filter(Boolean).join(' → ')],
    ['Collection / delivery', o.fulfilment === 'delivery' ? `Delivery${o.delivery?.town ? ` to ${o.delivery.town}` : ''}` : 'Collection from our Wexford yard'],
    ['Total', o.priceToBeConfirmed ? `${euro(o.charges?.totalCents)} + items to be priced` : euro(o.charges?.totalCents ?? o.totals?.total)],
  ]);
  const list = [...(o.items || []).map((i) => `${i.qty} × ${i.name}`), ...(o.quoteItems || []).map((i) => `${i.qty} × ${i.name} (price to be confirmed)`)];
  return { o, rows, list, customerLink: `${site()}/order/${encodeURIComponent(o.number)}/confirmation?t=${encodeURIComponent(o.viewToken || '')}`, adminLink: `${config.adminUrl}/orders?open=${o._id}` };
}
async function paymentContent(paymentId) {
  const p = paymentId ? await Payment.findById(paymentId).lean() : null;
  if (!p) return { rows: [] };
  return { p, rows: /** @type {[string, string][]} */ ([['Reference', p.reference], ['Amount', euro(p.amountCents)], ['Payer', p.payer?.name || ''], ['Status', p.status]]), adminLink: `${config.adminUrl}/payments?open=${p._id}` };
}

/** @param {string} template @param {any} d @returns {Promise<Content>} */
async function content(template, d = {}) {
  switch (template) {
    case 'password-reset':
      return { heading: 'Reset your password', intro: `Hi ${d.name || ''}, someone (hopefully you) asked to reset the password for your All in One Event Hire CMS account.`, cta: { label: 'Choose a new password', href: d.link }, outro: `This link works once and expires in ${d.minutes || 30} minutes. If you didn’t ask for this, ignore this email — your password won’t change.` };
    case 'enquiry-notification':
      return {
        heading: `New enquiry ${d.number || ''}`,
        intro: 'A new enquiry has arrived from the website.',
        rows: [
          ['Reference', d.number],
          ['Form', d.source],
          ['Name', d.name],
          ['Email', d.email],
          ['Phone', d.phone],
          ['Event type', d.eventType],
          ['Location', d.eventLocation],
          ['Event date', day(d.eventDate)],
          ['Guests', d.guestCount != null ? String(d.guestCount) : ''],
          ['Marquee', d.marqueeRequirements],
          ['Additional', d.additionalRequirements],
        ],
        outro: d.message ? `Message:\n${d.message}` : undefined,
        cta: d.link && { label: 'Open in the CMS', href: d.link },
      };
    case 'enquiry-assigned':
      return { heading: `Enquiry ${d.number} assigned to you`, intro: `${d.by || 'A colleague'} assigned this enquiry to you.`, cta: d.link && { label: 'Open the enquiry', href: d.link } };
    case 'enquiry-autoresponder': case 'contact-autoresponder': case 'contact-received': case 'estimate-autoresponder': case 'estimate-received': case 'careers-autoresponder':
      return { heading: 'Thanks for getting in touch', intro: `Hi ${d.name || ''}, thank you for contacting All in One Event Hire. Your reference is ${d.number}. A member of our team will reply within one working day.`, outro: 'If your event is within the next 48 hours, please phone us.' };
    case 'quote':
      return { heading: `Your quote ${d.number}`, intro: d.message || `Thank you for your enquiry. Here is your quote${d.title ? ` for ${d.title}` : ''}.`, rows: [['Quote', d.number], ['Total', d.total], ['Valid until', day(d.validUntil)]], list: (d.items || []).map((i) => `${i.qty ?? 1} × ${i.description || i.name || ''}`) };
    case 'payment-request':
      return { heading: `Payment request ${d.reference}`, intro: `Hi ${d.name || ''}, please use the secure link below to pay ${d.amount}${d.description ? ` for ${d.description}` : ''}.`, rows: [['Reference', d.reference], ['Amount', d.amount], ['Link expires', day(d.expires)]], cta: { label: `Pay ${d.amount}`, href: d.link }, outro: 'Card details are entered on our payment provider’s secure page — we never see or store them.' };
    case 'payment-receipt':
      return { heading: 'Payment received', intro: 'Thank you — your payment has been received.', rows: [['Reference', d.reference], ['Amount', d.amount], ...(d.card ? [/** @type {[string,string]} */ (['Card', d.card])] : [])] };
    case 'payment-refunded':
      return { heading: 'Refund processed', intro: `We have refunded ${d.refunded} to your card. Refunds usually appear within 5–10 working days.`, rows: (await paymentContent(d.paymentId)).rows.filter(([k]) => k === 'Reference') };
    case 'payment-notification': case 'payment-failed': {
      const x = await paymentContent(d.paymentId);
      return { heading: template === 'payment-failed' ? 'Online payment failed' : 'Online payment received', intro: template === 'payment-failed' ? `Reason: ${d.reason || 'not given by the provider'}` : undefined, rows: x.rows, cta: x.adminLink && { label: 'Open in the CMS', href: x.adminLink } };
    }
    case 'order-notification': {
      const x = await orderContent(d.orderId);
      return { heading: `New online order ${x.o?.number || ''}`, intro: x.o?.priceToBeConfirmed ? 'This order includes items or delivery that need pricing before it can be confirmed.' : 'Check availability and confirm the order.', rows: x.rows, list: x.list, cta: x.adminLink && { label: 'Open the order', href: x.adminLink } };
    }
    default: {
      if (template === 'order-received' || template.startsWith('order-')) {
        const x = await orderContent(d.orderId);
        const status = template.replace('order-', '');
        const intro = {
          received: 'Thank you — we have your order. We’ll check availability and confirm within one working day. You haven’t been charged for anything still to be priced.',
          confirmed: 'Good news — your order is confirmed.',
          unavailable: 'Unfortunately we can’t supply everything on your order for these dates. We’ll be in touch to suggest alternatives.',
          ready: 'Your order is ready for collection from our Wexford yard.',
          cancelled: 'Your order has been cancelled. If you paid anything, the refund will follow separately.',
        }[status];
        return { heading: `Order ${x.o?.number || ''}`, intro: [intro, d.note].filter(Boolean).join(' '), rows: x.rows, list: x.list, cta: x.customerLink && { label: 'View your order', href: x.customerLink } };
      }
      return { heading: 'All in One Event Hire', rows: Object.entries(d).filter(([k, v]) => typeof v !== 'object' && !/id$/i.test(k)).map(([k, v]) => [k, String(v)]) };
    }
  }
}

/** Renders a message to { html, text }. Every value is HTML-escaped; links must be http(s). */
export async function renderEmail(template, data, subject) {
  const c = await content(template, data);
  const safeHref = (h) => (/^https?:\/\//.test(String(h || '')) ? String(h) : null);
  const href = safeHref(c.cta?.href);
  const rows = (c.rows || []).filter(([, v]) => v);
  const html = `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f6f4ef;font-family:Arial,Helvetica,sans-serif;color:#1f1d2b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" style="max-width:560px;background:#fff;border-radius:12px" cellpadding="0" cellspacing="0">
<tr><td style="background:#3b0083;color:#fff;padding:18px 24px;border-radius:12px 12px 0 0;font-weight:bold">All in One Event Hire</td></tr>
<tr><td style="padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${esc(c.heading)}</h1>
${c.intro ? `<p style="line-height:1.5;margin:0 0 16px">${esc(c.intro)}</p>` : ''}
${rows.length ? `<table role="presentation" cellpadding="6" cellspacing="0" style="border-collapse:collapse;margin:0 0 16px;width:100%">${rows.map(([k, v]) => `<tr><td style="color:#6b6880;width:40%;border-bottom:1px solid #eee">${esc(k)}</td><td style="border-bottom:1px solid #eee"><b>${esc(v)}</b></td></tr>`).join('')}</table>` : ''}
${c.list?.length ? `<ul style="margin:0 0 16px;padding-left:20px;line-height:1.6">${c.list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
${href ? `<p style="margin:24px 0"><a href="${esc(href)}" style="background:#3b0083;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:bold">${esc(c.cta.label)}</a></p><p style="font-size:12px;color:#6b6880;word-break:break-all">Or copy this link: ${esc(href)}</p>` : ''}
${c.outro ? `<p style="line-height:1.5;color:#444">${esc(c.outro)}</p>` : ''}
</td></tr>
<tr><td style="padding:16px 24px;font-size:12px;color:#6b6880;border-top:1px solid #eee">All in One Event Hire · Wexford, Ireland · <a href="${esc(site())}/" style="color:#3b0083">${esc(site().replace(/^https?:\/\//, ''))}</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = [c.heading, '', c.intro, '', ...rows.map(([k, v]) => `${k}: ${v}`), ...(c.list?.length ? ['', ...c.list.map((x) => `- ${x}`)] : []), ...(href ? ['', `${c.cta.label}: ${href}`] : []), ...(c.outro ? ['', c.outro] : []), '', '—', 'All in One Event Hire', site()]
    .filter((x) => x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n');
  return { html, text };
}

/** @type {import('nodemailer').Transporter | null} */
let transporter = null;
async function smtp() {
  if (transporter) return transporter;
  const nodemailer = (await import('nodemailer')).default;
  transporter = nodemailer.createTransport(config.SMTP_URL, {
    pool: true,
    maxConnections: 3,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 10000,
  });
  return transporter;
}

async function deliver(rec) {
  if (config.EMAIL_TRANSPORT !== 'smtp') return;
  try {
    const t = await smtp();
    const info = await t.sendMail({ from: config.EMAIL_FROM, replyTo: rec.data?.replyTo || config.EMAIL_REPLY_TO || undefined, to: rec.to.join(', '), subject: rec.subject, html: rec.html, text: rec.text });
    await Outbox.updateOne({ _id: rec._id }, { $set: { status: 'sent', sentAt: new Date(), providerId: info.messageId, error: null }, $inc: { attempts: 1 } });
  } catch (e) {
    const attempts = (rec.attempts || 0) + 1;
    await Outbox.updateOne({ _id: rec._id }, { $set: { status: attempts >= MAX_ATTEMPTS ? 'failed' : 'retry', error: String(e?.message || e).slice(0, 500), nextAttemptAt: new Date(Date.now() + 2 ** attempts * 60_000) }, $inc: { attempts: 1 } });
    logger.error({ err: e, to: rec.to, template: rec.template, attempts }, 'email send failed');
  }
}

export async function sendEmail(msg) {
  const to = [].concat(msg.to).filter(Boolean);
  if (!to.length) return null;
  const { html, text } = await renderEmail(msg.template, msg.data || {}, msg.subject);
  const rec = await Outbox.create({ ...msg, to, html, text, transport: config.EMAIL_TRANSPORT, status: config.EMAIL_TRANSPORT === 'smtp' ? 'sending' : 'queued', attempts: 0 });
  logger.info({ to: rec.to.length, template: msg.template, transport: config.EMAIL_TRANSPORT }, 'email');
  // Await delivery (errors are caught inside deliver and queued for retry) so serverless runtimes like Vercel complete SMTP sends.
  await deliver(rec.toObject()).catch(() => {});
  return rec;
}

/** Retries failed sends (called every 5 minutes by server.js). */
export async function retryOutbox() {
  if (config.EMAIL_TRANSPORT !== 'smtp') return 0;
  const due = await Outbox.find({ status: { $in: ['retry', 'sending'] }, $or: [{ nextAttemptAt: { $lte: new Date() } }, { nextAttemptAt: null, createdAt: { $lte: new Date(Date.now() - 10 * 60_000) } }] }).limit(50).lean();
  for (const r of due) await deliver(r);
  return due.length;
}

/** Startup check: verifies SMTP credentials without sending. */
export async function verifyEmailTransport() {
  if (config.EMAIL_TRANSPORT !== 'smtp') return { transport: config.EMAIL_TRANSPORT, ok: true };
  try { await (await smtp()).verify(); return { transport: 'smtp', ok: true }; } catch (e) { return { transport: 'smtp', ok: false, error: String(e?.message || e) }; }
}
