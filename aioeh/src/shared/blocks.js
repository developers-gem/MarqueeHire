// @ts-check
/**
 * Page-builder section contract — the single source of truth for:
 *   - API validation of every saved page (draft and published)
 *   - admin editor UI (JSON Schema generated via z.toJSONSchema + `.meta()` widget hints)
 *   - public rendering (apps/web/app/blocks)
 *
 * A stored section: { id, type, enabled, settings: SectionSettings, data: <type schema> }.
 * Media is referenced by id; collections (products, galleries, posts, team, case studies, FAQs)
 * are referenced by slug/id and hydrated by the API. No arbitrary HTML is stored except the
 * `customHtml` section, which is sanitised with a strict allowlist on save AND on output.
 */
import { z } from './zod-config.js';

// ---------------------------------------------------------------- field helpers (widget hints for the admin)
const text = (title, o = {}) => {
  let s = z.string().trim();
  if (o.max) s = s.max(o.max);
  if (o.min) s = s.min(o.min);
  s = s.meta({ title, widget: o.widget || 'text', help: o.help, placeholder: o.placeholder });
  return o.required ? s : s.optional();
};
const textarea = (title, o = {}) => text(title, { ...o, widget: 'textarea' });
const richtext = (title, o = {}) => (o.required ? z.string() : z.string().default('')).meta({ title, widget: 'richtext', help: o.help });
const media = (title, o = {}) => {
  const s = z.string().min(1).meta({ title, widget: 'media', accept: o.accept || 'image', help: o.help });
  return o.required ? s : s.optional();
};
const mediaList = (title, o = {}) => z.array(z.string().min(1)).min(o.min || 0).max(o.max || 60).default([]).meta({ title, widget: 'mediaList', accept: 'image' });
const link = (title, o = {}) => {
  const s = z.string().trim().max(500).regex(/^(\/|https?:\/\/|mailto:|tel:|#)/, 'Use a /path, https:// URL, mailto: or tel: link').meta({ title, widget: 'link' });
  return o.required ? s : s.optional();
};
const select = (title, values, def) => z.enum(values).default(def).meta({ title, widget: 'select' });
const toggle = (title, def = false) => z.boolean().default(def).meta({ title, widget: 'toggle' });
const num = (title, min, max, def) => z.number().int().min(min).max(max).default(def).meta({ title, widget: 'number' });
const refs = (title, collection, o = {}) => z.array(z.string()).default([]).meta({ title, widget: 'refs', collection, help: o.help });

const ICONS = ['award', 'shield', 'users', 'clock', 'sparkle', 'check', 'tent', 'truck', 'calendar', 'phone', 'star', 'leaf', 'glass', 'chair', 'light', 'map', 'heart', 'clipboard', 'wrench', 'euro'];
const icon = z.enum(ICONS).optional().meta({ title: 'Icon', widget: 'select' });

const cta = z
  .object({
    label: text('Button label', { required: true, max: 40 }),
    href: link('Link', { required: true }),
    variant: select('Style', ['primary', 'secondary', 'light', 'gold', 'ghost'], 'primary'),
    newTab: toggle('Open in new tab'),
  })
  .meta({ title: 'Button' });
const ctas = z.array(cta).max(3).default([]).meta({ title: 'Buttons', widget: 'list', itemLabel: 'label' });
const eyebrow = text('Subheading (eyebrow)', { max: 80 });
const heading = text('Heading', { required: true, min: 1, max: 160 });
const headingOpt = text('Heading', { max: 160 });
const intro = textarea('Description', { max: 600 });

// ---------------------------------------------------------------- common section settings
export const SURFACES = /** @type {const} */ (['white', 'ivory', 'stone', 'dark', 'brand', 'image']);
export const sectionSettingsSchema = z
  .object({
    background: select('Background', SURFACES, 'white'),
    backgroundImage: media('Background image', { help: 'Used when Background is "image"' }),
    overlay: num('Image overlay darkness (%)', 0, 90, 55),
    align: select('Heading alignment', ['center', 'left'], 'center'),
    spacingTop: select('Spacing above', ['none', 'sm', 'md', 'lg', 'xl'], 'lg'),
    spacingBottom: select('Spacing below', ['none', 'sm', 'md', 'lg', 'xl'], 'lg'),
    container: select('Content width', ['narrow', 'default', 'wide', 'full'], 'default'),
    hideOnMobile: toggle('Hide on mobile'),
    hideOnDesktop: toggle('Hide on desktop'),
    anchor: z.string().trim().regex(/^[a-z0-9-]*$/, 'Lowercase letters, numbers and dashes').max(60).optional().meta({ title: 'Anchor ID', widget: 'text', help: 'Link to this section with #anchor' }),
  })
  .meta({ title: 'Section settings' });

// ---------------------------------------------------------------- section types
export const blockSchemas = {
  hero: z.object({
    variant: select('Background type', ['image', 'slider', 'video'], 'image'),
    eyebrow, heading,
    headingAccent: text('Heading accent (italic serif)', { max: 80 }),
    subheading: textarea('Description', { max: 320 }),
    media: media('Background image', { required: true }),
    slides: mediaList('Slider images', { max: 6 }),
    video: media('Background video (MP4)', { accept: 'video' }),
    ctas,
    height: select('Height', ['full', 'large', 'medium'], 'large'),
    align: select('Text alignment', ['left', 'center'], 'left'),
    overlay: num('Image overlay darkness (%)', 0, 85, 45),
  }),
  pageHeader: z.object({ eyebrow, heading, subheading: textarea('Description', { max: 320 }), media: media('Background image'), ctas }),
  trustBar: z.object({ items: z.array(z.object({ icon, label: text('Label', { required: true, max: 60 }) })).min(2).max(8).meta({ title: 'Trust indicators', widget: 'list', itemLabel: 'label' }) }),
  intro: z.object({
    eyebrow, heading, body: richtext('Body'), bullets: z.array(z.string()).default([]).meta({ title: 'Bullet points', widget: 'stringList' }),
    media: media('Main image'), secondaryMedia: media('Overlapping image'), ctas,
    quote: z.object({ text: textarea('Quote', { required: true }), author: text('Author', { required: true }) }).optional().meta({ title: 'Pull quote' }),
    mediaPosition: select('Image position', ['right', 'left'], 'right'),
  }),
  mediaText: z.object({
    eyebrow, heading, body: richtext('Body'), bullets: z.array(z.string()).default([]).meta({ title: 'Bullet points', widget: 'stringList' }),
    media: media('Image', { required: true }), mediaPosition: select('Image position', ['right', 'left'], 'right'), ctas,
  }),
  fullWidthImage: z.object({
    media: media('Image', { required: true }), heading: headingOpt, text: textarea('Caption / text', { max: 300 }), ctas,
    height: select('Height', ['short', 'medium', 'tall'], 'medium'), parallax: toggle('Subtle parallax', true), textPosition: select('Text position', ['center', 'bottom-left'], 'center'),
  }),
  video: z.object({
    eyebrow, heading: headingOpt, intro,
    source: select('Video source', ['url', 'upload'], 'url'),
    url: z.string().trim().url().optional().meta({ title: 'YouTube / Vimeo URL', widget: 'text', placeholder: 'https://www.youtube.com/watch?v=…' }),
    file: media('Uploaded video', { accept: 'video' }),
    poster: media('Poster image'),
    aspect: select('Aspect ratio', ['16/9', '4/3', '21/9', '1/1'], '16/9'),
    caption: text('Caption', { max: 200 }),
  }),
  serviceGrid: z.object({
    eyebrow, heading, intro, columns: num('Columns (desktop)', 2, 4, 3),
    source: select('Cards come from', ['manual', 'services'], 'manual'),
    featuredOnly: toggle('Only featured services'),
    items: z.array(z.object({ title: text('Title', { required: true, max: 60 }), text: textarea('Text', { max: 200 }), href: link('Link', { required: true }), media: media('Image', { required: true }) })).max(12).default([]).meta({ title: 'Cards (when entered manually)', widget: 'list', itemLabel: 'title' }),
    cta: cta.optional(),
  }).refine((d) => d.source === 'services' || d.items.length > 0, { path: ['items'], message: 'Add at least one card, or take cards from Services' }),
  categoryShowcase: z.object({ eyebrow, heading, intro, limit: num('Number of categories', 1, 24, 12), cta: cta.optional() }),
  productShowcase: z.object({
    eyebrow, heading, intro,
    source: select('Products', ['slugs', 'category', 'packages'], 'slugs'),
    slugs: refs('Chosen products', 'products', { help: 'Used when Products = slugs' }),
    category: text('Category slug', { help: 'Used when Products = category' }),
    limit: num('Maximum products', 1, 24, 8), cta: cta.optional(),
  }),
  photoMosaic: z.object({ eyebrow, heading, intro, images: mediaList('Images', { min: 3, max: 7 }), cta: cta.optional() }),
  features: z.object({
    eyebrow, heading, intro, columns: num('Columns (desktop)', 2, 4, 3),
    items: z.array(z.object({ icon, title: text('Title', { required: true, max: 80 }), text: textarea('Text', { required: true, max: 300 }) })).min(2).max(12).meta({ title: 'Reasons', widget: 'list', itemLabel: 'title' }),
  }),
  stats: z.object({
    eyebrow, heading, intro,
    items: z.array(z.object({ value: text('Value', { required: true, max: 12 }), label: text('Label', { required: true, max: 60 }), detail: text('Detail', { max: 140 }) })).min(2).max(4).meta({ title: 'Counters', widget: 'list', itemLabel: 'label' }),
    awards: z.array(z.object({ title: text('Award', { required: true }), detail: text('Detail') })).default([]).meta({ title: 'Awards', widget: 'list', itemLabel: 'title' }),
    animate: toggle('Count-up animation', true),
  }),
  testimonials: z.object({ eyebrow, heading, intro, eventType: z.enum(['wedding', 'party', 'corporate', 'festival']).optional().meta({ title: 'Only show event type', widget: 'select' }), limit: num('Maximum testimonials', 1, 30, 8), cta: cta.optional() }),
  team: z.object({ eyebrow, heading, intro, members: refs('Team members (empty = all active)', 'team'), showContact: toggle('Show phone & email', false), cta: cta.optional() }),
  caseStudies: z.object({ eyebrow, heading, intro, slugs: refs('Case studies (empty = latest)', 'caseStudies'), eventType: z.enum(['wedding', 'party', 'corporate', 'festival']).optional().meta({ title: 'Only show event type', widget: 'select' }), limit: num('Maximum', 1, 12, 3), cta: cta.optional() }),
  galleryShowcase: z.object({ eyebrow, heading, intro, slugs: refs('Galleries (empty = all)', 'galleries'), limit: num('Maximum', 1, 12, 6), cta: cta.optional() }),
  latestPosts: z.object({ eyebrow, heading, intro, slugs: refs('Pinned articles (empty = newest)', 'posts'), limit: num('Maximum', 1, 12, 3), cta: cta.optional() }),
  ctaBanner: z.object({ eyebrow, heading, text: textarea('Description', { max: 400 }), media: media('Background image'), ctas, phone: toggle('Show phone number', true) }),
  richText: z.object({ heading: headingOpt, html: richtext('Content'), width: select('Width', ['narrow', 'wide'], 'narrow') }),
  checklist: z.object({ eyebrow, heading, intro, items: z.array(z.string()).min(1).meta({ title: 'Items', widget: 'stringList' }), columns: num('Columns', 1, 3, 2), note: textarea('Note', { max: 300 }) }),
  process: z.object({ eyebrow, heading, intro, steps: z.array(z.object({ title: text('Title', { required: true }), text: textarea('Text', { required: true }) })).min(2).max(8).meta({ title: 'Steps', widget: 'list', itemLabel: 'title' }), cta: cta.optional() }),
  pillList: z.object({ eyebrow, heading, intro, items: z.array(z.string()).min(1).meta({ title: 'Items', widget: 'stringList' }) }),
  comparisonTable: z.object({
    eyebrow, heading, intro, columns: z.array(z.string()).min(1).max(5).meta({ title: 'Columns', widget: 'stringList' }),
    rows: z.array(z.object({ label: text('Row', { required: true }), values: z.array(z.boolean()).meta({ title: 'Included per column', widget: 'boolList' }) })).min(1).meta({ title: 'Rows', widget: 'list', itemLabel: 'label' }),
    note: textarea('Note'), cta: cta.optional(),
  }),
  faq: z.object({ eyebrow, heading, intro, group: z.string().optional().meta({ title: 'FAQ group', widget: 'refs-single', collection: 'faqGroups' }) }),
  form: z.object({ eyebrow, heading, intro, formKey: z.string().min(1).meta({ title: 'Form', widget: 'refs-single', collection: 'forms' }), aside: select('Side panel', ['contact', 'none'], 'contact') }),
  imageGrid: z.object({ eyebrow, heading: headingOpt, images: mediaList('Images', { min: 1 }), layout: select('Layout', ['masonry', 'grid'], 'masonry'), columns: num('Columns (desktop)', 2, 4, 3) }),
  contactDetails: z.object({ heading, intro, showMap: toggle('Show map', true) }),
  jobList: z.object({ heading, intro }),
  customHtml: z.object({
    heading: headingOpt,
    html: z.string().max(20000).meta({ title: 'HTML / embed code', widget: 'code', help: 'Sanitised: scripts, styles and event handlers are removed. iframes only from YouTube, Vimeo, Google Maps and Calendly.' }),
    width: select('Width', ['narrow', 'wide'], 'wide'),
  }),
};

/** Admin palette metadata (labels follow the brief's 18 section types + supporting sections). */
export const BLOCK_META = {
  hero: { label: 'Hero banner', group: 'Headers', icon: 'image' },
  pageHeader: { label: 'Page header', group: 'Headers', icon: 'heading' },
  mediaText: { label: 'Image with text', group: 'Content', icon: 'columns' },
  fullWidthImage: { label: 'Full-width image', group: 'Media', icon: 'image' },
  imageGrid: { label: 'Image gallery', group: 'Media', icon: 'grid' },
  video: { label: 'Video', group: 'Media', icon: 'video' },
  serviceGrid: { label: 'Service category cards', group: 'Content', icon: 'cards' },
  productShowcase: { label: 'Product showcase', group: 'Catalogue', icon: 'bag' },
  categoryShowcase: { label: 'Product categories', group: 'Catalogue', icon: 'tags' },
  testimonials: { label: 'Testimonials', group: 'Social proof', icon: 'quote' },
  stats: { label: 'Statistics / counters', group: 'Social proof', icon: 'chart' },
  intro: { label: 'Company introduction', group: 'Content', icon: 'text' },
  features: { label: 'Why choose us', group: 'Content', icon: 'star' },
  team: { label: 'Team members', group: 'Social proof', icon: 'users' },
  caseStudies: { label: 'Case studies', group: 'Social proof', icon: 'briefcase' },
  faq: { label: 'FAQ', group: 'Content', icon: 'help' },
  ctaBanner: { label: 'CTA banner', group: 'Conversion', icon: 'megaphone' },
  richText: { label: 'Rich text', group: 'Content', icon: 'text' },
  form: { label: 'Contact / enquiry form', group: 'Conversion', icon: 'mail' },
  customHtml: { label: 'Custom HTML / embed', group: 'Advanced', icon: 'code' },
  trustBar: { label: 'Trust indicators', group: 'Social proof', icon: 'shield' },
  photoMosaic: { label: 'Photo mosaic', group: 'Media', icon: 'grid' },
  galleryShowcase: { label: 'Gallery showcase', group: 'Media', icon: 'grid' },
  latestPosts: { label: 'Latest news', group: 'Content', icon: 'news' },
  checklist: { label: 'Checklist', group: 'Content', icon: 'check' },
  process: { label: 'Process steps', group: 'Content', icon: 'steps' },
  pillList: { label: 'Tag list', group: 'Content', icon: 'tags' },
  comparisonTable: { label: 'Comparison table', group: 'Content', icon: 'table' },
  contactDetails: { label: 'Contact details & map', group: 'Conversion', icon: 'map' },
  jobList: { label: 'Job vacancies', group: 'Content', icon: 'briefcase' },
};

export const BLOCK_TYPES = /** @type {(keyof typeof blockSchemas)[]} */ (Object.keys(blockSchemas));

export const blockSchema = z.object({
  id: z.string().min(1).max(80),
  type: z.enum(/** @type {[string, ...string[]]} */ (BLOCK_TYPES)),
  enabled: z.boolean().default(true),
  settings: sectionSettingsSchema.default({}),
  data: z.record(z.string(), z.unknown()),
});

/** Validates a section's data and settings; returns parsed copy with defaults applied. */
export function parseBlock(block) {
  const outer = blockSchema.parse(block);
  const schema = blockSchemas[/** @type {keyof typeof blockSchemas} */ (outer.type)];
  return { ...outer, data: schema.parse(outer.data) };
}

/** Collects every validation problem across a page's sections (for admin error display). */
export function validateBlocks(blocks = []) {
  const errors = [];
  const parsed = [];
  blocks.forEach((b, i) => {
    const outer = blockSchema.safeParse(b);
    if (!outer.success) return void errors.push(...outer.error.issues.map((x) => ({ block: i, id: b?.id, path: x.path.join('.'), message: x.message })));
    const r = blockSchemas[outer.data.type].safeParse(outer.data.data);
    if (!r.success) errors.push(...r.error.issues.map((x) => ({ block: i, id: b.id, path: `data.${x.path.join('.')}`, message: x.message })));
    else parsed.push({ ...outer.data, data: r.data });
  });
  return { ok: errors.length === 0, errors, blocks: parsed };
}

/** JSON Schemas for the admin section editor (data + common settings). */
export function blockJsonSchemas() {
  const out = {};
  for (const t of BLOCK_TYPES) out[t] = { ...BLOCK_META[t], schema: z.toJSONSchema(blockSchemas[t], { io: 'input', unrepresentable: 'any' }) };
  return { types: out, settings: z.toJSONSchema(sectionSettingsSchema, { io: 'input', unrepresentable: 'any' }) };
}

/** Video URL → privacy-friendly embed URL (YouTube nocookie / Vimeo dnt). */
export function videoEmbedUrl(url) {
  if (!url) return null;
  const yt = /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,20})/.exec(url);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}?rel=0`;
  const vm = /vimeo\.com\/(?:video\/)?(\d{5,12})/.exec(url);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}?dnt=1`;
  return null;
}
