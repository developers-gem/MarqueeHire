/** Structured data (JSON-LD). `<` is escaped so CMS text can never close the script element. Data blocks are not executed, so CSP does not apply. */
export function JsonLd({ items = [] }) {
  return items.filter(Boolean).map((x, i) => (
    // eslint-disable-next-line react/no-danger
    <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(x).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026') }} />
  ));
}
