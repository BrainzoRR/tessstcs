import { ratingView } from "./rating3.js";
import { addResult } from "./matchup.js";
const keys = ["teamA", "teamB"];
const norm = (n) =>
  String(n ?? "")
    .toLowerCase()
    .trim();
const same = (a, b) => (a?.id && b?.id ? a.id === b.id : norm(a?.name) === norm(b?.name));
const pairKey = (a, b) => JSON.stringify([norm(a.nickname), norm(b.nickname)].sort());
export const ENGINE = "18.0.0";
export function prepareSeries(a, b, entries = [], day = "9999-12-31") {
  const recent = entries
    .filter((e) => e.data?.maps?.length && e.includedInStats !== false && e.matchDate <= day)
    .sort((x, y) => y.matchDate.localeCompare(x.matchDate) || String(y.date).localeCompare(String(x.date)));
  function report(team, rival) {
    const broadcast = { results: [], maps: {}, players: {} };
    const experience = new Map();
    let together = 0,
      series = 0,
      continuity = 0;
    const counts = new Map(),
      maps = {};
    for (const { data: d } of recent) {
      const own = keys.find((k) => same(team, d[k])),
        enemy = keys.find((k) => same(rival, d[k]));
      // Position practice follows a transfer, team chemistry does not.
      for (const player of team.players)
        for (const key of keys) {
          const prior = Array.isArray(d.record?.[key]?.players)
            ? d.record[key].players.find((p) => p?.id === player.id)
            : null;
          if (!prior?.positions) continue;
          for (const m of d.maps)
            for (const side of ["CT", "T"]) {
              const pos = prior.positions[m?.mapName]?.[side];
              if (pos && pos === player.positions?.[m.mapName]?.[side]) {
                const k = [player.id, m.mapName, side].join("/");
                experience.set(k, Math.min(5, (experience.get(k) ?? 0) + 1));
              }
            }
        }
      if (own && series < 10) {
        addResult(broadcast, ratingView(d), own, team.players);
        const past = Array.isArray(d.players) ? d.players.filter((p) => p?.teamKey === own) : [];
        const shared = team.players.filter((p) =>
          past.some((old) => norm(p.nickname) === norm(old.nickname)),
        );
        const previous = d.record?.[own];
        const change = previous
          ? Number(previous.captainId !== team.captainId) + Number(previous.coach?.id !== team.coach?.id)
          : 0;
        continuity += 1 - change * 0.18;
        together += shared.length;
        series++;
        for (const p of shared)
          for (const q of shared)
            if (p !== q) {
              const k = pairKey(p, q);
              counts.set(k, (counts.get(k) ?? 0) + 0.5);
            }
      }
      if (!enemy) continue;
      for (const m of d.maps) {
        if (!Array.isArray(m?.rounds) || !m.mapName || Object.hasOwn(Object.prototype, m.mapName)) continue;
        const r = (maps[m.mapName] ??= {
          games: 0,
          A: 0,
          B: 0,
          mid: 0,
          T: 0,
          force: 0,
          lost: 0,
          eco: 0,
          ecoB: 0,
        });
        if (r.games >= 5) continue;
        r.games++;
        let lost = false;
        for (const h of m.rounds) {
          if (!h) continue;
          const type = h.roundType?.[enemy];
          if (lost) {
            r.lost++;
            if (type === "force") r.force++;
          }
          lost = type === "pistol" && h.winnerKey !== enemy;
          if (h.sides?.[enemy] !== "T") continue;
          r.T++;
          if (/mid/i.test(h.strategy ?? "")) r.mid++;
          if (h.bombPlanted && ["A", "B"].includes(h.plantSite)) {
            if (type === "eco") {
              r.eco++;
              r.ecoB += Number(h.plantSite === "B");
            } else r[h.plantSite]++;
          }
        }
      }
    }
    const pairs = Object.fromEntries(
      team.players.map((p) => [
        p.id,
        Object.fromEntries(team.players.map((q) => [q.id, (counts.get(pairKey(p, q)) ?? 0) / 10])),
      ]),
    );
    const cohesion = series
      ? (((together / (5 * series)) * continuity) / series - 0.65) * Math.min(1, series / 5)
      : 0;
    return { broadcast, pairs, cohesion, series, together, maps, experience: Object.fromEntries(experience) };
  }
  return { teamA: report(a, b), teamB: report(b, a) };
}
export function counterPlan(state, map, call) {
  const report = state.team.report?.maps?.[map];
  if (!report || state.side !== "CT") return;
  const coach = state.team.coach;
  const weight =
    (Math.min(1, (report.A + report.B) / 12) * (coach.tacticalRating + coach.mapKnowledge)) / 200;
  const focus =
    report.eco >= 3 && state.lastEnemyBuy === "eco" && report.ecoB / report.eco > 0.65
      ? "B"
      : Math.abs(report.A - report.B) / (report.A + report.B) >= 0.23
        ? report.A > report.B
          ? "A"
          : "B"
        : null;
  if (focus && !call.stack && weight > 0.33) call.stack = focus;
  if (report.T >= 6 && report.mid / report.T > 0.32) call.press = Math.min(1, call.press + 0.22 * weight);
  call.scout = weight;
}
