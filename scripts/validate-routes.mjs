// Use additional demo extracts not seen by route-profiles.mjs.
// node scripts/validate-routes.mjs 30 /path/to/holdout/*.json
import { readFileSync } from "node:fs";
import { createMatchFromSetup, startMatch, stepMatch, ROLES, MAP_POOL } from "../src/lib/simulation.js";
import { buildMovement, positionAt } from "../src/lib/movement.js";
import { elevation } from "../src/lib/terrain.js";
import profiles from "../src/lib/routeProfiles.json" with { type: "json" };
import { ENGINE } from "../src/lib/preparation.js";

const n = Number(process.argv[2]);
if (!Number.isInteger(n) || n < 1 || !process.argv[3])
  throw Error("Supply a sample size and anonymous demo extracts");
const maps = {},
  seen = new Set(Object.values(profiles).flatMap((m) => m.sources));
const times = [15, 30, 60];
function data() {
  return { samples: 0, stationary: 0, gaps: [], space: times.map(() => [{}, {}]) };
}
// Identical units, floor filter and pre-plant censoring for demo and simulator.
function measure(d, plant, paths) {
  for (let i = 2; i <= 12; i++) {
    if (plant != null && i * 5 >= plant) break;
    const index = times.indexOf(i * 5);
    for (const path of paths) {
      const p = path[i],
        prev = path[i - 1];
      if (!p || !prev) continue;
      const [side, x, y, z] = p;
      const distance = (q) => Math.hypot(q[1] - x, q[2] - y);
      const nearby = paths
        .filter((o) => o !== path)
        .map((o) => o[i])
        .filter((o) => o && o[0] === side && Math.abs(z - o[3]) < 100);
      if (nearby.length) d.gaps.push(Math.min(...nearby.map(distance)));
      d.samples++;
      if (distance(prev) < 10) d.stationary++;
      if (index < 0) continue;
      const hist = d.space[index][side - 2];
      const k = Math.floor(x / 100) + 5 * Math.floor(y / 100);
      hist[k] = (hist[k] ?? 0) + 1;
    }
  }
}
for (const path of process.argv.slice(3)) {
  const { source, map, rounds } = JSON.parse(readFileSync(path));
  if (!source || seen.has(source)) throw Error("Duplicate or training sample: " + source);
  seen.add(source);
  const m = (maps[map] ??= { sources: [], rounds: 0, stats: data() });
  m.sources.push(source);
  m.rounds += rounds.length;
  for (const { plant, paths } of rounds) measure(m.stats, plant, paths);
}
const team = (id) => ({
  id,
  tag: id,
  name: id,
  region: "EU",
  preferredMaps: MAP_POOL,
  coach: {
    id: id + "-coach",
    nickname: "Coach",
    tacticalRating: 80,
    motivationRating: 80,
    mapKnowledge: 80,
    preferredMaps: MAP_POOL,
  },
  players: ROLES.map((role, i) => ({
    id: id + "-" + i,
    nickname: id + i,
    role,
    isCaptain: i === 4,
    aim: 80,
    gameSense: 80,
    entry: 80,
    utility: 85,
    clutch: 80,
    consistency: 80,
  })),
});
function simulate(map, version) {
  const d = data();
  let total = 0;
  for (let j = 0; total < n; j++) {
    const setup = createMatchFromSetup(team("AAA"), team("BBB"), {
      singleMap: map,
      format: "BO1",
      seed: "routes-" + map + "-" + j,
      matchDate: "2026-01-01",
    });
    setup.record.version = version;
    let m = startMatch(setup);
    while (m.status === "live" && total < n) {
      m = stepMatch(m);
      const r = m.maps[0].rounds.at(-1);
      const { tracks } = buildMovement(r);
      const paths = tracks.map((t) =>
        Array.from({ length: 13 }, (_, i) => {
          if (i * 5 >= Math.min(t.death, r.endedAt)) return null;
          const p = positionAt(t, i * 5);
          return [
            t.side === "T" ? 2 : 3,
            Math.round(p.x * 500),
            Math.round(p.y * 500),
            Math.round(elevation(map, p)),
          ];
        }),
      );
      measure(d, r.plantedAt, paths);
      total++;
    }
  }
  return d;
}
function totalVariation(a, b) {
  const sum = (h) => Object.values(h).reduce((s, v) => s + v, 0);
  const na = sum(a),
    nb = sum(b);
  if (!na || !nb) return null;
  return (
    50 *
    Array.from(new Set([...Object.keys(a), ...Object.keys(b)])).reduce(
      (s, k) => s + Math.abs((a[k] ?? 0) / na - (b[k] ?? 0) / nb),
      0,
    )
  );
}
function report(v, ref) {
  const tv = v.space
    .flatMap((s, i) => s.map((h, j) => totalVariation(h, ref.space[i][j])))
    .filter((t) => t !== null);
  return {
    gap: Math.round(v.gaps.sort((a, b) => a - b)[Math.floor(v.gaps.length / 2)]),
    stationary: +((100 * v.stationary) / v.samples).toFixed(1),
    tv: tv.length ? +(tv.reduce((a, b) => a + b) / tv.length).toFixed(1) : null,
  };
}
for (const [map, { stats, sources, rounds }] of Object.entries(maps)) {
  const original = report(simulate(map, "9.0.0"), stats),
    updated = report(simulate(map, ENGINE), stats);
  console.log(
    JSON.stringify({
      map,
      sources,
      rounds,
      simulated: n,
      reference: report(stats, stats),
      original,
      updated,
    }),
  );
}
