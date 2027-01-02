import profiles from "./buyProfiles.json" with { type: "json" };

// Rounded landmarks from the 5 s snapshots in Malekbennabi3/CS2_MAJOR
// (Apache 2.0). First frag is interval-censored. Plant times are in seconds.
// Order: first kill p10/50/90, plant p10/50/90, plant frequency, A share.
const landmarks = {
  Ancient: [[15, 25, 70], [34, 64, 101], 0.61, 0.46],
  Anubis: [[15, 40, 75], [39, 79, 107], 0.63, 0.45],
  Cache: [[15, 30, 75], [40, 77, 109], 0.53, 0.6],
  Dust: [[15, 40, 85], [45, 81, 106], 0.52, 0.57],
  Inferno: [[20, 40, 85], [39, 82, 109], 0.58, 0.49],
  Mirage: [[15, 35, 75], [36, 72, 103], 0.47, 0.61],
  Nuke: [[15, 30, 65], [37, 76, 105], 0.46, 0.5],
  Overpass: [[20, 40, 80], [48, 90, 109], 0.44, 0.47],
};
function quantile([low, median, high], u) {
  if (u < 0.1) return low - 5 + u * 50;
  if (u < 0.5) return low + ((median - low) * (u - 0.1)) / 0.4;
  if (u < 0.9) return median + ((high - median) * (u - 0.5)) / 0.4;
  return high + (u - 0.9) * 45;
}
// Median T movement speed and mean walking share at 15–50 s before plant,
// measured from the five-second Major samples by scripts/demo-study.py.
const defaults = {
  Ancient: [84, 0.36],
  Anubis: [76, 0.398],
  Cache: [79, 0.383],
  Dust: [79, 0.373],
  Inferno: [77, 0.375],
  Mirage: [78, 0.36],
  Nuke: [71, 0.391],
  Overpass: [87, 0.372],
};
// Frequencies of a CT opening and round win from the same sample.
// They only weight prepared angles before plant. They never decide the round.
const defense = {
  Ancient: [0.557, 0.469],
  Anubis: [0.491, 0.423],
  Cache: [0.56, 0.535],
  Dust: [0.569, 0.495],
  Inferno: [0.604, 0.514],
  Mirage: [0.591, 0.55],
  Nuke: [0.617, 0.587],
  Overpass: [0.611, 0.563],
};
export function tempo(map, pace, variation, buy, defenseBuy) {
  const [first, plant, frequency, shareA] = landmarks[map];
  // Only the attacking team's own economy is known to its caller.
  const sample = profiles[map]?.[buy === "antiEco" ? "full" : buy];
  const ctSample = profiles[map]?.["CT-" + (defenseBuy === "antiEco" ? "full" : defenseBuy)];
  const weight = sample ? sample.n / (sample.n + 60) : 0;
  const blend = (prior, observed) => (sample ? prior + weight * (observed - prior) : prior);
  const u = Math.max(0, Math.min(1, pace + variation));
  return {
    opening: Math.round(
      Math.max(12, blend(quantile(first, pace) - 2.5, sample && quantile(sample.first, pace))),
    ),
    objective: Math.round(Math.min(108, blend(quantile(plant, u), sample && quantile(sample.plant, u)))),
    frequency: blend(frequency, sample?.rate),
    // CT economy can move the defensive peek window by up to three seconds.
    ...(ctSample && {
      peekShift: Math.max(-3, Math.min(3, Math.round((ctSample.first[1] - first[1] + 2.5) * 0.45))),
    }),
    shareA,
    ctOpen: defense[map][0],
    ctWin: defense[map][1],
    defaultSpeed: defaults[map][0] / 250,
    walkShare: defaults[map][1],
  };
}

export function assignLanes(players, side, strategy, target) {
  const roles =
    side === "CT"
      ? ["AWPer", "Support", "Entry Fragger", "IGL", "Lurker"]
      : ["Entry Fragger", "Support", "IGL", "AWPer", "Lurker"];
  const order = [...players].sort((a, b) => roles.indexOf(a.role) - roles.indexOf(b.role));
  const off = target === "A" ? "B" : "A";
  const lanes =
    side === "CT"
      ? ["Mid", "B", "A", "A", "B"]
      : strategy.id === "fake"
        ? [off, target, target, "Mid", off]
        : strategy.id === "midControl"
          ? ["Mid", target, "Mid", "Mid", off]
          : strategy.id === "split"
            ? [target, target, "Mid", "Mid", off]
            : [target, target, target, "Mid", off];
  return Object.fromEntries(order.map((p, i) => [p.id, lanes[i]]));
}
