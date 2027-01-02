import { reaches, smokeChord } from "./footprint.js";
import { bumps, queueStep, sidePath } from "./spacing.js";
import { obstacle, openPortal } from "./portals.js";
import { legacyGeometry, withLegacyGeometry, geometry11, withGeometry11, geometry12, withGeometry12 } from "./geometry.js";
import { stride } from "./locomotion.js";
import {
  clearLine,
  distance,
  location,
  mapLayout,
  nearestLane,
  point,
  route,
  spawn,
  walk,
} from "./navigation.js";

import { classic, elevation, sameGround, withClassicTerrain } from "./terrain.js";
import { MAP_ZONES } from "./contacts.js";
import { random } from "./simulationRandom.js";

export const step = 0.25;
export const isFire = (e) => e.grenade === "incendiary" || e.grenade === "molotov";

export function covered(a, b, smoke, map) {
  const p = smoke.pos;
  if (a.level !== p.level || (classic && !!a.under === !!b.under && !!a.under !== !!p.under)) return false;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const projection = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const t = !map || classic ? Math.min(1, Math.max(0, projection)) : projection;
  const gap = distance(p, { x: a.x + dx * t, y: a.y + dy * t });
  if (gap > smoke.radius) return false;
  if (!map || classic) return true;
  // Intersect the horizontal chord of the smoke with the vertical ray.
  // Testing just its midpoint misses shots grazing the cloud on a ramp.
  const half = dx || dy ? Math.sqrt((smoke.radius ** 2 - gap ** 2) / ((dx * dx + dy * dy) * 500 ** 2)) : 1;
  if (t + half < 0 || t - half > 1) return false;
  const z = elevation(map, a) + 64 - elevation(map, p);
  const dz = elevation(map, b) - elevation(map, a);
  if (smoke.cells) return smokeChord(smoke, a, b, Math.max(0, t - half), Math.min(1, t + half), z, dz);
  const enter = z + dz * Math.max(0, t - half),
    exit = z + dz * Math.min(1, t + half);
  return Math.max(enter, exit) >= -4 && Math.min(enter, exit) <= 144;
}

export function canSee(map, a, b, clouds) {
  return a.level === b.level && !clouds.some((e) => covered(a, b, e, map)) && clearLine(map, a, b);
}

function offset(map, p, r, angle) {
  return nearestLane(map, {
    x: p.x + (Math.cos(angle) * r) / 500,
    y: p.y + (Math.sin(angle) * r) / 500,
    level: p.level,
  });
}

