// Downloads straight into the OPFS file, so the saved bytes are the resume point.
self.onmessage = async ({ data: { url, file, total } }) => {
  let handle;
  try {
    const root = await navigator.storage.getDirectory();
    const entry = await root.getFileHandle(file, { create: true });
    handle = await entry.createSyncAccessHandle(); // throws if another window holds it

    let offset = handle.getSize();
    if (offset > total) { handle.truncate(0); offset = 0; }

    if (offset < total) {
      const headers = offset ? { Range: `bytes=${offset}-` } : {};
      const res = await fetch(url, { headers, cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (offset && res.status !== 206) { handle.truncate(0); offset = 0; }

      const reader = res.body.getReader();
      let unflushed = 0;
      let lastPost = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.byteLength > total) {
          handle.truncate(0);
          throw new Error("Server sent more data than expected");
        }
        const written = handle.write(value, { at: offset });
        if (written !== value.byteLength) throw new Error("Disk write failed");
        offset += written;
        unflushed += written;
        if (unflushed > 16e6) { handle.flush(); unflushed = 0; }
        if (performance.now() - lastPost > 150) { lastPost = performance.now(); postMessage({ type: "progress", loaded: offset }); }
      }
      handle.flush();
    }
    if (offset !== total) throw new Error("Incomplete download");
    handle.close();
    handle = null;
    postMessage({ type: "done" });
  } catch (e) {
    handle?.close();
    handle = null;
    postMessage({ type: "error", name: e.name, message: e.message });
  }
};
