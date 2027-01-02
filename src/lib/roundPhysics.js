import { distance, mapLayout, route, clearLine, nearestLane } from "./navigation.js";
import { elevation, sameGround } from "./terrain.js";

// A report can change the next look direction, never bypass the view cone.
export function inView(pos, target, yaw, blindUntil, at) {
  if (at < blindUntil) return false;
  return yaw == null || Math.cos(Math.atan2(target.y - pos.y, target.x - pos.x) - yaw) > 0.18;
}

export function replaySees(round, track, pos, target, at) {
  const yaw = track.looks.findLast((a) => a.at < at)?.yaw;
  const flash = round.timeline.findLast(
    (e) => e.kind === "flash" && e.victimId === track.id && e.elapsed <= at,
  );
  return inView(pos, target, yaw, flash?.blindUntil, at);
}

// Project the teammate hull onto the eye-to-chest segment, including lifts.
export function obstruction(map, shooter, target, squad) {
  const a = shooter.pos,
    dx = target.x - a.x,
    dy = target.y - a.y;
  const length2 = dx * dx + dy * dy;
  if (!length2) return null;
  const radius = (16 * mapLayout(map).speed) / 250 / 500;
  let nearest = 1,
    blocker = null;
  for (const b of squad) {
    if (b === shooter || !b.p.alive) continue;
    const x = b.pos.x - a.x,
      y = b.pos.y - a.y;
    const t = (x * dx + y * dy) / length2;
    if (t <= 0 || t >= nearest || (x - t * dx) ** 2 + (y - t * dy) ** 2 > radius * radius) continue;
    const z = (1 - t) * (elevation(map, a) + 64) + t * (elevation(map, target) + 46) - elevation(map, b.pos);
    if (z < 0 || z > 72) continue;
    nearest = t;
    blocker = b;
  }
  return blocker;
}

export function clearBarrel(map, bot, target, squad, at, actions) {
  const mate = obstruction(map, bot, target, squad);
  if (!mate) {
    bot.waitingFor = null;
    return true;
  }
  if (bot.waitingFor !== mate.id) {
    bot.waitingFor = mate.id;
    bot.waitSince = at;
    actions.push({ kind: "holdFire", at, id: bot.id, to: mate.id });
  } else if (at - bot.waitSince >= 0.5 && !(at < bot.lift?.end) && !bot.pos.under) {
    const yaw = Math.atan2(target.y - bot.pos.y, target.x - bot.pos.x);
    for (const sign of [-1, 1]) {
      const goal = nearestLane(map, {
        ...bot.pos,
        x: bot.pos.x + sign * Math.sin(yaw) * 0.014,
        y: bot.pos.y - sign * Math.cos(yaw) * 0.014,
      });
      const d = distance(bot.pos, goal);
      if (
        d < 3 ||
        d > 10 ||
        !sameGround(map, bot.pos, goal) ||
        !clearLine(map, bot.pos, goal) ||
        !clearLine(map, goal, target) ||
        route(map, bot.pos, goal).length > d + 2 ||
        squad.some((b) => b !== bot && b.p.alive && distance(goal, b.pos) < 5)
      )
        continue;
      bot.stepOut = at;
      bot.strafe = { goal, until: at + 0.5 };
      bot.waitSince = at;
      break;
    }
  }
  return false;
}

// Smooth radial approximation in world units. A floor attenuates the blast.
export function explosionDamage(map, site, pos, armor) {
  const d = (distance(site, pos) * 250) / mapLayout(map).speed;
  const z = elevation(map, pos) + 36 - elevation(map, site);
  const blast = 500 * Math.exp(-(d * d + z * z) / (2 * 580 ** 2));
  return Math.round(blast * (armor ? 0.5 : 1) * (site.level === pos.level ? 1 : 0.45));
}
export function exitTime(map, b, site, detonation) {
  const escape = route(map, b.pos, b.start);
  const safe = escape.nodes.findIndex((p) => explosionDamage(map, site, p, b.p.roundLoadout.armor) < b.p.hp);
  const travel = (safe < 0 ? escape.length : escape.lengths[safe]) / (0.94 * b.speed);
  return detonation - Math.max(3, Math.min(15, travel + 1.5));
}

export function canPickUp(map, from, to, reach = 6) {
  return (
    distance(from, to) <= reach &&
    sameGround(map, from, to) &&
    clearLine(map, from, to) &&
    route(map, from, to).length <= reach + 2
  );
}

export function updateKits(map, cts, kits, at, site, remaining, actions, emit, defuser) {
  for (const b of cts) {
    if (!b.p.alive && b.p.roundLoadout.defuseKit && !b.kitDropped) {
      b.kitDropped = true;
      const pos = at < b.lift?.end && b.lift.from ? b.lift.from : b.pos;
      const kit = { pos, kitId: kits.length };
      actions.push({ kind: "kitDrop", id: b.id, at, ...kit });
      kits.push(kit);
    }
  }
  for (const b of cts) {
    if (!b.p.alive || b.p.roundLoadout.defuseKit || b === defuser) continue;
    const kit = kits.find((k) => !k.taken && canPickUp(map, b.pos, k.pos));
    if (!kit) continue;
    kit.taken = true;
    b.p.roundLoadout.defuseKit = true;
    actions.push({ kind: "kitPickup", at, id: b.id, kitId: kit.kitId });
    emit(at, "pickup", b.p.nickname + " · KIT", { kit: true, actorId: b.id, kitId: kit.kitId });
  }
  for (const b of cts) if (b.kitGoal?.taken || !remaining || defuser) b.kitGoal = null;
  if (!remaining || defuser || !kits.length || at % 0.5 !== 0) return;
  let best = remaining,
    runner,
    goal;
  for (const b of cts) {
    b.kitGoal = null;
    if (!b.p.alive || b.engaged) continue;
    const speed = 0.85 * b.speed;
    const direct = route(map, b.pos, site).length / speed + (b.p.roundLoadout.defuseKit ? 5 : 10);
    if (direct < best) {
      best = direct;
      runner = null;
    }
    if (b.p.roundLoadout.defuseKit) continue;
    for (const k of kits) {
      if (k.taken) continue;
      const total = (route(map, b.pos, k.pos).length + route(map, k.pos, site).length) / speed + 5.25;
      if (total < best) {
        best = total;
        runner = b;
        goal = k;
      }
    }
  }
  if (runner) runner.kitGoal = goal;
}

// Prefer the nearest short path that leads out of the burning area. Avoid
// switching floors or trying to escape through a wall beside the player.
export function fireExit(map, bot, area, flames) {
  const pos = bot.pos;
  const away = Math.atan2(pos.y - area.pos.y, pos.x - area.pos.x);
  let cost = Infinity,
    best;
  for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const yaw = away + (turn * Math.PI) / 4;
    const goal = nearestLane(map, {
      ...pos,
      x: area.pos.x + ((area.radius + 6) * Math.cos(yaw)) / 500,
      y: area.pos.y + ((area.radius + 6) * Math.sin(yaw)) / 500,
    });
    const d = distance(pos, goal);
    if (
      d >= cost ||
      d > 34 ||
      !sameGround(map, pos, goal) ||
      !clearLine(map, pos, goal) ||
      flames.some((f) => sameGround(map, f.pos, goal) && distance(f.pos, goal) <= f.radius)
    )
      continue;
    const road = route(map, pos, goal);
    if (
      road.length > d + 5 ||
      road.length >= cost ||
      distance(road.nodes[1] ?? goal, area.pos) < distance(pos, area.pos)
    )
      continue;
    cost = road.length;
    best = goal;
  }
  return best;
}
