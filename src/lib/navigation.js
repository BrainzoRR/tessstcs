import { laneCost, occlusion, closedStep, clipsVolume } from "./occlusion.js";
import { obstacle } from "./portals.js";
import { physicalCover, geometry12, geometry11, legacyGeometry, edgeMasks, clipsEdge } from "./geometry.js";
import { classic, crossings, cover, floorZ, elevation } from "./terrain.js";
import grids from "./routeGrid.json" with { type: "json" };
import { resolveRadarPosition, spawnInRadarRegion } from "./radar.js";

// Reference grid is 500 x 500, independent of the observer's display size.
// The first point in each lane is the approach, the second a defender's hold.
const layouts = {
  Mirage: {
    T: [439, 177],
    CT: [150, 350],
    A: [
      [377, 287],
      [246, 358],
    ],
    B: [
      [200, 96],
      [141, 171],
    ],
    Mid: [
      [341, 198],
      [201, 236],
    ],
    flank: [203, 159],
    speed: 24,
  },
  Inferno: {
    T: [50, 337],
    CT: [448, 183],
    A: [
      [321, 332],
      [409, 347],
    ],
    B: [
      [229, 225],
      [249, 107],
    ],
    Mid: [
      [224, 323],
      [350, 286],
    ],
    flank: [275, 397],
    speed: 23,
  },
  Dust: {
    T: [176, 449],
    CT: [287, 114],
    A: [
      [380, 315],
      [398, 88],
    ],
    B: [
      [87, 239],
      [108, 83],
    ],
    Mid: [
      [243, 310],
      [227, 149],
    ],
    flank: [153, 201],
    speed: 27,
  },
  Ancient: {
    T: [240, 430],
    CT: [252, 76],
    A: [
      [106, 274],
      [141, 130],
    ],
    B: [
      [393, 287],
      [368, 204],
    ],
    Mid: [
      [231, 281],
      [237, 181],
    ],
    flank: [159, 231],
    speed: 26,
  },
  Nuke: {
    T: [116, 274],
    CT: [403, 229],
    A: [
      [227, 268],
      [296, 269],
    ],
    B: [
      [244, 225],
      [287, 167],
    ],
    Mid: [
      [241, 337],
      [364, 357],
    ],
    flank: [327, 330],
    speed: 19,
  },
  Anubis: {
    T: [238, 456],
    CT: [218, 63],
    A: [
      [378, 231],
      [360, 140],
    ],
    B: [
      [128, 306],
      [181, 249],
    ],
    Mid: [
      [249, 317],
      [268, 181],
    ],
    flank: [247, 253],
    speed: 25,
  },
  Cache: {
    T: [427, 290],
    CT: [54, 286],
    A: [
      [310, 132],
      [156, 127],
    ],
    B: [
      [300, 372],
      [169, 404],
    ],
    Mid: [
      [325, 279],
      [167, 275],
    ],
    flank: [259, 317],
    speed: 22,
  },
  Overpass: {
    T: [341, 446],
    CT: [225, 40],
    A: [
      [110, 305],
      [227, 99],
    ],
    B: [
      [411, 252],
      [348, 158],
    ],
    Mid: [
      [218, 355],
      [270, 272],
    ],
    flank: [318, 232],
    speed: 21,
  },
};

export const mapLayout = (map) => layouts[map];
export const point = ([x, y], level = "upper") => ({ x: x / 500, y: y / 500, level });
export function location(map, zone, site, seed) {
  const { x, y, level } = spawnInRadarRegion(resolveRadarPosition(map, zone, site), seed, map);
  return seed === "plant" ? nearestLane(map, { x, y, level }) : { x, y, level };
}

const size = 125;
const count = size * size;
const graphs12 = new Map();
const graphs11 = new Map();
const archiveGraphs = new Map();
const currentGraphs = new Map(),
  classicGraphs = new Map();
// Synchronous A* shares a scratchpad. Tags avoid clearing the grid per search.
const parents = new Int32Array(count * 2),
  costs = new Float64Array(count * 2),
  tags = new Uint32Array(count * 2);
