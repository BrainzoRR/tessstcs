import { library, selectThrow } from "../src/lib/lineups.js";
import { fallBack } from "../src/lib/field.js";
import { advance } from "../src/lib/movement.js";
import test from "node:test";
import assert from "node:assert/strict";
import { point, clearLine, distance, nearestLane } from "../src/lib/navigation.js";
import { laneCost } from "../src/lib/occlusion.js";
import { withGeometry11, withGeometry12 } from "../src/lib/geometry.js";
import { assignHold, splitAngles, coachResponse, updateBelief, nerves, habits } from "../src/lib/tactical.js";
import { createRandomState, withRandomState } from "../src/lib/simulationRandom.js";
import { loadGun, stopDelay, shotPattern } from "../src/lib/gunplay.js";
import { resolveRay } from "../src/lib/marksmanship.js";
import { directorPlan, replayPick, streamTime } from "../src/lib/stream.js";
import { shotFrame } from "../src/lib/shotFrame.js";
import holds from "../src/lib/holdAngles.json" with { type: "json" };

// Awpy 2000955 sees daylight through these slivers of the v12 masks.
for (const [map, from, to] of [
  ["Dust", [418, 138], [374, 105]],
  ["Mirage", [337, 322], [267, 363]],
  ["Inferno", [235, 318], [350, 346]],
  ["Anubis", [399, 159], [348, 160]],
  ["Overpass", [305, 150], [368, 179]],
]) {
  test(map + " preserves an independently measured opening without changing old replays", () => {
    const a = point(from),
      b = point(to);
    assert.equal(
      withGeometry12(() => clearLine(map, a, b)),
      false,
    );
    assert.equal(clearLine(map, a, b), true);
    assert.equal(clearLine(map, b, a), true);
  });
}

test("NAV disfavours the unsupported direction and preserves special links", () => {
  const nav = new Uint16Array(400);
  nav[22] = 1;
  nav[23] = 256;
  assert.ok(laneCost(nav, 22, 23) > 0);
  nav[23] = 0;
  assert.ok(laneCost(nav, 22, 23) > 0);
  assert.equal(laneCost(nav, 23, 22), 0);
  assert.equal(laneCost(nav, 22, 315), 0);
});

test("reported positions expire, clear when seen, and never leak between floors", () => {
  const pos = point([269, 274]),
    goal = point([269, 258]);
  const b = {
    pos,
    speed: 1,
    memory: new Map([
      [1, { kind: "visual", pos: goal, at: 1 }],
      [2, { kind: "visual", pos: { ...goal, level: "lower" }, at: 3 }],
    ]),
  };
  assert.equal(updateBelief("Nuke", b, 3, []).length, 1);
  b.facing = { yaw: -Math.PI / 2 };
  assert.deepEqual(updateBelief("Nuke", b, 3, []), []);
  b.blindUntil = 5;
  assert.equal(updateBelief("Nuke", b, 3, []).length, 1);
  assert.deepEqual(updateBelief("Nuke", b, 8, []), []);
});
test("holds come from distinct demos and respect manual assignments", () => {
  const all = new Set();
  for (const [map, d] of Object.entries(holds)) {
    assert.ok(d.sources.length >= 2);
    for (const source of d.sources) {
      assert.ok(!all.has(source));
      all.add(source);
    }
    for (const side of ["CT", "T"]) {
      const [x, y, lower] = d[side][0];
      const b = {
        side,
        anchor: point([x, y], lower ? "lower" : "upper"),
        assigned: true,
        habits: { reach: 112 },
        gun: { id: "AWP" },
      };
      const run = () => withRandomState(createRandomState(map), () => assignHold(map, b, [], events));
      const events = [];
      run();
      assert.equal(events.length, 0);
      b.assigned = false;
      run();
      assert.equal(events[0]?.kind, "proAngle");
      assert.ok(clearLine(map, b.anchor, b.watch));
    }
  }
  assert.equal(holds.Cache, undefined);
});

