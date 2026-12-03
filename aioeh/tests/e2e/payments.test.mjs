/**
 * Payment journeys in a real browser against the SANDBOX gateway (PAYMENT_PROVIDER=sandbox on the API).
 *   BASE_URL=http://localhost:3000 ADMIN_EMAIL=… ADMIN_PASSWORD=… node --test tests/e2e/payments.test.mjs
 * Switches Pay Online to "provider" and orders to "pay now" for the duration, then restores the settings.
 */
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const API = (process.env.API_URL || process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const ADMIN = (process.env.ADMIN_URL || `${(process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '')}/admin`).replace(/\/$/, '');
const CSRF = { 'content-type': 'application/json', 'x-requested-with': 'aioeh-admin' };
let token, browser, page;
const saved = {};
const errors = [];
const adminApi = async (method, path, body) => {
  const r = await fetch(`${API}/api${path}`, { method, headers: { ...CSRF, authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`);
  return (await r.json()).data;
};
const open = async (p) => { await page.goto(BASE + p, { waitUntil: 'networkidle' }); await page.waitForTimeout(200); };
async function payWithCard(number) {
  await page.waitForURL('**/sandbox-gateway/pay/**');
  await page.getByLabel('Card number').fill(number);
  await page.getByLabel('Expiry').fill('12/30');
  await page.getByLabel('Security code').fill('123');
  await page.getByRole('button', { name: /^Pay €/ }).click();
}

before(async () => {
  const r = await fetch(`${API}/api/auth/login`, { method: 'POST', headers: CSRF, body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }) });
  token = (await r.json()).data.accessToken;
  saved.payments = await adminApi('GET', '/settings/payments');
  saved.commerce = await adminApi('GET', '/settings/commerce');
  await adminApi('PUT', '/settings/payments', { ...saved.payments, mode: 'provider' });
  browser = await chromium.launch();
  page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  page.on('pageerror', (e) => errors.push(e.message));
});
after(async () => {
  if (token) {
    await adminApi('PUT', '/settings/payments', saved.payments).catch(() => {});
    await adminApi('PUT', '/settings/commerce', saved.commerce).catch(() => {});
  }
  await browser?.close();
});

describe('payments (sandbox gateway)', () => {
  test('Pay Online: validation → hosted card page → 3-D Secure → verified confirmation', async () => {
    await open('/pay-online/');
    await page.getByLabel(/Reference number/).fill('XYZ');
    await page.getByRole('button', { name: /Continue to secure payment/ }).click();
    await page.getByText(/should begin with AIO/).waitFor({ timeout: 5000 });
    await page.getByLabel(/Reference number/).fill('AIO20271');
    await page.getByLabel(/Amount to pay/).fill('150');
    await page.getByLabel(/Full name/).fill('Pat Tester');
    await page.getByLabel(/Email address/).fill('pat@example.com');
    await page.getByLabel(/^Phone/).fill('053 918 4535');
    await page.getByLabel(/^Address/).fill('Clonard Road');
    await page.getByLabel(/^Town/).fill('Wexford');
    await page.getByLabel(/^County/).selectOption('Wexford');
    await page.getByLabel(/Eircode/).fill('Y35 F4C2');
    await page.getByRole('button', { name: /Continue to secure payment/ }).click();
    await payWithCard('4000002760003184');
    await page.getByRole('button', { name: 'Approve' }).click();
    await page.waitForURL('**/pay-online/confirmation/**');
    await page.getByRole('heading', { name: /Payment received/ }).waitFor({ timeout: 8000 });
    await page.getByText(/visa •••• 3184/).waitFor();
  });

  test('pay-now checkout: declined card → retry from the order page → paid', async () => {
    await adminApi('PUT', '/settings/commerce', { ...saved.commerce, onlinePaymentMode: 'full' });
    await open('/product-hire/party-packages/');
    await page.getByRole('button', { name: 'Add to basket: Home Party Packages-20 people' }).click();
    await page.getByRole('status').getByText('Added to your basket').waitFor();
    await open('/basket/');
    const min = await page.getByLabel(/^Start/).getAttribute('min');
    const d = new Date(`${min}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 30);
    await page.getByLabel(/^Start/).fill(d.toISOString().slice(0, 10));
    await page.getByRole('button', { name: /Continue to checkout/ }).click();
    await page.waitForURL('**/checkout/');
    for (const [l, v] of [[/First name/, 'Cara'], [/Last name/, 'Payer'], [/Email address/, 'cara.payer@example.com'], [/^Phone/, '087 111 2222'], [/Street address/, '2 Main St'], [/Town \/ city/, 'Wexford'], [/^Eircode/, 'Y35 F4C2']]) await page.getByLabel(l).fill(v);
    await page.getByLabel(/agree to the hire terms/).check();
    await page.getByRole('button', { name: /Continue to pay €/ }).click();
    await payWithCard('4000000000000002');
    await page.waitForURL('**/pay-online/confirmation/**');
    await page.getByRole('heading', { name: /not completed/ }).waitFor({ timeout: 8000 });
    await page.getByText(/Card declined/).waitFor();
    await page.getByRole('link', { name: 'Try again' }).click();
    await page.waitForURL(/\/order\/AIO-W-/);
    await page.getByRole('button', { name: /Complete payment/ }).click();
    await payWithCard('4242424242424242');
    await page.waitForURL('**/pay-online/confirmation/**');
    await page.getByRole('heading', { name: /Payment received/ }).waitFor({ timeout: 8000 });
    await page.getByRole('link', { name: /View order/ }).click();
    await page.getByText(/Paid in full/).waitFor({ timeout: 8000 });
  });

  test('staff payment link → customer pays the fixed amount', async () => {
    const r = await adminApi('POST', '/payment-requests', { amountCents: 42000, reference: 'AIO55501', email: 'link.customer@example.com', name: 'Niamh Link', description: 'Deposit for marquee hire', kind: 'deposit', send: false });
    await page.goto(r.url.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Niamh, pay €420\.00/ }).waitFor();
    await page.getByRole('button', { name: /Pay €420\.00 securely/ }).click();
    await payWithCard('5555555555554444');
    await page.waitForURL('**/pay-online/confirmation/**');
    await page.getByRole('heading', { name: /Payment received/ }).waitFor({ timeout: 8000 });
    await page.goto(r.url.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Already paid/ }).waitFor();
  });

  test('admin: payments dashboard → detail → partial refund', async () => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const a = await ctx.newPage();
    a.on('pageerror', (e) => errors.push(e.message));
    await a.goto(`${ADMIN}/login`);
    await a.getByLabel(/email/i).fill(process.env.ADMIN_EMAIL);
    await a.getByLabel(/password/i).fill(process.env.ADMIN_PASSWORD);
    await a.getByRole('button', { name: /sign in/i }).click();
    await a.waitForURL((u) => !u.pathname.includes('login'));
    await a.goto(`${ADMIN}/payments`);
    await a.getByText('Sandbox mode').waitFor();
    await a.getByLabel('Search payments').fill('AIO55501');
    await a.getByRole('button', { name: 'AIO55501' }).first().click();
    const drawer = a.getByRole('dialog');
    await drawer.getByText(/mastercard •••• 4444/).waitFor();
    await drawer.getByRole('button', { name: 'Refund', exact: true }).click();
    await drawer.getByLabel(/^Amount/).fill('20.00');
    await drawer.getByLabel('Reason').fill('Chair hire reduced');
    await drawer.getByRole('button', { name: 'Refund', exact: true }).last().click();
    await a.getByRole('dialog', { name: /Refund €20\.00/ }).getByRole('button', { name: 'Refund now' }).click();
    await a.getByText(/Refund requested/).first().waitFor();
    await drawer.getByRole('button', { name: 'Check with provider' }).click();
    await drawer.getByText(/Part refunded/).waitFor({ timeout: 8000 });
    await ctx.close();
  });

  test('no uncaught errors', () => assert.deepEqual(errors, []));
});
