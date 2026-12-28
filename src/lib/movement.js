import { clearLine, distance, location, mapLayout, nearestLane, point, route, spawn, walk } from "./navigation.js";
import { availableAngles } from "./contacts.js";
import { random } from "./simulationRandom.js";

export const step = 0.25;
export const isFire = (e) => e.grenade === "incendiary" || e.grenade === "molotov";

export function covered(a, b, smoke) {
  const p = smoke.pos;
  if (a.level !== p.level) return false;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return distance(p, { x: a.x + dx * t, y: a.y + dy * t }) <= smoke.radius;
}

export function canSee(map, a, b, clouds) {
  return a.level === b.level && !clouds.some((e) => covered(a, b, e)) && clearLine(map, a, b);
}

// Only labels come from the region catalogue. Combat and the radar use
// the actual intersection of the two paths, including the floor.
const labels = new Map();
export function sightline(map, t, ct, at, planted, target) {
  let best,
    score = Infinity;
  for (const site of ["Mid", "A", "B"]) {
    for (const angle of availableAngles(map, site, at, planted)) {
      if (!labels.has(angle))
        labels.set(angle, {
          T: location(map, angle.T, site, "label"),
          CT: location(map, angle.CT, site, "label"),
        });
      const pair = labels.get(angle);
      const cost =
        distance(t, pair.T) +
        distance(ct, pair.CT) +
        (t.level === pair.T.level ? 0 : 500) +
        (ct.level === pair.CT.level ? 0 : 500) +
        (planted && site !== target ? 100 : 0);
      if (cost < score) {
        best = { site, angle };
        score = cost;
      }
    }
  }
  return best;
}

function offset(map, p, r, angle) {
  return nearestLane(map, {
    x: p.x + (Math.cos(angle) * r) / 500,
    y: p.y + (Math.sin(angle) * r) / 500,
    level: p.level,
  });
}

export function formation(map, teams, lanes, target, opening, executeAt, probe) {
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
      const start = spawn(map, state.side, slot);
      const angle = rank * 2.35 + random() * 1.9;
      let anchor = offset(map, point(layout[lane][ct ? 1 : 0]), (ct ? 22 : 13) + random() * 9, angle);
      // On Nuke the hut and lobby are a single connected radar shape.
      // Stage on the safe side of each entrance before calling the peek.
      if (map === "Nuke" || (!ct && ["Inferno", "Ancient", "Anubis"].includes(map))) {
        const path = route(map, start, anchor);
        anchor = nearestLane(map, walk(path, Math.max(0, path.length - (map === "Nuke" ? 35 : 17))));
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
        p,
        side: state.side,
        team,
        ct,
        lane,
        start,
        pos: start,
        anchor,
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
    const candidates = bots.filter((b) => b.ct === ct && b.lane === probe);
    const weight = (b) =>
      (b.p.missedPicks >= 2 ? 0.35 : 1) *
      (b.p.role === "Entry Fragger" && !ct ? 2 : 1) *
      (b.p.entry + b.p.gameSense + 1);
    let roll = random() * candidates.reduce((n, b) => n + weight(b), 0);
    const lead = candidates.find((b) => (roll -= weight(b)) < 0);
    if (!lead) continue;
    lead.peek = Math.max(8, opening - 5);
    lead.probe = point(layout[probe][ct ? 0 : 1]);
  }
  return { bots, site };
}

// Each uninterrupted section stores just a path command. Stops, new orders
// and deaths close that command, so observers never interpolate past a fight.
export function order(map, b, stage, goal, pace) {
  if (b.stage === stage) return;
  b.stage = stage;
  b.leg = null;
  b.path = route(map, b.pos, goal);
  b.offset = 0;
  b.pace = pace * b.speed;
}
export function hold(b) {
  b.leg = null;
}

export function advance(map, b, at, fire, enemies) {
  if (!b.path || b.offset >= b.path.length) return;
  const next = Math.min(
    b.path.length,
    b.leg ? b.leg.offset + (at + step - b.leg.from) * b.pace : b.offset + step * b.pace,
  );
  const pos = walk(b.path, next);
  // Do not let opponents pass through one another inside a smoke.
  if (
    enemies.some(
      (o) =>
        o.p.alive &&
        o.pos.level === pos.level &&
        distance(pos, o.pos) < 15 &&
        distance(pos, o.pos) < distance(b.pos, o.pos) &&
        clearLine(map, pos, o.pos),
    )
  ) {
    hold(b);
    return;
  }
  for (const e of fire) {
    if (
      pos.level === e.pos.level &&
      distance(pos, e.pos) < e.radius &&
      distance(pos, e.pos) <= distance(b.pos, e.pos)
    ) {
      hold(b);
      return;
    }
  }
  if (!b.leg) {
    b.leg = {
      from: at,
      until: at,
      start: b.path.nodes[0],
      end: b.path.nodes.at(-1),
      offset: b.offset,
      pace: b.pace,
    };
    b.moves.push(b.leg);
  }
  b.leg.until = at + step;
  b.pos = pos;
  b.offset = next;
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
      order(map, b, stage, pos, b.ct ? 0.33 : 0.39);
    }
  }
}

export function buildMovement(round) {
  const site = location(round.mapName, "site", round.plantSite, "plant");
  const tracks = [];
  for (const team of ["teamA", "teamB"]) {
    const side = round.sides[team];
    for (const [slot, p] of round.startLoadouts[team].entries()) {
      const death = round.timeline.find((e) => e.kind === "kill" && e.victimId === p.id)?.elapsed ?? Infinity;
      const legs = (round.orders?.[p.id] ?? []).map((command) => {
        const path = route(round.mapName, command.start, command.end);
        const duration = command.until - command.from;
        const length = Math.min(path.length - command.offset, command.pace * duration);
        return { ...command, full: path, path: { ...path, length }, duration };
      });
      tracks.push({
        id: p.id,
        team,
        side,
        number: tracks.length + 1,
        death,
        legs,
        start: spawn(round.mapName, side, slot),
      });
    }
  }
  const plant = round.timeline.find((e) => e.bombPlanted);
  return { tracks, site, plant, possession: round.possession ?? [] };
}

export function positionAt(track, elapsed) {
  const leg = track.legs.findLast((l) => l.from <= elapsed);
  if (!leg) return track.start;
  return walk(leg.full, leg.offset + leg.pace * (Math.min(elapsed, leg.until) - leg.from));
}
