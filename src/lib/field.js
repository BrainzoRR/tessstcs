import { distance, nearestLane, route, clearLine, walk } from "./navigation.js";
import { sameGround } from "./terrain.js";
import { random } from "./simulationRandom.js";

// Rank locally reachable cover by how much it breaks the last firing line.
// Never step through a wall to reach a nominally close point.
export function fallBack(map, b, enemy, at, kind, actions) {
  if (b.pos.under || (b.style && at < b.lift?.end) || at < (b.repeekAt ?? 0)) return false;
  const yaw = Math.atan2(b.pos.y - enemy.pos.y, b.pos.x - enemy.pos.x);
  let best,
    score = -Infinity;
  // A short strafe behind the edge beats running deep into cover.
  const ranges = b.habits ? [0.018, 0.029, 0.042] : [0.042];
  for (const radius of ranges)
    for (const angle of [1.32, -1.32, 0.68, -0.68, 0]) {
      const to = nearestLane(map, {
        ...b.pos,
        x: b.pos.x + Math.cos(yaw + angle) * radius,
        y: b.pos.y + Math.sin(yaw + angle) * radius,
      });
      if (distance(to, b.pos) < 6 || distance(to, b.pos) > 27) continue;
      const hidden = !clearLine(map, to, enemy.pos);
      if (b.habits && (!hidden || !clearLine(map, b.pos, to))) continue;
      const path = route(map, b.pos, to);
      if (path.length > 31 || path.nodes.some((p) => p.level !== b.pos.level)) continue;

      const value = (hidden ? 50 : 0) + distance(to, enemy.pos) - path.length * (b.habits ? 1.45 : 0.35);
      if (value > score) {
        best = to;
        score = value;
      }
    }
  if (!best) return false;
  b.evade = { goal: best, until: at + 1.5, kind, watch: enemy.pos };
  if (b.habits) {
    b.evade.previous = { ...b.pos };
    b.evade.recheck = kind === "disengage" || (kind === "relocate" && b.ct);
    b.evade.until = at + 1.25 + 0.75 * b.habits.restraint;
  }
  b.repeekAt = at + 4;
  actions.push({ at, id: b.id, kind, end: b.evade.until });
  return true;
}

