# Frontend developer guide

The whole project is **one Next.js 16 application** (App Router, React 19, plain JavaScript with JSDoc where it helps, Tailwind CSS v4). The website, the CMS admin and the API live in the same codebase, are built with one `next build` and run as one process. There is no separate React, Vite or Express application.

| | Website | CMS admin |
|---|---|---|
| URL space | `/`, every CMS path, typed routes | `/admin/*` |
| Next.js routes | `src/app/(site)/…` (own root layout) | `src/app/(cms)/admin/…` (own root layout) |
| UI code | `src/web/` | `src/admin/` |
| Rendering | Server components load data and build metadata; client views (`'use client'`) render it (SSR + hydration) | Client screens rendered inside the `(cms)` layout; data via TanStack Query |
| Data | In-process calls to the API (`src/web/lib/api/server.js`), no network hop; the browser calls `/api/v1/public` | Management API `/api/*` with a Bearer token held in memory |
| Forms | React Hook Form + the shared Zod form builder (`#shared/forms`) | `SchemaForm`, generated from the shared Zod/JSON schemas (`/api/schemas`) |
| Tests | Vitest + Testing Library (`tests/components`), Playwright e2e (`tests/e2e`) | Playwright e2e (`admin`, `sweep`, `integration`) |

## Directory map

```
src/proxy.js                 Next.js proxy (runs before every page): dotfile 404s, staging noindex/basic-auth,
                             legacy WordPress redirects (CMS rules + patterns, one hop), trailing-slash 301,
                             per-request CSP nonce + security headers, redirect-hit reporting
src/instrumentation.js       server start-up hook → src/server/startup.js (DB, email check, payment reconciliation)
src/app/
  (site)/layout.js           website root layout: <html>, metadata defaults, consent defaults script (nonce), <Shell>
  (site)/page.js, [...slug]  CMS pages (any path the CMS knows; unknown → not-found.js with status 404)
  (site)/<typed routes>      product-hire, product-hire/[category], product/[slug], news, news/[slug], gallery,
                             gallery/[slug], testimonials, careers/[slug], real-events/[slug], basket, checkout,
                             order/[number]/confirmation, pay-online, pay-online/confirmation, pay/[token], search, sitemap
  (site)/not-found.js        404 page (also reports the path to the 404 monitor); error.js = 500 page
  (cms)/layout.js            CMS root layout (admin styles, providers, noindex)
  (cms)/admin/login …        sign-in, forgot/reset password
  (cms)/admin/(app)/…        authenticated screens; layout.js wraps them in <RequireAuth>, each page in <Guard perm>
  api/[...path]/route.js     the API (see BACKEND.md)
  media/[...path]/route.js   media delivery; healthz, sitemap.xml, robots.txt route handlers
src/web/
  pages/cms-page.js          server component for CMS pages (load → metadata → <CmsPageView>)
  views/*.jsx                client views, one per typed route (ProductView, CheckoutView, …) + ErrorViews
  blocks/                    CMS section renderers: BlockRenderer maps block.type → component
  components/layout/         Shell, Header (mega menu), MobileNav, Footer, AnnouncementBar, CookieConsent, SearchDialog…
  components/catalogue/      product/category cards, add-to-basket, CatalogueBrowser (filters/facets/sort), BasketSummary
  components/forms/          DynamicForm (renders any CMS form definition)
  components/ui/             Img, Price, Pagination (crawlable links), Breadcrumbs, Carousel, Lightbox, Button, Icon…
  components/JsonLd.jsx      structured data (<script type="application/ld+json">)
  hooks/                     basket (client state; server is the source of truth), site (bootstrap data context)
  lib/server-data.js         getRoot (bootstrap), loadCmsPage, readProps, orNotFound → notFound()
  lib/next-seo.js            seo(): title/description/canonical/robots/OG/Twitter → Next.js Metadata; CMS SEO overrides
  lib/seo.js                 JSON-LD builders (LocalBusiness, Product, Article, FAQPage, BreadcrumbList…)
  lib/router.jsx             NavLink, useLocation, Form, useSubmit, useNavigation on top of next/navigation
  lib/catalogue-params.js    catalogue query parsing shared by server pages and client views
  lib/api/services.js        makeServices(http): one function per website endpoint (browser + server use the same code)
  lib/api/server.js          in-process transport for server components (GETs memoised per request with React cache)
src/admin/
  providers.jsx              QueryClient + AuthProvider
  lib/nav.jsx                Link, NavLink, useNavigate, useParams, useSearchParams, useBlocker — /admin-prefixed wrappers
  lib/api.js, lib/auth.jsx   axios with Bearer access token + silent refresh; session state, can('module.action')
  components/                layout (AdminLayout, RequireAuth, Guard, AdminNotFound), schema (SchemaForm, TipTap), media, ui
  pages/                     Dashboard, Pages + PageEditor, Collections, Site, Ops, Sales, PaymentsAdmin, Admin, Login…
src/shared/                  Zod contracts shared by the browser, the server components and the API (import '#shared/…')
```

