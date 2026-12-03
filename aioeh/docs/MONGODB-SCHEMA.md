# MongoDB schema

> **Generated** from the Mongoose models by `npm run docs:schema`. Do not edit by hand: change the model in `src/server/models/` and regenerate.
> Run `npm run check:integrity` to verify every reference in a live database (see DATABASE.md).

Conventions:
- **Content** documents use readable string ids with a prefix (`prd_1427`, `m_ab12cd`, `page-home`), so migrated references stay stable.
- **Operational** records (users, enquiries, orders, payments…) use ObjectIds.
- Every content collection has `createdBy`, `updatedBy`, `createdAt` and `updatedAt`.
- Publishable content keeps `status` (`draft`/`published`). Pages keep a separate `draft` and `published` snapshot and a `pagerevisions` history.
- Money is stored in **integer cents** (`…Cents`), VAT rates as percentages.
- `Mixed` fields (page blocks, menu items, settings groups) are validated by the shared Zod schemas in `src/shared/` (`blocks.js`, `cms.js`) before they are saved.

## Relationships
```
ProductCategory 1─* Product (categories[])        Media 1─* everything with image/gallery/cover/photo/ogImage
Page 1─* PageRevision (page)                      Media 1─* MediaUsage (where each file is used; blocks deletion)
Role *─* Permission (permissions[])               User *─1 Role (role)            User 1─* RefreshToken (user, family = session)
Customer 1─* Enquiry (customer) 1─* Quote (enquiry, customer)
Customer 1─* Order (customerId) 1─* Payment (order) ; Order 0..1─1 Enquiry (enquiry, for items to be priced)
PaymentRequest (order | quote | enquiry, customer) 1─0..1 Payment (paymentRequest / payment)
Payment 1─* WebhookEvent (provider event id, dedupe)  Redirect (from → to: paths, one hop)  NotFoundHit (404 monitor)
```

## Website content

### Page — collection `pages`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `path` | String | yes |  |  |  | unique, max 300 chars, pattern |
| `title` | String | yes |  |  |  | max 200 chars |
| `template` | String |  | "standard" | standard, landing, collection, legal, catalogue, utility |  |  |
| `blocks` | Array<Mixed> |  | [] |  |  |  |
| `footerBlocks` | Array<Mixed> |  | [] |  |  |  |
| `seo` | Mixed |  | (generated) |  |  |  |
| `status` | String |  | "draft" | draft, published, unpublished |  | indexed |
| `published` | Mixed |  | null |  |  |  |
| `dirty` | Boolean |  | true |  |  |  |
| `version` | Number |  | 0 |  |  |  |
| `system` | Boolean |  | false |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"path":1}` unique · `{"status":1}` · `{"published.path":1}` · `{"title":"text","path":"text"}`

### PageRevision — collection `pagerevisions`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `page` | String |  |  |  | → Page | indexed |
| `version` | Number |  |  |  |  |  |
| `snapshot` | Mixed |  |  |  |  |  |
| `note` | String |  |  |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `createdByName` | String |  |  |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"page":1}` · `{"page":1,"version":-1}` unique

### PageSection — collection `pagesections`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `name` | String | yes |  |  |  | max 120 chars |
| `description` | String |  |  |  |  | max 300 chars |
| `type` | String | yes |  |  |  | indexed |
| `data` | Mixed |  | (generated) |  |  |  |
| `settings` | Mixed |  | (generated) |  |  |  |
| `category` | String |  | "general" |  |  | indexed, max 40 chars |
| `usageCount` | Number |  | 0 |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"type":1}` · `{"category":1}` · `{"name":"text","description":"text"}`

### Menu — collection `menus`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  |  | header, footer, legal |  |  |
| `items` | Array<Mixed> |  | [] |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

### Media — collection `media`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `kind` | String |  | "image" | image, video, external-video, document |  | indexed |
| `provider` | String |  | "local" | local, cloudinary, external |  |  |
| `file` | String |  |  |  |  |  |
| `publicId` | String |  |  |  |  |  |
| `url` | String |  |  |  |  |  |
| `mime` | String |  |  |  |  |  |
| `format` | String |  |  |  |  |  |
| `width` | Number |  |  |  |  | min 0 |
| `height` | Number |  |  |  |  | min 0 |
| `bytes` | Number |  |  |  |  | min 0 |
| `duration` | Number |  |  |  |  |  |
| `originalName` | String |  |  |  |  | max 255 chars |
| `alt` | String |  | "" |  |  | max 300 chars |
| `title` | String |  | "" |  |  | max 200 chars |
| `description` | String |  | "" |  |  | max 2000 chars |
| `folder` | String |  | "uploads" |  |  | indexed, max 80 chars |
| `tags` | Array<String> |  | [] |  |  |  |
| `blurDataUrl` | String |  |  |  |  |  |
| `dominantColor` | String |  |  |  |  |  |
| `focal.x` | Number |  |  |  |  |  |
| `focal.y` | Number |  |  |  |  |  |
| `legacyUrl` | String |  |  |  |  | indexed |
| `version` | Number |  | 1 |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"kind":1}` · `{"folder":1}` · `{"legacyUrl":1}` · `{"title":"text","alt":"text","description":"text","tags":"text","originalName":"text"}` · `{"createdAt":-1}`

