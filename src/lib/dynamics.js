import { distance, nearestLane, route, walk, clearLine } from "./navigation.js";
import { canSee } from "./movement.js";
import { random } from "./simulationRandom.js";
import { face } from "./intel.js";

// Continuous preferences, computed once per round from the manager's existing ratings.
export function tendencies(p, traits) {
  const trust = Math.min(1, traits.teamplay + (traits.profile === "Trader" ? 0.12 : 0));
  const nerve = (p.clutch + p.consistency) / 200;
  return {
    trust,
    nerve,
    risk: Math.min(1, Math.max(0, 0.45 + traits.aggression * 0.3 + (p.entry - p.gameSense) / 140)),
    error: Math.max(0.01, (1 - traits.discipline) * 0.32 - (p.mentalEdge ?? 0) * 0.1),
    control: (p.aim * 2 + p.consistency) / 300,
    precision: (p.aim + traits.reaction) / 200,
  };
}

export function preparePairs(map, squad, carrier, opening, executeAt, actions) {
  for (const b of squad) {
    if (b.assigned || b === carrier || b.waitPush) continue;
    if (b.gun.id === "AWP") {
      // Hold the first long line on the route into the lane. No enemy position needed.
      const path = route(map, b.start, b.anchor);
      for (let d = Math.max(0, path.length - 45); d < path.length - 5; d += 5) {
        const spot = walk(path, d);
        if (distance(spot, b.watch) < 40 || !clearLine(map, spot, b.watch)) continue;
        b.anchor = spot;
        b.peek = Infinity;
        b.scoped = true;
        actions.push({ kind: "scopeLine", id: b.id, at: 0, aim: b.watch });
        break;
      }
    }
    if (!b.ct) b.release -= (b.style.risk - 0.5) * 2;
    if (b.peek === Infinity || b.peek >= executeAt - 3) continue;
    const mate = squad.find(
      (m) =>
        m !== b &&
        m !== carrier &&
        !m.assigned &&
        !m.waitPush &&
        m.lane === b.lane &&
        m.gun.id !== "AWP" &&
        m.peek === Infinity,
    );
    if (!mate || random() > mate.style.trust * 0.68) continue;
    const late = random() < mate.style.error;
    mate.peek = Math.min(opening + 2, b.peek + (late ? 1.25 : 0.25));
    // Separate lines into the same choke instead of stacking on one point.
    const yaw = Math.atan2(b.probe.y - b.anchor.y, b.probe.x - b.anchor.x);
    const flank = nearestLane(map, {
      ...b.probe,
      x: b.probe.x - Math.sin(yaw) * 0.028,
      y: b.probe.y + Math.cos(yaw) * 0.028,
    });
    mate.probe = distance(flank, b.probe) < 20 ? flank : b.probe;
    mate.paired = b.id;
    mate.late = late;
  }
}

// Each team has its own expiring view of occupied and observed cells.
// Total tile samples are saved, only the first entry earns new ground.
function tile(p) {
  return Math.floor(p.x * 12) + 12 * Math.floor(p.y * 12) + (p.under ? 288 : p.level === "lower" ? 144 : 0);
}
export function territory() {
  const seen = new Map(),
    visited = new Set(),
    totals = new Map(),
    gained = {};
  return {
    sample(map, squad, at, clouds, actions) {
      for (const b of squad) {
        if (!b.p.alive) continue;
        const here = tile(b.pos);
        if (!visited.has(here)) {
          visited.add(here);
          if (at > 0) gained[b.id] = (gained[b.id] ?? 0) + 1;
        }
        seen.set(here, at);
        if (!b.facing || at < b.blindUntil) continue;
        const yaw = b.facing.yaw;
        const ahead = {
          ...b.pos,
          x: b.pos.x + Math.cos(yaw) * 0.072,
          y: b.pos.y + Math.sin(yaw) * 0.072,
          lift: 0,
        };
        if (canSee(map, b.pos, ahead, clouds)) seen.set(tile(ahead), at);
      }
      for (const [key, t] of seen) {
        if (at - t >= 8) seen.delete(key);
        else totals.set(key, (totals.get(key) ?? 0) + 1);
      }
      for (const b of squad) {
        if (
          !b.p.alive ||
          b.engaged ||
          b.scoped ||
          !b.leg ||
          b.memory.size ||
          at < b.blindUntil ||
          at < b.nextFlank
        )
          continue;
        const trail = (b.trail ??= []);
        trail.push(b.pos);
        const old = trail.length > 4 ? trail.shift() : null;
        if (!old || seen.has(tile(old)) || !visited.has(tile(old)) || b.style.trust < 0.52) continue;
        b.checkRear = { until: at + 0.5, pos: old };
        b.trail = [];
        b.nextFlank = at + 6;
        actions.push({ kind: "flank", id: b.id, at, aim: old });
      }
    },
    summary: () => ({ gained, cells: [...totals].flat() }),
  };
}

