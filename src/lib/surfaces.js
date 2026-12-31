// Floor estimates in Source units, at 500px radar coordinates. Measurements and
// the limits of these profiles are documented in docs/terrain-ru.md. Keep
// discontinuities at ledges. Only blend along a playable incline or stair.
const slope = (n, start, end) => Math.min(1, Math.max(0, (n - start) / (end - start)));

function dust(x, y, under) {
  // CT cross and the ramp below A are a continuous road. The upper lip
  // extends east from short to the top of the long ramp.
  if (under) return -120;
  if (x >= 300 && x < 332 && y < 188) return 96 * slope(y, 180, 156);
  if (x >= 332 && y < 160) {
    if (x < 416 && y < 96) return 96;
    if (x >= 416) return 96 * slope(y, 108, 68);
    return -120 + 120 * slope(x, 332, 396);
  }
  if (x < 208 && y >= 156 && y < 268) {
    // Spiral stairs turn back towards lower tunnels.
    if (x < 136) return 32 * slope(y, 148, 176);
    if (x < 160) return 32 - 144 * slope(y, 236, 204);
    return -112;
  }
  if (x < 208 && y < 156) return 32 * slope(y, 104, 76) * slope(x, 128, 80) - 120 * slope(x, 124, 188);
  if (x < 300 && y < 156) return -120;
  if (x >= 208 && x < 248 && y < 300) return -120 * slope(y, 272, 216);
  if (x >= 412 && y > 248) return -96 * slope(y, 264, 312);
  if (y >= 360) return 120 * slope(y, 364, 412) * slope(x, 252, 208);
  return x < 180 ? 32 * slope(y, 332, 268) : 0;
}

function mirage(x, y, under) {
  // Mid descends alongside catwalk. Underpass runs beneath the B approach.
  if (under || (x >= 208 && x < 224 && y >= 160 && y < 216)) return -368 + 104 * slope(y, 184, 216);
  if (y < 136 && x >= 208 && x < 272) return -80 - 288 * slope(y, 96, 132) * slope(x, 252, 220);
  if (x < 200 && y >= 108 && y < 132) return -168;
  if (x < 332 && y < 132) return -80 - 56 * slope(x, 272, 304) - 120 * slope(x, 304, 332);
  if (x >= 208 && x < 324 && y >= 216 && y < 260) return -168 - 96 * slope(x, 324, 276);
  if (x >= 236 && x < 268 && y >= 260 && y < 304) return -264 + 96 * slope(y, 260, 292);
  if (y >= 264 && x < 216) return -168 - 96 * slope(y, 264, 304) * slope(x, 212, 164);
  if (x >= 312 && y >= 352) return -40;
  if (x >= 400 && y >= 304) return -168 + 128 * slope(y, 308, 352);
  if (x >= 328 && x < 396 && y >= 264 && y < 344) return -168 - 88 * slope(x, 328, 372) * slope(y, 264, 288);
  if (x >= 332 && y < 172) return -168 - 88 * slope(y, 168, 128);
  return -168;
}

function anubis(x, y, under) {
  if (under || (x >= 176 && x < 376 && y >= 280 && y < 312 && (x < 240 || x >= 256)))
    return -152 * slope(x, 176, 236);
  if (x >= 328 && x < 376 && y >= 220 && y < 332) return -152 * slope(y, 336, 312);
  if (x >= 388 && y >= 220) return -152 * slope(y, 284, 236);
  if (x >= 280 && y < 220) return -152 * slope(x, 280, 384);
  if (x < 240 && y >= 320) return 64 * slope(y, 320, 376);
  return y < 180 ? 32 * slope(y, 180, 136) : 0;
}

