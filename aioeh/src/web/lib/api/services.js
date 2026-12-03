// @ts-check
/**
 * Centralised API services — every component and page uses these, never raw URLs.
 * `makeServices(http)` binds them to a transport with an axios-like interface:
 *   - browser: axios → same-origin /api/v1 (client.js)            → exported below
 *   - server components: in-process call into the API app (server.js) → no network hop, identical responses
 */
import { http as browserHttp, unwrap, unwrapWithMeta } from './client.js';

export function makeServices(http) {

  const contentApi = {
  bootstrap: () => http.get('/public/bootstrap').then(unwrap),
  page: (path, preview) => http.get('/public/pages/by-path', { params: { path, ...(preview ? { preview } : {}) } }).then(unwrap),
  faqs: (group) => http.get('/public/faqs', { params: { group } }).then(unwrap),
  search: (q) => http.get('/public/search', { params: { q } }).then(unwrap),
  sitemap: () => http.get('/public/sitemap').then(unwrap),
};

  const catalogueApi = {
  categories: () => http.get('/public/categories').then(unwrap),
  category: (slug) => http.get(`/public/categories/${encodeURIComponent(slug)}`).then(unwrap),
  /** @param {{category?: string, q?: string, sort?: string, page?: number, limit?: number, mode?: string, availability?: string, minPrice?: number, maxPrice?: number, facets?: boolean}} params */
  products: (params) => http.get('/public/products', { params }).then(unwrapWithMeta),
  product: (slug, preview) => http.get(`/public/products/${encodeURIComponent(slug)}`, { params: preview ? { preview } : {} }).then(unwrap),
};

  const postsApi = {
  list: (params) => http.get('/public/posts', { params }).then(unwrapWithMeta),
  get: (slug, preview) => http.get(`/public/posts/${encodeURIComponent(slug)}`, { params: preview ? { preview } : {} }).then(unwrap),
};

  const galleriesApi = {
  list: () => http.get('/public/galleries').then(unwrap),
  get: (slug) => http.get(`/public/galleries/${encodeURIComponent(slug)}`).then(unwrap),
};

  const testimonialsApi = { list: (params) => http.get('/public/testimonials', { params }).then(unwrap) };
  const jobsApi = {
  list: () => http.get('/public/jobs').then(unwrap),
  get: (slug) => http.get(`/public/jobs/${encodeURIComponent(slug)}`).then(unwrap),
};

  const formsApi = {
  get: (key) => http.get(`/public/forms/${encodeURIComponent(key)}`).then(unwrap),
  submit: (key, values) => http.post(`/public/forms/${encodeURIComponent(key)}/submissions`, values).then(unwrap),
};

  const basketApi = {
  get: () => http.get('/public/basket').then(unwrap),
  add: (productId, qty) => http.post('/public/basket/items', { productId, qty }).then(unwrap),
  update: (itemId, qty) => http.patch(`/public/basket/items/${itemId}`, { qty }).then(unwrap),
  remove: (itemId) => http.delete(`/public/basket/items/${itemId}`).then(unwrap),
  /** @param {{hireStart: string, hireEnd?: string, fulfilment: 'collection'|'delivery', county?: string}} hire */
  setHire: (hire) => http.put('/public/basket/hire', hire).then(unwrap),
  checkout: (details, idempotencyKey) => http.post('/public/checkout', details, { headers: { 'Idempotency-Key': idempotencyKey } }).then(unwrap),
  order: (number, token) => http.get(`/public/orders/${encodeURIComponent(number)}`, { params: { t: token } }).then(unwrap),
  payOrder: (number, token) => http.post(`/public/orders/${encodeURIComponent(number)}/pay`, {}, { params: { t: token } }).then(unwrap),
};

  const paymentsApi = {
  config: () => http.get('/public/payments/config').then(unwrap),
  start: (values, idempotencyKey) => http.post('/public/payments/reference', values, { headers: { 'Idempotency-Key': idempotencyKey } }).then(unwrap),
  request: (token) => http.get(`/public/payment-requests/${encodeURIComponent(token)}`).then(unwrap),
  payRequest: (token, idempotencyKey) => http.post(`/public/payment-requests/${encodeURIComponent(token)}/pay`, {}, { headers: { 'Idempotency-Key': idempotencyKey } }).then(unwrap),
  status: (id, token) => http.get(`/public/payments/${encodeURIComponent(id)}/status`, { params: { t: token } }).then(unwrap),
};

  const caseStudiesApi = {
  list: (params) => http.get('/public/case-studies', { params }).then(unwrap),
  get: (slug, preview) => http.get(`/public/case-studies/${encodeURIComponent(slug)}`, { params: preview ? { preview } : {} }).then(unwrap),
};
  return { contentApi, catalogueApi, postsApi, galleriesApi, testimonialsApi, jobsApi, formsApi, basketApi, paymentsApi, caseStudiesApi };
}

export const { contentApi, catalogueApi, postsApi, galleriesApi, testimonialsApi, jobsApi, formsApi, basketApi, paymentsApi, caseStudiesApi } = makeServices(browserHttp);
