import { clearLine, distance } from "./navigation.js";
import { elevation } from "./terrain.js";
import { obstacle } from "./portals.js";

// Local flood fill, with a four-pixel stride and a finite spread budget.
// Rows are bitmasks, centred at the detonation. Retain the boundary shape
// for replay rather than querying the current state of a door on each frame.
const stride = 4;
export function spread(map, pos, radius, fire = false) {
  const size = Math.ceil(radius / stride),
    width = size * 2 + 1;
  const rows = new Array(width).fill(0);
  const start = elevation(map, pos),
    height = fire ? 12 : 48;
  const queue = [[0, 0, pos, 0]];
  rows[size] = 1 << size;
  for (let i = 0; i < queue.length; i++) {
    const [x, y, from, steps] = queue[i];
    if (steps >= size + 1) continue;
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
    ]) {
      const u = x + dx,
        v = y + dy,
        bit = 1 << (u + size);
      if (Math.hypot(u, v) * stride > radius || rows[v + size] & bit) continue;
      const p = { ...pos, x: pos.x + (u * stride) / 500, y: pos.y + (v * stride) / 500 };
      if (p.x <= 0 || p.y <= 0 || p.x >= 1 || p.y >= 1 || obstacle(map, from, p, true)) continue;
      const z = elevation(map, p);
      if (Math.abs(z - start) > (fire ? 46 : 96) || Math.abs(z - elevation(map, from)) > (fire ? 21 : 48))
        continue;
      if (!clearLine(map, from, p, height, height)) continue;
      if (fire && !clearLine(map, pos, p)) continue;
      rows[v + size] |= bit;
      queue.push([u, v, p, steps + 1]);
    }
  }
  return rows;
}
export function filled(rows, x, y) {
  const mid = rows.length >> 1;
  const u = Math.round(x / stride) + mid,
    v = Math.round(y / stride) + mid;
  return v >= 0 && v < rows.length && u >= 0 && u < rows.length && !!(rows[v] & (1 << u));
}
export function reaches(area, p, at) {
  if (area.pos.level !== p.level) return false;
  const d = distance(area.pos, p);
  if (d > area.radius) return false;
  if (!area.cells) return true;
  if (area.kind !== "smoke" && d > 5 + Math.max(0, at - area.elapsed) * 11) return false;
  return filled(area.cells, (p.x - area.pos.x) * 500, (p.y - area.pos.y) * 500);
}
export function smokeChord(area, a, b, lo, hi, z, dz) {
  const count = Math.max(1, Math.ceil(((hi - lo) * distance(a, b)) / 1.5));
  for (let k = 0; k <= count; k++) {
    const t = lo + ((hi - lo) * k) / count,
      h = z + t * dz;
    if (h < -4 || h > 144) continue;
    if (
      filled(
        area.cells,
        (a.x + (b.x - a.x) * t - area.pos.x) * 500,
        (a.y + (b.y - a.y) * t - area.pos.y) * 500,
      )
    )
      return true;
  }
  return false;
}
export function clearSmoke(map, cloud, blast, at) {
  const gap = distance(cloud.pos, blast);
  if (gap > 24 || cloud.pos.level !== blast.level || !clearLine(map, blast, cloud.pos, 48, 48)) return;
  (cloud.gaps ??= []).push([at, at + Math.round((1.75 - gap / 20) * 4) / 4]);
}