### MediaUsage — collection `mediausages`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `media` | String |  |  |  | → Media | indexed |
| `entityType` | String |  |  |  |  |  |
| `entityId` | String |  |  |  |  |  |
| `label` | String |  |  |  |  |  |
| `path` | String |  |  |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |

**Indexes:** `{"media":1}` · `{"entityType":1,"entityId":1}`

### Service — collection `services`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `name` | String | yes |  |  |  | max 120 chars |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `summary` | String |  |  |  |  | max 300 chars |
| `description` | String |  | "" |  |  |  |
| `image` | String |  |  |  | → Media |  |
| `icon` | String |  | "marquee" |  |  |  |
| `href` | String |  |  |  |  | max 500 chars |
| `eventTypes` | Array<String> |  | [] |  |  |  |
| `featured` | Boolean |  | false |  |  | indexed |
| `order` | Number |  | 0 |  |  |  |
| `status` | String |  | "draft" | draft, published |  | indexed |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"featured":1}` · `{"status":1}` · `{"order":1}`

### Product — collection `products`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `name` | String | yes |  |  |  | max 140 chars |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `legacySlug` | String |  |  |  |  |  |
| `legacyId` | Number |  |  |  |  |  |
| `kind` | String |  | "item" | item, package |  |  |
| `categories` | Array<String> |  |  |  | → ProductCategory | indexed |
| `sku` | String |  |  |  |  | indexed, max 40 chars |
| `orderMode` | String |  | "online" | online, quote |  | indexed |
| `priceExVatCents` | Number |  | 0 |  |  | min 0 |
| `pricingUnit` | String |  | "item" | item, set, pack, hire, day, metre, sqm |  |  |
| `availability` | String |  | "available" | available, limited, on_request, unavailable |  | indexed |
| `availabilityNote` | String |  |  |  |  | max 160 chars |
| `caseSize` | Number |  |  |  |  |  |
| `minQty` | Number |  | 1 |  |  | min 1 |
| `maxQty` | Number |  |  |  |  | min 1 |
| `highlights` | Array<String> |  |  |  |  |  |
| `specifications` | Array<subdocument> |  | [] |  |  |  |
| `specifications[].label` | String |  |  |  |  | max 60 chars |
| `specifications[].value` | String |  |  |  |  | max 160 chars |
| `components` | Array<String> |  |  |  |  |  |
| `description` | String |  |  |  |  |  |
| `variants` | Array<Mixed> |  | [] |  |  |  |
| `image` | String |  |  |  | → Media |  |
| `gallery` | Array<String> |  | [] |  | → Media |  |
| `order` | Number |  | 0 |  |  |  |
| `status` | String |  | "published" | draft, published |  | indexed |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"categories":1}` · `{"sku":1}` · `{"orderMode":1}` · `{"availability":1}` · `{"status":1}` · `{"name":"text","sku":"text","highlights":"text"}` · `{"status":1,"categories":1,"order":1}` · `{"status":1,"priceExVatCents":1}`

### ProductCategory — collection `categories`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `name` | String | yes |  |  |  | max 120 chars |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `legacySlug` | String |  |  |  |  |  |
| `description` | String |  |  |  |  |  |
| `image` | String |  |  |  | → Media |  |
| `isPackages` | Boolean |  |  |  |  |  |
| `order` | Number |  | 0 |  |  | indexed |
| `status` | String |  | "published" | draft, published |  | indexed |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"order":1}` · `{"status":1}`

### Gallery — collection `galleries`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `title` | String | yes |  |  |  | max 140 chars |
| `eventType` | String |  |  |  |  | indexed |
| `description` | String |  |  |  |  |  |
| `cover` | String |  |  |  | → Media |  |
| `images` | Array<subdocument> |  | [] |  |  |  |
| `images[].media` | String |  |  |  | → Media |  |
| `images[].caption` | String |  |  |  |  |  |
| `order` | Number |  | 0 |  |  |  |
| `status` | String |  | "published" | draft, published |  | indexed |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"eventType":1}` · `{"status":1}`

