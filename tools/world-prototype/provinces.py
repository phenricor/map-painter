"""World-map prototype: how many provinces would the current split/fuse rules produce outside Europe?

Throwaway measurement tool (see tools/world-prototype/README.md). It does NOT build a playable map:
owners are modern countries (adm0) as a stand-in for 1840 polities, there are no key places, lakes or
historical overrides. It reuses the same split/fuse logic as tools/map-pipeline/src/stage1_geometry.py
so the counts are comparable, and runs the Europe box too as a baseline.

Usage: python3 provinces.py <region> <profile>
  region:  europe | asia | world
  profile: uniform (Europe's rules everywhere) | tiered (coarser provinces in sparse regions)
Output: work/<region>-<profile>.geojson (Equal Earth metres) + stats on stderr and work/<region>-<profile>.json
"""
import json, math, os, sys
from collections import defaultdict, Counter
import numpy as np
from shapely.geometry import shape, mapping, box, MultiPoint, GeometryCollection
from shapely.ops import unary_union, transform
from shapely.validation import make_valid
from shapely import voronoi_polygons, STRtree, contains_xy
from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
NE = os.path.join(HERE, '..', 'map-pipeline', '.download', 'ne_admin1.geojson')
WORK = os.path.join(HERE, 'work')
os.makedirs(WORK, exist_ok=True)

region_name, profile = sys.argv[1], sys.argv[2]
EUROPE = box(-25, 27, 62, 72)          # same box as the real pipeline
ASIA = box(62, -11, 150, 56)           # Central/South/East/Southeast Asia, south of Siberia
REGIONS = {'europe': EUROPE, 'asia': ASIA, 'world': box(-180, -60, 180, 84)}
REGION = REGIONS[region_name]

# Equal Earth: areas in m² are correct everywhere (the real pipeline uses LCC centred on Europe).
to_proj = Transformer.from_crs('EPSG:4326', 'EPSG:8857', always_xy=True).transform

# --- thresholds -------------------------------------------------------------------------------
# Europe's rules (stage1_geometry.py): fuse < 9 000 km² (20 000 in the periphery), split > 60 000 km²
# (150 000 in deserts/steppes).
EU_MIN, EU_MIN_PERIPH, EU_MAX, EU_MAX_DESERT = 9000e6, 20000e6, 60000e6, 150000e6
TIERS = {  # profile "tiered": (min, max)
    'dense': (9000e6, 60000e6),      # Europe, India, China proper, Japan, Korea, Java, Vietnam, Philippines, US east
    'default': (20000e6, 100000e6),  # everything else that is settled
    'sparse': (40000e6, 250000e6),   # Siberia, steppes, deserts, Amazon, Canadian north, Australian interior, Sahel
}
DESERT_COUNTRIES = {'DZA', 'LBY', 'EGY', 'SAU', 'IRQ', 'JOR', 'SYR', 'KAZ', 'MAR', 'MLI', 'NER', 'TCD', 'MRT',
                    'SDN', 'ESH', 'YEM', 'OMN', 'MNG', 'TKM', 'UZB', 'AFG', 'GRL', 'NAM', 'BWA'}
DENSE_COUNTRIES = {'IND', 'PAK', 'BGD', 'LKA', 'NPL', 'JPN', 'KOR', 'PRK', 'TWN', 'VNM', 'PHL', 'THA', 'KHM'}
SPARSE_CHN = {'Xinjiang', 'Xizang', 'Inner Mongol', 'Qinghai', 'Gansu', 'Ningxia', 'Heilongjiang'}
SPARSE_BRA = {'Amazonas', 'Pará', 'Acre', 'Roraima', 'Rondônia', 'Mato Grosso', 'Amapá', 'Tocantins'}
SPARSE_COUNTRIES = DESERT_COUNTRIES | {'AUS', 'CAN', 'GRL', 'BOL', 'PRY', 'GUY', 'SUR', 'CAF', 'COD', 'COG',
                                       'GAB', 'AGO', 'ZMB', 'SSD', 'SOM', 'ETH'}

