import { test } from "node:test";
import assert from "node:assert/strict";
import { point, graphFor, clearLine, route, distance } from "../src/lib/navigation.js";
import { withLegacyGeometry } from "../src/lib/geometry.js";
import { resolveRadarPosition, isRadarPointInRegion } from "../src/lib/radar.js";
import { calloutAt } from "../src/lib/contacts.js";
import { resolveRay, exposedParts } from "../src/lib/marksmanship.js";
import { loadGun } from "../src/lib/gunplay.js";
import { blastPortals, withPortals, world, openPortal, obstacle, replayPortals } from "../src/lib/portals.js";
import { remember, riskAt } from "../src/lib/threats.js";
import { readDemo, demoPoints, inspectKill } from "../src/lib/inspection.js";
import { adapt } from "../src/lib/calling.js";

function hutPairs(range = Infinity) {
  const open = graphFor("Nuke").open;
  const h = resolveRadarPosition("Nuke", "hut", "A"),
    o = resolveRadarPosition("Nuke", "outside", "Mid"),
    hut = [],
    yard = [];
  for (let i = 0; i < 15625; i++) {
    if (!open[i]) continue;
    const p = point([(i % 125) * 4 + 2, Math.floor(i / 125) * 4 + 2]);
    if (isRadarPointInRegion([p.x, p.y], h, "Nuke") && calloutAt("Nuke", p).name === "hut") hut.push(p);
    if (isRadarPointInRegion([p.x, p.y], o, "Nuke") && calloutAt("Nuke", p).name === "outside") yard.push(p);
  }
  return hut.flatMap((a) => yard.filter((b) => distance(a, b) <= range).map((b) => [a, b]));
}
test("every formerly exposed Hut to Outside line stops, including the original endpoints", () => {
  const leaks = withLegacyGeometry(() => {
    const pairs = hutPairs(105);
    assert.equal(pairs.length, 7032);
    return pairs.filter(([a, b]) => {
      const g = loadGun("AK47");
      return clearLine("Nuke", a, b) && resolveRay("Nuke", a, b, 0, 45, g) === "chest" && !g.throughCover;
    });
  });
  assert.equal(leaks.length, 390);
  const current = hutPairs();
  assert.equal(current.length, 10 * 436);
  for (const [a, b] of [...leaks, ...current]) {
    assert.ok(!clearLine("Nuke", a, b));
    assert.ok(!clearLine("Nuke", b, a));
    assert.equal(resolveRay("Nuke", a, b, 0, 65, loadGun("AWP")), null);
  }
  // The door to A is in the north wall; the eastern sheet is solid.
  assert.ok(!clearLine("Nuke", point([266, 274]), point([290, 274])));
  for (const [a, b] of [
    [
      [254, 278],
      [266, 278],
    ],
    [
      [269, 274],
      [269, 258],
    ],
  ]) {
    assert.ok(clearLine("Nuke", point(a), point(b)));
    assert.ok(route("Nuke", point(a), point(b)).length <= distance(point(a), point(b)) + 2.01);
  }
});
// Hand-picked controls use both a solid face and a nearby open line.
// Ensure that neither endpoint is discarded to make a negative case pass.
for (const [map, from, to, left, right] of [
  ["Nuke", [242, 358], [330, 358], [242, 350], [330, 326]],
  ["Dust", [414, 234], [418, 330], [418, 234], [418, 338]],
  ["Inferno", [366, 206], [406, 206], [370, 218], [406, 218]],
  ["Mirage", [254, 330], [254, 410], [242, 330], [242, 410]],
  ["Ancient", [382, 278], [422, 278], [382, 282], [422, 282]],
  ["Anubis", [346, 98], [346, 194], [358, 98], [358, 190]],
  ["Cache", [190, 118], [254, 118], [190, 98], [254, 98]],
  ["Overpass", [322, 162], [418, 162], [322, 182], [418, 178]],
])
  test(map + " stops a blocked shot but permits an adjacent open line", () => {
    for (const [x, y] of [from, to, left, right]) assert.ok(graphFor(map).open[(y >> 2) * 125 + (x >> 2)]);
    assert.ok(!clearLine(map, point(from), point(to)));
    assert.ok(!clearLine(map, point(to), point(from)));
    assert.ok(clearLine(map, point(left), point(right)));
    assert.ok(clearLine(map, point(right), point(left)));
  });

