// Called at scheduling time. Only completed, eligible series are included.
export function addResult(form, match, side, players) {
  const other = side === "teamA" ? "teamB" : "teamA";
  if (match.winnerKey === side || match.winnerKey === other) {
    form.results.push({
      won: match.winnerKey === side,
      tag: match[other]?.tag ?? match[other]?.name,
      score: match.seriesScore ? [match.seriesScore[side], match.seriesScore[other]].join("–") : "",
    });
  }
  for (const map of match.maps) {
    if (!map?.mapName || map.mapName in Object.prototype || ![side, other].includes(map.winnerKey)) continue;
    const record = (form.maps[map.mapName] ??= { wins: 0, played: 0 });
    record.played++;
    record.wins += Number(map.winnerKey === side);
  }
  for (const p of players) {
    const old =
      Array.isArray(match.players) &&
      match.players.find((q) => q?.teamKey === side && (q.id ? q.id === p.id : q.nickname === p.nickname));
    if (!old || !Number.isFinite(old.rating) || p.id in Object.prototype) continue;
    const row = (form.players[p.id] ??= { rating: 0, played: 0 });
    row.rating += old.rating;
    row.played++;
  }
}

export function previewTeam(team, map, report = team.report) {
  const history = report?.broadcast,
    record = history?.maps[map];
  const results = history?.results ?? [];
  const players = team.players.map((p) => {
    const f = history?.players[p.id];
    const rating = f?.played ? f.rating / f.played : null;
    const skill = (p.aim * 2 + p.gameSense + p.clutch + p.consistency) / 5;
    return {
      ...p,
      rating,
      strength:
        skill +
        (rating == null ? 0 : Math.min(1, f.played / 5) * Math.max(-6, Math.min(6, (rating - 1) * 15))),
    };
  });
  const star = players.reduce((a, b) => (a.strength > b.strength ? a : b));
  // Shrink short streaks and small map samples towards 50%.
  const form = (results.filter((r) => r.won).length - results.length / 2) / (results.length + 6);
  const affinity = record ? (record.wins - record.played / 2) / (record.played + 4) : 0;
  const power = players.reduce((sum, p) => sum + p.strength, 0) / players.length + form * 8 + affinity * 12;
  return { players, star, record, power, results: results.slice(0, 5) };
}

export function mapEstimate(a, b) {
  return Math.max(10, Math.min(90, Math.round(100 / (1 + Math.exp((b.power - a.power) / 12)))));
}
