import { tournament } from "./proSamples.js";
import { clutchCover } from "./matchplay.js";
import { riskAt } from "./threats.js";
import { geometry11, legacyGeometry } from "./geometry.js";
import { random } from "./simulationRandom.js";
import { distance, point, mapLayout, nearestLane, route, walk, clearLine } from "./navigation.js";
import { sameGround } from "./terrain.js";
import profiles from "./routeProfiles.json" with { type: "json" };

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
// Behavioural presets, not official skill ratings. An explicit manager style
// takes precedence. The remaining signatures are stable across transfers.
const signatures = new Map([
  ["donk", [0.97, 0.14, 0.08]],
  ["ropz", [0.24, 0.92, 0.44]],
  ["m0nesy", [0.84, 0.38, 0.16]],
  ["jame", [0.15, 0.88, 0.95]],
]);
export function character(p, style, context) {
  const name = String(p.nickname ?? p.id).toLowerCase();
  let n = 17;
  for (const c of name) n = (n * 31 + c.charCodeAt(0)) % 65521;
  const auto = !p.style || p.style === "auto";
  const [risk, patience, save] = (auto && signatures.get(name)) || [
    clamp(style.risk + (auto ? ((n % 97) / 96 - 0.5) * 0.24 : 0)),
    clamp(1 - style.risk + ((n % 53) / 52 - 0.5) * 0.42),
    clamp((p.role === "AWPer" ? 0.55 : 0.28) + ((n % 71) / 70 - 0.5) * 0.35),
  ];
  const experience = clamp(((p.age ?? 23) - 17) / 12);
  const fatigue = clamp((context.round - 13) / 30 + context.mapIndex * 0.15);
  const stress = (1 - style.nerve) * context.pressure;
  const error = clamp(
    style.error + (1 - experience) * 0.035 + fatigue * (1 - p.consistency / 100) * 0.3 + stress * 0.23,
    0.01,
    0.42,
  );
  return { ...style, risk, patience, save, error };
}

function sampleLine(b, profile) {
  const options = [];
  let total = 0;
  for (const line of profile.lines) {
    if ((b.anchor.level === "lower") !== !!line[3]) continue;
    const d = Math.hypot(line[1] - b.anchor.x * 500, line[2] - b.anchor.y * 500);
    if (d > 57) continue;
    const weight = line[0] * (1 - d / 70);
    total += weight;
    options.push({ line, total });
  }
  const roll = random() * total;
  return options.find((o) => roll < o.total)?.line;
}

function localGoal(map, from, x, y, lower, limit) {
  if ((from.level === "lower") !== !!lower) return;
  const pos = nearestLane(map, point([x, y], from.level));
  if (distance(from, pos) > limit || !sameGround(map, from, pos)) return;
  const path = route(map, from, pos);
  if (path.length > limit * 1.35) return;
  return pos;
}

