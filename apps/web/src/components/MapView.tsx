import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Geometry } from '../lib/geometry';
import { edgeKey } from '../lib/geometry';
import { content } from '../lib/content';
import { LIGHT, desaturate, mix, ramp, sheetWash, type MapPalette } from '../lib/color';
import type { LensV, MapData as MapDataE, MapFocus, MapMode } from '../game/types';
/** spec 0.30.0: the map data with the lens fetched on demand (local government, trade) */
type MapData = MapDataE & { lens?: LensV };
import { techScale, techShare } from '../lib/techScale';
import { Icon } from './icons';
import { useIsMobile } from '../lib/mobile';
import { MAP_MODES } from '../game/types';
import { MapControls } from './MapControls';

interface Props {
  geo: Geometry;
  data: MapData;
  mode: MapMode;
  dark: boolean;
  selected?: string | null;
  highlight?: string[];
  /** a temporary colouring that wins over the map mode (the peace table on the map) */
  fillOverride?: (id: string) => string | undefined;
  /** frame these provinces when `key` changes */
  focusIds?: { key: string; ids: string[]; pad?: { right?: number; bottom?: number } };
  /** country names are not buttons (a tap always picks the province under it) */
  provincesOnly?: boolean;
  /** spec 0.10.1 map-1: the province and state the map is seen from */
  focus?: Focus;
  /** spec 0.10.2 map-5: pick the culture (religion) the map follows */
  onFocusKey?: (k: string) => void;
  onProvince: (id: string) => void;
  onState: (id: string) => void;
  onContext: (id: string, x: number, y: number) => void;
  onMode: (m: MapMode) => void;
  /** 0.19.4: see MapGL */
  provinceMode?: boolean;
  onProvinceMode?: (on: boolean) => void;
  selectedState?: string | null;
  fabs?: React.ReactNode;
}

const MIN_Z = 1;
const MAX_Z = 12;
const LABEL_ZOOM = 2.5;

/** Static province layer: rendered once, recoloured imperatively. */
const ProvincePaths = memo(function ProvincePaths({ geo }: { geo: Geometry }) {
  return (
    <>
      {geo.ids.map((id) => (
        <path key={id} id={`p-${id}`} data-id={id} d={geo.paths[id]} />
      ))}
    </>
  );
});

export interface Label {
  state: string;
  x: number;
  y: number;
  size: number;
  angle: number;
  name: string;
  major: boolean;
}

export function computeLabels(geo: Geometry, data: MapData): Label[] {
  const prov = content().province;
  const byState = new Map<string, string[]>();
  for (const [pid, owner] of Object.entries(data.owner)) {
    if (!byState.has(owner)) byState.set(owner, []);
    byState.get(owner)!.push(pid);
  }
  const out: Label[] = [];
  for (const [sid, pids] of byState) {
    const st = data.states[sid];
    if (!st) continue;
    // connected components over land edges; label the largest one
    const set = new Set(pids);
    const seen = new Set<string>();
    let best: string[] = [];
    let bestArea = -1;
    for (const p of pids) {
      if (seen.has(p)) continue;
      const comp: string[] = [];
      const stack = [p];
      seen.add(p);
      while (stack.length) {
        const c = stack.pop()!;
        comp.push(c);
        for (const n of geo.neighbours.get(c) ?? []) if (set.has(n) && !seen.has(n)) (seen.add(n), stack.push(n));
      }
      const area = comp.reduce((a, c) => a + (prov.get(c)?.area ?? 1000), 0);
      if (area > bestArea) (bestArea = area), (best = comp);
    }
    let sw = 0;
    let sx = 0;
    let sy = 0;
    for (const c of best) {
      const ce = geo.centroids[c];
      if (!ce) continue;
      const w = (prov.get(c)?.area ?? 1000) * 0.7 + (prov.get(c)?.population ?? 100) * 20;
      sw += w;
      sx += ce[0] * w;
      sy += ce[1] * w;
    }
    if (!sw) continue;
    const cx = sx / sw;
    const cy = sy / sw;
    // principal axis for a gentle cartographic tilt
    let cxx = 0;
    let cyy = 0;
    let cxy = 0;
    for (const c of best) {
      const ce = geo.centroids[c];
      if (!ce) continue;
      const w = prov.get(c)?.area ?? 1000;
      cxx += w * (ce[0] - cx) ** 2;
      cyy += w * (ce[1] - cy) ** 2;
      cxy += w * (ce[0] - cx) * (ce[1] - cy);
    }
    let angle = best.length > 2 ? (0.5 * Math.atan2(2 * cxy, cxx - cyy) * 180) / Math.PI : 0;
    if (angle > 90) angle -= 180;
    if (angle < -90) angle += 180;
    angle = Math.max(-28, Math.min(28, angle));
    const major = st.tier === 'great_power' || sid === data.player;
    const base = Math.sqrt(bestArea) * 0.115;
    const name = st.name;
    // shrink long names so they stay inside their territory
    const lenFactor = Math.min(1, 12 / Math.max(8, name.length));
    let size = Math.max(st.tier === 'great_power' ? 70 : 24, Math.min(190, base * (0.6 + 0.4 * lenFactor)));
    if (sid === data.player && st.tier !== 'great_power') size = Math.max(size, 34);
    out.push({ state: sid, x: cx, y: cy, size, angle, name, major });
  }
  return out;
}

/** spec 0.10.0 pib-5: the resource tags, named and coloured from the palette */
export const RESOURCE_PT: Record<string, string> = { coal: 'carvão', iron: 'ferro', saltpeter: 'salitre', rubber: 'borracha', cotton: 'algodão', colonial: 'coloniais', opium: 'ópio', grain: 'grãos' };
const RESOURCE_COLOR = (P: MapPalette): Record<string, string> => ({
  coal: mix(P.land, '#000000', 0.55),
  iron: mix(P.war, '#000000', 0.35),
  saltpeter: mix(P.land, '#ffffff', 0.55),
  rubber: mix(P.good, '#000000', 0.35),
  cotton: mix(P.gilt, '#ffffff', 0.55),
  colonial: mix(P.good, P.gilt, 0.5),
  opium: mix(P.war, P.gilt, 0.4),
  grain: P.gilt,
});

/** how much lighter a dependency is drawn than its overlord: the more autonomous, the lighter (docs/11 § 7.7) */
const AUTONOMY_LIGHT: Record<string, number> = { vassal: 0.15, protectorate: 0.28, protected: 0.4, company: 0.5, dominion: 0.62 };

/** spec 0.10.1 map-1: what the map is seen from — the tapped province (culture, religion) and its state (diplomacy,
 *  interests, rivalries, naval reach). Without it, the modes show the player as before. */
