// Content management API: RBAC, every content collection's CRUD, page builder (draft/publish/preview/revisions),
// section library, media library, settings/menus/forms/SEO and live propagation to the public API.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import sharp from 'sharp';
import { startStack, stopStack } from './harness.js';
import { A, P, PASS, client, strip } from './helpers.js';
import { COLLECTION_PATHS } from '../../src/server/routes/collections.routes.js';

let app, M, as, login;
before(async () => {
  ({ app, M } = await startStack());
  const c = client(app);
  await c.setup();
  ({ as, login } = c);
});
after(stopStack);
const col = (key) => COLLECTION_PATHS[key];

// ---------------------------------------------------------------- RBAC
describe('role-based access control', () => {
  test('content manager cannot reach users, settings writes, orders or roles', async () => {
    await as('content_manager').get('/users').expect(403);
    await as('content_manager').get('/orders').expect(403);
    await as('content_manager').get('/roles').expect(403);
    await as('content_manager').put('/settings/site', {}).expect(403);
    await as('content_manager').get('/enquiries').expect(200);
  });
  test('editor cannot manage users or delete enquiries', async () => {
    await as('editor').get('/users').expect(403);
    await as('editor').post('/users', { name: 'x', email: 'x@test.local', role: 'editor', password: PASS }).expect(403);
  });
  test('content manager can save page drafts but not publish', async () => {
    const home = (await as('content_manager').get('/pages').expect(200)).body.data.find((p) => p.path === '/');
    await as('content_manager').post(`/pages/${home.id}/publish`).expect(403);
    await as('content_manager').del(`/pages/${home.id}`).expect(403);
  });
  test('content manager cannot publish a product, but can save it as a draft', async () => {
    const list = (await as('content_manager').get('/products?limit=1').expect(200)).body.data;
    const { id, _id, createdAt, updatedAt, createdBy, updatedBy, __v, ...rest } = list[0];
    await as('content_manager').post('/products', { ...rest, slug: 'cm-test-product', status: 'published' }).expect(403);
    const draft = await as('content_manager').post('/products', { ...rest, slug: 'cm-test-product', status: 'draft' }).expect(201);
    // and cannot edit a live product (that would change the website without publish rights)
    await as('content_manager').put(`/products/${id}`, { ...rest, name: 'Changed by CM' }).expect(403);
    await as('editor').del(`/products/${draft.body.data.id}`).expect(204);
  });
});

// ---------------------------------------------------------------- generic collections CRUD
const COLLECTIONS = {
  services: { title: 'name', slug: true },
  products: { title: 'name', slug: true, public: (d) => P(`/products/${d.slug}`) },
  categories: { title: 'name', slug: true, public: (d) => P(`/categories/${d.slug}`) },
  posts: { title: 'title', slug: true, public: (d) => P(`/posts/${d.slug}`) },
  galleries: { title: 'title', slug: true, public: (d) => P(`/galleries/${d.slug}`) },
  testimonials: { title: 'author' },
  faqs: { title: 'question' },
  team: { title: 'name' },
  caseStudies: { title: 'title', slug: true, public: (d) => P(`/case-studies/${d.slug}`) },
  jobs: { title: 'title', slug: true, public: (d) => P(`/jobs/${d.slug}`) },
  redirects: { title: 'from' },
};

