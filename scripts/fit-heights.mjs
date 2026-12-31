// node scripts/fit-heights.mjs sample.json
// Only adjust stable floors. A second mode can indicate crates, multiple
// storeys or boosts, so preserve the hand-drawn profiles at ambiguous cells.
import { readFileSync, writeFileSync } from "node:fs";
import { graphFor } from "../src/lib/navigation.js";
import { surface } from "../src/lib/surfaces.js";
import { withoutSurvey } from "../src/lib/survey.js";

const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
const result = {};
for (const [name, rows] of Object.entries(data).sort(([a], [b]) => a.localeCompare(b))) {
  const map = name === "dust2" ? "Dust" : name[0].toUpperCase() + name.slice(1);
  const g = withoutSurvey(() => graphFor(map));
  const z = g.height;
  const neighbors = Array.from(z, () => []);
  const fixed = new Uint8Array(z.length);
  const target = new Float64Array(z.length),
    weight = new Float64Array(z.length);
  for (let i = 0; i < z.length; i++) {
    const x = (i % 125) * 4 + 2,
      y = Math.floor((i % 15625) / 125) * 4 + 2;
    if (
      !g.open[i] ||
      i >= 15625 ||
      g.open[i + 15625] ||
      g.links.has(i) ||
      (map === "Dust" && y < 160) ||
      (map === "Mirage" && x >= 204 && x <= 228)
    )
      fixed[i] = 1;
    if (!g.open[i]) continue;
    if (i < 15625 && Math.abs(z[i] - surface(map, x, y, false, false)) > 0.01)
      throw Error("Non-base surface");
    if (!g.degree[i]) g.computeNeighbors(i);
    for (let n = 0; n < g.degree[i]; n++) {
      const j = g.edges[i * 9 + n];
      if (g.links.get(i) !== j) neighbors[i].push(j);
    }
    for (const n of [1, -1, 125, -125]) if (g.open[i + n] && Math.abs(z[i] - z[i + n]) > 32) fixed[i] = 1;
  }
  for (const [i, n, h] of rows) {
    if (!g.open[i] || fixed[i] || Math.abs(h - z[i]) > 105) continue;
    target[i] = Math.max(-80, Math.min(80, h - z[i]));
    weight[i] = Math.min(4, n / 20);
  }
  // Discrete constrained smoothing. Every update respects all existing walk
  // edges, even across a diagonal. Never create a path up the side of a ledge.
  const d = new Int16Array(z.length);
  for (let pass = 0; pass < 15; pass++)
    for (let i = 0; i < z.length; i++) {
      if (fixed[i]) continue;
      let lo = -80,
        hi = 80,
        total = weight[i] * target[i];
      for (const j of neighbors[i]) {
        const center = z[j] + d[j] - z[i];
        lo = Math.max(lo, center - 32);
        hi = Math.min(hi, center + 32);
        total += d[j];
      }
      const estimate = total / (weight[i] + neighbors[i].length + 0.28);
      d[i] = 8 * Math.max(Math.ceil(lo / 8), Math.min(Math.floor(hi / 8), Math.round(estimate / 8)));
    }
  const runs = (result[map] = []);
  for (let i = 0; i < d.length; i++) {
    if (!d[i]) continue;
    const start = i;
    while (d[i + 1] === d[start]) i++;
    runs.push(start, i, d[start]);
  }
  console.log(map, d.filter(Boolean).length);
}
writeFileSync("src/lib/survey.json", JSON.stringify(result) + "\n");
