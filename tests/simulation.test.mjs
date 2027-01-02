import {activeSmoke} from "../src/lib/lineups.js";
import { buildRadarMarkers } from "../src/lib/radar.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  MAP_POOL,
  MAP_ZONES,
  ROLES,
  createMatchFromSetup,
  simulateEntireMatch,
  simulateRound,
  startMatch,
  stepMatch,
  uid,
} from "../src/lib/simulation.js";
import {
  createRandomState,
  hasRandomState,
  random,
  withRandomState,
} from "../src/lib/simulationRandom.js";

// Independent, explicit inputs; do not reconstruct source from baseline markers.
function team(id, overrides = {}) {
  return {
    id,
    name: id,
    tag: id,
    region: "EU",
    preferredMaps: [...MAP_POOL],
    coach: {
      id: `${id}-coach`, name: "Coach", nickname: "Coach",
      tacticalRating: 75, motivationRating: 75, mapKnowledge: 75,
      preferredMaps: [...MAP_POOL],
    },
    players: Array.from({ length: 5 }, (_, index) => ({
      id: `${id}-${index}`, name: `Player ${index}`, nickname: `${id}${index}`,
      role: ROLES[index], isCaptain: index === 4,
      aim: 75, gameSense: 75, utility: 90, entry: 75, clutch: 75,
      consistency: 80, ...overrides,
    })),
  };
}

function setup(seed = "test", overrides = {}) {
  return createMatchFromSetup(team("AAA"), team("BBB"), {
    seed, format: "BO1", matchDate: "2026-01-01", ...overrides,
  });
}

function roundInputs(overrides = {}) {
  const map = setup("round-inputs").maps[0];
  const a = structuredClone(map.teamAState);
  const b = structuredClone(map.teamBState);
  a.side = "T";
  b.side = "CT";
  for (const state of [a, b]) {
    for (const player of state.players) {
      player.money = 16000;
      Object.assign(player, overrides);
    }
  }
  return [a, b];
}

function runRound(seed, inputs = roundInputs(), mapName = "Mirage", context = {}) {
  return simulateRound(...inputs, mapName, { score: { teamA: 0, teamB: 0 } }, {
    seed, roundNumber: 2, isOvertime: false, displayRound: "R2", halfLabel: "1H",
    timeoutCalled: null, roundType: { teamA: "full", teamB: "full" },
    matchFormat: "BO3", ...context,
  });
}

function withoutWallClock(match) {
  const copy = structuredClone(match);
  delete copy.createdAt;
  if (copy.results) {
    delete copy.results.createdAt;
    delete copy.results.finishedAt;
  }
  return copy;
}

function sum(values) {
  return values.reduce((total, value) => total + value, 0);
}

test("serialized scoped RNG resumes, nests, and restores after exceptions", () => {
  const state = createRandomState("serialized");
  const ambient = Math.random;
  withRandomState(state, () => random());
  const resumed = JSON.parse(JSON.stringify(state));
  assert.equal(withRandomState(state, random), withRandomState(resumed, random));
  const expected = structuredClone(state);
  withRandomState(state, () => {
    assert.equal(hasRandomState(), true);
    assert.throws(() => withRandomState(createRandomState("nested"), () => {
      random();
      throw new Error("scope test");
    }), /scope test/);
    assert.equal(random(), withRandomState(expected, random));
  });
  assert.equal(hasRandomState(), false);
  assert.equal(Math.random, ambient);
  assert.equal(state.draws, 3);
});

test("seeded setup and IDs do not depend on ambient random or UID calls", () => {
  const ambient = Math.random;
  let first;
  let second;
  try {
    Math.random = () => { throw new Error("ambient RNG was used"); };
    first = setup("repeatable");
    uid("unrelated");
    second = setup("repeatable");
  } finally {
    Math.random = ambient;
  }
  assert.deepEqual(withoutWallClock(first), withoutWallClock(second));
  assert.notDeepEqual(first.rng, setup("different").rng);
});

test("interleaved matches and JSON resume preserve the entire deterministic state", () => {
  const original = startMatch(setup("interleave"));
  const serializedInput = JSON.stringify(original);
  let standalone = original;
  for (let index = 0; index < 5; index += 1) standalone = stepMatch(standalone);
  let interleaved = JSON.parse(serializedInput);
  let other = startMatch(setup("other-stream"));
  for (let index = 0; index < 5; index += 1) {
    other = stepMatch(other);
    interleaved = stepMatch(JSON.parse(JSON.stringify(interleaved)));
  }
  assert.deepEqual(interleaved, standalone);
  assert.equal(JSON.stringify(original), serializedInput, "stepMatch mutated its input");
});

