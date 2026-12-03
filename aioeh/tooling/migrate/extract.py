"""
Prototype content migration: marqueehire.ie (WordPress/WooCommerce) -> CMS seed collections.

Usage:  python3 -I tooling/migrate/extract.py <raw_dir> <seed_out_dir>

<raw_dir> must contain (see tooling/migrate/README.md for how to fetch them):
  api/products_1.json, api/products_2.json, api/cats.json  (Woo Store API)
  api/posts.json (wp/v2/posts?_embed), api/pages.json (wp/v2/pages)
  html/home_<path>.html (rendered pages: galleries, landing pages, testimonials)

Outputs JSON collections + media-manifest.json (remote originals to download).
This mirrors the Phase 3 importer: same shapes as the Mongo collections in docs/plan/03.
"""
import html as H
import json
import os
import re
import sys
from urllib.parse import unquote

RAW, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

media = {}  # id -> {id, url, folder, alt, kind}


def mid(prefix, url):
    base = os.path.splitext(os.path.basename(unquote(url)))[0]
    base = re.sub(r'-\d+x\d+$', '', base)
    slug = re.sub(r'[^a-z0-9]+', '-', base.lower()).strip('-')[:60]
    return f'{prefix}-{slug}'


def add_media(prefix, url, alt, folder):
    url = re.sub(r'-\d+x\d+(\.[a-zA-Z]+)$', r'\1', url)  # original, not WP thumbnail
    if url.startswith('//'):
        url = 'https:' + url
    url = re.sub(r'^https?://(www\.)?marqueehire\.ie', 'https://www.marqueehire.ie', url)
    if re.search(r'stock-footage|shutterstock|istock|gettyimages', url, re.I):
        return None  # third-party stock imagery: licence unknown, do not migrate
    i = mid(prefix, url)
    if i not in media:
        media[i] = {'id': i, 'url': url, 'folder': folder, 'alt': alt}
    return i


def clean_text(s):
    return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', s or ''))).strip()


ALLOWED = r'p|h2|h3|h4|ul|ol|li|strong|em|b|i|a|br|blockquote|table|thead|tbody|tr|td|th'


def clean_html(h, img_prefix=None, img_folder=None):
    """Sanitise WP HTML into the allowlisted subset; strip shortcodes and inline styles."""
    h = h or ''
    h = re.sub(r'(?is)<(script|style|iframe|noscript)[^>]*>.*?</\1>', '', h)
    h = re.sub(r'\[/?[a-z_]+[^\]]*\]', '', h)  # WP shortcodes
    imgs = []
    if img_prefix:
        for src in re.findall(r'(?i)<img[^>]+src="([^"]+wp-content/uploads[^"]+)"', h):
            m = add_media(img_prefix, src, '', img_folder)
            if m: imgs.append(m)
    h = re.sub(r'(?i)<img[^>]*>', '', h)
    # unwrap legacy 'click to enlarge' links to /wp-content/uploads (images are migrated separately)
    h = re.sub(r'(?is)<a[^>]+href="[^"]*wp-content/uploads[^"]*"[^>]*>(.*?)</a>', r'\1', h)
    h = re.sub(r'(?i)<h1', '<h2', h).replace('</h1>', '</h2>')
    # drop attributes except href
    def tag(m):
        close, name, attrs = m.group(1), m.group(2).lower(), m.group(3) or ''
        if not re.fullmatch(ALLOWED, name):
            return ''
        if name == 'a' and not close:
            href = re.search(r'href="([^"]*)"', attrs)
            href = href.group(1) if href else '#'
            href = href.replace('https://www.marqueehire.ie', '').replace('http://www.marqueehire.ie', '')
            return f'<a href="{href}">'
        return f'<{close}{name}>'
    h = re.sub(r'(?is)<(/?)([a-z0-9]+)([^>]*)>', tag, h)
    h = re.sub(r'(?i)<p>(\s|&nbsp;|<br>)*</p>', '', h)
    h = re.sub(r'\n\s*\n+', '\n', h).strip()
    return h, imgs


# ---------------------------------------------------------------- categories
cats_raw = json.load(open(f'{RAW}/api/cats.json'))
SLUGMAP = {'baraccessories': 'bar-accessories', 'kitchen-catering-equipment': 'catering-equipment',
           'miscellaneous': 'miscellaneous'}