### Testimonial — collection `testimonials`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `author` | String | yes |  |  |  | max 140 chars |
| `headline` | String |  |  |  |  | max 120 chars |
| `quote` | String | yes |  |  |  | max 3000 chars |
| `eventType` | String |  |  |  |  | indexed |
| `location` | String |  |  |  |  | max 80 chars |
| `featured` | Boolean |  |  |  |  | indexed |
| `order` | Number |  | 0 |  |  |  |
| `status` | String |  | "published" | draft, published |  | indexed |
| `legacySlug` | String |  |  |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"eventType":1}` · `{"featured":1}` · `{"status":1}`

### BlogPost — collection `posts`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `legacySlug` | String |  |  |  |  |  |
| `title` | String | yes |  |  |  | max 200 chars |
| `excerpt` | String |  |  |  |  | max 400 chars |
| `html` | String |  | "" |  |  |  |
| `image` | String |  |  |  | → Media |  |
| `gallery` | Array<String> |  | [] |  | → Media |  |
| `category` | String |  | "news" |  |  | indexed |
| `author` | String |  |  |  |  | max 120 chars |
| `status` | String |  | "draft" | draft, published |  | indexed |
| `publishedAt` | Date |  |  |  |  | indexed |
| `wordCount` | Number |  |  |  |  |  |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"category":1}` · `{"status":1}` · `{"publishedAt":1}` · `{"title":"text","excerpt":"text"}`

### FAQ — collection `faqs`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `question` | String | yes |  |  |  | max 300 chars |
| `answer` | String |  | "" |  |  |  |
| `group` | String |  | "general" |  |  | indexed |
| `order` | Number |  | 0 |  |  |  |
| `status` | String |  | "published" | draft, published |  | indexed |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"group":1}` · `{"status":1}`

### TeamMember — collection `teammembers`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `name` | String | yes |  |  |  | max 100 chars |
| `role` | String |  |  |  |  | max 100 chars |
| `photo` | String |  |  |  | → Media |  |
| `bio` | String |  |  |  |  | max 600 chars |
| `phone` | String |  |  |  |  | max 40 chars |
| `email` | String |  |  |  |  | max 120 chars |
| `order` | Number |  | 0 |  |  |  |
| `active` | Boolean |  | true |  |  | indexed |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"active":1}`

### CaseStudy — collection `casestudies`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `title` | String | yes |  |  |  | max 160 chars |
| `eventType` | String |  |  |  |  | indexed |
| `location` | String |  |  |  |  |  |
| `guests` | Number |  |  |  |  | min 0 |
| `eventDate` | String |  |  |  |  |  |
| `summary` | String |  |  |  |  |  |
| `body` | String |  |  |  |  |  |
| `cover` | String |  |  |  | → Media |  |
| `gallery` | Array<String> |  |  |  | → Media |  |
| `quote` | String |  |  |  |  |  |
| `quoteAuthor` | String |  |  |  |  |  |
| `status` | String |  | "draft" | draft, published |  | indexed |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"eventType":1}` · `{"status":1}`

### Job — collection `jobs`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `slug` | String | yes |  |  |  | unique, max 120 chars, pattern |
| `title` | String | yes |  |  |  |  |
| `location` | String |  |  |  |  |  |
| `type` | String |  |  |  |  |  |
| `summary` | String |  |  |  |  |  |
| `html` | String |  |  |  |  |  |
| `closingDate` | String |  |  |  |  |  |
| `postedAt` | Date |  |  |  |  |  |
| `status` | String |  | "published" | draft, published |  | indexed |
| `seo` | Mixed |  | (generated) |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"slug":1}` unique · `{"status":1}`

### Form — collection `forms`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `key` | String | yes |  |  |  | unique |
| `name` | String |  |  |  |  |  |
| `submitLabel` | String |  |  |  |  |  |
| `successTitle` | String |  |  |  |  |  |
| `successMessage` | String |  |  |  |  |  |
| `notifyEmails` | Array<String> |  |  |  |  |  |
| `autoresponder` | String |  |  |  |  |  |
| `retentionDays` | Number |  | 730 |  |  |  |
| `steps` | Array<Mixed> |  |  |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"key":1}` unique

### Redirect — collection `redirects`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | (generated) |  |  |  |
| `from` | String | yes |  |  |  | unique, max 400 chars, pattern |
| `to` | String |  |  |  |  | max 500 chars |
| `code` | Number |  | 301 | 301, 302, 410 |  |  |
| `match` | String |  | "exact" | exact, prefix |  |  |
| `note` | String |  |  |  |  |  |
| `source` | String |  | "manual" |  |  |  |
| `active` | Boolean |  | true |  |  | indexed |
| `hits` | Number |  | 0 |  |  |  |
| `lastHitAt` | Date |  |  |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"from":1}` unique · `{"active":1}`

### SEOSettings — collection `seo_settings`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | "seo" | seo |  |  |
| `titleTemplate` | String |  | "%s \| All in One Event Hire" |  |  | max 120 chars |
| `defaultTitle` | String |  |  |  |  | max 120 chars |
| `defaultDescription` | String |  |  |  |  | max 320 chars |
| `defaultOgImage` | String |  |  |  | → Media |  |
| `twitterHandle` | String |  |  |  |  |  |
| `allowIndexing` | Boolean |  | true |  |  |  |
| `robotsExtra` | String |  |  |  |  | max 2000 chars |
| `verification.google` | String |  |  |  |  |  |
| `verification.bing` | String |  |  |  |  |  |
| `organization.type` | String |  | "LocalBusiness" |  |  |  |
| `organization.priceRange` | String |  |  |  |  |  |
| `organization.areaServed` | Array<String> |  |  |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

