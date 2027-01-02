import { thinCover } from "../src/lib/marksmanship.js";
import test from "node:test";
import assert from "node:assert/strict";
import timings from "../src/lib/arrivalTimes.json" with { type: "json" };
import {
  arrival,
  firingStyle,
  prepareFake,
  callHit,
  counterPlayer,
  punish,
  cornerAdvantage,
  speculativeAim,
  clutchCover,
  strafe,
} from "../src/lib/matchplay.js";
import { createRandomState, withRandomState } from "../src/lib/simulationRandom.js";
import { inform, transmit, recall } from "../src/lib/intel.js";
import { notebook } from "../src/lib/calling.js";
import { point, route } from "../src/lib/navigation.js";
import { bumps, queueStep } from "../src/lib/spacing.js";
import { order, canSee } from "../src/lib/movement.js";
import { shotPattern } from "../src/lib/gunplay.js";
import { spread, filled, reaches, clearSmoke } from "../src/lib/footprint.js";
import { withPortals, obstacle, openPortal } from "../src/lib/portals.js";
import { blastFlash } from "../src/lib/lineups.js";

const start = point([342, 198]),
  aim = point([362, 198]);
const bot = (id) => ({
  id,
  p: { alive: true, gameSense: 80, utility: 80, roundLoadout: { utilityItems: ["flash"] } },
  live: true,
  pro: true,
  notes: notebook(),
  style: { error: 0 },
  pos: start,
  anchor: start,
  lane: "A",
  rank: 0,
  release: 60,
  memory: new Map(),
  radio: [],
  reports: [],
  speed: 24,
  gun: { id: "AK47", interval: 0.1, chain: 0, rounds: 30 },
});

test("first visits use distinct demos, local quartiles and no invented Cache timings", () => {
  const data = Object.values(timings);
  assert.equal(new Set(data.flatMap((m) => m.sources)).size, 39);
  assert.equal(
    data.reduce((n, m) => n + m.rounds, 0),
    820,
  );
  for (const [map, table] of Object.entries(timings))
    for (const side of ["CT", "T"]) {
      const [x, y, z, n, fast, mid, slow] = table[side][0],
        pos = point([x, y], z ? "lower" : "upper");
      assert.ok(n >= 5 && fast <= mid && mid <= slow);
      assert.deepEqual(
        [0.8, 0.5, 0.1].map((t) => arrival(map, side, pos, t).seconds),
        [fast, mid, slow],
      );
    }
  assert.equal(arrival("Cache", "CT", start, 0.5), undefined);
});

test("death interrupts a pending call, never a transmitted one", () => {
  for (const spoken of [false, true]) {
    const a = bot("a"),
      b = bot("b");
    inform(a, [a, b], { kind: "visual", key: "x", pos: start, lane: "A", weapon: "AWP" }, 10);
    if (spoken) transmit("Mirage", a, 10.25);
    a.p.alive = false;
    transmit("Mirage", a, 10.5);
    recall(b, 10.5);
    assert.equal(b.memory.size, 0);
    recall(b, 13);
    assert.equal(b.memory.has("x"), spoken);
    assert.equal(a.notes.duelist?.id, spoken ? "x" : undefined);
    assert.equal(
      a.reports.some((r) => r.kind === "cutCall"),
      !spoken,
    );
  }
});

test("the captain can receive an inaccurate count without changing personal observations", () => {
  const a = bot("a"),
    b = bot("b");
  b.p.isCaptain = true;
  a.style.error = 1;
  withRandomState(createRandomState("radio"), () => {
    for (const key of ["x", "y"]) inform(a, [a, b], { kind: "visual", key, pos: start, lane: "A" }, 5);
  });
  transmit("Mirage", a, 6);
  recall(b, 8);
  assert.equal(a.memory.size, 2);
  assert.notEqual(b.memory.get("y").estimate, 2);
  assert.equal(a.memory.get("y").estimate, undefined);
});

test("recent repeated individual contacts prompt a paired response and owned flash", () => {
  const first = bot("a"),
    second = bot("b"),
    plan = {},
    throws = [];
  const seen = (id) => ({ duelist: { id, at: 15, pos: aim, lane: "A", awp: true } });
  counterPlayer([seen("x"), seen("y")], plan);
  counterPlayer([seen("x"), seen("x"), {}, {}], plan);
  assert.equal(plan.rival, undefined);
  counterPlayer([seen("x"), seen("x")], plan);
  punish([first, second], plan, throws, [], null);
  assert.equal(second.counterBuddy, first);
  assert.equal(throws[0][5], first.id);
  assert.equal(throws[0][2], "flash");
});

test("two decoys, three quiet players and a call based on fresh information", () => {
  const squad = [0, 1, 2, 3, 4].map(bot),
    igl = squad[4],
    actions = [],
    throws = [];
  igl.p.isCaptain = true;
  for (const b of squad.slice(2)) b.lane = "B";
  const plan = prepareFake("Mirage", squad, igl, "A", "B", 60, throws, actions);
  assert.equal(squad.filter((b) => b.quiet && b.waitSignal).length, 3);
  assert.equal(squad.filter((b) => b.fakeMove).length, 2);
  assert.equal(throws.length, 2);
  const report = { kind: "visual", lane: "A", at: 50 };
  igl.memory.set("one", report);
  igl.memory.set("two", { ...report, at: 41 });
  callHit(squad, plan, 50, actions);
  assert.ok(!plan.called);
  igl.memory.set("two", report);
  callHit(squad, plan, 51, actions);
  assert.ok(plan.called && actions.at(-1).confirmed && !igl.quiet);
});