export interface Focus {
  province?: string | null;
  state?: MapFocus | null;
  /** spec 0.10.2 map-5: the culture (religion) picked in the legend; by default the tapped province's largest */
  key?: string | null;
}

/** spec 0.10.2 map-5: the culture (religion) in focus and its share in a province (0 where it does not live) */
export function focusKey(mode: MapMode, d: MapData, f?: Focus): string | undefined {
  if (!f?.province || (mode !== 'culture' && mode !== 'religion')) return undefined;
  return f.key ?? (mode === 'culture' ? d.culture[f.province] : d.religion[f.province]);
}
export function shareOf(mode: MapMode, d: MapData, id: string, key: string): number {
  const mix = (mode === 'culture' ? d.cultureMix : d.religionMix)?.[id];
  const hit = mix?.find(([k]) => k === key);
  if (hit) return hit[1];
  const main = mode === 'culture' ? d.culture[id] : d.religion[id];
  return main === key ? ((mode === 'culture' ? d.cultureShare[id] : d.religionShare[id]) ?? 1) : 0;
}
/** the modes that answer a tap */
export const FOCUS_MODES: MapMode[] = ['culture', 'religion', 'diplomatic', 'interests', 'rivals', 'reach'];
/** the modes that need the engine's view of the focused state */
export const STATE_FOCUS_MODES: MapMode[] = ['diplomatic', 'interests', 'rivals', 'reach'];

const INTEREST_LEVEL_PT = ['', 'pouco', 'médio', 'alto', 'vital'];

/** hover text of a province; the Spheres and Interests modes say who protects it and in which region it lies */
export function tipText(id: string, d: MapData, mode: MapMode, f?: Focus): string {
  const c = content();
  const st = d.states[d.owner[id]];
  const owner = st?.name ?? d.owner[id];
  const ctl = d.controller[id] ? ` (ocupada por ${d.states[d.controller[id]]?.name ?? d.controller[id]})` : '';
  const name = c.province.get(id)?.name ?? id;
  if (mode === 'spheres' && st) {
    const of = st.overlord ? `${st.autonomy ?? 'dependência'} de ${d.states[st.overlord]?.name ?? st.overlord}` : st.sphereOf ? `na esfera de ${d.states[st.sphereOf]?.name ?? st.sphereOf}` : st.tier === 'great_power' ? 'grande potência' : st.lead ? 'suserano' : 'fora de esferas';
    return `${name}, ${owner}${ctl} — ${of}${st.contested ? ', influência disputada' : ''}`;
  }
  // spec 0.18.0 ui-6: the side and the theater
  if (mode === 'war' && d.warLens) {
    const L = d.warLens;
    const side = L.side[d.owner[id]];
    const th = L.theaters.find((t) => t.provinces.includes(id));
    return `${name}, ${owner}${ctl} — ${side === 'me' ? 'seu lado' : side === 'ally' ? 'aliado' : side === 'enemy' ? 'inimigo' : 'fora da guerra'}${th ? ` · teatro ${th.name}` : ''}`;
  }
  // spec 0.30.0: who governs the region, and the trade region with its dominant trader
  if (mode === 'localgov' && d.lens && 'provinces' in d.lens) {
    const e = d.lens.provinces[id];
    return `${name}, ${owner}${ctl} — ${d.subregionNames[d.subregion[id]] ?? ''}${e ? (e[1] ? ' · alinhada ao governo' : ' · desalinhada') : ''}`;
  }
  if (mode === 'trade' && d.lens && 'regions' in d.lens) {
    const r = d.lens.regions.find((x) => x.id === (d.lens as { regionOf: Record<string, string> }).regionOf[id]);
    return `${name}, ${owner}${ctl} — ${r ? `${r.name}${r.dominant ? `: domina ${r.dominant.name}` : ': disputada'}${r.mine > 0.01 ? ` · sua parte ${Math.round(r.mine * 100)}%` : ''}` : 'fora das rotas'}`;
  }
  // spec 0.14.0 geo-1: the region and its continent
  if (mode === 'regions') return `${name}, ${owner}${ctl} — ${d.subregionNames[d.subregion[id]] ?? ''}`;
  if (mode === 'tech' && st) {
    const lv = d.techLevel[d.owner[id]];
    const t = techScale(d);
    const pct = lv !== undefined && t.max > 0 ? Math.round((lv / t.max) * 100) : undefined;
    const lead = d.states[t.leader]?.name ?? t.leader;
    return `${name}, ${owner} — nível ${lv?.toFixed(1).replace('.', ',') ?? '?'}${pct !== undefined ? d.owner[id] === t.leader ? ' · o mais avançado do mundo' : ` · ${pct}% do líder, ${lead}` : ''}`;
  }
  const fs = f?.state;
  if (fs && st && STATE_FOCUS_MODES.includes(mode)) {
    const o = d.owner[id];
    const who = fs.name;
    if (o === fs.id) return `${name}, ${owner}${ctl}`;
    if (mode === 'diplomatic') {
      const tag = fs.atWar.includes(o) ? 'em guerra' : fs.allies.includes(o) ? 'aliado' : `relação ${fs.relations[o] ?? 0}`;
      return `${name}, ${owner}${ctl} — com ${who}: ${tag}`;
    }
    if (mode === 'interests') {
      const r = d.region[id];
      const rn = c.bundle.regions.find((x) => x.id === r)?.name ?? r;
      const lv = fs.interests[r];
      return `${name}, ${owner}${ctl} — ${rn}${lv ? `: interesse ${INTEREST_LEVEL_PT[lv]} de ${who}` : ''}`;
    }
    if (mode === 'rivals') {
      const tag = fs.rivals.includes(o) ? ` — rival de ${who}` : fs.rivalledBy.includes(o) ? ` — rivaliza com ${who}` : fs.rivalsOfRivals.includes(o) ? ` — rival dos rivais de ${who}` : '';
      return `${name}, ${owner}${ctl}${tag}`;
    }
    if (mode === 'reach') {
      const z = c.seaZone.get(id);
      const tag = fs.navalThreats.includes(o) ? ` — a frota deles alcança as costas de ${who}` : z && fs.reachZones.includes(z) ? ` — ao alcance da frota de ${who}` : '';
      return `${name}, ${owner}${ctl}${tag}`;
    }
  }
  if (mode === 'reach' && st) {
    const z = c.seaZone.get(id);
    const tag = d.owner[id] === d.player ? '' : d.navalThreats.includes(d.owner[id]) ? ' — a frota deles alcança nossas costas' : z && d.reachZones.includes(z) ? ' — ao alcance da nossa frota' : '';
    return `${name}, ${owner}${ctl}${tag}`;
  }
  if (mode === 'rivals' && st) {
    const o = d.owner[id];
    const tag = d.rivals.includes(o) ? ' — seu rival' : d.rivalledBy.includes(o) ? ' — rivaliza com você' : d.rivalsOfRivals.includes(o) ? ' — rival dos seus rivais' : '';
    return `${name}, ${owner}${ctl}${tag}`;
  }
  if (mode === 'gdp' && st) {
    const v = d.gdpHead[id];
    return `${name}, ${owner}${ctl} — ${v === undefined ? 'sem dados' : `PIB por habitante ${String(v).replace('.', ',')}× a média do mundo`}`;
  }
  if (mode === 'resources') {
    const t = d.resources[id];
    return `${name}, ${owner}${ctl} — ${t?.length ? t.map((x) => RESOURCE_PT[x] ?? x).join(', ') : 'sem recursos marcados'}`;
  }
  if (mode === 'interests') {
    const r = d.region[id];
    const rn = c.bundle.regions.find((x) => x.id === r)?.name ?? r;
    return `${name}, ${owner}${ctl} — ${rn}${d.interests.includes(r) ? ' (interesse nosso)' : ''}`;
  }
  const fk = focusKey(mode, d, f);
  if (fk) {
    const nm = (mode === 'culture' ? c.culture.get(fk)?.name : c.religion.get(fk)?.name) ?? fk;
    const sh = shareOf(mode, d, id, fk);
    return `${name}, ${owner}${ctl} — ${sh >= 0.05 ? `${nm.toLowerCase()} ${Math.round(sh * 100)}% aqui` : `sem ${nm.toLowerCase()}`}`;
  }
  const cul = c.culture.get(d.culture[id])?.name ?? d.culture[id];
  const rel = c.religion.get(d.religion[id])?.name ?? d.religion[id];
  return `${name}, ${owner}${ctl} — ${cul.toLowerCase()}, ${rel.toLowerCase()}`;
}

