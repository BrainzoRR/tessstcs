// node scripts/calibrate.mjs 256 > calibration.json
import {
  MAP_POOL,
  RESERVE_MAPS,
  ROLES,
  createMatchFromSetup,
  startMatch,
  stepMatch,
} from "../src/lib/simulation.js";
import { reference, labValues, labRow, measure } from "../src/lib/review.js";
import { readFileSync } from "node:fs";
const size = Number(process.argv[2] ?? 256);
if (!Number.isInteger(size) || size <= 0) throw Error("round count");
const team = (id) => ({
  id,
  tag: id,
  name: id,
  region: "EU",
  preferredMaps: [...MAP_POOL],
  coach: {
    id: id + "-coach",
    nickname: "Coach",
    tacticalRating: 80,
    motivationRating: 80,
    mapKnowledge: 80,
    preferredMaps: [...MAP_POOL],
  },
  players: ROLES.map((role, i) => ({
    id: id + "-" + i,
    nickname: id + i,
    role,
    isCaptain: i === 4,
    aim: 80,
    gameSense: 80,
    utility: 85,
    entry: 80,
    clutch: 80,
    consistency: 80,
  })),
});
const results = {};
for (const map of [...MAP_POOL, ...RESERVE_MAPS]) {
  if (process.argv.length > 3 && !process.argv.slice(3).includes(map)) continue;
  const row = labRow(),
    hist = Array(25).fill(0),
    actions = {};
  let trades = 0,
    kills = 0,
    hits = 0,
    bullets = 0,
    head = 0,
    wall = 0;
  for (let i = 0; row.n < size; i++) {
    const setup = createMatchFromSetup(team("AAA"), team("BBB"), {
      singleMap: map,
      format: "BO1",
      seed: "dynamics-" + map + "-" + i,
      matchDate: "2026-01-01",
    });
    let m = startMatch(setup);
    while (m.status === "live" && row.n < size) {
      m = stepMatch(m);
      const r = m.maps[0].rounds.at(-1);
      if (r.mapName !== map) throw Error(r.mapName + " instead of " + map);
      measure(row, r);
      if (row.n % 100 === 0) console.error(map, row.n, new Date().toISOString());
      const recent = new Map();
      for (const e of r.timeline)
        if (e.kind === "kill") {
          kills++;
          const p = e.victimPositionSeed;
          hist[Math.floor(p.x * 5) + 5 * Math.floor(p.y * 5)]++;
          if (e.elapsed - recent.get(e.victimId) <= 5) trades++;
          recent.set(e.killerId, e.elapsed);
        }
      for (const a of r.actions) {
        if (a.kind === "shot") {
          bullets++;
          if (a.part) hits++;
          if (a.part === "head") head++;
          if (a.throughCover) wall++;
        }
        const key = a.top ? "mount" : (a.mode ?? a.kind);
        actions[key] = (actions[key] ?? 0) + 1;
      }
    }
  }
  const sim = labValues(row)
    .slice(0, 4)
    .map((n) => (n == null ? null : +n.toFixed(1)));
  const pro = JSON.parse(readFileSync(new URL("../docs/demo-deaths.json", import.meta.url)))[map];
  const tv = pro ? hist.reduce((v, n, i) => v + Math.abs(n / kills - pro.hist[i] / pro.kills), 0) * 50 : null;
  results[map] = {
    rounds: row.n,
    bullets,
    hits,
    head,
    wall,
    sim,
    benchmark: reference[map].slice(0, 4),
    kills,
    trades,
    tradePct: +((100 * trades) / kills).toFixed(1),
    proTradePct: pro ? +((100 * pro.trades) / pro.kills).toFixed(1) : null,
    deathGridTV: tv == null ? null : +tv.toFixed(1),
    hist,
    actions,
  };
  console.error(map, row.n, sim, kills, trades);
}
console.log(JSON.stringify(results, null, 2));