export function formation(map, teams, lanes, target, opening, executeAt, probe, starts, opener) {
  const layout = mapLayout(map);
  const site = location(map, "site", target, "plant");
  const bots = [];
  for (const [team, state] of Object.entries(teams)) {
    const ct = state.side === "CT";
    const ranks = {};
    for (const [slot, p] of state.players.entries()) {
      const lane = lanes[p.id],
        rank = ranks[lane] ?? 0;
      ranks[lane] = rank + 1;
      const start = starts?.[p.id] ?? spawn(map, state.side, slot);
      const angle = rank * 2.35 + random() * 1.9;
      let anchor = offset(map, point(layout[lane][ct ? 1 : 0]), (ct ? 22 : 13) + random() * 9, angle);
      // On Nuke the hut and lobby are a single connected radar shape.
      // Stage on the safe side of each entrance before calling the peek.
      if (map === "Nuke" || (!ct && ["Inferno", "Ancient", "Anubis"].includes(map))) {
        const path = route(map, start, anchor);
        anchor = nearestLane(
          map,
          walk(path, Math.max(0, path.length - (map === "Nuke" ? (ct ? 35 : 53) : 17))),
        );
      }
      // A ramp defender and a lower-site anchor cover different floors.
      // Both assignments are fixed before the T call and can rotate on info.
      if (map === "Nuke" && ct) {
        if (lane === "B") anchor = nearestLane(map, rank ? point([284, 184]) : point([298, 260], "lower"));
        if (lane === "A") anchor = nearestLane(map, rank ? point([294, 275]) : point([267, 241]));
      }
      const assignment = p.positions?.[map]?.[state.side];
      const assigned =
        assignment === lane || MAP_ZONES[map]?.[lane]?.some((z) => assignment === lane + "/" + z);
      if (assigned && assignment !== lane) {
        const goal = nearestLane(map, location(map, assignment.slice(lane.length + 1), lane, p.id));
        const approach = route(map, start, goal);
        // Keep T staging points on the approach until the execute call.
        const limit = route(map, start, nearestLane(map, point(layout[lane][0]))).length + 18;
        anchor = ct ? goal : walk(approach, Math.min(limit, approach.length));
      }
      const hold = offset(map, site, 30 + random() * 23, angle + (ct ? Math.PI : 0));
      const support = offset(map, site, 14 + rank * 3, slot * 2.4 + (ct ? Math.PI : 0));
      const lag = ct
        ? lane === target
          ? -3 + rank
          : lane === "Mid"
            ? 6
            : 12 + rank * 4
        : p.role === "Entry Fragger"
          ? -5
          : p.role === "Lurker"
            ? 4
            : rank * 1.5 - 2;
      bots.push({
        id: p.id,
        rank,
        memory: new Map(),
        radio: [],
        looks: [],
        p,
        side: state.side,
        team,
        ct,
        lane,
        start,
        pos: start,
        anchor,
        assigned,
        practice: state.team.report?.experience?.[[p.id, map, state.side].join("/")] ?? 0,
        hold,
        support,
        release: executeAt + lag + (ct && lane !== target && map === "Overpass" ? 5 : 0),
        peek: Infinity,
        stage: "",
        nextStep: 0,
        ready: 0,
        moves: [],
        speed: layout.speed,
      });
    }
  }
  // A single pair contests the opening lane. This is an order to peek,
  // never a guaranteed frag. Other players may intercept them on the way.
  for (const ct of [true, false]) {
    // A defender probes his own lane independently of the T call.
    const lane = ct ? (random() < 0.58 ? "Mid" : random() < 0.5 ? "A" : "B") : probe;
    const candidates = bots.filter((b) => b.ct === ct && b.lane === lane && !b.assigned);
    const weight = (b) =>
      (b.p.missedPicks >= 2 ? 0.35 : 1) *
      (b.p.role === "Entry Fragger" && !ct ? 2 : 1) *
      (b.p.entry + b.p.gameSense + 1);
    let roll = random() * candidates.reduce((n, b) => n + weight(b), 0);
    const lead =
      (!ct && candidates.find((b) => b.id === opener)) || candidates.find((b) => (roll -= weight(b)) < 0);
    if (!lead) continue;
    lead.peek = Math.max(8, opening - (starts && ["Anubis", "Overpass"].includes(map) ? 10 : 5));
    lead.probe = nearestLane(map, point(layout[lane][ct ? 0 : 1]));
  }
  return { bots, site };
}

// Each uninterrupted section stores just a path command. Stops, new orders
// and deaths close that command, so observers never interpolate past a fight.
export function order(map, b, stage, goal, pace) {
  if (b.stage === stage) return;
  b.stage = stage;
  b.leg = null;
  b.path =
    stage === "clearLanding" && b.makeRoom?.origin === b.pos
      ? sidePath(b.pos, goal)
      : route(map, b.pos, goal);
  b.offset = 0;
  b.pace = pace * b.speed;
}
export function hold(b) {
  b.leg = null;
}

// Nuke links have no intermediate playable floor. If two players are
// physically blocking opposite ends, one must step away from the mouth
// before the other can finish the transition. No sight or radio call
// crosses the floor. A stationary guard is never displaced by this rule.
function yieldLanding(map, b, other, at) {
  b.blockedLink = { at, by: other.id };
  if (other.blockedLink?.by !== b.id || at - other.blockedLink.at > step || at < other.makeRoom?.until)
    return;
  for (let i = 0; i < 8; i++) {
    const yaw = (b.facing?.yaw ?? 0) + Math.PI + (i * Math.PI) / 4;
    const goal = nearestLane(map, {
      ...b.pos,
      x: b.pos.x + 0.024 * Math.cos(yaw),
      y: b.pos.y + 0.024 * Math.sin(yaw),
    });
    const gap = distance(b.pos, goal);
    if (gap < 8 || gap > 16 || !sameGround(map, b.pos, goal) || !clearLine(map, b.pos, goal)) continue;
    const path = route(map, b.pos, goal);
    if (path.length > 18 || path.nodes.some((p) => p.level !== b.pos.level)) continue;
    b.makeRoom = { goal, until: at + 2 };
    b.blockedLink = null;
    return;
  }
}

