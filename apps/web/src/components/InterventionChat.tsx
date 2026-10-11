// Conversational intervention (docs/DECISIONS.md "Intervenção conversada"): the player asks in words, the
// Director proposes a decree (editor operations) or a nudge (capped effects) with a narration and up to 2
// consequences; the engine previews every item; the player unticks what they don't want, confirms each
// consequence, and applies. Nothing changes until "Aplicar".
import { useEffect, useRef, useState } from 'react';
import type { EditorOp, MemoryNoteInput } from '@mp/shared';
import { useGame } from '../game/GameContext';
import { advisorEstimate } from '../lib/llmCost';
import { FeatureRequestNote, type FeatureRequestV } from './FeatureRequest';
import { ModelPicker, SlowNotice, isAbort, useLlmRequest, useModel, useSetModel } from './ModelPicker';

type Mode = 'nudge' | 'decree';
type Msg = { who: 'player' | 'director'; text: string };
interface Reply {
  reply: string;
  question: boolean;
  ops: EditorOp[];
  effects: unknown[];
  narration: string;
  consequences: unknown[];
  memory?: MemoryNoteInput[];
  featureRequest?: FeatureRequestV;
}
type Preview = Awaited<ReturnType<ReturnType<typeof useGame>['engine']['interventionPreview']>>;
interface Proposal {
  requestId: string;
  mode: Mode;
  request: string;
  reply: Reply;
  preview: Preview;
}

const MODE_HELP: Record<Mode, string> = {
  nudge: 'Empurrão: cria as condições (movimentos, agitação, relações, personagens, eventos) e o mundo decide se acontece.',
  decree: 'Decreto: acontece agora, por operações diretas do editor, com uma causa narrada.',
};

