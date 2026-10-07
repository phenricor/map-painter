import { useEffect, useRef, useState } from 'react';
import type { DiploActionKind } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { ROLE_PT } from '../lib/format';
import { Modal, STBar } from './ui';

const TOPICS: { id: DiploActionKind; label: string }[] = [
  { id: 'alliance', label: 'Aliança' },
  { id: 'defensive_pact', label: 'Pacto defensivo' },
  { id: 'non_aggression', label: 'Não agressão' },
  { id: 'military_access', label: 'Acesso militar' },
  { id: 'customs_union', label: 'União aduaneira' },
  { id: 'dynastic_marriage', label: 'Casamento dinástico' },
  { id: 'guarantee', label: 'Garantia de independência' },
  { id: 'join_war', label: 'Entrar na guerra' },
];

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
  asks: unknown[];
  promiseDetected?: { summary: string; condition?: unknown };
  memory?: { scope: string; text: string }[];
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
  const [base, setBase] = useState<{ S: number; T: number; parts: Record<string, number> } | null>(null);
  const [session, setSession] = useState(0);
  const [history, setHistory] = useState<Msg[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [mood, setMood] = useState('neutral');
  const [reason, setReason] = useState('');
  const [promise, setPromise] = useState<Reply['promiseDetected']>();
  const [notes, setNotes] = useState<NonNullable<Reply['memory']>>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!character && props.interlocutors[0]) setCharacter(props.interlocutors[0].id);
  }, [props.interlocutors, character]);
  useEffect(() => {
    g.engine.audienceScore(target, topic).then(setBase);
    setSession(0);
  }, [g.engine, target, topic]);
  useEffect(() => {
    scroll.current?.scrollTo({ top: scroll.current.scrollHeight });
  }, [history]);

  const send = async () => {
    const message = text.trim();
    if (!message) return;
    setSending(true);
    setText('');
    const h = [...history, { who: 'me' as const, text: message }];
    setHistory(h);
    try {
      // the engine builds the prompt context deterministically; the server only returns an inclination
      const context = await g.engine.audienceContext(target, topic, character);
      const r = await fetch('/api/llm/audience', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mp-game': g.views.top.player },
        body: JSON.stringify({ context, history, message, mood }),
      });
      if (!r.ok) throw new Error(`servidor respondeu ${r.status}`);
      const rep = (await r.json()) as Reply;
      const cl = await g.engine.clampAudienceReply(target, topic, rep.delta, rep.argumentTags ?? [], session);
      setSession((s) => s + cl.delta);
      setTags((t) => [...new Set([...t, ...(rep.argumentTags ?? [])])]);
      setMood(rep.mood);
      setReason(cl.repeated ? 'Ele já ouviu esse argumento.' : rep.reason);
      if (rep.promiseDetected) setPromise(rep.promiseDetected);
      if (rep.memory?.length) setNotes((n) => [...n, ...rep.memory!].slice(-4));
      setHistory([...h, { who: 'them', text: rep.reply }]);
    } catch (e) {
      g.toast(`A conversa falhou: ${(e as Error).message}`, 'bad');
    } finally {
      setSending(false);
    }
  };
  const end = async () => {
    if (history.length) {
      await g.act({ type: 'audience.apply', target, topic, delta: session, argumentTags: tags, promise: promise as never, mood, characterId: character || undefined, memory: notes.length ? notes : undefined });
    }
    props.onClose();
  };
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
            <label className="field">
              <span>Pauta</span>
              <select value={topic} onChange={(e) => setTopic(e.target.value as DiploActionKind)}>
                {TOPICS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </label>
            {base && <STBar S={base.S + session} T={base.T} parts={base.parts} label={session ? `sessão ${session > 0 ? '+' : ''}${session}` : undefined} />}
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
              {sending && <p className="msg them quiet">…</p>}
            </div>
            <div className="row gap">
              <textarea
                rows={2}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
                placeholder="Fale com o enviado…"
                disabled={sending}
              />
              <button className="btn small primary" onClick={send} disabled={sending || !text.trim()}>
                Enviar
              </button>
            </div>
            <button className="btn small" onClick={end}>
              Encerrar
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