### WebsiteSettings — collection `website_settings`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  | "site" | site |  |  |
| `site` | Mixed |  | (generated) |  |  |  |
| `header` | Mixed |  | (generated) |  |  |  |
| `footer` | Mixed |  | (generated) |  |  |  |
| `announcement` | Mixed |  | (generated) |  |  |  |
| `commerce` | Mixed |  | (generated) |  |  |  |
| `payments` | Mixed |  | (generated) |  |  |  |
| `tracking` | Mixed |  | (generated) |  |  |  |
| `consent` | Mixed |  | (generated) |  |  |  |
| `updatedBy` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

## Identity & access

### User — collection `users`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `email` | String | yes |  |  |  | unique, max 200 chars, pattern |
| `name` | String | yes |  |  |  | max 120 chars |
| `passwordHash` | String | yes |  |  |  | hidden by default |
| `role` | String | yes |  |  | → Role | indexed |
| `status` | String |  | "active" | active, disabled |  | indexed |
| `failedLogins` | Number |  | 0 |  |  |  |
| `lockedUntil` | Date |  |  |  |  |  |
| `lastLoginAt` | Date |  |  |  |  |  |
| `lastLoginIp` | String |  |  |  |  |  |
| `passwordChangedAt` | Date |  |  |  |  |  |
| `tokenVersion` | Number |  | 0 |  |  |  |
| `passwordReset` | Subdocument |  |  |  |  | hidden by default |
| `passwordReset[].tokenHash` | String |  |  |  |  |  |
| `passwordReset[].expiresAt` | Date |  |  |  |  |  |
| `passwordReset[].requestedAt` | Date |  |  |  |  |  |
| `passwordReset[].requestIp` | String |  |  |  |  |  |
| `createdBy` | ObjectId |  |  |  | → User |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"email":1}` unique · `{"role":1}` · `{"status":1}`

### Role — collection `roles`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  |  |  |  | pattern |
| `name` | String | yes |  |  |  | max 60 chars |
| `description` | String |  |  |  |  | max 300 chars |
| `permissions` | Array<String> |  | [] |  | → Permission |  |
| `system` | Boolean |  | false |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

### Permission — collection `permissions`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  |  |  |  | pattern |
| `module` | String | yes |  |  |  | indexed |
| `action` | String | yes |  | read, write, publish, delete |  |  |
| `label` | String |  |  |  |  |  |
| `description` | String |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"module":1}`

