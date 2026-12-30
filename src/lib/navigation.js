import { crossings, cover, floorZ, elevation } from "./terrain.js";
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
const graphs = new Map();
// Synchronous A* shares a scratchpad. Tags avoid clearing the grid per search.
const parents = new Int32Array(count * 2),
  costs = new Float64Array(count * 2),
  tags = new Uint32Array(count * 2);
let search = 0;
// The grid dimensions cap the rank table. Dynamic arrays allow repeated
// improvements to a node without imposing a maximum frontier length.
const frontier = [],
  priorities = [];
const heuristic = Float64Array.from({ length: count }, (_, i) => Math.hypot(i % size, Math.floor(i / size)));
const center = (i, bridge) => ({
  x: ((i % size) + 0.5) / size,
  y: (Math.floor((i % count) / size) + 0.5) / size,
  level: i >= count && !bridge ? "lower" : "upper",
  ...(bridge && i >= count ? { under: true } : {}),
});
export const distance = (a, b) => 500 * Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
function graphFor(map) {
  if (graphs.has(map)) return graphs.get(map);
  const bridge = crossings[map];
  const open = new Uint8Array(map === "Nuke" || bridge ? count * 2 : count);
  const height = new Float32Array(open.length);
  const solid = new Float32Array(open.length);
  solid.fill(Infinity);
  for (const offset of map === "Nuke" ? [0, count] : [0]) {
    const runs = grids[map + (offset ? "Lower" : "")];
    for (let i = 0; i < runs.length; i += 2) open.fill(1, offset + runs[i], offset + runs[i + 1] + 1);
  }
  if (bridge) {
    const [x0, y0, x1, y1] = bridge;
    for (let y = y0; y < y1; y += 4)
      for (let x = x0; x < x1; x += 4) {
        open[count + (y / 4) * size + x / 4] = 1;
      }
  }
  for (let i = 0; i < open.length; i++) {
    if (!open[i]) continue;
    const pos = center(i, bridge);
    const x = Math.round(pos.x * 500),
      y = Math.round(pos.y * 500);
    height[i] = floorZ(map, x, y, pos.level === "lower", pos.under);
    for (const [x0, y0, x1, y1, h] of cover[map + (pos.level === "lower" ? "Lower" : "")] ?? []) {
      if (x >= x0 && x < x1 && y >= y0 && y < y1) {
        open[i] = 0;
        solid[i] = h;
      }
    }
  }
  const nearest = (p) => {
    const mid =
      (p.level === "lower" || p.under ? count : 0) + Math.floor(p.y * size) * size + Math.floor(p.x * size);
    if (open[mid]) return mid;
    let best = Infinity,
      chosen;
    for (let r = 1; r < size && r * 4 < best + 6; r++) {
      for (let a = -r; a <= r; a++)
        for (const n of [mid + a - r * size, mid + a + r * size, mid + a * size - r, mid + a * size + r]) {
          if (!open[n]) continue;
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
          open[Math.floor(y / 4) * size + Math.floor(x / 4)] = 0;
        }
    }
    // Ramp, vents and secret stairs are the only changes of floor.
    for (const [a, b] of [
      [
        [282, 169],
        [282, 169],
      ],
      [
        [273, 303],
        [258, 305],
      ],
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
  // Crossing boundaries are not four-way junctions. Enter the lower
  // passage from either side. The elevated lane continues north/south.
  function neighbor(at, dir) {
    let n = at + dir;
    if (Math.abs(dir) === 1 && Math.floor(at / size) !== Math.floor(n / size)) return -1;
    if (!bridge) return n;
    if (at >= count) {
      if (open[n]) return n;
      return Math.abs(dir) === 1 ? n - count : -1;
    }
    if (Math.abs(dir) === 1 && !!open[count + n] !== !!open[count + at]) {
      return open[count + n] ? count + n : -1;
    }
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
      steps[i] = step;
      if (!open[next - 1] || !open[next + 1] || !open[next - size] || !open[next + size])
        penalty[next] = 0.36;
    }
    for (const dx of [-1, 1]) {
      const horizontal = neighbor(at, dx);
      visit(horizontal, 1);
      visit(neighbor(at, size * dx), 1);
      for (const dy of [-size, size]) {
        const vertical = neighbor(at, dy);
        if (
          open[horizontal] &&
          open[vertical] &&
          neighbor(vertical, dx) === at + dx + dy &&
          neighbor(horizontal, dy) === at + dx + dy
        )
          visit(at + dx + dy, Math.SQRT2);
      }
    }
    if (links.has(at)) visit(links.get(at), 6);
  }
  const graph = {
    open,
    nearest,
    height,
    solid,
    bridge,
    cache: new Map(),
    degree,
    edges,
    steps,
    penalty,
    computeNeighbors,
  };
  graphs.set(map, graph);
  return graph;
}

export function nearestLane(map, p) {
  return center(graphFor(map).nearest(p), crossings[map]);
}

// A* on open cells. Diagonal moves require both adjacent cells. Prefer
// corridors with clearance and leave the last few pixels to the callout.
export function route(map, start, end) {
  if (start.level === end.level && !!start.under === !!end.under && distance(start, end) < 0.001)
    return { nodes: [start], lengths: [0], length: 0 };
  const { open, nearest, cache, bridge, degree, edges, steps, penalty, computeNeighbors } = graphFor(map);
  const from = nearest(start),
    to = nearest(end);
  if (from === undefined || to === undefined) throw new Error("Unreachable floor on " + map);
  const key = from * open.length + to;
  if (!cache.has(key)) {
    if (++search > 0xffffffff) {
      tags.fill(0);
      search = 1;
    }
    tags[from] = search;
    costs[from] = 0;
    let length = 1;
    frontier[0] = from;
    priorities[0] = 0;
    const tx = to % size,
      ty = Math.floor((to % count) / size);
    while (length) {
      const at = frontier[--length];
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
        // Sorted frontier with a stable tie break. Equal ranks are popped
        // in insertion order, matching the original route generator.
        let lo = 0,
          hi = length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (priorities[mid] > rank) lo = mid + 1;
          else hi = mid;
        }
        for (let i = length; i > lo; i--) {
          frontier[i] = frontier[i - 1];
          priorities[i] = priorities[i - 1];
        }
        frontier[lo] = next;
        priorities[lo] = rank;
        length++;
      }
    }
    if (tags[to] !== search) throw new Error("Disconnected radar route on " + map);
    const cells = [to];
    while (cells.at(-1) !== from) cells.push(parents[cells.at(-1)]);
    const path = cells
      .reverse()
      .filter((cell, i, list) => !i || i === list.length - 1 || cell - list[i - 1] !== list[i + 1] - cell)
      .map((i) => center(i, bridge));
    if (cache.size >= 3000) cache.delete(cache.keys().next().value);
    cache.set(key, path);
  }
  const cells = cache.get(key);
  // Never finish a command in an obstacle just because its target was there.
  const nodes = [start, ...cells, distance(end, cells.at(-1)) < 2.83 ? end : cells.at(-1)];
  const lengths = [0];
  for (let i = 1; i < nodes.length; i++)
    lengths.push(
      lengths[i - 1] + (nodes[i - 1].level === nodes[i].level ? distance(nodes[i - 1], nodes[i]) : 24),
    );
  return { nodes, lengths, length: lengths.at(-1) };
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
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    level: b.level,
    ...((t < 0.5 ? a : b).under ? { under: true } : {}),
  };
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
  if (a.x > b.x || (a.x === b.x && a.y > b.y)) {
    [a, b] = [b, a];
    [eye, target] = [target, eye];
  }
  const { open, height, solid, bridge } = graphFor(map);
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
    const floor = height[i];
    const low = Math.min(za, zb) - floor;
    if (low > (open[i] ? 3 : solid[i])) return false;
    // Only the low, modelled cover pieces qualify. A full-height wall,
    // a floor or a bridge deck always stops the ray, even for an AWP.
    if (!penetration || open[i] || low <= 3 || solid[i] > 54) return true;
    penetration.used += (exit - enter) * penetration.length;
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
