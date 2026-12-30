import { test } from "node:test";
import assert from "node:assert/strict";
import { tendencies, territory, coordinate } from "../src/lib/dynamics.js";
import { loadGun, shotPattern, volley } from "../src/lib/gunplay.js";
import { traits } from "../src/lib/playbook.js";
import { spottedBy, radarMemory } from "../src/lib/broadcast.js";
import { directorPlan } from "../src/lib/stream.js";
import { matchInsights } from "../src/lib/insights.js";
import { graphFor, point, clearLine, distance } from "../src/lib/navigation.js";
import { mount } from "../src/lib/field.js";
import { advance, raisedPoint } from "../src/lib/movement.js";
import { auditRound } from "../src/lib/audit.js";
import { withRandomState, createRandomState } from "../src/lib/simulationRandom.js";

function actor(id, x = 314) {
  const p = {
    id,
    role: "Support",
    aim: 82,
    entry: 80,
    gameSense: 82,
    consistency: 86,
    clutch: 80,
    utility: 83,
    hp: 100,
    alive: true,
    roundLoadout: { armor: true, weaponType: "rifle" },
  };
  return {
    id,
    p,
    side: "T",
    team: "teamA",
    gun: loadGun("AK47"),
    pos: point([x, 114]),
    speed: 27,
    memory: new Map(),
    looks: [],
    traits: traits(p),
    style: tendencies(p, traits(p)),
  };
}

test("high cover requires a nearby base and a real supported landing cell", () => {
  const { open, solid } = graphFor("Dust");
  for (let i = 0; i < open.length; i++) {
    if (!open[i] || !(solid[i + 1] > 62 && solid[i + 1] <= 112)) continue;
    const b = actor("a");
    b.pos = point([4 * (i % 125) + 2, 4 * Math.floor(i / 125) + 2]);
    const l = mount("Dust", b, { id: "base", pos: b.pos }, 2);
    if (!l?.base) continue;
    assert.equal(l.base, "base");
    assert.equal(mount("Dust", b, null, 2)?.base, undefined);
    assert.ok(distance(b.pos, l.top) > 0 && distance(b.pos, l.top) <= b.speed * 0.25);
    assert.deepEqual(raisedPoint(b.pos, l, 3), l.top);
    assert.deepEqual(raisedPoint(l.top, l, l.end), b.pos);
    assert.ok(clearLine("Dust", l.top, l.top));
    return;
  }
  assert.fail("no climbable assisted stack");
});

test("distance changes firing mode, transfer retains residual recoil", () => {
  const a = actor("a"),
    b = actor("b");
  assert.equal(shotPattern(a, b, 95, 2).mode, "tap");
  assert.equal(shotPattern(a, b, 65, 2).mode, "burst");
  assert.equal(shotPattern(a, b, 23, 2).mode, "spray");
  a.gun.chain = 6;
  const shot = shotPattern(a, actor("c"), 23, 2.2);
  assert.ok(shot.recoil[1] > 0 && shot.transfer);
  a.gun.chain = 0;
  assert.deepEqual(shotPattern(a, b, 23, 3).recoil, [0, 0]);
});

test("supporting fire cannot spend the engaged defender's magazine or rotate his turn", () => {
  const t = actor("a"),
    ct = actor("b", 318),
    actions = [];
  const before = structuredClone(ct.gun);
  withRandomState(createRandomState("support"), () =>
    volley({
      map: "Dust",
      t,
      ct,
      burst: { passive: ct.id, from: 0, moving: [] },
      at: 0.25,
      skills: [1, 1],
      actions,
      impact: () => false,
    }),
  );
  assert.deepEqual(ct.gun, before);
  assert.equal(actions.length, 3);
  assert.ok(actions.every((a) => a.id === t.id && a.target === ct.id));
});

test("the trade run follows a known death, a partner covers a reload", () => {
  const a = actor("a"),
    b = actor("b", 326),
    actions = [];
  b.watch = point([340, 114]);
  b.gun.reload = 9;
  coordinate("Dust", [a, b], null, 7, null, actions, 115);
  assert.equal(actions[0].kind, "guardReload");
  assert.equal(a.coverAim, b.watch);
  a.style.trust = 1;
  coordinate(
    "Dust",
    [a, b],
    null,
    10,
    { victimSide: "T", elapsed: 10, victimPositionSeed: b.pos },
    actions,
    115,
  );
  assert.equal(actions.at(-1).kind, "tradeRun");
  assert.ok(distance(a.trade.goal, b.pos) < 4);
});

test("territory expires without observation, returning does not award new space twice", () => {
  const a = actor("a"),
    area = territory();
  area.sample("Dust", [a], 0, [], []);
  a.pos = point([365, 114]);
  for (const at of [2, 4, 6, 8, 10]) area.sample("Dust", [a], at, [], []);
  const { gained, cells } = area.summary();
  assert.equal(gained.a, 1);
  assert.equal(cells[1], 4);
  assert.equal(cells[3], 5);
});

