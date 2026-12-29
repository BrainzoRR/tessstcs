import { isRadarPointInRegion, resolveRadarPosition, spawnInRadarRegion } from "./radar.js";

export const MAP_ZONES = {
  Mirage: {
    A: ["A ramp", "palace", "ticket", "jungle", "A site"],
    B: ["apartments", "bench", "market", "van", "B site"],
    Mid: ["top mid", "window", "connector", "catwalk"],
  },
  Inferno: {
    A: ["short", "library", "pit", "site"],
    B: ["banana", "coffins", "new box", "dark", "site"],
    Mid: ["mid", "arch", "boiler", "lane"],
  },
  Nuke: {
    A: ["outside", "mini", "hut", "heaven", "site"],
    B: ["ramp", "fork", "decon", "site"],
    Mid: ["outside", "garage", "secret", "lobby"],
  },
  Overpass: {
    A: ["long", "bathrooms", "truck", "site"],
    B: ["monster", "short", "pillar", "site"],
    Mid: ["connector", "fountain", "party", "short"],
  },
  Dust: {
    A: ["long", "catwalk", "A site", "short"],
    B: ["tunnels", "window", "B site", "door"],
    Mid: ["mid", "mid doors", "CT cross", "xbox", "lower tunnels", "top mid"],
  },
  Ancient: {
    A: ["A main", "donut", "temple", "site"],
    B: ["cave", "lane", "back site", "ramp", "site"],
    Mid: ["mid", "donut", "red room", "boost"],
  },
  Anubis: {
    A: ["A main", "heaven", "bridge", "site"],
    B: ["canal", "pillar", "site", "bridge"],
    Mid: ["mid", "connector", "water", "top mid"],
  },
  Cache: {
    A: ["A main", "squeaky", "highway", "quad", "site"],
    B: ["B halls", "checkers", "toxic", "site"],
    Mid: ["mid", "vents", "z-connector", "highway"],
  },
};

// A callout is a label, never a permission to fire. Label each end of a
// contact separately, on its own floor; neither time nor strategy can move it.
const regions = new Map();
export function calloutAt(map, pos) {
  if (!regions.has(map)) {
    const list = [];
    for (const [site, names] of Object.entries(MAP_ZONES[map])) {
      for (const name of names) {
        const region = resolveRadarPosition(map, name, site);
        const sample = spawnInRadarRegion(region, "label", map);
        list.push({ name, site, region, sample });
      }
    }
    regions.set(map, list);
  }
  if (pos.under && map === "Dust") return { name: "CT cross", site: "Mid" };
  if (pos.under && map === "Anubis") return { name: "canal", site: "B" };
  let best,
    score = Infinity;
  for (const row of regions.get(map)) {
    const { region, sample } = row;
    if (sample.level !== pos.level) continue;
    if (map === "Dust" && row.name === "CT cross" && pos.x >= 0.6 && pos.x < 0.664) continue;
    const inside = isRadarPointInRegion([pos.x, pos.y], region, map);
    const cost = Math.hypot(pos.x - sample.x, pos.y - sample.y) + (inside ? 0 : 1);
    if (cost < score) {
      best = row;
      score = cost;
    }
  }
  return { name: best.name, site: best.site };
}

export function sightline(map, t, ct) {
  const a = calloutAt(map, t),
    b = calloutAt(map, ct);
  return {
    site: a.site === b.site ? a.site : "Mid",
    angle: { T: a.name, CT: b.name, tSite: a.site, ctSite: b.site },
  };
}
