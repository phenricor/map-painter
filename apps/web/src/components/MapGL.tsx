// WebGL map (docs/11 § 10.2): same props, gestures, modes and layers as the SVG MapView, drawn by MapRenderer.
// Labels and capitals are drawn on a 2D canvas on top; picking is done on the CPU. Falls back to the SVG map when
// WebGL2 is unavailable or the mesh fails to load.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Geometry } from '../lib/geometry';
import { edgeKey } from '../lib/geometry';
import { content } from '../lib/content';
import { DARK, LIGHT, mix } from '../lib/color';
import type { MapData, MapMode } from '../game/types';
import { MAP_MODES } from '../game/types';
import { useIsMobile } from '../lib/mobile';
import { computeLabels, hatchColor, hatched, MapLegend, MapView, provinceFill, tipText, type Focus, type Label } from './MapView';
import { FLAG, LineBuilder, loadMesh, MapRenderer, parsePath, supportsWebGL2 } from '../lib/mapgl';

interface Props {
  geo: Geometry;
  data: MapData;
  mode: MapMode;
  dark: boolean;
  selected?: string | null;
  highlight?: string[];
  onProvince: (id: string) => void;
  onState: (id: string) => void;
  onContext: (id: string, x: number, y: number) => void;
  onMode: (m: MapMode) => void;
  /** a fill that wins over the map mode (the peace table on the map) */
  fillOverride?: (id: string) => string | undefined;
  /** fit the view to these provinces whenever the key changes, in the part of the map a dock leaves free (px) */
  focusIds?: { key: string; ids: string[]; pad?: { right?: number; bottom?: number } };
  /** country names are not buttons (a tap always picks the province under it) */
  provincesOnly?: boolean;
  /** spec 0.10.1 map-1: the province and state the map is seen from */
  focus?: Focus;
  /** spec 0.10.2 map-5: pick the culture (religion) the map follows */
  onFocusKey?: (k: string) => void;
}

const MIN_Z = 1;
/** 48× on the world map ≈ the 12× of the Europe-only map (Europe is about a quarter of the world's width) */
const MAX_Z = 48;
const LABEL_ZOOM = 2.5;
/** province names appear from this zoom on (country names before) */
const PROVINCE_LABEL_ZOOM = 12;

/** the WebGL map when it can run, the SVG map otherwise */
export function MapAny(props: Props) {
  // ?svg forces the SVG map, ?gl forces WebGL even on a software renderer (tests)
  const [gl] = useState(() => !/[?&]svg\b/.test(location.search) && supportsWebGL2(/[?&]gl\b/.test(location.search)));
  const [failed, setFailed] = useState(false);
  if (!gl || failed) return <MapView {...props} />;
  return <MapGL {...props} onFail={() => setFailed(true)} />;
}

function cssColor(el: Element, name: string, fallback: string): [string, number] {
  const v = getComputedStyle(el).getPropertyValue(name).trim() || fallback;
  const m = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?\s*\)$/.exec(v);
  if (m) {
    const hex = '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('');
    return [hex, m[4] !== undefined ? Number(m[4]) : 1];
  }
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return [v.length === 9 ? v.slice(0, 7) : v, v.length === 9 ? parseInt(v.slice(7), 16) / 255 : 1];
  return [fallback, 1];
}

