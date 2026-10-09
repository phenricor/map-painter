import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LlmRequest, PeaceTerm, PlayerAction } from '@mp/shared';
import type { Engine } from '../engineClient';
import { AI_LOG_MAX, clip, usageFromHeaders, type AiLogEntry } from '../lib/aiLog';
import type { ActionResult, AmbitionV, CongressV, EventV, IncomingV, MapData, MapMode, Overlay, Panel, PlayableV, TickerItem, TopBarView, WarV } from './types';

export interface Views {
  top: TopBarView;
  map: MapData;
  events: EventV[];
  incoming: IncomingV[];
  ambitions: AmbitionV[];
  wars: WarV[];
  congresses: CongressV[];
}

export type AdvanceMode = 'turn' | 'until' | 'year';
export type Theme = 'auto' | 'light' | 'dark';
export interface ToastAction {
  label: string;
  run: () => void;
}
export interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'bad' | 'neutral';
  action?: ToastAction;
}
export interface LlmStatus {
  checked: boolean;
  online: boolean;
  totalUsd?: number;
  /** 'live' (API key), 'claude-cli' (subscription), 'fake' (fixtures) */
  mode?: string;
  /** US$ per million tokens, by model (from /api/health) */
  prices?: Record<string, { input: number; output: number }>;
}

interface GameCtx {
  engine: Engine;
  views: Views;
  rev: number;
  playable: PlayableV[];
  refresh: () => Promise<Views>;
  act: (a: PlayerAction, opts?: { quiet?: boolean }) => Promise<ActionResult>;
  advance: (mode: AdvanceMode) => Promise<void>;
  stopAdvance: () => void;
  advancing: boolean;
  ticker: TickerItem[];
  clearTicker: () => void;
  panel: Panel;
  setPanel: (p: Panel) => void;
  overlay: Overlay;
  setOverlay: (o: Overlay) => void;
  mode: MapMode;
  setMode: (m: MapMode) => void;
  eventOpen: string | null;
  openEvent: (uid: string | null) => void;
  postponeEvent: (uid: string) => void;
  audience: string | null;
  openAudience: (target: string | null) => void;
  /** states the player dealt with lately (most recent first), for one-tap access */
  recent: string[];
  llm: LlmStatus;
  /** LLM requests running in the background (Director, Chronicle) */
  thinking: { id: string; fn: string; since: number }[];
  /** the advance is waiting for a Director answer that would otherwise expire */
  waitingLlm: boolean;
  skipLlmWait: () => void;
  /** AI log: every LLM call of this game (saved with it) */
  aiLog: () => AiLogEntry[];
  aiRev: number;
  logAi: (e: Omit<AiLogEntry, 'id' | 'turn' | 'date' | 'at'> & Partial<Pick<AiLogEntry, 'turn' | 'date' | 'at'>>) => string;
  patchAi: (id: string, extra: Partial<AiLogEntry>) => void;
  aiFetch: <T>(o: { fn: string; url: string; body: unknown; signal?: AbortSignal; prompt?: string; target?: string; topic?: string }) => Promise<{ data: T; id: string }>;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone'], action?: ToastAction) => void;
  editorPickRef: React.MutableRefObject<((pid: string) => void) | null>;
  editorSelection: string[];
  setEditorSelection: (ids: string[]) => void;
  /** peace tables being drafted, by war (shared by the list and the map) */
  peaceDrafts: Record<string, PeaceDraft>;
  setPeaceDraft: (warId: string, f: (d: PeaceDraft) => PeaceDraft) => void;
  /** the war whose peace terms are being picked on the map (docs/DECISIONS "Paz no mapa") */
  peaceMap: string | null;
  setPeaceMap: (warId: string | null) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  dark: boolean;
  save: () => Promise<void>;
  /** downloads the game as a .json file */
  exportFile: () => Promise<void>;
  exitToMenu: () => void;
}

export interface PeaceDraft {
  pick: Record<string, PeaceTerm>;
  to: Record<string, string>;
  mode: 'coalition' | 'separate';
  /** spec 0.5.0 usr-2: demand (Exigir) or offer (Oferecer), and the terms offered */
  dir?: 'demand' | 'offer';
  offer?: Record<string, PeaceTerm>;
}
export const EMPTY_DRAFT: PeaceDraft = { pick: {}, to: {}, mode: 'coalition' };