test("clutch reposition considers the objective, recent threats and time to return", () => {
  const b = bot("c"),
    actions = [];
  b.memory.set("x", { kind: "visual", pos: aim, at: 60 });
  assert.equal(clutchCover("Mirage", b, start, 61, 4, 3, actions), false);
  assert.equal(clutchCover("Mirage", b, start, 61, 15, 0, actions), true);
  assert.equal(actions.at(-1).kind, "playClock");
  assert.equal(clutchCover("Mirage", b, start, 70, 6, 0, actions), false);
});

test("micro strafe requires a burst and a clear side step", () => {
  const b = bot("a");
  b.traits = { movement: 1 };
  b.style.risk = 0.5;
  b.gun.last = 10;
  strafe("Mirage", b, { pos: aim }, 10);
  assert.ok(!b.strafe);
  b.gun.chain = 3;
  withRandomState(createRandomState("strafe"), () => {
    for (let i = 0; i < 12 && !b.strafe; i++) {
      b.gun.last = 10 + i * 2;
      strafe("Mirage", b, { pos: aim }, b.gun.last);
    }
  });
  assert.ok(b.strafe && b.strafe.until > b.stepOut);
  assert.ok(canSee("Mirage", start, b.strafe.goal, []));
});

test("corner timing changes sign when swapping roles", () => {
  const a = point([262, 266]),
    b = point([246, 250]);
  const edge = cornerAdvantage("Mirage", a, b);
  assert.ok(edge > 0);
  assert.equal(cornerAdvantage("Mirage", b, a), -edge);
  assert.equal(cornerAdvantage("Mirage", a, a), 0);
});

test("existing attributes influence taps, bursts and sprays at the same range", () => {
  for (const [risk, mode] of [
    [0, "tap"],
    [0.5, "burst"],
    [1, "spray"],
  ]) {
    const b = bot("b");
    b.traits = { aggression: risk * 2 - 1 };
    b.style = { precision: 0.8, patience: 1 - risk, control: 0.8, risk };
    b.firingStyle = firingStyle(b);
    assert.equal(b.firingStyle, mode);
    assert.equal(shotPattern(b, { id: "x" }, 60, 10).mode, mode);
  }
});

test("blind fire uses known cues and expires without observing the hidden player", () => {
  const b = bot("b");
  assert.equal(speculativeAim("Mirage", b, [], 9, aim), undefined);
  b.deny = { from: 10, until: 11 };
  assert.equal(speculativeAim("Mirage", b, [], 10, aim).pos, aim);
  assert.equal(speculativeAim("Mirage", b, [], 11, aim), undefined);
  b.learned = { pos: start, at: 15 };
  assert.equal(speculativeAim("Mirage", b, [], 15, aim).cue, "rival");
  assert.equal(speculativeAim("Mirage", b, [], 20, aim), undefined);
});

test("closed door contains smoke and shields it from HE, open door allows both", () => {
  withPortals("Nuke", () => {
    const a = point([254, 290]),
      b = point([262, 290]),
      cloud = { pos: a };
    const closed = spread("Nuke", a, 19);
    assert.equal(filled(closed, 8, 0), false);
    clearSmoke("Nuke", cloud, b, 1);
    assert.ok(!cloud.gaps);
    openPortal(obstacle("Nuke", a, b), "t", 1, [], "use");
    clearSmoke("Nuke", cloud, b, 1);
    assert.equal(filled(spread("Nuke", a, 19), 8, 0), true);
    assert.equal(filled(closed, 8, 0), false);
    assert.ok(cloud.gaps[0][1] > 1);
  });
});
test("fire spreads over time, flash respects view direction and smoke", () => {
  const near = point([354, 198]);
  const area = { kind: "fire", elapsed: 1, pos: start, radius: 18, cells: spread("Mirage", start, 18, true) };
  assert.ok(!reaches(area, near, 1) && reaches(area, near, 2));
  const a = bot("a"),
    b = bot("b");
  a.facing = { yaw: 0 };
  b.facing = { yaw: Math.PI };
  const flash = (clouds) =>
    blastFlash("Mirage", { pos: aim, actorId: "ct", ct: true }, [a, b], clouds, 4, () => {});
  flash([{ kind: "smoke", radius: 19, pos: near, cells: spread("Mirage", near, 19) }]);
  assert.ok(!a.blindUntil);
  flash([]);
  assert.ok(a.blindUntil > 4 && !b.blindUntil);
});

test("player width blocks crossing and queues a short move without pushing through another floor", () => {
  const other = point([350, 198]);
  assert.ok(bumps("Mirage", start, aim, other, 3));
  assert.ok(!bumps("Nuke", start, aim, { ...other, level: "lower" }, 3));
  const a = bot("a"),
    b = bot("b");
  b.pos = other;
  a.stage = "site";
  a.path = route("Mirage", start, aim);
  a.offset = 0;
  assert.ok(queueStep("Mirage", a, aim, [a, b], 1));
  assert.ok(!b.makeRoom);
  assert.ok(queueStep("Mirage", a, aim, [a, b], 1.5));
  assert.ok(b.makeRoom);
  order("Mirage", b, "clearLanding", b.makeRoom.goal, 0.8);
  assert.ok(b.path.direct);
  b.p.alive = false;
  assert.ok(!queueStep("Mirage", a, aim, [a, b], 2));
});

test("sub-pixel faces stop shots from both directions but allow a shot above the edge", () => {
  for (const [map, a, b, z] of [
    ["Cache", [168.5, 371], [168.5, 379], 47],
    ["Nuke", [288, 171], [288, 190], -379],
  ]) {
    const t = thinCover(map, point(a), point(b), z, z);
    assert.ok(t > 0 && t < 1);
    assert.ok(Math.abs(1 - t - thinCover(map, point(b), point(a), z, z)) < 1e-8);
    assert.equal(thinCover(map, point(a), point(b), z + 10, z + 10), 1);
  }
});
