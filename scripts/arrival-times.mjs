// Inputs are the anonymous 5 s samples produced by demo-routes.py.
import { readFileSync } from "node:fs";
const maps = {},
  used = new Set();
for (const file of process.argv.slice(2).sort()) {
  const { map, source, rounds } = JSON.parse(readFileSync(file));
  if (used.has(source)) throw Error("Duplicate demo " + source);
  used.add(source);
  const m = (maps[map] ??= { sources: [], rounds: 0, CT: {}, T: {} });
  m.sources.push(source);
  for (const { plant, paths } of rounds) {
    m.rounds++;
    const seen = new Set();
    for (let i = 1; i <= 16 && (plant == null || i * 5 < plant); i++) {
      for (const path of paths) {
        if (!path[i]) continue;
        const [team, x, y, z] = path[i],
          side = team === 3 ? "CT" : "T";
        const key = [
          Math.floor(x / 16) * 16 + 8,
          Math.floor(y / 16) * 16 + 8,
          Number(map === "Nuke" && z < -495),
        ].join(",");
        if (seen.has(side + key)) continue;
        seen.add(side + key);
        (m[side][key] ??= []).push(i * 5);
      }
    }
  }
}
for (const m of Object.values(maps))
  for (const side of ["CT", "T"]) {
    m[side] = Object.entries(m[side])
      .filter(([, v]) => v.length >= 5)
      .map(([k, v]) => {
        v.sort((a, b) => a - b);
        return [
          ...k.split(",").map(Number),
          v.length,
          ...[0.25, 0.5, 0.75].map((q) => v[Math.floor(v.length * q)]),
        ];
      })
      .sort((a, b) => b[3] - a[3]);
  }
console.log(JSON.stringify(maps));
