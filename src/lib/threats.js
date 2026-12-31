import { distance, clearLine, route, nearestLane } from "./navigation.js";

// Only insert delivered reports. Forget the player identity and velocity
// when keeping a longer-lived memory of a dangerous corner.
export function remember(bot, fact) {
  if (!bot.physical || !fact.pos || (fact.band && fact.band !== "level")) return;
  const weight = fact.kind === "visual" ? 1 : fact.cue === "tracer" ? 0.75 : 0.4;
  const spots = (bot.danger ??= []);
  const close = spots.findIndex(
    (s) =>
      s.pos.level === fact.pos.level && !!s.pos.under === !!fact.pos.under && distance(s.pos, fact.pos) < 14,
  );
  if (close >= 0) {
    if (spots[close].at > fact.at || (spots[close].weight > weight && fact.at - spots[close].at < 3)) return;
    spots.splice(close, 1);
  }
  spots.unshift({ pos: { ...fact.pos }, at: fact.at, weight });
  if (spots.length > 8) spots.pop();
}
export function riskAt(bot, pos, at) {
  let score = 0;
  for (const s of bot.danger ?? []) {
    if (s.pos.level !== pos.level || !!s.pos.under !== !!pos.under) continue;
    const age = Math.max(0, at - s.at);
    score = Math.max(
      score,
      s.weight * Math.max(0, 1 - age / 18) * Math.max(0, 1 - distance(pos, s.pos) / 38),
    );
  }
  return score;
}
// Pick a second, reachable angle on the same approach before the round
// unfolds. Do not query opponents or move an explicit manager assignment.
export function setCrossfire(map, squad, actions) {
  for (const lane of ["A", "B", "Mid"]) {
    const [lead, wing] = squad.filter((b) => b.lane === lane && !b.assigned && !b.scoped);
    if (!wing || wing.style.trust < 0.5 || lead.anchor.level !== wing.anchor.level) continue;
    const aim = lead.watch;
    if (!clearLine(map, lead.anchor, aim)) continue;
    const bearing = (p) => Math.atan2(p.y - aim.y, p.x - aim.x);
    const split = (p) => Math.cos(bearing(p) - bearing(lead.anchor));
    let best = wing.anchor;
    for (let i = 0; i < 8; i++) {
      const yaw = (i * Math.PI) / 4;
      const p = nearestLane(map, {
        ...wing.anchor,
        x: wing.anchor.x + 0.036 * Math.cos(yaw),
        y: wing.anchor.y + 0.036 * Math.sin(yaw),
      });
      if (
        split(p) >= split(best) - 0.07 ||
        distance(p, aim) < 12 ||
        !clearLine(map, p, aim) ||
        route(map, wing.anchor, p).length > 24
      )
        continue;
      best = p;
    }
    if (best === wing.anchor) continue;
    wing.anchor = best;
    wing.watch = aim;
    actions.push({ at: 0, kind: "holdPair", id: wing.id, to: lead.id, lane, aim });
  }
}
