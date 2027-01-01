"""Anonymous stationary positions and view angles from a local demo."""
import json, sys, math
from demoparser2 import DemoParser
from overview import overview

parser=DemoParser(sys.argv[1])
m=parser.parse_header()['map_name'].removeprefix('de_')
ox,oy,scale=overview[m]
events=dict(parser.parse_events(["round_freeze_end","round_end"]))
ticks=[]
for start in events["round_freeze_end"].tick:
    end=next((x for x in events["round_end"].tick if x>start),start)
    if 64*7 < end-start <= 64*156:
        ticks.extend(range(start+64*6,end,64))
df=parser.parse_ticks(["X","Y","Z","yaw","active_weapon_name","team_num","is_alive"],ticks=ticks)
last={}
out=[]
for p in df.itertuples():
    if not p.is_alive or p.team_num not in (2,3) or not p.active_weapon_name:
        continue
    prev=last.get(p.steamid)
    last[p.steamid]=p
    if not prev or p.tick-prev.tick!=64 or math.dist((p.X,p.Y,p.Z),(prev.X,prev.Y,prev.Z))>52:
        continue
    if math.cos(math.radians(p.yaw-prev.yaw))<0.92:
        continue
    gun=p.active_weapon_name.lower()
    if any(w in gun for w in ('knife','grenade','flash','smoke','molotov','c4')):
        continue
    out.append([p.team_num,round((p.X-ox)*500/1024/scale),round((oy-p.Y)*500/1024/scale),round(p.Z),round(-p.yaw),int("awp" in gun)])
print(json.dumps(dict(map="Dust" if m=="dust2" else m.title(),source=sys.argv[2],observations=out),separators=(',',':')))
