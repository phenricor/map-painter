"""Renders work/preview-*.png from the built content (political map + province borders) for visual checks."""
import json, os, sys, glob, re
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.path import Path
from matplotlib.patches import PathPatch

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.join(HERE, '..', '..', '..')
MAP = os.path.join(REPO, 'packages', 'content', 'map')
geo = json.load(open(os.path.join(MAP, 'geometry.json')))
provs = {p['id']: p for p in json.load(open(os.path.join(MAP, 'provinces.json')))}
colors = {}
for f in glob.glob(os.path.join(REPO, 'packages', 'content', 'states', '*.json')):
    s = json.load(open(f))
    colors[s['id']] = s['color']

def parse(d):
    verts, codes = [], []
    for cmd, x, y in re.findall(r'([MLZ])\s*(?:(-?[\d.]+)\s+(-?[\d.]+))?', d):
        if cmd == 'Z':
            verts.append((0, 0)); codes.append(Path.CLOSEPOLY)
        else:
            verts.append((float(x), float(y))); codes.append(Path.MOVETO if cmd == 'M' else Path.LINETO)
    return Path(verts, codes)

def render(name, bbox=None, labels=False, mode='political'):
    W, H = geo['viewBox'][2], geo['viewBox'][3]
    x0, y0, x1, y1 = bbox or (0, 0, W, H)
    fig = plt.figure(figsize=(16, 16 * (y1 - y0) / (x1 - x0)), dpi=110)
    ax = fig.add_axes([0, 0, 1, 1])
    ax.set_facecolor('#b8c9d0')
    for pid, d in geo['paths'].items():
        p = provs[pid]
        c = colors.get(p['owner'], '#cccccc')
        ax.add_patch(PathPatch(parse(d), facecolor=c, edgecolor='#00000033', lw=0.3))
    for a, b, d in geo['edges']:
        if provs[a]['owner'] != provs[b]['owner']:
            ax.add_patch(PathPatch(parse(d), facecolor='none', edgecolor='#222', lw=0.9))
    if labels:
        for pid, (cx, cy) in geo['centroids'].items():
            if x0 <= cx <= x1 and y0 <= cy <= y1:
                ax.text(cx, cy, provs[pid]['name'], fontsize=5, ha='center', va='center')
    ax.set_xlim(x0, x1); ax.set_ylim(y1, y0); ax.set_aspect('equal'); ax.axis('off')
    out = os.path.join(HERE, '..', 'work', f'preview-{name}.png')
    fig.savefig(out); plt.close(fig)
    print(out)

render('europe')
if len(sys.argv) > 1:
    for spec in sys.argv[1:]:
        n, coords = spec.split('=')
        render(n, tuple(float(v) for v in coords.split(',')), labels=True)
