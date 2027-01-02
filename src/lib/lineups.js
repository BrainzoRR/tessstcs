import { tournament } from "./proSamples.js";
import { geometry11, geometry12, legacyGeometry } from "./geometry.js";
import { lob } from "./ballistics.js";
import { classic } from "./terrain.js";
import records from "./throws.json" with { type: "json" };
import { distance, point, nearestLane, clearLine, route, walk } from "./navigation.js";
import { canSee } from "./movement.js";
import { calloutAt } from "./contacts.js";

import Mirage from "./demo-data/Mirage.json" with { type: "json" };
import Dust from "./demo-data/Dust.json" with { type: "json" };
import Anubis from "./demo-data/Anubis.json" with { type: "json" };
import Ancient from "./demo-data/Ancient.json" with { type: "json" };
import Nuke from "./demo-data/Nuke.json" with { type: "json" };
import Inferno from "./demo-data/Inferno.json" with { type: "json" };
import Overpass from "./demo-data/Overpass.json" with { type: "json" };
const additions = { Mirage, Dust, Anubis, Ancient, Nuke, Inferno, Overpass };
const indexByMap = new Map();
const currentSnaps = new WeakMap(),
  classicSnaps = new WeakMap();
const v11Snaps = new WeakMap(),
  v12Snaps = new WeakMap(),
  legacySnaps = new WeakMap();
