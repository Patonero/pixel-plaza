type ErrorSource = 'error' | 'unhandledrejection' | 'react';

const MAX_REPORTS_PER_PAGE = 10;
const sent = new Set<string>();

/** Send an error to the server once per distinct message + top frame, capped per page load. */
export function reportClientError(source: ErrorSource, err: unknown): void {
  if (sent.size >= MAX_REPORTS_PER_PAGE) return;
  const error = err instanceof Error ? err : new Error(typeof err === 'string' ? err : String(err));
  const message = error.message || 'Unknown error';
  // Cross-origin scripts (extensions) give no detail; nothing to act on.
  if (message === 'Script error.') return;
  const key = `${message}|${error.stack?.split('\n', 2)[1] ?? ''}`;
  if (sent.has(key)) return;
  sent.add(key);
  const body = JSON.stringify({
    source,
    message: message.slice(0, 2000),
    stack: error.stack?.slice(0, 8000),
  });
  const blob = new Blob([body], { type: 'application/json' });
  if (!navigator.sendBeacon?.('/api/client-error', blob)) {
    void fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => undefined);
  }
}

export function installErrorReporting(): void {
  window.addEventListener('error', (event) => reportClientError('error', event.error ?? event.message));
  window.addEventListener('unhandledrejection', (event) =>
    reportClientError('unhandledrejection', event.reason)
  );
}
