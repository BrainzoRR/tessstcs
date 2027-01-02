import test from "node:test";
import assert from "node:assert/strict";
import {
  scoreLiveRound,
  addRound,
  mergeRating,
  ratingMetrics,
  ratingView,
  roundScore,
} from "../src/lib/rating3.js";
import { aggregatePlayerStats } from "../src/lib/archiveStats.js";
import { slimEntryForSync } from "../src/lib/archivePayload.js";
import { scouting } from "../src/lib/scouting.js";
import { performance } from "../src/lib/review.js";

function fixture(n = 1, weapon = "AK") {
  const people = (teamKey, n, size) =>
    Array.from({ length: size }, (_, i) => ({
      teamKey,
      id: n + i,
      nickname: n + i,
      kills: 0,
      assists: 0,
      damage: 0,
      survived: true,
      died: false,
    }));
  const a = people("teamA", "a", n),
    b = people("teamB", "b", 1);
  Object.assign(a[0], { kills: 1, damage: 100 });
  Object.assign(b[0], { died: true, survived: false });
  return {
    playerRoundStats: { teamA: a, teamB: b },
    winnerKey: "teamA",
    sides: { teamA: "T", teamB: "CT" },
    startLoadouts: {
      teamA: a.map((p) => ({ id: p.id, weaponLabel: "AK" })),
      teamB: [{ id: "b0", weaponLabel: weapon }],
    },
    timeline: [
      {
        kind: "kill",
        elapsed: 30,
        killerId: "a0",
        victimId: "b0",
        killerTeamKey: "teamA",
        victimTeamKey: "teamB",
        damage: 100,
      },
    ],
  };
}
function score(round, i = 0) {
  scoreLiveRound(round);
  return round.playerRoundStats.teamA[i].r3;
}
test("a deciding shot swings more than cleaning up a 5v1, gear matters, swing balances", () => {
  const last = fixture(),
    easy = fixture(5);
  assert.ok(score(last)[1] > score(easy)[1]);
  assert.ok(score(fixture(1, "AWP"))[0] > score(fixture(1, "Glock"))[0]);
  assert.equal(last.playerRoundStats.teamA[0].r3[1], -last.playerRoundStats.teamB[0].r3[1]);
  last.clutch = { nickname: "a0", size: 2 };
  assert.ok(score(last)[0] > score(fixture())[0]);
});
test("flash and traded entry share the actual swing and damage gets credit", () => {
  const round = fixture(3);
  const full = score(round)[1];
  Object.assign(round.timeline[0], { flashAssistId: "a1", traded: true, tradedPlayerId: "a2" });
  const credited = score(round)[1];
  assert.ok(credited < full && score(round, 1)[1] > 0 && score(round, 2)[1] > 0);
  assert.ok(Math.abs(credited + score(round, 1)[1] + score(round, 2)[1] - full) <= 1);
  const r = fixture(2);
  r.timeline.unshift({
    kind: "damage",
    elapsed: 28,
    gunHit: true,
    actorId: "a1",
    victimId: "b0",
    damage: 80,
  });
  r.timeline[1].damage = 20;
  assert.ok(score(r, 1)[1] > 0);
});
test("a passive save in a loss gives no survival bonus", () => {
  const r = fixture(2);
  const won = score(r, 1)[0];
  r.winnerKey = "teamB";
  assert.equal(score(r, 1)[0], 0);
  assert.ok(won > 0);
});
test("round sums are order-independent across teams, sides and maps", () => {
  const a = fixture(),
    b = fixture();
  b.sides = { teamA: "CT", teamB: "T" };
  b.playerRoundStats.teamA[0].kills = 2;
  score(a);
  score(b);
  const x = addRound(null, a, a.playerRoundStats.teamA[0]),
    y = addRound(null, b, b.playerRoundStats.teamA[0]);
  assert.equal(ratingMetrics(x).ratingCT, null);
  const xy = mergeRating({ ...x }, y);
  assert.deepEqual(xy, mergeRating({ ...y }, x));
  assert.equal(ratingMetrics(xy).multiKillPercent, 50);
  assert.equal(ratingMetrics(xy).ratingCT, ratingMetrics(y).rating);
});
test("archive, team splits, context table and slim payload retain live totals", () => {
  const r = fixture(2, "AWP");
  r.timeline.unshift({
    kind: "damage",
    elapsed: 24,
    gunHit: true,
    actorId: "a1",
    victimId: "b0",
    damage: 45,
  });
  score(r);
  const p = r.playerRoundStats.teamA[0],
    expected = ratingMetrics(addRound(null, r, p));
  const entry = slimEntryForSync({
    id: "id",
    date: "2026-04-04",
    data: { players: [{ ...p, roundsPlayed: 1 }], maps: [{ mapName: "Nuke", rounds: [r] }] },
  });
  const data = entry.data,
    copy = JSON.stringify(data);
  assert.equal(data.maps[0].rounds[0].timeline.length, 1);
  assert.deepEqual(roundScore(data.maps[0].rounds[0], p), p.r3);
  assert.equal(ratingView(data).players[0].rating, expected.rating);
  assert.equal(aggregatePlayerStats([entry])[0].rating, expected.rating);
  assert.equal(aggregatePlayerStats([entry])[0].teamHistory[0].rating, expected.rating);
  assert.equal(performance([entry], "all").find((p) => p.name === "a0").rating, expected.rating);
  assert.equal(scouting([entry]).leaders.find((p) => p.nickname === "a0").rating, expected.rating);
  assert.equal(JSON.stringify(data), copy);
  const old = { players: [{ id: "old", rating: 1.04 }], maps: [{}] };
  assert.equal(ratingView(old), old);
});

test("map filters never import another map's kills or rating into a BO3 split", () => {
  const a = fixture(),
    b = fixture();
  b.playerRoundStats.teamA[0].kills = 3;
  score(a);
  score(b);
  const p = a.playerRoundStats.teamA[0];
  const entry = {
    id: "bo3",
    date: "2026-04-04",
    data: {
      players: [{ ...p, roundsPlayed: 2, kills: 4 }],
      maps: [
        { mapName: "Nuke", rounds: [a] },
        { mapName: "Dust", rounds: [b] },
      ],
    },
  };
  const [row] = aggregatePlayerStats([entry], "Nuke");
  assert.equal(row.kills, 1);
  assert.equal(row.roundsPlayed, 1);
  assert.equal(row.multiKillPercent, 0);
  assert.equal(row.rating, ratingMetrics(addRound(null, a, p)).rating);
});
