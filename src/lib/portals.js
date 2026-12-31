// Axis, coordinate, low and high along the aperture. The vent cover sits
// on a floor transition. Glass transmits sight, but movement shatters it.
export const portals = {
  Nuke: [
    ["squeaky", "door", "x", 258, 288, 296],
    ["vents", "grate", "floor", 274, 302, 0],
    ["control", "glass", "y", 222, 268, 292, "lower"],
  ],
  Cache: [
    ["squeaky", "door", "x", 222, 128, 148],
    ["midVent", "grate", "y", 246, 176, 204],
  ],
  Overpass: [["connector", "door", "x", 294, 252, 268]],
};
export let world = null;
export function withPortals(map, run) {
  const old = world;
  world = { map, revision: 0, closed: new Set(portals[map] ?? []) };
  try {
    return run();
  } finally {
    world = old;
  }
}
export function centerOf([, , axis, v, lo, hi, level = "upper"]) {
  const mid = (lo + hi) / 2;
  return {
    x: (axis === "y" ? mid : v) / 500,
    y: (axis === "x" ? mid : axis === "floor" ? lo : v) / 500,
    level,
  };
}
function crosses(p, a, b) {
  const [, , axis, v, lo, hi, level = "upper"] = p;
  if (axis === "floor") {
    const upper = a.level === "upper" ? a : b;
    return a.level !== b.level && Math.hypot(upper.x * 500 - v, upper.y * 500 - lo) < 8;
  }
  if (a.level !== level || b.level !== level) return false;
  const delta = b[axis] - a[axis];
  if (!delta) return false;
  const t = (v / 500 - a[axis]) / delta;
  if (t < 0 || t > 1) return false;
  const other = axis === "x" ? "y" : "x";
  const q = (a[other] + (b[other] - a[other]) * t) * 500;
  return q >= lo && q <= hi;
}
export function obstacle(map, a, b, moving = false) {
  if (world?.map !== map) return;
  for (const p of world.closed) if ((moving || p[1] !== "glass") && crosses(p, a, b)) return p;
}
export function openPortal(p, id, at, actions, cause) {
  if (!world?.closed.delete(p)) return false;
  world.revision++;
  actions.push({ id, at, kind: "portal", key: p[0], surface: p[1], aim: centerOf(p), cause });
  return true;
}
export function blastPortals(map, pos, id, at, actions, trace) {
  if (world?.map !== map) return;
  for (const p of world.closed) {
    const q = centerOf(p);
    if (pos.level !== q.level || Math.hypot(pos.x - q.x, pos.y - q.y) * 500 > 18) continue;
    // Stop just short of the panel so it can't shield itself.
    const approach = { ...q, x: q.x + (pos.x - q.x) * 0.01, y: q.y + (pos.y - q.y) * 0.01 };
    if (trace(map, pos, approach, 16, 36)) openPortal(p, id, at, actions, "he");
  }
}
export function replayPortals(map, actions, at, run) {
  if (!portals[map]) return run();
  return withPortals(map, () => {
    for (const a of actions ?? [])
      if (a.kind === "portal" && a.at + (a.cause === "use" || a.cause === "break" ? 0.25 : 0) <= at)
        for (const p of world.closed) if (p[0] === a.key) world.closed.delete(p);
    return run();
  });
}
