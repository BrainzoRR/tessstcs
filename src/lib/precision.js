import { distance, mapLayout } from "./navigation.js";
import { elevation } from "./terrain.js";
import { bodyPart, resolveRay } from "./marksmanship.js";
import { canSee } from "./movement.js";
import { obstruction, clearBarrel } from "./roundPhysics.js";

const clamp = (n) => Math.max(0, Math.min(1, n));
export function shootingForm(p) {
  const precision = clamp(
    (0.55 * p.aim + 0.35 * p.gameSense + 0.1 * p.consistency - 50) / 50 + (p.role === "AWPer" ? 0.09 : 0),
  );
  const sustained = clamp(
    (0.55 * p.consistency + 0.3 * p.aim + 0.15 * p.entry - 50) / 50 + (p.role === "Support" ? 0.07 : 0),
  );
  const transfer = clamp(
    (0.45 * p.entry + 0.35 * p.aim + 0.2 * p.clutch - 50) / 50 + (p.role === "Entry Fragger" ? 0.1 : 0),
  );
  return { precision, sustained, transfer };
}
export function scope(bot, at, actions, target) {
  const g = bot.gun;
  const cancel =
    g.id !== "AWP" ||
    bot.knife ||
    g.reload ||
    at < bot.busyUntil ||
    !g.rounds ||
    (!target && bot.leg && !["deploy", "peek", "hold"].includes(bot.stage));
  if (cancel || at < g.boltUntil) {
    if (bot.scoped) {
      actions.push({ kind: "unscope", at, id: bot.id });
      bot.rezoomAfter = at + 0.6;
    }
    bot.scoped = false;
    return;
  }
  if (bot.scoped) return;
  if (!target && (at < bot.rezoomAfter || bot.leg || !bot.watch || distance(bot.pos, bot.watch) < 23)) return;
  const gap = distance(bot.pos, target?.pos ?? bot.watch);
  if (gap < 20) return;
  bot.scoped = true;
  const again = g.boltUntil != null;
  bot.zoom = gap > 97 ? 2 : 1;
  bot.scopeReady = at + 0.31 - 0.13 * bot.form.precision + (bot.zoom === 2 ? 0.11 : 0);
  actions.push({ kind: again ? "rescope" : "scopeIn", at, id: bot.id, end: bot.scopeReady, zoom: bot.zoom });
}
export function beforeTrigger(map, bot, target, when, at, squad, actions) {
  const g = bot.gun;
  if (g.id === "AWP") {
    scope(bot, at, actions, target);
    if (distance(bot.pos, target.pos) > 30 && bot.scoped && when < bot.scopeReady) {
      g.next = Math.max(g.next, bot.scopeReady);
      return false;
    }
  }
  // An already committed burst can send one more round through a crossing.
  const mate = obstruction(map, bot, target.pos, squad);
  if (mate && bot.waitingFor !== mate.id && g.chain >= 2 && when - g.last <= 0.13 && mate.leg) {
    bot.waitingFor = mate.id;
    bot.waitSince = at;
    bot.lateStop = at;
    actions.push({ kind: "lateStop", at, id: bot.id, to: mate.id });
    return true;
  }
  return clearBarrel(map, bot, target.pos, squad, at, actions);
}
export function spreadFactor(bot, target, when, contact, pattern) {
  const g = bot.gun,
    form = bot.form;
  const ability = pattern.transfer ? form.transfer : g.chain ? form.sustained : form.precision;
  // Map form is held constant across all rounds, including retakes.
  let scale = (1 + (0.62 - ability) * 0.42) * (1 - 0.52 * ((bot.p.mapForm ?? 1) - 1));
  if (g.id === "AWP") {
    const ready = bot.scoped && bot.scopeReady <= when;
    scale *= ready ? (bot.zoom === 2 ? 0.77 : 0.92) : 3.9;
    const cross = Math.min(1, Math.abs(contact.cross ?? 0) / 3);
    scale *= 1 + cross * (1 - form.transfer) * 0.8;
  }
  if (bot.rival === target.id) scale *= bot.revenge ? 1.09 : 0.97;
  return scale;
}

