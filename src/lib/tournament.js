import { mergeRating, ratingMetrics, ratingView } from "./rating3.js";
// The schedule is a pure projection of completed series. No mutable "next round"
// pointer, and no partial score can advance a team into a dependent fixture.
export const formats = ["single", "double", "groups", "swiss"];
export function validEvent(e) {
  return (
    !!e &&
    typeof e.id === "string" &&
    /^[a-z0-9-]{1,60}$/i.test(e.id) &&
    typeof e.name === "string" &&
    e.name.trim().length > 0 &&
    formats.includes(e.format) &&
    ["BO1", "BO3", "BO5"].includes(e.series) &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.start) &&
    Number.isFinite(Date.parse(e.start)) &&
    Number(e.start.slice(0, 4)) < 9999 &&
    Array.isArray(e.teams) &&
    (e.format === "swiss" ? [8, 16] : [4, 8, 16]).includes(e.teams.length) &&
    e.teams.every((t) => typeof t?.id === "string" && t.id && typeof t.name === "string") &&
    new Set(e.teams.map((t) => t.id)).size === e.teams.length
  );
}
export function eventOf(entry) {
  return entry?.data?.record?.settings?.competition;
}
const pair = (a, b) => JSON.stringify([a, b].sort());
// Minimize rematches first, then differences in current record. Bitmasks
// make pairing bounded even for the full sixteen-team field.
function swissPairs(players, table, played) {
  const memo = new Map();
  function solve(mask) {
    if (!mask) return { cost: 0, pairs: [] };
    if (memo.has(mask)) return memo.get(mask);
    const i = 31 - Math.clz32(mask),
      a = players[i];
    let best = { cost: Infinity };
    for (let j = 0; j < i; j++) {
      if (!(mask & (1 << j))) continue;
      const b = players[j],
        x = table.get(a),
        y = table.get(b);
      const rest = solve(mask ^ (1 << i) ^ (1 << j));
      const cost =
        rest.cost +
        1000 * Number(played.has(pair(a, b))) +
        20 * Math.abs(x.w - y.w) +
        Math.abs(i + j - players.length + 1);
      if (cost < best.cost) best = { cost, pairs: [[b, a], ...rest.pairs] };
    }
    memo.set(mask, best);
    return best;
  }
  return solve((1 << players.length) - 1).pairs;
}
function seeds(n) {
  let order = [0, 1];
  while (order.length < n) {
    const max = order.length * 2 - 1;
    order = order.flatMap((i) => [i, max - i]);
  }
  return order;
}
export function schedule(event, history = []) {
  if (!validEvent(event)) throw Error("Invalid tournament");
  const ids = event.teams.map((t) => t.id);
  const table = new Map(ids.map((id, i) => [id, { id, seed: i, w: 0, l: 0, diff: 0, rivals: [] }]));
  const rounds = [],
    played = new Set(),
    results = new Map(),
    conflicts = [],
    accepted = [],
    awards = new Map();
  const state = { rounds, table, conflicts, accepted, champion: null, awards: [] };
  for (const entry of history) {
    const meta = eventOf(entry);
    if (meta?.event?.id !== event.id) continue;
    if (results.has(meta.slot)) conflicts.push(meta.slot);
    else results.set(meta.slot, entry);
  }
  const buchholz = (id) => table.get(id).rivals.reduce((n, x) => n + table.get(x).w - table.get(x).l, 0);
  const compare = (a, b) => {
    const x = table.get(a),
      y = table.get(b);
    return y.w - x.w || x.l - y.l || buchholz(b) - buchholz(a) || y.diff - x.diff || x.seed - y.seed;
  };
  state.standings = () =>
    [...table.values()].sort((a, b) => (a.group ?? "").localeCompare(b.group ?? "") || compare(a.id, b.id));
  function play(label, pairs, stage, qualifying = false) {
    const day = rounds.length;
    const date = new Date(Date.parse(event.start) + day * 86400000).toISOString().slice(0, 10);
    const games = pairs.map(([a, b], i) => {
      const slot = day + "-" + i;
      const game = { a, b, slot, date, label, stage, series: event.series };
      const entry = results.get(slot),
        d = entry?.data;
      if (!entry) return game;
      const x = d.seriesScore?.teamA,
        y = d.seriesScore?.teamB,
        needed = (Number(event.series[2]) + 1) / 2;
      if (
        d.teamA?.id !== a ||
        d.teamB?.id !== b ||
        d.format !== event.series ||
        ![x, y].every((n) => Number.isInteger(n) && n >= 0) ||
        x === y ||
        Math.max(x, y) !== needed ||
        d.winnerKey !== (x > y ? "teamA" : "teamB")
      ) {
        conflicts.push(slot);
        return game;
      }
      const winner = x > y ? a : b,
        loser = x > y ? b : a;
      accepted.push(entry);
      if (qualifying) {
        played.add(pair(a, b));
        table.get(winner).w++;
        table.get(loser).l++;
        for (const [id, rival, diff] of [
          [a, b, x - y],
          [b, a, y - x],
        ]) {
          const row = table.get(id);
          row.rivals.push(rival);
          row.diff += diff;
        }
      }
      for (const p of Array.isArray(d.players) ? ratingView(d).players : []) {
        if (typeof p?.nickname !== "string" || !Number.isFinite(p.rating)) continue;
        const team = p.teamKey === "teamA" ? a : b;
        const key = JSON.stringify([team, p.nickname]);
        const r = awards.get(key) ?? { team, name: p.nickname, sum: 0, n: 0 };
        r.ratingTotals = mergeRating(r.ratingTotals, p.ratingTotals);
        r.sum += p.rating;
        r.n++;
        awards.set(key, r);
      }
      return { ...game, entry, winner, loser, score: [x, y] };
    });
    rounds.push({ label, date, games });
    if (!games.every((g) => g.winner) || conflicts.length) return null;
    return { w: games.map((g) => g.winner), l: games.map((g) => g.loser) };
  }
  function finish(id) {
    state.champion = id;
    state.awards = [...awards.values()]
      .filter((p) => p.n >= 2)
      .map((p) => ({ ...p, rating: ratingMetrics(p.ratingTotals).rating ?? p.sum / p.n }))
      .sort((a, b) => b.rating - a.rating || b.n - a.n)
      .slice(0, 4);
    return state;
  }
  const adjacent = (arr) => arr.flatMap((id, i) => (i % 2 ? [] : [[id, arr[i + 1]]]));
  let upper = seeds(ids.length).map((i) => ids[i]),
    lower = [];
  if (event.format === "groups") {
    const groups = Array.from({ length: ids.length / 4 }, (_, i) =>
      ids.filter((_, k) => k % (ids.length / 4) === i),
    );
    groups.forEach((g, i) => g.forEach((id) => (table.get(id).group = String.fromCharCode(65 + i))));
    for (const [i, order] of [
      [0, 3, 1, 2],
      [0, 2, 3, 1],
      [0, 1, 2, 3],
    ].entries()) {
      if (
        !play(
          "Groups · " + (i + 1),
          groups.flatMap((g) => adjacent(order.map((j) => g[j]))),
          "Group Stage",
          true,
        )
      )
        return state;
    }
    groups.forEach((g) => g.sort(compare));
    upper = groups.flatMap((g, i) => [g[0], groups[(i + Math.floor(groups.length / 2)) % groups.length][1]]);
  } else if (event.format === "swiss") {
    const max = ids.length === 8 ? 2 : 3;
    for (let i = 1; i < max * 2; i++) {
      const pool = ids.filter((id) => table.get(id).w < max && table.get(id).l < max).sort(compare);
      if (
        !play(
          "Swiss · " + i,
          i === 1
            ? pool.slice(0, pool.length / 2).map((id, j) => [id, pool[pool.length - j - 1]])
            : swissPairs(pool, table, played),
          "Swiss Stage",
          true,
        )
      )
        return state;
    }
    const qualified = ids.filter((id) => table.get(id).w === max).sort(compare);
    upper = seeds(qualified.length).map((i) => qualified[i]);
  }
  const double = event.format === "double";
  let step = 0;
  while (upper.length > 1) {
    const stage = { 2: "Final", 4: "Semifinal", 8: "Quarterfinal" }[upper.length] ?? "Play-In";
    const up = play(
      double ? "Upper · " + ++step : stage,
      adjacent(upper),
      double && upper.length === 2 ? "Semifinal" : stage,
    );
    if (!up) return state;
    upper = up.w;
    if (!double) continue;
    if (!lower.length) lower = up.l;
    else {
      const down = play(
        "Lower · " + (2 * step - 2),
        lower.map((id, i) => [id, up.l[lower.length - i - 1]]),
        "Play-In",
      );
      if (!down) return state;
      lower = down.w;
    }
    if (lower.length > 1) {
      const down = play("Lower · " + (2 * step - 1), adjacent(lower), "Play-In");
      if (!down) return state;
      lower = down.w;
    }
  }
  if (!double) return finish(upper[0]);
  const final = play("Grand Final", [[upper[0], lower[0]]], "Final");
  if (!final) return state;
  if (final.w[0] === upper[0]) return finish(upper[0]);
  const reset = play("Bracket Reset", [[upper[0], lower[0]]], "Final");
  return reset ? finish(reset.w[0]) : state;
}
