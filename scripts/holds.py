"""Extract representative joint CT formations at 15s from clean-v1 (2026)."""
import itertools
import json
from pathlib import Path
import sys

import duckdb
import numpy as np
from overview import overview

db = duckdb.connect()
db.execute("set threads=2")
for name in ("positions", "maps", "rounds"):
    db.read_parquet(str(Path(sys.argv[1]) / (name + ".parquet"))).create_view(name)
result = {}
# Match five unordered points by minimum total distance. Cluster joint positions,
# then keep an observed round nearest each centre, never an averaged point in a wall.
orders = np.array(list(itertools.permutations(range(5))))
for key, (ox, oy, scale) in overview.items():
    rows = db.execute("""
        select list([p.x,p.y,p.z] order by p.steamid) from positions p
        join maps m using(map_uid) join rounds r using(map_uid,real_round)
        where p.map_name=? and m.year=2026 and m.legal and not m.ambiguous
          and p.side='ct' and p.t=15 and p.alive and ct_n=5 and t_n=5 and ct_eq>=4300
          and isfinite(p.x+p.y+p.z)
        group by map_uid,real_round having count(distinct p.steamid)=5 and count(*)=5
        order by map_uid,real_round
    """, ['de_'+key]).fetchall()
    points = np.array([r[0] for r in rows], dtype=float)
    points[:,:,0] = (points[:,:,0]-ox)*500/(scale*1024)
    points[:,:,1] = (oy-points[:,:,1])*500/(scale*1024)
    points[:,:,2] = (points[:,:,2] < -495)*85 if key=='nuke' else 0
    points = points[((points>=0)&(points<=499)).all(axis=(1,2))]
    centres = points[np.linspace(0,len(points)-1,6,dtype=int)]
    for iteration in range(5):
        losses, sequences = [], []
        for c in centres:
            d = ((points[:,None,:,:]-c[:,None,:])**2).sum(axis=3)
            costs = sum(d[:,i,orders[:,i]] for i in range(5))
            losses.append(costs.min(axis=1))
            sequences.append(orders[costs.argmin(axis=1)])
        cluster = np.argmin(losses,axis=0)
        for i in range(6):
            members = np.where(cluster==i)[0]
            if len(members):
                centres[i] = points[members[:,None],sequences[i][members]].mean(axis=0)
    groups=[]
    for i, loss in enumerate(losses):
        members=np.where(cluster==i)[0]
        if len(members):
            best=members[loss[members].argmin()]
            sample=points[best].round().astype(int)
            sample[:,2]//=85
            groups.append(dict(n=len(members),spots=sample.tolist()))
    result[key.title().replace('Dust2','Dust')]=groups
print(json.dumps(result, separators=(',',':')))
