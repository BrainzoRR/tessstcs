import test from "node:test";
import assert from "node:assert/strict";
import { tournament } from "../src/lib/proSamples.js";
import { MAP_POOL, RESERVE_MAPS } from "../src/lib/simulation.js";
import { arrival } from "../src/lib/matchplay.js";
import { pool } from "../src/lib/matchcraft.js";
import { nearestLane, point, distance } from "../src/lib/navigation.js";
import { selectThrow, tournamentThrows, trace } from "../src/lib/lineups.js";
import { withRandomState, createRandomState } from "../src/lib/simulationRandom.js";
import { assignHold } from "../src/lib/tactical.js";

test("the 2026 series covers every playable map and both sides", () => {
  assert.deepEqual(Object.keys(tournament).sort(), [...MAP_POOL, ...RESERVE_MAPS].sort());
  assert.equal(tournament.Cache.maps, 69);
  assert.equal(tournament.Cache.rounds, 1448);
  assert.equal(tournament.Cache.utility, 29171);
  for (const [map, data] of Object.entries(tournament)) {
    assert.ok(data.maps > 0 && data.positions > data.rounds * 20);
    for (const side of ["T", "CT"]) {
      const profile = data[side];
      assert.ok(profile.lines.length && profile.post.length && profile.arrivals.length);
      for (const [x, y, lower, n, min, mid, max] of profile.arrivals) {
        assert.ok(n >= 10 && n <= data.rounds && min <= mid && mid <= max);
        if (lower) assert.equal(map, "Nuke");
        const exact = arrival(map, side, point([x, y], lower ? "lower" : "upper"), 0.5, true);
        assert.deepEqual(exact, { n, seconds: mid });
      }
      assert.ok(pool(map, side, true).length >= 5);
      const lines = tournamentThrows(map).filter((l) => l.ct === (side === "CT"));
      for (const grenade of ["flash", "smoke", "he", "molotov"]) {
        assert.ok(lines.some((l) => l.grenade === grenade));
      }
      for (const l of lines) {
        assert.ok(l.count >= 1 && l.match > 0 && l.round > 0 && l.time >= 0 && l.flight > 0 && l.flight <= 4);
        if (l.grenade === "he") assert.equal(l.flight, 1.609);
        for (const p of [l.start, l.end]) assert.ok(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1);
      }
    }
  }
});

test("Cache uses measured CT spawns and contact angles while preserving archive defaults", () => {
  const now = pool("Cache", "CT", true);
  assert.ok(now.every((p) => p.y * 500 < 245));
  assert.notDeepEqual(pool("Cache", "CT"), now);
  const anchor = point([150, 250]);
  assert.equal(arrival("Cache", "CT", anchor, 0.5, false), undefined);
  assert.ok(arrival("Cache", "CT", anchor, 0.5, true).n > 10);
  const b = { anchor, side: "CT", gun: { id: "AWP" }, habits: { reach: 100 }, tournament: true };
  const actions = [];
  withRandomState(createRandomState("angles"), () => assignHold("Cache", b, [], actions));
  assert.equal(actions[0]?.kind, "duelAngle");
  assert.ok(distance(b.anchor, anchor) < 37);
});

test("a measured Cache throw consumes a real flight model with a bounded release and landing", () => {
  const map = "Cache";
  for (const type of ["smoke", "molotov", "flash", "he"]) {
    const found = withRandomState(createRandomState("pair-" + type), () => {
      for (const line of tournamentThrows(map)) {
        if (line.grenade !== type) continue;
        const actor = { pos: nearestLane(map, line.start), p: { utility: 83 }, pro: true, tournament: true };
        const shot = selectThrow(map, [actor], line.ct, type, line.end, line.time);
        if (shot?.sample == null) continue;
        const record = tournamentThrows(map)[shot.sample];
        assert.equal(record.ct, line.ct);
        assert.equal(record.grenade, type);
        assert.ok(distance(record.start, actor.pos) <= 26 && distance(shot.pos, record.end) <= 16);
        assert.ok(shot.arc.length > 0 && shot.arc.every((p) => p.every(Number.isFinite)));
        const points = trace(map, { ...shot, origin: actor.pos });
        assert.deepEqual(points.at(-1), shot.pos);
        assert.ok(!shot.lineup);
        return true;
      }
    });
    assert.equal(found, true, type);
  }
});
