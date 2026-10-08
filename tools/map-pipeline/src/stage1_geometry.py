"""Stage 1: source units → 1840 sovereignty → split large → fuse small → provinces (projected, unsimplified).

Deterministic: every iteration is over sorted keys; no randomness.
Output: work/stage1.geojson (LCC metres) + work/stage1_meta.json
"""
import json, math, os, random, sys, csv
from collections import defaultdict
import numpy as np
from shapely.geometry import shape, mapping, Point, box, MultiPolygon, Polygon, GeometryCollection, MultiPoint, LineString
from shapely.ops import unary_union, transform
from shapely.validation import make_valid
from shapely import voronoi_polygons, STRtree, set_precision
from shapely.ops import polygonize
from pyproj import Transformer

sys.path.insert(0, os.path.dirname(__file__))
import ownership as own
import world_ownership as wown
import world_content as wc

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
DL = os.path.join(ROOT, '.download')
WORK = os.path.join(ROOT, 'work')
os.makedirs(WORK, exist_ok=True)

MIN_AREA = 9000e6          # m² — fuse below (docs/02 § 4.2 says 4.000; raised to hit 450–650 provinces, see DECISIONS) [AJUSTÁVEL]
MIN_AREA_PERIPHERY = 20000e6  # periphery accepted as imprecise (docs/02 § 7)
MAX_AREA = 60000e6         # m² — split above (docs/02 § 4.3) [AJUSTÁVEL]
MAX_AREA_DESERT = 150000e6  # deserts/steppes/tundra, see APPROXIMATIONS.md
DESERT_COUNTRIES = {'DZA', 'LBY', 'EGY', 'SAU', 'IRQ', 'JOR', 'SYR', 'KAZ', 'MAR'}
ISLAND_FUSE_DIST = 160e3

# Equal Earth: areas are right everywhere (split and fuse thresholds); stage3 reprojects to Miller for drawing
PROJ = 'EPSG:8857'
to_proj = Transformer.from_crs('EPSG:4326', PROJ, always_xy=True).transform
EUROPE = box(-25, 27, 62, 72)          # the original map: its rules (sizes, ownership tables) still apply inside
REGION = box(-180, -56, 180, 72)        # the world map, cropped like the Miller projection (docs/11 § 10.1)
# countries whose 1840 status comes from the world tables even inside the old box
WORLD_FIRST = {'KAZ', 'SAU', 'UZB', 'TKM', 'OMN', 'YEM', 'SDN', 'QAT', 'BHR', 'ARE', 'MRT', 'MLI', 'NER', 'TCD', 'USA', 'CAN', 'GRL'}
TIERS = {'dense': (9000e6, 60000e6), 'default': (20000e6, 100000e6), 'sparse': (40000e6, 250000e6)}
REGIONS_JSON = json.load(open(os.path.join(ROOT, '..', '..', 'packages', 'content', 'regions.json')))

def region_of(country, lon, lat):
    for r in REGIONS_JSON:
        for rule in r['rules']:
            if country not in rule['countries']:
                continue
            if 'latMin' in rule and not lat >= rule['latMin']:
                continue
            if 'latMax' in rule and not lat <= rule['latMax']:
                continue
            if 'lonMin' in rule and not lon >= rule['lonMin']:
                continue
            if 'lonMax' in rule and not lon <= rule['lonMax']:
                continue
            return r
    return None

def log(*a):
    print(*a, file=sys.stderr)

def fix(g):
    if not g.is_valid:
        g = make_valid(g)
    if isinstance(g, GeometryCollection):
        g = unary_union([x for x in g.geoms if x.geom_type in ('Polygon', 'MultiPolygon')])
    return g

def polys(g):
    if g.is_empty:
        return []
    if g.geom_type == 'Polygon':
        return [g]
    if g.geom_type == 'MultiPolygon':
        return list(g.geoms)
    if g.geom_type == 'GeometryCollection':
        out = []
        for x in g.geoms:
            out += polys(x)
        return out
    return []

# ---------------------------------------------------------------------------
# 1. Load sources
# ---------------------------------------------------------------------------
units = []  # dicts: uid, source, country, name, geom_ll, owner

ne = json.load(open(os.path.join(DL, 'ne_admin1.geojson')))
deu_lands = []
for f in ne['features']:
    p = f['properties']
    if p['adm0_a3'] == 'DEU':
        deu_lands.append((p['name'], fix(shape(f['geometry']))))