export function droppedArms(map, bots, catalog, refresh, emit, actions) {
  const floor = [],
    pickups = [];
  function drop(b, at) {
    const g = b.primary ?? b.gun;
    if (catalog[g.id].type === "pistol") return;
    const pos = at < b.lift?.end && b.lift.from ? b.lift.from : b.pos;
    floor.push({ pos, from: b.id, at, gun: { ...g, reload: 0, chain: 0 }, owner: b.team });
    actions.push({
      kind: "drop",
      at,
      id: b.id,
      pos,
      ...(b.fine && { ammo: [g.rounds, g.reserve] }),
      weapon: g.id,
      index: floor.length - 1,
    });
  }
  function seek(b, at, allowHunt) {
    if (b.fine && (b.loot?.taken || at >= b.lootUntil)) b.loot = null;
    if (b.primary || at < b.nextLoot || b.pos.under) return;
    b.nextLoot = at + (b.fine ? 0.25 : 1);
    const here = catalog[b.gun.id];
    const items =
      b.fine && floor.length > 1
        ? [...floor].sort((a, c) => catalog[c.gun.id].cost - catalog[a.gun.id].cost)
        : floor;
    for (const item of items) {
      if (item.taken || item.pos.level !== b.pos.level || item.pos.under || item.from === b.id) continue;
      const next = catalog[item.gun.id],
        d = distance(item.pos, b.pos);
      const valuable = b.fine && next.id === "AWP";
      const known = valuable && (item.owner === b.team || (d < 65 && clearLine(map, b.pos, item.pos)));
      if (d > (known ? 78 : 34) || (!item.gun.rounds && !item.gun.reserve)) continue;
      if (
        known &&
        allowHunt &&
        d > 8 &&
        d < 40 &&
        !item.guarded &&
        !b.assigned &&
        !b.loot &&
        !b.engaged &&
        clearLine(map, b.pos, item.pos)
      ) {
        const runner = bots.find(
          (m) => m !== b && m.team === b.team && m.p.alive && m.loot === item && at < m.lootUntil,
        );
        if (runner || here.id === "AWP") {
          b.guardLoot = item;
          b.guardUntil = at + 2.25;
          item.guarded = true;
          actions.push({
            at,
            kind: "guardWeapon",
            id: b.id,
            ...(runner && { to: runner.id }),
            aim: item.pos,
            weapon: next.id,
          });
          return;
        }
      }
      if (
        b.style &&
        next.id === "AWP" &&
        b.p.role !== "AWPer" &&
        ((!valuable && here.tier >= 4) ||
          bots.some((m) => m !== b && m.team === b.team && m.p.alive && m.gun.id === "AWP"))
      )
        continue;
      const upgrade =
        next.tier > here.tier ||
        (next.id === "AK47" && here.id === "M4") ||
        (next.id === "AWP" && b.p.role === "AWPer" && here.id !== "AWP");
      if (!upgrade && !(d < 8 && allowHunt && item.owner !== b.team && next.tier >= 3)) continue;
      const path = route(map, b.pos, item.pos);
      if (path.length > (known ? 95 : 40)) continue;
      if (b.fine && d <= 7 && !sameGround(map, b.pos, item.pos)) continue;
      if (d > 7 || path.length > 10 || !clearLine(map, b.pos, item.pos)) {
        if (
          upgrade &&
          allowHunt &&
          !b.loot &&
          !bots.some((m) => m.p.alive && m.loot === item && (!b.fine || at < m.lootUntil))
        ) {
          b.loot = item;
          b.lootUntil = at + (known ? 1 + path.length / (b.speed * 0.74) : 2.5);
          if (known) actions.push({ kind: "retrieveAWP", id: b.id, at, aim: item.pos, to: item.from });
        }
        continue;
      }
      if (!upgrade) {
        // Move the discarded weapon further into a controlled lane once.
        if (!item.denied) {
          const toward = route(map, item.pos, b.start);
          item.pos = walk(toward, Math.min(16, toward.length));
          item.denied = true;
          actions.push({ kind: "denyWeapon", at, id: b.id, pos: item.pos, index: floor.indexOf(item) });
        }
        continue;
      }
      drop(b, at);
      item.taken = true;
      b.loot = null;
      b.gun = { ...item.gun, next: at + 0.8, last: at };
      if (b.fine) {
        b.scoped = false;
        b.knife = false;
        b.gun.reset = true;
        delete b.gun.boltUntil;
      }
      b.p.roundLoadout = refresh({ ...b.p.roundLoadout, weaponId: next.id });
      const info = { player: b.id, from: item.from, weapon: next.id, at };
      pickups.push(info);
      actions.push({
        kind: "pickup",
        ...(b.fine && { pos: b.pos, from: item.from, previous: here.id, remaining: b.gun.reserve }),
        at,
        id: b.id,
        index: floor.indexOf(item),
        rounds: b.gun.rounds,
        weapon: next.id,
      });
      emit(at, "pickup", b.p.nickname + " ↑ " + next.label, {
        actorId: b.id,
        from: item.from,
        weaponLabel: next.label,
      });
      break;
    }
  }
  return { drop, seek, pickups };
}
export function shootingReport(actions) {
  const report = {};
  for (const a of actions) {
    if (a.kind !== "shot" && a.kind !== "prefire") continue;
    const entry = (report[a.id] ??= {});
    const row = (entry[a.weapon] ??= [0, 0, 0]);
    row[0]++;
    row[1] += Number(a.damage > 0);
    row[2] += a.damage;
  }
  return report;
}
// Compact samples of actual movement, kept separately from live path commands.
export function recordRoute(b, at) {
  if (at % 5 !== 0) return;
  const x = Math.round(b.pos.x * 250),
    y = Math.round(b.pos.y * 250);
  b.trace.push(x, y + (b.pos.level === "lower" ? 256 : b.pos.under ? 512 : 0));
}

