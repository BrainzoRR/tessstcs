"""Read the occupied spawn slots at freeze end from a local demo."""
import json, sys
from collections import Counter
from demoparser2 import DemoParser
from overview import overview

parser = DemoParser(sys.argv[1])
m = parser.parse_header()['map_name'].removeprefix('de_')
ox, oy, scale = overview[m]
ticks = parser.parse_event('round_freeze_end').tick.tolist()
players = parser.parse_ticks(['X','Y','team_num','is_alive'], ticks=ticks)
slots = {}
for k, n in [('T',2),('CT',3)]:
    rows = players[players.is_alive & (players.team_num == n)]
    slots[k] = [p for p, count in Counter(
        (round(500*(x-ox)/1024/scale), round(500*(oy-y)/1024/scale))
        for x,y in zip(rows.X, rows.Y)).most_common() if count > 1]
print(json.dumps(dict(source=sys.argv[2], **slots)))
