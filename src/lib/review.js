import { slimEntryForSync } from "./archivePayload.js";
import { mapLayout, distance } from "./navigation.js";
export const reference = {
  // scripts/demo-study.py, CS2_MAJOR, 5 s intervals
  Ancient: [46.9, 25, 64, 61.2, 6.78, 5.64],
  Anubis: [42.3, 40, 79, 63.2, 6.6, 5.56],
  Cache: [53.5, 30, 77, 53.1, 6.76, 5.03],
  Dust: [49.5, 40, 81, 52.4, 6.55, 4.91],
  Inferno: [51.4, 40, 82, 58.1, 6.65, 5.86],
  Mirage: [55, 35, 72, 47.1, 6.52, 5.1],
  Nuke: [58.7, 30, 76, 46, 6.46, 5.13],
  Overpass: [56.3, 40, 90, 44, 6.23, 5.57],
};
export function fingerprint(results) {
  const { maps, seriesScore, players, winnerKey } = slimEntryForSync({ data: results }).data;
  return JSON.stringify([seriesScore, winnerKey, players, maps]);
}
export function bestRound(rounds) {
  let score = -1,
    selection = 0;
  rounds.forEach((r, i) => {
    const top = Math.max(
      ...Object.values(r.playerRoundStats)
        .flat()
        .map((x) => x.kills),
    );
    const value =
      (r.clutch?.size ?? 0) * 2 + top + (top >= 4 ? 3 : 0) + Number(r.roundType[r.winnerKey] === "eco");
    if (value > score) {
      score = value;
      selection = i;
    }
  });
  return selection;
}
export function labRow() {
  return {
    n: 0,
    ct: 0,
    plant: [],
    opening: [],
    smoke: 0,
    fire: 0,
    flash: 0,
    pro: 0,
    duels: 0,
    hs: 0,
    traded: 0,
    ace: 0,
    clutch: 0,
    dist: 0,
    zones: {},
    scores: {},
    ot: 0,
  };
}
export function measure(row, r) {
  row.n++;
  row.ct += Number(r.winnerSide === "CT");
  if (r.plantedAt) row.plant.push(r.plantedAt);
  if (r.clutch) row.clutch++;
  if (
    Object.values(r.playerRoundStats)
      .flat()
      .some((p) => p.kills === 5)
  )
    row.ace++;
  const kills = r.timeline.filter((e) => e.kind === "kill");
  if (kills.length) row.opening.push(kills[0].elapsed);
  for (const e of r.timeline) {
    if (e.lineup != null || e.sample != null) row.pro++;
    if (e.grenade === "flash") row.flash++;
    if (e.kind === "smoke") row.smoke++;
    if (["molotov", "incendiary"].includes(e.grenade)) row.fire++;
    if (e.kind !== "kill") continue;
    row.zones[e.zone] = (row.zones[e.zone] ?? 0) + 1;
    if (e.grenadeKill) continue;
    row.duels++;
    row.hs += Number(e.headshot);
    row.traded += Number(e.traded);
    row.dist += (distance(e.killerPositionSeed, e.victimPositionSeed) * 250) / mapLayout(r.mapName).speed;
  }
}
export function labValues(r) {
  const median = (a) => (a.length ? [...a].sort((a, b) => a - b)[Math.floor(a.length / 2)] : null);
  return [
    (100 * r.ct) / r.n,
    median(r.opening),
    median(r.plant),
    (100 * r.plant.length) / r.n,
    r.smoke / r.n,
    r.fire / r.n,
    r.flash / r.n,
    r.pro / r.n,
    (100 * r.hs) / (r.duels || 1),
    (100 * r.traded) / (r.duels || 1),
    r.dist / (r.duels || 1),
    r.clutch,
    r.ace,
    r.ot,
  ];
}
export function performance(entries, map) {
  const people = new Map();
  for (const entry of entries)
    for (const m of entry.data?.maps ?? []) {
      if (map !== "all" && m.mapName !== map) continue;
      for (const r of m.rounds ?? []) {
        if (!r.playerRoundStats) continue;
        const byId = new Map();
        for (const p of Object.values(r.playerRoundStats).flat()) {
          if (!p?.nickname) continue;
          const k = p.nickname.toLowerCase();
          if (!people.has(k))
            people.set(k, {
              name: p.nickname,
              n: 0,
              live: 0,
              k: 0,
              adjusted: 0,
              swing: 0,
              opens: 0,
              tries: 0,
              wins: 0,
              clutches: 0,
            });
          const row = people.get(k);
          row.n++;
          row.live += Number(p.survived || false);
          byId.set(p.id, row);
        }
        const count = { teamA: 5, teamB: 5 };
        const odds = (k) => 1 / (1 + Math.exp((count[k === "teamA" ? "teamB" : "teamA"] - count[k]) * 0.81));
        for (const e of r.timeline ?? []) {
          if (e.fatal && e.victimTeamKey in count) count[e.victimTeamKey]--;
          if (e.clutchAttempt && byId.has(e.actorId)) byId.get(e.actorId).clutches++;
          if (e.kind !== "kill" || !byId.has(e.killerId) || !byId.has(e.victimId)) continue;
          const k = byId.get(e.killerId),
            v = byId.get(e.victimId);
          const before = odds(e.killerTeamKey);
          count[e.victimTeamKey]--;
          const swing = odds(e.killerTeamKey) - before;
          k.swing += swing;
          v.swing -= swing;
          k.k++;
          const eco = r.roundType?.[e.victimTeamKey] === "eco" && r.roundType?.[e.killerTeamKey] !== "eco";
          k.adjusted += (eco ? 0.56 : 1) * (before < 0.25 ? 1.18 : before > 0.86 ? 0.65 : 1);
          if (e.openingKill) {
            k.opens++;
            k.tries++;
            v.tries++;
          }
        }
        const win = people.get(r.clutch?.nickname?.toLowerCase());
        if (win) win.wins++;
      }
    }
  return [...people.values()]
    .map((p) => ({
      ...p,
      impact: (p.adjusted + 0.45 * p.opens + 0.75 * p.wins) / p.n,
      rating:
        0.53 +
        (0.62 * p.adjusted) / p.n +
        (0.25 * p.live) / p.n +
        (0.15 * p.opens) / p.n +
        (0.18 * p.wins) / p.n +
        (0.6 * p.swing) / p.n,
    }))
    .sort((a, b) => b.rating - a.rating);
}
