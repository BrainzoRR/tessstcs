import test from "node:test";
import assert from "node:assert/strict";
import { formats, schedule } from "../src/lib/tournament.js";
import { createArchiveSync } from "../src/lib/archiveSync.js";
import { loadGun, serviceGun, acquisition } from "../src/lib/gunplay.js";
import { readStack, anticipate } from "../src/lib/intel.js";
import { point } from "../src/lib/navigation.js";
import { harness, request, historyEntry } from "./api-test-helpers.mjs";
for (const format of formats)
  for (const n of format === "swiss" ? [8, 16] : [4, 8, 16]) {
    test(format + " " + n + " teams, full bracket and restore", () => {
      for (let seed = 0; seed < 10; seed++) {
        const event = {
          name: "Cup",
          id: "demo",
          format,
          teams: Array.from({ length: n }, (_, i) => ({ id: "t" + i, name: "Team " + i })),
          series: ["BO1", "BO3", "BO5"][seed % 3],
          start: "2026-02-26",
        };
        const history = [],
          loss = new Map(),
          met = new Set();
        let state;
        for (let i = 0; i < 25; i++) {
          state = schedule(event, history);
          if (state.champion) break;
          assert.equal(state.conflicts.length, 0);
          const round = state.rounds.at(-1),
            seen = new Set();
          for (const g of round.games) {
            assert.ok(!seen.has(g.a) && !seen.has(g.b) && g.a !== g.b);
            seen.add(g.a);
            seen.add(g.b);
            if (g.stage === "Swiss Stage" || g.stage === "Group Stage") {
              const k = [g.a, g.b].sort().join("/");
              assert.ok(!met.has(k), k);
              met.add(k);
            }
            const win = seed === 0 ? false : Math.sin(seed * 345 + history.length * 97) > 0;
            const lost = win ? g.b : g.a;
            loss.set(lost, (loss.get(lost) ?? 0) + 1);
            const needed = (+g.series[2] + 1) / 2;
            history.push({
              id: g.slot,
              data: {
                format: g.series,
                teamA: { id: g.a },
                teamB: { id: g.b },
                seriesScore: { teamA: win ? needed : 0, teamB: win ? 0 : needed },
                winnerKey: win ? "teamA" : "teamB",
                record: { settings: { competition: { event, slot: g.slot } } },
              },
            });
          }
        }
        assert.ok(state.champion);
        assert.equal(state.accepted.length, history.length);
        if (format === "double")
          for (const t of event.teams) if (t.id !== state.champion) assert.equal(loss.get(t.id), 2);
        if (format === "single") assert.equal(history.length, n - 1);
        assert.equal(schedule(event, history.reverse()).champion, state.champion);
        assert.ok(!schedule(event, [...history, history[0]]).champion);
      }
    });
  }
