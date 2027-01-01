"""Measure local routing costs and eye-height apertures, using local Awpy data only."""
import json
from pathlib import Path
import sys
import base64

import numpy as np
from awpy import NavMesh
from visibility import Sight, TILES, pack

def travel(sight, mesh, grid):
    ids = grid[:,0].astype(int)
    centres = grid[:,1:4] * sight.scale + sight.offset
    areas = mesh.find_areas(centres)
    z = dict(mesh.areas.select("area_id","centroid_z").iter_rows())
    exits = {a: set(mesh.neighbors(a)) | {a} for a in set(areas) if a is not None}
    # One simulator stride can span several narrow nav polygons.
    near = {a: set().union(*(exits.get(b,{b}) for b in targets)) for a,targets in exits.items()}
    at = dict(zip(ids,areas))
    result = np.zeros(max(ids)+1,dtype=np.uint16)
    for i,a,p in zip(ids,areas,centres):
        if a is None or abs(z[a] - p[2]) > 64:
            result[i] = 256
            continue
        for bit,d in enumerate((1,125,-1,-125,126,124,-126,-124)):
            if i+d in at and at[i+d] not in near[a]:
                result[i] |= 1<<bit
    return pack(result)

def refine(sight, grid, masks):
    # Re-test only tiles with an existing eye-height collision. Keep the
    # parent if the sub-probes miss all four quadrants (thin geometry).
    cells,tiles=np.nonzero((masks[grid[:,0].astype(int)] & 0x78)!=0)
    mid=grid[cells,1:4]+TILES[tiles]
    samples=mid[:,None,:]+np.array([[x,y,0] for y in (-.25,.25) for x in (-.25,.25)])
    hit=sight.blocked(samples+[0,0,45],samples+[0,0,75.01])
    for h in (45,50,56,60,64,69,75):
        p=samples+[0,0,h]
        for s in (-1,1):
            delta=[.262,.262*s,0]
            hit |= sight.blocked(p-delta,p+delta)
    q=hit.astype(int) @ np.array([1,2,4,8])
    data=bytearray()
    last=0
    for i,k,b in zip(grid[cells,0].astype(int),tiles,q):
        if b in (0,15):
            continue
        diff=int(i-last)
        while diff>=128:
            data.append(128|(diff&127))
            diff>>=7
        data.extend((diff,(int(k)<<4)|int(b)))
        last=i
    return base64.b64encode(data).decode()

def unpack(text):
    masks = np.zeros(31250*16, np.uint16)
    raw=iter(base64.b64decode(text))
    pos=0
    for lo in raw:
        bits=lo+(next(raw)<<8)
        n=shift=0
        while True:
            byte=next(raw)
            n|=(byte&127)<<shift
            if byte<128:
                break
            shift+=7
        masks[pos:pos+n]=bits
        pos+=n
    return masks.reshape(-1,16)

root=Path(__file__).resolve().parents[1]/"src/lib/occlusion"
output={}
for name,rows in map(json.loads,sys.stdin):
    grid=np.array(rows)
    sight=Sight(Path(sys.argv[1]),name)
    key='dust2' if name=='Dust' else name.lower()
    nav=NavMesh(Path(sys.argv[2])/f"de_{key}.nav")
    masks=unpack(json.loads((root/(name+".json")).read_text())[0])
    output[name]=[travel(sight,nav,grid), refine(sight,grid,masks)]
    print(name,len(rows),*[len(p) for p in output[name]],file=sys.stderr,flush=True)
print(json.dumps(output,separators=(',',':')))
