// The cue function never consumes the simulation's seeded random stream.
// Only use an outcome once the observer has already revealed it.
export function crowdCue(summary, index) {
  const events = summary.timeline,
    e = events[index];
  if (!e) return null;
  if (index === events.length - 1 && summary.clutch?.size >= 2 && e.elapsed >= summary.endedAt - 0.25)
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
  playing = { source, priority, start: ctx.currentTime };
  source.onended = () => {
    source.disconnect();
    gain.disconnect();
    if (playing?.source === source) playing = null;
  };
  source.start();
}
