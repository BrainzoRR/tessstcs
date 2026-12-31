import { advance, maneuver } from "../src/lib/movement.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  character,
  prepareIntent,
  planContest,
  pairEntry,
  syncEntry,
  clutchMove,
} from "../src/lib/intent.js";
import { equip, stride, speedLimit, trackVelocity, momentum } from "../src/lib/locomotion.js";
import {
  bodyPart,
  resolveRay,
  checkBlindRay,
  acquireSight,
  fireRay,
  followThrough,
} from "../src/lib/marksmanship.js";
import { tendencies } from "../src/lib/dynamics.js";
import { loadGun } from "../src/lib/gunplay.js";
import { point, mapLayout, route, distance } from "../src/lib/navigation.js";
import { traits } from "../src/lib/playbook.js";
import { hear } from "../src/lib/perception.js";
import { withRandomState, createRandomState } from "../src/lib/simulationRandom.js";
import profiles from "../src/lib/routeProfiles.json" with { type: "json" };

const run = (fn) => withRandomState(createRandomState("realism10"), fn);
const context = { round: 1, mapIndex: 0, pressure: 0 };
// The door leaf crosses x=226. Use the clear corridor south of the doors for gun mechanics.
const mid = (y) => point([222, y + 32]);
function actor(id, y = 154) {
  const p = {
    id,
    nickname: id,
    age: 20,
    role: "Rifler",
    aim: 82,
    entry: 82,
    gameSense: 82,
    utility: 83,
    consistency: 82,
    clutch: 80,
    hp: 100,
    alive: true,
    roundLoadout: { weaponType: "rifle" },
  };
  const pos = mid(y);
  return {
    p,
    id,
    start: pos,
    pos,
    anchor: pos,
    hold: mid(214),
    lane: "Mid",
    peek: Infinity,
    release: 60,
    side: "T",
    gun: loadGun("AK47"),
    traits: traits(p),
    style: tendencies(p, traits(p)),
    motor: { speed: 0, at: 0, vx: 0, vy: 0 },
    speed: mapLayout("Dust").speed,
    memory: new Map(),
    radio: [],
  };
}

test("automatic signatures persist after transfers, explicit style takes precedence, stress raises errors", () => {
  const a = actor("donk");
  const read = (name, style) => character({ ...a.p, nickname: name, style }, a.style, context);
  assert.ok(read("donk").risk > read("ropz").risk);
  assert.ok(read("Jame").save > read("m0NESY").save);
  assert.equal(read("DONK", "patient").risk, a.style.risk);
  const player = read("custom");
  assert.deepEqual(character({ ...a.p, id: "new", nickname: "custom" }, a.style, context), player);
  assert.ok(character(a.p, a.style, { round: 29, mapIndex: 2, pressure: 1 }).error > player.error);
});

test("profile data has distinct source demos, usable route times and explicit floors", () => {
  const sources = new Set();
  assert.equal(Object.keys(profiles).length, 7);
  for (const [map, profile] of Object.entries(profiles)) {
    assert.ok(profile.rounds > 0);
    for (const name of profile.sources) {
      assert.ok(!sources.has(name));
      sources.add(name);
    }
    for (const side of ["CT", "T"]) {
      const v = profile[side];
      assert.ok(v.spacing > 0 && v.pause > 0 && v.pause < 1 && v.rotation > 0 && v.post.length);
      assert.ok(v.lines.some((line) => line.length === 10));
      for (const line of v.lines) {
        assert.ok([4, 7, 10].includes(line.length));
        for (let i = 3; i < line.length; i += 3)
          assert.ok(line[i] === 0 || (map === "Nuke" && line[i] === 1));
      }
    }
  }
  const b = actor("manual");
  b.assigned = true;
  const anchor = b.anchor;
  run(() => prepareIntent("Dust", b, context, []));
  assert.equal(b.anchor, anchor);
  assert.equal(b.line, undefined);
});

test("an escort moves toward the fallen entry and does not follow a hidden killer", () => {
  const lead = actor("a"),
    support = actor("b", 174),
    carrier = actor("c", 188),
    actions = [];
  lead.style.risk = 0.95;
  lead.spacing = support.spacing = 16;
  run(() => pairEntry("Dust", [lead, support, carrier], carrier, "Mid", 60, actions));
  assert.equal(actions[0].kind, "drawFire");
  assert.equal(support.lead, lead);
  assert.ok(support.release > lead.release);
  lead.p.alive = false;
  syncEntry("Dust", support, lead.release + 0.25, actions);
  assert.equal(actions.at(-1).kind, "tradeRun");
  assert.ok(distance(support.trade.goal, lead.pos) < 5);
});