test("instant simulation equals repeated stepping and respects a finite step budget", () => {
  const input = startMatch(setup("instant"));
  let stepped = input;
  let budget = 200;
  while (stepped.status === "live" && budget-- > 0) stepped = stepMatch(stepped);
  assert.equal(stepped.status, "finished");
  assert.deepEqual(withoutWallClock(simulateEntireMatch(input)), withoutWallClock(stepped));
  assert.throws(() => simulateEntireMatch(input, { maxSteps: 1 }), (error) => {
    assert.equal(error.code, "SIMULATION_STEP_LIMIT");
    assert.equal(error.partialMatch.maps[0].rounds.length, 1);
    return true;
  });
  assert.equal(input.maps[0].rounds.length, 0);
});

test("MR12 halftime and MR3 overtime retain their side/reset transitions", () => {
  let match = startMatch(setup("transitions"));
  let map = match.maps[0];
  const initialSide = map.teamAState.side;
  map.roundNumber = 12;
  map.score = { teamA: 5, teamB: 6 };
  match = stepMatch(match);
  assert.equal(match.maps[0].nextReset, "halftime");
  match = stepMatch(match);
  map = match.maps[0];
  assert.notEqual(map.teamAState.side, initialSide);
  assert.equal(map.rounds.at(-1).halfLabel, "2H");
  assert.deepEqual(map.rounds.at(-1).roundType, { teamA: "pistol", teamB: "pistol" });

  // A serialized, valid 12:12 start of overtime (prior log history omitted).
  map.score = { teamA: 12, teamB: 12 };
  map.roundNumber = 25;
  map.nextReset = "ot-start";
  match = stepMatch(match);
  map = match.maps[0];
  assert.equal(map.overtimeNumber, 1);
  assert.equal(map.rounds.at(-1).displayRound, "OT1-R1");
  assert.equal(map.teamAState.side, map.initialSides.teamA);
  assert.ok(map.rounds.at(-1).economy.teamAEquipmentValue > 10000);

  map.score = { teamA: 13, teamB: 13 };
  map.roundNumber = 27;
  map.upcomingOtRound = 3;
  match = stepMatch(match);
  assert.equal(match.maps[0].nextReset, "ot-swap");
  match = stepMatch(match);
  map = match.maps[0];
  assert.equal(map.rounds.at(-1).displayRound, "OT1-R4");
  assert.notEqual(map.teamAState.side, map.initialSides.teamA);

  map.score = { teamA: 15, teamB: 15 };
  map.roundNumber = 31;
  map.nextReset = "ot-start";
  match = stepMatch(match);
  assert.equal(match.maps[0].overtimeNumber, 2);
  assert.equal(match.maps[0].rounds.at(-1).displayRound, "OT2-R1");
  assert.notEqual(match.maps[0].teamAState.side, map.initialSides.teamA);
});

test("completed maps use 13-round regulation or four-of-six overtime targets", () => {
  for (const format of ["BO1", "BO3", "BO5"]) {
    const result = simulateEntireMatch(startMatch(setup(`complete-${format}`, { format })));
    assert.equal(Math.max(...Object.values(result.seriesScore)), { BO1: 1, BO3: 2, BO5: 3 }[format]);
    for (const map of result.maps.filter((item) => item.finished)) {
      const scores = Object.values(map.score).sort((a, b) => b - a);
      assert.equal(scores[0], map.overtimeNumber ? 13 + map.overtimeNumber * 3 : 13);
      if (map.overtimeNumber) assert.ok(scores[0] - scores[1] >= 2);
      else assert.ok(map.rounds.length <= 24);
    }
  }
});

test("damage statistics equal actual opponent HP removed, never nominal overkill", () => {
  const inputs = roundInputs();
  const original = structuredClone(inputs);
  for (let index = 0; index < 80; index += 1) {
    const result = runRound(`hp-${index}`, inputs, MAP_POOL[index % MAP_POOL.length]);
    for (const [own, enemy] of [["teamA", "teamB"], ["teamB", "teamA"]]) {
      const stats = result.summary.playerRoundStats[own];
      const hpLost = 500 - sum(result[`${enemy}State`].players.map((player) => player.hp));
      const hazards = result.summary.timeline.filter(e=>e.kind==="hazard" && e.victimTeamKey===enemy);
      assert.equal(sum(stats.map((player) => player.damage)) + sum(hazards.map(e=>e.damage)), hpLost, `HP mismatch: ${index}/${own}`);
      for (const player of result[`${own}State`].players) {
        assert.equal(player.alive, player.hp > 0);
        assert.ok(player.hp >= 0 && player.hp <= 100);
      }
    }
  }
  assert.deepEqual(inputs, original, "simulateRound mutated its inputs");
});