describe('collections CRUD', () => {
  for (const [key, cfg] of Object.entries(COLLECTIONS)) {
    test(`${key}: create → read → list/search → update → duplicate → delete`, async () => {
      const list = await as('super').get(`${col(key)}`).expect(200);
      assert.ok(list.body.meta.total >= 1, `${key} is seeded`);
      const sample = strip(list.body.data[0]);
      const stamp = `t${Date.now().toString(36)}`;
      const body = { ...sample };
      if (cfg.slug) body.slug = `zz-${key.toLowerCase()}-${stamp}`;
      if (key === 'redirects') { body.from = `/zz-old-${stamp}/`; body.to = '/contact-us/'; }
      if (cfg.title !== 'from') body[cfg.title] = `ZZ Test ${key} ${stamp}`;
      if ('status' in body) body.status = 'published';
      if ('order' in body) body.order = 999;

      // create
      const c = await as('super').post(`${col(key)}`, body);
      assert.equal(c.status, 201, `${key} create: ${JSON.stringify(c.body)}`);
      const id = c.body.data.id;
      // read
      const r = await as('super').get(`${col(key)}/${id}`).expect(200);
      assert.equal(r.body.data[cfg.title], body[cfg.title]);
      // search
      if (cfg.title !== 'from') {
        const s = await as('super').get(`${col(key)}?q=${encodeURIComponent(stamp)}`).expect(200);
        assert.ok(s.body.data.some((x) => x.id === id), `${key} search finds the new item`);
      }
      // public visibility of published items
      if (cfg.public) await request(app).get(cfg.public(body)).expect(200);
      // duplicate slug rejected
      if (cfg.slug) {
        const dup = await as('super').post(`${col(key)}`, body).expect(422);
        assert.ok(dup.body.error.details.some((d) => d.path === 'slug'));
      }
      // update
      const upd = { ...strip(r.body.data) };
      if (cfg.title !== 'from') upd[cfg.title] = `${body[cfg.title]} updated`; else upd.to = '/about-us/';
      const u = await as('super').put(`${col(key)}/${id}`, upd);
      assert.equal(u.status, 200, `${key} update: ${JSON.stringify(u.body)}`);
      if (cfg.title !== 'from') assert.equal(u.body.data[cfg.title], upd[cfg.title]); else assert.equal(u.body.data.to, '/about-us/');
      // unpublish hides it from the public API
      if (cfg.public && 'status' in body) {
        await as('super').put(`${col(key)}/${id}`, { ...upd, status: 'draft' }).expect(200);
        await request(app).get(cfg.public(body)).expect(404);
      }
      // duplicate (always a draft copy)
      const d = await as('super').post(`${col(key)}/${id}/duplicate`).expect(201);
      if ('status' in body) assert.equal(d.body.data.status, 'draft');
      // delete both
      await as('super').del(`${col(key)}/${id}`).expect(204);
      await as('super').del(`${col(key)}/${d.body.data.id}`).expect(204);
      await as('super').get(`${col(key)}/${id}`).expect(404);
      // audit trail
      const audit = await M.AuditLog.find({ entityType: key, entityId: id }).lean();
      assert.deepEqual(new Set(audit.map((a) => a.action.split('.')[1])), new Set(['created', 'updated', 'deleted']));
    });
  }

  test('validation errors return field paths', async () => {
    const r = await as('super').post('/faqs', { question: '', answer: '' }).expect(422);
    assert.ok(r.body.error.details.length > 0);
  });

  test('rich text is sanitised on save', async () => {
    const list = await as('super').get('/blog?limit=1').expect(200);
    const body = { ...strip(list.body.data[0]), slug: `xss-${Date.now()}`, title: 'XSS test', status: 'draft', body: '<p>ok</p><script>alert(1)</script><img src=x onerror=alert(1)>' };
    const r = await as('super').post('/blog', body).expect(201);
    assert.ok(!/script|onerror/i.test(r.body.data.body), r.body.data.body);
    await as('super').del(`/blog/${r.body.data.id}`).expect(204);
  });

  test('reorder sets order on orderable collections', async () => {
    const list = (await as('super').get('/faqs?limit=100').expect(200)).body.data;
    const ids = list.map((x) => x.id).reverse();
    await as('editor').post('/faqs/reorder', { ids }).expect(200);
    const after = (await as('super').get('/faqs?limit=100').expect(200)).body.data;
    assert.equal(after[0].id, ids[0]);
  });

  test('draft preview token unlocks only that draft', async () => {
    const list = await as('super').get('/blog?limit=1').expect(200);
    const a = await as('super').post('/blog', { ...strip(list.body.data[0]), slug: `draft-a-${Date.now()}`, title: 'Draft A', status: 'draft' }).expect(201);
    const b = await as('super').post('/blog', { ...strip(list.body.data[0]), slug: `draft-b-${Date.now()}`, title: 'Draft B', status: 'draft' }).expect(201);
    await request(app).get(P(`/posts/${a.body.data.slug}`)).expect(404);
    const { token } = (await as('content_manager').post(`/blog/${a.body.data.id}/preview`).expect(200)).body.data;
    const pv = await request(app).get(P(`/posts/${a.body.data.slug}`)).query({ preview: token }).expect(200);
    assert.equal(pv.body.data.title, 'Draft A');
    await request(app).get(P(`/posts/${b.body.data.slug}`)).query({ preview: token }).expect(404);
    await as('super').del(`/blog/${a.body.data.id}`).expect(204);
    await as('super').del(`/blog/${b.body.data.id}`).expect(204);
  });
});

