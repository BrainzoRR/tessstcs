import { tournament } from "./proSamples.js";
import holds from "./holdAngles.json" with { type: "json" };
import { distance, route, point, nearestLane, walk, clearLine, mapLayout } from "./navigation.js";
import { random } from "./simulationRandom.js";
import { canSee } from "./movement.js";
import { sameGround } from "./terrain.js";

const clamp = (x) => Math.max(0, Math.min(1, x));
const bearing = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);
function offset(p, yaw, d) {
  return { ...p, x: p.x + (Math.cos(yaw) * d) / 500, y: p.y + (Math.sin(yaw) * d) / 500 };
}

// Stable habits follow the player across clubs; pressure varies by round.
export function habits(b, context) {
  const style = b.style;
  const pressure = clamp(context.pressure + (context.round > 24 ? 0.18 : 0));
  const sniper = b.gun.id === "AWP";
  return {
    settle: 0.32 + 0.24 * (1 - style.precision) + 0.08 * (1 - style.nerve),
    reach: sniper ? 112 : style.risk > 0.66 ? 36 : 62,
    restraint: clamp(0.48 * style.patience + 0.32 * b.traits.discipline + 0.2 * style.trust),
    tempo: clamp(0.65 * style.risk + 0.35 * b.traits.movement),
    lapse: clamp(style.error * (1 + pressure * (1 - style.nerve))),
    composure: clamp(style.nerve - 0.35 * pressure * (1 - b.p.consistency / 100)),
  };
}

export function assignHold(map, b, claimed, actions) {
  if (b.assigned || b.waitPush || b.scoped || b.anchor.under) return;
  const candidates = [];
  const historical = holds[map]?.[b.side] ?? [];
  const duels = b.tournament ? (tournament[map]?.[b.side]?.duels ?? []) : [];
  const rows = duels.length ? historical.concat(duels) : historical;
  for (let i = 0; i < rows.length; i++) {
    const [x, y, lower, u, v, n, awp] = rows[i];
    const sampled = i >= historical.length;
    if (Boolean(lower) !== (b.anchor.level === "lower")) continue;
    if (sampled && Math.hypot(x - b.anchor.x * 500, y - b.anchor.y * 500) > 42) continue;
    const raw = point([x, y], b.anchor.level);
    const pos = sampled ? nearestLane(map, raw) : raw;
    if (sampled && distance(raw, pos) > 6) continue;
    const d = distance(pos, b.anchor);
    if (d > 36 || claimed.some((q) => q.level === pos.level && distance(q, pos) < 10)) continue;
    const target = point([u, v], pos.level);
    const aim = sampled ? nearestLane(map, target) : target;
    if (sampled && (distance(target, aim) > 6 || distance(pos, aim) < 10)) continue;
    const fit = 1 - Math.min(1, Math.abs(distance(pos, aim) - b.habits.reach) / 100);
    const score =
      fit + Math.log2(1 + n) * 0.25 + (b.gun.id === "AWP" ? awp / n : 0) - d / 28 + random() * 0.42;
    candidates.push({ pos, aim, score, awp: awp > 0, sampled });
  }
  candidates.sort((a, b) => b.score - a.score);
  for (const { pos, aim, awp, sampled } of candidates.slice(0, 5)) {
    if (!sameGround(map, b.anchor, pos) || !clearLine(map, pos, aim) || route(map, b.anchor, pos).length > 39)
      continue;
    claimed.push(pos);
    b.anchor = pos;
    b.watch = aim;
    actions.push({ id: b.id, kind: sampled ? "duelAngle" : "proAngle", at: 0, aim, pos, awp });
    return;
  }
}

// Expand only delivered facts along plausible routes. Each observer discards
// visible empty hypotheses; unseen opponents are never passed to this code.
export function updateBelief(map, b, at, clouds) {
  const estimates = [];
  for (const f of b.memory.values()) {
    const age = at - f.at;
    if (age < 0 || age > 6 || !f.pos || f.pos.level !== b.pos.level || (f.band && f.band !== "level"))
      continue;
    const weight =
      (f.bomb ? 1.3 : f.kind === "visual" ? 1 : f.cue === "tracer" ? 0.74 : 0.43) * (1 - age / 7);
    const origin = nearestLane(map, f.pos);
    const radius = Math.min(46, age * b.speed * 0.72);
    const destinations = [origin];
    if (radius >= 7) {
      const key = f.lane === "B" ? "B" : f.lane === "A" ? "A" : "Mid";
      const [a, c] = mapLayout(map)[key];
      const angles = [bearing(origin, point(a)), bearing(origin, point(c))];
      if (f.velocity) angles.unshift(Math.atan2(f.velocity.y, f.velocity.x));
      for (const yaw of angles) {
        const end = nearestLane(map, offset(origin, yaw, radius));
        if (distance(origin, end) < 5 || !sameGround(map, origin, end) || !clearLine(map, origin, end))
          continue;
        destinations.push(end);
      }
    }
    for (const pos of destinations) {
      const gap = distance(b.pos, pos);
      if (gap < 5 || gap > 155) continue;
      const checked =
        at >= (b.blindUntil ?? 0) &&
        b.facing &&
        Math.cos(b.facing.yaw - bearing(b.pos, pos)) > 0.84 &&
        canSee(map, b.pos, pos, clouds);
      if (checked && age > 1) continue;
      const value = (weight * (pos === origin ? 1 - age * 0.12 : 0.76)) / (1 + gap / 120);
      estimates.push({ pos, value, at, source: f.at, lane: f.lane });
    }
  }
  b.beliefs = estimates.sort((a, b) => b.value - a.value).slice(0, 4);
  return b.beliefs;
}