export function prepareIntent(map, b, context, actions) {
  b.style = character(b.p, b.style, context);
  b.motor = { speed: 0, at: 0, vx: 0, vy: 0 };
  b.knife = distance(b.start, b.anchor) > b.speed * 3.1;
  b.drawAt = clamp(distance(b.start, b.anchor) / b.speed - 1.6, 0.5, 4.25);
  if (b.knife) actions.push({ kind: "knife", id: b.id, at: 0, end: b.drawAt });
  const profile = context.tournament ? tournament[map]?.[b.side] : profiles[map]?.[b.side];
  b.spacing = clamp((profile?.spacing ?? 37) * 0.48, 12, 24);
  b.pause = profile?.pause ?? 0.31;
  b.rotateSpeed = clamp((profile?.rotation ?? 83) / (5 * b.speed) + 0.24, 0.8, 1);
  if (b.assigned) return;
  if (b.peek !== Infinity) b.peek = Math.max(7, b.peek + Math.round((0.46 - b.style.risk) * 7));
  if (!b.ct && b.style.patience > 0.69) {
    b.quiet = true;
    b.release += 1.75;
  }
  if (profile) {
    // A Cache entry and the first defender take a common 15-second
    // position on their own lane. Supports can stay a corner behind them.
    if (context.tournament && map === "Cache" && !b.waitPush) {
      if (!b.rank && (b.ct || b.style.risk >= 0.47)) {
        const rows = profile.lines.filter(([, x, y]) => {
          const lane = y < 202 ? "A" : y > 310 ? "B" : "Mid";
          return b.lane === lane && (b.ct ? x >= 135 && x <= 212 : x >= 210 && x <= 269);
        });
        let roll = random() * rows.reduce((s, [n]) => s + n, 0);
        const row = rows.find(([n]) => (roll -= n) < 0);
        if (row) {
          const goal = nearestLane(map, point(row.slice(1, 3)));
          if (route(map, b.start, goal).length < b.speed * 15) b.anchor = goal;
        }
      } else if (!b.ct) {
        const road = route(map, b.anchor, nearestLane(map, point(mapLayout(map)[b.lane][1])));
        b.anchor = walk(road, Math.min(road.length * 0.4, b.rank ? 35 : 57));
      }
    }
    const line = sampleLine(b, profile);
    if (line) {
      const goal = localGoal(map, b.anchor, ...line.slice(1, 4), 40);
      if (goal) {
        const path = route(map, b.anchor, goal);
        b.anchor = walk(path, Math.min(21, path.length));
        b.line = line;
      }
    }
    if (!b.ct) {
      const options = profile.post.filter(
        ([, x, y, l]) =>
          !!l === (b.hold.level === "lower") && Math.hypot(x - b.hold.x * 500, y - b.hold.y * 500) < 29,
      );
      if (options.length) {
        const [, x, y, l] = options[Math.floor(random() * Math.min(4, options.length))];
        b.post = localGoal(map, b.hold, x, y, l, 32);
      }
    }
  }
  if (!context.live) stageLobby(map, b);
  if (b.line) actions.push({ kind: "demoRoute", id: b.id, at: 0, aim: b.anchor });
}

// The approach from T spawn can cross the open hut line before
// reaching a staging point. Stop short of the exposed section.
// The angle is fixed map knowledge, independent of where CTs actually are.
export function stageLobby(map, b) {
  if (map !== "Nuke" || b.ct || b.assigned) return;
  const door = point(legacyGeometry ? [266, 262] : geometry11 ? [206, 266] : [210, 250]);
  const path = route(map, b.start, b.anchor);
  for (let d = 0; d <= path.length + 2; d += 2) {
    const p = walk(path, d);
    if (distance(p, door) > (legacyGeometry ? 75 : 12) || !clearLine(map, p, door)) continue;
    b.anchor = walk(path, Math.max(0, d - (geometry11 || legacyGeometry ? 12 : 16) - 4 * b.rank));
    break;
  }
}

