import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wordpressPatternRedirect as r } from '../../src/shared/redirects.js';

const rules = { '/shop/': { to: '/product-hire/', code: 301 }, '/category/blog/': { to: '/news/', code: 301 }, '/testimonial/': { to: '/testimonials/', code: 301 }, '/gone/': { to: null, code: 410 } };
const lookup = (p) => rules[p];

test('paginated listings keep their page number (single hop through the base rule)', () => {
  assert.deepEqual(r('/news/page/3/', lookup), { to: '/news/?page=3', code: 301, rule: 'wp-pagination' });
  assert.equal(r('/shop/page/2/', lookup).to, '/product-hire/?page=2');
  assert.equal(r('/category/blog/page/2/', lookup).to, '/news/?page=2');
  assert.equal(r('/product-hire/chairs/page/2', lookup).to, '/product-hire/chairs/?page=2');
});
test('non-paginated targets drop the page number; page 1 has no parameter', () => {
  assert.equal(r('/testimonial/page/4/', lookup).to, '/testimonials/');
  assert.equal(r('/news/page/1/', lookup).to, '/news/');
  assert.equal(r('/page/2/', lookup).to, '/news/');
});
test('410 bases stay gone; date archives go to news; other paths untouched', () => {
  assert.equal(r('/gone/page/2/', lookup).code, 410);
  for (const p of ['/2019/', '/2019/05/', '/2019/05/14/']) assert.equal(r(p, lookup).to, '/news/');
  for (const p of ['/news/', '/2019-review/', '/product/page-turner/', '/1999x/', '/2019/13/']) assert.equal(r(p, lookup), null, p);
});
