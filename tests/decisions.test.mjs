import { test } from "node:test";
import assert from "node:assert/strict";
import { point, route, walk, location, spawn, clearLine } from "../src/lib/navigation.js";
import { observe, recall, rotateTo } from "../src/lib/intel.js";
import { movementNoise, hear, attention, checkAngles, jiggle } from "../src/lib/perception.js";
import {
  adapt,
  learn,
  notebook,
  orderedLane,
  pressOpening,
  reinforcement,
  sighting,
  swingCall,
} from "../src/lib/calling.js";

function bot(id, pos = point([314, 114])) {
  return {
    id,
    pos,
    ct: true,
    rank: 0,
    lane: "A",
    p: { alive: true, gameSense: 85 },
    memory: new Map(),
    radio: [],
    looks: [],
    notes: notebook(),
    gun: { reload: 0 },
    traits: { movement: 0.8, aggression: 0 },
    speed: 27,
    release: 50,
    peek: 42,
  };
}
const visual = (lane, at, extra = {}) => ({ kind: "visual", lane, at, ...extra });
function dustPath() {
  return route("Dust", spawn("Dust", "CT", 1), location("Dust", "site", "A", "plant"));
}

test("actual movement drives footsteps, including feints; walking and standing are silent", () => {
  const origin = point([310, 114]),
    source = bot("runner");
  source.pace = 12;
  assert.equal(movementNoise("Dust", source, origin, 5), undefined);
  source.pace = 25;
  source.feint = true;
  assert.equal(movementNoise("Dust", source, source.pos, 5), undefined);
  assert.equal(movementNoise("Dust", source, origin, 5), "step");
  assert.equal(movementNoise("Dust", source, origin, 5.25), undefined);
  source.pos = point([354, 98]);
  assert.equal(movementNoise("Dust", source, point([354, 94]), 6), "land");
});

test("hearing is anonymous, attenuated by floors, coalesced and relayed after a delay", () => {
  const src = bot("enemy"),
    listener = bot("listener", { ...src.pos, under: true }),
    mate = bot("mate", point([110, 80])),
    actions = [];
  observe("Dust", listener, src, [listener, mate], 8, false, true);
  assert.equal(listener.memory.size, 0);
  hear("Dust", src, "step", [listener, mate], 8, actions);
  hear("Dust", { ...src, id: "second" }, "step", [listener, mate], 8.25, actions);
  assert.equal(listener.memory.size, 1);
  assert.equal(actions.length, 1);
  const fact = attention(listener, 8.25);
  assert.equal(fact.band, "above");
  assert.equal(fact.bomb, false);
  assert.notDeepEqual(fact.pos, src.pos);
  assert.ok(!JSON.stringify(fact).includes("enemy"));
  assert.equal(mate.memory.size, 0);
  recall(mate, 9);
  assert.equal(mate.memory.size, 1);
  hear("Dust", src, "reload", [listener, mate], 9, actions);
  assert.equal(attention(listener, 9).cue, "reload");
  listener.memory.set("seen", visual("A", 8));
  assert.equal(attention(listener, 9).kind, "visual");
  recall(mate, 14);
  assert.equal(mate.memory.size, 0);
});

test("Nuke distinguishes upper and lower and a distant reload cannot be heard through the deck", () => {
  const top = bot("roof", point([290, 250])),
    basement = bot("B", point([290, 250], "lower"));
  top.speed = basement.speed = 19;
  const actions = [];
  hear("Nuke", basement, "land", [top], 10, actions);
  assert.equal(actions[0].band, "below");
  assert.equal(actions[0].lane, "B");
  top.pos = point([316, 250]);
  hear("Nuke", basement, "reload", [top], 12, actions);
  assert.equal(actions.length, 1);
});

test("Dust pre-aim checks successive angles along a real route without any enemy data", () => {
  const path = dustPath(),
    actor = bot("one", walk(path, 179)),
    log = [];
  Object.assign(actor, { path, offset: 179, leg: { pace: 21 } });
  assert.ok(checkAngles("Dust", actor, 10, [], log));
  checkAngles("Dust", actor, 10.25, [], log);
  assert.ok(checkAngles("Dust", actor, 10.5, [], log));
  assert.deepEqual(
    log.map((e) => e.side),
    [1, 2],
  );
  assert.notDeepEqual(log[0].aim, log[1].aim);
  actor.blindUntil = 13;
  assert.equal(checkAngles("Dust", actor, 11, [], log), false);
});

test("a shoulder peek must reveal a new sightline and allow an immediate return", () => {
  const path = dustPath(),
    actor = bot("check", walk(path, 48)),
    log = [];
  Object.assign(actor, { path, stage: "deploy", offset: path.length, watch: walk(path, 84) });
  jiggle("Dust", actor, 11, [], log);
  const { pos, from, aim, turn, end } = actor.shoulder;
  assert.ok(!clearLine("Dust", from, aim));
  assert.ok(clearLine("Dust", pos, aim));
  assert.ok(route("Dust", pos, from).length <= 12);
  assert.ok(turn < end && end < actor.release);
  const busy = { ...actor, probed: false, shoulder: null, gun: { reload: 13 } };
  jiggle("Dust", busy, 11, [], log);
  assert.equal(busy.shoulder, null);
});

