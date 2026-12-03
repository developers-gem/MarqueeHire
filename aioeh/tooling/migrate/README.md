# Prototype migration (marqueehire.ie → CMS collections)

This is the Phase 2 prototype of the importer described in `docs/plan/04 §I.5`. It produces the JSON collections the API serves today. Phase 3 points the same transforms at MongoDB.

1. **Fetch raw sources** into an untrusted-data folder (`RAW_DIR`). This was done with `curl` from the public site:
   - `api/products_1.json`, `api/products_2.json` from `/wp-json/wc/store/v1/products?per_page=100&page=N`
   - `api/cats.json` from `/wp-json/wc/store/v1/products/categories`
   - `api/posts.json` from `/wp-json/wp/v2/posts?per_page=100&_embed=wp:featuredmedia`, and `api/pages.json` from `/wp-json/wp/v2/pages?per_page=100`
   - `html/home_<path>.html` for the rendered landing pages and galleries, and `html/testimonials/<slug>.html` for each testimonial
2. Run `RAW_DIR=... npm run migrate:extract` to write categories, products, posts (including 4 news items that were WP pages), testimonials (39), galleries (7), jobs, legal, image pools and `media-manifest.json`.
3. Run `npm run migrate:media` to download the originals and store WebP masters (2400 px, or 1400 px for products) with dimensions, dominant colour and a blur placeholder in `media.json`.
4. Run `npm run migrate:redirects` to generate `redirects.json` from `docs/plan/url-inventory-and-redirect-map.csv`. Host-level rules (apex → www) are excluded because they belong at the DNS/CDN layer.

Hand-authored CMS content (page block layouts, menus, settings, forms, FAQs and alt-text overrides) lives in `data/content/`.
