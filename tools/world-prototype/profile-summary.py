"""Summarise a V8 .cpuprofile: inclusive time per engine system function (the callees of stepInPlace) and top self time.
Usage: python3 profile-summary.py <file.cpuprofile> [<file.cpuprofile> ...]   (picks the largest file if given a dir)
"""
import json, os, sys
from collections import defaultdict

SYSTEMS = ['aiMonthly', 'diplomacyMonthly', 'congressMonthly', 'warsMonthly', 'economyCycles', 'computeEconomy',
           'opportunitiesMonthly', 'politicsMonthly', 'parliamentMonthly', 'charactersMonthly', 'promisesMonthly',
           'techYearly', 'exteriorYearly', 'nationsYearly', 'scriptedEventsMonthly', 'ambitionsMonthly',
           'directorMonthly', 'expirePending', 'chronicleYearly', 'prestigeYearly', 'recalcTiers', 'worldSummary',
           'stepInPlace', 'invalidate']

for path in sys.argv[1:]:
    if os.path.isdir(path):
        path = max((os.path.join(path, f) for f in os.listdir(path)), key=os.path.getsize)
    prof = json.load(open(path))
    nodes = {n['id']: n for n in prof['nodes']}
    dt = defaultdict(float)
    for sid, d in zip(prof['samples'], prof['timeDeltas']):
        dt[sid] += d / 1000.0  # ms
    parent = {}
    for n in prof['nodes']:
        for c in n.get('children', []):
            parent[c] = n['id']

    def name(n):
        cf = n['callFrame']
        return cf['functionName'] or '(anon)', os.path.basename(cf['url'] or '')

    self_t = defaultdict(float)
    incl = defaultdict(float)
    for nid, t in dt.items():
        fn, f = name(nodes[nid])
        self_t[(fn, f)] += t
        seen = set()
        cur = nid
        while cur is not None:
            fn2, _ = name(nodes[cur])
            if fn2 in SYSTEMS and fn2 not in seen:
                incl[fn2] += t
                seen.add(fn2)
            cur = parent.get(cur)
    step = incl.get('stepInPlace', 0) or 1
    print(f'== {path}\n stepInPlace total {step / 1000:.1f} s')
    for fn, t in sorted(incl.items(), key=lambda x: -x[1]):
        if fn != 'stepInPlace' and t / step >= 0.01:
            print(f'  {fn:24} {t / 1000:7.1f} s  {100 * t / step:5.1f}%')
    print(' top self time:')
    for (fn, f), t in sorted(self_t.items(), key=lambda x: -x[1])[:15]:
        print(f'  {fn:32} {f:22} {t / 1000:6.1f} s  {100 * t / step:5.1f}%')
