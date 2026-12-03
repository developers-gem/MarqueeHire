// @ts-check
/**
 * CMS collection contracts: validation for the admin API + JSON Schema for the admin editor.
 * Also defines the permission catalogue and default roles (editable by Super Admin).
 */
import { z } from './zod-config.js';
import { PRICING_UNITS, AVAILABILITY, PAYMENT_MODES } from './hire.js';
import { IRISH_COUNTIES } from './money.js';

const t = (title, o = {}) => {
  let s = z.string().trim();
  if (o.max) s = s.max(o.max);
  if (o.min) s = s.min(o.min, o.minMsg);
  if (o.regex) s = s.regex(o.regex[0], o.regex[1]);
  s = s.meta({ title, widget: o.widget || 'text', help: o.help, placeholder: o.placeholder });
  return o.required ? s : s.optional().or(z.literal('')).meta({ title, widget: o.widget || 'text', help: o.help, placeholder: o.placeholder });
};
const SAFE_HREF = [/^(\/|https?:\/\/|mailto:|tel:|#)/, 'Use a /path, https:// URL, mailto: or tel: link'];
/** Link field: blocks javascript:/data: URLs. */
const href = (title = 'Link', o = {}) => t(title, { max: 500, ...o, regex: SAFE_HREF, widget: o.widget || 'link' });
const slug = (title = 'URL slug') => z.string().trim().toLowerCase().min(1).max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and single dashes').meta({ title, widget: 'slug' });
const media = (title, o = {}) => z.string().optional().nullable().meta({ title, widget: 'media', accept: o.accept || 'image' });
const mediaList = (title) => z.array(z.string()).default([]).meta({ title, widget: 'mediaList' });
const rich = (title) => z.string().default('').meta({ title, widget: 'richtext' });
const toggle = (title, d = false) => z.boolean().default(d).meta({ title, widget: 'toggle' });
const sel = (title, v, d) => z.enum(v).default(d).meta({ title, widget: 'select' });
const num = (title, d = 0) => z.coerce.number().int().default(d).meta({ title, widget: 'number' });
const status = (values = ['draft', 'published']) => sel('Status', values, 'draft');
const EVENT = ['wedding', 'party', 'corporate', 'festival', 'long-term'];

export const seoSchema = z
  .object({
    title: t('SEO title', { max: 120, help: '50–60 characters recommended' }),
    description: t('Meta description', { max: 320, widget: 'textarea', help: '120–160 characters recommended' }),
    focusKeyword: t('Focus keyword', { max: 80 }),
    canonical: t('Canonical URL override', { max: 300, regex: [/^(https?:\/\/|\/)/, 'Use an absolute URL or /path'], help: 'Leave empty to use the page URL' }),
    ogTitle: t('Open Graph title', { max: 90 }),
    ogDescription: t('Open Graph description', { max: 200, widget: 'textarea' }),
    ogImage: media('Open Graph image (1200×630)'),
    noindex: toggle('Hide from search engines (noindex)'),
    nofollow: toggle('Do not follow links (nofollow)'),
    schemaType: sel('Schema type', ['auto', 'WebPage', 'AboutPage', 'ContactPage', 'Service', 'Article', 'Product', 'FAQPage', 'CollectionPage', 'none'], 'auto'),
    schemaJson: z
      .string()
      .max(10000)
      .optional()
      .refine((v) => { if (!v) return true; try { const j = JSON.parse(v); return typeof j === 'object' && j !== null; } catch { return false; } }, 'Must be valid JSON-LD')
      .meta({ title: 'Additional JSON-LD (advanced)', widget: 'code', help: 'Optional extra structured data object, e.g. an Event' }),
  })
  .default({})
  .meta({ title: 'SEO', widget: 'seo' });

const cents = (title) => z.coerce.number().int().min(0).default(0).meta({ title, widget: 'money' });

export const collectionSchemas = {
  services: z.object({
    name: t('Name', { required: true, min: 1, max: 120 }),
    slug: slug(),
    summary: t('Summary', { widget: 'textarea', max: 300, help: 'Shown on service cards' }),
    description: rich('Description'),
    image: media('Card image'),
    icon: sel('Icon', ['marquee', 'heart', 'party', 'briefcase', 'music', 'calendar', 'star', 'truck'], 'marquee'),
    href: href('Service page link', { help: 'Usually the landing page for this service, e.g. /marquee-hire/weddings/' }),
    eventTypes: z.array(z.enum(EVENT)).default([]).meta({ title: 'Event types', widget: 'stringList' }),
    featured: toggle('Featured on the homepage'),
    order: num('Sort order'),
    status: status(),
    seo: seoSchema,
  }),
  products: z.object({
    name: t('Product name', { required: true, min: 1, max: 140 }),
    slug: slug(),
    sku: t('SKU', { max: 40 }),
    kind: sel('Type', ['item', 'package'], 'item'),
    categories: z.array(z.string()).min(1, 'Choose at least one category').meta({ title: 'Categories', widget: 'refs', collection: 'categories' }),
    status: status(['draft', 'published', 'archived']),
    orderMode: sel('How customers get it', ['online', 'quote'], 'online').meta({ title: 'How customers get it', widget: 'select', help: 'online = priced and added to an order; quote = customers add it to a quote request (price confirmed by the office)' }),
    priceExVatCents: cents('Hire price ex VAT (€)'),
    pricingUnit: sel('Price is', Object.keys(PRICING_UNITS), 'item').meta({ title: 'Price is', widget: 'select', help: 'per item / set / pack / hire are for the standard rental period; “per item per day” is multiplied by the hire days' }),
    availability: sel('Availability', Object.keys(AVAILABILITY), 'available').meta({ title: 'Availability', widget: 'select', help: 'Ordering is always confirmed by the office. “On request” and “Unavailable” items cannot be ordered online.' }),
    availabilityNote: t('Availability note', { max: 160, help: 'e.g. “Popular in summer — book early”' }),
    minQty: z.coerce.number().int().min(1).default(1).meta({ title: 'Minimum quantity', widget: 'number' }),
    maxQty: z.coerce.number().int().min(1).optional().nullable().meta({ title: 'Maximum quantity online (optional)', widget: 'number' }),
    caseSize: z.coerce.number().int().min(1).optional().nullable().meta({ title: 'Supplied in multiples of', widget: 'number' }),
    image: media('Main image'),
    gallery: mediaList('Gallery images'),
    description: rich('Description'),
    highlights: z.array(z.string()).default([]).meta({ title: 'Highlights', widget: 'stringList' }),
    specifications: z.array(z.object({ label: t('Specification', { required: true, min: 1, max: 60 }), value: t('Value', { required: true, min: 1, max: 160 }) })).max(40).default([]).meta({ title: 'Specifications', widget: 'list', itemLabel: 'label' }),
    components: z.array(z.string()).default([]).meta({ title: 'Package contents (e.g. "20 x Dinner Plate")', widget: 'stringList' }),
    order: num('Sort order'),
    seo: seoSchema,
  }).superRefine((p, ctx) => {
    if (p.orderMode === 'online' && p.status === 'published' && !(p.priceExVatCents > 0)) ctx.addIssue({ code: 'custom', path: ['priceExVatCents'], message: 'Enter a price, or set “How customers get it” to quote' });
    if (p.maxQty && p.maxQty < p.minQty) ctx.addIssue({ code: 'custom', path: ['maxQty'], message: 'Must be at least the minimum quantity' });
  }),
  categories: z.object({
    name: t('Name', { required: true, min: 1, max: 80 }), slug: slug(),
    description: t('Description', { widget: 'textarea', max: 500 }), image: media('Image'),
    isPackages: toggle('Order-online packages category'), order: num('Sort order'), status: status(), seo: seoSchema,
  }),
  posts: z.object({
    title: t('Title', { required: true, min: 1, max: 200 }), slug: slug(),
    excerpt: t('Excerpt', { widget: 'textarea', max: 400 }), image: media('Featured image'),
    html: rich('Content'), gallery: mediaList('Gallery images'),
    category: sel('Category', ['news', 'advice', 'real-events', 'awards'], 'news'),
    publishedAt: z.string().optional().meta({ title: 'Publish date', widget: 'datetime' }),
    status: status(['draft', 'published', 'scheduled']), seo: seoSchema,
  }),
  galleries: z.object({
    title: t('Title', { required: true, min: 1, max: 120 }), slug: slug(), eventType: sel('Event type', EVENT, 'wedding'),
    description: t('Description', { widget: 'textarea', max: 600 }), cover: media('Cover image'),
    images: z.array(z.object({ media: z.string().meta({ title: 'Image', widget: 'media' }), caption: t('Caption', { max: 200 }) })).default([]).meta({ title: 'Images', widget: 'galleryImages' }),
    order: num('Sort order'), status: status(), seo: seoSchema,
  }),
  testimonials: z.object({
    author: t('Name', { required: true, min: 1, max: 140 }), headline: t('Headline', { max: 120 }),
    quote: z.string().trim().min(10).max(3000).meta({ title: 'Quote', widget: 'textarea' }),
    eventType: sel('Event type', ['wedding', 'party', 'corporate', 'festival'], 'wedding'), location: t('Location', { max: 80 }),
    featured: toggle('Featured in carousels'), order: num('Sort order'), status: status(),
  }),
  faqs: z.object({
    question: t('Question', { required: true, min: 5, max: 300 }), answer: rich('Answer'),
    group: sel('Group', ['marquees', 'orders', 'payments', 'general'], 'general'), order: num('Sort order'), status: status(['draft', 'published']),
  }),
  team: z.object({
    name: t('Name', { required: true, min: 1, max: 100 }), role: t('Role / title', { max: 100 }), photo: media('Photo'),
    bio: t('Short bio', { widget: 'textarea', max: 600 }), phone: t('Phone', { max: 40 }), email: t('Email', { max: 120 }),
    order: num('Sort order'), active: toggle('Show on website', true),
  }),
  caseStudies: z.object({
    title: t('Title', { required: true, min: 1, max: 160 }), slug: slug(), eventType: sel('Event type', EVENT, 'wedding'),
    location: t('Location', { max: 100 }), guests: z.coerce.number().int().min(0).optional().nullable().meta({ title: 'Guests', widget: 'number' }),
    eventDate: t('Event date (text)', { max: 40, placeholder: 'e.g. August 2024' }),
    summary: t('Summary', { widget: 'textarea', max: 400 }), body: rich('Story'), cover: media('Cover image'), gallery: mediaList('Gallery'),
    quote: t('Client quote', { widget: 'textarea', max: 1000 }), quoteAuthor: t('Quote author', { max: 120 }),
    status: status(), seo: seoSchema,
  }),
  jobs: z.object({
    title: t('Job title', { required: true, min: 1, max: 120 }), slug: slug(), location: t('Location', { max: 100 }), type: t('Employment type', { max: 60 }),
    summary: t('Summary', { widget: 'textarea', max: 300 }), html: rich('Description'), closingDate: t('Closing date', { widget: 'date' }), status: status(['draft', 'published', 'closed']), seo: seoSchema,
  }),
  redirects: z.object({
    from: z.string().trim().regex(/^\//, 'Must start with /').max(400).meta({ title: 'From path', widget: 'text', placeholder: '/old-page/' }),
    to: href('To (path or URL)', { widget: 'text', help: 'Leave empty for 410 Gone' }),
    code: z.coerce.number().refine((v) => [301, 302, 410].includes(v), '301, 302 or 410').default(301).meta({ title: 'Type', widget: 'select', enum: [301, 302, 410] }),
    match: sel('Match', ['exact', 'prefix'], 'exact'), note: t('Note', { max: 200 }), active: toggle('Active', true),
  }),
};

/** Admin list/table + behaviour config for each generic collection module. */
export const COLLECTION_META = {
  services: { label: 'Services', singular: 'Service', permission: 'services', titleField: 'name', columns: ['image:image', 'name', 'href', 'featured', 'status'], search: ['name', 'slug', 'summary'], filters: ['status', 'featured'], orderable: true, slugFrom: 'name' },
  products: { label: 'Products', singular: 'Product', permission: 'products', titleField: 'name', columns: ['image:image', 'name', 'sku', 'price', 'availability', 'status'], search: ['name', 'slug', 'sku'], filters: ['status', 'kind', 'categories', 'orderMode', 'availability'], publicPath: (d) => `/product/${d.slug}/`, slugFrom: 'name' },
  categories: { label: 'Product categories', singular: 'Category', permission: 'products', titleField: 'name', columns: ['image:image', 'name', 'slug', 'order', 'status'], search: ['name', 'slug'], orderable: true, publicPath: (d) => `/product-hire/${d.slug}/`, slugFrom: 'name' },
  posts: { label: 'News & blog', singular: 'Article', permission: 'posts', titleField: 'title', columns: ['image:image', 'title', 'category', 'publishedAt', 'status'], search: ['title', 'slug', 'excerpt'], filters: ['status', 'category'], publicPath: (d) => `/news/${d.slug}/`, slugFrom: 'title' },
  galleries: { label: 'Galleries', singular: 'Gallery', permission: 'galleries', titleField: 'title', columns: ['image:cover', 'title', 'eventType', 'imageCount', 'status'], search: ['title', 'slug'], orderable: true, publicPath: (d) => `/gallery/${d.slug}/`, slugFrom: 'title' },
  testimonials: { label: 'Testimonials', singular: 'Testimonial', permission: 'testimonials', titleField: 'author', columns: ['author', 'headline', 'eventType', 'featured', 'status'], search: ['author', 'quote', 'headline'], filters: ['status', 'eventType', 'featured'], orderable: true },
  faqs: { label: 'FAQs', singular: 'FAQ', permission: 'faqs', titleField: 'question', columns: ['question', 'group', 'status'], search: ['question'], filters: ['group', 'status'], orderable: true },
  team: { label: 'Team', singular: 'Team member', permission: 'team', titleField: 'name', columns: ['image:photo', 'name', 'role', 'active'], search: ['name', 'role'], orderable: true },
  caseStudies: { label: 'Case studies', singular: 'Case study', permission: 'caseStudies', titleField: 'title', columns: ['image:cover', 'title', 'eventType', 'location', 'status'], search: ['title', 'location'], filters: ['status', 'eventType'], publicPath: (d) => `/real-events/${d.slug}/`, slugFrom: 'title' },
  jobs: { label: 'Careers', singular: 'Vacancy', permission: 'jobs', titleField: 'title', columns: ['title', 'location', 'type', 'status'], search: ['title'], publicPath: (d) => `/careers/${d.slug}/`, slugFrom: 'title' },
  redirects: { label: 'Redirects', singular: 'Redirect', permission: 'seo', titleField: 'from', columns: ['from', 'to', 'code', 'match', 'hits', 'active'], search: ['from', 'to', 'note'], filters: ['code'] },
};

// ---------------------------------------------------------------- permissions & roles
export const MODULES = {
  dashboard: 'Dashboard', pages: 'Pages & sections', media: 'Media library', services: 'Services', products: 'Products & categories', galleries: 'Galleries',
  testimonials: 'Testimonials', posts: 'News & blog', faqs: 'FAQs', team: 'Team', caseStudies: 'Case studies', jobs: 'Careers',
  menus: 'Navigation menus', settings: 'Website settings', seo: 'SEO & redirects', forms: 'Forms', enquiries: 'Enquiries',
  quotes: 'Quotes', customers: 'Customers', orders: 'Orders', payments: 'Payments', users: 'Users', roles: 'Roles & permissions', audit: 'Audit log',
};
export const ACTIONS = ['read', 'write', 'publish', 'delete'];
export const ALL_PERMISSIONS = Object.keys(MODULES).flatMap((m) => ACTIONS.map((a) => `${m}.${a}`));

const grant = (mods, acts = ACTIONS) => mods.flatMap((m) => acts.map((a) => `${m}.${a}`));
const CONTENT = ['pages', 'media', 'services', 'products', 'galleries', 'testimonials', 'posts', 'faqs', 'team', 'caseStudies', 'jobs', 'menus', 'seo'];
export const DEFAULT_ROLES = [
  { _id: 'super_admin', name: 'Super Admin', description: 'Full access, including roles and permissions.', system: true, permissions: ALL_PERMISSIONS },
  { _id: 'administrator', name: 'Administrator', description: 'Manages all content, operations, settings and users (cannot change role permissions).', system: true,
    permissions: ALL_PERMISSIONS.filter((p) => !p.startsWith('roles.') || p === 'roles.read') },
  { _id: 'editor', name: 'Editor', description: 'Creates, edits and publishes website content, media and SEO.', system: true,
    permissions: [...grant(['dashboard'], ['read']), ...grant(CONTENT), ...grant(['forms', 'settings'], ['read'])] },
  { _id: 'content_manager', name: 'Content Manager', description: 'Writes and edits content and media; pages need an editor to publish. Can view enquiries.', system: true,
    permissions: [...grant(['dashboard'], ['read']), ...grant(['media', 'posts', 'testimonials', 'faqs', 'team', 'caseStudies', 'galleries'], ['read', 'write', 'publish']), ...grant(['pages', 'services', 'products', 'jobs'], ['read', 'write']), ...grant(['enquiries', 'customers'], ['read'])] },
];

/** @param {string[]} perms @param {string} needed e.g. "pages.publish" */
export const can = (perms, needed) => Array.isArray(perms) && perms.includes(needed);

// ---------------------------------------------------------------- settings groups (website settings module)
const cta = z.object({ label: t('Label', { required: true }), href: href('Link', { required: true }) });
export const settingsSchemas = {
  site: z.object({
    name: t('Business name', { required: true, min: 1 }), tagline: t('Tagline'), description: t('Business description (SEO / schema)', { widget: 'textarea', max: 400 }),
    logo: z.object({ src: t('Logo URL', { required: true }), alt: t('Alt text', { required: true }), width: z.number().default(160), height: z.number().default(160) }).meta({ title: 'Logo' }),
    defaultOgImage: media('Default social sharing image'),
    phone: z.object({ display: t('Phone (display)', { required: true }), international: t('Phone (international)', { required: true }), href: t('Phone link (tel:)', { required: true, regex: [/^tel:\+?\d+$/, 'Format: tel:+353…'] }) }).meta({ title: 'Phone' }),
    email: z.string().email().meta({ title: 'Email', widget: 'text' }),
    address: z.object({
      name: t('Label'), lines: z.array(z.string()).min(1).meta({ title: 'Address lines', widget: 'stringList' }), locality: t('Town'), region: t('County'), country: t('Country code'),
      geo: z.object({ lat: z.coerce.number(), lng: z.coerce.number() }).optional().meta({ title: 'Coordinates' }),
      mapEmbed: t('Google Maps embed URL', { max: 1000 }), mapLink: t('Directions link', { max: 500 }),
    }).meta({ title: 'Address' }),
    hours: z.array(z.object({ days: t('Days', { required: true }), time: t('Hours', { required: true }) })).default([]).meta({ title: 'Opening hours', widget: 'list', itemLabel: 'days' }),
    social: z.array(z.object({ network: z.enum(['facebook', 'instagram', 'linkedin', 'youtube', 'tiktok', 'x', 'pinterest']).meta({ title: 'Network', widget: 'select' }), label: t('Label', { required: true }), url: z.string().url().meta({ title: 'Profile URL', widget: 'text' }) })).default([]).meta({ title: 'Social media links', widget: 'list', itemLabel: 'label' }),
    foundedYear: z.coerce.number().int().optional().meta({ title: 'Founded', widget: 'number' }),
    responsePromise: t('Response promise', { max: 200 }),
  }),
  header: z.object({
    cta: cta.meta({ title: 'Header button' }),
    utilityLinks: z.array(z.object({ label: t('Label', { required: true }), href: href('Link', { required: true }), icon: z.enum(['card', 'basket', 'phone', 'mail', 'calendar']).meta({ title: 'Icon', widget: 'select' }) })).default([]).meta({ title: 'Top bar links', widget: 'list', itemLabel: 'label' }),
  }),
  footer: z.object({
    blurb: t('Footer text', { widget: 'textarea', max: 400 }),
    awards: z.array(z.object({ title: t('Title', { required: true }), detail: t('Detail') })).default([]).meta({ title: 'Award badges', widget: 'list', itemLabel: 'detail' }),
    legal: t('Copyright line', { help: '{year} is replaced automatically' }),
  }),
  announcement: z.object({
    enabled: toggle('Show announcement bar'), text: t('Message', { max: 200 }),
    link: z.object({ label: t('Link label'), href: href('Link') }).optional().meta({ title: 'Link' }),
    startsAt: z.string().nullable().optional().meta({ title: 'Show from', widget: 'datetime' }), endsAt: z.string().nullable().optional().meta({ title: 'Show until', widget: 'datetime' }),
  }),
  commerce: z.object({
    vatRate: z.coerce.number().min(0).max(50).meta({ title: 'VAT rate (%)', widget: 'number' }),
    leadTimeHours: z.coerce.number().int().min(0).meta({ title: 'Order notice (hours)', widget: 'number' }),
    rentalPeriodHours: z.coerce.number().int().min(1).meta({ title: 'Standard rental period (hours)', widget: 'number', help: 'Prices “per item / set / hire” cover this period' }),
    maxOnlineHireDays: z.coerce.number().int().min(1).max(365).default(14).meta({ title: 'Longest hire bookable online (days)', widget: 'number' }),
    blackoutDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD')).default([]).meta({ title: 'Closed dates (YYYY-MM-DD)', widget: 'stringList' }),
    collectionAddress: t('Collection address'),
    deliveryEnabled: toggle('Allow delivery requests', true),
    deliveryPricing: sel('Delivery pricing', ['quote', 'zones'], 'quote').meta({ title: 'Delivery pricing', widget: 'select', help: 'quote = the office prices delivery after the order; zones = fixed fee per county below' }),
    deliveryZones: z.array(z.object({ name: t('Zone name', { required: true, min: 1 }), counties: z.array(z.enum(IRISH_COUNTIES)).min(1).meta({ title: 'Counties', widget: 'stringList' }), feeExVatCents: z.coerce.number().int().min(0).meta({ title: 'Delivery & collection fee ex VAT (€)', widget: 'money' }) })).default([]).meta({ title: 'Delivery zones', widget: 'list', itemLabel: 'name' }),
    freeDeliveryOverCents: z.coerce.number().int().min(0).default(0).meta({ title: 'Free delivery over (€, ex VAT; 0 = never)', widget: 'money' }),
    deliveryNote: t('Delivery note', { widget: 'textarea' }),
    minOrderExVatCents: z.coerce.number().int().min(0).default(0).meta({ title: 'Minimum online order (€, ex VAT; 0 = none)', widget: 'money' }),
    damageWaiverPct: z.coerce.number().min(0).max(50).default(0).meta({ title: 'Damage waiver (% of items; 0 = off)', widget: 'number' }),
    onlinePaymentMode: sel('Online order payment', Object.keys(PAYMENT_MODES), 'request').meta({ title: 'Online order payment', widget: 'select', help: 'request = no payment at checkout (current approved model). full/deposit need an approved payment provider. Orders with any price to be confirmed never charge at checkout.' }),
    depositPct: z.coerce.number().min(0).max(100).default(25).meta({ title: 'Deposit (% of total)', widget: 'number' }),
    depositMinCents: z.coerce.number().int().min(0).default(0).meta({ title: 'Minimum deposit (€)', widget: 'money' }),
    orderTerms: z.array(z.string()).default([]).meta({ title: 'Order terms', widget: 'stringList' }),
    currency: z.literal('EUR').default('EUR').meta({ title: 'Currency', widget: 'readonly' }), pricesIncludeVat: z.boolean().default(false).meta({ title: 'Prices include VAT', widget: 'readonly' }),
  }),
  payments: z.object({
    enabled: toggle('Enable Pay Online', true),
    mode: sel('Pay Online handled by', ['legacy', 'provider', 'offline'], 'legacy').meta({ title: 'Pay Online handled by', widget: 'select', help: 'legacy = link to the existing payment page (kept until the new provider is approved); provider = the integrated gateway; offline = phone payments only' }),
    legacyUrl: href('Existing payment page URL', { help: 'Used while mode is “legacy”, e.g. the current Graphedia payment form' }),
    minAmountCents: z.coerce.number().int().min(100).meta({ title: 'Minimum payment (€)', widget: 'money' }),
    maxAmountCents: z.coerce.number().int().min(100).meta({ title: 'Maximum payment (€)', widget: 'money' }),
    referenceHint: t('Reference help text', { max: 200 }),
    requestLinkDays: z.coerce.number().int().min(1).max(90).default(14).meta({ title: 'Payment links expire after (days)', widget: 'number' }),
    notifyEmail: z.string().trim().email().optional().or(z.literal('')).meta({ title: 'Payment notifications to (blank = site email)', widget: 'text' }),
  }),
  tracking: z.object({ gtmId: t('Google Tag Manager ID', { regex: [/^(GTM-[A-Z0-9]+)?$/, 'Format GTM-XXXX'] }), metaPixelId: t('Meta Pixel ID', { regex: [/^\d*$/, 'Digits only'] }) }),
  consent: z.object({ title: t('Banner title'), text: t('Banner text', { widget: 'textarea' }), policyHref: t('Cookie policy link') }),
};
export const SETTINGS_META = {
  site: 'Business & contact details', header: 'Header', footer: 'Footer', announcement: 'Announcement bar', commerce: 'Online orders',
  payments: 'Pay online', tracking: 'Tracking & analytics', consent: 'Cookie consent',
};

// ---------------------------------------------------------------- menus
const menuLink = z.object({ label: t('Label', { required: true, min: 1, max: 60 }), href: href('Link', { required: true }), description: t('Description', { max: 120 }) });
export const menuSchemas = {
  header: z.array(z.object({
    label: t('Label', { required: true, min: 1, max: 40 }), href: href('Link', { required: true }),
    children: z.array(menuLink).default([]).meta({ title: 'Dropdown links' }),
    mega: z.object({
      intro: t('Intro text', { widget: 'textarea', max: 300 }),
      feature: z.object({ media: z.string().optional(), title: t('Title'), text: t('Text'), href: href('Link') }).optional(),
      columns: z.array(z.object({ title: t('Column title', { required: true }), source: z.enum(['links', 'categories']).default('links'), slugs: z.array(z.string()).default([]), items: z.array(menuLink).default([]) })).default([]),
    }).optional().nullable(),
  })).max(12),
  footer: z.array(z.object({ title: t('Column title', { required: true }), items: z.array(menuLink).default([]) })).max(6),
  legal: z.array(menuLink).max(10),
};

// ---------------------------------------------------------------- site-wide SEO settings (SEOSettings model, /api/seo)
export const seoSettingsSchema = z.object({
  titleTemplate: t('Title template', { required: true, min: 2, max: 120, help: '%s is replaced by the page title' }),
  defaultTitle: t('Default title', { required: true, min: 2, max: 120 }),
  defaultDescription: t('Default meta description', { widget: 'textarea', required: true, min: 20, max: 320 }),
  defaultOgImage: media('Default social sharing image'),
  twitterHandle: t('X / Twitter handle', { max: 40, regex: [/^(@\w{1,30})?$/, 'Format @handle'] }),
  allowIndexing: toggle('Allow search engines to index the site', true),
  robotsExtra: t('Extra robots.txt rules', { widget: 'textarea', max: 2000, help: 'One directive per line, e.g. Disallow: /private/' }),
  verification: z.object({ google: t('Google Search Console code', { max: 120 }), bing: t('Bing Webmaster code', { max: 120 }) }).default({}).meta({ title: 'Site verification' }),
  organization: z.object({
    type: sel('Business type (schema.org)', ['LocalBusiness', 'Organization', 'HomeAndConstructionBusiness'], 'LocalBusiness'),
    priceRange: t('Price range', { max: 10, help: 'e.g. €€' }),
    areaServed: z.array(z.string().trim().max(60)).default([]).meta({ title: 'Areas served', widget: 'stringList' }),
  }).default({}).meta({ title: 'Organisation structured data' }),
});
