import { CONFIG } from "./config.js";
import { getMeta, setMeta, localFile, removeFile, spaceShortfall } from "./storage.js";

export class DownloadError extends Error {
  constructor(title, detail) { super(detail); this.title = title; }
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// Size and version tag of the hosted file, or null when the server cannot be reached.
async function probe(url) {
  try {
    const res = await fetch(url, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!res.ok) return { error: `HTTP ${res.status}` };
    return {
      bytes: Number(res.headers.get("content-length")) || 0,
      tag: res.headers.get("etag") || res.headers.get("last-modified") || ""
    };
  } catch { return null; }
}

function runWorker(job, onProgress) {
  return new Promise((resolve, reject) => {
    const worker = new Worker("./js/download.worker.js");
    const finish = (fn, arg) => { worker.terminate(); fn(arg); };
    worker.onmessage = ({ data }) => {
      if (data.type === "progress") onProgress(data.loaded);
      else if (data.type === "done") finish(resolve);
      else finish(reject, Object.assign(new Error(data.message), { name: data.name }));
    };
    worker.onerror = e => finish(reject, new Error(e.message || "Download worker failed"));
    worker.postMessage(job);
  });
}

// Resolves with a complete local File. Never returns a remote URL.
export async function ensureVideo({ url, file, bytes }) {
  const absolute = new URL(url, location.href).href;
  await navigator.storage.persist?.().catch(() => false);

  for (let attempt = 0; ; attempt++) {
    const meta = getMeta(file);
    const local = await localFile(file);
    const remote = await probe(absolute);
    const total = bytes || remote?.bytes || meta?.bytes || 0;
    const changed = meta && remote && !remote.error &&
      (meta.bytes !== total || (meta.tag && remote.tag && meta.tag !== remote.tag));

    if (meta?.complete && !changed && local?.size === meta.bytes) return local;
    if (changed) await removeFile(file);

    if (remote?.error === "HTTP 404") {
      console.error(`No video found at ${url}`);
      throw new DownloadError("Stream unavailable", "We can't find this broadcast. Please contact your host.");
    }

    if (attempt === 0 && !navigator.onLine)
      throw new DownloadError("Signal lost", "You're offline. Reconnect to join the stream.");

    let failure;
    if (total && !remote?.error) {
      const have = changed ? 0 : local?.size || 0;
      const short = await spaceShortfall(Math.max(0, total - have));
      if (short) throw new DownloadError("More room needed", `Free about ${Math.max(1, Math.ceil(short.needed / 1e9))} GB on this device, then try again.`);

      setMeta(file, { bytes: total, tag: remote?.tag ?? meta?.tag ?? "", complete: false });
      let loaded = have;
      try {
        await runWorker({ url: absolute, file, total }, n => {
          if (n > loaded) attempt = 0; // progress resets the retry budget
          loaded = n;
        });
        setMeta(file, { ...getMeta(file), bytes: total, complete: true });
        return await localFile(file);
      } catch (e) { failure = e; }
    } else {
      failure = new Error(remote?.error || "The video server could not be reached");
    }

    console.warn("Stream setup attempt failed:", failure.message);
    if (failure.name === "NoModificationAllowedError")
      throw new DownloadError("BlueShift is already open", "Close the other window or tab, then try again.");
    if (failure.name === "QuotaExceededError")
      throw new DownloadError("More room needed", "Free some space on this device, then try again.");
    if (attempt >= CONFIG.RETRY_DELAYS_MS.length)
      throw new DownloadError("Signal lost", "Check your internet connection, then try again.");
    await sleep(CONFIG.RETRY_DELAYS_MS[attempt]);
  }
}
