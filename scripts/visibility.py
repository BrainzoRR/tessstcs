"""Measure simulator sight lines against local Awpy data. See docs/visibility-12-ru.md."""
import argparse
import base64
import itertools
import json
from pathlib import Path
import sys

import numpy as np
from awpy import VisibilityChecker

from overview import overview

# Same thresholds as src/lib/occlusion.js, relative to each simulator cell.
BANDS = (3, 18, 33, 45, 54, 60, 67, 75, 86, 102, 124, 152, 188, 234, 290, 370, 500)
TILES = np.array([[x - 1.5, y - 1.5, 0] for y in range(4) for x in range(4)])


class Sight:
    def __init__(self, directory, name):
        key = "dust2" if name == "Dust" else name.lower()
        x, y, scale = overview[key]
        # Cache's simulator profile uses zero for the main 1600u floor.
        self.offset = np.array([x, y, 1600 if key == "cache" else 0])
        self.scale = np.array([scale * 1024 / 500, -scale * 1024 / 500, 1])
        self.checker = VisibilityChecker(directory / f"de_{key}.mesh")

    def blocked(self, a, b):
        start = a.reshape(-1, 3) * self.scale + self.offset
        end = b.reshape(-1, 3) * self.scale + self.offset
        clear = self.checker.is_visible_many(start, end, threads=2)
        return ~clear.to_numpy().reshape(a.shape[:-1])


def pack(values):
    """Run-length coding: uint16 little-endian bitset, unsigned varint run."""
    data = bytearray()
    for value, group in itertools.groupby(values.tolist()):
        n = len(list(group))
        data.extend(value.to_bytes(2, "little"))
        while n >= 128:
            data.append((n & 127) | 128)
            n >>= 7
        data.append(n)
    return base64.b64encode(data).decode("ascii")


def measure(sight, grid):
    indices = grid[:, 0].astype(int)
    centres = grid[:, 1:4]
    samples = centres[:, None, :] + TILES
    masks = np.zeros(samples.shape[:2], dtype=np.uint16)
    for bit, (low, high) in enumerate(zip(BANDS, BANDS[1:])):
        p = samples + [0, 0, (low + high) / 2]
        # Crossing diagonals pick up thin walls, vertical rays pick up
        # horizontal surfaces. Slight overlap includes shared boundaries.
        hit = sight.blocked(p - [.501, .501, 0], p + [.501, .501, 0])
        hit |= sight.blocked(p - [.501, -.501, 0], p + [.501, -.501, 0])
        hit |= sight.blocked(samples + [0, 0, low], samples + [0, 0, high + .01])
        masks[hit] |= 1 << bit
    cells = np.zeros((indices.max() + 1, 16), dtype=np.uint16)
    cells[indices] = masks

    # Store only positive offsets. A blocked link is symmetric and requires
    # all three tests to fail, so a railing doesn't cut a whole route.
    steps = np.zeros(len(cells), dtype=np.uint8)
    lookup = {cell: i for i, cell in enumerate(indices)}
    for bit, delta in enumerate((1, 125, 124, 126)):
        pairs = [(row, lookup[k + delta]) for k, row in lookup.items() if k + delta in lookup]
        if not pairs:
            continue
        a, b = centres[np.array(pairs).T]
        blocked = np.ones(len(pairs), dtype=bool)
        for z in (25, 44, 63):
            blocked &= sight.blocked(a + [0, 0, z], b + [0, 0, z])
        steps[indices[np.array(pairs)[blocked, 0]]] |= 1 << bit
    return [pack(cells.ravel()), pack(steps)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("meshes", type=Path)
    parser.add_argument("--bake", type=Path, help="output directory for measured cell bitsets")
    args = parser.parse_args()
    if args.bake:
        args.bake.mkdir(exist_ok=True, parents=True)
        for name, grid in map(json.loads, sys.stdin):
            result = measure(Sight(args.meshes, name), np.array(grid))
            path = args.bake / (name + ".json")
            path.write_text(json.dumps(result, separators=(",", ":")) + "\n")
        return

    rays = {}
    for name, *segment, _round in map(json.loads, sys.stdin):
        rays.setdefault(name, []).append(segment)
    if not rays:
        parser.error("no shot segments on stdin")
    count = errors = 0
    for name, rows in rays.items():
        shots = np.asarray(rows)
        blocked = Sight(args.meshes, name).blocked(shots[:, :3], shots[:, 3:])
        print(f"{name:10} {blocked.sum():4} / {len(rows):4} blocked")
        count += len(rows)
        errors += int(blocked.sum())
    print(f"Total      {errors:4} / {count:4} blocked")
    sys.exit(int(errors > 0))


if __name__ == "__main__":
    main()
