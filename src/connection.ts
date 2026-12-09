/**
 * Is this a lost connection rather than the server saying no? A refusal (a missing time, ranks with gaps) must be
 * shown to the person to fix, not retried forever. Building wifi often drops while the device still reports
 * itself online, so failed requests are recognised by their error text too.
 */
export function isConnectionProblem(error: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const text = error instanceof Error ? `${error.name} ${error.message}` : typeof error === 'object' && error && 'message' in error ? String((error as { message: unknown }).message) : String(error ?? '');
  return /failed to fetch|fetch failed|networkerror|network request failed|load failed|err_internet|err_network|timed? ?out|typeerror: fetch|authretryablefetcherror/i.test(text);
}
