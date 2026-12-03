// Operations API: public enquiry capture, enquiry management (status, assignment, follow-ups, notes, history,
// export, GDPR delete), quotes (totals, send, accept), customers, orders, payments, users & roles.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { startStack, stopStack } from './harness.js';
import { A, P, PASS, client } from './helpers.js';

let app, M, as, login, tokens;
before(async () => {
  ({ app, M } = await startStack());
  const c = client(app);
  await c.setup();
  ({ as, login, tokens } = c);
});
after(stopStack);

const visitor = {
  name: 'Siobhán Murphy', email: 'Siobhan@Example.com', phone: '087 765 4321', eventType: 'Wedding', eventLocation: 'Enniscorthy, Co. Wexford',
  eventDate: '2027-06-19', guestCount: 140, marqueeRequirements: '12m x 24m clearspan, sail cloth if possible', additionalRequirements: 'Round tables, chiavari chairs, dance floor',
  message: 'We would love a site visit.', consent: true,
};

describe('public enquiry submission (POST /api/enquiries)', () => {
  let id;
  test('stores every field, links a customer and returns a reference', async () => {
    const r = await request(app).post(A('/enquiries')).send(visitor).expect(201);
    assert.match(r.body.data.reference, /^ENQ-\d{4}-\d{6}$/);
    const e = await M.Enquiry.findOne({ number: r.body.data.reference }).lean();
    id = String(e._id);
    for (const k of ['name', 'phone', 'eventType', 'eventLocation', 'guestCount', 'marqueeRequirements', 'additionalRequirements', 'message']) assert.equal(e[k], visitor[k], k);
    assert.equal(e.email, 'siobhan@example.com');
    assert.equal(e.eventDate.toISOString().slice(0, 10), '2027-06-19');
    assert.equal(e.status, 'new');
    assert.ok(e.consentAt && e.purgeAt, 'consent recorded, retention date set');
    assert.ok(e.customer);
    assert.equal(e.history[0].type, 'created');
    assert.ok(await M.Outbox.exists({ template: 'enquiry-notification' }));
  });
  test('validation: consent, email, phone and date are required/checked', async () => {
    const r = await request(app).post(A('/enquiries')).send({ ...visitor, consent: false, email: 'nope', phone: 'abc', eventDate: '19/06/2027' }).expect(422);
    const paths = r.body.error.details.map((d) => d.path);
    for (const p of ['consent', 'email', 'phone', 'eventDate']) assert.ok(paths.includes(p), p);
  });
  test('honeypot submissions are accepted silently and not stored', async () => {
    const before = await M.Enquiry.countDocuments();
    await request(app).post(A('/enquiries')).send({ ...visitor, company_website: 'http://spam' }).expect(201);
    assert.equal(await M.Enquiry.countDocuments(), before);
  });
  test('the same customer is reused for repeat enquiries', async () => {
    await request(app).post(A('/enquiries')).send({ ...visitor, eventType: 'Party / celebration', email: 'siobhan@example.com' }).expect(201);
    assert.equal(await M.Customer.countDocuments({ email: 'siobhan@example.com' }), 1);
    const c = await M.Customer.findOne({ email: 'siobhan@example.com' }).lean();
    assert.equal(c.stats.enquiries, 2);
  });
  test('HTML in fields is stored as text and never interpreted (no script execution path)', async () => {
    const r = await request(app).post(A('/enquiries')).send({ ...visitor, name: '<img src=x onerror=alert(1)>', email: 'xss@example.com' }).expect(201);
    const e = await M.Enquiry.findOne({ number: r.body.data.reference }).lean();
    assert.equal(e.name, '<img src=x onerror=alert(1)>');
    const res = await as('administrator').get(`/enquiries/${e._id}`).expect(200);
    assert.match(res.headers['content-type'], /application\/json/);
  });

  describe('admin management', () => {
    test('list with filters, search and status counts', async () => {
      const r = (await as('administrator').get('/enquiries?status=new&q=enniscorthy').expect(200)).body;
      assert.ok(r.data.some((e) => e.id === id));
      assert.ok(r.meta.byStatus.new >= 2);
      const none = (await as('administrator').get('/enquiries?eventType=Festival%20%2F%20show').expect(200)).body;
      assert.ok(!none.data.some((e) => e.id === id));
      await as('administrator').get('/enquiries?status=bogus').expect(422);
    });
    test('assign to staff (emails the assignee) and filter by assignee', async () => {
      const staff = (await as('content_manager').get('/users/staff').expect(200)).body.data;
      const editor = staff.find((u) => u.email === 'editor@test.local');
      await as('content_manager').patch(`/enquiries/${id}`, { assignee: editor.id }).expect(403);
      const r = (await as('administrator').patch(`/enquiries/${id}`, { assignee: editor.id, status: 'contacted' }).expect(200)).body.data;
      assert.equal(r.assignee.name, 'Test editor');
      assert.equal(r.status, 'contacted');
      assert.ok(await M.Outbox.exists({ template: 'enquiry-assigned', to: 'editor@test.local' }));
      const mine = (await as('administrator').get(`/enquiries?assignee=${editor.id}`).expect(200)).body;
      assert.ok(mine.data.every((e) => e.assignee?.id === editor.id));
      await as('administrator').patch(`/enquiries/${id}`, { assignee: '0123456789abcdef01234567' }).expect(422);
      await as('administrator').patch(`/enquiries/${id}`, { number: 'HACK' }).expect(422);
    });
    test('notes and follow-ups (due/overdue tracking)', async () => {
      await as('administrator').post(`/enquiries/${id}/notes`, { text: 'Called — site visit booked' }).expect(201);
      const yesterday = new Date(Date.now() - 86400_000).toISOString();
      const fu = (await as('administrator').post(`/enquiries/${id}/follow-ups`, { dueAt: yesterday, note: 'Send brochure' }).expect(201)).body.data;
      const overdue = (await as('administrator').get('/enquiries?followUp=overdue').expect(200)).body;
      assert.ok(overdue.data.some((e) => e.id === id));
      assert.ok(overdue.meta.followUpsDue >= 1);
      await as('administrator').patch(`/enquiries/${id}/follow-ups/${fu[0]._id}`, { done: true }).expect(200);
      const e = await M.Enquiry.findById(id).lean();
      assert.equal(e.nextFollowUpAt, null);
      assert.equal(e.followUps[0].doneBy, 'Test administrator');
    });
    test('history records every change in order', async () => {
      const h = (await as('administrator').get(`/enquiries/${id}/history`).expect(200)).body.data;
      const types = h.map((x) => x.type).reverse();
      for (const t of ['created', 'status', 'assigned', 'note', 'follow_up', 'follow_up_done']) assert.ok(types.includes(t), t);
      assert.ok(h.find((x) => x.type === 'assigned').byName === 'Test administrator');
    });
    test('CSV export is formula-injection safe and security-logged', async () => {
      await request(app).post(A('/enquiries')).send({ ...visitor, name: '=HYPERLINK("http://x","y")', email: 'csv@example.com' }).expect(201);
      const r = await as('administrator').get('/enquiries/export.csv?q=csv@example.com').expect(200);
      assert.match(r.headers['content-type'], /text\/csv/);
      assert.match(r.headers['content-disposition'], /attachment/);
      assert.ok(r.text.includes(`'=HYPERLINK`));
      assert.ok(r.text.split('\r\n')[0].includes('Marquee requirements'));
      assert.ok(await M.AuditLog.exists({ action: 'enquiries.exported', category: 'security' }));
      await as('editor').get('/enquiries/export.csv').expect(403);
    });
    test('staff can log phone enquiries', async () => {
      const r = (await as('administrator').post('/enquiries/manual', { name: 'Walk In', source: 'walk-in', eventType: 'Corporate event', guestCount: 300 }).expect(201)).body.data;
      assert.equal(r.source, 'walk-in');
      assert.equal(r.status, 'new');
    });
    test('GDPR delete', async () => {
      const r = await request(app).post(A('/enquiries')).send({ ...visitor, email: 'forget-me@example.com' }).expect(201);
      const e = await M.Enquiry.findOne({ number: r.body.data.reference }).lean();
      await as('content_manager').del(`/enquiries/${e._id}`).expect(403);
      await as('administrator').del(`/enquiries/${e._id}`).expect(204);
      await as('administrator').get(`/enquiries/${e._id}`).expect(404);
    });

    describe('quotes', () => {
      let qid;
      test('draft from enquiry, server-side totals, client totals ignored', async () => {
        const q = (await as('administrator').post('/quotes/from-enquiry', { enquiry: id }).expect(201)).body.data;
        qid = q.id;
        assert.match(q.number, /^Q-\d{4}-\d{6}$/);
        assert.equal(q.enquiry.id, id);
        assert.ok(q.customer);
        assert.equal(q.status, 'draft');
        const body = { title: 'Wedding marquee — 140 guests', items: [{ description: '12m x 24m clearspan marquee', qty: 1, unitPriceCents: 450000, vatRate: 23 }, { description: 'Chiavari chairs', qty: 140, unitPriceCents: 450, vatRate: 23 }], discountCents: 10000, depositPct: 25, totals: { totalCents: 1 } };
        const u = (await as('administrator').put(`/quotes/${qid}`, body).expect(200)).body.data;
        // 450000 + 63000 = 513000; −10000 → 503000; VAT 23% = 115690; total 618690; deposit 25% = 154673
        assert.equal(u.totals.subtotalCents, 513000);
        assert.equal(u.totals.netCents, 503000);
        assert.equal(u.totals.vatCents, 115690);
        assert.equal(u.totals.totalCents, 618690);
        assert.equal(u.totals.depositCents, 154673);
        await as('administrator').put(`/quotes/${qid}`, { title: 'x', items: [] }).expect(422);
      });
      test('send emails the customer and moves the enquiry to quoted', async () => {
        await as('content_manager').post(`/quotes/${qid}/send`, {}).expect(403);
        const q = (await as('administrator').post(`/quotes/${qid}/send`, { message: 'Delighted to quote!' }).expect(200)).body.data;
        assert.equal(q.status, 'sent');
        assert.ok(await M.Outbox.exists({ template: 'quote', to: 'siobhan@example.com' }));
        const e = await M.Enquiry.findById(id).lean();
        assert.equal(e.status, 'quoted');
        assert.equal(e.quoteValueCents, 618690);
        assert.ok(e.history.some((h) => h.type === 'quote'));
      });
      test('editing a sent quote returns it to draft; accepting marks the enquiry won and locks the quote', async () => {
        const cur = (await as('administrator').get(`/quotes/${qid}`).expect(200)).body.data;
        const edited = (await as('administrator').put(`/quotes/${qid}`, { title: cur.title, items: cur.items, discountCents: 0, depositPct: 25 }).expect(200)).body.data;
        assert.equal(edited.status, 'draft');
        await as('administrator').post(`/quotes/${qid}/status`, { status: 'accepted' }).expect(409);
        await as('administrator').post(`/quotes/${qid}/send`, {}).expect(200);
        await as('administrator').post(`/quotes/${qid}/status`, { status: 'accepted' }).expect(200);
        assert.equal((await M.Enquiry.findById(id).lean()).status, 'won');
        await as('administrator').put(`/quotes/${qid}`, { title: 'x', items: cur.items }).expect(409);
        await as('administrator').del(`/quotes/${qid}`).expect(409);
        const rev = (await as('administrator').post(`/quotes/${qid}/duplicate`).expect(201)).body.data;
        assert.equal(rev.status, 'draft');
        await as('administrator').del(`/quotes/${rev.id}`).expect(204);
      });
      test('sent quotes past validity expire automatically', async () => {
        const q = (await as('administrator').post('/quotes', { enquiry: id, title: 'Old', items: [{ description: 'x', qty: 1, unitPriceCents: 1000 }] }).expect(201)).body.data;
        await as('administrator').post(`/quotes/${q.id}/send`, {}).expect(200);
        await M.Quote.updateOne({ _id: q.id }, { $set: { validUntil: '2000-01-01' } });
        assert.equal((await as('administrator').get(`/quotes/${q.id}`).expect(200)).body.data.status, 'expired');
        const list = (await as('administrator').get(`/quotes?enquiry=${id}`).expect(200)).body;
        assert.ok(list.meta.total >= 2);
      });
    });

    describe('customers', () => {
      test('customer detail aggregates enquiries and quotes; CRUD and GDPR', async () => {
        const c = await M.Customer.findOne({ email: 'siobhan@example.com' }).lean();
        const d = (await as('administrator').get(`/customers/${c._id}`).expect(200)).body.data;
        assert.ok(d.enquiries.length >= 2 && d.quotes.length >= 1);
        await as('content_manager').put(`/customers/${c._id}`, { name: 'x', email: c.email }).expect(403);
        const u = (await as('administrator').put(`/customers/${c._id}`, { name: 'Siobhán Murphy', email: c.email, phone: '087 765 4321', company: 'Murphy Weddings', tags: ['wedding', 'vip'] }).expect(200)).body.data;
        assert.deepEqual(u.tags, ['wedding', 'vip']);
        const list = (await as('content_manager').get('/customers?tag=vip').expect(200)).body;
        assert.equal(list.data[0].email, 'siobhan@example.com');
        const n = (await as('administrator').post('/customers', { name: 'New Co', email: 'newco@example.com' }).expect(201)).body.data;
        await as('administrator').post('/customers', { name: 'Dup', email: 'newco@example.com' }).expect(422);
        await as('administrator').post(`/customers/${n.id}/notes`, { text: 'Prefers email' }).expect(201);
        await as('administrator').del(`/customers/${n.id}`).expect(204);
      });
    });
  });
});