ORDER = ['crockery', 'cutlery', 'glassware', 'kitchen-catering-equipment', 'chairs', 'tables', 'linen',
         'baraccessories', 'dance-floors', 'miscellaneous', 'party-packages']
NAMES = {'miscellaneous': 'Miscellaneous'}
categories = []
for c in cats_raw:
    if c['slug'] == 'product-hire':
        continue
    img = add_media('cat', c['image']['src'], clean_text(c['name']) + ' for hire', 'catalogue') if c.get('image') else None
    categories.append({
        'id': f"cat_{c['id']}", 'legacyId': c['id'], 'legacySlug': c['slug'],
        'name': NAMES.get(c['slug'], clean_text(c['name'])), 'slug': SLUGMAP.get(c['slug'], c['slug']),
        'description': clean_text(c.get('description')), 'image': img,
        'order': ORDER.index(c['slug']) if c['slug'] in ORDER else 99,
        'isPackages': c['slug'] == 'party-packages',
        'seo': {}, 'status': 'published'})
categories.sort(key=lambda x: x['order'])
cat_by_legacy = {c['legacySlug']: c for c in categories}

# ---------------------------------------------------------------- products
prods_raw = json.load(open(f'{RAW}/api/products_1.json')) + json.load(open(f'{RAW}/api/products_2.json'))


def title_case(n):
    n = clean_text(n)
    return n.title().replace("'S ", "'s ") if n.isupper() else n


products = []
for p in prods_raw:
    cats = [cat_by_legacy[c['slug']]['id'] for c in p['categories'] if c['slug'] in cat_by_legacy]
    is_pkg = any(c['slug'] == 'party-packages' for c in p['categories'])
    short = clean_text(p['short_description'])
    case = re.search(r'Case Size:\s*(\d+)', short)
    bullets = [clean_text(x) for x in re.findall(r'(?is)<li>(.*?)</li>', p['short_description'])]
    if not bullets:
        bullets = [clean_text(x) for x in re.split(r'(?i)<br\s*/?>|</p>', p['short_description']) if clean_text(x)]
    bullets = [b for b in bullets if not b.lower().startswith('case size')]
    desc_html, _ = clean_html(p['description'])
    name = title_case(p['name'])
    imgs = [add_media('prd', im['src'], name, 'products') for im in p['images']]
    price = int(p['prices']['price'] or 0)
    variants = []
    if p['type'] == 'variable':
        for a in p['attributes']:
            for t in a.get('terms', []):
                variants.append({'name': clean_text(t['name']), 'attribute': clean_text(a['name'])})
    components = []
    if is_pkg:
        flat = clean_text(p['short_description'] + ' ' + p['description'])
        flat = flat.split('All this for')[0]
        components = [c.strip() for c in re.findall(r'(\d+\s*x\s.*?)(?=\s\d+\s*x\s|\s*White Linen|$)', flat)]
        lin = re.search(r'(White Linen Table Cloth[^A-Z]*\d+\s*x\s*\d+)', flat)
        components = [c for c in components if not re.fullmatch(r'\d+\s*x\s*\d+', c)]
        if lin: components.append(lin.group(1).strip())
    if False:
        components = [b for b in bullets if re.match(r'^\d+\s*x', b, re.I) or re.match(r'^\d', b)]
        if not components:
            components = [clean_text(x) for x in re.split(r'(?i)<br\s*/?>|</p>', p['short_description'] + p['description'])
                          if re.match(r'^\s*\d+\s*x', clean_text(x), re.I)]
    slug = unquote(p['slug'])
    if slug != p['slug'] or not re.fullmatch(r'[a-z0-9-]+', slug):
        slug = 'half-pint-glasses' if '½' in slug else re.sub(r'[^a-z0-9]+', '-', slug.lower()).strip('-')
    products.append({
        'id': f"prd_{p['id']}", 'legacyId': p['id'], 'legacySlug': p['slug'], 'slug': slug, 'name': name,
        'kind': 'package' if is_pkg else 'item', 'categories': cats, 'primaryCategory': cats[0] if cats else None,
        'sku': p['sku'] or None, 'highlights': bullets[:8] if not is_pkg else [],
        'components': components, 'description': desc_html,
        'priceExVatCents': price, 'priceOnRequest': price == 0, 'purchasable': bool(p['is_purchasable']) and price > 0,
        'caseSize': int(case.group(1)) if case else None, 'minQty': 1,
        'variants': variants, 'images': imgs, 'seo': {}, 'status': 'published', 'order': 0})

