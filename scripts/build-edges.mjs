// Supplement the centre-to-centre route graph with subcell silhouettes.
// Rebuild after build-routes. Never use pixel brightness as elevation.
import sharp from "sharp";
import { writeFileSync } from "node:fs";
import grids from "../src/lib/routeGrid.json" with { type: "json" };
import { RADAR_ASSETS } from "../src/lib/radarData.js";
const output = {};
for (const [map, floors] of Object.entries(RADAR_ASSETS))
  for (const [level, path] of Object.entries(floors)) {
    const key = map + (level === "lower" ? "Lower" : "");
    const { data, info } = await sharp("public" + path)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.width !== 1000 || info.height !== 1000) throw Error(path);
    const runs = grids[key],
      edges = (output[key] = []);
    for (let i = 0; i < runs.length; i += 2)
      for (let cell = runs[i]; cell <= runs[i + 1]; cell++) {
        let mask = 0;
        for (let n = 0; n < 16; n++) {
          const x = (cell % 125) * 4 + (n % 4),
            y = Math.floor(cell / 125) * 4 + (n >> 2);
          // The underground passage and its overlying buildings share pixels.
          if (map === "Mirage" && x >= 208 && x < 224 && y >= 132 && y < 216) continue;
          const offset = (y * 2000 + x * 2) * 4 + (map === "Ancient" ? 1 : 3);
          if (
            Math.max(data[offset], data[offset + 4], data[offset + 4000], data[offset + 4004]) <
            (map === "Ancient" ? 32 : 80)
          )
            mask |= 1 << n;
        }
        if (mask) edges.push(cell, mask);
      }
    console.log(key, edges.length / 2);
  }
writeFileSync("src/lib/edges.json", JSON.stringify(output) + "\n");
