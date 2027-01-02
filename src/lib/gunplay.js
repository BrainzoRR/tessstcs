import { spreadFactor } from "./precision.js";
import { fireRay, isSmg } from "./marksmanship.js";
import { random } from "./simulationRandom.js";
import { traits } from "./playbook.js";
import { clearLine, distance } from "./navigation.js";

// Magazine, reserve, reload time, seconds per shot, base damage, armor multiplier.
// Rounded values for this simulator, including the combined M4 and MP5 slots.
const data = {
  GLOCK: [20, 120, 2.25, 0.16, 30, 0.47],
  USP: [12, 24, 2.2, 0.17, 35, 0.51],
  P250: [13, 26, 2.2, 0.16, 38, 0.64],
  TEC9: [18, 90, 2.5, 0.13, 33, 0.91],
  FIVESEVEN: [20, 100, 2.2, 0.15, 32, 0.91],
  DEAGLE: [7, 35, 2.2, 0.27, 53, 0.93],
  MAC10: [30, 100, 2.6, 0.075, 29, 0.58],
  MP9: [30, 120, 2.1, 0.07, 26, 0.6],
  UMP45: [25, 100, 3.5, 0.09, 35, 0.65],
  MP5: [30, 120, 2.9, 0.08, 27, 0.62],
  BIZON: [64, 120, 2.4, 0.08, 27, 0.63],
  GALIL: [35, 90, 3, 0.09, 30, 0.77],
  FAMAS: [25, 90, 3.3, 0.09, 30, 0.7],
  AK47: [30, 90, 2.45, 0.1, 36, 0.775],
  M4: [30, 90, 3.1, 0.09, 33, 0.7],
  SG553: [30, 90, 2.8, 0.11, 30, 0.99],
  AUG: [30, 90, 3.8, 0.1, 28, 0.9],
  AWP: [5, 30, 3.7, 1.46, 115, 0.975],
};
export function loadGun(id) {
  const [capacity, reserve, seconds, interval, base, pen] = data[id] ?? data.GLOCK;
  return {
    id,
    capacity,
    rounds: capacity,
    reserve,
    seconds,
    interval,
    base,
    pen,
    next: 0,
    reload: 0,
    chain: 0,
    last: -10,
  };
}
export function serviceGun(bot, at, actions) {
  // Draw only while under pressure. The primary remains in inventory.
  if (bot.primary && !bot.engaged && at - bot.gun.last > 1 && at > bot.gun.next) {
    bot.pistol = bot.gun;
    bot.gun = bot.primary;
    bot.primary = null;
    bot.gun.next = at + 0.65;
    actions.push({ id: bot.id, kind: "draw", weapon: bot.gun.id, rounds: bot.gun.rounds, at });
  }
  const g = bot.gun;
  if (
    !g.rounds &&
    bot.engaged &&
    !bot.primary &&
    g.capacity !== undefined &&
    data[g.id] &&
    !["GLOCK", "USP", "P250", "TEC9", "FIVESEVEN", "DEAGLE"].includes(g.id)
  ) {
    const pistol = bot.pistol ?? loadGun(bot.ct ? "USP" : "GLOCK");
    if (pistol.rounds > 0) {
      bot.primary = g;
      bot.gun = pistol;
      pistol.next = at + 0.55;
      pistol.last = at;
      actions.push({ id: bot.id, kind: "draw", weapon: pistol.id, rounds: pistol.rounds, at });
      return;
    }
  }
  if (g.reload && at >= g.reload) {
    const n = Math.min(g.capacity - g.rounds, g.reserve);
    g.rounds += n;
    g.reserve -= n;
    g.reload = 0;
  }
  if (g.reload || !g.reserve) return;
  if (g.rounds === 0 || (!bot.engaged && at - g.last > 1 && g.rounds <= g.capacity * 0.38)) {
    g.reload = at + g.seconds;
    actions.push({
      at,
      id: bot.id,
      kind: "reload",
      end: g.reload,
      loaded: Math.min(g.capacity, g.rounds + g.reserve),
      weapon: g.id,
      rounds: g.rounds,
    });
  }
}
export function acquisition(bot, edge, at, enemy) {
  const t = bot.traits ?? traits(bot.p);
  const yaw = enemy ? Math.atan2(enemy.pos.y - bot.pos.y, enemy.pos.x - bot.pos.x) : 0;
  const turn = enemy && bot.facing ? Math.acos(Math.cos(yaw - bot.facing.yaw)) : 0;
  const pivot = turn / (7 + t.reaction * 0.07);
  // A prepared swing buys a few milliseconds. A running wide swing still
  // has to brake, and re-acquiring a different target takes longer.
  const motor = bot.habits && bot.motor;
  const speed = motor && motor.at === at ? Math.min(1, Math.hypot(motor.vx, motor.vy) / bot.speed) : 0;
  const peek = speed > 0.3 && turn < 0.26 && bot.gun.id !== "AWP";
  const adjustment = bot.habits
    ? (turn < 0.12 ? -0.025 : Math.min(0.11, turn * 0.044)) +
      (peek ? -0.035 * bot.habits.tempo : 0) +
      (at < bot.transferUntil ? Math.min(turn, 0.95) * 0.074 : 0) +
      (at < bot.missedUntil ? 0.052 : 0)
    : 0;
  const familiarity = bot.stage === "deploy" ? (bot.practice ?? 0) * 0.006 : 0;
  return Math.max(
    0.11,
    0.39 -
      (bot.fine ? 0.14 * ((bot.p.mapForm ?? 1) - 1) : 0) +
      (bot.fine && bot.rival && bot.rival === enemy?.id ? (bot.revenge ? -0.025 : 0.04) : 0) +
      pivot +
      adjustment -
      (bot.pro && bot.leg && turn < 0.55 && bot.gun.id !== "AWP"
        ? (bot.motor ? 0.085 : 0.06) * t.movement
        : 0) +
      (bot.style
        ? (at < bot.panic ? 0.085 : 0) +
          (at < bot.missedUntil ? 0.075 : 0) -
          (bot.scoped && !bot.leg && bot.gun.id === "AWP" && turn < 0.35 ? 0.065 : 0) -
          (at < bot.trade?.until ? 0.045 : 0)
        : 0) -
      familiarity -
      0.0025 * t.reaction +
      (bot.leg?.pace > bot.speed * 0.58 ? (bot.style ? 0.115 - 0.105 * bot.traits.movement : 0.125) : 0) +
      (bot.gun.id === "AWP" ? (bot.leg?.pace > 0.4 * bot.speed ? 0.21 : 0.035) : 0) -
      (at < bot.transferUntil && bot.gun.chain ? 0.11 * t.movement : 0) -
      0.11 * edge +
      random() * 0.06 +
      Math.max(0, (bot.blindUntil ?? 0) - at) * 0.42,
  );
}
export function damageAt(g, part, loadout, gap) {
  const armor = part === "head" ? loadout.helmet : part === "legs" ? false : loadout.armor;
  const factor = part === "head" ? 4 : part === "legs" ? 0.75 : part === "arms" ? 0.91 : 1;
  return Math.max(
    1,
    Math.floor(
      g.base *
        factor *
        (armor ? g.pen : 1) *
        Math.pow(g.id === "AWP" ? 0.99 : g.capacity <= 20 ? 0.87 : 0.973, gap / 50),
    ),
  );
}
// Residual pitch and yaw after the shooter compensates for each impulse.
// This is an approximation, not a table copied from a game client.
export function shotPattern(bot, target, gap, when) {
  const g = bot.gun,
    s = bot.style;
  const smg = bot.motor ? isSmg(g) : g.interval < 0.1,
    sniper = g.id === "AWP";
  const preference = bot.firingStyle;
  const single =
    sniper ||
    g.id === "DEAGLE" ||
    (gap > (preference === "tap" ? 46 : preference === "spray" ? 115 : 89) && s.precision > 0.7 && !smg);
  const panic = when < bot.panic;
  const burst =
    !panic && gap > (smg ? 65 : 41) + s.risk * 18 + (preference === "spray" ? 23 : preference ? -12 : 0);
  const limit = single
    ? 1
    : burst
      ? preference === "burst"
        ? 3
        : gap > 75
          ? 3
          : 5
      : Math.round(7 + 7 * s.risk + (smg ? 4 : 0));
  const mode = single ? "tap" : burst ? "burst" : "spray";
  const transfer = g.chain > 0 && g.previous !== target.id;
  const n = g.chain;
  const factor =
    { AK47: 1.16, M4: 0.86, GALIL: 1.04, FAMAS: 0.96, AUG: 0.8, SG553: 1.03 }[g.id] ?? (smg ? 0.78 : 1);
  const residual =
    factor *
    (bot.form ? 1 + (0.62 - bot.form.sustained) * 0.6 : 1) *
    (1.22 - s.control + (panic ? 0.32 : 0)) *
    (bot.habits ? 1 + 0.24 * (1 - bot.habits.composure) + (transfer ? 0.32 : 0) : 1);
  const x = n ? Math.sin(n * 0.86 + factor) * Math.max(0, n - 2) * residual * 0.09 : 0;
  const y = Math.min(8, n) * residual * 0.12;
  const penalty = Math.hypot(x, y) * (0.26 + gap * 0.003) + (transfer ? 0.13 * (1.3 - s.precision) : 0);
  const specialization = sniper
    ? bot.p.role === "AWPer"
      ? 0.052
      : -0.06
    : smg
      ? (bot.traits.movement - 0.65) * 0.11
      : (s.precision - 0.7) * 0.09;
  g.previous = target.id;
  g.adjustment = specialization - penalty - (panic ? 0.08 : 0);
  return { mode, limit, transfer, recoil: [+x.toFixed(3), +y.toFixed(3)] };
}

