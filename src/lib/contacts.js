// Hand-authored encounters, in seconds from round start. Both ends are picked
// before resolving a shot. These are approximate angles, not navmesh traces.
// The final pair on each site route stays open for late executes and retakes.
function angle(T, CT, range, from, until = Infinity, postOnly = false) {
  return { T, CT, range, from, until, postOnly };
}

const routes = {
  Mirage: {
    Mid: [angle("top mid", "window", "long", 14, 36), angle("top mid", "connector", "long", 18, 36), angle("top mid", "catwalk", "mid", 18, 36)],
    A: [
      angle("A ramp", "jungle", "long", 38, 55), angle("palace", "ticket", "long", 42, 60),
      angle("A ramp", "A site", "mid", 32, 55), angle("palace", "A site", "mid", 32, 60),
      angle("jungle", "connector", "close", 42, 70, true), angle("A site", "connector", "mid", 38, 70),
      angle("A site", "jungle", "mid", 38, 115), angle("A site", "ticket", "mid", 42, 115),
      angle("A site", "A site", "close", 44),
    ],
    B: [
      angle("apartments", "B site", "mid", 24, 42), angle("bench", "van", "mid", 45, 115),
      angle("bench", "market", "long", 46, 115), angle("van", "catwalk", "mid", 45, 60, true),
      angle("B site", "catwalk", "mid", 34, 60), angle("B site", "market", "mid", 46, 115),
      angle("B site", "van", "close", 45, 115), angle("B site", "B site", "close", 40),
    ],
  },
  Inferno: {
    Mid: [angle("mid", "mid", "long", 12, 38), angle("mid", "boiler", "mid", 18, 38), angle("boiler", "lane", "close", 26, 46)],
    A: [
      angle("lane", "pit", "mid", 32, 56), angle("short", "site", "mid", 34, 75),
      angle("short", "pit", "mid", 34, 75), angle("pit", "site", "mid", 48, Infinity, true),
      angle("site", "library", "mid", 52), angle("site", "pit", "mid", 42), angle("site", "site", "close", 48),
    ],
    B: [
      angle("banana", "banana", "mid", 14, 42), angle("banana", "coffins", "long", 30, 65),
      angle("banana", "new box", "mid", 30, 65), angle("new box", "coffins", "mid", 42),
      angle("dark", "site", "close", 42, Infinity, true), angle("site", "dark", "close", 40),
      angle("site", "coffins", "mid", 42),
    ],
  },
  Nuke: {
    Mid: [angle("outside", "garage", "long", 16, 48), angle("outside", "outside", "long", 14, 52), angle("lobby", "hut", "close", 18, 34)],
    A: [
      angle("outside", "mini", "mid", 26, 52), angle("hut", "heaven", "mid", 28, 68),
      angle("hut", "site", "close", 24, 72), angle("mini", "site", "close", 26, 70),
      angle("site", "heaven", "mid", 36), angle("site", "mini", "mid", 36), angle("site", "hut", "close", 36),
    ],
    B: [
      angle("ramp", "fork", "mid", 26, 58), angle("secret", "decon", "close", 30, 72),
      angle("fork", "site", "mid", 38), angle("decon", "site", "close", 38),
      angle("site", "decon", "close", 42), angle("site", "fork", "mid", 42),
    ],
  },
  Dust: {
    Mid: [angle("top mid", "mid", "long", 14, 30), angle("xbox", "catwalk", "close", 18, 40), angle("lower tunnels", "mid", "mid", 16, 36)],
    A: [
      angle("long", "long", "long", 16, 44), angle("long", "A site", "long", 30, 82),
      angle("catwalk", "short", "mid", 24, 52), angle("short", "A site", "mid", 32, 85),
      angle("A site", "short", "mid", 42), angle("A site", "long", "long", 42), angle("A site", "A site", "close", 50),
    ],
    B: [
      angle("tunnels", "window", "long", 22, 60), angle("tunnels", "B site", "mid", 20, 62),
      angle("door", "B site", "mid", 36, 76), angle("B site", "door", "mid", 40),
      angle("B site", "window", "close", 40), angle("B site", "B site", "close", 50),
    ],
  },
  Ancient: {
    Mid: [angle("mid", "red room", "mid", 18, 44), angle("mid", "donut", "mid", 22, 44), angle("mid", "mid", "long", 14, 44)],
    A: [
      angle("A main", "boost", "close", 18, 52), angle("A main", "site", "long", 26, 58),
      angle("donut", "site", "mid", 30, 70), angle("site", "temple", "long", 44),
      angle("site", "donut", "mid", 38), angle("site", "site", "close", 46),
    ],
    B: [
      angle("cave", "lane", "close", 22, 50), angle("ramp", "back site", "long", 32, 72),
      angle("lane", "site", "mid", 32, 70), angle("site", "lane", "mid", 42),
      angle("site", "back site", "close", 42), angle("site", "ramp", "mid", 46, Infinity, true),
    ],
  },
  Anubis: {
    Mid: [angle("top mid", "bridge", "mid", 18, 40), angle("mid", "connector", "mid", 22, 46), angle("mid", "mid", "long", 16, 46)],
    A: [
      angle("A main", "site", "mid", 26, 65), angle("connector", "site", "mid", 32, 70),
      angle("site", "connector", "mid", 38), angle("site", "A main", "mid", 42, Infinity, true),
      angle("site", "site", "close", 44),
    ],
    B: [
      angle("water", "pillar", "mid", 26, 60), angle("pillar", "site", "close", 32, 82),
      angle("site", "pillar", "close", 40), angle("site", "site", "close", 42),
    ],
  },
  Cache: {
    Mid: [angle("mid", "mid", "long", 12, 44), angle("mid", "vents", "mid", 24, 44), angle("mid", "z-connector", "long", 32, 44)],
    A: [
      angle("A main", "quad", "long", 20, 58), angle("squeaky", "site", "mid", 26, 64),
      angle("highway", "site", "mid", 32, 78), angle("site", "quad", "close", 42),
      angle("site", "highway", "mid", 42), angle("quad", "site", "close", 46, Infinity, true),
    ],
    B: [
      angle("B halls", "checkers", "mid", 26, 72), angle("checkers", "site", "mid", 36, 82),
      angle("B halls", "toxic", "long", 32, 72), angle("site", "toxic", "close", 42),
      angle("site", "checkers", "mid", 42), angle("toxic", "site", "close", 46, Infinity, true),
    ],
  },
  Overpass: {
    Mid: [angle("party", "bathrooms", "mid", 18, 36), angle("fountain", "party", "mid", 14, 36), angle("connector", "connector", "close", 20, 60)],
    A: [
      angle("long", "truck", "long", 28, 64), angle("bathrooms", "site", "mid", 26, 62),
      angle("site", "truck", "close", 44), angle("site", "bathrooms", "mid", 46),
    ],
    B: [
      angle("monster", "pillar", "mid", 20, 56), angle("short", "site", "mid", 24, 64),
      angle("site", "pillar", "close", 38), angle("site", "short", "mid", 40),
    ],
  },
};

export function availableAngles(map, site, elapsed, planted) {
  return routes[map][site].filter(({ from, until, postOnly }) =>
    elapsed >= from && elapsed <= until && (planted || !postOnly));
}
