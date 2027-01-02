import { sameGround } from "./terrain.js";
import { clearLine, route } from "./navigation.js";
import { replaySees, canPickUp, obstruction } from "./roundPhysics.js";
import { reaches } from "./footprint.js";
import { replayPortals } from "./portals.js";
import {
  legacyGeometry,
  withLegacyGeometry,
  geometry11,
  withGeometry11,
  geometry12,
  withGeometry12,
} from "./geometry.js";
import { resolveRay, checkBlindRay } from "./marksmanship.js";
import { loadGun } from "./gunplay.js";
import { buildMovement, canSee, positionAt, step } from "./movement.js";
import { distance, graphFor, mapLayout, walk } from "./navigation.js";
import { activeSmoke } from "./lineups.js";

const cell = (p) =>
  Math.floor(125 * p.y) * 125 + Math.floor(125 * p.x) + (p.under || p.level === "lower" ? 15625 : 0);
export function auditRound(round, movement = buildMovement(round)) {
  if (round.geometry12 && !geometry12) return withGeometry12(() => auditRound(round, movement));
  if (round.geometry11 && !geometry11) return withGeometry11(() => auditRound(round, movement));
  if (round.legacyGeometry && !legacyGeometry) return withLegacyGeometry(() => auditRound(round, movement));
  if (!round.orders || round.classic) return [];
  const { tracks } = movement,
    map = round.mapName,
    graph = graphFor(map),
    speed = mapLayout(map).speed;
  const byId = new Map(tracks.map((t) => [t.id, t]));
  const issues = [];
  const panels = round.actions?.filter((a) => a.kind === "portal");
  const check = (at, run) => (round.legacyGeometry ? run() : replayPortals(map, panels, at, run));
  const log = (kind, id, at, warning = false) => issues.push({ kind, id, at, warning });
  const areas = round.timeline.filter((e) => e.kind === "smoke");
  const smoke = (at) => areas.filter((e) => activeSmoke(e, at));
  for (const e of round.timeline) {
    if (e.kind === "hazard") {
      const victim = byId.get(e.victimId);
      if (
        !victim ||
        (e.fatal && victim.death !== e.elapsed) ||
        distance(positionAt(victim, e.elapsed), e.victimPositionSeed) > 0.01 ||
        (e.actorId && byId.get(e.actorId)?.side !== victim.side) ||
        (e.cause === "c4" && e.elapsed !== round.detonationAt)
      )
        log("hazard", e.victimId, e.elapsed);
    }
    if (e.kind !== "kill") continue;
    const a = byId.get(e.killerId),
      b = byId.get(e.victimId),
      at = e.elapsed;
    if (!a || !b || a.death < (e.thrownAt ?? at)) {
      log("actor", e.killerId, at);
      continue;
    }
    const victim = positionAt(b, at),
      shooter = positionAt(a, e.grenadeKill ? e.thrownAt : at);
    if (
      distance(shooter, e.killerPositionSeed) > 0.01 ||
      distance(victim, e.victimPositionSeed) > 0.01 ||
      victim.level !== e.victimPositionSeed.level
    )
      log("position", b.id, at);
    if (e.grenadeKill) {
      const area = round.timeline.find(
        (g) =>
          g.actorId === a.id &&
          g.thrownAt === e.thrownAt &&
          g.grenade === e.grenadeKill &&
          g.pos &&
          g.elapsed <= at &&
          at <= g.until,
      );
      if (
        !area ||
        distance(area.pos, victim) > area.radius ||
        (area.cells && !reaches(area, victim, at)) ||
        !check(at, () => canSee(map, area.pos, victim, []))
      )
        log("blast", a.id, at);
    } else {
      const blind =
        e.throughSmoke &&
        round.actions?.some(
          (s) =>
            s.id === a.id &&
            s.at === at &&
            s.smoke &&
            s.target === b.id &&
            s.to &&
            distance(s.to, victim) <= 1.7,
        );
      if (!check(at, () => canSee(map, shooter, victim, blind ? [] : smoke(at)))) log("ray", a.id, at);
    }
  }
  const kits = new Map(),
    weapons = new Map();
  for (const a of round.actions ?? []) {
    if (round.rules17) {
      if (a.kind === "drop") weapons.set(a.index, { ...a });
      if (a.kind === "denyWeapon" && weapons.has(a.index)) weapons.get(a.index).pos = a.pos;
      if (a.kind === "pickup") {
        const drop = weapons.get(a.index),
          actor = byId.get(a.id);
        const pos = actor && positionAt(actor, a.at);
        if (
          !drop ||
          !pos ||
          actor.death < a.at ||
          drop.id !== a.from ||
          drop.weapon !== a.weapon ||
          drop.ammo?.[0] !== a.rounds ||
          drop.ammo?.[1] !== a.remaining ||
          !check(
            a.at,
            () =>
              distance(pos, drop.pos) <= 7.01 &&
              sameGround(map, pos, drop.pos) &&
              clearLine(map, pos, drop.pos) &&
              route(map, pos, drop.pos).length <= 10.01,
          )
        )
          log("weaponPickup", a.id, a.at);
        weapons.delete(a.index);
      }
    }
    if (a.kind === "kitDrop") kits.set(a.kitId, a.pos);
    if (a.kind === "kitPickup" || a.kind === "recoverC4") {
      const actor = byId.get(a.id);
      const kit = a.kind === "kitPickup";
      const pos = kit ? kits.get(a.kitId) : a.pos;
      if (
        !actor ||
        actor.death <= a.at ||
        (actor.side === "CT") !== kit ||
        !pos ||
        !check(a.at, () => canPickUp(map, positionAt(actor, a.at), pos, kit ? 6 : 8))
      )
        log("pickup", a.id, a.at);
      if (kit) kits.delete(a.kitId);
    }
    if (a.kind === "prefire" && a.ray && a.damage) {
      const victim = byId.get(a.target);
      if (!victim || checkBlindRay(map, a.from, a.to, positionAt(victim, a.at), a.ray) !== a.part)
        log("prefireRay", a.id, a.at);
    }
    if (a.kind !== "shot") continue;
    const from = byId.get(a.id),
      to = byId.get(a.target);
    const tick = a.tick ?? Math.ceil(a.at / step) * step;
    if (round.rules16 && from && to) {
      const pos = positionAt(from, tick),
        target = positionAt(to, tick);
      if (!replaySees(round, from, pos, target, tick)) log("view", a.id, tick);
      const mates = tracks
        .filter((t) => t !== from && t.side === from.side && t.death > tick)
        .map((t) => ({ p: { alive: true }, pos: positionAt(t, tick) }));
      if (
        obstruction(map, { pos }, target, mates) &&
        !(
          round.rules17 &&
          a.lateStop &&
          round.actions.some((e) => e.kind === "lateStop" && e.id === a.id && e.at === tick)
        )
      )
        log("friendly", a.id, tick);
    }
    if (
      !from ||
      !to ||
      tick > Math.min(from.death, to.death) ||
      !check(tick, () => canSee(map, positionAt(from, tick), positionAt(to, tick), smoke(tick)))
    )
      log("shot", a.id, tick);
    else if (a.ray) {
      // Reconstruct from the displayed positions, independent of the original bot objects.
      const gun = loadGun(a.weapon);
      const { x, z } = a.ray;
      const part = check(tick, () =>
        resolveRay(map, positionAt(from, tick), positionAt(to, tick), x, z, gun, true, !!a.preference),
      );
      if (
        !Number.isFinite(x + z) ||
        part !== a.part ||
        !!gun.throughCover !== !!a.throughCover ||
        Boolean(a.damage || (a.stoppedBy && a.impacts?.some((i) => i.id === a.stoppedBy))) !== Boolean(part)
      )
        log("bulletRay", a.id, tick);
    }
  }
  for (const t of tracks) {
    let previous = t.start,
      until = 0;
    for (const leg of t.legs) {
      const a = walk(leg.full, leg.offset),
        b = walk(leg.full, leg.offset + leg.path.length);
      if (
        leg.from < until ||
        leg.pace > speed + 0.01 ||
        leg.duration < 0 ||
        leg.until > t.death ||
        distance(previous, a) > 1 ||
        previous.level !== a.level
      )
        log("route", t.id, leg.from);
      if (leg.duration > 7 && leg.path.length > 90 && distance(a, b) < 10 && a.level === b.level)
        log("detour", t.id, leg.from, true);
      const { nodes, lengths } = leg.full;
      for (let i = 1; i < nodes.length; i++) {
        if (lengths[i] <= leg.offset || lengths[i - 1] >= leg.offset + leg.path.length) continue;
        if (graph.links.get(cell(nodes[i - 1])) === cell(nodes[i])) continue;
        const lo = Math.max(leg.offset, lengths[i - 1]),
          hi = Math.min(lengths[i], leg.offset + leg.path.length);
        for (let d = lo; d < hi; d += 2) {
          if (!graph.open[cell(walk(leg.full, d))]) {
            log("wall", t.id, leg.from + (d - leg.offset) / leg.pace);
            break;
          }
        }
      }
      previous = b;
      until = leg.until;
    }
    const finish = Math.min(round.endedAt, t.death);
    // Holds with an aim change, gunfire or an objective are intentional.
    if (
      finish - until > 28 &&
      t.legs.at(-1)?.stage !== "save" &&
      !t.looks.some((l) => l.at > until + 2) &&
      !round.actions?.some((a) => a.id === t.id && a.at > until && a.kind === "shot") &&
      !round.timeline.some((e) => e.actorId === t.id && e.elapsed > until)
    )
      log("idle", t.id, until, true);
  }
  return issues;
}
