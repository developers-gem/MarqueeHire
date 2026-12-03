// @ts-check
/**
 * SANDBOX hosted payment page (mounted only when PAYMENT_PROVIDER=sandbox; refused on the live site).
 * Emulates a provider's hosted checkout: card form → optional 3-D Secure challenge → redirect back to our return URL.
 * Card numbers/CVCs submitted here are validated and discarded; only brand + last 4 are kept (as a provider would report).
 */
import { Router as createRouterClass } from '../http/router.js';
const Router = () => new createRouterClass();
import { gateway, TEST_CARDS } from '../services/payments/sandbox.js';
import { formatEUR } from '#shared/money';

export const sandboxGatewayRouter = Router();
// form posts (application/x-www-form-urlencoded) are parsed by the HTTP kernel (64 kB limit)
sandboxGatewayRouter.use((req, res, next) => {
  res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self' http: https:; frame-ancestors 'none'; base-uri 'none'" });
  next();
});
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;background:#eef1f6;margin:0;display:grid;place-items:center;min-height:100vh;color:#1d2433}main{background:#fff;padding:28px;border-radius:14px;max-width:440px;width:calc(100% - 32px);box-shadow:0 10px 30px #0002}
.banner{background:#fff4d6;border:1px solid #e8c766;padding:8px 12px;border-radius:8px;font-size:13px}label{display:block;font-size:14px;font-weight:600;margin-top:12px}input{font:inherit;width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #c5cbd6;border-radius:8px;margin-top:4px}
.row{display:flex;gap:10px}.row>label{flex:1}button{font:inherit;padding:12px 18px;border-radius:8px;border:0;cursor:pointer;margin-top:16px;width:100%}.pay{background:#1f5eff;color:#fff;font-weight:700}.alt{background:#e6e9ef}.err{color:#b00020;font-size:14px;margin-top:10px}
.amt{font-size:28px;font-weight:800;margin:6px 0}.muted{color:#5b6475;font-size:13px}details{margin-top:14px;font-size:13px}code{font-size:12px}.chk{display:flex;gap:8px;align-items:center;font-weight:400}.chk input{width:auto;margin:0}</style></head><body><main>
<p class="banner"><strong>SANDBOX GATEWAY — test mode.</strong> No real money moves. On the live site this page is the payment provider’s own secure page.</p>${body}</main></body></html>`;

const back = (s) => s.returnUrl + (s.status === 'cancelled' ? '&cancelled=1' : '');

sandboxGatewayRouter.get('/pay/:id', async (req, res) => {
  const s = await gateway.session(req.params.id);
  if (!s) return res.status(404).type('html').send(page('Not found', '<h1>Payment session not found</h1>'));
  if (s.status === 'requires_action') return res.redirect(303, `/api/v1/sandbox-gateway/pay/${s._id}/3ds`);
  if (s.status !== 'open') return res.type('html').send(page('Payment', `<h1>This session is ${esc(s.status)}</h1><p><a href="${esc(back(s))}">Return to the merchant</a></p>`));
  res.type('html').send(page(`Pay ${formatEUR(s.amountCents)}`, `<p class="muted">All in One Event Hire</p><p class="amt">${esc(formatEUR(s.amountCents))}</p><p class="muted">${esc(s.description || s.reference)}</p>
${req.query.error ? `<p class="err" role="alert">${esc(req.query.error)}</p>` : ''}
<form method="post" action="/api/v1/sandbox-gateway/pay/${esc(s._id)}" autocomplete="off">
<label>Card number<input name="number" inputmode="numeric" placeholder="4242 4242 4242 4242" required></label>
<div class="row"><label>Expiry<input name="expiry" placeholder="12/30" required></label><label>Security code<input name="cvc" inputmode="numeric" placeholder="123" required></label></div>
<label class="chk"><input type="checkbox" name="suppressWebhook" value="1"> Don’t send the webhook (test server-side verification)</label>
<button class="pay" type="submit">Pay ${esc(formatEUR(s.amountCents))}</button></form>
<form method="post" action="/api/v1/sandbox-gateway/pay/${esc(s._id)}/cancel"><button class="alt" type="submit">Cancel and return</button></form>
<details><summary>Test cards</summary><ul>${Object.entries(TEST_CARDS).map(([n, c]) => `<li><code>${n.replace(/(\d{4})(?=\d)/g, '$1 ')}</code> — ${esc(c.label)}</li>`).join('')}</ul><p>Any future expiry and any 3-digit code. Any other valid card number succeeds.</p></details>`));
});

sandboxGatewayRouter.post('/pay/:id', async (req, res) => {
  const s = await gateway.pay(req.params.id, { number: req.body.number, expiry: req.body.expiry, cvc: req.body.cvc, suppressWebhook: req.body.suppressWebhook === '1' });
  if (!s) return res.status(404).send('Unknown session');
  if (s.formError) return res.redirect(303, `/api/v1/sandbox-gateway/pay/${s._id}?error=${encodeURIComponent(s.formError)}`);
  if (s.status === 'requires_action') return res.redirect(303, `/api/v1/sandbox-gateway/pay/${s._id}/3ds`);
  res.redirect(303, back(s));
});

sandboxGatewayRouter.get('/pay/:id/3ds', async (req, res) => {
  const s = await gateway.session(req.params.id);
  if (!s || s.status !== 'requires_action') return res.redirect(303, `/api/v1/sandbox-gateway/pay/${req.params.id}`);
  res.type('html').send(page('3-D Secure', `<h1>Confirm it’s you</h1><p>Your bank asks you to approve this ${esc(formatEUR(s.amountCents))} payment (card •••• ${esc(s.card?.last4)}).</p>
<form method="post" action="/api/v1/sandbox-gateway/pay/${esc(s._id)}/3ds"><button class="pay" name="result" value="approve">Approve</button><button class="alt" name="result" value="fail">Fail authentication</button></form>`));
});
sandboxGatewayRouter.post('/pay/:id/3ds', async (req, res) => {
  const s = await gateway.challenge(req.params.id, req.body.result === 'approve');
  if (!s) return res.status(404).send('Unknown session');
  res.redirect(303, back(s));
});
sandboxGatewayRouter.post('/pay/:id/cancel', async (req, res) => {
  const s = await gateway.cancel(req.params.id);
  if (!s) return res.status(404).send('Unknown session');
  res.redirect(303, back(s));
});
