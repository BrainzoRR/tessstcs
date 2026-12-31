import { legacyGeometry } from "./geometry.js";
import { floorOffset } from "./survey.js";
import { surface } from "./surfaces.js";

// Plan coordinates use the untrimmed 500px overview. Vertical distances are
// approximate Source units relative to each map, including the 64u eye height.
// A bridge has two paths at identical XY. Only the east/west road goes under it.
const oldCrossings = {
  Dust: [300, 104, 332, 128], // A short over CT cross
  Anubis: [240, 284, 256, 304], // Mid bridge over canal
};

const ramp = (n, start, end) => Math.min(1, Math.max(0, (n - start) / (end - start)));

// Local elevation profiles, including ramps instead of a binary high/low flag.
// Drawn independently from the movement mask. Do not infer Z from image color.
export function floorZ(map, x, y, lower = false, under = false) {
  if (!classic) {
    if (!legacyGeometry && map === "Nuke" && lower && x >= 332) {
      // Secret has a level landing at -640, then a short flight to -560.
      // The remaining climb to the yard is the timed upper-floor link.
      return -640 + 80 * ramp(4 * Math.floor(y / 4) + 2, 354, 366);
    }
    // Movement, line traces and interpolated positions agree on cell boundaries.
    return (
      surface(map, 4 * Math.floor(x / 4) + 2, 4 * Math.floor(y / 4) + 2, lower, under, !legacyGeometry) +
      (legacyGeometry || lower || under ? 0 : floorOffset(map, x, y))
    );
  }
  switch (map) {
    case "Dust":
      if (under) return -128;
      if (x < 152 && y > 156 && y < 268) return 32 - 100 * ramp(228 - y, 0, 26) * ramp(x, 108, 148);
      if (x < 210 && y >= 184 && y < 218) return -68;
      if (x >= 300 && x < 332 && y <= 210) return 42 * ramp(y, 184, 144);
      if (x >= 332 && y < 104) return 42;
      if (x > 248 && x < 332 && y >= 184 && y < 300) return 0;
      if (y < 160) return -128 * ramp(x, 128, 212) * ramp(x, 427, 362);
      if (x >= 208 && x < 248) return -128 * ramp(y, 310, 160);
      return 0;
    case "Anubis":
      if (under || (y >= 284 && y < 304 && x >= 190 && x <= 360 && (x < 240 || x >= 256))) return -145;
      if (x >= 328 && x <= 374 && y >= 220 && y < 300) return -145 * ramp(y, 215, 254);
      return y < 100 ? 64 : 0;
    case "Mirage":
      if (x >= 210 && x < 236 && y >= 148 && y < 221) return -118 * ramp(y, 148, 182);
      if (x >= 208 && x <= 369 && y >= 200 && y < 256) return -112 * ramp(x, 348, 213);
      if (x >= 236 && x <= 269 && y >= 256 && y < 316) return -94 * ramp(y, 316, 256);
      if (y >= 353 && x > 313) return 118;
      if (x < 231 && y < 120) return 88;
      return 0;
    case "Inferno":
      if (x >= 375 && y >= 364) return -82;
      if (x >= 266 && x < 344 && y > 348 && y < 417) return 120;
      return -84 * ramp(y, 190, 325) * ramp(x, 327, 165) + 32 * ramp(y, 174, 118);
    case "Nuke":
      if (lower) return -256 + 118 * ramp(y, 217, 158);
      if (x >= 262 && x < 307 && y >= 220 && y < 238) return 152;
      if (x >= 258 && x < 310 && y < 194) return -138 * ramp(y, 194, 163);
      return 0;
    case "Overpass":
      if (x < 256) return 218 * ramp(y, 340, 104);
      return 180 * ramp(y, 175, 84) * ramp(x, 336, 249) - 48 * ramp(y, 170, 215);
    case "Ancient":
      if (x > 338 && y > 204) return -112 * ramp(y, 224, 297);
      if (x > 207 && x < 272 && y >= 182) return -86 * ramp(y, 182, 239);
      return -58 * ramp(y, 189, 290);
    case "Cache":
      if (x >= 227 && x < 268 && y >= 217 && y < 249) return 104;
      if (x >= 112 && x < 152 && y >= 322 && y < 368) return 125;
      if (x >= 162 && x < 208 && y >= 146 && y <= 248) return 50 * ramp(y, 237, 151);
      return 0;
    default:
      return 0;
  }
}
export function elevation(map, p) {
  return floorZ(map, p.x * 500, p.y * 500, p.level === "lower", p.under) + (p.lift ?? 0);
}