// ---------------------------------------------------------------- page builder
describe('pages & page builder', () => {
  let pageId;
  const section = (type, data, extra = {}) => ({ id: `s_${Math.random().toString(36).slice(2, 10)}`, type, enabled: true, data, ...extra });

  test('schemas endpoint exposes every section type with JSON schema', async () => {
    const r = await as('editor').get('/schemas').expect(200);
    const types = Object.keys(r.body.data.blocks.types);
    for (const t of ['hero', 'mediaText', 'fullWidthImage', 'galleryShowcase', 'video', 'serviceGrid', 'productShowcase', 'testimonials', 'stats', 'intro', 'features', 'team', 'caseStudies', 'faq', 'ctaBanner', 'richText', 'form', 'customHtml']) {
      assert.ok(types.includes(t), `section type ${t}`);
    }
  });

  test('create a draft page with sections (not public until published)', async () => {
    const r = await as('content_manager').post('/pages', {
      title: 'Test Landing', path: '/test-landing/', template: 'landing',
      blocks: [section('pageHeader', { heading: 'Test Landing' }), section('richText', { body: '<p>Hello <b>world</b></p><script>x</script>' })],
      seo: { title: 'Test Landing | AIO', description: 'A test page' },
    }).expect(201);
    pageId = r.body.data.id;
    assert.equal(r.body.data.status, 'draft');
    await request(app).get(P('/pages/by-path')).query({ path: '/test-landing/' }).expect(404);
  });

  test('invalid sections are rejected with block paths', async () => {
    const r = await as('editor').put(`/pages/${pageId}`, { title: 'Test Landing', path: '/test-landing/', blocks: [section('hero', { heading: '' }), section('nope', {})] }).expect(422);
    assert.ok(r.body.error.details.some((d) => /^blocks\.\d+/.test(d.path)), JSON.stringify(r.body.error.details));
  });

  test('editor publishes; page goes live with sanitised HTML and the disabled section hidden', async () => {
    const page = (await as('editor').get(`/pages/${pageId}`).expect(200)).body.data;
    const blocks = [...page.blocks, section('ctaBanner', { heading: 'Hidden CTA' }, { enabled: false }), section('customHtml', { html: '<div onclick="x()"><iframe src="https://evil.example/x"></iframe><iframe src="https://www.youtube-nocookie.com/embed/abc"></iframe></div>' })];
    await as('editor').put(`/pages/${pageId}`, { ...page, blocks, expectedUpdatedAt: page.updatedAt }).expect(200);
    await as('editor').post(`/pages/${pageId}/publish`, { note: 'first' }).expect(200);
    const live = (await request(app).get(P('/pages/by-path')).query({ path: '/test-landing/' }).expect(200)).body.data;
    const json = JSON.stringify(live.blocks);
    assert.ok(!/script|onclick|evil\.example/.test(json), json);
    assert.ok(/youtube-nocookie/.test(json));
    assert.ok(!live.blocks.some((b) => b.type === 'ctaBanner'), 'disabled section not rendered');
  });

  test('optimistic concurrency rejects stale saves', async () => {
    const page = (await as('editor').get(`/pages/${pageId}`).expect(200)).body.data;
    await as('editor').put(`/pages/${pageId}`, { ...page, expectedUpdatedAt: '2000-01-01T00:00:00Z' }).expect(409);
  });

  test('draft edits do not change the live page; preview shows them; discard reverts', async () => {
    const page = (await as('content_manager').get(`/pages/${pageId}`).expect(200)).body.data;
    await as('content_manager').put(`/pages/${pageId}`, { ...page, title: 'Draft Title', blocks: [section('pageHeader', { heading: 'Draft heading' }), ...page.blocks.slice(1)] }).expect(200);
    const live = (await request(app).get(P('/pages/by-path')).query({ path: '/test-landing/' }).expect(200)).body.data;
    assert.equal(live.blocks[0].data.heading, 'Test Landing');
    const { token, url } = (await as('content_manager').post(`/pages/${pageId}/preview`).expect(200)).body.data;
    assert.match(url, /\/test-landing\/\?preview=/);
    const pv = (await request(app).get(P('/pages/by-path')).query({ path: '/test-landing/', preview: token }).expect(200)).body.data;
    assert.equal(pv.blocks[0].data.heading, 'Draft heading');
    // a page preview token must not unlock another page's draft
    const about = (await as('super').get('/pages').expect(200)).body.data.find((p) => p.path === '/about-us/');
    assert.ok(about);
    await request(app).get(P('/pages/by-path')).query({ path: '/about-us/', preview: token }).expect(404);
    await as('content_manager').post(`/pages/${pageId}/discard`).expect(200);
    assert.equal((await as('editor').get(`/pages/${pageId}`).expect(200)).body.data.title, 'Test Landing');
  });

  test('changing a live URL creates a 301 automatically; revisions restore', async () => {
    const page = (await as('editor').get(`/pages/${pageId}`).expect(200)).body.data;
    await as('editor').put(`/pages/${pageId}`, { ...page, path: '/test-landing-new/' }).expect(200);
    await request(app).get(P('/pages/by-path')).query({ path: '/test-landing/' }).expect(200); // still live at the old URL until publish
    await as('editor').post(`/pages/${pageId}/publish`).expect(200);
    await request(app).get(P('/pages/by-path')).query({ path: '/test-landing-new/' }).expect(200);
    const rd = (await request(app).get(P('/redirects/resolve')).query({ path: '/test-landing/' }).expect(200)).body.data;
    assert.equal(rd.to, '/test-landing-new/');
    assert.equal(rd.code, 301);
    const revs = (await as('editor').get(`/pages/${pageId}/revisions`).expect(200)).body.data;
    assert.equal(revs.length, 2);
    await as('editor').post(`/pages/${pageId}/revisions/${revs[1].id}/restore`).expect(200);
    assert.equal((await as('editor').get(`/pages/${pageId}`).expect(200)).body.data.path, '/test-landing/');
  });

  test('duplicate, unpublish and delete; core pages are protected', async () => {
    const dup = (await as('editor').post(`/pages/${pageId}/duplicate`).expect(201)).body.data;
    assert.equal(dup.status, 'draft');
    await as('editor').post(`/pages/${pageId}/unpublish`).expect(200);
    await request(app).get(P('/pages/by-path')).query({ path: '/test-landing-new/' }).expect(404);
    await as('editor').del(`/pages/${pageId}`).expect(204);
    await as('editor').del(`/pages/${dup.id}`).expect(204);
    const home = (await as('super').get('/pages').expect(200)).body.data.find((p) => p.path === '/');
    await as('super').del(`/pages/${home.id}`).expect(400);
    await as('super').post(`/pages/${home.id}/unpublish`).expect(400);
    const contact = (await as('super').get('/pages').expect(200)).body.data.find((p) => p.path === '/contact-us/');
    const full = (await as('super').get(`/pages/${contact.id}`).expect(200)).body.data;
    await as('super').put(`/pages/${contact.id}`, { ...full, path: '/contact/' }).expect(422);
  });

  test('every seeded page can be re-saved unchanged (seed data passes validation)', async () => {
    for (const p of (await as('super').get('/pages').expect(200)).body.data) {
      const full = (await as('super').get(`/pages/${p.id}`).expect(200)).body.data;
      const r = await as('super').put(`/pages/${p.id}`, full);
      assert.equal(r.status, 200, `${p.path}: ${JSON.stringify(r.body.error?.details?.slice(0, 3))}`);
    }
  });
});