def tier(country, name, lon, lat):
    if EUROPE.contains(box(lon, lat, lon, lat)) and not (country == 'RUS' and lon > 60):
        return 'dense'
    if country == 'RUS' or lat > 60 or lat < -45:
        return 'sparse'
    if country == 'CHN':
        return 'sparse' if name in SPARSE_CHN else 'dense'
    if country == 'BRA':
        return 'sparse' if name in SPARSE_BRA else 'default'
    if country == 'USA':
        return 'dense' if lon > -95 else 'sparse'
    if country == 'ARG':
        return 'sparse' if lat < -38 else 'default'
    if country == 'IDN':
        return 'dense' if -9 < lat < -5.5 and 105 < lon < 115 else 'default'   # Java
    if country in SPARSE_COUNTRIES:
        return 'sparse'
    if country in DENSE_COUNTRIES:
        return 'dense'
    return 'default'

def limits(u):
    if profile == 'uniform':
        desert = u['country'] in DESERT_COUNTRIES or (u['country'] == 'RUS' and u['lon'] > 60)
        return (EU_MIN_PERIPH if u['tier'] == 'sparse' else EU_MIN), (EU_MAX_DESERT if desert else EU_MAX)
    return TIERS[u['tier']]

def log(*a):
    print(*a, file=sys.stderr)

def fix(g):
    if not g.is_valid:
        g = make_valid(g)
    if isinstance(g, GeometryCollection):
        g = unary_union([x for x in g.geoms if x.geom_type in ('Polygon', 'MultiPolygon')])
    return g

# --- 1. load ----------------------------------------------------------------------------------
ne = json.load(open(NE))
units = []
for f in sorted(ne['features'], key=lambda f: f['properties']['adm1_code']):
    p = f['properties']
    if p['adm0_a3'] == 'ATA':
        continue
    g = fix(shape(f['geometry']))
    rp = g.representative_point()
    if not REGION.contains(rp):
        continue
    gp = fix(transform(to_proj, g))
    if gp.is_empty or gp.area < 5e6:
        continue
    u = {'uid': p['adm1_code'], 'country': p['adm0_a3'], 'name': p['name'] or p['adm1_code'],
         'geom': gp, 'area': gp.area, 'lon': rp.x, 'lat': rp.y}
    u['tier'] = tier(u['country'], u['name'], rp.x, rp.y)
    units.append(u)
log(region_name, profile, 'source units', len(units))

# --- 2. split large (k-means + Voronoi, as in stage1) -----------------------------------------
def kmeans_split(geom, k):
    minx, miny, maxx, maxy = geom.bounds
    step = math.sqrt(geom.area / 1500)
    xs = np.arange(minx + step / 2, maxx, step)
    ys = np.arange(miny + step / 2, maxy, step)
    pts = np.array([(x, y) for y in ys for x in xs])
    pts = pts[contains_xy(geom, pts[:, 0], pts[:, 1])]
    if len(pts) < k * 3:
        return [geom]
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
    return [p for p in (fix(c.intersection(geom)) for c in vor.geoms) if not p.is_empty and p.area > 1e6]

split = []
for u in units:
    mn, mx = limits(u)
    if u['area'] > mx:
        parts = kmeans_split(u['geom'], math.ceil(u['area'] / (mx * 0.8)))
        for i, g in enumerate(parts):
            split.append({**u, 'uid': f"{u['uid']}~{i + 1}", 'geom': g, 'area': g.area})
    else:
        split.append(u)
log('after split', len(split))

# --- 3. adjacency + fusion within the same country (stand-in for "same 1840 owner") ------------
def build_adjacency(geoms):
    t = STRtree(geoms)
    adj = defaultdict(dict)
    for i, g in enumerate(geoms):
        for j in t.query(g.buffer(50), predicate='intersects'):
            j = int(j)
            if j <= i:
                continue
            length = g.boundary.intersection(geoms[j].buffer(50)).length
            if length > 1000:
                adj[i][j] = adj[j][i] = length
    return adj

provs = [{'geom': u['geom'], 'area': u['area'], 'country': u['country'], 'tier': u['tier'],
          'lon': u['lon'], 'lat': u['lat'], 'n': 1} for u in split]
adj = build_adjacency([p['geom'] for p in provs])
alive = set(range(len(provs)))

def can_merge(a, b):
    pa, pb = provs[a], provs[b]
    if pa['country'] != pb['country']:
        return False
    return pa['area'] + pb['area'] <= max(limits(pa)[1], limits(pb)[1])

