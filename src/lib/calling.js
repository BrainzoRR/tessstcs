import { calloutAt } from "./contacts.js";
import { distance, mapLayout, point, route } from "./navigation.js";

// Only sightings from the team's own players and audible cues enter this
// round's notes. Store compact sector summaries between rounds, never paths.
export function notebook() {
  return { contacts: { A: new Set(), Mid: new Set(), B: new Set() }, early: {}, noise: null };
}

export function sighting(map, bot, lane, enemy, at) {
  const notes = bot.notes;
  if (!notes) return;
  notes.contacts[lane].add(enemy.id);
  if (bot.live && at < 42 && (!notes.duelist || (enemy.gun.id === "AWP" && !notes.duelist.awp))) {
    notes.duelist = {
      id: enemy.id,
      lane,
      at: Math.round(at),
      awp: enemy.gun.id === "AWP",
      pos: { ...enemy.pos },
    };
  }
  if (bot.pro && at <= 48 && enemy.gun.id === "AWP")
    notes.sniper ??= {
      lane,
      pos: {
        x: enemy.pos.x,
        y: enemy.pos.y,
        level: enemy.pos.level,
        ...(enemy.pos.under && { under: true }),
      },
    };
  if (at > 27) return;
  if (bot.physical && !notes.first) {
    const { name, site } = calloutAt(map, enemy.pos);
    notes.first = {
      name,
      lane: site,
      time: Math.round(at),
      pos: {
        x: Math.round(enemy.pos.x * 50) / 50,
        y: Math.round(enemy.pos.y * 50) / 50,
        level: enemy.pos.level,
      },
    };
  }
  const [approach, hold] = mapLayout(map)[lane];
  if (!bot.ct && distance(enemy.pos, point(approach)) > distance(enemy.pos, point(hold))) return;
  (notes.early[lane] ??= new Set()).add(enemy.id);
}

export function learn(state, notes, planted, ownSite, won) {
  const ct = state.side === "CT";
  const lane = ["A", "B", "Mid"].find((l) => (notes.early[l]?.size ?? 0) >= (ct ? 2 : 1));
  const evidence = ["A", "B"].filter((l) => notes.contacts[l].size >= 2);
  const seen = planted ?? (evidence.length === 1 ? evidence[0] : null);
  const sample = ct
    ? {
        rush: lane ?? null,
        bait:
          planted && notes.noise && notes.noise !== planted && !notes.early[notes.noise]?.size
            ? notes.noise
            : null,
        site: seen,
      }
    : {
        push: lane ?? null,
        denied: !won && !planted && notes.contacts[ownSite].size >= 1 ? ownSite : null,
      };
  if (notes.duelist) sample.duelist = notes.duelist;
  if (notes.first) sample.first = notes.first;
  if (notes.sniper) sample.sniper = notes.sniper;
  state.patterns = [...(state.patterns ?? []), sample].slice(-5);
  return seen;
}

export function adapt(state, plan, timeout) {
  const history = state.patterns ?? [];
  if (history.length < 2) return;
  const captain = state.players.find((p) => p.isCaptain) ?? state.players.find((p) => p.role === "IGL");
  if (!captain) return;
  const coach = state.team.coach;
  const strength = (captain.gameSense * 0.65 + coach.tacticalRating * 0.2 + coach.mapKnowledge * 0.15) / 100;
  const threshold = strength >= 0.77 || timeout ? 2 : 3;
  const last = history.at(-1)?.first;
  const same =
    last &&
    history.filter(
      (h) =>
        h.first?.name === last.name && h.first.lane === last.lane && Math.abs(h.first.time - last.time) <= 6,
    );
  if (same?.length >= threshold) plan.counter = { ...last, count: same.length };
  const priorities = state.side === "CT" ? ["bait", "rush", "site"] : ["push", "denied"];
  for (const kind of priorities) {
    for (const lane of ["A", "B", "Mid"]) {
      const count = history.filter((h) => h[kind] === lane).length;
      if (count < (kind === "site" ? 3 : threshold) || !history.slice(-2).some((h) => h[kind] === lane))
        continue;
      plan.read = { kind, lane, count, rounds: history.length };
      switch (kind) {
        case "bait":
          if (plan.stack === lane) plan.stack = null;
          plan.press *= 0.55;
          break;
        case "rush":
          if (lane !== "Mid") plan.stack = lane;
          plan.press *= 0.4;
          break;
        case "site":
          plan.stack = lane;
          break;
        case "push":
          plan.pace *= 0.6;
          plan.split = Math.min(1, plan.split + 0.22 * strength);
          break;
        case "denied":
          plan.stack = lane;
          plan.fake = Math.min(1, plan.fake + 0.36 * strength);
          break;
      }
      return;
    }
  }
}