describe('website form submissions feed the same enquiry system', () => {
  test('estimate form → structured enquiry', async () => {
    const r = await request(app).post(P('/forms/estimate/submissions')).send({ eventType: 'Wedding', guests: '120', hasDate: 'Yes', eventDate: '2027-08-01', days: '1', venue: 'Rosslare', marqueeRequirements: 'Pagoda', additionalRequirements: 'Heaters', name: 'Form User', phone: '0871234567', email: 'form@example.com', address: 'Main St, Rosslare', eircode: 'Y35 F4C2', message: 'Looking forward to hearing from you', consent: true }).expect(201);
    const e = await M.Enquiry.findById(r.body.data.id).lean();
    assert.equal(e.source, 'estimate');
    assert.equal(e.eventLocation, 'Rosslare');
    assert.equal(e.guestCount, 120);
    assert.equal(e.marqueeRequirements, 'Pagoda');
    assert.equal(e.additionalRequirements, 'Heaters');
  });
});

describe('orders and payments', () => {
  test('order workflow with allowed transitions only', async () => {
    const o = await M.Order.create({ number: 'AIO-T-0001', customer: { firstName: 'Jo', lastName: 'Bloggs', email: 'jo@example.com', phone: '0870000000' }, address: { line1: '1 Main St', town: 'Wexford', county: 'Wexford' }, items: [], hireDate: '2027-06-01', fulfilment: 'collection', totals: { total: 1000, vat: 187, vatRate: 23 }, statusHistory: [{ status: 'pending_confirmation', at: new Date() }] });
    const id = String(o._id);
    const d = (await as('administrator').get(`/orders/${id}`).expect(200)).body.data;
    assert.deepEqual(d.nextStatuses, ['confirmed', 'unavailable', 'cancelled']);
    assert.equal(d.viewToken, undefined, 'customer view token is never exposed');
    await as('administrator').patch(`/orders/${id}/status`, { status: 'returned' }).expect(409);
    await as('administrator').patch(`/orders/${id}/status`, { status: 'teleported' }).expect(422);
    await as('administrator').patch(`/orders/${id}/status`, { status: 'confirmed', note: 'All set', notifyCustomer: true }).expect(200);
    assert.ok(await M.Outbox.exists({ template: 'order-confirmed', to: 'jo@example.com' }));
    await as('administrator').post(`/orders/${id}/notes`, { text: 'Van booked' }).expect(201);
    await as('editor').patch(`/orders/${id}/status`, { status: 'ready' }).expect(403);
    const list = (await as('administrator').get('/orders?status=confirmed').expect(200)).body;
    assert.ok(list.data.some((x) => x.id === id));
  });
  test('checkout orders are linked to a customer record', async () => {
    const agent = request.agent(app);
    const pkg = await M.Product.findOne({ slug: 'home-party-packages-20-people' }).lean();
    await agent.post(P('/basket/items')).send({ productId: pkg._id, qty: 1 }).expect(201);
    const d = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);
    await agent.put(P('/basket/hire')).send({ hireDate: d, fulfilment: 'collection' }).expect(200);
    const r = await agent.post(P('/checkout')).send({ firstName: 'Cara', lastName: 'Doyle', email: 'cara@example.com', phone: '087 111 2222', address1: '2 Main St', town: 'Wexford', county: 'Wexford', eircode: 'Y35 F4C2', terms: true }).expect(201);
    const o = await M.Order.findOne({ number: r.body.data.orderNumber }).lean();
    assert.ok(o.customerId);
    const c = (await as('administrator').get(`/customers/${o.customerId}`).expect(200)).body.data;
    assert.equal(c.orders.length, 1);
    await as('administrator').del(`/customers/${o.customerId}`).expect(409);
  });
  test('payments are read-only', async () => {
    const r = await as('administrator').get('/payments').expect(200);
    assert.ok(r.body.meta.succeeded);
    await as('administrator').post('/payments', {}).expect(404);
    await as('editor').get('/payments').expect(403);
  });
});

