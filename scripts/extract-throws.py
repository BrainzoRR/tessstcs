"""python scripts/extract-throws.py dir/map.dem path/in/dataset > map.json
Requires demoparser2 and pandas. Run once per source. Only binds release and
detonation events in the same live round and to the same projectile owner.
"""
import json, sys, hashlib, math, bisect
from demoparser2 import DemoParser

overview = { # Valve resource/overviews/de_*.txt
    "mirage":(-3230,1713,5),"inferno":(-2087,3870,4.9),"dust2":(-2476,3239,4.4),
    "nuke":(-3453,2887,7),"ancient":(-2953,2164,5),"overpass":(-4831,1781,5.2),
    "anubis":(-2796,3328,5.22),"cache":(-2000,3250,5.5)
}
names = {"flashbang_detonate":"flash","smokegrenade_detonate":"smoke",
         "inferno_startburn":"molotov","hegrenade_detonate":"he"}
weapons = {"flashbang":"flash","smokegrenade":"smoke","molotov":"molotov","incgrenade":"molotov","hegrenade":"he"}
path, source = sys.argv[1:3]
parser = DemoParser(path)
m = parser.parse_header()['map_name'].removeprefix('de_')
ox,oy,scale = overview[m]
def xy(x,y):
    return [round(500*(x-ox)/1024/scale),round(500*(oy-y)/1024/scale)]
events = dict(parser.parse_events([*names,'weapon_fire','round_freeze_end','round_end'],player=['team_num','X','Y','Z']))
starts = sorted(events['round_freeze_end'].tick)
ends = sorted(events['round_end'].tick)
release = {}
for row in events['weapon_fire'].itertuples():
    k=weapons.get(row.weapon.removeprefix('weapon_'))
    if k and row.user_team_num in (2,3):
        release.setdefault((row.user_steamid,k),[]).append(row)
points=parser.parse_grenades().dropna(subset=['x','y','z'])
points=points[points.grenade_type.str.endswith('Projectile')]
tracks={str(who):df.sort_values('tick') for who,df in points.groupby('steamid')}
out=[]
for event,k in names.items():
    if event not in events: continue
    for end in events[event].itertuples():
        rd = bisect.bisect_right(starts,end.tick)
        if not rd or bisect.bisect_left(ends,end.tick)!=bisect.bisect_left(ends,starts[rd-1]): continue
        fire=next((x for x in reversed(release.get((end.user_steamid,k),[])) if starts[rd-1]<=x.tick<end.tick-12),None)
        if not fire or end.tick-fire.tick>64*9: continue
        track=tracks.get(str(end.user_steamid))
        if track is None: continue
        pts=track.iloc[track.tick.searchsorted(fire.tick):track.tick.searchsorted(end.tick+1)]
        if k!='molotov': pts=pts[pts.grenade_entity_id==end.entityid]
        else: pts=pts[pts.grenade_type=='CMolotovProjectile']
        if len(pts)<8: continue
        pts=pts[pts.grenade_entity_id==pts.grenade_entity_id.iloc[-1]]
        a=pts.iloc[0]
        if a.tick-fire.tick>16 or math.hypot(a.x-fire.user_X,a.y-fire.user_Y)>150: continue
        if not any(math.hypot(p.x-end.x,p.y-end.y)<75 for p in pts.tail(8).itertuples()):continue
        origin=xy(fire.user_X,fire.user_Y)
        landing=xy(end.x,end.y)
        if min(*origin,*landing)<0 or max(*origin,*landing)>500:continue
        lower=m=='nuke' and fire.user_Z < -495
        if m=='nuke' and lower!=(end.z < -495):continue
        arc=[]
        for i in range(1,6):
            p=pts.iloc[max(0,pts.tick.searchsorted(round(a.tick+(end.tick-a.tick)*i/6))-1)]
            arc.extend(xy(p.x,p.y))
        out.append([k, int(fire.user_team_num), int(lower),*origin,*landing,
                    round((end.tick-a.tick)/64,2),round((fire.tick-starts[rd-1])/64),rd,int(end.tick),*arc])
with open(path,'rb') as f: digest=hashlib.file_digest(f,'sha256').hexdigest()
print(json.dumps(dict(map="Dust" if m=="dust2" else m.title(),source=source,sha256=digest,throws=out),separators=(',',':')))