// A contest is an order to take a particular piece of ground. Contact,
// fire or a smoke can force a retreat. A later re-clear uses fresh info.
export function planContest(map, squad, carrier, at, deadline, actions, zones) {
  for (const b of squad) {
    if (
      !b.p.alive ||
      b === carrier ||
      b.waitSignal ||
      (b.fakeMove && at >= b.fakeMove.begin) ||
      b.assigned ||
      b.engaged ||
      b.rotation ||
      b.waitPush ||
      b.scoped ||
      b.gun.reload ||
      at < b.blindUntil ||
      at < b.evade?.until ||
      at >= b.release - 3 ||
      at >= b.peek - 2
    )
      continue;
    if (at < b.challenge?.until) {
      const blocked = zones.some(
        (e) =>
          e.until > at &&
          e.pos.level === b.challenge.goal.level &&
          distance(e.pos, b.challenge.goal) < e.radius,
      );
      if (b.challenge.kind === "takeSpace" && (blocked || b.memory.size >= 2 || b.p.hp < 56)) {
        b.challenge = { kind: "yieldSpace", goal: b.anchor, until: at + 2 };
        actions.push({ at, id: b.id, kind: "yieldSpace", aim: b.anchor });
      }
      continue;
    }
    if (
      at >= deadline - 5 ||
      at < 12 ||
      at < (b.nextContest ?? 0) ||
      b.stage !== "deploy" ||
      b.leg ||
      b.offset < b.path.length
    )
      continue;
    // A lone defender should not abandon a Mirage site to search
    // mid without a call or someone close enough to trade the peek.
    if (map === "Mirage" && at < 30 && !b.memory.size) {
      if (!b.ct && at < 21) continue;
      if (b.ct && !squad.some((m) => m !== b && m.p.alive && !m.engaged && distance(m.pos, b.pos) < 49))
        continue;
    }
    if (map === "Nuke" && !b.ct && at < (b.live ? 12 : 24) && !b.memory.size) continue;
    b.nextContest = at + 5;
    if (
      b.physical &&
      b.advantage > 0 &&
      (b.advantage > 1 ||
        !squad.some((m) => m !== b && m.p.alive && !m.engaged && distance(b.pos, m.pos) < 35))
    )
      continue;
    if (b.memory.size > 1 || random() < b.pause + 0.22 * (1 - b.style.risk) - (b.advantage < 0 ? 0.16 : 0))
      continue;
    const line = b.line;
    const i = at >= 53 ? 7 : 4;
    const next =
      line?.length > i + 2 &&
      at >= (i === 7 ? 53 : 23) &&
      localGoal(map, b.pos, line[i], line[i + 1], line[i + 2], 39);
    const approach = point(mapLayout(map)[b.lane][b.ct ? 0 : 1]);
    const path = route(map, b.pos, next || approach);
    const goal = walk(path, Math.min(path.length, 12 + 23 * b.style.risk));
    if (distance(goal, b.pos) < 6 || !sameGround(map, b.pos, goal)) continue;
    if (b.physical && riskAt(b, goal, at) > 0.26 && b.advantage >= 0) {
      b.coverUntil = at + 1;
      b.coverAim = goal;
      actions.push({ at, id: b.id, kind: "respectAngle", aim: goal });
      continue;
    }
    b.challenge = { kind: "takeSpace", goal, until: at + 3.5 };
    b.nextContest = at + 8 + Math.round(6 * b.style.patience);
    actions.push({ at, id: b.id, kind: "takeSpace", aim: goal, lane: b.lane });
    const support = squad.find(
      (m) =>
        m !== b &&
        m !== carrier &&
        m.p.alive &&
        !m.engaged &&
        !m.assigned &&
        !m.scoped &&
        m.lane === b.lane &&
        m.gun.rounds >= 2 &&
        distance(m.pos, b.pos) < 49,
    );
    if (support && support.style.trust > 0.55) {
      support.coverAim = goal;
      support.coverUntil = at + 1;
      if (!b.ct && b.sniper && !b.screenedAWP) b.needFlash = true;
    }
  }
}

// Stage one rifle on a lateral line and one just behind it. The escort
// can swing immediately on a contact or a death instead of queueing.
export function pairEntry(map, ts, carrier, target, executeAt, actions) {
  const group = ts
    .filter((b) => b !== carrier && !b.assigned && b.lane === target && !b.waitPush && b.gun.id !== "AWP")
    .sort((a, b) => b.style.risk - a.style.risk);
  const [lead, second] = group;
  if (!lead) return;
  const escort = second ?? (!carrier.assigned && carrier.lane === target ? carrier : null);
  if (!escort) return;
  lead.partner = escort;
  escort.lead = lead;
  const sacrifice = lead.p.hp < 60 || lead.p.roundLoadout.weaponType === "pistol" || lead.style.risk > 0.78;
  lead.release = Math.min(lead.release, executeAt - 3);
  escort.release = lead.release + (escort === carrier ? 1.5 : random() < escort.style.error ? 1.25 : 0.5);
  const lane = route(map, lead.anchor, lead.hold);
  const spot = walk(lane, Math.min(lane.length, lead.spacing));
  const yaw = Math.atan2(spot.y - lead.anchor.y, spot.x - lead.anchor.x);
  const flank = nearestLane(map, {
    ...spot,
    x: spot.x - 0.023 * Math.sin(yaw),
    y: spot.y + 0.023 * Math.cos(yaw),
  });
  if (escort !== carrier && sameGround(map, spot, flank) && route(map, spot, flank).length < 20)
    escort.splitPoint = flank;
  lead.sacrifice = sacrifice;
  actions.push({ at: 0, id: lead.id, to: escort.id, kind: sacrifice ? "drawFire" : "tradePair", aim: spot });
}

