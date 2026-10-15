// Spec 0.15.0 cro-1..cro-10: the Crônica. A list of sessions kept in the save; inside one, a conversation with the
// chronicler, who proposes (decree, nudge, order or program) what it has tested with the engine; each proposal is a
// card with the flags, the numbers before → after and the price the engine charges whoever gains — Aplicar, Ajustar
// (untick items; the price is recomputed and cannot be unticked), Recusar. Returning to a session opens with what
// changed since. Nothing changes until "Aplicar".
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EditorOp, MemoryNoteInput, OrderDraft } from '@mp/shared';
import { useGame } from '../game/GameContext';
import { KIND_PT, sessionText, storyFresh, type StoryMessage, type StoryProposal, type StorySession } from '../game/story';
import { ConfirmButton, Empty, Info, Modal, Tip } from './ui';
import { Chip, FlagStack, Sec } from './visual';
import { ModelPicker, SlowNotice, isAbort, useLlmRequest, useModel, useSetModel } from './ModelPicker';

type Test = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['testProposal']>>;
type OrderCheck = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['checkStoryOrder']>>;
type Recap = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['storyRecap']>>;
interface ReplyProposal {
  title: string;
  kind: 'decree' | 'nudge' | 'order' | 'program';
  ops?: EditorOp[];
  effects?: unknown[];
  order?: OrderDraft;
  narration: string;
  consequences?: unknown[];
  harsher?: unknown[];
}
interface Reply {
  reply: string;
  question: boolean;
  proposals: ReplyProposal[];
  title?: string;
  memory?: MemoryNoteInput[];
}