// Intersect the actual dispersed ray with each body plane. Each stop
// pays for the surfaces between the muzzle and that plane, plus prior bodies.
export function column(map, shooter, target, shot, bots, clouds) {
  const origin = shooter.pos,
    end = target.pos,
    gap = distance(origin, end);
  if (gap < 0.01) return [];
  const ux = ((end.x - origin.x) * 500) / gap,
    uy = ((end.y - origin.y) * 500) / gap;
  const unit = 250 / mapLayout(map).speed;
  const eye = elevation(map, origin) + 64;
  const dz = elevation(map, end) + shot.ray.z - Math.min(0, end.lift ?? 0) - eye;
  const contacts = [];
  for (const other of bots) {
    if (other === shooter || !other.p.alive || other.pos.level !== origin.level) continue;
    if (other === target) {
      if (shot.part) contacts.push({ other, d: gap, part: shot.part, ray: shot.ray, barrier: shot.barrier });
      continue;
    }
    const p = other.pos;
    const dx = (p.x - origin.x) * 500,
      dy = (p.y - origin.y) * 500;
    const d = dx * ux + dy * uy;
    if (d <= 0.5 || d > gap + 65) continue;
    const x = (shot.ray.x * d) / gap - (dy * ux - dx * uy) * unit;
    const z = eye + (dz * d) / gap - elevation(map, p) + Math.min(0, p.lift ?? 0);
    if (!bodyPart(x, z, Math.min(0, p.lift ?? 0)) || !canSee(map, origin, p, clouds)) continue;
    const g = { ...shooter.gun, throughCover: false, barrier: null };
    const part = resolveRay(map, origin, p, x, z, g, true, true);
    if (part) contacts.push({ other, d, part, ray: { x, z }, barrier: g.barrier });
  }
  return contacts.sort((a, b) => a.d - b.d);
}

export function throughBodies(map, bot, target, shot, bots, clouds, damageAt, hit, hazard, drop, at, bursts) {
  let remaining = 1;
  const gun = bot.gun,
    pass = gun.id === "AWP" ? 0.74 : gun.pen >= 0.7 ? 0.43 : gun.pen >= 0.53 ? 0.2 : 0;
  let primaryDead = false,
    primaryHit = false;
  const impacts = [];
  for (const { other, d, part, ray, barrier } of column(map, bot, target, shot, bots, clouds)) {
    const friendly = other.ct === bot.ct,
      primary = other === target;
    const energy = remaining * (barrier?.retained ?? 1);
    if (energy < 0.06) break;
    const damage = Math.min(
      other.p.hp,
      Math.ceil(damageAt(gun, part, other.p.roundLoadout, d) * energy * (friendly ? 0.33 : 1)),
    );
    if (primary) {
      shot.damage = damage;
      primaryHit = true;
    }
    if (!primary || impacts.length)
      impacts.push({ id: other.id, damage, part, ray, friendly, energy, ...(barrier && { barrier }) });
    if (friendly) hazard(bot, other, at, damage, "bullet");
    else {
      const dead = hit(
        bot,
        other,
        primary
          ? shot
          : {
              ...shot,
              collateral: true,
              target: other.id,
              part,
              ray,
              damage,
              throughCover: !!barrier,
              barrier,
            },
      );
      if (primary) primaryDead = dead;
      else if (dead) {
        const [t, ct] = bot.ct ? [other, bot] : [bot, other];
        bursts.push({
          from: Math.max(0, at - 1 / 16),
          until: at,
          t: t.id,
          ct: ct.id,
          a: t.pos,
          b: ct.pos,
          collateral: true,
          passive: other.id,
          edge: 0,
        });
      }
    }
    if (!primary && !other.p.alive) drop(other, at);
    remaining *= pass * (other.p.roundLoadout.armor ? 0.88 : 1);
    if (!remaining) break;
  }
  if (impacts.length) shot.impacts = impacts;
  if (shot.part && impacts.length && !primaryHit) {
    shot.stoppedBy = impacts.at(-1).id;
    shot.damage = 0;
  }
  return primaryDead;
}