# ---------------------------------------------------------------- posts
posts_raw = json.load(open(f'{RAW}/api/posts.json'))
SLUGFIX = {'576': 'biggest-ploughing-ever-for-all-in-one', '712': 'marquee-wedding-packages-still-proving-popular',
           '2151-2': 'new-stock-2019', 'title-to-go-here-for-news-post-3': 'new-premises-for-all-in-one-event-hire',
           'all-in-one-event-hir-lead-the-way-in-the-irish-wedding-business-at-the-4th-irish-wedding-awards-2020': 'irish-wedding-awards-2020'}
posts = []
for p in posts_raw:
    body, imgs = clean_html(p['content']['rendered'], 'post', 'news')
    feat = None
    emb = (p.get('_embedded') or {}).get('wp:featuredmedia') or []
    if emb and isinstance(emb[0], dict) and emb[0].get('source_url'):
        feat = add_media('post', emb[0]['source_url'], clean_text(p['title']['rendered']), 'news')
    elif imgs:
        feat = imgs[0]
    title = clean_text(p['title']['rendered'])
    # mathematical bold unicode titles -> plain
    title = ''.join(chr(ord(ch) - 0x1D5D4 + 65) if 0x1D5D4 <= ord(ch) <= 0x1D5ED else
                    chr(ord(ch) - 0x1D5EE + 97) if 0x1D5EE <= ord(ch) <= 0x1D607 else ch for ch in title)
    if title.isupper():
        title = title.capitalize()
    text = clean_text(body)
    posts.append({
        'id': f"post_{p['id']}", 'legacyId': p['id'], 'legacySlug': p['slug'], 'slug': SLUGFIX.get(p['slug'], p['slug']),
        'title': title, 'excerpt': (text[:220].rsplit(' ', 1)[0] + '…') if len(text) > 220 else text,
        'html': body, 'image': feat, 'gallery': imgs[1:], 'publishedAt': p['date'], 'updatedAt': p['modified'],
        'category': 'news', 'wordCount': len(text.split()), 'seo': {}, 'status': 'published'})
# news items that were created as WordPress *pages* (see URL map) are migrated as posts
pages_by_slug = {p['slug']: p for p in json.load(open(f'{RAW}/api/pages.json'))}
for slug, new_slug in [('official-company-opening-with-all-in-one-event-hire', None), ('all-in-one-event-hire-and-cobh-150', None),
                       ('saving-a-wedding-day', None), ('new-packages-for-christmas-and-new-year', 'home-party-packages-2018')]:
    p = pages_by_slug[slug]
    body, imgs = clean_html(p['content']['rendered'], 'post', 'news')
    text = clean_text(body)
    posts.append({'id': f"post_{p['id']}", 'legacyId': p['id'], 'legacySlug': slug, 'slug': new_slug or slug,
                  'title': clean_text(p['title']['rendered']), 'excerpt': (text[:220].rsplit(' ', 1)[0] + '…') if len(text) > 220 else text,
                  'html': body, 'image': imgs[0] if imgs else None, 'gallery': imgs[1:], 'publishedAt': p['date'], 'updatedAt': p['modified'],
                  'category': 'news', 'wordCount': len(text.split()), 'seo': {}, 'status': 'published'})
posts.sort(key=lambda x: x['publishedAt'], reverse=True)

# ---------------------------------------------------------------- testimonials
# Source of truth: the 39 /testimonial/{slug}/ pages (author = title, quote = body).
# Headlines + event context are merged from the "Customer Stories" page where the quote matches.
t = open(f'{RAW}/html/home_company_testimonials.html', errors='ignore').read()
main = re.search(r'(?is)<main.*?</main>', t).group(0)
story_heads = []
for blk in re.findall(r'(?is)<div>\s*(<p[^>]*>\s*<em>.*?)</div>', main):
    head = re.search(r'(?is)<em>(.*?)</em>', blk)
    body = clean_text(re.sub(r'(?is)<p[^>]*>\s*<em>.*?</em>\s*</p>', '', blk, count=1))
    if head:
        story_heads.append((re.sub(r'\W+', '', body.lower())[:60], clean_text(head.group(1)).strip('“”" ')))
