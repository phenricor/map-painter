import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Flag } from './Flag';
import type { Geometry } from '../lib/geometry';
import type { MapData, PlayableV } from '../game/types';
import { LIGHT, DARK, mix } from '../lib/color';
import { PRESETS } from './SettingsModal';
import { storageGet } from '../game/GameContext';
import { useIsMobile } from '../lib/mobile';

export interface StartOptions {
  playerState: string;
  seed: string;
  preset: (typeof PRESETS)[number];
  name: string;
  /** a ready-made ambition picked here (spec 0.5.0 ui-11) */
  ambition?: string;
}

const TIER_SHORT: Record<string, string> = { great_power: 'grande potência', secondary: 'potência secundária', minor: 'menor' };
const DIFF_PT = ['Muito fácil', 'Fácil', 'Média', 'Difícil', 'Muito difícil'];
function Difficulty({ n }: { n: number }) {
  return (
    <span className="diff" role="img" aria-label={`Dificuldade: ${DIFF_PT[n - 1]}`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''} />
      ))}
    </span>
  );
}

function randomSeed(): string {
  const words = ['viena', 'turim', 'crimeia', 'zollverein', 'risorgimento', 'quarenta-e-oito', 'carbonari', 'sublime-porta', 'ferrovia', 'telegrafo'];
  return `${words[Math.floor(Math.random() * words.length)]}-${Math.floor(Math.random() * 9000 + 1000)}`;
}

