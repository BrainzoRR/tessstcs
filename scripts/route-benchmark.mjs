// Fixed set of cold routes for measuring pathfinding independently of AI outcomes.
import { MAP_ZONES } from "../src/lib/contacts.js";
import * as old from "../src/lib/v4/navigation.js";
import * as current from "../src/lib/navigation.js";
import assert from "node:assert/strict";
import { withClassicTerrain } from "../src/lib/terrain.js";
withClassicTerrain(() => {
  const inputs = [];
  for (const [map, lanes] of Object.entries(MAP_ZONES)) {
    for (const [lane, zones] of Object.entries(lanes)) {
      for (const z of zones)
        for (const side of ["CT", "T"])
          for (let i = 0; i < 5; i++) {
            const start = current.spawn(map, side, i);
            const end = current.nearestLane(map, current.location(map, z, lane, side + "/" + i));
            inputs.push([map, start, end]);
          }
    }
  }
  function run(engine) {
    const before = process.cpuUsage();
    const paths = inputs.map((args) => engine.route(...args).nodes);
    const { user, system } = process.cpuUsage(before);
    return { paths, cpuMs: Math.round((user + system) / 1000) };
  }
  for (const map of Object.keys(MAP_ZONES)) {
    // Initialize both masks before measuring.
    for (const engine of [old, current]) engine.spawn(map, "CT", 0);
  }
  const a = run(old),
    b = run(current);
  assert.deepEqual(a.paths, b.paths);
  console.log({ routes: inputs.length, oldCpuMs: a.cpuMs, newCpuMs: b.cpuMs });
});