/** hatched provinces: occupation; in the Spheres mode also protectorates and contested states (docs/11 § 7.6) */
/** spec 0.18.0 ui-6: the War lens' colours for the player's side and its allies */
const WAR_ME = '#7a2f4b';
const WAR_ALLY = '#4f7393';

/** spec 0.18.0 ui-6: the stripes of an occupied province take the occupier's colour; rebels' stay black (null) */
export function hatchColor(id: string, d: MapData): string | null {
  const c = d.controller[id];
  const st = c ? d.states[c] : undefined;
  return st && !st.rebel ? st.color : null;
}

export function hatched(id: string, d: MapData, mode: MapMode): boolean {
  if (d.controller[id]) return true;
  if (mode !== 'spheres') return false;
  const st = d.states[d.owner[id]];
  return !!st && (!!st.contested || st.autonomy === 'protectorate' || st.autonomy === 'vassal');
}

/** the colour a province is painted with on the political map: its owner's, lighter for a dependency (its overlord's) */
export function politicalBase(id: string, d: MapData): string | undefined {
  const st = d.states[d.owner[id]];
  if (!st) return undefined;
  if (st.overlord && d.states[st.overlord]) return mix(d.states[st.overlord].color, '#ffffff', 0.42);
  return st.color;
}

export function provinceFill(id: string, d: MapData, mode: MapMode, P: MapPalette, f?: Focus): string {
  const c = content();
  const owner = d.owner[id];
  const st = d.states[owner];
  switch (mode) {
    case 'political': {
      // 0.19.4: the 1840 sheet's watercolour wash
      const base = politicalBase(id, d);
      return base ? sheetWash(base) : P.tint(P.land);
    }
    case 'culture':
    case 'religion': {
      const key = mode === 'culture' ? d.culture[id] : d.religion[id];
      // map-2/map-5: with a province tapped, its culture (religion) wherever it lives — full where it is the
      // majority, lighter where it is a minority (from 5%) — and the rest faded
      const fk = focusKey(mode, d, f);
      if (fk) {
        const sh = shareOf(mode, d, id, fk);
        if (sh < 0.05) return P.tint(mix(P.land, P.paper, 0.55));
        const fbase = (mode === 'culture' ? c.culture.get(fk)?.color : c.religion.get(fk)?.color) ?? '#999999';
        return P.tint(mix(fbase, P.paper, Math.max(0, Math.min(0.75, (1 - sh) * 0.8))));
      }
      const share = mode === 'culture' ? d.cultureShare[id] ?? 1 : d.religionShare[id] ?? 1;
      const base = (mode === 'culture' ? c.culture.get(key)?.color : c.religion.get(key)?.color) ?? '#999999';
      return P.tint(mix(desaturate(base, Math.max(0, Math.min(0.8, (1 - share) * 1.3))), P.land, Math.max(0, (0.9 - share) * 0.5)));
    }
    case 'development':
      return P.tint(ramp(P.seqDev, (d.dev[id] ?? 0) / 22));
    case 'unrest':
      return P.tint(ramp(P.seqUnrest, Math.pow((d.unrest[id] ?? 0) / 100, 0.7)));
    case 'diplomatic': {
      const fs = f?.state;
      if (fs) {
        if (owner === fs.id) return P.tint(P.gilt);
        if (!st || st.native) return P.tint(P.land);
        if (fs.atWar.includes(owner)) return P.tint(P.war);
        if (fs.allies.includes(owner)) return P.tint(P.good);
        return P.tint(ramp(P.diverging, ((fs.relations[owner] ?? 0) + 100) / 200));
      }
      if (owner === d.player) return P.tint(P.gilt);
      if (st?.atWarWithPlayer) return P.tint(P.war);
      const rel = st?.relation ?? 0;
      return P.tint(ramp(P.diverging, (rel + 100) / 200));
    }
    case 'rail': {
      // on the network (darker = denser), rails cut off from the capital, no rails yet
      const lvl = d.rail[id] ?? 0;
      if (d.railNet[id]) return P.tint(ramp(P.seqDev, 0.55 + 0.45 * ((lvl - d.railLevel) / Math.max(1, 5 - d.railLevel))));
      if (lvl >= d.railLevel) return P.tint(mix(P.war, P.land, 0.45));
      return P.tint(ramp(P.seqDev, 0.12 * lvl));
    }
    case 'spheres': {
      // docs/11 §§ 7.6–7.7: great powers in full colour, their protected states light, dependencies by autonomy
      if (!st) return P.tint(P.land);
      if (st.lead && !st.overlord) return P.tint(st.color);
      if (st.overlord && d.states[st.overlord]) return P.tint(mix(d.states[st.overlord].color, '#ffffff', AUTONOMY_LIGHT[st.autonomy ?? 'protectorate'] ?? 0.3));
      if (st.sphereOf && d.states[st.sphereOf]) return P.tint(mix(d.states[st.sphereOf].color, '#ffffff', 0.6));
      return P.tint(mix(P.land, '#ffffff', 0.25));
    }
    case 'interests': {
      const fs = f?.state;
      if (fs) {
        if (owner === fs.id) return P.tint(P.gilt);
        const r = d.region[id];
        const lv = fs.interests[r] ?? 0;
        if (lv) return P.tint(mix(P.gilt, P.land, [0.85, 0.82, 0.62, 0.4, 0.15][lv]));
        return P.tint(P.land);
      }
      if (owner === d.player) return P.tint(P.gilt);
      const r = d.region[id];
      if (d.interests.includes(r)) return P.tint(mix(P.gilt, P.land, 0.55));
      return P.tint(P.land);
    }
    case 'tech': {
      // spec 0.10.1 map-4: relative to the world of the day — the leader in the strongest colour, the laggard lightest
      const t = techShare(d, owner);
      return t === undefined ? P.tint(P.land) : P.tint(ramp(P.seqDev, t));
    }
    case 'reach': {
      const fs = f?.state;
      const me = fs?.id ?? d.player;
      if (owner === me) return P.tint(P.gilt);
      if ((fs?.navalThreats ?? d.navalThreats).includes(owner)) return P.tint(mix(P.war, P.land, 0.35));
      const z = c.seaZone.get(id);
      if (z && (fs?.reachZones ?? d.reachZones).includes(z)) return P.tint(mix(P.gilt, P.land, 0.55));
      return P.tint(P.land);
    }
    case 'rivals': {
      // spec 0.10.0 riv-5: your rivals in red, their rivals (your potential friends) in green, who rivals you in orange;
      // spec 0.10.1 map-3: the same for the state tapped
      const fs = f?.state;
      if (owner === (fs?.id ?? d.player)) return P.tint(P.gilt);
      if ((fs?.rivals ?? d.rivals).includes(owner)) return P.tint(mix(P.war, P.land, 0.25));
      if ((fs?.rivalledBy ?? d.rivalledBy).includes(owner)) return P.tint(mix(P.war, P.gilt, 0.5));
      if ((fs?.rivalsOfRivals ?? d.rivalsOfRivals).includes(owner)) return P.tint(mix(P.good, P.land, 0.35));
      return P.tint(P.land);
    }
    case 'gdp': {
      // spec 0.10.0 pib-15: ¼ to 4× the world's average, on a log scale
      const v = d.gdpHead[id];
      if (v === undefined) return P.tint(P.land);
      return P.tint(ramp(P.seqDev, Math.max(0, Math.min(1, (Math.log2(Math.max(0.01, v)) + 2) / 4))));
    }
    case 'war': {
      // spec 0.18.0 ui-6: the land by side in the player's war; the coasts of the others by who holds their sea
      const L = d.warLens;
      if (!L) return P.tint(mix(P.land, '#ffffff', 0.15));
      const side = L.side[owner];
      if (side === 'me') return P.tint(WAR_ME);
      if (side === 'ally') return P.tint(WAR_ALLY);
      if (side === 'enemy') return P.tint(P.war);
      const z = c.seaZone.get(id);
      const dom = z ? L.seas[z] : undefined;
      if (dom === 'us') return P.tint(mix(WAR_ME, P.land, 0.72));
      if (dom === 'them') return P.tint(mix(P.war, P.land, 0.72));
      if (dom === 'contested') return P.tint(mix(P.gilt, P.land, 0.6));
      return P.tint(mix(P.land, '#ffffff', 0.15));
    }
    case 'regions': {
      // spec 0.14.0 geo-1: each region its own shade, steady from turn to turn (by its id)
      const r = d.subregion[id];
      if (!r) return P.tint(P.land);
      let h = 0;
      for (let i = 0; i < r.length; i++) h = (h * 31 + r.charCodeAt(i)) % 9973;
      return P.tint(mix(REGION_HUES[h % REGION_HUES.length], P.land, 0.35 + ((h >> 3) % 4) * 0.08));
    }
    case 'resources': {
      const t = d.resources[id]?.[0];
      if (!t) return P.tint(mix(P.land, '#ffffff', 0.2));
      return P.tint(RESOURCE_COLOR(P)[t] ?? P.land);
    }
    case 'localgov': {
      // spec 0.30.0 ADM: the loyalty's colour; a misaligned region is washed out
      const e = d.lens && 'provinces' in d.lens ? d.lens.provinces[id] : undefined;
      if (!e) return P.tint(mix(P.land, '#ffffff', 0.2));
      return P.tint(e[1] ? mix(e[0], P.land, 0.15) : mix(e[0], P.land, 0.65));
    }
    case 'trade': {
      // spec 0.30.0 COM: the trade region in its dominant trader's colour; the player's regions in gilt; disputed pale
      const L = d.lens && 'regions' in d.lens ? d.lens : undefined;
      const r = L ? L.regions.find((x) => x.id === L.regionOf[id]) : undefined;
      if (!r) return P.tint(mix(P.land, '#ffffff', 0.2));
      if (r.dominant?.id === d.player) return P.tint(P.gilt);
      if (r.color) return P.tint(mix(r.color, P.land, 0.3));
      return P.tint(mix(P.land, '#ffffff', 0.1));
    }
    case 'ambition': {
      if (d.ambitionTargets.includes(id)) return P.tint(P.gilt);
      if (d.antagonists.includes(owner)) return P.tint(mix(P.war, P.land, 0.35));
      if (owner === d.player) return P.tint(mix(P.gilt, P.land, 0.6));
      return P.tint(P.land);
    }
  }
}