export function hitPart(map, bot, target, gap, skill, when, moving) {
  const g = bot.gun;
  g.throughCover = false;
  const awp = g.id === "AWP",
    smg = !bot.primary && bot.p.roundLoadout.weaponType === "smg";
  const blind = when < (bot.blindUntil ?? 0);
  const recoil = Math.min(0.36, Math.max(0, g.chain - 1) * 0.041) * (1.36 - bot.p.aim / 155);
  const accuracy =
    (awp ? 0.88 : 0.51) +
    (bot.pro && bot.pos.lift < 0 && !moving ? 0.055 : 0) +
    skill * 0.18 -
    gap * (awp ? 0.0008 : smg ? 0.0036 : 0.0021) -
    (bot.style ? -g.adjustment : recoil) -
    (g.chain > 2 && when < bot.transferUntil ? 0.04 : 0) -
    (moving
      ? bot.style
        ? (awp ? 0.59 : smg ? 0.1 : 0.34) * (1.3 - bot.traits.movement * 0.42)
        : smg
          ? 0.09
          : 0.26
      : 0);
  if (random() > Math.max(0.04, Math.min(0.94, accuracy)) * (blind ? 0.09 : 1)) return null;
  const roll = random();
  const part =
    roll < (awp ? 0.062 : 0.11 + bot.p.aim * 0.0019)
      ? "head"
      : roll < 0.71
        ? "chest"
        : roll < 0.86
          ? "arms"
          : "legs";
  const height = { head: 64, chest: 44, arms: 40, legs: 19 }[part];
  if (clearLine(map, bot.pos, target.pos, 64, height)) return part;
  if (g.pen < 0.7 || (g.capacity <= 20 && !awp) || !clearLine(map, bot.pos, target.pos)) return null;
  const ray = {
    length: gap,
    max: awp ? 8 : bot.pro ? 4 * g.pen : 4,
    used: 0,
    layered: bot.pro,
    thickness: 0,
  };
  if (!clearLine(map, bot.pos, target.pos, 64, height, ray) || !ray.used) return null;
  if (bot.pro)
    g.barrier = {
      material: ray.material,
      thickness: +ray.thickness.toFixed(2),
      retained: Math.max(0.14, 0.79 - (0.65 * ray.used) / ray.max),
    };
  g.throughCover = true;
  return part;
}
export function stopDelay(bot) {
  if (bot.habits && bot.motor) {
    const speed = Math.min(1, Math.hypot(bot.motor.vx, bot.motor.vy) / bot.speed);
    return 0.045 + speed * (0.085 + 0.1 * (1 - bot.traits.movement)) + (bot.gun.id === "AWP" ? 0.035 : 0);
  }
  if (bot.motor) return 0.11 + 0.12 * (1 - bot.traits.movement);
  return bot.breach && bot.stage === "hold"
    ? 0.22 - 0.14 * bot.traits.movement
    : bot.style
      ? 0.34 - 0.2 * bot.traits.movement
      : 0.5 - 0.22 * bot.traits?.movement || 0.38;
}

