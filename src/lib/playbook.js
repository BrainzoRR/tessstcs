// A book belongs to a person. Assigning the armband changes the caller,
// without copying the previous captain's preferences into the new one.
export const styles = ["auto", "patient", "balanced", "bold"];
export const calls = ["auto", "default", "fast", "mid", "split", "fake", "double", "retake", "press"];
export const maps = ["Mirage", "Cache", "Anubis", "Inferno", "Nuke", "Dust", "Ancient", "Overpass"];
export function bookOf(person) {
  const b = person?.playbook;
  return Object.fromEntries(
    ["all", ...maps].filter((m) => calls.includes(b?.[m]) && b[m] !== "auto").map((m) => [m, b[m]]),
  );
}
export function archetype(p){
  if(p.role==="AWPer")return p.entry>p.gameSense?"Opener":"Sentinel";
  if(p.role==="Lurker")return "Flanker";
  if(p.role==="Entry Fragger" || p.entry>Math.max(p.gameSense,p.utility)+6)return "Opener";
  if(p.role==="Support" || p.utility>p.aim+4)return "Facilitator";
  return p.gameSense>p.aim?"Sentinel":"Trader";
}
export function traits(p) {
  const reaction = Number.isFinite(p.reaction)
    ? Math.max(0, Math.min(100, p.reaction))
    : Math.round(p.aim * 0.55 + p.gameSense * 0.45);
  const aggression =
    { bold: 1, patient: -1, balanced: 0 }[p.style] ??
    (p.role === "Entry Fragger" ? 0.75 : p.role === "Lurker" || p.role === "AWPer" ? -0.55 : 0);
  return {
    profile:archetype(p),
    reaction,
    aggression,
    discipline: (p.consistency + p.gameSense) / 200,
    movement: (p.entry + p.gameSense) / 200,
    teamplay: (p.utility + p.gameSense) / 200,
  };
}
const defaults = {
  Mirage: "mid",
  Dust: "split",
  Ancient: "mid",
  Anubis: "split",
  Nuke: "fake",
  Overpass: "default",
  Inferno: "default",
  Cache: "mid",
};
function preference(p, map, auto) {
  const b = bookOf(p);
  return b[map] ?? b.all ?? auto;
}
const profiles = {
  default: [0.1, 0.12, 0.08, 0.2, 0.1],
  fast: [0.94, 0.04, 0.05, 0.06, 0.12],
  mid: [0.38, 0.95, 0.25, 0.2, 0.37],
  split: [0.5, 0.58, 0.96, 0.25, 0.28],
  fake: [0.32, 0.37, 0.31, 0.89, 0.23],
  double: [0.2, 0.36, 0.25, 1, 0.1],
  retake: [0.18, 0.25, 0.28, 0.18, 0],
  press: [0.75, 0.48, 0.46, 0.17, 0.97],
};
export function combineCalls(state, map, timeout = false) {
  const captain =
    state.players.find((p) => p.isCaptain) ?? state.players.find((p) => p.role === "IGL") ?? state.players[0];
  const coach = state.team.coach,
    ct = state.side === "CT";
  const base = preference(coach, map, ct ? (coach.mapKnowledge > 85 ? "retake" : "mid") : defaults[map]);
  const field = preference(
    captain,
    map,
    traits(captain).aggression > 0.4 ? "fast" : captain.gameSense >= 85 ? "split" : "default",
  );
  const cw = (coach.tacticalRating + coach.mapKnowledge + 80) * (timeout ? 1.55 : 1);
  const live = 80 + captain.gameSense * 1.6;
  const share = Math.min(0.72, Math.max(0.32, cw / (cw + live)));
  const [pace, mid, split, fake, press] = profiles[base].map(
    (n, i) => n * share + profiles[field][i] * (1 - share),
  );
  const recent = (state.reads ?? []).slice(-4);
  const count = (lane) => recent.filter((x) => x === lane).length;
  const stack = count("A") >= 3 ? "A" : count("B") >= 3 ? "B" : null;
  return {
    coach: coach.nickname,
    captain: captain.nickname,
    base,
    field,
    share: Math.round(share * 100),
    pace,
    mid,
    split,
    fake,
    press,
    stack,
    double: base === "double" || field === "double",
    retake: base === "retake" || field === "retake",
  };
}
export function adjustPlan(timing, attack, defense) {
  const delta = Math.round((0.4 - attack.pace) * 27 - defense.press * 4);
  timing.opening = Math.max(10, timing.opening + delta);
  timing.objective = Math.max(28, Math.min(107, timing.objective + delta * 1.2));
  timing.walkShare = Math.min(0.8, Math.max(0.1, timing.walkShare + (0.45 - attack.pace) * 0.5));
  if (attack.stack)
    timing.shareA = Math.min(0.8, Math.max(0.2, timing.shareA + (attack.stack === "A" ? -0.19 : 0.19)));
}
export function callWeight(call, option) {
  if (option.id === "fake") return 0.45 + call.fake * 3 + (option.site === call.stack ? 1.6 : 0);
  if (option.id === "midControl") return 0.42 + call.mid * 2.9;
  if (option.id === "split") return 0.44 + call.split * 3;
  return 0.7 + call.pace * 1.25;
}
