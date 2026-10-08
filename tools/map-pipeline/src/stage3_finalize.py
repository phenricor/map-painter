"""Stage 3: simplified geometry → game data (packages/content/map/*) and render geometry.

Reads work/stage1.geojson (properties) + work/stage2.geojson (simplified, same order),
the curated table provinces-1840.csv (names, terrain, demographics) and straits.csv.
Validates (docs/02 § 4.8) and fails the build on errors.
"""
import json, os, sys, csv, math, re, unicodedata, hashlib
from collections import defaultdict
from shapely.geometry import shape, Point, LineString, MultiLineString, mapping
from shapely.ops import unary_union, linemerge
from shapely import STRtree
from pyproj import Transformer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, '..')
WORK = os.path.join(ROOT, 'work')
REPO = os.path.join(ROOT, '..', '..')
OUT = os.path.join(REPO, 'packages', 'content', 'map')
os.makedirs(OUT, exist_ok=True)
sys.path.insert(0, HERE)
import world_content as wc
import world_seas as ws
from shapely.ops import transform as shp_transform
# computations in Equal Earth (stage1's metres); drawing in Miller cylindrical, cropped 56°S–72°N (docs/11 § 10.1)
PROJ = 'EPSG:8857'
to_proj = Transformer.from_crs('EPSG:4326', PROJ, always_xy=True).transform
DRAW = '+proj=mill +lon_0=0 +datum=WGS84 +units=m +no_defs'
ee_to_ll = Transformer.from_crs(PROJ, 'EPSG:4326', always_xy=True).transform
ll_to_draw = Transformer.from_crs('EPSG:4326', DRAW, always_xy=True).transform
def ee_to_draw(xs, ys, z=None):
    # a vertex on the antimeridian comes back as -180 or +180 at random: take the side of its Equal Earth x, or the
    # ring would cross the whole map (Chukotka, Fiji)
    lon, lat = ee_to_ll(xs, ys)
    xs_l = list(xs) if hasattr(xs, '__iter__') else [xs]
    lon_l = list(lon) if hasattr(lon, '__iter__') else [lon]
    lon_l = [math.copysign(abs(l), x) if abs(l) > 179.9 else l for l, x in zip(lon_l, xs_l)]
    if not hasattr(xs, '__iter__'):
        return ll_to_draw(lon_l[0], lat)
    return ll_to_draw(lon_l, list(lat))
def draw(g):
    return shp_transform(ee_to_draw, g)
errors = []
warnings = []

def log(*a):
    print(*a, file=sys.stderr)

def slug(s):
    s = unicodedata.normalize('NFD', s)
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    s = re.sub(r'[^A-Za-z0-9]+', '_', s).strip('_').upper()
    return s

s1 = json.load(open(os.path.join(WORK, 'stage1.geojson')))['features']
s2 = json.load(open(os.path.join(WORK, 'stage2.geojson')))['features']
assert len(s1) == len(s2), 'stage1/stage2 feature count mismatch'
meta1 = json.load(open(os.path.join(WORK, 'stage1_meta.json')))
KEYNAMES = meta1['keyplaces']

# ---------------------------------------------------------------------------
# keys and curated table
# ---------------------------------------------------------------------------
provs = []
_known_keys = set()
seen_keys = defaultdict(int)
for f1, f2 in zip(s1, s2):
    p = f1['properties']
    g = shape(f2['geometry'])
    if not g.is_valid:
        g = g.buffer(0)
    if p['anchors']:
        key = p['anchors'][0]
    else:
        base = f"{p['country']}:{p['modern']}"
        seen_keys[base] += 1
        key = base if seen_keys[base] == 1 else f"{base}#{seen_keys[base]}"
    provs.append({**p, 'key': key, 'geom': g})
    _known_keys.add(key)

import glob as _glob
curated = {}
_files = sorted(_glob.glob(os.path.join(ROOT, 'provinces-1840*.csv')))
for CURATED in _files:
    with open(CURATED, newline='', encoding='utf-8') as fh:
        for r in csv.DictReader(fh):
            if r['key'] in curated:
                errors.append(f"curated key {r['key']} duplicated in {os.path.basename(CURATED)}")
            curated[r['key']] = r
if not _files:
    warnings.append('provinces-1840*.csv missing: using defaults')

for k in curated:
    if k not in _known_keys:
        warnings.append(f'curated key {k} matches no province (stale row)')
CULTURES = {c['id'] for c in json.load(open(os.path.join(REPO, 'packages', 'content', 'cultures.json')))}
RELIGIONS = {c['id'] for c in json.load(open(os.path.join(REPO, 'packages', 'content', 'religions.json')))}
TERRAINS = {'plains', 'hills', 'mountains', 'forest', 'marsh', 'desert', 'coast'}
for k, r in curated.items():
    for fld, valid in (('cultures', CULTURES), ('religions', RELIGIONS)):
        for part in (r.get(fld) or '').split(';'):
            part = part.strip()
            if part and part.split(':')[0].strip() not in valid:
                errors.append(f"{k}: unknown {fld[:-1]} '{part}'")
    if r.get('terrain') and r['terrain'] not in TERRAINS:
        errors.append(f"{k}: unknown terrain {r['terrain']}")

