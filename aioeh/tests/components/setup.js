// Component-test setup: Testing Library cleanup between tests (jsdom files only).
import { afterEach } from 'vitest';

if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  afterEach(() => cleanup());
  // jsdom lacks these browser APIs used by layout components
  window.matchMedia ||= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
  window.scrollTo ||= () => {};
  Element.prototype.scrollIntoView ||= () => {};
}

// Same as next.config.mjs `trailingSlash: true` (Next.js injects this at build time; tests need it explicitly)
process.env.__NEXT_TRAILING_SLASH = 'true';