test("captain and coach require repeated evidence and abandon a stale call", () => {
  const state = {
    side: "CT",
    players: [{ isCaptain: true, gameSense: 70 }],
    team: { coach: { tacticalRating: 68, mapKnowledge: 70 } },
    patterns: [{ rush: "A" }, { site: "A" }],
  };
  const plan = {};
  coachResponse(state, plan, false);
  assert.equal(plan.response, undefined);
  coachResponse(state, plan, true);
  assert.equal(plan.response.lane, "A");
  state.patterns.push({ site: "A" }, { site: "B" }, {});
  const fresh = {};
  coachResponse(state, fresh, true);
  assert.equal(fresh.response, undefined);
  state.side = "T";
  state.patterns = [{ push: "B" }, { sniper: { lane: "B" } }];
  coachResponse(state, fresh, true);
  assert.equal(fresh.response.kind, "punish");
});
test("second man covers the long angle and stress cannot force a pause in a fight", () => {
  const pos = point([242, 270]),
    near = point([255, 270]),
    far = point([290, 270]);
  const a = { id: 1, p: { alive: true }, pos, reports: [] },
    b = { ...a, id: 2, lead: a, reports: [] };
  a.partner = b;
  splitAngles("Nuke", a, [far, near], 15);
  splitAngles("Nuke", b, [near, far], 15);
  assert.equal(a.reservedAngle.pos, near);
  assert.equal(b.reservedAngle.pos, far);
  assert.equal(b.reports[0].kind, "splitAngles");
  Object.assign(b, {
    engaged: true,
    habits: { lapse: 1, composure: 0.5 },
    advantage: -1,
    memory: new Map([[1, { at: 15, pos }]]),
  });
  withRandomState(createRandomState("lapse"), () => nerves(b, 16));
  assert.equal(b.freeze, undefined);
  b.engaged = false;
  withRandomState(createRandomState("lapse"), () => nerves(b, 16));
  assert.equal(b.freeze, 16.5);
});
test("tempo, composure, braking and spray transfer respond to the same ratings", () => {
  const b = {
    style: { risk: 0.8, nerve: 0.6, trust: 0.9, error: 0.1, precision: 0.75, patience: 0.4, control: 0.75 },
    traits: { movement: 0.7, discipline: 0.8 },
    p: { consistency: 50 },
    gun: loadGun("AK47"),
    speed: 20,
    motor: { vx: 0, vy: 0 },
  };
  b.habits = habits(b, { round: 1, pressure: 0 });
  assert.ok(habits(b, { round: 27, pressure: 1 }).composure < b.habits.composure);
  const delay = stopDelay(b);
  b.motor.vx = 19;
  assert.ok(stopDelay(b) > delay);
  b.gun.chain = 5;
  b.gun.previous = "A";
  const steady = shotPattern(b, { id: "A" }, 45, 10),
    transfer = shotPattern(b, { id: "B" }, 45, 10);
  assert.ok(transfer.transfer && !steady.transfer);
  assert.ok(transfer.recoil[1] > steady.recoil[1]);
});
test("only a traversed material layer costs penetration energy", () => {
  const g = loadGun("AWP");
  assert.equal(resolveRay("Mirage", point([144, 138]), point([132, 146]), 0, 45, g), "chest");
  assert.equal(g.barrier.layers, 1);
  assert.ok(g.barrier.retained > 0 && g.barrier.retained < 1);
  assert.equal(resolveRay("Nuke", point([258, 290]), point([288, 308]), 0, 64, loadGun("AWP")), null);
});
test("observer clips a miss at a wall and skips cross-floor trails", () => {
  const a = point([258, 290]),
    b = point([288, 308]);
  const tracks = new Map([
    [1, { start: a, legs: [] }],
    [2, { start: b, legs: [] }],
  ]);
  const frame = () => shotFrame("Nuke", [], tracks, { at: 1.04, id: 1, target: 2, ray: { x: 0, z: 64 } });
  const { from, tip, clipped } = frame();
  assert.ok(clipped && distance(from, tip) < distance(from, b));
  tracks.get(2).start = { ...b, level: "lower" };
  assert.equal(frame(), null);
});
test("director favors the decisive lower-floor fight and slows the multi-kill replay", () => {
  const fight = (t, level) => ({
    from: 2,
    until: 3,
    t,
    ct: t + 1,
    a: point([220, 200], level),
    b: point([244, 200], level),
  });
  const round = {
    winnerKey: "A",
    bursts: [fight(1, "upper"), fight(3, "lower")],
    actions: [{ kind: "shot", id: 3, target: 4, at: 2.5, damage: 100 }],
  };
  const [cut] = directorPlan(round, {
    intro: 0,
    live: 6000,
    points: [
      { at: 0, ms: 0 },
      { at: 6, ms: 6000 },
    ],
  });
  assert.equal(cut.level, "lower");
  assert.equal(cut.focus.victimPositionSeed.level, "lower");
  assert.ok(cut.start < 2000);
  const kills = [
    { elapsed: 7, killerId: 1 },
    { elapsed: 8, killerId: 1 },
    { elapsed: 16, killerId: 3 },
  ].map((k) => ({ ...k, killerTeamKey: "A" }));
  const decisive = replayPick(round, kills);
  assert.equal(decisive, kills[1]);
  const plan = { intro: 0, decisive, replayStart: 1000, replayEnd: 2000, finish: 9 };
  assert.equal(streamTime(plan, 1790), 8);
  assert.ok(streamTime(plan, 1340) > 7 && streamTime(plan, 1900) > 8);
});

