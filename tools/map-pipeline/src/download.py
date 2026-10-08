"""Downloads source data (idempotent). Natural Earth (public domain) + geoBoundaries (open licenses)."""
import os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
DL = os.path.join(HERE, '..', '.download')
os.makedirs(DL, exist_ok=True)
SOURCES = {
    'ne_admin1.geojson': 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_1_states_provinces.geojson',
    'ne_lakes.geojson': 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_lakes.geojson',
    'ne_places.geojson': 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_populated_places_simple.geojson',
    'gb_DEU_ADM3.geojson': 'https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/DEU/ADM3/geoBoundaries-DEU-ADM3_simplified.geojson',
    'gb_POL_ADM2.geojson': 'https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/POL/ADM2/geoBoundaries-POL-ADM2_simplified.geojson',
}
for name, url in SOURCES.items():
    p = os.path.join(DL, name)
    if os.path.exists(p) and os.path.getsize(p) > 100000:
        continue
    print('downloading', name, file=sys.stderr)
    subprocess.check_call(['curl', '-sSL', '--max-time', '600', '-o', p, url])
print('sources ok', file=sys.stderr)
