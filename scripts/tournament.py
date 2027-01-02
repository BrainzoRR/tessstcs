"""Build anonymous CS2 tournament profiles from weyoung-open-lab clean-v1."""
from collections import Counter
import json
from pathlib import Path
import sys

import duckdb
import numpy as np
from overview import overview

data, out = map(Path, sys.argv[1:])
out.mkdir(exist_ok=True, parents=True)
db = duckdb.connect()
db.execute("set threads=2")
db.execute("set memory_limit='1800MB'")
for name in ("maps", "positions", "events", "utility", "rounds", "tracks_index"):
    db.read_parquet(str(data / (name + ".parquet"))).create_view(name)
tracks = np.load(data / "tracks.npy", mmap_mode="r")
db.execute("""
create temp table valid as
select map_name,map_uid,real_round,ct_team,row as track,
       (bomb_plant-freeze_end)/64 as plant, ("end"-freeze_end)/64 as duration
from maps join tracks_index using(map_uid) join rounds using(map_uid,real_round)
where year=2026 and legal and not ambiguous and ct_n=5 and t_n=5 and ct_team in (1,2)
  and n_steps between 10 and 160
""")

def query(sql):
    return db.execute(sql).fetchall()

def extract(key):
    ox, oy, scale = overview[key]
    unit = 1024 * scale / 500
    nuke = key == "nuke"
    def pixel(x, y):
        return round((x-ox)/unit), round((oy-y)/unit)
    db.execute(f"""create or replace temp table games as
        select * from valid where map_name='de_{key}'""")
    games, rounds = query("select count(distinct map_uid), count(*) from games")[0]
    db.execute(f"""create or replace temp table shots as
        select map_uid,real_round,steamid,upper(side) as team,t,plant,
               (x-({ox}))/{unit} as u,({oy}-y)/{unit} as v,z,
               (z < -495 and {nuke})::int as floor_id
        from positions join games using(map_uid,real_round)
        where alive and t<=duration and isfinite(x+y+z)
        and u between 0 and 499 and v between 0 and 499""")
    result = dict(maps=games, rounds=rounds, positions=query("select count(*) from shots")[0][0])
    for side in ("CT", "T"):
        team = result[side] = {}
        # A stack in a single sector counts as one arrival for that round.
        team["arrivals"] = query(f"""
          with visits as (
            select map_uid,real_round,(floor(u/16)*16+8)::int x,
              (floor(v/16)*16+8)::int y,floor_id,min(t) as first_seen
            from shots where team='{side}' and (plant is null or t<plant)
            group by 1,2,3,4,5)
          select x,y,floor_id,count(*) n,quantile_disc(first_seen,.25),
            quantile_disc(first_seen,.5),quantile_disc(first_seen,.75)
          from visits group by 1,2,3 having n>=10 order by n desc,1,2,3 limit 250""")
        db.execute(f"""create or replace temp table cells as
          select map_uid,real_round,steamid,t,plant,
            [(floor(u/20)*20+10)::int,(floor(v/20)*20+10)::int,floor_id] as cell
          from shots where team='{side}'""")
        team["lines"] = [[n]+line for n,line in query("""
          with paths as (
            select map_uid,real_round,steamid,
              first(cell) filter(t=15) as a,first(cell) filter(t=30) as b,
              first(cell) filter(t=55) as c
            from cells where plant is null or t<plant group by 1,2,3)
          select count(*) as n,list_concat(a,b,if(b is null,null,c)) as path
          from paths where a is not null group by 2 order by n desc,path limit 140""")]
        team["post"] = [[n]+cell for n,cell in query("""
          select count(*) n,cell from cells where t between plant and plant+15
          group by 2 order by n desc,cell limit 40""")]
        gap, pause, rotation = query(f"""
          with pre as (select * from shots where team='{side}' and (plant is null or t<plant)),
          nearby as (
            select a.map_uid,a.real_round,a.t,a.steamid,min(sqrt((a.u-b.u)^2+(a.v-b.v)^2)) as gap
            from pre a join pre b using(map_uid,real_round,t)
            where a.steamid!=b.steamid and abs(a.z-b.z)<100 group by 1,2,3,4),
          steps as (
            select sqrt((a.u-b.u)^2+(a.v-b.v)^2) as delta from pre a
            join pre b using(map_uid,real_round,steamid) where b.t=a.t+5)
          select (select median(gap) from nearby),avg((delta<10)::int),
             median(delta) filter(delta>42) from steps""")[0]
        team.update(spacing=round(gap),pause=round(pause,3),rotation=round(rotation))
        # Track column 2 is yaw, not elevation. Only take XY of live freeze-end slots.
        spawns = Counter()
        for row, ct in query("select track,ct_team from games order by track"):
            i = 0 if (ct == 1) == (side == "CT") else 5
            for x,y,_,alive in tracks[row,0,i:i+5]:
                if alive == 1 and np.isfinite(x+y):
                    spawns[pixel(float(x),float(y))] += 1
        team["spawns"] = [p for p,n in spawns.most_common(16) if n>=10]
        # Direct early duels only. On Nuke the kill table lacks floor
        # information, so retain the existing deck-aware angle profiles.
        team["duels"] = []
        if not nuke:
            angles, snipers = Counter(), Counter()
            for ax,ay,vx,vy,weapon in query(f"""
              select ax,ay,vx,vy,weapon from events join games using(map_uid,real_round)
              where type='kill' and not post_end and not thrusmoke and penetrated=0
                and time between 1 and 42 and (plant is null or time<plant)
                and isfinite(ax+ay+vx+vy) and a_slot between 0 and 9 and v_slot between 0 and 9
                and (a_slot<5)!=(v_slot<5) and (ct_team=if(a_slot<5,1,2))={side=='CT'}
                and weapon not in ('hegrenade','inferno','knife')"""):
                pair = tuple(8*(v//8)+4 for v in (*pixel(ax,ay),*pixel(vx,vy)))
                if min(pair)<0 or max(pair)>=500: continue
                angles[pair] += 1
                if weapon == 'awp': snipers[pair] += 1
            team["duels"] = [[x,y,0,u,v,n,snipers[(x,y,u,v)]]
              for (x,y,u,v),n in sorted(angles.items(),key=lambda item:(-item[1],item[0]))[:180] if n>=2]

    # Representative observed throw per pair of sectors. No recorded bounce
    # path is present. Retain the match, round and actual release timestamp.
    result["throws"] = []
    result["utility"] = query("select count(*) from utility join games using(map_uid,real_round)")[0][0]
    # clean-v1 HE t_start is often 6.609 s after the verified release.
    # Keep both measured XY points but use the standard HE fuse in flight.
    rows = query(f"""
      with raw as (select map_uid,real_round,steamid,type,t_throw,if(type='he',1.609375,t_start-t_throw) as flight,
         (ct_team=if(slot<5,1,2))::int as ct,(x0-({ox}))/{unit} as a,({oy}-y0)/{unit} as b,
         (x-({ox}))/{unit} as c,({oy}-y)/{unit} as d,(z< -495 and {nuke})::int as deck
         from utility join games using(map_uid,real_round)
         where t_throw between 0 and duration and isfinite(x+y+z+x0+y0)
         and flight between .35 and 4 and slot between 0 and 9 and type in ('flash','smoke','he','molotov')
         and least(a,b,c,d)>0 and greatest(a,b,c,d)<499),
      filtered as (
         select * from raw where (a-c)^2+(b-d)^2 between 144 and 32400
           and (not {nuke} or exists (select 1 from shots s where s.map_uid=raw.map_uid
             and s.real_round=raw.real_round and s.steamid=raw.steamid and abs(s.t-t_throw)<=3
             and floor_id=deck and (s.u-a)^2+(s.v-b)^2<400))),
      grouped as (
         select *,count(*) over w as n,row_number() over
           (w order by map_uid desc,real_round,t_throw,steamid) as r
         from filtered window w as
           (partition by type,ct,deck,floor(a/24),floor(b/24),floor(c/16),floor(d/16)))
      select type,ct,deck,round(a)::int,round(b)::int,round(c)::int,round(d)::int,
             round(flight::double,3),round(t_throw::double,3),real_round,split_part(map_uid,'_',1)::int,n
      from grouped where r=1 qualify row_number() over (partition by type,ct
        order by n desc,map_uid desc,real_round,t_throw,steamid)<=60
      order by type,ct,n desc,map_uid,real_round,t_throw,steamid""")
    result["throws"] = rows
    return result

for key in overview:
    name = "Dust" if key=="dust2" else key.title()
    result = extract(key)
    (out/(name+".json")).write_text(json.dumps(result,separators=(",",":"))+"\n")
    print(name,result["maps"],result["rounds"],len(result["throws"]),len(result["CT"]["duels"]),flush=True)

# Names are only needed for references selected for the lineup browser.
selected = {t[10] for path in out.glob("*.json") if path.stem != "matches"
            for t in json.loads(path.read_text())["throws"]}
names = {int(match):[a,b,event] for match,a,b,event in query("""
  select distinct match_id,team1_slug,team2_slug,event_name from maps
  where legal and not ambiguous and year=2026 order by 1,2,3,4""")
  if int(match) in selected}
(out/"matches.json").write_text(json.dumps(names,separators=(",",":"))+"\n")