### RefreshToken — collection `refreshtokens`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `user` | ObjectId | yes |  |  | → User | indexed |
| `tokenHash` | String | yes |  |  |  | unique |
| `family` | String | yes |  |  |  | indexed |
| `expiresAt` | Date |  |  |  |  | indexed |
| `revokedAt` | Date |  |  |  |  |  |
| `revokedReason` | String |  |  |  |  |  |
| `replacedBy` | String |  |  |  |  |  |
| `ip` | String |  |  |  |  |  |
| `userAgent` | String |  |  |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"user":1}` · `{"tokenHash":1}` unique · `{"family":1}` · `{"expiresAt":1}` TTL 0s

### AuditLog — collection `auditlogs`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `category` | String |  | "content" | content, security, operations |  | indexed |
| `level` | String |  | "info" | info, warn, alert |  |  |
| `actor.id` | String |  |  |  |  |  |
| `actor.name` | String |  |  |  |  |  |
| `actor.email` | String |  |  |  |  |  |
| `action` | String | yes |  |  |  | indexed |
| `entityType` | String |  |  |  |  | indexed |
| `entityId` | String |  |  |  |  |  |
| `summary` | String |  |  |  |  |  |
| `changes` | Mixed |  |  |  |  |  |
| `ip` | String |  |  |  |  |  |
| `userAgent` | String |  |  |  |  |  |
| `requestId` | String |  |  |  |  |  |
| `at` | Date |  | (generated) |  |  | indexed |
| `_id` | ObjectId |  |  |  |  |  |

**Indexes:** `{"category":1}` · `{"action":1}` · `{"entityType":1}` · `{"at":1}` TTL 730 days · `{"entityType":1,"entityId":1,"at":-1}` · `{"actor.id":1,"at":-1}`

## Sales & operations

### Enquiry — collection `enquiries`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `number` | String |  |  |  |  | unique |
| `source` | String |  | "estimate" | estimate, contact, careers, api, phone, email, walk-in, order |  | indexed |
| `formKey` | String |  |  |  |  | indexed |
| `status` | String |  | "new" | new, contacted, quoted, won, lost, spam, archived |  | indexed |
| `name` | String | yes |  |  |  | max 120 chars |
| `email` | String |  |  |  |  | indexed, max 200 chars, pattern |
| `phone` | String |  |  |  |  | max 30 chars |
| `eventType` | String |  |  |  |  | indexed, max 60 chars |
| `eventLocation` | String |  |  |  |  | max 200 chars |
| `eircode` | String |  |  |  |  | max 10 chars |
| `eventDate` | Date |  |  |  |  | indexed |
| `guestCount` | Number |  |  |  |  | min 1 |
| `marqueeRequirements` | String |  |  |  |  | max 2000 chars |
| `additionalRequirements` | String |  |  |  |  | max 2000 chars |
| `message` | String |  |  |  |  | max 5000 chars |
| `data` | Mixed |  | (generated) |  |  |  |
| `customer` | ObjectId |  |  |  | → Customer | indexed |
| `assignee` | ObjectId |  |  |  | → User | indexed |
| `followUps` | Array<subdocument> |  | [] |  |  |  |
| `followUps[].dueAt` | Date | yes |  |  |  |  |
| `followUps[].note` | String |  |  |  |  | max 500 chars |
| `followUps[].assignee` | ObjectId |  |  |  | → User |  |
| `followUps[].done` | Boolean |  | false |  |  |  |
| `followUps[].doneAt` | Date |  |  |  |  |  |
| `followUps[].doneBy` | String |  |  |  |  |  |
| `followUps[].createdBy` | String |  |  |  |  |  |
| `followUps[].createdAt` | Date |  | (generated) |  |  |  |
| `followUps[]._id` | ObjectId |  |  |  |  |  |
| `nextFollowUpAt` | Date |  |  |  |  | indexed |
| `notes` | Array<subdocument> |  | [] |  |  |  |
| `notes[].text` | String |  |  |  |  | max 4000 chars |
| `notes[].by` | String |  |  |  |  |  |
| `notes[].byName` | String |  |  |  |  |  |
| `notes[].at` | Date |  | (generated) |  |  |  |
| `history` | Array<subdocument> |  | [] |  |  |  |
| `history[].at` | Date |  | (generated) |  |  |  |
| `history[].type` | String | yes |  | created, status, assigned, note, follow_up, follow_up_done, updated, quote, email |  |  |
| `history[].by` | String |  |  |  |  |  |
| `history[].byName` | String |  |  |  |  |  |
| `history[].summary` | String |  |  |  |  |  |
| `history[].from` | Mixed |  |  |  |  |  |
| `history[].to` | Mixed |  |  |  |  |  |
| `aioReference` | String |  |  |  |  | indexed, max 40 chars |
| `quoteValueCents` | Number |  |  |  |  | min 0 |
| `consentAt` | Date |  |  |  |  |  |
| `meta.ipHash` | String |  |  |  |  |  |
| `meta.userAgent` | String |  |  |  |  |  |
| `meta.referrer` | String |  |  |  |  |  |
| `meta.page` | String |  |  |  |  |  |
| `meta.utm` | Mixed |  |  |  |  |  |
| `meta.legacyId` | String |  |  |  |  | indexed |
| `purgeAt` | Date |  |  |  |  | indexed |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"number":1}` unique · `{"source":1}` · `{"formKey":1}` · `{"status":1}` · `{"email":1}` · `{"eventType":1}` · `{"eventDate":1}` · `{"customer":1}` · `{"assignee":1}` · `{"nextFollowUpAt":1}` · `{"aioReference":1}` · `{"meta.legacyId":1}` · `{"purgeAt":1}` TTL 0s · `{"createdAt":-1}` · `{"status":1,"createdAt":-1}` · `{"name":"text","email":"text","phone":"text","message":"text","eventLocation":"text","aioReference":"text","number":"text"}`