export function sweepCorner(map, b, at, actions) {
  if (!b.path || b.pos.under || b.stage !== "deploy" || b.probed || b.offset < b.path.length || at < 9)
    return;
  b.probed = true;
  if (random() > 0.24 + b.traits.aggression * 0.14 + b.traits.movement * 0.3) return;
  const angle = Math.atan2(b.watch.y - b.pos.y, b.watch.x - b.pos.x);
  const yaw = angle + (random() < 0.5 ? 1 : -1) * 0.84;
  const pos = nearestLane(map, {
    ...b.pos,
    x: b.pos.x + 0.019 * Math.cos(yaw),
    y: b.pos.y + 0.019 * Math.sin(yaw),
  });
  const path = route(map, b.pos, pos);
  if (path.length > 15 || path.length < 4 || pos.level !== b.pos.level) return;
  b.shoulder = { pos, from: b.pos, end: at + 1.25, turn: at + 0.5 };
  actions.push({ kind: "shoulder", at, id: b.id, end: at + 1.25 });
}

import { physicalCover } from "./geometry.js";
import { graphFor } from "./navigation.js";
import { cover, elevation } from "./terrain.js";
// A short jump check next to a reachable crate, or a supported peek.
// The two actors have to remain together. Lifts never change the path grid.
export function highPeek(map, b, bots, actions, at) {
  if (
    b.pos.under ||
    b.probedHigh ||
    b.stage !== "deploy" ||
    b.offset < b.path.length ||
    at < 9 ||
    b.leg ||
    b.engaged
  )
    return;
  b.probedHigh = true;
  const x = b.pos.x * 500,
    y = b.pos.y * 500;
  const key = map + (b.pos.level === "lower" ? "Lower" : "");
  const crate = (b.physical ? physicalCover(key, cover[key]) : cover[key]).find(
    ([l, t, r, d, h]) => h <= 112 && Math.hypot(Math.max(0, l - x, x - r), Math.max(0, t - y, y - d)) < 13,
  );
  if (!crate) return;
  const mate = bots.find(
    (a) =>
      a !== b &&
      a.team === b.team &&
      a.p.alive &&
      !a.leg &&
      !a.engaged &&
      !a.lift &&
      !a.baseFor &&
      a.pos.level === b.pos.level &&
      distance(a.pos, b.pos) < 9 &&
      clearLine(map, a.pos, b.pos),
  );
  if (b.style) {
    const climb = mount(map, b, mate, at);
    if (climb) {
      b.lift = climb;
      if (climb.base) mate.baseFor = climb;
      actions.push(climb);
      return;
    }
  }
  if (!mate && (crate[4] > 99 || (b.p.gameSense > 70 && b.traits.aggression <= 0))) {
    b.lift = { kind: "crouch", at, end: at + 1.25, id: b.id, height: -18 };
    actions.push(b.lift);
    return;
  }
  const event = {
    kind: mate ? "boost" : "jump",
    at,
    end: at + (mate ? 2.5 : 0.75),
    id: b.id,
    base: mate?.id ?? null,
    height: mate ? 67 : 48,
  };
  b.lift = event;
  if (mate) mate.baseFor = event;
  actions.push(event);
}

// Only cardinal, adjacent cells with a finite cover height can be stood on.
// An assisted climb needs a stationary base on the same floor.
export function mount(map, b, mate, at) {
  const { solid, height, open, volumes } = graphFor(map);
  const from = b.pos;
  const cell =
    Math.floor(from.y * 125) * 125 + Math.floor(from.x * 125) + (from.level === "lower" ? 15625 : 0);
  if (!open[cell] || from.under) return;
  for (const delta of [-125, 1, 125, -1]) {
    const i = cell + delta;
    const rise = solid[i] + height[i] - elevation(map, from);
    if (!(rise > 12 && rise <= 112)) continue;
    const boost = rise > 62;
    if (
      boost &&
      (!mate ||
        Math.abs(elevation(map, mate.pos) - elevation(map, from)) > 12 ||
        distance(from, mate.pos) > 8)
    )
      continue;
    const top = {
      ...from,
      x: ((i % 125) + 0.5) / 125,
      y: ((Math.floor(i / 125) % 125) + 0.5) / 125,
      lift: solid[i],
    };
    if (volumes && !clearLine(map, top, top)) continue;
    if (distance(from, top) > b.speed * 0.25 || !clearLine(map, from, top, rise + 12, 12)) continue;
    return {
      kind: boost ? "boost" : "jump",
      id: b.id,
      base: boost ? mate.id : null,
      at,
      from,
      top,
      height: solid[i],
      rise,
      up: at + 0.5,
      down: at + 3,
      end: at + 3.5,
    };
  }
}
