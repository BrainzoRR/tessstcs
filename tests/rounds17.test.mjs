import test from "node:test";
import assert from "node:assert/strict";
import { contactStep, recordDuels, recallDuels, syncHit } from "../src/lib/roundPlay.js";
import { throughBodies, scope, shootingForm, beforeTrigger, spreadFactor } from "../src/lib/precision.js";
import { droppedArms } from "../src/lib/field.js";
import { point } from "../src/lib/navigation.js";
import { loadGun } from "../src/lib/gunplay.js";
import { weaponFrame } from "../src/lib/broadcast.js";
import { prepareSeries } from "../src/lib/preparation.js";
import { previewTeam, mapEstimate } from "../src/lib/matchup.js";

const map = "Mirage";
function bot(id, x, ct = false) {
  const pos = point([x, 198]);
  const p = {
    id,
    role: "Support",
    hp: 100,
    alive: true,
    aim: 80,
    gameSense: 85,
    entry: 70,
    consistency: 90,
    clutch: 80,
    roundLoadout: { weaponId: "M4" },
  };
  return {
    id,
    p,
    ct,
    team: ct ? "teamB" : "teamA",
    fine: true,
    style: { nerve: 0.7, risk: 0.65 },
    gun: loadGun("M4"),
    form: shootingForm(p),
    pos,
    anchor: pos,
    start: pos,
    speed: 18,
    release: 40,
  };
}
test("nearby contacts use 62.5ms steps, far players stay on the coarse grid", () => {
  const t = bot("a", 334),
    ct = bot("b", 350, true),
    pairs = [{ t, ct }];
  assert.equal(contactStep(pairs, 1), 1 / 16);
  ct.pos = point([450, 198]);
  assert.equal(contactStep(pairs, 1 + 1 / 16), 1 / 16);
  assert.equal(contactStep(pairs, 1.25), 0.25);
  pairs[0].burst = {};
  assert.equal(contactStep(pairs, 1.5), 1 / 16);
});
test("weapon recovery moves the exact remaining magazine and reserve once, with timed HUD", () => {
  const owner = bot("a", 342),
    runner = bot("b", 334),
    cover = bot("c", 326);
  owner.gun = { ...loadGun("AWP"), rounds: 2, reserve: 9 };
  owner.p.alive = false;
  const actions = [],
    bots = [runner, owner, cover];
  const catalog = { AWP: { id: "AWP", tier: 6, cost: 4750 }, M4: { id: "M4", tier: 4, cost: 2900 } };
  const guns = droppedArms(
    map,
    bots,
    catalog,
    (x) => x,
    () => {},
    actions,
  );
  guns.drop(owner, 1);
  guns.seek(runner, 2, true);
  guns.seek(cover, 2, true);
  assert.ok(actions.some((a) => a.kind === "guardWeapon" && a.to === runner.id));
  runner.pos = point([340, 198]);
  guns.seek(runner, 3, true);
  guns.seek(cover, 4, true);
  assert.equal(guns.pickups.length, 1);
  assert.equal(runner.p.roundLoadout.weaponId, "AWP");
  assert.equal(runner.gun.reserve, 9);
  assert.equal(runner.gun.next, 3.8);
  const frame = (t) => weaponFrame({ rules17: true, actions }, runner.id, t);
  assert.ok(!frame(2.99).picked);
  assert.equal(frame(3).weapon, "AWP");
  assert.equal(frame(3).rounds, 2);
  assert.equal(frame(3).picked, true);
  assert.equal(frame(7).picked, false);
});
test("one dispersed shot loses energy in body order and friendly damage is a separate hazard", () => {
  const a = bot("a", 334),
    b = bot("b", 342),
    c = bot("c", 350, true);
  a.gun = loadGun("AWP");
  const shot = { part: "chest", ray: { x: 0, z: 46 } };
  const damage = [];
  throughBodies(
    map,
    a,
    c,
    shot,
    [a, c, b],
    [],
    () => 100,
    (_, t, s) => {
      damage.push([t.id, s.damage]);
      return false;
    },
    (_, t, at, d, cause) => damage.push([t.id, d, cause]),
    () => {},
    1,
    [],
  );
  assert.deepEqual(damage, [
    ["b", 33, "bullet"],
    ["c", 74],
  ]);
  assert.equal(shot.damage, 74);
  a.gun = loadGun("GLOCK");
  throughBodies(
    map,
    a,
    c,
    shot,
    [a, c, b],
    [],
    () => 100,
    () => assert.fail(),
    () => {},
    () => {},
    1,
    [],
  );
  assert.equal(shot.stoppedBy, b.id);
  assert.equal(shot.damage, 0);
});
test("a crossing player can catch one committed round, then the shooter stops", () => {
  const a = bot("a", 334),
    b = bot("b", 342),
    c = bot("c", 350, true),
    actions = [];
  b.leg = {};
  a.gun.chain = 3;
  a.gun.last = 0.92;
  assert.equal(beforeTrigger(map, a, c, 1, 1, [a, b], actions), true);
  assert.equal(beforeTrigger(map, a, c, 1.1, 1.125, [a, b], actions), false);
  assert.equal(actions.filter((a) => a.kind === "lateStop").length, 1);
});
test("AWP bolt delays re-zoom and a moving target penalizes the sight picture", () => {
  const a = bot("a", 334),
    b = bot("b", 450, true),
    actions = [];
  a.gun = loadGun("AWP");
  scope(a, 1, actions, b);
  assert.equal(a.zoom, 2);
  const spread = (t, cross) => spreadFactor(a, b, t, { cross }, { transfer: false });
  assert.ok(spread(1, 0) > spread(2, 0));
  assert.ok(spread(2, 3) > spread(2, 0));
  a.gun.boltUntil = 3;
  scope(a, 2, actions, b);
  assert.equal(a.scoped, false);
  scope(a, 3, actions, b);
  assert.equal(actions.at(-1).kind, "rescope");
  assert.ok(shootingForm({ ...a.p, role: "Entry Fragger" }).transfer > a.form.transfer);
});
test("pair stages for a real flash and cancels if support dies before throwing", () => {
  const lead = bot("a", 334),
    mate = bot("b", 342),
    support = bot("c", 350),
    carrier = bot("d", 337),
    actions = [];
  const order = { lead, mate, support, task: [36], deadline: 40, site: point([350, 198]), target: "A" };
  const tick = (t) => syncHit(map, order, t, 40, "A", carrier, actions);
  tick(34);
  assert.equal(lead.sync.go, Infinity);
  support.p.alive = false;
  tick(35);
  assert.ok(order.task.cancelled);
  assert.equal(mate.sync, null);
  assert.equal(actions.at(-1).kind, "abortPair");
  order.closed = false;
  order.land = 37;
  tick(36);
  assert.equal(actions.filter((x) => x.kind === "flashTiming").length, 2);
  assert.ok(lead.sync.go >= 36 && lead.sync.go < 37.25);
});
test("repeat AWP deaths affect later risk and expire after five rounds", () => {
  const a = bot("a", 334),
    team = { players: [a.p] },
    actions = [];
  for (let n = 0; n < 2; n++)
    recordDuels(team, [
      { kind: "kill", victimId: "a", killerId: "b", victimPositionSeed: a.pos, weaponLabel: "AWP" },
    ]);
  recallDuels(map, a, actions);
  assert.equal(actions[0].kind, "respectAngle");
  assert.equal(a.rival, "b");
  for (let n = 0; n < 5; n++) recordDuels(team, []);
  assert.ok(a.p.encounters.every((x) => x === null));
});
test("match card uses eligible prior games only and remains neutral without history", () => {
  const teamA = { id: "a", players: [bot("a", 334).p] },
    teamB = { id: "b", players: [bot("b", 334).p] };
  const entry = {
    matchDate: "2026-03-01",
    data: {
      teamA,
      teamB,
      winnerKey: "teamA",
      maps: [{ mapName: map, winnerKey: "teamA" }],
      players: [{ id: "a", teamKey: "teamA", rating: 1.26 }],
    },
  };
  const r = prepareSeries(
    teamA,
    teamB,
    [entry, { ...entry, includedInStats: false }, { ...entry, matchDate: "2026-05-01" }],
    "2026-04-01",
  );
  const a = previewTeam(teamA, map, r.teamA),
    b = previewTeam(teamB, map, r.teamB);
  assert.equal(a.results.length, 1);
  assert.equal(a.star.rating, 1.26);
  assert.equal(b.record.wins, 0);
  assert.ok(mapEstimate(a, b) > 50);
  assert.equal(mapEstimate(previewTeam(teamA, map), previewTeam(teamB, map)), 50);
});

