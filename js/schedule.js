// Pure timing rules, kept free of the DOM so they can be unit tested.
export function phaseAt(nowMs, startMs, durationSec) {
  const elapsed = (nowMs - startMs) / 1000;
  if (elapsed < 0) return "waiting";
  if (elapsed >= durationSec) return "ended";
  return "playing";
}

export function formatCountdown(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const pad = n => String(n).padStart(2, "0");
  return `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
}

export function formatBytes(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  return `${Math.round(n / 1e3)} KB`;
}