export function advance(map, b, at, fire, enemies, clouds = [], allies = [], step = 0.25) {
  if (!b.path || b.offset >= b.path.length) return;
  const requested =
    (b.pro ? Math.min(b.pace * (at < b.swingUntil ? 1.18 : at < b.slowUntil ? 0.72 : 1), b.speed) : b.pace) *
    (at < b.taggedUntil ? 0.45 : 1);
  const pace = b.motor
    ? stride(b, at, at < b.sprintUntil && !(at < b.taggedUntil) ? b.speed : requested, step)
    : requested;
  if (b.leg && b.leg.pace !== pace) hold(b);
  const next = Math.min(
    b.path.length,
    b.leg ? b.leg.offset + (at + step - b.leg.from) * pace : b.offset + step * pace,
  );
  const pos = walk(b.path, next);
  if (b.physical) {
    const panel = obstacle(map, b.pos, pos, true);
    if (panel) {
      openPortal(panel, b.id, at, b.reports, panel[1] === "door" ? "use" : "break");
      b.pendingCue = "breach";
      b.gun.next = Math.max(b.gun.next, at + step);
      hold(b);
      return;
    }
  }
  // At a vertical link the two landings may have identical XY. A change
  // of floor still closes the distance, even when both 2D distances are 0.
  const landing = b.habits && b.pos.level !== pos.level;
  if (
    b.live &&
    (queueStep(map, b, pos, allies, at) ||
      enemies.some((o) => o.p.alive && bumps(map, b.pos, pos, o.pos, (b.speed * 32) / 250)))
  ) {
    if (landing) {
      const other = enemies.find((o) => o.p.alive && o.pos.level === pos.level && distance(o.pos, pos) < 6);
      if (other) yieldLanding(map, b, other, at);
    }
    hold(b);
    return;
  }
  if (landing && allies.some(o => o !== b && o.p.alive && o.pos.level === pos.level &&
      distance(pos, o.pos) < 5 && clearLine(map, pos, o.pos))) {
    hold(b);
    return;
  }
  // Do not let opponents pass through one another inside a smoke.
  const blocker = enemies.find(
    (o) =>
      o.p.alive &&
      o.pos.level === pos.level &&
      distance(pos, o.pos) < 15 &&
      (landing || distance(pos, o.pos) < distance(b.pos, o.pos)) &&
      clearLine(map, pos, o.pos) &&
      // At a blind corner the next step can be the first visible one.
      // Stopping on the hidden side would deadlock both actors indefinitely.
      !(
        b.style &&
        distance(pos, o.pos) >= 5 &&
        !clearLine(map, b.pos, o.pos) &&
        canSee(map, pos, o.pos, clouds)
      ),
  );
  if (blocker) {
    if (b.motor && b.pos.level !== pos.level) yieldLanding(map, b, blocker, at);
    hold(b);
    return;
  }
  for (const e of fire) {
    if (
      sameGround(map, pos, e.pos) &&
      distance(pos, e.pos) < e.radius &&
      (!e.cells || reaches(e, pos, at)) &&
      distance(pos, e.pos) <= distance(b.pos, e.pos)
    ) {
      hold(b);
      return;
    }
  }
  if (!b.leg) {
    b.leg = {
      stage: b.stage,
      ...(b.path.direct ? { direct: true } : {}),
      from: at,
      until: at,
      start: b.path.nodes[0],
      end: b.path.nodes.at(-1),
      offset: b.offset,
      pace,
    };
    b.moves.push(b.leg);
  }
  if (b.path.direct && !b.makeRoom.reported) {
    b.makeRoom.reported = true;
    b.reports.push({ kind: "giveWay", id: b.id, to: b.makeRoom.by, at, aim: b.makeRoom.goal });
  }
  b.leg.until = at + step;
  b.pos = pos;
  b.offset = next;
  if (next >= b.path.length) b.leg = null;
}

