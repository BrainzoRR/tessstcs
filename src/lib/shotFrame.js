import { projectRay, tracerEnd } from "./marksmanship.js";
import { positionAt, step } from "./movement.js";
import { replayPortals } from "./portals.js";
import { distance } from "./navigation.js";

// Pin both endpoints and door state to the simulation tick. The last shot
// remains visible even after the victim disappears from the live roster.
export function shotFrame(map, changes, tracks, shot) {
  const tick = Math.ceil(shot.at / step) * step;
  const shooter = tracks.get(shot.id),
    target = tracks.get(shot.target);
  if (!shooter || !target) return null;
  const from = positionAt(shooter, tick),
    to = positionAt(target, tick);
  if (from.level !== to.level) return null;
  const tip = replayPortals(map, changes, tick, () => tracerEnd(map, from, to, shot));
  const { point } = projectRay(map, from, to, shot.ray?.x ?? 0, shot.ray?.z ?? 64);
  return { from, tip, clipped: !shot.damage && distance(tip, point) > 0.1 };
}