test("flash assists belong only to the killing side and grenade capacity is four", () => {
  const inputs = roundInputs({ role: "Support", utility: 100, gameSense: 95 });
  let credited = 0;
  let losingFlash = 0;
  // Keep the entire Mirage sample. Include a confirmed flash assist on
  // Overpass and exercise the same buy on each other available map.
  const cases = [
    ...Array.from({ length: 100 }, (_, i) => ["Mirage", i]),
    ...Object.keys(MAP_ZONES).filter(map => map !== "Mirage").map(map => [map, 27]),
  ];
  for (const [map, index] of cases) {
    const result = runRound(`flash-${index}`, inputs, map);
    const { timeline, startLoadouts } = result.summary;
    const players = [...result.teamAState.players, ...result.teamBState.players];
    const expected = Object.fromEntries(players.map((player) => [player.id, 0]));
    const flashThrows = {};
    let latestFlash = null;
    for (const event of timeline) {
      if (event.kind === "flash" && !event.friendly) latestFlash = event;
      if (event.grenade==="flash") {
        flashThrows[event.actorId] = (flashThrows[event.actorId] ?? 0) + 1;
      }
      if (event.kind !== "kill") continue;
      if (event.flashAssistId) {
        assert.ok(timeline.some(f => f.kind === "flash" && f.actorId === event.flashAssistId &&
          f.victimId === event.victimId && !f.friendly && f.elapsed <= event.elapsed && event.elapsed <= f.blindUntil));
        assert.ok(result[`${event.killerTeamKey}State`].players.some((player) => player.id === event.flashAssistId));
        expected[event.flashAssistId] += 1;
        credited += 1;
      }
      if (latestFlash?.victimId === event.killerId) {
        assert.notEqual(event.flashAssistId, latestFlash.actorId, "losing flasher received kill credit");
        losingFlash += 1;
      }
      latestFlash = null;
    }
    for (const player of players) {
      assert.equal(player.stats.flashAssists, expected[player.id]);
      assert.ok((flashThrows[player.id] ?? 0) <= 2, "more than two flashes carried");
    }
    for (const loadout of [...startLoadouts.teamA, ...startLoadouts.teamB]) {
      assert.equal(loadout.utilityCount, 4, "rich Support must carry exactly four grenades");
    }
  }
  assert.ok(credited > 0, "did not exercise winning flash support");
  assert.ok(losingFlash > 0, "did not exercise a losing flash-supported duel");
});