// Hold a different part of a shared approach. No access to enemy objects.
export function splitAngles(map, b, angles, at) {
  const buddy = b.lead ?? b.partner;
  if (!buddy?.p.alive || buddy.pos.level !== b.pos.level || distance(b.pos, buddy.pos) > 42 || !angles.length)
    return;
  const lead = b.lead ? buddy : b;
  const far = b !== lead;
  const other = buddy.reservedAngle;
  const score = (p) => {
    const overlap = other?.until > at && distance(p, other.pos) < 13;
    return (far ? 1 : -1) * distance(b.pos, p) * 0.025 + (overlap ? -4 : 0) + beliefRisk(b, p, at);
  };
  angles.sort((a, c) => score(c) - score(a));
  b.reservedAngle = { pos: angles[0], until: at + 0.9 };
  if (at >= (b.nextSector ?? 0) && other?.until > at && distance(angles[0], other.pos) >= 13) {
    b.nextSector = at + 5;
    b.reports.push({ kind: "splitAngles", id: b.id, to: buddy.id, at, aim: angles[0] });
  }
}
export function beliefRisk(b, p, at) {
  let value = 0;
  for (const f of b.beliefs ?? []) {
    if (at - f.at > 1.5 || f.pos.level !== p.level) continue;
    value = Math.max(value, f.value * clamp(1 - distance(p, f.pos) / 40));
  }
  return value;
}

// Confirm repetition by side, use only previous rounds, and retire a read
// after two contradictory outcomes. A timeout improves recall.
export function coachResponse(state, plan, timeout) {
  const leader = state.players.find((p) => p.isCaptain) ?? state.players.find((p) => p.role === "IGL");
  const history = (state.patterns ?? []).slice(-5);
  if (!leader || history.length < 2) return;
  const coach = state.team.coach;
  const quality = (leader.gameSense * 0.5 + coach.tacticalRating * 0.3 + coach.mapKnowledge * 0.2) / 100;
  const needed = quality >= 0.8 || timeout ? 2 : 3;
  const ct = state.side === "CT";
  for (const lane of ["A", "B", "Mid"]) {
    const evidence = (h) =>
      ct ? h.rush === lane || h.site === lane : h.push === lane || h.sniper?.lane === lane;
    const count = history.filter(evidence).length;
    if (count < needed || !history.slice(-2).some(evidence)) continue;
    const response = { lane, count, kind: ct ? "reserve" : "punish", quality };
    if (!plan.response || plan.response.count < count) plan.response = response;
  }
}

export function deployResponse(map, plan, squad, actions) {
  const call = plan.response;
  if (!call) return;
  const caller = squad.find((b) => b.p.isCaptain) ?? squad.find((b) => b.p.role === "IGL");
  const candidates = squad.filter((b) => !b.assigned && b.lane === call.lane);
  if (!caller || !candidates.length) return;
  const b = candidates.find((b) => b.rank > 0) ?? candidates[0];
  if (b.ct) {
    const path = route(map, b.anchor, b.start);
    const spot = walk(path, Math.min(16, path.length * 0.18));
    if (sameGround(map, b.anchor, spot)) {
      b.watch = b.anchor;
      b.anchor = spot;
    }
    b.peek = Infinity;
    b.reserveLane = call.lane;
  } else {
    b.peek = Infinity;
    b.waitPush = true;
    b.quiet = true;
    b.release += 1 + call.quality;
    if (plan.sniper?.lane === call.lane) b.watch = plan.sniper.pos;
  }
  actions.push({
    kind: call.kind === "reserve" ? "deepHold" : "antiPush",
    at: 0,
    id: caller.id,
    to: b.id,
    lane: call.lane,
    aim: b.anchor,
  });
}

export function nerves(b, at) {
  if (b.engaged || b.urgent || at < (b.thinkAfter ?? 0) || !b.habits || at < 6) return;
  b.thinkAfter = at + 3;
  const recent = [...b.memory.values()].find(
    (f) => at - f.at < 2.1 && !f.bomb && f.pos?.level === b.pos.level,
  );
  if (!recent || random() > b.habits.lapse * (b.advantage < 0 ? 1.55 : 0.78)) return;
  if (b.ct && recent.kind === "sound" && recent.lane !== b.lane && recent.lane !== "Mid" && !b.assigned) {
    b.falseCall = { until: at + 2.25, lane: recent.lane };
    b.reports.push({ kind: "falseRead", id: b.id, at, lane: recent.lane });
  } else if (!b.ct && !b.partner?.engaged && !b.lead?.engaged && at < 92) {
    b.freeze = at + 0.25 + (b.habits.composure < 0.74 ? 0.25 : 0);
    b.reports.push({ kind: "hesitate", id: b.id, at, end: b.freeze });
  } else {
    b.missedUntil = at + 0.75;
    b.reports.push({ kind: "lostFocus", id: b.id, at });
  }
}
