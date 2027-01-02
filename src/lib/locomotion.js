// Nominal running speeds in world units/s. The observer uses map-specific
// scales and records the actual distance travelled during each quarter second.
const speeds = {
  AWP: 200,
  AK47: 215,
  M4: 225,
  SG553: 210,
  AUG: 220,
  FAMAS: 220,
  GALIL: 215,
  MP9: 240,
  MAC10: 240,
  MP5: 235,
  UMP45: 230,
  BIZON: 240,
  DEAGLE: 230,
};
export function speedLimit(b) {
  if (b.knife) return b.speed;
  if (b.fine && b.scoped && b.gun.id === "AWP") return b.speed*.4;
  if (b.scoped && b.gun.id === "AWP" && b.stage === "peek") return b.speed * 0.4;
  return (b.speed * (speeds[b.gun.id] ?? 240)) / 250;
}

export function equip(b, at, actions, contact = false) {
  if (!b.knife) return;
  if (!contact && at < b.drawAt && !b.memory.size && !b.engaged) return;
  b.knife = false;
  const g = b.gun;
  g.next = Math.max(g.next, at + (g.capacity <= 20 && g.id !== "AWP" ? 0.45 : 0.72));
  actions.push({ at, id: b.id, kind: "draw", weapon: g.id, rounds: g.rounds, end: g.next });
}

// Integrate acceleration over a tick, including the fraction at cruising
// speed. Record the mean speed for interpolation, retain the exit velocity.
export function stride(b, at, desired, dt) {
  const motor = b.motor,
    limit = speedLimit(b);
  const cap = Math.min(limit, desired);
  const prev = motor.at === at ? motor.speed : 0;
  const a = b.speed * (prev > cap ? 7 : 4.2 + b.traits.movement);
  const change = Math.min(Math.abs(cap - prev), a * dt);
  const end = prev + Math.sign(cap - prev) * change;
  const mean = end + ((prev - end) * change) / (2 * a * dt);
  motor.at = at + dt;
  motor.speed = end;
  return Math.min(b.speed, mean);
}

export function trackVelocity(b, before, at, dt) {
  const m = b.motor;
  if (before === b.pos) {
    m.speed = 0;
    m.vx = m.vy = 0;
  } else {
    m.vx = ((b.pos.x - before.x) * 500) / dt;
    m.vy = ((b.pos.y - before.y) * 500) / dt;
    m.speed = Math.min(m.speed, Math.hypot(m.vx, m.vy));
  }
  m.at = at + dt;
}
export function momentum(b, at) {
  return b.motor?.at === at ? b.motor.speed / b.speed : 0;
}
