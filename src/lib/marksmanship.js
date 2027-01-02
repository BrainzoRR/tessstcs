import { random } from "./simulationRandom.js";
import { clearLine, distance, mapLayout } from "./navigation.js";
import { geometry11, geometry12, legacyGeometry } from "./geometry.js";
import { obstacle, openPortal } from "./portals.js";
import { elevation } from "./terrain.js";

// Project the view ray onto the vertical plane through the target. Widths
// are half-widths in game units. Heights are relative to the moving feet.
export function bodyPart(x, z, duck = 0) {
  const h = z - duck;
  x = Math.abs(x);
  if (h >= 58 && h <= 72 && (x / 5.1) ** 2 + ((h - 65) / 7.6) ** 2 <= 1) return "head";
  if (h >= 29 && h < 58) {
    if (x <= 8.4) return "chest";
    if (x <= 12.6 && h > 33) return "arms";
  }
  if (z >= 2 && h < 29 && x <= 8.5 && x >= 0.6) return "legs";
  return null;
}
export function projectRay(map, from, to, lateral, z, gap = distance(from, to)) {
  const delta = (lateral * mapLayout(map).speed) / 250 / Math.max(0.01, gap);
  const point = { ...to, x: to.x - (to.y - from.y) * delta, y: to.y + (to.x - from.x) * delta };
  const height = z - Math.min(0, to.lift ?? 0) + elevation(map, to) - elevation(map, point);
  return { point, height };
}

// Sub-pixel faces measured across horizontal slices of the local visibility
// meshes. A bounded plane keeps the opening above and below each edge clear.
// X/Y are radar pixels, Z is absolute height. Return segment fraction or 1.
export function thinCover(map, from, to, startZ, endZ) {
  if (map !== "Nuke" && map !== "Cache") return 1;
  const rail = map === "Nuke";
  const bottom = rail ? -380 : 43, top = rail ? -375 : 51;
  if (Math.max(startZ, endZ) < bottom || Math.min(startZ, endZ) > top) return 1;
  const x = from.x * 500, dx = (to.x - from.x) * 500;
  const y = from.y * 500, dy = (to.y - from.y) * 500;
  const dz = endZ - startZ;
  // y = origin + slopeX * (x - baseX) + slopeZ * (z - baseZ)
  const slopeX = rail ? 0 : -0.487, slopeZ = rail ? -0.025 : 0.187;
  const origin = rail ? 179.45 : 375.002;
  const t = (origin + slopeX * (x - 169) + slopeZ * (startZ - (rail ? -379 : 47)) - y) /
    (dy - slopeX * dx - slopeZ * dz);
  if (!(t > 0 && t < 1)) return 1;
  const u = x + dx * t, z = startZ + dz * t;
  if (z < bottom || z > top) return 1;
  return (rail ? u >= 284 && u <= 293.4 : u >= 167.8 && u <= 169.15) ? t : 1;
}