const Ctx = createContext<GameCtx | null>(null);

export function useGame(): GameCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useGame fora do GameProvider');
  return c;
}

/** Re-fetches a view whenever the game revision (or deps) changes. */
export function useView<T>(fetcher: (e: Engine) => Promise<T>, deps: unknown[]): T | undefined {
  const { engine, rev } = useGame();
  const [v, setV] = useState<T>();
  useEffect(() => {
    let alive = true;
    fetcher(engine).then((x) => alive && setV(x)).catch(() => alive && setV(undefined));
    return () => {
      alive = false;
    };
  }, [engine, rev, ...deps]);
  return v;
}

export function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
export function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable or full: ignore */
  }
}

function slug(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export async function fetchViews(engine: Engine): Promise<Views> {
  const [top, map, events, incoming, ambitions, wars, congresses] = await Promise.all([
    engine.topBar(),
    engine.mapData(),
    engine.events(),
    engine.incoming(),
    engine.ambitions(),
    engine.wars(),
    engine.congresses(),
  ]);
  return { top, map, events, incoming, ambitions, wars, congresses };
}

const DEFAULT_MODELS = { director: 'claude-opus-5-5', audience: 'claude-sonnet-5-5', chronicle: 'claude-opus-5-5', routine: 'claude-haiku-4-5', advisor: 'claude-opus-5-5' } as const;

export function GameProvider(props: { engine: Engine; initial: Views; playable: PlayableV[]; aiLog?: AiLogEntry[]; onExit: () => void; children: ReactNode }) {
  const { engine } = props;
  const [views, setViews] = useState<Views>(props.initial);
  const [rev, setRev] = useState(0);
  const [panel, setPanel] = useState<Panel>(null);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [mode, setMode] = useState<MapMode>('political');
  const [advancing, setAdvancing] = useState(false);
  const [ticker, setTicker] = useState<TickerItem[]>([]);
  const [eventOpen, setEventOpen] = useState<string | null>(null);
  const [audience, setAudience] = useState<string | null>(null);
  const [llm, setLlm] = useState<LlmStatus>({ checked: false, online: false });
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [editorSelection, setEditorSelection] = useState<string[]>([]);
  const [peaceDrafts, setPeaceDrafts] = useState<Record<string, PeaceDraft>>({});
  const setPeaceDraft = useCallback((warId: string, f: (d: PeaceDraft) => PeaceDraft) => setPeaceDrafts((all) => ({ ...all, [warId]: f(all[warId] ?? EMPTY_DRAFT) })), []);
  const [peaceMap, setPeaceMap] = useState<string | null>(null);
  const [theme, setThemeState] = useState<Theme>(() => (storageGet('mp.theme') as Theme) || 'auto');
  const [prefersDark, setPrefersDark] = useState(() => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches);
  const postponed = useRef(new Set<string>());
  const stopRef = useRef(false);
  const busyRef = useRef(false);
  const editorPickRef = useRef<((pid: string) => void) | null>(null);
  const toastId = useRef(1);
  const llmRef = useRef(llm);
  llmRef.current = llm;
  const llmFlagged = useRef(false);
  /** usage key for /api/usage (the engine does not expose a game id to the UI yet: player state) */
  const gameKey = useRef(props.initial.top.player);
  gameKey.current = views.top.player;

  // ------------------------------------------------------------- recent states (quick access)
  const recentKey = `mp.recent.${props.initial.top.player}`;
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(storageGet(recentKey) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const touchState = useCallback(
    (id: string | undefined) => {
      if (!id || id === viewsRef0.current.top.player) return;
      setRecent((r) => {
        const n = [id, ...r.filter((x) => x !== id)].slice(0, 8);
        storageSet(recentKey, JSON.stringify(n));
        return n;
      });
    },
    [recentKey],
  );
  const viewsRef0 = useRef(views);
  viewsRef0.current = views;
  const setPanelT = useCallback(
    (p: Panel) => {
      if (p && p.kind === 'state') {
        touchState(p.id);
        touchState((p as { target?: string }).target);
      }
      setPanel(p);
    },
    [touchState],
  );
  const openAudienceT = useCallback(
    (t: string | null) => {
      if (t) touchState(t);
      setAudience(t);
    },
    [touchState],
  );

  // ------------------------------------------------------------- AI log (kept in the save, outside the engine state)
  const aiLogRef = useRef<AiLogEntry[]>(props.aiLog ?? []);
  const [aiRev, setAiRev] = useState(0);
  const viewsRef = useRef(views);
  viewsRef.current = views;
  const aiSeq = useRef(0);
  const logAi = useCallback((e: Omit<AiLogEntry, 'id' | 'turn' | 'date' | 'at'> & Partial<Pick<AiLogEntry, 'turn' | 'date' | 'at'>>): string => {
    const id = `ai${Date.now().toString(36)}${(aiSeq.current++).toString(36)}`;
    const top = viewsRef.current.top;
    const entry: AiLogEntry = { turn: top.turn, date: top.date, at: new Date().toISOString(), ...e, id, prompt: clip(e.prompt), reply: clip(e.reply), result: clip(e.result) };
    aiLogRef.current = [...aiLogRef.current, entry].slice(-AI_LOG_MAX);
    setAiRev((r) => r + 1);
    return id;
  }, []);
  const patchAi = useCallback((id: string, extra: Partial<AiLogEntry>) => {
    aiLogRef.current = aiLogRef.current.map((x) => (x.id === id ? { ...x, ...extra, reply: clip(extra.reply ?? x.reply), result: clip(extra.result ?? x.result) } : x));
    setAiRev((r) => r + 1);
  }, []);
  /** fetch to an /api/llm route, timed and logged; throws on failure (logged as error or aborted). */
  const aiFetch = useCallback(
    async <T,>(o: { fn: string; url: string; body: unknown; signal?: AbortSignal; prompt?: string; target?: string; topic?: string; started?: number }): Promise<{ data: T; id: string }> => {
      const t0 = o.started ?? Date.now();
      const base = { fn: o.fn, at: new Date(t0).toISOString(), prompt: o.prompt, target: o.target, topic: o.topic };
      let meta: Partial<AiLogEntry> = {};
      let failed: string | undefined;
      try {
        const r = await fetch(o.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mp-game': gameKey.current }, body: JSON.stringify(o.body), signal: o.signal });
        meta = usageFromHeaders(r);
        if (!r.ok) {
          failed = ((await r.json().catch(() => ({}))) as { message?: string }).message ?? `servidor respondeu ${r.status}`;
          throw new Error(failed);
        }
        const data = (await r.json()) as T;
        return { data, id: logAi({ ...base, ms: Date.now() - t0, ...meta, outcome: 'ok' }) };
      } catch (e) {
        const aborted = (e as { name?: string }).name === 'AbortError';
        const id = logAi({ ...base, ms: Date.now() - t0, ...meta, outcome: aborted ? 'aborted' : 'error', error: aborted ? undefined : (failed ?? (e as Error).message) });
        if (e && typeof e === 'object') (e as { aiLogId?: string }).aiLogId = id;
        throw e;
      }
    },
    [logAi],
  );
  const aiLogFile = useCallback(() => ({ version: 1 as const, entries: aiLogRef.current }), []);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'neutral', action?: ToastAction) => {
    if (!text) return;
    const id = toastId.current++;
    setToasts((t) => [...t.filter((x) => x.text !== text).slice(-3), { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 9000 : tone === 'bad' ? 6000 : 4000);
  }, []);

  const lastFull = useRef(props.initial.top.turn);
  const refresh = useCallback(async () => {
    const v = await fetchViews(engine);
    lastFull.current = v.top.turn;
    setViews(v);
    setRev((r) => r + 1);
    return v;
  }, [engine]);
  /** between months of a long advance: the top bar and the events only; panels keep their last views */
  const refreshLight = useCallback(
    async (prev: Views) => {
      const [top, events] = await Promise.all([engine.topBar(), engine.events()]);
      const v = { ...prev, top, events };
      setViews(v);
      return v;
    },
    [engine],
  );

  const act = useCallback(
    async (a: PlayerAction, opts?: { quiet?: boolean }) => {
      let res: ActionResult;
      try {
        res = await engine.act(a);
      } catch (e) {
        res = { action: a.type, ok: false, text: (e as Error).message };
      }
      await refresh();
      if (!opts?.quiet) toast(res.text, res.ok ? 'good' : 'bad');
      return res;
    },
    [engine, refresh, toast],
  );

  // ------------------------------------------------------------- LLM server (optional)
  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 2500);
    fetch('/api/health', { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(async (j: { llm?: boolean; mode?: string; prices?: LlmStatus['prices'] }) => {
        if (!alive) return;
        if (j && j.llm) {
          setLlm({ checked: true, online: true, mode: j.mode, prices: j.prices });
          // the engine only emits Director/chronicle LLM requests once this flag is set (once per engine)
          if (!llmFlagged.current) {
            llmFlagged.current = true;
            // games saved by older versions while offline had every model set to 'off': bring the defaults back
            const st = await engine.settings();
            if (Object.values(st.models).every((m) => m === 'off')) await engine.act({ type: 'settings.set', settings: { models: DEFAULT_MODELS } as never });
            await engine.act({ type: 'llm.available', on: true });
            await refresh();
          }
        } else throw new Error('llm off');
      })
      .catch(async () => {
        if (!alive) return;
        setLlm({ checked: true, online: false });
        // offline: the engine stops emitting LLM requests; the player's model choices are kept for next time
        await engine.act({ type: 'llm.available', on: false });
        await refresh();
      })
      .finally(() => clearTimeout(timer));
    return () => {
      alive = false;
      ctl.abort();
    };
  }, [engine, refresh]);

  const updateUsage = useCallback(async () => {
    if (!llmRef.current.online) return;
    try {
      const r = await fetch(`/api/usage?game=${encodeURIComponent(gameKey.current)}`);
      if (!r.ok) return;
      const j = (await r.json()) as { totalUsd?: number };
      setLlm((l) => ({ ...l, totalUsd: j.totalUsd }));
    } catch {
      /* ignore */
    }
  }, []);

  // LLM requests emitted by the engine run in the background: the month advances while the Director writes.
  // The engine waits 2 turns for a Director proposal before using its fallback, so the game only blocks
  // (with "Seguir sem esperar") when the next tick would expire a request still in flight.
  const inflight = useRef(new Map<string, { req: LlmRequest; ctl: AbortController; since: number; done: Promise<void> }>());
  const [thinking, setThinking] = useState<{ id: string; fn: string; since: number }[]>([]);
  const [waitingLlm, setWaitingLlm] = useState(false);
  const syncThinking = useCallback(() => {
    setThinking([...inflight.current.values()].map((x) => ({ id: x.req.id, fn: x.req.fn, since: x.since })));
  }, []);
  const eventOpenRef = useRef<string | null>(null);
  /** events the player has had in front of him / events that arrived in the background and were not opened yet */
  const seenEvents = useRef(new Set<string>());
  const unseenEvents = useRef(new Set<string>());
  const audienceRef = useRef<string | null>(null);
  const openNextEventRef = useRef<((v: Views) => void) | null>(null);
  const stopWait = useRef<(() => void) | null>(null);
  // time the month was held waiting for a request, and requests dropped by "Seguir sem esperar"
  const blockedMs = useRef(new Map<string, number>());
  const skippedIds = useRef(new Set<string>());
  const reqLogId = useRef(new Map<string, string>());
  const runLlm = useCallback(
    async (req: LlmRequest, signal: AbortSignal, started: number) => {
      const payload = req.payload as { trigger?: string; year?: number; model?: string };
      const prompt = req.fn === 'director.propose' ? `gatilho: ${payload.trigger ?? 'agenda'}` : req.fn === 'chronicle.chapter' ? `capítulo de ${payload.year}` : undefined;
      try {
        const { data: j, id } = await aiFetch<{ proposal?: { opportunities?: { title?: string }[]; complications?: { title?: string }[] }; prose?: string; title?: string; result?: unknown; memory?: { scope: string; text: string }[] }>({
          fn: req.fn,
          url: `/api/llm/${req.fn.replace(/\./g, '/')}`,
          body: { request: req },
          signal,
          prompt,
          started,
        });
        let result = '';
        let reply = '';
        if (req.fn === 'director.propose') {
          const p = j.proposal ?? (j.result as typeof j.proposal) ?? (j as unknown as typeof j.proposal);
          reply = [...(p?.opportunities ?? []).map((o) => `+ ${o.title}`), ...(p?.complications ?? []).map((c) => `− ${c.title}`)].join('\n');
          result = (await engine.act({ type: 'director.proposal', requestId: req.id, proposal: p })).text;
        } else if (req.fn === 'chronicle.chapter') {
          const year = Number(payload.year ?? 0);
          const prose = String(j.prose ?? (j.result as { prose?: string })?.prose ?? '');
          reply = j.title ? String(j.title) : prose.slice(0, 200);
          if (year && prose) result = (await engine.act({ type: 'chronicle.prose', year, prose, memory: Array.isArray(j.memory) ? j.memory : undefined })).text;
        }
        reqLogId.current.set(req.id, id);
        patchAi(id, { reply, result, blockedMs: blockedMs.current.get(req.id) });
      } catch (e) {
        const id = (e as { aiLogId?: string }).aiLogId;
        const skipped = skippedIds.current.has(req.id);
        if (id) reqLogId.current.set(req.id, id);
        if (req.fn === 'director.propose') {
          const r = await engine.act({ type: 'llm.timeout', requestId: req.id });
          if (id) patchAi(id, { outcome: skipped ? 'skipped' : undefined, result: r.text, blockedMs: blockedMs.current.get(req.id) });
        }
      }
      skippedIds.current.delete(req.id);
      const v = await refresh();
      void updateUsage();
      // a proposal that lands between turns opens its event right away (during an advance, the loop does it)
      // a decision that lands between turns does not jump over what the player is doing: a notice offers it, and the
      // next end of turn opens it first (unseenEvents)
      const fresh = v.events.filter((e) => !seenEvents.current.has(e.uid));
      if (!busyRef.current && fresh.length && !eventOpenRef.current) {
        fresh.forEach((e) => unseenEvents.current.add(e.uid));
        toast(fresh.length > 1 ? `${fresh.length} novos acontecimentos pedem uma decisão.` : `Novo acontecimento: ${fresh[0].title}`, 'neutral', { label: 'Ver', run: () => openNextEventRef.current?.(v) });
      }
    },
    [engine, refresh, updateUsage, aiFetch, patchAi, toast],
  );
  const handleLlm = useCallback(
    (reqs: LlmRequest[]) => {
      for (const req of reqs) {
        if (!llmRef.current.online) {
          logAi({ fn: req.fn, outcome: 'offline', result: 'Servidor de IA fora do ar: eventos de reserva.' });
          void engine.act({ type: 'llm.timeout', requestId: req.id });
          continue;
        }
        const ctl = new AbortController();
        const since = Date.now();
        const entry = { req, ctl, since, done: Promise.resolve() };
        entry.done = runLlm(req, ctl.signal, since).finally(() => {
          inflight.current.delete(req.id);
          syncThinking();
        });
        inflight.current.set(req.id, entry);
      }
      syncThinking();
    },
    [engine, runLlm, syncThinking, logAi],
  );
  /** Before a tick: wait for Director requests that this tick would otherwise expire. */
  const awaitDue = useCallback(async (turn: number) => {
    const due = [...inflight.current.values()].filter((x) => x.req.fn === 'director.propose' && turn - x.req.turn >= 2);
    if (!due.length) return;
    setWaitingLlm(true);
    const t0 = Date.now();
    // recorded before the answer is logged, so the entry carries how long the month was held
    const note = () =>
      due.forEach((x) => {
        const total = (blockedMs.current.get(x.req.id) ?? 0) + Date.now() - t0;
        blockedMs.current.set(x.req.id, total);
        const id = reqLogId.current.get(x.req.id);
        if (id) patchAi(id, { blockedMs: total }); // already answered; otherwise runLlm records it when it lands
      });
    try {
      // "Parar" ends the wait too (the request keeps running in the background)
      await Promise.race([Promise.all(due.map((x) => x.done.then(() => undefined))), new Promise<void>((r) => (stopWait.current = r))]);
    } finally {
      note();
      stopWait.current = null;
      setWaitingLlm(false);
    }
  }, [patchAi]);
  /** "Seguir sem esperar": drop the Director requests in flight (the engine falls back to scripted events). */
  const skipLlmWait = useCallback(() => {
    for (const x of inflight.current.values())
      if (x.req.fn === 'director.propose') {
        skippedIds.current.add(x.req.id);
        x.ctl.abort();
      }
  }, []);
  useEffect(() => () => inflight.current.forEach((x) => x.ctl.abort()), []);

  // ------------------------------------------------------------- save
  // Saves live in the server's SQLite database (apps/server/src/saves.ts). The browser's storage is only a
  // fallback for when the server cannot be reached; the JSON file is an export.
  const postSave = useCallback(
    async (kind: 'auto' | 'manual', label?: string) => {
      const file = { ...(await engine.save()), aiLog: aiLogFile() };
      const r = await fetch('/api/saves', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file, kind, label }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? `servidor respondeu ${r.status}`);
      return { file, info: (await r.json()) as { id: number; stateName: string; date: string } };
    },
    [engine, aiLogFile],
  );
  const autosave = useCallback(async () => {
    try {
      await postSave('auto');
    } catch {
      try {
        storageSet('mp.autosave', JSON.stringify({ ...(await engine.save()), aiLog: aiLogFile() }));
      } catch {
        /* ignore */
      }
    }
  }, [engine, postSave, aiLogFile]);

  const exportFile = useCallback(async () => {
    const s = { ...(await engine.save()), aiLog: aiLogFile() };
    const blob = new Blob([JSON.stringify(s)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mapa-1840-${slug(views.top.name)}-${views.top.dateShort.year}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, [engine, views.top, aiLogFile]);

  const save = useCallback(async () => {
    try {
      const { info } = await postSave('manual');
      toast(`Partida salva: ${info.stateName}, ${info.date}.`, 'good');
    } catch (e) {
      toast(`Não foi possível salvar no servidor (${(e as Error).message}). Baixando o arquivo da partida.`, 'bad');
      await exportFile();
    }
  }, [postSave, exportFile, toast]);

  const exitToMenu = useCallback(async () => {
    await autosave();
    props.onExit();
  }, [autosave, props.onExit]);

  // The save grows with the campaign (≈2 MB by 1900): writing it after every month made late turns slow. Autosave
  // every 6 game months or 2 minutes, and whenever the page is hidden (phone locked, tab switched) or left.
  const lastAuto = useRef({ turn: props.initial.top.turn, at: Date.now() });
  const maybeAutosave = useCallback(
    (turn: number, force = false) => {
      if (!force && turn - lastAuto.current.turn < 6 && Date.now() - lastAuto.current.at < 120_000) return;
      lastAuto.current = { turn, at: Date.now() };
      void autosave();
    },
    [autosave],
  );
  const turnRef = useRef(views.top.turn);
  turnRef.current = views.top.turn;
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden' && turnRef.current !== lastAuto.current.turn) maybeAutosave(turnRef.current, true);
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [maybeAutosave]);

  // ------------------------------------------------------------- advance
  const openNextEvent = useCallback((v: Views) => {
    const next = v.events.find((e) => !postponed.current.has(e.uid));
    setEventOpen(next ? next.uid : null);
  }, []);
  openNextEventRef.current = openNextEvent;
  eventOpenRef.current = eventOpen;
  if (eventOpen) {
    seenEvents.current.add(eventOpen);
    unseenEvents.current.delete(eventOpen);
  }
  audienceRef.current = audience;

  const advance = useCallback(
    async (m: AdvanceMode) => {
      if (busyRef.current) return;
      // a decision that arrived in the background and was never opened comes first
      const pending = views.events.find((e) => unseenEvents.current.has(e.uid));
      if (pending) {
        unseenEvents.current.clear();
        setEventOpen(pending.uid);
        return;
      }
      busyRef.current = true;
      stopRef.current = false;
      postponed.current.clear();
      setEventOpen(null);
      setAdvancing(true);
      setTicker([]);
      const max = m === 'turn' ? 1 : m === 'year' ? 12 : 120;
      let last = views;
      try {
        for (let i = 0; i < max; i++) {
          await awaitDue(last.top.turn);
          if (stopRef.current) break;
          const r = await engine.advance(1, m === 'until');
          if (r.ticker.length) setTicker((t) => [...t, ...r.ticker].slice(-200));
          // the map and the panels cost the most to rebuild (the map view is ~0.5 MB): between months of a long
          // advance only the top bar and the events are fetched; everything is refreshed every 3 months and at the end
          const light = max > 1 && i % 3 !== 2 && !r.interrupts.length;
          last = light ? await refreshLight(last) : await refresh();
          if (r.llmRequests.length) handleLlm(r.llmRequests);
          if (stopRef.current || last.top.gameOver) break;
          if (m === 'until' && (r.interrupts.length || last.events.length || last.top.dateShort.month === 1)) break;
          if (m === 'year' && last.events.some((e) => e.choices.length > 1)) break;
        }
      } catch (e) {
        toast(`Erro no motor: ${(e as Error).message}`, 'bad');
      } finally {
        if (last.top.turn !== lastFull.current) last = await refresh().catch(() => last);
        busyRef.current = false;
        setAdvancing(false);
        maybeAutosave(last.top.turn);
        void updateUsage();
        // new investment offers: a notice with a shortcut, never a modal (they stay open for months)
        const before = new Set(views.top.offers.map((o) => o.id));
        const fresh = last.top.offers.filter((o) => !before.has(o.id));
        if (fresh.length) {
          const open = { label: 'Ver', run: () => setPanel({ kind: 'state', id: last.top.player, tab: 'economy' }) };
          toast(fresh.length > 1 ? `${fresh.length} novas propostas de investimento.` : `Proposta de investimento: ${fresh[0].name}.`, 'neutral', open);
        }
        openNextEvent(last);
      }
    },
    [engine, refresh, refreshLight, maybeAutosave, handleLlm, awaitDue, views, toast, updateUsage, openNextEvent],
  );

  const stopAdvance = useCallback(() => {
    stopRef.current = true;
    stopWait.current?.();
  }, []);

  const postponeEvent = useCallback(
    (uid: string) => {
      postponed.current.add(uid);
      openNextEvent(views);
    },
    [views, openNextEvent],
  );

  // after an event choice the next event (if any) opens
  const lastEventsKey = useRef('');
  useEffect(() => {
    const key = views.events.map((e) => e.uid).join(',');
    if (key === lastEventsKey.current) return;
    lastEventsKey.current = key;
    if (eventOpen && !views.events.some((e) => e.uid === eventOpen)) openNextEvent(views);
  }, [views, eventOpen, openNextEvent]);

  // ------------------------------------------------------------- theme
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const h = (e: MediaQueryListEvent) => setPrefersDark(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    storageSet('mp.theme', t);
  }, []);
  const dark = theme === 'dark' || (theme === 'auto' && prefersDark);
  useEffect(() => {
    if (theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const value = useMemo<GameCtx>(
    () => ({
      engine,
      views,
      rev,
      playable: props.playable,
      refresh,
      act,
      advance,
      stopAdvance,
      advancing,
      ticker,
      clearTicker: () => setTicker([]),
      panel,
      setPanel: setPanelT,
      overlay,
      setOverlay,
      mode,
      setMode,
      eventOpen,
      openEvent: setEventOpen,
      postponeEvent,
      audience,
      openAudience: openAudienceT,
      recent,
      llm,
      thinking,
      waitingLlm,
      skipLlmWait,
      aiLog: () => aiLogRef.current,
      aiRev,
      logAi,
      patchAi,
      aiFetch,
      toasts,
      toast,
      editorPickRef,
      editorSelection,
      setEditorSelection,
      peaceDrafts,
      setPeaceDraft,
      peaceMap,
      setPeaceMap,
      theme,
      setTheme,
      dark,
      save,
      exportFile,
      exitToMenu: () => void exitToMenu(),
    }),
    [engine, views, rev, props.playable, props.onExit, refresh, act, advance, stopAdvance, advancing, ticker, panel, overlay, mode, eventOpen, postponeEvent, audience, recent, setPanelT, openAudienceT, llm, thinking, waitingLlm, skipLlmWait, aiRev, logAi, patchAi, aiFetch, toasts, toast, editorSelection, peaceDrafts, setPeaceDraft, peaceMap, theme, setTheme, dark, save, exportFile, exitToMenu],
  );

  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}
