// @ts-check
const WIDTHS = [320, 480, 640, 768, 960, 1280, 1600, 1920, 2400];

/**
 * Responsive srcset for a media object from the API. URL builder is the single place to switch
 * to Cloudinary transformations in Phase 3 (e.g. `/w_${w},f_auto,q_auto/`).
 * @param {{src: string, width: number}} m @param {number[]} [widths]
 */
/** Width-specific URL: Cloudinary transformation (f_auto,q_auto) or the local resizer (?w=). */
export function sized(src, w) {
  if (/res\.cloudinary\.com\/.+\/upload\//.test(src)) return src.replace('/upload/', `/upload/c_limit,w_${w},f_auto,q_auto/`);
  return `${src}?w=${w}`;
}

export function srcSet(m, widths = WIDTHS) {
  if (!m?.src || m.src.endsWith('.svg') || !m.width) return undefined;
  const ws = widths.filter((w) => w < m.width);
  ws.push(Math.min(m.width, widths.at(-1) || m.width));
  return [...new Set(ws)].map((w) => `${sized(m.src, w)} ${w}w`).join(', ');
}

/** @param {{src: string, width: number}} m @param {number} w */
export const mediaUrl = (m, w) => (m?.src ? (m.src.endsWith('.svg') ? m.src : sized(m.src, Math.min(w, m.width || w))) : '');