const CONTINENTS = ['Europa', 'Américas', 'Ásia e Oceania', 'África'];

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
  onLoadSave: (id: number) => void;
}) {
  const [sel, setSel] = useState('SAR');
  const [preset, setPreset] = useState(PRESETS[1]);
  const [seed, setSeed] = useState(randomSeed);
  const [amb, setAmb] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const groups = useMemo(() => {
    const m = new Map<string, PlayableV[]>();
    // by continent (docs/11: the whole world), great powers first inside each
    for (const c of CONTINENTS) m.set(c, []);
    for (const p of props.playable) {
      if (!m.has(p.continent)) m.set(p.continent, []);
      m.get(p.continent)!.push(p);
    }
    return [...m].filter(([, l]) => l.length);
  }, [props.playable]);
  const cur = props.playable.find((p) => p.id === sel);
  // phones: pick a region (or the great powers), then a seat card
  const regions = useMemo(() => [...groups.map(([c]) => c), 'Grandes potências'], [groups]);
  const [region, setRegion] = useState(() => cur?.continent ?? 'Europa');
  const seats = region === 'Grandes potências' ? props.playable.filter((p) => p.tier === 'great_power') : (groups.find(([c]) => c === region)?.[1] ?? []);
  const hasAutosave = !!storageGet('mp.autosave');
  const mobile = useIsMobile();
  useEffect(() => {
    document.getElementById(`st-${sel}`)?.scrollIntoView({ block: 'nearest' });
    // a seat picked on the map or in the list brings its region's cards along
    if (cur && region !== 'Grandes potências' && cur.continent !== region) setRegion(cur.continent);
  }, [sel]);

  return (
    <div className="start">
      <StartMap geo={props.geo} map={props.map} selected={sel} dark={props.dark} onPick={(id) => props.playable.some((p) => p.id === id) && setSel(id)} />
      <section className="start-sheet">
        <header className="start-head">
          <h1>Map Painter</h1>
          <p className="start-sub">O mundo, janeiro de 1840. Escolha um trono e declare o que ele há de ser.</p>
        </header>
        <SavedGames busy={props.busy} onLoad={props.onLoadSave} />
        <div className="start-cols">
          {mobile ? (
            <>
            <div className="region-chips" role="tablist" aria-label="Regiões">
              {regions.map((r) => (
                <button key={r} role="tab" aria-selected={region === r} className={region === r ? 'on' : ''} onClick={() => setRegion(r)}>
                  {r}
                </button>
              ))}
            </div>
            <ul className="seat-cards">
              {seats.map((p) => (
                <li key={p.id}>
                  <button className={`seat${sel === p.id ? ' on' : ''}`} onClick={() => setSel(p.id)} aria-pressed={sel === p.id}>
                    <Flag flag={{ key: p.id }} fallback={p.color} size={30} large />
                    <b>{p.shortName}</b>
                    <span className="small quiet">
                      {TIER_SHORT[p.tier] ?? p.tier} · {p.provinces} prov.
                    </span>
                    <span className="seat-foot">
                      <Difficulty n={p.difficulty} />
                      <span className="small quiet">{p.ambitions.length ? `${p.ambitions.length} ambiç${p.ambitions.length > 1 ? 'ões' : 'ão'}` : 'livre'}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <label className="field state-pick">
              <span>Estado (ou toque no mapa)</span>
              <select value={sel} onChange={(e) => setSel(e.target.value)}>
                {groups.map(([continent, list]) => (
                  <optgroup key={continent} label={continent}>
                    {list.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.provinces})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            </>
          ) : (
          <nav className="state-list" aria-label="Estados jogáveis">
            {groups.map(([continent, list]) => (
              <div key={continent}>
                <h3>{continent}</h3>
                <ul>
                  {list.map((p) => (
                    <li key={p.id}>
                      <button id={`st-${p.id}`} className={sel === p.id ? 'on' : ''} onClick={() => setSel(p.id)} aria-pressed={sel === p.id}>
                        <Flag flag={{ key: p.id }} fallback={p.color} size={13} />
                        <span className="nm">
                          {p.name}
                          {p.tier === 'great_power' && <small className="tier"> · grande potência</small>}
                        </span>
                        <span className="pv">{p.provinces}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
          )}
          <div className="start-detail">
            {cur && (
              <>
                <h2>
                  <Flag flag={{ key: cur.id }} fallback={cur.color} size={26} large />
                  {cur.name}
                </h2>
                <p className="small quiet">
                  {cur.government}, {cur.provinces} {cur.provinces === 1 ? 'província' : 'províncias'}
                </p>
                <p className="small">
                  <Difficulty n={cur.difficulty} /> {DIFF_PT[cur.difficulty - 1]}: vem do tamanho, dos vizinhos e da ambição que você escolher.
                </p>
                <h4>Ambições prontas</h4>
                {cur.ambitions.length ? (
                  <>
                    <ul className="amb-choices start-amb">
                      {cur.ambitions.map((a) => (
                        <li key={a.id}>
                          <button className={`amb-choice ${amb === a.id ? 'on' : ''}`} onClick={() => setAmb(amb === a.id ? null : a.id)} aria-pressed={amb === a.id}>
                            <span className="amb-choice-title">
                              {a.title}
                              {amb === a.id ? ' ✓' : ''}
                            </span>
                            <span className={`tag ${a.historical ? '' : 'alt'}`}>{a.historical ? 'histórica' : 'alternativa'}</span>
                            {a.style && <span className={`tag ${a.style === 'sem guerra' ? 'calm' : 'war'}`}>{a.style}</span>}
                            {a.text && <span className="amb-choice-text">{a.text}</span>}
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="small quiet">Toque numa ambição para começar com ela. Dá para trocar depois. Sem ambição, o primeiro turno abre a escolha.</p>
                  </>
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
        </footer>
            <div className="start-actions">
              <button className="btn primary big" disabled={props.busy || !cur} onClick={() => props.onStart({ playerState: sel, seed: seed.trim() || randomSeed(), preset, name: `${cur?.name ?? sel}, ${seed}`, ambition: amb && cur?.ambitions.some((a) => a.id === amb) ? amb : undefined })}>
                {props.busy ? 'Preparando a Europa…' : `Começar como ${cur?.name ?? sel}`}
              </button>
              <button className="btn" onClick={() => fileRef.current?.click()} disabled={props.busy}>
                Importar arquivo
              </button>
              {hasAutosave && props.onContinue && (
                <button className="btn ghost" onClick={props.onContinue} disabled={props.busy} title="Cópia guardada no navegador quando o servidor de saves não respondeu">
                  Continuar (cópia do navegador)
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
      </section>
    </div>
  );
}

interface SaveInfo {
  id: number;
  kind: 'manual' | 'auto';
  label: string;
  stateName: string;
  date: string;
  updatedAt: string;
}

function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'agora';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return d === 1 ? 'ontem' : `há ${d} dias`;
}

/** Saves kept in the server's SQLite database, most recent first. */
function SavedGames(props: { busy: boolean; onLoad: (id: number) => void }) {
  const [saves, setSaves] = useState<SaveInfo[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirm, setConfirm] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const load = () =>
    fetch('/api/saves')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: SaveInfo[]) => (setSaves(j), setFailed(false)))
      .catch(() => setFailed(true));
  useEffect(() => {
    void load();
  }, []);
  if (failed) return <p className="small quiet">Saves indisponíveis: o servidor não respondeu.</p>;
  if (!saves?.length) return null;
  const shown = all ? saves : saves.slice(0, 4);
  return (
    <div className="saved-games">
      <p className="small">
        <b>Partidas salvas</b>
      </p>
      <ul>
        {shown.map((s, i) => (
          <li key={s.id}>
            <span className="sg-what">
              <b>{s.stateName}</b>, {s.date}
              <span className="small quiet">
                {' '}
                · {s.kind === 'auto' ? 'autosave' : s.label === `${s.stateName}, ${s.date}` ? 'salva' : s.label} · {ago(s.updatedAt)}
              </span>
            </span>
            <span className="row gap">
              <button className={`btn small ${i === 0 ? 'primary' : ''}`} disabled={props.busy} onClick={() => props.onLoad(s.id)}>
                {i === 0 ? 'Continuar' : 'Carregar'}
              </button>
              {confirm === s.id ? (
                <button
                  className="btn small danger"
                  onClick={async () => {
                    await fetch(`/api/saves/${s.id}`, { method: 'DELETE' }).catch(() => undefined);
                    setConfirm(null);
                    void load();
                  }}
                >
                  Apagar mesmo
                </button>
              ) : (
                <button className="btn small ghost" onClick={() => setConfirm(s.id)} aria-label={`Apagar ${s.stateName}, ${s.date}`}>
                  Apagar
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
      {saves.length > 4 && (
        <button className="link small" onClick={() => setAll((x) => !x)}>
          {all ? 'Mostrar menos' : `Ver todas (${saves.length})`}
        </button>
      )}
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