test("snapped grenade endpoints remain versioned when swapping between archived matches", () => {
  const line = library("Nuke")[45];
  const use = () => {
    const squad = [{ pos: nearestLane("Nuke", line.start), p: { utility: 80 } }];
    return selectThrow("Nuke", squad, line.ct, line.grenade, line.end, line.time).pos;
  };
  assert.deepEqual(withGeometry12(use), point([294, 238], "lower"));
  assert.deepEqual(withGeometry11(use), point([282, 242], "lower"));
  assert.deepEqual(withGeometry12(use), point([294, 238], "lower"));
});

test("a retreat can break contact with a short, clear lateral step on Nuke", () => {
  const b = { pos: point([242, 222]), habits: { restraint: 0.8 } },
    enemy = { pos: point([234, 242]) };
  assert.ok(clearLine("Nuke", b.pos, enemy.pos));
  assert.ok(fallBack("Nuke", b, enemy, 5, "disengage", []));
  assert.ok(distance(b.pos, b.evade.goal) < 11);
  assert.ok(clearLine("Nuke", b.pos, b.evade.goal));
  assert.equal(clearLine("Nuke", b.evade.goal, enemy.pos), false);
  assert.equal(fallBack("Nuke", b, enemy, 5.25, "disengage", []), false);
});

test("Nuke landing remains occupied when the two floors have the exact same XY", () => {
  const upper = point([282, 170]),
    lower = point([282, 170], "lower");
  const b = {
    id: "entering",
    habits: {},
    pos: upper,
    pace: 16,
    moves: [],
    offset: 3,
    path: { nodes: [upper, lower], lengths: [0, 10], length: 10 },
  };
  const other = { id: "guard", p: { alive: true }, pos: lower };
  advance("Nuke", b, 5, [], [other]);
  assert.equal(b.pos.level, "upper");
  advance("Nuke", b, 5.25, [], [], [], [other]);
  assert.equal(b.pos.level, "upper");
  other.pos = point([282, 194], "lower");
  advance("Nuke", b, 5.5, [], [other]);
  assert.equal(b.pos.level, "lower");
});