# ---------------------------------------------------------------------------
# viewBox: km, y flipped
# ---------------------------------------------------------------------------
for p in provs:
    p['gdraw'] = draw(p['geom'])
_b = [p['gdraw'].bounds for p in provs]
minx, miny, maxx, maxy = min(b[0] for b in _b), min(b[1] for b in _b), max(b[2] for b in _b), max(b[3] for b in _b)
MARGIN = 40e3
X0, Y1 = minx - MARGIN, maxy + MARGIN
W = (maxx - minx + 2 * MARGIN) / 1000
H = (maxy - miny + 2 * MARGIN) / 1000

def tx(x, y):
    return ((x - X0) / 1000, (Y1 - y) / 1000)

def ring_d(coords):
    pts = [tx(x, y) for x, y in coords]
    out = []
    lx = ly = None
    for i, (x, y) in enumerate(pts[:-1] if pts[0] == pts[-1] else pts):
        x, y = round(x, 1), round(y, 1)
        if (x, y) == (lx, ly):
            continue
        out.append(('M' if i == 0 else 'L') + f'{x:g} {y:g}')
        lx, ly = x, y
    return ''.join(out) + 'Z'

def geom_d(g):
    parts = [g] if g.geom_type == 'Polygon' else list(g.geoms)
    d = ''
    for poly in parts:
        if poly.geom_type != 'Polygon':
            continue
        d += ring_d(poly.exterior.coords)
        for hole in poly.interiors:
            d += ring_d(hole.coords)
    return d

def line_d(g):
    lines = []
    if g.geom_type == 'LineString':
        lines = [g]
    elif g.geom_type == 'MultiLineString':
        lines = list(g.geoms)
    elif g.geom_type == 'GeometryCollection':
        for x in g.geoms:
            if x.geom_type in ('LineString', 'MultiLineString'):
                lines += [x] if x.geom_type == 'LineString' else list(x.geoms)
    merged = linemerge(lines) if lines else None
    if merged is None:
        return ''
    ls = [merged] if merged.geom_type == 'LineString' else list(merged.geoms)
    d = ''
    for l in ls:
        pts = [tx(x, y) for x, y in l.coords]
        d += 'M' + 'L'.join(f'{round(x,1):g} {round(y,1):g}' for x, y in pts)
    return d

# ---------------------------------------------------------------------------
# adjacency + shared edges + coast
# ---------------------------------------------------------------------------
geoms = [p['geom'] for p in provs]
tree = STRtree(geoms)
adj = defaultdict(set)
edges = []
shared_lines = defaultdict(list)
for i, g in enumerate(geoms):
    for j in tree.query(g, predicate='intersects'):
        j = int(j)
        if j <= i:
            continue
        inter = g.boundary.intersection(geoms[j].boundary)
        if inter.is_empty or inter.length < 0.5e3:
            continue
        adj[i].add(j)
        adj[j].add(i)
        d = line_d(draw(inter))
        if d:
            edges.append((i, j, d))
        shared_lines[i].append(inter)
        shared_lines[j].append(inter)

coast_len = {}
coast_mid = {}
for i, g in enumerate(geoms):
    b = g.boundary
    sh = unary_union(shared_lines[i]).buffer(200) if shared_lines[i] else None
    coast = b.difference(sh) if sh is not None else b
    coast_len[i] = coast.length
    if coast.length > 0:
        coast_mid[i] = coast.interpolate(0.5, normalized=True) if coast.geom_type == 'LineString' else unary_union(coast).centroid
log('adjacency pairs', len(edges))