export function syncEntry(map, b, at, actions) {
  const lead = b.lead;
  if (
    !lead ||
    b.followed ||
    at < lead.release ||
    at > lead.release + 5 ||
    b.engaged ||
    b.gun.reload ||
    at < b.blindUntil
  )
    return;
  const gap = distance(b.pos, lead.pos);
  if (!lead.p.alive || lead.engaged) {
    b.followed = true;
    if (gap > 70 || !sameGround(map, b.pos, lead.pos)) return;
    const path = route(map, b.pos, lead.pos);
    if (path.length > 80) return;
    b.release = at;
    b.trade = {
      goal: walk(path, Math.max(0, path.length - 4)),
      until: at + Math.min(2, path.length / b.speed + 0.25),
    };
    actions.push({ at, id: b.id, kind: "tradeRun", to: lead.id, aim: b.trade.goal });
  } else if (gap < b.spacing * 0.6 && at < lead.release + 1.25 && !b.splitPoint) {
    b.release = Math.max(b.release, at + 0.25);
  }
}

// A lone player uses last-known positions. Never query unseen opponents.
export function clutchMove(map, b, goal, at, remaining, task, actions) {
  if (
    !goal ||
    at < b.nextClutch ||
    b.pos.under ||
    at < b.evade?.until ||
    b.engaged ||
    b.gun.reload ||
    at < b.blindUntil
  )
    return;
  b.nextClutch = at + 2;
  const path = route(map, b.pos, goal);
  const slack = remaining - task - path.length / (b.speed * 0.78);
  if (slack < 4) {
    b.urgent = true;
    b.quiet = false;
    b.release = at;
    b.isolate = null;
    b.challenge = null;
    return;
  }
  if (b.urgent || at < b.isolate?.until || slack < 9 || b.style.nerve < 0.48) return;
  if (b.live && clutchCover(map, b, goal, at, remaining, task, actions)) return;
  const facts = [...b.memory.values()].filter(
    (f) => at - f.at < 5 && f.pos.level === b.pos.level && f.kind === "visual",
  );
  if (facts.length >= 2) {
    let best;
    for (let i = 0; i < 8; i++) {
      const angle = (i * Math.PI) / 4;
      const p = nearestLane(map, {
        ...b.pos,
        x: b.pos.x + 0.038 * Math.cos(angle),
        y: b.pos.y + 0.038 * Math.sin(angle),
      });
      if (!sameGround(map, b.pos, p) || facts.filter((f) => clearLine(map, p, f.pos)).length !== 1) continue;
      const cost = route(map, b.pos, p).length;
      if (cost > 29 || cost < 6 || (best && best.cost <= cost)) continue;
      best = { goal: p, cost };
    }
    if (best) {
      b.isolate = { goal: best.goal, until: at + 1.75 };
      actions.push({ at, id: b.id, kind: "isolate", aim: best.goal });
      return;
    }
  }
  if (!b.bluffed && b.memory.size && random() < 0.48 * b.style.nerve) {
    const retreat = route(map, b.pos, b.start);
    if (retreat.length < 14) return;
    b.bluffed = true;
    b.bluff = { from: b.pos, goal: walk(retreat, 12), turn: at + 1, until: at + 2.6 };
    actions.push({ at, id: b.id, kind: "fakeSteps", end: b.bluff.until });
  }
}