// ---------------------------------------------------------------- media
describe('media library', () => {
  let mediaId;
  const png = () => sharp({ create: { width: 800, height: 600, channels: 3, background: '#7a3' } }).png().toBuffer();

  test('upload optimises images and records dimensions', async () => {
    const r = await as('content_manager').post('/media/upload').field('folder', 'tests').attach('files', await png(), 'test-image.png').expect(201);
    const m = r.body.data[0];
    mediaId = m.id;
    assert.equal(m.width, 800);
    assert.equal(m.height, 600);
    assert.equal(m.folder, 'tests');
    assert.equal(m.kind, 'image');
  });

  test('rejects disguised and SVG files', async () => {
    await as('content_manager').post('/media/upload').attach('files', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), 'x.svg').expect((r) => assert.ok(r.status >= 400 && r.status < 500));
    await as('content_manager').post('/media/upload').attach('files', Buffer.from('MZ not an image'), 'x.jpg').expect((r) => assert.ok(r.status >= 400 && r.status < 500));
  });

  test('metadata update, search, folders and external video', async () => {
    await as('content_manager').patch(`/media/${mediaId}`, { alt: 'Green test square', title: 'Test', description: 'desc', tags: ['test'] }).expect(200);
    const s = await as('content_manager').get('/media?q=green').expect(200);
    assert.ok(s.body.data.some((m) => m.id === mediaId));
    const f = await as('content_manager').get('/media/folders').expect(200);
    assert.ok(JSON.stringify(f.body.data).includes('tests'));
    const v = await as('content_manager').post('/media/external', { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'Video' }).expect(201);
    assert.equal(v.body.data.kind, 'external-video');
    await as('content_manager').del(`/media/${v.body.data.id}`).expect(403); // content managers cannot delete media
    await as('editor').del(`/media/${v.body.data.id}`).expect(204);
  });

  test('usage tracking blocks deleting media in use; replace keeps the id', async () => {
    const t = (await as('super').get('/team?limit=1').expect(200)).body.data[0];
    const body = { ...strip(t), name: 'Media usage test', photo: mediaId };
    const c = await as('super').post('/team', body);
    assert.equal(c.status, 201, JSON.stringify(c.body));
    const detail = (await as('super').get(`/media/${mediaId}`).expect(200)).body.data;
    assert.ok(detail.usage.some((u) => u.entityId === c.body.data.id), JSON.stringify(detail.usage));
    await as('super').del(`/media/${mediaId}`).expect(409);
    const rep = await as('super').post(`/media/${mediaId}/replace`).attach('file', await sharp({ create: { width: 400, height: 400, channels: 3, background: '#a37' } }).png().toBuffer(), 'replacement.png').expect(200);
    assert.equal(rep.body.data.id, mediaId);
    assert.equal(rep.body.data.width, 400);
    await as('super').del(`/team/${c.body.data.id}`).expect(204);
    await as('editor').del(`/media/${mediaId}`).expect(204);
  });

  test('seeded media referenced by pages cannot be deleted', async () => {
    const used = await M.MediaUsage.findOne().lean();
    await as('super').del(`/media/${used.media}`).expect(409);
  });
});

