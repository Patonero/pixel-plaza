/** Player Fog setting (#315): 0..1 share between the tuning floor and full fog. Default full. */
const KEY = 'pp_fog';
let strength = (() => {
  try {
    const v = Number(window.localStorage.getItem(KEY));
    return window.localStorage.getItem(KEY) !== null && v >= 0 && v <= 1 ? v : 1;
  } catch {
    return 1;
  }
})();

export function getFogStrength(): number {
  return strength;
}

export function setFogStrength(v: number): void {
  strength = Math.max(0, Math.min(1, v));
  try {
    window.localStorage.setItem(KEY, String(strength));
  } catch {}
}

/** Off-screen attacker edge arrows (#318, XAG 104). Default on. */
const EDGE_ARROWS_KEY = 'pp_edge_arrows';
let edgeArrows = (() => {
  try {
    const raw = window.localStorage.getItem(EDGE_ARROWS_KEY);
    return raw !== '0' && raw !== 'false';
  } catch {
    return true;
  }
})();

export function getEdgeArrowsEnabled(): boolean {
  return edgeArrows;
}

export function setEdgeArrowsEnabled(v: boolean): void {
  edgeArrows = Boolean(v);
  try {
    window.localStorage.setItem(EDGE_ARROWS_KEY, edgeArrows ? '1' : '0');
  } catch {}
}
