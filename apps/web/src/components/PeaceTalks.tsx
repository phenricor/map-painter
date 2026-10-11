// Spec 0.10.0 gue-7: the peace audience. The draft (minuta) is the same one the peace table edits; it stays on screen
// in a fixed card with each term's cost, the war score, the revanchism and the button to sign, which only lights up
// when the engine accepts. The envoy is voiced by the LLM, which builds the draft through the engine's control tools
// and moves its disposition by at most ±5; the provinces marked in the selector go straight onto the draft. Without
// the LLM, the envoy answers with the engine's own line and the same draft signs.
import { useEffect, useMemo, useState } from 'react';
import type { PeaceTerm } from '@mp/shared';
import { useGame } from '../game/GameContext';
import type { WarV } from '../game/types';
import { keyOf, usePeaceTable } from './WarCard';
import { Info, Modal } from './ui';
import { Icon } from './icons';

const PEACE_TOOLS = ['termos_possiveis', 'propor_termo', 'retirar_termo', 'avaliar_minuta'];

type Talks = NonNullable<Awaited<ReturnType<import('../engineClient').Engine['peaceTalks']>>>;
type Turn = { who: 'me' | 'them' | 'note'; text: string };

interface Reply {
  reply: string;
  delta: number;
  mood: string;
  argumentTags: string[];
}

export function PeaceTalks({ war }: { war: WarV }) {
  const g = useGame();
  const P = usePeaceTable(war);
  const terms = P.terms;
  const [talk, setTalk] = useState<{ history: Turn[]; session: number; tags: string[]; mood: string }>({ history: [], session: 0, tags: [], mood: 'neutral' });
  const [v, setV] = useState<Talks | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const termsKey = JSON.stringify(terms);
  useEffect(() => {
    void g.engine.peaceTalks(war.id, terms, talk.session).then(setV);
  }, [war.id, termsKey, talk.session, g.rev]);
  const online = g.llm.online;
  const setDraft = (next: PeaceTerm[]) => P.setPick(() => Object.fromEntries(next.map((t) => [keyOf(t), t])));
  const marked = terms.filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province').map((t) => t.province);

  const send = async () => {
    const msg = text.trim();
    if (!msg || !v || busy) return;
    setBusy(true);
    setText('');
    const before = talk.history;
    setTalk((x) => ({ ...x, history: [...x.history, { who: 'me', text: msg }] }));
    let draftNow: PeaceTerm[] = terms;
    const notes: string[] = [];
    try {
      const envoy = v.envoys[0] ?? '';
      const ctxA = await g.engine.audienceContext(v.enemy.id, 'propose_peace', envoy, {}, g.llm.mode === 'claude-cli');
      const context = { ...ctxA, peaceTalks: { war: war.id, warName: v.warName, draft: v.draftText, verdict: v.verdictText } };
      const history = before.filter((h) => h.who !== 'note').map((h) => ({ who: h.who as 'me' | 'them', text: h.text }));
      const { data: rep } = await g.aiFetch<Reply>({
        fn: 'audience',
        url: '/api/llm/audience',
        body: { context, history, message: msg, mood: talk.mood },
        target: v.enemy.id,
        topic: 'propose_peace',
        tools: [...PEACE_TOOLS, 'guerras', 'estado', 'provincia'],
        // the draft, the marked provinces and the disposition come from here, never from the model
        toolArgs: (name, input) => (PEACE_TOOLS.includes(name) ? { ...input, guerra: war.id, minuta: draftNow, marcadas: marked, inclinacao: talk.session } : input),
        onTool: (name, content) => {
          if (name !== 'propor_termo' && name !== 'retirar_termo') return;
          try {
            const j = JSON.parse(content) as { minuta?: PeaceTerm[]; recusado?: string };
            if (j.recusado) notes.push(`Fora da minuta: ${j.recusado}.`);
            if (Array.isArray(j.minuta)) draftNow = j.minuta;
          } catch {
            /* a cut answer changes nothing */
          }
        },
      });
      const cl = await g.engine.clampAudienceReply(v.enemy.id, 'propose_peace', rep.delta, rep.argumentTags ?? [], talk.session);
      if (JSON.stringify(draftNow) !== JSON.stringify(terms)) setDraft(draftNow);
      setTalk((x) => ({
        history: [...x.history, ...notes.map((n) => ({ who: 'note' as const, text: n })), { who: 'them', text: rep.reply }],
        session: x.session + cl.delta,
        tags: [...new Set([...x.tags, ...(rep.argumentTags ?? [])])],
        mood: rep.mood ?? x.mood,
      }));
    } catch {
      setTalk((x) => ({ ...x, history: before }));
      setText(msg);
      g.toast('A conversa falhou. A minuta continua valendo na mesa de paz.', 'bad');
    } finally {
      setBusy(false);
    }
  };

  const sign = async () => {
    const r = await g.act({ type: 'peace.propose', warId: war.id, terms, shift: talk.session, mode: P.opt?.isLeader ? undefined : P.mode });
    if (r.ok) P.clear();
  };

  return (
    <div className="talks">
      {v && <DraftCard v={v} onRemove={(t) => P.toggle(t)} onSign={() => void sign()} onPick={() => setPicker(true)} onMap={() => g.setPeaceMap(war.id)} />}
      <div className="talks-chat">
        {talk.history.length === 0 && <p className="small quiet">{online ? `Fale com o enviado de ${v?.enemy.name ?? 'o inimigo'}: peça terras, dinheiro ou garantias. Ele monta a minuta com você; o motor decide.` : 'Sem a IA, o enviado responde com a avaliação do motor, e a minuta funciona como na mesa de paz.'}</p>}
        <div className="msgs">
          {talk.history.map((h, i) => (
            <p key={i} className={`msg ${h.who}`}>
              {h.text}
            </p>
          ))}
          {!online && v && <p className="msg them">{v.line}</p>}
        </div>
        {online && (
          <div className="talks-input">
            <textarea value={text} rows={2} placeholder="O que você diz ao enviado" aria-label="Sua fala" onChange={(e) => setText(e.target.value)} disabled={busy} />
            <button className="btn small primary" disabled={!text.trim() || busy} onClick={() => void send()}>
              {busy ? 'Ouvindo…' : 'Falar'}
            </button>
          </div>
        )}
      </div>
      {picker && P.opt && <ProvincePicker war={war} onClose={() => setPicker(false)} />}
    </div>
  );
}