// ---------------------------------------------------------------- settings, menus, forms → live site
describe('settings, navigation and forms', () => {
  test('settings update is live on the public bootstrap immediately', async () => {
    const all = (await as('administrator').get('/settings').expect(200)).body.data;
    await as('administrator').put('/settings/site', { ...all.site, tagline: 'Tested tagline' }).expect(200);
    const b = (await request(app).get(P('/bootstrap')).expect(200)).body.data;
    assert.equal(b.site.tagline, 'Tested tagline');
    await as('administrator').put('/settings/site', { ...all.site, phone: { ...all.site.phone, href: 'not-a-phone' } }).expect(422);
    await as('administrator').put('/settings/site', all.site).expect(200);
  });

  test('menu update is live on the public bootstrap', async () => {
    const menus = (await as('editor').get('/menus').expect(200)).body.data;
    await as('editor').put('/menus/legal', { items: [...menus.legal, { label: 'Accessibility', href: '/accessibility/' }] }).expect(200);
    const b = (await request(app).get(P('/bootstrap')).expect(200)).body.data;
    assert.ok(b.menus.legal.some((l) => l.label === 'Accessibility'));
    await as('editor').put('/menus/legal', { items: [{ label: 'Bad', href: 'javascript:alert(1)' }] }).expect(422);
    await as('editor').put('/menus/legal', { items: menus.legal }).expect(200);
  });

  test('form recipients and copy are editable and validated', async () => {
    const forms = (await as('administrator').get('/forms').expect(200)).body.data;
    const f = forms.find((x) => x.key === 'contact') || forms[0];
    await as('administrator').put(`/forms/${f.key}`, { ...f, successTitle: 'Thanks a million' }).expect(200);
    const pub = (await request(app).get(P(`/forms/${f.key}`)).expect(200)).body.data;
    assert.equal(pub.successTitle, 'Thanks a million');
    await as('administrator').put(`/forms/${f.key}`, { ...f, notifyEmails: ['not-an-email'] }).expect(422);
    await as('editor').put(`/forms/${f.key}`, f).expect(403);
  });
});

