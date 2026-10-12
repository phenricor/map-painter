import { useEffect, useRef, useState } from 'react';
import type { Concession, DiploActionKind } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { ROLE_PT } from '../lib/format';
import { Modal, STBar } from './ui';
import { FeatureRequestNote, type FeatureRequestV } from './FeatureRequest';
import { Icon } from './icons';
import { useIsMobile } from '../lib/mobile';
import { ModelPicker, SlowNotice, isAbort, useLlmRequest, useModel, useSetModel } from './ModelPicker';
import { useConvField, useConvNames, useConversation } from '../game/useConversation';
import type { PlayerAction } from '@mp/shared';
import { n0 } from '../lib/format';

const TOPIC_PT: Record<string, string> = {
  alliance: 'Aliança',
  defensive_pact: 'Pacto defensivo',
  non_aggression: 'Não agressão',
  military_access: 'Acesso militar',
  customs_union: 'União aduaneira',
  dynastic_marriage: 'Casamento dinástico',
  guarantee: 'Garantia de independência',
  join_war: 'Entrar na guerra',
  buy_province: 'Comprar uma província',
  request_independence: 'Negociar a sua independência',
  integrate: 'Integração (confederação, união, anexação)',
  offer_subjection: 'Entrar no seu império',
  open_agenda: 'Outro assunto (pauta aberta)',
};

const TREATY_ASK_PT: Record<string, string> = {
  non_aggression: 'pacto de não agressão',
  military_access: 'acesso militar',
  guarantee: 'garantia de independência',
  defensive_pact: 'pacto defensivo',
  alliance: 'aliança',
  customs_union: 'união aduaneira',
};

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

const LEVEL_HINT: Record<string, string> = {
  confederation: 'Cada um mantém o governante; defesa e política externa passam a ser comuns.',
  personal_union: 'A mesma coroa nas duas casas; exige casamento dinástico ou uma casa sem herdeiro.',
  annex: 'O outro Estado deixa de existir e passa a fazer parte do seu.',
};

interface AgendaDraft {
  message: string;
  summary: string;
  question?: string;
  featureRequest?: FeatureRequestV;
  params: Record<string, unknown>;
  items: { label: string; ok: boolean; reason?: string; S?: number; T?: number }[];
  S: number;
  T: number;
  impossible: boolean;
  reason?: string;
}

function positionPt(S?: number, T?: number): string {
  if (S === undefined || T === undefined) return '';
  const gap = T - S;
  return gap <= 0 ? 'favorável' : gap <= 10 ? 'inclinado' : gap <= 25 ? 'relutante' : 'muito relutante';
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
  counterOffer?: { action: string; province?: string; price?: number; level?: string; terms?: string };
  /** spec 0.7.0 cmp-4: what each side promises if the deal is closed */
  commitments?: CommitmentV[];
}
type CommitmentV = { bound: 'player' | 'them'; text: string; months?: number; clauses: { on: string; target?: string; if?: unknown; then: unknown[]; text: string; breaks?: boolean }[] };
/** the watched act in words, for the commitments of a deal */
const ACT_WORDS: Record<string, string> = {
  autonomy_down: 'reduzir a autonomia',
  annex: 'anexar',
  war: 'declarar guerra',
  demand: 'fazer exigências',
  take_province: 'tomar províncias',
  break_treaty: 'romper um tratado',
  ally: 'aliar-se',
  support_movement: 'apoiar movimentos',
  insult: 'insultar',
  sphere: 'pôr na esfera',
  leave_bloc: 'sair do bloco',
  colonize: 'colonizar',
  deadline: 'não cumprir até o prazo',
};

