import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialAppData,
  MAP_POOL,
  createMatchFromSetup,
  startMatch,
  stepMatch,
} from "../src/lib/simulation.js";
import { formats, validEvent, schedule } from "../src/lib/tournament.js";
import { seedField } from "../src/lib/vrs.js";
import {
  pool,
  assignSpawns,
  opener,
  readSniper,
  hearDefuse,
  counterFlash,
  plantSpot,
} from "../src/lib/matchcraft.js";
import { withRandomState, createRandomState } from "../src/lib/simulationRandom.js";
import { nearestLane, route, distance, point, location, clearLine } from "../src/lib/navigation.js";
import { inform, recall } from "../src/lib/intel.js";
import { lob } from "../src/lib/ballistics.js";
import { clipTime, studio, highlights, sightPair } from "../src/lib/studio.js";
import { tension } from "../src/lib/arena.js";
import { auditRound } from "../src/lib/audit.js";
import { ENGINE } from "../src/lib/preparation.js";

const { teams } = createInitialAppData();
const seeded = (fn) => withRandomState(createRandomState("map"), fn);
test("VRS snapshot has 80 distinct players, reproducible IDs and four playable brackets", () => {
  assert.equal(teams.length, 16);
  assert.equal(teams[0].name, "MOUZ");
  assert.equal(teams.at(-1).name, "Legacy");
  assert.deepEqual(teams, createInitialAppData().teams);
  assert.equal(new Set(teams.flatMap((t) => t.players.map((p) => p.nickname))).size, 80);
  for (const [i, t] of teams.entries()) {
    assert.equal(t.vrs.rank, i + 1);
    assert.equal(t.players.filter((p) => p.isCaptain).length, 1);
    if (i) assert.ok(t.vrs.points <= teams[i - 1].vrs.points);
  }
  for (const format of formats) {
    const event = { id: "draft", format, teams, name: "VRS", series: "BO1", start: "2026-12-07" };
    assert.ok(validEvent(event));
    assert.ok(schedule(event, []).rounds.length);
  }
});
test("seeding is idempotent and keeps altered rosters and their player IDs intact", () => {
  const custom = structuredClone(teams.slice(0, 4));
  custom[0].players[1].nickname = "New signing";
  custom[2].players[2].aim = 1;
  const { ids, additions } = seedField(custom, teams);
  assert.equal(additions.length, 13);
  assert.notEqual(ids[0], custom[0].id);
  assert.equal(custom[2].players[2].aim, 1);
  const merged = custom.concat(additions);
  assert.equal(new Set(merged.flatMap((t) => t.players.map((p) => p.id))).size, 85);
  assert.deepEqual(seedField(merged, teams), { ids, additions: [] });
});
test("distinct navigable starts on all floors, reproducible seed and no stealing a manual lane", () => {
  for (const map of [...MAP_POOL, "Overpass"]) {
    const states = [
      { ...teams[0], side: "T" },
      { ...teams[1], side: "CT" },
    ];
    const draw = () => seeded(() => assignSpawns(map, states));
    const starts = draw();
    assert.deepEqual(starts, draw());
    assert.equal(new Set(Object.values(starts).map((p) => JSON.stringify(p))).size, 10);
    for (const { side, players } of states) {
      const choices = pool(map, side);
      for (const p of players) {
        const start = starts[p.id];
        assert.ok(choices.some((q) => distance(start, q) === 0));
        assert.ok(route(map, start, location(map, "site", "A", "plant")).length > 0);
      }
    }
    const players = teams[0].players.map((p) => ({ ...p, positions: { [map]: { T: "A" } } }));
    const plan = {};
    opener(map, players, {}, starts, "A", plan);
    assert.equal(plan.opener, undefined);
  }
});
test("a repeat sniper read requires two observations from the same part of the map", () => {
  const pos = point([200, 90]),
    sample = { sniper: { lane: "B", pos } };
  const plan = {};
  readSniper({ patterns: [sample, {}] }, plan);
  assert.equal(plan.sniper, undefined);
  readSniper({ patterns: [sample, {}, sample] }, plan);
  assert.equal(plan.sniper.count, 2);
});
const agent = (id, pos) => ({
  id,
  pos,
  pro: true,
  p: { alive: true, gameSense: 90, utility: 90 },
  memory: new Map(),
  radio: [],
  looks: [],
  speed: 24,
});
test("radio precision and arrival depend on a living caller and never track the target", () => {
  const sender = agent("p"),
    receiver = agent("q"),
    pos = point([217, 233]);
  sender.p.isCaptain = true;
  inform(sender, [sender, receiver], { kind: "visual", key: "x", pos }, 1);
  const msg = receiver.radio[0];
  assert.notDeepEqual(msg.fact.pos, pos);
  sender.p.isCaptain = false;
  inform(sender, [sender, receiver], { kind: "visual", key: "y", pos }, 1);
  assert.ok(receiver.radio[1].due > msg.due);
  recall(receiver, msg.due);
  assert.equal(receiver.memory.size, 1);
  assert.deepEqual(sender.memory.get("x").pos, pos);
});
test("plant remains inside the site and only an audible tap starts denial", () => {
  const map = "Dust",
    site = location(map, "site", "A", "plant");
  const bot = agent("a", site),
    mate = agent("b", pool(map, "T")[0]);
  mate.hold = site;
  const spot = plantSpot(map, site, bot, [bot, mate]);
  assert.ok(route(map, site, spot).length <= 11);
  const actions = [];
  hearDefuse(map, site, [mate], 8, actions);
  assert.equal(actions.length, 0);
  hearDefuse(map, site, [bot, mate], 9, actions);
  assert.ok(mate.deny.from > bot.deny.from);
});
test("local throws carry timed height samples and respect the map", () => {
  const p = pool("Mirage", "T")[0],
    actor = agent("p", p);
  const target = nearestLane("Mirage", { ...p, y: p.y + 0.02 });
  const cast = () => seeded(() => lob("Mirage", actor, target, "smoke", 2.45));
  const result = cast();
  assert.deepEqual(result, cast());
  assert.equal(result.arc.length, 9);
  assert.ok(result.bounces > 0 && result.strength <= 1);
  assert.ok(new Set(result.arc.map((p) => p[2])).size > 1);
  assert.ok(distance(result.pos, target) < 10);
  const actions = [];
  assert.equal(counterFlash("Mirage", actor, [], [], 2, actions), false);
});
test("light and metal cover consume different ray budgets, solid walls stop both", () => {
  const ray = (a, b, map = "Dust") => {
    const r = { layered: true, thickness: 0, used: 0, length: distance(a, b), max: 100 };
    return { ok: clearLine(map, a, b, 40, 40, r), ...r };
  };
  const metal = ray(point([136, 130]), point([140, 138]), "Mirage");
  const wood = ray(point([364, 70]), point([344, 70]));
  assert.equal(metal.material, "metal");
  assert.ok(metal.used > metal.thickness);
  assert.equal(wood.material, "wood");
  assert.equal(wood.used, wood.thickness);
  assert.equal(ray(point([210, 166]), point([210, 186])).ok, false);
});
test("director, crowd and studio use played events", () => {
  const round = {
    winnerKey: "teamA",
    loserKey: "teamB",
    playerRoundStats: {
      teamA: [{ id: "a", teamKey: "teamA", nickname: "A", kills: 1, damage: 100, died: false }],
      teamB: [{ id: "b", teamKey: "teamB", nickname: "B", kills: 0, damage: 0, died: true }],
    },
    timeline: [
      {
        kind: "kill",
        elapsed: 45,
        killerId: "a",
        victimId: "b",
        killerTeamKey: "teamA",
        weaponLabel: "AWP",
        killerPositionSeed: point([442, 183]),
        victimPositionSeed: point([442, 192]),
      },
    ],
  };
  const rounds = Array(5).fill(round);
  const clips = highlights(rounds);
  assert.equal(clips.length, 3);
  assert.equal(clipTime(clips[0].kill, 1800), 45);
  assert.equal(studio(rounds).teams.teamA.awp, 5);
  assert.equal(studio(rounds).duel.teamA, 5);
  const rows = ["T", "CT"].map((side, i) => ({
    t: { id: i, side, looks: [{ at: 0, yaw: Math.PI / 2 }] },
    p: point([442, 183 + i * 9]),
  }));
  assert.equal(tension("Mirage", rows, [], 0, new Set()), "quiet");
  assert.equal(sightPair("Mirage", rows, [], 0, new Set()).seen, true);
  assert.equal(sightPair("Mirage", rows, [], 0, new Set([0])).seen, false);
});
test("new world rosters work in live rounds and legacy v8 is gated", () => {
  for (const version of [ENGINE, "8.0.0"]) {
    const setup = createMatchFromSetup(teams[0], teams[1], {
      format: "BO1",
      singleMap: "Dust",
      seed: "real",
    });
    setup.record.version = version;
    const round = stepMatch(startMatch(setup)).maps[0].rounds[0];
    assert.equal(Boolean(round.spawns), version === ENGINE);
    assert.deepEqual(
      auditRound(round).filter((i) => !i.warning),
      [],
    );
  }
});
