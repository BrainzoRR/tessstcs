// Decisions are based on cash and equipment brought into freeze time.
const cap = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const primary = (p) => ["rifle", "awp", "smg"].includes(p.inventory.weaponType);
const kitCost = (team) => team.side === "CT" ? 4300 : 3900;

export function planBuy(team, enemy, round, overtime, score = {}) {
  if (!overtime && (round === 1 || round === 13)) return "pistol";
  const ready = (state) => state.players.filter((p) =>
    p.money >= kitCost(state) || (primary(p) && (p.inventory.armor || p.money >= 650))).length;
  const available = ready(team);
  const opposing = ready(enemy);
  if (available >= 4) return opposing <= 1 ? "antiEco" : "full";
  const finalRound = overtime ? (round - 24) % 3 === 0 : round === 12 || round === 24;
  const facingPoint = score.enemy >= 12 && (score.enemy - 12) % 3 === 0 && score.own < score.enemy;
  const bank = team.players.reduce((sum, p) => sum + p.money, 0) / team.players.length;
  if (finalRound || facingPoint || available >= 3 || (bank >= 2450 && opposing < 3)) return "force";
  return "eco";
}

export function reserveDrops(team, mode, catalog) {
  const drops = [];
  const players = team.players;
  const standard = team.side === "CT" ? "M4" : "AK47";
  const reserve = (p) => primary(p) ? (p.inventory.armor ? 400 : 1200) : kitCost(team);
  const priority = (p) => p.aim + (p.role === "AWPer" ? 12 : 0);
  const needs = players.filter((p) => !primary(p) && p.money < catalog[standard].cost + 650)
    .sort((a, b) => priority(b) - priority(a));
  for (const receiver of needs) {
    const donor = players.filter((p) => p !== receiver && !drops.some((d) => d.to === p.id))
      .sort((a, b) => (b.money - reserve(b)) - (a.money - reserve(a)))[0];
    if (!donor) continue;
    const budget = donor.money - reserve(donor);
    const weapon = receiver.role === "AWPer" && budget >= catalog.AWP.cost ? "AWP" : standard;
    const cost = catalog[weapon].cost;
    if (budget < cost) continue;
    donor.money -= cost;
    receiver.inventory.weaponId = weapon;
    receiver.inventory.weaponType = catalog[weapon].type;
    drops.push({ from: donor.id, to: receiver.id, weapon, cost });
    if (mode === "eco") break;
  }
  return drops;
}

export function heroBuyer(team, mode, catalog) {
  if (mode !== "eco") return null;
  const saved = team.players.find(primary);
  if (saved) return saved.id;
  const cost = catalog[team.side === "T" ? "AK47" : "M4"].cost;
  return team.players.filter((p) => p.money >= cost + 650)
    .sort((a, b) => b.aim - a.aim)[0]?.id ?? null;
}

// Only surviving players can take a weapon. One body supplies at most one
// primary, and only a secured area or a close-range encounter is eligible.
export function recoverWeapons(states, timeline, winner, catalog, refresh) {
  const bodies = timeline.filter((e) => e.kind === "kill").map((event) => {
    const victim = states[event.victimTeamKey].players.find((p) => p.id === event.victimId);
    return { event, weapon: catalog[victim.roundLoadout.weaponId] };
  }).filter(({ weapon }) => weapon.type !== "pistol").sort((a,b) => b.weapon.tier - a.weapon.tier);
  const pickups = [];
  for (const { event, weapon } of bodies) {
    const candidates = Object.entries(states).flatMap(([key, team]) => team.players.filter((p) => {
      if (!p.alive || pickups.some((item) => item.player === p.id)) return false;
      const current = catalog[p.roundLoadout.weaponId];
      if (current.tier >= weapon.tier && !(weapon.id === "AK47" && current.id === "M4")) return false;
      const last = timeline.findLast((e) => e.killerId === p.id);
      if (last?.id === event.id && event.range === "close") return true;
      return key === winner && last?.site === event.site && last.killerZone === event.zone;
    }));
    const receiver = candidates.sort((a,b) => Number(b.role === "AWPer") - Number(a.role === "AWPer"))[0];
    if (!receiver) continue;
    pickups.push({ player: receiver.id, from: event.victimId, weapon: weapon.id });
    receiver.roundLoadout = refresh({ ...receiver.roundLoadout, weaponId: weapon.id });
  }
  return pickups;
}

export function forecastBuy(team) {
  const cost = kitCost(team);
  return team.players.reduce((sum, p) => sum + Math.max(0, cost -
    (primary(p) ? (team.side === "CT" ? 3100 : 2700) : 0) -
    (p.inventory.armor ? 650 : 0) - (p.inventory.helmet ? 350 : 0)), 0);
}

export function prepareMind(team, timeout, pressure) {
  const coaching = cap(team.team.coach.motivationRating / 100, 0, 1);
  for (const player of team.players) {
    const confidence = player.confidence ?? 0;
    // Composure comes from the existing ratings, so old rosters work as is.
    const composure = (player.clutch + player.consistency) / 200;
    player.confidence = timeout && confidence < 0 ? confidence * (0.65 - coaching * 0.45) : confidence;
    player.mentalEdge = cap(player.confidence * 0.10 + pressure * (composure - 0.75) * 0.32
      + (timeout ? coaching * 0.045 : 0), -0.13, 0.13);
  }
}

export function settleMind(team, flags, won, upset, clutch) {
  for (const p of team.players) {
    const performance = flags[p.id];
    const swing = (won ? 1 : -1) * (upset ? 0.32 : 0.07);
    const clutchBoost = won && clutch?.playerId === p.id ? Math.min(0.52, 0.15 * clutch.size) : 0;
    const impact = 0.10 * Math.min(3, performance.kills) - (performance.died ? 0.11 : 0);
    p.confidence = cap((p.confidence ?? 0) * 0.57 + swing + clutchBoost + impact, -1, 1);
    p.missedPicks = p.role === "AWPer" && performance.died && !performance.gotKill
      ? Math.min(3, (p.missedPicks ?? 0) + 1) : 0;
    delete p.mentalEdge;
  }
}