export function InterventionChat({ onApplied }: { onApplied?: () => void }) {
  const g = useGame();
  const [mode, setMode] = useState<Mode>('nudge');
  const [chat, setChat] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [prop, setProp] = useState<Proposal | null>(null);
  const [ops, setOps] = useState<number[]>([]);
  const [effects, setEffects] = useState<number[]>([]);
  const [cons, setCons] = useState<number[]>([]);
  const [narration, setNarration] = useState('');
  const [estimate, setEstimate] = useState('');
  const [fr, setFr] = useState<{ fr: FeatureRequestV; asked: string } | null>(null);
  const seq = useRef(0);
  const model = useModel('director');
  const setModel = useSetModel();
  const req = useLlmRequest();
  const inflight = useRef<Promise<void> | null>(null);
  useEffect(() => {
    let alive = true;
    g.engine.interventionContext('').then((c) => alive && setEstimate(advisorEstimate(c.briefing.stable.length + c.briefing.dynamic.length + c.menu.length, g.llm, model, 3000, 30000)));
    return () => {
      alive = false;
    };
  }, [g.engine, g.llm, model, g.rev]);

  const send = (again?: { text: string; model: string }) => {
    const q = (again?.text ?? text).trim();
    if (!q || inflight.current) return;
    inflight.current = sendNow(q, again?.model ?? model).finally(() => (inflight.current = null));
  };
  /** Too slow: cancel and ask again with a faster model (kept for the rest of the conversation). */
  const retryFaster = async (faster: string) => {
    const last = [...chat].reverse().find((m) => m.who === 'player');
    req.cancel();
    await inflight.current;
    await setModel('director', faster);
    if (last) send({ text: last.text, model: faster });
  };
  const sendNow = async (q: string, useModelId: string) => {
    setBusy(true);
    const signal = req.start();
    setText('');
    const history = chat.slice(-6);
    setChat((c) => [...c, { who: 'player', text: q }]);
    try {
      // the engine picks the ids the whole conversation mentions; every call is stateless
      const said = [...history.filter((m) => m.who === 'player').map((m) => m.text), q].join(' ');
      const ctx = await g.engine.interventionContext(said);
      const { data: rep, id: logId } = await g.aiFetch<Reply>({
        fn: 'director.intervene',
        url: '/api/llm/director/intervene',
        body: { briefing: ctx.briefing, menu: ctx.menu, mode, request: q, history, model: useModelId },
        signal,
        prompt: q,
        topic: mode,
        tools: ['estado', 'provincia', 'provincias', 'personagens', 'relacoes', 'guerras', 'regiao', 'rankings', 'vocabulario', 'validar_condicao', 'validar_efeitos'],
      });
      g.patchAi(logId, { reply: rep.reply, result: `${rep.ops.length} mudança(s), ${rep.effects.length} efeito(s), ${rep.consequences.length} consequência(s)${rep.question ? '; pergunta de volta' : ''}` });
      // spec 0.5.0 bug-3: never an internal id in what the player reads
      rep.reply = await g.engine.humanizeIds(rep.reply);
      rep.narration = await g.engine.humanizeIds(rep.narration);
      setChat((c) => [...c, { who: 'director', text: rep.reply }]);
      setFr(rep.featureRequest ? { fr: rep.featureRequest, asked: q } : null);
      const has = rep.ops.length + rep.effects.length + rep.consequences.length > 0;
      if (rep.question || !has) {
        setProp(null);
        return;
      }
      const preview = await g.engine.interventionPreview({ mode, request: q, narration: rep.narration, ops: rep.ops, effects: rep.effects, consequences: rep.consequences });
      setProp({ requestId: `int-${g.views.top.turn}-${++seq.current}`, mode, request: q, reply: rep, preview });
      setOps(preview.ops.filter((x) => !x.invalid).map((x) => x.index));
      setEffects(preview.effects.filter((x) => !x.invalid).map((x) => x.index));
      setCons([]); // each consequence needs the player's explicit confirmation
      setNarration(rep.narration);
    } catch (e) {
      setChat((c) => c.slice(0, -1));
      setText(q);
      if (!isAbort(e)) g.toast(`O Diretor não respondeu: ${(e as Error).message}`, 'bad');
    } finally {
      req.done();
      setBusy(false);
    }
  };

  const apply = async () => {
    if (!prop) return;
    const pick = <T,>(xs: T[], sel: number[]) => xs.filter((_, i) => sel.includes(i));
    const r = await g.engine.intervene({
      type: 'intervention.apply',
      requestId: prop.requestId,
      mode: prop.mode,
      request: prop.request,
      narration,
      ops: pick(prop.reply.ops, ops),
      effects: pick(prop.reply.effects, effects),
      consequences: pick(prop.reply.consequences, cons),
      memory: prop.reply.memory,
    });
    await g.refresh();
    g.logAi({ fn: 'director.intervene.close', outcome: r.ok ? 'ok' : 'error', topic: prop.mode, prompt: prop.request, result: `${r.ok ? 'aplicada' : 'recusada'}: ${r.text} (${ops.length} mudança(s), ${effects.length} efeito(s), ${cons.length} consequência(s) confirmadas)` });
    g.toast(r.text, r.ok ? 'good' : 'bad');
    if (r.ok) {
      setChat((c) => [...c, { who: 'director', text: 'Aplicado. A Crônica registrou.' }]);
      setProp(null);
      onApplied?.();
    }
  };

  const toggle = (sel: number[], set: (x: number[]) => void, i: number, on: boolean) => set(on ? [...sel, i] : sel.filter((x) => x !== i));
  const chosen = prop ? ops.length + effects.length + cons.length : 0;

  if (!g.llm.online)
    return (
      <div className="intervene">
        <p className="note">A conversa precisa do servidor de IA, que não respondeu. Use a aba Manual.</p>
      </div>
    );
  return (
    <div className="intervene">
      <div className="seg" role="radiogroup" aria-label="Modo da intervenção">
        {(['nudge', 'decree'] as Mode[]).map((m) => (
          <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => setMode(m)} disabled={busy}>
            {m === 'nudge' ? 'Empurrão' : 'Decreto'}
          </button>
        ))}
      </div>
      <p className="small quiet">{MODE_HELP[mode]}</p>
      {prop && prop.mode !== mode && !busy && (
        <p className="small warn int-mode-note">
          A proposta abaixo foi pedida como {prop.mode === 'nudge' ? 'empurrão' : 'decreto'}; o modo escolhido vale para o próximo pedido.{' '}
          <button className="link small" onClick={() => send({ text: prop.request, model })}>
            Pedir de novo como {mode === 'nudge' ? 'empurrão' : 'decreto'}
          </button>
        </p>
      )}
      {chat.length > 0 && (
        <ol className="advisor-chat" aria-live="polite">
          {chat.map((m, i) => (
            <li key={i} className={m.who === 'director' ? 'advisor' : 'me'}>
              {m.who === 'director' ? <p className="serif">{m.text}</p> : <p className="small">{m.text}</p>}
            </li>
          ))}
          {busy && (
            <li className="advisor quiet small">
              O Diretor pondera…
              <SlowNotice elapsed={req.elapsed} model={model} onCancel={req.cancel} onFaster={retryFaster} />
            </li>
          )}
        </ol>
      )}
      {fr && <FeatureRequestNote key={fr.asked} fr={fr.fr} source="intervention" playerText={fr.asked} />}
      {prop && (
        <div className="int-proposal">
          <h4>
            Proposta pedida como {prop.mode === 'nudge' ? 'empurrão' : 'decreto'}
          </h4>
          <ul className="plain">
            {prop.preview.ops.map((x) => (
              <li key={`o${x.index}`} className={x.invalid ? 'invalid' : ''}>
                <label className="check small">
                  <input type="checkbox" disabled={!!x.invalid} checked={ops.includes(x.index)} onChange={(e) => toggle(ops, setOps, x.index, e.target.checked)} /> {x.label}
                </label>
                {x.invalid && <span className="small neg"> — {x.invalid}</span>}
              </li>
            ))}
            {prop.preview.effects.map((x) => (
              <li key={`e${x.index}`} className={x.invalid ? 'invalid' : ''}>
                <label className="check small">
                  <input type="checkbox" disabled={!!x.invalid} checked={effects.includes(x.index)} onChange={(e) => toggle(effects, setEffects, x.index, e.target.checked)} /> {x.label}
                </label>
                {x.invalid && <span className="small neg"> — {x.invalid}</span>}
              </li>
            ))}
          </ul>
          <label className="field">
            <span>Na Crônica</span>
            <textarea rows={3} value={narration} onChange={(e) => setNarration(e.target.value)} />
          </label>
          {prop.preview.consequences.length > 0 && (
            <>
              <h5>Reações do mundo (confirme uma a uma)</h5>
              {prop.preview.consequences.map((x) => (
                <div key={`c${x.index}`} className={`int-cons ${x.invalid ? 'invalid' : ''}`}>
                  <label className="check small">
                    <input type="checkbox" disabled={!!x.invalid} checked={cons.includes(x.index)} onChange={(e) => toggle(cons, setCons, x.index, e.target.checked)} /> <b>{x.title}</b> ({x.kind === 'opportunity' ? 'oportunidade' : 'complicação'})
                  </label>
                  <p className="small">{x.text}</p>
                  <ul className="small quiet">
                    {x.choices.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  {x.invalid && <p className="small neg">{x.invalid}</p>}
                </div>
              ))}
            </>
          )}
          <div className="row gap">
            <button className="btn small primary" disabled={!chosen} onClick={apply}>
              Aplicar {chosen ? `(${chosen})` : ''}
            </button>
            <button className="btn small ghost" onClick={() => setProp(null)}>
              Descartar
            </button>
          </div>
        </div>
      )}
      <label className="field">
        <span>O que deve acontecer?</span>
        <textarea
          rows={3}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ex.: que a Lombardia se revolte contra a Áustria e peça ajuda a Turim"
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), send())}
        />
      </label>
      <div className="row gap">
        <button className="btn small" disabled={busy || !text.trim()} onClick={() => send()}>
          {chat.length ? 'Responder' : 'Pedir'}
        </button>
        {estimate && <span className="small quiet">Custo por mensagem: {estimate}</span>}
        <ModelPicker fn="director" disabled={busy} />
      </div>
    </div>
  );
}