# ---------------------------------------------------------------------------
# sea zones
# ---------------------------------------------------------------------------
SEAS = {
    'SEA_NORTH': ('Mar do Norte', [(3, 55), (5, 57.5), (2, 53), (7, 54.5), (8, 57.8), (11.3, 57.2), (6.5, 53.9), (4.2, 52.6), (8.4, 55.5)]),
    'SEA_BALTIC': ('Mar Báltico', [(12.5, 55.0), (14, 55.3), (17, 55.5), (19.5, 57), (21, 58.5), (24, 59.6), (28, 60), (21, 61.5), (23, 64), (20, 63), (23.3, 57.5), (10.8, 54.5), (11.5, 54.2), (18.8, 54.6), (20.3, 54.9), (16.5, 56.5), (18.8, 59.3)]),
    'SEA_CHANNEL': ('Canal da Mancha', [(-1.5, 50.0), (1.0, 50.5), (-4, 49.5), (-3, 48.9), (1.6, 50.9)]),
    'SEA_BISCAY': ('Golfo da Biscaia', [(-4, 45), (-2, 46.5), (-6, 44), (-8, 43.8), (-4.5, 47.3)]),
    'SEA_ATLANTIC': ('Atlântico Norte', [(-10, 52), (-12, 56), (-9, 60), (-20, 64), (-10.5, 40), (-10, 38), (-9.8, 42.5), (-7, 62), (4, 61), (10, 66), (18, 70), (30, 70.5), (-5.2, 54), (-6.5, 56.5), (-8, 33.3), (-10, 30), (-7, 36.5), (-3, 59.5), (-1, 61), (-8.5, 37)]),
    'SEA_WHITE': ('Mar Branco e Ártico', [(37, 66), (41, 65), (45, 68), (55, 69), (34, 66.5), (40, 64.5)]),
    'SEA_WMED': ('Mediterrâneo Ocidental', [(2, 40), (4, 42.5), (0, 38), (-3, 36.2), (5, 38), (8, 37.5), (2, 37), (-1, 36), (7.5, 43.5), (9, 44), (3.5, 43.2), (-0.3, 39.3), (5.3, 43.1)]),
    'SEA_TYRRHENIAN': ('Mar Tirreno', [(11, 41.5), (12.5, 39.5), (14, 40.5), (10.5, 42.8), (12, 38.5), (14.5, 38.5), (9.8, 41.0)]),
    'SEA_ADRIATIC': ('Mar Adriático', [(13, 45.3), (14.5, 44), (16, 43), (17.5, 42), (15, 42.5), (13.5, 44), (18.8, 41.6), (12.5, 44.5), (19.3, 41.3)]),
    'SEA_IONIAN': ('Mar Jônico', [(18.5, 39.5), (17, 38.5), (20, 37.5), (21, 39), (16, 37.5), (15.3, 36.8), (20.5, 38.5), (15, 33), (13, 33.2), (11.5, 34.5), (11.2, 36.6), (17, 31.5), (19.5, 31.2), (22, 36.5)]),
    'SEA_AEGEAN': ('Mar Egeu', [(25, 39), (24.5, 37.5), (26, 38.5), (23, 40.3), (25.5, 40.7), (25, 36), (27, 37), (23.5, 38.5), (26.3, 40.3), (23.3, 37.6)]),
    'SEA_MARMARA': ('Mar de Mármara', [(28, 40.75), (29, 40.6), (27.3, 40.6)]),
    'SEA_BLACK': ('Mar Negro', [(31, 43), (34, 44), (38, 44), (40, 42), (36, 41.7), (30.5, 46), (29, 44), (28, 42.5), (36.5, 46), (38, 46.8), (31.5, 46.6), (33, 45.5), (41.5, 41.8), (29, 41.3), (34.8, 45.4)]),
    'SEA_LEVANT': ('Mar do Levante', [(34, 34), (32, 32), (29, 31.5), (35, 35.5), (30, 33), (25, 32.5), (22, 33), (33, 36), (30.5, 36.5), (33.5, 31.3), (35.6, 36.6), (24, 34.5)]),
    'SEA_CASPIAN': ('Mar Cáspio', [(50, 42), (51, 40), (51, 37.5), (48.5, 45), (52, 45), (50, 46.5), (52.5, 41), (53.5, 37.3), (49.5, 38.5)]),
    'SEA_GULF': ('Golfo Pérsico', [(49, 29), (50, 28), (48.5, 29.6)]),
}
SEA_NEIGHBORS = [
    ('SEA_NORTH', 'SEA_BALTIC'), ('SEA_NORTH', 'SEA_CHANNEL'), ('SEA_NORTH', 'SEA_ATLANTIC'), ('SEA_CHANNEL', 'SEA_ATLANTIC'),
    ('SEA_CHANNEL', 'SEA_BISCAY'), ('SEA_BISCAY', 'SEA_ATLANTIC'), ('SEA_ATLANTIC', 'SEA_WMED'), ('SEA_ATLANTIC', 'SEA_WHITE'),
    ('SEA_WMED', 'SEA_TYRRHENIAN'), ('SEA_WMED', 'SEA_IONIAN'), ('SEA_TYRRHENIAN', 'SEA_IONIAN'), ('SEA_IONIAN', 'SEA_ADRIATIC'),
    ('SEA_IONIAN', 'SEA_AEGEAN'), ('SEA_IONIAN', 'SEA_LEVANT'), ('SEA_AEGEAN', 'SEA_LEVANT'), ('SEA_AEGEAN', 'SEA_MARMARA'),
    ('SEA_MARMARA', 'SEA_BLACK'),
]
SEAS.update(ws.SEAS_WORLD)
for _z, _pts in ws.EXTEND.items():
    SEAS[_z] = (SEAS[_z][0], SEAS[_z][1] + _pts)
SEA_NEIGHBORS += ws.NEIGHBORS_WORLD
sea_pts = []
for zid, (name, pts) in SEAS.items():
    for lon, lat in pts:
        x, y = to_proj(lon, lat)
        sea_pts.append((zid, x, y))

