// Extract a conservative 2D routing mask from the project's own overview
// alpha channels. These are route hints, not a substitute for a 3D nav mesh.
import sharp from "sharp";
import { writeFileSync } from "node:fs";
import { RADAR_ASSETS, RADAR_VIEWBOXES } from "../src/lib/radarData.js";

const size = 125;
const maps = {};
for (const [name, floors] of Object.entries(RADAR_ASSETS)) {
  for (const [level, src] of Object.entries(floors)) {
    const { data, info } = await sharp("public" + src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const view = RADAR_VIEWBOXES[name][level];
    const grid = Array.from({ length: size * size }, (_, cell) => {
      const x = cell % size, y = Math.floor(cell / size);
      if ((x + 0.5) / size < view.left || (x + 0.5) / size > view.left + view.width ||
          (y + 0.5) / size < view.top || (y + 0.5) / size > view.top + view.height) return false;
      let count = 0;
      for (let dy = 0; dy < 8; dy++) for (let dx = 0; dx < 8; dx++) {
        const i = ((y * 8 + dy) * info.width + x * 8 + dx) * 4;
        if (name === "Ancient" ? data[i + 1] > 39 : data[i + 3] >= (name === "Nuke" ? 132 : 105)) count++;
      }
      return count >= 34;
    });
    const seen = new Set();
    const components = [];
    for (let start = 0; start < grid.length; start++) {
      if (!grid[start] || seen.has(start)) continue;
      const component = [start];
      seen.add(start);
      for (const cell of component) {
        for (const next of [cell - size, cell + size, cell - 1, cell + 1]) {
          if (grid[next] && !seen.has(next)) {
            seen.add(next);
            component.push(next);
          }
        }
      }
      components.push(component);
    }
    components.sort((a, b) => b.length - a.length);
    console.log(name, level, components.slice(0, 6).map(c => [c.length, c[0] % size * 4, Math.floor(c[0]/size)*4]));
    const open = new Set(components[0]);
    const runs = [];
    for (let i = 0; i < grid.length; i++) {
      if (!open.has(i)) continue;
      const from = i;
      while (open.has(i + 1)) i++;
      runs.push(from, i);
    }
    maps[name + (level === "lower" ? "Lower" : "")] = runs;
  }
}
writeFileSync("src/lib/routeGrid.json", JSON.stringify(maps) + "\n");
