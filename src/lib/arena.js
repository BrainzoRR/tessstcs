import { individualSight } from "./broadcast.js";
import { activeSmoke } from "./lineups.js";
import { positionAt } from "./movement.js";
import { distance } from "./navigation.js";
let nextFlank = 0;
// The cue function never consumes the simulation's seeded random stream.
// Only use an outcome once the observer has already revealed it.
export function crowdCue(summary, index) {
  const events = summary.timeline,
    e = events[index];
  if (!e) return null;
  if (
    index === events.length - 1 &&
    (summary.clutch?.size >= 2 || (summary.spawns && summary.clutch?.size >= 1)) &&
    e.elapsed >= summary.endedAt - 0.25
  )
    return "roar";
  if (e.kind === "clutch" && e.clutchAttempt) return "gasp";
  if (e.kind !== "kill") return null;
  const frags = events.slice(0, index + 1).filter((k) => k.kind === "kill" && k.killerId === e.killerId);
  if (frags.length >= 4 || e.collateral) return "roar";
  if (frags.length === 3 || e.throughSmoke || (frags.length === 2 && e.elapsed - frags[0].elapsed <= 2.5))
    return "cheers";
  if (e.headshot && e.openingKill && e.weaponLabel === "Deagle") return "gasp";
  return null;
}
const loaded = new Map();
let playing,
  version = 0;
function load(ctx, name) {
  if (!loaded.has(name)) {
    loaded.set(
      name,
      fetch("/arena/" + name + ".mp3")
        .then((r) => {
          if (!r.ok) throw Error("Audio unavailable");
          return r.arrayBuffer();
        })
        .then((data) => ctx.decodeAudioData(data))
        .catch(() => {
          loaded.delete(name);
          return null;
        }),
    );
  }
  return loaded.get(name);
}
export function silenceArena() {
  version++;
  if (playing) {
    playing.source.stop();
    playing = null;
  }
}
export async function playCrowd(ctx, name, volume) {
  if (!volume) return;
  const priority = { gasp: 1, cheers: 2, roar: 3 }[name];
  if (playing && playing.priority >= priority && ctx.currentTime - playing.start < 2.1) return;
  silenceArena();
  const id = version,
    buffer = await load(ctx, name);
  if (!buffer || version !== id) return;
  const source = ctx.createBufferSource(),
    gain = ctx.createGain();
  source.buffer = buffer;
  source.playbackRate.value = 0.965 + Math.random() * 0.07;
  gain.gain.value = volume * (name === "roar" ? 0.38 : 0.77);
  source.connect(gain).connect(ctx.destination);
  playing = { source, gain, priority, start: ctx.currentTime };
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    if (playing?.source === source) playing = null;
  };
  source.start();
}

// Driven only by positions and view angles already visible at this time.
export function tension(map, rows, clouds, at, blind) {
  if (rows.length === 2 && rows[0].t.side !== rows[1].t.side) return "quiet";
  if (rows.length < 3) return null;
  for (const a of rows)
    for (const b of rows) {
      if (a.t.side === b.t.side || a.p.level !== b.p.level || distance(a.p, b.p) > 54) continue;
      const yaw = b.t.looks.findLast((x) => x.at <= at)?.yaw;
      if (
        Math.cos(Math.atan2(a.p.y - b.p.y, a.p.x - b.p.x) - yaw) < -0.55 &&
        individualSight(map, a, b.p, clouds, at, blind)
      )
        return "flank";
    }
  return null;
}

export function crowdBed(ctx, round, movement, time, volume) {
  const rows = movement.tracks.filter((t) => time < t.death).map((t) => ({ t, p: positionAt(t, time) }));
  const clouds = round.timeline.filter((e) => activeSmoke(e, time));
  const blind = new Set(
    round.timeline
      .filter((e) => e.kind === "flash" && e.elapsed <= time && time < e.blindUntil)
      .map((e) => e.victimId),
  );
  const mood = tension(round.mapName, rows, clouds, time, blind);
  if (mood === "quiet" && playing?.gain && playing.priority < 3)
    playing.gain.gain.setTargetAtTime(0.035 * volume, ctx.currentTime, 0.12);
  if (mood === "flank" && ctx.currentTime > nextFlank) {
    nextFlank = ctx.currentTime + 6;
    void playCrowd(ctx, "gasp", volume * 0.35);
  }
}