## Website

### Routing
- **Typed routes** are folders under `src/app/(site)/`. Each `page.js` follows the same pattern:
  ```js
  const load = async (props) => { const { params, searchParams } = await readProps(props); return orNotFound(await api.x(params.slug)); };
  export async function generateMetadata(props) { const d = await load(props); return seo({ root: await getRoot(), title: d.title, path: …, jsonLd: … }); }
  export default async function Page(props) { const d = await load(props); return <><XView data={d} /><JsonLd items={…} /></>; }
  ```
  `load` is memoised, so metadata and page share one API call.
- **Everything else** goes to `[...slug]`, which loads the CMS page for that path. Editors can create pages at any URL without a code change; unknown paths render `not-found.js` with status 404.
- **Trailing slashes** match the old WordPress site (`trailingSlash: true`); the proxy issues a 301 for non-slash URLs (Next.js on its own would use 308).
- Client-side navigation is Next's: `<Link>` from `next/link` (or `src/web/lib/router.jsx` helpers). Never use a plain `<a>` for internal links.

### Adding a CMS section type
1. Add its Zod schema to `src/shared/blocks.js`. The admin editor form is generated from it automatically.
2. Add a renderer component and register it in `src/web/blocks/BlockRenderer.jsx` (`REGISTRY`).
3. Add an e2e or component test if the block is interactive.

### Adding a typed route
1. Create `src/app/(site)/<route>/page.js` (server: load + `generateMetadata` + JSON-LD).
2. Create `src/web/views/<Name>View.jsx` (`'use client'`) for the UI.
3. Add the endpoint to `src/web/lib/api/services.js` if it is new. The contract test checks it matches a real API route.

### Data, caching and SEO rules
- Pages are rendered per request (`dynamic = 'force-dynamic'`): every response carries a fresh CSP nonce, and CMS edits are visible on the next request. Server components call the API in-process, so a page render costs database queries but no HTTP hops; the API's in-memory cache is cleared on every publish.
- Every page's `generateMetadata` must call `seo({...})` from `lib/next-seo.js`. This gives unique titles, canonicals, OG and Twitter tags, and lets the CMS SEO panel override values. `npm run seo:validate` fails on missing or duplicate tags.
- Images: always `<Img media={…}>` (dimensions, `srcset`, lazy loading; `priority` for the LCP image). Never use a bare `<img>` for CMS media.
- No content strings in code: text comes from the CMS (pages, settings, menus, forms). Code holds only UI microcopy and fallbacks.

### Security on the website
- **Nonce CSP:** `src/proxy.js` creates a nonce per request, sets it on the request's CSP header (Next.js stamps it on its own scripts) and in `x-nonce`. Any new inline `<script>` must read the nonce with `(await headers()).get('x-nonce')` in a server component (see `(site)/layout.js`). Third-party scripts are loaded by nonce'd code (CookieConsent).
- Rich text from the CMS is already sanitised by the API. Render it with `<RichText html>` only.

## CMS admin

- Screens are App Router pages under `src/app/(cms)/admin/(app)/`, each a thin wrapper: `<Guard perm="products.read"><Collections …/></Guard>`. The actual screens live in `src/admin/pages/`.
- Navigation inside the admin uses `src/admin/lib/nav.jsx` (paths are written relative to `/admin`, e.g. `navigate('/pages/123')`). `useBlocker` warns about unsaved changes on link clicks and tab close.
- **Generic collections:** a new collection needs:
  - a model;
  - a Zod schema in `src/shared/cms.js` (`collectionSchemas`, plus `COLLECTION_META` for list columns, filters and permission);
  - one line in `src/server/routes/collections.routes.js`.

  The admin list, edit form, search, filters, reorder, duplicate and preview then work without admin code (`/admin/c/<collection>`).
- **Permissions:** use `can('products.publish')` to show or hide actions. Never rely on the UI alone; the API enforces every permission.
- **Security:** the admin is served from the site origin; the proxy adds `frame-ancestors 'none'`, `X-Frame-Options: DENY` and `X-Robots-Tag: noindex`. The refresh cookie is `Path=/api/auth`, SameSite=Strict.
- **Responsive:** tables sit in `overflow-x-auto` containers and tab rows scroll. The sweep e2e checks 390 px and 768 px.

## Commands
| Command | What |
|---|---|
| `npm run dev` | Website + admin + API with hot reload on http://localhost:3000 |
| `npm run build` / `npm start` | Production build / run it |
| `npm run test:components` | Vitest component and unit tests |
| `npm run test:e2e` | Playwright suites against a running build (QA-REPORT.md) |
| `npm run seo:validate` | Head tags, schema and SSR check of every sitemap URL |
