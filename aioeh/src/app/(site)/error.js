'use client';
// Unexpected errors while rendering a page: friendly message, never a stack trace (details go to the server log / Sentry).
import { ErrorView } from '@/web/views/ErrorViews.jsx';

export default function Error({ reset }) {
  return <ErrorView onRetry={reset} />;
}
