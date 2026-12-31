// Feed the offline probe script with simulator cells, before 3D refinement.
// Never sample from the previous bake: it may have closed a path.
import { graphFor } from "../src/lib/navigation.js";
import { MAP_POOL, RESERVE_MAPS } from "../src/lib/simulation.js";
for (const map of [...MAP_POOL, ...RESERVE_MAPS]) {
  const { open, solid, height } = graphFor(map, { survey: true });
  const cells = [];
  for (let i = 0; i < open.length; i++) {
    if (!open[i] && !Number.isFinite(solid[i])) continue;
    cells.push([i, (i % 125) * 4 + 2, Math.floor((i % 15625) / 125) * 4 + 2, height[i]]);
  }
  console.log(JSON.stringify([map, cells]));
}
