import test from "node:test";
import assert from "node:assert/strict";
import { combineCalls, traits, callWeight } from "../src/lib/playbook.js";
import { acquisition, damageAt, loadGun, serviceGun, aligned, volley } from "../src/lib/gunplay.js";
import { createRandomState, withRandomState } from "../src/lib/simulationRandom.js";
import { normalizeTeam } from "../src/lib/simulation.js";
import { point, clearLine } from "../src/lib/navigation.js";
import { slimEntryForSync } from "../src/lib/archivePayload.js";
import { estimateBuy } from "../src/lib/teamModel.js";

test("captain keeps a personal book and timeout shifts weight toward the coach", () => {
  const players = [
    { id: "one", isCaptain: true, playbook: { all: "split", Dust: "fast" } },
    { id: "two", playbook: { Dust: "fake" } },
  ];
  const team = normalizeTeam({ players, coach: { playbook: { Dust: "mid", bad: "fast" } } });
  assert.equal(team.players[0].reaction, null);
  assert.equal(traits(team.players[0]).reaction, 70);
  assert.deepEqual(team.coach.playbook, { Dust: "mid" });
  const state = { team, players: team.players, side: "T", reads: ["B", "B", "A", "B"] };
  const a = combineCalls(state, "Dust"),
    b = combineCalls(state, "Dust", true);
  assert.equal(a.stack, "B");
  assert.equal(a.field, "fast");
  assert.equal(a.base, "mid");
  assert.ok(a.share < b.share && b.mid > a.mid && b.pace < a.pace);
  assert.equal(combineCalls(state, "Nuke").field, "split");
  state.players.forEach((p) => (p.isCaptain = p.id === "two"));
  const c = combineCalls(state, "Dust");
  assert.ok(callWeight(c, { id: "fake" }) > callWeight(a, { id: "fake" }));
});
test("weapon damage, reaction, sight height and reload conservation", () => {
  const gun = loadGun("AK47");
  assert.ok(damageAt(gun, "head", { helmet: true }, 30) >= 100);
  assert.ok(damageAt(gun, "chest", { armor: true }, 30) < damageAt(gun, "chest", {}, 30));
  const delay = (reaction) =>
    withRandomState(createRandomState("aim"), () => acquisition({ gun, p: { reaction } }, 0, 1));
  assert.ok(delay(90) < delay(40));
  const a = point([226, 154]),
    b = point([226, 202]);
  assert.ok(aligned(a, b, point([226, 224])));
  assert.ok(!aligned(a, b, point([240, 224])));
  assert.ok(!clearLine("Dust", a, point([110, 230]), 64, 19));
  const actions = [];
  gun.rounds = 0;
  serviceGun({ id: "A", gun }, 2, actions);
  assert.equal(gun.rounds, 0);
  serviceGun({ id: "A", gun }, 5, actions);
  assert.equal(gun.rounds, 30);
  assert.equal(gun.reserve, 60);
  assert.equal(actions.length, 1);
});
test("a lethal shot interrupts the other firing schedule, every miss still spends a bullet", () => {
  const actor = (x, id) => ({
    id,
    pos: point([222, x+32]),
    gun: loadGun("AK47"),
    p: { hp: 100, aim: 85, roundLoadout: { weaponType: "rifle" }, gameSense: 85, entry: 75 },
  });
  const t = actor(154, "a"),
    ct = actor(214, "b"),
    actions = [];
  t.gun.next = 0.185;
  ct.gun.next = 0.24;
  withRandomState(createRandomState("burst"), () =>
    volley({
      t,
      ct,
      map: "Dust",
      burst: { from: 0, moving: [] },
      at: 2,
      skills: [1, 1],
      actions,
      impact: () => true,
    }),
  );
  assert.ok(actions.length);
  assert.ok(actions.at(-1).damage > 0);
  assert.ok(actions.slice(0, -1).every((s) => !s.damage));
  assert.equal(60 - t.gun.rounds - ct.gun.rounds, actions.length);
  assert.equal(actions[0].id, t.id);
});
test("archive keeps compact paths and shooting totals, omits live bullet log", () => {
  const round = {
    paths: { a: [100, 100] },
    shooting: { a: { M4: [4, 1, 24] } },
    actions: [{}],
    timeline: [{ kind: "damage", gunHit: true }, { kind: "kill" }],
  };
  const r = slimEntryForSync({ data: { maps: [{ rounds: [round] }] } }).data.maps[0].rounds[0];
  assert.equal(r.actions, undefined);
  assert.deepEqual(r.shooting, round.shooting);
  assert.deepEqual(r.paths, round.paths);
  assert.equal(r.timeline.length, 1);
  assert.equal(round.timeline.length, 2);
});
test("economy estimate does not depend on private bank balances", () => {
  const enemy = {
    players: [{ alive: true, inventory: { weaponType: "rifle" }, money: 20 }],
    recentResults: ["L"],
  };
  const estimate = estimateBuy(enemy);
  enemy.players[0].money = 16000;
  assert.equal(estimateBuy(enemy), estimate);
});

import { priorClutches, weaponFrame } from "../src/lib/broadcast.js";
import { period, scouting } from "../src/lib/scouting.js";

test("broadcast respects the event clock, previous attempts and the end of a reload", () => {
  const player = { id: "p", nickname: "A" };
  const r = {
    roundNumber: 1,
    clutch: { nickname: "A", teamKey: "teamA" },
    timeline: [
      { clutchAttempt: true, actorId: "p" },
      { kind: "flash", victimId: "p", elapsed: 3, blindUntil: 4 },
    ],
    actions: [
      { kind: "shot", id: "p", at: 1, rounds: 0 },
      { kind: "reload", id: "p", at: 2, rounds: 0, end: 5, loaded: 30 },
    ],
  };
  assert.equal(weaponFrame(r, "p", 0).rounds, undefined);
  assert.equal(weaponFrame(r, "p", 2).reload, true);
  assert.equal(weaponFrame(r, "p", 3.5).flash, true);
  assert.equal(weaponFrame(r, "p", 4).flash, false);
  assert.equal(weaponFrame(r, "p", 5).rounds, 30);
  assert.equal(priorClutches([r], 1, "teamA", player), "");
  assert.equal(priorClutches([r], 2, "teamA", player), "1/1");
});

test("scouting handles leap days, exclusions, weapon aliases and map filters", () => {
  assert.deepEqual(period(3, new Date("2024-05-31T12:00Z")), { from: "2024-02-29", to: "2024-05-31" });
  const player = { nickname: "A", id: "p", kills: 1, rating: 1.2 };
  const r = {
    sides: { teamA: "T", teamB: "CT" },
    playerRoundStats: { teamA: [player] },
    timeline: [{ kind: "kill", killerId: "p", killerNickname: "A", weaponLabel: "AK", headshot: true }],
    shooting: { p: { AK47: [4, 1, 100] } },
  };
  const data = {
    teamA: { name: "One" }, teamB: { name: "Two" }, winnerKey: "teamA",
    players: [player], maps: [{ mapName: "Nuke", rounds: [r] }],
  };
  const entries = [{ data }, { data, includedInStats: false }];
  const { leaders, arms, splits } = scouting(entries);
  assert.equal(leaders[0].mvp, 1);
  assert.equal(arms.length, 1);
  assert.equal(arms[0].accuracy, "25%");
  assert.equal(arms[0].hs, 1);
  assert.equal(splits.find((s) => s.section === "Top 5").kills, 1);
  assert.equal(scouting(entries, "Dust").arms.length, 0);
  assert.equal(scouting(entries, "Nuke").leaders[0].mvp, "—");
});