export function maneuver(map, b, at, stage, destination, pace, roam) {
  if (b.stage !== stage) {
    order(map, b, stage, destination, pace);
    b.nextStep = at + 3 + random() * 4;
  } else if (roam && at >= b.nextStep && b.offset >= b.path.length) {
    b.nextStep = at + 3 + random() * 4;
    const radius = (b.p.roundLoadout.weaponType === "awp" ? 13 : 24) * (0.6 + random() * 0.6);
    const pos = offset(map, destination, radius, random() * 2 * Math.PI);
    if (route(map, b.pos, pos).length < 62) {
      b.stage = "";
      order(map, b, stage, pos, b.defaultPace ?? 0.35);
    }
  }
}

export function buildMovement(round) {
  if (round.geometry12 && !geometry12) return withGeometry12(() => buildMovement(round));
  if (round.geometry11 && !geometry11) return withGeometry11(() => buildMovement(round));
  if (round.legacyGeometry && !legacyGeometry) return withLegacyGeometry(() => buildMovement(round));
  if (round.classic && !classic) return withClassicTerrain(() => buildMovement(round));
  const site = round.plantPoint ?? location(round.mapName, "site", round.plantSite, "plant");
  const tracks = [];
  for (const team of ["teamA", "teamB"]) {
    const side = round.sides[team];
    for (const [slot, p] of round.startLoadouts[team].entries()) {
      const death = round.timeline.find((e) => (e.kind === "kill" || e.fatal) && e.victimId === p.id)?.elapsed ?? Infinity;
      const legs = (round.orders?.[p.id] ?? []).map((command) => {
        const path = command.direct
          ? sidePath(command.start, command.end)
          : route(round.mapName, command.start, command.end);
        const duration = command.until - command.from;
        const length = Math.min(path.length - command.offset, command.pace * duration);
        return { ...command, full: path, path: { ...path, length }, duration };
      });
      tracks.push({
        id: p.id,
        team,
        side,
        ...(round.rules16 && {rules16:true}),
        number: tracks.length + 1,
        death,
        legs,
        lifts: (round.actions ?? []).filter((a) => a.id === p.id && a.height),
        looks: round.looks?.[p.id] ?? [],
        start: round.spawns?.[p.id] ?? spawn(round.mapName, side, slot),
      });
    }
  }
  const plant = round.timeline.find((e) => e.bombPlanted);
  return { tracks, site, plant, possession: round.possession ?? [] };
}

export function raisedPoint(p, event, at) {
  if (event?.top && at >= event.at && at <= event.end) {
    if (at === event.end) return event.from;
    if (at >= event.up && at <= event.down) return event.top;
    const t = Math.max(0, Math.min(1, Math.min(at - event.at, event.cancelled ? 1 : event.end - at) / 0.5));
    const k = Math.max(0, t * 2 - 1);
    const { from, top } = event;
    return {
      ...from,
      x: from.x + (top.x - from.x) * k,
      y: from.y + (top.y - from.y) * k,
      lift: event.rise * Math.min(1, 4 * t * (1 - t) + t * t) + k * (event.height - event.rise),
    };
  }
  const t = (at - (event?.at ?? 0)) / 0.75;
  const height =
    event && event.at <= at && at < event.end
      ? event.kind === "jump"
        ? 4 * t * (1 - t) * event.height
        : event.height
      : 0;
  if (height) return { ...p, lift: height };
  if (!p.lift) return p;
  const { lift, ...ground } = p;
  return ground;
}
export function positionAt(track, elapsed) {
  return raisedPoint(
    groundAt(track, elapsed),
    track.lifts?.find((a) => a.at <= elapsed && elapsed < a.end),
    elapsed,
  );
}
function groundAt(track, elapsed) {
  const leg = track.legs.findLast((l) => l.from <= elapsed);
  if (!leg) return track.start;
  return walk(leg.full, leg.offset + leg.pace * (Math.min(elapsed, leg.until) - leg.from));
}
