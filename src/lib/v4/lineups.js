import records from "../throws.json" with { type: "json" };
import { distance, point, nearestLane, clearLine, route, walk } from "./navigation.js";
import { canSee } from "./movement.js";
import { calloutAt } from "../contacts.js";

// The index is local to one map recording. Coordinates use the full overview.
export const demos = records;
const catalog = new Map();
export function library(map) {
  if (!catalog.has(map))
    catalog.set(
      map,
      (records[map]?.throws ?? []).map(
        ([grenade, side, lower, x, y, u, v, flight, time, round, tick, ...arc], index) => {
          const level = lower ? "lower" : "upper";
          const start = point([x, y], level),
            end = point([u, v], level);
          return { grenade, ct: side === 3, start, end, flight, time, round, tick, index, arc };
        },
      ),
    );
  return catalog.get(map);
}
export function trace(map, e) {
  const line = library(map)[e.lineup];
  if (!line) return [e.origin, e.pos];
  const points = [e.origin];
  for (let i = 0; i < 10; i += 2) {
    const t = (i + 2) / 12;
    points.push({
      x: line.arc[i] / 500 + (e.origin.x - line.start.x) * (1 - t) + (e.pos.x - line.end.x) * t,
      y: line.arc[i + 1] / 500 + (e.origin.y - line.start.y) * (1 - t) + (e.pos.y - line.end.y) * t,
    });
  }
  return points.concat(e.pos);
}
export function selectThrow(map, squad, ct, grenade, goal, at) {
  const type = grenade === "incendiary" ? "molotov" : grenade;
  let best,
    score = Infinity;
  for (const line of library(map)) {
    if (line.ct !== ct || line.grenade !== type || line.end.level !== goal.level) continue;
    const offset = distance(goal, line.end);
    if (offset > (type === "flash" ? 62 : 48)) continue;
    for (const actor of squad) {
      const reach = distance(actor.pos, line.start);
      if (reach > 26 || actor.pos.under || actor.pos.level !== line.start.level) continue;
      const cost =
        reach * 1.6 + offset + Math.min(16, Math.abs(at - line.time) * 0.3) - actor.p.utility * 0.3;
      if (cost >= score) continue;
      const start = nearestLane(map, line.start);
      if (distance(start, line.start) > 11 || !clearLine(map, actor.pos, start)) continue;
      const pos = nearestLane(map, line.end);
      if (distance(pos, line.end) > 16) continue;
      best = { actor, pos, lineup: line.index, flight: line.flight };
      score = cost;
    }
  }
  if (best) return best;
  // A modelled short toss must fit in the local corridor. Do not invent a
  // straight flight through a building when the library has no matching throw.
  for (const actor of squad) {
    if (distance(actor.pos, goal) > 145 || actor.pos.level !== goal.level) continue;
    const path = route(map, actor.pos, goal);
    if (path.length > 180) continue;
    for (let back = 0; back <= 44; back += 8) {
      const pos = back ? walk(path, Math.max(0, path.length - back)) : goal;
      if (!clearLine(map, actor.pos, pos, 80, 80)) continue;
      const cost = back * 2 + Math.abs(distance(actor.pos, pos) - 56) * 0.35 - actor.p.utility * 0.42;
      if (cost < score) {
        best = {
          actor,
          pos,
          flight: type === "flash" || type === "he" ? 1.62 : type === "smoke" ? 2.45 : 1.55,
        };
        score = cost;
      }
      break;
    }
  }
  return best;
}
export function activeSmoke(e, at) {
  return (
    e.kind === "smoke" &&
    e.elapsed <= at &&
    at < e.until &&
    !e.gaps?.some(([start, end]) => at >= start && at < end)
  );
}
export function blastFlash(map, event, bots, clouds, at, emit) {
  for (const b of bots) {
    const d = distance(b.pos, event.pos);
    if (!b.p.alive || d > 95 || !canSee(map, b.pos, event.pos, clouds)) continue;
    const yaw = Math.atan2(event.pos.y - b.pos.y, event.pos.x - b.pos.x);
    const dot = Math.cos(yaw - (b.facing?.yaw ?? yaw));
    const friendly = b.ct === event.ct;
    const turn = friendly ? 0.24 : 1;
    const seconds = (0.25 + 2.55 * Math.max(0, dot)) * Math.max(0.1, 1 - d / 105) * turn;
    if (seconds < 0.18 || at + seconds <= (b.blindUntil ?? 0)) continue;
    b.blindUntil = at + seconds;
    b.flasher = friendly ? null : bots.find((o) => o.id === event.actorId)?.p;
    const zone = calloutAt(map, b.pos);
    emit(at, "flash", "FLASH · " + b.p.nickname, {
      actorId: event.actorId,
      victimId: b.id,
      zone: zone.name,
      site: zone.site,
      friendly,
      blindUntil: b.blindUntil,
      thrownAt: event.thrownAt,
    });
  }
}
