import setups from "./ctSetups.json" with { type: "json" };
import { clearLine, distance, location, mapLayout, nearestLane, point, route, walk } from "./navigation.js";
import { random } from "./simulationRandom.js";

// Keep a whole quarter on the same grid. Fight detection costs less than
// tracing every angle four times when both teams are still deploying.
export function contactStep(pairs, at) {
  if (at % 0.25 !== 0) return 1 / 16;
  for (const { t, ct, burst } of pairs) {
    if (!t.p.alive || !ct.p.alive || t.pos.level !== ct.pos.level) continue;
    const d = distance(t.pos, ct.pos);
    if (burst || d < 43 || (d < 65 && (t.leg || ct.leg))) return 1 / 16;
  }
  return 0.25;
}

// Use a joint tournament snapshot, not five independently sampled positions.
export function setupDefense(map, squad, defense, actions) {
  const pool = setups[map];
  let roll = random() * pool.reduce((a, b) => a + b.n, 0);
  const set = pool.find((row) => (roll -= row.n) < 0) ?? pool[0];
  const spots = set.spots.map(([x, y, l]) => nearestLane(map, point([x, y], l ? "lower" : "upper")));
  const claimed = [];
  for (const b of [...squad].sort((a, b) => a.rank - b.rank)) {
    if (b.assigned || b.scoped || b.counterBuddy || (b.lane === "Mid" && defense.stack)) continue;
    const site = b.lane === "Mid" ? null : location(map, "site", b.lane, "plant");
    const reference = site && !b.rank ? site : b.anchor;
    const slot = spots
      .filter(
        (p) =>
          p.level === reference.level &&
          distance(p, reference) < 84 &&
          !claimed.some((q) => distance(p, q) < 12),
      )
      .sort((a, c) => distance(a, reference) - distance(c, reference))[0];
    if (!slot || route(map, b.start, slot).length > b.speed * 15) continue;
    const path = route(map, slot, b.watch);
    b.anchor = slot;
    b.watch = walk(path, Math.min(33, path.length));
    claimed.push(slot);
    actions.push({ kind: "unitHold", at: 0, id: b.id, aim: slot, lane: b.lane, sample: pool.indexOf(set) });
  }
  for (const b of squad) {
    if (b.lane === "Mid" || b.assigned) continue;
    b.sectorGoal = location(map, "site", b.lane, "plant");
    b.lastAnchor = !b.rank;
    if (b.lastAnchor && !defense.stack) b.peek = Infinity;
  }
}

// Only local or delivered reports can trigger a push or a deliberate retake.
export function anchorOrder(map, b, at, squad, actions) {
  if (!b.sectorGoal || at < b.anchorCall?.until) return;
  const seen = [...b.memory.values()].filter(
    (f) => f.lane === b.lane && f.kind === "visual" && at - f.at <= 3,
  );
  if (!seen.length) return;
  const backup = squad.some(
    (m) => m !== b && m.p.alive && distance(m.pos, b.pos) < 57 && m.pos.level === b.pos.level,
  );
  const retreat =
    seen.length >= 2 && !backup && b.style.nerve < 0.91 && b.p.roundLoadout.weaponType !== "pistol";
  const origin = nearestLane(map, point(mapLayout(map)[b.lane][0]));
  const road = route(map, b.sectorGoal, retreat ? b.start : origin);
  const goal = walk(road, Math.min(road.length, retreat ? 44 : b.lastAnchor ? 8 : 28));
  if (route(map, b.pos, goal).length > 115) return;
  b.anchorCall = { at, until: at + (retreat ? 5 : 3), goal };
  actions.push({ at, id: b.id, kind: retreat ? "cedeSite" : "closeSite", lane: b.lane, aim: goal });
}

