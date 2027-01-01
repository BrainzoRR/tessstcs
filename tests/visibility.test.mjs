import test from "node:test";
import assert from "node:assert/strict";
import { graphFor, point, clearLine, distance } from "../src/lib/navigation.js";
import { withGeometry11 } from "../src/lib/geometry.js";
import { resolveRay, tracerEnd } from "../src/lib/marksmanship.js";
import { loadGun } from "../src/lib/gunplay.js";
import { clipsVolume, closedStep } from "../src/lib/occlusion.js";

// Rounded eye-level segments from the v11 shot audit. Both ends are clear,
// but Awpy 2000955 reports an intervening static collision.
for (const [map, from, to] of [
  ["Nuke", [258, 290], [288, 308]],
  ["Dust", [238, 138], [227, 290]],
  ["Mirage", [204, 296], [321, 333]],
  ["Inferno", [370, 374], [438, 363]],
  ["Ancient", [116, 116], [130, 134]],
  ["Anubis", [258, 251], [278, 207]],
  ["Cache", [170, 218], [129, 167]],
  ["Overpass", [295, 249], [364, 257]],
]) {
  test(map + " blocks an independently measured v11 leak at eye height", () => {
    const a = point(from),
      b = point(to);
    assert.ok(withGeometry11(() => clearLine(map, a, b)));
    assert.ok(clearLine(map, a, a) && clearLine(map, b, b));
    for (const [p, q] of [
      [a, b],
      [b, a],
    ]) {
      assert.equal(clearLine(map, p, q), false);
      assert.equal(resolveRay(map, p, q, 0, 64, loadGun("AWP")), null);
      const tip = tracerEnd(map, p, q, { ray: { x: 0, z: 64 } });
      assert.ok(distance(p, tip) < distance(p, q));
    }
  });
  test(map + " has no normal walk edges across a closed 3D transition", () => {
    const { open, degree, edges, links, volumes, computeNeighbors } = graphFor(map);
    assert.ok(volumes.links.some(Boolean));
    for (let i = 0; i < open.length; i++)
      if (open[i]) {
        if (!degree[i]) computeNeighbors(i);
        for (const to of edges.subarray(i * 9, i * 9 + degree[i])) {
          if (links.get(i) !== to) assert.equal(closedStep(volumes, i, to), 0);
        }
      }
  });
}
test("a descending ray hits a slab only while crossing its footprint", () => {
  const layers = new Uint16Array(16);
  layers[5] = 1; // NW tile, floor + 60..67
  const data = { layers, occupied: [32] };
  assert.equal(clipsVolume(data, 0, 0, 0.5, 4, 0, 66, -12, 0, 1), true);
  assert.equal(clipsVolume(data, 0, 0, 0.5, 4, 0, 76, -12, 0, 1), false);
  assert.equal(clipsVolume(data, 0, 0, 0.5, 4, 0, 68, 0, 0, 1), false);
});
test("Nuke Hut's east sheet stops the tracer while the north opening stays clear", () => {
  const start = point([269, 274]),
    end = point([290, 274]),
    door = point([269, 258]);
  const shot = { ray: { x: 0, z: 64 } };
  const tip = tracerEnd("Nuke", start, end, shot);
  assert.ok(tip.x > start.x && tip.x * 500 <= 274);
  assert.ok(distance(door, tracerEnd("Nuke", start, door, shot)) < 1e-6);
  assert.equal(tracerEnd("Nuke", start, { ...end, level: "lower" }, shot), start);
});
