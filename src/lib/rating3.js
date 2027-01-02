// Simulator Rating 3.0. No external service, RNG or input into combat.
// Integer sums make map, series and archive aggregation order independent.
const scale = 10000;
const keys = ["teamA", "teamB"];
const list = (a) => (Array.isArray(a) ? a : []);
const limit = (n, min, max) => Math.min(max, Math.max(min, n));
const fixed = (n) => Math.round(n * 100) / 100;
// Independent means for the two sides from 172 rounds, all eight maps.
const base = { CT: 0.333, T: 0.351 };
const price = { eco: 0.48, force: 0.78, full: 1, pistol: 0.6 };
const arms = {
  AWP: 1.19,
  AK: 1,
  AK47: 1,
  M4: 1,
  USP: 0.43,
  Glock: 0.43,
  GLOCK: 0.43,
  P250: 0.52,
  Deagle: 0.66,
  DEAGLE: 0.66,
  MP9: 0.73,
  MAC10: 0.73,
};

function equipment(label, team) {
  return Object.hasOwn(arms, label) ? arms[label] : team;
}

// Estimate a local change with the clock fixed at the event time.
// Post-plant CT still have to reach and defuse the bomb after the last kill.
function chance(units, planted, at) {
  let balance = 0,
    t = 0,
    ct = 0;
  for (const u of units.values()) {
    if (u.hp <= 0) continue;
    const power = (0.68 + (0.32 * u.hp) / 100) * (0.55 + 0.45 * u.gear);
    balance += u.side === "T" ? power : -power;
    if (u.side === "T") t++;
    else ct++;
  }
  if (!ct) return 1;
  if (!t && planted == null) return 0;
  const time =
    planted == null ? -0.13 - Math.max(0, at - 99) * 0.09 : 0.52 + Math.max(0, at - planted - 19) * 0.105;
  return 1 / (1 + Math.exp(-(0.99 * balance + time)));
}

function compute(round, live) {
  const units = new Map();
  for (const key of keys) {
    const value = round.economy?.[key + "EquipmentValue"];
    const gear = value > 0 ? limit(value / 22000, 0.44, 1.08) : (price[round.roundType?.[key]] ?? 1);
    const guns = new Map(live ? list(round.startLoadouts?.[key]).map((p) => [p.id, p.weaponLabel]) : []);
    for (const p of list(round.playerRoundStats?.[key])) {
      if (!p?.id) continue;
      units.set(p.id, {
        p,
        key,
        side: round.sides?.[key],
        hp: 100,
        gear: equipment(guns.get(p.id), gear),
        swing: 0,
        adjusted: 0,
        damage: 0,
        seen: 0,
        flash: 0,
        count: 0,
        death: 0,
      });
    }
  }
  let plant = null;
  for (const e of list(round.timeline)) {
    if (!e || (!live && e.gunHit)) continue;
    const at = e.elapsed ?? 0;
    const actor = units.get(e.killerId ?? e.actorId),
      victim = units.get(e.victimId);
    if (e.kind === "pickup" && actor && !e.kit) actor.gear = equipment(e.weaponLabel, actor.gear);
    if (e.kind === "bomb" && actor && (e.bombPlanted || e.defuse)) {
      const before = chance(units, plant, at);
      if (e.bombPlanted) plant = at;
      const delta = e.defuse ? before : chance(units, plant, at) - before;
      const others = [...units.values()].filter((o) => o.key !== actor.key && o.hp > 0);
      if (others.length) {
        // Share the pressure of an objective among the surviving opponents.
        const credit = Math.max(0, delta) * 0.45;
        actor.swing += credit;
        for (const other of others) other.swing -= credit / others.length;
      }
    }
    const kill = e.kind === "kill";
    if (!victim || victim.hp <= 0 || (!kill && e.kind !== "damage" && e.kind !== "hazard")) continue;
    const before = chance(units, plant, at);
    const damage = Math.min(victim.hp, Math.max(0, e.damage ?? 0));
    victim.hp = kill || e.fatal ? 0 : victim.hp - damage;
    const delta = Math.abs(chance(units, plant, at) - before);
    if (!actor || actor.key === victim.key) {
      if (actor && actor !== victim) actor.swing -= delta;
      continue;
    }
    const odds = actor.side === "T" ? before : 1 - before;
    const gear = limit(1 + 0.76 * (victim.gear - actor.gear), 0.48, 1.38);
    const weight = gear * (1 - 0.65 * limit((odds - 0.78) / 0.22, 0, 1));
    actor.damage += damage * weight;
    actor.seen += damage;
    let share = delta;
    victim.swing -= delta;
    if (kill) {
      actor.count++;
      actor.adjusted += weight;
      victim.death = limit(gear, 0.6, 1.25);
      const flash = units.get(e.flashAssistId);
      if (flash && flash !== actor && flash.key === actor.key) {
        flash.swing += delta * 0.28;
        flash.flash++;
        share -= delta * 0.28;
      }
      const bait = units.get(e.tradedPlayerId);
      if (e.traded && bait && bait !== actor && bait.key === actor.key) {
        bait.swing += delta * 0.16;
        share -= delta * 0.16;
      }
    }
    actor.swing += share;
  }
  const scores = new Map();
  for (const u of units.values()) {
    const p = u.p;
    const kills = p.kills ?? 0;
    const adjusted = u.adjusted + Math.max(0, kills - u.count);
    const damage = u.damage + Math.max(0, (p.damage ?? 0) - u.seen);
    const saved = p.survived && u.key !== round.winnerKey;
    const kast = kills || p.traded || p.assists || (p.survived && !saved);
    const clutch = round.clutch?.nickname === p.nickname && round.winnerKey === u.key ? round.clutch.size : 0;
    const score =
      0.24 * adjusted +
      0.00225 * damage +
      0.16 * Number(!!kast) +
      0.13 * (p.assists ?? 0) +
      0.07 * u.flash +
      0.14 * Math.min(2, Math.max(0, kills - 1)) * (kills ? adjusted / kills : 0) +
      0.09 * Math.min(4, clutch || 0) +
      1.15 * u.swing -
      (p.died ? 0.18 * (u.death || 1) * (p.traded ? 0.48 : 1) : 0);
    scores.set(p.id, [Math.round(score * scale), Math.round(u.swing * scale), Math.round(adjusted * scale)]);
  }
  return scores;
}

