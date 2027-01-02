import {
  fireExit,
  inView,
  clearBarrel,
  canPickUp,
  explosionDamage,
  exitTime,
  updateKits,
} from "./roundPhysics.js";
import { contactStep, setupDefense, anchorOrder, recallDuels, planHit, syncHit } from "./roundPlay.js";
import { shootingForm, scope, beforeTrigger, throughBodies } from "./precision.js";
import { spread, reaches, clearSmoke } from "./footprint.js";
import {
  speculativeAim,
  approach,
  callHit,
  cornerAdvantage,
  firingStyle,
  prepareFake,
  punish,
  strafe,
} from "./matchplay.js";
import { transmit } from "./intel.js";
import { habits, assignHold, updateBelief, nerves, deployResponse } from "./tactical.js";
import { setCrossfire } from "./threats.js";
import { world, withPortals, blastPortals } from "./portals.js";
import { equip, trackVelocity, momentum } from "./locomotion.js";
import { blindRay, checkBlindRay, acquireSight, followThrough } from "./marksmanship.js";
import { prepareIntent, planContest, pairEntry, syncEntry, clutchMove } from "./intent.js";
import { counterFlash, hearDefuse, plantSpot } from "./matchcraft.js";
import { tendencies, preparePairs, coordinate, territory } from "./dynamics.js";
import { checkAngles, attention, hear, jiggle, movementNoise } from "./perception.js";
import { notebook, orderedLane, pressOpening, reinforcement, swingCall } from "./calling.js";
import { library, selectThrow, activeSmoke, blastFlash } from "./lineups.js";
import { damageAt, acquisition, stopDelay, loadGun, serviceGun, aligned } from "./gunplay.js";
import { traits } from "./playbook.js";
import { fallBack, droppedArms, shootingReport, recordRoute, sweepCorner, highPeek } from "./field.js";
import { raisedPoint, advance, canSee, formation, hold, isFire, maneuver, step } from "./movement.js";
import { classic, sameGround } from "./terrain.js";
import { location, clearLine, distance, mapLayout, nearestLane, point, route, walk } from "./navigation.js";
import { sightline } from "./contacts.js";
import {
  anticipate,
  sector,
  readStack,
  face,
  inform,
  observe,
  recall,
  rotateTo,
  rotationPoint,
  readiness,
  canRetake,
} from "./intel.js";
import { random } from "./simulationRandom.js";

// Grenades are drawn from actual buys. Fire blocks an approach. A smoke
// crossing the shot segment removes the contact, even during a burst.
function utilityPlan(map, site, target, executeAt, opening, fake) {
  const layout = mapLayout(map);
  const approach = nearestLane(map, point(layout[target][0]));
  const entry = route(map, approach, site);
  const exit = route(map, site, point(layout.CT));
  const defensive = walk(entry, Math.max(0, entry.length - 67));
  const cover = walk(exit, Math.min(48, exit.length));
  const openPlant = ["Overpass", "Dust", "Mirage", "Cache"].includes(map);
  const edge = walk(exit, Math.min(15, exit.length));
  return [
    [Math.max(9, opening - 6), true, "smoke", nearestLane(map, point(layout.Mid[0])), "Mid"],
    ...["A", "B"].flatMap((lane) => {
      const entry = route(
        map,
        nearestLane(map, point(layout[lane][0])),
        nearestLane(map, point(layout[lane][1])),
      );
      const choke = walk(entry, entry.length * 0.52);
      return [
        [12 + Math.round(random() * 9), true, "incendiary", choke, lane],
        [opening + 4, false, "smoke", walk(entry, entry.length * 0.78), lane],
      ];
    }),
    ...(fake
      ? [
          [executeAt - 11, false, "smoke", nearestLane(map, point(layout[fake][1])), fake],
          [executeAt - 8, false, "molotov", nearestLane(map, point(layout[fake][0])), fake],
        ]
      : []),
    [opening - 5, false, "smoke", nearestLane(map, point(layout.Mid[1])), "Mid"],
    [opening - 3, false, "flash", nearestLane(map, point(layout.Mid[1])), "Mid"],
    [opening + 1, true, "he", nearestLane(map, point(layout.Mid[0])), "Mid"],
    [executeAt - 3, false, "flash", site, target],
    [executeAt + 1, false, "he", cover, target],
    [executeAt + 2, true, "flash", defensive, target],
    [executeAt + 8, false, "flash", cover, target],
    [executeAt - 6, true, "incendiary", defensive, target],
    [executeAt + 3, true, "incendiary", walk(entry, Math.max(0, entry.length - 13)), target],
    [executeAt - 3, false, "smoke", cover, target],
    ...(openPlant ? [[executeAt + 2, false, "smoke", edge, target]] : []),
    [executeAt - 2, false, "molotov", walk(exit, Math.min(64, exit.length)), target],
    // Smoke a second rotation lane on a coordinated execute.
    ...(random() < (openPlant ? 0.8 : 0.32)
      ? [[executeAt + 4, false, "smoke", walk(entry, Math.max(0, entry.length - 30)), target]]
      : []),
    [executeAt + 6, true, "smoke", defensive, target],
    [executeAt + 12, false, "molotov", cover, target],
  ].sort((a, b) => a[0] - b[0]);
}

