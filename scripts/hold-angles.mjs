// Aggregate anonymous, stationary demo observations. A point needs repeated
// samples and a usable sight line inside the simulator. No named trajectories.
import { readFileSync } from "node:fs";
import { point, distance, nearestLane, clearLine } from "../src/lib/navigation.js";
import { elevation } from "../src/lib/terrain.js";
const maps = {},
  seen = new Set();
for (const file of process.argv.slice(2).sort()) {
  const { map, source, observations } = JSON.parse(readFileSync(file));
  if (seen.has(source)) throw Error("Duplicate source " + source);
  seen.add(source);
  const m = (maps[map] ??= { sources: [], CT: new Map(), T: new Map() });
  m.sources.push(source);
  for (const [team, x, y, z, yaw, awp] of observations) {
    const input = point([x, y], map === "Nuke" && z < -495 ? "lower" : "upper");
    const p = nearestLane(map, input);
    if (distance(p, input) > 6 || Math.abs(elevation(map, p) + (map === "Cache" ? 1600 : 0) - z) > 52)
      continue;
    const angle = Math.round(yaw / 15) * 15,
      rad = (angle * Math.PI) / 180;
    let end;
    for (const d of [112, 88, 68, 48, 32, 20]) {
      const q = point([500 * p.x + d * Math.cos(rad), 500 * p.y + d * Math.sin(rad)], p.level);
      if (q.x <= 0 || q.y <= 0 || q.x >= 1 || q.y >= 1) continue;
      const aim = nearestLane(map, q);
      if (distance(q, aim) < 4 && clearLine(map, p, aim)) {
        end = aim;
        break;
      }
    }
    if (!end) continue;
    const coords = [
      Math.round(p.x * 500),
      Math.round(p.y * 500),
      Number(p.level === "lower"),
      Math.round(end.x * 500),
      Math.round(end.y * 500),
    ];
    const bag = team === 3 ? m.CT : m.T,
      key = coords.join(",");
    const slot = bag.get(key) ?? [...coords, 0, 0];
    slot[5]++;
    slot[6] += awp;
    bag.set(key, slot);
  }
}
for (const m of Object.values(maps))
  for (const side of ["CT", "T"]) {
    m[side] = [...m[side].values()]
      .filter((a) => a[5] >= 2)
      .sort((a, b) => b[5] - a[5])
      .slice(0, 320);
  }
console.log(JSON.stringify(maps));
