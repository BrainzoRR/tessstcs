import lanes from "./lanes.json" with { type: "json" };
import Nuke from "./occlusion/Nuke.json" with { type: "json" };
import Mirage from "./occlusion/Mirage.json" with { type: "json" };
import Ancient from "./occlusion/Ancient.json" with { type: "json" };
import Anubis from "./occlusion/Anubis.json" with { type: "json" };
import Cache from "./occlusion/Cache.json" with { type: "json" };
import Dust from "./occlusion/Dust.json" with { type: "json" };
import Overpass from "./occlusion/Overpass.json" with { type: "json" };
import Inferno from "./occlusion/Inferno.json" with { type: "json" };
import { clipsEdge } from "./geometry.js";
const tables = { Nuke, Mirage, Ancient, Anubis, Cache, Dust, Overpass, Inferno };
// Each bit is the result of occlusion probes relative to the local floor.
// Heights get denser around a standing or crouching player's eyes.
const breaks = [3, 18, 33, 45, 54, 60, 67, 75, 86, 102, 124, 152, 188, 234, 290, 370, 500];
function band(z) {
  let k = 0;
  while (k < 16 && z >= breaks[k + 1]) k++;
  return k;
}
function expand(text, out) {
  const raw = atob(text);
  let i = 0,
    pos = 0;
  while (i < raw.length) {
    const value = raw.charCodeAt(i++) | (raw.charCodeAt(i++) << 8);
    let length = 0,
      shift = 0,
      b;
    do {
      b = raw.charCodeAt(i++);
      length |= (b & 127) << shift;
      shift += 7;
    } while (b & 128);
    out.fill(value, pos, pos + length);
    pos += length;
  }
  return out;
}
export function occlusion(map, size, fine = true) {
  const [cells, links] = tables[map];
  // The file groups heights by tile for compression. Transpose once so
  // a hot-path query can read all 16 tiles at the ray height in one load.
  const samples = expand(cells, new Uint16Array(size * 16));
  const layers = new Uint16Array(size * 16);
  const occupied = new Uint16Array(size);
  for (let k = 0; k < samples.length; k++) {
    occupied[k >> 4] |= samples[k];
    for (let bits = samples[k]; bits; bits &= bits - 1) {
      const layer = 31 - Math.clz32(bits & -bits);
      layers[(k & ~15) + layer] |= 1 << (k & 15);
    }
  }
  const result = { layers, occupied, links: expand(links, new Uint8Array(size)) };
  if (fine) {
    const [costs, packed] = lanes[map];
    result.nav = expand(costs, new Uint16Array(size));
    result.detail = new Map();
    const raw = atob(packed);
    for (let k = 0, cell = 0; k < raw.length; ) {
      let shift = 0,
        byte;
      do {
        byte = raw.charCodeAt(k++);
        cell += (byte & 127) << shift;
        shift += 7;
      } while (byte & 128);
      const entry = raw.charCodeAt(k++);
      if (!result.detail.has(cell)) result.detail.set(cell, new Uint8Array(16));
      result.detail.get(cell)[entry >> 4] = entry & 15;
    }
  }
  return result;
}
export function closedStep(data, a, b) {
  if (a > b) [a, b] = [b, a];
  const d = b - a;
  return data.links[a] & (d === 1 ? 1 : d === 125 ? 2 : d === 124 ? 4 : d === 126 ? 8 : 0);
}
export function clipsVolume(data, i, x, y, dx, dy, z, dz, enter, exit) {
  const lo = band(z + dz * (dz > 0 ? enter : exit)),
    hi = band(z + dz * (dz > 0 ? exit : enter));
  let mask = data.occupied[i] & ((2 << hi) - 1) & (-1 << lo);
  for (; mask; mask &= mask - 1) {
    const bit = mask & -mask;
    const b = 31 - Math.clz32(bit);
    const tiles = data.layers[(i << 4) + b];
    // Intersect the actual parametric interval in this slab. Taking a
    // minimum height over a whole cell would close diagonal sight lines.
    let start = enter,
      end = exit;
    if (dz) {
      start = Math.max(start, (breaks[b + (dz < 0 ? 1 : 0)] - z) / dz);
      end = Math.min(end, (breaks[b + (dz < 0 ? 0 : 1)] - z) / dz);
    }
    if (!clipsEdge(tiles, x, y, dx, dy, start, end)) continue;
    const quadrants = b >= 3 && b <= 6 && data.detail?.get(i);
    if (!quadrants) return true;
    for (let bits = tiles; bits; bits &= bits - 1) {
      const k = 31 - Math.clz32(bits & -bits),
        q = quadrants[k];
      if (!q) {
        if (clipsEdge(1 << k, x, y, dx, dy, start, end)) return true;
      } else if (
        clipsEdge(
          (q & 3) | ((q & 12) << 2),
          2 * (x - (k & 3)),
          2 * (y - (k >> 2)),
          2 * dx,
          2 * dy,
          start,
          end,
        )
      )
        return true;
    }
  }
  return false;
}

// Unsupported floor samples and transitions lacking a directed NAV connection
// cost extra in A*. Never add movement time or remove a special stair link.
const exits = { 1: 1, 125: 2, "-1": 4, "-125": 8, 126: 16, 124: 32, "-126": 64, "-124": 128 };
export function laneCost(nav, from, to) {
  const flag = exits[to - from];
  if (!flag) return 0;
  if (nav[to] & 256) return 0.22;
  return nav[from] & flag ? 0.42 : 0;
}
