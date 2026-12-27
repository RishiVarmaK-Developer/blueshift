// Corrected UTC clock. After a sync it advances with performance.now(),
// so changing the computer's clock mid-screening has no effect.
let anchorUtc = Date.now();
let anchorPerf = performance.now();
export let skewMs = 0;

export async function syncClock() {
  try {
    const t0 = performance.now();
    const local0 = Date.now();
    const res = await fetch(`./manifest.json?t=${local0}`, {
      method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(5000)
    });
    const rtt = performance.now() - t0;
    const header = Date.parse(res.headers.get("date"));
    if (res.ok && !Number.isNaN(header)) {
      const age = Number(res.headers.get("age") || 0) * 1000; // CDN cache age
      const measured = header + age + 500 - (local0 + rtt / 2); // header has 1 s resolution
      skewMs = Math.abs(measured) > 1500 ? measured : 0;
    }
  } catch { /* offline: keep the last known skew */ }
  anchorUtc = Date.now() + skewMs;
  anchorPerf = performance.now();
}

export const nowMs = () => anchorUtc + (performance.now() - anchorPerf);