// Archives strip live snapshots and gun hits. Store three integers per
// player-round so the archived view does not have to guess those events.
export function scoreLiveRound(round) {
  const scores = compute(round, true);
  for (const k of keys) for (const p of round.playerRoundStats[k]) p.r3 = scores.get(p.id);
}
const cache = new WeakMap();
export function roundScore(round, p) {
  if (Array.isArray(p.r3) && p.r3.length === 3 && p.r3.every(Number.isFinite)) return p.r3;
  if (!cache.has(round)) cache.set(round, compute(round, false));
  return cache.get(round).get(p.id);
}

export function addRound(total, round, p) {
  const side = round.sides?.[p.teamKey];
  const row = roundScore(round, p);
  if (!row || (side !== "CT" && side !== "T")) return total;
  const out = total ?? { CT: 0, T: 0, ctPoints: 0, tPoints: 0, swing: 0, multi: 0 };
  out[side]++;
  out[side === "CT" ? "ctPoints" : "tPoints"] += row[0];
  out.swing += row[1];
  out.multi += Number(p.kills >= 2);
  return out;
}
export function mergeRating(total, next) {
  if (!next) return total;
  if (!total) return { ...next };
  for (const key of ["CT", "T", "ctPoints", "tPoints", "swing", "multi"]) total[key] += next[key];
  return total;
}
function estimate(points, n, expected) {
  if (!n) return null;
  const gap = (points / scale - expected) / (n + 3);
  return fixed(limit(1 + 1.24 * gap, 0.1, 3));
}
export function ratingMetrics(total) {
  if (!total || !(total.CT + total.T)) return {};
  const { CT, T, ctPoints, tPoints, swing, multi } = total,
    n = CT + T;
  return {
    rating: estimate(ctPoints + tPoints, n, CT * base.CT + T * base.T) ?? 1,
    ratingCT: estimate(ctPoints, CT, CT * base.CT),
    ratingT: estimate(tPoints, T, T * base.T),
    swingPercent: fixed((swing * 100) / scale / n),
    multiKillPercent: fixed((100 * multi) / n),
  };
}