test("Squeaky is solid, opens with a delay, breaks on HE and resets on the next round", () => {
  const map = "Nuke",
    a = point([254, 290]),
    b = point([266, 290]),
    actions = [];
  withPortals(map, () => {
    assert.equal(clearLine(map, a, b), false);
    openPortal(obstacle(map, a, b, true), "entry", 1, actions, "use");
    assert.ok(clearLine(map, a, b));
  });
  assert.ok(!replayPortals(map, actions, 1, () => clearLine(map, a, b)));
  assert.ok(replayPortals(map, actions, 1.25, () => clearLine(map, a, b)));
  withPortals(map, () => {
    assert.ok(!clearLine(map, a, b));
    blastPortals(map, point([266, 274]), "entry", 2, actions, clearLine);
    assert.ok(!clearLine(map, a, b));
    blastPortals(map, a, "entry", 3, actions, clearLine);
    assert.ok(clearLine(map, a, b));
    assert.equal(actions.at(-1).cause, "he");
  });
  assert.equal(world, null);
});
test("cover exposes a partial silhouette and material path length changes retained damage", () => {
  const a = point([144, 138]),
    g = loadGun("AWP"),
    h = loadGun("AWP");
  const parts = exposedParts("Dust", point([418, 74]), point([414, 94]));
  assert.ok(parts.some(([, z]) => z === 65) && parts.length < 5);
  assert.equal(resolveRay("Mirage", a, point([132, 146]), 0, 45, g), "chest");
  assert.equal(resolveRay("Mirage", point([144, 134]), point([132, 150]), 0, 45, h), "chest");
  assert.equal(g.barrier.material, "metal");
  assert.ok(g.barrier.units > h.barrier.units && g.barrier.retained < h.barrier.retained);
});
test("danger comes from delivered reports, stays on one floor and decays", () => {
  const b = { physical: true },
    pos = point([246, 290]);
  remember(b, { kind: "visual", pos, at: 1 });
  assert.ok(riskAt(b, pos, 4) > 0.5);
  assert.equal(riskAt(b, { ...pos, level: "lower" }, 4), 0);
  assert.equal(riskAt(b, pos, 20), 0);
});
test("a captain counters repeated early contacts only after matching reports", () => {
  const first = { lane: "B", name: "banana", time: 17, pos: point([242, 174]) };
  const state = {
    players: [{ isCaptain: true, gameSense: 88 }],
    team: { coach: { tacticalRating: 90, mapKnowledge: 85 } },
    patterns: [{ first }, { first: { ...first, time: 19 } }],
  };
  const plan = {};
  adapt(state, plan, false);
  assert.equal(plan.counter.name, "banana");
  state.patterns[0] = { first: { ...first, time: 4 } };
  const other = {};
  adapt(state, other, false);
  assert.equal(other.counter, undefined);
});
test("demo overlay rejects a different map, invalid coordinates and wrong roster", () => {
  const r = { paths: Array.from({ length: 10 }, (_, i) => [[i < 5 ? 2 : 3, 200, 246, -640], null]) };
  const parse = (map) => readDemo(JSON.stringify({ map, rounds: [r] }), "Nuke");
  assert.equal(demoPoints(parse("Nuke")[0].paths, 0, "Nuke")[0].level, "lower");
  assert.throws(() => parse("Mirage"));
  r.paths[0][0][1] = 501;
  assert.throws(() => parse("Nuke"));
  r.paths.pop();
  assert.throws(() => parse("Nuke"));
});
test("inspector uses the last matching shot in a tick and accounts for crouching", () => {
  const round = {
    mapName: "Dust",
    actions: [0.8, 0.98].map((at) => ({
      id: 1,
      target: 2,
      damage: 12,
      kind: "shot",
      at,
      ray: { x: 1, z: 49 },
    })),
  };
  const k = {
    killerPositionSeed: point([226, 154]),
    victimPositionSeed: { ...point([226, 214]), lift: -16 },
    killerId: 1,
    victimId: 2,
    elapsed: 1,
  };
  const r = inspectKill(round, k);
  assert.equal(r.shot.at, 0.98);
  assert.equal(r.z - r.floor, 49);
});

test("Nuke ramp guard enters through Hell while Heaven remains on the ladder", () => {
  const start = point([402, 230]);
  const ramp = point([286, 186]);
  const path = route("Nuke", start, ramp);
  assert.ok(path.length < 156);
  assert.ok(path.nodes.every((p) => p.y * 500 <= 234 && p.level === "upper"));
  assert.ok(withLegacyGeometry(() => route("Nuke", start, ramp).nodes.some((p) => p.y * 500 > 250)));
  assert.equal(route("Nuke", point([330, 230]), point([326, 230])).length, 36);
  assert.ok(!clearLine("Nuke", point([322, 222]), point([322, 230])));
});

test("the approach to Lobby turns twice, blocking a straight spawn-to-A shot", () => {
  const a = point([138, 282]),
    b = point([278, 274]);
  assert.ok(!clearLine("Nuke", a, b));
  assert.ok(!clearLine("Nuke", b, a));
  const path = route("Nuke", a, b);
  assert.ok(path.length < 208 && path.nodes.some((p) => p.y * 500 <= 250));
  assert.ok(!clearLine("Nuke", point([226, 274]), point([266, 274])));
  assert.ok(clearLine("Nuke", point([226, 266]), point([246, 266])));
});
