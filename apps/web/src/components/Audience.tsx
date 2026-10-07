import { useEffect, useRef, useState } from 'react';
import type { Concession, DiploActionKind } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { ROLE_PT } from '../lib/format';
import { Modal, STBar } from './ui';
import { FeatureRequestNote, type FeatureRequestV } from './FeatureRequest';
import { ModelPicker, SlowNotice, isAbort, useLlmRequest, useModel, useSetModel } from './ModelPicker';

const TOPICS: { id: DiploActionKind; label: string }[] = [
  { id: 'alliance', label: 'Aliança' },
  { id: 'defensive_pact', label: 'Pacto defensivo' },
  { id: 'non_aggression', label: 'Não agressão' },
  { id: 'military_access', label: 'Acesso militar' },
  { id: 'customs_union', label: 'União aduaneira' },
  { id: 'dynastic_marriage', label: 'Casamento dinástico' },
  { id: 'guarantee', label: 'Garantia de independência' },
  { id: 'join_war', label: 'Entrar na guerra' },
  { id: 'buy_province', label: 'Comprar uma província' },
  { id: 'request_independence', label: 'Negociar a independência' },
];

const TREATY_ASK_PT: Record<string, string> = { non_aggression: 'pacto de não agressão', military_access: 'acesso militar', guarantee: 'garantia de independência', defensive_pact: 'pacto defensivo', alliance: 'aliança' };

function askLabel(a: Concession, names: Record<string, string>): string {
  switch (a.kind) {
    case 'subsidy':
      return `Subsídio de ${Math.round(a.amount)}`;
    case 'province':
      return `Ceder ${names[a.id] ?? a.id}`;
    case 'colony':
      return `Ceder a colônia ${a.id}`;
    case 'marriage':
      return 'Casamento dinástico';
    case 'military_access':
      return 'Acesso militar ao seu território';
    case 'treaty':
      return `Tratado: ${TREATY_ASK_PT[a.type] ?? a.type}`;
    case 'break_treaty':
      return `Romper a aliança com ${names[a.withState] ?? a.withState}`;
    case 'reform':
      return `Prometer reforma (${a.id}, nível ${a.level})`;
    case 'support_in_congress':
      return `Apoio no congresso: ${a.topic}`;
  }
  return 'Contrapartida';
}

const MOOD_PT: Record<string, string> = { warm: 'caloroso', cordial: 'cordial', neutral: 'neutro', cold: 'frio', irritated: 'irritado', offended: 'ofendido' };

interface Msg {
  who: 'me' | 'them';
  text: string;
}
interface Reply {
  reply: string;
  delta: number;
  reason: string;
  mood: string;
  argumentTags: string[];
  asks: Concession[];
  promiseDetected?: { summary: string; condition?: unknown };
  memory?: { scope: string; text: string }[];
  featureRequest?: FeatureRequestV;
}

export function Audience({ target }: { target: string }) {
  const g = useGame();
  const close = () => g.openAudience(null);
  const info = useView((e) => e.stateInfo(target), [target]);
  if (!g.llm.online) {
    return (
      <Modal title={`Audiência com ${info?.name ?? target}`} onClose={close}>
        <p className="serif">A audiência é uma conversa livre com um governante ou ministro, e precisa do servidor de IA — que não está respondendo.</p>
        <p className="small quiet">Você ainda pode negociar pelo menu: cada proposta mostra a posição do outro lado contra o limiar de aceite.</p>
        <div className="row gap">
          <button
            className="btn small primary"
            onClick={() => {
              close();
              g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'diplomacy', target });
            }}
          >
            Abrir a diplomacia com {info?.name ?? target}
          </button>
          <button className="btn small ghost" onClick={close}>
            Fechar
          </button>
        </div>
      </Modal>
    );
  }
  return <AudienceChat target={target} name={info?.name ?? target} interlocutors={info?.interlocutors ?? []} canAudience={info?.canAudience} onClose={close} />;
}

