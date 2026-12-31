"""python scripts/measure-floors.py *.dem > sample.json
Requires numpy, pandas and demoparser2. Never writes identifiers or tracks.
"""
import json
import sys
import numpy as np
from demoparser2 import DemoParser
from overview import overview

samples = {}
for path in sys.argv[1:]:
    parser = DemoParser(path)
    name = parser.parse_header()['map_name'].removeprefix('de_')
    ox, oy, scale = overview[name]
    events = dict(parser.parse_events(['round_freeze_end', 'round_end']))
    ends = sorted(events['round_end'].tick)
    ticks = [i for start in sorted(events['round_freeze_end'].tick)
             for i in range(start, min((e for e in ends if e > start), default=start), 6)]
    df = parser.parse_ticks(['X','Y','Z','is_alive','velocity_Z'], ticks=ticks)
    d = df[df.is_alive & (abs(df.velocity_Z) < 1)]
    samples.setdefault(name, []).append(np.array([500*(d.X-ox)/1024/scale, 500*(oy-d.Y)/1024/scale, d.Z]).T)

out = {}
for name, arrays in samples.items():
    xyz = np.concatenate(arrays)
    keys = (xyz[:,1]//4*125 + xyz[:,0]//4).astype(int)
    heights = xyz[:,2].round().astype(int)
    values, counts = np.unique(keys, return_counts=True)
    by_cell = np.split(heights[np.argsort(keys)], np.cumsum(counts)[:-1])
    out[name] = [[int(k), len(z), int(np.median(z))] for k, z in zip(values, by_cell)
                 if len(z) > 12 and np.std(z) < 6]
print(json.dumps(out))