test("no call on noise alone, calls cancel on fresh local danger, dead captains cannot order a rotate", () => {
  const leader = bot("leader"),
    anchor = bot("anchor"),
    helper = bot("helper"),
    actions = [];
  leader.p.isCaptain = true;
  helper.lane = "Mid";
  const squad = [leader, anchor, helper];
  leader.memory.set("noise/B", { kind: "sound", lane: "B", at: 9 });
  reinforcement(squad, 10, actions);
  assert.equal(actions.length, 0);
  leader.memory.set("one", visual("B", 9));
  leader.memory.set("two", visual("B", 10));
  leader.p.alive = false;
  reinforcement(squad, 10, actions);
  assert.equal(actions.length, 0);
  leader.p.alive = true;
  reinforcement(squad, 10, actions);
  assert.equal(actions[0].to, "helper");
  assert.equal(orderedLane(helper, 10), undefined);
  assert.equal(orderedLane(helper, 11), "B");
  helper.memory.set("threat", visual("Mid", 11));
  assert.equal(orderedLane(helper, 11), undefined);
  assert.equal(orderedLane(helper, 12), undefined);
});

test("a witnessed pick accelerates the execute, a reload requires a matching visual contact", () => {
  const igl = bot("igl", point([394, 82])),
    carrier = bot("c4", igl.pos),
    second = bot("second", igl.pos);
  const team = [igl, carrier, second];
  igl.p.isCaptain = true;
  const log = [];
  igl.memory.set("noise/A", { kind: "sound", cue: "reload", band: "level", at: 12, pos: igl.pos });
  swingCall(team, carrier, "A", 13, log);
  assert.equal(log.length, 0);
  igl.memory.set("enemy", visual("A", 12, { pos: igl.pos }));
  swingCall(team, carrier, "A", 13, log);
  assert.equal(igl.release, 13.5);
  assert.equal(second.release, 13.5);
  assert.equal(carrier.release, 50);
  igl.calledSwing = false;
  igl.release = second.release = 50;
  const kill = { killerId: "second", site: "A", elapsed: 14 };
  assert.ok(!pressOpening("Dust", team, carrier, "A", kill, 14, log));
  assert.ok(pressOpening("Dust", team, carrier, "A", kill, 15, log));
  assert.equal(carrier.release, 17);
});

test("captain and coach learn repeated pressure only from witnessed rounds; reads expire", () => {
  const state = {
    side: "CT",
    players: [{ isCaptain: true, gameSense: 82 }],
    team: { coach: { tacticalRating: 85, mapKnowledge: 80 } },
  };
  const guard = bot("anchor");
  const plan = { press: 0.9 };
  assert.equal(learn(state, notebook(), null, null, false), null);
  for (let n = 0; n < 2; n++) {
    guard.notes = notebook();
    for (const id of ["1", "2"]) sighting("Dust", guard, "B", bot(id), 18);
    learn(state, guard.notes, null, null, true);
  }
  adapt(state, plan, false);
  assert.equal(plan.read.kind, "rush");
  assert.equal(plan.stack, "B");
  assert.ok(plan.press < 0.4);
  for (let i = 0; i < 5; i++) learn(state, notebook(), null, null, false);
  const next = {};
  adapt(state, next, false);
  assert.equal(next.read, undefined);
  assert.equal(state.patterns.length, 5);
  for (let i = 0; i < 2; i++) learn(state, { ...notebook(), noise: "B" }, "A", null, false);
  const fake = { press: 0.5, stack: "B" };
  adapt(state, fake, false);
  assert.equal(fake.read.kind, "bait");
  assert.equal(fake.stack, null);
  guard.distrust = "B";
  guard.memory.set("n", { kind: "grenade", lane: "B", at: 18 });
  guard.lane = "Mid";
  assert.equal(rotateTo(guard, 18), undefined);
});

test("a timeout helps a less experienced captain recognize a repeated failed hit", () => {
  const state = {
    side: "T",
    players: [{ isCaptain: true, gameSense: 60 }],
    team: { coach: { tacticalRating: 63, mapKnowledge: 70 } },
  };
  for (let i = 0; i < 2; i++) {
    const notes = notebook();
    notes.contacts.B.add("defender");
    learn(state, notes, null, "B", false);
  }
  const plan = { fake: 0.3 };
  adapt(state, plan, false);
  assert.equal(plan.read, undefined);
  adapt(state, plan, true);
  assert.equal(plan.read.kind, "denied");
  assert.equal(plan.stack, "B");
  assert.ok(plan.fake > 0.3);
});
