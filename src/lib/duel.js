// Each player contributes on the same log-odds scale. Swapping the two
// complete profiles (including initiative and flash) complements the odds.
export function duelStrength(player, weapon, context) {
  const { phase, range, alive, flash, form, tactics, initiative } = context;
  const { armor, helmet } = player.roundLoadout;
  const entry = phase === "early" || phase === "site";
  const lastAlive = alive === 1;
  const long = range === "long";
  const close = range === "close";
  // Combine correlated advantages in quadrature: a strong all-rounder
  // should not receive the full independent bonus three times per peek.
  const skills = [
    (player.aim - 75) * (long ? .014 : .011),
    (player.gameSense - 75) * (phase === "lurk" || phase === "retake" ? .012 : .009),
    entry ? (player.entry - 75) * (phase === "early" ? .009 : .005) : 0,
    lastAlive ? (player.clutch - 75) * .013 : 0,
  ];
  let score = Math.hypot(...skills.map(x => Math.max(0,x))) - Math.hypot(...skills.map(x => Math.min(0,x))) + Math.log(weapon.quality) * 2.2 + Math.log(form) * 2
    + Math.log((player.hp + 65) / 165) * 0.85
    + (armor ? 0.21 : 0) + (helmet ? 0.065 : 0) + tactics;
  if (flash) score += 0.14 + flash.utility * 0.0038;
  if (initiative) score += 0.075;
  if (weapon.type === "awp") {
    score += long ? 0.46 : close ? -0.63 : -0.08;
    if (player.role === "AWPer") score += 0.12;
  }
  if (weapon.type === "smg") score += close ? 0.28 : long ? -0.34 : 0;
  if (weapon.type === "pistol" && long) score -= 0.15;
  return score;
}

export function duelOdds(first, second) {
  return 0.04 + 0.92 / (1 + Math.exp(second - first));
}