for f in sorted(ne['features'], key=lambda f: f['properties']['adm1_code']):
    p = f['properties']
    c = p['adm0_a3']
    if c in ('DEU', 'POL') or c in wown.EXCLUDED:
        continue
    g = fix(shape(f['geometry']))
    if not g.intersects(REGION):
        continue
    g = fix(g.intersection(REGION))
    if c == 'ZAF':  # the sub-Antarctic Prince Edward Islands are not on the map
        g = unary_union([x for x in polys(g) if x.representative_point().y > -40])
    if g.is_empty:
        continue
    units.append({'uid': p['adm1_code'], 'source': 'ne', 'country': c, 'name': p['name'] or p['adm1_code'], 'geom_ll': g})

def load_gb(path, country, prefix, group_by_name):
    # DEU: same-name features are coastal parts of one Kreis → group by name.
    # POL: many different powiats share a name (powiat brzeski…) → group by shapeID.
    d = json.load(open(path))
    grouped = defaultdict(list)
    names = {}
    for f in d['features']:
        pr = f['properties']
        k = pr['shapeName'] if group_by_name else pr['shapeID']
        grouped[k].append(fix(shape(f['geometry'])))
        names[k] = pr['shapeName']
    for k in sorted(grouped):
        g = fix(unary_union(grouped[k]))
        units.append({'uid': f'{prefix}-{k}', 'source': prefix, 'country': country, 'name': names[k], 'geom_ll': g})

load_gb(os.path.join(DL, 'gb_DEU_ADM3.geojson'), 'DEU', 'deu', True)
load_gb(os.path.join(DL, 'gb_POL_ADM2.geojson'), 'POL', 'pol', False)
log('source units', len(units))

# natural lakes of 1840 (no modern reservoirs); IJsselmeer recreates the Zuiderzee
lk = json.load(open(os.path.join(DL, 'ne_lakes.geojson')))
lake_geoms = []
for f in lk['features']:
    p = f['properties']
    nm = p.get('name') or ''
    if any(x in nm for x in ('Reservoir', 'Baraj', 'Tekoj', 'Tharthar', 'Porttipahta', 'Assad', 'Mingevir', 'Sarygamysh', 'Aral')):
        continue
    g = fix(shape(f['geometry']))
    if not g.intersects(REGION) or (p.get('scalerank') or 9) > 5 or g.area < 0.05:
        continue
    lake_geoms.append(g)
LAKES = unary_union(lake_geoms)
lake_tree = STRtree(lake_geoms)
for u in units:
    if len(lake_tree.query(u['geom_ll'], predicate='intersects')):
        u['geom_ll'] = fix(u['geom_ll'].difference(LAKES))
log('lakes subtracted', len(lake_geoms))

# ---------------------------------------------------------------------------
# 2. Explode selected units, assign owners
# ---------------------------------------------------------------------------
def land_of(pt):
    for name, g in deu_lands:
        if g.contains(pt):
            return name
    best = min(deu_lands, key=lambda x: x[1].distance(pt))
    return best[0]

def owner_of(u, g):
    rp = g.representative_point()
    c, n = u['country'], u['name']
    if c == 'DEU':
        return own.owner_deu(n, land_of(rp), rp.x, rp.y)
    if c == 'POL':
        return own.owner_pol(n, rp.x, rp.y)
    in_box = EUROPE.contains(rp) and c not in WORLD_FIRST and not (c == 'RUS' and rp.x > 60)
    o = None
    if not in_box:
        o = wown.owner_world(c, n, rp.x, rp.y)
    if o is None:
        o = own.owner_ne(c, n, rp.x, rp.y)
    if o == wown.N:
        r = region_of(c, rp.x, rp.y)
        if not r or not r.get('native'):
            raise ValueError(f'native land without a native pseudo-state: {c} {n} ({rp.x:.1f}, {rp.y:.1f}) region {r and r["id"]}')
        o = r['native']
    return o