export function recordDuels(team, events) {
  for (const p of team.players) {
    const loss = events.find((e) => e.kind === "kill" && e.victimId === p.id && !e.grenadeKill);
    // Store only the victim's own position and the publicly announced killer.
    p.encounters = [
      ...(p.encounters ?? []),
      loss ? { by: loss.killerId, pos: loss.victimPositionSeed, awp: loss.weaponLabel === "AWP" } : null,
    ].slice(-5);
  }
}
export function recallDuels(map, b, actions) {
  const deaths = b.p.encounters?.filter(Boolean) ?? [];
  const repeated = deaths.findLast((e) =>
    deaths.some((x) => x !== e && x.pos.level === e.pos.level && distance(x.pos, e.pos) < 33),
  );
  const nemesis = deaths.findLast((e) => deaths.some((x) => x !== e && x.by === e.by));
  if (!nemesis && !repeated) return;
  const key = nemesis ?? repeated;
  const revenge = b.style.risk > 0.57 && b.style.nerve < 0.85 && !key.awp;
  b.rival = nemesis?.by;
  b.revenge = revenge;
  if (
    !b.assigned &&
    repeated &&
    distance(repeated.pos, b.anchor) < 48 &&
    repeated.pos.level === b.anchor.level
  ) {
    const path = route(map, b.anchor, revenge ? b.watch : b.start);
    const alt = walk(path, Math.min(path.length, revenge ? 9 : 22));
    if (clearLine(map, b.anchor, alt)) b.anchor = alt;
    if (!revenge) b.peek = Infinity;
  }
  b.style.risk = Math.max(0.08, Math.min(0.95, b.style.risk + (revenge ? 0.1 : -0.1)));
  if (!b.ct) b.release += revenge ? -0.55 : 0.8;
  actions.push({
    at: 0,
    kind: revenge ? "revenge" : "respectAngle",
    id: b.id,
    ...(nemesis && { to: nemesis.by }),
    aim: key.pos,
  });
}

// Wait for a real support flash. A player already committed to the entry
// does not teleport back to a staging point if support is lost.
export function planHit(map, ts, carrier, target, site, executeAt, throws, actions) {
  const entries = ts.filter(
    (b) =>
      b !== carrier && !b.assigned && !b.fakeMove && !b.waitPush && (b.lane === target || b.lane === "Mid"),
  );
  const lead = entries.find((b) => b.p.role === "Entry Fragger") ?? entries[0];
  const mate = lead && (entries.find((b) => b.lane !== lead.lane) ?? entries.find((b) => b !== lead));
  const support = ts
    .filter((b) => b !== lead && b !== mate && !b.fakeMove && b.p.roundLoadout.utilityItems.includes("flash"))
    .sort((a, b) => b.p.utility - a.p.utility)[0];
  if (!support || !mate || executeAt < 24) return;
  const goal = walk(route(map, site, lead.anchor), 20);
  const task = [executeAt - 4, false, "flash", goal, target, support.id, lead.id, true];
  throws.push(task);
  throws.sort((a, b) => a[0] - b[0]);
  const lane = route(map, goal, support.anchor);
  const lineup = walk(lane, Math.min(lane.length, 38));
  const order = { task, support, lead, mate, site, deadline: executeAt, target, lineup };
  actions.push({ kind: "syncCall", at: 0, id: lead.id, to: mate.id, lane: target });
  return order;
}
export function syncHit(map, order, at, executeAt, target, carrier, actions) {
  if (!order || order.closed) return;
  const { lead, mate, support, deadline, task, site } = order;
  const lost =
    target !== order.target ||
    executeAt !== deadline ||
    !lead.p.alive ||
    !mate.p.alive ||
    (!order.land && (!support.p.alive || at >= task[0]));
  if (lost) {
    order.closed = true;
    if (!order.land) task.cancelled = true;
    for (const b of [lead, mate])
      if (b.p.alive) {
        b.sync = null;
        if (executeAt === deadline && target === order.target && !b.engaged)
          b.release = Math.min(105, Math.max(b.release, at + 1.25));
      }
    const caller = [lead, mate, carrier].find((b) => b.p.alive);
    if (caller) actions.push({ kind: "abortPair", at, id: caller.id });
    return;
  }
  if (at < deadline - 7) return;
  if (!lead.sync) {
    for (const b of [lead, mate]) {
      const road = route(map, b.pos, site);
      b.sync = { gate: walk(road, Math.max(0, road.length - 43)), go: Infinity };
    }
  }
  if (order.land && lead.sync.go === Infinity) {
    for (const b of [lead, mate]) {
      const travel = route(map, b.sync.gate, site).length;
      b.sync.go = Math.max(
        at,
        order.land + 0.12 - Math.min(1.1, Math.max(0, travel - 27) / (0.87 * b.speed)),
      );
      b.release = b.sync.go;
      b.quiet = false;
      actions.push({
        at,
        id: b.id,
        to: support.id,
        kind: "flashTiming",
        go: b.sync.go,
        end: order.land,
        aim: b.sync.gate,
      });
    }
    carrier.release = Math.max(carrier.release, order.land + 0.4);
  }
  if (order.land && at >= order.land + 0.75) {
    order.closed = true;
    lead.sync = mate.sync = null;
  }
}