test("the observer draws the final impact and the review inspects that victim's own ray", async () => {
  const { shotFrame } = await import("../src/lib/shotFrame.js");
  const { inspectKill } = await import("../src/lib/inspection.js");
  const a = point([334, 198]),
    b = point([342, 198]),
    c = point([350, 198]);
  const actors = new Map(
    [
      ["a", a],
      ["b", b],
      ["c", c],
    ].map(([id, start]) => [id, { start, legs: [], id }]),
  );
  const shot = {
    kind: "shot",
    id: "a",
    target: "b",
    at: 1,
    tick: 1,
    damage: 100,
    part: "chest",
    ray: { x: 0, z: 53 },
    impacts: [{ id: "c", part: "chest", damage: 25, ray: { x: 0, z: 42 } }],
  };
  const frame = shotFrame(map, [], actors, shot);
  assert.equal(frame.tip.x, c.x);
  assert.equal(frame.hits.length, 2);
  const info = inspectKill(
    { mapName: map, rules17: true, actions: [shot], timeline: [] },
    {
      killerPositionSeed: a,
      victimPositionSeed: c,
      killerId: "a",
      victimId: "c",
      elapsed: 1,
      collateral: true,
    },
  );
  assert.equal(info.shot.target, "c");
  assert.equal(info.shot.damage, 25);
  assert.equal(info.shot.ray.z, 42);
});
