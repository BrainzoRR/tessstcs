import { remember } from "./threats.js";
import { random } from "./simulationRandom.js";
import { distance, location, mapLayout, nearestLane, point, route, clearLine } from "./navigation.js";
import { sighting } from "./calling.js";
import { elevation } from "./terrain.js";

// Each player knows only their own observations and delivered radio calls.
// Store an immutable last-known point, never a reference to a moving actor.
export function inform(observer, squad, report, at) {
  const fact = { ...report, at, pos: { ...report.pos } };
  remember(observer, fact);
  observer.memory.set(report.key, fact);
  if (observer.reports && fact.kind === "visual")
    observer.reports.push({ kind: "intel", id: observer.id, at, target: fact.key, pos: fact.pos, seen: at });
  const leader = observer.pro && squad.some((m) => m.p.alive && m.p.isCaptain);
  let shared = fact;
  if (observer.pro && report.kind === "visual") {
    const precision = (observer.p.gameSense + observer.p.utility) / 200;
    const cell = (leader ? 6 : 11) + Math.round((1 - precision) * 18);
    const round = (n) => Math.min(0.998, Math.max(0.002, (Math.round((n * 500) / cell) * cell) / 500));
    shared = {
      ...fact,
      pos: { ...fact.pos, x: round(fact.pos.x), y: round(fact.pos.y) },
      velocity: leader && precision > 0.78 ? fact.velocity : undefined,
    };
  }
  // A report takes time to say. Death can interrupt speech but cannot
  // retract a call that has already gone out over the radio.
  let token;
  if (observer.live && report.kind === "visual") {
    const seen = [...observer.memory.values()].filter(
      (f) => f.kind === "visual" && f.lane === report.lane && at - f.at <= 1.5,
    ).length;
    const error = seen > 1 && random() < observer.style.error * 1.6 ? (random() < 0.65 ? -1 : 1) : 0;
    shared = { ...shared, estimate: Math.min(5, seen + error) };
    token = { due: at + (observer.engaged || observer.p.gameSense < 75 ? 0.5 : 0.25), fact };
    (observer.speaking ??= []).push(token);
    if (error)
      observer.reports.push({
        kind: "countError",
        at,
        id: observer.id,
        lane: report.lane,
        count: shared.estimate,
      });
  }
  for (const mate of squad) {
    if (mate === observer || !mate.p.alive) continue;
    const delay = 0.35 + (200 - observer.p.gameSense - mate.p.gameSense) / 95;
    const extra = observer.pro
      ? (leader ? 0 : 0.38) + (observer.engaged ? 0.18 : 0) + Math.min(0.48, mate.radio.length * 0.075)
      : 0;
    const late = mate.motor && random() < mate.style.error ? 0.65 : 0;
    const due = Math.max(
      token?.due ?? 0,
      at + late + extra + delay * (1 - (observer.bonds?.[mate.id] ?? 0) * 0.25),
    );
    // Faster callers may overtake older radio messages.
    const index = mate.radio.findIndex((message) => message.due > due);
    let message = shared;
    if (mate.physical && late && report.kind === "visual") {
      const yaw = random() * 2 * Math.PI;
      const bound = (v) => Math.min(0.998, Math.max(0.002, v));
      message = {
        ...shared,
        velocity: undefined,
        pos: {
          ...shared.pos,
          x: bound(shared.pos.x + 0.027 * Math.cos(yaw)),
          y: bound(shared.pos.y + 0.027 * Math.sin(yaw)),
        },
      };
    }
    mate.radio.splice(index < 0 ? mate.radio.length : index, 0, {
      fact: message,
      due,
      ...(token && { token }),
    });
  }
}

export function transmit(map, observer, at) {
  if (!observer.speaking?.length) return;
  observer.speaking = observer.speaking.filter((token) => {
    if (!observer.p.alive) {
      token.cancelled = true;
      observer.reports.push({ kind: "cutCall", id: observer.id, at, lane: token.fact.lane });
      return false;
    }
    if (at < token.due) return true;
    const f = token.fact;
    sighting(map, observer, f.lane, { id: f.key, pos: f.pos, gun: { id: f.weapon } }, f.at);
    return false;
  });
}
export function recall(bot, at) {
  while (bot.radio.length && bot.radio[0].due <= at) {
    const { fact, token } = bot.radio.shift();
    if (token?.cancelled) continue;
    const old = bot.memory.get(fact.key);
    if ((bot.cleared?.get(fact.key) ?? -1) < fact.at && (!old || old.at < fact.at)) {
      remember(bot, fact);
      bot.memory.set(fact.key, fact);
      if (bot.reports && fact.kind === "visual")
        bot.reports.push({ kind: "intel", id: bot.id, at, target: fact.key, pos: fact.pos, seen: fact.at });
    }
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
  // In v7 audio is generated by actual movement and weapon events, outside
  // the combat loop. Never identify an unseen actor by its pairing index.
  if (!visual && bot.notes) return;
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
  if (visual && !bot.live) sighting(map, bot, lane, enemy, at);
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
      ...(bot.live && visual && { weapon: enemy.gun.id }),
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
  const estimates = bot.live ? new Map() : null;
  for (const f of bot.memory.values()) {
    if (bot.distrust === f.lane && f.kind !== "visual") continue;
    const weight =
      bot.style && f.cue === "plant"
        ? 3.45 - bot.style.nerve
        : f.bomb
          ? 5
          : f.kind === "visual"
            ? 1.65
            : f.kind === "grenade"
              ? 1.15
              : 0.7;
    if (estimates && f.estimate && at - f.at <= 2) estimates.set(f.lane, f.estimate);
    pressure[f.lane] +=
      (f.kind === "sound" && bot.p.gameSense > 80 ? 0.7 : 1) * weight * Math.max(0.35, 1 - (at - f.at) / 13);
  }
  if (estimates)
    for (const [lane, count] of estimates) pressure[lane] = 0.62 * pressure[lane] + 0.38 * count * 1.65;
  // The second defender can shade over early. An anchor requires confirmation.
  const limit =
    (bot.reserveLane && !Array.from(bot.memory.values()).some((f) => f.bomb) ? 0.65 : 0) +
    (bot.lane === "Mid" ? 1 : bot.rank ? 1.9 : 3.2) +
    (80 - bot.p.gameSense) / 100;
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
    if (b.kitGoal && !b.kitGoal.taken) {
      const via = route(map, b.pos, b.kitGoal.pos).length + route(map, b.kitGoal.pos, site).length;
      if (via / (0.85 * b.speed) + 5.25 < seconds) return true;
    }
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
