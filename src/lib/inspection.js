import { geometry11, withGeometry11, geometry12, withGeometry12 } from "./geometry.js";
import { elevation } from "./terrain.js";
import { distance, mapLayout } from "./navigation.js";
import { step } from "./movement.js";
import { replayPortals } from "./portals.js";
import { exposedParts } from "./marksmanship.js";

export function inspectKill(round, kill) {
  if (round.geometry12 && !geometry12) return withGeometry12(() => inspectKill(round, kill));
  if (round.geometry11 && !geometry11) return withGeometry11(() => inspectKill(round, kill));
  const a = kill.killerPositionSeed,
    b = kill.victimPositionSeed;
  const map = round.mapName;
  const source = round.actions?.findLast(
    (s) =>
      s.id === kill.killerId &&
      (s.target === kill.victimId ||
        (kill.collateral && (!round.rules17 || s.impacts?.some((i) => i.id === kill.victimId)))) &&
      s.kind === (kill.throughSmoke ? "prefire" : "shot") &&
      (s.damage > 0 || s.impacts?.some((i) => i.id === kill.victimId && i.damage)) &&
      (s.tick ?? Math.ceil(s.at / step) * step) === kill.elapsed,
  );
  const impact = source?.impacts?.find((i) => i.id === kill.victimId);
  const shot = impact
    ? {
        ...source,
        ...impact,
        id: source.id,
        target: kill.victimId,
        throughCover: !!impact.barrier,
        barrier: impact.barrier,
      }
    : source;
  const floor = elevation(map, b) - Math.min(0, b.lift ?? 0);
  const eye = elevation(map, a) + 64;
  const units = 250 / mapLayout(map).speed;
  const ray = shot?.ray;
  const visible =
    kill.grenadeKill || kill.throughSmoke
      ? null
      : replayPortals(map, round.actions, kill.elapsed, () => exposedParts(map, a, b).length);
  const aim = impact
    ? b
    : kill.collateral
      ? round.timeline.find(
          (e) =>
            e.kind === "kill" && e.elapsed === kill.elapsed && e.killerId === kill.killerId && !e.collateral,
        )?.victimPositionSeed
      : (shot?.to ?? b);
  if (!ray || !aim) return { shot, visible, eye, floor };
  // Re-project the actual shot on the victim plane (including a blind
  // shot aimed at a report or the second victim of the same AWP shot).
  const depth = distance(a, aim);
  if (!depth) return { shot, visible, eye, floor };
  const k = kill.collateral ? distance(a, b) / depth : 1;
  const offset =
    (500 * 500 * units * ((b.y - aim.y) * (aim.x - a.x) - (b.x - aim.x) * (aim.y - a.y))) / depth;
  const z = eye + (elevation(map, aim) - Math.min(0, aim.lift ?? 0) + ray.z - eye) * k;
  const x = ray.x * k - offset;
  return { shot, visible, eye, floor, z, x, range: Math.hypot(distance(a, b) * units, x, z - eye) };
}

export function readDemo(text, map) {
  const data = JSON.parse(text);
  if (data?.map !== map || !Array.isArray(data.rounds) || data.rounds.length < 1 || data.rounds.length > 200)
    throw Error("map");
  return data.rounds.map((r) => {
    if (
      !Array.isArray(r?.paths) ||
      r.paths.length !== 10 ||
      !(r.plant == null || (Number.isFinite(r.plant) && r.plant >= 0 && r.plant <= 156))
    )
      throw Error("round");
    const samples = r.paths[0]?.length;
    if (!Number.isInteger(samples) || samples < 1 || samples > 32) throw Error("samples");
    for (const path of r.paths) {
      if (!Array.isArray(path) || path.length !== samples || !path[0]) throw Error("path");
      for (const p of path) {
        if (p === null) continue;
        if (
          !Array.isArray(p) ||
          p.length !== 4 ||
          !p.every(Number.isFinite) ||
          p[0] !== path[0][0] ||
          p[1] < 0 ||
          p[1] > 500 ||
          p[2] < 0 ||
          p[2] > 500 ||
          Math.abs(p[3]) > 8192
        )
          throw Error("point");
      }
    }
    for (const side of [2, 3])
      if (r.paths.filter((path) => path[0][0] === side).length !== 5) throw Error("side");
    return { paths: r.paths, plant: r.plant };
  });
}
export function demoPoints(paths, sample, map) {
  return paths
    .map((p) => p[sample])
    .filter(Boolean)
    .map(([team, x, y, z]) => ({
      side: team === 2 ? "T" : "CT",
      x: x / 500,
      y: y / 500,
      level: map === "Nuke" && z < -495 ? "lower" : "upper",
    }));
}