let search = 0;
// A stable min-heap avoids shifting the entire frontier at each insertion.
// A decrease is another insertion. Preserve all insertions and ties for saved matches.
const frontier = [],
  priorities = [],
  tickets = [];
function earlier(left, right) {
  return (
    priorities[left] < priorities[right] ||
    (priorities[left] === priorities[right] && tickets[left] < tickets[right])
  );
}
function copyEntry(to, from) {
  priorities[to] = priorities[from];
  tickets[to] = tickets[from];
  frontier[to] = frontier[from];
}
function enqueue(index, cell, rank, ticket) {
  while (index > 0) {
    const parent = (index - 1) >> 1;
    if (priorities[parent] <= rank) break;
    copyEntry(index, parent);
    index = parent;
  }
  frontier[index] = cell;
  priorities[index] = rank;
  tickets[index] = ticket;
}
function popEntry(last) {
  const cell = frontier[0];
  let at = 0;
  while (2 * at + 1 < last) {
    let child = 2 * at + 1;
    if (child + 1 < last && earlier(child + 1, child)) child++;
    if (earlier(last, child)) break;
    copyEntry(at, child);
    at = child;
  }
  copyEntry(at, last);
  return cell;
}
const heuristic = Float64Array.from({ length: count }, (_, i) => Math.hypot(i % size, Math.floor(i / size)));
const center = (i, bridge) => ({
  x: ((i % size) + 0.5) / size,
  y: (Math.floor((i % count) / size) + 0.5) / size,
  level: i >= count && !bridge ? "lower" : "upper",
  ...(bridge && i >= count ? { under: true } : {}),
});
export const distance = (a, b) => 500 * Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
export function graphFor(map, { survey = false } = {}) {
  const graphs = classic
    ? classicGraphs
    : legacyGeometry
      ? archiveGraphs
      : geometry11
        ? graphs11
        : geometry12
          ? graphs12
          : currentGraphs;
  if (!survey && graphs.has(map)) return graphs.get(map);
  const bridge = crossings[map];
  const open = new Uint8Array(map === "Nuke" || bridge ? count * 2 : count);
  const fine = !classic && !legacyGeometry;
  const volumes = fine && !geometry11 && !survey ? occlusion(map, open.length, !geometry12) : null;
  const boundary = fine ? edgeMasks(map, open.length) : null;
  const height = new Float32Array(open.length);
  const metal = new Uint8Array(open.length);
  const solid = new Float32Array(open.length);
  solid.fill(Infinity);
  for (const offset of map === "Nuke" ? [0, count] : [0]) {
    const runs = grids[map + (offset ? "Lower" : "")];
    for (let i = 0; i < runs.length; i += 2) open.fill(1, offset + runs[i], offset + runs[i + 1] + 1);
  }
  if (!classic && map === "Mirage") {
    // The overview omits the tunnel where its ceiling hides the path.
    for (let y = 132; y < 216; y += 4) open.fill(1, (y / 4) * size + 52, (y / 4) * size + 56);
  }
  if (bridge) {
    const [x0, y0, x1, y1] = bridge;
    for (let y = y0; y < y1; y += 4)
      for (let x = x0; x < x1; x += 4) {
        open[count + (y / 4) * size + x / 4] = 1;
      }
  }
  const pieces = ["", "Lower"].map((suffix) => {
    const key = map + suffix,
      boxes = cover[key] ?? [];
    return fine ? physicalCover(key, boxes) : boxes;
  });
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) continue;
    const pos = center(i, bridge);
    const x = Math.round(pos.x * 500),
      y = Math.round(pos.y * 500);
    height[i] = floorZ(map, x, y, pos.level === "lower", pos.under);
    for (const [x0, y0, x1, y1, h, material] of pieces[Number(pos.level === "lower")]) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        open[i] = 0;
        solid[i] = h;
        metal[i] = Number(material === "metal");
      }
    }
  }
  if (boundary) for (let i = 0; i < open.length; i++) if (boundary[i] & 0x660) open[i] = 0;
  // Keep the passage graph connected through tight corners, but never
  // select a firing position in a wall or plan a hold on a door jamb.
  const tight = new Uint8Array(open.length);
  if (volumes)
    for (let i = 0; i < open.length; i++) {
      // The four central tiles at standing eye height (60–67u).
      if (volumes.layers[(i << 4) + 5] & 0x660) tight[i] = 1;
    }
  const nearest = (p, moving = false) => {
    const mid =
      (p.level === "lower" || p.under ? count : 0) + Math.floor(p.y * size) * size + Math.floor(p.x * size);
    if (open[mid] && (moving || !tight[mid])) return mid;
    let best = Infinity,
      chosen;
    for (let r = 1; r < size && r * 4 < best + 6; r++) {
      for (let a = -r; a <= r; a++)
        for (const n of [mid + a - r * size, mid + a + r * size, mid + a * size - r, mid + a * size + r]) {
          if (!open[n] || tight[n]) continue;
          const node = center(n, bridge);
          if (node.level !== p.level || !!node.under !== !!p.under) continue;
          const d = distance(node, p);
          if (d < best) {
            best = d;
            chosen = n;
          }
        }
    }
    return chosen;
  };
  const links = new Map();
  if (map === "Nuke") {
    // The opaque upper overview includes the roof. Cut the lobby walls,
    // hut, main hall, south doors and silo into both the LOS and path grid.
    for (const [x0, y0, x1, y1] of [
      [258, 218, 258, 258],
      [258, 270, 258, 282],
      [258, 294, 258, 306],
      [262, 218, 310, 218],
      [310, 222, 310, 238],
      [310, 254, 310, 306],
      [262, 306, 278, 306],
      [294, 306, 310, 306],
      [222, 250, 246, 250],
      [222, 282, 246, 282],
      [234, 310, 254, 326],
      [282, 246, 294, 254],
      [222, 222, 222, 242],
      [222, 286, 258, 286],
    ]) {
      for (let y = y0; y <= y1; y += 4)
        for (let x = x0; x <= x1; x += 4) {
          if (
            fine &&
            ((y === 306 && x >= 262 && x <= 270) ||
              (x === 258 && y >= 266 && y <= 278) ||
              (y === 286 && x < 258) ||
              (y === 282 && x >= 230 && x <= 238) ||
              (y === 250 && x >= 222 && x <= 246))
          )
            continue;
          if (!classic && x === 310 && y >= 226 && y <= 230) continue;
          open[Math.floor(y / 4) * size + Math.floor(x / 4)] = 0;
        }
    }
    if (fine) {
      for (const x of [262, 266, 270]) open[77 * size + Math.floor(x / 4)] = 0;
      // Seal the old north entrance and open the real lobby approach.
      for (const y of [262, 266, 270, 274, 278]) open[Math.floor(y / 4) * size + 64] = Number(y >= 266);
    }
    if (!classic) {
      // Heaven ladder. Neither the rafters nor the shaft is a walkable ramp.
      const top = nearest(point([326, 230])),
        bottom = nearest(point([330, 230]));
      links.set(top, bottom);
      links.set(bottom, top);
    }
    // Ramp, vents and secret stairs are the only changes of floor.
    for (const [a, b] of [
      [
        [282, 169],
        [282, 169],
      ],
      [fine && !geometry11 ? [278, 302] : [273, 303], [258, 305]],
      [
        [345, 346],
        [345, 346],
      ],
    ]) {
      const top = nearest(point(a)),
        bottom = nearest(point(b, "lower"));
      links.set(top, bottom);
      links.set(bottom, top);
    }
  }
  // Enter the lower passage only along its axis. The other lane stays on top.
  const passageAxis = map === "Mirage" ? size : 1;
  function adjacent(at, dir) {
    let n = at + dir;
    if (Math.abs(dir) === 1 && Math.floor(at / size) !== Math.floor(n / size)) return -1;
    if (!bridge) return n;
    if (at >= count) {
      if (open[n]) return n;
      return Math.abs(dir) === passageAxis ? n - count : -1;
    }
    if (Math.abs(dir) === passageAxis && !!open[count + n] !== !!open[count + at]) {
      return open[count + n] ? count + n : -1;
    }
    return n;
  }
  // One 4px cell spans 36-57 world units, potentially several stair
  // treads. A diagonal must pass both orthogonal routes AND the rise test.
  function neighbor(at, dir) {
    const n = adjacent(at, dir);
    if (volumes && closedStep(volumes, at, n)) return -1;
    if (boundary && (boundary[at] || boundary[n])) {
      const dx = Math.abs(dir) === 1 ? dir * 4 : 0,
        dy = Math.abs(dir) === 1 ? 0 : Math.sign(dir) * 4;
      if (clipsEdge(boundary[at], 2, 2, dx, dy, 0, 0.5) || clipsEdge(boundary[n], 2, 2, -dx, -dy, 0, 0.5))
        return -1;
    }
    if (!classic && Math.abs(height[n] - height[at]) > 32) return -1;
    return n;
  }
  // Small islands behind crates cannot be spawn or destination cells.
  const visited = new Uint8Array(open.length);
  const queue = [nearest(point(layouts[map].T))];
  visited[queue[0]] = 1;
  for (const at of queue) {
    for (const n of [
      neighbor(at, 1),
      neighbor(at, -1),
      neighbor(at, size),
      neighbor(at, -size),
      links.get(at),
    ]) {
      if (open[n] && !visited[n]) {
        visited[n] = 1;
        queue.push(n);
      }
    }
  }
  for (let i = 0; i < open.length; i++) if (!visited[i]) open[i] = 0;
  // The graph above is connected in BOTH directions without using drops.
  // Allow deliberate drops only at a known ledge. Never infer a return climb.
  if (!classic) {
    const ledges = {
      Dust: [
        [354, 94, size],
        [370, 94, size],
        [390, 94, size],
      ],
      Mirage: [
        [114, 106, size],
        [146, 106, size],
        [314, 362, -1],
        [314, 374, -1],
      ],
    };
    for (const [x, y, dir] of ledges[map] ?? []) {
      const at = Math.floor(y / 4) * size + Math.floor(x / 4),
        to = at + dir;
      if (open[at] && open[to] && !tight[at] && !tight[to] && height[at] - height[to] > 32) links.set(at, to);
    }
  }
  // Every cell has four cardinal edges, up to four diagonals and one
  // optional level transition. Only compute the list for visited cells.
  const edges = new Uint16Array(open.length * 9),
    degree = new Uint8Array(open.length);
  const steps = new Float64Array(edges.length),
    penalty = new Float64Array(open.length);
  function computeNeighbors(at) {
    function visit(next, step) {
      if (!open[next]) return;
      const i = at * 9 + degree[at]++;
      edges[i] = next;
      steps[i] = step + (volumes?.nav ? laneCost(volumes.nav, at, next) : 0);
      if (!open[next - 1] || !open[next + 1] || !open[next - size] || !open[next + size])
        penalty[next] = 0.36;
      if (tight[next]) penalty[next] = 2;
    }
    for (const dx of [-1, 1]) {
      const horizontal = neighbor(at, dx);
      visit(horizontal, 1);
      visit(neighbor(at, size * dx), 1);
      for (const dy of [-size, size]) {
        const vertical = neighbor(at, dy);
        if (
          (classic || Math.abs(height[at + dx + dy] - height[at]) <= 32) &&
          (!volumes || !closedStep(volumes, at, at + dx + dy)) &&
          open[horizontal] &&
          open[vertical] &&
          (!boundary ||
            !(boundary[at] || boundary[at + dx + dy] || boundary[horizontal] || boundary[vertical]) ||
            !(
              clipsEdge(boundary[at], 2, 2, 4 * dx, (4 * dy) / size, 0, 0.5) ||
              clipsEdge(boundary[at + dx + dy], 2, 2, -4 * dx, (-4 * dy) / size, 0, 0.5) ||
              clipsEdge(boundary[horizontal], 2 - 4 * dx, 2, 4 * dx, (4 * dy) / size, 0.5, 0.5) ||
              clipsEdge(boundary[vertical], 2, 2 - (4 * dy) / size, 4 * dx, (4 * dy) / size, 0.5, 0.5)
            )) &&
          neighbor(vertical, dx) === at + dx + dy &&
          neighbor(horizontal, dy) === at + dx + dy
        )
          visit(at + dx + dy, Math.SQRT2);
      }
    }
    if (links.has(at)) {
      const to = links.get(at);
      visit(to, transitionLength(links, at, to) / 4);
    }
  }
  const graph = {
    links,
    volumes,
    boundary,
    open,
    nearest,
    height,
    solid,
    metal,
    bridge,
    cache: new Map(),
    degree,
    edges,
    steps,
    penalty,
    computeNeighbors,
  };
  if (!survey) graphs.set(map, graph);
  return graph;
}

