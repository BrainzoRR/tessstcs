import corrections from "./survey.json" with { type: "json" };
const offsets = {};
for (const [map, runs] of Object.entries(corrections)) {
  const grid = (offsets[map] = new Int8Array(15625));
  for (let n = 0; n < runs.length; n += 3) grid.fill(runs[n + 2], runs[n], runs[n + 1] + 1);
}
let enabled = true;
// Offline calibration runs once in its own Node process.
export function withoutSurvey(run) {
  enabled = false;
  try {
    return run();
  } finally {
    enabled = true;
  }
}
export function floorOffset(map, x, y) {
  return enabled ? (offsets[map]?.[Math.floor(y / 4) * 125 + Math.floor(x / 4)] ?? 0) : 0;
}