// Append-only ordering preserves v4 references into the first recording.
export const demos = records;
const catalog = new Map();
export function library(map) {
  if (!catalog.has(map))
    catalog.set(
      map,
      [records[map], ...(additions[map] ?? [])]
        .filter(Boolean)
        .flatMap((record) =>
          (record.throws ?? JSON.parse(record.paths)).map(
            ([grenade, side, lower, x, y, u, v, flight, time, round, tick, ...arc], index) => {
              const level = lower ? "lower" : "upper";
              const start = point([x, y], level),
                end = point([u, v], level);
              return {
                grenade,
                ct: side === 3,
                start,
                end,
                flight,
                time,
                round,
                tick,
                index,
                arc,
                source: record.source,
              };
            },
          ),
        )
        .map((l, index) => ({ ...l, index })),
    );
  return catalog.get(map);
}
export function trace(map, e) {
  if (e.arc)
    return [
      e.origin,
      ...e.arc.map(([x, y, z]) => ({ x: x / 5000, y: y / 5000, z, level: e.pos.level })),
      e.pos,
    ];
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
// End-point buckets cap the cost of matching larger libraries. Search
// adjacent bins too, then apply exact floor, release and landing checks.
function candidates(map, ct, type, goal) {
  if (!indexByMap.has(map)) {
    const bins = new Map();
    for (const l of library(map)) {
      const key = [l.ct, l.grenade, l.end.level, Math.floor(l.end.x * 8), Math.floor(l.end.y * 8)].join("/");
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(l);
    }
    indexByMap.set(map, bins);
  }
  const lines = [],
    x = Math.floor(goal.x * 8),
    y = Math.floor(goal.y * 8);
  for (let i = x - 1; i <= x + 1; i++)
    for (let j = y - 1; j <= y + 1; j++) {
      const bin = indexByMap.get(map).get([ct, type, goal.level, i, j].join("/"));
      if (bin) lines.push(...bin);
    }
  return lines;
}
// clean-v1 records the two endpoints, not the intervening flight. These
// references have a separate index to preserve archived demo trajectories.
const pairs = new Map();
export function tournamentThrows(map) {
  if (!pairs.has(map))
    pairs.set(
      map,
      (tournament[map]?.throws ?? []).map(
        ([grenade, ct, lower, x, y, u, v, flight, time, round, match, count], sample) => {
          const level = lower ? "lower" : "upper";
          return {
            sample,
            grenade,
            ct: !!ct,
            start: point([x, y], level),
            end: point([u, v], level),
            flight,
            time,
            round,
            match,
            count,
          };
        },
      ),
    );
  return pairs.get(map);
}
function sampleThrow(map, squad, ct, type, goal, at, limit) {
  const options = [];
  for (const line of tournamentThrows(map)) {
    if (line.ct !== ct || line.grenade !== type || line.end.level !== goal.level) continue;
    const miss = distance(goal, line.end);
    if (miss > (type === "flash" ? 56 : 40)) continue;
    for (const actor of squad) {
      if (!actor.tournament || actor.pos.under || actor.pos.level !== line.start.level) continue;
      const gap = distance(actor.pos, line.start);
      if (gap > 26) continue;
      const cost =
        gap * 1.6 +
        miss +
        Math.min(16, Math.abs(at - line.time) * 0.3) -
        actor.p.utility * 0.3 -
        Math.log2(line.count) * 1.5;
      if (cost >= limit) continue;
      const start = nearestLane(map, line.start);
      if (distance(start, line.start) > 9 || !clearLine(map, actor.pos, start)) continue;
      options.push({ actor, line, cost });
    }
  }
  options.sort((a, b) => a.cost - b.cost);
  for (const { actor, line } of options.slice(0, 3)) {
    const path = lob(map, actor, line.end, type, line.flight);
    if (!path || distance(path.pos, line.end) > 16 || path.pos.level !== line.end.level) continue;
    return { actor, ...path, sample: line.sample };
  }
}
export function selectThrow(map, squad, ct, grenade, goal, at, previous) {
  if (!squad.length) return;
  const snapped = classic
    ? classicSnaps
    : legacyGeometry
      ? legacySnaps
      : geometry11
        ? v11Snaps
        : geometry12
          ? v12Snaps
          : currentSnaps;
  const type = grenade === "incendiary" ? "molotov" : grenade;
  let best,
    score = Infinity;
  for (const line of candidates(map, ct, type, goal)) {
    if (line.ct !== ct || line.grenade !== type || line.end.level !== goal.level) continue;
    const offset = distance(goal, line.end);
    if (offset > (type === "flash" ? 62 : 48)) continue;
    for (const actor of squad) {
      const reach = distance(actor.pos, line.start);
      if (reach > 26 || actor.pos.under || actor.pos.level !== line.start.level) continue;
      const linked =
        previous &&
        previous.line.source === line.source &&
        previous.line.round === line.round &&
        previous.line.index !== line.index &&
        at - previous.at <= 5 &&
        Math.abs(line.time - previous.line.time - (at - previous.at)) <= 1.5;
      const cost =
        (linked ? -32 : 0) -
        (actor.traits?.profile === "Facilitator" ? 4 : 0) +
        reach * 1.6 +
        offset +
        Math.min(16, Math.abs(at - line.time) * 0.3) -
        actor.p.utility * 0.3;
      if (cost >= score) continue;
      let path = snapped.get(line);
      if (!path) {
        const start = nearestLane(map, line.start),
          pos = nearestLane(map, line.end);
        path = { start, pos, valid: distance(start, line.start) <= 11 && distance(pos, line.end) <= 16 };
        snapped.set(line, path);
      }
      if (!path.valid || !clearLine(map, actor.pos, path.start)) continue;
      const pos = path.pos;
      best = { actor, pos, lineup: line.index, flight: line.flight, linked: !!linked };
      score = cost;
    }
  }
  if (squad[0].tournament) {
    const paired = sampleThrow(map, squad, ct, type, goal, at, score);
    if (paired) return paired;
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
  if (best?.actor.pro) {
    const flight = lob(map, best.actor, best.pos, type, best.flight);
    if (!flight) return;
    return { ...best, ...flight };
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
    const seconds = b.live
      ? (0.12 + 2.85 * ((1 + dot) / 2) ** 2.4) * Math.max(0.08, 1 - d / 104)
      : (0.25 + 2.55 * Math.max(0, dot)) * Math.max(0.1, 1 - d / 105) * turn;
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
