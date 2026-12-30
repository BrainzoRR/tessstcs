import { elevation } from "./terrain.js";
import { clearLine, distance, mapLayout, nearestLane } from "./navigation.js";
import { random } from "./simulationRandom.js";

// Local throws only. Match recorded throws separately, including their bounces.
// XY is measured in radar units, Z in world units. Test a swept segment each step.
export function lob(map, actor, goal, type, duration) {
  const origin = actor.pos,
    range = distance(origin, goal),
    speed = mapLayout(map).speed;
  const error = (1 - actor.p.utility / 100) * 0.22 + 0.008;
  const yaw = Math.atan2(goal.y - origin.y, goal.x - origin.x) + (random() - 0.5) * error;
  const fire = type === "molotov" || type === "incendiary";
  const time = Math.min(duration, Math.max(0.65, range / (speed * 2.7)));
  const strength = Math.min(1, (range / (speed * 3.1 * time)) * (1 + (random() - 0.5) * error));
  let vx = (Math.cos(yaw) * speed * 3.1 * strength) / 500,
    vy = (Math.sin(yaw) * speed * 3.1 * strength) / 500;
  const gravity = 320,
    steps = Math.ceil(duration * 30),
    dt = duration / steps;
  let p = origin,
    z = elevation(map, p) + 62,
    vz = (elevation(map, goal) + 8 - z) / time + (gravity * time) / 2;
  let bounces = 0,
    flight = duration;
  const arc = [];
  for (let i = 1; i <= steps; i++) {
    const floor = elevation(map, p);
    const next = { ...p, x: p.x + vx * dt, y: p.y + vy * dt };
    const nz = z + vz * dt - (gravity * dt * dt) / 2;
    vz -= gravity * dt;
    const fits = (q) => clearLine(map, p, q, Math.max(6, z - floor), Math.max(6, nz - elevation(map, q)));
    if (fits(next)) p = next;
    else {
      const horizontal = fits({ ...p, x: next.x }),
        vertical = fits({ ...p, y: next.y });
      vx *= horizontal && !vertical ? 0.68 : -0.46;
      vy *= vertical && !horizontal ? 0.68 : -0.46;
      bounces++;
    }
    z = nz;
    const ground = elevation(map, p) + 6;
    if (z <= ground) {
      z = ground;
      if (fire) {
        flight = i * dt;
        break;
      }
      if (vz < -32) bounces++;
      vz = Math.abs(vz) * 0.34;
      vx *= 0.52;
      vy *= 0.52;
      if (Math.hypot(vx, vy) < 0.002) vx = vy = 0;
    }
    if (i < steps) arc.push([Math.round(p.x * 5000), Math.round(p.y * 5000), Math.round(z)]);
  }
  const pos = nearestLane(map, p);
  if (distance(pos, p) > 4 || distance(pos, goal) > 32) return;
  // Sample at equal time intervals for the observer and turn-away checks.
  return {
    pos,
    flight,
    bounces,
    strength: +strength.toFixed(2),
    arc: Array.from({ length: 9 }, (_, i) => arc[Math.floor((arc.length * (i + 1)) / 10)]).filter(Boolean),
  };
}
