import { useCallback, useEffect, useMemo, useState } from 'react';
import { createEngine } from './engineClient';
import { GameProvider, fetchViews, storageGet, type Views } from './game/GameContext';
import type { MapData, PlayableV } from './game/types';
import { loadGeometry, type Geometry } from './lib/geometry';
import { Game } from './components/Game';
import { StartScreen, type StartOptions, type StartView } from './components/StartScreen';
import { readAiLog, type AiLogEntry } from './lib/aiLog';
import { readUi, type UiFile } from './game/conversations';
import { ambitionFromContent } from './lib/content';

type Phase = { kind: 'loading' } | { kind: 'start'; view?: StartView } | { kind: 'game'; views: Views; playable: PlayableV[]; aiLog: AiLogEntry[]; ui?: UiFile; n: number };

function usePrefersDark(): boolean {
  const [d, setD] = useState(() => {
    const t = storageGet('mp.theme');
    if (t === 'dark') return true;
    if (t === 'light') return false;
    return typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches;
  });
  useEffect(() => {
    const t = storageGet('mp.theme');
    if (t === 'dark' || t === 'light') {
      document.documentElement.setAttribute('data-theme', t);
      setD(t === 'dark');
    }
  }, []);
  return d;
}

export function App() {
  const engine = useMemo(() => createEngine(), []);
  const [geo, setGeo] = useState<Geometry>();
  const [menuMap, setMenuMap] = useState<MapData>();
  const [playable, setPlayable] = useState<PlayableV[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const dark = usePrefersDark();

  const prepareMenu = useCallback(async () => {
    await engine.newGame({ seed: 'menu', playerState: 'SAR' });
    const [pl, md] = await Promise.all([engine.playable(), engine.mapData()]);
    setPlayable(pl);
    setMenuMap(md);
  }, [engine]);

  // spec 0.19.0 ini-2: opening the app goes straight back to the last game (the most recent save on the server, or
  // the browser's copy); the title screen only when there is none, it fails, or the player left to the menu in this tab
  useEffect(() => {
    const resume = async (): Promise<boolean> => {
      if (sessionStorage.getItem('mp.menu') === '1') return false;
      try {
        const r = await fetch('/api/saves');
        const list = r.ok ? ((await r.json()) as { id: number; updatedAt: string }[]) : [];
        const last = [...list].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))[0];
        let file: unknown;
        if (last) {
          const s = await fetch(`/api/saves/${last.id}`);
          if (s.ok) file = await s.json();
        }
        if (!file) {
          const local = storageGet('mp.autosave');
          if (local) file = JSON.parse(local);
        }
        if (!file) return false;
        await engine.load(file);
        await enter(readAiLog(file), readUi(file));
        return true;
      } catch {
        return false;
      }
    };
    Promise.all([loadGeometry(), resume()])
      .then(async ([g, resumed]) => {
        setGeo(g);
        if (resumed) return;
        await prepareMenu();
        setPhase({ kind: 'start' });
      })
      .catch((e) => setError(String((e as Error).message ?? e)));
  }, [prepareMenu]);

  const enter = useCallback(async (aiLog: AiLogEntry[] = [], ui?: UiFile) => {
    try {
      sessionStorage.removeItem('mp.menu');
    } catch {
      /* private mode */
    }
    const [views, pl] = await Promise.all([fetchViews(engine), engine.playable()]);
    setPhase((p) => ({ kind: 'game', views, playable: pl.length ? pl : playable, aiLog, ui, n: (p.kind === 'game' ? p.n : 0) + 1 }));
  }, [engine, playable]);

  const start = async (o: StartOptions) => {
    setBusy(true);
    setError(undefined);
    try {
      await engine.newGame({ seed: o.seed, playerState: o.playerState, name: o.name, settings: { resistance: o.preset.r, historicalFidelity: o.preset.f, volatility: o.preset.v } });
      // spec 0.5.0 ui-11: the ambition picked on the start screen is active at turn 0 (a logged action)
      const amb = o.ambition ? ambitionFromContent(o.ambition, o.playerState, { year: 1840, month: 1 }) : null;
      if (amb) await engine.act({ type: 'ambition.set', ambition: amb });
      await enter();
    } catch (e) {
      setError(`Não foi possível iniciar: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };

  const loadJson = async (json: unknown) => {
    setBusy(true);
    setError(undefined);
    try {
      await engine.load(json);
      await enter(readAiLog(json), readUi(json));
    } catch (e) {
      setError(`Arquivo de partida inválido: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const load = async (file: File) => {
    try {
      await loadJson(JSON.parse(await file.text()));
    } catch (e) {
      setError(`Arquivo de partida inválido: ${(e as Error).message}`);
    }
  };
  const loadSave = async (id: number) => {
    try {
      const r = await fetch(`/api/saves/${id}`);
      if (!r.ok) throw new Error(`servidor respondeu ${r.status}`);
      await loadJson(await r.json());
    } catch (e) {
      setError(`Não foi possível abrir o save: ${(e as Error).message}`);
    }
  };
  const cont = () => {
    const s = storageGet('mp.autosave');
    if (s) void loadJson(JSON.parse(s));
  };

  const exit = useCallback(
    async (to: 'home' | 'load' = 'home') => {
      // the player chose the menu: a reload of this tab does not jump back into the game
      try {
        sessionStorage.setItem('mp.menu', '1');
      } catch {
        /* private mode */
      }
      setPhase({ kind: 'loading' });
      await prepareMenu();
      setPhase({ kind: 'start', view: to === 'load' ? 'load' : 'home' });
    },
    [prepareMenu],
  );

  if (phase.kind === 'loading' || !geo || (phase.kind === 'start' && !menuMap))
    return (
      <div className="loading">
        <p className="serif">{error ? error : 'Desenhando a Europa de 1840…'}</p>
      </div>
    );
  if (phase.kind === 'start')
    return <StartScreen key={phase.view ?? 'home'} view={phase.view} geo={geo} map={menuMap!} playable={playable} dark={dark} busy={busy} error={error} onStart={start} onLoad={load} onContinue={cont} onLoadSave={(id) => void loadSave(id)} />;
  return (
    <GameProvider key={phase.n} engine={engine} initial={phase.views} playable={phase.playable} aiLog={phase.aiLog} ui={phase.ui} onExit={exit} onLoadSave={(id) => void loadSave(id)}>
      <Game geo={geo} />
    </GameProvider>
  );
}
