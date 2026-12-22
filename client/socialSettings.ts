import { maskMildProfanity } from '@shared/names';

export const LANGUAGE_FILTER_KEY = 'pp_language_filter';
const HIDDEN_NAMES_KEY = 'pp_hidden_names';

/** Default ON: only an explicit '0' turns the filter off. */
export function readLanguageFilter(): boolean {
  try {
    return window.localStorage.getItem(LANGUAGE_FILTER_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeLanguageFilter(on: boolean): void {
  try {
    window.localStorage.setItem(LANGUAGE_FILTER_KEY, on ? '1' : '0');
  } catch {}
}

// Keeps the canvas bubble loop from re-running the regex every frame.
// shortcut: whole cache clears at 256 entries, switch to LRU if bubbles churn
const maskCache = new Map<string, string>();
export function maskChatCached(text: string): string {
  let masked = maskCache.get(text);
  if (masked === undefined) {
    if (maskCache.size >= 256) maskCache.clear();
    masked = maskMildProfanity(text);
    maskCache.set(text, masked);
  }
  return masked;
}

export function readHiddenNames(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(HIDDEN_NAMES_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export function rememberHiddenName(id: string, name: string): void {
  try {
    window.localStorage.setItem(HIDDEN_NAMES_KEY, JSON.stringify({ ...readHiddenNames(), [id]: name }));
  } catch {}
}

/** Hidden list rows: live name, then stored name, then a short id for offline players. */
export function hiddenEntries(
  ids: ReadonlySet<string>,
  onlineNames: ReadonlyMap<string, string>,
  storedNames: Record<string, string>
): Array<{ id: string; name: string }> {
  return [...ids]
    .map((id) => ({
      id,
      name:
        onlineNames.get(id) ??
        (typeof storedNames[id] === 'string' ? storedNames[id] : `#${id.slice(0, 6)}`),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