// A trade run goes to the fallen teammate's location. It never follows an
// unseen killer. Drop the order if the walking distance is too great.
export function coordinate(map, squad, carrier, at, death, actions, deadline) {
  const live = squad.filter((b) => b.p.alive);
  const alone = live.length === 1;
  for (const b of live) {
    if (alone && !b.lastMan) {
      b.lastMan = true;
      if (random() < (1 - b.style.nerve) * 0.65) {
        b.panic = at + 3;
        actions.push({ at, id: b.id, kind: "panic", end: b.panic });
      }
    }
    if (
      b.engaged ||
      at < b.blindUntil ||
      at < b.lift?.end ||
      at < b.baseFor?.end ||
      at < b.evade?.until ||
      at < b.coverUntil ||
      b.gun.reload ||
      at + 3 >= deadline
    )
      continue;
    if (alone) {
      if (
        b.motor ||
        at < b.isolate?.until ||
        b.pos.under ||
        b.style.nerve < 0.58 ||
        b.isolated ||
        deadline - at < 12
      )
        continue;
      const threats = [...b.memory.values()].filter((f) => f.kind === "visual" && at - f.at < 4);
      if (threats.length < 2) continue;
      for (const angle of [1.57, -1.57, 3.14]) {
        const yaw = (b.facing?.yaw ?? 0) + angle;
        const pos = nearestLane(map, {
          ...b.pos,
          x: b.pos.x + Math.cos(yaw) * 0.032,
          y: b.pos.y + Math.sin(yaw) * 0.032,
        });
        if (
          threats.filter((f) => clearLine(map, pos, f.pos)).length !== 1 ||
          route(map, b.pos, pos).length > 22
        )
          continue;
        b.isolate = { until: at + 1.25, goal: pos };
        b.isolated = true;
        actions.push({ at, kind: "isolate", id: b.id, aim: pos });
        break;
      }
      continue;
    }
    if (b === carrier || b.assigned || b.style.trust < 0.5) continue;
    if (
      death &&
      death.elapsed === at &&
      death.victimSide === b.side &&
      distance(b.pos, death.victimPositionSeed) < 45 &&
      b.gun.rounds >= 2 &&
      !b.trade
    ) {
      const road = route(map, b.pos, nearestLane(map, death.victimPositionSeed));
      if (road.length > 3 && road.length < 48 && random() < b.style.trust) {
        b.trade = { goal: walk(road, Math.min(road.length, 24)), until: at + 1.5 };
        actions.push({ kind: "tradeRun", id: b.id, at, aim: b.trade.goal });
        continue;
      }
    }
    const mate = live.find(
      (m) =>
        m !== b &&
        at < m.gun.reload &&
        !m.covered &&
        distance(m.pos, b.pos) < 33 &&
        clearLine(map, m.pos, b.pos),
    );
    if (!mate) continue;
    mate.covered = true;
    b.coverUntil = Math.min(at + 1.5, mate.gun.reload);
    b.coverAim = [...mate.memory.values()].find((f) => f.kind === "visual")?.pos ?? mate.watch;
    actions.push({ kind: "guardReload", at, id: b.id, to: mate.id, end: b.coverUntil, aim: b.coverAim });
    face(b, b.coverAim, at);
  }
}