interface Hit {
  state: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function MapGL(props: Props & { onFail: () => void }) {
  const mobile = useIsMobile();
  const { geo, data, mode, dark } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const glRef = useRef<HTMLCanvasElement>(null);
  const ovRef = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const rRef = useRef<MapRenderer | null>(null);
  const [ready, setReady] = useState(false);
  const view = useRef({ x: 0, y: 0, z: 1, base: 1 });
  const [zoomed, setZoomed] = useState(false);
  const [zoomPct, setZoomPct] = useState(1);
  const drag = useRef<{ x: number; y: number; moved: boolean; id: number; samples: { x: number; y: number; t: number }[] } | null>(null);
  const inertia = useRef<number>(0);
  const hovered = useRef<number>(-1);
  const suppressClick = useRef(false);
  const P = dark ? DARK : LIGHT;
  const index = useMemo(() => new Map(geo.ids.map((id, i) => [id, i])), [geo]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const focusRef = useRef(props.focus);
  focusRef.current = props.focus;
  const propsRef = useRef(props);
  propsRef.current = props;

  // ---------------------------------------------------------------- renderer lifecycle
  useEffect(() => {
    let dead = false;
    loadMesh()
      .then((mesh) => {
        if (dead || !glRef.current) return;
        if (mesh.provinces !== geo.ids.length) throw new Error('malha e geometria divergem');
        const r = new MapRenderer(glRef.current, mesh, geo);
        r.onFrame = () => drawOverlay();
        rRef.current = r;
        setReady(true);
      })
      .catch((e) => {
        console.warn('WebGL map unavailable, falling back to SVG:', e);
        if (!dead) propsRef.current.onFail();
      });
    return () => {
      dead = true;
      rRef.current?.dispose();
      rRef.current = null;
    };
  }, [geo]);

  // ---------------------------------------------------------------- theme colours from CSS variables
  useLayoutEffect(() => {
    const r = rRef.current;
    const el = wrapRef.current;
    if (!r || !el) return;
    r.ink = cssColor(el, '--ink', P.ink)[0];
    r.provStroke = cssColor(el, '--prov-stroke', P.ink);
    r.war = cssColor(el, '--war', P.war)[0];
    r.gilt = cssColor(el, '--gilt', P.gilt)[0];
    r.good = cssColor(el, '--good', P.good)[0];
    r.invalidate();
  }, [ready, dark, P]);

  // ---------------------------------------------------------------- labels & capitals (2D overlay)
  const ownerSig = useMemo(() => geo.ids.map((id) => data.owner[id]).join(','), [geo, data.owner]);
  const labels = useMemo(() => computeLabels(geo, data), [geo, ownerSig, data.states]);
  const capitals = useMemo(
    () =>
      Object.entries(data.states)
        .filter(([, s]) => s.capital && !s.native && geo.centroids[s.capital] && data.owner[s.capital])
        .map(([sid, s]) => ({ sid, c: geo.centroids[s.capital], major: s.tier === 'great_power' || sid === data.player })),
    [data.states, data.owner, data.player, geo],
  );
  const hits = useRef<Hit[]>([]);
  // canvas fonts cannot read CSS variables: resolve --serif once
  const serif = useRef('Georgia, serif');
  useLayoutEffect(() => {
    if (wrapRef.current) serif.current = getComputedStyle(wrapRef.current).getPropertyValue('--serif').trim() || 'Georgia, serif';
  }, []);
  const capHits = useRef<{ state: string; x: number; y: number; r: number }[]>([]);
  const visibleLabels = useRef<Set<string> | null>(null);
  const settleTimer = useRef(0);
  const labelsRef = useRef<Label[]>(labels);
  labelsRef.current = labels;
  const capitalsRef = useRef(capitals);
  capitalsRef.current = capitals;

  /** screen x of a world x on the copy of the wrapped map nearest the screen centre */
  const screenX = (x: number, k: number, ox: number) => {
    const mw = geo.viewBox[2] * k;
    const sx = x * k + ox;
    const w = wrapRef.current?.clientWidth ?? 0;
    return sx + mw * Math.round((w / 2 - sx) / mw);
  };

  const labelBox = (ctx: CanvasRenderingContext2D, l: Label, k: number, player: string) => {
    const minPx = l.state === player ? 12 : l.major ? 10 : 9;
    const maxPx = l.major ? 30 : 22;
    const px = Math.max(minPx, Math.min(maxPx, l.size * k));
    ctx.font = `500 ${px}px ${serif.current}`;
    const text = l.name.toUpperCase();
    const spacing = px * 0.16;
    const w = ctx.measureText(text).width + spacing * text.length;
    return { px, text, spacing, w };
  };

  /** screen-space declutter, run when the view settles (as the SVG map does) */
  const declutter = useCallback(() => {
    const ov = ovRef.current;
    if (!ov) return;
    const ctx = ov.getContext('2d')!;
    const v = view.current;
    const k = v.base * v.z;
    const zoomedNow = v.z >= LABEL_ZOOM;
    const player = dataRef.current.player;
    const vis = labelsRef.current
      .filter((l) => zoomedNow || l.major)
      .map((l) => {
        const b = labelBox(ctx, l, k, player);
        const x = screenX(l.x, k, v.x);
        const y = l.y * k + v.y;
        const rad = (l.angle * Math.PI) / 180;
        const hw = (Math.abs(Math.cos(rad)) * b.w + Math.abs(Math.sin(rad)) * b.px) / 2;
        const hh = (Math.abs(Math.sin(rad)) * b.w + Math.abs(Math.cos(rad)) * b.px) / 2;
        return { l, r: { left: x - hw, right: x + hw, top: y - hh, bottom: y + hh }, pri: (l.state === player ? 1e9 : 0) + b.px * l.name.length };
      })
      .sort((a, b) => b.pri - a.pri);
    const kept: { left: number; right: number; top: number; bottom: number }[] = [];
    const ok = new Set<string>();
    for (const x of vis) {
      const r = x.r;
      const padX = (r.right - r.left) * 0.12;
      const padY = (r.bottom - r.top) * 0.22;
      if (kept.some((q) => r.left + padX < q.right && r.right - padX > q.left && r.top + padY < q.bottom && r.bottom - padY > q.top)) continue;
      kept.push(r);
      ok.add(x.l.state);
    }
    visibleLabels.current = ok;
    drawOverlay();
  }, []);

  const drawOverlay = useCallback(() => {
    const ov = ovRef.current;
    const el = wrapRef.current;
    if (!ov || !el) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (ov.width !== Math.round(w * dpr) || ov.height !== Math.round(h * dpr)) {
      ov.width = Math.round(w * dpr);
      ov.height = Math.round(h * dpr);
    }
    const ctx = ov.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const v = view.current;
    const k = v.base * v.z;
    const zoomedNow = v.z >= LABEL_ZOOM;
    const [ink] = cssColor(el, '--ink', '#2b2117');
    const [paper] = cssColor(el, '--paper', '#ece4d2');
    // capitals
    capHits.current = [];
    for (const c of capitalsRef.current) {
      if (!c.major && !zoomedNow) continue;
      const x = screenX(c.c[0], k, v.x);
      const y = c.c[1] * k + v.y;
      if (x < -10 || y < -10 || x > w + 10 || y > h + 10) continue;
      const r = c.major ? 3.2 : 2.4;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = c.major ? ink : paper;
      ctx.strokeStyle = c.major ? paper : ink;
      ctx.lineWidth = 1.1;
      ctx.fill();
      ctx.stroke();
      capHits.current.push({ state: c.sid, x, y, r: r + 6 });
    }
    // province names, close in: centred on each province, skipped where they would collide
    if (v.z >= PROVINCE_LABEL_ZOOM) {
      const px = Math.min(13, 9 + (v.z - PROVINCE_LABEL_ZOOM) / 6);
      ctx.font = `400 ${px}px ${serif.current}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      const kept: [number, number, number, number][] = [];
      const names = content().province;
      for (const id of geo.ids) {
        const c = geo.centroids[id];
        if (!c) continue;
        const x = screenX(c[0], k, v.x);
        const y = c[1] * k + v.y;
        if (x < -60 || y < -20 || x > w + 60 || y > h + 20) continue;
        const name = names.get(id)?.name;
        if (!name) continue;
        const tw = ctx.measureText(name).width;
        const box: [number, number, number, number] = [x - tw / 2 - 2, y - px / 2 - 1, x + tw / 2 + 2, y + px / 2 + 1];
        if (kept.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
        kept.push(box);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = paper;
        ctx.globalAlpha = 0.7;
        ctx.strokeText(name, x, y);
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = ink;
        ctx.fillText(name, x, y);
      }
      ctx.globalAlpha = 1;
    }
    // spec 0.18.0 ui-6: the War lens names its theaters
    const lens = modeRef.current === 'war' ? dataRef.current.warLens : undefined;
    if (lens) {
      ctx.font = `600 10.5px ${'IBM Plex Sans, system-ui, sans-serif'}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      for (const t of lens.theaters) {
        let sx = 0;
        let sy = 0;
        let n = 0;
        for (const p of t.provinces) {
          const c = geo.centroids[p];
          if (!c) continue;
          sx += c[0];
          sy += c[1];
          n++;
        }
        if (!n) continue;
        const x = screenX(sx / n, k, v.x);
        const y = (sy / n) * k + v.y;
        if (x < -100 || y < -20 || x > w + 100 || y > h + 20) continue;
        const name = t.name.toUpperCase();
        ctx.lineWidth = 3;
        ctx.strokeStyle = paper;
        ctx.strokeText(name, x, y);
        ctx.fillStyle = ink;
        ctx.fillText(name, x, y);
      }
    }
    // labels
    hits.current = [];
    const player = dataRef.current.player;
    const vis = visibleLabels.current;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    for (const l of labelsRef.current) {
      if (!l.major && !zoomedNow) continue;
      if (vis && !vis.has(l.state)) continue;
      const x = screenX(l.x, k, v.x);
      const y = l.y * k + v.y;
      if (x < -300 || y < -100 || x > w + 300 || y > h + 100) continue;
      const b = labelBox(ctx, l, k, player);
      ctx.save();
      ctx.translate(x, y);
      if (l.angle) ctx.rotate((l.angle * Math.PI) / 180);
      // letter spacing by hand (canvas letterSpacing is not everywhere)
      let cx = -b.w / 2 + b.spacing / 2;
      ctx.lineWidth = 3;
      ctx.strokeStyle = paper;
      ctx.globalAlpha = 0.6;
      const chars = [...b.text];
      const widths = chars.map((ch) => ctx.measureText(ch).width);
      chars.forEach((ch, i) => {
        ctx.strokeText(ch, cx + widths[i] / 2, 0);
        cx += widths[i] + b.spacing;
      });
      cx = -b.w / 2 + b.spacing / 2;
      ctx.globalAlpha = 0.86;
      ctx.fillStyle = ink;
      chars.forEach((ch, i) => {
        ctx.fillText(ch, cx + widths[i] / 2, 0);
        cx += widths[i] + b.spacing;
      });
      ctx.restore();
      const rad = (l.angle * Math.PI) / 180;
      const hw = (Math.abs(Math.cos(rad)) * b.w + Math.abs(Math.sin(rad)) * b.px) / 2;
      const hh = (Math.abs(Math.sin(rad)) * b.w + Math.abs(Math.cos(rad)) * b.px) / 2;
      hits.current.push({ state: l.state, x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh });
    }
    ctx.globalAlpha = 1;
  }, []);

  // ---------------------------------------------------------------- view
  const apply = useCallback(() => {
    const v = view.current;
    rRef.current?.setView({ x: v.x, y: v.y, k: v.base * v.z });
    if (!rRef.current) drawOverlay();
    const z = v.z >= LABEL_ZOOM;
    setZoomed((p) => (p === z ? p : z));
    setZoomPct(Math.round(v.z * 10) / 10);
    clearTimeout(settleTimer.current);
    settleTimer.current = window.setTimeout(declutter, 140);
  }, [declutter, drawOverlay]);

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
    // the world wraps horizontally: keep x in one period
    v.x = ((v.x % mw) + mw) % mw - mw;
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

  /** open on the player's home (docs/11 § 10.2): its land near the capital, at least a region's size */
  /** frame a set of provinces (those within `radius` of the first), at least minW × minH map units */
  const fitTo = useCallback(
    (ids: string[], radius = 4000, minW = 5200, minH = 3200, pad?: { right?: number; bottom?: number }) => {
      const el = wrapRef.current;
      const c0 = ids.length ? geo.centroids[ids[0]] : undefined;
      if (!el || !c0) return;
      let [x0, y0, x1, y1] = [c0[0], c0[1], c0[0], c0[1]];
      for (const id of ids) {
        const c = geo.centroids[id];
        if (!c || Math.hypot(c[0] - c0[0], c[1] - c0[1]) > radius) continue;
        x0 = Math.min(x0, c[0]);
        y0 = Math.min(y0, c[1]);
        x1 = Math.max(x1, c[0]);
        y1 = Math.max(y1, c[1]);
      }
      fitBox(x0, y0, x1, y1, minW, minH, pad);
    },
    [geo],
  );
  const focusHome = useCallback(() => {
    const d = dataRef.current;
    const cap = d.states[d.player]?.capital;
    if (!cap) return;
    fitTo([cap, ...geo.ids.filter((id) => d.owner[id] === d.player)]);
  }, [geo, fitTo]);
  const fitBox = (x0: number, y0: number, x1: number, y1: number, minW: number, minH: number, pad?: { right?: number; bottom?: number }) => {
    const el = wrapRef.current;
    if (!el) return;
    const bw = Math.max(minW, (x1 - x0) * 1.6);
    const bh = Math.max(minH, (y1 - y0) * 1.6);
    const v = view.current;
    const w = Math.max(120, el.clientWidth - (pad?.right ?? 0));
    const h = Math.max(120, el.clientHeight - (pad?.bottom ?? 0));
    v.z = Math.max(MIN_Z, Math.min(MAX_Z, Math.min(w / (bw * v.base), h / (bh * v.base))));
    const k = v.base * v.z;
    v.x = w / 2 - ((x0 + x1) / 2) * k;
    v.y = h / 2 - ((y0 + y1) / 2) * k;
    clamp();
    apply();
  };
  // frame what the caller asks (the peace table on the map frames the provinces at stake)
  useEffect(() => {
    if (ready && props.focusIds?.ids.length) fitTo(props.focusIds.ids, 3000, 2600, 1800, props.focusIds.pad);
  }, [ready, props.focusIds?.key]);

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
    if (!ready) return;
    rRef.current?.resize();
    fit();
    focusHome();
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
      const cx = (lastW / 2 - v.x) / (v.base * v.z);
      const cy = (lastH / 2 - v.y) / (v.base * v.z);
      v.base = base;
      v.x = w / 2 - cx * base * v.z;
      v.y = h / 2 - cy * base * v.z;
      lastW = w;
      lastH = h;
      rRef.current?.resize();
      clamp();
      apply();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ready, fit, focusHome, geo, apply, clamp]);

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