test("player radar handles blindness, field of view, radio delay, clearing and rewind", () => {
  const t = actor("a"),
    other = actor("b", 318);
  other.team = "teamB";
  t.looks = [
    { at: 0, yaw: 0 },
    { at: 5, yaw: Math.PI },
  ];
  const rows = [t, other].map((t) => ({ t, p: t.pos }));
  const view = (at, blind = []) => spottedBy("Dust", "p/a", rows, [], at, new Set(blind));
  assert.equal(view(3).length, 2);
  assert.equal(view(6).length, 1);
  assert.equal(view(3, ["a"]).length, 1);
  const reports = [
    { at: 2, kind: "heard", lane: "A", pos: t.pos },
    { at: 4, seen: 3, kind: "intel", target: "b", pos: other.pos },
    { at: 6, kind: "clear", target: "b" },
  ];
  const memory = (at) => radarMemory(reports, at, new Set(), []);
  assert.equal(memory(6).length, 0);
  assert.equal(memory(3).length, 1);
  assert.equal(memory(4).length, 2);
  assert.deepEqual(memory(1), []);
  assert.deepEqual(memory(12), []);
});

test("director leads contact in screen time and avoids switching across separated simultaneous fights", () => {
  const plan = {
    intro: 0,
    live: 4000,
    points: [
      { at: 10, ms: 1500 },
      { at: 11, ms: 2200 },
    ],
  };
  const b = { from: 10, until: 11, a: point([90, 90]), b: point([130, 110]) };
  const [single] = directorPlan({ bursts: [b] }, plan);
  assert.ok(single.start < 1500 && single.focus.zoom > 1);
  assert.equal(directorPlan({ bursts: [b, { ...b, a: point([380, 380]) }] }, plan)[0].focus, null);
});

test("archive insights count a revenge kill across an intervening duel, filtering side switches", () => {
  const pos = point([50, 55]);
  const r = {
    sides: { teamA: "T" },
    playerRoundStats: { teamA: [{ id: "a" }, { id: "b" }] },
    control: { teamA: { cells: [1, 4], gained: { a: 2 } } },
    timeline: [
      {
        kind: "kill",
        elapsed: 1,
        killerId: "c",
        victimId: "a",
        victimTeamKey: "teamA",
        victimPositionSeed: pos,
      },
      {
        kind: "kill",
        elapsed: 3,
        killerId: "b",
        victimId: "d",
        victimTeamKey: "teamB",
        victimPositionSeed: pos,
      },
      {
        kind: "kill",
        elapsed: 6,
        killerId: "b",
        victimId: "c",
        victimTeamKey: "teamB",
        victimPositionSeed: pos,
      },
      { kind: "damage", actorId: "b", utilityHit: "he", damage: 25 },
      { kind: "flash", actorId: "a", friendly: false },
    ],
  };
  const data = matchInsights([r, { ...r, sides: { teamA: "CT" } }], "teamA", "T");
  assert.equal(data.trades.length, 1);
  assert.equal(data.cells.get(1), 4);
  assert.equal(data.people[0].flashes, 1);
  assert.equal(data.people[1].damage, 25);
  assert.equal(data.people[0].gain, 2);
});

test("audit flags an impossible ray and an interrupted route, separates a long hold", () => {
  const start = point([300, 110]),
    enemy = point([64, 170]);
  const tracks = [start, enemy].map((p, id) => ({ id, start: p, legs: [], looks: [], death: Infinity }));
  tracks[1].legs.push({
    from: 2,
    until: 3,
    offset: 0,
    pace: 100,
    duration: 1,
    path: { length: 1 },
    full: { nodes: [enemy], lengths: [0], length: 0 },
  });
  const issues = auditRound(
    {
      mapName: "Dust",
      endedAt: 70,
      orders: {},
      timeline: [
        {
          kind: "kill",
          elapsed: 8,
          killerId: 0,
          victimId: 1,
          killerPositionSeed: start,
          victimPositionSeed: enemy,
        },
      ],
    },
    { tracks },
  );
  assert.ok(issues.some((i) => i.kind === "ray"));
  assert.ok(issues.some((i) => i.kind === "route"));
  assert.ok(issues.some((i) => i.kind === "idle" && i.warning));
});

test("an explicit save is not flagged as inactivity", () => {
  const pos = point([314, 114]);
  const leg = {
    stage: "save",
    from: 1,
    until: 2,
    offset: 0,
    pace: 10,
    duration: 1,
    path: { length: 0 },
    full: { nodes: [pos], lengths: [0], length: 0 },
  };
  const tracks = [{ id: "a", start: pos, legs: [leg], looks: [], death: Infinity }];
  assert.deepEqual(auditRound({ mapName: "Dust", endedAt: 60, orders: {}, timeline: [] }, { tracks }), []);
});

test("Overpass A carrier clears the last blind corner but cannot overlap in smoke", () => {
  const pos = point([223.084, 151.084]);
  const end = point([222, 146.86]);
  const enemy = { pos: point([230, 142]), p: { alive: true } };
  assert.equal(clearLine("Overpass", pos, enemy.pos), false);
  assert.equal(clearLine("Overpass", end, enemy.pos), true);
  const length = distance(pos, end);
  const b = {
    pos,
    style: {},
    stage: "site",
    pace: 19,
    offset: 0,
    moves: [],
    path: { length, nodes: [pos, end], lengths: [0, length] },
  };
  advance("Overpass", b, 72, [], [enemy], [{ pos: end, radius: 19 }]);
  assert.equal(b.pos, pos);
  advance("Overpass", b, 72.25, [], [enemy], []);
  assert.equal(b.pos, end);
  assert.ok(distance(b.pos, enemy.pos) >= 5);
});
