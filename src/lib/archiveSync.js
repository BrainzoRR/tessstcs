// Durable, single-client archive outbox. No database credentials or React dependency.
export const OUTBOX_KEY = "cs2sim_archive_outbox_v1";
const emptyJournal = () => ({ version: 1, operations: Object.create(null), deletedIds: [] });
export function readArchiveJournal(storage) {
  try {
    const value = JSON.parse(storage?.getItem(OUTBOX_KEY) || "null");
    if (
      value?.version !== 1 ||
      !value.operations ||
      typeof value.operations !== "object" ||
      Array.isArray(value.operations)
    )
      return emptyJournal();
    const operations = Object.create(null);
    for (const [id, op] of Object.entries(value.operations)) {
      if (!id || !op || !["save", "delete"].includes(op.kind)) continue;
      if (op.kind === "save" && op.entry?.id !== id) continue;
      operations[id] = op;
    }
    return {
      version: 1,
      operations,
      deletedIds: Array.isArray(value.deletedIds)
        ? value.deletedIds.filter((id) => typeof id === "string")
        : [],
    };
  } catch {
    return emptyJournal();
  }
}
export function restorePendingHistory(entries, storage) {
  const journal = readArchiveJournal(storage);
  const deleted = new Set(journal.deletedIds);
  const merged = new Map((entries || []).filter((e) => e?.id && !deleted.has(e.id)).map((e) => [e.id, e]));
  for (const [id, op] of Object.entries(journal.operations)) {
    if (op.kind === "delete") merged.delete(id);
    else if (!deleted.has(id)) merged.set(id, op.entry);
  }
  return [...merged.values()];
}
export function createArchiveSync({
  initialEntries = [],
  storage,
  request,
  slim = (e) => e,
  onMerge = () => {},
  onStatus = () => {},
  schedule = setTimeout,
  cancel = clearTimeout,
  localOnly = false,
  incremental = false,
  cacheStore = null,
}) {
  let journal = readArchiveJournal(storage);
  let entries = initialEntries;
  const fingerprints = new WeakMap();
  function signature(e) {
    if (incremental && fingerprints.has(e)) return fingerprints.get(e);
    const value = JSON.stringify(slim(e));
    if (incremental) fingerprints.set(e, value);
    return value;
  }
  let baseline = new Map(entries.map((e) => [e.id, signature(e)]));
  let hydrated = false,
    stopped = false,
    running = false,
    timer = null,
    attempts = 0,
    generation = 0;
  let storageFailed = false;
  let offlineRows = null;
  const status = (state, error = null) =>
    !stopped && onStatus({ state, error, pending: Object.keys(journal.operations).length, storageFailed });
  function persist() {
    try {
      storage.setItem(OUTBOX_KEY, JSON.stringify(journal));
      storageFailed = false;
      return true;
    } catch {
      storageFailed = true;
      status("error", "outbox-storage");
      return false;
    }
  }
  function enqueue(id, kind, entry, flagOnly = false) {
    journal.operations[id] = {
      kind,
      ...(flagOnly ? { flagOnly: true } : {}),
      ...(entry ? { entry: slim(entry) } : {}),
      revision: ++generation,
    };
    if (kind === "delete") journal.deletedIds = [...new Set([...journal.deletedIds, id])];
    persist();
  }
  function later(delay = 500) {
    if (timer) cancel(timer);
    if (!stopped && !localOnly)
      timer = schedule(() => {
        timer = null;
        void flush();
      }, delay);
  }
  function observe(nextEntries) {
    if (stopped) return;
    if (incremental && entries === nextEntries) return;
    const previous = new Map(entries.map((e) => [e.id, e]));
    entries = nextEntries;
    const next = new Map(nextEntries.map((e) => [e.id, signature(e)]));
    for (const e of nextEntries) {
      if (next.get(e.id) !== baseline.get(e.id) && !journal.deletedIds.includes(e.id)) {
        const prior = previous.get(e.id);
        const flagOnly =
          incremental &&
          !!prior?.remoteRevision &&
          prior.includedInStats !== e.includedInStats &&
          (!journal.operations[e.id] || journal.operations[e.id].flagOnly) &&
          signature({ ...e, includedInStats: prior.includedInStats }) === baseline.get(e.id);
        enqueue(e.id, "save", e, flagOnly);
      }
    }
    for (const id of baseline.keys()) if (!next.has(id)) enqueue(id, "delete");
    baseline = next;
    if (Object.keys(journal.operations).length) {
      status(localOnly ? "local" : "pending");
      later();
    }
  }
  async function hydrate() {
    status("loading");
    // Publish only a complete archive. A failed page must never cause
    // local matches to be re-uploaded as if the server had lost them.
    const remote = new Map();
    const revisions = new Map(),
      missing = [];
    const cached = cacheStore ? await cacheStore.read() : [];
    offlineRows = cached;
    if (stopped) return;
    if (incremental) {
      const res = await request("/api/matches?manifest=1", { cache: "no-store" });
      if (!res.ok) throw Error("HTTP " + res.status);
      const { versions } = await res.json();
      if (!Array.isArray(versions)) throw Error("Invalid manifest");
      const cache = new Map([...entries, ...cached].map((e) => [e.id, e]));
      for (const row of versions) {
        if (
          !row?.id ||
          typeof row.id !== "string" ||
          !row.revision ||
          typeof row.revision !== "string" ||
          revisions.has(row.id)
        )
          throw Error("Invalid revision");
        revisions.set(row.id, row.revision);
        const local = cache.get(row.id);
        if (local?.remoteRevision === row.revision && local.data) remote.set(row.id, local);
        else missing.push(row.id);
      }
    }
    const batches = [];
    if (!incremental) batches.push([]);
    for (let i = 0; i < missing.length; i += 8) batches.push(missing.slice(i, i + 8));
    for (const batch of batches) {
      let cursor = null;
      do {
        const url =
          "/api/matches?paged=1" +
          batch.map((id) => "&id=" + encodeURIComponent(id)).join("") +
          (cursor ? "&after=" + encodeURIComponent(cursor) : "");
        const response = await request(url, { cache: "no-store" });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const page = await response.json();
        if (stopped) return;
        if (!Array.isArray(page?.entries)) throw new Error("Invalid archive response");
        for (const entry of page.entries) {
          if (!entry?.id || typeof entry.id !== "string" || !entry.data || remote.has(entry.id)) {
            throw new Error("Invalid archive entry");
          }
          if (incremental && !batch.includes(entry.id)) throw Error("Unexpected archive id");
          remote.set(entry.id, incremental ? { ...entry, remoteRevision: revisions.get(entry.id) } : entry);
        }
        cursor = page.nextCursor ?? null;
        if (cursor !== null && (!cursor || cursor !== page.entries.at(-1)?.id))
          throw new Error("Invalid archive cursor");
      } while (cursor);
      if (batch.some((id) => !remote.has(id))) throw Error("Archive changed during sync");
    }
    if (cacheStore)
      void cacheStore.update(
        missing.map((id) => remote.get(id)),
        cached.filter((e) => !remote.has(e.id)).map((e) => e.id),
      );
    offlineRows = null;
    const merged = new Map(remote);
    for (const entry of entries) {
      if (!remote.has(entry.id) && !journal.deletedIds.includes(entry.id)) {
        // A previously synced record absent from a complete index was deleted
        // on another client. Pending writes are still replayed below.
        if (incremental && entry.remoteRevision) continue;
        merged.set(entry.id, entry);
        if (!journal.operations[entry.id]) enqueue(entry.id, "save", entry);
      }
    }
    for (const [id, op] of Object.entries(journal.operations)) {
      if (op.kind === "delete") merged.delete(id);
      else merged.set(id, op.entry);
    }
    for (const id of journal.deletedIds) merged.delete(id);
    entries = [...merged.values()].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    baseline = new Map(entries.map((e) => [e.id, signature(e)]));
    hydrated = true;
    onMerge(entries);
  }
  async function flush() {
    if (stopped || running || localOnly) {
      if (localOnly) status("local");
      return;
    }
    running = true;
    try {
      if (!hydrated) await hydrate();
      if (stopped) return;
      status("syncing");
      while (!stopped && Object.keys(journal.operations).length) {
        const [id, op] = Object.entries(journal.operations)[0];
        const response =
          op.kind === "delete"
            ? await request(`/api/matches/${encodeURIComponent(id)}`, { method: "DELETE" })
            : op.flagOnly
              ? await request("/api/matches", {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ id, includedInStats: op.entry.includedInStats }),
                })
              : await request("/api/matches", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ entry: slim(op.entry) }),
                });
        if (op.flagOnly && response.status === 404 && journal.operations[id] === op) {
          delete journal.operations[id];
          persist();
          continue;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        // A deletion/change queued while the request was in flight must survive its acknowledgement.
        if (journal.operations[id] === op) {
          delete journal.operations[id];
          persist();
        }
      }
      attempts = 0;
      status(storageFailed ? "error" : "synced", storageFailed ? "outbox-storage" : null);
    } catch (error) {
      if (!stopped && !hydrated && !attempts && offlineRows?.length) {
        // Hydrate only from the last complete local cache on network
        // failure. Never publish a partial page or infer remote deletes.
        const known = new Map(entries.map((e) => [e.id, e]));
        for (const row of offlineRows) {
          if (!known.has(row.id) && !journal.deletedIds.includes(row.id)) known.set(row.id, row);
        }
        entries = [...known.values()];
        baseline = new Map(entries.map((e) => [e.id, signature(e)]));
        onMerge(entries);
      }
      attempts += 1;
      status("error", error.message);
      later(Math.min(60000, 2000 * 2 ** Math.min(attempts, 5)));
    } finally {
      running = false;
    }
  }
  return {
    observe,
    start() {
      if (localOnly) status("local");
      else void flush();
    },
    retry() {
      attempts = 0;
      later(0);
    },
    // Explicit user import may restore a deliberately deleted local ID.
    allowRestore(ids) {
      journal.deletedIds = journal.deletedIds.filter((id) => !ids.includes(id));
      persist();
    },
    refreshFromStorage() {
      const other = readArchiveJournal(storage);
      const deleted = new Set([...journal.deletedIds, ...other.deletedIds]);
      journal.deletedIds = [...deleted];
      for (const id of deleted) {
        if (
          (other.operations[id]?.kind === "delete" || journal.operations[id]?.kind === "save") &&
          journal.operations[id]?.kind !== "delete"
        )
          enqueue(id, "delete");
      }
      const filtered = entries.filter((e) => !deleted.has(e.id));
      if (filtered.length !== entries.length) {
        entries = filtered;
        baseline = new Map(entries.map((e) => [e.id, JSON.stringify(slim(e))]));
        onMerge(entries);
      }
      later();
    },
    stop() {
      stopped = true;
      if (timer) cancel(timer);
    },
    flush,
    snapshot() {
      return JSON.parse(JSON.stringify(journal));
    },
  };
}