function nuke(x, y, lower, fine) {
  if (lower) {
    if (x >= 332) return -640 + 224 * slope(y, 328, 368);
    if (y < 220) return -480 - 160 * slope(y, 168, 208);
    if (x >= 264 && x < 308 && y < 300) return -640 - 128 * slope(y, 220, 244) * slope(y, 300, 276);
    return -640;
  }
  if (x >= 260 && x < 308 && y < 196) return -416 - 64 * slope(y, 188, 160);
  // Hell connects CT to ramp below the northern edge of the Heaven catwalk.
  // Keep the southern strip elevated so the ladder still leads onto Heaven.
  if (fine && x >= 316 && x < 328 && y >= 220 && y < 228) return -416;
  if (x >= 260 && x < 328 && y >= 220 && y < 236) return -128;
  if (x >= 348 && y < 288) return -416 + 64 * slope(y, 288, 252) * slope(x, 348, 384);
  return -416;
}

function overpass(x, y) {
  // Long / toilets are above water. Descend via CT stairs, connector or T stairs.
  if (x >= 300 && y < 312) {
    const water = 100 - 80 * slope(x, 380, 420);
    return water + (148 - water) * slope(y, 268, 312) * slope(x, 332, 368);
  }
  if (x >= 256 && y < 132) return 484 - 352 * slope(y, 56, 120);
  if (x >= 248 && y >= 132 && y < 156) return 132;
  if (x >= 256 && y < 252) return 132;
  if (x >= 236 && x < 300 && y >= 252 && y < 324) return 100 + 336 * slope(x, 284, 236);
  if (x >= 268 && y >= 312) {
    if (x < 320 && y < 360) return 100 + 240 * slope(y, 312, 360);
    return 148 + 192 * slope(x, 392, 336) + 136 * slope(x, 312, 268);
  }
  if (x < 152) return 484 + 36 * slope(y, 96, 200);
  return 484 - 48 * slope(y, 116, 164) * slope(y, 336, 300);
}

function ancient(x, y) {
  if (y >= 348) return -20 - 140 * slope(y, 348, 388);
  if (x >= 320) return 132 - 128 * slope(y, 224, 288);
  if (x >= 272 && y >= 240) return 32 + 100 * slope(x, 272, 316);
  if (x >= 212 && y < 240) return 24 + 136 * slope(y, 96, 160) - 104 * slope(y, 188, 232);
  if (x >= 168 && y >= 216) return 56 - 24 * slope(y, 240, 280) - 52 * slope(y, 292, 336);
  if (x >= 160 && y < 216) return 72 + 32 * slope(y, 144, 196);
  return 56 + 24 * slope(y, 136, 188) - 100 * slope(y, 240, 296);
}

function inferno(x, y) {
  if (x >= 408 && y >= 364) return 160 - 64 * slope(y, 364, 408);
  if (x >= 312 && x < 408 && y >= 400) return 256;
  if (x >= 316 && x < 340 && y >= 352) return 128 + 128 * slope(y, 352, 396);
  if (x < 228 && x >= 148 && y >= 348 && y < 396) return 192 - 136 * slope(y, 372, 396);
  if (x < 288 && y < 252) return 104 + 56 * slope(y, 244, 132);
  if (y < 248) return 128 + 32 * slope(y, 164, 220);
  return -64 + 144 * slope(x, 96, 220) + 80 * slope(x, 220, 392);
}

function cache(x, y) {
  if (x >= 224 && x < 268 && y >= 216 && y < 248) return 104 * slope(x, 268, 236);
  if (x >= 120 && x < 156 && y >= 320 && y < 368) return 120 * slope(y, 320, 348);
  if (x >= 160 && x < 208 && y >= 144 && y < 248) return 48 * slope(y, 240, 160);
  return 0;
}

const profiles = {
  Dust: dust,
  Mirage: mirage,
  Anubis: anubis,
  Overpass: overpass,
  Ancient: ancient,
  Inferno: inferno,
  Cache: cache,
};
export function surface(map, x, y, lower, under, fine = true) {
  if (map === "Nuke") return nuke(x, y, lower, fine);
  return profiles[map]?.(x, y, under) ?? 0;
}