const TOOLS = ['estado', 'provincia', 'provincias', 'personagens', 'relacoes', 'guerras', 'regiao', 'regioes', 'rankings', 'potencias', 'economia', 'vocabulario', 'validar_condicao', 'validar_efeitos', 'testar_proposta', 'vontade_de_entrar'];
const uid = () => `st${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const bundleOf = (p: StoryProposal, keep?: { ops: number[]; effects: number[]; cons: number[] }) => ({
  mode: (p.kind === 'decree' ? 'decree' : 'nudge') as 'decree' | 'nudge',
  request: p.title,
  narration: p.narration,
  ops: keep ? p.ops.filter((_, i) => keep.ops.includes(i)) : p.ops,
  effects: [...(keep ? p.effects.filter((_, i) => keep.effects.includes(i)) : p.effects), ...p.harsher],
  consequences: keep ? p.consequences.filter((_, i) => keep.cons.includes(i)) : p.consequences,
});
const sign = (n: number) => (n > 0 ? `+${n}` : String(n).replace('-', '−'));
const fmt = (n: number) => String(n).replace('.', ',');

/** cro-10: the bar's badge — sessions where the chronicler said something the player has not read */
export function storyNews(sessions: StorySession[]): number {
  return sessions.filter(storyFresh).length;
}

export function StoryPanel() {
  const g = useGame();
  const [open, setOpen] = useState<string | null>(null);
  // a new session lives here until the player writes in it: an empty one is never saved
  const [draft, setDraft] = useState<StorySession | null>(null);
  void g.storyRev;
  if (!g.llm.online)
    return (
      <div className="story pad">
        <h2>Crônica</h2>
        <Empty>A Crônica precisa do servidor de IA, que não respondeu.</Empty>
      </div>
    );
  const sess = open ? (g.story.get(open) ?? (draft?.id === open ? draft : undefined)) : undefined;
  return sess ? (
    <StoryChat sess={sess} onBack={() => (setOpen(null), setDraft(null))} />
  ) : (
    <StoryList
      onOpen={setOpen}
      onCreate={(d) => {
        setDraft(d);
        setOpen(d.id);
      }}
    />
  );
}

// ------------------------------------------------------------------ the list (cro-2)
function StoryList({ onOpen, onCreate }: { onOpen: (id: string) => void; onCreate: (s: StorySession) => void }) {
  const g = useGame();
  const t = g.views.top;
  const all = [...g.story.all()].sort((a, b) => b.updated.turn - a.updated.turn);
  const live = all.filter((s) => !s.archived);
  const old = all.filter((s) => s.archived);
  const create = () => {
    onCreate({ id: uid(), title: 'Nova sessão', created: { turn: t.turn, date: t.date }, updated: { turn: t.turn, date: t.date }, states: [t.player], messages: [], proposals: [], seen: t.turn, read: 0 });
  };
  const row = (s: StorySession) => {
    const applied = s.proposals.filter((p) => p.status === 'applied').length;
    const fresh = storyFresh(s);
    return (
      <button key={s.id} className="story-row" onClick={() => onOpen(s.id)}>
        <FlagStack ids={s.states.slice(0, 3)} size={16} />
        <span className="story-row-main">
          <b>{s.title}</b>
          <span className="small quiet">
            {s.created.date === s.updated.date ? s.created.date : `${s.created.date} – ${s.updated.date}`}
            {s.proposals.length ? ` · ${applied} de ${s.proposals.length} aplicadas` : ''}
            {s.archived ? ' · resumida' : ''}
          </span>
        </span>
        <span className="story-row-end">
          {fresh && <span className="k-badge warn">novo</span>}
          <span className="chev">›</span>
        </span>
      </button>
    );
  };
  return (
    <div className="story">
      <div className="story-top">
        <div>
          <h2>Crônica</h2>
          <span className="small quiet">
            {g.views.map.states[t.player]?.name ?? t.player} · {t.date}
          </span>
        </div>
      </div>
      <div className="story-scroll">
        <button className="btn primary big story-new" onClick={create}>
          + Nova sessão
        </button>
        {live.length > 0 && <Sec icon="news">Em andamento</Sec>}
        {live.map(row)}
        {old.length > 0 && <Sec icon="calendar">Arquivadas</Sec>}
        {old.map(row)}
        {!all.length && <Empty>Peça uma cena, um rumo ou um capricho — sobre o seu país ou qualquer outro. O cronista propõe; o motor cobra o preço; você aplica.</Empty>}
        <p className="small quiet center">Guardadas no save da campanha. As antigas ficam só com o resumo.</p>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the conversation
function StoryChat({ sess, onBack }: { sess: StorySession; onBack: () => void }) {
  const g = useGame();
  const t = g.views.top;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [chips, setChips] = useState<string[]>([]);
  const model = useModel('director');
  const setModel = useSetModel();
  const req = useLlmRequest();
  const scroller = useRef<HTMLDivElement>(null);
  const inflight = useRef(false);
  // a deleted session is not written back (a late reply, the leaving below)
  const deleted = useRef(false);
  const s = g.story.get(sess.id) ?? sess;
  const put = (f: (x: StorySession) => StorySession) => {
    if (!deleted.current) g.story.put(f(g.story.get(sess.id) ?? sess));
  };
  // while open, everything said is read
  const live = g.story.get(sess.id);
  useEffect(() => {
    if (live && live.read !== live.messages.length) put((x) => ({ ...x, read: x.messages.length }));
  }, [live?.messages.length]);

  useEffect(() => {
    let alive = true;
    if (!s.messages.length) g.engine.storySuggestions().then((x) => alive && setChips(x));
    return () => {
      alive = false;
      // leaving: the visit counts, and the numbers are kept for the next recap (a session never written in is not kept)
      if (deleted.current || !g.story.get(sess.id)) return;
      g.engine.storySnapshot(s.states).then((snap) => {
        if (deleted.current || !g.story.get(sess.id)) return;
        put((x) => ({ ...x, seen: g.views.top.turn, read: x.messages.length, snapshot: x.proposals.some((p) => p.status === 'applied') ? snap : x.snapshot }));
      });
    };
  }, [sess.id]);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [s.messages.length, busy]);

  const recapLine = (recap: Recap) => recap.changes.map((c) => `${c.name}: ${c.gone ? 'desapareceu' : c.rows.map((r) => `${r.label} ${r.before}→${r.after}`).join(', ')}`).join('; ');
  /** cro-7: "Desde a última conversa" only when the player writes again in a later month, with something applied */
  const recapNow = async (): Promise<Recap | null> => {
    const last = [...s.messages].reverse().find((m) => m.who !== 'note');
    if (!last || last.turn >= t.turn || !s.snapshot || !s.proposals.some((p) => p.status === 'applied')) return null;
    const progs = s.proposals.map((p) => p.program).filter((x): x is string => !!x);
    const r = await g.engine.storyRecap(s.snapshot as never, progs);
    return r.changes.length || r.relations.length || r.programs.length ? r : null;
  };

  /** asks the chronicler; tests every proposal; one more round with the refusals if any */
  const ask = async (q: string, useModelId: string, recapText = '') => {
    const signal = req.start();
    const history = s.messages.filter((m) => m.who !== 'note').slice(-8).map((m) => ({ who: m.who === 'player' ? 'player' : 'director', text: m.text }));
    // 0.17.5: in the subscription mode the map goes along for the server's lookups (the engine tools stay home)
    const world = g.llm.mode === 'claude-cli' ? await g.engine.worldFacts() : undefined;
    const ctx = await g.engine.interventionContext([...s.messages.filter((m) => m.who === 'player').map((m) => m.text), q].join(' '));
    const call = async (request: string) =>
      g.aiFetch<Reply>({ fn: 'director.intervene', url: '/api/llm/director/intervene', body: { briefing: ctx.briefing, menu: ctx.menu, request, history, session: sessionText(s, recapText), model: useModelId, ...(world ? { world } : {}) }, signal, prompt: request, topic: 'crônica', tools: TOOLS });
    let { data: rep, id: logId } = await call(q);
    let refusals = await refusedOf(rep);
    let trace = '';
    if (refusals.length) {
      trace = `Na primeira tentativa o motor recusou: ${refusals.join('; ')}. O cronista refez.`;
      ({ data: rep, id: logId } = await call(`${q}\n\n[O MOTOR RECUSOU] ${refusals.join('; ')}. Refaça só com o que o motor aceita.`));
      refusals = await refusedOf(rep);
    }
    g.patchAi(logId, { reply: rep.reply, result: `${rep.proposals.length} proposta(s)${rep.question ? '; pergunta de volta' : ''}` });
    rep.reply = await g.engine.humanizeIds(rep.reply);
    const props: StoryProposal[] = [];
    // a proposal is a deal: what the engine still refuses after the retry takes the whole proposal out, and says so
    const dropped: string[] = [];
    for (const p of rep.proposals) {
      const prop: StoryProposal = { id: uid(), title: p.title, kind: p.kind, ops: p.ops ?? [], effects: p.effects ?? [], order: p.order, narration: await g.engine.humanizeIds(p.narration), consequences: p.consequences ?? [], harsher: p.harsher ?? [], memory: rep.memory, turn: g.views.top.turn, status: 'pending' };
      // what the engine still refuses is left out of the card (said in the trace)
      if (p.kind === 'decree' || p.kind === 'nudge') {
        const test = await g.engine.testProposal(bundleOf(prop));
        const bad = test.items.filter((x) => x.invalid);
        if (bad.length) {
          dropped.push(`${p.title}: ${bad.map((x) => `${x.label} (${x.invalid})`).join('; ')}`);
          continue;
        }
        if (!prop.ops.length && !prop.effects.length) continue;
      } else if (p.order) {
        const chk = await g.engine.checkStoryOrder({ ...p.order, kind: p.kind === 'program' ? 'program' : 'action' });
        if (!chk.ok) {
          dropped.push(`${p.title}: ${chk.text}`);
          continue;
        }
      } else continue;
      props.push(prop);
    }
    const states = new Set(s.states);
    for (const p of props) if (p.kind === 'decree' || p.kind === 'nudge') for (const d of (await g.engine.testProposal(bundleOf(p))).diffs.slice(0, 3)) states.add(d.id);
    const msg: StoryMessage = { who: 'chronicler', text: rep.reply, turn: g.views.top.turn, date: g.views.top.date, proposals: props.map((p) => p.id), ...(trace ? { trace } : {}), ...(dropped.length ? { dropped } : {}) };
    put((x) => ({ ...x, title: x.title === 'Nova sessão' && rep.title ? rep.title : x.title, states: [...states].slice(0, 6), messages: [...x.messages, msg], proposals: [...x.proposals, ...props], updated: { turn: g.views.top.turn, date: g.views.top.date } }));
  };
  const refusedOf = async (rep: Reply): Promise<string[]> => {
    const out: string[] = [];
    for (const p of rep.proposals) {
      if (p.kind === 'decree' || p.kind === 'nudge') {
        const tt = await g.engine.testProposal({ mode: p.kind, request: p.title, narration: p.narration, ops: p.ops ?? [], effects: [...(p.effects ?? []), ...(p.harsher ?? [])], consequences: p.consequences ?? [] });
        for (const x of tt.items) if (x.invalid) out.push(`${p.title} › ${x.label}: ${x.invalid}`);
      } else if (p.order) {
        const chk = await g.engine.checkStoryOrder({ ...p.order, kind: p.kind === 'program' ? 'program' : 'action' });
        if (!chk.ok) out.push(`${p.title}: ${chk.text}`);
      }
    }
    return out;
  };
  const send = async (again?: { text: string; model: string }) => {
    const q = (again?.text ?? text).trim();
    if (!q || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setText('');
    setChips([]);
    try {
      const recap = again ? null : await recapNow();
      if (!again) {
        const note: StoryMessage[] = recap ? [{ who: 'note', text: `Desde a última conversa: ${recapLine(recap)}`, turn: t.turn, date: t.date, recap }] : [];
        put((x) => ({ ...x, messages: [...x.messages, ...note, { who: 'player', text: q, turn: t.turn, date: t.date }], title: x.title === 'Nova sessão' ? q.slice(0, 48) : x.title }));
      }
      await ask(q, again?.model ?? model, recap ? recapLine(recap) : '');
    } catch (e) {
      if (!isAbort(e)) g.toast(`O cronista não respondeu: ${(e as Error).message}`, 'bad');
    } finally {
      req.done();
      setBusy(false);
      inflight.current = false;
    }
  };
  const retryFaster = async (faster: string) => {
    const last = [...s.messages].reverse().find((m) => m.who === 'player');
    req.cancel();
    await setModel('director', faster);
    if (last) void send({ text: last.text, model: faster });
  };

  const applied = s.proposals.filter((p) => p.status === 'applied');
  return (
    <div className="story">
      <div className="story-top">
        <button className="iconbtn" onClick={onBack} aria-label="Voltar às sessões">
          ‹
        </button>
        <FlagStack ids={s.states.slice(0, 3)} size={18} />
        <div className="story-title">
          <b>{s.title}</b>
          <span className="small quiet">
            desde {s.created.date}
            {s.proposals.length ? ` · ${applied.length} de ${s.proposals.length} aplicadas` : ''}
          </span>
        </div>
        <ConfirmButton
          className="link small"
          label="Apagar"
          ariaLabel="Apagar a sessão"
          confirm="Apagar a sessão"
          onConfirm={() => {
            deleted.current = true;
            req.cancel();
            g.story.remove(s.id);
            onBack();
          }}
        />
      </div>
      <div className="story-scroll" ref={scroller}>
        {s.archived && <p className="small quiet">{s.summary}</p>}
        {s.messages.map((m, i) => (
          <MessageRow key={i} m={m} session={s} />
        ))}
        {busy && (
          <div className="story-ai quiet small">
            O cronista pesquisa e testa no motor…
            <SlowNotice elapsed={req.elapsed} model={model} onCancel={req.cancel} onFaster={retryFaster} />
          </div>
        )}
      </div>
      {chips.length > 0 && (
        <div className="story-chips">
          {chips.map((c) => (
            <button key={c} className="chip-btn" onClick={() => setText(c)}>
              {c}
            </button>
          ))}
        </div>
      )}
      <form
        className="story-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea value={text} disabled={busy || !!s.archived} onChange={(e) => setText(e.target.value)} placeholder="Peça uma cena ou um rumo…" aria-label="Mensagem ao cronista" rows={1} onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), void send())} />
        <button className="btn primary" disabled={busy || !text.trim()} aria-label="Enviar">
          Enviar
        </button>
      </form>
      <div className="story-foot small quiet">
        <ModelPicker fn="director" disabled={busy} />
      </div>
    </div>
  );
}

function Opener({ recap }: { recap: Recap }) {
  if (!recap.changes.length && !recap.relations.length && !recap.programs.length) return null;
  return (
    <div className="story-opener">
      <span className="eyebrow">
        Desde a última conversa · {recap.since}
        {recap.months > 0 ? ` (${recap.months} ${recap.months === 1 ? 'mês' : 'meses'})` : ''}
      </span>
      <ul className="plain">
        {recap.changes.map((c) => (
          <li key={c.id}>
            <FlagStack ids={[c.id]} size={13} /> {c.name}: {c.gone ? 'desapareceu do mapa' : c.rows.map((r) => `${r.label} ${fmt(r.before)} → ${fmt(r.after)}`).join(' · ')}
          </li>
        ))}
        {recap.relations.map((r) => (
          <li key={`${r.a}${r.b}`}>
            <FlagStack ids={[r.a, r.b]} size={13} /> Relação {r.aName}–{r.bName}: {sign(r.before)} → {sign(r.after)}
          </li>
        ))}
        {recap.programs.map((p) => (
          <li key={p.id}>
            ◷ Programa <b>{p.title}</b>: mês {p.done} de {p.months}
            {p.paused ? ' (pausado)' : ''}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MessageRow({ m, session }: { m: StoryMessage; session: StorySession }) {
  if (m.who === 'note') return m.recap ? <Opener recap={m.recap as Recap} /> : <p className="story-note small quiet">{m.text}</p>;
  if (m.who === 'player') return <p className="story-me">{m.text}</p>;
  return (
    <div className="story-ai">
      <span className="eyebrow gilt">Cronista · {m.date}</span>
      <p className="serif">{m.text}</p>
      {m.trace && (
        <Tip tip={m.trace}>
          <span className="small quiet">Testado no motor ⓘ</span>
        </Tip>
      )}
      {!!m.dropped?.length && (
        <div className="pl-risk">
          <span className="pl-risk-l">Recusada pelo motor</span>
          {m.dropped.length === 1 ? 'Uma proposta não passou e ficou de fora inteira' : `${m.dropped.length} propostas não passaram e ficaram de fora inteiras`}: nada dela é aplicado.{' '}
          <Info label="Por que o motor recusou" tip={m.dropped.join(' · ')} />
        </div>
      )}
      {(m.proposals ?? []).map((id) => {
        const p = session.proposals.find((x) => x.id === id);
        return p ? <ProposalCard key={id} p={p} session={session} /> : null;
      })}
    </div>
  );
}

// ------------------------------------------------------------------ the card (cro-6)
function ProposalCard({ p, session }: { p: StoryProposal; session: StorySession }) {
  const g = useGame();
  const [test, setTest] = useState<Test | null>(null);
  const [order, setOrder] = useState<OrderCheck | null>(null);
  const [adjust, setAdjust] = useState(false);
  const [working, setWorking] = useState(false);
  const expired = p.status === 'pending' && p.turn !== g.views.top.turn;
  const isOrder = p.kind === 'order' || p.kind === 'program';
  useEffect(() => {
    let alive = true;
    if (p.status !== 'pending' || expired) return;
    if (isOrder && p.order) g.engine.checkStoryOrder({ ...p.order, kind: p.kind === 'program' ? 'program' : 'action' }).then((x) => alive && setOrder(x));
    else g.engine.testProposal(bundleOf(p)).then((x) => alive && setTest(x));
    return () => {
      alive = false;
    };
  }, [p.id, p.status, expired, g.rev]);
  const flags = useMemo(() => [...new Set([...(test?.diffs ?? []).map((d) => d.id), ...(test?.price ?? []).flatMap((x) => x.flags)])].slice(0, 3), [test]);
  const put = (f: (x: StoryProposal) => StoryProposal, note?: string) => {
    const cur = g.story.get(session.id) ?? session;
    g.story.put({ ...cur, proposals: cur.proposals.map((x) => (x.id === p.id ? f(x) : x)), messages: note ? [...cur.messages, { who: 'note', text: note, turn: g.views.top.turn, date: g.views.top.date }] : cur.messages, updated: { turn: g.views.top.turn, date: g.views.top.date } });
  };
  const apply = async (keep?: { ops: number[]; effects: number[]; cons: number[] }) => {
    setWorking(true);
    try {
      const before = new Set((await g.engine.programsView()).programs.map((x) => x.id));
      let ok = false;
      let text = '';
      if (isOrder && p.order) {
        const r = await g.act({ type: 'order.issue', order: { ...p.order, kind: p.kind === 'program' ? 'program' : 'action' } });
        ok = r.ok;
        text = r.text;
      } else {
        const b = bundleOf(p, keep);
        const r = await g.engine.intervene({ type: 'intervention.apply', requestId: `cro-${p.id}`, ...b, memory: p.memory, priced: true });
        await g.refresh();
        ok = r.ok;
        text = r.text;
      }
      g.toast(text, ok ? 'good' : 'bad');
      if (!ok) return;
      const prog = (await g.engine.programsView()).programs.find((x) => !before.has(x.id))?.id;
      const of = p.ops.length + p.effects.length + p.consequences.length;
      const items = keep ? keep.ops.length + keep.effects.length + keep.cons.length : of;
      const snap = await g.engine.storySnapshot(session.states);
      const cur = g.story.get(session.id) ?? session;
      g.story.put({ ...cur, snapshot: snap, proposals: cur.proposals.map((x) => (x.id === p.id ? { ...x, status: 'applied', applied: { turn: g.views.top.turn, date: g.views.top.date, items, of }, ...(prog ? { program: prog } : {}) } : x)), messages: [...cur.messages, { who: 'note', text: `Aplicada: ${p.title}. O cronista sabe disso na próxima mensagem.`, turn: g.views.top.turn, date: g.views.top.date }], updated: { turn: g.views.top.turn, date: g.views.top.date } });
      setAdjust(false);
    } finally {
      setWorking(false);
    }
  };
  return (
    <div className={`story-card ${p.status !== 'pending' || expired ? 'done' : ''}`}>
      <div className="story-card-hd">
        <FlagStack ids={flags.length ? flags : session.states.slice(0, 2)} size={16} />
        <b>{p.title}</b>
        <span className={`story-kind ${p.kind}`}>{KIND_PT[p.kind]}</span>
      </div>
      {p.status === 'pending' && !expired && !isOrder && test && <Effects test={test} />}
      {p.status === 'pending' && !expired && isOrder && order && (
        <div className="story-fx small">
          <p>{order.text}</p>
          {p.order?.why && <p className="quiet">{p.order.why}</p>}
        </div>
      )}
      {p.status === 'pending' && !expired && !isOrder && test && <Price test={test} harsher={p.harsher.length} />}
      {p.status === 'pending' && !expired && (
        <div className="story-actions">
          <button className="btn primary" disabled={working || (!isOrder && !test) || (isOrder && !order?.ok)} onClick={() => void apply()}>
            {p.kind === 'program' ? 'Incluir na Administração' : p.kind === 'order' ? 'Dar a ordem' : 'Aplicar'}
          </button>
          {!isOrder && (
            <button className="btn" disabled={working} onClick={() => setAdjust(true)}>
              Ajustar ›
            </button>
          )}
          <button className="btn ghost" disabled={working} onClick={() => put((x) => ({ ...x, status: 'rejected' }), `Recusada: ${p.title}.`)}>
            Recusar
          </button>
        </div>
      )}
      {p.status === 'applied' && <p className="story-state good small">✓ Aplicada em {p.applied?.date}{p.applied && p.applied.items < p.applied.of ? ` · ${p.applied.items} de ${p.applied.of} itens` : ''}{p.program ? ' · programa na Administração' : ''}</p>}
      {p.status === 'rejected' && <p className="story-state small quiet">Recusada · o cronista sabe que você não quis</p>}
      {expired && <p className="story-state small quiet">O mês passou: peça de novo para refazer com o mundo de agora.</p>}
      {adjust && <AdjustModal p={p} onClose={() => setAdjust(false)} onApply={(k) => void apply(k)} />}
    </div>
  );
}

function Effects({ test }: { test: Test }) {
  const rows = test.diffs.flatMap((d) => (d.gone ? [{ id: d.id, label: `${d.name} desaparece do mapa`, txt: '' }] : d.rows.map((r) => ({ id: d.id, label: `${d.name} · ${r.label}`, txt: `${fmt(r.before)} → ${fmt(r.after)}`, up: r.after > r.before }))));
  const items = test.items.filter((x) => !x.invalid && x.kind !== 'consequence');
  return (
    <div className="story-fx">
      {rows.slice(0, 6).map((r, i) => (
        <div key={i} className="story-li">
          <FlagStack ids={[r.id]} size={13} />
          <span>{r.label}</span>
          <span className="num">{r.txt}</span>
        </div>
      ))}
      {!rows.length &&
        items.slice(0, 5).map((x) => (
          <div key={`${x.kind}${x.index}`} className="story-li">
            <span>◆</span>
            <span>{x.label}</span>
            <span />
          </div>
        ))}
      {test.items.some((x) => x.kind === 'consequence' && !x.invalid) && <p className="small quiet">+ {((n) => `${n} ${n === 1 ? 'reação' : 'reações'}`)(test.items.filter((x) => x.kind === 'consequence' && !x.invalid).length)} do mundo como evento</p>}
    </div>
  );
}

function Price({ test, harsher }: { test: Test; harsher: number }) {
  if (!test.price.length && !harsher) return <p className="story-free small quiet">Sem preço: ninguém ganha nada que não tinha.</p>;
  return (
    <div className="story-price">
      <span className="eyebrow">🔒 Preço · calculado pelo motor</span>
      {test.price.map((x, i) => (
        <div key={i} className="story-li">
          <FlagStack ids={x.flags.slice(0, 2)} size={13} />
          <span>{x.text}</span>
          <span />
        </div>
      ))}
      {harsher > 0 && <p className="small">+ {harsher} agravante(s) do cronista</p>}
    </div>
  );
}

function AdjustModal({ p, onClose, onApply }: { p: StoryProposal; onClose: () => void; onApply: (k: { ops: number[]; effects: number[]; cons: number[] }) => void }) {
  const g = useGame();
  const [k, setK] = useState({ ops: p.ops.map((_, i) => i), effects: p.effects.map((_, i) => i), cons: p.consequences.map((_, i) => i) });
  const [test, setTest] = useState<Test | null>(null);
  const [labels, setLabels] = useState<Test | null>(null);
  useEffect(() => {
    void g.engine.testProposal(bundleOf(p)).then(setLabels);
  }, [p.id]);
  useEffect(() => {
    void g.engine.testProposal(bundleOf(p, k)).then(setTest);
  }, [k]);
  const toggle = (key: 'ops' | 'effects' | 'cons', i: number, on: boolean) => setK((x) => ({ ...x, [key]: on ? [...x[key], i] : x[key].filter((y) => y !== i) }));
  const label = (kind: 'op' | 'effect' | 'consequence', i: number) => labels?.items.find((x) => x.kind === kind && x.index === i)?.label ?? '…';
  const n = k.ops.length + k.effects.length + k.cons.length;
  return (
    <Modal
      title={`Ajustar: ${p.title}`}
      onClose={onClose}
      footer={
        <footer>
          <span className="small quiet">
            {n} de {p.ops.length + p.effects.length + p.consequences.length} itens
          </span>
          <button className="btn" onClick={onClose}>
            Voltar
          </button>
          <button className="btn primary" disabled={!n} onClick={() => onApply(k)}>
            Aplicar
          </button>
        </footer>
      }
    >
      <Sec icon="editor">Efeitos</Sec>
      {p.ops.map((_, i) => (
        <label key={`o${i}`} className="check story-check">
          <input type="checkbox" checked={k.ops.includes(i)} onChange={(e) => toggle('ops', i, e.target.checked)} /> {label('op', i)}
        </label>
      ))}
      {p.effects.map((_, i) => (
        <label key={`e${i}`} className="check story-check">
          <input type="checkbox" checked={k.effects.includes(i)} onChange={(e) => toggle('effects', i, e.target.checked)} /> {label('effect', i)}
        </label>
      ))}
      {p.consequences.map((_, i) => (
        <label key={`c${i}`} className="check story-check">
          <input type="checkbox" checked={k.cons.includes(i)} onChange={(e) => toggle('cons', i, e.target.checked)} /> Reação: {label('consequence', i)}
        </label>
      ))}
      <Sec icon="lock">Preço (não se desmarca)</Sec>
      {test ? (
        test.price.length ? (
          test.price.map((x, i) => (
            <div key={i} className="story-check locked small">
              🔒 {x.text}
            </div>
          ))
        ) : (
          <p className="small quiet">Sem preço com o que ficou marcado.</p>
        )
      ) : (
        <p className="small quiet">Calculando…</p>
      )}
      <p className="small quiet">O motor recalcula o preço com o que fica marcado.</p>
      <Chip>{n ? 'pronto para aplicar' : 'marque ao menos um item'}</Chip>
    </Modal>
  );
}
