// Use the roster key, not the side. CT and T swap at half time.
export function matchInsights(rounds, team, side = "all") {
  const people = new Map(),
    cells = new Map(),
    deaths = [],
    utility = [],
    trades = [];
  let count = 0,
    samples = 0,
    available = false;
  for (const r of rounds) {
    if (side !== "all" && r.sides[team] !== side) continue;
    count++;
    const control = r.control?.[team];
    if (control) {
      available = true;
      for (let i = 0; i < control.cells.length; i += 2) {
        const id = control.cells[i],
          n = control.cells[i + 1];
        cells.set(id, (cells.get(id) ?? 0) + n);
        samples += n;
      }
    }
    const roster = r.playerRoundStats[team];
    for (const p of roster) {
      if (!people.has(p.id))
        people.set(p.id, {
          id: p.id,
          name: p.nickname,
          gain: 0,
          damage: 0,
          flashes: 0,
          trades: 0,
          deaths: 0,
          throws: 0,
        });
      people.get(p.id).gain += control?.gained[p.id] ?? 0;
    }
    const recent = new Map(),
      flashes = new Map();
    for (const e of r.timeline) {
      const actor = people.get(e.actorId);
      if (e.kind === "kill") {
        const p = people.get(e.killerId);
        if (e.victimTeamKey === team) {
          deaths.push({ id: e.victimId, pos: e.victimPositionSeed });
          const victim = people.get(e.victimId);
          if (victim) victim.deaths++;
        } else if (p) {
          if (r.rules16 ? e.traded : e.elapsed - recent.get(e.victimId) <= 5) {
            p.trades++;
            trades.push({ id: p.id, pos: e.victimPositionSeed });
          }
          if (e.grenadeKill) {
            p.damage += e.damage;
            const blast = flashes.get(p.id + "/" + e.thrownAt);
            utility.push({ id: p.id, pos: blast ?? e.victimPositionSeed });
          }
        }
        recent.set(e.killerId, e.elapsed);
      }
      if (e.fatal && e.victimTeamKey === team) {
        deaths.push({ id: e.victimId, pos: e.victimPositionSeed });
        const victim = people.get(e.victimId);
        if (victim) victim.deaths++;
      }
      if (!actor) continue;
      if (e.origin && e.pos && e.grenade) {
        actor.throws++;
        flashes.set(e.actorId + "/" + e.thrownAt, e.pos);
      }
      if (e.kind === "flash" && !e.friendly) actor.flashes++;
      if (e.utilityHit) actor.damage += e.damage;
      if ((e.kind === "flash" && !e.friendly) || e.utilityHit) {
        const pos =
          flashes.get(e.actorId + "/" + e.thrownAt) ??
          r.timeline.findLast(
            (a) =>
              a.actorId === e.actorId &&
              a.pos &&
              a.grenade === e.utilityHit &&
              e.elapsed >= a.elapsed &&
              e.elapsed <= a.until,
          )?.pos;
        if (pos) utility.push({ id: actor.id, pos });
      }
    }
  }
  return { people: [...people.values()], count, cells, samples, available, deaths, utility, trades };
}