/** spec 0.14.0: the shades of the region lens (cool and warm, mixed with the land so names stay legible) */
const REGION_HUES = ['#4e79a7', '#f28e2b', '#59a14f', '#b07aa1', '#edc948', '#76b7b2', '#e15759', '#9c755f', '#ff9da7', '#bab0ac'];

export function MapView(props: Props) {
  const mobile = useIsMobile();
  const { geo, data, mode, dark } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<SVGGElement>(null);
  const provRef = useRef<SVGGElement>(null);
  const hoverRef = useRef<SVGPathElement>(null);
  const hatchRef = useRef<SVGPatternElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const pathEls = useRef(new Map<string, SVGPathElement>());
  const view = useRef({ x: 0, y: 0, z: 1, base: 1 });
  const [zoomed, setZoomed] = useState(false);
  const [zoomPct, setZoomPct] = useState(1);
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number; samples: { x: number; y: number; t: number }[] } | null>(null);
  const inertia = useRef<number>(0);
  const hovered = useRef<string | null>(null);
  const suppressClick = useRef(false);
  // 0.19.4: the printed sheet in both themes
  const P = LIGHT;
  void dark;

  // ---------------------------------------------------------------- label declutter (screen space, after zoom settles)
  const declutterTimer = useRef<number>(0);
  const declutter = useCallback(() => {
    const svg = wrapRef.current?.querySelector('svg.map');
    if (!svg) return;
    const zoomedNow = view.current.z >= LABEL_ZOOM;
    const els = [...svg.querySelectorAll<SVGTextElement>('text.lbl')];
    els.forEach((e) => e.classList.remove('clash'));
    const vis = els
      .filter((e) => zoomedNow || e.classList.contains('major'))
      .map((e) => ({ e, r: e.getBoundingClientRect(), pri: (e.dataset.state === dataRef.current.player ? 1e9 : 0) + parseFloat(getComputedStyle(e).fontSize) * (e.textContent?.length ?? 1) }))
      .sort((a, b) => b.pri - a.pri);
    const kept: DOMRect[] = [];
    for (const v of vis) {
      const r = v.r;
      const padX = r.width * 0.12;
      const padY = r.height * 0.22;
      const hit = kept.some((k) => r.left + padX < k.right && r.right - padX > k.left && r.top + padY < k.bottom && r.bottom - padY > k.top);
      if (hit) v.e.classList.add('clash');
      else kept.push(r);
    }
  }, []);
  const scheduleDeclutter = useCallback(() => {
    clearTimeout(declutterTimer.current);
    declutterTimer.current = window.setTimeout(declutter, 140);
  }, [declutter]);

  // ---------------------------------------------------------------- transform
  const apply = useCallback(() => {
    const v = view.current;
    const k = v.base * v.z;
    const g = rootRef.current;
    if (!g) return;
    g.setAttribute('transform', `translate(${v.x.toFixed(2)} ${v.y.toFixed(2)}) scale(${k.toFixed(5)})`);
    g.style.setProperty('--inv', String(1 / k));
    hatchRef.current?.setAttribute('patternTransform', `rotate(45) scale(${(1 / k).toFixed(5)})`);
    const z = v.z >= LABEL_ZOOM;
    setZoomed((p) => (p === z ? p : z));
    setZoomPct(Math.round(v.z * 10) / 10);
    scheduleDeclutter();
  }, [scheduleDeclutter]);

  const clamp = useCallback(() => {
    const v = view.current;
    const el = wrapRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const k = v.base * v.z;
    const mw = geo.viewBox[2] * k;
    const mh = geo.viewBox[3] * k;
    const margin = 0.35;
    v.x = Math.min(w * (1 - margin), Math.max(w * margin - mw, v.x));
    v.y = Math.min(h * (1 - margin), Math.max(h * margin - mh, v.y));
  }, [geo]);

  const fit = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const [, , W, H] = geo.viewBox;
    const base = Math.min(w / W, h / H) * 1.12;
    const v = view.current;
    v.base = base;
    v.z = 1;
    v.x = (w - W * base) / 2;
    v.y = (h - H * base) / 2;
    apply();
  }, [geo, apply]);

  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      const v = view.current;
      const nz = Math.max(MIN_Z, Math.min(MAX_Z, v.z * factor));
      const f = nz / v.z;
      if (f === 1) return;
      v.x = px - (px - v.x) * f;
      v.y = py - (py - v.y) * f;
      v.z = nz;
      clamp();
      apply();
    },
    [apply, clamp],
  );

  useLayoutEffect(() => {
    fit();
    const el = wrapRef.current;
    if (!el) return;
    let lastW = el.clientWidth;
    let lastH = el.clientHeight;
    const ro = new ResizeObserver(() => {
      const v = view.current;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (!w || !h) return;
      const [, , W, H] = geo.viewBox;
      const base = Math.min(w / W, h / H) * 1.12;
      // keep the centre of the view stable
      const cx = (lastW / 2 - v.x) / (v.base * v.z);
      const cy = (lastH / 2 - v.y) / (v.base * v.z);
      v.base = base;
      v.x = w / 2 - cx * base * v.z;
      v.y = h / 2 - cy * base * v.z;
      lastW = w;
      lastH = h;
      clamp();
      apply();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, geo, apply, clamp]);

  // frame what the caller asks (the state search, spec 0.5.0 ui-12; the peace table's provinces)
  useEffect(() => {
    const f = props.focusIds;
    const el = wrapRef.current;
    if (!f?.ids.length || !el) return;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const id of f.ids) {
      const c = geo.centroids[id];
      if (!c) continue;
      x0 = Math.min(x0, c[0]);
      y0 = Math.min(y0, c[1]);
      x1 = Math.max(x1, c[0]);
      y1 = Math.max(y1, c[1]);
    }
    if (!Number.isFinite(x0)) return;
    const v = view.current;
    const w = Math.max(120, el.clientWidth - (f.pad?.right ?? 0));
    const h = Math.max(120, el.clientHeight - (f.pad?.bottom ?? 0));
    const bw = Math.max(260, (x1 - x0) * 1.6);
    const bh = Math.max(200, (y1 - y0) * 1.6);
    v.z = Math.max(MIN_Z, Math.min(MAX_Z, Math.min(w / (bw * v.base), h / (bh * v.base))));
    const k = v.base * v.z;
    v.x = w / 2 - ((x0 + x1) / 2) * k;
    v.y = h / 2 - ((y0 + y1) / 2) * k;
    clamp();
    apply();
  }, [props.focusIds?.key]);

  // wheel zoom (non-passive so we can prevent page zoom/scroll)
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(inertia.current);
      const r = el.getBoundingClientRect();
      const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
      zoomAt(Math.exp(-dy * 0.0016), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  // ---------------------------------------------------------------- pointer: pan with inertia, pinch zoom,
  // double tap to zoom in, long press for the context menu (touch has no right click)
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);
  const longPress = useRef(0);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const localPoint = (cx: number, cy: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: cx - r.left, y: cy - r.top };
  };
  const pinchState = () => {
    const [a, b] = [...touches.current.values()];
    return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    cancelAnimationFrame(inertia.current);
    clearTimeout(longPress.current);
    suppressClick.current = false;
    touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (touches.current.size === 2) {
      // second finger: switch from pan to pinch
      pinch.current = pinchState();
      drag.current = null;
      suppressClick.current = true;
      hideTip();
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
    if (e.pointerType === 'touch') {
      const target = e.target as Element;
      const cx = e.clientX;
      const cy = e.clientY;
      longPress.current = window.setTimeout(() => {
        const d = drag.current;
        if (!d || d.moved || touches.current.size !== 1) return;
        const id = target.getAttribute('data-id');
        if (!id) return;
        suppressClick.current = true;
        drag.current = null;
        if (navigator.vibrate) navigator.vibrate(12);
        const pt = localPoint(cx, cy);
        props.onContext(id, pt.x, pt.y);
      }, 480);
    }
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pz = pinch.current;
    if (pz && touches.current.size >= 2) {
      const now = pinchState();
      const pt = localPoint(now.mx, now.my);
      view.current.x += now.mx - pz.mx;
      view.current.y += now.my - pz.my;
      if (pz.dist > 0) zoomAt(now.dist / pz.dist, pt.x, pt.y);
      else {
        clamp();
        apply();
      }
      pinch.current = now;
      return;
    }
    const d = drag.current;
    if (d && d.id === e.pointerId) {
      const dx = e.clientX - d.x;
      const dy = e.clientY - d.y;
      if (!d.moved && Math.hypot(dx, dy) > (e.pointerType === 'touch' ? 9 : 5)) {
        d.moved = true;
        clearTimeout(longPress.current);
        wrapRef.current?.setPointerCapture(e.pointerId);
        wrapRef.current?.classList.add('panning');
        hideTip();
      }
      if (d.moved) {
        view.current.x += dx;
        view.current.y += dy;
        d.x = e.clientX;
        d.y = e.clientY;
        d.samples.push({ x: e.clientX, y: e.clientY, t: performance.now() });
        if (d.samples.length > 6) d.samples.shift();
        clamp();
        apply();
        return;
      }
    }
    if (!drag.current?.moved && e.pointerType === 'mouse') updateHover(e);
  };
  const onPointerUp = (e: React.PointerEvent) => {
    clearTimeout(longPress.current);
    touches.current.delete(e.pointerId);
    if (pinch.current) {
      if (touches.current.size < 2) pinch.current = null;
      // the remaining finger may keep panning from where it is
      const rest = [...touches.current.entries()][0];
      drag.current = rest ? { x: rest[1].x, y: rest[1].y, moved: true, id: rest[0], samples: [] } : null;
      return;
    }
    const d = drag.current;
    drag.current = null;
    wrapRef.current?.classList.remove('panning');
    if (!d) return;
    if (!d.moved) {
      // double tap zooms in around the finger
      if (e.pointerType === 'touch') {
        const now = performance.now();
        const lt = lastTap.current;
        if (lt && now - lt.t < 320 && Math.hypot(e.clientX - lt.x, e.clientY - lt.y) < 36) {
          lastTap.current = null;
          suppressClick.current = true;
          const pt = localPoint(e.clientX, e.clientY);
          zoomAt(1.9, pt.x, pt.y);
          return;
        }
        lastTap.current = { t: now, x: e.clientX, y: e.clientY };
      }
      return;
    }
    suppressClick.current = true;
    try {
      wrapRef.current?.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    const s = d.samples;
    if (s.length < 2) return;
    const a = s[0];
    const b = s[s.length - 1];
    const dt = Math.max(1, b.t - a.t);
    if (performance.now() - b.t > 80) return;
    let vx = (b.x - a.x) / dt;
    let vy = (b.y - a.y) / dt;
    let last = performance.now();
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    const step = (now: number) => {
      const t = now - last;
      last = now;
      view.current.x += vx * t;
      view.current.y += vy * t;
      const decay = Math.pow(0.93, t / 16);
      vx *= decay;
      vy *= decay;
      clamp();
      apply();
      if (Math.hypot(vx, vy) > 0.02) inertia.current = requestAnimationFrame(step);
    };
    inertia.current = requestAnimationFrame(step);
  };

  // ---------------------------------------------------------------- hover tooltip
  const hideTip = () => {
    hovered.current = null;
    if (tipRef.current) tipRef.current.style.display = 'none';
    hoverRef.current?.setAttribute('d', '');
  };
  const dataRef = useRef(data);
  dataRef.current = data;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const focusRef = useRef(props.focus);
  focusRef.current = props.focus;
  const updateHover = (e: React.PointerEvent) => {
    const t = e.target as Element;
    const id = t instanceof SVGPathElement ? t.getAttribute('data-id') : null;
    const tip = tipRef.current;
    if (!id || !tip) {
      if (hovered.current) hideTip();
      return;
    }
    const r = wrapRef.current!.getBoundingClientRect();
    if (hovered.current !== id) {
      hovered.current = id;
      hoverRef.current?.setAttribute('d', geo.paths[id] ?? '');
      tip.textContent = tipText(id, dataRef.current, modeRef.current, focusRef.current);
      tip.style.display = 'block';
    }
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    const tw = tip.offsetWidth;
    tip.style.transform = `translate(${Math.min(x + 14, r.width - tw - 8)}px, ${y + 18}px)`;
  };

  // ---------------------------------------------------------------- clicks
  const onClick = (e: React.MouseEvent) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    const t = e.target as Element;
    const sid = t.closest('[data-state]')?.getAttribute('data-state');
    if (sid && !props.provincesOnly && !props.provinceMode) return props.onState(sid);
    const id = t.getAttribute('data-id');
    if (id) props.onProvince(id);
  };
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const id = (e.target as Element).getAttribute('data-id');
    if (!id) return;
    const r = wrapRef.current!.getBoundingClientRect();
    props.onContext(id, e.clientX - r.left, e.clientY - r.top);
  };

  // ---------------------------------------------------------------- recolour (attributes only)
  useLayoutEffect(() => {
    const g = provRef.current;
    if (!g) return;
    if (pathEls.current.size === 0) g.querySelectorAll<SVGPathElement>('path[data-id]').forEach((p) => pathEls.current.set(p.getAttribute('data-id')!, p));
    for (const [id, el] of pathEls.current) {
      el.setAttribute('fill', props.fillOverride?.(id) ?? provinceFill(id, data, mode, P, props.focus));
      if (mode === 'diplomatic' && !props.focus?.state) {
        const st = data.states[data.owner[id]];
        if (st?.ally) el.setAttribute('class', 'ally');
        else if (st?.rival) el.setAttribute('class', 'rival');
        else el.removeAttribute('class');
      } else if (el.hasAttribute('class')) el.removeAttribute('class');
    }
  }, [data, mode, P, props.focus]);

  // ---------------------------------------------------------------- derived layers (memoised by owner signature)
  const ownerSig = useMemo(() => geo.ids.map((id) => data.owner[id]).join(','), [geo, data.owner]);
  const borders = useMemo(() => {
    const parts: string[] = [];
    for (const [a, b, d] of geo.edges) if (data.owner[a] !== data.owner[b]) parts.push(d);
    return parts.join('');
  }, [geo, ownerSig]);
  const labels = useMemo(
    () => computeLabels(geo, data),
    [geo, ownerSig, data.states],
  );
  useEffect(() => {
    scheduleDeclutter();
  }, [labels, zoomed, scheduleDeclutter]);
  const fronts = useMemo(() => {
    const parts: string[] = [];
    const seen = new Set<string>();
    for (const f of data.warFronts) {
      const k = edgeKey(f.a, f.b);
      if (seen.has(k)) continue;
      seen.add(k);
      const d = geo.edgeIndex.get(k);
      if (d) parts.push(d);
    }
    return parts.join('');
  }, [geo, data.warFronts]);
  const occupied = useMemo(() => (mode === 'spheres' ? Object.keys(data.owner).filter((id) => hatched(id, data, mode)) : Object.keys(data.controller)), [data, mode]);
  const capitals = useMemo(
    () =>
      Object.entries(data.states)
        .filter(([, s]) => s.capital && !s.native && geo.centroids[s.capital] && data.owner[s.capital])
        .map(([sid, s]) => ({ sid, c: geo.centroids[s.capital], major: s.tier === 'great_power' || sid === data.player })),
    [data.states, data.owner, data.player, geo],
  );

  const highlight = props.highlight ?? [];
  const P2 = P;

  return (
    <div
      className={`map-wrap${zoomed ? ' zoomed' : ''} mode-${mode}`}
      ref={wrapRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => !drag.current && hideTip()}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <svg className="map" aria-label="Mapa político da Europa">
        <defs>
          <pattern ref={hatchRef} id="hatch" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
            <line x1="1" y1="0" x2="1" y2="7" stroke={P2.ink} strokeOpacity="0.6" strokeWidth="1.6" />
          </pattern>
        </defs>
        <g ref={rootRef} className="map-root">
          <g ref={provRef} className="provinces">
            <ProvincePaths geo={geo} />
          </g>
          <path className="state-borders" d={borders} />
          <g className="occupation">
            {occupied.map((id) => (
              <path key={id} d={geo.paths[id]} fill="url(#hatch)" />
            ))}
          </g>
          {fronts && <path className="war-fronts" d={fronts} />}
          <g className="highlights">
            {highlight.map((id) => (
              <path key={id} d={geo.paths[id]} className="hl-pick" />
            ))}
            {props.selected && geo.paths[props.selected] && <path d={geo.paths[props.selected]} className="hl-selected" />}
            <path ref={hoverRef} d="" className="hl-hover" />
          </g>
          <g className="capitals">
            {capitals.map((c) => (
              <circle key={c.sid} data-state={c.sid} cx={c.c[0]} cy={c.c[1]} className={c.major ? 'cap major' : 'cap'} />
            ))}
          </g>
          <g className="labels">
            {labels.map((l) => (
              <text
                key={l.state}
                data-state={l.state}
                className={l.major ? 'lbl major' : 'lbl minor'}
                x={l.x}
                y={l.y}
                style={{ fontSize: `clamp(calc(var(--inv) * ${l.state === data.player ? 12 : l.major ? 10 : 9}px), ${l.size.toFixed(0)}px, calc(var(--inv) * ${l.major ? 30 : 22}px))` }}
                transform={l.angle ? `rotate(${l.angle.toFixed(1)} ${l.x.toFixed(0)} ${l.y.toFixed(0)})` : undefined}
              >
                {l.name}
              </text>
            ))}
          </g>
        </g>
      </svg>
      <div className="map-tip" ref={tipRef} role="tooltip" />
      <MapControls
        mode={mode}
        onMode={props.onMode}
        provinceMode={props.provinceMode}
        onProvinceMode={props.onProvinceMode}
        zoom={zoomPct}
        onZoom={(f) => {
          const el = wrapRef.current!;
          zoomAt(f, el.clientWidth / 2, el.clientHeight / 2);
        }}
        onFit={fit}
        keys={!mobile}
        right={props.fabs}
        legend={<MapLegend mode={mode} P={P} d={data} f={props.focus} onKey={props.onFocusKey} />}
      />
    </div>
  );
}

