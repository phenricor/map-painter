import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Geometry } from '../lib/geometry';
import type { MapData, PlayableV } from '../game/types';
import { LIGHT, DARK, mix } from '../lib/color';
import { TIER_PT } from '../lib/format';
import { PRESETS } from './SettingsModal';
import { storageGet } from '../game/GameContext';

export interface StartOptions {
  playerState: string;
  seed: string;
  preset: (typeof PRESETS)[number];
  name: string;
}

function randomSeed(): string {
  const words = ['viena', 'turim', 'crimeia', 'zollverein', 'risorgimento', 'quarenta-e-oito', 'carbonari', 'sublime-porta', 'ferrovia', 'telegrafo'];
  return `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

export function StartScreen(props: {
  geo: Geometry;
  map: MapData;
  playable: PlayableV[];
  dark: boolean;
  busy: boolean;
  error?: string;
  onStart: (o: StartOptions) => void;
  onLoad: (file: File) => void;
  onContinue?: () => void;
}) {
  const [sel, setSel] = useState('SAR');
  const [preset, setPreset] = useState(PRESETS[1]);
  const [seed, setSeed] = useState(randomSeed);
  const fileRef = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => {
    const m = new Map<string, PlayableV[]>();
    for (const p of props.playable) {
      if (!m.has(p.tier)) m.set(p.tier, []);
      m.get(p.tier)!.push(p);
    }
    return [...m];
  }, [props.playable]);
  const cur = props.playable.find((p) => p.id === sel);
  const hasAutosave = !!storageGet('mp.autosave');
  useEffect(() => {
    document.getElementById(`st-${sel}`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  return (
    <div className="start">
      <StartMap geo={props.geo} map={props.map} selected={sel} dark={props.dark} onPick={(id) => props.playable.some((p) => p.id === id) && setSel(id)} />
      <section className="start-sheet">
        <header className="start-head">
          <h1>Map Painter</h1>
          <p className="start-sub">Europa, janeiro de 1840. Escolha um trono e declare o que ele há de ser.</p>
        </header>
        <div className="start-cols">
          <nav className="state-list" aria-label="Estados jogáveis">
            {groups.map(([tier, list]) => (
              <div key={tier}>
                <h3>{TIER_PT[tier] ?? tier}</h3>
                <ul>
                  {list.map((p) => (
                    <li key={p.id}>
                      <button id={`st-${p.id}`} className={sel === p.id ? 'on' : ''} onClick={() => setSel(p.id)} aria-pressed={sel === p.id}>
                        <span className="swatch" style={{ background: p.color }} />
                        <span className="nm">{p.name}</span>
                        <span className="pv">{p.provinces}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          <div className="start-detail">
            {cur && (
              <>
                <h2>
                  <span className="swatch big" style={{ background: cur.color }} />
                  {cur.name}
                </h2>
                <p className="small quiet">
                  {cur.government}, {cur.provinces} {cur.provinces === 1 ? 'província' : 'províncias'}
                </p>
                <h4>Ambições prontas</h4>
                {cur.ambitions.length ? (
                  <ul className="amb-preview">
                    {cur.ambitions.map((a) => (
                      <li key={a.id}>
                        <b>{a.title}</b> <span className={`tag ${a.historical ? '' : 'alt'}`}>{a.historical ? 'histórica' : 'alternativa'}</span>
                        {a.text && <p className="serif">{a.text}</p>}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="small quiet">Sem ambição pronta — você poderá escrever a sua com o servidor de IA ligado.</p>
                )}
              </>
            )}
            <h4>Estilo de partida</h4>
            <div className="presets">
              {PRESETS.map((p) => (
                <button key={p.id} className={`preset ${preset.id === p.id ? 'on' : ''}`} onClick={() => setPreset(p)} aria-pressed={preset.id === p.id}>
                  <b>{p.label}</b>
                  <span className="small">{p.note}</span>
                  <span className="small quiet num">
                    resistência {p.r}, fidelidade {p.f}, volatilidade {p.v}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
        <footer className="start-foot">
            <label className="field inline seed">
              <span>Semente</span>
              <input value={seed} onChange={(e) => setSeed(e.target.value)} spellCheck={false} />
              <button className="link small" onClick={() => setSeed(randomSeed())} type="button">
                sortear
              </button>
            </label>
            {props.error && <p className="neg small">{props.error}</p>}
            <div className="start-actions">
              <button className="btn primary big" disabled={props.busy || !cur} onClick={() => props.onStart({ playerState: sel, seed: seed.trim() || randomSeed(), preset, name: `${cur?.name ?? sel}, ${seed}` })}>
                {props.busy ? 'Preparando a Europa…' : `Começar como ${cur?.name ?? sel}`}
              </button>
              <button className="btn" onClick={() => fileRef.current?.click()} disabled={props.busy}>
                Carregar partida
              </button>
              {hasAutosave && props.onContinue && (
                <button className="btn ghost" onClick={props.onContinue} disabled={props.busy}>
                  Continuar autosave
                </button>
              )}
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) props.onLoad(f);
                  e.target.value = '';
                }}
              />
            </div>
        </footer>
      </section>
    </div>
  );
}

/** Static 1840 map behind the start sheet: click a province to pick its owner. */
function StartMap(props: { geo: Geometry; map: MapData; selected: string; dark: boolean; onPick: (id: string) => void }) {
  const g = useRef<SVGGElement>(null);
  const P = props.dark ? DARK : LIGHT;
  useLayoutEffect(() => {
    const el = g.current;
    if (!el) return;
    el.querySelectorAll<SVGPathElement>('path[data-id]').forEach((p) => {
      const id = p.getAttribute('data-id')!;
      const owner = props.map.owner[id];
      const st = props.map.states[owner];
      const base = st ? P.tint(st.color) : P.land;
      p.setAttribute('fill', owner === props.selected ? base : mix(base, P.paper, 0.55));
      p.setAttribute('class', owner === props.selected ? 'sel' : '');
    });
  }, [props.map, props.selected, P]);
  const [, , W, H] = props.geo.viewBox;
  // centre the selected state in the area right of the sheet
  const vb = useMemo(() => {
    let sx = 0;
    let sy = 0;
    let n = 0;
    for (const [pid, owner] of Object.entries(props.map.owner)) {
      if (owner !== props.selected) continue;
      const c = props.geo.centroids[pid];
      if (!c) continue;
      sx += c[0];
      sy += c[1];
      n++;
    }
    const cx = n ? sx / n : W / 2;
    const cy = n ? sy / n : H / 2;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const sheet = Math.min(816, vw * 0.6);
    const free = Math.max(300, vw - sheet);
    const kmWide = 3000; // km visible across the free area
    const scale = free / kmWide; // px per km
    const w = vw / scale;
    const h = vh / scale;
    const fx = (sheet + free / 2) / vw;
    return `${(cx - fx * w).toFixed(0)} ${(cy - h / 2).toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`;
  }, [props.map.owner, props.selected, props.geo, W, H]);
  return (
    <svg className="start-map" viewBox={vb} preserveAspectRatio="xMidYMid meet" aria-hidden>
      <g
        ref={g}
        onClick={(e) => {
          const id = (e.target as Element).getAttribute('data-id');
          if (id) props.onPick(props.map.owner[id]);
        }}
      >
        {props.geo.ids.map((id) => (
          <path key={id} data-id={id} d={props.geo.paths[id]} />
        ))}
      </g>
    </svg>
  );
}
