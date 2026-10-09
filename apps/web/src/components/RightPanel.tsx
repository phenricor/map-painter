import { PowersPanel } from './Powers';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { InternalAudience } from './InternalAudience';
import { useGame, useView } from '../game/GameContext';
import type { CongressV } from '../game/types';
import { ProvincePanel } from './ProvincePanel';
import { StatePanel } from './StatePanel';
import { WarCard } from './WarCard';
import { EditorPanel } from './EditorPanel';
import { Icon } from './icons';
import { advisorEstimate } from '../lib/llmCost';
import { FeatureRequestNote, type FeatureRequestV } from './FeatureRequest';
import { ModelPicker, SlowNotice, isAbort, useLlmRequest, useModel, useSetModel } from './ModelPicker';
import { Empty } from './ui';
import { Sheet } from './Sheet';
import { useIsMobile } from '../lib/mobile';

export function RightPanel() {
  const g = useGame();
  const mobile = useIsMobile();
  const p = g.panel;
  if (!p) return null;
  const title = p.kind === 'province' ? 'Província' : p.kind === 'state' ? 'Estado' : p.kind === 'war' ? 'Guerra' : p.kind === 'congress' ? 'Congresso' : p.kind === 'editor' ? 'Intervenção' : p.kind === 'powers' ? 'Potências' : 'Conselheiro';
  const body = (
    <>
      {p.kind === 'province' && <ProvincePanel id={p.id} />}
      {p.kind === 'state' && <StatePanel id={p.id} tab={p.tab} target={p.target} />}
      {p.kind === 'war' && <WarPanel id={p.id} />}
      {p.kind === 'congress' && <CongressPanel id={p.id} />}
      {p.kind === 'editor' && <EditorPanel />}
      {p.kind === 'advisor' && <AdvisorPanel />}
      {p.kind === 'powers' && <PowersPanel />}
    </>
  );
  // phones: a bottom sheet; the province panel opens low so the map stays in view
  if (mobile)
    return (
      <Sheet label={title} onClose={() => g.setPanel(null)} className={`kind-${p.kind}`} initial={p.kind === 'province' ? 'peek' : undefined} rememberAs={p.kind}>
        {body}
      </Sheet>
    );
  return (
    <aside className={`right panel kind-${p.kind}`} aria-label={title}>
      <button className="x panel-x" onClick={() => g.setPanel(null)} aria-label="Fechar painel (Esc)" title="Fechar (Esc)">
        ×
      </button>
      <div className="panel-scroll">{body}</div>
    </aside>
  );
}

function WarPanel({ id }: { id: string }) {
  const g = useGame();
  const w = g.views.wars.find((x) => x.id === id);
  if (!w)
    return (
      <div className="pad">
        <h2>Guerra encerrada</h2>
        <Empty>Esta guerra já terminou. Veja o desfecho no Diário.</Empty>
      </div>
    );
  return (
    <div className="pad-top">
      <WarCard war={w} interactive />
    </div>
  );
}

