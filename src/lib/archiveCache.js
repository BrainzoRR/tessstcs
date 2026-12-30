// Disposable read cache. Only complete, server-confirmed rows enter IndexedDB.
// Private mode, eviction or a failed transaction always fall back to pagination.
function withStore(mode, callback) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("cs2-archive-cache", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("series", { keyPath: "id" });
    req.onerror = req.onblocked = () => reject(Error("Archive cache unavailable"));
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("series", mode);
      const result = callback(tx.objectStore("series"));
      tx.oncomplete = () => {
        db.close();
        resolve(result?.result);
      };
      tx.onabort = tx.onerror = () => {
        db.close();
        reject(Error("Archive cache failed"));
      };
    };
  });
}
export const archiveCache = {
  async read() {
    return withStore("readonly", (s) => s.getAll()).catch(() => []);
  },
  async update(rows, deleted) {
    if (!rows.length && !deleted.length) return;
    await withStore("readwrite", (s) => {
      for (const id of deleted) s.delete(id);
      for (const entry of rows) s.put(entry);
    }).catch(() => {});
  },
};
