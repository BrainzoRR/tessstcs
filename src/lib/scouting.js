import { addRound, ratingView } from "./rating3.js";
import { derivePlayerMetrics } from "./archiveStats.js";
const list = (n) => (Array.isArray(n) ? n : []);
const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");
const key = (name) => String(name).trim().toLowerCase();
function bucket(table, id, obj) {
  if (!table.has(id)) table.set(id, { key: id, ...obj });
  return table.get(id);
}
export function period(months, now = new Date()) {
  const end = new Date(now),
    start = new Date(now);
  start.setUTCDate(1);
  start.setUTCMonth(start.getUTCMonth() - months);
  start.setUTCDate(
    Math.min(
      end.getUTCDate(),
      new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0)).getUTCDate(),
    ),
  );
  return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
}
export function scouting(entries, filter = "all") {
  const sides = new Map(),
    arms = new Map(),
    ranking = new Map(),
    teams = new Map(),
    awards = new Map();
  const raw = entries.filter((e) => e?.data && e.includedInStats !== false);
  for (const { data: d } of raw)
    for (const k of ["teamA", "teamB"]) {
      if (!d[k]?.name) continue;
      const t = bucket(teams, d[k].name, { wins: 0, series: 0 });
      t.wins += Number(d.winnerKey === k);
      t.series++;
    }
  const elite = new Set(
    [...teams.values()]
      .sort((a, b) => b.wins - a.wins || a.series - b.series || a.key.localeCompare(b.key))
      .slice(0, 5)
      .map((t) => t.key),
  );
  function table(data, nickname, section) {
    const id = JSON.stringify([key(nickname), section]);
    return bucket(data, id, {
      nickname,
      section,
      roundsPlayed: 0,
      kills: 0,
      deaths: 0,
      damage: 0,
      assists: 0,
      entriesWon: 0,
      kastRounds: 0,
      openingKills: 0,
      traded: 0,
      headshots: 0,
      clutchesWon: 0,
      clutchAttempts: 0,
      bestRoundKills: 0,
    });
  }
  function weapon(nickname, label) {
    label = { AK: "AK47", "TEC-9": "TEC9", 57: "FIVESEVEN", "MAC-10": "MAC10", UMP: "UMP45" }[label] ?? label;
    return bucket(arms, JSON.stringify([key(nickname), label]), {
      nickname,
      weapon: label,
      kills: 0,
      hs: 0,
      shots: 0,
      hits: 0,
      damage: 0,
    });
  }
  for (const entry of raw) {
    const d = ratingView(entry.data);
    if (filter === "all") {
      const rated = list(d.players)
        .filter((p) => p?.nickname && Number.isFinite(p.rating))
        .sort((a, b) => b.rating - a.rating);
      const mvp = d.mvp?.nickname ?? rated[0]?.nickname;
      for (const p of rated) {
        const row = bucket(awards, key(p.nickname), { mvp: 0, evp: 0 });
        if (p.nickname === mvp) row.mvp++;
        else if (rated.filter((q) => q.nickname !== mvp).indexOf(p) < 2 && p.rating >= 1.1) row.evp++;
      }
    }
    for (const m of list(d.maps)) {
      if (!m || (filter !== "all" && m.mapName !== filter)) continue;
      for (const r of list(m.rounds)) {
        if (!r?.playerRoundStats) continue;
        const ids = new Map();
        for (const k of ["teamA", "teamB"]) {
          const side = r.sides?.[k];
          const outside = elite.has(d[k === "teamA" ? "teamB" : "teamA"]?.name);
          for (const p of list(r.playerRoundStats[k])) {
            if (!p?.nickname) continue;
            ids.set(p.id, p.nickname);
            const groups = [table(ranking, p.nickname, "overall")];
            if (side) groups.push(table(sides, p.nickname, side));
            if (outside) groups.push(table(sides, p.nickname, "Top 5"));
            for (const row of groups) {
              row.ratingTotals = addRound(row.ratingTotals, r, p);
              row.roundsPlayed++;
              row.kills += p.kills || 0;
              row.deaths += Number(!!p.died);
              row.damage += p.damage || 0;
              row.openingKills += Number(!!p.openingKill);
              row.entriesWon += Number(!!p.openingKill && side === "T");
              row.assists += p.assists || 0;
              row.traded += Number(!!p.traded);
              row.kastRounds += Number(Boolean(p.kills || p.assists || p.survived || p.traded));
            }
          }
        }
        for (const [id, byGun] of Object.entries(r.shooting ?? {})) {
          if (!ids.has(id)) continue;
          for (const [name, counts] of Object.entries(byGun ?? {})) {
            if (!Array.isArray(counts)) continue;
            const row = weapon(ids.get(id), name);
            row.shots += counts[0];
            row.hits += counts[1];
            row.damage += counts[2];
          }
        }
        for (const event of list(r.timeline)) {
          const e = event?.meta ? { ...event, ...event.meta } : event;
          if (e?.kind !== "kill" || !e.killerNickname) continue;
          const id = r.shooting?.[e.killerId];
          const label =
            e.weaponId ?? Object.keys(id ?? {}).find((k) => k === e.weaponLabel) ?? e.weaponLabel ?? "—";
          const row = weapon(e.killerNickname, label);
          row.kills++;
          row.hs += Number(!!e.headshot);
        }
      }
    }
  }
  const metrics = (rows) =>
    [...rows.values()]
      .map((r) => ({
        key: r.key,
        nickname: r.nickname,
        section: r.section,
        rounds: r.roundsPlayed,
        kills: r.kills,
        deaths: r.deaths,
        traded: pct(r.traded, r.deaths),
        ...derivePlayerMetrics(r),
      }))
      .sort((a, b) => b.rating - a.rating || b.rounds - a.rounds);
  return {
    splits: metrics(sides),
    arms: [...arms.values()]
      .map((r) => ({ ...r, accuracy: pct(r.hits, r.shots) }))
      .sort((a, b) => b.kills - a.kills || b.shots - a.shots),
    leaders: metrics(ranking)
      .slice(0, 20)
      .map((r, i) => ({
        ...r,
        rank: i + 1,
        mvp: awards.get(key(r.nickname))?.mvp ?? "—",
        evp: awards.get(key(r.nickname))?.evp ?? "—",
      })),
  };
}