interface CounterView {
  topic: DiploActionKind;
  params: Record<string, unknown>;
  label: string;
  S: number;
  T: number;
  ok: boolean;
  reason?: string;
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

/** spec 0.5.0 con-7: a screen (the Rise tab) opens the audience on a given agenda, e.g. integration by plebiscite */
type AudiencePreset = { topic: DiploActionKind; level?: 'confederation' | 'personal_union' | 'annex'; terms?: 'plebiscite' | 'title'; rung?: 'dominion' | 'protected' | 'protectorate' | 'vassal'; tribute?: number };
let audiencePreset: (AudiencePreset & { target: string }) | null = null;
export function presetAudience(target: string, p: AudiencePreset): void {
  audiencePreset = { target, ...p };
}
function takePreset(target: string): AudiencePreset | null {
  const p = audiencePreset && audiencePreset.target === target ? audiencePreset : null;
  audiencePreset = null;
  return p;
}

function AudienceChat(props: { target: string; name: string; interlocutors: { id: string; name?: string; role?: string }[]; canAudience?: { ok: boolean; reason: string }; onClose: () => void }) {
  const g = useGame();
  const { target } = props;
  const [preset] = useState(() => takePreset(target));
  // the conversation stays open until the end of the month, in the save (spec 0.5.0 ui-audiencias)
  const cv = useConversation(`dip:${target}`, { kind: 'diplomatic', who: props.interlocutors[0]?.name ?? props.name, where: props.name, target });
  const [topic, setTopic] = useConvField<DiploActionKind>(cv, 'topic', preset?.topic ?? 'alliance');
  const topics = useView((e) => e.audienceTopics(target), [target]);
  const [checks, setChecks] = useState<{ value: number; invalid?: string }[]>([]);
  const [character, setCharacter] = useConvField<string>(cv, 'character', '');
  const [base, setBase] = useState<{ S: number; T: number; parts: Record<string, number>; impossible?: boolean; reason?: string; room: { session: number; yearLeft: number } } | null>(null);
  const [session, setSession] = useConvField(cv, 'session', 0);
  const [history, setHistory] = useConvField<Msg[]>(cv, 'history', []);
  const [tags, setTags] = useConvField<string[]>(cv, 'tags', []);
  const [mood, setMood] = useConvField(cv, 'mood', 'neutral');
  const [reason, setReason] = useConvField(cv, 'reason', '');
  const [promise, setPromise] = useConvField<Reply['promiseDetected']>(cv, 'promise', undefined);
  const [cmts, setCmts] = useConvField<CommitmentV[]>(cv, 'commitments', []);
  const [notes, setNotes] = useConvField<NonNullable<Reply['memory']>>(cv, 'notes', []);
  const [text, setText] = useState('');
  const [sending, setSending] = useConvField(cv, 'sending', false);
  const [asks, setAsks] = useConvField<Concession[]>(cv, 'asks', []);
  const [chosen, setChosen] = useConvField<number[]>(cv, 'chosen', []);
  const [offer, setOffer] = useState<{ value: number; invalid?: string }>({ value: 0 });
  const [names, setNames] = useConvField<Record<string, string>>(cv, 'names', {});
  const [fr, setFr] = useConvField<{ fr: FeatureRequestV; asked: string } | null>(cv, 'fr', null);
  const [level, setLevel] = useConvField<'confederation' | 'personal_union' | 'annex'>(cv, 'level', preset?.level ?? 'confederation');
  const [terms, setTerms] = useConvField<'plebiscite' | 'title'>(cv, 'terms', preset?.terms ?? 'plebiscite');
  const [rung, setRung] = useConvField<'dominion' | 'protected' | 'protectorate' | 'vassal'>(cv, 'rung', 'dominion');
  const [tribute, setTribute] = useConvField(cv, 'tribute', 5);
  // a screen that opens the audience on an agenda wins over what the month's conversation had left open
  useEffect(() => {
    // (once, on opening)
    if (!preset) return;
    setTopic(preset.topic);
    if (preset.level) setLevel(preset.level);
    if (preset.terms) setTerms(preset.terms);
    if (preset.rung) setRung(preset.rung);
    if (preset.tribute !== undefined) setTribute(preset.tribute);
  }, []);
  const integration = useView((e) => (topic === 'integrate' ? e.integrationOptions(target) : Promise.resolve(undefined)), [target, topic]);
  const [agenda, setAgenda] = useConvField<AgendaDraft | null>(cv, 'agenda', null);
  const [agendaParams, setAgendaParams] = useConvField<Record<string, unknown> | null>(cv, 'agendaParams', null);
  const [framing, setFraming] = useConvField(cv, 'framing', false);
  const mobile = useIsMobile();
  const [sideOpen, setSideOpen] = useState(() => !history.length);
  const [counter, setCounter] = useConvField<CounterView | null>(cv, 'counter', null);
  const [taken, setTaken] = useConvField<CounterView | null>(cv, 'taken', null);
  const keepSession = useRef(false);
  const [province, setProvince] = useConvField(cv, 'province', '');
  const [price, setPrice] = useConvField(cv, 'price', 0);
  const firstTopic = useRef(true);
  const scroll = useRef<HTMLDivElement>(null);
  const cessions = useView((e) => (topic === 'buy_province' ? e.cessionOptions(target) : Promise.resolve([])), [target, topic]);
  const params: Record<string, unknown> = taken && taken.topic === topic
    ? taken.params
    : topic === 'buy_province'
      ? { province, price }
      : topic === 'request_independence'
        ? { price }
        : topic === 'integrate'
          ? { level, terms }
          : topic === 'offer_subjection'
            ? { rung, tribute: tribute / 100 }
            : topic === 'open_agenda'
            ? (agendaParams ?? agenda?.params ?? {})
            : {};
  const concessions = chosen.map((i) => asks[i]).filter(Boolean);

  useEffect(() => {
    if (!character && props.interlocutors[0]) setCharacter(props.interlocutors[0].id);
  }, [props.interlocutors, character]);
  // start on an agenda that can actually be discussed
  useEffect(() => {
    if (!topics || history.length) return;
    const cur = topics.find((t) => t.id === topic);
    if (!cur || !cur.ok) {
      const first = topics.find((t) => t.ok);
      if (first) setTopic(first.id);
    }
  }, [topics]);
  useEffect(() => {
    if (asks.length) g.engine.concessionsCheck(target, asks).then(setChecks);
    else setChecks([]);
  }, [g.engine, target, asks, g.rev]);
  useEffect(() => {
    if (topic === 'buy_province' && !province && cessions?.length) {
      const c = cessions.find((x) => !x.blocked) ?? cessions[0];
      setProvince(c.id);
      setPrice(c.price);
    }
  }, [topic, cessions, province]);
  useEffect(() => {
    g.engine.audienceScore(target, topic, params).then(setBase);
    // spec 0.6.1 imp-2: the rung and the tribute of "Entrar no seu império" move the position too
  }, [g.engine, target, topic, province, price, level, terms, rung, tribute, agendaParams, agenda, taken]);
  useEffect(() => {
    // a conversation resumed this month keeps what it had (the topic did not change, it was restored)
    if (firstTopic.current) {
      firstTopic.current = false;
      return;
    }
    // accepting their counter-offer keeps what was won in the conversation; a manual switch starts over
    if (keepSession.current) keepSession.current = false;
    else {
      setSession(0);
      setTaken(null);
    }
    setAgenda(null);
    setAgendaParams(null);
  }, [topic]);
  const acceptCounter = () => {
    if (!counter) return;
    // their own proposal: what was won in the conversation carries over, a bad start on the old agenda does not
    keepSession.current = counter.topic !== topic;
    if (session < 0) setSession(0);
    setTaken(counter);
    const cp = counter.params as { level?: typeof level; terms?: typeof terms; province?: string; price?: number };
    if (cp.level) setLevel(cp.level);
    if (cp.terms) setTerms(cp.terms);
    if (cp.province) setProvince(cp.province);
    if (cp.price !== undefined) setPrice(cp.price);
    setTopic(counter.topic);
    setAsks([]);
    setChosen([]);
    setCounter(null);
  };
  useEffect(() => {
    if (!integration || history.length) return;
    const cur = integration.levels.find((l) => l.level === level);
    if (!cur?.ok) {
      const first = integration.levels.find((l) => l.ok);
      if (first) setLevel(first.level);
    }
    if (level === 'annex') {
      const t = integration.levels.find((l) => l.level === 'annex')?.terms?.find((x) => x.terms === terms);
      if (t && !t.ok) setTerms(terms === 'plebiscite' ? 'title' : 'plebiscite');
    }
  }, [integration, level]);
  useEffect(() => {
    g.engine.concessionsValue(target, concessions).then(setOffer);
  }, [g.engine, target, chosen, asks]);
  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [history]);