// Equivalent walking distance, shared by A* and the replay clock.
function transitionLength(links, from, to) {
  if (!links.has(to)) return 16; // drop
  return Math.floor(from / count) === Math.floor(to / count) ? 36 : 24;
}

export function nearestLane(map, p) {
  return center(graphFor(map).nearest(p), crossings[map]);
}

function inCell(p, c) {
  return (
    p.level === c.level &&
    !!p.under === !!c.under &&
    Math.floor(p.x * size) === Math.floor(c.x * size) &&
    Math.floor(p.y * size) === Math.floor(c.y * size)
  );
}

// A* on open cells. Diagonal moves require both adjacent cells. Prefer
// corridors with clearance and leave the last few pixels to the callout.
export function route(map, start, end) {
  if (classic && start.level === end.level && !!start.under === !!end.under && distance(start, end) < 0.001)
    return { nodes: [start], lengths: [0], length: 0 };
  const { open, nearest, cache, bridge, links, degree, edges, steps, penalty, computeNeighbors } =
    graphFor(map);
  const from = nearest(start, true),
    to = nearest(end);
  if (from === undefined || to === undefined) throw new Error("Unreachable floor on " + map);
  if (!classic && from === to && distance(start, end) < 0.001) {
    const cell = center(from, bridge);
    return { nodes: [inCell(start, cell) ? start : cell], lengths: [0], length: 0 };
  }
  const key = from * open.length + to;
  if (!cache.has(key)) {
    if (++search > 0xffffffff) {
      tags.fill(0);
      search = 1;
    }
    tags[from] = search;
    costs[from] = 0;
    let length = 1;
    let ticket = 0;
    enqueue(0, from, 0, ticket);
    const tx = to % size,
      ty = Math.floor((to % count) / size);
    while (length) {
      const at = popEntry(--length);
      if (at === to) break;
      if (!degree[at]) computeNeighbors(at);
      const end = at * 9 + degree[at];
      for (let j = at * 9; j < end; j++) {
        const next = edges[j];
        const value = costs[at] + steps[j] + penalty[next];
        if (tags[next] === search && costs[next] <= value) continue;
        tags[next] = search;
        costs[next] = value;
        parents[next] = at;
        const dx = Math.abs((next % size) - tx),
          dy = Math.abs(Math.floor((next % count) / size) - ty);
        const rank = value + heuristic[dy * size + dx];
        enqueue(length++, next, rank, ++ticket);
      }
    }
    if (tags[to] !== search) throw new Error("Disconnected radar route on " + map);
    const cells = [to];
    while (cells.at(-1) !== from) cells.push(parents[cells.at(-1)]);
    const path = cells
      .reverse()
      .filter(
        (cell, i, list) =>
          !i ||
          i === list.length - 1 ||
          cell - list[i - 1] !== list[i + 1] - cell ||
          (!classic && (links.get(list[i - 1]) === cell || links.get(cell) === list[i + 1])),
      );
    for (let i = 0; i < path.length; i++) {
      const at = path[i],
        next = path[i + 1];
      path[i] = {
        point: center(at, bridge),
        duration: next !== undefined && links.get(at) === next ? transitionLength(links, at, next) : 0,
      };
    }
    if (cache.size >= 3000) cache.delete(cache.keys().next().value);
    cache.set(key, path);
  }
  const path = cache.get(key);
  const cells = path.map((entry) => entry.point);
  // Never finish a command in an obstacle just because its target was there.
  const nodes = [
    classic || inCell(start, cells[0]) ? start : cells[0],
    ...cells,
    (classic ? distance(end, cells.at(-1)) < 2.83 : inCell(end, cells.at(-1))) ? end : cells.at(-1),
  ];
  const lengths = [0];
  for (let i = 1; i < nodes.length; i++)
    lengths.push(lengths[i - 1] + (path[i - 2]?.duration || distance(nodes[i - 1], nodes[i])));
  return { nodes, lengths, length: lengths.at(-1), crossing: !classic && bridge };
}