assigned = []
own_rows = []
unmapped = []
for u in units:
    parts = [u['geom_ll']]
    if (u['country'], u['name']) in own.EXPLODE_BY_PART:
        parts = polys(u['geom_ll'])
    # units that crossed an 1840 border: cut by coarse polygons, each piece with its owner
    forced = [None] * len(parts)
    cuts = wown.CUTS.get((u['country'], u['name']))
    if cuts:
        whole = parts[0]
        pieces, owners = [], []
        rest = whole
        for poly, o in cuts:
            piece = fix(whole.intersection(poly))
            if not piece.is_empty and piece.area > 0.01:
                pieces.append(piece)
                owners.append(o)
                rest = fix(rest.difference(poly))
        if not rest.is_empty and rest.area > 0.01:
            pieces.append(rest)
            owners.append(None)
        parts, forced = pieces, owners
    for i, g in enumerate(parts):
        rp = g.representative_point()
        try:
            owner = forced[i] or owner_of(u, g)
        except ValueError as e:
            unmapped.append(str(e))
            continue
        uid = u['uid'] if len(parts) == 1 else f"{u['uid']}#{i}"
        assigned.append({**u, 'uid': uid, 'geom_ll': g, 'owner': owner})
        own_rows.append((uid, u['country'], u['name'], owner, round(rp.x, 3), round(rp.y, 3)))

if unmapped:
    for e in sorted(set(unmapped)):
        log('UNMAPPED', e)
    sys.exit(1)
with open(os.path.join(ROOT, 'ownership-1840.csv'), 'w', newline='') as fh:
    w = csv.writer(fh)
    w.writerow(['unit_id', 'country', 'modern_name', 'owner_1840', 'lon', 'lat'])
    for r in sorted(own_rows):
        w.writerow(r)

# ---------------------------------------------------------------------------
# 3. Project, keep lon/lat representative point
# ---------------------------------------------------------------------------
for u in assigned:
    u['geom'] = fix(transform(to_proj, u['geom_ll']))
    u['area'] = u['geom'].area
    rp_ll = u['geom_ll'].representative_point()
    u['lonlat'] = (rp_ll.x, rp_ll.y)
    if EUROPE.contains(rp_ll) and not (u['country'] == 'RUS' and rp_ll.x > 60) and u['country'] not in ('KAZ',):
        periphery = u['country'] in DESERT_COUNTRIES | {'IRN', 'IRQ', 'KWT', 'AZE', 'ARM', 'GEO'} or (u['country'] == 'TUR' and rp_ll.x > 34.5) or (u['country'] == 'RUS' and rp_ll.x > 38.0)
        desert = u['country'] in DESERT_COUNTRIES or (u['country'] == 'RUS' and rp_ll.y > 61.0) or u['name'] in ('Kalmyk', "Astrakhan'", 'Atyrau', 'West Kazakhstan', 'Orenburg')
        u['minA'] = MIN_AREA_PERIPHERY if periphery else MIN_AREA
        u['maxA'] = MAX_AREA_DESERT if desert else MAX_AREA
        u['tier'] = 'europe'
    else:
        t = wc.density_tier(u['country'], u['name'], rp_ll.x, rp_ll.y)
        u['minA'], u['maxA'] = TIERS[t]
        u['tier'] = t
    u['periphery'] = u['minA'] > MIN_AREA
    u['desert'] = u['maxA'] > MAX_AREA
def _ll(u):
    return u['geom_ll'].representative_point()
KEEP_PTS = []
with open(os.path.join(ROOT, 'keyplaces.csv')) as fh:
    for r in csv.DictReader(fh):
        if r['id'] in own.KEEP_KEYPLACES:
            KEEP_PTS.append(Point(float(r['lon']), float(r['lat'])))
def _has_keep(u):
    return any(u['geom_ll'].buffer(0.05).contains(pt) for pt in KEEP_PTS)
WORLD_KP = [Point(lon, lat) for _, _, lon, lat in wc.KEYPLACES]
def _has_world_kp(u):
    return any(u['geom_ll'].buffer(0.05).contains(pt) for pt in WORLD_KP)
# drop slivers < 5 km² (unless they hold a kept key place); outside the old box, islets < 400 km² without a key place
assigned = [u for u in assigned if (u['area'] > 5e6 or _has_keep(u)) and (u['tier'] == 'europe' or u['area'] > 400e6 or _has_world_kp(u))]
assigned.sort(key=lambda u: u['uid'])
log('assigned units', len(assigned))

