import { test } from "node:test";
import assert from "node:assert/strict";
import {
  graphFor,
  heightCue,
  location,
  mapLayout,
  point,
  spawn,
  route,
  walk,
  clearLine,
  distance,
} from "../src/lib/navigation.js";
import { elevation, withClassicTerrain, sameGround } from "../src/lib/terrain.js";
import { canSee } from "../src/lib/movement.js";
import { MAP_ZONES } from "../src/lib/contacts.js";

test("Dust CTs cross below short and reach A via Long ramp, never via the lip", () => {
  const short = point([314, 114]),
    under = { ...short, under: true };
  assert.equal(elevation("Dust", short) - elevation("Dust", under), 216);
  assert.equal(heightCue("Dust", short), 1);
  assert.equal(heightCue("Dust", point([318, 138])), 1);
  assert.equal(heightCue("Dust", under), -1);
  assert.equal(heightCue("Dust", point([286, 114])), -1);
  assert.equal(sameGround("Dust", short, under), false);
  for (let slot = 0; slot < 5; slot++) {
    const start = spawn("Dust", "CT", slot);
    assert.equal(elevation("Dust", start), -120);
    for (const goal of [short, location("Dust", "site", "A", "plant")]) {
      const path = route("Dust", start, goal);
      assert.ok(path.nodes.some((p) => p.under));
      assert.ok(path.nodes.some((p) => p.x * 500 >= 416 && p.y * 500 < 100));
      assert.ok(path.length < 310);
      let z = elevation("Dust", start);
      for (let d = 0; d < path.length; d += 0.5) {
        const pos = walk(path, d),
          next = elevation("Dust", pos);
        assert.ok(Math.abs(next - z) <= 32);
        z = next;
      }
    }
  }
});

test("marked drops are one-way and the Heaven ladder takes time", () => {
  for (const [map, high, low] of [
    ["Dust", [354, 94], [354, 98]],
    ["Mirage", [114, 106], [114, 110]],
    ["Mirage", [314, 362], [310, 362]],
  ]) {
    assert.equal(route(map, point(high), point(low)).length, 16);
    assert.ok(route(map, point(low), point(high)).length > 100);
  }
  assert.equal(route("Nuke", point([326, 230]), point([330, 230])).length, 36);
  assert.ok(route("Overpass", point(mapLayout("Overpass").T), point([334, 158])).length < 410);
});

test("underpass, canal and CT crossing keep both directions on the same road, including exact edges", () => {
  for (const [m, a, b, top] of [
    ["Mirage", [218, 130], [218, 214], [218, 150]],
    ["Dust", [286, 114], [350, 114], [314, 114]],
    ["Anubis", [230, 294], [270, 294], [250, 294]],
  ]) {
    for (const [s, e] of [
      [a, b],
      [b, a],
    ]) {
      const start = point(s),
        end = point(e),
        path = route(m, start, end);
      assert.ok(path.length <= distance(start, end) + 0.01);
      const under = walk(path, distance(start, point(top)));
      assert.ok(under.under);
      assert.ok(!clearLine(m, under, point(top)));
      assert.ok(canSee(m, start, end, [{ pos: point(top), radius: 12 }]));
      assert.ok(!canSee(m, start, end, [{ pos: under, radius: 12 }]));
      for (let d = 0; d < path.length; d += 1) assert.ok(elevation(m, walk(path, d)) < -70);
    }
  }
});

test("low crates block crouched sight, tall stacks block standing sight and neither is walkable", () => {
  const a = point([410, 74]),
    b = point([410, 94]);
  assert.ok(clearLine("Dust", a, b));
  assert.ok(!clearLine("Dust", a, b, 46, 46));
  assert.ok(route("Dust", a, b).length > distance(a, b));
  const box = point([410, 82]);
  assert.ok(distance(route("Dust", a, box).nodes.at(-1), box) > 0);
  assert.ok(!clearLine("Mirage", point([270, 334]), point([270, 358])));
});

test("replaying a v5 match cannot contaminate the current graph or vice versa", () => {
  const ct = point([286, 114]),
    site = point([394, 82]);
  const current = route("Dust", ct, site);
  const old = withClassicTerrain(() => route("Dust", ct, site));
  assert.ok(old.length < current.length);
  assert.throws(() =>
    withClassicTerrain(() => {
      throw Error("broken archive");
    }),
  );
  assert.deepEqual(route("Dust", ct, site), current);
});

for (const map of Object.keys(MAP_ZONES))
  test(map + " validates every walk edge, diagonal, spawn and site", () => {
    const { open, degree, edges, height, links, computeNeighbors } = graphFor(map);
    const adjacent = (i, j) => edges.subarray(i * 9, i * 9 + degree[i]).includes(j);
    for (let i = 0; i < open.length; i++) if (open[i] && !degree[i]) computeNeighbors(i);
    for (let i = 0; i < open.length; i++) {
      if (!open[i]) continue;
      assert.ok(degree[i] > 0 && degree[i] <= 9);
      for (let n = 0; n < degree[i]; n++) {
        const to = edges[9 * i + n];
        assert.ok(open[to]);
        if (links.get(i) === to) continue;
        assert.ok(Math.abs(height[i] - height[to]) <= 32);
        assert.ok(adjacent(to, i));
        if ([124, 126].includes(Math.abs(i - to))) {
          const dx = (to % 125) - (i % 125);
          for (const via of [i + dx, to - dx]) assert.ok(adjacent(i, via) && adjacent(via, to));
        }
      }
    }
    for (const side of ["CT", "T"])
      for (let i = 0; i < 5; i++) {
        const start = spawn(map, side, i);
        assert.ok(distance(start, point(mapLayout(map)[side])) < 26);
        for (const lane of ["A", "B"]) {
          const site = location(map, "site", lane, "plant");
          assert.ok(distance(site, point(mapLayout(map)[lane][1])) < (map === "Nuke" ? 110 : 65));
          const path = route(map, start, site);
          assert.ok(path.length > 0 && path.length < 650);
          assert.deepEqual(walk(path, path.length), site);
        }
      }
  });
