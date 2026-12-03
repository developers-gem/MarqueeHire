// @ts-check
import sanitize from 'sanitize-html';

/** CMS rich text: structural/inline formatting and safe links only. */
const RICH = {
  allowedTags: ['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'u', 's', 'a', 'br', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'td', 'th', 'hr'],
  allowedAttributes: { a: ['href', 'target', 'rel'] },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowProtocolRelative: false,
  transformTags: {
    a: (tag, attribs) => {
      const ext = /^https?:\/\//i.test(attribs.href || '') && !/^https?:\/\/(www\.)?marqueehire\.ie/i.test(attribs.href || '');
      return { tagName: 'a', attribs: { href: (attribs.href || '#').replace(/^https?:\/\/(www\.)?marqueehire\.ie/i, ''), ...(ext ? { target: '_blank', rel: 'noopener noreferrer' } : {}) } };
    },
    h1: 'h2',
  },
};
/** @param {string} html */
export const sanitizeHtml = (html = '') => sanitize(String(html || ''), RICH);

/** Custom HTML/embed section: strict allowlist; iframes only from trusted embed hosts; no scripts, styles or handlers. */
const EMBED_HOSTS = ['www.youtube.com', 'www.youtube-nocookie.com', 'player.vimeo.com', 'www.google.com', 'maps.google.com', 'calendly.com'];
const EMBED = {
  ...RICH,
  allowedTags: [...RICH.allowedTags, 'div', 'span', 'img', 'iframe', 'figure', 'figcaption', 'small', 'code', 'pre'],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt', 'width', 'height', 'loading'],
    iframe: ['src', 'width', 'height', 'title', 'allow', 'allowfullscreen', 'loading', 'referrerpolicy'],
    div: ['class'], span: ['class'],
  },
  allowedClasses: { div: ['embed', 'ratio-16x9', 'ratio-4x3', 'grid', 'center'], span: ['muted'] },
  allowedIframeHostnames: EMBED_HOSTS,
  allowedSchemesByTag: { img: ['https'], iframe: ['https'] },
  allowIframeRelativeUrls: false,
};
/** @param {string} html */
export const sanitizeEmbed = (html = '') => sanitize(String(html || ''), EMBED);

/** @param {string} html */
export const stripTags = (html = '') => sanitize(String(html || ''), { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, ' ').trim();