function AudienceChat(props: { target: string; name: string; interlocutors: { id: string; name?: string; role?: string }[]; canAudience?: { ok: boolean; reason: string }; onClose: () => void }) {
  const g = useGame();
  const { target } = props;
  const [topic, setTopic] = useState<DiploActionKind>('alliance');
  const [character, setCharacter] = useState<string>('');
  const [base, setBase] = useState<{ S: number; T: number; parts: Record<string, number>; impossible?: boolean } | null>(null);
  const [session, setSession] = useState(0);
  const [history, setHistory] = useState<Msg[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [mood, setMood] = useState('neutral');
  const [reason, setReason] = useState('');
  const [promise, setPromise] = useState<Reply['promiseDetected']>();
  const [notes, setNotes] = useState<NonNullable<Reply['memory']>>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [asks, setAsks] = useState<Concession[]>([]);
  const [chosen, setChosen] = useState<number[]>([]);
  const [offer, setOffer] = useState<{ value: number; invalid?: string }>({ value: 0 });
  const [names, setNames] = useState<Record<string, string>>({});
  const [fr, setFr] = useState<{ fr: FeatureRequestV; asked: string } | null>(null);
  const [province, setProvince] = useState('');
  const [price, setPrice] = useState(0);
  const scroll = useRef<HTMLDivElement>(null);
  const cessions = useView((e) => (topic === 'buy_province' ? e.cessionOptions(target) : Promise.resolve([])), [target, topic]);
  const params: Record<string, unknown> = topic === 'buy_province' ? { province, price } : topic === 'request_independence' ? { price } : {};
  const concessions = chosen.map((i) => asks[i]).filter(Boolean);

  useEffect(() => {
    if (!character && props.interlocutors[0]) setCharacter(props.interlocutors[0].id);
  }, [props.interlocutors, character]);
  useEffect(() => {
    if (topic === 'buy_province' && !province && cessions?.length) {
      const c = cessions.find((x) => !x.blocked) ?? cessions[0];
      setProvince(c.id);
      setPrice(c.price);
    }
  }, [topic, cessions, province]);
  useEffect(() => {
    g.engine.audienceScore(target, topic, params).then(setBase);
  }, [g.engine, target, topic, province, price]);
  useEffect(() => setSession(0), [topic]);
  useEffect(() => {
    g.engine.concessionsValue(target, concessions).then(setOffer);
  }, [g.engine, target, chosen, asks]);
  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [history]);

  const model = useModel('audience', 'claude-sonnet-5-5');
  const setModel = useSetModel();
  const req = useLlmRequest();
  const inflight = useRef<Promise<void> | null>(null);
  const send = (again?: { text: string; model: string }) => {
    const message = (again?.text ?? text).trim();
    if (!message || inflight.current) return;
    inflight.current = sendNow(message, again?.model).finally(() => (inflight.current = null));
  };
  /** Too slow: cancel and say it again to a faster model (kept for this conversation). */
  const retryFaster = async (faster: string) => {
    const last = [...history].reverse().find((m) => m.who === 'me');
    req.cancel();
    await inflight.current;
    await setModel('audience', faster);
    if (last) send({ text: last.text, model: faster });
  };
  const sendNow = async (message: string, modelOverride?: string) => {
    setSending(true);
    const signal = req.start();
    setText('');
    const prior = history;
    const h = [...prior, { who: 'me' as const, text: message }];
    setHistory(h);
    try {
      // the engine builds the prompt context deterministically; the server only returns an inclination
      const context = await g.engine.audienceContext(target, topic, character, params);
      if (modelOverride) context.model = modelOverride as never;
      setNames(Object.fromEntries([...context.playerProvinces, ...context.provinces].map((p) => [p.id, p.name])));
      const r = await fetch('/api/llm/audience', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mp-game': g.views.top.player },
        body: JSON.stringify({ context, history: prior, message, mood }),
        signal,
      });
      if (!r.ok) throw new Error(`servidor respondeu ${r.status}`);
      const rep = (await r.json()) as Reply;
      const cl = await g.engine.clampAudienceReply(target, topic, rep.delta, rep.argumentTags ?? [], session);
      setSession((s) => s + cl.delta);
      setTags((t) => [...new Set([...t, ...(rep.argumentTags ?? [])])]);
      setMood(rep.mood);
      setReason(cl.repeated ? 'Ele já ouviu esse argumento.' : rep.reason);
      if (rep.promiseDetected) setPromise(rep.promiseDetected);
      if (rep.asks?.length) {
        setAsks(rep.asks.slice(0, 4));
        setChosen([]);
      }
      if (rep.memory?.length) setNotes((n) => [...n, ...rep.memory!].slice(-4));
      setHistory([...h, { who: 'them', text: rep.reply }]);
      setFr(rep.featureRequest ? { fr: rep.featureRequest, asked: message } : null);
    } catch (e) {
      setHistory(prior);
      setText(message);
      if (!isAbort(e)) g.toast(`A conversa falhou: ${(e as Error).message}`, 'bad');
    } finally {
      req.done();
      setSending(false);
    }
  };
  const apply = (conclude: boolean) =>
    g.act({
      type: 'audience.apply',
      target,
      topic,
      delta: session,
      argumentTags: tags,
      promise: promise as never,
      mood,
      characterId: character || undefined,
      memory: notes.length ? notes : undefined,
      params,
      conclude: conclude || undefined,
      concessions: conclude && concessions.length ? concessions : undefined,
    });
  const end = async () => {
    if (history.length) await apply(false);
    props.onClose();
  };
  // closing the deal turns the conversation into a treaty (or a refusal): the engine checks S ≥ T
  const close = async () => {
    await apply(true);
    props.onClose();
  };
  const total = base ? base.S + session + offer.value : 0;
  const canClose = !!base && !base.impossible && !offer.invalid && total >= base.T;
  const who = props.interlocutors.find((i) => i.id === character);
  return (
    <Modal title={`Audiência com ${props.name}`} onClose={end} wide className="audience">
      {props.canAudience && !props.canAudience.ok ? (
        <p className="neg">{props.canAudience.reason}.</p>
      ) : (
        <div className="aud-grid">
          <div className="aud-side">
            <label className="field">
              <span>Interlocutor</span>
              <select value={character} onChange={(e) => setCharacter(e.target.value)} disabled={history.length > 0}>
                {props.interlocutors.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.name} ({ROLE_PT[i.role ?? ''] ?? i.role})
                  </option>
                ))}
              </select>
            </label>
            <p className="small">
              {who?.name}, humor: <b>{MOOD_PT[mood] ?? mood}</b>
            </p>
            <ModelPicker fn="audience" disabled={sending} />
            <label className="field">
              <span>Pauta</span>
              <select value={topic} onChange={(e) => setTopic(e.target.value as DiploActionKind)} disabled={history.length > 0}>
                {TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {topic === 'buy_province' && (
              <>
                <label className="field">
                  <span>Província</span>
                  <select
                    value={province}
                    disabled={history.length > 0}
                    onChange={(e) => {
                      setProvince(e.target.value);
                      setPrice(cessions?.find((c) => c.id === e.target.value)?.price ?? 0);
                    }}
                  >
                    {(cessions ?? []).filter((c) => !c.blocked).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (preço {c.price})
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {(topic === 'buy_province' || topic === 'request_independence') && (
              <label className="field">
                <span>{topic === 'buy_province' ? 'Oferta' : 'Indenização'}</span>
                <input type="number" min={0} step={5} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} />
              </label>
            )}
            {base && <STBar S={base.S + session + offer.value} T={base.T} parts={{ ...base.parts, ...(offer.value ? { contrapartidas: offer.value } : {}) }} label={session ? `sessão ${session > 0 ? '+' : ''}${session}` : undefined} />}
            {fr && <FeatureRequestNote key={fr.asked} fr={fr.fr} source="audience" playerText={fr.asked} />}
            {asks.length > 0 && (
              <div className="asks">
                <p className="small">
                  <b>O que pedem em troca</b> (entra só se o acordo for fechado):
                </p>
                {asks.map((a, i) => (
                  <label key={i} className="small check">
                    <input type="checkbox" checked={chosen.includes(i)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, i] : c.filter((x) => x !== i)))} /> {askLabel(a, names)}
                  </label>
                ))}
                {offer.invalid && <p className="small neg">{offer.invalid}</p>}
              </div>
            )}
            {reason && <p className="small quiet">{reason}</p>}
            {promise && <p className="small">Promessa registrada: {promise.summary}</p>}
          </div>
          <div className="aud-chat">
            <div className="msgs" ref={scroll}>
              {history.length === 0 && <p className="quiet small">Apresente seus argumentos. Argumentos repetidos não convencem ninguém.</p>}
              {history.map((m, i) => (
                <p key={i} className={`msg ${m.who}`}>
                  {m.text}
                </p>
              ))}
              {sending && (
                <div className="msg them quiet">
                  …
                  <SlowNotice elapsed={req.elapsed} model={model} onCancel={req.cancel} onFaster={retryFaster} />
                </div>
              )}
            </div>
            <div className="row gap">
              <textarea
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
                placeholder="Fale com o enviado…"
                disabled={sending}
              />
              <button className="btn small primary" onClick={() => send()} disabled={sending || !text.trim()}>
                Enviar
              </button>
            </div>
            <div className="row gap">
              <button className="btn small primary" onClick={close} disabled={!canClose || sending} title={canClose ? 'O motor confere S ≥ T e aplica o tratado' : 'Ainda não há acordo: convença mais ou ofereça contrapartidas'}>
                Fechar acordo{offer.value ? ' com contrapartidas' : ''}
              </button>
              <button className="btn small" onClick={end}>
                Encerrar sem acordo
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
