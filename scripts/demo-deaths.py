"""Aggregate live-round deaths and 5s refrags from one demoparser2 demo."""
import sys, json
from demoparser2 import DemoParser
from overview import overview

parser = DemoParser(sys.argv[1])
m = parser.parse_header()['map_name'].removeprefix('de_')
ox, oy, scale = overview[m]
events = dict(parser.parse_events(['player_death','round_freeze_end','round_end'],player=['team_num','X','Y']))
ends = sorted(events['round_end'].tick)
deaths = events['player_death'].sort_values('tick')
result = []
for start in sorted(events['round_freeze_end'].tick):
    end = next((t for t in ends if t > start), None)
    if not end:
        continue
    recent = {}
    points = []
    for e in deaths[(deaths.tick >= start) & (deaths.tick <= end)].itertuples():
        if {e.user_team_num, e.attacker_team_num} != {2,3}:
            continue
        x, y = round(500*(e.user_X-ox)/1024/scale),round(500*(oy-e.user_Y)/1024/scale)
        points.append([x, y, int(e.tick-recent.get(e.user_steamid,-9999) <= 320)])
        recent[e.attacker_steamid] = e.tick
    result.append(points)
print(json.dumps(dict(map="Dust" if m=="dust2" else m.title(), source=sys.argv[2], rounds=result)))
