import { mergeRating, ratingMetrics, ratingView } from "./rating3.js";
import { resolveRadarZoneLabel } from "./radar.js";
import { elevation } from "./terrain.js";
const rate = (wins, attempts) => (attempts ? Math.round((100 * wins) / attempts) : null);
const list = (value) => (Array.isArray(value) ? value : []);
function bucket(table, key, initial) {
  if (!table.has(key)) table.set(key, { key, ...initial });
  return table.get(key);
}

// Use round events instead of series totals so selecting one map in a BO5
// cannot count its four neighbours. Older exports kept payloads inside meta.
export function roundStats(entries, selected = "all") {
  const people = new Map(),
    locations = new Map(),
    pairs = new Map(),
    results = new Map();
  function player(nickname) {
    if (!nickname) return null;
    return bucket(people, String(nickname).toLowerCase(), {
      nickname,
      kills: 0,
      deaths: 0,
      converted: 0,
      won: 0,
      total: 0,
      bySize: {},
      smokes: 0,
      fire: 0,
      flashes: 0,
      flashAssists: 0,
      utilityDamage: 0,
      traded: 0,
      high: 0,
      byMap: {},
      rounds: 0,
    });
  }
  for (const entry of entries) {
    if (!entry?.data || entry.includedInStats === false) continue;
    const { teamA, teamB } = entry.data;
    const names = [teamA?.name, teamB?.name].filter(Boolean).sort();
    const maps = list(entry.data.maps).filter((m) => m && (selected === "all" || selected === m.mapName));
    if (names.length === 2 && maps.length) {
      const pair = bucket(pairs, JSON.stringify(names), {
        name: names.join("  /  "),
        meetings: 0,
        left: 0,
        right: 0,
        leftMaps: 0,
        rightMaps: 0,
      });
      const leftKey = names[0] === teamA.name ? "teamA" : "teamB";
      pair.meetings++;
      if (entry.data.winnerKey) pair[entry.data.winnerKey === leftKey ? "left" : "right"]++;
      for (const map of maps) if (map.winnerKey) pair[map.winnerKey === leftKey ? "leftMaps" : "rightMaps"]++;
      if (selected === "all")
        for (const p of list(ratingView(entry.data).players)) {
          if (!p?.nickname || !Number.isFinite(p.rating)) continue;
          const row = bucket(results, p.nickname.toLowerCase(), {
            nickname: p.nickname,
            series: 0,
            points: 0,
            rounds: 0,
            scores: [],
          });
          const weight = p.roundsPlayed || 1;
          row.series++;
          row.ratingTotals = mergeRating(row.ratingTotals, p.ratingTotals);
          row.points += weight * p.rating;
          row.rounds += weight;
          row.scores.push({ date: entry.matchDate ?? entry.date, rating: p.rating });
        }
    }
    const ids = new Map(
      list(entry.data.players)
        .filter(Boolean)
        .map((p) => [p.id, p.nickname]),
    );
    for (const map of maps)
      for (const r of list(map.rounds)) {
        if (!r) continue;
        for (const key of ["teamA", "teamB"])
          for (const p of list(r.playerRoundStats?.[key])) {
            if (!p?.nickname) continue;
            ids.set(p.id, p.nickname);
            player(p.nickname).rounds++;
          }
        const events = list(r.timeline)
          .filter(Boolean)
          .map((e) => (e.meta ? { ...e, ...e.meta } : e));
        const kills = events.filter((e) => e.kind === "kill");
        const first = kills.find((e) => e.openingKill) ?? kills[0];
        const win = player(first?.killerNickname),
          loss = player(first?.victimNickname);
        if (win) {
          win.kills++;
          win.converted += Number(Boolean(r.winnerKey) && first.killerTeamKey === r.winnerKey);
          win.byMap[map.mapName] = (win.byMap[map.mapName] ?? 0) + 1;
        }
        if (loss) loss.deaths++;
        for (const e of kills) {
          const name = player(e.killerNickname);
          const site = e.killerSite ?? e.site;
          if (name && e.traded) name.traded++;
          if (
            name &&
            e.killerPositionSeed?.x != null &&
            e.victimPositionSeed?.x != null &&
            elevation(map.mapName, e.killerPositionSeed) - elevation(map.mapName, e.victimPositionSeed) > 64
          )
            name.high++;
          if (e.grenadeKill) {
            const thrower = player(ids.get(e.killerId));
            if (thrower) thrower.utilityDamage += e.damage || 0;
          }
          if (e.flashAssistId) {
            const support = player(ids.get(e.flashAssistId));
            if (support) support.flashAssists++;
          }
          for (const [zone, lane, field] of [
            [e.killerZone, site, "kills"],
            [e.zone, e.victimSite ?? e.site, "deaths"],
          ]) {
            if (!zone) continue;
            const label = resolveRadarZoneLabel(map.mapName, zone, lane);
            const row = bucket(locations, JSON.stringify([map.mapName, label]), {
              map: map.mapName,
              zone: label,
              kills: 0,
              deaths: 0,
              firstDeaths: 0,
            });
            row[field]++;
            if (field === "deaths" && e === first) row.firstDeaths++;
          }
        }
        const attempts = new Set();
        for (const e of events) {
          const actor = player(ids.get(e.actorId));
          if (!actor) continue;
          if (e.kind === "smoke") actor.smokes++;
          if (e.grenade === "flash" || (e.kind === "flash" && e.thrownAt == null)) actor.flashes++;
          if (e.kind === "utility" && ["molotov", "incendiary"].includes(e.grenade)) actor.fire++;
          if (
            e.utilityHit ||
            e.grenade === "he" ||
            e.fireDamage ||
            (e.kind === "damage" && e.label?.includes(" burns "))
          )
            actor.utilityDamage += e.damage || 0;
          if (e.clutchAttempt) attempts.add(actor);
        }
        const winner = player(r.clutch?.nickname);
        if (winner && r.clutch.won !== false) {
          attempts.add(winner);
          winner.won++;
          winner.bySize[r.clutch.size] = (winner.bySize[r.clutch.size] ?? 0) + 1;
        }
        for (const actor of attempts) actor.total++;
      }
  }
  const all = [...people.values()];
  const openings = all
    .filter((p) => p.kills + p.deaths)
    .map((p) => {
      const [bestMap, bestMapKills] = Object.entries(p.byMap).sort((a, b) => b[1] - a[1])[0] ?? ["—", 0];
      return {
        nickname: p.nickname,
        kills: p.kills,
        deaths: p.deaths,
        success: rate(p.kills, p.kills + p.deaths),
        conversion: rate(p.converted, p.kills),
        bestMap,
        bestMapKills,
      };
    })
    .sort((a, b) => b.kills - a.kills || b.success - a.success);
  const clutches = all
    .filter((p) => p.total)
    .map((p) => ({
      nickname: p.nickname,
      won: p.won,
      total: p.total,
      lost: p.total - p.won,
      winRate: rate(p.won, p.total),
      bySize: p.bySize,
    }))
    .sort((a, b) => b.won - a.won || b.winRate - a.winRate);
  const utility = all
    .filter((p) => p.rounds || p.flashes || p.smokes || p.fire)
    .map(({ nickname, rounds, smokes, fire, flashes, flashAssists, utilityDamage, traded, high }) => ({
      nickname,
      rounds,
      smokes,
      fire,
      flashes,
      flashAssists,
      utilityDamage,
      traded,
      high,
    }))
    .sort((a, b) => b.utilityDamage - a.utilityDamage);
  const form = [...results.values()]
    .map((row) => {
      const scores = row.scores.sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(-10);
      return {
        nickname: row.nickname,
        series: row.series,
        rounds: row.rounds,
        rating: ratingMetrics(row.ratingTotals).rating ?? +(row.points / row.rounds).toFixed(2),
        last: scores.at(-1).rating,
        delta: +(scores.at(-1).rating - scores[0].rating).toFixed(2),
        scores,
      };
    })
    .sort((a, b) => b.rating - a.rating || b.rounds - a.rounds);
  return {
    openings,
    clutches,
    utility,
    form,
    positions: [...locations.values()].sort((a, b) => b.deaths - a.deaths),
    duels: [...pairs.values()].sort((a, b) => b.meetings - a.meetings),
  };
}