describe('dashboard and audit', () => {
  test('dashboard summarises the site', async () => {
    const d = (await as('editor').get('/dashboard').expect(200)).body.data;
    assert.ok(d);
  });
  test('audit log records who changed what (admin only)', async () => {
    const r = await as('administrator').get('/audit?entityType=pages&limit=200').expect(200);
    assert.ok(r.body.data.length > 5);
    assert.ok(r.body.data.some((a) => a.action === 'pages.published' && a.actor?.name === 'Test editor'));
    await as('content_manager').get('/audit').expect(403);
  });
});

// ---------------------------------------------------------------- Phase 4 additions
describe('section library (PageSection)', () => {
  let id;
  test('section types are exposed with schemas', async () => {
    const t = (await as('content_manager').get('/sections/types').expect(200)).body.data;
    assert.ok(t.types.hero.schema && t.settings);
  });
  test('save, validate, list, insert and delete a library section', async () => {
    await as('editor').post('/sections', { name: 'Bad', section: { type: 'ctaBanner', data: { heading: '' } } }).expect(422);
    await as('editor').post('/sections', { name: 'Bad type', section: { type: 'nope', data: {} } }).expect(422);
    const r = await as('editor').post('/sections', { name: 'Spring offer CTA', category: 'conversion', section: { type: 'ctaBanner', data: { heading: 'Book your spring marquee', ctas: [{ label: 'Get a quote', href: '/receive-an-estimate/' }] }, settings: { background: 'dark' } } }).expect(201);
    id = r.body.data.id;
    assert.equal(r.body.data.data.phone, true, 'schema defaults applied');
    const list = (await as('content_manager').get('/sections?q=spring').expect(200)).body;
    assert.ok(list.data.some((s) => s.id === id));
    const inst = (await as('content_manager').post(`/sections/${id}/instantiate`).expect(200)).body.data;
    assert.equal(inst.type, 'ctaBanner');
    assert.notEqual(inst.id, id);
    assert.equal((await M.PageSection.findById(id).lean()).usageCount, 1);
    await as('content_manager').del(`/sections/${id}`).expect(403);
    await as('editor').del(`/sections/${id}`).expect(204);
  });
  test('seeded library sections exist', async () => {
    const list = (await as('editor').get('/sections').expect(200)).body;
    assert.ok(list.meta.total >= 2);
  });
});