test("smoke on the contested point forces a return to the anchor", () => {
  const b = actor("space", 166),
    actions = [];
  b.challenge = { kind: "takeSpace", until: 19, goal: mid(190) };
  planContest("Dust", [b], null, 16, 40, actions, [{ until: 30, radius: 19, pos: mid(191) }]);
  assert.equal(b.challenge.kind, "yieldSpace");
  assert.equal(b.challenge.goal, b.anchor);
});

test("the clutch clock accounts for travel, kit time and the cost of a feint", () => {
  const b = actor("clutch"),
    goal = mid(214),
    actions = [];
  const travel = route("Dust", b.pos, goal).length / (b.speed * 0.78);
  clutchMove("Dust", b, goal, 10, travel + 11, 5, actions);
  assert.ok(!b.urgent);
  clutchMove("Dust", b, goal, 12, travel + 11, 10, actions);
  assert.equal(b.urgent, true);
  assert.equal(b.release, 12);
  assert.ok(!b.quiet && !b.isolate);
});

test("weapon speed, inertia, tagging, contact draw delay and stale velocity", () => {
  const b = actor("mover");
  const rifle = speedLimit(b);
  b.gun = loadGun("AWP");
  const awp = speedLimit(b);
  assert.ok(awp < rifle);
  b.knife = true;
  b.drawAt = 4;
  const first = stride(b, 0, b.speed, 0.25),
    full = stride(b, 0.25, b.speed, 0.25);
  assert.ok(first > 0 && first < full && full > rifle);
  const slowing = stride(b, 0.5, b.speed * 0.45, 0.25);
  assert.ok(slowing < full && slowing > b.speed * 0.45);
  equip(b, 0.75, [], true);
  assert.ok(!b.knife && b.gun.next > 1);
  const prev = b.pos;
  b.pos = mid(156);
  trackVelocity(b, prev, 0.5, 0.25);
  assert.ok(momentum(b, 0.75) > 0);
  assert.equal(momentum(b, 1), 0);
});

test("head, shoulder, legs and crouching are resolved geometrically", () => {
  assert.equal(bodyPart(0, 65), "head");
  assert.equal(bodyPart(0, 65, -16), null);
  assert.equal(bodyPart(0, 49, -16), "head");
  assert.equal(bodyPart(11, 45), "arms");
  assert.equal(bodyPart(3, 10), "legs");
  assert.equal(bodyPart(0, 45), "chest");
  assert.equal(bodyPart(13, 45), null);
});

test("neither AWP nor blind fire can shoot from Dust doors to B tunnels or between Nuke floors", () => {
  const awp = loadGun("AWP");
  for (const y of [154, 166, 174])
    for (const x of [54, 82, 110, 134, 154, 186])
      for (const z of [16, 45, 65]) {
        const enemy = point([x, 214]);
        assert.equal(resolveRay("Dust", point([226, y]), enemy, 0, z, awp), null);
        assert.equal(checkBlindRay("Dust", point([226, y]), enemy, enemy, { x: 0, z }), null);
      }
  assert.equal(resolveRay("Nuke", mid(154), point([226, 214], "lower"), 0, 65, awp), null);
  assert.equal(resolveRay("Dust", mid(154), mid(214), 0, 65, awp), "head");
});

test("a collateral requires a second hit along the very same AWP shot", () => {
  const ray = { x: 0, z: 64 };
  assert.ok(followThrough("Dust", mid(154), mid(184), mid(194), ray));
  assert.equal(followThrough("Dust", mid(154), mid(184), point([230, 194]), ray), null);
  assert.equal(followThrough("Dust", mid(154), mid(184), mid(174), ray), null);
});

test("motion across the sightline and recoil affect the projected bullet, moving AWP loses accuracy", () => {
  const b = actor("rifle"),
    v = actor("target", 214);
  b.gun = loadGun("AWP");
  v.motor = { vx: 22, vy: 0, at: 1, speed: 22 };
  const sight = run(() => acquireSight(b, v, 1));
  assert.ok(Math.abs(sight.cross) > 10);
  assert.equal(run(() => acquireSight(b, v, 2)).cross, 0);
  const burst = { from: 1, sight: [sight] };
  const shoot = (moving, recoil = [0, 0]) => fireRay("Dust", b, v, burst, 60, 0.6, 1.55, moving, { recoil });
  run(() => shoot(false));
  const first = b.gun.ray;
  run(() => shoot(false, [0, 1]));
  assert.ok(b.gun.ray.z > first.z);
  const sample = (moving) =>
    run(() => Array.from({ length: 300 }, () => shoot(moving)).filter(Boolean).length);
  assert.ok(sample(false) > sample(true) * 2);
});

