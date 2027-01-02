"""Aggregate 2026 weyoung-open-lab clean-v1 rounds. Pass the parquet directory."""
import json
from pathlib import Path
import sys
import duckdb

db = duckdb.connect()
db.execute("set threads=2")
for name in ("maps", "rounds", "events"):
    db.read_parquet(str(Path(sys.argv[1]) / (name + ".parquet"))).create_view(name)
result = {}
for m, buy, n, first, plant, rate, ct in db.execute("""
with k as (
 select map_uid,real_round,min(time) first_k from events
 where type='kill' and not post_end and time>0 group by 1,2
), r as (
 select map_name, case when pistol then 'pistol'
  when t_eq<1600 then 'eco' when t_eq<3900 then 'force' else 'full' end as buy,
 case when pistol then 'pistol' when ct_eq<1600 then 'eco' when ct_eq<4300 then 'force' else 'full' end defense,
 first_k, (bomb_plant-freeze_end)/64 as plant, winner_side
 from maps join rounds using(map_uid) left join k using(map_uid,real_round)
 where legal and not ambiguous and year=2026 and ct_n=5 and t_n=5
 and winner_side in ('ct','t') and ("end"-freeze_end)/64 between 10 and 160
)
select map_name,category,count(*),quantile_disc(first_k,[0.1,0.5,0.9]),
 quantile_disc(plant,[0.1,0.5,0.9]),count(plant)/count(*),avg((winner_side='ct')::int)
from r, unnest([buy, 'CT-'||defense, buy||'-'||defense]) as c(category)
where category not in ('eco-eco','force-force','force-eco','eco-force')
group by 1,2 having count(plant)>0 order by 1,2
""").fetchall():
    name = m.removeprefix('de_').title().replace('Dust2','Dust')
    if name not in 'Ancient Anubis Cache Dust Inferno Mirage Nuke Overpass'.split():
        continue
    def times(q):
        return [round(x, 1) for x in q]
    result.setdefault(name, {})[buy] = dict(n=n, first=times(first), plant=times(plant),
                                           rate=round(rate, 3), ct=round(ct, 3))
print(json.dumps(result, indent=2))
