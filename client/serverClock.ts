// Server timestamps (telegraphs, cooldowns, stuns) must be read on the server's clock, not the device's.
// Each sample = clock skew - one-way latency; the max sample is the least delayed, so track it,
// and drift down slowly so a corrected device clock or a lag spike does not stick forever.
let offsetMs = 0;
let hasSample = false;

export function noteServerTime(serverNow: number, clientNow: number = Date.now()): void {
  const sample = serverNow - clientNow;
  if (!hasSample || sample > offsetMs) offsetMs = sample;
  else offsetMs += (sample - offsetMs) * 0.01;
  hasSample = true;
}

export function serverNow(): number {
  return Date.now() + offsetMs;
}
