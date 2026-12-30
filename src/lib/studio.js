import { distance } from "./navigation.js";
import { individualSight } from "./broadcast.js";
import { canSee } from "./movement.js";

export const clipMs = 2400,
  reelMs = 3 * clipMs,
  studioMs = 5800,
  breakMs = reelMs + studioMs + 5200;

export function highlights(rounds) {
  const clips = [];
  for (const [index, round] of rounds.entries()) {
    const kills = round.timeline.filter(
      (e) => e.kind === "kill" && e.victimPositionSeed && e.killerPositionSeed,
    );
    const stats = Object.values(round.playerRoundStats).flat();
    const best = stats
      .map((p) => {
        const kill = kills.findLast((e) => e.killerId === p.id);
        const clutch =
          round.clutch?.nickname === p.nickname && round.clutch?.teamKey === p.teamKey
            ? round.clutch.size
            : 0;
        const run = kills.filter((e) => e.killerId === p.id && kill.elapsed - e.elapsed < 4).length;
        return {
          kill,
          hero: p,
          index,
          clutch,
          score: clutch * 5 + p.kills * 2 + run + (kill?.collateral ? 2 : 0) + Number(!!kill?.throughSmoke),
        };
      })
      .filter((c) => c.kill)
      .sort((a, b) => b.score - a.score)[0];
    if (best) clips.push(best);
  }
  return clips.sort((a, b) => b.score - a.score).slice(0, 3);
}

export function clipTime(kill, ms) {
  // 1.65 seconds of set-up, then half speed across the shot.
  const t = Math.max(0, Math.min(clipMs, ms));
  return Math.max(0, kill.elapsed + (t < 1100 ? (t - 1100) * 0.0015 - 0.35 : (t - 1800) * 0.0005));
}

export function studio(rounds) {
  const duels = new Map(),
    players = new Map();
  const sides = ["teamA", "teamB"];
  const teams = Object.fromEntries(
    sides.map((k) => [k, { awp: 0, flashes: 0, damage: 0, lostEntry: 0, lostPlant: 0, time: 0 }]),
  );
  for (const round of rounds) {
    const stats = Object.values(round.playerRoundStats).flat();
    for (const p of stats) {
      const rec = players.get(p.id) ?? { ...p, kills: 0, deaths: 0, total: 0 };
      rec.kills += p.kills;
      rec.deaths += Number(p.died);
      rec.total += p.damage;
      players.set(p.id, rec);
    }
    const loss = teams[round.loserKey];
    if (round.bombPlanted && round.winnerSide === "CT") loss.lostPlant++;
    if (round.reason === "time") loss.time++;
    let first = true;
    for (const e of round.timeline) {
      const owner = e.killerTeamKey ?? players.get(e.actorId)?.teamKey;
      if (owner && e.kind === "flash" && !e.friendly) teams[owner].flashes++;
      if (owner && (e.utilityHit || e.fireDamage || e.grenadeKill)) teams[owner].damage += e.damage ?? 0;
      if (e.kind !== "kill" || !teams[e.killerTeamKey]) continue;
      if (first && e.killerTeamKey === round.winnerKey) loss.lostEntry++;
      first = false;
      if (e.weaponLabel === "AWP") teams[e.killerTeamKey].awp++;
      const a = e.killerTeamKey === "teamA" ? e.killerId : e.victimId;
      const b = e.killerTeamKey === "teamA" ? e.victimId : e.killerId;
      const key = JSON.stringify([a, b]);
      const pair = duels.get(key) ?? {
        a: players.get(a)?.nickname,
        b: players.get(b)?.nickname,
        teamA: 0,
        teamB: 0,
      };
      pair[e.killerTeamKey]++;
      duels.set(key, pair);
    }
  }
  for (const k of sides) {
    const squad = [...players.values()].filter((p) => p.teamKey === k);
    teams[k].star = squad.sort((a, b) => b.kills - a.kills || b.total - a.total)[0];
  }
  const duel = [...duels.values()].sort((a, b) => b.teamA + b.teamB - a.teamA - a.teamB)[0];
  return { teams, duel };
}

// Pick an actual active exchange first, otherwise the closest potential contact.
export function sightPair(map, rows, clouds, at, blind, burst) {
  let best;
  for (const a of rows)
    for (const b of rows) {
      if (b.t.side !== "CT" || a.t.side !== "T") continue;
      const d = distance(a.p, b.p);
      const active = burst?.t === a.t.id && burst?.ct === b.t.id;
      if (!active && (d > 135 || best?.active || d >= best?.d)) continue;
      const seen = individualSight(map, a, b.p, clouds, at, blind),
        back = individualSight(map, b, a.p, clouds, at, blind);
      const reason =
        seen || back
          ? "clear"
          : !canSee(map, a.p, b.p, [])
            ? "wall"
            : !canSee(map, a.p, b.p, clouds)
              ? "smoke"
              : "angle";
      best = { a, b, d, active, seen, back, reason };
    }
  return best;
}
