// Inputs are anonymous extracts from demo-routes.py with distinct source names.
import fs from "node:fs";
import { graphFor } from "../src/lib/navigation.js";
import { withLegacyGeometry } from "../src/lib/geometry.js";
import { readDemo } from "../src/lib/inspection.js";
const training = new Set(
  [
    "faze-vs-ence-m2-ancient",
    "natus-vincere-vs-mouz-m3-ancient",
    "falcons-vs-vitality-m1-anubis",
    "natus-vincere-vs-falcons-m4-anubis",
    "faze-vs-g2-m2-dust2",
    "faze-vs-g2-m1-dust2",
    "natus-vincere-vs-mouz-m2-inferno",
    "faze-vs-vitality-m1-inferno",
    "faze-vs-mouz-m1-mirage",
    "natus-vincere-vs-spirit-m2-mirage",
    "faze-vs-mouz-m2-nuke",
    "faze-vs-g2-m3-nuke",
    "mouz-vs-complexity-m1-overpass",
    "mouz-vs-faze-m3-overpass",
  ].map((s) => s + ".dem"),
);
const seen = new Set(),
  stats = {};
for (const path of process.argv.slice(2)) {
  const text = fs.readFileSync(path, "utf8");
  const { source, map } = JSON.parse(text);
  if (training.has(source.split("/").at(-1)) || seen.has(source)) continue;
  seen.add(source);
  const rounds = readDemo(text, map);
  const old = withLegacyGeometry(() => graphFor(map)),
    cur = graphFor(map);
  const row = (stats[map] ??= [0, 0, 0, 0, 0, 0]);
  for (const r of rounds)
    for (const path of r.paths)
      for (const p of path)
        if (p) {
          const [, x, y, z] = p;
          let i = Math.floor(y / 4) * 125 + Math.floor(x / 4);
          // Select the same deck for both versions from the baseline profile.
          if (old.open[i + 15625] && Math.abs(z - old.height[i + 15625]) < Math.abs(z - old.height[i]))
            i += 15625;
          row[0]++;
          row[1] += old.open[i];
          row[2] += cur.open[i];
          if (!old.open[i] || !cur.open[i]) continue;
          row[3]++;
          row[4] += Math.abs(old.height[i] - z);
          row[5] += Math.abs(cur.height[i] - z);
        }
}
if (!seen.size) throw Error("Supply additional demo extracts");
stats.total = Object.values(stats).reduce((a, b) => a.map((v, i) => v + b[i]));
console.log("Demo files", seen.size);
console.table(
  Object.fromEntries(
    Object.entries(stats).map(([m, [total, open10, open11, shared, a, b]]) => [
      m,
      { total, open10, open11, shared, mae10: (a / shared).toFixed(2), mae11: (b / shared).toFixed(2) },
    ]),
  ),
);
