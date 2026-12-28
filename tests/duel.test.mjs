import test from "node:test";
import assert from "node:assert/strict";
import { duelOdds, duelStrength } from "../src/lib/duel.js";
import { streamState } from "../src/lib/stream.js";

const player = {
  aim: 75, gameSense: 75, clutch: 75, entry: 75, hp: 100,
  role: "AWPer", roundLoadout: { armor: true, helmet: true },
};
const rifle = { type: "rifle", quality: 1 };
const awp = { type: "awp", quality: 1.16 };
function strength(changes = {}, context = {}, weapon = rifle) {
  return duelStrength({ ...player, ...changes }, weapon, {
    phase: "early", alive: 5, form: 1, range: "long", tactics: 0, ...context,
  });
}

test("aim, entry and clutch apply in the intended phases for both sides", () => {
  const baseline = strength();
  assert.equal(duelOdds(baseline, baseline), 0.5);
  for (const skill of ["aim", "gameSense", "entry"]) {
    const better = strength({ [skill]: 100 });
    assert.ok(duelOdds(better, baseline) > 0.55);
    assert.ok(Math.abs(duelOdds(better, baseline) + duelOdds(baseline, better) - 1) < 1e-12);
  }
  assert.equal(strength({ clutch: 100 }), baseline);
  assert.ok(strength({ clutch: 100 }, { alive: 1 }) > baseline);
  assert.equal(strength({ entry: 100 }, { phase: "retake" }), baseline);
});

test("HP, equipment, range, utility and form affect the duel independently", () => {
  const baseline = strength();
  assert.ok(strength({ hp: 25 }) < baseline);
  assert.ok(strength({ roundLoadout: {} }) < baseline);
  assert.ok(strength({}, {}, awp) > baseline);
  assert.ok(strength({}, { range: "close" }, awp) < baseline);
  assert.ok(strength({}, { flash: { utility: 95 } }) > strength({}, { flash: { utility: 35 } }));
  assert.ok(strength({}, { form: 0.85 }) < baseline);
});

test("Stream never reveals the bomb, score or winner before the playback frame", () => {
  const timeline = [{ kind: "strategy", elapsed: 10 }, { bombPlanted: true, plantSite: "B", detonationAt: 121, elapsed: 81 },
    { defuseStarted: true, elapsed: 112 }, { defuse: true, elapsed: 117 }];
  const summary = { timeline, strategy: "fake A", scoreBefore: { teamA: 4 }, scoreAfter: { teamA: 5 },
    winnerKey: "teamA", endedAt: 117 };
  const frame = (count) => streamState(summary, timeline.slice(0, count), true);
  assert.equal(frame(0).strategy, null);
  assert.equal(frame(1).bomb, null);
  assert.equal(frame(1).seconds, 105);
  assert.equal(frame(2).seconds, 40);
  assert.equal(frame(2).bomb, "B");
  assert.equal(frame(3).defusing, true);
  assert.equal(frame(3).winner, null);
  assert.equal(frame(3).score.teamA, 4);
  assert.equal(frame(4).score.teamA, 5);
  assert.equal(frame(4).bomb, null);
  assert.equal(frame(4).winner, "teamA");
});
