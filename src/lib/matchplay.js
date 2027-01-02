import { tournament } from "./proSamples.js";
import arrivals from "./arrivalTimes.json" with { type: "json" };
import { clearLine, distance, mapLayout, nearestLane, point, route, walk } from "./navigation.js";
import { sameGround } from "./terrain.js";
import { random } from "./simulationRandom.js";

const timingRows = (map, side, current) =>
  (current ? tournament[map]?.[side]?.arrivals : arrivals[map]?.[side]) ?? [];

// First visits to 16px sectors. Use a local quantile, never teleport to a sample.
export function arrival(map, side, aim, tempo, current = false) {
  let best,
    score = Infinity;
  for (const [x, y, lower, n, early, median, late] of timingRows(map, side, current)) {
    if (!!lower !== (aim.level === "lower")) continue;
    const d = Math.hypot(aim.x * 500 - x, aim.y * 500 - y);
    const cost = d + 15 / Math.sqrt(n);
    if (d > 25 || cost >= score) continue;
    score = cost;
    best = { n, seconds: tempo > 0.65 ? early : tempo < 0.33 ? late : median };
  }
  return best;
}

// Cache has several bends where simply advancing down the shortest path
// keeps the entry behind cover. Choose an observed opening on this lane.
// Both ends of past duels are usable, independent of the current CT setup.
function cachePeek(b, entry) {
  const choices = [];
  const map = "Cache";
  for (const side of ["CT", "T"])
    for (const [x, y, , u, v, n] of tournament.Cache[side].duels) {
      const [a, c] =
        side === "T"
          ? [
              [x, y],
              [u, v],
            ]
          : [
              [u, v],
              [x, y],
            ];
      if (Math.abs(a[1] - entry.y * 500) > 68 || a[0] >= b.anchor.x * 500 - 9 || a[0] < entry.x * 500 + 15)
        continue;
      const goal = nearestLane(map, point(a)),
        aim = nearestLane(map, point(c));
      const d = distance(goal, b.anchor);
      if (
        d > 92 ||
        distance(point(a), goal) > 6 ||
        distance(point(c), aim) > 6 ||
        distance(aim, goal) < 25 ||
        !sameGround(map, b.anchor, goal) ||
        !clearLine(map, goal, aim)
      )
        continue;
      const cost = d * 0.35 + distance(aim, entry) * 0.65 - 6 * Math.log2(n);
      choices.push({ goal, aim, cost });
    }
  choices.sort((a, b) => a.cost - b.cost);
  return choices.slice(0, 5).find(({ goal }) => route(map, b.anchor, goal).length <= 118);
}

export function approach(map, b, opening, carrier) {
  if (b.assigned || b.waitPush || b.scoped || b.reserveLane || b === carrier) return;
  const road = route(map, b.start, b.anchor);
  const slot = arrival(map, b.side, b.anchor, b.habits.tempo, b.tournament);
  if (slot) {
    const eta = road.length / (b.speed * 0.83);
    b.paceIn = Math.max(0.78, Math.min(0.99, (eta * 0.9) / Math.max(1, Math.min(eta + 1.5, slot.seconds))));
    b.reports.push({ kind: "arrival", id: b.id, at: 0, aim: b.anchor, end: slot.seconds, samples: slot.n });
  }
  if (b.ct || b.rank || b.gun.id === "AWP") return;
  // Take an actual forward angle instead of waiting outside Lobby until
  // the execute. The plan is independent of defenders' spawns or tracks.
  const entry = nearestLane(map, point(mapLayout(map)[b.lane][1]));
  const path = route(map, b.anchor, entry);
  const reach = map === "Nuke" ? (b.lane === "Mid" ? 115 : 85) : 49;
  const duel = b.tournament && map === "Cache" ? cachePeek(b, entry) : undefined;
  const goal = duel?.goal ?? walk(path, Math.min(path.length, reach));
  const window = arrival(map, "T", goal, b.habits.tempo, b.tournament);
  if (!window && (b.tournament || map !== "Cache")) return;
  const eta = route(map, b.anchor, goal).length / (b.speed * 0.83);
  const time = 0.54 * opening + 0.46 * (window?.seconds ?? opening);
  const begin = Math.max(7, Math.min(opening - 1, time - eta));
  if (begin + 2 >= b.release || (!sameGround(map, b.anchor, goal) && map !== "Nuke")) return;
  if (duel) {
    b.watch = duel.aim;
    b.reports.push({ id: b.id, kind: "planPeek", at: 0, end: begin, aim: duel.aim, pos: goal });
  }
  b.peek = begin;
  b.probe = goal;
  b.probeUntil = Math.min(b.release, Math.max(opening + 3, begin + eta + 2));
}

export function firingStyle(b) {
  const s = b.style;
  const control = s.control,
    patience = s.patience;
  const aggression = 0.55 * s.risk + (0.45 * (1 + b.traits.aggression)) / 2;
  const tap = 0.48 * s.precision + 0.29 * patience + 0.23 * (1 - aggression);
  const spray = 0.48 * aggression + 0.32 * control + 0.2 * (1 - patience);
  return spray > 0.68 && spray > tap ? "spray" : tap > 0.65 ? "tap" : "burst";
}