def merge(a, b):
    pa, pb = provs[a], provs[b]
    pa['geom'] = fix(unary_union([pa['geom'], pb['geom']]))
    pa['area'] = pa['geom'].area
    pa['n'] += pb['n']
    if pb['tier'] == 'sparse' or pa['tier'] == 'sparse':
        pa['tier'] = 'sparse' if pa['tier'] == pb['tier'] else pa['tier']
    for n, l in list(adj[b].items()):
        if n == a:
            continue
        adj[a][n] = adj[a].get(n, 0) + l
        adj[n][a] = adj[n].get(a, 0) + l
        del adj[n][b]
    adj[a].pop(b, None)
    del adj[b]
    alive.discard(b)

changed, stuck = True, set()
while changed:
    changed = False
    smalls = sorted((i for i in alive if provs[i]['area'] < limits(provs[i])[0] and i not in stuck),
                    key=lambda i: (provs[i]['area'], i))
    for i in smalls:
        if i not in alive or provs[i]['area'] >= limits(provs[i])[0]:
            continue
        cands = [j for j in sorted(adj[i]) if j in alive and can_merge(i, j)]
        if not cands:
            stuck.add(i)
            continue
        j = min(cands, key=lambda j: (provs[j]['area'], -adj[i][j], j))
        a, b = (i, j) if provs[i]['area'] >= provs[j]['area'] else (j, i)
        merge(a, b)
        changed = True

# islands: small isolated → nearest same-country province within 160 km (as in stage1)
for i in sorted(alive, key=lambda i: (provs[i]['area'], i)):
    if i not in alive:
        continue
    p = provs[i]
    if p['area'] >= limits(p)[0] / 3 or any(provs[j]['country'] == p['country'] for j in adj[i] if j in alive):
        continue
    best, bd = None, 160e3
    for j in sorted(alive):
        if j != i and provs[j]['country'] == p['country']:
            d = p['geom'].distance(provs[j]['geom'])
            if d < bd:
                best, bd = j, d
    if best is not None:
        merge(best, i)

final = [provs[i] for i in sorted(alive)]
edges = sum(1 for i in alive for j in adj[i] if j in alive and j > i)

# --- 4. stats + output ------------------------------------------------------------------------
by_country = Counter(p['country'] for p in final)
by_tier = Counter(p['tier'] for p in final)
areas = sorted(p['area'] / 1e6 for p in final)
stats = {
    'region': region_name, 'profile': profile, 'provinces': len(final), 'countries': len(by_country),
    'land_edges': edges, 'by_tier': dict(by_tier),
    'area_km2': {'median': round(areas[len(areas) // 2]), 'p10': round(areas[len(areas) // 10]),
                 'p90': round(areas[9 * len(areas) // 10])},
    'top_countries': by_country.most_common(25),
}
log(json.dumps(stats, ensure_ascii=False))
json.dump(stats, open(os.path.join(WORK, f'{region_name}-{profile}.json'), 'w'), ensure_ascii=False, indent=1)
# per-province extras for the engine benchmark: neighbours (by pid), coastline length, lon/lat, in the Europe box?
order = sorted(alive)
pid_of = {i: k for k, i in enumerate(order)}
to_ll = Transformer.from_crs('EPSG:8857', 'EPSG:4326', always_xy=True).transform
features = []
for k, i in enumerate(order):
    p = provs[i]
    nbrs = sorted(pid_of[j] for j in adj[i] if j in alive)
    coast_km = max(0.0, p['geom'].boundary.length - sum(adj[i][j] for j in adj[i] if j in alive)) / 1e3
    rp = p['geom'].representative_point()
    lon, lat = to_ll(rp.x, rp.y)
    features.append({'type': 'Feature', 'properties': {
        'pid': k, 'country': p['country'], 'tier': p['tier'], 'area_km2': round(p['area'] / 1e6),
        'neighbors': nbrs, 'coast_km': round(coast_km), 'lon': round(lon, 2), 'lat': round(lat, 2),
        'inEurope': bool(EUROPE.contains(box(lon, lat, lon, lat))),
        'cx': round(rp.x / 1e3, 1), 'cy': round(-rp.y / 1e3, 1)}, 'geometry': mapping(p['geom'])})
json.dump({'type': 'FeatureCollection', 'features': features},
          open(os.path.join(WORK, f'{region_name}-{profile}.geojson'), 'w'))
