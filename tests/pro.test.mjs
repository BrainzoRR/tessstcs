import { test } from "node:test";
import assert from "node:assert/strict";
import { historyEntry, request, harness } from "./api-test-helpers.mjs";
import { library, activeSmoke, trace, blastFlash, demos } from "../src/lib/lineups.js";
import { prepareSeries, counterPlan } from "../src/lib/preparation.js";
import { point } from "../src/lib/navigation.js";
import { performance, labValues, measure, labRow } from "../src/lib/review.js";
test("no silent re-roll over an existing recorded series", async () => {
  const e = historyEntry("series4_trial");
  const h = harness([e]);
  const fake = structuredClone(e);
  fake.data.seriesScore = { teamA: 0, teamB: 2 };
  assert.equal((await h.matches.POST(request(fake))).status, 409);
  assert.equal((await h.sync.POST(request([fake]))).status, 409);
  assert.equal((await h.matches.POST(request({ ...e, includedInStats: false }))).status, 200);
  assert.equal(h.stored.get(e.id).includedInStats, false);
  assert.equal(h.stored.get(e.id).dataJson, h.entryToRow(e).dataJson);
});
test("all extracted paths have a source, valid release and endpoint, and five intermediate positions", () => {
  for (const map of Object.keys(demos)) {
    const lines = library(map);
    for (const name of ["smoke", "he", "molotov", "flash"]) assert.ok(lines.some((l) => l.grenade === name));
    for (const l of lines) {
      const path = trace(map, { lineup: l.index, pos: l.end, origin: l.start });
      assert.equal(path.length, 7);
      assert.ok(l.tick > l.flight * 64 && l.round > 0 && l.flight > 0);
      assert.ok(path.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
    }
  }
});
test("HE opens a temporary gap and looking away reduces exposure", () => {
  const e = { kind: "smoke", elapsed: 1, until: 19, gaps: [[4, 5.5]] };
  assert.deepEqual(
    [3, 4, 5, 5.5, 19].map((t) => activeSmoke(e, t)),
    [true, false, false, true, false],
  );
  const bots = [0, Math.PI].map((yaw) => ({
    p: { alive: true },
    pos: point([340, 198]),
    ct: false,
    facing: { yaw },
  }));
  blastFlash("Mirage", { pos: point([344, 198]), ct: true }, bots, [], 3, () => {});
  assert.ok(bots[0].blindUntil > bots[1].blindUntil);
});
test("scouts ignore later results, reward stable pairs and distinguish weak buys", () => {
  const a = {
      id: "a",
      players: [
        { id: "1", nickname: "One" },
        { id: "2", nickname: "Two" },
      ],
    },
    b = { id: "b", players: [] };
  const r = {
    sides: { teamA: "CT", teamB: "T" },
    roundType: { teamB: "eco" },
    winnerSide: "CT",
    bombPlanted: true,
    plantSite: "B",
    playerRoundStats: { teamA: a.players },
    timeline: [],
  };
  const data = {
    teamA: a,
    teamB: b,
    players: a.players.map((p) => ({ ...p, teamKey: "teamA" })),
    maps: [{ mapName: "Dust", rounds: Array(12).fill({ ...r, roundType: { teamB: "full" } }) }],
  };
  const entries = ["2026-02-01", "2026-05-01"].map((matchDate) => ({ data, matchDate }));
  const reports = prepareSeries(a, b, entries, "2026-04-01");
  assert.equal(reports.teamA.pairs["1"]["2"], 0.1);
  const call = {};
  counterPlan(
    { side: "CT", team: { report: reports.teamA, coach: { tacticalRating: 90, mapKnowledge: 85 } } },
    "Dust",
    call,
  );
  assert.equal(call.stack, "B");
  const row = labRow();
  measure(row, r);
  assert.equal(labValues(row)[0], 100);
  assert.equal(performance(entries, "Dust")[0].n, 24);
});