/** the draft, always in view: terms with their cost, the score, the revanchism and "Assinar" */
function DraftCard({ v, onRemove, onSign, onPick, onMap }: { v: Talks; onRemove: (t: PeaceTerm) => void; onSign: () => void; onPick: () => void; onMap: () => void }) {
  const pct = v.budget > 0 ? Math.min(100, (v.cost / v.budget) * 100) : v.cost ? 100 : 0;
  return (
    <div className="draft-card">
      <div className="row between">
        <b>Minuta</b>
        <span className={`small num ${v.accept ? 'pos' : 'neg'}`}>
          {v.cost} de {v.budget}
          {v.shift ? ` (conversa ${v.shift > 0 ? '+' : ''}${v.shift})` : ''}
        </span>
      </div>
      <div className={`peace-meter ${v.cost <= v.budget ? '' : 'over'}`} aria-label={`Custo ${v.cost} de ${v.budget}`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      {v.items.length ? (
        <ul className="draft-items">
          {v.items.map((i) => (
            <li key={keyOf(i.term)}>
              <span className="grow">{i.label}</span>
              <span className="num small">{i.cost}</span>
              <button className="btn tiny ghost" aria-label={`Retirar ${i.label}`} onClick={() => onRemove(i.term)}>
                <Icon name="no" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="small quiet">Nenhum termo ainda.</p>
      )}
      <p className={`small ${v.accept ? 'pos' : 'neg'}`}>
        {v.accept ? 'O motor aceita esta minuta.' : v.items.length ? v.reason : 'Ponha termos na minuta.'}
        {v.revanchism && (
          <>
            {' '}
            · {v.revanchism.name}: revanchismo +{v.revanchism.value}
          </>
        )}{' '}
        <Info tip={`A conversa move a disposição do enviado em até ${v.maxShift} pontos de placar, para mais ou para menos. Quem decide é o motor: a minuta só se assina se couber no placar.`} label="Como a minuta é decidida" />
      </p>
      <div className="row gap wrap">
        <button className="btn small primary" disabled={!v.accept || !v.items.length} onClick={onSign}>
          Assinar
        </button>
        <button className="btn small ghost" onClick={onPick}>
          <Icon name="province" /> Marcar províncias
        </button>
        <button className="btn small ghost" onClick={onMap}>
          <Icon name="map" /> No mapa
        </button>
      </div>
    </div>
  );
}

/** the province selector: a list with search, in a modal; each marked province goes onto the draft with its cost */
function ProvincePicker({ war, onClose }: { war: WarV; onClose: () => void }) {
  const P = usePeaceTable(war);
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const k = q.trim().toLowerCase();
    return (P.opt?.provinces ?? []).filter((p) => !k || p.name.toLowerCase().includes(k) || p.ownerName.toLowerCase().includes(k)).slice(0, 60);
  }, [P.opt, q]);
  const me = P.me;
  return (
    <Modal title="Marcar províncias" onClose={onClose} className="talks-picker">
      <input className="search" type="search" placeholder="Buscar província" aria-label="Buscar província" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="terms">
        {list.map((p) => {
          const t: PeaceTerm = { kind: 'province', province: p.id, to: me };
          return (
            <li key={p.id}>
              <label className={`term ${P.has(t) ? 'on' : ''}`}>
                <input type="checkbox" checked={P.has(t)} onChange={() => P.toggle(t)} />
                <span className="term-label">
                  {p.name} <span className="small quiet">({p.ownerName}{p.occupied ? ', ocupada' : ''})</span>
                </span>
                <span className="term-cost">{p.cost}</span>
              </label>
            </li>
          );
        })}
      </ul>
      <p className="small quiet">
        Minuta: {P.total} de {P.budget}.
      </p>
    </Modal>
  );
}
