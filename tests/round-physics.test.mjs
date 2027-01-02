import test from "node:test";
import assert from "node:assert/strict";
import { point } from "../src/lib/navigation.js";
import { fireExit, inView, clearBarrel, explosionDamage, updateKits, canPickUp } from "../src/lib/roundPhysics.js";
import { tradeVictim } from "../src/lib/simulation.js";
import { spottedBy } from "../src/lib/broadcast.js";
import { tempo } from "../src/lib/tempo.js";
import { canRetake } from "../src/lib/intel.js";
import profiles from "../src/lib/buyProfiles.json" with { type: "json" };

const a = point([334, 198]),
  mid = point([342, 198]),
  b = point([350, 198]);
const bot = (id, pos, kit = false) => ({
  id,
  pos,
  speed: 24,
  p: { nickname: id, alive: true, roundLoadout: { defuseKit: kit } },
});

test("close targets behind the observer and targets during a flash stay unseen", () => {
  assert.equal(inView(mid, b, 0, 0, 3), true);
  assert.equal(inView(mid, a, 0, 0, 3), false);
  assert.equal(inView(mid, b, 0, 3.2, 3), false);
  const own = { t: { id: "actor", team: "A", rules16: true, looks: [{ at: 0, yaw: 0 }] }, p: mid };
  const enemy = { t: { team: "B" }, p: a };
  assert.deepEqual(spottedBy("Mirage", "A", [own, enemy], [], 3, new Set()), [own]);
  own.t.rules16 = false;
  assert.equal(spottedBy("Mirage", "A", [own, enemy], [], 3, new Set()).length, 2);
});
test("trade uses actual killer across another kill, inclusive at five seconds", () => {
  const kill = { kind: "kill", elapsed: 6, killerId: "a", victimId: "b", victimTeamKey: "defense" };
  const events = [kill, { ...kill, killerId: "c", victimId: "d", elapsed: 8 }];
  assert.equal(tradeVictim(events, "a", "defense", 11), kill);
  assert.equal(tradeVictim(events, "a", "defense", 11.01), undefined);
  assert.equal(tradeVictim(events, "a", "attack", 10), undefined);
  const latest = { ...kill, elapsed: 9, victimId: "e" };
  assert.equal(tradeVictim([...events, latest], "a", "defense", 10), latest);
});
test("a teammate can block the barrel, but not from behind, above or after death", () => {
  const shooter = bot("x", a),
    mate = bot("y", mid);
  const squad = [shooter, mate],
    actions = [];
  const attempt = () => clearBarrel("Mirage", shooter, b, squad, 0, actions);
  assert.equal(attempt(), false);
  assert.equal(attempt(), false);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].kind, "holdFire");
  mate.pos = { ...mid, lift: 110 };
  assert.equal(attempt(), true);
  mate.pos = point([330, 198]);
  assert.equal(attempt(), true);
  mate.pos = mid;
  mate.p.alive = false;
  assert.equal(attempt(), true);
});
test("blast drops with distance and armor and is attenuated on another floor", () => {
  const near = explosionDamage("Mirage", a, mid, true);
  assert.ok(near > 100 && near < explosionDamage("Mirage", a, mid, false));
  assert.ok(explosionDamage("Mirage", a, point([465, 198]), true) < 100);
  assert.ok(
    explosionDamage("Nuke", a, { ...a, level: "lower" }, false) < explosionDamage("Nuke", a, a, false),
  );
});
test("a timely kit detour is reserved for just one CT, physically picked up and can be dropped again", () => {
  const dead = bot("dead", mid, true),
    x = bot("x", a),
    y = bot("y", a);
  dead.p.alive = false;
  const kits = [],
    actions = [],
    events = [];
  const tick = (at, time) =>
    updateKits("Mirage", [dead, x, y], kits, at, b, time, actions, (...args) => events.push(args));
  tick(0, 5);
  assert.equal(kits.length, 1);
  assert.equal(canRetake("Mirage", [x, y], b, 8), false);
  tick(0.5, 8);
  assert.equal(x.kitGoal, kits[0]);
  assert.equal(y.kitGoal, null);
  assert.equal(canRetake("Mirage", [x, y], b, 8), true);
  assert.equal(canPickUp("Nuke", mid, { ...mid, level: "lower" }), false);
  x.pos = mid;
  tick(0.75, 7.75);
  assert.equal(x.p.roundLoadout.defuseKit, true);
  assert.equal(y.p.roundLoadout.defuseKit, false);
  assert.equal(events.length, 1);
  x.p.alive = false;
  tick(1, 7.5);
  assert.equal(kits.length, 2);
  assert.equal(kits[0].taken, true);
  assert.equal(actions[2].kind, "kitDrop");
});
test("all maps have empirical matchup baselines and economy-specific calls", () => {
  assert.equal(Object.keys(profiles).length, 8);
  for (const [map, groups] of Object.entries(profiles)) {
    for (const group of ["eco-full", "force-full", "full-full", "full-eco", "full-force", "pistol-pistol"]) {
      assert.ok(groups[group].n > 0);
      assert.ok(groups[group].rate > 0 && groups[group].rate <= 1);
      assert.ok(groups[group].ct >= 0 && groups[group].ct <= 1);
    }
    assert.ok(tempo(map, 0.5, 0, "pistol").objective < tempo(map, 0.5, 0, "full").objective);
  }
});

test("Inferno B offers a short exit from a self-thrown molotov", () => {
  const pos = { x: 0.5634583347065463, y: 0.26745833470654634, level: "upper" };
  const area = { pos: point([274, 122]), radius: 16 };
  const goal = fireExit("Inferno", bot("support", pos), area, [area]);
  assert.ok(goal);
  assert.equal(pos.level, goal.level);
  assert.ok(500 * Math.hypot(goal.x - area.pos.x, goal.y - area.pos.y) > area.radius);
  assert.ok(500 * Math.hypot(goal.x - pos.x, goal.y - pos.y) < 34);
});
