#!/usr/bin/env python3
"""One-off (spec 0.30.0 AMB-14): converts the old DSL ambitions (milestones) into field × area ambitions, writes
areas.json (the historical areas their claims named) and rewrites ambitions/*.json. Run from packages/content:
    python3 -I scripts/convert-ambitions-0300.py
It reads the old files from git (HEAD~ when they were already converted is not supported: run once)."""
import collections
import glob
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
provs = json.load(open('map/provinces.json'))
owner = {p['id']: p['owner'] for p in provs}
capital = {p['capitalOf']: p['id'] for p in provs if p.get('capitalOf')}
zone = {p['id']: p.get('seaZone') for p in provs}
adj = json.load(open('map/adjacency.json'))
subreg = {k: v[0] for k, v in json.load(open('map/province-regions.json'))['provinces'].items()}
continent = {k: v[1] for k, v in json.load(open('map/province-regions.json'))['provinces'].items()}
trade = json.load(open('trade-regions.json'))['regions']
zone_trade = {z: r['id'] for r in trade for z in r['zones']}
nations = {n['id'] for n in json.load(open('nations.json'))}
by_state = collections.defaultdict(list)
for p in provs:
    by_state[p['owner']].append(p['id'])
tier = {}
for f in glob.glob('states/*.json'):
    d = json.load(open(f))
    for s in (d if isinstance(d, list) else [d]):
        tier[s['id']] = s['tier']


def trade_of_state(sid):
    """the trade region of a state's coast: the capital's zone, else the most common zone of its ports, else the
    nearest port by land"""
    cap = capital.get(sid)
    if cap and zone.get(cap):
        return zone_trade[zone[cap]]
    zs = collections.Counter(zone_trade[zone[p]] for p in by_state[sid] if zone.get(p))
    if zs:
        return zs.most_common(1)[0][0]
    start = cap or (by_state[sid][0] if by_state[sid] else None)
    if not start:
        return 'north_sea'
    seen, q = {start}, [start]
    while q:
        nq = []
        for x in sorted(q):
            if zone.get(x):
                return zone_trade[zone[x]]
            for n in adj.get(x, []):
                if n not in seen:
                    seen.add(n)
                    nq.append(n)
        q = nq
    return 'north_sea'


areas = {}


def area_for(pids, aid, name):
    regs = sorted({subreg.get(p) for p in pids if subreg.get(p)})
    if len(regs) == 1:
        return {'scale': 'subregion', 'id': regs[0]}
    areas[aid] = {'id': aid, 'name': name, 'provinces': sorted(set(pids))}
    return {'scale': 'area', 'id': aid}


def provinces_in(c):
    s = json.dumps(c)
    out = []
    for tok in s.replace('"', ' ').replace(',', ' ').replace(']', ' ').replace('[', ' ').split():
        if tok.startswith('PROV_'):
            out.append(tok)
    return out


def walk(c, sid, out, title):
    if not (isinstance(c, list) and c and isinstance(c[0], str)):
        return
    op = c[0]
    if op in ('and', 'or'):
        for x in c[1:]:
            walk(x, sid, out, title)
        return
    if op in ('owns', 'ownsAll', 'controls', 'ownsShare', 'provinceCount'):
        ps = [p for p in provinces_in(c) if p in owner]
        if ps:
            mine = all(owner[p] == sid for p in ps)
            out.append(('territorial', 'keep' if mine else 'gain', ps, title))
    elif op == 'formed' and len(c) > 1 and c[1] in nations:
        out.append(('territorial', 'gain', ('nation', c[1]), title))
    elif op == 'relations' and len(c) > 2:
        other = c[2] if c[1] in (sid, '$THIS') else c[1]
        if isinstance(other, str) and len(other) == 3 and other != sid:
            out.append(('influence', 'gain', [other], title))
    elif op == 'treaty' and len(c) > 3:
        t = c[3]
        others = [x for x in c[1:3] if isinstance(x, str) and len(x) == 3 and x != sid]
        if t == 'customs_union':
            out.append(('commercial', 'gain', None, title))
        elif others:
            out.append(('influence', 'gain', others, title))
    elif op == 'vassalOf' and len(c) > 2:
        if c[1] in (sid, '$THIS'):
            out.append(('territorial', 'keep', by_state[sid], title))
        elif isinstance(c[1], str) and len(c[1]) == 3:
            out.append(('influence', 'gain', [c[1]], title))
    elif op == 'independent':
        out.append(('territorial', 'keep', by_state[sid], title))
    elif op == 'colonyCount':
        out.append(('colonial', 'gain', None, title))
    elif op == 'prestigeRank':
        out.append(('ascent', 'gain', None, title))
    elif op in ('gte', 'gt'):
        s = json.dumps(c)
        if 'navy' in s:
            out.append(('naval', 'gain', None, title))
        else:
            for x in c[1:]:
                walk(x, sid, out, title)


