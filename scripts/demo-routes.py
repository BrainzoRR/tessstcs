"""Extract anonymous 5-second routes from a local CS2 demo, for route-profiles.mjs."""
import json
import sys
from demoparser2 import DemoParser
from overview import overview

parser = DemoParser(sys.argv[1])
m = parser.parse_header()['map_name'].removeprefix('de_')
ox, oy, scale = overview[m]
events = dict(parser.parse_events(['round_freeze_end', 'round_end', 'bomb_planted']))
starts = sorted(events['round_freeze_end'].tick)
ends = sorted(events['round_end'].tick)
plants = sorted(events['bomb_planted'].tick) if 'bomb_planted' in events else []
rounds = []
ticks = []
for i, a in enumerate(starts):
    end = next((e for e in ends if e > a), None)
    if not end or end-a < 64*5 or end-a > 64*156 or (i+1<len(starts) and starts[i+1]<end):
        continue
    planted = next((t for t in plants if a<t<end), None)
    samples = list(range(a, end, 320))
    rounds.append((samples, None if planted is None else round((planted-a)/64, 1)))
    ticks.extend(samples)

df = parser.parse_ticks(['X','Y','Z','team_num','is_alive'],ticks=ticks)
by_tick = {}
for p in df.itertuples():
    if not p.is_alive or p.team_num not in (2,3):
        continue
    x,y=round(500*(p.X-ox)/1024/scale),round(500*(oy-p.Y)/1024/scale)
    if not (0<x<500 and 0<y<500):
        continue
    by_tick.setdefault(p.tick,{})[p.steamid]=[p.team_num, x,y,round(p.Z)]
out=[]
for samples, planted in rounds:
    roster = by_tick.get(samples[0],{})
    if any(sum(v[0]==side for v in roster.values())!=5 for side in [2,3]):
        continue
    out.append(dict(plant=planted,paths=[[by_tick.get(t,{}).get(player) for t in samples] for player in roster]))
print(json.dumps(dict(map="Dust" if m=="dust2" else m.title(), source=sys.argv[2], rounds=out),separators=(',',':')))