// A call goes to one unassigned rotator, with radio delay. Ignore footsteps,
// old sightings and contradictory contacts at the other bombsite.
export function reinforcement(squad, at, actions) {
  const igl = squad.find((b) => b.p.isCaptain && b.p.alive);
  if (!igl || igl.sentHelp || igl.p.gameSense < 60 || at < igl.blindUntil) return;
  const counts = { A: 0, B: 0 };
  for (const f of igl.memory.values()) {
    if (f.kind !== "visual" || f.lane === "Mid" || at - f.at > 3) continue;
    counts[f.lane] += f.bomb ? 3 : 1;
  }
  const lane = counts.A > counts.B ? "A" : "B";
  if (counts[lane] < (igl.p.gameSense >= 78 ? 2 : 3) || counts[lane === "A" ? "B" : "A"] > 0) return;
  const candidates = squad.filter(
    (b) =>
      b.p.alive &&
      !b.assigned &&
      !b.engaged &&
      b.lane !== lane &&
      (b.lane === "Mid" || b.rank > 0) &&
      !b.rotation,
  );
  const mate = candidates.find((b) => b.lane === "Mid") ?? candidates[0];
  if (!mate) return;
  const due = at + 0.5 + (100 - igl.p.gameSense) / 60;
  mate.relief = { lane, due, until: due + 7 };
  igl.sentHelp = true;
  actions.push({ kind: "helpCall", id: igl.id, to: mate.id, lane, at });
}

export function orderedLane(bot, at) {
  const order = bot.relief;
  if (!order || at < order.due) return;
  if (
    at >= order.until ||
    [...bot.memory.values()].some((f) => f.kind === "visual" && f.lane === bot.lane && at - f.at < 2)
  ) {
    bot.relief = null;
    return;
  }
  return order.lane;
}

// A fresh reload near a recent sighting opens a short timing for a pair.
// The caller sees only delivered reports. The bomb carrier keeps the plan.
export function swingCall(squad, carrier, lane, at, actions) {
  const igl = squad.find((b) => b.p.isCaptain && b.p.alive);
  if (!igl || igl.calledSwing || igl.p.gameSense < 65 || at < igl.blindUntil) return;
  const cue = igl.memory.get("noise/" + lane);
  if (cue?.cue !== "reload" || cue.band !== "level" || at - cue.at > 1.5) return;
  const sight = [...igl.memory.values()].find(
    (f) => f.kind === "visual" && f.lane === lane && at - f.at <= 3 && distance(f.pos, cue.pos) < 44,
  );
  if (!sight) return;
  const pair = squad
    .filter(
      (b) =>
        b !== carrier &&
        b.p.alive &&
        !b.assigned &&
        !b.gun.reload &&
        !(at < b.blindUntil) &&
        b.lane === lane &&
        b.pos.level === cue.pos.level &&
        b.release > at + 1 &&
        distance(b.pos, cue.pos) < 75,
    )
    .slice(0, 2);
  if (pair.length !== 2) return;
  for (const b of pair) {
    b.release = at + 0.5;
    b.quiet = false;
  }
  igl.calledSwing = true;
  actions.push({ kind: "swingCall", id: igl.id, at, lane });
}

// A teammate's confirmed pick can shorten the wait before an execute. Only
// use the frag feed and the killer's own position, never a hidden CT roster.
export function pressOpening(map, squad, carrier, lane, death, at, actions) {
  if (!death || at - death.elapsed < 0.5 || at - death.elapsed > 2 || death.site !== lane) return false;
  const igl = squad.find((b) => b.p.isCaptain && b.p.alive);
  const entry = squad.find((b) => b.id === death.killerId && b.p.alive);
  if (
    !entry ||
    !igl ||
    igl.p.gameSense < 64 ||
    at < igl.blindUntil ||
    igl.calledSwing ||
    distance(entry.pos, point(mapLayout(map)[lane][1])) > 110 ||
    distance(entry.pos, carrier.pos) > 140
  )
    return false;
  const support = squad.filter(
    (b) => b.p.alive && !b.assigned && b !== carrier && (b.lane === lane || b.lane === "Mid"),
  );
  if (
    carrier.rules &&
    (carrier.gun.reload ||
      at < carrier.blindUntil ||
      route(map, carrier.pos, point(mapLayout(map)[lane][1])).length > 108 ||
      !support.some(
        (b) => b !== entry && !b.gun.reload && at >= b.blindUntil && distance(entry.pos, b.pos) < 65,
      ))
  )
    return false;
  if (!support.length || support.every((b) => b.release <= at + 1)) return false;
  for (const b of support) b.release = Math.min(b.release, at + 0.75 + b.rank * 0.25);
  carrier.release = Math.min(carrier.release, at + 2);
  igl.calledSwing = true;
  actions.push({ kind: "entryCall", id: igl.id, at, lane });
  return true;
}