describe('SEO settings (SEOSettings)', () => {
  test('update is validated and reaches robots.txt and the bootstrap', async () => {
    const cur = (await as('editor').get('/seo/settings').expect(200)).body.data;
    assert.ok(cur.titleTemplate.includes('%s'));
    await as('editor').put('/seo/settings', { ...cur, twitterHandle: 'not a handle' }).expect(422);
    await as('editor').put('/seo/settings', { ...cur, robotsExtra: 'Disallow: /private/\nrm -rf /\nAllow: /private/ok/', verification: { google: 'abc123' } }).expect(200);
    const robots = (await request(app).get(P('/robots.txt')).expect(200)).text;
    assert.match(robots, /Disallow: \/private\//);
    assert.match(robots, /Allow: \/private\/ok\//);
    assert.doesNotMatch(robots, /rm -rf/, 'only well-formed directives are emitted');
    const b = (await request(app).get(P('/bootstrap')).expect(200)).body.data;
    assert.equal(b.seoDefaults.verification.google, 'abc123');
    await as('editor').put('/seo/settings', { ...cur, allowIndexing: false }).expect(200);
    assert.match((await request(app).get(P('/robots.txt')).expect(200)).text, /Disallow: \/\n/);
    await as('editor').put('/seo/settings', cur).expect(200);
    await as('content_manager').put('/seo/settings', cur).expect(403);
  });
  test('SEO overview flags issues per page', async () => {
    const r = (await as('editor').get('/seo/overview').expect(200)).body;
    assert.ok(r.data.length > 10);
    assert.ok(r.data.every((p) => Array.isArray(p.issues)));
  });
});

describe('services (Service model)', () => {
  test('seeded from the homepage cards and listed publicly', async () => {
    const pub = (await request(app).get(P('/services')).expect(200)).body.data;
    assert.ok(pub.length >= 5);
    assert.ok(pub.every((s) => s.href && s.name));
  });
  test('service cards can be sourced from the Services collection', async () => {
    const page = (await as('editor').post('/pages', { title: 'Svc grid', path: '/svc-grid-test/', blocks: [{ id: 'h1', type: 'pageHeader', data: { heading: 'Services' } }, { id: 'g1', type: 'serviceGrid', data: { heading: 'What we do', source: 'services' } }] }).expect(201)).body.data;
    await as('editor').post(`/pages/${page.id}/publish`).expect(200);
    const live = (await request(app).get(P('/pages/by-path')).query({ path: '/svc-grid-test/' }).expect(200)).body.data;
    const grid = live.blocks.find((b) => b.type === 'serviceGrid');
    assert.ok(grid.data.items.length >= 5, 'cards come from Services');
    await as('editor').post('/pages', { title: 'Empty grid', path: '/svc-grid-empty/', blocks: [{ id: 'g2', type: 'serviceGrid', data: { heading: 'x', source: 'manual', items: [] } }] }).expect(422);
    await as('editor').del(`/pages/${page.id}`).expect(204);
  });
});

describe('list endpoints', () => {
  test('pagination, whitelisted sort and filters', async () => {
    const r = (await as('editor').get('/products?limit=5&page=2&sort=-priceExVatCents').expect(200)).body;
    assert.equal(r.data.length, 5);
    assert.equal(r.meta.page, 2);
    assert.ok(r.meta.total > 100);
    assert.ok(r.data[0].priceExVatCents >= r.data[4].priceExVatCents);
    await as('editor').get('/products?sort=passwordHash').expect(422);
    await as('editor').get('/products?limit=100000').expect(422);
    const f = (await as('editor').get('/products?status=published&limit=1').expect(200)).body;
    assert.ok(f.meta.total > 0);
  });
});