export function CongressCard({ c }: { c: CongressV }) {
  const g = useGame();
  const open = c.status === 'open';
  const [lobby, setLobby] = useState<string | null>(null);
  return (
    <article className="congress">
      <h3>Congresso de {c.city}</h3>
      <p className="serif">{c.topic}</p>
      <p className="small quiet">
        {open ? `Rodada ${c.round} de ${c.rounds}` : c.status === 'succeeded' ? 'Concluído com acordo' : 'Encerrado sem acordo'}
        {c.member ? ' — você tem assento' : ' — você não tem assento'}. Concerto ({c.area}): coesão {c.cohesion}.
      </p>
      <p className="small">Delegações (peso do voto = prestígio): {c.members.map((m) => `${m.name} ${m.weight}`).join(', ')}</p>
      {c.guaranteed && <p className="small">O acordo adotado ficará garantido por dez anos para {c.parties.join(', ')}: quem o romper enfrenta o concerto.</p>}
      <h4>{c.proposals.length === 1 && c.proposals[0].motion ? 'A pergunta ao congresso' : 'Propostas na mesa (alternativas: apoie uma)'}</h4>
      {c.proposals.length === 0 && <Empty>Nenhuma proposta ainda.</Empty>}
      <ul className="proposals">
        {c.proposals.map((p) => (
          <li key={p.id}>
            <p>
              <b>{p.by}:</b> {p.description}
            </p>
            <p className="small quiet">
              {p.yes} a favor × {p.no} contra (ponderado){p.outcome ? ` — ${p.outcome}` : ''}
              {p.myVote ? `; seu voto: ${p.myVote === 'yes' ? p.yesLabel.toLowerCase() : p.myVote === 'no' ? p.noLabel.toLowerCase() : 'abstenção'}` : ''}
            </p>
            {open && c.member && (
              <span className="seg">
                {(['yes', 'no', 'abstain'] as const).map((v) => (
                  <button key={v} className={p.myVote === v ? 'on' : ''} onClick={() => g.act({ type: 'congress.vote', congressId: c.id, proposalId: p.id, vote: v })}>
                    {v === 'yes' ? p.yesLabel : v === 'no' ? p.noLabel : 'Abster-se'}
                  </button>
                ))}
              </span>
            )}
            {open && c.member && (
              <button className="link small" onClick={() => setLobby(lobby === p.id ? null : p.id)}>
                {lobby === p.id ? 'Fechar os corredores' : 'Negociar votos nos corredores'}
              </button>
            )}
            {lobby === p.id && (
              <ul className="plain small lobby">
                {p.votes
                  .filter((v) => v.id !== g.views.top.player)
                  .map((v) => (
                    <li key={v.id}>
                      {v.state}: {v.vote === 'yes' ? 'a favor' : v.vote === 'no' ? 'contra' : 'indeciso'}
                      {v.pledged ? <span className="quiet"> (voto empenhado com {v.pledged})</span> : null}
                      {!v.pledged && v.vote !== v.side && (v.refuses ? <span className="quiet"> — não se deixa comprar nesta questão</span> : (
                        <span className="row gap">
                          {' '}
                          <span className="quiet">pedir voto: {v.side === 'yes' ? p.yesLabel.toLowerCase() : p.noLabel.toLowerCase()}</span>
                          <button className="btn tiny" onClick={() => void g.act({ type: 'congress.lobby', congressId: c.id, proposalId: p.id, target: v.id, offer: 'subsidy', vote: v.side })}>
                            Subsídio {v.subsidy}
                          </button>
                          <button className="btn tiny ghost" onClick={() => void g.act({ type: 'congress.lobby', congressId: c.id, proposalId: p.id, target: v.id, offer: 'favor', vote: v.side })}>
                            Dever um favor
                          </button>
                        </span>
                      ))}
                    </li>
                  ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      {open && c.member && (
        <button className="btn small ghost" onClick={() => g.act({ type: 'congress.withdraw', congressId: c.id })}>
          Retirar a delegação
        </button>
      )}
    </article>
  );
}

function CongressPanel({ id }: { id: string }) {
  const g = useGame();
  const c = g.views.congresses.find((x) => x.id === id);
  if (!c) return <Empty>Congresso não encontrado.</Empty>;
  return <CongressCard c={c} />;
}

type AdvisorAct = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['advisorActions']>>[number];
type AdvisorMsg = { who: 'me' | 'advisor'; text: string; actions?: AdvisorAct[]; featureRequest?: FeatureRequestV; asked?: string };


function AdvisorPanel() {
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
    'Quem me ameaça?',
    'O que está acontecendo?',
    'Como crescer sem guerra?',
  ]
    .filter(Boolean)
    .slice(0, 4);
  const [done, setDone] = useState<Record<string, string>>({});
  const [chat, setChat] = useState<AdvisorMsg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [estimate, setEstimate] = useState('');
  const model = useModel('advisor');
  const setModel = useSetModel();
  const req = useLlmRequest();
  const inflight = useRef<Promise<void> | null>(null);
  const [talk, setTalk] = useState<{ with: { party?: string; group?: string }; initial?: { ask?: string; offers?: string[] } } | null>(null);
  useEffect(() => {
    if (!g.llm.online) return;
    let alive = true;
    g.engine.briefing().then((b) => alive && setEstimate(advisorEstimate(b.stable.length + b.dynamic.length, g.llm, model)));
    return () => {
      alive = false;
    };
  }, [g.engine, g.llm, model, g.rev]);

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
      const [briefing, menu] = await Promise.all([g.engine.briefing(), g.engine.advisorMenu()]);
      const context = prior.length ? `Conversa anterior com o Conselheiro:\n${prior.map((m) => `${m.who === 'me' ? 'Soberano' : 'Conselheiro'}: ${m.text}`).join('\n')}\n\nPergunta atual: ` : '';
      const { data: j, id } = await g.aiFetch<{ text?: string; actions?: unknown[]; featureRequest?: FeatureRequestV }>({
        fn: 'director.advisor',
        url: '/api/llm/director/advisor',
        body: { briefing, question: context + q, model: useModelId, menu },
        signal,
        prompt: q,
      });
      // the engine validates every suggestion; the player decides with one click
      const actions = j.actions?.length ? await g.engine.advisorActions(j.actions as never) : [];
      g.patchAi(id, { reply: String(j.text ?? ''), result: `${actions.length} sugestão(ões) de ação${j.featureRequest ? '; sugestão de recurso' : ''}` });
      setChat((c) => [...c, { who: 'advisor', text: String(j.text ?? ''), actions, featureRequest: j.featureRequest, asked: q }]);
    } catch (e) {
      setChat((c) => c.slice(0, -1));
      setText(q);
      if (!isAbort(e)) g.toast(`O Conselheiro não respondeu: ${(e as Error).message}`, 'bad');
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

  if (!g.llm.online)
    return (
      <div className="advisor">
        <h2>Conselheiro</h2>
        <p className="serif">O Conselheiro é o Diretor Narrativo em modo explicação: lê o estado do mundo e responde sem alterar nada.</p>
        <p className="note">Ele precisa do servidor de IA, que não respondeu.</p>
        {current?.hint && (
          <p className="small">
            <b>Dica do marco atual</b> ({current.title}): {current.hint}
          </p>
        )}
      </div>
    );
  return (
    <div className="advisor">
      <h2>Conselheiro</h2>
      <p className="small quiet">Explica e sugere ações concretas; nada acontece sem o seu clique, e o motor confere cada uma. Não gasta o orçamento do Diretor.</p>
      {chat.length > 0 && (
        <ol className="advisor-chat" aria-live="polite">
          {chat.map((m, i) => (
            <li key={i} className={m.who}>
              {m.who === 'advisor' ? <p className="serif">{m.text}</p> : <p className="small">{m.text}</p>}
              {m.featureRequest && <FeatureRequestNote fr={m.featureRequest} source="advisor" playerText={m.asked} />}
              {m.actions && m.actions.length > 0 && (
                <ul className="advisor-actions">
                  {m.actions.map((a, j) => {
                    const key = `${i}/${j}`;
                    return (
                      <li key={key} className={`actcard${a.invalid ? ' invalid' : ''}`}>
                        <div className="actcard-h">
                          <b className="small">
                            <Icon name={a.action?.type === 'diplo' ? a.action.action : a.action?.type === 'invest' ? (a.action.kind === 'schools' ? 'school' : a.action.kind) : a.action?.type === 'reform.propose' ? 'reform' : a.open?.kind === 'politics' || a.action?.type.startsWith('politics.') || a.action?.type.startsWith('parliament.') ? 'government' : a.open ? 'audience' : a.action?.type === 'nation.form' ? 'nation' : a.action?.type === 'colony.claim' ? 'colonies' : 'economy'} /> {a.label}
                          </b>
                          {a.invalid ? (
                            <span className="small neg">{a.invalid}</span>
                          ) : done[key] ? (
                            <span className="small quiet">{done[key]}</span>
                          ) : (
                            <button
                              className="btn tiny primary"
                              onClick={async () => {
                                if (a.open?.kind === 'politics') {
                                  setTalk({ with: { party: a.open.party, group: a.open.group }, initial: { ask: a.open.ask, offers: a.open.offers } });
                                  setDone((d) => ({ ...d, [key]: 'conversa aberta' }));
                                  return;
                                }
                                if (a.open) {
                                  g.openAudience(a.open.target);
                                  setDone((d) => ({ ...d, [key]: 'audiência aberta' }));
                                  return;
                                }
                                if (!a.action) return;
                                const r = await g.act(a.action);
                                setDone((d) => ({ ...d, [key]: r?.text ?? 'feito' }));
                              }}
                            >
                              {a.open?.kind === 'politics' ? 'Abrir conversa' : a.open ? 'Abrir audiência' : 'Executar'}
                            </button>
                          )}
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
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
          ))}
          {busy && (
            <li className="advisor quiet small">
              O Conselheiro reflete…
              <SlowNotice elapsed={req.elapsed} model={model} onCancel={req.cancel} onFaster={retryFaster} />
            </li>
          )}
        </ol>
      )}
      <ul className="plain advisor-qs">
        {qs.map((q) => (
          <li key={q}>
            <button className="qchip" disabled={busy} onClick={() => ask(q)}>
              {q}
            </button>
          </li>
        ))}
      </ul>
      <label className="field">
        <span>Sua pergunta</span>
        <textarea id="advisor-q" rows={2} value={text} disabled={busy} onChange={(e) => setText(e.target.value)} placeholder="Ex.: devo aceitar a proposta francesa?" onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), ask(text))} />
      </label>
      <div className="row gap">
        <button className="btn small" disabled={busy || !text.trim()} onClick={() => ask(text)}>
          Perguntar
        </button>
        {estimate && <span className="small quiet">Custo por pergunta: {estimate}</span>}
        <ModelPicker fn="advisor" disabled={busy} />
      </div>
      {talk && createPortal(<InternalAudience with={talk.with} initial={talk.initial} onClose={() => setTalk(null)} />, document.querySelector('.game') ?? document.body)}
    </div>
  );
}
