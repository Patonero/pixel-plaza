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
