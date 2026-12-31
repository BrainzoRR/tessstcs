// node scripts/route-profiles.mjs <anonymous extracts...> > src/lib/routeProfiles.json
import { readFileSync } from "node:fs";
import { mapLayout, point, distance } from "../src/lib/navigation.js";

const maps = {},
  files = new Set();
for (const name of process.argv.slice(2).sort()) {
  const { map, source, rounds } = JSON.parse(readFileSync(name));
  if (files.has(source)) throw Error("Duplicate demo " + source);
  files.add(source);
  const m = (maps[map] ??= { sources: [], rounds: 0 });
  m.sources.push(source);
  m.rounds += rounds.length;
  for (const { plant, paths } of rounds)
    for (const path of paths) {
      const side = path[0][0] === 2 ? "T" : "CT";
      const v = (m[side] ??= {
        lines: new Map(),
        post: new Map(),
        spacing: [],
        switches: [],
        stops: 0,
        moves: 0,
      });
      const cell = (p) => [
        Math.floor(p[1] / 20) * 20 + 10,
        Math.floor(p[2] / 20) * 20 + 10,
        Number(map === "Nuke" && p[3] < -495),
      ];
      const sector = (p) => {
        const ref = mapLayout(map);
        if (map === "Nuke" && p[3] < -495) return "B";
        return ["A", "B", "Mid"]
          .map((k) => [k, Math.min(...ref[k].map((a) => distance(point(a), point(p.slice(1, 3)))))])
          .sort((a, b) => a[1] - b[1])[0][0];
      };
      function add(hist, p) {
        const key = p.join(",");
        hist.set(key, (hist.get(key) ?? 0) + 1);
      }
      for (let i = 2; i < path.length; i++) {
        const p = path[i],
          q = path[i - 1];
        if (!p || !q) continue;
        if (plant != null && 5 * i >= plant) {
          if (5 * i - plant <= 15) add(v.post, cell(p));
          continue;
        }
        const ds = paths
          .filter((o) => o !== path)
          .map((o) => o[i])
          .filter((o) => o && o[0] === p[0] && Math.abs(o[3] - p[3]) < 100)
          .map((o) => Math.hypot(p[1] - o[1], p[2] - o[2]));
        if (ds.length) v.spacing.push(Math.min(...ds));
        const delta = Math.hypot(p[1] - q[1], p[2] - q[2]);
        if (delta < 10) v.stops++;
        v.moves++;
        if (delta > 42 && sector(p) !== sector(q)) v.switches.push(delta);
      }
      if (!path[3]) continue;
      const line = [];
      for (const i of [3, 6, 12]) {
        if (!path[i] || (plant != null && i * 5 >= plant)) break;
        line.push(...cell(path[i]));
      }
      if (line.length) add(v.lines, line);
    }
}
const common = (hist, n) =>
  [...hist]
    .sort((a, b) => b[1] - a[1])
    .slice(0, n)
    .map(([k, v]) => [v, ...k.split(",").map(Number)]);
const median = (xs) => Math.round(xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0);
for (const data of Object.values(maps)) {
  for (const side of ["T", "CT"]) {
    const v = data[side];
    data[side] = {
      spacing: median(v.spacing),
      pause: +(v.stops / v.moves).toFixed(3),
      rotation: median(v.switches),
      lines: common(v.lines, 72),
      post: common(v.post, 36),
    };
  }
}
console.log(JSON.stringify(maps, null, 2).replace(/\[\s*\d+(?:,\s*\d+)+\s*\]/g, (s) => s.replace(/\s/g, "")));