// Clip misses on the same 3D segment as combat. Recompute target-relative
// Z after shortening, even when a sample crosses a stair or a bridge.
export function tracerEnd(map, from, to, shot) {
  if (from.level !== to.level) return from;
  const { point, height } = projectRay(map, from, to, shot?.ray?.x ?? 0, shot?.ray?.z ?? 64);
  const eye = elevation(map, from) + 64,
    dz = elevation(map, point) + height - eye;
  const stop = shot?.preference ? thinCover(map, from, point, eye, eye + dz) : 1;
  if (shot?.throughCover || (stop === 1 && clearLine(map, from, point, 64, height))) return point;
  let lo = 0,
    hi = stop,
    tip = from;
  for (let n = 0; n < 12; n++) {
    const t = (lo + hi) / 2;
    const p = { ...from, x: from.x + (point.x - from.x) * t, y: from.y + (point.y - from.y) * t };
    if (clearLine(map, from, p, 64, eye + dz * t - elevation(map, p))) {
      lo = t;
      tip = p;
    } else hi = t;
  }
  return tip;
}
export function resolveRay(map, from, to, lateral, z, g, allowCover = true, fine = false) {
  const gap = distance(from, to);
  if (gap < 0.01 || from.level !== to.level) return null;
  const part = bodyPart(lateral, z, Math.min(0, to.lift ?? 0));
  if (!part) return null;
  const { point, height } = projectRay(map, from, to, lateral, z, gap);
  if (fine && thinCover(map, from, point, elevation(map, from) + 64, elevation(map, point) + height) < 1)
    return null;
  if (clearLine(map, from, point, 64, height)) return part;
  const enhanced = !legacyGeometry && !geometry11 && !geometry12;
  if (
    !allowCover ||
    g.pen < 0.7 ||
    (g.capacity <= 20 && g.id !== "AWP" && !(enhanced && g.id === "DEAGLE")) ||
    !clearLine(map, from, to)
  )
    return null;
  const ray = { length: gap, max: g.id === "AWP" ? 8 : 4 * g.pen, used: 0, layered: true, thickness: 0 };
  if (!legacyGeometry) {
    const scale = mapLayout(map).speed / 250;
    ray.spatial = true;
    ray.length = Math.hypot(
      distance(from, point),
      scale * (height + elevation(map, point) - 64 - elevation(map, from)),
    );
  }
  if (enhanced) {
    // Budget in world units. The DDA charges only the part of each
    // material actually crossed, including the increased path at an angle.
    const scale = mapLayout(map).speed / 250;
    const energy =
      { AWP: 108, AK47: 58, M4: 52, AUG: 50, SG553: 60, DEAGLE: 37 }[g.id] ?? (isSmg(g) ? 21 : 46);
    ray.max = energy * scale * Math.exp(-ray.length / scale / 4700);
    ray.layers = 0;
    ray.energy = true;
    if(g.fine)ray.track=[];
  }
  if (!clearLine(map, from, point, 64, height, ray) || !ray.used) return null;
  g.throughCover = true;
  g.barrier = {
    material: ray.material,
    ...(ray.track && {surfaces:ray.track.map(s=>({...s,units:+s.units.toFixed(2)}))}),
    thickness: +ray.thickness.toFixed(2),
    ...(ray.spatial && { units: +((ray.thickness * 250) / mapLayout(map).speed).toFixed(1) }),
    ...(enhanced && { layers: ray.layers }),
    retained: enhanced
      ? Math.max(0.06, Math.pow(0.86, ray.layers) * (1 - ray.used / ray.max) ** 1.25)
      : Math.max(0.14, 0.79 - (0.65 * ray.used) / ray.max),
  };
  return part;
}
// Cadence alone cannot distinguish the M4, AUG and FAMAS from SMGs.
// Use the weapon actually drawn, including pistols and recovered guns.
const submachineGuns = new Set(["MAC10", "MP9", "UMP45", "MP5", "BIZON"]);
export const isSmg = (gun) => submachineGuns.has(gun.id);

const noise = () => (random() + random() + random() - 1.5) * 2;
// JSON has no signed zero. Preserve exact state across a save and resume.
const canonical = (n) => (n === 0 ? 0 : n);
const bound = (n, min, max) => Math.min(max, Math.max(min, n));

// Sample dispersion, not the outcome. Aiming high creates more headshots
// but also misses over the head and fails to hit tucked shoulders.
function atRestPenalty(bot, age, contact, pattern) {
  const residual = Math.max(0, 1 - age / (0.22 + 0.12 * (1 - bot.traits.movement)));
  const settling = residual * (contact.speed ?? 0) * (bot.gun.id === "AWP" ? 2.4 : 0.85);
  return (
    settling +
    Math.min(1, contact.turn ?? 0) * Math.max(0, 1 - age / 0.48) * 0.55 +
    (pattern.transfer ? 0.15 : 0) +
    0.17 * (1 - bot.habits.composure)
  );
}
export function fireRay(map, bot, target, burst, gap, skill, when, moving, pattern) {
  const g = bot.gun,
    s = bot.style;
  g.throughCover = false;
  const sniper = g.id === "AWP",
    smg = isSmg(g);
  const contact = burst.sight[bot.ct ? 1 : 0];
  const age = Math.max(0, when - burst.from);
  const depth = (gap * 250) / mapLayout(map).speed;
  const lag = Math.max(0, 1 - age / (bot.habits?.settle ?? 0.42));
  const drift = contact.cross * lag * (1.15 - s.precision);
  const residual = contact.error * lag * (1.18 - s.precision);
  const skillScale = bound(1.52 - s.precision * 0.67 - skill * 0.21, 0.48, 1.56);
  const spread =
    (sniper ? 2.3 + depth * 0.003 : 3.3 + depth * (smg ? 0.014 : g.capacity < 21 ? 0.011 : 0.0087)) *
    skillScale *
    (bot.habits ? 1 + atRestPenalty(bot, age, contact, pattern) : 1) *
    (moving ? (sniper ? 6.2 : smg ? 1.32 : 1.88) : 1) *
    (when < bot.blindUntil ? 11 : 1) *
    (when < bot.panic ? 1.33 : 1) *
    (bot.pos.lift < 0 ? 0.85 : 1) *
    (pattern.transfer ? 1.32 : 1) * (pattern.spread??1);
  const duck = Math.min(0, target.pos.lift ?? 0);
  const kick = depth * 0.012;
  g.plannedCover = Boolean(contact.drill && g.chain < 2);
  const x = (contact.aim?.[0] ?? 0) + noise() * spread + drift + residual + pattern.recoil[0] * kick;
  const z =
    (g.plannedCover
      ? 43
      : contact.aim && (contact.aim[1] !== 46 || !contact.high)
        ? contact.aim[1]
        : contact.high
          ? 64
          : 46) +
    duck +
    noise() * spread * 1.03 +
    pattern.recoil[1] * kick;
  g.ray = { x: canonical(+x.toFixed(2)), z: canonical(+z.toFixed(2)) };
  if (bot.physical) {
    const pane = obstacle(map, bot.pos, target.pos, true);
    if (pane?.[1] === "glass") openPortal(pane, bot.id, when, bot.reports, "shot");
  }
  return resolveRay(map, bot.pos, target.pos, g.ray.x, g.ray.z, g, true, bot.live);
}