order = [l.strip().split('/testimonial/')[1].strip('/') for l in open(f'{RAW}/../crawl/mh/all_urls.txt') if '/testimonial/' in l]
testimonials = []
for i, slug in enumerate(order):
    s2 = open(f'{RAW}/html/testimonials/{slug}.html', errors='ignore').read()
    title = clean_text(re.search(r'(?is)<title>(.*?)</title>', s2).group(1)).replace(' – All in One Event Hire', '').strip()
    body = re.search(r'(?is)<div class="primary-content">(.*?)</div>\s*<!-- end entry-primary', s2)
    quote = clean_text(re.sub(r'(?is)<div class="entry-meta">.*?</div>', '', body.group(1))) if body else ''
    if len(quote) < 30:
        continue
    key = re.sub(r'\W+', '', quote.lower())[:60]
    qk = re.sub(r'\W+', '', quote.lower())
    headline = next((h for k, h in story_heads if len(k) >= 40 and k[:40] == qk[:40]), '')
    if 'corporate' in title.lower() and 'wedding' in headline.lower():
        headline = ''  # source data conflict: title wins
    ctx = (headline + ' ' + quote).lower()
    tl = (title + ' ' + headline).lower()
    etype = ('corporate' if any(k in tl for k in ('corporate', 'college', 'nursing', 'zoo', 'iarnr', 'club', 'hr manager', 'school')) else
             'festival' if any(k in tl for k in ('ploughing', 'ironman', 'festival', 'marathon')) else
             'party' if any(k in tl for k in ('communion', 'birthday', 'party', 'anniversary', '21st')) else
             'wedding' if 'wedding' in tl else None) or ('festival' if any(k in ctx for k in ('festival', 'ploughing', 'marathon', 'bike race', 'ironman')) else
             'wedding' if 'wedding' in ctx and 'anniversary' not in headline.lower() else
             'corporate' if any(k in ctx for k in ('corporate', 'company', 'staff', 'club', 'college', 'nursing', 'school', 'iarnr', 'hr manager', 'our business')) else
             'party')
    loc = re.search(r'\b(Co\.?\s?[A-Z][a-z]+|Dublin|Wexford|Waterford|Wicklow|Cork|Meath|Laois|Kilkenny|Tipperary|Roscommon|Kildare|Galway|Carlow|Malahide|Foxrock|Bray)\b', headline + ' ' + title)
    author = re.sub(r'\s*-\s*\d+$', '', title)
    if re.fullmatch(r'\d+', author):
        author = 'All in One Event Hire client'
    testimonials.append({'id': f'tst_{slug}', 'legacySlug': slug, 'author': author, 'headline': headline,
                         'quote': quote, 'eventType': etype, 'location': loc.group(1) if loc else None,
                         'featured': False, 'order': i, 'status': 'published'})
# de-duplicate identical quotes (e.g. suzanne-ironman / suzanne-ironman-2)
seen = set(); dedup = []
for x in testimonials:
    k = x['quote'][:80]
    if k in seen: continue
    seen.add(k); dedup.append(x)
testimonials = dedup
for et in ('wedding', 'party', 'corporate', 'festival'):
    pool = [x for x in testimonials if x['eventType'] == et and 140 < len(x['quote']) < 700]
    for x in pool[:3]:
        x['featured'] = True

# ---------------------------------------------------------------- galleries
GALLERIES = [('wedding', 'Wedding Marquees — Inside Set-up', 'wedding'),
             ('wedding-marquees-outside-view', 'Wedding Marquees — Outside View', 'wedding'),
             ('wedding-ceremony-settings', 'Wedding Ceremony Settings', 'wedding'),
             ('corporate', 'Corporate Events', 'corporate'), ('home-parties', 'Home Parties', 'party'),
             ('long-term-hire', 'Long Term Hire', 'long-term'), ('festivals', 'Festivals', 'festival')]