/** spec 0.10.1 map-1: whose map this is, and how to go back to yours */
function focusNote(mode: MapMode, d?: MapData, f?: Focus): string | null {
  if (!d || !f) return null;
  const c = content();
  if ((mode === 'culture' || mode === 'religion') && f.province) {
    const key = focusKey(mode, d, f)!;
    const name = (mode === 'culture' ? c.culture.get(key)?.name : c.religion.get(key)?.name) ?? key;
    const main = mode === 'culture' ? d.culture : d.religion;
    let maj = 0;
    let min = 0;
    for (const p of Object.keys(main)) {
      if (main[p] === key) maj++;
      else if (shareOf(mode, d, p, key) >= 0.05) min++;
    }
    return `${name}: maioria em ${maj} províncias, minoria em ${min}`;
  }
  if (f.state && STATE_FOCUS_MODES.includes(mode) && f.state.id !== d.player) {
    const what = mode === 'diplomatic' ? 'Relações' : mode === 'interests' ? 'Interesses' : mode === 'rivals' ? 'Rivalidades' : 'Alcance naval';
    return `${what} de ${f.state.name} · feche o painel para ver as suas`;
  }
  return null;
}

export function MapLegend({ mode, P, d, f, onKey }: { mode: MapMode; P: MapPalette; d?: MapData; f?: Focus; onKey?: (k: string) => void }) {
  const note = focusNote(mode, d, f);
  const body = legendBody(mode, P, d, f);
  if (!note) return body;
  // map-5: the cultures (religions) of the tapped province, to pick which one the map follows
  const fk = d ? focusKey(mode, d, f) : undefined;
  const c = content();
  const mix = d && f?.province && (mode === 'culture' || mode === 'religion') ? ((mode === 'culture' ? d.cultureMix : d.religionMix)?.[f.province] ?? []) : [];
  return (
    <div className="legend-stack">
      <div className="legend legend-focus">{note}</div>
      {mix.length > 1 && onKey && (
        <div className="legend legend-pick" role="group" aria-label={mode === 'culture' ? 'Culturas da província' : 'Religiões da província'}>
          {mix.map(([k, v]) => (
            <button key={k} type="button" className={k === fk ? 'on' : ''} aria-pressed={k === fk} onClick={() => onKey(k)}>
              {((mode === 'culture' ? c.culture.get(k)?.name : c.religion.get(k)?.name) ?? k).toLowerCase()} {Math.round(v * 100)}%
            </button>
          ))}
        </div>
      )}
      {body}
    </div>
  );
}

