"""python scripts/aggregate-deaths.py path/to/map*.json > docs/demo-deaths.json"""
import json, sys

data = {}
for path in sorted(sys.argv[1:]):
    with open(path) as f:
        d = json.load(f)
    row = data.setdefault(d['map'], dict(sources=[], hist=[0]*25, rounds=0, trades=0, kills=0))
    row['sources'].append(d['source'])
    for kills in d['rounds']:
        if len(kills)>9:  # warmup or restart spanning more than one live round
            continue
        row['rounds'] += 1
        for x,y,trade in kills:
            assert 0<=x<500 and 0<=y<500
            row['hist'][x//100+5*(y//100)] += 1
            row['kills'] += 1
            row['trades'] += trade
print(json.dumps(data, indent=2))