def page_images(fname, prefix, alt, folder, limit=40):
    s = open(f'{RAW}/html/{fname}.html', errors='ignore').read()
    s = re.search(r'(?is)<body.*', s).group(0)
    urls = re.findall(r"(?:(?:data-src|src)=[\"']|url\([\"']?)(https://www\.marqueehire\.ie/wp-content/uploads/\d{4}/\d{2}/[^'\") ]+?\.(?:jpe?g|png|webp))", s, re.I)
    out, seen = [], set()
    for u in urls:
        base = re.sub(r'-\d+x\d+(\.[a-zA-Z]+)$', r'\1', u)
        if base in seen or re.search(r'logo|brandLogo|placeholder|icon', base, re.I):
            continue
        seen.add(base)
        out.append(add_media(prefix, base, alt, folder))
    return out[:limit]


galleries = []
for i, (slug, title, et) in enumerate(GALLERIES):
    imgs = page_images(f'home_gallery_{slug}', 'gal', f'{title} by All in One Event Hire', f'galleries/{slug}')
    galleries.append({'id': f'gal_{slug}', 'slug': slug, 'title': title, 'eventType': et, 'cover': imgs[0] if imgs else None,
                      'images': [{'media': m} for m in imgs], 'description': '', 'order': i, 'seo': {}, 'status': 'published'})

# landing-page photography pools (used when composing page blocks)
LANDING = {'home': 'home_', 'marquee-hire': 'home_marquee-hire', 'weddings': 'home_marquee-hire_weddings',
           'corporate': 'home_marquee-hire_event-marquees', 'parties': 'home_marquee-hire_party-marquees',
           'festivals': 'home_marquee-hire_festivals', 'long-term-hire': 'home_long-term-hire',
           'planning-service': 'home_marquee-hire_planning-service', 'equipment-hire': 'home_equipment-hire'}
ALT = {'home': 'Marquee event by All in One Event Hire', 'marquee-hire': 'Marquee hire by All in One Event Hire',
       'weddings': 'Wedding marquee by All in One Event Hire', 'corporate': 'Corporate event marquee',
       'parties': 'Party marquee set-up', 'festivals': 'Festival marquee', 'long-term-hire': 'Long term hire marquee structure',
       'planning-service': 'Marquee planning and set-up', 'equipment-hire': 'Event equipment for hire'}
pools = {k: page_images(v, 'pg', ALT[k], f'pages/{k}', 30) for k, v in LANDING.items()}

# ---------------------------------------------------------------- jobs + legal (from REST pages)
pages_raw = {p['slug']: p for p in json.load(open(f'{RAW}/api/pages.json'))}
jobs = []
for i, (slug, ttl, typ) in enumerate([('operations-manager', 'Operations Manager', 'Full-time'),
                                      ('lead-foreman', 'Lead Foreman', 'Full-time'),
                                      ('truck-driver', 'Truck Driver', 'Full-time / Part-time'),
                                      ('site-build-crew', 'Site Build Crew', 'Full-time / Part-time')]):
    body, _ = clean_html(pages_raw[slug]['content']['rendered'])
    body = body.replace('•', '').replace('&amp;amp;', '&amp;')
    jobs.append({'id': f'job_{slug}', 'slug': slug, 'title': ttl, 'location': 'Clonard, Co. Wexford', 'type': typ,
                 'summary': clean_text(body)[:200].rsplit(' ', 1)[0] + '…', 'html': body,
                 'postedAt': pages_raw[slug]['date'], 'status': 'published', 'seo': {}})
legal = {}
for slug in ('cookie-policy', 'terms-conditions', 'privacy-policy'):
    body, _ = clean_html(pages_raw[slug]['content']['rendered'])
    legal[slug] = body

for name, data in [('categories', categories), ('products', products), ('posts', posts), ('testimonials', testimonials),
                   ('galleries', galleries), ('jobs', jobs), ('legal', legal), ('page-image-pools', pools),
                   ('media-manifest', sorted(media.values(), key=lambda m: m['id']))]:
    json.dump(data, open(f'{OUT}/{name}.json', 'w'), indent=1, ensure_ascii=False)
    print(f'{name:18s}', len(data))
