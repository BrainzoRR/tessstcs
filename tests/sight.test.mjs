import test from "node:test";
import assert from "node:assert/strict";
import { point, clearLine, route, walk } from "../src/lib/navigation.js";
import { calloutAt } from "../src/lib/contacts.js";
import { inform, recall, rotateTo, observe, readiness } from "../src/lib/intel.js";
import { elevation } from "../src/lib/terrain.js";

test("Dust mid doors see down mid, but cannot engage through tunnel walls", () => {
  for (const x of [222, 226, 230, 234])
    for (const y of [154, 166, 174]) {
      const a = point([x, y]);
      assert.equal(calloutAt("Dust", a).name, "mid doors");
      for (const xy of [
        [54, 222],
        [82, 214],
        [110, 230],
        [134, 234],
        [154, 198],
        [186, 202],
      ]) {
        const b = point(xy);
        assert.equal(clearLine("Dust", a, b), false);
        assert.equal(clearLine("Dust", b, a), false);
      }
    }
  assert.ok(!clearLine("Dust", point([226, 154]), point([226, 214]))); // door leaf
  assert.ok(clearLine("Dust", point([230, 158]), point([226, 214]))); // through the gap
  assert.ok(!clearLine("Dust", point([234, 166]), point([234, 210]))); // Xbox
  assert.equal(calloutAt("Dust", point([86, 214])).name, "tunnels");
  assert.equal(calloutAt("Dust", point([174, 204])).name, "lower tunnels");
});

test("players can traverse both decks without climbing through a bridge", () => {
  for (const [map, x, y, left, right] of [
    ["Anubis", 250, 294, 230, 270],
    ["Dust", 314, 114, 286, 350],
  ]) {
    const road = route(map, point([left, y]), point([right, y]));
    const under = walk(road, x - left),
      top = point([x, y]);
    assert.ok(under.under);
    assert.ok(elevation(map, top) - elevation(map, under) > 100);
    assert.ok(clearLine(map, point([left, y]), point([right, y])));
    assert.ok(!clearLine(map, under, top));
    assert.ok(!clearLine(map, top, under));
    assert.ok(route(map, under, top).length > 20);
  }
  assert.equal(clearLine("Nuke", point([270, 250]), point([270, 250], "lower")), false);
});

test("calls arrive late, expire, and do not follow a hidden carrier", () => {
  const make = () => ({
    memory: new Map(),
    radio: [],
    rank: 0,
    lane: "A",
    p: { alive: true, gameSense: 80 },
  });
  const a = make(),
    b = make(),
    pos = point([102, 100]);
  inform(a, [a, b], { pos, kind: "visual", bomb: true, lane: "B", key: "carrier" }, 3);
  assert.equal(rotateTo(b, 3), undefined);
  recall(b, 4);
  assert.equal(rotateTo(b, 4), "B");
  pos.x = 0.7;
  assert.equal(b.memory.get("carrier").pos.x, 102 / 500);
  recall(b, 20);
  assert.equal(b.memory.size, 0);
  assert.equal(rotateTo(b, 20), undefined);
});

test("walking is quiet and a sound never reveals the exact enemy or C4", () => {
  const b = { memory: new Map(), pos: point([220, 200]), ct: true, p: { gameSense: 80 } };
  const t = { pos: point([216, 222]), id: "runner", speed: 25, leg: { pace: 11 } };
  observe("Dust", b, t, [b], 0, false, true);
  assert.equal(b.memory.size, 0);
  t.leg.pace = 22;
  observe("Dust", b, t, [b], 1, false, true);
  assert.equal(b.memory.get(t.id).bomb, false);
  assert.notDeepEqual(b.memory.get(t.id).pos, t.pos);
  b.facing = { yaw: 1.75 };
  const held = readiness("Dust", b, t, 2);
  b.facing.yaw -= Math.PI;
  assert.ok(readiness("Dust", b, t, 2) < held);
});

import { roundStats } from "../src/lib/roundStats.js";
import { streamPlan, streamTime, duelCamera, spreadNumbers } from "../src/lib/stream.js";

test("round breakdowns respect maps, legacy metadata, exclusions and attempts across series", () => {
  const players = [
    { nickname: "North", id: "n", rating: 1.2, roundsPlayed: 20 },
    { nickname: "South", id: "s" },
  ];
  const round = {
    winnerKey: "teamB",
    playerRoundStats: { teamA: [players[0]], teamB: [players[1]] },
    timeline: [
      { kind: "smoke", actorId: "s" },
      {
        kind: "kill",
        meta: {
          killerNickname: "North",
          victimNickname: "South",
          killerTeamKey: "teamA",
          killerZone: "mid doors",
          zone: "mid",
          site: "Mid",
          flashAssistId: "s",
        },
      },
      { kind: "clutch", actorId: "n", clutchAttempt: true },
      { kind: "damage", fireDamage: true, actorId: "s", damage: 12 },
    ],
  };
  const data = {
    teamA: { name: "Z" },
    teamB: { name: "A" },
    winnerKey: "teamB",
    players,
    maps: [
      { mapName: "Dust", rounds: [round], winnerKey: "teamB" },
      {
        mapName: "Nuke",
        rounds: [{ ...round, winnerKey: "teamA", clutch: { nickname: "North", size: 2 } }],
        winnerKey: "teamA",
      },
    ],
  };
  const archive = [{ data }, { data }, { data, includedInStats: false }];
  const stats = roundStats(archive),
    dust = roundStats(archive, "Dust");
  assert.equal(stats.openings[0].conversion, 50);
  assert.equal(stats.clutches[0].total, 4);
  assert.equal(stats.clutches[0].won, 2);
  assert.equal(stats.form[0].rounds, 40);
  assert.equal(dust.clutches[0].lost, 2);
  assert.equal(
    dust.positions.reduce((s, p) => s + p.firstDeaths, 0),
    2,
  );
  assert.equal(dust.duels[0].leftMaps, 2);
  assert.equal(dust.duels[0].rightMaps, 0);
  assert.equal(dust.utility[0].flashAssists, 2);
  assert.equal(dust.utility[0].utilityDamage, 24);
  assert.equal(dust.utility[0].smokes, 2);
  assert.equal(dust.form.length, 0);
});

test("intro holds the clock, replay can zoom, label separation preserves both original coordinates", () => {
  const frag = {
    kind: "kill",
    elapsed: 34,
    killerPositionSeed: point([224, 154]),
    victimPositionSeed: point([224, 214]),
  };
  const round = { timeline: [frag], endedAt: 36 };
  const normal = streamPlan(round, 5, false),
    plan = streamPlan(round, 5, false, 5400);
  assert.equal(streamTime(plan, 5300), 0);
  assert.equal(plan.frames[0], normal.frames[0] + 5400);
  assert.equal(streamTime(plan, plan.frames[0]), 34);
  const view = { left: 0, top: 0, width: 1, height: 1 };
  assert.ok(duelCamera(frag, view));
  assert.equal(duelCamera({ ...frag, victimPositionSeed: point([224, 214], "lower") }, view), null);
  const [a, b] = spreadNumbers(
    [
      { x: 55, y: 50 },
      { x: 55, y: 50 },
    ],
    10,
    110,
    100,
  );
  assert.ok(Math.hypot(a.dx - b.dx, a.dy - b.dy) >= 20);
  assert.deepEqual([a.x, a.y, b.x, b.y], [55, 50, 55, 50]);
});