export function playBattle(options) {
  return options.modern?.physical ? withPortals(options.map, () => battle(options)) : battle(options);
}
function battle({
  map,
  teams,
  lanes,
  target,
  probe,
  fake,
  timing,
  emit,
  duel,
  consume,
  damage,
  hazard,
  attack,
  defense,
  awareness,
  advanced,
  starts,
  modern,
  catalog,
  refresh,
}) {
  const rules = modern?.rules;
  const fine = modern?.fine;
  const kits = [];
  const opening = Math.max(
    9,
    timing.opening +
      ({ Mirage: modern ? 5 : 0, Dust: starts ? -13 : -6, Overpass: -6, Inferno: 5, Ancient: -4 }[map] ?? 0),
  );
  const pro = !!starts;
  const setupEdge = Math.min(0.38, Math.max(0, (timing.ctOpen - 0.48) * 1.75 + (timing.ctWin - 0.46) * 1.2));
  const leadTime =
    { Overpass: 26, Dust: 20, Inferno: 24, Cache: rules ? 9 : 19, Nuke: 22, Anubis: 19 }[map] ?? 14;
  const adjustment = advanced
    ? ({ Anubis: 6, Mirage: modern ? 9 : 4, Inferno: -5, Dust: pro ? -4 : 3, Overpass: 0 }[map] ?? 0)
    : 0;
  let executeAt = Math.min(96, Math.max(23, opening + 4, timing.objective - leadTime + adjustment));
  let { bots, site } = formation(map, teams, lanes, target, opening, executeAt, probe, starts, attack.opener);
  const ts = bots.filter((b) => !b.ct),
    cts = bots.filter((b) => b.ct);
  const throws = utilityPlan(map, site, target, executeAt, opening, fake);
  if (fake && attack.double) {
    throws.push([
      Math.max(7, executeAt - 21),
      false,
      "smoke",
      nearestLane(map, point(mapLayout(map)[target][0])),
      target,
    ]);
    throws.sort((a, b) => a[0] - b[0]);
  }
  if (pro)
    for (const [ct, plan] of [
      [false, attack],
      [true, defense],
    ]) {
      if (!plan.sniper) continue;
      const { lane, pos } = plan.sniper;
      throws.push([Math.max(6, opening - 8), ct, "flash", pos, lane]);
      throws.sort((a, b) => a[0] - b[0]);
    }
  const reserve =
    pro && ts.find((b) => b.p.roundLoadout.utilityItems.includes("molotov") && b.p.role !== "Entry Fragger");
  const notes = awareness ? { CT: notebook(), T: notebook() } : null;
  if (defense.read?.kind === "rush") {
    const task = throws.find(
      ([, ct, grenade, , lane]) =>
        ct && lane === defense.read.lane && (grenade === "incendiary" || grenade === "he"),
    );
    if (task) {
      task[0] = Math.min(task[0], 10);
      throws.sort((a, b) => a[0] - b[0]);
    }
  }
  const actions = [];
  const claimed = { CT: [], T: [] };
  const guns = droppedArms(map, bots, catalog, refresh, emit, actions);
  for (const b of bots) {
    if (modern?.physical) b.physical = true;
    if (pro) {
      b.pro = true;
      const read = (b.ct ? defense : attack).sniper;
      if (read?.lane === b.lane) b.sniper = read;
    }
    if (notes) b.notes = notes[b.ct ? "CT" : "T"];
    b.gun = loadGun(b.p.roundLoadout.weaponId);
    b.traits = traits(b.p);
    b.bonds = teams[b.team].team.report?.pairs?.[b.id];
    b.traits.teamplay *= 1 + (teams[b.team].team.report?.cohesion ?? 0) * 0.12;
    if (advanced) {
      b.reports = actions;
      b.style = tendencies(b.p, b.traits);
      // Stage further back on the shortest lanes, then step up on the call.
      if (!b.assigned && !b.ct && ["Nuke", "Anubis", "Overpass"].includes(map)) {
        const road = route(map, b.start, b.anchor);
        // The route to long A can pass through connector or water on the
        // way to its endpoint. Stage before the junction, not beyond it.
        const approach = map === "Anubis" ? (pro ? 8 : 7.3) : map === "Overpass" ? (pro ? 9 : 8.6) : Infinity;
        const buffer = map === "Nuke" ? (modern?.live ? 6 : 24) : map === "Anubis" ? 54 : 46;
        b.anchor = walk(road, Math.max(0, Math.min(road.length - buffer, b.speed * approach)));
      }
    }
    if (pro && b.ct && map === "Nuke" && !b.assigned && b.lane !== "Mid") b.peek = Infinity;
    if (pro && !b.ct && b.id === attack.opener) b.release = Math.min(b.release, executeAt - 4);
    b.nextLoot = 0;
    if (!b.ct && b.p.role === "Support" && b.lane === target) {
      b.release = executeAt - 0.75;
    }
    if (!b.assigned && b.ct && b.rank && map !== "Nuke") {
      const partner = bots.find((o) => o.ct && o.lane === b.lane && !o.rank);
      const entry = nearestLane(map, point(mapLayout(map)[b.lane][0]));
      if (partner && distance(partner.anchor, b.anchor) < 18) {
        const lane = route(map, b.anchor, entry);
        b.anchor = walk(lane, Math.min(lane.length * 0.3, 22));
      }
    }
    b.trace = [];
    if (!b.assigned && b.ct && defense.retake && b.rank === 0 && map !== "Nuke") {
      const road = route(map, b.anchor, b.start);
      b.anchor = walk(road, Math.min(24, road.length * 0.3));
    }
    if (b.ct && b.peek !== Infinity)
      b.peek = Math.max(
        6,
        b.peek + (timing.peekShift ?? 0) + Math.round(3 - defense.press * 7 - b.traits.aggression * 2),
      );
    if (!b.ct) b.release -= b.traits.aggression * 2;
    if (!b.ct && b.traits.profile === "Trader") b.release = Math.min(b.release, executeAt - 1.5);
    if (!b.ct && b.traits.profile === "Opener") b.release -= 0.75;
    b.quiet = b.traits.profile === "Flanker" || random() < timing.walkShare - b.traits.aggression * 0.17;
    if (b.ct && defense.read?.kind === "bait") b.distrust = defense.read.lane;
    if (b.ct && defense.read?.kind === "rush" && defense.read.lane === b.lane) b.peek = Infinity;
    if (!b.ct && attack.read?.kind === "push" && attack.read.lane === b.lane) {
      b.waitPush = true;
      b.peek = Infinity;
      b.quiet = true;
    }
    b.defaultPace = timing.defaultSpeed * (b.ct ? 0.91 : 1.06);
    const approach = nearestLane(map, point(mapLayout(map)[b.lane][b.ct ? 0 : 1]));
    if (pro && map === "Dust" && !b.ct && !b.assigned && b.lane !== "Mid") {
      const lane = route(map, b.anchor, approach);
      b.anchor = walk(lane, Math.min(lane.length * 0.3, b.lane === "A" ? 56 : 32));
    }
    if (modern) prepareIntent(map, b, modern, actions);
    const sweep = route(map, b.anchor, approach);
    b.watch = walk(sweep, Math.min(sweep.length, 36));
    if (modern?.enhanced) {
      b.habits = habits(b, modern);
      if (modern.live) {
        b.live = true;
        b.tournament = modern.tournament;
        b.rules = rules;
        if (fine) {
          b.fine = true;
          b.form = shootingForm(b.p);
        }
        b.firingStyle = firingStyle(b);
      }
      if (b.ct || b.gun.id === "AWP" || b.quiet) assignHold(map, b, claimed[b.side], actions);
    }
    if (fake && !b.ct && b.lane === fake) b.release = executeAt + 3 + b.rank * 3;
  }
  const zones = [],
    bursts = [],
    possession = [];
  let lastDeath,
    plantStart,
    plantedAt = null,
    defusing,
    save = false,
    saveT = false;
  let carrier =
    ts.find((b) => b.lane === target && b.p.role === "Support") ?? ts.find((b) => b.lane === target) ?? ts[0];
  // An entry leads the strike. The carrier follows through the cleared lane.
  if (carrier.peek !== Infinity) {
    const escort = ts.find((b) => b !== carrier && b.lane === carrier.lane);
    if (escort) {
      escort.peek = carrier.peek;
      escort.probe = carrier.probe;
      carrier.peek = Infinity;
    }
  }
  carrier.release = executeAt + 0.75;
  carrier.quiet = false;
  if (rules && carrier.p.role === "Support") {
    const giver = ts.find(
      (b) => b !== carrier && b.lane === carrier.lane && canPickUp(map, b.pos, carrier.pos, 10),
    );
    if (giver) {
      possession.push({ at: 0, id: giver.id });
      actions.push({ at: 0, id: giver.id, to: carrier.id, kind: "handoff" });
    }
  }
  possession.push({ at: 0, id: carrier.id });
  const control = advanced && { teamA: territory(), teamB: territory() };
  if (advanced) {
    for (const squad of [ts, cts]) preparePairs(map, squad, carrier, opening, executeAt, actions);
    // Synchronise the hit on the called lane. The original stagger left the
    // entry roughly seven seconds ahead of the second rifle on a full buy.
    const lead = ts.find((b) => b.p.role === "Entry Fragger" && b.lane === target && !b.waitPush);
    if (lead && !lead.assigned && lead !== carrier) {
      lead.release = Math.max(lead.release, executeAt - 3.25);
      const escort = ts.find(
        (b) => b !== lead && b !== carrier && b.lane === target && !b.assigned && !b.waitPush,
      );
      if (escort) {
        escort.release = lead.release + 0.5;
        escort.quiet = false;
      }
      carrier.release = executeAt - 1;
    }
  }
  // On long approaches, take space as a pair and line up a flash for
  // the choke. Avoid sending the bomb out first on a split.
  if (pro && ["Mirage", "Dust"].includes(map) && !fake) {
    const stack = ts.filter((b) => !b.assigned && b !== carrier && b.lane === target && !b.waitPush);
    const lead = stack.find((b) => b.id === attack.opener) ?? stack[0];
    if (lead) {
      const road = route(map, lead.anchor, site);
      const corner = walk(road, Math.min(road.length, 50));
      for (const [i, b] of stack.entries()) {
        b.release = Math.min(b.release, executeAt - 4 + i * 0.5);
        b.quiet = false;
        b.breach = true;
      }
      carrier.release = executeAt - 1;
      throws.push([executeAt - 5, false, "flash", corner, target]);
      throws.sort((a, b) => a[0] - b[0]);
    }
  }
  if (modern?.physical) {
    if (modern.enhanced) {
      deployResponse(map, defense, cts, actions);
      deployResponse(map, attack, ts, actions);
    }
    setCrossfire(map, cts, actions);
    for (const [plan, squad, ct] of [
      [defense, cts, true],
      [attack, ts, false],
    ]) {
      const read = plan.counter;
      const caller = squad.find((b) => b.p.isCaptain || b.p.role === "IGL");
      if (!read || !caller) continue;
      const at = Math.max(5, read.time - 2);
      throws.push([at, ct, ct ? "he" : "flash", read.pos, read.lane]);
      const anchor = squad.find(
        (b) => b.lane === read.lane && !b.assigned && b.anchor.level === read.pos.level,
      );
      if (anchor) anchor.watch = read.pos;
      actions.push({
        kind: "counterCall",
        at: 0,
        id: caller.id,
        lane: read.lane,
        area: read.name,
        aim: read.pos,
      });
    }
    throws.sort((a, b) => a[0] - b[0]);
  }
  if (modern && !fake) pairEntry(map, ts, carrier, target, executeAt, actions);
  if (modern?.enhanced && !fake) {
    const lead = ts.find((b) => b.partner);
    const support =
      lead &&
      ts
        .filter(
          (b) =>
            !b.assigned &&
            b !== lead &&
            b !== lead.partner &&
            b !== carrier &&
            b.p.roundLoadout.utilityItems.includes("flash"),
        )
        .sort((a, b) => b.p.utility - a.p.utility)[0];
    if (support) {
      const road = route(map, lead.anchor, lead.hold);
      const aim = walk(road, Math.min(road.length, 44));
      throws.push([Math.max(4, lead.release - 1.5), false, "flash", aim, lead.lane, support.id, lead.id]);
      throws.sort((a, b) => a[0] - b[0]);
    }
  }
  const decoy = modern?.live && prepareFake(map, ts, carrier, fake, target, executeAt, throws, actions);
  if (modern?.live) {
    for (const b of bots) if (!b.fakeMove && !b.waitSignal) approach(map, b, opening, carrier);
    punish(ts, attack, throws, actions, carrier);
    punish(cts, defense, throws, actions);
  }
  if (fine) {
    setupDefense(map, cts, defense, actions);
    for (const b of bots) {
      b.scoped = false;
      recallDuels(map, b, actions);
    }
  }
  const coordinated = fine && !fake && planHit(map, ts, carrier, target, site, executeAt, throws, actions);
  let dropped = null,
    stash = null;
  const key = (b) => b.team;
  const alive = (b) => b.p.alive;
  const near = (a, b, r) =>
    distance(a, b) <= r && (r > 35 && !classic ? a.level === b.level : sameGround(map, a, b));
  const pairings = ts.flatMap((t) => cts.map((ct) => ({ t, ct, burst: null })));
  const finish = (ct, reason, endedAt) => ({
    notes,
    site,
    control: advanced && { teamA: control.teamA.summary(), teamB: control.teamB.summary() },
    winnerKey: key(ct ? cts[0] : ts[0]),
    reason,
    endedAt,
    plantedAt,
    executeAt,
    target,
    looks: Object.fromEntries(bots.map((b) => [b.id, b.looks])),
    orders: Object.fromEntries(bots.map((b) => [b.id, b.moves])),
    bursts,
    actions: (pro ? actions.filter((a) => a.at <= endedAt) : actions).sort((a, b) => a.at - b.at),
    paths: Object.fromEntries(bots.map((b) => [b.id, b.trace])),
    pickups: guns.pickups,
    shooting: shootingReport(actions),
    possession,
  });

  const airborne = [],
    lastThrow = new Map();
  function throwAt(task, at) {
    const [, ct, grenade, goal, lane, preferred, entry, strict] = task;
    if (task.cancelled) return;
    const squad = ct ? cts : ts;
    if (
      ct &&
      at >= executeAt - 6 &&
      !plantedAt &&
      !cts.some((b) => alive(b) && [...b.memory.values()].some((f) => f.lane === lane))
    )
      return;
    const pool = squad.filter(
      (b) =>
        alive(b) &&
        (!strict || b.id === preferred) &&
        !(
          coordinated &&
          !coordinated.closed &&
          !coordinated.land &&
          coordinated.task !== task &&
          b === coordinated.support &&
          grenade === "flash" &&
          b.p.roundLoadout.utilityItems.filter((x) => x === "flash").length === 1
        ) &&
        !b.knife &&
        !(b === reserve && grenade === "molotov" && !plantedAt && ts.filter(alive).length >= 3) &&
        b !== defusing?.bot &&
        !(b === carrier && plantStart && !plantedAt) &&
        !b.engaged &&
        !(advanced && (at < b.lift?.end || at < b.baseFor?.end)) &&
        !(b.busyUntil > at) &&
        !b.gun.reload &&
        b.p.roundLoadout.utilityItems.includes(grenade),
    );
    const selected =
      (preferred &&
        selectThrow(
          map,
          pool.filter((b) => b.id === preferred),
          ct,
          grenade,
          goal,
          at,
          lastThrow.get(ct),
        )) ||
      (!(fine && strict) && selectThrow(map, pool, ct, grenade, goal, at, lastThrow.get(ct)));
    if (!selected) return;
    const { actor, pos, lineup, flight } = selected;
    const smoke = grenade === "smoke",
      fire = isFire({ grenade });
    if (
      smoke &&
      [...zones, ...airborne].some(
        (e) => e.grenade === "smoke" && (e.until ?? Infinity) > at + 4 && near(e.pos, pos, 24),
      )
    )
      return;
    if ((fire || grenade === "he") && squad.some((b) => alive(b) && near(b.pos, pos, 17))) return;
    if (lineup != null) lastThrow.set(ct, { at, line: library(map)[lineup] });
    consume(actor.p, grenade);
    actor.busyUntil = at + 1.25;
    actor.gun.next = Math.max(actor.gun.next, at + 0.75);
    const land = at + Math.max(1, Math.round(flight / step)) * step;
    if (
      coordinated &&
      !coordinated.closed &&
      !coordinated.land &&
      !ct &&
      grenade === "flash" &&
      (task === coordinated.task ||
        (at >= executeAt - 6 &&
          lane === target &&
          near(site, pos, 35) &&
          actor !== coordinated.lead &&
          actor !== coordinated.mate))
    ) {
      coordinated.land = land;
      coordinated.support = actor;
      coordinated.task.cancelled = true;
    }
    if (entry) {
      const lead = squad.find((b) => b.id === entry);
      if (lead && alive(lead) && lead !== actor && distance(lead.pos, pos) < 92) {
        lead.release = Math.min(lead.release + 1, land + 0.25);
        if (lead.partner) lead.partner.release = Math.max(lead.partner.release, lead.release + 0.25);
        actions.push({ kind: "setFlash", at, id: actor.id, to: entry, aim: pos, end: land });
      }
    }
    airborne.push({
      actorId: actor.id,
      ct,
      grenade,
      site: lane,
      zone: lane,
      pos,
      origin: { ...actor.pos },
      thrownAt: at,
      ...(selected.arc && { arc: selected.arc, bounces: selected.bounces, strength: selected.strength }),
      ...(lineup != null ? { lineup, linked: selected.linked } : {}),
      ...(selected.sample != null && { sample: selected.sample }),
      land,
    });
  }

  function injure(e, b, at, amount) {
    if (!alive(b) || (!rules && b.ct === e.ct)) return;
    const actor = bots.find((o) => o.id === e.actorId);
    if (b.ct === e.ct) {
      const scale = actor === b ? 1 : e.grenade === "he" ? 0.85 : 0.35;
      hazard(actor, b, at, Math.max(1, Math.round(amount * scale)), e.grenade);
      if (!alive(b)) guns.drop(b, at);
      return;
    }
    const death = damage(e, actor, b, at, amount, lastDeath);
    if (death) {
      lastDeath = death;
      guns.drop(b, at);
    }
  }
  function detonate(e, at) {
    const { ct, grenade, site: lane, pos } = e;
    if (grenade === "he") blastPortals(map, pos, e.actorId, at, actions, clearLine);
    const listeners = ct ? ts : cts;
    const witness = listeners.find((b) => alive(b) && near(b.pos, pos, 95));
    if (witness) {
      const area = awareness ? sector(map, pos) : lane;
      if (awareness && witness.ct && at < 55 && area !== "Mid") notes.CT.noise ??= area;
      inform(witness, listeners, { key: "utility-" + area, lane: area, kind: "grenade", pos }, at);
    }
    if (advanced && grenade === "flash") {
      for (const b of ct ? cts : ts) {
        if (
          !alive(b) ||
          b.assigned ||
          b === carrier ||
          b.engaged ||
          (b.gun.id !== "AWP" &&
            !(
              b.physical &&
              (b.partner || b.lead || b.trade) &&
              b.style.trust > 0.55 &&
              distance(b.pos, pos) < 65
            )) ||
          b.id === e.actorId ||
          (b.lane !== lane && distance(b.pos, pos) > 72) ||
          b.pos.level !== pos.level ||
          distance(b.pos, pos) > 140 ||
          at < b.lift?.end ||
          b.flashMove
        )
          continue;
        const path = route(map, b.pos, nearestLane(map, pos));
        if (path.length > 145) continue;
        b.flashMove = { goal: walk(path, Math.min(18, path.length)), until: at + 1.25 };
        actions.push({ at, id: b.id, kind: "flashSwing", to: e.actorId, aim: pos });
      }
    }
    const smoke = grenade === "smoke",
      fire = isFire(e);
    const duration = smoke ? 18 : fire ? (ct ? 5.5 : 7) : 1.25;
    const clouds = zones.filter((o) => activeSmoke(o, at));
    const extinguish = (a, b, r) => near(a, b, r + (pro ? 5 : 0)) && (!pro || clearLine(map, a, b, 15, 15));
    const blocked =
      fire && clouds.some((o) => (modern?.live ? reaches(o, pos, at) : extinguish(o.pos, pos, o.radius)));
    const area = emit(at, smoke ? "smoke" : "utility", grenade.toUpperCase() + " · " + lane, {
      ...e,
      radius: smoke ? 19 : fire ? 16 : grenade === "he" ? 35 : 95,
      duration,
      until: at + duration,
      blocked,
    });
    if (blocked) return;
    if (modern?.live && (smoke || fire)) area.cells = spread(map, pos, area.radius, fire);
    if (smoke) {
      for (const o of zones)
        if (
          isFire(o) &&
          o.until > at &&
          (modern?.live ? reaches(area, o.pos, at) : extinguish(o.pos, pos, area.radius))
        ) {
          o.until = at;
          o.duration = at - o.elapsed;
        }
    }
    if (fire || smoke) zones.push(area);
    else if (grenade === "flash") blastFlash(map, area, bots, clouds, at, emit);
    else if (grenade === "he") {
      for (const o of clouds)
        if (modern?.live) clearSmoke(map, o, pos, at);
        else if (near(o.pos, pos, 24)) (o.gaps ??= []).push([at, at + 1.5]);
      for (const b of rules ? bots : listeners)
        if (near(b.pos, pos, 35) && canSee(map, pos, b.pos, []))
          injure(
            area,
            b,
            at,
            Math.max(1, Math.round((b.p.roundLoadout.armor ? 58 : 104) * (1 - distance(b.pos, pos) / 35))),
          );
    }
  }

  function nearbyKit(bot, squad) {
    return squad.some(
      (m) =>
        m !== bot && alive(m) && near(bot.pos, m.pos, 65) && m.p.roundLoadout.utilityItems.includes("flash"),
    );
  }

  function spots(bot, enemy, gap, at) {
    if (rules) return inView(bot.pos, enemy.pos, bot.facing?.yaw, bot.blindUntil, at);
    if (gap <= 40 || !bot.facing) return true;
    const known = bot.memory.get(enemy.id);
    if (at < bot.blindUntil) return false;
    const bearing = Math.atan2(enemy.pos.y - bot.pos.y, enemy.pos.x - bot.pos.x);
    return Math.cos(bearing - bot.facing.yaw) > 0.18 || Boolean(known && at - known.at < 2);
  }

  let redirected = false,
    pickedSpot = false;
  // Tick-local collections are never returned or captured by the replay.
  const clouds = [],
    fire = [],
    visible = [],
    busy = new Set();
  let dt = step,
    previousStep = step;
  for (let at = 0; at <= 155; at += dt) {
    previousStep = dt;
    dt = fine ? contactStep(pairings, at) : step;
    const macro = at % step === 0;
    if (plantedAt && at >= plantedAt + 40) {
      if (rules)
        for (const b of bots)
          if (alive(b)) hazard(null, b, at, explosionDamage(map, site, b.pos, b.p.roundLoadout.armor), "c4");
      emit(at, "bomb", "Bomb explodes on " + target, {
        bombExploded: true,
        plantSite: target,
        plantedAt,
        detonationAt: at,
      });
      return finish(false, "bomb exploded", at);
    }
    if (!plantedAt && at >= 115) {
      emit(at, "time", "Time expires", {});
      return finish(true, "time", at);
    }
    if (modern?.live) {
      for (const b of bots) transmit(map, b, at);
      if (!plantedAt && !dropped && !redirected) callHit(ts, decoy, at, actions);
    }
    // A surviving caller needs three independent recent sightings. Defenders
    // are never told of the new destination. Airborne utility stays in flight.
    if (
      !redirected &&
      !dropped &&
      !plantedAt &&
      !plantStart &&
      at % 1 === 0 &&
      at >= 12 &&
      at < executeAt - (modern?.live ? 1 : 5) &&
      at < 78
    ) {
      const caller = ts.find((b) => alive(b) && b.p.isCaptain) ?? carrier;
      const recent =
        modern?.live && [...caller.memory.values()].filter((f) => f.lane === target && at - f.at <= 3);
      const cancel =
        recent &&
        caller.p.isCaptain &&
        recent.filter((f) => f.kind === "visual").length >= 2 &&
        recent.some((f) => f.kind === "grenade") &&
        !ts.some((b) => b.p.alive && b.engaged);
      if (alive(caller) && caller.p.gameSense >= 66 && (cancel || readStack(caller, target, at))) {
        const next = target === "A" ? "B" : "A",
          goal = location(map, "site", next, "plant");
        const travel = route(map, carrier.pos, goal).length / (carrier.speed * 0.79);
        if (Math.max(executeAt + 1, at) + travel + 6 < 115) {
          redirected = true;
          if (modern?.live) {
            actions.push({ kind: "abortHit", id: caller.id, at, lane: next });
            for (const b of ts) {
              b.fakeMove = null;
              b.waitSignal = false;
              b.challenge = null;
              b.peek = Infinity;
            }
          }
          target = next;
          site = goal;
          pickedSpot = false;
          const entry = route(map, site, nearestLane(map, point(mapLayout(map)[target][0])));
          for (const b of ts) {
            b.support = walk(entry, Math.min(entry.length, 12 + 6 * b.rank));
            b.hold = b.support;
            b.release = Math.min(b.release, at + 1.25 + b.rank * 0.5);
            b.stage = "";
          }
          for (const task of throws)
            if (!task[1]) {
              task[3] = site;
              task[4] = target;
            }
          emit(at, "call", "ROTATE · " + target, { actorId: caller.id, redirect: target });
        }
      }
    }
    if (macro) while (throws.length && throws[0][0] <= at) throwAt(throws.shift(), at);
    if (fine && macro) syncHit(map, coordinated, at, executeAt, target, carrier, actions);
    for (let i = airborne.length - 1; i >= 0; i--)
      if (airborne[i].land <= at) detonate(airborne.splice(i, 1)[0], at);
    clouds.length = fire.length = visible.length = 0;
    busy.clear();
    for (const z of zones) {
      if (z.until <= at) continue;
      if (activeSmoke(z, at)) clouds.push(z);
      else if (isFire(z)) fire.push(z);
    }
    for (const b of bots) {
      if (alive(b)) {
        if (b.lift?.top && !b.lift.cancelled && at <= b.lift.end) {
          const l = b.lift;
          if (l.base && at <= l.up && !bots.find((a) => a.id === l.base).p.alive) {
            l.end = at;
            l.cancelled = true;
          } else if (b.engaged && at === l.down + step) {
            l.down += step;
            l.end += step;
          } else if (b.engaged && at === l.up) {
            // A contact before mounting cancels the horizontal step.
            l.end = at;
            l.cancelled = true;
          }
        } else if (b.lift?.base && !bots.find((a) => a.id === b.lift.base).p.alive)
          b.lift.end = Math.min(at, b.lift.end);
        if (macro && !b.baseFor && !plantedAt && at < executeAt - 3) highPeek(map, b, bots, actions, at);
        if (b.lift || b.pos.lift) b.pos = raisedPoint(b.pos, b.lift, at);
        if (modern) equip(b, at, actions);
        const beforeService = actions.length;
        serviceGun(b, at, actions);
        if (fine) {
          b.dt = dt;
          scope(b, at, actions);
        }
        if (awareness) {
          // Switching back to an empty primary can emit draw and reload
          // together. Capture the last gun event before adding sound reports.
          const reloading = actions.length > beforeService && actions.at(-1).kind === "reload";
          const listeners = b.ct ? ts : cts;
          if (b.pendingCue) hear(map, b, b.pendingCue, listeners, at, actions);
          b.pendingCue = null;
          if (b.lift?.kind === "jump" && b.lift.end === at) hear(map, b, "land", listeners, at, actions);
          if (advanced && reloading) b.covered = false;
          if (reloading) hear(map, b, "reload", listeners, at, actions);
        }
        if (macro) recordRoute(b, at);
      }
      b.engaged = false;
      if (alive(b) && (b.memory.size || b.radio.length)) recall(b, at);
    }

    for (const e of fire) {
      if ((at - e.elapsed) % 1 === 0)
        for (const b of bots) {
          if (
            alive(b) &&
            near(b.pos, e.pos, e.radius) &&
            (!e.cells || reaches(e, b.pos, at)) &&
            canSee(map, e.pos, b.pos, [])
          ) {
            injure(e, b, at, 20);
            if (rules && alive(b) && !(at < b.lift?.end) && !(at < b.baseFor?.end)) {
              const goal = fireExit(map, b, e, fire);
              if (goal) {
                b.escapeFire = { goal, until: Math.min(e.until, at + 1.75), at };
                actions.push({ kind: "escapeFire", at, id: b.id, aim: goal });
              }
            }
          }
        }
    }
    const attackers = ts.filter(alive),
      defenders = cts.filter(alive);
    if (!defenders.length) return finish(false, "elimination", at);
    if (!attackers.length && !plantedAt) return finish(true, "elimination", at);
    if (modern?.physical)
      for (const b of bots) b.advantage = (b.ct ? 1 : -1) * (defenders.length - attackers.length);
    if (advanced && at % 2 === 0) {
      for (const squad of [ts, cts]) control[squad[0].team].sample(map, squad, at, clouds, actions);
    }
    for (const pair of pairings) {
      const { t, ct } = pair;
      if (!alive(t) || !alive(ct)) continue;
      if (pair.a !== t.pos || pair.b !== ct.pos) {
        // A step to cover closes the previous fixed-position exchange.
        // Recheck LOS even during withdrawal. The opponent keeps the angle.
        if (
          modern?.enhanced &&
          pair.burst &&
          (t.evade ||
            ct.evade ||
            at < t.escapeFire?.until ||
            at < ct.escapeFire?.until ||
            (modern.live && (t.strafe || ct.strafe)))
        ) {
          pair.trackUntil = at + step;
          pair.burst = null;
        }
        pair.a = t.pos;
        pair.b = ct.pos;
        pair.distance = distance(t.pos, ct.pos);
      }
      const gap = pair.distance;
      const range =
        at < opening - 2
          ? modern
            ? 63
            : 44
          : t.p.roundLoadout.weaponType === "awp" || ct.p.roundLoadout.weaponType === "awp"
            ? 158
            : 105;
      if (!modern?.enhanced && gap > 40 && (at < t.evade?.until || at < ct.evade?.until)) {
        pair.burst = null;
        continue;
      }
      // Reuse a ray only for the exact same immutable endpoints without smoke.
      let clear = false;
      if (gap <= range) {
        if (clouds.length) clear = canSee(map, t.pos, ct.pos, clouds);
        else if (pair.origin === t.pos && pair.end === ct.pos && pair.revision === world?.revision)
          clear = pair.clear;
        else {
          pair.revision = world?.revision;
          pair.origin = t.pos;
          pair.end = ct.pos;
          pair.clear = clear = clearLine(map, t.pos, ct.pos);
        }
      }
      if (!clear) {
        if (!awareness && gap <= 54) {
          observe(map, ct, t, cts, at, false, false);
          observe(map, t, ct, ts, at, false, false);
        }
        pair.burst = null;
        continue;
      }
      if (rules || !pair.burst) {
        const seenT = spots(t, ct, gap, at),
          seenCT = spots(ct, t, gap, at);
        if (rules) pair.unaware = !seenT ? t : !seenCT ? ct : null;
        if (!seenT && !seenCT) {
          pair.burst = null;
          observe(map, ct, t, cts, at, false, false);
          observe(map, t, ct, ts, at, false, false);
          continue;
        }
        pair.edge =
          (Number(seenT) - Number(seenCT)) * 0.08 + readiness(map, t, ct, at) - readiness(map, ct, t, at);
        observe(map, ct, t, cts, at, seenCT, !plantedAt && !dropped && !stash && carrier === t);
        observe(map, t, ct, ts, at, seenT, false);
      }
      if (modern) {
        if (pair.unaware !== t) equip(t, at, actions, true);
        if (pair.unaware !== ct) equip(ct, at, actions, true);
      }
      if (pair.unaware !== t) t.engaged = true;
      if (pair.unaware !== ct) ct.engaged = true;
      visible.push({ pair, gap });
    }
    // Clear stale visual calls only when the remembered spot itself is
    // exposed in the observer's current field of view.
    if (at % 1 === 0)
      for (const b of bots) {
        if (!alive(b) || b.engaged || at < b.blindUntil || !b.facing) continue;
        for (const [id, f] of b.memory) {
          if (f.kind !== "visual" || at - f.at < 1.5 || distance(b.pos, f.pos) > 80) continue;
          const yaw = Math.atan2(f.pos.y - b.pos.y, f.pos.x - b.pos.x);
          if (Math.cos(yaw - b.facing.yaw) > 0.75 && canSee(map, b.pos, f.pos, clouds)) {
            if (advanced) actions.push({ kind: "clear", id: b.id, at, target: id });
            b.memory.delete(id);
            if (b.danger)
              b.danger = b.danger.filter((s) => s.pos.level !== f.pos.level || distance(s.pos, f.pos) > 12);
            (b.cleared ??= new Map()).set(id, at);
          }
        }
      }
    if (modern?.enhanced && Number.isInteger(at)) {
      for (const b of bots)
        if (alive(b) && !b.engaged) {
          if (b.memory.size || b.beliefs?.length) updateBelief(map, b, at, clouds);
          if (b !== carrier && b !== defusing?.bot && !plantedAt) nerves(b, at);
        }
    }
    // A speculative burst aims only at a recent call, never at the hidden
    // player's current location. It spends ammo and can suppress an angle.
    for (const b of bots) {
      if (
        !alive(b) ||
        b.engaged ||
        b === defusing?.bot ||
        (b === carrier && plantStart && !plantedAt) ||
        at < b.blindUntil ||
        b.gun.reload ||
        b.gun.rounds < 4 ||
        b.gun.id === "AWP" ||
        b.gun.next > at ||
        b.knife ||
        (b.probeAfter > at && !(b.live && at <= b.sweep?.until && b.sweep.remaining > 0))
      )
        continue;
      const follow = b.live && at <= b.sweep?.until && b.sweep.remaining > 0 && b.sweep.weapon === b.gun.id;
      const guess = b.live && !follow && speculativeAim(map, b, clouds, at, site);
      const pre =
        b.sniper &&
        !b.checkedSniper &&
        at < executeAt &&
        distance(b.pos, b.sniper.pos) < 88 &&
        clearLine(map, b.pos, b.sniper.pos);
      if (pre) b.checkedSniper = true;
      for (const f of follow
        ? [b.sweep.fact]
        : guess
          ? [...b.memory.values(), guess]
          : pre
            ? [...b.memory.values(), { kind: "visual", at, pos: b.sniper.pos, read: true }]
            : b.memory.values()) {
        if (
          (f.kind !== "visual" &&
            !(
              b.physical &&
              f.kind === "sound" &&
              f.band === "level" &&
              ["plant", "tracer", "step"].includes(f.cue) &&
              at - f.at <= 1.25
            )) ||
          at - f.at > 2 ||
          distance(b.pos, f.pos) > 88 ||
          !clearLine(map, b.pos, f.pos)
        )
          continue;
        const smoke = !canSee(map, b.pos, f.pos, clouds);
        if ((f.kind === "sound" || f.cue === "crossing" || follow) && !smoke) continue;
        if (!f.read && !smoke && (!b.leg || b.p.gameSense < 76)) continue;
        if (rules && !inView(b.pos, f.pos, b.facing?.yaw, b.blindUntil, at)) {
          face(b, f.pos, at);
          b.gun.next = Math.max(b.gun.next, at + step);
          break;
        }
        if (rules && !clearBarrel(map, b, f.pos, b.ct ? cts : ts, at, actions)) continue;
        b.probeAfter = at + 3;
        if (
          !follow &&
          random() > b.p.gameSense / (f.cue === "crossing" ? 180 : f.read ? 105 : smoke ? 135 : 240)
        )
          break;
        if (follow) b.sweep.remaining--;
        else if (b.live && smoke && b.gun.capacity >= 20) {
          b.sweep = {
            fact: { ...f, pos: { ...f.pos } },
            weapon: b.gun.id,
            remaining: b.firingStyle === "tap" ? 1 : 2,
            until: at + 0.55,
          };
          actions.push({ id: b.id, kind: "smokeBurst", at, aim: f.pos });
        }
        face(b, f.pos, at);
        b.gun.last = at;
        b.gun.next = at + b.gun.interval;
        b.gun.rounds--;
        actions.push({
          id: b.id,
          kind: "prefire",
          ...(b.physical && { source: f.cue ?? (f.read ? "read" : "visual") }),
          ...(modern && { ray: blindRay(b) }),
          at,
          from: b.pos,
          to: f.pos,
          smoke,
          weapon: b.gun.id,
          rounds: b.gun.rounds,
          damage: 0,
        });
        const shot = actions.at(-1);
        if (b.live) {
          if (follow) shot.ray.z += 3 * (2 - b.sweep.remaining);
          hear(map, b, "tracer", b.ct ? ts : cts, at, actions);
        }
        for (const o of b.ct ? ts : cts) {
          if (!alive(o) || !near(o.pos, f.pos, 11) || !clearLine(map, b.pos, o.pos)) continue;
          o.suppressedUntil = at + 0.6;
          // Resolve against a narrow volume around the *remembered* point,
          // only after committing the round. Solid geometry always wins.
          if (
            smoke &&
            near(o.pos, f.pos, 1.7) &&
            !canSee(map, b.pos, o.pos, clouds) &&
            clearLine(map, b.pos, o.pos, 64, 44) &&
            (modern ? checkBlindRay(map, b.pos, f.pos, o.pos, shot.ray) : random() < 0.24)
          ) {
            if (modern) shot.part = checkBlindRay(map, b.pos, f.pos, o.pos, shot.ray);
            shot.damage = Math.min(
              o.p.hp,
              damageAt(b.gun, shot.part ?? "chest", o.p.roundLoadout, distance(b.pos, o.pos)),
            );
            shot.target = o.id;
            injure({ ...shot, actorId: b.id, origin: b.pos, ct: b.ct }, o, at, shot.damage);
            break;
          }
        }
        break;
      }
    }
    if (!cts.some(alive)) return finish(false, "elimination", at);
    if (!ts.some(alive) && !plantedAt) return finish(true, "elimination", at);
    // Prioritize a current exchange, then the closest new threat. Multiple
    // independent duels can run simultaneously, including supporting fire.
    visible.sort((a, b) => Number(!!b.pair.burst) - Number(!!a.pair.burst) || a.gap - b.gap);

    for (const { pair, gap } of visible) {
      const { t, ct } = pair;
      if (!alive(t) || !alive(ct)) continue;
      // One target per gun. A teammate can fire at an already engaged enemy,
      // but the enemy's gun and aim remain committed to the primary exchange.
      const passive = pair.unaware ?? (busy.has(t) ? t : busy.has(ct) ? ct : null);
      if (pair.unaware && busy.has(passive === t ? ct : t)) {
        pair.burst = null;
        continue;
      }
      if (passive && (!advanced || (busy.has(t) && busy.has(ct)))) {
        if (advanced) pair.burst = null;
        continue;
      }
      if (
        advanced &&
        (pair.burst?.passive !== passive?.id || (pair.burst && pair.burst.until < at - previousStep))
      )
        pair.burst = null;
      if (pair.unaware !== t) busy.add(t);
      if (pair.unaware !== ct) busy.add(ct);

      if (!pair.burst) {
        const corner = modern?.live ? cornerAdvantage(map, t.pos, ct.pos) : 0;
        pair.burst = {
          ...(modern?.live && { corner }),
          from: at,
          until: at,
          t: t.id,
          ct: ct.id,
          a: t.pos,
          b: ct.pos,
          edge: pair.edge,
          ...(modern && { sight: [acquireSight(t, ct, at, map), acquireSight(ct, t, at, map)] }),
          moving: [t, ct]
            .filter((x) => (modern ? momentum(x, at) > 0.4 : x.leg && x.leg.pace > x.speed * 0.58))
            .map((x) => x.id),
          retry: !!pair.last,
          ...(passive && { passive: passive.id }),
        };
        if (passive && !pair.unaware) {
          const partner = passive === t ? ct : t;
          const primary = visible.find(
            (v) =>
              v.pair !== pair &&
              v.pair.burst?.until === at &&
              (v.pair.ct === passive || v.pair.t === passive),
          );
          const ally = passive.ct ? primary?.pair.t : primary?.pair.ct;
          const bearing = (b) => Math.atan2(b.pos.y - passive.pos.y, b.pos.x - passive.pos.x);
          const split = ally && Math.cos(bearing(ally) - bearing(partner)) < 0.8;
          actions.push({ at, kind: split ? "crossfire" : "doublePeek", id: partner.id, to: ally?.id });
        }
        pair.last = at;
        for (const actor of [t, ct]) {
          if (actor === passive) continue;
          const tracking = at <= pair.trackUntil && !(at < actor.evade?.until) && !(at < actor.blindUntil);
          const delay = tracking
            ? 0.075
            : acquisition(actor, (actor.ct ? -1 : 1) * (pair.edge + corner * 0.45), at, actor.ct ? t : ct);
          if (actor.habits && at < actor.evade?.until) actor.gun.next = Math.max(actor.gun.next, at + 0.28);
          if (pair.burst.moving.includes(actor.id))
            actions.push({
              kind: "counterStrafe",
              at,
              id: actor.id,
              end: at + (pro ? stopDelay(actor) : Math.min(delay, stopDelay(actor))),
            });
          const stop =
            modern && pair.burst.moving.includes(actor.id) && actor.traits.discipline > 0.6
              ? at + stopDelay(actor)
              : 0;
          actor.gun.next = Math.max(actor.gun.next, at + delay, actor.ready, stop);
        }
        bursts.push(pair.burst);
      }
      if (t !== passive) face(t, ct.pos, at);
      if (ct !== passive) face(ct, t.pos, at);
      pair.burst.until = at;
      if (!rules && at > pair.burst.from) {
        // Once the first shots have been fired, the opponent has turned.
        observe(map, ct, t, cts, at, true, !plantedAt && !dropped && !stash && carrier === t);
        observe(map, t, ct, ts, at, true, false);
      }
      if (at === pair.burst.from) continue;
      // Movement is frozen during a continuous burst. Keep the label
      // on the pairing, off the serialized replay and out of the hot loop.
      if (pair.labelFrom !== t.pos || pair.labelTo !== ct.pos) {
        pair.labelFrom = t.pos;
        pair.labelTo = ct.pos;
        pair.label = sightline(map, t.pos, ct.pos);
      }
      const label = pair.label;
      const range = gap < 40 ? "close" : gap < 84 ? "mid" : "long";
      const phase =
        plantedAt &&
        label.site === target &&
        (map !== "Nuke" || t.pos.level === (target === "B" ? "lower" : "upper"))
          ? "retake"
          : label.site === "Mid"
            ? t.p.role === "Lurker"
              ? "lurk"
              : "early"
            : "site";
      const supportCount = (squad, bot) =>
        squad.filter((o) => alive(o) && o !== bot && near(o.pos, bot.pos, 46)).length;
      const spacing = Math.max(
        -1,
        Math.min(1, supportCount(ts, t) * t.traits.teamplay - supportCount(cts, ct) * ct.traits.teamplay),
      );
      // Both sides can swing on a teammate's death. A previously held angle
      // is no longer a surprise once the shooter has given it away.
      const recent = lastDeath && at - lastDeath.elapsed < 4;
      const trade = recent ? Number(lastDeath.killerId === t.id) - Number(lastDeath.killerId === ct.id) : 0;
      // A coordinated retake can clear a held angle with a flash. A player
      // actively defusing or rotating alone gets no such initiative.
      const clearing = plantedAt && !defusing && nearbyKit(ct, cts);
      const anchored =
        !plantedAt && ct.stage === "deploy" && !ct.rotation && (!ct.leg || ct.leg.pace < 0.5 * ct.speed);
      const holding = !plantedAt && (anchored || ct.stage === "peek" || ct.lane === label.site);
      const guarding = plantedAt && !t.leg && near(t.pos, site, 72) && canSee(map, t.pos, site, clouds);
      const response =
        trade * 0.13 +
        (clearing ? 0.06 : anchored && !trade ? 0.08 : 0) -
        (guarding ? 0.14 : 0) +
        (holding && !trade
          ? setupEdge * (pro && map !== "Nuke" ? 0.1 : lastDeath ? 0.25 : advanced ? 0.4 : 0.8)
          : 0);
      const nearby = (p) => {
        const bot = bots.find((b) => b.p === p);
        const enemy = bot.ct ? t : ct;
        return near(bot.pos, enemy.pos, 115) && canSee(map, bot.pos, enemy.pos, clouds);
      };
      const death = duel({
        actions,
        burst: pair.burst,
        trace: fine
          ? (bot, target, shot, hit) =>
              throughBodies(
                map,
                bot,
                target,
                shot,
                bots,
                clouds,
                damageAt,
                hit,
                hazard,
                guns.drop,
                at,
                bursts,
              )
          : null,
        beforeShot: fine
          ? (bot, target, when) => beforeTrigger(map, bot, target, when, at, bot.ct ? cts : ts, actions)
          : rules
            ? (bot, target) => clearBarrel(map, bot, target.pos, bot.ct ? cts : ts, at, actions)
            : null,
        collateral(shooter, other, shot, hit) {
          const second = (shooter.ct ? ts : cts).find(
            (o) =>
              alive(o) &&
              o !== other &&
              !o.leg &&
              o.stationarySince <= at - step &&
              aligned(shooter.pos, other.pos, o.pos) &&
              canSee(map, shooter.pos, o.pos, clouds) &&
              canSee(map, other.pos, o.pos, clouds),
          );
          if (!second) return;
          const part = modern ? followThrough(map, shooter.pos, other.pos, second.pos, shot.ray) : shot.part;
          if (!part) return;
          const extra = {
            ...shot,
            part,
            collateral: true,
            target: second.id,
            damage: Math.min(second.p.hp, part === "head" ? 125 : 79),
          };
          shot.damage += extra.damage;
          const [a, b] = shooter.ct ? [second, shooter] : [shooter, second];
          bursts.push({
            from: at - step,
            until: at,
            t: a.id,
            ct: b.id,
            a: a.pos,
            b: b.pos,
            edge: 0,
            collateral: true,
          });
          hit(shooter, second, extra);
          if (!alive(second)) guns.drop(second, at);
        },
        t,
        ct,
        at,
        edge: pair.edge + spacing * 0.04 - response,
        phase,
        range,
        nearby,
        ...label,
        lastDeath,
      });
      if (modern?.physical)
        for (const b of [t, ct]) {
          if (b.gun.last > at - previousStep && b.gun.last <= at && at >= (b.nextTracer ?? 0)) {
            b.nextTracer = at + 1.25;
            hear(map, b, "tracer", b.ct ? ts : cts, at, actions);
          }
        }
      if (death && alive(t) && alive(ct)) {
        lastDeath = death;
        continue;
      }
      if (!death) {
        if (pro)
          for (const b of [t, ct]) {
            if (
              b === passive ||
              b.leg ||
              b.gun.chain < 4 ||
              b.gun.id === "AWP" ||
              at < b.lift?.end ||
              at < b.baseFor?.end ||
              at < b.crouchAfter ||
              b.pos.under
            )
              continue;
            b.lift = { id: b.id, kind: "sprayCrouch", at: at + step, end: at + 1, height: -16 };
            b.crouchAfter = at + 3;
            actions.push(b.lift);
          }
        if (macro && modern?.enhanced && gap > 28 && at - pair.burst.from >= step) {
          for (const [b, rival] of [
            [t, ct],
            [ct, t],
          ]) {
            if (
              b === passive ||
              b === defusing?.bot ||
              (b === carrier && plantStart) ||
              b.urgent ||
              at < b.lift?.end ||
              at < b.baseFor?.end
            )
              continue;
            const withdrawing = at < b.evade?.until;
            const afterBurst =
              (b.gun.last > at - previousStep && (b.gun.reset || b.gun.id === "AWP" || b.gun.miss >= 3)) ||
              ((b.p.hp < 53 || b.gun.reload || at - pair.burst.from > 1.5) && at - pair.burst.from >= 0.5);
            if (
              !withdrawing &&
              afterBurst &&
              at >= (b.repeekAt ?? 0) &&
              random() < 0.14 + 0.52 * b.habits.restraint + (b.p.hp < 48 ? 0.22 : 0)
            ) {
              fallBack(map, b, rival, at, "disengage", actions);
            }
            if (modern.live && !(at < b.evade?.until)) strafe(map, b, rival, at);
            if (at < b.evade?.until) {
              b.stepOut = at;
              if (!withdrawing && b.p.hp < 68 && at >= (b.askAfter ?? 0)) {
                const friend = (b.ct ? cts : ts).find(
                  (o) =>
                    o !== b &&
                    alive(o) &&
                    !o.engaged &&
                    near(b.pos, o.pos, 58) &&
                    o.p.roundLoadout.utilityItems.includes("flash"),
                );
                if (friend) {
                  b.askAfter = at + 8;
                  throws.push([at + 0.5, b.ct, "flash", { ...rival.pos }, b.lane, friend.id]);
                  throws.sort((a, c) => a[0] - c[0]);
                  actions.push({ kind: "coverRequest", id: b.id, to: friend.id, at, aim: { ...rival.pos } });
                }
              }
            }
          }
        }
        if (!modern?.enhanced && gap > 40 && at - pair.burst.from >= 0.5) {
          for (const [b, rival] of [
            [t, ct],
            [ct, t],
          ]) {
            if (
              (b.sacrifice && b.partner.p.alive && at < b.release + 2) ||
              b === passive ||
              b === defusing?.bot ||
              (b === carrier && plantStart)
            )
              continue;
            const hurt =
              (rival.gun.id === "AWP" && b.p.gameSense >= 72) ||
              b.p.hp < 57 ||
              b.gun.reload ||
              (b.gun.id === "AWP" && at - b.gun.last <= step);
            if (
              (hurt || (pro && b.gun.miss >= 4) || at - pair.burst.from > 1.5) &&
              ((advanced && b.gun.id === "AWP" && at - b.gun.last <= step) ||
                random() < 0.35 - b.traits.aggression * 0.11) &&
              fallBack(map, b, rival, at, "disengage", actions)
            )
              break;
          }
        }
        continue;
      }
      lastDeath = death;
      const survivor = alive(t) ? t : ct;
      const dead = alive(t) ? ct : t;
      guns.drop(dead, at);
      survivor.transferUntil = at + 0.6;
      if (
        ((modern && (survivor.ct ? cts : ts).filter(alive).length === 1) ||
          survivor.gun.id === "AWP" ||
          (survivor.p.gameSense >= 78 && random() < (advanced ? 0.55 - survivor.style.risk * 0.45 : 0.3))) &&
        (survivor !== carrier || (modern && plantedAt)) &&
        !visible.some((v) => v.pair !== pair && (v.pair.t === survivor || v.pair.ct === survivor))
      )
        fallBack(map, survivor, dead, at, "relocate", actions);
      survivor.ready = at + (survivor.p.aim >= 85 ? 0.13 : 0.26);
      survivor.freeze = at + 0.25;
      for (const other of visible) {
        const burst = other.pair.burst;
        if (burst && (!alive(other.pair.t) || !alive(other.pair.ct))) burst.until = at;
      }
      if (!cts.some(alive)) return finish(false, "elimination", at);
      if (!ts.some(alive) && !plantedAt) return finish(true, "elimination", at);
    }

    if (rules) {
      updateKits(
        map,
        cts,
        kits,
        at,
        site,
        plantedAt && !save ? plantedAt + 40 - at : 0,
        actions,
        emit,
        defusing?.bot,
      );
      // Leave C4 with a nearby guard on a slow default. A lost guard,
      // contact or changed call triggers an early physical retrieval.
      if (
        at === 2 &&
        executeAt >= 55 &&
        !fake &&
        alive(carrier) &&
        !dropped &&
        !ts.some((b) => b.engaged || b.memory.size) &&
        !carrier.pos.lift
      ) {
        const guard = ts.find(
          (b) =>
            alive(b) &&
            b !== carrier &&
            !b.assigned &&
            b.peek === Infinity &&
            b.lane === carrier.lane &&
            canPickUp(map, b.pos, carrier.pos, 18),
        );
        if (guard) {
          stash = { pos: carrier.pos, guard, until: Math.min(opening + 4, executeAt - 20) };
          possession.push({ at, pos: stash.pos });
          actions.push({ kind: "stash", id: carrier.id, to: guard.id, at, pos: stash.pos });
        }
      }
      if (
        stash &&
        (redirected ||
          !alive(carrier) ||
          !alive(stash.guard) ||
          stash.guard.engaged ||
          stash.guard.memory.size ||
          at >= Math.min(stash.until, executeAt - 16))
      ) {
        dropped = stash.pos;
        const cost = (b) =>
          route(map, b.pos, dropped).length + (b.p.role === "Support" ? 0 : 16) + (b.engaged ? 50 : 0);
        carrier = ts.filter(alive).sort((a, b) => cost(a) - cost(b))[0];
        actions.push({ kind: "retrieve", id: carrier.id, at, pos: dropped });
        stash = null;
      }
    }
    if (
      rules &&
      !plantedAt &&
      !stash &&
      !dropped &&
      !plantStart &&
      alive(carrier) &&
      carrier.p.role !== "Support" &&
      !carrier.engaged &&
      at < executeAt - 5
    ) {
      const support = ts.find(
        (b) =>
          alive(b) &&
          b.p.role === "Support" &&
          b.lane === target &&
          !b.engaged &&
          canPickUp(map, carrier.pos, b.pos, 8),
      );
      if (support) {
        actions.push({ at, id: carrier.id, to: support.id, kind: "handoff" });
        carrier = support;
        possession.push({ at, id: carrier.id });
      }
    }
    if (!plantedAt && !alive(carrier)) {
      dropped ??= at < carrier.lift?.end && carrier.lift.from ? carrier.lift.from : carrier.pos;
      plantStart = null;
      carrier = ts
        .filter(alive)
        .sort((a, b) => route(map, a.pos, dropped).length - route(map, b.pos, dropped).length)[0];
      possession.push({ at, pos: dropped });
    }
    if (
      !plantedAt &&
      !dropped &&
      !carrier.screened &&
      at >= executeAt &&
      near(carrier.pos, site, 66) &&
      attackers.length >= 2
    ) {
      // A late smoke for the exposed planter, thrown only by a real teammate
      // with a grenade. It can also hide a CT trying to defuse later.
      carrier.screened = true;
      const exposed = ["Overpass", "Dust", "Mirage", "Cache"].includes(map);
      if (exposed && !clouds.some((e) => near(e.pos, site, e.radius))) {
        throws.unshift([at + step, false, "smoke", site, target]);
      }
    }
    if (
      pro &&
      !pickedSpot &&
      !plantedAt &&
      !dropped &&
      at >= executeAt - 4 &&
      at < 109 &&
      near(carrier.pos, site, 50)
    ) {
      pickedSpot = true;
      site = plantSpot(map, site, carrier, attackers);
      carrier.stage = "";
      actions.push({ at, id: carrier.id, kind: "plantChoice", aim: site });
    }
    if (
      dropped &&
      (rules
        ? canPickUp(map, carrier.pos, dropped, 8)
        : near(carrier.pos, dropped, 10) && route(map, carrier.pos, dropped).length <= 12)
    ) {
      if (rules) actions.push({ kind: "recoverC4", id: carrier.id, at, pos: dropped });
      possession.push({ at, id: carrier.id });
      dropped = null;
    }
    // Give the escort a short window to clear an exposed plant under pressure.
    if (
      rules &&
      !plantedAt &&
      !plantStart &&
      !dropped &&
      !stash &&
      !saveT &&
      at >= executeAt &&
      at < 107 &&
      near(carrier.pos, site, 0.01) &&
      !carrier.waitedForCover &&
      attackers.some((b) => alive(b) && b !== carrier) &&
      !attackers.some(
        (b) => alive(b) && b !== carrier && near(b.pos, site, 38) && canSee(map, b.pos, site, clouds),
      ) &&
      !clouds.some((z) => near(z.pos, site, z.radius)) &&
      [...carrier.memory.values()].some((f) => at - f.at < 4 && distance(f.pos, site) < 78)
    ) {
      carrier.waitedForCover = true;
      carrier.coverPlantUntil = at + 1.5 + (timing.frequency < 0.5 ? 0.5 : 1);
      actions.push({ at, id: carrier.id, kind: "waitForCover", end: carrier.coverPlantUntil });
    }
    if (
      !saveT &&
      !plantedAt &&
      !dropped &&
      !stash &&
      (macro || plantStart != null) &&
      !(at < carrier.coverPlantUntil) &&
      !(at < carrier.escapeFire?.until) &&
      !(at < carrier.baitUntil) &&
      !carrier.engaged &&
      near(carrier.pos, site, 0.01) &&
      at >= executeAt
    ) {
      if (advanced && plantStart == null) hear(map, carrier, "plant", cts, at, actions);
      plantStart ??= at;
      if (
        advanced &&
        at - plantStart === 0.5 &&
        attackers.length === 1 &&
        !carrier.baitUntil &&
        at < 106 &&
        carrier.gun.rounds >= 2 &&
        carrier.style.nerve > 0.5 &&
        (carrier.memory.size || random() < 0.45)
      ) {
        carrier.baitUntil = at + 1.25;
        plantStart = null;
        actions.push({ at, kind: "fakePlant", id: carrier.id, end: carrier.baitUntil });
      }
      if (plantStart != null && at - plantStart >= 3) {
        plantedAt = at;
        if (modern) {
          carrier.urgent = false;
          carrier.bluff = null;
        }
        throws.push(
          [at + 3, true, "flash", site, target],
          [at + 7, true, "he", site, target],
          [at + (pro ? 23 : 12), false, "molotov", site, target],
          [at + 16, true, "smoke", site, target],
        );
        throws.sort((a, b) => a[0] - b[0]);
        if (pro)
          for (const b of attackers) {
            if (rules) {
              b.exitAt = exitTime(map, b, site, at + 40);
              continue;
            }
            const path = route(map, b.pos, b.start);
            const safe = path.nodes.findIndex((p) => distance(site, p) >= 92);
            b.exitAt =
              at + 40 - Math.max(4, Math.min(11, 1.5 + (path.lengths[safe] ?? 110) / (0.94 * b.speed)));
          }
        carrier.p.roundRewards += 300;
        emit(at, "bomb", "Bomb planted at " + target + " by " + carrier.p.nickname, {
          actorId: carrier.id,
          bombPlanted: true,
          plantSite: target,
          plantedAt: at,
          detonationAt: at + 40,
        });
      }
    } else plantStart = null;

    if (
      at === 93 &&
      !plantStart &&
      !plantedAt &&
      attackers.length + 2 <= defenders.length &&
      random() < 0.45
    ) {
      saveT = true;
      emit(at, "save", "T save their equipment", { teamKey: key(ts[0]) });
    }
    if (plantedAt && !save) {
      const aliveDef = defenders.filter(alive);
      const gap = attackers.filter(alive).length - aliveDef.length;
      if (
        (at === plantedAt + 2 &&
          !defusing &&
          (gap >= 2 || (modern && gap === 1 && aliveDef.length === 1 && random() < aliveDef[0].style.save)) &&
          random() <
            (aliveDef.some((b) => b.p.roundLoadout.weaponType === "awp")
              ? 0.78
              : aliveDef.some((b) => b.p.money < 2000 && b.p.roundLoadout.weaponType === "rifle")
                ? 0.59
                : 0.27)) ||
        (!defusing &&
          at >= plantedAt + 20 &&
          Number.isInteger(at - plantedAt) &&
          !canRetake(map, aliveDef, site, plantedAt + 40 - at))
      ) {
        save = true;
        emit(at, "save", "CT save their equipment", { teamKey: key(cts[0]) });
      }
      if (defusing && (!alive(defusing.bot) || defusing.bot.engaged || at === defusing.fakeAt)) {
        if (at === defusing.fakeAt) {
          if (modern?.live) actions.push({ kind: "fakeTap", id: defusing.bot.id, at });
          defusing.bot.waitForPeek = at + 1.5;
          defusing.event.fakeDefuse = true;
        }
        defusing.event.defuseStarted = false;
        defusing.event.defuseAttempt = true;
        emit(at, "bomb", "Defuse interrupted", { defuseCancelled: true, actorId: defusing.bot.id });
        defusing = null;
      }
      if (macro && !defusing && !save) {
        if (rules)
          aliveDef.sort((a, b) => Number(b.p.roundLoadout.defuseKit) - Number(a.p.roundLoadout.defuseKit));
        const bot = aliveDef.find(
          (b) =>
            !b.engaged &&
            !b.kitGoal &&
            !(at < b.waitForPeek) &&
            near(b.pos, site, 0.01) &&
            at + (b.p.roundLoadout.defuseKit ? 5 : 10) < plantedAt + 40,
        );
        if (bot) {
          const duration = bot.p.roundLoadout.defuseKit ? 5 : 10;
          const bait =
            !bot.waitForPeek &&
            attackers.some(alive) &&
            at + duration + 6 < plantedAt + 40 &&
            bot.memory.size &&
            random() < bot.p.gameSense / (bot.live && defenders.length === 1 ? 138 : 210);
          defusing = { bot, end: at + duration, duration, fakeAt: bait ? at + 0.75 : null };
        }
      }
      if (defusing && at === defusing.end) {
        const { bot, duration } = defusing;
        bot.p.roundRewards += 300;
        emit(at, "bomb", bot.p.nickname + " completes the defuse", {
          actorId: bot.id,
          defuse: true,
          defuseDuration: duration,
          plantedAt,
          detonationAt: plantedAt + 40,
        });
        return finish(true, "defuse", at);
      }
      if (defusing && defusing.end - at === defusing.duration) {
        const { bot, duration } = defusing;
        if (pro) hearDefuse(map, site, ts, at, actions);
        defusing.event = emit(at, "bomb", bot.p.nickname + " starts defuse", {
          actorId: bot.id,
          defuseStarted: true,
          defuseDuration: duration,
          plantedAt,
          detonationAt: plantedAt + 40,
        });
      }
    }
    if (awareness && !plantedAt && !plantStart && !dropped && at % 0.5 === 0) {
      reinforcement(cts, at, actions);
      if (!redirected && at < executeAt && (!decoy || decoy.called)) {
        swingCall(ts, carrier, target, at, actions);
        if (!stash && at + 4 < executeAt && pressOpening(map, ts, carrier, target, lastDeath, at, actions)) {
          // Re-time only queued attacking utility. Keep airborne grenades and
          // defensive timings independent of the new order.
          const advanceBy = executeAt - at - 1;
          for (const task of throws)
            if (!task[1] && task[4] === target && task[0] >= executeAt - 3)
              task[0] = Math.max(at + step, task[0] - advanceBy);
          throws.sort((a, b) => a[0] - b[0]);
          executeAt = at + 1;
        }
      }
    }
    if (
      advanced &&
      (!plantStart || plantedAt) &&
      !defusing &&
      !save &&
      !saveT &&
      (at % 1 === 0 || lastDeath?.elapsed === at)
    ) {
      for (const squad of [cts, ts])
        coordinate(map, squad, carrier, at, lastDeath, actions, plantedAt ? plantedAt + 40 : 115);
    }
    if (
      modern &&
      !save &&
      !saveT &&
      !defusing &&
      !dropped &&
      (!plantStart || plantedAt) &&
      Number.isInteger(at)
    ) {
      if (!plantedAt) {
        planContest(map, ts, carrier, at, executeAt, actions, zones);
        planContest(map, cts, carrier, at, opening, actions, zones);
        for (const b of ts)
          if (b.needFlash) {
            throws.push([at + step, false, "flash", b.sniper.pos, b.lane]);
            throws.sort((a, b) => a[0] - b[0]);
            b.needFlash = false;
            b.screenedAWP = true;
          }
      }
      for (const squad of [ts, cts]) {
        const live = squad.filter(alive);
        if (live.length !== 1) continue;
        const b = live[0];
        if (b.ct && !plantedAt) continue;
        clutchMove(
          map,
          b,
          site,
          at,
          plantedAt ? plantedAt + 40 - at : 115 - at,
          plantedAt ? (b.ct ? (b.p.roundLoadout.defuseKit ? 5 : 10) : 0) : 3,
          actions,
        );
      }
    }
    for (const b of bots) {
      if (!alive(b)) continue;
      if (
        b.live &&
        b.counterBuddy?.engaged &&
        !b.countered &&
        !plantedAt &&
        !dropped &&
        b.counterBuddy.p.alive &&
        !b.engaged &&
        b !== carrier &&
        distance(b.pos, b.counterBuddy.pos) < 44 &&
        sameGround(map, b.pos, b.counterBuddy.pos) &&
        route(map, b.pos, b.counterBuddy.pos).length < 58
      ) {
        b.countered = true;
        b.trade = { goal: b.counterBuddy.pos, until: at + 1.6 };
        actions.push({ kind: "counterPair", id: b.id, to: b.counterBuddy.id, at, aim: b.learned.pos });
      }
      if (modern && b.lead && !plantedAt && !dropped && !saveT) syncEntry(map, b, at, actions);
      const escaping = at < b.escapeFire?.until && b !== defusing?.bot;
      if (advanced && !escaping && !b.engaged && !b.urgent && (at < b.coverUntil || at < b.baitUntil)) {
        hold(b);
        face(b, at < b.coverUntil ? b.coverAim : (attention(b, at)?.pos ?? b.watch), at);
        continue;
      }
      if (!b.leg) b.stationarySince ??= at;
      else b.stationarySince = at;
      if (
        (b.engaged && b.stepOut !== at && !escaping) ||
        at < b.lift?.end ||
        at < b.baseFor?.end ||
        at < b.freeze ||
        at < b.waitForPeek ||
        b === defusing?.bot ||
        (plantStart && !plantedAt && b === carrier)
      ) {
        hold(b);
        continue;
      }
      const advantage = (b.ct ? defenders : attackers).length - (b.ct ? attackers : defenders).length;
      const canSeek = ((!plantedAt && at < executeAt - 4) || (plantedAt && (!b.ct || save))) && b !== carrier;
      const retrieval =
        fine &&
        !b.urgent &&
        !b.sync &&
        !b.assigned &&
        (!plantedAt
          ? at < 96 && b !== carrier && (b.ct || saveT || at < executeAt - 7)
          : at < plantedAt + 24 && (b.ct ? save : advantage >= 1));
      const beforeGun = b.gun;
      if (!b.urgent) guns.seek(b, at, fine ? retrieval : canSeek && advantage >= 0);
      if (modern && b.gun !== beforeGun) hear(map, b, "pickup", b.ct ? ts : cts, at, actions);
      if (!awareness) sweepCorner(map, b, at, actions);
      else if (!plantedAt && !dropped && b !== carrier && !b.waitPush && !(b.advantage > 0))
        jiggle(map, b, at, clouds, actions);
      // A quiet player with a numerical lead holds the angle instead of
      // repeatedly exposing it. An isolated lurker can fake steps, then stop.
      if (
        !plantedAt &&
        !dropped &&
        b.stage === "deploy" &&
        !(at < b.makeRoom?.until) &&
        !(b.habits && at < b.evade?.until) &&
        !b.leg &&
        b.offset >= b.path.length &&
        at < b.peek &&
        at < b.release &&
        !b.rotation &&
        !b.loot &&
        !(b.shoulder?.end > at) &&
        !b.ct &&
        !(at >= b.fakeMove?.begin && at < b.fakeMove.until) &&
        b !== carrier &&
        (advantage >= 1 || b.traits.profile === "Flanker" || (b.waitPush && at < 28))
      ) {
        if (!b.feint && fake === b.lane && b.traits.profile === "Flanker" && at < executeAt - 8) {
          b.feint = true;
          b.shoulder = {
            pos: walk(route(map, b.pos, b.watch), 12),
            from: b.pos,
            turn: at + 0.7,
            end: at + 1.6,
          };
          actions.push({ id: b.id, kind: "fakeSteps", at, end: b.shoulder.end });
        }
        const report = awareness && attention(b, at);
        face(b, report ? anticipate(map, b, report, at) : b.watch, at);
        continue;
      }
      const hunting =
        plantedAt &&
        !b.ct &&
        advantage >= 2 &&
        b.p.role === "Entry Fragger" &&
        at >= plantedAt + 9 &&
        at < plantedAt + 27;
      if (b.paired && at >= b.peek && at < opening + 3 && !lastDeath) {
        actions.push({ at, id: b.id, to: b.paired, kind: b.late ? "lateSwing" : "pairSwing" });
        b.paired = null;
      }
      const move =
        at < b.trade?.until
          ? "trade"
          : at < b.isolate?.until
            ? "isolate"
            : at < b.flashMove?.until
              ? "flashMove"
              : null;
      if (
        b.habits &&
        b.evade &&
        at >= b.evade.until &&
        at - b.evade.until < 1 &&
        b.evade.recheck &&
        !b.urgent &&
        !plantedAt &&
        !saveT &&
        !save &&
        !dropped
      ) {
        const e = b.evade;
        e.recheck = false;
        if (!b.engaged && distance(b.pos, e.goal) < 10 && !canSee(map, b.pos, e.watch, clouds)) {
          const risk = b.style.risk * (1 - b.habits.composure * 0.5);
          const repeat = e.kind === "disengage" && random() < risk;
          const mate = b.lead ?? b.partner;
          if (repeat || (mate?.p.alive && mate.engaged)) {
            e.goal = e.previous;
            e.kind = repeat ? "repeatPeek" : "supportPeek";
            e.until = at + 0.85;
            actions.push({ kind: e.kind, id: b.id, at, aim: e.watch });
            if (repeat) b.missedUntil = at + 0.8;
          } else if (b.ct && b.stage === e.kind && at < 90) {
            b.anchor = b.pos;
            b.watch = e.watch;
            actions.push({ kind: "offAngle", id: b.id, at, aim: e.watch });
          }
        }
      }
      // A local sound gives a rough position even on the anchor's own lane.
      // It may be a fake. The defender still has to expose the angle and see the planter.
      if (rules && b.ct && !plantedAt && !b.engaged && b.memory.size) {
        const cue = [...b.memory.values()].find(
          (f) =>
            f.cue === "plant" &&
            f.listener === b.id &&
            at - f.at >= step &&
            at - f.at <= 2.75 &&
            f.band === "level" &&
            f.at !== b.denyPlant?.heard,
        );
        if (cue) {
          const goal = nearestLane(map, cue.pos);
          if (route(map, b.pos, goal).length < b.speed * 3.4) {
            b.denyPlant = { goal, heard: cue.at, until: cue.at + 3 };
            actions.push({ kind: "denyPlant", id: b.id, at, aim: goal });
          }
        }
      }
      if (
        rules &&
        plantedAt &&
        !b.ct &&
        at >= plantedAt + 25 &&
        Number.isInteger(at - plantedAt) &&
        at < b.exitAt
      )
        b.exitAt = exitTime(map, b, site, plantedAt + 40);
      if (fine && macro && b.ct && !plantedAt && !b.engaged && b.memory.size)
        anchorOrder(map, b, at, cts, actions);
      if (escaping) {
        maneuver(map, b, at, "escapeFire-" + b.escapeFire.at, b.escapeFire.goal, 1, false);
      } else if (
        retrieval &&
        b.loot?.gun.id === "AWP" &&
        !b.loot.taken &&
        at < b.lootUntil &&
        !b.engaged &&
        !(at < b.evade?.until)
      ) {
        maneuver(map, b, at, "recoverAWP-" + b.loot.from, b.loot.pos, 0.94, false);
      } else if (
        retrieval &&
        at < b.guardUntil &&
        !b.guardLoot.taken &&
        !b.engaged &&
        !(at < b.evade?.until)
      ) {
        hold(b);
        face(b, b.guardLoot.pos, at);
        continue;
      } else if (rules && plantedAt && (b.ct ? save : at >= b.exitAt)) {
        maneuver(map, b, at, "save", b.start, 0.94, false);
      } else if (!plantedAt && at < b.denyPlant?.until && !b.engaged) {
        maneuver(map, b, at, "denyPlant-" + b.denyPlant.heard, b.denyPlant.goal, 0.93, false);
      } else if (b.kitGoal && !save && !defusing) {
        maneuver(map, b, at, "kit-" + b.kitGoal.kitId, b.kitGoal.pos, 0.9, false);
      } else if (stash?.guard === b) {
        hold(b);
        face(b, b.watch, at);
        continue;
      } else if (rules && dropped && b === carrier && !saveT) {
        maneuver(map, b, at, "recover", dropped, 0.9, false);
      } else if (
        coordinated &&
        !coordinated.closed &&
        b === coordinated.support &&
        !dropped &&
        !plantedAt &&
        !coordinated.land &&
        at >= executeAt - 8 &&
        !(at < b.evade?.until)
      ) {
        maneuver(map, b, at, "lineUpFlash", coordinated.lineup, 0.85, false);
      } else if (!plantedAt && !dropped && !saveT && b.sync && b !== carrier && !(at < b.evade?.until)) {
        if (at < b.sync.go) maneuver(map, b, at, "stagePair", b.sync.gate, 0.89, false);
        else maneuver(map, b, at, "swingPair", b.support, 0.97, false);
      } else if (at < b.evade?.until) {
        maneuver(map, b, at, b.evade.kind, b.evade.goal, 0.92, false);
      } else if (b.stepOut === at && at < b.strafe?.until) {
        b.stage = "";
        maneuver(map, b, at, "strafe", b.strafe.goal, 0.96, false);
      } else if (at < b.makeRoom?.until) {
        maneuver(map, b, at, "clearLanding", b.makeRoom.goal, 0.86, false);
      } else if (move && !b.urgent && !dropped && !save && !saveT && !(at < b.blindUntil)) {
        maneuver(map, b, at, move, b[move].goal, 0.94, false);
      } else if (
        !plantedAt &&
        !dropped &&
        b !== carrier &&
        at >= b.fakeMove?.begin &&
        at < b.fakeMove.until
      ) {
        if (!b.fakeMove.started) {
          b.fakeMove.started = true;
          actions.push({ kind: "showFake", at, id: b.id, lane: b.lane, aim: b.fakeMove.goal });
        }
        maneuver(map, b, at, "showFake", b.fakeMove.goal, 0.96, true);
      } else if (!b.urgent && at < b.bluff?.until && !save && !saveT && !dropped && !defusing) {
        const away = at < b.bluff.turn;
        maneuver(
          map,
          b,
          at,
          away ? "feint" : "sneak",
          away ? b.bluff.goal : b.bluff.from,
          away ? 0.93 : 0.46,
          false,
        );
      } else if (
        !b.urgent &&
        at < b.challenge?.until &&
        at < Math.min(b.release, b.peek) &&
        !plantedAt &&
        !dropped &&
        !b.rotation &&
        !saveT
      ) {
        maneuver(
          map,
          b,
          at,
          b.challenge.kind,
          b.challenge.goal,
          b.challenge.kind === "takeSpace" ? 0.75 : 0.9,
          false,
        );
      } else if (
        b.splitPoint &&
        !redirected &&
        at >= b.release &&
        at < b.release + 1 &&
        !plantedAt &&
        !dropped &&
        !b.urgent &&
        !saveT &&
        b !== carrier
      ) {
        maneuver(map, b, at, "split", b.splitPoint, 0.91, false);
      } else if (
        !b.urgent &&
        at < b.shoulder?.end &&
        at < b.peek &&
        at < b.release &&
        !plantedAt &&
        !dropped
      ) {
        const away = at < b.shoulder.turn;
        maneuver(map, b, at, away ? "jiggle" : "tuck", away ? b.shoulder.pos : b.shoulder.from, 0.92, false);
      } else if (hunting && !defusing) {
        const track = [...b.memory.values()]
          .filter((f) => f.kind === "visual")
          .sort((x, y) => y.at - x.at)[0];
        maneuver(map, b, at, "hunt", track?.pos ?? point(mapLayout(map).CT), 0.81, true);
      } else if (canSeek && !b.urgent && b.loot && !b.loot.taken && at < b.lootUntil) {
        maneuver(map, b, at, "pickup-" + b.loot.from, b.loot.pos, 0.88, false);
      } else if (
        (save && b.ct) ||
        (saveT && !b.ct) ||
        (plantedAt && at >= (b.exitAt ?? plantedAt + 32) && !b.ct)
      ) {
        maneuver(map, b, at, "save", b.start, 0.94, false);
      } else if (dropped && b === carrier) {
        maneuver(map, b, at, "recover", dropped, 0.9, false);
      } else if (plantedAt) {
        if (
          !b.ct &&
          (pro
            ? at >= b.deny?.from && at < b.deny?.until
            : defusing && at >= defusing.end - defusing.duration + 0.5 && near(b.pos, site, 103))
        )
          maneuver(map, b, at, "deny", site, 0.83, false);
        else if (b.ct && defusing) maneuver(map, b, at, "cover", b.hold, 0.6, true);
        else if (b.ct) maneuver(map, b, at, "retake", site, 0.85, false);
        else {
          // Keep the crossfire on C4 instead of abandoning a good angle.
          const guarding =
            b.p.role !== "Entry Fragger" &&
            near(b.pos, site, 72) &&
            distance(b.pos, site) > 21 &&
            canSee(map, b.pos, site, clouds);
          if (guarding) {
            hold(b);
            face(b, site, at);
            continue;
          }
          maneuver(map, b, at, "post", !redirected && b.post ? b.post : b.hold, 0.69, true);
        }
      } else if (!plantedAt && at < b.anchorCall?.until) {
        maneuver(map, b, at, "secure-" + b.anchorCall.at, b.anchorCall.goal, 0.88, false);
      } else if (b.ct) {
        // No access to the attack's target, release timer or C4 location here.
        const misread =
          at < b.falseCall?.until &&
          !Array.from(b.memory.values()).some((f) => f.bomb || f.kind === "visual");
        const rotate =
          orderedLane(b, at) ??
          (misread ? b.falseCall.lane : b.memory.size || b.rotation ? rotateTo(b, at) : null);
        // A lone defender avoids a frontal rush into several confirmed opponents.
        let danger = 0;
        if (!rotate && advantage < 0 && b.memory.size >= 2) {
          for (const f of b.memory.values())
            if (f.kind === "visual" && at - f.at < 3 && f.lane === b.lane) danger++;
        }
        if (
          !rotate &&
          advantage < 0 &&
          danger >= 2 &&
          b.traits.discipline > 0.62 &&
          !b.retired &&
          b.stage === "deploy"
        ) {
          b.retired = true;
          b.anchor = walk(route(map, b.pos, b.start), 26);
          b.stage = "";
        }
        if (rotate) {
          const stage = "rotate-" + rotate;
          if (b.stage !== stage) b.rotationGoal = rotationPoint(map, b, rotate);
          maneuver(map, b, at, stage, b.rotationGoal, b.rotateSpeed ?? 0.88, true);
        } else if (at >= b.peek && at < opening + 3 && !lastDeath && advantage < 2) {
          maneuver(map, b, at, "peek", b.probe, 0.74, false);
        } else
          maneuver(
            map,
            b,
            at,
            "deploy",
            b.anchor,
            b.paceIn ?? 0.96,
            !b.scoped && !b.assigned && advantage < 2 && b.traits.profile !== "Sentinel",
          );
      } else if (at >= b.release || at >= 108) {
        const late = at >= executeAt + 10;
        const goal = b === carrier ? site : b.breach ? b.support : late ? b.support : b.hold;
        maneuver(
          map,
          b,
          at,
          goal === site ? "site" : late ? "support" : "hold",
          goal,
          b.quiet && at < executeAt + 2 ? 0.5 : 0.89,
          goal !== site,
        );
      } else if (at >= b.peek && at < (b.probeUntil ?? opening + 3) && !lastDeath) {
        maneuver(map, b, at, "peek", b.probe, 0.82, false);
      } else {
        maneuver(
          map,
          b,
          at,
          "deploy",
          b.anchor,
          b.paceIn ?? 0.96,
          !b.scoped && !b.assigned && (map !== "Nuke" || at >= opening - 6),
        );
      }
      const before = b.pos;
      advance(map, b, at, fire, b.ct ? ts : cts, clouds, b.ct ? cts : ts, dt);
      if (modern) trackVelocity(b, before, at, dt);
      if (awareness && before !== b.pos) b.pendingCue = movementNoise(map, b, before, at);
      let known;
      if (awareness) known = attention(b, at);
      else for (const report of b.memory.values()) if (!known || report.at > known.at) known = report;
      if (macro && pro && counterFlash(map, b, airborne, clouds, at, actions)) continue;
      if (!plantedAt && at < b.denyPlant?.until) {
        face(b, b.denyPlant.goal, at);
        continue;
      }
      if (at < b.shoulder?.end) face(b, b.shoulder.aim ?? b.watch, at);
      else if (at < b.evade?.until) face(b, b.evade.watch, at);
      else if (known && at - known.at < 2.5) face(b, anticipate(map, b, known, at), at);
      else if (b.beliefs?.length && at - b.beliefs[0].at < 1.25 && b.beliefs[0].value > 0.18 && !b.urgent)
        face(b, b.beliefs[0].pos, at);
      else if (at < b.checkRear?.until) face(b, b.checkRear.pos, at);
      else if (b.breach && b.stage === "hold" && b.path && b.offset < b.path.length)
        face(b, walk(b.path, b.offset + 36), at);
      else if (macro && awareness && checkAngles(map, b, at, clouds, actions)) continue;
      else if (!awareness && b.leg && at >= (b.checkAt ?? 0) && b.p.gameSense > 55) {
        b.checkAt = at + 1.25;
        const ahead = walk(b.path, Math.min(b.path.length, b.offset + 28));
        const yaw = Math.atan2(ahead.y - b.pos.y, ahead.x - b.pos.x) + (b.leftCheck ? 0.65 : -0.65);
        b.leftCheck = !b.leftCheck;
        const corner = nearestLane(map, {
          ...b.pos,
          x: b.pos.x + Math.cos(yaw) * 0.04,
          y: b.pos.y + Math.sin(yaw) * 0.04,
        });
        face(b, clearLine(map, b.pos, corner) ? corner : ahead, at);
      } else if (distance(before, b.pos) > 0.1) {
        const next = walk(b.path, Math.min(b.path.length, b.offset + 7));
        face(b, next, at);
      } else face(b, plantedAt ? site : b.watch, at);
    }
  }
  throw new Error("Round exceeded its bomb deadline");
}
