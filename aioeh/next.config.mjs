/** @type {import('next').NextConfig} */
const nextConfig = {
  // URLs keep the old WordPress trailing-slash style; the 301 to add the slash is done in proxy.js (Next would use 308).
  trailingSlash: true,
  skipTrailingSlashRedirect: true,
  poweredByHeader: false,
  // self-contained server bundle: only the files and node_modules the app actually uses (small Docker image)
  output: 'standalone',
  // the seed/integrity scripts run inside the image too: include them and their inputs in the trace
  outputFileTracingIncludes: { '/**': ['./src/server/**/*', './scripts/**/*', './data/**/*', './src/shared/**/*'] },
  // media is served from the volume / Cloudinary, never baked into the image
  outputFileTracingExcludes: { '/**': ['./storage/**/*', './tests/**/*', './docs/**/*', './tooling/**/*', './deploy/**/*'] },
  reactStrictMode: true,
  // server-only packages (native modules / Node APIs) are loaded from node_modules instead of being bundled
  // (also makes them available to the seed / integrity scripts that run inside the standalone image)
  serverExternalPackages: ['mongoose', 'argon2', 'sharp', 'pino', 'nodemailer', '@sentry/node', 'cloudinary', 'sanitize-html', 'jsonwebtoken', 'mongodb', 'zod', 'nanoid'],
  // the admin and website share one build; no client source maps in production
  productionBrowserSourceMaps: false,
};
export default nextConfig;
