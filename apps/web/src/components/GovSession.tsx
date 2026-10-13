// Spec 0.12.0 ses-1..ses-4: the government in session, successor of the advisor. A full-screen modal on phones: the
// conversation, and the question field pinned at the bottom. Each answer brings up to 3 cards — counsel (a move of the
// game, as the advisor gave), an action (an order now) or a program (an order every month) — and every order shows the
// engine's preview (what changes, cost, efficacy, reactions, consequences) before the click. The programs in course
// live in the Administração tab.
import { useEffect, useRef, useState } from 'react';
import type { OrderDraft } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { useConvField, useConversation } from '../game/useConversation';
import { Icon } from './icons';
import { advisorEstimate } from '../lib/llmCost';
import { FeatureRequestNote, type FeatureRequestV } from './FeatureRequest';
import { ModelPicker, SlowNotice, isAbort, useLlmRequest, useModel, useSetModel } from './ModelPicker';
import { Badge, ConfirmButton, Info, Modal, Tip } from './ui';
import { Ring, Sec } from './visual';

type AdvisorAct = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['advisorActions']>>[number];
type SessionMsg = { who: 'me' | 'advisor'; text: string; speaker?: string; actions?: AdvisorAct[]; orders?: OrderDraft[]; featureRequest?: FeatureRequestV; asked?: string };

const MINISTRY_PT: Record<string, string> = { war: 'Guerra', interior: 'Interior', navy: 'Marinha', finance: 'Finanças', foreign: 'Exterior' };
const money = (x: number) => Math.round(x).toLocaleString('pt-BR');

/** ses-1: open the Session (from the Administração tab, or wherever the advisor used to open) */
export function useOpenSession() {
  const g = useGame();
  // spec 0.15.0 cro-1: the Session became the Crônica
  return () => g.setPanel({ kind: 'editor' });
}

export function SessionModal() {
  const g = useGame();
  if (g.sheet !== 'session') return null;
  return <SessionChat onClose={() => g.setSheet(null)} />;
}