// Compare how close each player is to the edge hiding the opposite shoulder.
// The first obstruction along the grazing ray determines the angular advantage.
export function cornerAdvantage(map, a, b) {
  const gap = distance(a, b);
  if (gap < 14 || a.level !== b.level || !clearLine(map, a, b)) return 0;
  const dx = (b.x - a.x) / gap,
    dy = (b.y - a.y) / gap;
  let edge = 0;
  for (const sign of [-1, 1]) {
    const off = (p) => ({ ...p, x: p.x - sign * dy * 4, y: p.y + sign * dx * 4 });
    // Measure from both ends. Swapping the shooter and target must
    // reverse the sign, including when a second corner hides the first.
    function visibleFraction(from, to) {
      if (clearLine(map, from, off(to))) return 1;
      let left = 0,
        right = 1;
      for (let i = 0; i < 6; i++) {
        const k = (left + right) / 2;
        const mid = { ...from, x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k };
        if (clearLine(map, from, off(mid))) left = k;
        else right = k;
      }
      return left;
    }
    edge += visibleFraction(a, b) - visibleFraction(b, a);
  }
  return Math.max(-1, Math.min(1, edge));
}

export function strafe(map, b, rival, at) {
  if (
    at < (b.nextStrafe ?? 0) ||
    b.gun.reload ||
    b.gun.id === "AWP" ||
    b.pos.under ||
    b.gun.last < at - 0.25 ||
    b.gun.chain < 2
  )
    return;
  b.nextStrafe = at + 1.15;
  if (random() > 0.25 + 0.43 * b.traits.movement) return;
  const yaw = Math.atan2(rival.pos.y - b.pos.y, rival.pos.x - b.pos.x);
  const side = b.lastSide ?? (random() < 0.5 ? 1 : -1);
  for (const dir of [side, -side]) {
    const d = (dir * (b.style.risk > 0.66 ? 12 : 7)) / 500;
    const goal = nearestLane(map, {
      ...b.pos,
      x: b.pos.x - d * Math.sin(yaw),
      y: b.pos.y + d * Math.cos(yaw),
    });
    if (distance(goal, b.pos) < 3 || !sameGround(map, goal, b.pos) || !clearLine(map, b.pos, goal)) continue;
    const path = route(map, b.pos, goal);
    if (path.length > 14 || path.nodes.some((p) => p.level !== b.pos.level)) continue;
    b.lastSide = -dir;
    b.stepOut = at;
    b.strafe = { goal, until: at + 0.5 };
    b.reports.push({ kind: "strafe", id: b.id, at, aim: goal });
    return;
  }
}

export function prepareFake(map, squad, carrier, fake, target, executeAt, throws, actions) {
  if (!fake) return;
  const decoys = squad.filter((b) => !b.assigned && b !== carrier && b.lane === fake).slice(0, 2);
  if (decoys.length < 2) return;
  const begin = Math.max(7, executeAt - 14);
  for (const [index, b] of decoys.entries()) {
    const path = route(map, b.anchor, nearestLane(map, point(mapLayout(map)[fake][1])));
    const goal = walk(path, Math.min(path.length, index ? 37 : 57));
    b.fakeMove = { begin: begin + index * 0.5, until: executeAt - 3, goal };
    b.release = executeAt + index * 1.25;
    b.peek = Infinity;
    b.quiet = false;
    const type = b.p.roundLoadout.utilityItems.includes("flash") ? "flash" : "smoke";
    throws.push([begin + 2 + index * 2, false, type, goal, fake, b.id, null, true]);
  }
  for (const b of squad)
    if (!decoys.includes(b) && !b.assigned) {
      b.quiet = true;
      b.release = Math.max(executeAt - 1, b.release);
      b.peek = Infinity;
      b.waitSignal = true;
    }
  throws.sort((a, b) => a[0] - b[0]);
  actions.push({
    kind: "fakePlan",
    id: decoys[0].id,
    to: decoys[1].id,
    at: 0,
    lane: fake,
    end: executeAt - 3,
  });
  return { begin, until: executeAt - 3, fake, target };
}

export function callHit(squad, plan, at, actions) {
  if (!plan || plan.called || at < plan.begin + 3) return;
  const igl = squad.find((b) => b.p.alive && b.p.isCaptain);
  const contact =
    igl &&
    [...igl.memory.values()].filter((f) => f.kind === "visual" && f.lane === plan.fake && at - f.at <= 4);
  if (at < plan.until && !(contact?.length >= 2)) return;
  plan.called = true;
  for (const b of squad) {
    if (b.waitSignal) {
      b.waitSignal = false;
      b.release = Math.min(b.release, at + 1.25 + 0.4 * b.rank);
      b.quiet = false;
    }
    if (b.fakeMove) b.fakeMove.until = at;
  }
  actions.push({
    kind: "fakeGo",
    at,
    id: igl?.id ?? squad.find((b) => b.p.alive)?.id,
    lane: plan.target,
    confirmed: contact?.length >= 2,
  });
}