# ---------------------------------------------------------------------------
# 4. Split large units (k-means on interior grid + Voronoi)
# ---------------------------------------------------------------------------
def kmeans_split(geom, k, organic_cuts=True):
    minx, miny, maxx, maxy = geom.bounds
    step = math.sqrt(geom.area / 1500)
    xs = np.arange(minx + step / 2, maxx, step)
    ys = np.arange(miny + step / 2, maxy, step)
    pts = np.array([(x, y) for y in ys for x in xs])
    from shapely import contains_xy
    mask = contains_xy(geom, pts[:, 0], pts[:, 1])
    pts = pts[mask]
    if len(pts) < k * 3:
        return [geom]
    # deterministic farthest-point init
    order = np.lexsort((pts[:, 1], pts[:, 0]))
    centers = [pts[order[0]]]
    for _ in range(1, k):
        d = np.min([np.sum((pts - c) ** 2, axis=1) for c in centers], axis=0)
        centers.append(pts[int(np.argmax(d))])
    centers = np.array(centers)
    for _ in range(40):
        d = np.stack([np.sum((pts - c) ** 2, axis=1) for c in centers])
        lab = np.argmin(d, axis=0)
        new = np.array([pts[lab == i].mean(axis=0) if np.any(lab == i) else centers[i] for i in range(k)])
        if np.allclose(new, centers):
            break
        centers = new
    vor = voronoi_polygons(MultiPoint([tuple(c) for c in centers]), extend_to=geom.envelope.buffer(10000))
    out = []
    for cell in vor.geoms:
        part = fix(cell.intersection(geom))
        if not part.is_empty and part.area > 1e6:
            out.append(part)
    # pairs (shape, straight cell): the straight cell keeps the pieces' order and so their ids
    return list(zip(organic(geom, vor, out) if organic_cuts else out, out))


ORGANIC_FALLBACK = []


def _mpd(a, b, rng, amp, depth):
    # midpoint displacement: a natural-looking line between two fixed ends
    L = math.hypot(b[0] - a[0], b[1] - a[1])
    if depth == 0 or L < 4000:
        return [a, b]
    off = rng.uniform(-1, 1) * amp * L
    m = ((a[0] + b[0]) / 2 - (b[1] - a[1]) / L * off, (a[1] + b[1]) / 2 + (b[0] - a[0]) / L * off)
    return _mpd(a, m, rng, amp, depth - 1)[:-1] + _mpd(m, b, rng, amp, depth - 1)


def organic(geom, vor, straight):
    """The same split with irregular cut lines (docs/DECISIONS "Bordas orgânicas"): each Voronoi edge becomes a
    deterministic wandering line shared by both sides; the faces it makes go to the part whose straight cell holds
    most of them, so parts keep their order, size and names."""
    edges = unary_union([c.boundary for c in vor.geoms])
    pieces = list(edges.geoms) if hasattr(edges, 'geoms') else [edges]
    lines = []
    for ln in pieces:
        cs = list(ln.coords)
        pts = [(round(cs[0][0]), round(cs[0][1]))]
        for a, b in zip(cs, cs[1:]):
            lo, hi = sorted([(round(a[0]), round(a[1])), (round(b[0]), round(b[1]))])
            rng = random.Random((lo[0] * 73856093) ^ (lo[1] * 19349663) ^ (hi[0] * 83492791) ^ (hi[1] * 2654435761))
            seg = _mpd(lo, hi, rng, 0.16, 6)
            if (round(a[0]), round(a[1])) != lo:
                seg = seg[::-1]
            pts += seg[1:]
        lines.append(LineString(pts))
    faces = list(polygonize(unary_union([set_precision(l, 1.0) for l in lines] + [geom.envelope.buffer(20000).boundary])))
    if not faces:
        return straight
    groups = [[] for _ in straight]
    for f in faces:
        part = fix(f.intersection(geom))
        if part.is_empty or part.area < 1e3:
            continue
        rp = part.representative_point()
        best = max(range(len(straight)), key=lambda i: straight[i].intersection(part).area if straight[i].distance(rp) < 1 else -straight[i].distance(rp))
        groups[best].append(part)
    # a piece left without faces means the cut lines did not close somewhere: keep this unit's straight cuts
    # (never mix them: a straight cell would overlap its jagged neighbours)
    if any(not g for g in groups):
        ORGANIC_FALLBACK.append(round(geom.area / 1e6))
        return straight
    return [fix(unary_union(g)) for g in groups]

