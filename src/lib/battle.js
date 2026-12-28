import { advance, canSee, formation, hold, isFire, maneuver, sightline, step } from "./movement.js";
import { distance, mapLayout, nearestLane, point, route, walk } from "./navigation.js";
import { random } from "./simulationRandom.js";

// Grenades are drawn from actual buys. Fire blocks an approach. A smoke
// crossing the shot segment removes the contact, even during a burst.
function utilityPlan(map, site, target, executeAt, opening) {
  const layout = mapLayout(map);
  const approach = nearestLane(map, point(layout[target][0]));
  const entry = route(map, approach, site);
  const exit = route(map, site, point(layout.CT));
  const defensive = walk(entry, Math.max(0, entry.length - 67));
  const cover = walk(exit, Math.min(48, exit.length));
  return [
    [Math.max(9, opening - 6), true, "smoke", point(layout.Mid[0]), "Mid"],
    [executeAt - 6, true, "incendiary", defensive, target],
    [executeAt - 3, false, "smoke", cover, target],
    [executeAt - 1, false, "molotov", walk(entry, Math.max(0, entry.length - 32)), target],
    // Smoke a second rotation lane on a coordinated execute.
    ...(random() < (map === "Overpass" ? 0.72 : 0.32)
      ? [[executeAt + 4, false, "smoke", walk(entry, Math.max(0, entry.length - 30)), target]]
      : []),
    [executeAt + 6, true, "smoke", defensive, target],
    [executeAt + 12, false, "molotov", cover, target],
  ].sort((a, b) => a[0] - b[0]);
}

