// Spec 0.10.1 map-4: the technology map relative to the world of the day.
import type { MapData } from '../game/types';

/** spec 0.10.1 map-4: the technology map is relative to the world of the day — the leader full, the laggard light */
const techMemo = new WeakMap<MapData, { min: number; max: number; leader: string }>();
export function techScale(d: MapData): { min: number; max: number; leader: string } {
  const hit = techMemo.get(d);
  if (hit) return hit;
  const owners = new Set(Object.values(d.owner));
  let min = Infinity;
  let max = -Infinity;
  let leader = '';
  for (const id of [...owners].sort()) {
    const st = d.states[id];
    const lv = d.techLevel[id];
    if (!st || st.native || lv === undefined) continue;
    if (lv < min) min = lv;
    if (lv > max) {
      max = lv;
      leader = id;
    }
  }
  const v = Number.isFinite(min) ? { min, max, leader } : { min: 0, max: 1, leader: '' };
  techMemo.set(d, v);
  return v;
}
/** 0 for the laggard, 1 for the leader; undefined for stateless land */
export function techShare(d: MapData, owner: string): number | undefined {
  const lv = d.techLevel[owner];
  if (lv === undefined || d.states[owner]?.native) return undefined;
  const t = techScale(d);
  return t.max > t.min ? (lv - t.min) / (t.max - t.min) : 1;
}