describe('users, roles and permissions', () => {
  test('user CRUD with password policy and duplicate email check', async () => {
    await as('administrator').post('/users', { name: 'Weak', email: 'weak@test.local', role: 'editor', password: 'short' }).expect(422);
    const c = await as('administrator').post('/users', { name: 'New Editor', email: 'new.editor@test.local', role: 'editor', password: PASS }).expect(201);
    await as('administrator').post('/users', { name: 'Dup', email: 'new.editor@test.local', role: 'editor', password: PASS }).expect(422);
    const t = await login('new.editor@test.local', PASS);
    await request(app).get(A('/pages')).set('Authorization', `Bearer ${t}`).expect(200);
    await as('administrator').put(`/users/${c.body.data.id}`, { name: 'New Editor', email: 'new.editor@test.local', role: 'content_manager', status: 'active' }).expect(200);
    await request(app).get(A('/pages')).set('Authorization', `Bearer ${t}`).expect(401);
    assert.ok(await M.AuditLog.exists({ action: 'users.access_changed', category: 'security' }));
    const list = (await as('administrator').get('/users?role=content_manager').expect(200)).body;
    assert.ok(list.data.every((u) => u.role === 'content_manager'));
    assert.ok(list.data.every((u) => !('passwordHash' in u)));
    await as('administrator').del(`/users/${c.body.data.id}`).expect(204);
  });
  test('Super Admin protections', async () => {
    await as('administrator').post('/users', { name: 'Sneaky', email: 'sneaky@test.local', role: 'super_admin', password: PASS }).expect(403);
    const supers = (await as('super').get('/users?role=super_admin').expect(200)).body.data;
    assert.equal(supers.length, 1);
    await as('super').put(`/users/${supers[0].id}`, { name: supers[0].name, email: supers[0].email, role: 'editor', status: 'active' }).expect(400);
    await as('super').del(`/users/${supers[0].id}`).expect(400);
    await as('administrator').put(`/users/${supers[0].id}`, { name: 'x', email: supers[0].email, role: 'super_admin', status: 'active' }).expect(403);
  });
  test('permission catalogue and custom roles end to end', async () => {
    const cat = (await as('administrator').get('/permissions').expect(200)).body.data;
    assert.ok(cat.permissions.length >= 96);
    assert.ok(cat.permissions.some((p) => p.id === 'quotes.publish'));
    await as('administrator').post('/roles', { name: 'Blogger', permissions: ['posts.read'] }).expect(403);
    await as('super').post('/roles', { name: 'Blogger', permissions: ['not.real'] }).expect(422);
    const role = (await as('super').post('/roles', { name: 'Blogger', permissions: ['dashboard.read', 'posts.read', 'posts.write'] }).expect(201)).body.data;
    await as('super').post('/users', { name: 'Blog Writer', email: 'blogger@test.local', role: role.id, password: PASS }).expect(201);
    const t = await login('blogger@test.local', PASS);
    await request(app).get(A('/blog')).set('Authorization', `Bearer ${t}`).expect(200);
    await request(app).get(A('/products')).set('Authorization', `Bearer ${t}`).expect(403);
    await as('super').put(`/roles/${role.id}`, { name: 'Blogger', permissions: ['dashboard.read'] }).expect(200);
    await request(app).get(A('/blog')).set('Authorization', `Bearer ${t}`).expect(403);
    await as('super').del(`/roles/${role.id}`).expect(409);
    await as('super').put('/roles/super_admin', { name: 'Super Admin', permissions: ['dashboard.read'] }).expect(400);
    await as('super').del('/roles/editor').expect(400);
  });
});

describe('dashboard and audit', () => {
  test('dashboard counts are filtered by permission', async () => {
    const admin = (await as('administrator').get('/dashboard').expect(200)).body.data;
    assert.ok(admin.counts.enquiriesNew >= 1);
    assert.ok(admin.latestEnquiries[0].number);
    const editor = (await as('editor').get('/dashboard').expect(200)).body.data;
    assert.equal(editor.counts.enquiriesNew, null);
    assert.equal(editor.counts.ordersPending, null);
  });
  test('audit and security log', async () => {
    const sec = (await as('administrator').get('/audit?category=security&limit=200').expect(200)).body.data;
    assert.ok(sec.some((a) => a.action === 'auth.login'));
    assert.ok(sec.some((a) => a.action === 'permission.denied'));
    const ops = (await as('administrator').get('/audit?entityType=enquiries&limit=200').expect(200)).body.data;
    assert.ok(ops.some((a) => a.action === 'enquiries.updated'));
    await as('content_manager').get('/audit').expect(403);
  });
});