COAST_MIN = 8e3
province_sea = {}
for i, p in enumerate(provs):
    if (coast_len[i] < COAST_MIN and adj[i]) or i not in coast_mid:
        continue
    m = coast_mid[i]
    best = min(sea_pts, key=lambda s: (s[1] - m.x) ** 2 + (s[2] - m.y) ** 2)
    dist = math.hypot(best[1] - m.x, best[2] - m.y)
    if dist > 900e3:
        continue  # inland lake shores only
    province_sea[i] = best[0]

# ---------------------------------------------------------------------------
# ids, names, demographics
# ---------------------------------------------------------------------------
TERRAIN_DEFAULT = {'EGY': 'desert', 'LBY': 'desert', 'DZA': 'desert', 'SAU': 'desert', 'IRQ': 'plains', 'JOR': 'desert',
                   'CHE': 'mountains', 'AUT': 'mountains', 'NOR': 'mountains', 'GEO': 'mountains', 'ARM': 'mountains'}
ids = {}
used = set()
records = []
for i, p in enumerate(provs):
    cur = curated.get(p['key'], {})
    if p['anchors']:
        pid = p['anchors'][0]
        name = cur.get('name_1840') or KEYNAMES[pid]
    else:
        name = cur.get('name_1840') or re.sub(r'\s*\(\d+/\d+\)$', '', p['modern'])
        base = 'PROV_' + slug(cur.get('name_1840') or p['modern'])
        pid = base
        n = 2
        while pid in used or pid in KEYNAMES:
            pid = f'{base}_{n}'
            n += 1
    if cur.get('id'):
        pid = cur['id']
    if pid in used:
        errors.append(f'duplicate id {pid}')
    used.add(pid)
    ids[i] = pid
    records.append((i, p, cur, pid, name))

# ---------------------------------------------------------------------------
# unique names (docs/DECISIONS "Nomes únicos"): a piece of a split modern unit is named after the most populous town
# inside it (Natural Earth populated places), or after its direction in the unit; no two provinces of a country
# share a name
# ---------------------------------------------------------------------------
# towns founded after 1840 (or renamed since) that would be anachronisms as province names
MODERN_TOWNS = {'Brasília', 'Belo Horizonte', 'Goiânia', 'Palmas', 'Boa Vista', 'Porto Velho', 'Rio Branco', 'Campo Grande',
                'Londrina', 'Maringá', 'Johannesburg', 'Kinshasa', 'Nairobi', 'Harare', 'Lusaka', 'Bulawayo', 'Windhoek', 'Kampala',
                'Lubumbashi', 'Kananga', 'Mbuji-Mayi', 'Kisangani', 'Brazzaville', 'Bangui', "N'Djamena", 'Niamey', 'Abuja', 'Dodoma',
                'Lilongwe', 'Gaborone', 'Francistown', 'Port Harcourt', 'Kaduna', 'Jos', 'Enugu', 'Canberra', 'Darwin', 'Alice Springs',
                'Vancouver', 'Calgary', 'Edmonton', 'Regina', 'Saskatoon', 'Winnipeg', 'Anchorage', 'Fairbanks', 'Juneau', 'Seattle',
                'Denver', 'Phoenix', 'Las Vegas', 'Salt Lake City', 'Miami', 'Tel Aviv-Yafo', 'Novosibirsk', 'Magadan', 'Norilsk',
                'Vorkuta', 'Murmansk', 'Karaganda', 'Astana', 'Ulaanbaatar', 'Harbin', 'Dalian', 'Qingdao', 'Shenzhen', 'Haikou',
                'Mar del Plata', 'La Plata', 'Birmingham', 'Tulsa', 'Oklahoma City', 'Wichita', 'Ciudad Juárez',
                'Delicias', 'Torreón', 'Cuauhtémoc', 'Mexicali', 'Tijuana', 'Ciudad Obregón', 'Los Mochis', 'Nuevo Laredo', 'Ensenada', 'Comodoro Rivadavia', 'Neuquén', 'Bahía Blanca', 'Resistencia', 'Formosa', 'Posadas'}
# Natural Earth places with a wrong position
PLACE_ERRORS = {('Natal', 'Amazonas'), ('Crato', 'Amazonas')}
_places = []
for f in json.load(open(os.path.join(ROOT, '.download', 'ne_places.geojson')))['features']:
    q = f['properties']
    if q['name'] in MODERN_TOWNS or (q['name'], q['adm1name']) in PLACE_ERRORS:
        continue
    x, y = to_proj(q['longitude'], q['latitude'])
    _places.append((Point(x, y), q['name'], q['pop_max'] or 0, q['adm0_a3'], q['adm1name'] or ''))
_ptree = STRtree([pl[0] for pl in _places])
DIRS = [('Setentrional', 0, 1), ('Meridional', 0, -1), ('Oriental', 1, 0), ('Ocidental', -1, 0), ('do Nordeste', 1, 1), ('do Noroeste', -1, 1), ('do Sudeste', 1, -1), ('do Sudoeste', -1, -1)]

def split_base(p):
    m = re.match(r'^(.*?)\s*\((\d+)/(\d+)\)$', p['modern'])
    return m.group(1) if m else None