PRIO = {('territorial', 'gain'): 0, ('influence', 'gain'): 1, ('naval', 'gain'): 2, ('commercial', 'gain'): 3, ('colonial', 'gain'): 4, ('ascent', 'gain'): 5, ('territorial', 'keep'): 6}
RISE_THEMES = {'industrialization', 'reform'}
dropped = []


def convert(d):
    sid = d['state']
    comps = []
    for m in d['milestones']:
        walk(m['condition'], sid, comps, m['title'])
    pretext = 'dynastic' if 'dynastic' in d['themes'] else 'religious' if 'religion' in d['themes'] else 'ethnic' if 'unification' in d['themes'] else None
    disp = {k: d['strategy'][k] for k in ('expand', 'industrialize', 'reform', 'riskTolerance')}
    picks = []
    seen = set()
    for f, v, ps, t in sorted(comps, key=lambda c: PRIO[(c[0], c[1])]):
        if (f, v) in seen:
            # merge the provinces of every claim of the same kind into one area
            for p in picks:
                if p[0] == f and p[1] == v and isinstance(p[2], list) and isinstance(ps, list):
                    p[2].extend(x for x in ps if x not in p[2])
            continue
        seen.add((f, v))
        picks.append([f, v, list(ps) if isinstance(ps, list) else ps, t])
    if not picks:
        if RISE_THEMES & set(d['themes']) and tier.get(sid) != 'great_power':
            picks = [['ascent', 'gain', None, d['title']]]
        else:
            dropped.append((d['id'], d['title']))
            return None
    out = []
    for i, (f, v, ps, t) in enumerate(picks[:2]):
        if f == 'territorial':
            if isinstance(ps, tuple):
                area = {'scale': 'nation', 'id': ps[1]}
            else:
                area = area_for(ps, f"area.{d['id']}" + ('' if i == 0 else f'.{i}'), d['title'] if i == 0 else t)
        elif f == 'influence':
            pids = [p for s in ps for p in by_state.get(s, [])]
            if not pids:
                continue
            area = area_for(pids, f"area.{d['id']}.inf", f"{d['title']}: influência")
        elif f in ('commercial', 'naval'):
            area = {'scale': 'trade' if f == 'commercial' else 'sea', 'id': trade_of_state(sid)}
        elif f == 'colonial':
            area = {'scale': 'continent', 'id': 'africa'}
        else:
            area = {'scale': 'league', 'id': 'next'}
        out.append({'field': f, 'area': area, 'variant': v, 'title': d['title'] if i == 0 else t})
    if not out:
        dropped.append((d['id'], d['title']))
        return None
    first, rest = out[0], out[1:]
    res = {'id': d['id'], 'state': sid, 'historical': d['historical'], 'weight': d.get('weight', 1), 'title': d['title'], 'text': d.get('text', ''), 'field': first['field'], 'area': first['area'], 'variant': first['variant']}
    if pretext and first['field'] in ('territorial', 'influence'):
        res['pretext'] = pretext
    if rest:
        res['also'] = rest
    res['disposition'] = disp
    return res


files = sorted(glob.glob('ambitions/*.json'))
for f in files:
    data = json.load(open(f))
    if data and 'field' in data[0]:
        sys.exit('already converted')
total = kept = 0
for f in files:
    data = json.load(open(f))
    new = []
    for d in data:
        total += 1
        c = convert(d)
        if c:
            new.append(c)
            kept += 1
    if new:
        json.dump(new, open(f, 'w'), ensure_ascii=False, indent=1)
        open(f, 'a').write('\n')
    else:
        os.remove(f)
json.dump({'_doc': 'spec 0.30.0 AMB-2: historical areas named by the 1840 claims (converted from the old ambitions). [AJUSTÁVEL]', 'areas': sorted(areas.values(), key=lambda a: a['id'])}, open('areas.json', 'w'), ensure_ascii=False, indent=1)
print(f'{kept}/{total} converted, {len(areas)} areas, dropped {len(dropped)}:')
for i, t in dropped:
    print(' ', i, '|', t)