### Customer — collection `customers`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `name` | String | yes |  |  |  | max 120 chars |
| `email` | String | yes |  |  |  | unique, max 200 chars, pattern |
| `phone` | String |  |  |  |  | max 30 chars |
| `company` | String |  |  |  |  | max 120 chars |
| `address.line1` | String |  |  |  |  |  |
| `address.line2` | String |  |  |  |  |  |
| `address.town` | String |  |  |  |  |  |
| `address.county` | String |  |  |  |  |  |
| `address.eircode` | String |  |  |  |  |  |
| `tags` | Array<String> |  | [] |  |  | indexed |
| `marketingConsent` | Boolean |  | false |  |  |  |
| `notes` | String |  |  |  |  | max 4000 chars |
| `source` | String |  | "staff" | enquiry, order, staff, import |  |  |
| `stats.enquiries` | Number |  | 0 |  |  |  |
| `stats.quotes` | Number |  | 0 |  |  |  |
| `stats.orders` | Number |  | 0 |  |  |  |
| `stats.lastActivityAt` | Date |  |  |  |  |  |
| `staffNotes` | Array<subdocument> |  | [] |  |  |  |
| `staffNotes[].text` | String |  |  |  |  | max 4000 chars |
| `staffNotes[].by` | String |  |  |  |  |  |
| `staffNotes[].byName` | String |  |  |  |  |  |
| `staffNotes[].at` | Date |  | (generated) |  |  |  |
| `createdBy` | ObjectId |  |  |  | → User |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"email":1}` unique · `{"tags":1}` · `{"name":"text","email":"text","company":"text","phone":"text"}` · `{"stats.lastActivityAt":-1}`

### Quote — collection `quotes`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `number` | String |  |  |  |  | unique |
| `enquiry` | ObjectId |  |  |  | → Enquiry | indexed |
| `customer` | ObjectId |  |  |  | → Customer | indexed |
| `title` | String | yes |  |  |  | max 160 chars |
| `status` | String |  | "draft" | draft, sent, accepted, declined, expired |  | indexed |
| `eventDate` | String |  |  |  |  |  |
| `validUntil` | String |  |  |  |  | indexed |
| `items` | Array<subdocument> |  | [] |  |  |  |
| `items[].description` | String | yes |  |  |  | max 300 chars |
| `items[].qty` | Number | yes |  |  |  | min 0.01 |
| `items[].unitPriceCents` | Number | yes |  |  |  | min 0 |
| `items[].vatRate` | Number |  | 23 |  |  | min 0 |
| `items[].product` | String |  |  |  | → Product |  |
| `discountCents` | Number |  | 0 |  |  | min 0 |
| `depositPct` | Number |  | 0 |  |  | min 0 |
| `totals` | Mixed |  |  |  |  |  |
| `notes` | String |  |  |  |  |  |
| `internalNotes` | String |  |  |  |  |  |
| `terms` | String |  |  |  |  |  |
| `viewToken` | String |  |  |  |  | hidden by default |
| `sentAt` | Date |  |  |  |  |  |
| `respondedAt` | Date |  |  |  |  |  |
| `statusHistory` | Array<Mixed> |  | [] |  |  |  |
| `createdBy` | ObjectId |  |  |  | → User |  |
| `updatedBy` | ObjectId |  |  |  | → User |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"number":1}` unique · `{"enquiry":1}` · `{"customer":1}` · `{"status":1}` · `{"validUntil":1}` · `{"createdAt":-1}` · `{"number":"text","title":"text"}`

### Basket — collection `baskets`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `token` | String |  |  |  |  | unique |
| `items` | Array<Mixed> |  | [] |  |  |  |
| `hireDate` | String |  |  |  |  |  |
| `hireEnd` | String |  |  |  |  |  |
| `fulfilment` | String |  | "collection" |  |  |  |
| `deliveryCounty` | String |  |  |  |  |  |
| `orderId` | String |  |  |  |  |  |
| `expiresAt` | Date |  |  |  |  | indexed |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"token":1}` unique · `{"expiresAt":1}` TTL 0s

### Order — collection `orders`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `number` | String |  |  |  |  | unique |
| `viewToken` | String |  |  |  |  |  |
| `customer` | Mixed |  |  |  |  |  |
| `customerId` | ObjectId |  |  |  | → Customer | indexed |
| `address` | Mixed |  |  |  |  |  |
| `items` | Array<Mixed> |  |  |  |  |  |
| `quoteItems` | Array<Mixed> |  | [] |  |  |  |
| `hireDate` | String |  |  |  |  | indexed |
| `hireStart` | String |  |  |  |  |  |
| `hireEnd` | String |  |  |  |  |  |
| `hireDays` | Number |  |  |  |  |  |
| `fulfilment` | String |  | "collection" | collection, delivery |  |  |
| `delivery.line1` | String |  |  |  |  |  |
| `delivery.line2` | String |  |  |  |  |  |
| `delivery.town` | String |  |  |  |  |  |
| `delivery.county` | String |  |  |  |  |  |
| `delivery.eircode` | String |  |  |  |  |  |
| `delivery.siteNotes` | String |  |  |  |  |  |
| `delivery.contactOnDay` | String |  |  |  |  |  |
| `notes` | String |  |  |  |  |  |
| `totals` | Mixed |  |  |  |  |  |
| `charges` | Mixed |  |  |  |  |  |
| `priceToBeConfirmed` | Boolean |  | false |  |  |  |
| `enquiry` | ObjectId |  |  |  | → Enquiry |  |
| `status` | String |  | "pending_confirmation" | pending_payment, pending_confirmation, confirmed, ready, out, returned, closed, unavailable, cancelled |  | indexed |
| `paymentStatus` | String |  | "unpaid" | not_required, unpaid, pending, deposit_paid, paid, failed, partially_refunded, refunded |  | indexed |
| `paymentPlan.mode` | String |  | "request" | request, full, deposit |  |  |
| `paymentPlan.amountCents` | Number |  |  |  |  |  |
| `amountPaidCents` | Number |  | 0 |  |  |  |
| `amountRefundedCents` | Number |  | 0 |  |  |  |
| `idempotencyKey` | String |  |  |  |  | indexed |
| `mode` | String |  |  |  |  |  |
| `termsAcceptedAt` | Date |  |  |  |  |  |
| `termsVersion` | String |  |  |  |  |  |
| `staffNotes` | Array<subdocument> |  | [] |  |  |  |
| `staffNotes[].text` | String |  |  |  |  | max 4000 chars |
| `staffNotes[].by` | String |  |  |  |  |  |
| `staffNotes[].byName` | String |  |  |  |  |  |
| `staffNotes[].at` | Date |  | (generated) |  |  |  |
| `statusHistory` | Array<Mixed> |  | [] |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"number":1}` unique · `{"customerId":1}` · `{"hireDate":1}` · `{"status":1}` · `{"paymentStatus":1}` · `{"idempotencyKey":1}` · `{"createdAt":-1}` · `{"customer.email":1}`

