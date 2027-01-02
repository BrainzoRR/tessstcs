import { canSee } from "./movement.js";
import { distance } from "./navigation.js";
export function spottedBy(map, view, rows, clouds, time, blind) {
  if (!view) return rows;
  if (view.startsWith("p/")) {
    const observer = rows.find(({ t }) => "p/" + t.id === view);
    if (!observer) return [];
    return rows.filter(
      (row) => row.t.team === observer.t.team || individualSight(map, observer, row.p, clouds, time, blind),
    );
  }
  const own = rows.filter(({ t }) => t.team === view && !blind?.has(t.id));
  return rows.filter(
    ({ t, p }) =>
      t.team === view ||
      own.some(({ t: observer, p: origin }) => {
        const yaw = observer.looks.findLast((a) => a.at <= time)?.yaw;
        const gap = distance(origin, p);
        return (
          gap <= 158 &&
          ((!observer.rules16 && gap <= 40) ||
            Math.cos(Math.atan2(p.y - origin.y, p.x - origin.x) - yaw) > 0.18) &&
          canSee(map, origin, p, clouds)
        );
      }),
  );
}

export function weaponFrame(round, id, elapsed) {
  const history = round?.actions ?? [];
  const last = history.findLast((a) => a.id === id && a.at <= elapsed && a.rounds != null);
  const flash = round?.timeline?.findLast(
    (a) => a.kind === "flash" && a.victimId === id && a.elapsed <= elapsed && a.blindUntil > elapsed,
  );
  const loot =
    round?.rules17 && history.findLast((a) => a.id === id && a.kind === "pickup" && a.at <= elapsed);
  const scope =
    round?.rules17 &&
    history.findLast(
      (a) =>
        a.id === id &&
        a.at <= elapsed &&
        ["scopeIn", "rescope", "unscope", "bolt", "pickup"].includes(a.kind),
    );
  const reload = last?.kind === "reload" && last.end > elapsed;
  const start = flash?.elapsed ?? last?.at,
    end = flash?.blindUntil ?? last?.end;
  return {
    ...(round?.rules17 && {
      picked: !!loot && elapsed - loot.at < 4 && loot.weapon === last?.weapon,
      zoom:
        (!last || last.weapon === "AWP") && ["scopeIn", "rescope"].includes(scope?.kind) ? scope.zoom : null,
    }),
    weapon: last?.weapon,
    rounds: last?.kind === "reload" && !reload ? last.loaded : last?.rounds,
    flash: !!flash,
    reload,
    progress: flash || reload ? Math.max(0, Math.min(1, (end - elapsed) / (end - start))) : 0,
  };
}

// Short, non-musical synthetic effects. Noise is generated in the audio
// context and never touches the seeded simulator.
export function effect(ctx, kind) {
  const settings = {
    shot: [0.11, 2100, 0.075],
    kill: [0.17, 1350, 0.095],
    blast: [0.72, 270, 0.24],
    smoke: [0.49, 4100, 0.036],
    fire: [0.38, 920, 0.068],
    flash: [0.2, 6200, 0.04],
    grenade: [0.28, 540, 0.13],
  }[kind];
  if (!settings) return false;
  const [duration, hz, volume] = settings;
  const n = Math.ceil(ctx.sampleRate * duration);
  const buffer = ctx.createBuffer(1, n, ctx.sampleRate);
  const wave = buffer.getChannelData(0);
  for (let i = 0; i < n; i++) wave[i] = (Math.random() * 2 - 1) * Math.exp((-5 * i) / n);
  const source = ctx.createBufferSource(),
    filter = ctx.createBiquadFilter(),
    gain = ctx.createGain();
  source.buffer = buffer;
  filter.type = "lowpass";
  filter.frequency.value = hz;
  gain.gain.value = volume;
  source.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  source.start();
  return true;
}

// Never count the current round, including while its replay is visible.
export function priorClutches(rounds, number, teamKey, player) {
  let wins = 0,
    attempts = 0;
  if (!player) return "";
  for (const r of rounds ?? []) {
    if (!(r.roundNumber < number)) continue;
    if (r.timeline?.some((e) => e.clutchAttempt && e.actorId === player.id)) {
      attempts++;
      if (r.clutch?.teamKey === teamKey && r.clutch.nickname === player.nickname) wins++;
    }
  }
  return attempts ? wins + "/" + attempts : "";
}

export function individualSight(map, observer, p, clouds, time, blind) {
  if (!observer || blind.has(observer.t.id) || distance(observer.p, p) > 158) return false;
  const { p: origin, t } = observer;
  const yaw = t.looks.findLast((a) => a.at <= time)?.yaw;
  return Math.cos(Math.atan2(p.y - origin.y, p.x - origin.x) - yaw) > 0.18 && canSee(map, origin, p, clouds);
}

// Rebuild from delivered messages so scrubbing backwards cannot reveal the future.
export function radarMemory(reports, time, visible, tracks) {
  const known = new Map();
  for (let i = reports.length - 1; i >= 0; i--) {
    const a = reports[i];
    if (a.at > time) continue;
    if (time - a.at > 7) break;
    const sound = a.kind === "heard",
      key = sound ? "noise/" + a.lane : a.target;
    if (known.has(key)) continue;
    const age = time - (a.seen ?? a.at);
    const hidden =
      !a.pos ||
      age >= (sound ? 3 : 7) ||
      (!sound && (visible.has(key) || tracks.some((t) => t.id === key && t.death <= time)));
    known.set(key, hidden ? null : { sound, age, pos: a.pos, band: a.band });
  }
  return [...known.values()].filter(Boolean);
}