test("plant-relative bomb deadlines, real defuse durations, and terminal outcomes agree", () => {
  const seen = new Set();
  for (const [kit,balanced] of [[false,false],[true,false],[false,true],[true,true]]) {
    const inputs = roundInputs({
      role: kit ? "Support" : "Entry Fragger", gameSense: kit ? 95 : 70,
      utility: kit ? 100 : 0,
    });
    // A stronger retaking side exercises both kit/no-kit completions instead
    // of relying on a very rare fast clean sweep between equal teams.
    // Equal aim on additional maps exercises explosions as well. A 40 vs 100
    // aim mismatch on Mirage alone can end all plants before the bomb goes off.
    if(!balanced){
      inputs[0].players.forEach((player) => { player.aim = 40; player.entry = 40; });
      inputs[1].players.forEach((player) => { player.aim = 100; player.entry = 100; });
    }
    for (let index = 0; index < (balanced ? 48 : 180); index += 1) {
      const result = runRound(`bomb-${kit}-${index}`, inputs,balanced ? MAP_POOL[index%MAP_POOL.length] : "Mirage");
      const { summary } = result;
      const tKey = summary.sides.teamA === "T" ? "teamA" : "teamB";
      const ctKey = tKey === "teamA" ? "teamB" : "teamA";
      const aliveT = result[`${tKey}State`].players.filter((player) => player.alive).length;
      const aliveCT = result[`${ctKey}State`].players.filter((player) => player.alive).length;
      const plant = summary.timeline.find((event) => event.bombPlanted);
      const defuse = summary.timeline.find((event) => event.defuse);
      const explosion = summary.timeline.find((event) => event.bombExploded);
      assert.equal(summary.bombPlanted, Boolean(plant));
      assert.ok(summary.timeline.every((event) => event.elapsed <= summary.endedAt));
      if (plant) {
        assert.equal(summary.plantedAt, plant.elapsed);
        assert.equal(summary.detonationAt, plant.elapsed + 40);
        assert.ok(summary.endedAt <= summary.detonationAt);
      }
      if (summary.reason === "elimination") {
        assert.equal(result[`${summary.loserKey}State`].players.filter((player) => player.alive).length, 0);
        assert.equal(Boolean(explosion), false, "elimination cannot invent an explosion");
      } else if (summary.reason === "time") {
        assert.equal(summary.winnerKey, ctKey);
        assert.equal(summary.endedAt, 115);
        assert.equal(plant, undefined);
        assert.ok(aliveT > 0 && aliveCT > 0);
        seen.add("time");
      } else if (summary.reason === "defuse") {
        const start = summary.timeline.find((event) => event.defuseStarted);
        assert.ok(plant && start && defuse && aliveCT > 0);
        assert.equal(summary.winnerKey, ctKey);
        assert.equal(defuse.elapsed - start.elapsed, kit ? 5 : 10);
        assert.equal(defuse.defuseDuration, kit ? 5 : 10);
        assert.ok(defuse.elapsed < plant.elapsed + 40);
        assert.equal(explosion, undefined);
        seen.add(kit ? "kit" : "no-kit");
      } else if (summary.reason === "bomb exploded") {
        assert.ok(plant && explosion);
        assert.equal(explosion.elapsed, plant.elapsed + 40);
        assert.equal(summary.winnerKey, tKey);
        assert.equal(defuse, undefined);
        seen.add("explosion");
      } else assert.fail(`unknown round reason ${summary.reason}`);
    }
  }
  for (const branch of ["time", "kit", "no-kit", "explosion"]) assert.ok(seen.has(branch), `uncovered branch ${branch}`);
});

// A location now comes from the actual ray endpoints, not a time window
// that assigned the same set of victim labels to every possible path.
import {calloutAt} from "../src/lib/contacts.js";
test("kill callouts follow both sides of the actual route, including late flanks", () => {
  const inputs = roundInputs();
  let checked = 0;
  for (let index = 0; index < 80; index += 1) {
    const { summary } = runRound(`routes-${index}`, inputs);
    const {tracks}=buildMovement(summary);
    for (const event of summary.timeline.filter((entry) => entry.kind === "kill")) {
      for(const [id,zone,site] of [[event.victimId,event.zone,event.victimSite],[event.killerId,event.killerZone,event.killerSite]]) {
        const pos=positionAt(tracks.find(t=>t.id===id),id===event.killerId&&event.grenadeKill?event.thrownAt:event.elapsed);
        assert.deepEqual(calloutAt(summary.mapName,pos),{name:zone,site});
        if(event.grenadeKill){
          const blast=summary.timeline.find(e=>e.actorId===event.killerId&&e.grenade===event.grenadeKill&&e.thrownAt===event.thrownAt);
          assert.ok(blast && clearLine(summary.mapName,event.victimPositionSeed,blast.pos));
        }else assert.ok(clearLine(summary.mapName,event.victimPositionSeed,event.killerPositionSeed));
      }
      checked++;
    }
  }
  assert.ok(checked > 100);
  for (const mapName of MAP_POOL) {
    const knownZones = Object.values(MAP_ZONES[mapName]).flat();
    const { summary } = runRound(`known-${mapName}`, inputs, mapName);
    for (const event of summary.timeline.filter((entry) => entry.kind === "kill")) {
      assert.ok(knownZones.includes(event.zone), `${mapName}/${event.zone}`);
    }
  }
});