split_units = []
for u in assigned:
    mx = u['maxA']
    if u['area'] > mx:
        k = math.ceil(u['area'] / (mx * 0.8))
        # irregular cut lines outside the old Europe box (Europe keeps its curated provinces as they were)
        pairs = kmeans_split(u['geom'], k, organic_cuts=u['tier'] != 'europe')
        # sort parts north→south, west→east (by the straight cells, so ids do not move) for stable naming
        pairs.sort(key=lambda gs: (-round(gs[1].centroid.y / 1e5), gs[1].centroid.x))
        parts = [g for g, _ in pairs]
        for i, g in enumerate(parts):
            split_units.append({**u, 'uid': f"{u['uid']}~{i + 1}", 'geom': g, 'area': g.area, 'splitOf': u['name'], 'splitIndex': i + 1, 'splitCount': len(parts)})
    else:
        split_units.append(u)
log('after split', len(split_units), f'(organic cuts; {len(ORGANIC_FALLBACK)} units kept straight)')

# ---------------------------------------------------------------------------
# 5. Key places: anchor units
# ---------------------------------------------------------------------------
keyplaces = []
with open(os.path.join(ROOT, 'keyplaces.csv')) as fh:
    for r in csv.DictReader(fh):
        x, y = to_proj(float(r['lon']), float(r['lat']))
        keyplaces.append({'id': r['id'], 'name': r['name'], 'pt': Point(x, y)})

tree = STRtree([u['geom'] for u in split_units])
for u in split_units:
    u['anchors'] = []
for kp in keyplaces:
    idx = tree.query(kp['pt'], predicate='intersects')
    if len(idx) == 0:
        near = tree.nearest(kp['pt'])
        idx = [near]
    u = split_units[int(sorted(idx)[0])]
    u['anchors'].append(kp['id'])

# ---------------------------------------------------------------------------
# 6. Adjacency on units
# ---------------------------------------------------------------------------
def build_adjacency(items):
    geoms = [it['geom'] for it in items]
    t = STRtree(geoms)
    adj = defaultdict(dict)
    for i, g in enumerate(geoms):
        for j in t.query(g.buffer(50), predicate='intersects'):
            j = int(j)
            if j <= i:
                continue
            inter = g.boundary.intersection(geoms[j].buffer(50))
            length = inter.length
            if length > 1000:
                adj[i][j] = length
                adj[j][i] = length
    return adj

# ---------------------------------------------------------------------------
# 7. Fusion
# ---------------------------------------------------------------------------
provs = []
for u in split_units:
    provs.append({
        'members': [u], 'geom': u['geom'], 'area': u['area'], 'owner': u['owner'],
        'anchors': list(u['anchors']), 'keep': any(a in own.KEEP_KEYPLACES for a in u['anchors']),
        'desert': u['desert'], 'periphery': u['periphery'], 'minA': u['minA'], 'maxA': u['maxA'],
    })
adj = build_adjacency(provs)
alive = set(range(len(provs)))

KEEP_ABSORB = {'PROV_MALTA', 'PROV_ALAND', 'PROV_FAROE', 'PROV_SYROS', 'PROV_RHODES', 'PROV_BREMEN', 'PROV_CORFU',
               'PROV_CYPRUS', 'PROV_CRETE', 'PROV_KRAKOW', 'PROV_LUXEMBOURG', 'PROV_JERSEY', 'PROV_CORSICA', 'PROV_MAJORCA',
               'PROV_EUBOEA'}
def absorbs(p):
    return any(a in KEEP_ABSORB for a in p['anchors'])
def same_country(pa, pb):
    return bool({m['country'] for m in pa['members']} & {m['country'] for m in pb['members']})
def can_merge(a, b):
    pa, pb = provs[a], provs[b]
    if pa['owner'] != pb['owner']:
        return False
    if pa['keep'] or pb['keep']:
        k, o = (pa, pb) if pa['keep'] else (pb, pa)
        if o['keep'] or o['anchors'] or not absorbs(k) or not same_country(k, o):
            return False
        return True
    if pa['anchors'] and pb['anchors']:
        return False
    return pa['area'] + pb['area'] <= max(pa['maxA'], pb['maxA'])

def merge(a, b):
    """merge b into a"""
    pa, pb = provs[a], provs[b]
    pa['members'] += pb['members']
    pa['geom'] = fix(unary_union([pa['geom'], pb['geom']]))
    pa['area'] = pa['geom'].area
    pa['anchors'] += pb['anchors']
    pa['desert'] = pa['desert'] or pb['desert']
    pa['maxA'] = max(pa['maxA'], pb['maxA'])
    pa['minA'] = min(pa['minA'], pb['minA'])
    for n, l in list(adj[b].items()):
        if n == a:
            continue
        adj[a][n] = adj[a].get(n, 0) + l
        adj[n][a] = adj[n].get(a, 0) + l
        del adj[n][b]
    adj[a].pop(b, None)
    del adj[b]
    alive.discard(b)

