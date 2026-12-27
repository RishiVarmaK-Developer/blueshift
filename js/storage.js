// Local video storage in the Origin Private File System (OPFS).
const metaKey = name => `bs.meta.${name}`;

export function store(key, value) {
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem(key));
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage blocked: the app still works for this session */ }
  return null;
}

export const getMeta = name => store(metaKey(name));
export const setMeta = (name, meta) => store(metaKey(name), meta);

export const supported = () =>
  Boolean(navigator.storage?.getDirectory) && typeof Worker !== "undefined";

export async function localFile(name) {
  try {
    const root = await navigator.storage.getDirectory();
    return await (await root.getFileHandle(name)).getFile();
  } catch { return null; }
}

export async function removeFile(name) {
  setMeta(name, null);
  try { await (await navigator.storage.getDirectory()).removeEntry(name); } catch { /* absent or in use */ }
}

// Removes older versions of the film that are no longer configured.
export async function pruneExcept(keep) {
  try {
    const root = await navigator.storage.getDirectory();
    const stale = [];
    for await (const name of root.keys()) if (!keep.includes(name)) stale.push(name);
    for (const name of stale) await removeFile(name);
  } catch { /* not supported */ }
}

export async function spaceShortfall(bytesNeeded) {
  const estimate = await navigator.storage.estimate?.().catch(() => null);
  if (!estimate?.quota) return null;
  const available = estimate.quota - (estimate.usage || 0);
  const needed = bytesNeeded * 1.1;
  return available < needed ? { needed, available } : null;
}