// Exact v17 arithmetic for replay compatibility and summary-only imports.
export function legacyRating(kpr, dpr, adr, kast, impact, n) {
  const raw = (kpr * 0.73 + (0.44 - dpr) * 0.54 + (adr / 100) * 0.38 + kast * 0.16 + impact * 0.1) * 1.08;
  return limit(1 + (raw - 1) * limit((n - 1) / 8, 0.14, 1), 0.35, 2.08);
}
const views = new WeakMap();
// Read-only projections keep old replay fingerprints and stored awards intact.
export function ratingView(data) {
  if (
    !data ||
    !Array.isArray(data.players) ||
    !data.players.length ||
    data.players.every((p) => p?.ratingTotals)
  )
    return data;
  if (views.has(data)) return views.get(data);
  const totals = new Map();
  for (const m of list(data.maps))
    for (const r of list(m?.rounds)) {
      if (!r?.playerRoundStats) continue;
      for (const key of keys)
        for (const p of list(r.playerRoundStats[key])) {
          if (!p?.id) continue;
          totals.set(p.id, addRound(totals.get(p.id), r, p));
        }
    }
  if (
    !data.players.every(
      (p) => p?.id && totals.has(p.id) && totals.get(p.id)?.CT + totals.get(p.id)?.T === p.roundsPlayed,
    )
  ) {
    views.set(data, data);
    return data;
  }
  const players = data.players
    .map((p) => {
      const ratingTotals = totals.get(p.id);
      return { ...p, ratingTotals, ...ratingMetrics(ratingTotals) };
    })
    .sort((a, b) => b.rating - a.rating);
  const view = { ...data, players, mvp: players.find((p) => p.id === data.mvp?.id) ?? data.mvp };
  views.set(data, view);
  return view;
}

// A BO3 matching the archive filter can include two unrelated maps.
// Rebuild the selected map's counting stats as well as its rating.
export function playersOnMap(data, selected = "all") {
  if (selected === "all") return list(ratingView(data)?.players);
  const roster = new Map(
    list(data?.players)
      .filter(Boolean)
      .map((p) => [p.id, p]),
  );
  const rows = new Map();
  for (const map of list(data?.maps)) {
    if (map?.mapName !== selected) continue;
    for (const round of list(map.rounds)) {
      if (!round?.playerRoundStats) continue;
      for (const key of keys)
        for (const p of list(round.playerRoundStats[key])) {
          if (!p?.id || !roster.has(p.id)) continue;
          if (!rows.has(p.id))
            rows.set(p.id, {
              ...roster.get(p.id),
              ratingTotals: null,
              roundsPlayed: 0,
              kills: 0,
              deaths: 0,
              assists: 0,
              damage: 0,
              headshots: 0,
              openingKills: 0,
              entriesWon: 0,
              kastRounds: 0,
              tradedRounds: 0,
              survivedRounds: 0,
              bestRoundKills: 0,
              flashAssists: 0,
              clutchesWon: 0,
              clutchAttempts: 0,
            });
          const row = rows.get(p.id);
          row.ratingTotals = addRound(row.ratingTotals, round, p);
          row.roundsPlayed++;
          row.kills += p.kills || 0;
          row.deaths += Number(!!p.died);
          row.assists += p.assists || 0;
          row.damage += p.damage || 0;
          row.openingKills += Number(!!p.openingKill);
          row.entriesWon += Number(!!p.openingKill && round.sides?.[key] === "T");
          row.kastRounds += Number(!!(p.kills || p.traded || p.assists || p.survived));
          row.tradedRounds += Number(!!p.traded);
          row.survivedRounds += Number(!!p.survived);
          row.bestRoundKills = Math.max(row.bestRoundKills, p.kills || 0);
          row.clutchesWon += Number(round.clutch?.teamKey === key && round.clutch?.nickname === p.nickname);
        }
      for (const e of list(round.timeline)) {
        if (e?.clutchAttempt && rows.has(e.actorId)) rows.get(e.actorId).clutchAttempts++;
        if (e?.kind !== "kill") continue;
        if (e.headshot && rows.has(e.killerId)) rows.get(e.killerId).headshots++;
        if (e.flashAssistId && rows.has(e.flashAssistId)) rows.get(e.flashAssistId).flashAssists++;
      }
    }
  }
  return [...rows.values()].map((row) => ({ ...row, ...ratingMetrics(row.ratingTotals) }));
}
