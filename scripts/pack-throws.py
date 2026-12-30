"""Append extractions to the v5 catalogue, retaining stable recording order."""
import json,sys,collections,pathlib
base=pathlib.Path("src/lib")
original=json.loads((base/"throws.json").read_text())
out=base/"demo-data"
out.mkdir(exist_ok=True)
data={k:json.loads(f.read_text()) if (f:=out/(k+".json")).exists() else [] for k in original}
for rows in data.values():
 for rec in rows:
  if "paths" in rec:rec["throws"]=json.loads(rec.pop("paths"))
seen={r['sha256'] for r in list(original.values())+sum(data.values(),[])}
for p in sorted(pathlib.Path(sys.argv[1]).glob('*.json')):
 r=json.loads(p.read_text())
 if r["sha256"] in seen:continue
 assert r["map"] in original and r["source"].startswith("demos/")
 assert len(r["throws"])>40 and all(len(row)==21 and row[7]>0 for row in r["throws"])
 seen.add(r["sha256"])
 data[r.pop("map")].append(r)
for k,records in data.items():
 # Defer parsing the trajectories until the map is used. This also keeps
 # TypeScript from inferring thousands of large literal array types.
 packed=[dict(source=r["source"],sha256=r["sha256"],paths=json.dumps(r["throws"],separators=(',',':'))) for r in records]
 (out/(k+".json")).write_text(json.dumps(packed,separators=(',',':'))+"\n")
 print(k,1+len(records),sum(len(r['throws']) for r in records+[original[k]]))