test("persistent map form affects forecasts and fights without format coin flips", () => {
  const neutral = roundInputs({ consistency: 100, mapForm: 1, role: "Entry Fragger" });
  const favored = structuredClone(neutral);
  favored[0].players.forEach((player) => { player.mapForm = 1.25; });
  favored[1].players.forEach((player) => { player.mapForm = 0.75; });
  let neutralKills = 0;
  let favoredKills = 0;
  for (let index = 0; index < 60; index += 1) {
    const baseline = runRound(`form-${index}`, neutral);
    const boosted = runRound(`form-${index}`, favored);
    assert.ok(boosted.summary.preRoundExpectancy.teamA > baseline.summary.preRoundExpectancy.teamA);
    neutralKills += sum(baseline.summary.playerRoundStats.teamA.map((player) => player.kills));
    favoredKills += sum(boosted.summary.playerRoundStats.teamA.map((player) => player.kills));
    assert.ok(boosted.teamAState.players.every((player) => player.mapForm === 1.25));
  }
  assert.ok(favoredKills > neutralKills, `${favoredKills} <= ${neutralKills}`);
  const bo1 = runRound("format-free", neutral, "Mirage", { matchFormat: "BO1" });
  assert.deepEqual(runRound("format-free", neutral, "Mirage", { matchFormat: "BO3" }), bo1);
  assert.deepEqual(runRound("format-free", neutral, "Mirage", { matchFormat: "BO5" }), bo1);

  const stable = createMatchFromSetup(team("stable-a", { consistency: 100 }), team("stable-b", { consistency: 100 }), { seed: "stable", format: "BO1" });
  for (const state of [stable.maps[0].teamAState, stable.maps[0].teamBState]) {
    assert.equal(state.mapForm, 1);
    assert.ok(state.players.every((player) => player.mapForm === 1));
  }
  const volatile = createMatchFromSetup(team("volatile-a", { consistency: 0 }), team("volatile-b", { consistency: 0 }), { seed: "volatile", format: "BO1" });
  assert.ok(volatile.maps[0].teamAState.players.some((player) => player.mapForm !== 1));
});

test("paired contacts, flash targets and trades agree on all maps", () => {
  const inputs = roundInputs();
  let trades = 0;
  for (const map of Object.keys(MAP_ZONES)) {
    const firstTimes = new Set();
    for (let i = 0; i < 60; i++) {
      const { summary } = runRound("contact-" + i, inputs, map);
      const kills = summary.timeline.filter((e) => e.kind === "kill");
      assert.equal(kills.filter((e) => e.openingKill).length, 1);
      assert.ok(kills[0].openingKill);
      firstTimes.add(kills[0].elapsed);
      const markers = buildRadarMarkers(kills, map);
      let previousTime = 0;
      const flashes = [];
      const tracks = buildMovement(summary).tracks;
      for (const event of summary.timeline) {
        assert.ok(event.elapsed >= previousTime && event.elapsed <= summary.endedAt, map + "/" + i);
        previousTime = event.elapsed;
        if (event.kind === "flash") {
          // A flash can expire without a kill, or another pair may shoot first.
          const target = tracks.find(t=>t.id===event.victimId);
          const actor = tracks.find(t=>t.id===event.actorId);
          assert.equal(actor.side===target.side,event.friendly);
          assert.ok(actor.death>=event.thrownAt && target.death>=event.elapsed);
          assert.equal(calloutAt(map,positionAt(target,event.elapsed)).name,event.zone);
          assert.ok(event.blindUntil>event.elapsed);
          flashes.push(event);
        }
        if (event.kind !== "kill") continue;
        const index = kills.indexOf(event);
        const marker = markers[index];
        assert.equal(marker.resolution, "zone", map + "/" + event.zone);
        assert.ok(marker.origin, map + "/" + event.killerZone);
        assert.ok(["close", "mid", "long"].includes(event.range));
        if (event.phase === "retake") {
          assert.equal(event.site, summary.plantSite);
          assert.ok(event.elapsed > summary.plantedAt);
          if (map === "Nuke") assert.equal(marker.level, event.site === "B" ? "lower" : "upper");
        }
        if (event.flashAssistId) {
          assert.ok(flashes.some(f=>f.actorId===event.flashAssistId && f.victimId===event.victimId &&
            f.elapsed<=event.elapsed && f.blindUntil>=event.elapsed));
        }
        if (event.traded) {
          const previous = kills.slice(0,index).findLast(k=>k.killerId===event.victimId && k.victimTeamKey===event.killerTeamKey);
          assert.ok(previous && event.elapsed - previous.elapsed <= 5);
          assert.equal(previous.victimId,event.tradedPlayerId);
          const actual=positionAt(tracks.find(t=>t.id===event.victimId),event.elapsed);
          assert.ok(distance(actual,event.victimPositionSeed)<1e-5);
          trades++;
        }
      }
    }
    assert.ok(firstTimes.size > 8, map);
  }
  assert.ok(trades > 100);
});

import { buildMovement, positionAt } from "../src/lib/movement.js";
import { distance, mapLayout, spawn, location } from "../src/lib/navigation.js";
import { streamPlan, streamTime } from "../src/lib/stream.js";
import { prepareMind, settleMind, planBuy, reserveDrops, heroBuyer, forecastBuy } from "../src/lib/teamModel.js";