function legendBody(mode: MapMode, P: MapPalette, d?: MapData, f?: Focus) {
  const grad = (stops: string[]) => ({ background: `linear-gradient(90deg, ${stops.map((s) => P.tint(s)).join(',')})` });
  switch (mode) {
    case 'development':
      return (
        <div className="legend">
          <span>baixo</span>
          <i style={grad(P.seqDev)} />
          <span>alto</span>
        </div>
      );
    case 'unrest':
      return (
        <div className="legend">
          <span>calma</span>
          <i style={grad(P.seqUnrest)} />
          <span>revolta</span>
        </div>
      );
    case 'diplomatic':
      return (
        <div className="legend">
          <span>hostil</span>
          <i style={grad(P.diverging)} />
          <span>amigo</span>
        </div>
      );
    case 'rail':
      return (
        <div className="legend">
          <b style={{ background: P.tint(ramp(P.seqDev, 0.8)) }} />
          <span>na rede</span>
          <b style={{ background: P.tint(mix(P.war, P.land, 0.45)) }} />
          <span>trilhos isolados</span>
          <b style={{ background: P.tint(ramp(P.seqDev, 0.12)) }} />
          <span>sem trilhos</span>
        </div>
      );
    case 'spheres':
      return (
        <div className="legend">
          <span>cor clara: na esfera da potência</span>
          <span>hachura: protetorado ou influência disputada</span>
        </div>
      );
    case 'tech': {
      const lead = d ? d.states[techScale(d).leader]?.name : undefined;
      return (
        <div className="legend">
          <span>mais atrasado</span>
          <i style={grad(P.seqDev)} />
          <span>{lead ? `o mais avançado: ${lead}` : 'o mais avançado'}</span>
        </div>
      );
    }
    case 'reach':
      return (
        <div className="legend">
          <b style={{ background: P.tint(mix(P.gilt, P.land, 0.55)) }} />
          <span>{f?.state ? `costas que ${f.state.name} alcança` : 'costas que alcançamos'}</span>
          <b style={{ background: P.tint(mix(P.war, P.land, 0.35)) }} />
          <span>{f?.state ? `frotas que alcançam ${f.state.name}` : 'frotas que nos alcançam'}</span>
        </div>
      );
    case 'rivals':
      return (
        <div className="legend">
          <b style={{ background: P.tint(mix(P.war, P.land, 0.25)) }} />
          <span>{f?.state ? `rivais de ${f.state.name}` : 'seus rivais'}</span>
          <b style={{ background: P.tint(mix(P.good, P.land, 0.35)) }} />
          <span>rivais deles</span>
          <b style={{ background: P.tint(mix(P.war, P.gilt, 0.5)) }} />
          <span>{f?.state ? `rivalizam com ${f.state.name}` : 'rivalizam com você'}</span>
        </div>
      );
    case 'localgov': {
      const L = d?.lens && 'legend' in d.lens ? d.lens.legend : [];
      return (
        <div className="legend">
          {L.slice(0, 6).map((x) => (
            <Fragment key={x.name}>
              <b style={{ background: P.tint(x.color) }} />
              <span>{x.name}</span>
            </Fragment>
          ))}
          <span className="quiet">cor clara = desalinhado do governo</span>
        </div>
      );
    }
    case 'trade':
      return (
        <div className="legend">
          <b style={{ background: P.tint(P.gilt) }} />
          <span>você domina</span>
          <b style={{ background: P.tint(mix(P.war, P.land, 0.3)) }} />
          <span>outro domina (cor dele)</span>
          <b style={{ background: P.tint(mix(P.land, '#ffffff', 0.1)) }} />
          <span>disputada</span>
        </div>
      );
    case 'gdp':
      return (
        <div className="legend">
          <span>¼ da média</span>
          <i style={grad(P.seqDev)} />
          <span>4× a média</span>
        </div>
      );
    case 'war':
      return (
        <div className="legend">
          {d?.warLens ? (
            <>
              <b style={{ background: P.tint(WAR_ME) }} />
              <span>você e dependências</span>
              <b style={{ background: P.tint(WAR_ALLY) }} />
              <span>aliados</span>
              <b style={{ background: P.tint(P.war) }} />
              <span>inimigos</span>
              <b className="hatch-key" />
              <span>ocupada (listras de quem ocupa; pretas: rebeldes)</span>
              <b style={{ background: P.tint(mix(P.gilt, P.land, 0.6)) }} />
              <span>costa de mar disputado</span>
            </>
          ) : (
            <span>sem guerra: a lente mostra os lados quando você estiver em guerra</span>
          )}
        </div>
      );
    case 'regions':
      return (
        <div className="legend">
          <span>cada cor, uma região (Andaluzia, Sul do Brasil…); toque numa província para ver a sua</span>
        </div>
      );
    case 'resources':
      return (
        <div className="legend">
          {(['coal', 'iron', 'saltpeter', 'rubber', 'cotton', 'colonial', 'opium', 'grain'] as const).map((k) => (
            <Fragment key={k}>
              <b style={{ background: P.tint(RESOURCE_COLOR(P)[k]) }} />
              <span>
                <Icon name={`good_${k}`} /> {RESOURCE_PT[k]}
              </span>
            </Fragment>
          ))}
        </div>
      );
    case 'interests':
      if (f?.state)
        return (
          <div className="legend">
            {[1, 2, 3, 4].map((lv) => (
              <Fragment key={lv}>
                <b style={{ background: P.tint(mix(P.gilt, P.land, [0.85, 0.82, 0.62, 0.4, 0.15][lv])) }} />
                <span>{INTEREST_LEVEL_PT[lv]}</span>
              </Fragment>
            ))}
          </div>
        );
      return (
        <div className="legend">
          <b style={{ background: P.tint(mix(P.gilt, P.land, 0.55)) }} />
          <span>continentes de interesse</span>
          <b style={{ background: P.tint(mix(P.gilt, P.land, 0.8)) }} />
          <span>declaração em curso</span>
        </div>
      );
    case 'ambition':
      return (
        <div className="legend">
          <b style={{ background: P.tint(P.gilt) }} />
          <span>áreas das suas ambições</span>
          <b style={{ background: P.tint(mix(P.war, P.land, 0.35)) }} />
          <span>rivais</span>
        </div>
      );
    default:
      return null;
  }
}