function SessionChat({ onClose }: { onClose: () => void }) {
  const g = useGame();
  const amb = g.views.ambitions.find((a) => a.status === 'active');
  const current = amb?.milestones.find((m) => m.current);
  // ready questions follow the moment: deficit, unrest, war, the current milestone; the general ones fill the rest
  const t = g.views.top;
  const qs = [
    t.monthlyNet < 0 ? 'Como saio do déficit?' : '',
    t.stability < 0 ? 'Como acalmo o país?' : '',
    t.atWar ? 'Como termino a guerra com vantagem?' : '',
    current ? `Como avanço em "${current.title}"?` : 'Que ambição combina com meu país?',
    'O que podemos fazer nos nossos dependentes?',
    'Quem me ameaça?',
    'O que está acontecendo?',
  ]
    .filter(Boolean)
    .slice(0, 4);
  const [done, setDone] = useState<Record<string, string>>({});
  // the conversation stays until the end of the month, in the save (spec 0.5.0 ui-audiencias), then goes to the Diary
  const cv = useConversation('advisor', { kind: 'advisor', who: 'Sessão de governo', where: 'Sessão' });
  const [chat, setChat] = useConvField<SessionMsg[]>(cv, 'chat', []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useConvField(cv, 'busy', false);
  const [estimate, setEstimate] = useState('');
  const model = useModel('advisor');
  const setModel = useSetModel();
  const req = useLlmRequest();
  const inflight = useRef<Promise<void> | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!g.llm.online) return;
    let alive = true;
    g.engine.briefing().then((b) => alive && setEstimate(advisorEstimate(b.stable.length + b.dynamic.length, g.llm, model)));
    return () => {
      alive = false;
    };
  }, [g.engine, g.llm, model, g.rev]);
  useEffect(() => endRef.current?.scrollIntoView({ block: 'end' }), [chat.length, busy]);

  const ask = (question: string, useModelId = model) => {
    const q = question.trim();
    if (!q || inflight.current) return;
    inflight.current = askNow(q, useModelId).finally(() => (inflight.current = null));
  };
  const askNow = async (q: string, useModelId: string) => {
    setBusy(true);
    const signal = req.start();
    setText('');
    const prior = chat.slice(-4);
    setChat((c) => [...c, { who: 'me', text: q }]);
    try {
      // every call is stateless: the briefing (with campaign memory) is rebuilt and the last exchange is quoted
      const [briefing, menu, world] = await Promise.all([g.engine.briefing(), g.engine.advisorMenu(), g.llm.mode === 'claude-cli' ? g.engine.worldFacts() : Promise.resolve(undefined)]);
      const context = prior.length ? `Conversa anterior na Sessão:\n${prior.map((m) => `${m.who === 'me' ? 'Soberano' : 'Governo'}: ${m.text}`).join('\n')}\n\nPergunta atual: ` : '';
      const { data: j, id } = await g.aiFetch<{ text?: string; speaker?: string; actions?: unknown[]; orders?: OrderDraft[]; featureRequest?: FeatureRequestV }>({
        fn: 'director.advisor',
        url: '/api/llm/director/advisor',
        body: { briefing, question: context + q, model: useModelId, menu, ...(world ? { world } : {}) },
        signal,
        prompt: q,
        tools: ['estado', 'provincia', 'provincias', 'relacoes', 'guerras', 'economia', 'politica', 'personagens', 'congressos', 'jogadas', 'potencias', 'rankings', 'acoes_possiveis'],
      });
      // the engine validates every counsel; every order is previewed by its card
      const actions = j.actions?.length ? await g.engine.advisorActions(j.actions as never) : [];
      const orders = (j.orders ?? []).slice(0, 3);
      g.patchAi(id, { reply: String(j.text ?? ''), result: `${actions.length} conselho(s), ${orders.length} ordem(ns)${j.featureRequest ? '; sugestão de recurso' : ''}` });
      // spec 0.5.0 bug-3 / 0.10.2 ids-1: never an internal id in what the player reads
      const said = await g.engine.humanizeIds(String(j.text ?? ''));
      setChat((c) => [...c, { who: 'advisor', text: said, speaker: j.speaker, actions, orders, featureRequest: j.featureRequest, asked: q }]);
      if (!cv.conv.mounted(cv.id)) {
        cv.conv.patch(cv.id, (c) => ({ ...c, unread: true }));
        g.toast('A Sessão respondeu.', 'neutral', { label: 'Ler', run: () => g.setSheet('session') });
      }
    } catch (e) {
      setChat((c) => c.slice(0, -1));
      setText(q);
      if (!isAbort(e)) g.toast(`A Sessão não respondeu: ${(e as Error).message}`, 'bad');
    } finally {
      req.done();
      setBusy(false);
    }
  };
  /** Too slow: cancel and ask again with a faster model (and keep it for this conversation). */
  const retryFaster = async (faster: string) => {
    const last = [...chat].reverse().find((m) => m.who === 'me');
    req.cancel();
    await inflight.current;
    await setModel('advisor', faster);
    if (last) ask(last.text, faster);
  };

  const footer = g.llm.online ? (
    <div className="session-foot">
      <ul className="plain advisor-qs hscroll">
        {qs.map((q) => (
          <li key={q}>
            <button className="qchip" disabled={busy} onClick={() => ask(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
      <div className="session-ask">
        <textarea id="session-q" aria-label="Sua pergunta ou ordem" rows={2} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="Ex.: quero assentar colonos na Coreia" onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), ask(text))} />
        <button className="btn small primary" disabled={busy || !text.trim()} onClick={() => ask(text)}>
          Enviar
        </button>
      </div>
      <div className="row gap small">
        {estimate && <span className="quiet">Por pergunta: {estimate}</span>}
        <ModelPicker fn="advisor" disabled={busy} />
      </div>
    </div>
  ) : undefined;

  return (
    <Modal title="Sessão de governo" onClose={onClose} className="session" wide footer={footer}>
      {!g.llm.online ? (
        <>
          <p className="serif">A Sessão é o governo reunido: responde, aconselha e escreve ordens para o seu Estado e os seus dependentes.</p>
          <p className="note">Ela precisa do servidor de IA, que não respondeu.</p>
          {current?.hint && (
            <p className="small">
              <b>Dica do marco atual</b> ({current.title}): {current.hint}
            </p>
          )}
        </>
      ) : (
        <>
          {chat.length === 0 && <p className="small quiet">O governo responde, aconselha e propõe ordens: uma ação agora, ou um programa de meses. Nada acontece sem o seu clique, e o motor confere, precifica e mostra as reações de cada ordem.</p>}
          <ol className="advisor-chat" aria-live="polite">
            {chat.map((m, i) => (
              <li key={i} className={m.who}>
                {m.who === 'advisor' && <span className="small quiet session-who">{m.speaker && MINISTRY_PT[m.speaker] ? `Pasta de ${MINISTRY_PT[m.speaker]}` : 'Chefe de governo'}</span>}
                {m.who === 'advisor' ? <p className="serif">{m.text}</p> : <p className="small">{m.text}</p>}
                {m.featureRequest && <FeatureRequestNote fr={m.featureRequest} source="advisor" playerText={m.asked} />}
                {((m.actions?.length ?? 0) > 0 || (m.orders?.length ?? 0) > 0) && (
                  <ul className="advisor-actions">
                    {(m.actions ?? []).map((a, j) => (
                      <CounselCard key={`a${j}`} a={a} done={done[`${i}/a${j}`]} onDone={(txt) => setDone((d) => ({ ...d, [`${i}/a${j}`]: txt }))} />
                    ))}
                    {(m.orders ?? []).map((o, j) => (
                      <OrderCard key={`o${j}`} o={o} done={done[`${i}/o${j}`]} onDone={(txt) => setDone((d) => ({ ...d, [`${i}/o${j}`]: txt }))} />
                    ))}
                  </ul>
                )}
              </li>
            ))}
            {busy && (
              <li className="advisor quiet small">
                O governo delibera…
                <SlowNotice elapsed={req.elapsed} model={model} onCancel={req.cancel} onFaster={retryFaster} />
              </li>
            )}
          </ol>
          <div ref={endRef} />
        </>
      )}
    </Modal>
  );
}

/** ses-3.1: counsel — a move of the game the engine already knows, validated, with gain and loss and one click */
function CounselCard({ a, done, onDone }: { a: AdvisorAct; done?: string; onDone: (t: string) => void }) {
  const g = useGame();
  const run = async () => {
    if (a.open?.kind === 'politics') {
      g.openInternal({ with: { party: a.open.party, group: a.open.group }, initial: { ask: a.open.ask, offers: a.open.offers } });
      onDone('conversa aberta');
      return;
    }
    if (a.open) {
      g.openAudience(a.open.target);
      onDone('audiência aberta');
      return;
    }
    if (!a.action) return;
    const r = await g.act(a.action);
    onDone(r?.text ?? 'feito');
  };
  return (
    <li className={`actcard${a.invalid ? ' invalid' : ''}`}>
      <div className="actcard-h">
        <b className="small">
          <Icon name={a.action?.type === 'diplo' ? a.action.action : a.open ? 'audience' : 'economy'} /> {a.label}
        </b>
        <Badge tone="neutral">conselho</Badge>
      </div>
      <p className="small quiet">
        {a.why}
        {a.odds ? ` · ${a.odds}` : ''}
      </p>
      {a.outcome && (a.outcome.gains.length > 0 || a.outcome.losses.length > 0) && (
        <span className="gl-pair small">
          {a.outcome.gains.length > 0 && (
            <span className="gl-line">
              <span className="g">ganha</span>
              <span>{a.outcome.gains.join(' · ')}</span>
            </span>
          )}
          {a.outcome.losses.length > 0 && (
            <span className="gl-line">
              <span className="l">perde</span>
              <span>{a.outcome.losses.join(' · ')}</span>
            </span>
          )}
        </span>
      )}
      <span className="actcard-do">
        {a.invalid ? (
          <span className="small neg">{a.invalid}</span>
        ) : done ? (
          <span className="small quiet">{done}</span>
        ) : (
          <button className="btn tiny primary" onClick={() => void run()}>
            {a.open?.kind === 'politics' ? 'Abrir conversa' : a.open ? 'Abrir audiência' : 'Executar'}
          </button>
        )}
      </span>
    </li>
  );
}

/** ses-3.2/ses-3.3, ord-3..ord-5: an order with the engine's preview — nothing applies before the click */
function OrderCard({ o, done, onDone }: { o: OrderDraft; done?: string; onDone: (t: string) => void }) {
  const g = useGame();
  const pv = useView((e) => e.orderPreview(o), [JSON.stringify(o)]);
  const program = o.kind === 'program';
  const run = async () => {
    const r = await g.act({ type: 'order.issue', order: o });
    if (r) onDone(r.text);
  };
  const tip = pv?.ok
    ? [`O que muda${program ? ' por mês' : ''}: ${pv.lines.join('; ') || '—'}.`, pv.reactionLines.length ? `Reações: ${pv.reactionLines.join('; ')}.` : '', pv.subjects.length ? `Dependentes: ${pv.subjects.map((x) => `${x.name} (${x.rung}) −${x.loss} de satisfação`).join('; ')}.` : '', pv.consequences.length ? `Consequências: ${pv.consequences.map((c) => `${c.title}${c.invalid ? ` (recusada: ${c.invalid})` : ''}`).join('; ')}.` : '']
        .filter(Boolean)
        .join(' ')
    : '';
  return (
    <li className={`actcard ordcard${pv && !pv.ok ? ' invalid' : ''}`}>
      <div className="actcard-h">
        <b className="small">
          <Icon name="government" /> {o.title}
        </b>
        <Badge tone={program ? 'warn' : 'good'}>{program ? `programa · ${o.months ?? '?'} meses` : 'ação'}</Badge>
      </div>
      <p className="small quiet">
        {o.ministry && MINISTRY_PT[o.ministry] ? `${MINISTRY_PT[o.ministry]} · ` : ''}
        {o.why}
      </p>
      {pv?.ok && (
        <>
          <span className="gl-pair small">
            <span className="gl-line">
              <span className="g">muda</span>
              <span>{pv.lines.slice(0, 2).join(' · ')}</span>
            </span>
            {pv.reactionLines.length > 0 && (
              <span className="gl-line">
                <span className="l">reage</span>
                <span>{pv.reactionLines.slice(0, 2).join(' · ')}</span>
              </span>
            )}
          </span>
          <span className="small ord-hook">
            O Estado consegue <b>{Math.round(pv.efficacy * 100)}%</b> do pedido · custa <b>{money(pv.cost)}</b>
            {program ? ' por mês' : ''} <Info tip={tip} />
          </span>
        </>
      )}
      <span className="actcard-do">
        {!pv ? (
          <span className="small quiet">o motor confere…</span>
        ) : !pv.ok ? (
          <span className="small neg">{pv.text}</span>
        ) : done ? (
          <span className="small quiet">{done}</span>
        ) : (
          <button className="btn tiny primary" onClick={() => void run()}>
            {program ? 'Lançar programa' : 'Ordenar'}
          </button>
        )}
      </span>
    </li>
  );
}

type ProgramsV = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['programsView']>>;
type ProgramV = ProgramsV['programs'][number];

/** ses-4: the programs in course, in the Administração tab */
export function ProgramsSection() {
  const v = useView((e) => e.programsView(), []);
  const [detail, setDetail] = useState<string | null>(null);
  if (!v) return null;
  const open = v.programs.find((p) => p.id === detail);
  return (
    <>
      <Sec>Programas em curso</Sec>
      <p className="small">
        <b>
          {v.programs.length} de {v.max}
        </b>{' '}
        · ações neste mês: {v.actionsLeft} de {v.actionsPerMonth} <Info tip="Um programa é uma ordem repetida todo mês por um prazo: aplica o efeito do mês pela eficácia do Estado, cobra o custo e traz as reações. Sem dinheiro, pausa sozinho; se o alvo sai do seu alcance, termina." />
      </p>
      {v.programs.length === 0 && <p className="small quiet">Nenhum programa. Peça um na Sessão: colonos, missões, escolas numa província…</p>}
      {v.programs.map((p) => (
        <ProgramBlock key={p.id} p={p} onOpen={() => setDetail(p.id)} />
      ))}
      {open && <ProgramDetail p={open} onClose={() => setDetail(null)} />}
    </>
  );
}

function ProgramBlock({ p, onOpen }: { p: ProgramV; onOpen: () => void }) {
  const g = useGame();
  return (
    <div className={`prg-block${p.paused ? ' paused' : ''}`}>
      <Ring value={p.done} total={p.months} label={`${p.left} meses restantes`} sub="meses" left />
      <div className="prg-body">
        <button className="bill-head" onClick={onOpen} aria-label={`${p.title}: detalhe`}>
          <span className="bill-title">
            <b>{p.title}</b>
            <span className="small quiet">
              {' '}
              · {p.ministry ?? 'Interior'} · {p.paused ? (p.paused === 'money' ? 'pausado: sem dinheiro' : 'pausado') : `${p.left} meses`}
            </span>
          </span>
          <span className="chev">›</span>
        </button>
        <span className="small">{p.problem ? <span className="neg">{p.problem}</span> : p.cost !== undefined ? `${money(p.cost)} por mês · ${Math.round((p.efficacy ?? 0) * 100)}% do pedido` : ''}</span>
        {p.hook[0] && <span className="small quiet">{p.hook[0]}</span>}
        <span className="bill-actions">
          <button className="btn small" onClick={() => void g.act({ type: 'program.pause', program: p.id, pause: !p.paused })}>
            {p.paused ? 'Retomar' : 'Pausar'}
          </button>
          <ConfirmButton className="btn small ghost" label="Encerrar" warn="Não devolve o que foi gasto." confirm="Encerrar o programa" onConfirm={() => void g.act({ type: 'program.end', program: p.id })} />
        </span>
      </div>
    </div>
  );
}

function ProgramDetail({ p, onClose }: { p: ProgramV; onClose: () => void }) {
  return (
    <Modal title={p.title} onClose={onClose}>
      {p.why && <p className="serif">{p.why}</p>}
      <p className="small">
        {p.ministry ?? 'Interior'} · {p.done} de {p.months} meses · gasto até aqui: {money(p.spent)}
        {p.cost !== undefined ? ` · ${money(p.cost)} por mês` : ''}
      </p>
      <Sec>Por mês</Sec>
      <ul className="small">
        {p.lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {p.hook.length > 0 && (
        <>
          <Sec>Acumulado</Sec>
          <ul className="small">
            {p.hook.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </>
      )}
      {p.reactionLines.length > 0 && (
        <>
          <Sec>Reações por mês</Sec>
          <ul className="small">
            {p.reactionLines.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </>
      )}
      {p.history.length > 0 && (
        <>
          <Sec>Histórico</Sec>
          <ul className="small quiet">
            {p.history.map((h, i) => (
              <li key={i}>{h.text}</li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