// Solid obstacles missed by the alpha mask. Each rectangle is [left,top,
// right,bottom,height above ground]. The path solver also avoids these cells.
const oldCover = {
  Dust: [
    [68, 136, 76, 144, 51],
    [408, 80, 416, 88, 49, "metal"],
    [208, 172, 221, 180, 210],
    [236, 172, 248, 180, 210], // Mid doors
    [208, 184, 216, 195, 180],
    [208, 208, 216, 216, 180], // Lower tunnel mouth
    [228, 192, 240, 204, 82],
    [132, 216, 148, 224, 196], // Xbox, stairs return
    [204, 76, 237, 88, 96],
    [52, 136, 68, 146, 90],
    [108, 96, 124, 104, 96],
    [400, 76, 409, 89, 82],
    [356, 224, 380, 236, 132],
    [452, 128, 468, 144, 82],
  ],
  Mirage: [
    [276, 344, 284, 352, 50],
    [132, 132, 140, 144, 54, "metal"],
    [336, 220, 350, 240, 90],
    [264, 340, 276, 352, 92],
    [284, 380, 301, 396, 96],
    [120, 128, 132, 147, 98],
    [96, 202, 108, 220, 105],
    [160, 128, 172, 140, 164],
    [204, 192, 217, 201, 192],
    [200, 216, 205, 245, 78],
    [294, 305, 306, 318, 90],
  ],
  Inferno: [
    [232, 96, 244, 104, 53, "metal"],
    [376, 316, 388, 324, 49],
    [212, 96, 222, 118, 116],
    [243, 92, 254, 108, 92],
    [245, 126, 259, 138, 88],
    [414, 330, 424, 354, 100],
    [388, 312, 404, 325, 94],
    [340, 306, 351, 319, 88],
    [162, 351, 178, 372, 222],
  ],
  Ancient: [
    [152, 136, 160, 144, 49],
    [348, 204, 356, 212, 51, "metal"],
    [105, 126, 116, 140, 158],
    [161, 130, 173, 146, 115],
    [248, 284, 258, 300, 93],
    [320, 188, 336, 196, 148],
    [357, 199, 368, 211, 118],
    [391, 309, 400, 322, 90],
  ],
  Cache: [
    [152, 144, 164, 152, 52, "metal"],
    [172, 396, 180, 404, 48],
    [140, 119, 150, 137, 102],
    [164, 144, 185, 158, 91],
    [196, 161, 219, 173, 80],
    [270, 252, 297, 282, 150],
    [217, 276, 230, 299, 95],
    [155, 394, 172, 406, 98],
    [185, 394, 195, 404, 98],
  ],
  Nuke: [
    [304, 344, 312, 352, 51, "metal"],
    [218, 280, 226, 288, 49],
    [316, 248, 337, 260, 175],
    [330, 312, 356, 349, 208],
    [374, 300, 388, 316, 113],
    [210, 280, 218, 292, 110],
    [286, 340, 302, 352, 123],
  ],
  NukeLower: [
    [284, 232, 292, 240, 52, "metal"],
    [272, 228, 284, 240, 120],
    [272, 274, 284, 286, 120],
  ],
  Anubis: [
    [324, 148, 332, 156, 54, "metal"],
    [168, 232, 176, 240, 51],
    [148, 243, 162, 254, 190],
    [178, 227, 188, 241, 113],
    [165, 270, 173, 284, 145],
    [366, 133, 381, 148, 134],
    [332, 141, 344, 159, 195],
    [275, 247, 286, 259, 90],
  ],
  Overpass: [
    [232, 80, 240, 88, 54],
    [328, 148, 340, 156, 50, "metal"],
    [240, 77, 265, 90, 145],
    [187, 96, 206, 106, 108],
    [339, 138, 355, 152, 162],
    [372, 154, 387, 173, 106],
    [258, 207, 271, 230, 220],
    [208, 331, 226, 351, 149],
  ],
};

// Extra stacks and low cover inside otherwise walkable radar silhouettes.
const obstacles = {
  Dust: [
    [248, 104, 260, 116, 84],
    [140, 188, 156, 196, 108],
    [452, 148, 464, 156, 56],
    [88, 144, 104, 152, 74],
    [352, 68, 360, 76, 48],
  ],
  Mirage: [
    [244, 364, 256, 376, 84],
    [276, 364, 288, 376, 96],
    [100, 148, 112, 160, 52],
    [72, 132, 80, 144, 88],
  ],
  Inferno: [
    [416, 392, 424, 408, 82],
    [396, 356, 408, 364, 54],
    [264, 128, 272, 140, 100],
  ],
  Ancient: [
    [84, 104, 96, 116, 88],
    [324, 124, 336, 136, 68],
    [356, 196, 372, 212, 176],
    [392, 336, 404, 348, 64],
  ],
  Cache: [
    [148, 100, 160, 108, 76],
    [160, 128, 172, 148, 96],
    [180, 288, 220, 300, 116],
    [276, 244, 288, 284, 156],
  ],
  Nuke: [
    [328, 300, 336, 320, 104],
    [312, 232, 328, 244, 128],
    [344, 344, 356, 368, 96],
  ],
  NukeLower: [
    [284, 276, 292, 284, 52, "metal"],
    [300, 228, 308, 236, 76],
  ],
  Anubis: [
    [360, 128, 380, 144, 156],
    [212, 200, 224, 216, 64],
    [340, 220, 356, 232, 76],
  ],
  Overpass: [
    [244, 104, 256, 116, 102],
    [356, 152, 376, 172, 200],
    [156, 276, 176, 284, 84],
  ],
};
const currentCover = Object.fromEntries(
  Object.entries(oldCover).map(([m, boxes]) => [m, [...boxes, ...obstacles[m]]]),
);
const currentCrossings = { ...oldCrossings, Mirage: [208, 136, 224, 160] };

// Only during synchronous archive reconstruction. Both the worker and the
// viewer restore the active geometry before returning to the event loop.
export let classic = false,
  cover = currentCover,
  crossings = currentCrossings;
export function withClassicTerrain(run) {
  if (classic) return run();
  classic = true;
  cover = oldCover;
  crossings = oldCrossings;
  try {
    return run();
  } finally {
    classic = false;
    cover = currentCover;
    crossings = currentCrossings;
  }
}
export function sameGround(map, a, b) {
  if (a.level !== b.level) return false;
  if (classic) return !!a.under === !!b.under;
  return (
    Math.abs(
      floorZ(map, a.x * 500, a.y * 500, a.level === "lower", a.under) -
        floorZ(map, b.x * 500, b.y * 500, b.level === "lower", b.under),
    ) <= 48
  );
}