test("manual BO1 supports all eight maps, while a reserve substitution preserves series veto size", () => {
  for (const singleMap of [...MAP_POOL,"Overpass"]) {
    const m=setup("map",{singleMap});
    assert.equal(m.maps.length,1);
    assert.equal(m.maps[0].mapName,singleMap);
    assert.equal(m.veto.steps.length,1);
  }
  const series=setup("series",{format:"BO3",reserveFor:"Cache"});
  const pool=series.veto.steps.map(s=>s.map);
  assert.equal(new Set(pool).size,7);
  assert.ok(pool.includes("Overpass") && !pool.includes("Cache"));
});

test("ten deterministic tracks obey speed and meet both ends of each duel and bomb interaction", () => {
  const inputs=roundInputs();
  let defuses=0, plants=0, downstairs=0;
  for (const map of [...MAP_POOL,"Overpass"]) for (let i=0;i<7;i++) {
    const {summary:s}=runRound("track"+i,inputs,map);
    const {tracks,site}=buildMovement(s);
    const check = (id,t,p) => {
      const actual=positionAt(tracks.find(o=>o.id===id),t);
      assert.ok(distance(actual,p)<.001);
      assert.equal(actual.level,p.level);
    };
    assert.equal(tracks.length,10);
    if (!i) assert.deepEqual(tracks,buildMovement(structuredClone(s)).tracks);
    for (const [j,track] of tracks.entries()) {
      check(track.id,0,s.spawns?.[track.id] ?? spawn(map,track.side,j%5));
      for (const l of track.legs) {
        assert.ok(l.duration*mapLayout(map).speed+.001>=l.path.length,map);
        if (l.path.nodes.some(p=>p.level==="lower")) {
          assert.equal(map,"Nuke");
          downstairs++;
        }
      }
    }
    for (const e of s.timeline) {
      if (e.kind==="kill") {
        check(e.killerId,e.grenadeKill?e.thrownAt:e.elapsed,location(map,e.killerZone,e.site,e.killerPositionSeed));
        check(e.victimId,e.elapsed,location(map,e.zone,e.site,e.victimPositionSeed));
        assert.equal(tracks.find(t=>t.id===e.victimId).death,e.elapsed);
      }
      if (e.bombPlanted) {
        check(e.actorId,e.elapsed-3,site);
        check(e.actorId,e.elapsed,site);
        plants++;
      }
      if (e.defuseStarted) {
        check(e.actorId,e.elapsed,site);
        check(e.actorId,e.elapsed+e.defuseDuration,site);
        defuses++;
      }
    }
  }
  assert.ok(defuses && plants && downstairs);
});

test("stream timeline reaches the right frame, replays the kill and budgets the break separately", () => {
  const {summary}=runRound("stream");
  for (const minutes of [5,10,15,20]) {
    const plan=streamPlan(summary,minutes,true);
    assert.ok(Math.abs(plan.duration-18200-minutes*60000/22)<.001);
    assert.equal(streamTime(plan,0),0);
    plan.frames.forEach((ms,i)=>{
      assert.equal(streamTime(plan,ms),summary.timeline[i].elapsed);
      if (i) assert.ok(ms>plan.frames[i-1]);
    });
    assert.ok(streamTime(plan,plan.replayStart)<plan.decisive.elapsed);
    assert.equal(streamTime(plan,plan.duration),summary.endedAt);
  }
});

test("coordinated buys reserve a donor's kit and respond to match point", () => {
  const [t,ct]=roundInputs();
  for (const p of t.players) p.money=400;
  assert.equal(planBuy(t,ct,12,false),"force");
  assert.equal(planBuy(t,ct,15,false,{own:2,enemy:12}),"force");
  assert.equal(planBuy(t,ct,15,false,{own:6,enemy:8}),"eco");
  const donor=t.players[0];
  donor.money=9100;
  const before=forecastBuy(t);
  const drops=reserveDrops(t,"eco",{AK47:{cost:2700,type:"rifle"},AWP:{cost:4750,type:"awp"}});
  assert.equal(drops.length,1);
  assert.ok(donor.money>=3900);
  assert.equal(donor.money+drops[0].cost,9100);
  assert.equal(heroBuyer(t,"eco",{}),drops[0].to);
  assert.ok(forecastBuy(t)<before);
});