### Payment — collection `payments`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `purpose` | String |  | "reference" | reference, order, payment_request |  | indexed |
| `reference` | String |  |  |  |  | indexed |
| `description` | String |  |  |  |  | max 300 chars |
| `amountCents` | Number | yes |  |  |  | min 1 |
| `currency` | String |  | "EUR" | EUR |  |  |
| `status` | String |  | "created" | created, pending, succeeded, failed, cancelled, expired, partially_refunded, refunded |  | indexed |
| `provider` | String | yes |  |  |  |  |
| `providerRef` | String |  |  |  |  | indexed |
| `redirectUrl` | String |  |  |  |  |  |
| `returnUrl` | String |  |  |  |  |  |
| `sessionExpiresAt` | Date |  |  |  |  |  |
| `payer.name` | String |  |  |  |  |  |
| `payer.email` | String |  |  |  |  |  |
| `payer.phone` | String |  |  |  |  |  |
| `payer.address` | String |  |  |  |  |  |
| `payer.town` | String |  |  |  |  |  |
| `payer.county` | String |  |  |  |  |  |
| `payer.eircode` | String |  |  |  |  |  |
| `method.brand` | String |  |  |  |  |  |
| `method.last4` | String |  |  |  |  | pattern |
| `method.type` | String |  |  |  |  |  |
| `customer` | ObjectId |  |  |  | → Customer | indexed |
| `order` | String |  |  |  |  | indexed |
| `paymentRequest` | ObjectId |  |  |  | → PaymentRequest | indexed |
| `message` | String |  |  |  |  |  |
| `idempotencyKey` | String |  |  |  |  | indexed |
| `viewToken` | String |  |  |  |  |  |
| `paidAt` | Date |  |  |  |  |  |
| `failedAt` | Date |  |  |  |  |  |
| `failureReason` | String |  |  |  |  | max 300 chars |
| `verifiedAt` | Date |  |  |  |  |  |
| `refundedCents` | Number |  | 0 |  |  |  |
| `refunds` | Array<subdocument> |  | [] |  |  |  |
| `refunds[].refundRef` | String |  |  |  |  |  |
| `refunds[].amountCents` | Number | yes |  |  |  | min 1 |
| `refunds[].status` | String |  | "pending" | pending, succeeded, failed |  |  |
| `refunds[].reason` | String |  |  |  |  | max 300 chars |
| `refunds[].manual` | Boolean |  | false |  |  |  |
| `refunds[].idempotencyKey` | String |  |  |  |  |  |
| `refunds[].by` | String |  |  |  |  |  |
| `refunds[].byName` | String |  |  |  |  |  |
| `refunds[].at` | Date |  | (generated) |  |  |  |
| `refunds[].settledAt` | Date |  |  |  |  |  |
| `refunds[]._id` | ObjectId |  |  |  |  |  |
| `events` | Array<Mixed> |  | [] |  |  |  |
| `flags` | Array<String> |  | [] |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"purpose":1}` · `{"reference":1}` · `{"status":1}` · `{"providerRef":1}` · `{"customer":1}` · `{"order":1}` · `{"paymentRequest":1}` · `{"idempotencyKey":1}` · `{"provider":1,"providerRef":1}` unique partial · `{"createdAt":-1}` · `{"status":1,"createdAt":-1}` · `{"payer.email":1}`

### PaymentRequest — collection `paymentrequests`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `number` | String |  |  |  |  | unique |
| `tokenHash` | String | yes |  |  |  | unique, hidden by default |
| `reference` | String | yes |  |  |  | indexed, max 40 chars |
| `description` | String |  |  |  |  | max 300 chars |
| `amountCents` | Number | yes |  |  |  | min 100 |
| `currency` | String |  | "EUR" |  |  |  |
| `kind` | String |  | "full" | full, deposit, balance, other |  |  |
| `customer` | ObjectId |  |  |  | → Customer | indexed |
| `email` | String | yes |  |  |  |  |
| `name` | String |  |  |  |  | max 120 chars |
| `order` | String |  |  |  |  | indexed |
| `quote` | ObjectId |  |  |  | → Quote | indexed |
| `enquiry` | ObjectId |  |  |  | → Enquiry |  |
| `status` | String |  | "open" | open, paid, expired, cancelled |  | indexed |
| `expiresAt` | Date | yes |  |  |  | indexed |
| `payment` | ObjectId |  |  |  | → Payment |  |
| `paidAt` | Date |  |  |  |  |  |
| `sentCount` | Number |  | 0 |  |  |  |
| `lastSentAt` | Date |  |  |  |  |  |
| `createdBy` | String |  |  |  |  |  |
| `createdByName` | String |  |  |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"number":1}` unique · `{"tokenHash":1}` unique · `{"reference":1}` · `{"customer":1}` · `{"order":1}` · `{"quote":1}` · `{"status":1}` · `{"expiresAt":1}`

