// Use the same archive format on the wire, in browser snapshots and in Prisma.
// Keep event coordinates, grenade timing, round stats and analyst data. Only
// live playback needs the player movement plans, burst traces and bomb path.
function slimEvent(event) {
  if (!event || typeof event !== "object") return event;
  const { snapshot, arc, cells, ...rest } = event;
  return rest;
}

function slimRound(round) {
  if (!round || typeof round !== "object") return round;
  const { geometry12, geometry11, legacyGeometry, logs, startLoadouts, loadouts, orders, bursts, possession, looks, actions, ...rest } = round;
  if (Array.isArray(rest.timeline)) rest.timeline = rest.timeline.filter(e=>!e?.gunHit).map(slimEvent);
  return rest;
}

function slimMap(map) {
  if (!map || typeof map !== "object") return map;
  const { teamAPlayers, teamBPlayers, teamAState, teamBState, ...rest } = map;
  if (Array.isArray(rest.rounds)) rest.rounds = rest.rounds.map(slimRound);
  return rest;
}

export function slimEntryForSync(entry) {
  if (!Array.isArray(entry?.data?.maps)) return entry;
  return { ...entry, data: { ...entry.data, maps: entry.data.maps.map(slimMap) } };
}
