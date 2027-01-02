import { replaySees } from "../src/lib/roundPhysics.js";
import { withGeometry11 } from "../src/lib/geometry.js";
import { projectRay } from "../src/lib/marksmanship.js";
import {replayPortals} from "../src/lib/portals.js";
import { elevation } from "../src/lib/terrain.js";
import { auditRound } from "../src/lib/audit.js";
import { activeSmoke, library, tournamentThrows } from "../src/lib/lineups.js";
import { MAP_POOL, RESERVE_MAPS, ROLES, createMatchFromSetup, simulateRound } from "../src/lib/simulation.js";

// Dependency-free current-engine measurement, not a claimed before/after result.
// Run: node scripts/observer-benchmark.mjs --rounds 300 --seed bench
const args = process.argv.slice(2);
function option(name, fallback) {
  const index = args.indexOf(`--${name}`);
  return index < 0 ? fallback : args[index + 1];
}
function count(name, fallback, max) {
  const value = Number(option(name, fallback));
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new Error(`--${name} must be an integer from 1 to ${max}`);
  }
  return value;
}
const rays = args.includes("--rays");
const previous = args.includes("--v11");
if (previous && !rays) throw Error("--v11 is supported only with --rays");
if (rays && args.includes("--audit")) throw Error("Run --rays and --audit separately");
const rounds = count("rounds", 300, 10000);
const seed = option("seed", "sim-benchmark-v1");
if (!seed || seed.startsWith("--")) throw new Error("--seed needs a value");

function team(id) {
  return {
    id,
    name: id,
    tag: id,
    region: "EU",
    preferredMaps: [...MAP_POOL],
    coach: {
      id: `${id}-coach`,
      nickname: "Coach",
      tacticalRating: 80,
      motivationRating: 80,
      mapKnowledge: 80,
      preferredMaps: [...MAP_POOL],
    },
    players: ROLES.map((role, index) => ({
      id: `${id}-${index}`,
      nickname: `${id}${index}`,
      role,
      isCaptain: index === 4,
      aim: 80,
      gameSense: 80,
      utility: 85,
      entry: 80,
      clutch: 80,
      consistency: 80,
    })),
  };
}
const a = team("AAA");
const b = team("BBB");
const base = createMatchFromSetup(a, b, { seed: `${seed}-inputs`, format: "BO1", matchDate: "2026-01-01" });
const inputs = [base.maps[0].teamAState, base.maps[0].teamBState];
for (const state of inputs) for (const player of state.players) player.money = 10000;
const roundContext = {
  roundNumber: 2,
  isOvertime: false,
  displayRound: "R2",
  halfLabel: "1H",
  timeoutCalled: null,
  roundType: { teamA: "full", teamB: "full" },
  matchFormat: "BO1",
};
const maps = [...MAP_POOL, ...RESERVE_MAPS];
function simulate(index) {
  return simulateRound(
    ...inputs,
    maps[index % maps.length],
    { score: { teamA: 0, teamB: 0 } },
    {
      ...roundContext,
      seed: `${seed}-round-${index}`,
    },
  );
}
import { buildMovement, positionAt, canSee, step } from "../src/lib/movement.js";
import { mapLayout, distance } from "../src/lib/navigation.js";
const results = {};
function median(values) {
  return Number(values.sort((a, b) => a - b)[Math.floor(values.length / 2)]?.toFixed(1));
}
let invalid = 0,
  travel = 0;
