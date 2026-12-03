"""Builds the redirect collection from the approved URL map CSV.
Usage: python3 -I tooling/migrate/redirects.py docs/plan/url-inventory-and-redirect-map.csv data/extracted/redirects.json"""
import csv, json, sys
from urllib.parse import urlparse, unquote
rows = list(csv.DictReader(open(sys.argv[1])))
out, seen = [], set()
def norm(u):
    p = urlparse(u)
    path = unquote(p.path) or '/'
    if p.query: path += '?' + p.query
    return path
for r in rows:
    act, old, new = r['action'], r['old_url'], r['new_url']
    if not old: continue
    code = 410 if act.startswith('410') else 301 if act.startswith('301') else None
    if code is None: continue
    frm = norm(old)
    if frm == '/' or new.startswith('http') or frm in seen or frm == new: continue  # host-level redirects live in DNS/CDN
    seen.add(frm)
    if frm == '/my-account/': new = '/basket/'  # customer accounts not approved yet (open question 8)
    out.append({'from': frm, 'to': None if code == 410 else new, 'code': code, 'source': 'migration', 'note': act[:120]})
# pattern rules for WordPress system URLs (handled by the redirect matcher as prefixes)
out += [
  {'from': '/wp-admin/', 'to': None, 'code': 410, 'source': 'migration', 'match': 'prefix', 'note': 'WordPress admin'},
  {'from': '/wp-login.php', 'to': None, 'code': 410, 'source': 'migration', 'note': 'WordPress login'},
  {'from': '/feed/', 'to': '/news/', 'code': 301, 'source': 'migration', 'match': 'prefix', 'note': 'RSS feed'},
  {'from': '/wp-sitemap.xml', 'to': '/sitemap.xml', 'code': 301, 'source': 'migration', 'note': 'WP core sitemap'},
  {'from': '/product-category/', 'to': '/product-hire/', 'code': 301, 'source': 'migration', 'match': 'prefix', 'note': 'unknown legacy category'},
  {'from': '/testimonial/', 'to': '/testimonials/', 'code': 301, 'source': 'migration', 'match': 'prefix', 'note': 'testimonial CPT'},
]
uniq = {}
for x in out: uniq.setdefault(x['from'], x)
out = list(uniq.values())
json.dump(out, open(sys.argv[2], 'w'), indent=1)
print(len(out), 'redirects', sum(1 for x in out if x['code'] == 410), 'x 410')
