/** Deterministic id iteration (INVARIANT: never iterate Object.keys directly in simulation code). */
export function sortedIds<T>(record: Record<string, T>): string[] {
  const keys = Object.keys(record);
  // fast path: records are usually built in sorted order; the result is identical either way
  for (let i = 1; i < keys.length; i++) if (keys[i - 1] > keys[i]) return keys.sort();
  return keys;
}
export function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}
export function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}
export function provinceIdFromName(name: string): string {
  return `PROV_${slugify(name)}`;
}