// Process BOTH schedules in chronological order within each simulation tick.
// No late bullet can fire after its shooter died. Surviving actors keep their magazine.
export function volley({ map, t, ct, burst, at, skills, actions, impact, beforeShot, trace }) {
  const firing = [t, ct];
  while (true) {
    const bot =
      burst.passive === t.id ? ct : burst.passive === ct.id ? t : t.gun.next <= ct.gun.next ? t : ct;
    const target = bot === t ? ct : t;
    const g = bot.gun;
    const when = g.next;
    if (when > at) break;
    if (g.reload || !g.rounds) {
      g.next = Math.max(at + 0.01, g.reload);
      continue;
    }
    if (when - g.last > (when < bot.transferUntil ? 0.49 : 0.27)) g.chain = 0;
    else if (bot.physical && g.chain && when - g.last > g.interval + 0.02) {
      const recovery = (when - g.last - g.interval) * (0.8 + bot.style.control * 0.5);
      g.chain = Math.round(g.chain * Math.max(0, 1 - recovery / (g.id === "AK47" ? 0.37 : 0.31)));
    }
    if (g.reset) {
      g.chain = 0;
      g.reset = false;
    }
    if (beforeShot && !beforeShot(bot, target, when)) {
      g.next = Math.max(g.next, at + 0.1);
      continue;
    }
    const gap = distance(t.pos, ct.pos);
    const moving =
      (when - burst.from < stopDelay(bot) && burst.moving.includes(bot.id)) ||
      (bot.lift?.kind === "jump" &&
        when < bot.lift.end &&
        (!bot.lift.top || when < bot.lift.up || when > bot.lift.down));
    const pattern = bot.style && shotPattern(bot, target, gap, when);
    if (bot.fine) {
      g.fine = true;
      pattern.spread = spreadFactor(bot, target, when, burst.sight[bot.ct ? 1 : 0], pattern);
    }
    const part = bot.motor
      ? fireRay(map, bot, target, burst, gap, skills[firing.indexOf(bot)], when, moving, pattern)
      : hitPart(map, bot, target, gap, skills[firing.indexOf(bot)], when, moving);
    if (bot.pro) g.miss = part ? 0 : (g.miss ?? 0) + 1;
    g.rounds--;
    g.chain++;
    g.last = when;
    g.next = when + g.interval;
    const limit = pattern
      ? pattern.limit
      : gap < 38
        ? 10
        : gap < 78
          ? 6
          : gap > 94 && bot.p.gameSense > 78
            ? 1
            : 3;
    if (g.chain >= limit || g.id === "DEAGLE") {
      g.next += (bot.live && pattern?.mode === "tap" && g.id !== "AWP" ? 0.15 : 0.23) + random() * 0.12;
      if (pattern) g.reset = true;
    }
    const shot = {
      kind: "shot",
      ...(bot.fine && {
        tick: at,
        ...(bot.lateStop === at && { lateStop: true }),
        ...(g.id === "AWP" && { zoom: bot.scoped ? bot.zoom : 0 }),
      }),
      ...(bot.motor && { ray: g.ray }),
      ...(bot.live && { preference: bot.firingStyle, corner: (bot.ct ? -burst.corner : burst.corner) || 0 }),
      ...(bot.habits && {
        moving,
        settle: Math.round((when - burst.from) * 1000),
        ...(g.plannedCover && { plannedCover: true }),
      }),
      ...(bot.physical && { visible: burst.sight[bot.ct ? 1 : 0].visible ?? 5 }),
      ...(pattern && { mode: pattern.mode, recoil: pattern.recoil, transfer: pattern.transfer }),
      id: bot.id,
      target: target.id,
      at: when,
      weapon: g.id,
      rounds: g.rounds,
      part,
      throughCover: g.throughCover,
      ...(g.throughCover && g.barrier && { barrier: g.barrier }),
      damage: part
        ? Math.min(
            target.p.hp,
            Math.ceil(
              damageAt(g, part, target.p.roundLoadout, gap) *
                (g.throughCover ? (g.barrier?.retained ?? 0.42) : 1),
            ),
          )
        : 0,
    };
    actions.push(shot);
    if (bot.fine && g.id === "AWP") {
      bot.scoped = false;
      g.boltUntil = when + 1.06;
      g.next = when + g.interval;
      actions.push({ at: when, id: bot.id, kind: "bolt", end: g.boltUntil });
    }
    if (trace ? trace(bot, target, shot, impact) : part && impact(bot, target, shot)) return true;
  }
  return false;
}
export function aligned(origin, first, behind) {
  if (first.level !== behind.level || origin.level !== behind.level) return false;
  const dx = first.x - origin.x,
    dy = first.y - origin.y;
  const len = Math.hypot(dx, dy);
  if (len < 0.001) return false;
  const x = behind.x - first.x,
    y = behind.y - first.y;
  const along = ((x * dx + y * dy) / len) * 500;
  return along > 1 && along < 52 && (Math.abs(dx * y - dy * x) * 500) / len < 1.6;
}