# modern names that did not exist in 1840 (whole units, not split pieces)
PERIOD_NAMES = {('USA', 'Washington'): 'Colúmbia', ('USA', 'Idaho'): 'Snake', ('USA', 'Montana'): 'Alto Missouri', ('USA', 'Wyoming'): 'Passo Sul',
                ('USA', 'Nevada'): 'Grande Bacia', ('USA', 'Colorado'): 'Montanhas Rochosas', ('USA', 'Oklahoma'): 'Território Indígena'}
records = [(i, p, cur, pid, PERIOD_NAMES.get((p['country'], p['modern']), name) if not cur.get('name_1840') and not p['anchors'] else name) for i, p, cur, pid, name in records]
LATE_TOWNS = {'USA', 'CAN', 'AUS', 'NZL', 'KAZ'}
taken = defaultdict(set)  # country → names
for i, p, cur, pid, name in records:
    if cur.get('name_1840') or p['anchors'] or not split_base(p):
        taken[p['country']].add(name)
parent = defaultdict(list)
for i, p, cur, pid, name in records:
    b = split_base(p)
    if b and not cur.get('name_1840') and not p['anchors']:
        parent[(p['country'], b)].append(i)
renamed = {}
for (country, b), members in sorted(parent.items()):
    pc = unary_union([provs[i]['geom'] for i in members]).centroid
    for i in members:
        g = provs[i]['geom']
        # towns where they are old: the Spanish and Portuguese Americas and Asia have colonial or older towns; in the
        # American West, Canada, Australasia, Siberia and Africa's native interior most towns came after 1840
        late = (country in LATE_TOWNS and not (country == 'USA' and provs[i]['lon'] > -95)) or (country == 'RUS' and provs[i]['lon'] > 60) or (provs[i]['owner'].startswith('X') and provs[i]['lat'] < 20 and -20 < provs[i]['lon'] < 55)
        settled = not late
        inside = [k for k in _ptree.query(g, predicate='contains')] if settled else []
        # the town must lie in the same country and state as the piece (Natural Earth misplaces a few)
        towns = sorted((_places[k] for k in inside if _places[k][3] == country and _places[k][4] in (b, '')), key=lambda t: -t[2])
        nm = next((t[1] for t in towns if t[1] not in taken[country] and t[1] != b), None)
        if not nm:
            c = g.centroid
            dx, dy = c.x - pc.x, c.y - pc.y
            L = math.hypot(dx, dy) or 1
            nm = f'{b} Central' if L < math.sqrt(g.area) * 0.35 else max(DIRS, key=lambda d: (d[1] * dx + d[2] * dy) / (L * math.hypot(d[1], d[2])))[0]
            if not nm.startswith(b):
                nm = f'{b} {nm}'
        k = 2
        base_nm = nm
        while nm in taken[country]:
            nm = f'{base_nm} {k}'
            k += 1
        taken[country].add(nm)
        renamed[i] = nm
records = [(i, p, cur, pid, renamed.get(i, name)) for i, p, cur, pid, name in records]
# last pass: any name still repeated inside a country takes its modern unit as a qualifier
_seen = defaultdict(set)
_fixed = []
for i, p, cur, pid, name in sorted(records, key=lambda r: r[3]):
    if name in _seen[p['country']]:
        q = re.sub(r'\s*\(\d+/\d+\)$', '', p['modern'])
        name = f'{name} ({q})' if q and q != name and f'{name} ({q})' not in _seen[p['country']] else f'{name} 2'
    _seen[p['country']].add(name)
    _fixed.append((i, p, cur, pid, name))
records = sorted(_fixed, key=lambda r: r[0])
_dups = defaultdict(list)
for i, p, cur, pid, name in records:
    _dups[(p['country'], name)].append(pid)
DUP_NAMES = {k: v for k, v in _dups.items() if len(v) > 1}
log('split pieces renamed', len(renamed), '· names repeated within a country', len(DUP_NAMES))
for (country, name), pids in sorted(DUP_NAMES.items()):
    errors.append(f'name {name} repeated in {country}: {pids}')

aliases = {
    # province ids of 0.2.0 that the irregular cuts merged into a neighbour (save migration and content refs)
    'PROV_HEILONGJIANG_1_3': 'PROV_INNER_MONGOL_1_6', 'PROV_LA_PAMPA_1_2': 'PROV_LAS_PAMPAS', 'PROV_TAMANGHASSET_4_8': 'PROV_HOGGAR',
    'PROV_VIRGINIA_1_3': 'PROV_WASHINGTON', 'PROV_YAMAL_NENETS_3_4': 'PROV_YAMAL_NENETS_2_4',
}
for i, p, cur, pid, name in records:
    for a in p['anchors'][1:]:
        aliases[a] = pid
    if p['anchors'] and p['anchors'][0] != pid:
        aliases[p['anchors'][0]] = pid

def parse_shares(s, default):
    if not s:
        return {default: 1.0}
    out = {}
    for part in s.split(';'):
        part = part.strip()
        if not part:
            continue
        k, v = part.split(':')
        out[k.strip()] = float(v)
    tot = sum(out.values())
    return {k: round(v / tot, 3) for k, v in out.items()}