### WebhookEvent — collection `webhookevents`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `provider` | String | yes |  |  |  |  |
| `eventId` | String | yes |  |  |  |  |
| `type` | String |  |  |  |  |  |
| `providerRef` | String |  |  |  |  | indexed |
| `payment` | String |  |  |  |  | indexed |
| `status` | String |  | "received" | received, processed, ignored, failed |  |  |
| `result` | String |  |  |  |  |  |
| `error` | String |  |  |  |  |  |
| `payload` | Mixed |  |  |  |  |  |
| `receivedAt` | Date |  | (generated) |  |  | indexed |
| `processedAt` | Date |  |  |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |

**Indexes:** `{"providerRef":1}` · `{"payment":1}` · `{"receivedAt":1}` TTL 400 days · `{"provider":1,"eventId":1}` unique

### SandboxSession — collection `sandbox_gateway_sessions`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  |  |  |  |  |
| `amountCents` | Number |  |  |  |  |  |
| `currency` | String |  |  |  |  |  |
| `reference` | String |  |  |  |  |  |
| `description` | String |  |  |  |  |  |
| `customerEmail` | String |  |  |  |  |  |
| `returnUrl` | String |  |  |  |  |  |
| `cancelUrl` | String |  |  |  |  |  |
| `metadata` | Mixed |  |  |  |  |  |
| `status` | String |  | "open" | open, requires_action, succeeded, failed, cancelled, expired |  |  |
| `failureReason` | String |  |  |  |  |  |
| `card.brand` | String |  |  |  |  |  |
| `card.last4` | String |  |  |  |  |  |
| `refunds` | Array<Mixed> |  | [] |  |  |  |
| `idempotencyKey` | String |  |  |  |  | indexed |
| `expiresAt` | Date |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"idempotencyKey":1}`

## System

### Counter — collection `counters`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `_id` | String |  |  |  |  |  |
| `value` | Number |  | 0 |  |  |  |

### Outbox — collection `outboxes`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `to` | Array<String> |  |  |  |  |  |
| `template` | String |  |  |  |  |  |
| `subject` | String |  |  |  |  |  |
| `data` | Mixed |  |  |  |  |  |
| `html` | String |  |  |  |  |  |
| `text` | String |  |  |  |  |  |
| `transport` | String |  |  |  |  |  |
| `status` | String |  |  |  |  |  |
| `attempts` | Number |  | 0 |  |  |  |
| `nextAttemptAt` | Date |  |  |  |  |  |
| `sentAt` | Date |  |  |  |  |  |
| `providerId` | String |  |  |  |  |  |
| `error` | String |  |  |  |  |  |
| `_id` | ObjectId |  |  |  |  |  |
| `createdAt` | Date |  |  |  |  |  |
| `updatedAt` | Date |  |  |  |  |  |

**Indexes:** `{"status":1,"nextAttemptAt":1}` · `{"sentAt":1}` TTL 90 days · `{"createdAt":-1}`

### NotFoundHit — collection `not_found_hits`

| Field | Type | Required | Default | Allowed values | References | Notes |
|---|---|---|---|---|---|---|
| `path` | String | yes |  |  |  | unique, max 500 chars |
| `hits` | Number |  | 0 |  |  |  |
| `firstSeenAt` | Date |  | (generated) |  |  |  |
| `lastSeenAt` | Date |  | (generated) |  |  |  |
| `referrers` | Array<String> |  | [] |  |  |  |
| `bots` | Number |  | 0 |  |  |  |
| `ignored` | Boolean |  | false |  |  | indexed |
| `_id` | ObjectId |  |  |  |  |  |

**Indexes:** `{"path":1}` unique · `{"ignored":1}` · `{"lastSeenAt":1}` TTL 180 days

