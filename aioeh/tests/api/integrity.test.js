// Data integrity: the seeded/migrated database has no broken references, and the checker really detects each kind.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, stopStack } from './harness.js';
import { checkIntegrity } from '../../scripts/check-integrity.js';

let M;
before(async () => ({ M } = await startStack()));
after(stopStack);

test('migrated content: every cross-collection reference resolves', async () => {
  const { problems } = await checkIntegrity();
  assert.deepEqual(problems, []);
});

test('the checker detects broken references of every kind', async () => {
  const cat = await M.ProductCategory.findOne().lean();
  await M.Product.create({ _id: 'prd_int1', name: 'Integrity probe', slug: 'integrity-probe', categories: ['cat_missing'], image: 'm_missing01', status: 'draft' });
  await M.Payment.create({ reference: 'AIO999', amountCents: 100, currency: 'EUR', status: 'succeeded', purpose: 'reference', order: 'ord_missing', provider: 'sandbox', viewToken: 'x' }).catch((e) => assert.fail(e.message));
  await M.Menu.updateOne({ _id: 'footer' }, { $push: { 'items.0.items': { label: 'Ghost', href: '/no-such-page-zz/' } } });
  await M.User.create({ email: 'orphan@test.local', name: 'Orphan', role: 'role_missing', passwordHash: 'x', status: 'active' });
  const { problems } = await checkIntegrity();
  const has = (re) => assert.ok(problems.some((p) => re.test(p)), `expected ${re} in:\n${problems.join('\n')}`);
  has(/products: prd_int1 .* missing category cat_missing/);
  has(/products: prd_int1 \(integrity-probe\) → missing media m_missing01/);
  has(/payments: .* missing order ord_missing/);
  has(/menus: footer: "Ghost" → \/no-such-page-zz\//);
  has(/users: orphan@test.local → missing role role_missing/);
  assert.ok(cat);
});