export function playBattle({ map, teams, lanes, target, probe, timing, emit, duel, consume, damage }) {
  const opening = timing.opening;
  const executeAt = Math.min(98, Math.max(23, opening + 4, timing.objective - (map === "Overpass" ? 22 : 16)));
  const { bots, site } = formation(map, teams, lanes, target, opening, executeAt, probe);
  const ts = bots.filter((b) => !b.ct),
    cts = bots.filter((b) => b.ct);
  const throws = utilityPlan(map, site, target, executeAt, opening);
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
  possession.push({ at: 0, id: carrier.id });
  let dropped = null;
  const key = (b) => b.team;
  const alive = (b) => b.p.alive;
  const near = (a, b, r) => a.level === b.level && distance(a, b) <= r;
  const pairings = ts.flatMap((t) => cts.map((ct) => ({ t, ct, burst: null })));
  const finish = (ct, reason, endedAt) => ({
    winnerKey: key(ct ? cts[0] : ts[0]),
    reason,
    endedAt,
    plantedAt,
    executeAt,
    orders: Object.fromEntries(bots.map((b) => [b.id, b.moves])),
    bursts,
    possession,
  });

  function throwAt([, ct, grenade, pos, lane], at) {
    const pool = (ct ? cts : ts).filter(
      (b) =>
        alive(b) &&
        b !== defusing?.bot &&
        !(b === carrier && plantStart) &&
        b.p.roundLoadout.utilityItems.includes(grenade) &&
        near(b.pos, pos, 225),
    );
    const actor = pool.sort(
      (a, b) => distance(a.pos, pos) - distance(b.pos, pos) + (b.p.utility - a.p.utility) * 0.7,
    )[0];
    if (!actor) return;
    const smoke = grenade === "smoke";
    if (!smoke && zones.some((e) => e.until > at && e.kind === "smoke" && near(e.pos, pos, e.radius))) return;
    if (!smoke && (ct ? cts : ts).some((b) => alive(b) && near(b.pos, pos, 17))) return;
    consume(actor.p, grenade);
    const duration = smoke ? 18 : ct ? 5.5 : 7;
    const area = {
      actorId: actor.id,
      grenade,
      site: lane,
      zone: lane,
      pos,
      origin: actor.pos,
      radius: smoke ? 19 : 16,
      duration,
      until: at + duration,
    };
    if (smoke)
      for (const e of zones) {
        if (isFire(e) && e.until > at && near(e.pos, pos, area.radius)) {
          e.until = at;
          e.duration = at - e.elapsed;
        }
      }
    zones.push(emit(at, smoke ? "smoke" : "utility", actor.p.nickname + " · " + grenade + " · " + lane, area));
  }

  for (let at = 0; at <= 155; at += step) {
    const attackers = ts.filter(alive),
      defenders = cts.filter(alive);
    if (plantedAt && at >= plantedAt + 40) {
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
    while (throws.length && throws[0][0] <= at) throwAt(throws.shift(), at);
    const clouds = zones.filter((e) => e.kind === "smoke" && e.until > at);
    const fire = zones.filter((e) => isFire(e) && e.until > at);
    for (const b of bots) b.engaged = false;
    const visible = [];
    for (const e of fire) {
      if ((at - e.elapsed) % 1 === 0)
        for (const b of bots) {
          if (alive(b) && near(b.pos, e.pos, e.radius)) damage(e, b.p, at);
        }
    }
    for (const pair of pairings) {
      const { t, ct } = pair;
      if (!alive(t) || !alive(ct)) continue;
      const gap = distance(t.pos, ct.pos);
      const range =
        at < opening - 2
          ? 48
          : t.p.roundLoadout.weaponType === "awp" || ct.p.roundLoadout.weaponType === "awp"
            ? 180
            : 119;
      if (gap > range || !canSee(map, t.pos, ct.pos, clouds)) {
        pair.burst = null;
        continue;
      }
      t.engaged = ct.engaged = true;
      visible.push({ pair, gap });
    }
    // Prioritize a current exchange, then the closest new threat. Multiple
    // independent duels can run simultaneously. A third player holds to trade.
    visible.sort((a, b) => Number(!!b.pair.burst) - Number(!!a.pair.burst) || a.gap - b.gap);
    const busy = new Set();
    for (const { pair, gap } of visible) {
      const { t, ct } = pair;
      if (busy.has(t) || busy.has(ct) || !alive(t) || !alive(ct)) continue;
      busy.add(t);
      busy.add(ct);
      if (!pair.burst) {
        const duration = gap < 42 ? 0.5 : gap < 80 ? 0.75 : 1;
        pair.burst = { from: at, until: at, t: t.id, ct: ct.id, a: t.pos, b: ct.pos };
        pair.resolveAt = Math.max(at + duration, t.ready, ct.ready);
        bursts.push(pair.burst);
      }
      pair.burst.until = at;
      if (at < pair.resolveAt) continue;
      const label = sightline(map, t.pos, ct.pos, at, Boolean(plantedAt), target);
      if (!label) continue;
      const held =
        lastDeath &&
        at - lastDeath.elapsed <= 5 &&
        [t, ct].some((b) => b.id === lastDeath.killerId && distance(b.pos, lastDeath.killerPositionSeed) < 0.001);
      if (held && lastDeath.site === label.site && at <= lastDeath.angle.until) label.angle = lastDeath.angle;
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
      const nearby = (p) => {
        const bot = bots.find((b) => b.p === p);
        const enemy = bot.ct ? t : ct;
        return near(bot.pos, enemy.pos, 115) && canSee(map, bot.pos, enemy.pos, clouds);
      };
      lastDeath = duel({ t, ct, at, phase, range, nearby, ...label, lastDeath });
      const survivor = alive(t) ? t : ct;
      survivor.ready = at + 0.75;
      survivor.freeze = at + 1.25;
      for (const other of visible) {
        const burst = other.pair.burst;
        if (burst && (!alive(other.pair.t) || !alive(other.pair.ct))) burst.until = at;
      }
      if (!cts.some(alive)) return finish(false, "elimination", at);
      if (!ts.some(alive) && !plantedAt) return finish(true, "elimination", at);
    }

    if (!plantedAt && !alive(carrier)) {
      dropped ??= carrier.pos;
      plantStart = null;
      carrier = ts.filter(alive).sort((a, b) => distance(a.pos, dropped) - distance(b.pos, dropped))[0];
      possession.push({ at, pos: dropped });
    }
    if (dropped && near(carrier.pos, dropped, 10)) {
      possession.push({ at, id: carrier.id });
      dropped = null;
    }
    if (!saveT && !plantedAt && !dropped && !carrier.engaged && near(carrier.pos, site, 0.01) && at >= executeAt) {
      plantStart ??= at;
      if (at - plantStart >= 3) {
        plantedAt = at;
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

    if (at === 93 && !plantStart && !plantedAt && attackers.length + 2 <= defenders.length && random() < 0.45) {
      saveT = true;
      emit(at, "save", "T save their equipment", { teamKey: key(ts[0]) });
    }
    if (plantedAt && !save) {
      const aliveDef = defenders.filter(alive);
      const gap = attackers.filter(alive).length - aliveDef.length;
      if (
        (at === plantedAt + 2 &&
          !defusing &&
          gap >= 2 &&
          random() < (aliveDef.some((b) => b.p.roundLoadout.weaponType === "awp") ? 0.75 : 0.42)) ||
        (at === plantedAt + 35 && !defusing)
      ) {
        save = true;
        emit(at, "save", "CT save their equipment", { teamKey: key(cts[0]) });
      }
      if (defusing && (!alive(defusing.bot) || defusing.bot.engaged)) {
        defusing.event.defuseStarted = false;
        defusing.event.defuseAttempt = true;
        emit(at, "bomb", "Defuse interrupted", { defuseCancelled: true, actorId: defusing.bot.id });
        defusing = null;
      }
      if (!defusing && !save) {
        const bot = aliveDef.find(
          (b) =>
            !b.engaged && near(b.pos, site, 0.01) && at + (b.p.roundLoadout.defuseKit ? 5 : 10) < plantedAt + 40,
        );
        if (bot) {
          const duration = bot.p.roundLoadout.defuseKit ? 5 : 10;
          defusing = { bot, end: at + duration, duration };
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
        defusing.event = emit(at, "bomb", bot.p.nickname + " starts defuse", {
          actorId: bot.id,
          defuseStarted: true,
          defuseDuration: duration,
          plantedAt,
          detonationAt: plantedAt + 40,
        });
      }
    }
    for (const b of bots) {
      if (!alive(b)) continue;
      if (b.engaged || at < b.freeze || b === defusing?.bot || (plantStart && !plantedAt && b === carrier)) {
        hold(b);
        continue;
      }
      if ((save && b.ct) || (saveT && !b.ct) || (plantedAt && at >= plantedAt + 32 && !b.ct)) {
        maneuver(map, b, at, "save", b.start, 0.94, false);
      } else if (dropped && b === carrier) {
        maneuver(map, b, at, "recover", dropped, 0.9, false);
      } else if (plantedAt) {
        if (b.ct && defusing) maneuver(map, b, at, "cover", b.hold, 0.6, true);
        else if (b.ct) maneuver(map, b, at, "retake", site, 0.85, false);
        else maneuver(map, b, at, "post", b.hold, 0.69, true);
      } else if (at >= b.release || at >= 108) {
        const late = at >= executeAt + (b.ct ? 16 : 10);
        const goal = b === carrier ? site : late ? b.support : b.hold;
        maneuver(
          map,
          b,
          at,
          goal === site ? "site" : late ? "support" : "hold",
          goal,
          b.ct ? 0.78 : 0.89,
          goal !== site,
        );
      } else if (at >= b.peek && at < opening + 3 && !lastDeath) {
        maneuver(map, b, at, "peek", b.probe, 0.82, false);
      } else {
        maneuver(map, b, at, "deploy", b.anchor, 0.96, true);
      }
      advance(map, b, at, fire, b.ct ? ts : cts);
    }
  }
  throw new Error("Round exceeded its bomb deadline");
}
