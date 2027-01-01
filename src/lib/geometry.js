import masks from "./edges.json" with { type: "json" };

// Synchronous simulation and archive reconstruction have separate graph caches.
export let geometry12 = false;
export function withGeometry12(run) {
  const old = geometry12;
  geometry12 = true;
  try {
    return run();
  } finally {
    geometry12 = old;
  }
}
export let geometry11 = false;
export function withGeometry11(run) {
  const old = geometry11;
  geometry11 = true;
  try {
    return run();
  } finally {
    geometry11 = old;
  }
}
export let legacyGeometry = false;
export function withLegacyGeometry(run) {
  const old = legacyGeometry;
  legacyGeometry = true;
  try {
    return run();
  } finally {
    legacyGeometry = old;
  }
}

// Extra faces from the project overviews. Coordinates are half-open in
// overview pixels, Z in world units. Walls are continuous through the ceiling.
const wall = Infinity;
export const structures = {
  Nuke: [
    // Stagger the two mouths of the lobby vestibule. The opaque roof
    // formerly allowed a straight sightline from the T road into Hut.
    [204, 252, 220, 256, wall],
    [204, 256, 208, 260, wall],
    [204, 268, 208, 300, wall],
    [208, 280, 220, 284, wall],
    [208, 296, 220, 300, wall],
    [220, 244, 224, 268, wall],
    // Hut has a solid back, a lintel side and staggered openings to lobby and A.
    [260, 260, 276, 264, wall],
    [260, 280, 276, 284, wall],
    [272, 264, 276, 268, wall],
    [272, 276, 276, 280, wall],
    // Mini: turn east through the outside opening, no straight exit to the yard.
    [272, 308, 276, 328, wall],
    [276, 324, 300, 328, wall],
    [296, 308, 300, 312, wall],
    [220, 296, 260, 300, wall],
    [220, 280, 228, 284, wall],
    [240, 280, 244, 284, wall],
    [236, 244, 256, 248, wall],
    [308, 236, 312, 256, wall],
    [276, 352, 296, 360, 104, "metal"],
    [340, 320, 348, 324, wall],
  ],
  NukeLower: [
    [276, 204, 296, 208, wall],
    [280, 280, 288, 288, 150, "metal"],
    [300, 232, 304, 244, 110, "metal"],
  ],
  Dust: [
    // Divider along mid, long corner and stacks at the B approach.
    [244, 192, 248, 272, wall],
    [412, 272, 416, 296, wall],
    [140, 204, 148, 212, 80],
    [88, 152, 100, 160, 63, "metal"],
  ],
  Mirage: [
    [224, 216, 316, 220, 52],
    [164, 128, 172, 140, wall],
    [244, 364, 264, 372, 89],
    [316, 340, 324, 352, 97],
  ],
  Inferno: [
    [376, 132, 380, 160, wall],
    [380, 196, 392, 216, wall],
    [240, 108, 244, 112, 110, "metal"],
    [388, 336, 396, 348, 78],
  ],
  Ancient: [
    [144, 220, 164, 240, wall],
    [328, 128, 336, 136, 110],
    [328, 180, 336, 188, 80],
    [396, 272, 404, 280, 82],
  ],
  Anubis: [
    [184, 240, 192, 252, wall],
    [340, 140, 348, 152, wall],
    [408, 140, 420, 152, wall],
    [364, 220, 372, 228, 92],
  ],
  Cache: [
    [220, 108, 224, 128, wall],
    [220, 148, 224, 208, wall],
    [276, 244, 288, 280, 148, "metal"],
    [340, 212, 348, 236, 108, "metal"],
    [184, 288, 220, 300, 102, "metal"],
  ],
  Overpass: [
    [360, 152, 376, 168, wall],
    [288, 200, 292, 212, 76, "metal"],
    [336, 144, 344, 156, 98],
    [156, 276, 172, 288, 80],
  ],
};
// Ground-level observations cross the edges of several old rectangles.
// Keep their v10 footprints for archive reconstruction.
const revised = {
  Nuke: { "330,312": [332, 324, 344, 348, 208], "328,300": [328, 300, 336, 308, 104] },
  Mirage: { "200,216": [200, 216, 205, 232, 78], "244,364": [244, 364, 256, 372, 84] },
  Dust: { "356,224": [356, 224, 376, 236, 132] },
  Inferno: { "245,126": [245, 128, 259, 138, 88], "388,312": [388, 312, 404, 320, 94] },
  Overpass: { "240,77": [240, 76, 264, 84, 145], "232,80": [232, 80, 240, 84, 54] },
  Ancient: { "357,199": [357, 199, 368, 208, 118], "356,196": [356, 196, 372, 208, 176] },
  Anubis: { "332,141": [336, 141, 344, 159, 195] },
};
// Keep the old west entry and east exit in v11 replays. The new Lobby
// entrance is north of the vestibule and Hut opens north onto A.
const nukeWalls = [
  ...structures.Nuke.filter(([x, y]) => !(x === 260 && y === 260) && !(x === 204 && y === 252)),
  [204, 256, 208, 280, wall],
  [260, 260, 268, 264, wall],
  [272, 260, 276, 280, wall],
];
export function physicalCover(key, boxes) {
  const walls = key === "Nuke" && !geometry11 ? nukeWalls : (structures[key] ?? []);
  return [...boxes.map((box) => revised[key]?.[box[0] + "," + box[1]] ?? box), ...walls];
}
export function edgeMasks(map, length) {
  const result = new Uint16Array(length);
  for (const offset of [0, 15625]) {
    const list = masks[map + (offset ? "Lower" : "")] ?? [];
    for (let n = 0; n < list.length; n += 2) result[offset + list[n]] = list[n + 1];
  }
  return result;
}
// Clip the portion of a ray inside a boundary cell against solid 1px tiles.
// Keep rays symmetric and include tangencies at corners.
export function clipsEdge(bits, x, y, dx, dy, start, end) {
  for (; bits; bits &= bits - 1) {
    const k = 31 - Math.clz32(bits & -bits),
      u = (k & 3) - x,
      v = (k >> 2) - y;
    let lo = start,
      hi = end;
    if (!dx) {
      if (u > 0 || u < -1) continue;
    } else {
      lo = Math.max(lo, (dx > 0 ? u : u + 1) / dx);
      hi = Math.min(hi, (dx > 0 ? u + 1 : u) / dx);
    }
    if (!dy) {
      if (v > 0 || v < -1) continue;
    } else {
      lo = Math.max(lo, (dy > 0 ? v : v + 1) / dy);
      hi = Math.min(hi, (dy > 0 ? v + 1 : v) / dy);
    }
    if (lo <= hi + 1e-10) return true;
  }
  return false;
}
