import { maskProfanity } from '@shared/names';

export const LANGUAGE_FILTER_KEY = 'pp_language_filter';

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
    masked = maskProfanity(text);
    maskCache.set(text, masked);
  }
  return masked;
}