test("a clutch improves confidence, slumps are bounded and coaching helps recover", () => {
  const [t]=roundInputs();
  const p=t.players[0];
  p.role="AWPer";
  const flags=Object.fromEntries(t.players.map(o=>[o.id,{kills:0,died:true,gotKill:false}]));
  for(let i=0;i<10;i++) settleMind(t,flags,false,true,null);
  assert.equal(p.missedPicks,3);
  assert.ok(p.confidence>=-1 && p.confidence<0);
  const low=p.confidence;
  prepareMind(t,true,1);
  assert.ok(p.confidence>low && Math.abs(p.mentalEdge)<=.13);
  flags[p.id]={kills:3,died:false,gotKill:true};
  settleMind(t,flags,true,false,{playerId:p.id,size:3});
  assert.ok(p.confidence>0 && p.confidence<=1);
  assert.equal(p.missedPicks,0);
});

import { replayPortals } from "../src/lib/portals.js";
import { canSee, advance, order, step } from "../src/lib/movement.js";
import { replaySees } from "../src/lib/roundPhysics.js";
import { clearLine, point } from "../src/lib/navigation.js";

test("smoke cuts both directions of a sightline and fire blocks the next step", () => {
  const a=point([334,198]), b=point([350,198]);
  assert.equal(clearLine("Mirage",a,b),true);
  const smoke={pos:point([342,198]),radius:5};
  assert.equal(canSee("Mirage",a,b,[smoke]),false);
  assert.equal(canSee("Mirage",b,a,[smoke]),false);
  assert.equal(canSee("Mirage",a,b,[]),true);
  assert.equal(canSee("Nuke",a,{...a,level:"lower"},[]),false);
  const bot={pos:a,moves:[],speed:24};
  order("Mirage",bot,"test",b,1);
  advance("Mirage",bot,0,[smoke],[]);
  assert.deepEqual(bot.pos,a);
  advance("Mirage",bot,step,[],[]);
  assert.ok(distance(bot.pos,a)>0);
  const p={x:.38447516600406095,y:.212,level:"upper"},q=point([114,166]);
  assert.equal(clearLine("Ancient",p,q),clearLine("Ancient",q,p));
});

test("close visible opponents stop for combat and every frag has an unobstructed burst", () => {
  let contacts=0, smokes=0, flames=0;
  for (const map of [...MAP_POOL,"Overpass"]) for (let i=0;i<6;i++) {
    const {summary:s}=runRound("contact-replay-"+i,roundInputs(),map);
    const {tracks}=buildMovement(JSON.parse(JSON.stringify(s)));
    const panels=s.actions.filter(a=>a.kind==="portal");
    const visible=(a,b,t)=>replayPortals(map,panels,t,()=>canSee(map,a,b,clouds(t)));
    const areas=s.timeline.filter(e=>e.pos && e.until);
    for (const burst of s.bursts) assert.ok(Number.isFinite(burst.edge), "duel readiness must survive JSON save and restore");
    for (const e of areas) {
      assert.ok(e.until>=e.elapsed && e.radius>0 && e.thrownAt<e.elapsed);
      const actor=tracks.find(t=>t.id===e.actorId);
      assert.ok(actor.death>=e.thrownAt);
      assert.ok(distance(positionAt(actor,e.thrownAt),e.origin)<1e-5);
      if (e.kind==="smoke") smokes++;
      else if(["incendiary","molotov"].includes(e.grenade))flames++;
    }
    const clouds=at=>areas.filter(e=>activeSmoke(e,at));
    for (const kill of s.timeline.filter(e=>e.kind==="kill")) {
      const shooter=tracks.find(t=>t.id===kill.killerId);
      const victim=tracks.find(t=>t.id===kill.victimId);
      const a=positionAt(shooter,kill.elapsed), b=positionAt(victim,kill.elapsed);
      if(kill.grenadeKill){
        assert.ok(areas.some(e=>e.actorId===kill.killerId&&e.grenade===kill.grenadeKill&&e.elapsed<=kill.elapsed&&kill.elapsed<=e.until&&distance(e.pos,b)<=e.radius&&canSee(map,e.pos,b,[])));
        continue;
      }
      if(kill.throughSmoke){
        const shot=s.actions.find(x=>x.id===shooter.id && x.target===victim.id && x.kind==="prefire" && x.at===kill.elapsed);
        assert.ok(shot?.smoke && shot.damage>0 && distance(shot.to,b)<=1.7);
        assert.ok(canSee(map,a,b,[]) && !canSee(map,a,b,clouds(kill.elapsed)));
        continue;
      }
      assert.ok(visible(a,b,kill.elapsed));
      const burst=s.bursts.find(f=>f.until===kill.elapsed && [f.ct,f.t].includes(shooter.id)
        && [f.ct,f.t].includes(victim.id));
      assert.ok(burst && burst.from<burst.until);
      assert.ok(distance(a,positionAt(shooter,burst.from))<1e-6);
      assert.ok(distance(b,kill.victimPositionSeed)<1e-6);
      if (burst.passive !== victim.id) assert.ok(distance(b,positionAt(victim,burst.from))<1e-6);
    }
    for(let at=0;at<s.endedAt;at+=step) {
      const live=tracks.filter(t=>t.death>at).map(t=>({...t,pos:positionAt(t,at)}));
      for (const a of live.filter(t=>t.side==="T")) for (const b of live.filter(t=>t.side==="CT")) {
        if (distance(a.pos,b.pos)>36 || !visible(a.pos,b.pos,at)) continue;
        if (!replaySees(s,a,a.pos,b.pos,at) && !replaySees(s,b,b.pos,a.pos,at)) continue;
        contacts++;
        // A second attacker may be holding the same enemy for a trade.
        assert.ok(s.bursts.some(f=>f.from<=at && at<=f.until && (f.ct===b.id || f.t===a.id)),
          map+" at "+at+"s");
      }
    }
  }
  assert.ok(contacts>50 && smokes>20 && flames>20);
});

