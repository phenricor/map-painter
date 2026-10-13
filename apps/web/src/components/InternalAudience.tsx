// Internal audience (docs/03 § 3.7.6): talk with a party or interest-group leader. The engine owns the menu (what can
// be asked and offered, and what each is worth); the LLM plays the leader and may suggest a deal from that menu; the
// player confirms. Without the AI server, the deal table alone works.
import { useEffect, useRef, useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { Accordion, Modal } from './ui';
import { Icon } from './icons';
import { isAbort, useLlmRequest } from './ModelPicker';
import { useConvField, useConvNames, useConversation } from '../game/useConversation';

interface Reply {
  reply: string;
  mood: string;
  deal?: { ask: string; offers: string[] };
}
const MOOD_PT: Record<string, string> = { warm: 'caloroso', cordial: 'cordial', neutral: 'neutro', cold: 'frio', irritated: 'irritado' };

export function InternalAudience(props: { with: { party?: string; group?: string }; initial?: { ask?: string; offers?: string[] }; onClose: () => void }) {
  const g = useGame();
  const w = props.with;
  // kept until the end of the month, like the diplomatic audiences (spec 0.5.0 ui-audiencias)
  const cv = useConversation(`int:${w.party ?? ''}:${w.group ?? ''}`, { kind: 'internal', who: 'O líder', where: w.party ?? w.group ?? '', with: w });
  const [mood, setMood] = useConvField(cv, 'mood', 'neutral');
  // the leader's validated mood moves the price once per audience (spec 0.5.0 pol-11); only with the AI online
  const priced = g.llm.online && mood !== 'neutral' ? mood : undefined;
  const menu = useView((e) => e.dealMenu(w, priced), [w.party, w.group, priced]);
  useConvNames(cv, menu ? (menu.who.leader ?? menu.who.name) : undefined, menu?.who.name);
  const [ask, setAsk] = useConvField<string>(cv, 'ask', props.initial?.ask ?? '');
  const [offers, setOffers] = useConvField<string[]>(cv, 'offers', props.initial?.offers?.slice(0, 4) ?? []);
  const [check, setCheck] = useState<{ ok: boolean; offered: number; needed: number; invalid?: string; neededBase?: number; parts?: Record<string, number>; suggest?: string } | null>(null);
  const [history, setHistory] = useConvField<{ who: 'me' | 'them'; text: string }[]>(cv, 'history', []);
  const [text, setText] = useState('');
  const [sending, setSending] = useConvField(cv, 'sending', false);
  const [closing, setClosing] = useState(false);
  const req = useLlmRequest();
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ask) return setCheck(null);
    g.engine.dealCheck({ ...w, ask, offers, mood: priced }).then(setCheck);
  }, [ask, offers.join(','), g.rev, priced]);
  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [history.length]);
  if (!menu) return null;
  const toggle = (id: string) => setOffers((o) => (o.includes(id) ? o.filter((x) => x !== id) : o.length >= 4 ? o : [...o, id]));
  const send = async () => {
    const message = text.trim();
    if (!message) return;
    setSending(true);
    setText('');
    const prior = history;
    setHistory([...prior, { who: 'me', text: message }]);
    const signal = req.start();
    cv.conv.patch(cv.id, (c) => ({ ...c, awaiting: true }));
    try {
      const context = await g.engine.politicsAudienceContext(w);
      const { data } = await g.aiFetch<Reply>({ fn: 'politics.audience', url: '/api/llm/politics', body: { context, history: prior, message, mood }, signal, prompt: message, target: menu.who.id });
      setHistory([...prior, { who: 'me', text: message }, { who: 'them', text: data.reply }]);
      if (!cv.conv.mounted(cv.id)) {
        cv.conv.patch(cv.id, (c) => ({ ...c, unread: true }));
        g.toast(`${menu.who.leader ?? menu.who.name} espera sua oferta.`, 'neutral', { label: 'Retomar', run: () => g.openInternal({ with: w }) });
      }
      setMood(data.mood);
      if (data.deal) {
        setAsk(data.deal.ask);
        setOffers(data.deal.offers.slice(0, 4));
      }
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
  const close = async () => {
    if (!ask) return;
    setClosing(true);
    const leader = menu.who.leader;
    const r = await g.act({ type: 'politics.deal', ...w, ask, offers, summary: menu.asks.find((a) => a.id === ask)?.label, ...(priced ? { mood: priced } : {}) });
    setClosing(false);
    setHistory((h) => [...h, { who: 'them', text: r.ok ? `${leader ?? menu.who.name}: “Temos um acordo.”` : r.text }]);
    if (r.ok) {
      cv.conv.patch(cv.id, (c) => ({ ...c, status: 'closed', outcome: `acordo: ${menu.asks.find((a) => a.id === ask)?.label ?? 'fechado'}`.slice(0, 90) }));
      setAsk('');
      setOffers([]);
    }
  };
  return (
    <Modal title={`Audiência: ${menu.who.leader ?? menu.who.name}`} onClose={props.onClose} wide className="internal-audience">
      <p className="small quiet">
        {menu.who.name} · confiança {menu.who.trust}
        {mood !== 'neutral' ? ` · humor ${MOOD_PT[mood] ?? mood}` : ''}. Um acordo com o mesmo líder só se repete depois de 6 meses; recusar não custa nada.
      </p>
      {g.llm.online ? (
        <div className="ia-chat" ref={scroll}>
          {history.length === 0 && <p className="small quiet">Fale com {menu.who.leader ?? 'o líder'}: o que você quer, o que pode dar. Ele pode propor um acordo, e você confirma abaixo.</p>}
          {history.map((m, i) => (
            <p key={i} className={`ia-msg ${m.who}`}>
              {m.text}
            </p>
          ))}
        </div>
      ) : (
        <p className="small quiet">O servidor de IA está fora: negocie pela mesa abaixo.</p>
      )}
      {g.llm.online && (
        <div className="row gap ia-input">
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="O que você diz…" aria-label="Mensagem" disabled={sending} />
          <button className="btn primary" disabled={sending || !text.trim()} onClick={() => void send()}>
            {sending ? '…' : 'Falar'}
          </button>
        </div>
      )}
      {/* 0.17.1 v-acordo: the will against what is needed, what is missing and the cheapest offer that closes it */}
      {check && !check.invalid && (
        <div className={`pl-deal ${check.ok ? 'ok' : ''}`}>
          <span className="pl-deal-row">
            <b>{check.ok ? 'Aceitam' : 'Ainda não aceitam'}</b>
            <span className="num">
              <b>{check.offered}</b> / {check.needed}
            </span>
          </span>
          <span className="pl-meter-bar" aria-hidden>
            <span className={check.ok ? 'ok' : 'warm'} style={{ width: `${Math.max(2, Math.min(100, (check.offered / Math.max(1, check.needed)) * 100))}%` }} />
          </span>
          {!check.ok && (
            <span className="pl-deal-row small">
              <span>
                Falta {check.needed - check.offered}.{check.suggest ? ` ${menu.offers.find((o) => o.id === check.suggest)?.label ?? ''} fecharia.` : ''}
              </span>
              {check.suggest && offers.length < 4 && (
                <button className="btn small" onClick={() => toggle(check.suggest!)}>
                  + oferecer
                </button>
              )}
            </span>
          )}
          {check.parts && Object.keys(check.parts).length > 0 && (
            <Accordion summary={<span className="small">Por que o saldo é {check.offered - check.needed > 0 ? '+' : check.offered < check.needed ? '−' : ''}{Math.abs(check.offered - check.needed)}</span>}>
              <ul className="pl-ol small">
                {Object.entries(check.parts).map(([k, n]) => (
                  <li key={k}>
                    <span />
                    <span>{k}</span>
                    <b className={`num ${n > 0 ? 'pos' : n < 0 ? 'neg' : ''}`}>
                      {n > 0 ? '+' : n < 0 ? '−' : ''}
                      {Math.abs(n)}
                    </b>
                  </li>
                ))}
              </ul>
            </Accordion>
          )}
        </div>
      )}
      <div className="ia-table">
        <div>
          <h5>O que você pede</h5>
          <ul className="ia-opts">
            {menu.asks.map((a) => (
              <li key={a.id}>
                <label className={`term ${ask === a.id ? 'on' : ''}`}>
                  <input type="radio" name="ask" checked={ask === a.id} onChange={() => setAsk(a.id)} />
                  <span className="term-label">{a.label}</span>
                  <span className="term-cost">{Math.round(a.points * menu.factor)}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h5>O que você oferece (até 4)</h5>
          <ul className="ia-opts">
            {menu.offers.map((o) => (
              <li key={o.id}>
                <label className={`term ${offers.includes(o.id) ? 'on' : ''} ${o.invalid ? 'off' : ''}`}>
                  <input type="checkbox" checked={offers.includes(o.id)} disabled={!!o.invalid} onChange={() => toggle(o.id)} />
                  <span className="term-label">
                    {o.label}
                    {o.invalid && <span className="small quiet"> · {o.invalid}</span>}
                  </span>
                  <span className="term-cost">{o.points}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="row gap wrap ia-foot">
        {check && (
          <span className={`small ${check.ok ? 'pos' : 'neg'}`}>
            <Icon name={check.ok ? 'done' : 'break'} /> {check.invalid ?? `Oferta ${check.offered} de ${check.needed} — ${check.ok ? 'fecha' : 'não fecha'}`}
          </span>
        )}
        {check && !check.invalid && check.neededBase !== undefined && check.neededBase !== check.needed && (
          <span className={`small ia-mood ${check.needed < check.neededBase ? 'pos' : 'neg'}`}>
            O tom {MOOD_PT[mood] ?? mood} da conversa {check.needed < check.neededBase ? 'barateou' : 'encareceu'} o preço em {Math.abs(menu.mood?.pct ?? 0)}% ({check.neededBase} → {check.needed}).
          </span>
        )}
        <button className="btn primary" disabled={!ask || closing || !check || !check.ok} onClick={() => void close()}>
          {check && !check.ok && !check.invalid ? `Faltam ${check.needed - check.offered} para fechar` : 'Propor o acordo'}
        </button>
        <span className="small quiet">Só o acordo fechado conta para a espera de 6 meses.</span>
      </div>
    </Modal>
  );
}
