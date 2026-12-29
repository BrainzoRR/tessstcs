import { distance, location, mapLayout, nearestLane, point, route, clearLine } from "./navigation.js";
import { elevation } from "./terrain.js";

// Each player knows only their own observations and delivered radio calls.
// Store an immutable last-known point, never a reference to a moving actor.
export function inform(observer, squad, report, at) {
  const fact = { ...report, at, pos: { ...report.pos } };
  observer.memory.set(report.key, fact);
  for (const mate of squad) {
    if (mate === observer || !mate.p.alive) continue;
    const delay = 0.35 + (200 - observer.p.gameSense - mate.p.gameSense) / 95;
    const due = at + delay * (1 - (observer.bonds?.[mate.id] ?? 0) * 0.25);
    // Faster callers may overtake older radio messages.
    const index = mate.radio.findIndex((message) => message.due > due);
    mate.radio.splice(index < 0 ? mate.radio.length : index, 0, { fact, due });
  }
}

export function recall(bot, at) {
  while (bot.radio.length && bot.radio[0].due <= at) {
    const { fact } = bot.radio.shift();
    const old = bot.memory.get(fact.key);
    if ((bot.cleared?.get(fact.key) ?? -1) < fact.at && (!old || old.at < fact.at))
      bot.memory.set(fact.key, fact);
  }
  for (const [key, fact] of bot.memory) {
    const ttl = fact.bomb ? 14 : fact.kind === "visual" ? 7 : 4;
    if (at - fact.at >= ttl) bot.memory.delete(key);
  }
}

export function sector(map, pos) {
  if (map === "Nuke" && pos.level === "lower") return "B";
  const layout = mapLayout(map);
  let nearest = "Mid",
    gap = Infinity;
  for (const lane of ["Mid", "A", "B"]) {
    for (const p of layout[lane]) {
      const d = distance(point(p), pos);
      if (d < gap) {
        gap = d;
        nearest = lane;
      }
    }
  }
  return nearest;
}

export function observe(map, bot, enemy, side, at, visual, bomb) {
  if (visual && at < bot.blindUntil) return;
  const prior = bot.memory.get(enemy.id);
  if (prior && at - prior.at < 1 && (prior.kind === "visual" || !visual)) return;
  if (!visual) {
    if (
      !enemy.leg ||
      enemy.leg.pace < enemy.speed * 0.6 ||
      enemy.pos.level !== bot.pos.level ||
      distance(bot.pos, enemy.pos) > 54 ||
      Math.abs(elevation(map, bot.pos) - elevation(map, enemy.pos)) > 115
    )
      return;
    if (prior?.kind === "visual" && at - prior.at < 3) return;
  }
  const lane = sector(map, enemy.pos);
  const age = at - prior?.at;
  let velocity;
  if (
    visual &&
    prior?.kind === "visual" &&
    age >= 0.75 &&
    age <= 2 &&
    prior.pos.level === enemy.pos.level &&
    distance(enemy.pos, prior.pos) <= age * mapLayout(map).speed
  ) {
    velocity = { x: (enemy.pos.x - prior.pos.x) / age, y: (enemy.pos.y - prior.pos.y) / age };
  }
  // Footsteps locate a lane only. No bomb or opponent coordinates through cover.
  inform(
    bot,
    side,
    {
      key: enemy.id,
      lane,
      kind: visual ? "visual" : "sound",
      velocity,
      pos: visual ? enemy.pos : point(mapLayout(map)[lane][bot.ct ? 0 : 1]),
      bomb: visual && bomb,
    },
    at,
  );
}

export function rotateTo(bot, at) {
  const pressure = { A: 0, B: 0, Mid: 0 };
  for (const f of bot.memory.values()) {
    const weight = f.bomb ? 5 : f.kind === "visual" ? 1.65 : f.kind === "grenade" ? 1.15 : 0.7;
    pressure[f.lane] +=
      (f.kind === "sound" && bot.p.gameSense > 80 ? 0.7 : 1) * weight * Math.max(0.35, 1 - (at - f.at) / 13);
  }
  // The second defender can shade over early. An anchor requires confirmation.
  const limit = (bot.lane === "Mid" ? 1 : bot.rank ? 1.9 : 3.2) + (80 - bot.p.gameSense) / 100;
  const lane = pressure.A >= pressure.B ? "A" : "B";
  if (pressure[lane] >= limit && pressure[lane] > pressure[bot.lane] + 0.55) {
    bot.rotation = { lane, until: at + (bot.rank ? 7 : 5) };
  }
  if (bot.rotation && (at > bot.rotation.until || pressure[bot.lane] > pressure[bot.rotation.lane] + 1)) {
    bot.rotation = null;
  }
  return bot.rotation?.lane;
}

export function rotationPoint(map, bot, lane) {
  const site = location(map, "site", lane, "plant");
  const [x, y] = mapLayout(map)[lane][1];
  if (bot.lane === "Mid" || map === "Nuke") return site;
  return nearestLane(map, point([x + bot.rank * 10, y + 6]));
}

// Arrival advantage is evaluated once per contact. A stationary player
// covering this angle reacts before a runner looking in the opposite direction.
export function readiness(map, bot, enemy, at) {
  const facing = bot.facing;
  const dx = enemy.pos.x - bot.pos.x,
    dy = enemy.pos.y - bot.pos.y;
  const aim = facing ? Math.cos(facing.yaw - Math.atan2(dy, dx)) : 0;
  const known = bot.memory.get(enemy.id);
  const recent = known && at - known.at < 4;
  const running = bot.leg && bot.leg.pace > bot.speed * 0.6;
  const height = Math.max(-1, Math.min(1, (elevation(map, bot.pos) - elevation(map, enemy.pos)) / 132));
  return (
    0.17 * aim +
    (at < bot.suppressedUntil ? -0.16 : 0) +
    (recent ? 0.1 : 0) +
    (running ? -0.12 : 0.05) +
    height * 0.08 +
    (bot.p.gameSense - 75) * 0.003
  );
}

export function face(bot, goal, at) {
  const dx = goal.x - bot.pos.x,
    dy = goal.y - bot.pos.y;
  if (Math.abs(dx) + Math.abs(dy) < 0.00001) return;
  const yaw = Math.atan2(dy, dx);
  if (bot.facing && Math.cos(yaw - bot.facing.yaw) > 0.94) return;
  bot.facing = { at, yaw };
  bot.looks.push(bot.facing);
}

export function canRetake(map, defenders, site, seconds) {
  return defenders.some((b) => {
    const travel = route(map, b.pos, site).length / (0.85 * b.speed);
    return travel + (b.p.roundLoadout.defuseKit ? 5 : 10) < seconds;
  });
}

// Predict the next reachable bend, never the current coordinates of a hidden player.
// A single observation carries no velocity. A second one can indicate direction.
export function anticipate(map, bot, fact, at) {
  const age = at - fact.at;
  if (!fact.velocity || age <= 0 || age > 3 || bot.p.gameSense < 64) return fact.pos;
  const dt = (Math.min(0.85, age) * bot.p.gameSense) / 100;
  const p = { ...fact.pos, x: fact.pos.x + fact.velocity.x * dt, y: fact.pos.y + fact.velocity.y * dt };
  return clearLine(map, fact.pos, p) ? p : fact.pos;
}
export function readStack(bot, lane, at) {
  const ids = new Set();
  let other = 0;
  for (const f of bot.memory.values()) {
    if (f.kind !== "visual" || at - f.at > 4.5) continue;
    if (f.lane === lane) ids.add(f.key);
    else if (f.lane !== "Mid") other++;
  }
  return ids.size >= 3 && other === 0;
}