test("live decisions respect manual lane assignments, update team memory and leave v6 replays alone", () => {
  const inputs = roundInputs({ gameSense: 85 });
  const defense = inputs[1], anchor = defense.players[0];
  anchor.positions = { Dust: { CT: "A" } };
  defense.patterns = [{ rush: "B" }, { rush: "B" }];
  const current = runRound("decisions", inputs, "Dust");
  assert.equal(current.summary.plans.teamB.read.kind, "rush");
  assert.equal(current.summary.plans.teamB.stack, "B");
  assert.equal(current.summary.lanes[anchor.id], "A");
  assert.equal(current.teamBState.patterns.length, 3);
  assert.equal(defense.patterns.length, 2);
  assert.ok(current.summary.actions.some(a => a.kind === "preAim"));
  assert.ok(!current.summary.actions.some(a => a.kind === "helpCall" && a.to === anchor.id));
  const old = runRound("decisions", inputs, "Dust", { version: "6.0.0" });
  assert.equal(old.summary.plans.teamB.read, undefined);
  assert.ok(!old.summary.actions.some(a => ["heard", "preAim", "helpCall", "entryCall"].includes(a.kind)));
});

test("Inferno recovery reaches the HUD, fires from the saved magazine and returns the AWP for free", () => {
  const squads = ["AAA", "BBB"].map(id => {
    const t = team(id, { aim:80, gameSense:80, utility:85, entry:80, clutch:80 });
    Object.assign(t.coach,{ tacticalRating:80, motivationRating:80, mapKnowledge:80 });
    return t;
  });
  const map = createMatchFromSetup(...squads,{seed:"weapon-inputs",format:"BO1",matchDate:"2026-01-01"}).maps[0];
  const states = [map.teamAState,map.teamBState];
  for (const state of states) for(const p of state.players) p.money=10000;
  const r = runRound("weapon-round-3",states,"Inferno",{matchFormat:"BO1"});
  const pick = r.summary.actions.find(a=>a.kind==="pickup" && a.id==="BBB-0" && a.weapon==="AWP");
  assert.ok(pick);
  const event=r.summary.timeline.find(e=>e.kind==="pickup" && e.actorId===pick.id && e.elapsed===pick.at);
  assert.equal(event.snapshot.teamB.find(p=>p.id===pick.id).weaponLabel,"AWP");
  const shot=r.summary.actions.find(a=>a.kind==="shot" && a.id===pick.id && a.at>pick.at);
  assert.equal(shot.weapon,"AWP");
  assert.equal(shot.rounds,pick.rounds-1);
  assert.equal(r.teamBState.players.find(p=>p.id===pick.id).inventory.weaponId,"AWP");
  const next=runRound("weapon-next",[r.teamAState,r.teamBState],"Inferno",{matchFormat:"BO1",roundNumber:3,displayRound:"R3"});
  const hand=next.summary.economy.drops.teamB.find(d=>d.recovered);
  assert.equal(hand.from,pick.id);
  assert.equal(hand.cost,0);
  assert.equal(next.summary.startLoadouts.teamB.find(p=>p.id===hand.to).weaponLabel,"AWP");
});