test("manifest fetches only changed records and honors remote deletion", async () => {
  const entries = ["a", "b", "gone"].map((id) => ({ ...historyEntry(id), remoteRevision: "1" }));
  let merged;
  const urls = [];
  const q = createArchiveSync({
    initialEntries: entries,
    storage: { getItem: () => null },
    incremental: true,
    onMerge: (v) => (merged = v),
    request: async (url) => {
      urls.push(url);
      return {
        ok: true,
        json: async () =>
          url.includes("manifest")
            ? {
                versions: [
                  { id: "a", revision: "1" },
                  { id: "b", revision: "2" },
                ],
              }
            : { entries: [historyEntry("b")] },
      };
    },
  });
  await q.flush();
  q.stop();
  assert.deepEqual(urls, ["/api/matches?manifest=1", "/api/matches?paged=1&id=b"]);
  assert.deepEqual(
    merged.map((e) => e.remoteRevision),
    ["1", "2"],
  );
});
test("targeted page is bounded, preview manifest disabled", async () => {
  const h = harness();
  await h.matches.GET(request(null, "?paged=1&id=a&id=b"));
  assert.deepEqual(h.calls[0][1].where.id.in, ["a", "b"]);
  assert.equal((await harness([], true).matches.GET(request(null, "?manifest=1"))).status, 403);
});
test("no stack call from sound or expired reports", () => {
  const bot = { memory: new Map([1, 2, 3].map((key) => [key, { key, at: 1, kind: "sound", lane: "A" }])) };
  assert.equal(readStack(bot, "A", 2), false);
  bot.memory.forEach((f) => (f.kind = "visual"));
  assert.equal(readStack(bot, "A", 2), true);
  assert.equal(readStack(bot, "A", 7), false);
  const fact = { pos: point([342, 198]), at: 0, velocity: { x: 0.001, y: 0 } };
  assert.equal(anticipate("Mirage", { p: { gameSense: 92 } }, fact, 5), fact.pos);
});
test("sidearm has a persistent magazine, and a turn costs time", () => {
  const gun = loadGun("AK47");
  gun.rounds = 0;
  const b = { gun, engaged: true, pos: point([100, 100]), p: { aim: 80, gameSense: 80 }, facing: { yaw: 0 } },
    actions = [];
  serviceGun(b, 1, actions);
  assert.equal(b.gun.id, "GLOCK");
  b.gun.rounds = 11;
  b.engaged = false;
  serviceGun(b, 3, actions);
  assert.equal(b.gun, gun);
  assert.equal(b.pistol.rounds, 11);
  assert.ok(
    acquisition(b, 0, 4, { pos: point([90, 100]) }) > acquisition(b, 0, 4, { pos: point([110, 100]) }),
  );
});
import { crowdCue } from "../src/lib/arena.js";
import { library } from "../src/lib/lineups.js";
import { formation } from "../src/lib/movement.js";
import { MAP_ZONES } from "../src/lib/contacts.js";
import { location, nearestLane } from "../src/lib/navigation.js";
test("no early crowd spoilers, escalating reactions", () => {
  const s = {
    timeline: [1, 2, 3, 4].map((elapsed) => ({ elapsed, kind: "kill", killerId: "ace" })),
    endedAt: 4,
    clutch: { size: 2 },
  };
  assert.deepEqual(
    s.timeline.map((_, i) => crowdCue(s, i)),
    [null, "cheers", "cheers", "roar"],
  );
});
test("manual holding positions for both sites, including duplicate callout names", () => {
  for (const [map, lanes] of Object.entries(MAP_ZONES)) {
    for (const [lane, zones] of Object.entries(lanes)) {
      for (const z of zones) {
        const p = { id: "p", positions: { [map]: { CT: lane + "/" + z } } };
        const { bots } = formation(
          map,
          { teamA: { side: "CT", players: [p], team: {} } },
          { p: lane },
          "A",
          28,
          75,
          "A",
        );
        assert.deepEqual(bots[0].anchor, nearestLane(map, location(map, z, lane, "p")));
      }
    }
    if (map !== "Cache") assert.ok(new Set(library(map).map((l) => l.source)).size >= 2);
  }
});
test("cached stats flag sends only id and boolean and a failed page cannot remove history", async () => {
  const row = { ...historyEntry("series4_foo"), remoteRevision: "3" };
  const requests = [];
  const q = createArchiveSync({
    initialEntries: [row],
    storage: { getItem: () => null, setItem() {} },
    incremental: true,
    request: async (url, opts) => {
      requests.push([url, opts]);
      return { ok: true, json: async () => ({ versions: [{ id: row.id, revision: "3" }] }) };
    },
  });
  await q.flush();
  q.observe([{ ...row, includedInStats: false }]);
  await q.flush();
  q.stop();
  assert.equal(requests[1][1].method, "PATCH");
  assert.deepEqual(JSON.parse(requests[1][1].body), { id: row.id, includedInStats: false });
  const h = harness([], true);
  assert.equal((await h.matches.PATCH(request({ id: row.id, includedInStats: false }))).status, 403);
  assert.equal((await harness().matches.PATCH(request({ id: "", includedInStats: 1 }))).status, 400);
  let merged = false;
  const bad = createArchiveSync({
    initialEntries: [row],
    incremental: true,
    onMerge: () => {
      merged = true;
    },
    request: async (url) => ({
      ok: true,
      json: async () =>
        url.includes("manifest") ? { versions: [{ id: "b", revision: "2" }] } : { entries: [] },
    }),
  });
  await bad.flush();
  bad.stop();
  assert.equal(merged, false);
  assert.equal(Object.keys(bad.snapshot().operations).length, 0);
});
import { route, spawn } from "../src/lib/navigation.js";
import { route as previousRoute } from "../src/lib/v4/navigation.js";
import { withClassicTerrain } from "../src/lib/terrain.js";
test("archived v5 A* preserves exact v4 paths across maps and floors", () => withClassicTerrain(() => {
  for (const [map, lanes] of Object.entries(MAP_ZONES)) {
    for (const [lane, zones] of Object.entries(lanes)) {
      for (const [index, z] of zones.entries()) {
        const dest = nearestLane(map, location(map, z, lane, "p"));
        const start = spawn(map, index % 2 ? "CT" : "T", index % 5);
        assert.deepEqual(route(map, start, dest).nodes, previousRoute(map, start, dest).nodes);
      }
    }
  }
}));
test("offline startup shows cached history without writing back partial data", async () => {
  const rows = [{ ...historyEntry("cached"), remoteRevision: "1" }];
  let merged;
  const q = createArchiveSync({
    cacheStore: { read: async () => rows },
    incremental: true,
    request: async () => {
      throw Error("offline");
    },
    onMerge: (v) => (merged = v),
  });
  await q.flush();
  q.stop();
  assert.deepEqual(merged, rows);
  assert.equal(Object.keys(q.snapshot().operations).length, 0);
});