export function walk(path, amount) {
  const { nodes, lengths } = path;
  if (amount >= path.length) return nodes.at(-1);
  let index = 0;
  while (index < lengths.length && lengths[index] <= amount) index++;
  if (index < 1) return nodes[0];
  const a = nodes[index - 1],
    b = nodes[index];
  const t = (amount - lengths[index - 1]) / (lengths[index] - lengths[index - 1]);
  if (a.level !== b.level) return t < 0.5 ? a : b;
  const x = a.x + (b.x - a.x) * t,
    y = a.y + (b.y - a.y) * t;
  let under = (t < 0.5 ? a : b).under;
  if (path.crossing && !!a.under !== !!b.under) {
    // At an exact boundary the half-open cell determines the deck, even
    // while walking west or north. This also keeps replans on the same road.
    const [left, top, right, bottom] = path.crossing;
    under = x * 500 >= left && x * 500 < right && y * 500 >= top && y * 500 < bottom;
  }
  return { x, y, level: b.level, ...(under ? { under: true } : {}) };
}

export function spawn(map, side, slot) {
  const [x, y] = layouts[map][side];
  const [dx, dy] = [
    [-11, -4],
    [0, -7],
    [11, -3],
    [-6, 7],
    [6, 7],
  ][slot];
  return nearestLane(map, point([x + dx, y + dy]));
}

