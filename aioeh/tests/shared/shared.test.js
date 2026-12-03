import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFormSchema, isFieldVisible, pickFormValues, EIRCODE_RE } from '../../src/shared/forms.js';
import { basketTotals, earliestHireDate, validateHireDate, incVat, formatEUR } from '../../src/shared/money.js';
import { checkoutSchema, payOnlineSchema } from '../../src/shared/schemas.js';
import { parseBlock, BLOCK_TYPES } from '../../src/shared/blocks.js';

const def = { steps: [{ title: 'A', fields: [
  { name: 'hasDate', type: 'radio', label: 'Date?', required: true, options: ['Yes', 'No'] },
  { name: 'eventDate', type: 'date', label: 'Date', required: true, showIf: { field: 'hasDate', equals: 'Yes' } },
  { name: 'guests', type: 'number', label: 'Guests', required: true, validation: { min: 1 } },
  { name: 'email', type: 'email', label: 'Email', required: true },
  { name: 'eircode', type: 'eircode', label: 'Eircode' },
  { name: 'consent', type: 'consent', label: 'OK', required: true },
] }] };

test('form schema: required, conditional, number and consent rules', () => {
  const s = buildFormSchema(def);
  const bad = s.safeParse({ hasDate: 'Yes', guests: '', email: 'x', consent: false });
  const paths = bad.error.issues.map((i) => i.path[0]);
  assert.deepEqual(paths.sort(), ['consent', 'email', 'eventDate', 'guests'].sort());
  assert.equal(bad.error.issues.find((i) => i.path[0] === 'guests').message, 'Guests is required');
  assert.ok(s.safeParse({ hasDate: 'No', guests: '20', email: 'a@b.ie', consent: true }).success, 'hidden conditional field is ignored');
  assert.ok(!s.safeParse({ hasDate: 'No', guests: '0', email: 'a@b.ie', consent: true }).success, 'min respected');
  assert.ok(!s.safeParse({ hasDate: 'No', guests: '5', email: 'a@b.ie', consent: true, eircode: 'XYZ' }).success, 'optional eircode validated when present');
});

test('visibility + value picking drop hidden and unknown fields', () => {
  assert.equal(isFieldVisible(def.steps[0].fields[1], { hasDate: 'No' }), false);
  assert.deepEqual(pickFormValues(def, { hasDate: 'No', eventDate: '2027-01-01', guests: '5', hack: 1 }), { hasDate: 'No', guests: '5' });
});

test('Eircode pattern', () => {
  for (const ok of ['Y35 F4C2', 'D6W XY12', 'a65f4e2', 'T12 X5W8']) assert.match(ok, EIRCODE_RE);
  for (const bad of ['Y35 AB12', '12345', 'B12 F4C2']) assert.doesNotMatch(bad, EIRCODE_RE);
});

test('VAT and totals match the current store (23%)', () => {
  assert.equal(incVat(10999, 23), 13529);
  assert.deepEqual(basketTotals([{ unitPriceExVatCents: 550, qty: 10 }, { unitPriceExVatCents: 10999, qty: 1 }], 23), { subtotalExVat: 16499, vat: 3795, total: 20294, vatRate: 23, currency: 'EUR' });
  assert.equal(formatEUR(13529), '€135.29');
});

test('hire date: 48h notice rounds to the next whole day, blackout dates rejected', () => {
  const now = new Date('2026-11-25T10:00:00Z');
  assert.equal(earliestHireDate(now, 48), '2026-11-28');
  assert.match(validateHireDate('2026-11-26', { now, leadHours: 48 }), /notice/);
  assert.equal(validateHireDate('2026-11-28', { now, leadHours: 48 }), null);
  assert.match(validateHireDate('2026-12-25', { now, leadHours: 48, blackoutDates: ['2026-12-25'] }), /closed/);
});

test('checkout + pay-online schemas', () => {
  const ok = { firstName: 'A', lastName: 'B', email: 'a@b.ie', phone: '087 123 4567', address1: 'x', town: 'Wexford', county: 'Wexford', eircode: 'Y35 F4C2', terms: true };
  assert.ok(checkoutSchema.safeParse(ok).success);
  assert.ok(!checkoutSchema.safeParse({ ...ok, terms: false }).success);
  assert.ok(!checkoutSchema.safeParse({ ...ok, county: 'Atlantis' }).success);
  const pay = payOnlineSchema({ minAmountCents: 1000, maxAmountCents: 5000000 });
  const base = { reference: 'aio123', name: 'A', email: 'a@b.ie', phone: '087 123 4567', address: 'x', town: 'y', county: 'Cork', eircode: 'T12 X5W8' };
  assert.equal(pay.parse({ ...base, amount: '10' }).reference, 'AIO123');
  assert.ok(!pay.safeParse({ ...base, amount: '9.99' }).success);
  assert.ok(!pay.safeParse({ ...base, amount: '10.001' }).success);
});

test('block contract: defaults applied, unknown types and bad data rejected', () => {
  const b = parseBlock({ id: 'h', type: 'hero', data: { heading: 'Hi', media: 'm1' } });
  assert.equal(b.data.height, 'large');
  assert.deepEqual(b.data.ctas, []);
  assert.throws(() => parseBlock({ id: 'x', type: 'carouselOfDoom', data: {} }));
  assert.throws(() => parseBlock({ id: 'h', type: 'hero', data: { heading: '' } }));
  assert.ok(BLOCK_TYPES.length >= 20);
});
