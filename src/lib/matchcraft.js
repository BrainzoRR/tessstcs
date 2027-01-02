import { tournament } from "./proSamples.js";
import slots from "./spawns.json" with { type: "json" };
import { point, mapLayout, nearestLane, route, walk, distance, spawn, clearLine } from "./navigation.js";
import { sameGround } from "./terrain.js";
import { random } from "./simulationRandom.js";
import { face } from "./intel.js";
import { canSee } from "./movement.js";
import { trace } from "./lineups.js";

export function pool(map, side, current = false) {
  const result = [];
  const add = (p) => {
    if (result.every((q) => distance(q, p) >= 3.9)) result.push(p);
  };
  const samples = current ? tournament[map]?.[side]?.spawns : null;
  for (const pair of samples ?? slots[map]?.[side] ?? []) {
    const pos = point(pair),
      snapped = nearestLane(map, pos);
    if (distance(pos, snapped) < 12) add(snapped);
  }
  for (let i = 0; i < 5 && result.length < 5; i++) add(spawn(map, side, i));
  return result;
}

export function assignSpawns(map, teams, current = false) {
  const entries = [];
  for (const { players, side } of Object.values(teams)) {
    const choices = pool(map, side, current);
    for (const p of players)
      entries.push([p.id, choices.splice(Math.floor(random() * choices.length), 1)[0]]);
  }
  return Object.fromEntries(entries);
}

// Compare travel time along valid routes, never straight-line distance.
export function opener(map, players, lanes, starts, probe, plan) {
  const captain = players.find((p) => p.isCaptain);
  if (!captain || captain.gameSense < 55 || !mapLayout(map)[probe]) return;
  const goal = nearestLane(map, point(mapLayout(map)[probe][0]));
  const options = players
    .filter((p) => !p.positions?.[map]?.T)
    .map((p) => ({
      p,
      seconds: route(map, starts[p.id], goal).length / mapLayout(map).speed,
    }))
    .sort((a, b) => a.seconds - a.p.entry / 70 - (b.seconds - b.p.entry / 70));
  const lead = options[0],
    incumbent = options.find((o) => lanes[o.p.id] === probe);
  if (!lead || !incumbent) return;
  if (lead !== incumbent && incumbent.seconds - lead.seconds < 0.6) return;
  const key = lead.p.id;
  [lanes[key], lanes[incumbent.p.id]] = [probe, lanes[key]];
  plan.opener = key;
  plan.arrival = Math.round(lead.seconds * 10) / 10;
}

export function readSniper(state, plan) {
  const history = state.patterns ?? [];
  for (const sample of history.slice(-2).reverse()) {
    const f = sample.sniper;
    if (!f) continue;
    const count = history.filter(
      (h) =>
        h.sniper?.lane === f.lane && h.sniper.pos.level === f.pos.level && distance(h.sniper.pos, f.pos) < 27,
    ).length;
    if (count < 2) continue;
    plan.sniper = { ...f, count };
    return;
  }
}

export function plantSpot(map, site, carrier, mates) {
  const partners = mates.filter((b) => b !== carrier && b.p.alive);
  if (!partners.length) return site;
  const spots = [site];
  for (let i = 0; i < 8; i++) {
    const p = nearestLane(map, {
      ...site,
      x: site.x + Math.cos((i * Math.PI) / 4) * 0.016,
      y: site.y + Math.sin((i * Math.PI) / 4) * 0.016,
    });
    if (distance(site, p) <= 10 && sameGround(map, site, p) && route(map, site, p).length <= 11)
      spots.push(p);
  }
  const score = (p) =>
    partners.reduce(
      (s, b) => s + Number(clearLine(map, b.hold, p, 64, 10)) * 3 + Number(clearLine(map, b.pos, p, 64, 10)),
      0,
    ) -
    route(map, carrier.pos, p).length / 28;
  return spots.map((p) => ({ p, value: score(p) })).sort((a, b) => b.value - a.value)[0].p;
}

export function counterFlash(map, b, airborne, clouds, at, actions) {
  if (!b.facing || at < b.blindUntil || b.engaged || b.p.gameSense < 60) return false;
  for (const e of airborne) {
    if (e.grenade !== "flash" || e.land - at !== 0.5 || e.thrownAt >= at || (!b.live && b.ct === e.ct))
      continue;
    const path = trace(map, e),
      p = path[Math.floor(((path.length - 1) * (at - e.thrownAt)) / (e.land - e.thrownAt))];
    const dx = p.x - b.pos.x,
      dy = p.y - b.pos.y;
    if (
      distance(p, b.pos) > 85 ||
      Math.cos(Math.atan2(dy, dx) - b.facing.yaw) < 0.35 ||
      !canSee(map, b.pos, p, clouds)
    )
      continue;
    if (random() > b.p.gameSense / (b.live && b.ct === e.ct ? 100 : 135)) continue;
    b.turnUntil = e.land;
    face(b, { x: b.pos.x - dx, y: b.pos.y - dy }, at);
    actions.push({ id: b.id, kind: "dodgeFlash", at, end: e.land });
    return true;
  }
  return at < b.turnUntil;
}

export function hearDefuse(map, site, squad, at, actions) {
  const audible = squad.filter(
    (b) =>
      b.p.alive &&
      sameGround(map, b.pos, site) &&
      distance(b.pos, site) < b.speed * (clearLine(map, b.pos, site) ? 4.5 : 3.2),
  );
  if (!audible.length) return;
  const leader = audible.find((b) => b.p.isCaptain) ?? audible[0];
  for (const b of squad) {
    if (!b.p.alive) continue;
    const delay = audible.includes(b) ? 0.5 : leader.p.isCaptain ? 0.75 : 1.25;
    b.deny = { from: at + delay, until: at + 2.25 };
    actions.push({ kind: "tapCall", id: b.id, at: at + delay, from: leader.id });
  }
}