// Project the target silhouette onto the actual firing plane. A visible
// head over a stack is not permission to hit a hidden torso.
export function exposedParts(map, from, to) {
  const d = distance(from, to);
  if (d < 0.01 || from.level !== to.level) return [];
  const visible = [];
  for (const [x, z] of [
    [0, 65],
    [0, 46],
    [-10, 47],
    [10, 47],
    [4, 20],
  ]) {
    if (resolveRay(map, from, to, x, z + Math.min(0, to.lift ?? 0), null, false)) visible.push([x, z]);
  }
  return visible;
}
export function acquireSight(bot, target, at, map) {
  const yaw = Math.atan2(target.pos.y - bot.pos.y, target.pos.x - bot.pos.x);
  const miss = Math.atan2(Math.sin((bot.facing?.yaw ?? yaw) - yaw), Math.cos((bot.facing?.yaw ?? yaw) - yaw));
  const m = target.motor;
  // Lateral velocity from the just completed stride, never a future path.
  const cross = m.at === at ? ((Math.cos(yaw) * m.vy - Math.sin(yaw) * m.vx) * 250) / target.speed : 0;
  const exposed = bot.physical && map && exposedParts(map, bot.pos, target.pos);
  const aim =
    exposed?.length && exposed.length < 5 ? (exposed.find(([x, z]) => !x && z === 46) ?? exposed[0]) : null;
  let drill = false;
  if (bot.habits && exposed?.length && exposed.length <= 2 && !exposed.some(([, h]) => h === 46)) {
    const test = { ...bot.gun, throughCover: false };
    if (
      resolveRay(map, bot.pos, target.pos, 0, 43, test) &&
      test.throughCover &&
      test.barrier.retained > 0.32
    )
      drill = bot.gun.id === "AWP" || (bot.p.gameSense >= 78 && random() < 0.55);
  }
  return {
    ...(bot.habits && {
      drill,
      turn: Math.abs(miss),
      speed: Math.min(1, Math.hypot(bot.motor.vx, bot.motor.vy) / bot.speed),
    }),
    ...(aim && { aim, visible: exposed.length }),
    high: bot.gun.id !== "AWP" && random() < 0.17 + bot.style.precision * 0.34,
    cross: canonical(cross * 0.12),
    error: canonical(bound(miss, -1, 1) * 18),
  };
}

// Continue the very same AWP ray behind a victim, including change of floor height.
export function followThrough(map, from, first, behind, ray) {
  const d = distance(from, first),
    range = distance(from, behind);
  if (!ray || d < 1 || range <= d) return null;
  const k = range / d,
    units = 250 / mapLayout(map).speed;
  const dx = ((first.x - from.x) * 500) / d,
    dy = ((first.y - from.y) * 500) / d;
  const x = ray.x * k - ((behind.y - from.y) * dx - (behind.x - from.x) * dy) * 500 * units;
  const eye = elevation(map, from) + 64;
  const z =
    eye +
    (elevation(map, first) + ray.z - Math.min(0, first.lift ?? 0) - eye) * k -
    elevation(map, behind) +
    Math.min(0, behind.lift ?? 0);
  return resolveRay(map, from, behind, x, z, null, false);
}

// A speculative shot is sampled once, before looking for anybody in smoke.
export function blindRay(bot) {
  const width = 15 * (1.55 - bot.style.precision);
  return { x: noise() * width, z: 44 + noise() * width };
}
export function checkBlindRay(map, from, aim, to, ray) {
  const d = distance(from, aim);
  if (d < 1 || aim.level !== to.level) return null;
  const dx = ((aim.x - from.x) * 500) / d,
    dy = ((aim.y - from.y) * 500) / d;
  const lateral = (((to.y - aim.y) * dx - (to.x - aim.x) * dy) * 500 * 250) / mapLayout(map).speed;
  const z = ray.z + elevation(map, aim) - elevation(map, to) + Math.min(0, to.lift ?? 0);
  return resolveRay(map, from, to, ray.x - lateral, z, null, false);
}