export function counterPlayer(history, plan) {
  const reports = (history ?? [])
    .slice(-5)
    .map((h) => h.duelist)
    .filter(Boolean);
  for (const f of reports.slice().reverse()) {
    const repeat = reports.filter(
      (o) =>
        o.id === f.id &&
        o.lane === f.lane &&
        o.pos.level === f.pos.level &&
        distance(o.pos, f.pos) < 29 &&
        Math.abs(o.at - f.at) < 12,
    );
    if (repeat.length < 2 || !history.slice(-2).some((h) => h.duelist?.id === f.id)) continue;
    plan.rival = { ...f, count: repeat.length };
    return;
  }
}
export function punish(squad, plan, throws, actions, carrier) {
  const r = plan.rival;
  if (!r) return;
  const pair = squad.filter(
    (b) => !b.assigned && b !== carrier && b.lane === r.lane && !b.waitSignal && !b.fakeMove,
  );
  if (!pair.length) return;
  const first = pair[0],
    mate = pair[1];
  first.watch = r.pos;
  first.learned = r;
  first.peek = Infinity;
  if (mate) {
    mate.watch = r.pos;
    mate.learned = r;
    mate.counterBuddy = first;
  }
  const flash = pair.find((b) => b.p.roundLoadout.utilityItems.includes("flash"));
  if (flash) throws.push([Math.max(5, r.at - 2), first.ct, "flash", r.pos, r.lane, flash.id, null, true]);
  throws.sort((a, b) => a[0] - b[0]);
  actions.push({
    kind: "rivalRead",
    at: 0,
    id: first.id,
    to: mate?.id,
    lane: r.lane,
    aim: r.pos,
    target: r.id,
  });
}

export function clutchCover(map, b, site, at, remaining, task, actions) {
  const facts = [...b.memory.values()].filter(
    (f) => f.pos?.level === b.pos.level && at - f.at <= 5 && f.kind !== "grenade",
  );
  if (!facts.length || b.urgent || at < b.isolate?.until) return false;
  const post = !b.ct && task === 0;
  let best;
  for (let i = 0; i < 12; i++) {
    const yaw = (Math.PI * i) / 6;
    const pos = nearestLane(map, {
      ...b.pos,
      x: b.pos.x + 0.034 * Math.cos(yaw),
      y: b.pos.y + 0.034 * Math.sin(yaw),
    });
    if (!sameGround(map, b.pos, pos) || !clearLine(map, b.pos, pos)) continue;
    const angles = facts.filter((f) => clearLine(map, pos, f.pos)).length;
    if (angles > 1 || (!post && angles !== 1)) continue;
    const path = route(map, b.pos, pos);
    if (path.length > 24 || path.length < 5) continue;
    const returnTime = route(map, pos, site).length / (b.speed * 0.79);
    if (!post && remaining < task + returnTime + path.length / b.speed + 2) continue;
    if (post && (!clearLine(map, pos, site) || distance(pos, site) > 82)) continue;
    const score = (post ? -angles : angles) * 30 - path.length - (post ? 0 : returnTime * 3);
    if (!best || best.score < score) best = { score, goal: pos };
  }
  if (!best) return false;
  b.isolate = { goal: best.goal, until: at + (post ? 2.75 : 1.75) };
  actions.push({ at, id: b.id, kind: post ? "playClock" : "isolate", aim: best.goal });
  return true;
}

// A remembered angle or common enemy crossing, chosen with no enemy list.
export function speculativeAim(map, b, clouds, at, site) {
  if (at < b.nextScan) return;
  b.nextScan = at + 0.5;
  if (!b.ct && at >= b.deny?.from && at < b.deny.until)
    return { kind: "visual", pos: site, read: true, at, cue: "defuse" };
  if (
    b.learned &&
    Math.abs(at - b.learned.at) < 4 &&
    distance(b.pos, b.learned.pos) < 88 &&
    clearLine(map, b.pos, b.learned.pos)
  )
    return { kind: "visual", pos: b.learned.pos, read: true, at, cue: "rival" };
  if (!b.facing || !clouds.length || b.gun.rounds < 9 || at < 7) return;
  const side = b.ct ? "T" : "CT";
  const cloud = clouds.find(
    (c) =>
      c.pos.level === b.pos.level &&
      distance(c.pos, b.pos) < 72 &&
      Math.cos(b.facing.yaw - Math.atan2(c.pos.y - b.pos.y, c.pos.x - b.pos.x)) > 0.75,
  );
  if (!cloud) return;
  for (const [x, y, lower, n, early, , late] of timingRows(map, side, b.tournament)) {
    if (Boolean(lower) !== (cloud.pos.level === "lower") || at < early - 3 || at > late + 10 || n < 8)
      continue;
    if (Math.hypot(x - cloud.pos.x * 500, y - cloud.pos.y * 500) > 18) continue;
    const pos = nearestLane(map, point([x, y], cloud.pos.level));
    if (distance(b.pos, pos) > 12 && clearLine(map, b.pos, pos))
      return { kind: "visual", pos, at, read: true, cue: "crossing" };
  }
}