DEFAULT_CULTURE = {'GBR': 'english', 'FRA': 'french', 'ESP': 'spanish', 'POR': 'portuguese', 'PRU': 'german', 'AUS': 'german',
                   'RUS': 'russian', 'OTT': 'turkish', 'EGY': 'arab', 'ALG': 'arab', 'MOR': 'arab', 'TUN': 'arab', 'PER': 'persian',
                   'SWE': 'swedish', 'NOR': 'norwegian', 'DEN': 'danish', 'NLD': 'dutch', 'BEL': 'flemish', 'GRE': 'greek',
                   'SRB': 'serbian', 'MNT': 'serbian', 'WAL': 'romanian', 'MOL': 'romanian', 'SAR': 'north_italian',
                   'SIC': 'south_italian', 'PAP': 'north_italian', 'TUS': 'north_italian', 'PAR': 'north_italian',
                   'MOD': 'north_italian', 'LUC': 'north_italian', 'SWI': 'german', 'KRA': 'polish', 'CAU': 'caucasian', 'LUX': 'german'}
DEFAULT_RELIGION = {'GBR': 'protestant', 'PRU': 'protestant', 'RUS': 'orthodox', 'OTT': 'sunni', 'EGY': 'sunni', 'ALG': 'sunni',
                    'MOR': 'sunni', 'TUN': 'sunni', 'PER': 'shia', 'SWE': 'protestant', 'NOR': 'protestant', 'DEN': 'protestant',
                    'NLD': 'protestant', 'GRE': 'orthodox', 'SRB': 'orthodox', 'MNT': 'orthodox', 'WAL': 'orthodox',
                    'MOL': 'orthodox', 'CAU': 'sunni', 'SAX': 'protestant', 'HAN': 'protestant', 'MEC': 'protestant',
                    'OLD': 'protestant', 'BRU': 'protestant', 'HAM': 'protestant', 'BRE': 'protestant', 'LUB': 'protestant',
                    'ANH': 'protestant', 'THU': 'protestant', 'SWR': 'protestant', 'HEK': 'protestant', 'WUR': 'protestant'}

WORLD_CULTURE = {st['id']: st['culture'] for st in wc.STATES}
WORLD_CULTURE.update({k: v[0] for k, v in wc.NATIVE_CULTURE.items()})
WORLD_RELIGION = {st['id']: st['religion'] for st in wc.STATES}
WORLD_RELIGION.update({k: v[1] for k, v in wc.NATIVE_CULTURE.items()})
to_ll = Transformer.from_crs(PROJ, 'EPSG:4326', always_xy=True).transform
# 1840 population outside the curated table: national totals spread by area × density; the US by the census of 1840
TIER_W = {'dense': 4.0, 'default': 1.0, 'sparse': 0.15, 'europe': 1.0}
def _weight(p):
    w = p['area_km2'] * TIER_W.get(p.get('tier', 'europe'), 1.0)
    return w * (0.3 if str(p['owner']).startswith('X') else 1.0)
country_w = defaultdict(float)
state_area = defaultdict(float)
for _i, _p, _cur, _pid, _n in records:
    if not _cur.get('population_k'):
        country_w[_p['country']] += _weight(_p)
    for _m, _a in (_p.get('member_areas') or {}).items():
        state_area[(_p['country'], re.sub(r'\s*\(\d+/\d+\)$', '', _m))] += _a
def world_pop(p):
    if p['country'] == 'USA':
        tot = 0.0
        for m, a in (p.get('member_areas') or {}).items():
            nm = re.sub(r'\s*\(\d+/\d+\)$', '', m)
            sp = wc.US_STATES_1840.get(nm)
            if sp is None:
                sp = 2 if not nm in ('Alaska',) else 5
            tot += sp * a / max(1.0, state_area[('USA', nm)])
        return round(max(1.0, tot), 1)
    total = wc.POP_1840.get(p['country'])
    if total is None:
        return round(max(1.0, p['area_km2'] * 0.002), 1)
    return round(max(1.0, total * _weight(p) / max(1.0, country_w[p['country']])), 1)
def world_dev(p):
    if str(p['owner']).startswith('X'):
        return 1
    d = wc.DEV.get(p['country'], 2)
    if p.get('tier') == 'sparse':
        d = max(1, d - 2)
    if p['anchors']:
        d += 2
    return min(14, d)
