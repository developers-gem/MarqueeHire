import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
// Component and unit tests for the website (React components rendered with Testing Library in jsdom).
// API tests run with node:test (tests/api); browser journeys with Playwright (tests/e2e).
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  test: { include: ['tests/components/**/*.test.{js,jsx}'], environment: 'node', setupFiles: ['tests/components/setup.js'] },
});
