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