provinces_out = []
paths = {}
centroids = {}
for i, p, cur, pid, name in records:
    g = p['gdraw']
    rp = g.representative_point()
    cx, cy = tx(rp.x, rp.y)
    centroids[pid] = [round(cx, 1), round(cy, 1)]
    # tiny kept islands (Heligoland, Malta…) get a minimum visual footprint
    gr = g if g.area > 150e6 else g.buffer(max(0, math.sqrt(150e6 / math.pi) - math.sqrt(g.area / math.pi)), 8)
    paths[pid] = geom_d(gr)
    owner = p['owner']
    world = p.get('tier', 'europe') != 'europe' and not cur
    wcult, wrel = wc.people(p['country'], p['modern'].split(' (')[0], p['lon'], p['lat'], owner) if world else ('', '')
    culture_shares = parse_shares(cur.get('cultures') or wcult, DEFAULT_CULTURE.get(owner, WORLD_CULTURE.get(owner, 'german')))
    religion_shares = parse_shares(cur.get('religions') or wrel, DEFAULT_RELIGION.get(owner, WORLD_RELIGION.get(owner, 'catholic')))
    culture = max(culture_shares, key=lambda k: (culture_shares[k], k))
    religion = max(religion_shares, key=lambda k: (religion_shares[k], k))
    coastal = i in province_sea
    terrain = cur.get('terrain') or (wc.terrain(p['country'], p['modern'], p['lon'], p['lat'], p.get('tier')) if world else TERRAIN_DEFAULT.get(p['country'], 'plains'))
    area = round(p['area_km2'])
    pop = float(cur['population_k']) if cur.get('population_k') else (world_pop(p) if world else round(area * 0.03, 1))
    dev = int(cur['development']) if cur.get('development') else (world_dev(p) if world else 5)
    provinces_out.append({
        'id': pid,
        'name': name,
        'modernName': cur.get('modern_name') or p['modern'],
        'owner': owner,
        'culture': culture, 'cultures': culture_shares,
        'religion': religion, 'religions': religion_shares,
        'population': pop,
        'development': dev,
        'terrain': terrain,
        'port': coastal and province_sea[i] not in ('SEA_CASPIAN',) or (coastal and province_sea[i] == 'SEA_CASPIAN'),
        'seaZone': province_sea.get(i),
        'area': area,
        'centroid': centroids[pid],
        'lonlat': [p['lon'], p['lat']],
        'country': p['country'],
    })
    if cur.get('capital_of'):
        provinces_out[-1]['capitalOf'] = cur['capital_of']

# straits (docs/02 § 4.7)
STRAITS = [('Dover', (1.31, 51.13), (1.86, 50.95)), ('Øresund', (12.6, 56.03), (12.7, 56.05)), ('Grande Belt', (10.8, 55.31), (11.14, 55.33)),
           ('Bósforo', (29.0, 41.05), (29.05, 41.0)), ('Dardanelos', (26.4, 40.2), (26.4, 40.05)), ('Messina', (15.55, 38.19), (15.65, 38.11)),
           ('Gibraltar', (-5.35, 36.14), (-5.81, 35.76)), ('Kerch', (36.47, 45.36), (36.7, 45.25)), ('Bonifácio', (9.16, 41.39), (9.2, 41.24))]
STRAITS += ws.STRAITS_WORLD
strait_rows = []
def prov_at(lon, lat):
    x, y = to_proj(lon, lat)
    pt = Point(x, y)
    idx = tree.query(pt, predicate='intersects')
    if len(idx):
        return int(sorted(idx)[0])
    return int(tree.nearest(pt))
for name, a, b in STRAITS:
    i, j = prov_at(*a), prov_at(*b)
    if i != j:
        adj[i].add(j)
        adj[j].add(i)
    strait_rows.append((name, ids[i], ids[j]))

adjacency = {ids[i]: sorted(ids[j] for j in adj[i]) for i in range(len(provs))}
sea_zones = {}
for zid, (zname, _) in SEAS.items():
    sea_zones[zid] = {'name': zname, 'provinces': sorted(ids[i] for i, z in province_sea.items() if z == zid),
                      'neighbors': sorted({b for a, b in SEA_NEIGHBORS if a == zid} | {a for a, b in SEA_NEIGHBORS if b == zid})}

# ---------------------------------------------------------------------------
# capitals: from state files (capital key place) — capitalOf for the province holding each state's seat
# ---------------------------------------------------------------------------
CAPITALS = {'GBR': 'PROV_LONDON', 'FRA': 'PROV_PARIS', 'AUS': 'PROV_VIENNA', 'PRU': 'PROV_BERLIN', 'RUS': 'PROV_ST_PETERSBURG',
            'OTT': 'PROV_CONSTANTINOPLE', 'EGY': 'PROV_CAIRO', 'ESP': 'PROV_MADRID', 'SAR': 'PROV_TURIN', 'SIC': 'PROV_NAPLES',
            'NLD': 'PROV_AMSTERDAM', 'BEL': 'PROV_BRUSSELS', 'SWE': 'PROV_STOCKHOLM', 'NOR': 'PROV_CHRISTIANIA',
            'DEN': 'PROV_COPENHAGEN', 'POR': 'PROV_LISBON', 'BAV': 'PROV_MUNICH', 'PER': 'PROV_TEHRAN', 'GRE': 'PROV_ATHENS',
            'SAX': 'PROV_DRESDEN', 'HAN': 'PROV_HANOVER', 'WUR': 'PROV_STUTTGART', 'BAD': 'PROV_KARLSRUHE', 'HEK': 'PROV_KASSEL',
            'HED': 'PROV_DARMSTADT', 'NAS': 'PROV_WIESBADEN', 'MEC': 'PROV_SCHWERIN', 'OLD': 'PROV_OLDENBURG',
            'BRU': 'PROV_BRUNSWICK', 'SWR': 'PROV_WEIMAR', 'THU': 'PROV_GOTHA', 'ANH': 'PROV_DESSAU', 'FRK': 'PROV_FRANKFURT',
            'HAM': 'PROV_HAMBURG', 'BRE': 'PROV_BREMEN', 'LUB': 'PROV_LUBECK', 'LUX': 'PROV_LUXEMBOURG', 'PAP': 'PROV_ROME',
            'TUS': 'PROV_FLORENCE', 'PAR': 'PROV_PARMA', 'MOD': 'PROV_MODENA', 'LUC': 'PROV_LUCCA', 'SWI': 'PROV_BERN',
            'SRB': 'PROV_BELGRADE', 'WAL': 'PROV_BUCHAREST', 'MOL': 'PROV_JASSY', 'MNT': 'PROV_CETINJE', 'KRA': 'PROV_KRAKOW',
            'MOR': 'PROV_FEZ', 'TUN': 'PROV_TUNIS', 'CAU': 'PROV_DAGESTAN', 'ALG': 'PROV_MASCARA'}
