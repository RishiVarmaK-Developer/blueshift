export function nextViewerCount(current, rng = Math.random) {
  if (current <= 1) return 2;
  if (current >= 9) return 8;
  return current + (rng() < 0.5 ? -1 : 1);
}

export function startViewers(el, tickMs) {
  let count = 1;
  el.textContent = count;
  const timer = setInterval(() => { count = nextViewerCount(count); el.textContent = count; }, tickMs);
  return () => clearInterval(timer);
}