  // ---------------------------------------------------------------- picking helpers
  const localPoint = (cx: number, cy: number) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: cx - r.left, y: cy - r.top };
  };
  const provinceAt = (x: number, y: number): string | null => {
    const r = rRef.current;
    if (!r) return null;
    const p = r.pick(x, y);
    return p >= 0 ? geo.ids[p] : null;
  };
  const stateAt = (x: number, y: number): string | null => {
    for (const c of capHits.current) if (Math.hypot(c.x - x, c.y - y) <= c.r) return c.state;
    for (const h of hits.current) if (x >= h.x0 && x <= h.x1 && y >= h.y0 && y <= h.y1) return h.state;
    return null;
  };

  // test hook (e2e): screen centre of a province's largest triangle fan, and a pick
  useEffect(() => {
    (window as unknown as { __mapgl?: unknown }).__mapgl = {
      pick: (x: number, y: number) => provinceAt(x, y),
      stats: () => rRef.current?.stats,
      measure: (on: boolean) => rRef.current && (rRef.current.measure = on),
      redraw: () => rRef.current?.draw(performance.now()),
      screenOf: (id: string) => {
        const c = geo.centroids[id];
        const v = view.current;
        const r = wrapRef.current?.getBoundingClientRect();
        if (!c || !r) return null;
        return { x: r.left + screenX(c[0], v.base * v.z, v.x), y: r.top + c[1] * v.base * v.z + v.y };
      },
    };
  });

  // ---------------------------------------------------------------- pointer: pan with inertia, pinch zoom,
  // double tap to zoom in, long press for the context menu
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; mx: number; my: number } | null>(null);
  const longPress = useRef(0);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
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
      pinch.current = pinchState();
      drag.current = null;
      suppressClick.current = true;
      hideTip();
      return;
    }
    drag.current = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId, samples: [{ x: e.clientX, y: e.clientY, t: performance.now() }] };
    if (e.pointerType === 'touch') {
      const cx = e.clientX;
      const cy = e.clientY;
      longPress.current = window.setTimeout(() => {
        const d = drag.current;
        if (!d || d.moved || touches.current.size !== 1) return;
        const pt = localPoint(cx, cy);
        const id = provinceAt(pt.x, pt.y);
        if (!id) return;
        suppressClick.current = true;
        drag.current = null;
        if (navigator.vibrate) navigator.vibrate(12);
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
      const rest = [...touches.current.entries()][0];
      drag.current = rest ? { x: rest[1].x, y: rest[1].y, moved: true, id: rest[0], samples: [] } : null;
      return;
    }
    const d = drag.current;
    drag.current = null;
    wrapRef.current?.classList.remove('panning');
    if (!d) return;
    if (!d.moved) {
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
    if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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

  // ---------------------------------------------------------------- hover
  const setFlag = (p: number, bit: number, on: boolean) => {
    const r = rRef.current;
    if (!r || p < 0) return;
    r.flags[p] = on ? r.flags[p] | bit : r.flags[p] & ~bit;
  };
  const hideTip = () => {
    if (hovered.current >= 0) {
      setFlag(hovered.current, FLAG.hover, false);
      rRef.current?.uploadFlags();
      outlineLayer('hover', null);
    }
    hovered.current = -1;
    if (tipRef.current) tipRef.current.style.display = 'none';
  };
  const updateHover = (e: React.PointerEvent) => {
    const pt = localPoint(e.clientX, e.clientY);
    const tip = tipRef.current;
    const overLabel = stateAt(pt.x, pt.y);
    wrapRef.current?.classList.toggle('over-label', !!overLabel);
    const id = provinceAt(pt.x, pt.y);
    const p = id ? index.get(id)! : -1;
    if (p < 0 || !tip) {
      if (hovered.current >= 0) hideTip();
      return;
    }
    const r = wrapRef.current!.getBoundingClientRect();
    if (hovered.current !== p) {
      if (hovered.current >= 0) setFlag(hovered.current, FLAG.hover, false);
      hovered.current = p;
      setFlag(p, FLAG.hover, true);
      rRef.current?.uploadFlags();
      outlineLayer('hover', id);
      tip.textContent = tipText(id!, dataRef.current, modeRef.current, focusRef.current);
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
    const pt = localPoint(e.clientX, e.clientY);
    const sid = stateAt(pt.x, pt.y);
    if (sid && !props.provincesOnly) return props.onState(sid);
    const id = provinceAt(pt.x, pt.y);
    if (id) props.onProvince(id);
  };
  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    const pt = localPoint(e.clientX, e.clientY);
    const id = provinceAt(pt.x, pt.y);
    if (!id) return;
    props.onContext(id, pt.x, pt.y);
  };

  // ---------------------------------------------------------------- layers
  const ringsOf = useMemo(() => {
    const cache = new Map<string, number[][]>();
    return (id: string) => {
      let r = cache.get(id);
      if (!r) cache.set(id, (r = parsePath(geo.paths[id] ?? '')));
      return r;
    };
  }, [geo]);
  const edgePts = useMemo(() => {
    const m = new Map<string, number[][]>();
    for (const [a, b, d] of geo.edges) m.set(edgeKey(a, b), parsePath(d));
    return m;
  }, [geo]);
  const outlineLayer = (name: string, id: string | null, ids?: string[]) => {
    const r = rRef.current;
    if (!r) return;
    const lb = new LineBuilder();
    for (const x of ids ?? (id ? [id] : [])) for (const ring of ringsOf(x)) lb.polyline(ring, -1, true);
    const styles: Record<string, { color: string; alpha: number; width: number }> = {
      hover: { color: r.ink, alpha: 1, width: 1.4 },
      selected: { color: r.ink, alpha: 1, width: 2.6 },
      picks: { color: r.gilt, alpha: 1, width: 2 },
    };
    r.setLayer(name, lb, styles[name]);
    r.setLayerOrder(['borders', 'fronts', 'picks', 'selected', 'hover']);
  };

  // fills + flags (recolour on data / mode / theme)
  useLayoutEffect(() => {
    const r = rRef.current;
    if (!r) return;
    const t0 = performance.now();
    r.setColors((p) => props.fillOverride?.(geo.ids[p]) ?? provinceFill(geo.ids[p], data, mode, P, props.focus));
    r.setHatch((p) => hatchColor(geo.ids[p], data));
    const pick = new Set(props.highlight ?? []);
    geo.ids.forEach((id, p) => {
      let f = r.flags[p] & FLAG.hover;
      if (hatched(id, data, mode)) f |= FLAG.occupied;
      if (pick.has(id)) f |= FLAG.pick;
      if (mode === 'diplomatic' && !props.focus?.state) {
        const st = data.states[data.owner[id]];
        if (st?.ally) f |= FLAG.ally;
        else if (st?.rival) f |= FLAG.rival;
      }
      r.flags[p] = f;
    });
    r.uploadFlags();
    // the overlay reads data (capitals, labels) and the theme
    drawOverlay();
    r.stats.recolor = performance.now() - t0;
  }, [ready, data, mode, P, geo, props.highlight, props.fillOverride, props.focus, drawOverlay]);

  // state borders
  useLayoutEffect(() => {
    const r = rRef.current;
    if (!r) return;
    const lb = new LineBuilder();
    for (const [a, b] of geo.edges) if (data.owner[a] !== data.owner[b]) for (const pts of edgePts.get(edgeKey(a, b)) ?? []) lb.polyline(pts);
    r.setLayer('borders', lb, { color: r.ink, alpha: mode === 'culture' || mode === 'religion' ? 0.5 : 0.72, width: 1.3 });
    r.setLayerOrder(['borders', 'fronts', 'picks', 'selected', 'hover']);
  }, [ready, ownerSig, mode, dark]);

  // war fronts (dashed, pulsing unless reduced motion)
  useLayoutEffect(() => {
    const r = rRef.current;
    if (!r) return;
    const lb = new LineBuilder();
    const seen = new Set<string>();
    for (const f of data.warFronts) {
      const k = edgeKey(f.a, f.b);
      if (seen.has(k)) continue;
      seen.add(k);
      for (const pts of edgePts.get(k) ?? []) lb.polyline(pts);
    }
    r.setLayer('fronts', lb, { color: r.war, alpha: 1, width: 3, dash: [6, 4] });
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    r.pulse = seen.size && !reduce ? 'fronts' : null;
    r.setLayerOrder(['borders', 'fronts', 'picks', 'selected', 'hover']);
  }, [ready, data.warFronts, dark]);

  // selection and picks outlines
  useLayoutEffect(() => {
    outlineLayer('selected', props.selected ?? null);
  }, [ready, props.selected, dark]);
  useLayoutEffect(() => {
    outlineLayer('picks', null, props.highlight ?? []);
  }, [ready, props.highlight, dark]);

  useEffect(() => {
    declutter();
  }, [labels, zoomed, declutter]);

  const P2 = P;
  return (
    <div
      className={`map-wrap map-gl${zoomed ? ' zoomed' : ''} mode-${mode}`}
      ref={wrapRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => !drag.current && hideTip()}
      onClick={onClick}
      onContextMenu={onContextMenu}
    >
      <canvas className="map-canvas" ref={glRef} aria-label="Mapa político" role="img" />
      <canvas className="map-overlay" ref={ovRef} aria-hidden="true" />
      <div className="map-tip" ref={tipRef} role="tooltip" />
      <div className="map-modes" role="toolbar" aria-label="Modos de mapa" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        {mobile ? (
          <label className="map-mode-select">
            <span className="sr-only">Modo de mapa</span>
            <select value={mode} onChange={(e) => props.onMode(e.target.value as typeof mode)}>
              {MAP_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          MAP_MODES.map((m) => (
            <button key={m.id} className={mode === m.id ? 'on' : ''} onClick={() => props.onMode(m.id)} title={`${m.label} (tecla ${m.key})`}>
              <kbd>{m.key}</kbd>
              {m.label}
            </button>
          ))
        )}
        <MapLegend mode={mode} P={P2} d={data} f={props.focus} onKey={props.onFocusKey} />
      </div>
      <div className="map-zoom" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
        <button
          aria-label="Aproximar"
          onClick={() => {
            const el = wrapRef.current!;
            zoomAt(1.5, el.clientWidth / 2, el.clientHeight / 2);
          }}
        >
          +
        </button>
        <span className="z">{zoomPct.toLocaleString('pt-BR')}×</span>
        <button
          aria-label="Afastar"
          onClick={() => {
            const el = wrapRef.current!;
            zoomAt(1 / 1.5, el.clientWidth / 2, el.clientHeight / 2);
          }}
        >
          −
        </button>
        <button aria-label="Enquadrar o mapa" title="Enquadrar o mapa" onClick={fit}>
          ⌂
        </button>
      </div>
    </div>
  );
}

void mix;