CAPITALS.update(wc.CAPITALS)
byid = {p['id']: p for p in provinces_out}
for st, kp in CAPITALS.items():
    pid = aliases.get(kp, kp)
    if pid not in byid:
        errors.append(f'capital {kp} of {st} not found')
        continue
    if byid[pid]['owner'] != st:
        errors.append(f'capital {kp} of {st} owned by {byid[pid]["owner"]}')
    byid[pid]['capitalOf'] = st

# ---------------------------------------------------------------------------
# validation (docs/02 § 4.8)
# ---------------------------------------------------------------------------
owners = {p['owner'] for p in provinces_out}
for st in CAPITALS:
    if st not in owners:
        errors.append(f'state {st} has no province')
for p in provinces_out:
    if not adjacency[p['id']] and not p['seaZone']:
        errors.append(f"{p['id']} has no neighbour and no sea zone")
    for k, shares in (('cultures', p['cultures']), ('religions', p['religions'])):
        if abs(sum(shares.values()) - 1) > 0.01:
            errors.append(f"{p['id']} {k} sum != 1")
total_area = sum(p['area'] for p in provinces_out)
log('provinces', len(provinces_out), 'total area km²', total_area, 'coastal', len(province_sea))

for w in warnings:
    log('WARNING', w)
if errors:
    for e in errors:
        log('ERROR', e)
    sys.exit(1)

# ---------------------------------------------------------------------------
# write
# ---------------------------------------------------------------------------
def dump(name, obj, indent=None):
    with open(os.path.join(OUT, name), 'w', encoding='utf-8') as fh:
        json.dump(obj, fh, ensure_ascii=False, indent=indent, sort_keys=False)
        fh.write('\n')

provinces_out.sort(key=lambda p: p['id'])
dump('provinces.json', provinces_out, 1)
dump('adjacency.json', {k: adjacency[k] for k in sorted(adjacency)})
dump('aliases.json', dict(sorted(aliases.items())), 1)
dump('sea-zones.json', sea_zones, 1)
dump('meta.json', {'viewBox': [0, 0, round(W, 1), round(H, 1)], 'projection': 'Miller (drawn); areas in EPSG:8857', 'wrap': True, 'unit': 'km',
                   'straits': strait_rows, 'provinceCount': len(provinces_out)}, 1)
geometry = {
    'viewBox': [0, 0, round(W, 1), round(H, 1)],
    'paths': {k: paths[k] for k in sorted(paths)},
    'edges': sorted([[ids[i], ids[j], d] for i, j, d in edges], key=lambda e: (e[0], e[1])),
    'centroids': {k: centroids[k] for k in sorted(centroids)},
}
dump('geometry.json', geometry)

# curation skeleton for provinces-1840.csv (only rows missing)
skeleton = os.path.join(WORK, 'provinces-1840.skeleton.csv')
with open(skeleton, 'w', newline='', encoding='utf-8') as fh:
    w = csv.writer(fh)
    w.writerow(['key', 'id', 'owner', 'modern_name', 'country', 'lon', 'lat', 'area_km2', 'coastal', 'members',
                'name_1840', 'terrain', 'cultures', 'religions', 'population_k', 'development'])
    for i, p, cur, pid, name in records:
        w.writerow([p['key'], '', p['owner'], p['modern'], p['country'], p['lon'], p['lat'], round(p['area_km2']),
                    'y' if i in province_sea else '', ' | '.join(p['members'][:12]),
                    cur.get('name_1840', ''), cur.get('terrain', ''), cur.get('cultures', ''), cur.get('religions', ''),
                    cur.get('population_k', ''), cur.get('development', '')])
log('ok; geometry bytes', os.path.getsize(os.path.join(OUT, 'geometry.json')))
