import { splitAngles, beliefRisk } from "./tactical.js";
import { riskAt } from "./threats.js";
import { random } from "./simulationRandom.js";
import { distance, point, clearLine, walk, route, nearestLane } from "./navigation.js";
import { elevation, sameGround } from "./terrain.js";
import { face, inform, sector } from "./intel.js";
import { canSee } from "./movement.js";

// Positions are on a 500px overview. Convert distance to approximate seconds
// of running so that the same cue has a similar range on different maps.
const radius = { breach: 3.2, tracer: 4.3, pickup: 1.55, step: 2.7, reload: 1.65, land: 3.35, plant: 3.5 };
const priority = { breach: 3, tracer: 3, pickup: 2, step: 1, land: 2, reload: 3, plant: 4 };

export function movementNoise(map, bot, before, at) {
  const fall = elevation(map, before) - elevation(map, bot.pos);
  if (fall > 60 && before.level === bot.pos.level && map !== "Nuke") return "land";
  if (
    at < bot.nextStepSound ||
    (bot.motor ? Math.hypot(bot.motor.vx, bot.motor.vy) : bot.pace) < bot.speed * 0.6 ||
    distance(before, bot.pos) < bot.speed * (bot.fine ? bot.dt*.48 : 0.12)
  )
    return;
  bot.nextStepSound = at + 0.5;
  return "step";
}

export function hear(map, source, cue, squad, at, actions) {
  const reach = source.speed * radius[cue];
  let lane;
  for (const listener of squad) {
    if (!listener.p.alive) continue;
    const d = distance(listener.pos, source.pos);
    if (d > reach) continue;
    const dz = elevation(map, source.pos) - elevation(map, listener.pos);
    const separated = source.pos.level !== listener.pos.level || Math.abs(dz) > 85;
    const range = reach * (separated ? 0.56 : clearLine(map, listener.pos, source.pos) ? 1 : 0.76);
    if (d + Math.abs(dz) * 0.038 > range) continue;
    lane ??= sector(map, source.pos);
    // One anonymous report per sector. Five footsteps cannot turn into five
    // identified opponents, and a sound never displaces a visual contact.
    if (listener.ct && listener.notes && lane !== "Mid" && at < 55) listener.notes.noise ??= lane;
    const key = "noise/" + lane;
    const old = listener.memory.get(key);
    if (old && at - old.at < 1.25 && priority[old.cue] >= priority[cue]) continue;
    const band = !separated ? "level" : dz > 0 ? "above" : "below";
    const misread = listener.motor && random() < listener.style.error * (separated ? 1 : 0.45);
    const cell = misread
      ? 68
      : separated
        ? 48
        : listener.physical && (cue === "plant" || cue === "tracer")
          ? cue === "plant"
            ? 8
            : 12
          : 32;
    const center = (n) => Math.min(498, (Math.floor((n * 500) / cell) + 0.5) * cell);
    const pos = point([center(source.pos.x), center(source.pos.y)], source.pos.level);
    inform(
      listener,
      squad,
      { key, kind: "sound", cue, lane, pos, band, bomb: false, listener: listener.id },
      at,
    );
    if (!old || old.cue !== cue || at - old.at > 2) {
      actions.push({ kind: "heard", id: listener.id, at, lane, cue, band, ...(listener.style && { pos }) });
    }
  }
}

export function attention(bot, at) {
  let best,
    score = 0;
  for (const f of bot.memory.values()) {
    const age = at - f.at;
    if (age >= 2.5) continue;
    const value =
      (f.kind === "visual" ? 7 : f.cue === "reload" ? 4 : f.kind === "grenade" ? 2 : 3) -
      age -
      (f.listener && f.listener !== bot.id ? 0.8 : 0);
    if (value > score) {
      score = value;
      best = f;
    }
  }
  return best;
}

// Sample the opening from the player's next few strides. A new lateral
// sightline is a reason to clear that side; a solid wall is not.
export function scanAngles(map, bot, clouds) {
  const { path, offset, pos } = bot;
  const near = walk(path, offset + 9),
    far = walk(path, offset + 28);
  if (!sameGround(map, pos, near) || distance(pos, near) < 3) return [];
  const forward = Math.atan2(near.y - pos.y, near.x - pos.x);
  const choices = [];
  if (
    distance(pos, far) > 12 &&
    Math.cos(Math.atan2(far.y - pos.y, far.x - pos.x) - forward) < 0.92 &&
    canSee(map, near, far, clouds)
  )
    choices.push(far);
  for (const side of [-1, 1]) {
    const yaw = forward + side * 1.12;
    const tip = { ...near, x: near.x + 0.044 * Math.cos(yaw), y: near.y + 0.044 * Math.sin(yaw) };
    if (!canSee(map, near, tip, clouds) || canSee(map, pos, tip, clouds)) continue;
    if (!choices.some((p) => distance(p, tip) < 12)) choices.push(tip);
  }
  return choices;
}