changed = True
stuck = set()
while changed:
    changed = False
    def min_for(p):
        return p['minA']
    smalls = sorted((i for i in alive if provs[i]['area'] < min_for(provs[i]) and i not in stuck and (not provs[i]['keep'] or absorbs(provs[i]))),
                    key=lambda i: (provs[i]['area'], i))
    for i in smalls:
        if i not in alive or provs[i]['area'] >= min_for(provs[i]):
            continue
        cands = [j for j in sorted(adj[i]) if j in alive and can_merge(i, j)]
        if not cands:
            stuck.add(i)
            continue
        j = min(cands, key=lambda j: (provs[j]['area'], -adj[i][j], j))
        # keep the anchor-bearing (or larger) one as base
        a, b = (i, j) if (provs[i]['anchors'] or (provs[i]['area'] >= provs[j]['area'] and not provs[j]['anchors'])) else (j, i)
        merge(a, b)
        changed = True
log('after land fusion', len(alive))

# island fusion: small isolated provinces → nearest same-owner province
prov_tree = STRtree([p['geom'] for p in provs])  # geometries as of now: merged ones only grow, the query is a pre-filter
for i in sorted(alive, key=lambda i: (provs[i]['area'], i)):
    if i not in alive:
        continue
    p = provs[i]
    if p['keep'] or p['area'] >= p['minA'] / 3:
        continue
    same_owner_neighbors = [j for j in adj[i] if j in alive and provs[j]['owner'] == p['owner']]
    if same_owner_neighbors:
        continue
    best, bd = None, ISLAND_FUSE_DIST
    near = sorted(int(j) for j in prov_tree.query(p['geom'].buffer(ISLAND_FUSE_DIST), predicate='intersects'))
    for j in near:
        if j not in alive or j == i or provs[j]['owner'] != p['owner']:
            continue
        if provs[j]['keep'] and not (absorbs(provs[j]) and same_country(provs[j], p)):
            continue
        if p['anchors'] and provs[j]['anchors']:
            continue
        d = p['geom'].distance(provs[j]['geom'])
        if d < bd:
            best, bd = j, d
    if best is not None:
        a, b = (best, i)
        merge(a, b)
log('after island fusion', len(alive))

final = [provs[i] for i in sorted(alive)]

# ---------------------------------------------------------------------------
# 8. Output
# ---------------------------------------------------------------------------
features = []
for k, p in enumerate(final):
    members = sorted(p['members'], key=lambda m: -m['area'])
    big = members[0]
    to_ll = Transformer.from_crs(PROJ, 'EPSG:4326', always_xy=True).transform
    rp = p['geom'].representative_point()
    lon, lat = to_ll(rp.x, rp.y)
    props = {
        'pid': k,
        'owner': p['owner'],
        'anchors': sorted(p['anchors'], key=lambda a: [kp['id'] for kp in keyplaces].index(a)),
        'keep': p['keep'],
        'area_km2': round(p['area'] / 1e6, 1),
        'country': big['country'],
        'modern': big.get('splitOf') and f"{big['splitOf']} ({big['splitIndex']}/{big['splitCount']})" or big['name'],
        'members': [m['name'] + (f" ({m['splitIndex']}/{m['splitCount']})" if m.get('splitOf') else '') for m in members],
        'member_areas': {m['name']: round(m['area'] / 1e6, 1) for m in members},
        'tier': p['members'][0].get('tier', 'europe'),
        'member_countries': sorted({m['country'] for m in members}),
        'lon': round(lon, 3), 'lat': round(lat, 3),
    }
    features.append({'type': 'Feature', 'properties': props, 'geometry': mapping(p['geom'])})

json.dump({'type': 'FeatureCollection', 'features': features}, open(os.path.join(WORK, 'stage1.geojson'), 'w'))
by_owner = defaultdict(int)
for f in features:
    by_owner[f['properties']['owner']] += 1
log('provinces', len(features))
log(dict(sorted(by_owner.items(), key=lambda x: -x[1])))
json.dump({'keyplaces': {kp['id']: kp['name'] for kp in keyplaces}}, open(os.path.join(WORK, 'stage1_meta.json'), 'w'), ensure_ascii=False)
