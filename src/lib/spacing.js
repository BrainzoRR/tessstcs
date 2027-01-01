import { distance, clearLine, nearestLane, route } from "./navigation.js";
import { elevation, sameGround } from "./terrain.js";

// Swept axis-aligned player hull. The scale is map-specific. Existing
// overlaps at spawn can separate, and positions on a different deck pass.
export function bumps(map, from, to, other, width) {
  if (to.level !== other.level || distance(to, other) > width * 1.42 + distance(from, to)) return false;
  const z = elevation(map, other);
  if (Math.abs(elevation(map, to) - z) >= 72) return false;
  if (!clearLine(map, to, other)) return false;
  if (from.level !== to.level) return distance(to, other) < width * 1.42;
  let enter = 0,
    exit = 1;
  for (const axis of ["x", "y"]) {
    const origin = (from[axis] - other[axis]) * 500,
      v = (to[axis] - from[axis]) * 500;
    if (Math.abs(v) < 1e-8) {
      if (Math.abs(origin) >= width) return false;
      continue;
    }
    const a = (-width - origin) / v,
      b = (width - origin) / v;
    enter = Math.max(enter, Math.min(a, b));
    exit = Math.min(exit, Math.max(a, b));
  }
  if (exit <= enter) return false;
  if (enter === 0 && (to.x - from.x) * (from.x - other.x) + (to.y - from.y) * (from.y - other.y) >= 0)
    return false;
  return true;
}

// Short steps should not route back through the occupied cell centre.
// Validate the whole segment against open navigation cells before ordering it.
export function sidePath(start, end) {
  const length = distance(start, end);
  return { direct: true, nodes: [start, end], lengths: [0, length], length };
}
function openSegment(map, a, b) {
  if (!sameGround(map, a, b) || !clearLine(map, a, b) || route(map, a, b).length > 17) return false;
  if (!!a.under !== !!b.under) return false;
  // Check every crossed grid interval, including near-diagonal slivers.
  const boundaries = [0, 1];
  for (const axis of ["x", "y"]) {
    const u = a[axis] * 125,
      v = b[axis] * 125;
    for (let i = Math.floor(Math.min(u, v)) + 1; i < Math.max(u, v); i++) boundaries.push((i - u) / (v - u));
  }
  boundaries.sort((x, y) => x - y);
  const open = (t) => {
    const p = { ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const c = nearestLane(map, p);
    return (
      sameGround(map, a, c) &&
      Math.floor(c.x * 125) === Math.floor(p.x * 125) &&
      Math.floor(c.y * 125) === Math.floor(p.y * 125)
    );
  };
  for (let i = 1; i < boundaries.length; i++) {
    if (!open(boundaries[i]) || !open((boundaries[i] + boundaries[i - 1]) / 2)) return false;
  }
  return true;
}
function makeSpace(map, b, other, allies, at, width, yaw) {
  if (b.engaged || at < b.passAfter || at < b.makeRoom?.until || at < b.freeze || at < b.lift?.end)
    return false;
  b.passAfter = at + 1.5;
  for (const dir of [1, -1, 1.35, -1.35, 0.67, -0.67, 2]) {
    const angle = yaw + (dir * Math.PI) / 2;
    const goal = nearestLane(map, {
      ...b.pos,
      x: b.pos.x + Math.cos(angle) * 0.018,
      y: b.pos.y + Math.sin(angle) * 0.018,
    });
    if (
      distance(b.pos, goal) < 5 ||
      distance(goal, other.pos) < width * 1.6 ||
      !openSegment(map, b.pos, goal)
    )
      continue;
    if (allies.some((m) => m !== b && m.p.alive && bumps(map, b.pos, goal, m.pos, width))) continue;
    b.makeRoom = { goal, origin: b.pos, until: at + 1.5, by: other.id };
    if (b.stage === "clearLanding") b.stage = "";
    return true;
  }
  return false;
}

export function queueStep(map, b, pos, allies, at) {
  const width = (b.speed * 32) / 250;
  const other = allies.find(
    (m) =>
      m !== b &&
      m.p.alive &&
      m.baseFor?.id !== b.id &&
      b.baseFor?.id !== m.id &&
      bumps(map, b.pos, pos, m.pos, width),
  );
  if (!other) {
    b.queued = null;
    return false;
  }
  if (b.queued?.id !== other.id) b.queued = { id: other.id, start: at };
  if (at - b.queued.start < 0.5 || at < b.makeRoom?.until || at < other.makeRoom?.until) return true;
  const urgent = ["site", "recover", "retake", "deny"].includes(b.stage);
  if (!urgent && b.path.length - b.offset < width * 1.6) return true;
  const yaw = Math.atan2(pos.y - b.pos.y, pos.x - b.pos.x);
  if (
    (urgent || other.queued?.id === b.id) &&
    !["site", "recover", "deny"].includes(other.stage) &&
    makeSpace(map, other, b, allies, at, width, yaw + Math.PI)
  )
    return true;
  makeSpace(map, b, other, allies, at, width, yaw);
  return true;
}