test("an audible pickup gives only a coarse anonymous sector", () => {
  const b = actor("source"),
    close = actor("near", 166),
    far = actor("far", 214),
    actions = [];
  run(() => hear("Dust", b, "pickup", [close, far], 1, actions));
  assert.equal(actions.length, 1);
  assert.equal(actions[0].cue, "pickup");
  assert.ok(!close.memory.has(b.id));
  assert.notDeepEqual([...close.memory.values()][0].pos, b.pos);
  assert.equal(far.memory.size, 0);
});

test("the observer catches a fabricated hit even when the players have line of sight", async () => {
  const { auditRound } = await import("../src/lib/audit.js");
  const tracks = ["a", "b"].map((id, i) => ({
    id,
    start: mid(154 + 60 * i),
    death: Infinity,
    legs: [],
    lifts: [],
  }));
  const shot = {
    kind: "shot",
    id: "a",
    target: "b",
    weapon: "AWP",
    ray: { x: 0, z: 65 },
    part: "head",
    damage: 100,
    at: 1,
  };
  const round = { mapName: "Dust", orders: {}, timeline: [], endedAt: 2, actions: [shot] };
  assert.deepEqual(auditRound(round, { tracks }), []);
  shot.ray.x = 40;
  assert.ok(auditRound(round, { tracks }).some((i) => i.kind === "bulletRay"));
});

test("opposite Nuke transitions yield a landing without teleporting or shooting through the floor", () => {
  const lower = point([258, 306], "lower"),
    upper = point([278, 302]);
  const a = actor("up"),
    b = actor("down");
  const advanceToDoor = (bot, from, to) => {
    const path = route("Nuke", from, to);
    Object.assign(bot, {
      pos: from,
      speed: mapLayout("Nuke").speed,
      pace: 17,
      pro: true,
      path,
      offset: path.length / 2 - 0.1,
      moves: [],
      stage: "recover",
    });
  };
  advanceToDoor(a, lower, upper);
  advanceToDoor(b, upper, lower);
  advance("Nuke", a, 5, [], [b]);
  assert.equal(a.makeRoom, undefined);
  assert.equal(a.pos, lower);
  advance("Nuke", b, 5, [], [a]);
  assert.ok(b.makeRoom && b.makeRoom.goal.level === upper.level);
  assert.equal(b.pos, upper);
  assert.ok(distance(b.pos, b.makeRoom.goal) >= 8);
  assert.equal(resolveRay("Nuke", a.pos, b.pos, 0, 65, loadGun("AWP")), null);
  run(() => maneuver("Nuke", b, 5.25, "clearLanding", b.makeRoom.goal, 0.86, false));
  for (let at = 5.25; at < 7; at += 0.25) {
    advance("Nuke", b, at, [], [a]);
    advance("Nuke", a, at, [], [b]);
    if (a.pos.level === b.pos.level) break;
  }
  assert.equal(a.pos.level, b.pos.level);
  assert.ok(distance(a.pos, b.pos) >= 5);
});

test("rifles with short shot intervals keep rifle grouping and dispersion", async () => {
  const { shotPattern } = await import("../src/lib/gunplay.js");
  const b = actor("shooter"),
    target = actor("target", 214);
  const sample = (id) => {
    b.gun = loadGun(id);
    const pattern = shotPattern(b, target, 95, 1);
    const sight = { error: 0, cross: 0, high: false };
    run(() => fireRay("Dust", b, target, { from: 1, sight: [sight] }, 95, 0.6, 1.22, false, pattern));
    return { mode: pattern.mode, x: Math.abs(b.gun.ray.x) };
  };
  const rifle = sample("AK47");
  for (const id of ["M4", "AUG", "FAMAS"]) assert.deepEqual(sample(id), rifle);
  for (const id of ["MAC10", "MP9", "UMP45", "MP5", "BIZON"]) {
    const smg = sample(id);
    assert.equal(smg.mode, "burst");
    assert.ok(smg.x > rifle.x);
  }
});

test("a stationary target gives a JSON-stable sight reading in every direction", () => {
  const b = actor("shooter"),
    target = actor("target");
  for (const [x, y] of [
    [214, 210],
    [230, 114],
    [175, 168],
    [196, 135],
  ]) {
    target.pos = point([x, y]);
    const sight = run(() => acquireSight(b, target, 0));
    assert.deepEqual(sight, JSON.parse(JSON.stringify(sight)));
  }
});

test("the Nuke default stops before crossing the exposed hut line", async () => {
  const { stageLobby } = await import("../src/lib/intent.js");
  const start = point([162, 266]),
    anchor = point([218, 266]);
  const b = { start, anchor, rank: 0 };
  stageLobby("Nuke", b);
  assert.ok(distance(b.anchor, point([266, 262])) > 75);
  b.assigned = true;
  b.anchor = anchor;
  stageLobby("Nuke", b);
  assert.equal(b.anchor, anchor);
});