export function checkAngles(map, bot, at, clouds, actions) {
  if (!bot.leg || bot.p.gameSense < 50 || bot.pos.under || at < bot.blindUntil) return false;
  if (bot.scan?.path !== bot.path) bot.scan = null;
  if (!bot.scan || at >= bot.scan.next) {
    const angles = scanAngles(map, bot, clouds);
    if (bot.physical && angles.length > 1) angles.sort((a, b) => riskAt(bot, b, at) - riskAt(bot, a, at));
    if (bot.habits) {
      if (bot.beliefs?.length) angles.sort((a, b) => beliefRisk(bot, b, at) - beliefRisk(bot, a, at));
      splitAngles(map, bot, angles, at);
    }
    if (bot.style && angles.length && random() < bot.style.error) {
      angles.shift();
      bot.missedUntil = at + 0.75;
      actions.push({ at, kind: "missedAngle", id: bot.id });
    }
    const delay = bot.p.gameSense >= 80 ? 0.5 : 0.75;
    if (bot.p.gameSense < 68) angles.splice(1);
    bot.scan = {
      path: bot.path,
      angles,
      start: at,
      delay,
      next: at + Math.max(delay, angles.length * delay),
    };
  }
  const scan = bot.scan,
    index = Math.floor((at - scan.start) / scan.delay);
  const aim = scan.angles[index];
  if (!aim || distance(bot.pos, aim) < 4) return false;
  if (bot.pro && at === scan.start && at >= (bot.nextClear ?? 0)) {
    bot.nextClear = at + 2;
    const danger = riskAt(bot, aim, at);
    const wide = bot.sniper || (bot.traits.aggression > 0 && !bot.quiet && danger < 0.35);
    if (
      bot.physical &&
      !bot.urgent &&
      !bot.lift?.top &&
      !(at < bot.lift?.end) &&
      !bot.baseFor &&
      !wide &&
      bot.gun.id !== "AWP" &&
      (danger > 0.28 || (bot.style.patience > 0.68 && random() < 0.18))
    ) {
      bot.lift = { id: bot.id, kind: "duckPeek", at: at + 0.25, end: at + 1, height: -16, aim };
      actions.push(bot.lift);
    }
    if (bot.physical && wide && bot.style.risk > 0.72 && bot.traits.movement > 0.65) {
      bot.sprintUntil = at + 0.5;
      actions.push({ id: bot.id, kind: "fastPeek", at, aim });
    }
    if (wide) bot.swingUntil = at + 0.5;
    else bot.slowUntil = at + 0.5;
    actions.push({ at, id: bot.id, kind: wide ? "wideSwing" : "slice", aim });
  }
  face(bot, aim, at);
  if (at === scan.start + index * scan.delay)
    actions.push({ kind: "preAim", id: bot.id, at, side: index + 1, aim });
  return true;
}

// Test a short out-and-back movement. Only peek if the angle opens up and
// the player can physically return along the same surface before release.
export function jiggle(map, bot, at, clouds, actions) {
  if (
    !bot.path ||
    bot.pos.under ||
    bot.stage !== "deploy" ||
    bot.probed ||
    bot.offset < bot.path.length ||
    at < 7 ||
    bot.leg ||
    bot.rotation ||
    bot.loot ||
    bot.gun.reload ||
    at < bot.blindUntil ||
    at < bot.busyUntil ||
    at < bot.evade?.until ||
    at + 1.5 >= Math.min(bot.peek, bot.release)
  )
    return;
  bot.probed = true;
  if (bot.traits.movement < 0.54 || bot.traits.aggression < -0.8) return;
  const watch = bot.sniper?.pos ?? bot.watch;
  if (distance(bot.pos, watch) < 12) return;
  const yaw = Math.atan2(watch.y - bot.pos.y, watch.x - bot.pos.x);
  for (const sign of [-1, 1]) {
    const target = {
      ...bot.pos,
      x: bot.pos.x + 0.018 * Math.cos(yaw + sign * 1.22),
      y: bot.pos.y + 0.018 * Math.sin(yaw + sign * 1.22),
    };
    const pos = nearestLane(map, target);
    if (distance(pos, target) > 4 || !sameGround(map, pos, bot.pos)) continue;
    const out = route(map, bot.pos, pos);
    if (out.length < 4 || out.length > 12 || route(map, pos, bot.pos).length > 12) continue;
    for (const angle of [0, -0.6, 0.6]) {
      const aim =
        angle === 0
          ? watch
          : {
              ...watch,
              x: bot.pos.x + 0.064 * Math.cos(yaw + angle),
              y: bot.pos.y + 0.064 * Math.sin(yaw + angle),
            };
      if (canSee(map, bot.pos, aim, clouds) || !canSee(map, pos, aim, clouds)) continue;
      const duration = Math.ceil((out.length / (bot.speed * 0.92)) * 4) / 4;
      bot.shoulder = { pos, from: bot.pos, aim, turn: at + duration, end: at + duration * 2 + 0.25 };
      actions.push({ kind: bot.sniper ? "baitAWP" : "shoulder", id: bot.id, at, end: bot.shoulder.end, aim });
      return;
    }
  }
}