const combat = {
  shots: 0,
  hits: 0,
  withdrawals: 0,
  boosts: 0,
  jumps: 0,
  reloads: 0,
  denied: 0,
  pickups: 0, awpPickups:0, firedAfterPickup:0, retained:0, guarded:0,
  timedEntries:0, ctPositions:0, zooms:0, throughPlayers:0, friendlyBullets:0,
  collaterals: 0,
  feints: 0,
  flashes: 0,
  blinded: 0,
  pro: 0,
  utility: 0,
  grenadeKills: 0,
  holes: 0,
  prefires: 0,
  smokeKills:0,
  badThrows: 0,
  blindShots: 0,
};
const contacts = {
  nearbySamples: 0,
  noExchange: 0,
  neitherSees: 0,
  overlapping: 0,
  hullIntersections: 0,
  closestUnits: null,
  kills: 0,
  obscured: 0,
  smokes: 0,
  fire: 0,
};
for (let i = 0; i < rounds; i++) {
  const { summary: s, teamAState, teamBState } = previous ? withGeometry11(() => simulate(i)) : simulate(i);
  const speed = mapLayout(s.mapName).speed;
  const r = (results[s.mapName] ??= {
    n: 0,
    first: [],
    plants: [],
    kills: 0,
    ctWins: 0,
    defused: 0,
    openedCT: 0,
    distances: [],
    trades: 0,
    rotations: 0,
    time: 0,
    early: [],
    late: [],
    gapT: [],
    gapCT: [],
  });
  r.n++;
  r.ctWins += Number(s.winnerSide === "CT");
  r.time += Number(s.reason === "time");
  r.rotations += Object.values(s.orders).filter((legs) =>
    legs.some((l) => l.stage.startsWith("rotate-")),
  ).length;
  const kills = s.timeline.filter((e) => e.kind === "kill");
  r.kills += kills.length;
  r.defused += Number(s.reason === "defuse");
  r.openedCT += Number(kills[0]?.victimSide === "T");
  if (kills.length) r.first.push(kills[0].elapsed);
  if (s.plantedAt) r.plants.push(s.plantedAt);
  if (s.timeline.some((e, i, list) => i && e.elapsed < list[i - 1].elapsed)) invalid++;
  const movement = buildMovement(s);
  const { tracks } = movement;
  if (rays) {
    // Successful direct shots only. Use simulation tick positions
    // and recorded dispersion, not the centres of the two actors.
    const actors = new Map(tracks.map((t) => [t.id, t]));
    for (const shot of s.actions) {
      if (shot.kind !== "shot" || !shot.damage || !shot.ray || shot.throughCover) continue;
      const tick = shot.tick ?? Math.ceil(shot.at / step) * step;
      const from = positionAt(actors.get(shot.id), tick);
      const to = positionAt(actors.get(shot.target), tick);
      const { point: p, height } = projectRay(s.mapName, from, to, shot.ray.x, shot.ray.z);
      console.log(JSON.stringify([
        s.mapName, from.x * 500, from.y * 500, elevation(s.mapName, from) + 64,
        p.x * 500, p.y * 500, elevation(s.mapName, p) + height, i,
      ]));
    }
    continue;
  }
  if (args.includes("--audit")) {
    for (const issue of auditRound(s, movement)) {
      if (issue.warning) {
        if (args.includes("--detail")) console.error("warning", i, s.mapName, issue);
        combat.warnings = (combat.warnings ?? 0) + 1;
      } else {
        if (invalid < 10) console.error(s.mapName, i, issue);
        invalid++;
      }
    }
  }
  const smoke = s.timeline.filter((e) => e.kind === "smoke");
  const clouds = (at) => smoke.filter((e) => activeSmoke(e, at));
  for (const e of s.timeline) {
    if (e.kind === "flash" && !e.friendly) combat.blinded++;
    if (e.thrownAt == null || !e.origin) continue;
    combat.utility++;
    if (e.grenade === "flash") combat.flashes++;
    combat.holes += e.gaps?.length ?? 0;
    const owner = tracks.find((t) => t.id === e.actorId);
    if (
      !owner ||
      owner.death < e.thrownAt ||
      distance(positionAt(owner, e.thrownAt), e.origin) > 0.001 ||
      e.thrownAt >= e.elapsed
    )
      combat.badThrows++;
    if (e.sample != null) {
      combat.pro++;
      combat.tournament = (combat.tournament ?? 0) + 1;
      const l = tournamentThrows(s.mapName)[e.sample];
      if (!l || l.ct !== e.ct || l.grenade !== (e.grenade==="incendiary"?"molotov":e.grenade) ||
          !e.arc?.length || distance(l.start, e.origin) > 26 || distance(l.end, e.pos) > 16)
        combat.badThrows++;
    }
    if (e.lineup != null) {
      combat.pro++;
      const l = library(s.mapName)[e.lineup];
      if (!l || l.ct !== e.ct || distance(l.start, e.origin) > 26 || distance(l.end, e.pos) > 16)
        combat.badThrows++;
    }
  }
  combat.pickups += s.economy.pickups.length;
  for(const p of s.economy.pickups){
    combat.awpPickups+=Number(p.weapon==="AWP");
    const player=[...teamAState.players,...teamBState.players].find(b=>b.id===p.player);
    const later=s.actions.filter(a=>a.id===p.player && a.at>p.at);
    const first=later.find(a=>a.kind==="pickup" || (a.kind==="shot" && a.weapon===p.weapon));
    combat.firedAfterPickup+=Number(first?.kind==="shot");
    combat.retained+=Number(player.alive && !later.some(a=>a.kind==="pickup") && player.inventory.weaponId===p.weapon);
  }
  combat.friendlyBullets+=s.timeline.filter(e=>e.kind==="hazard" && e.cause==="bullet").length;
  combat.feints += s.timeline.filter((e) => e.fakeDefuse).length;
  combat.collaterals += kills.filter((e) => e.collateral).length;
  for (const a of s.actions) {
    const type = {
      unitHold:"ctPositions", flashTiming:"timedEntries", guardWeapon:"guarded", scopeIn:"zooms",
      disengage: "withdrawals",
      jump: "jumps",
      boost: "boosts",
      reload: "reloads",
      denyWeapon: "denied",
    }[a.kind];
    if (type) combat[type]++;
    if (a.kind === "prefire") {
      combat.prefires++;
      if (!canSee(s.mapName, a.from, a.to, [])) combat.blindShots++;
    }
    if (a.kind !== "shot") continue;
    combat.shots++;
    if(a.impacts?.length)combat.throughPlayers++;
    if (a.damage) combat.hits++;
    const tick = a.tick ?? Math.ceil(a.at / step) * step;
    const pos = (id) =>
      positionAt(
        tracks.find((t) => t.id === id),
        tick,
      );
    if (!canSee(s.mapName, pos(a.id), pos(a.target), clouds(tick))) combat.blindShots++;
  }
  contacts.smokes += smoke.length;
  contacts.fire += s.timeline.filter((e) => e.grenade === "incendiary" || e.grenade === "molotov").length;
  for (const kill of kills) {
    const a = tracks.find((t) => t.id === kill.killerId),
      b = tracks.find((t) => t.id === kill.victimId);
    contacts.kills++;
    if (kill.grenadeKill) {
      combat.grenadeKills++;
      continue;
    }
    if(kill.throughSmoke){
      const from=positionAt(a,kill.elapsed),to=positionAt(b,kill.elapsed);
      const shot=s.actions.find(x=>x.kind==="prefire"&&x.smoke&&x.id===a.id&&x.target===b.id&&x.at===kill.elapsed);
      if(!shot||distance(shot.to,to)>1.7||!canSee(s.mapName,from,to,[])||canSee(s.mapName,from,to,clouds(kill.elapsed)))combat.blindShots++;
      else combat.smokeKills++;
      continue;
    }
    r.distances.push((distance(kill.killerPositionSeed, kill.victimPositionSeed) * 250) / speed);
    r.trades += Number(kill.traded);
    if (!canSee(s.mapName, positionAt(a, kill.elapsed), positionAt(b, kill.elapsed), clouds(kill.elapsed)))
      contacts.obscured++;
  }
  const panels=s.actions.filter(a=>a.kind==="portal");
  // Count pair samples, not unique engagements. A player holding for
  // a trade can see an enemy who is already fighting a teammate.
  for (let at = 0; at < s.endedAt; at += step) {
    const live = tracks.filter((t) => t.death > at).map((t) => [t, positionAt(t, at)]);
    const defending = live.filter(([t]) => t.side === "CT");
    for (const [t, a] of live) {
      if (t.side !== "T") continue;
      for (const [ct, b] of defending) {
        if (distance(a, b) > 36 || !replayPortals(s.mapName,panels,at,()=>canSee(s.mapName, a, b, clouds(at)))) continue;
        contacts.nearbySamples++;
        // Preserve the old eight-pixel proximity counter. A player hull is
        // approximately 32 world units across, independent of radar scale.
        const units = 250 / speed;
        const closest = Math.round(distance(a,b) * units);
        contacts.closestUnits = Math.min(contacts.closestUnits ?? Infinity, closest);
        if (distance(a, b) < 8) {
          contacts.overlapping++;
          if (args.includes("--detail")) console.error("close", i, s.mapName, at, t.id, ct.id, closest);
        }
        if (500 * Math.max(Math.abs(a.x-b.x),Math.abs(a.y-b.y)) * units < 32 &&
            Math.abs(elevation(s.mapName,a)-elevation(s.mapName,b)) < 72) contacts.hullIntersections++;
        if(s.rules16 && !replaySees(s,t,a,b,at) && !replaySees(s,ct,b,a,at)){
          contacts.neitherSees++;
          continue;
        }
        if (!s.bursts.some((f) => f.from <= at && f.until >= at && (f.t === t.id || f.ct === ct.id)))
          {contacts.noExchange++;if(args.includes("--detail"))console.error("missed",s.mapName,i,at,a,b);}
      }
    }
  }
  for (const track of tracks) {
    if (track.legs.some((l) => l.path.length > speed * l.duration + 0.01)) travel++;
    for (let t = 0; t < Math.min(s.endedAt, track.death) - 1 && t < 30; t++) {
      if (t >= 5 && t < 15) continue;
      const a = positionAt(track, t),
        b = positionAt(track, t + 1);
      if (a.level === b.level) r[t < 5 ? "early" : "late"].push((distance(a, b) / speed) * 250);
      if (t === 20) {
        const gaps = tracks
          .filter((o) => o.side === track.side && o !== track && o.death > 20)
          .map((o) => positionAt(o, 20))
          .filter((p) => p.level === a.level)
          .map((p) => (distance(p, a) / speed) * 250);
        if (gaps.length) r["gap" + track.side].push(Math.min(...gaps));
      }
    }
  }
}
if (!rays) console.table(
  Object.entries(results).map(([map, r]) => ({
    map,
    n: r.n,
    winCT: Math.round((100 * r.ctWins) / r.n),
    timeout: r.time,
    openCT: Math.round((100 * r.openedCT) / r.n),
    defuse: Math.round((100 * r.defused) / r.plants.length),
    units: median(r.distances),
    p90: Math.round(r.distances[Math.floor(r.distances.length * 0.9)]),
    trades: +(r.trades / r.n).toFixed(2),
    rotate: +(r.rotations / r.n).toFixed(2),
    first: median(r.first),
    plant: median(r.plants),
    pct: +((100 * r.plants.length) / r.n).toFixed(1),
    kills: +(r.kills / r.n).toFixed(2),
    early: median(r.early),
    late: median(r.late),
    t: median(r.gapT),
    ct: median(r.gapCT),
  })),
);
if (!rays) console.log({ invalid, travel, ...contacts, ...combat });
if (args.includes("--audit")) {
  const reference = {
    Ancient: [0.469, 25, 64, 0.612],
    Anubis: [0.423, 40, 79, 0.632],
    Cache: [0.535, 30, 77, 0.531],
    Dust: [0.495, 40, 81, 0.524],
    Inferno: [0.514, 40, 82, 0.581],
    Mirage: [0.55, 35, 72, 0.471],
    Nuke: [0.587, 30, 76, 0.46],
    Overpass: [0.563, 40, 90, 0.44],
  };
  console.log("Simulation minus Major samples (percentage points and seconds)");
  console.table(
    Object.entries(results).map(([map, r]) => {
      const [ct, first, plant, placed] = reference[map];
      const delta = (rate, ref) => +(100 * (rate - ref)).toFixed(1);
      return {
        map,
        ctPoints: delta(r.ctWins / r.n, ct),
        firstSeconds: +(median(r.first) - first).toFixed(1),
        plantSeconds: +(median(r.plants) - plant).toFixed(1),
        plantPoints: delta(r.plants.length / r.n, placed),
      };
    }),
  );
  if (invalid || travel || contacts.noExchange || contacts.obscured || combat.blindShots || combat.badThrows)
    process.exitCode = 1;
}