  const whoNow = props.interlocutors.find((i) => i.id === character)?.name;
  useConvNames(cv, whoNow, props.name);
  const model = useModel('audience', 'claude-sonnet-5-5');
  const setModel = useSetModel();
  const req = useLlmRequest();
  const inflight = useRef<Promise<void> | null>(null);
  const routineModel = useModel('routine', 'claude-haiku-4-5');
  /** Open agenda, first step: the secretary frames the player's words as a package (the engine judges it). */
  const frame = async (message: string) => {
    setFraming(true);
    const signal = req.start();
    try {
      const context = await g.engine.audienceContext(target, 'open_agenda', character, {});
      const menu = await g.engine.agendaMenu(target);
      setNames(Object.fromEntries([...context.playerProvinces, ...context.provinces].map((p) => [p.id, p.name])));
      const { data: f, id } = await g.aiFetch<{ summary: string; asks: Parameters<typeof g.engine.agendaPreview>[1]; question?: string; featureRequest?: FeatureRequestV }>({
        fn: 'audience.frame',
        url: '/api/llm/audience/frame',
        body: { context, message, menu, model: routineModel },
        signal,
        prompt: message,
        target,
        topic: 'open_agenda',
      });
      const preview = await g.engine.agendaPreview(target, f.asks ?? []);
      g.patchAi(id, { reply: [f.summary, f.question].filter(Boolean).join(' — '), result: preview.impossible ? `pauta impossível: ${preview.reason}` : `pauta ${preview.items.map((i) => i.label).join(' + ')} (${preview.S}/${preview.T})` });
      setAgenda({ message, summary: f.summary, question: f.question, featureRequest: f.featureRequest, ...preview });
    } catch (e) {
      setText(message);
      if (!isAbort(e)) g.toast(`Não foi possível montar a pauta: ${(e as Error).message}`, 'bad');
    } finally {
      req.done();
      setFraming(false);
    }
  };
  const send = (again?: { text: string; model: string }) => {
    const message = (again?.text ?? text).trim();
    if (!message || inflight.current) return;
    if (topic === 'open_agenda' && !agendaParams && !again) {
      setText('');
      inflight.current = frame(message).finally(() => (inflight.current = null));
      return;
    }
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
    cv.conv.patch(cv.id, (c) => ({ ...c, awaiting: true }));
    const signal = req.start();
    setText('');
    const prior = history;
    const h = [...prior, { who: 'me' as const, text: message }];
    setHistory(h);
    try {
      // the engine builds the prompt context deterministically; the server only returns an inclination
      // spec 0.10.0 llm-3: the map facts no longer travel with the request; the model asks the engine (tools)
      const context = await g.engine.audienceContext(target, topic, character, params, g.llm.mode === 'claude-cli');
      if (modelOverride) context.model = modelOverride as never;
      setNames(Object.fromEntries([...context.playerProvinces, ...context.provinces].map((p) => [p.id, p.name])));
      const { data: rep, id: logId } = await g.aiFetch<Reply>({
        fn: 'audience',
        url: '/api/llm/audience',
        body: { context, history: prior, message, mood },
        signal,
        prompt: message,
        target,
        topic,
        tools: ['estado', 'provincia', 'relacoes', 'guerras', 'regiao', 'personagens', 'historia', 'rankings', 'vontade_de_entrar'],
      });
      const cl = await g.engine.clampAudienceReply(target, topic, rep.delta, rep.argumentTags ?? [], session);
      g.patchAi(logId, {
        reply: rep.reply,
        result: `inclinação ${rep.delta >= 0 ? '+' : ''}${rep.delta} → ${cl.delta >= 0 ? '+' : ''}${cl.delta} pelo motor${cl.repeated ? ' (argumento repetido)' : ''}; humor ${rep.mood}${rep.asks?.length ? `; pedidos: ${rep.asks.length}` : ''}${rep.counterOffer ? `; contraproposta: ${rep.counterOffer.action}` : ''}`,
      });
      setSession((s) => s + cl.delta);
      setTags((t) => [...new Set([...t, ...(rep.argumentTags ?? [])])]);
      setMood(rep.mood);
      setReason(cl.repeated ? 'Ele já ouviu esse argumento.' : rep.reason);
      if (rep.promiseDetected) setPromise(rep.promiseDetected);
      if (rep.commitments?.length) setCmts(rep.commitments.slice(0, 2));
      if (rep.asks?.length) {
        setAsks(rep.asks.filter((a) => !(rep.counterOffer && a.kind === 'treaty' && a.type === rep.counterOffer.action)).slice(0, 4));
        setChosen([]);
      }
      if (rep.memory?.length) setNotes((n) => [...n, ...rep.memory!].slice(-4));
      setHistory([...h, { who: 'them', text: await g.engine.humanizeIds(rep.reply) }]);
      // the answer came with the audience closed: a notice in the period's voice (ui-audiencias)
      if (!cv.conv.mounted(cv.id)) {
        const who = cv.conv.get(cv.id)?.who ?? props.name;
        cv.conv.patch(cv.id, (c) => ({ ...c, unread: true }));
        g.toast(`${who} aguarda sua réplica.`, 'neutral', { label: 'Retomar', run: () => g.openAudience(target) });
      }
      if (mobile && prior.length === 0) setSideOpen(false);
      setFr(rep.featureRequest ? { fr: rep.featureRequest, asked: message } : null);
      const co = rep.counterOffer ? await g.engine.counterOffer(target, rep.counterOffer) : null;
      setCounter(co && !(taken && co.topic === taken.topic) ? (co as CounterView) : null);
    } catch (e) {
      setHistory(prior);
      setText(message);
      if (!isAbort(e)) g.toast(`A conversa falhou: ${(e as Error).message}`, 'bad');
    } finally {
      cv.conv.patch(cv.id, (c) => ({ ...c, awaiting: false }));
      req.done();
      setSending(false);
    }
  };
  const apply = async (conclude: boolean) => {
    const r = await applyNow(conclude);
    g.logAi({ fn: 'audience.close', outcome: 'ok', target, topic, result: `${conclude ? 'fechar acordo' : 'encerrar'}: ${r.text}${concessions.length && conclude ? ` (contrapartidas: ${concessions.length})` : ''}` });
    return r;
  };
  const applyAction = (conclude: boolean): PlayerAction => ({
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
      commitments: conclude && cmts.length ? (cmts as never) : undefined,
    });
  const applyNow = (conclude: boolean) => g.act(applyAction(conclude));
  // what the month's end does with this conversation if the player never closes it ("Encerrar o mês")
  const endKey = JSON.stringify(history.length ? applyAction(false) : null);
  useEffect(() => {
    if (history.length) cv.conv.patch(cv.id, (c) => ({ ...c, data: { ...c.data, endAction: JSON.parse(endKey) } }));
  }, [endKey]);
  /** "Sair": the audience stays open until the end of the month */
  const leave = () => props.onClose();
  const end = async () => {
    if (history.length) {
      await apply(false);
      cv.conv.patch(cv.id, (c) => ({ ...c, status: 'closed', outcome: 'terminou sem acordo' }));
    }
    props.onClose();
  };
  // closing the deal turns the conversation into a treaty (or a refusal): the engine checks S ≥ T
  const close = async () => {
    const r = await apply(true);
    cv.conv.patch(cv.id, (c) => ({ ...c, status: 'closed', outcome: r.ok ? r.text.replace(/\.$/, '').slice(0, 90) : 'sem acordo: não fechou' }));
    props.onClose();
  };
  const total = base ? base.S + session + offer.value : 0;
  // what the conversation itself can still add (session band ±15, yearly band +25 per topic)
  const reach = base ? Math.max(0, Math.min(base.room.session - Math.max(0, session), base.room.yearLeft - Math.max(0, session))) : 0;
  const canClose = !!base && !base.impossible && !offer.invalid && total >= base.T;
  const whyNot = !base
    ? ''
    : base.impossible
      ? 'Esta pauta está fora de cogitação; escolha outra antes de começar a conversa.'
      : offer.invalid
        ? `Contrapartida impossível: ${offer.invalid}.`
        : total < base.T
          ? reach < base.T - total
            ? `Faltam ${base.T - total} pontos, e a conversa sozinha rende no máximo mais ${reach} ${base.room.yearLeft < base.room.session ? 'neste ano' : 'nesta audiência'}. Para chegar lá: ofereça contrapartidas, melhore as relações antes ou tente uma pauta mais fácil.`
            : `Faltam ${base.T - total} pontos: convença mais${asks.length ? ' ou marque contrapartidas' : ''}.`
          : '';
  const who = props.interlocutors.find((i) => i.id === character);
  return (
    <Modal title={`Audiência com ${props.name}`} onClose={leave} wide className="audience">
      {history.length > 0 && (
        <button className="link small aud-leave" onClick={leave}>
          ‹ Sair · a audiência fica aberta até o fim de {g.views.top.date.split(' ')[0]}
        </button>
      )}
      {props.canAudience && !props.canAudience.ok ? (
        <p className="neg">{props.canAudience.reason}.</p>
      ) : (
        <div className="aud-grid">
          <details className={`aud-side-wrap ${history.length ? 'started' : ''}`} open={!mobile || sideOpen} onToggle={(e) => setSideOpen((e.target as HTMLDetailsElement).open)}>
            <summary className="aud-summary">
              {TOPIC_PT[topic] ?? topic} · {base?.impossible ? 'fora de cogitação' : base ? `${Math.round(base.S + session + offer.value)}/${base.T}` : '…'} · humor {MOOD_PT[mood] ?? mood}
              {asks.length ? ` · ${asks.length} pedido${asks.length > 1 ? 's' : ''}` : ''}
              {counter ? ' · contraproposta' : ''}
            </summary>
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
              <select value={topic} onChange={(e) => setTopic(e.target.value as DiploActionKind)} disabled={sending || framing} title={history.length ? 'Trocar de pauta no meio da conversa zera o convencimento acumulado' : undefined}>
                {(topics ?? []).map((t) => (
                  <option key={t.id} value={t.id} disabled={!t.ok}>
                    {TOPIC_PT[t.id] ?? t.id}
                    {t.ok ? '' : ' — indisponível'}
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
            {topic === 'integrate' && integration && (
              <>
                <label className="field">
                  <span>Forma</span>
                  <select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} disabled={sending}>
                    {integration.levels.map((l) => (
                      <option key={l.level} value={l.level} disabled={!l.ok}>
                        {l.label}
                        {l.ok ? '' : ' — indisponível'}
                      </option>
                    ))}
                  </select>
                </label>
                <p className="small quiet">{LEVEL_HINT[level]}</p>
                {level === 'annex' && (
                  <label className="field">
                    <span>Termos</span>
                    <select value={terms} onChange={(e) => setTerms(e.target.value as typeof terms)} disabled={sending}>
                      {(integration.levels.find((l) => l.level === 'annex')?.terms ?? []).map((t) => (
                        <option key={t.terms} value={t.terms} disabled={!t.ok}>
                          {t.terms === 'plebiscite' ? 'Plebiscito (o povo decide; pode rejeitar)' : `Abdicação com título e renda (${integration.cost})`}
                          {t.ok ? '' : ' — indisponível'}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {integration.concerns.length > 0 && (
                  <p className="small">
                    <Icon name="war" /> <b>Reação provável:</b> {integration.concerns.map((c) => `${c.name} (${c.why})`).join('; ')}.
                  </p>
                )}
              </>
            )}
            {topic === 'offer_subjection' && (
              <>
                <label className="field">
                  <span>Degrau</span>
                  <select value={rung} onChange={(e) => setRung(e.target.value as typeof rung)} disabled={sending}>
                    <option value="dominion">Domínio (governo e política externa próprios)</option>
                    <option value="protected">Principado protegido</option>
                    <option value="protectorate">Protetorado</option>
                    <option value="vassal">Vassalo (sem política própria)</option>
                  </select>
                </label>
                <label className="field">
                  <span>Tributo: {tribute}% da renda deles</span>
                  <input type="range" min={0} max={50} value={tribute} onChange={(e) => setTribute(Number(e.target.value))} disabled={sending} aria-label="Tributo" />
                </label>
              </>
            )}
            {topic === 'open_agenda' && !agenda && <p className="small quiet">Diga com suas palavras o que quer propor. O secretário transforma isso numa pauta formal, que você confere antes da conversa.</p>}
            {topic === 'open_agenda' && agenda && (
              <div className={`agenda-card ${agendaParams ? 'on' : ''}`}>
                <p className="small">
                  <b>Pauta:</b> {agenda.summary}
                </p>
                {agenda.question && <p className="small quiet">Secretário: {agenda.question}</p>}
                <ul>
                  {agenda.items.map((it, i) => (
                    <li key={i} className={`small ${it.ok ? '' : 'neg'}`}>
                      <Icon name={it.ok ? 'done' : 'break'} /> {it.label.charAt(0).toUpperCase() + it.label.slice(1)}
                      {it.ok ? <span className="quiet"> ({positionPt(it.S, it.T)})</span> : <span> — {it.reason}</span>}
                    </li>
                  ))}
                </ul>
                {agenda.featureRequest && <FeatureRequestNote fr={agenda.featureRequest} source="audience.frame" playerText={agenda.message} />}
                {!agendaParams && (
                  <div className="row gap">
                    <button
                      className="btn small primary"
                      disabled={!agenda.items.length || agenda.impossible}
                      title={agenda.impossible ? (agenda.reason ?? 'Pauta impossível: reformule') : undefined}
                      onClick={() => {
                        setAgendaParams(agenda.params);
                        send({ text: agenda.message, model });
                      }}
                    >
                      Negociar esta pauta
                    </button>
                    <button className="btn small ghost" onClick={() => (setText(agenda.message), setAgenda(null))}>
                      Reformular
                    </button>
                  </div>
                )}
              </div>
            )}
            {(topic === 'buy_province' || topic === 'request_independence') && (
              <label className="field">
                <span>{topic === 'buy_province' ? 'Oferta' : 'Indenização que você paga'}</span>
                <input type="number" min={0} step={5} value={price} onChange={(e) => setPrice(Math.max(0, Number(e.target.value) || 0))} />
              </label>
            )}
            {base?.impossible && <p className="small neg">Fora de cogitação: {base.reason ?? 'inegociável.'}</p>}
            {base && !base.impossible && <STBar S={base.S + session + offer.value} T={base.T} parts={{ ...base.parts, ...(offer.value ? { contrapartidas: offer.value } : {}) }} label={session ? `sessão ${session > 0 ? '+' : ''}${session}` : undefined} />}
            {fr && <FeatureRequestNote key={fr.asked} fr={fr.fr} source="audience" playerText={fr.asked} />}
            {counter && (
              <div className="counter-card">
                <p className="small">
                  <Icon name="handshake" /> <b>Contraproposta:</b> {counter.label.charAt(0).toUpperCase() + counter.label.slice(1)}
                  {counter.ok ? <span className="quiet"> — posição {counter.S}/{counter.T}{counter.S >= counter.T ? ', aceitaria agora' : ''}</span> : <span className="neg"> — {counter.reason}</span>}
                </p>
                {counter.ok && (
                  <button className="btn small" onClick={acceptCounter} disabled={sending}>
                    Aceitar contraproposta
                  </button>
                )}
              </div>
            )}
            {taken && taken.topic === topic && <p className="small quiet">Pauta trocada pela contraproposta deles: o que a conversa conquistou foi mantido, o que perdeu na pauta anterior, não.</p>}
            {asks.length > 0 && (
              <div className="asks">
                <p className="small">
                  <b>O que pedem em troca</b> (entra só se o acordo for fechado):
                </p>
                {asks.map((a, i) => {
                  const bad = checks[i]?.invalid;
                  return (
                    <label key={i} className={`small check ${bad ? 'ask-bad' : ''}`} title={bad ? `Não dá para conceder: ${bad}` : undefined}>
                      <input type="checkbox" disabled={!!bad} checked={!bad && chosen.includes(i)} onChange={(e) => setChosen((c) => (e.target.checked ? [...c, i] : c.filter((x) => x !== i)))} />{' '}
                      <span className={bad ? 'struck' : ''}>{askLabel(a, names)}</span>
                      {!bad && checks[i]?.value ? <span className="quiet"> (+{checks[i].value})</span> : null}
                      {bad && <span className="quiet"> — {bad}</span>}
                    </label>
                  );
                })}
                {offer.invalid && <p className="small neg">{offer.invalid}</p>}
              </div>
            )}
            {reason && <p className="small quiet">{reason}</p>}
            {promise && <p className="small">Promessa registrada: {promise.summary}</p>}
            {cmts.length > 0 && (
              <div className="aud-cmts small">
                <b>Se fecharem o acordo, fica o compromisso:</b>
                {cmts.map((c, i) => (
                  <div key={i} className="aud-cmt">
                    <span>
                      <Icon name="treaty" /> {c.bound === 'player' ? 'Você' : props.name}: {c.text}
                    </span>
                    <ul>
                      {c.clauses.map((cl, j) => (
                        <li key={j} className="quiet">
                          se {c.bound === 'player' ? 'você' : props.name} {ACT_WORDS[cl.on] ?? cl.on}: {cl.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
            <Consult target={target} name={props.name} base={base} total={base ? base.S + session + offer.value : 0} asks={asks.map((a) => askLabel(a, names))} onOpen={() => (leave(), g.setPanel({ kind: 'state', id: target }))} />
          </div>
          </details>
          <div className="aud-chat">
            <div className="msgs" ref={scroll}>
              {history.length === 0 && <p className="quiet small">Apresente seus argumentos. Argumentos repetidos não convencem ninguém.</p>}
              {history.map((m, i) => (
                <p key={i} className={`msg ${m.who}`}>
                  {m.text}
                </p>
              ))}
              {framing && (
                <div className="msg them quiet">
                  O secretário redige a pauta…
                  <SlowNotice elapsed={req.elapsed} model={routineModel} onCancel={req.cancel} onFaster={() => undefined} />
                </div>
              )}
              {sending && (
                <div className="msg them quiet">
                  …
                  <SlowNotice elapsed={req.elapsed} model={model} onCancel={req.cancel} onFaster={retryFaster} />
                </div>
              )}
            </div>
            <div className="aud-bottom">
            <div className="aud-compose">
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
                placeholder={topic === 'open_agenda' && !agendaParams ? 'O que você quer propor?' : 'Fale com o enviado…'}
                disabled={sending || framing}
              />
              <button className="btn small primary" onClick={() => send()} disabled={sending || framing || !text.trim()}>
                {topic === 'open_agenda' && !agendaParams ? 'Montar a pauta' : 'Enviar'}
              </button>
            </div>
            <div className="row gap wrap aud-actions">
              <button className="btn small primary" onClick={close} disabled={!canClose || sending} title={canClose ? 'O motor confere a posição contra o limiar e aplica o acordo' : whyNot}>
                Fechar acordo{offer.value ? ' com contrapartidas' : ''}
              </button>
              <button className="btn small" onClick={end}>
                Encerrar sem acordo
              </button>
            </div>
            {whyNot && (history.length > 0 || (!!base && !base.impossible && reach < base.T - total)) && <p className="small quiet">{whyNot}</p>}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/** "Consultar" (spec 0.5.0 ui-audiencias): the numbers that weigh in the room, without leaving it */
function Consult(props: { target: string; name: string; base: { S: number; T: number; impossible?: boolean } | null; total: number; asks: string[]; onOpen: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="consult" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary className="small">
        <b>Consultar</b>
      </summary>
      {open && <ConsultBody {...props} />}
    </details>
  );
}

function ConsultBody(props: { target: string; name: string; base: { S: number; T: number; impossible?: boolean } | null; total: number; asks: string[]; onOpen: () => void }) {
  const g = useGame();
  const them = useView((e) => e.stateInfo(props.target), [props.target]);
  const me = useView((e) => e.stateInfo(g.views.top.player), []);
  if (!them) return <p className="small quiet">Abrindo os papéis…</p>;
  const treaties = them.treaties.filter((t) => t.members.includes(g.views.top.name)).map((t) => t.typeName.toLowerCase());
  const wants = props.asks.length ? props.asks.join('; ') : them.ambition ? them.ambition.title : (them.attitudeWhy ?? '').toString() || 'nada declarado';
  const b = props.base;
  return (
    <div className="consult-body">
      <div className="kv">
        <span>Relações</span>
        <span className="num">
          {them.relation}
          {them.attitude ? `, ${them.attitude}` : ''}
        </span>
        <span>Forças (terra)</span>
        <span className="num">
          {me ? n0(me.army.strength) : '…'} × {n0(them.army.strength)}
        </span>
        <span>Tratados</span>
        <span className="num">{treaties.length ? treaties.join(', ') : 'nenhum'}</span>
        <span>O que ele quer</span>
        <span className="num">{wants}</span>
        <span>Chance hoje</span>
        <span className="num">{!b ? '…' : b.impossible ? 'fora de cogitação' : `${positionPt(props.total, b.T)}, ${Math.round(props.total)}/${b.T}`}</span>
      </div>
      <button className="link small" onClick={props.onOpen}>
        Abrir o painel de {props.name}
      </button>
    </div>
  );
}