// Supercover grid traversal. Check BOTH cells on exact corner crossings,
// including the first and last cell. Eye height is interpolated along the ray.
export function clearLine(map, a, b, eye = 64, target = 64, penetration = null) {
  if (a.level !== b.level || ![a.x, a.y, b.x, b.y].every((n) => Number.isFinite(n) && n >= 0 && n < 1))
    return false;
  if (obstacle(map, a, b)) return false;
  if (a.x > b.x || (a.x === b.x && a.y > b.y)) {
    [a, b] = [b, a];
    [eye, target] = [target, eye];
  }
  const { open, height, solid, metal, bridge, boundary, volumes } = graphFor(map);
  const x = a.x * size,
    y = a.y * size,
    dx = b.x * size - x,
    dy = b.y * size - y;
  const sx = Math.sign(dx),
    sy = Math.sign(dy);
  const z0 = elevation(map, a) + eye,
    z1 = elevation(map, b) + target;
  let col = Math.floor(x),
    row = Math.floor(y);
  const lastX = Math.floor(b.x * size),
    lastY = Math.floor(b.y * size);
  const tx = dx ? 1 / Math.abs(dx) : Infinity,
    ty = dy ? 1 / Math.abs(dy) : Infinity;
  let nx = dx ? (col + 1 - x) * tx : Infinity,
    ny = dy ? (sy > 0 ? row + 1 - y : y - row) * ty : Infinity;
  let t = 0;
  function blocked(i, enter, exit) {
    const za = z0 + (z1 - z0) * enter,
      zb = z0 + (z1 - z0) * exit;
    if (bridge && open[i + count]) {
      const deck = height[i];
      if (Math.max(za, zb) < deck - 12) i += count;
      else if (Math.min(za, zb) < deck + 3) return true;
    }
    if (
      boundary?.[i] &&
      clipsEdge(
        boundary[i],
        (x - (i % size)) * 4,
        (y - Math.floor((i % count) / size)) * 4,
        dx * 4,
        dy * 4,
        enter,
        exit,
      )
    )
      return true;
    const floor = height[i];
    if (
      volumes?.occupied[i] &&
      clipsVolume(
        volumes,
        i,
        (x - (i % size)) * 4,
        (y - Math.floor((i % count) / size)) * 4,
        dx * 4,
        dy * 4,
        z0 - floor,
        z1 - z0,
        enter,
        exit,
      )
    )
      return true;
    const low = Math.min(za, zb) - floor;
    if (low > (open[i] ? 3 : solid[i])) return false;
    // Only the low, modelled cover pieces qualify. A full-height wall,
    // a floor or a bridge deck always stops the ray, even for an AWP.
    if (!penetration || open[i] || low <= 3 || solid[i] > 54) return true;
    // Integrate only the length actually inside the volume. A steep shot
    // grazing the top exits the material before the far face of this cell.
    const fraction =
      penetration.spatial && Math.max(za, zb) > floor + solid[i]
        ? Math.max(0, (floor + solid[i] - Math.min(za, zb)) / Math.abs(zb - za))
        : 1;
    const width = (exit - enter) * penetration.length * fraction;
    if (penetration.layered && width > 0) {
      if (penetration.energy) {
        if (
          penetration.lastExit == null ||
          enter > penetration.lastExit + 1e-8 ||
          penetration.lastMetal !== metal[i]
        ) {
          penetration.layers++;
          if(penetration.track)penetration.track.push({material:metal[i]?"metal":"wood",units:0});
          penetration.used += metal[i] ? 0.45 : 0.18;
        }
        if(penetration.track)penetration.track.at(-1).units+=width*250/mapLayout(map).speed;
        penetration.lastExit = exit;
        penetration.lastMetal = metal[i];
      }
      penetration.thickness += width;
      penetration.material = metal[i] ? "metal" : (penetration.material ?? "wood");
    }
    penetration.used += width * (penetration.layered && metal[i] ? 1.85 : 1);
    return penetration.used > penetration.max;
  }
  const offset = a.level === "lower" ? count : 0;
  // Never trace through another floor when a caller supplies invalid coordinates.
  if ((offset && map !== "Nuke") || ((a.under || b.under) && !bridge)) return false;
  for (let k = 0; k < 2 * size; k++) {
    const i = offset + row * size + col;
    const stopX = col === lastX ? Infinity : nx,
      stopY = row === lastY ? Infinity : ny;
    const next = Math.min(stopX, stopY, 1);
    if (blocked(i, t, next)) return false;
    if (col === lastX && row === lastY) return true;
    if (Math.abs(stopX - stopY) < 1e-9) {
      if (blocked(i + sx, next, next) || blocked(i + sy * size, next, next)) return false;
      col += sx;
      row += sy;
      nx += tx;
      ny += ty;
    } else if (stopX < stopY) {
      col += sx;
      nx += tx;
    } else {
      row += sy;
      ny += ty;
    }
    t = next;
  }
  return false;
}

// Classify only near a ledge or an overlapping passage. Compare adjacent
// surfaces, not the map-wide average (which would mark entire spawns).
export function heightCue(map, p) {
  if (p.under) return -1;
  const { open, height, bridge } = graphFor(map);
  const at = (p.level === "lower" ? count : 0) + Math.floor(p.y * size) * size + Math.floor(p.x * size);
  if (!open[at]) return 0;
  if (bridge && open[at + count]) return 1;
  for (const dir of [-1, 1, -size, size]) {
    let prev = at;
    for (let d = 1; d <= 6; d++) {
      const i = at + d * dir;
      if (
        bridge &&
        !geometry11 &&
        !legacyGeometry &&
        !classic &&
        open[i + count] &&
        Math.abs(height[i + count] - height[at]) <= 32
      )
        return -1;
      if (!open[i]) break;
      if (bridge && open[i + count] && Math.abs(height[i] - height[at]) <= 32) return 1;
      const dz = height[prev] - height[i];
      if (Math.abs(dz) >= 72) return Math.sign(dz);
      prev = i;
    }
  }
  return 0;
}
