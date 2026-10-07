// Map geometry (province paths, shared edges, centroids). Fetched as a static asset so the
// 1.3 MB of path data never goes through the TS type checker or the JS bundle.
import geometryUrl from '../../../../packages/content/map/geometry.json?url';

export interface Geometry {
  viewBox: [number, number, number, number];
  paths: Record<string, string>;
  edges: [string, string, string][];
  centroids: Record<string, [number, number]>;
  /** derived: "a|b" (sorted) → path d */
  edgeIndex: Map<string, string>;
  /** derived: province → neighbours sharing a land edge */
  neighbours: Map<string, string[]>;
  ids: string[];
}

let pending: Promise<Geometry> | undefined;

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

export function loadGeometry(): Promise<Geometry> {
  if (pending) return pending;
  pending = fetch(geometryUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`Falha ao carregar o mapa (${r.status})`);
      return r.json();
    })
    .then((raw: Omit<Geometry, 'edgeIndex' | 'neighbours' | 'ids'>) => {
      const edgeIndex = new Map<string, string>();
      const neighbours = new Map<string, string[]>();
      for (const [a, b, d] of raw.edges) {
        edgeIndex.set(edgeKey(a, b), d);
        if (!neighbours.has(a)) neighbours.set(a, []);
        if (!neighbours.has(b)) neighbours.set(b, []);
        neighbours.get(a)!.push(b);
        neighbours.get(b)!.push(a);
      }
      return { ...raw, edgeIndex, neighbours, ids: Object.keys(raw.paths).sort() };
    });
  return pending;
}
