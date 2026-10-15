import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LlmRequest, PeaceTerm, PlayerAction } from '@mp/shared';
import type { Engine } from '../engineClient';
import { AI_LOG_MAX, clip, sumUsage, usageFromHeaders, type AiLogEntry } from '../lib/aiLog';
import type { ActionResult, AmbitionV, CongressV, EventV, IncomingV, MapData, MapMode, Overlay, Panel, PlayableV, TickerItem, TopBarView, WarV } from './types';
import { reachedEnd, startOf, stopReason, type AdvanceMode } from '../lib/advance';
import { readUi, rollMonth, openConversations, type Conversation, type JobRef, type UiFile } from './conversations';
import { deliverStory, type AiJobFn, type StoryDeps } from './storyJobs';
import { keepSession, trimStory, type StorySession } from './story';
import { isMobileNow } from '../lib/mobile';
import { browserEnv, postResumable, requestId } from '../lib/resumable';

export interface Views {
  top: TopBarView;
  map: MapData;
  events: EventV[];
  incoming: IncomingV[];
  ambitions: AmbitionV[];
  wars: WarV[];
  congresses: CongressV[];
}

export type { AdvanceMode } from '../lib/advance';
/** phone sheets and desktop pop-overs that are not panels (spec 0.5.0 § 7) */
export type SheetKind = 'ambition' | 'alerts' | 'audiences' | 'more' | 'session' | null;
/** what "‹ Voltar a…" reopens: a panel, or the Ambition sheet (ui-12) */
export type BackEntry = Exclude<Panel, null> | { kind: 'ambition' };
export interface InternalTalk {
  with: { party?: string; group?: string };
  initial?: { ask?: string; offers?: string[] };
}
/** month-long conversations kept beside the engine state (ui-audiencias) */
export interface ConvApi {
  /** the open conversation of `base` this month, created when missing; returns its id */
  ensure: (base: string, meta: Pick<Conversation, 'kind' | 'who' | 'where'> & Partial<Pick<Conversation, 'target' | 'with'>>) => string;
  get: (id: string) => Conversation | undefined;
  patch: (id: string, f: (c: Conversation) => Conversation) => void;
  /** a conversation on screen (its answers do not need a notice) */
  mount: (id: string, on: boolean) => void;
  mounted: (id: string) => boolean;
  all: () => Conversation[];
}
export interface SaveStatus {
  /** last successful save (server or browser) */
  at?: number;
  date?: string;
  where?: 'server' | 'browser';
  /** the last autosave failed everywhere */
  failed?: string;
}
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
  /** `root`: opened from the map, not from another panel (no "Voltar") */
  setPanel: (p: Panel, opts?: { root?: boolean }) => void;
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
  /** spec 0.15.0 cro-2: the Crônica's sessions (in the save) */
  story: StoryApi;
  storyRev: number;
  aiFetch: <T>(o: { fn: string; url: string; body: unknown; signal?: AbortSignal; prompt?: string; target?: string; topic?: string; tools?: boolean | string[]; toolArgs?: (name: string, input: Record<string, unknown>) => Record<string, unknown>; onTool?: (name: string, content: string) => void }) => Promise<{ data: T; id: string; trace: string }>;
  /** spec 0.19.0 ses-1: an AI call run to the end on the server (the player may leave); its answer comes by `onJob` */
  aiJob: AiJobFn;
  /** the story deps (Crônica) for asking from the screen */
  storyDeps: StoryDeps;
  /** ses-2: answers that arrived while the player was elsewhere ("O cronista respondeu · Abrir") */
  readyNotices: { id: string; title: string; text: string; open: () => void }[];
  dismissReady: (id: string) => void;
  /** the Crônica session open in the panel (a notice reopens it) */
  storyOpen: string | null;
  setStoryOpen: (id: string | null) => void;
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
  exitToMenu: (to?: 'home' | 'load') => void;
  // ---- 0.5.0 session and interface (spec § 7)
  sheet: SheetKind;
  setSheet: (s: SheetKind) => void;
  back: BackEntry[];
  goBack: () => void;
  /** frame a state on the map (Buscar Estado, ui-12), or provinces with some lit (0.17.2 "Ver no mapa") */
  mapFocus: { key: string; ids: string[]; highlight?: string[] } | null;
  centerOn: (state: string) => void;
  showOnMap: (ids: string[], highlight?: string[]) => void;
  internal: InternalTalk | null;
  openInternal: (t: InternalTalk | null) => void;
  conv: ConvApi;
  convRev: number;
  /** an advance waiting for "Encerrar o mês?" (open audiences) */
  confirmAdvance: AdvanceMode | null;
  resolveAdvance: (go: boolean) => void;
  /** the event the end-of-turn button opens instead of advancing ("!") */
  blockingEvent: string | null;
  isPostponed: (uid: string) => boolean;
  dismissed: Set<string>;
  dismiss: (key: string) => void;
  saveStatus: SaveStatus;
  /** the campaign's saves on the server, most recent first (autosaves in rotation and manual saves) */
  campaignSaves: () => Promise<{ id: number; kind: 'auto' | 'manual'; date: string; updatedAt: string }[]>;
  reload: (id: number) => void;
  reconnect: () => Promise<boolean>;
  /** two AI calls in a row failed: the scripted events took over */
  llmDown: boolean;
  endOpen: boolean;
  setEndOpen: (b: boolean) => void;
  diaryTab: string | null;
  openDiary: (tab?: string) => void;
  /** "Voltar ao menu?" open; 'load' leaves to the list of saved games (0.19.0 ini-3) */
  confirmExit: boolean | 'load';
  setConfirmExit: (b: boolean | 'load') => void;
  /** spec 0.7.0 cmp-3: an action that would break commitments, waiting for "Romper o compromisso" */
  pendingBreak: { action: PlayerAction; breaks: NonNullable<ActionResult['breaks']> } | null;
  resolveBreak: (go: boolean) => void;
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
/** like storageSet, but says whether it worked (the autosave reports a full browser storage, ui-10) */
export function storageTry(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
export function storageDel(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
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

export interface StoryApi {
  all: () => StorySession[];
  get: (id: string) => StorySession | undefined;
  put: (s: StorySession) => void;
  remove: (id: string) => void;
}

export function GameProvider(props: { engine: Engine; initial: Views; playable: PlayableV[]; aiLog?: AiLogEntry[]; ui?: UiFile; onExit: (to?: 'home' | 'load') => void; onLoadSave?: (id: number) => void; children: ReactNode }) {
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
  // ---- panel stack and sheets (spec 0.5.0 ui-12, ui-alertas): one sheet at a time on phones; a panel opened from
  // another panel (or from the Ambition sheet) remembers the way back
  const [sheet, setSheetRaw] = useState<SheetKind>(null);
  const sheetRef = useRef<SheetKind>(null);
  sheetRef.current = sheet;
  const panelRef = useRef<Panel>(null);
  panelRef.current = panel;
  const backRef = useRef<BackEntry[]>([]);
  const [back, setBackState] = useState<BackEntry[]>([]);
  const setBack = useCallback((b: BackEntry[]) => {
    backRef.current = b.slice(-12);
    setBackState(backRef.current);
  }, []);
  const setPanelT = useCallback(
    (p: Panel, opts?: { root?: boolean }) => {
      if (p && p.kind === 'state') {
        touchState(p.id);
        touchState((p as { target?: string }).target);
      }
      const cur = panelRef.current;
      const mobile = isMobileNow();
      const same = (a: Exclude<Panel, null>, b: Exclude<Panel, null>) => a.kind === b.kind && (a as { id?: string }).id === (b as { id?: string }).id;
      if (!p || opts?.root) setBack([]);
      else if (mobile && sheetRef.current === 'ambition') setBack([...backRef.current, { kind: 'ambition' }]);
      else if (cur && !same(cur, p)) setBack([...backRef.current, cur]);
      if (p && mobile && sheetRef.current) setSheetRaw(null);
      panelRef.current = p;
      setPanel(p);
    },
    [touchState, setBack],
  );
  const setSheet = useCallback(
    (k: SheetKind) => {
      if (k && isMobileNow() && panelRef.current) {
        panelRef.current = null;
        setPanel(null);
        setBack([]);
      }
      setSheetRaw(k);
    },
    [setBack],
  );
  const goBack = useCallback(() => {
    const b = backRef.current;
    const last = b[b.length - 1];
    if (!last) return;
    if (last.kind === 'ambition') {
      setBack([]);
      panelRef.current = null;
      setPanel(null);
      setSheetRaw('ambition');
      return;
    }
    setBack(b.slice(0, -1));
    panelRef.current = last;
    setPanel(last);
  }, [setBack]);
  const [mapFocus, setMapFocus] = useState<{ key: string; ids: string[]; highlight?: string[] } | null>(null);
  const focusSeq = useRef(0);
  const centerOn = useCallback((state: string) => {
    const owner = viewsRef0.current.map.owner;
    const ids = Object.keys(owner).filter((p) => owner[p] === state);
    if (ids.length) setMapFocus({ key: `${state}:${++focusSeq.current}`, ids });
  }, []);
  const showOnMap = useCallback((ids: string[], highlight?: string[]) => {
    if (ids.length) setMapFocus({ key: `show:${++focusSeq.current}`, ids, highlight });
  }, []);
  const [internal, openInternal] = useState<InternalTalk | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(() => new Set());
  const dismiss = useCallback((key: string) => setDismissed((d) => new Set([...d, key])), []);
  const [diaryTab, setDiaryTab] = useState<string | null>(null);
  const [confirmExit, setConfirmExit] = useState<boolean | 'load'>(false);
  const [pendingBreak, setPendingBreak] = useState<{ action: PlayerAction; breaks: NonNullable<ActionResult['breaks']> } | null>(null);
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

  // ------------------------------------------------------------- month-long conversations (spec 0.5.0 ui-audiencias)
  const convRef = useRef<Conversation[]>(props.ui?.conversations ?? []);
  const [convRev, setConvRev] = useState(0);
  const convMounted = useRef(new Set<string>());
  const bumpConv = useCallback(() => queueMicrotask(() => setConvRev((r) => r + 1)), []);
  const conv = useMemo<ConvApi>(
    () => ({
      ensure: (base, meta) => {
        const top = viewsRef.current.top;
        const cur = convRef.current.find((c) => c.base === base && c.status === 'open' && c.turn === top.turn);
        if (cur) return cur.id;
        const n = convRef.current.filter((c) => c.base === base && c.turn === top.turn).length;
        const c: Conversation = { id: `${base}@${top.turn}#${n + 1}`, base, turn: top.turn, date: top.date, status: 'open', data: {}, at: Date.now(), ...meta };
        convRef.current = [...convRef.current, c];
        bumpConv();
        return c.id;
      },
      get: (id) => convRef.current.find((c) => c.id === id),
      patch: (id, f) => {
        convRef.current = convRef.current.map((c) => (c.id === id ? { ...f(c), at: Date.now() } : c));
        bumpConv();
      },
      mount: (id, on) => {
        if (on) convMounted.current.add(id);
        else convMounted.current.delete(id);
      },
      mounted: (id) => convMounted.current.has(id),
      all: () => convRef.current,
    }),
    [bumpConv],
  );
  const endSeenRef = useRef(!!props.ui?.endSeen);
  // spec 0.15.0 cro-2: the Crônica's sessions, in the save (outside the engine state)
  const storyRef = useRef<StorySession[]>((props.ui?.story ?? []).filter(keepSession));
  const [storyRev, setStoryRev] = useState(0);
  const story = useMemo<StoryApi>(
    () => ({
      all: () => storyRef.current,
      get: (id) => storyRef.current.find((x) => x.id === id),
      put: (sess) => {
        storyRef.current = trimStory([...storyRef.current.filter((x) => x.id !== sess.id), sess]);
        setStoryRev((r) => r + 1);
      },
      remove: (id) => {
        storyRef.current = storyRef.current.filter((x) => x.id !== id);
        setStoryRev((r) => r + 1);
      },
    }),
    [],
  );
  // spec 0.19.0 ses-1: AI jobs still awaited, kept in the save so a reload resumes them
  const jobsRef = useRef<JobRef[]>(props.ui?.jobs ?? []);
  const [jobsRev, setJobsRev] = useState(0);
  const uiFile = useCallback((): UiFile => ({ version: 1, conversations: convRef.current, endSeen: endSeenRef.current || undefined, ...(storyRef.current.length ? { story: storyRef.current } : {}), ...(jobsRef.current.length ? { jobs: jobsRef.current } : {}) }), []);
  const failsRef = useRef(0);
  const [llmDown, setLlmDown] = useState(false);
  const toastRef = useRef<((text: string, tone?: Toast['tone'], action?: ToastAction) => void) | null>(null);
  const reconnectRef = useRef<(() => Promise<boolean>) | null>(null);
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
  /** fetch to an /api/llm route, timed and logged; throws on failure (logged as error or aborted).
   * spec 0.10.0 llm-3: with `tools`, the engine's tools go with the request; when the model asks for some, the
   * engine (in its worker) answers them and the call goes again, up to the server's limit of rounds. */
  const aiFetch = useCallback(
    async <T,>(o: { fn: string; url: string; body: unknown; signal?: AbortSignal; prompt?: string; target?: string; topic?: string; started?: number; tools?: boolean | string[]; toolArgs?: (name: string, input: Record<string, unknown>) => Record<string, unknown>; onTool?: (name: string, content: string) => void }): Promise<{ data: T; id: string; trace: string }> => {
      const t0 = o.started ?? Date.now();
      const base = { fn: o.fn, at: new Date(t0).toISOString(), prompt: o.prompt, target: o.target, topic: o.topic };
      let meta: Partial<AiLogEntry> = {};
      let failed: string | undefined;
      const calls: string[] = [];
      let callIdRef: string | undefined;
      try {
        let body = o.body as Record<string, unknown>;
        // the claude -p backend cannot call back into the client: it keeps the old snapshot tools
        if (o.tools && llmRef.current.mode !== 'claude-cli') body = { ...body, clientTools: { defs: await engine.llmToolDefs(Array.isArray(o.tools) ? o.tools : undefined) } };
        // spec 0.10.1 ia-2: one id per call and round; a call cut off by the phone switching apps is repeated with
        // the same id when the page is back, and the server hands over the answer it kept
        const callId = requestId();
        callIdRef = callId;
        for (let round = 0; ; round++) {
          const { res: r, text } = await postResumable(o.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mp-game': gameKey.current }, body: JSON.stringify(body), signal: o.signal }, `${callId}-${round}`, browserEnv(), () =>
            toastRef.current?.('Retomando a resposta da IA…', 'neutral'),
          );
          meta = sumUsage(meta, usageFromHeaders(r));
          const parsed = (() => {
            try {
              return JSON.parse(text) as unknown;
            } catch {
              return undefined;
            }
          })();
          if (!r.ok) {
            failed = (parsed as { message?: string } | undefined)?.message ?? `servidor respondeu ${r.status}`;
            throw new Error(failed);
          }
          if (parsed === undefined) throw new Error('resposta ilegível do servidor');
          const data = parsed as T & { pending?: { calls: { id: string; name: string; input: Record<string, unknown> }[]; transcript: unknown[] } };
          if (data.pending && body.clientTools && round < 6) {
            const results: { id: string; content: string }[] = [];
            const s0 = Date.now();
            const steps: unknown[] = [];
            for (const c of data.pending.calls) {
              calls.push(c.name);
              // spec 0.10.0 gue-7: the client fills in what the model must not hold (the peace draft) and hears the answer
              const c0 = Date.now();
              const content = await engine.llmTool(c.name, o.toolArgs ? o.toolArgs(c.name, c.input ?? {}) : (c.input ?? {}));
              steps.push({ kind: 'tool_result', t: c0 - s0, ms: Date.now() - c0, name: c.name, chars: content.length, text: content.slice(0, 4000) });
              o.onTool?.(c.name, content);
              results.push({ id: c.id, content });
            }
            // aud-1: the engine's answers, timed here, join the call's process on the server
            void fetch(`/api/llm/trace/${encodeURIComponent(callId)}/steps`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mp-game': gameKey.current }, body: JSON.stringify({ at: s0, steps }) }).catch(() => undefined);
            body = { ...body, clientTools: { ...(body.clientTools as object), transcript: data.pending.transcript, results } };
            continue;
          }
          failsRef.current = 0;
          setLlmDown(false);
          return { data, trace: callId, id: logAi({ ...base, ms: Date.now() - t0, ...meta, ...(calls.length ? { hops: round, toolCalls: calls } : {}), outcome: 'ok', trace: callId }) };
        }
      } catch (e) {
        const aborted = (e as { name?: string }).name === 'AbortError';
        // ui-9: two failures in a row say so (the scripted events take over until the AI comes back); spec 0.10.1
        // ia-3: a call lost because the page went away is not the AI failing
        const away = !!(e as { pageAway?: boolean }).pageAway;
        if (!aborted && !away && ++failsRef.current === 2) {
          setLlmDown(true);
          toastRef.current?.('A IA caiu: duas chamadas seguidas falharam. Os eventos de reserva assumem até ela voltar.', 'bad', { label: 'Reconectar', run: () => void reconnectRef.current?.() });
        }
        const id = logAi({ ...base, ms: Date.now() - t0, ...meta, outcome: aborted ? 'aborted' : 'error', error: aborted ? undefined : (failed ?? (e as Error).message), trace: callIdRef });
        if (e && typeof e === 'object') (e as { aiLogId?: string }).aiLogId = id;
        throw e;
      }
    },
    [logAi, engine],
  );
  const aiLogFile = useCallback(() => ({ version: 1 as const, entries: aiLogRef.current }), []);

  // ------------------------------------------------------------------ spec 0.19.0 ses-1/ses-2: AI jobs
  const aiJob = useCallback<AiJobFn>(
    async (o) => {
      let body: Record<string, unknown> = o.body;
      const tools = !!o.tools && llmRef.current.mode !== 'claude-cli';
      if (tools) body = { ...body, clientTools: { defs: await engine.llmToolDefs(o.tools) } };
      // the engine tools run on the server, on the state as it is now
      const state = tools ? (await engine.save()).state : undefined;
      const r = await fetch('/api/llm/jobs', { method: 'POST', headers: { 'content-type': 'application/json', 'x-mp-game': gameKey.current }, body: JSON.stringify({ route: o.url, body, kind: o.kind, ref: o.ref, label: o.label, ...(state ? { state } : {}) }) });
      const j = (await r.json().catch(() => ({}))) as { id?: string; message?: string };
      if (!r.ok || !j.id) throw new Error(j.message ?? `servidor respondeu ${r.status}`);
      const logId = logAi({ fn: o.fn, prompt: o.prompt, topic: o.topic, outcome: 'ok', pending: true, trace: j.id });
      jobsRef.current = [...jobsRef.current, { id: j.id, kind: o.kind, ref: o.ref, label: o.label, logId, at: Date.now() }];
      setJobsRev((x) => x + 1);
      return { jobId: j.id, logId };
    },
    [engine, logAi],
  );
  const [storyOpen, setStoryOpen] = useState<string | null>(null);
  const storyOpenRef = useRef<string | null>(null);
  storyOpenRef.current = panel?.kind === 'editor' ? storyOpen : null;
  const [readyNotices, setReady] = useState<{ id: string; title: string; text: string; open: () => void }[]>([]);
  const dismissReady = useCallback((id: string) => setReady((r) => r.filter((x) => x.id !== id)), []);
  const storyDeps = useMemo<StoryDeps>(
    () => ({ engine, get: (id) => story.get(id), put: (s) => story.put(s), top: () => viewsRef.current.top, llmMode: () => llmRef.current.mode ?? '', aiJob, patchAi: (id, extra) => patchAi(id, extra as Partial<AiLogEntry>) }),
    [engine, story, aiJob, patchAi],
  );
  // the poller: while a job is awaited and the page is visible, every 3 s; and at once when the page comes back
  const hasJobs = jobsRef.current.length > 0;
  void jobsRev;
  useEffect(() => {
    if (!jobsRef.current.length) return;
    let stop = false;
    let busy = false;
    const tick = async () => {
      if (busy || stop || document.visibilityState !== 'visible' || !jobsRef.current.length) return;
      busy = true;
      try {
        const ids = jobsRef.current.map((j) => j.id);
        const r = await fetch(`/api/llm/jobs?ids=${ids.map(encodeURIComponent).join(',')}`, { headers: { 'x-mp-game': gameKey.current } });
        if (!r.ok) return;
        const list = (await r.json()) as { id: string; status: string; error?: string; ms: number }[];
        for (const ref of [...jobsRef.current]) {
          const info = list.find((x) => x.id === ref.id);
          // a job the server lost (another server, a wiped database) fails like a server error
          const status = info?.status ?? 'failed';
          if (status === 'pending' || status === 'running') continue;
          let data: unknown;
          let error = info?.error ?? (info ? undefined : 'o servidor perdeu a tarefa');
          if (status === 'delivered' || status === 'seen') {
            const jr = await fetch(`/api/llm/jobs/${encodeURIComponent(ref.id)}`);
            data = jr.ok ? ((await jr.json()) as { result?: unknown }).result : undefined;
            if (data === undefined) error = 'resposta perdida';
          }
          jobsRef.current = jobsRef.current.filter((x) => x.id !== ref.id);
          if (ref.logId) patchAi(ref.logId, { pending: false, ms: info?.ms, ...(error ? { outcome: 'error' as const, error } : {}) });
          if (ref.kind === 'story') {
            const done = await deliverStory(storyDeps, { id: ref.id, ref: ref.ref, logId: ref.logId }, data, error);
            // ses-2: a notice outside the alerts, unless the player is reading that session
            if (done && storyOpenRef.current !== done.session)
              setReady((n) => [
                ...n.filter((x) => x.id !== done.session),
                {
                  id: done.session,
                  title: done.title,
                  text: error ? 'O cronista não conseguiu responder' : 'O cronista respondeu',
                  open: () => {
                    setStoryOpen(done.session);
                    setPanelT({ kind: 'editor' });
                    setReady((x) => x.filter((y) => y.id !== done.session));
                  },
                },
              ]);
          }
          void fetch(`/api/llm/jobs/${encodeURIComponent(ref.id)}/seen`, { method: 'POST' }).catch(() => undefined);
        }
      } catch {
        /* the next tick tries again */
      } finally {
        busy = false;
        setJobsRev((x) => x + 1);
      }
    };
    void tick();
    const iv = setInterval(() => void tick(), 3000);
    const vis = () => document.visibilityState === 'visible' && void tick();
    document.addEventListener('visibilitychange', vis);
    return () => {
      stop = true;
      clearInterval(iv);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [hasJobs, storyDeps, patchAi, setPanelT]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'neutral', action?: ToastAction) => {
    if (!text) return;
    const id = toastId.current++;
    setToasts((t) => [...t.filter((x) => x.text !== text).slice(-3), { id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), action ? 9000 : tone === 'bad' ? 6000 : 4000);
  }, []);
  toastRef.current = toast;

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
      // proposals too: a new one stops "Avançar 12 meses" (ui-5)
      const [top, events, incoming] = await Promise.all([engine.topBar(), engine.events(), engine.incoming()]);
      const v = { ...prev, top, events, incoming };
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
      // spec 0.7.0 cmp-3: the price of breaking a commitment is shown first; the action waits for the confirmation
      if (!res.ok && res.breaks?.length && !(a as { confirmBreak?: boolean }).confirmBreak) {
        setPendingBreak({ action: a, breaks: res.breaks });
        return res;
      }
      if (!opts?.quiet) toast(res.text, res.ok ? 'good' : 'bad');
      return res;
    },
    [engine, refresh, toast],
  );
  const resolveBreak = useCallback(
    (go: boolean) => {
      const p = pendingBreak;
      setPendingBreak(null);
      if (go && p) void act({ ...p.action, confirmBreak: true } as unknown as PlayerAction);
    },
    [pendingBreak, act],
  );

  // ------------------------------------------------------------- LLM server (optional)
  // ui-9: checked at the start, again every minute while offline (every 3 while online), and by "Reconectar"
  const checkHealth = useCallback(
    async (manual = false): Promise<boolean> => {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), manual ? 6000 : 2500);
      const was = llmRef.current;
      try {
        const r = await fetch('/api/health', { signal: ctl.signal });
        const j = (r.ok ? await r.json() : null) as { llm?: boolean; mode?: string; prices?: LlmStatus['prices'] } | null;
        if (!j?.llm) throw new Error('llm off');
        setLlm((l) => ({ ...l, checked: true, online: true, mode: j.mode, prices: j.prices }));
        failsRef.current = 0;
        setLlmDown(false);
        if (!llmFlagged.current || !was.online) {
          // the engine only emits Director/chronicle LLM requests once this flag is set
          if (!llmFlagged.current) {
            llmFlagged.current = true;
            // games saved by older versions while offline had every model set to 'off': bring the defaults back
            const st = await engine.settings();
            if (Object.values(st.models).every((m) => m === 'off')) await engine.act({ type: 'settings.set', settings: { models: DEFAULT_MODELS } as never });
          }
          await engine.act({ type: 'llm.available', on: true });
          await refresh();
        }
        return true;
      } catch {
        setLlm((l) => ({ ...l, checked: true, online: false }));
        // offline: the engine stops emitting LLM requests; the player's model choices are kept for next time
        if (!was.checked || was.online) {
          await engine.act({ type: 'llm.available', on: false });
          await refresh();
        }
        return false;
      } finally {
        clearTimeout(timer);
      }
    },
    [engine, refresh],
  );
  useEffect(() => {
    void checkHealth();
  }, [checkHealth]);
  useEffect(() => {
    const t = setInterval(() => {
      if (!busyRef.current) void checkHealth();
    }, llm.online ? 180_000 : 60_000);
    return () => clearInterval(t);
  }, [checkHealth, llm.online]);
  const reconnect = useCallback(async () => {
    const ok = await checkHealth(true);
    toast(ok ? 'IA conectada: audiências, Sessão de governo e Diretor de volta.' : 'O servidor de IA ainda não responde.', ok ? 'good' : 'bad');
    return ok;
  }, [checkHealth, toast]);
  reconnectRef.current = reconnect;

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
      const prompt = req.fn === 'director.propose' ? `gatilho: ${payload.trigger ?? 'agenda'}` : req.fn === 'chronicle.chapter' ? `capítulo de ${payload.year}` : req.fn === 'press.edition' ? `jornais de ${payload.year}` : req.fn === 'lives.chapter' ? `vidas de ${payload.year}` : req.fn === 'scene.text' ? 'cena' : undefined;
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
        } else if (req.fn === 'director.blocs') {
          // spec 0.6.0 blk-12: the AI blocs' agenda, validated and applied by the engine
          const res = (j.result ?? j) as { agendas?: { why?: string }[] };
          reply = (res.agendas ?? []).map((a) => `· ${a.why ?? ''}`).join('\n');
          result = (await engine.act({ type: 'director.blocs', requestId: req.id, response: res })).text;
        } else if (req.fn === 'cabinet.minutes') {
          // spec 0.8.0 gab-8: the council's decisions, validated at the meeting (an empty answer is normal)
          const res = (j.result ?? j) as { strategy?: string; decisions?: { option: string; priority: number; text?: string }[]; disputes?: string[] };
          reply = [res.strategy ?? '', ...(res.decisions ?? []).map((d) => `· ${d.option}`)].join('\n');
          result = (await engine.act({ type: 'cabinet.minutes', requestId: req.id, answer: { strategy: res.strategy ?? '', decisions: res.decisions ?? [], disputes: res.disputes } })).text;
        } else if (req.fn === 'chronicle.chapter') {
          const year = Number(payload.year ?? 0);
          const prose = String(j.prose ?? (j.result as { prose?: string })?.prose ?? '');
          reply = j.title ? String(j.title) : prose.slice(0, 200);
          if (year && prose) result = (await engine.act({ type: 'chronicle.prose', year, prose, memory: Array.isArray(j.memory) ? j.memory : undefined })).text;
        } else if (req.fn === 'press.edition') {
          // spec 0.16.0 jor-5: the yearly papers (the server already mapped the ids onto the engine's)
          const year = Number(payload.year ?? 0);
          const papers = ((j as unknown as { papers?: { id: string; head: string; deck: string; sections: never[]; voices: never[]; ads: never[] }[] }).papers ?? []);
          reply = papers.map((p) => `· ${p.head}`).join('\n');
          if (year && papers.length) result = (await engine.act({ type: 'press.text', year, text: { papers: Object.fromEntries(papers.map((p) => [p.id, { head: p.head, deck: p.deck, sections: p.sections, voices: p.voices, ads: p.ads }])) } })).text;
        } else if (req.fn === 'lives.chapter') {
          const year = Number(payload.year ?? 0);
          const lives = ((j as unknown as { lives?: { id: string; text: string; letter?: string }[] }).lives ?? []);
          reply = lives.map((l) => `· ${l.text.slice(0, 80)}`).join('\n');
          if (year && lives.length) result = (await engine.act({ type: 'lives.text', year, entries: lives.map((l) => ({ life: l.id, text: l.text, letter: l.letter })) })).text;
        } else if (req.fn === 'scene.text') {
          const sc = j as unknown as { title?: string; text?: string };
          reply = sc.title ?? '';
          if (sc.text) result = (await engine.act({ type: 'scene.text', id: req.id, title: sc.title ?? '', text: sc.text })).text;
        }
        reqLogId.current.set(req.id, id);
        patchAi(id, { reply, result, blockedMs: blockedMs.current.get(req.id) });
      } catch (e) {
        const id = (e as { aiLogId?: string }).aiLogId;
        const skipped = skippedIds.current.has(req.id);
        if (id) reqLogId.current.set(req.id, id);
        if (req.fn === 'director.propose' || req.fn === 'director.blocs') {
          // spec 0.12.0 ia-5: the reserve event says why
          const msg = String((e as Error)?.message ?? '');
          const reason = skipped ? 'skipped' : /tempo esgotado|timeout|n[aã]o respondeu/i.test(msg) ? 'timeout' : 'error';
          const r = await engine.act({ type: 'llm.timeout', requestId: req.id, reason });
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
          void engine.act({ type: 'llm.timeout', requestId: req.id, reason: 'offline' });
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
  /** Before a tick: wait for Director requests that this tick would otherwise expire, and for the cabinet's minutes
   * (asked the month before the council: the council is held in this tick, and minutes landing later are discarded). */
  const awaitDue = useCallback(async (turn: number) => {
    const due = [...inflight.current.values()].filter((x) => (x.req.fn === 'director.propose' && turn - x.req.turn >= 2) || (x.req.fn === 'cabinet.minutes' && turn - x.req.turn >= 1));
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
  /** "Seguir sem esperar": drop the Director requests in flight (the engine falls back to scripted events) and the
   * cabinet's minutes (the council uses the engine's own). */
  const skipLlmWait = useCallback(() => {
    for (const x of inflight.current.values())
      if (x.req.fn === 'director.propose' || x.req.fn === 'cabinet.minutes') {
        skippedIds.current.add(x.req.id);
        x.ctl.abort();
      }
  }, []);
  useEffect(() => () => inflight.current.forEach((x) => x.ctl.abort()), []);

  // ------------------------------------------------------------- save
  // Saves live in the server's SQLite database (apps/server/src/saves.ts). The browser's storage is only a
  // fallback for when the server cannot be reached; the JSON file is an export.
  // ui-10: "Salvo há X min", a notice when the autosave fails everywhere, the browser copy cleared once the server saved
  const [saveStatus, setSaveStatus] = useState<SaveStatus>({});
  const campaignRef = useRef<string | null>(null);
  const saveFile = useCallback(async () => ({ ...(await engine.save()), aiLog: aiLogFile(), ui: uiFile() }), [engine, aiLogFile, uiFile]);
  const postSave = useCallback(
    async (kind: 'auto' | 'manual', label?: string) => {
      const file = await saveFile();
      const r = await fetch('/api/saves', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ file, kind, label }) });
      if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? `servidor respondeu ${r.status}`);
      const info = (await r.json()) as { id: number; stateName: string; date: string; campaign?: string };
      if (info.campaign) campaignRef.current = info.campaign;
      // the browser copy is only a fallback for when the server cannot be reached: an older one must not win later
      storageDel('mp.autosave');
      setSaveStatus({ at: Date.now(), date: viewsRef.current.top.date, where: 'server' });
      return { file, info };
    },
    [saveFile],
  );
  const autosaveRef = useRef<(() => Promise<boolean>) | null>(null);
  const autosave = useCallback(async (): Promise<boolean> => {
    let why = '';
    try {
      await postSave('auto');
      return true;
    } catch (e) {
      why = (e as Error).message;
    }
    try {
      if (storageTry('mp.autosave', JSON.stringify(await saveFile()))) {
        setSaveStatus({ at: Date.now(), date: viewsRef.current.top.date, where: 'browser' });
        toast('O servidor de saves não respondeu: uma cópia da partida ficou no navegador.', 'neutral');
        return true;
      }
    } catch {
      /* the browser refused too */
    }
    const failed = `O servidor não respondeu${why ? ` (${why})` : ''} e o navegador está sem espaço.`;
    setSaveStatus((x) => ({ ...x, failed }));
    toast(`Não foi possível salvar. ${failed} Sua partida segue aberta.`, 'bad', { label: 'Tentar de novo', run: () => void autosaveRef.current?.() });
    return false;
  }, [postSave, saveFile, toast]);
  autosaveRef.current = autosave;
  const campaignSaves = useCallback(async () => {
    campaignRef.current ??= await engine.campaign();
    const r = await fetch('/api/saves');
    if (!r.ok) throw new Error(`servidor respondeu ${r.status}`);
    const all = (await r.json()) as { id: number; kind: 'auto' | 'manual'; date: string; updatedAt: string; campaign: string }[];
    return all.filter((x) => x.campaign === campaignRef.current);
  }, [engine]);
  const reload = useCallback((id: number) => props.onLoadSave?.(id), [props.onLoadSave]);

  const exportFile = useCallback(async () => {
    const s = await saveFile();
    const blob = new Blob([JSON.stringify(s)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mapa-1840-${slug(views.top.name)}-${views.top.dateShort.year}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, [views.top, saveFile]);

  const save = useCallback(async () => {
    try {
      const { info } = await postSave('manual');
      toast(`Partida salva: ${info.stateName}, ${info.date}.`, 'good');
    } catch (e) {
      toast(`Não foi possível salvar no servidor (${(e as Error).message}). Baixando o arquivo da partida.`, 'bad');
      await exportFile();
    }
  }, [postSave, exportFile, toast]);

  const exitToMenu = useCallback(
    async (to: 'home' | 'load' = 'home') => {
      await autosave();
      props.onExit(to);
    },
    [autosave, props.onExit],
  );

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
      // 0.19.0 ini-4: leaving the app saves whatever changed (an order, a reply of the Crônica), not only a new month;
      // the phone may close the page while it is in the background
      if (document.visibilityState === 'hidden' && (turnRef.current !== lastAuto.current.turn || Date.now() - lastAuto.current.at > 5000)) maybeAutosave(turnRef.current, true);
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

  const [confirmAdvance, setConfirmAdvance] = useState<AdvanceMode | null>(null);
  const [endOpen, setEndOpenRaw] = useState(false);
  const setEndOpen = useCallback((b: boolean) => {
    // "Continuar jogando": the 1914 screen does not stop the game again
    if (!b) endSeenRef.current = true;
    setEndOpenRaw(b);
  }, []);
  const ambitionAsked = useRef(false);
  /** the month turned: open conversations end and go to the Diary (ui-audiencias) */
  const rollConversations = useCallback(
    (v: Views) => {
      const { list, ended } = rollMonth(convRef.current, v.top.turn);
      if (list.length === convRef.current.length && !ended.length) return;
      convRef.current = list;
      bumpConv();
      const said = ended.filter((c) => c.kind !== 'advisor');
      if (!said.length) return;
      const month = v.top.date.split(' ')[0];
      const head = month.charAt(0).toUpperCase() + month.slice(1);
      toast(`${head}: ${said.length > 1 ? `${said.length} audiências terminaram sem acordo` : `a audiência com ${said[0].who} terminou sem acordo`}.`, 'neutral', {
        label: 'Ler',
        run: () => {
          setDiaryTab('audiences');
          setOverlay('diary');
        },
      });
    },
    [bumpConv, toast],
  );
  useEffect(() => rollConversations(views), []); // a save from an earlier month

  const advance = useCallback(
    async (m: AdvanceMode, opts?: { confirmed?: boolean }) => {
      if (busyRef.current) return;
      // a decision that arrived in the background and was never opened comes first
      const pending = views.events.find((e) => unseenEvents.current.has(e.uid));
      if (pending) {
        unseenEvents.current.clear();
        setEventOpen(pending.uid);
        return;
      }
      // ui-11: without an ambition the first turn opens the choice (once; advancing again goes on without one)
      if (views.top.turn === 0 && !ambitionAsked.current && !views.top.gameOver && !views.ambitions.some((a) => a.status === 'active')) {
        ambitionAsked.current = true;
        setSheet('ambition');
        toast('Declare uma ambição antes do primeiro mês, ou avance de novo sem ela.');
        return;
      }
      // "!": an event the player has not put off is decided (or put off) first (ui-barra)
      const block = views.events.find((e) => !postponed.current.has(e.uid));
      if (block) {
        setEventOpen(block.uid);
        return;
      }
      // open audiences end with the month: ask first (ui-audiencias)
      if (!opts?.confirmed && openConversations(convRef.current).some((c) => c.kind !== 'advisor')) {
        setConfirmAdvance(m);
        return;
      }
      busyRef.current = true;
      stopRef.current = false;
      setEventOpen(null);
      setAdvancing(true);
      setTicker([]);
      const max = m === 'turn' ? 1 : m === 'year' ? 12 : 120;
      let last = views;
      // ui-4: what was pending when the advance started (events put off) does not stop it again
      const start = startOf(views.events, views.incoming, views.top.playerWars ?? []);
      const startTurn = views.top.turn;
      let reason: ReturnType<typeof stopReason> = null;
      try {
        for (let i = 0; i < max; i++) {
          await awaitDue(last.top.turn);
          if (stopRef.current) break;
          const r = await engine.advance(1, m === 'until');
          if (r.ticker.length) setTicker((t) => [...t, ...r.ticker].slice(-200));
          // the map and the panels cost the most to rebuild (the map view is ~0.5 MB): between months of a long
          // advance only the top bar, the events and the proposals are fetched; everything is refreshed every 3
          // months and at the end
          const light = max > 1 && i % 3 !== 2 && !r.interrupts.length;
          last = light ? await refreshLight(last) : await refresh();
          if (r.llmRequests.length) handleLlm(r.llmRequests);
          if (stopRef.current) break;
          reason = stopReason(
            m,
            start,
            {
              interrupts: r.interrupts,
              events: last.events.map((e) => ({ uid: e.uid, expiresIn: e.expiresIn, choices: e.choices.length })),
              incoming: last.incoming.map((x) => x.id),
              wars: last.top.playerWars ?? [],
              date: last.top.dateShort,
              gameOver: last.top.gameOver,
              observer: !!last.top.observer,
            },
            endSeenRef.current,
          );
          if (reason) break;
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
        // ui-4: an event put off comes back a month before its deadline; events gone leave the list
        for (const e of last.events) if (postponed.current.has(e.uid) && e.expiresIn <= 1 && (start.events.get(e.uid) ?? 0) > 1) postponed.current.delete(e.uid);
        for (const uid of [...postponed.current]) if (!last.events.some((e) => e.uid === uid)) postponed.current.delete(uid);
        if (last.top.turn !== startTurn) rollConversations(last);
        // ui-7: December 1914 opens the final screen (once)
        if (reason === 'end' || (!endSeenRef.current && reachedEnd(last.top.dateShort))) setEndOpenRaw(true);
        else openNextEvent(last);
      }
    },
    [engine, refresh, refreshLight, maybeAutosave, handleLlm, awaitDue, views, toast, updateUsage, openNextEvent, rollConversations, setSheet],
  );
  /** "Encerrar o mês": open audiences end without a deal (the engine records each), then the advance goes on */
  const resolveAdvance = useCallback(
    async (go: boolean) => {
      const m = confirmAdvance;
      setConfirmAdvance(null);
      if (!go || !m) return;
      for (const c of openConversations(convRef.current)) {
        if (c.kind === 'advisor') continue;
        const end = c.data.endAction as PlayerAction | undefined;
        if (c.kind === 'diplomatic' && end) await engine.act(end).catch(() => undefined);
        conv.patch(c.id, (x) => ({ ...x, status: 'ended', awaiting: false, outcome: 'terminou sem acordo' }));
      }
      await advance(m, { confirmed: true });
    },
    [confirmAdvance, engine, conv, advance],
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
      story,
      storyRev,
      aiRev,
      logAi,
      patchAi,
      aiFetch,
      aiJob,
      storyDeps,
      readyNotices,
      dismissReady,
      storyOpen,
      setStoryOpen,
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
      sheet,
      setSheet,
      back,
      goBack,
      mapFocus,
      centerOn,
      showOnMap,
      internal,
      openInternal,
      conv,
      convRev,
      confirmAdvance,
      resolveAdvance: (go: boolean) => void resolveAdvance(go),
      blockingEvent: views.events.find((e) => !postponed.current.has(e.uid))?.uid ?? null,
      isPostponed: (uid: string) => postponed.current.has(uid),
      dismissed,
      dismiss,
      saveStatus,
      campaignSaves,
      reload,
      reconnect,
      llmDown,
      endOpen,
      setEndOpen,
      diaryTab,
      openDiary: (tab?: string) => {
        setDiaryTab(tab ?? null);
        setOverlay('diary');
      },
      confirmExit,
      setConfirmExit,
      pendingBreak,
      resolveBreak,
    }),
    [engine, views, rev, props.playable, props.onExit, refresh, act, advance, stopAdvance, advancing, ticker, panel, overlay, mode, eventOpen, postponeEvent, audience, recent, setPanelT, openAudienceT, llm, thinking, waitingLlm, skipLlmWait, aiRev, logAi, patchAi, aiFetch, toasts, toast, editorSelection, peaceDrafts, setPeaceDraft, peaceMap, theme, setTheme, dark, save, exportFile, exitToMenu, sheet, setSheet, back, goBack, mapFocus, centerOn, showOnMap, internal, conv, convRev, story, storyRev, confirmAdvance, resolveAdvance, dismissed, dismiss, saveStatus, campaignSaves, reload, reconnect, llmDown, endOpen, setEndOpen, diaryTab, confirmExit, pendingBreak, resolveBreak, aiJob, storyDeps, readyNotices, dismissReady, storyOpen],
  );

  return <Ctx.Provider value={value}>{props.children}</Ctx.Provider>;
}
