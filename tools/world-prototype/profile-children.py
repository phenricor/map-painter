"""Inclusive time of the direct children of a function in a V8 .cpuprofile.
Usage: python3 profile-children.py <dir|file> <functionName>"""
import json, os, sys
from collections import defaultdict
path = sys.argv[1]
if os.path.isdir(path):
    path = max((os.path.join(path, f) for f in os.listdir(path)), key=os.path.getsize)
target = sys.argv[2]
prof = json.load(open(path))
nodes = {n['id']: n for n in prof['nodes']}
dt = defaultdict(float)
for sid, d in zip(prof['samples'], prof['timeDeltas']):
    dt[sid] += d / 1000.0
def total(nid):
    return dt[nid] + sum(total(c) for c in nodes[nid].get('children', []))
out = defaultdict(float)
for n in prof['nodes']:
    if n['callFrame']['functionName'] == target:
        out['(self)'] += dt[n['id']]
        for c in n.get('children', []):
            cf = nodes[c]['callFrame']
            out[f"{cf['functionName'] or '(anon)'}:{cf['lineNumber'] + 1}"] += total(c)
for k, v in sorted(out.items(), key=lambda x: -x[1])[:20]:
    print(f'{k:40} {v / 1000:6.2f} s')
