// Spec 0.19.0 aud-1/aud-2: the magnifier on an AI reply — the whole process of the call that wrote it, step by step:
// the model's thoughts, what it said, every tool it called with the answer, each with its size and its time, so a
// slow or wrong answer shows where it went.
import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { Accordion, Empty, Modal } from './ui';

interface Step {
  kind: 'model' | 'thinking' | 'text' | 'tool_call' | 'tool_result' | 'output' | 'note';
  t: number;
  ms?: number;
  chars?: number;
  tokens?: { in: number; out: number; cacheRead?: number };
  name?: string;
  text?: string;
}
interface Trace {
  id: string;
  fn: string;
  rounds: { at: number; fn?: string; steps: Step[] }[];
}

const KIND: Record<Step['kind'], string> = {
  model: 'Modelo',
  thinking: 'Pensamento',
  text: 'Texto',
  tool_call: 'Chamada',
  tool_result: 'Resposta da ferramenta',
  output: 'Saída',
  note: 'Nota',
};
const secs = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1).replace('.', ',')} s` : `${Math.round(ms)} ms`);
const size = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace('.', ',')} mil car.` : `${n} car.`);

/** the button: a magnifier beside a reply; opens the process of the call(s) `trace` (a reply redone after the
 *  engine refused the first answer has two) */
export function AuditButton({ trace, label = 'Ver o processo da IA' }: { trace?: string | string[]; label?: string }) {
  const [open, setOpen] = useState(false);
  if (!trace || (Array.isArray(trace) && !trace.length)) return null;
  return (
    <>
      <button className="iconbtn audit-btn" aria-label={label} title={label} onClick={() => setOpen(true)}>
        <Search aria-hidden size={16} />
      </button>
      {open && <ProcessAudit trace={trace} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ProcessAudit({ trace, onClose }: { trace: string | string[]; onClose: () => void }) {
  const [data, setData] = useState<Trace | null>(null);
  const [err, setErr] = useState('');
  const ids = Array.isArray(trace) ? trace : [trace];
  const key = ids.join(',');
  useEffect(() => {
    let alive = true;
    Promise.all(ids.map((id) => fetch(`/api/llm/trace/${encodeURIComponent(id)}`).then(async (r) => (r.ok ? ((await r.json()) as Trace) : null))))
      .then((all) => {
        const got = all.filter((x): x is Trace => !!x);
        if (!got.length) throw new Error('O servidor não guardou o processo desta resposta (anterior à 0.19.0, ou apagado).');
        return { id: key, fn: got[0].fn, rounds: got.flatMap((t) => t.rounds) } as Trace;
      })
      .then((t) => alive && setData(t))
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [key]);
  // one timeline: every round's steps at their time since the first round began
  const t0 = data?.rounds.length ? Math.min(...data.rounds.map((r) => r.at)) : 0;
  const steps = (data?.rounds ?? []).flatMap((r) => r.steps.map((s) => ({ ...s, at: r.at - t0 + (s.t ?? 0), round: r.fn })));
  steps.sort((a, b) => a.at - b.at);
  const total = steps.reduce((m, s) => Math.max(m, s.at + (s.ms ?? 0)), 0);
  const slow = steps.filter((s) => s.ms).reduce<number>((m, s) => Math.max(m, s.ms ?? 0), 0);
  const sum = (k: Step['kind']) => steps.filter((s) => s.kind === k).reduce((a, s) => a + (s.ms ?? 0), 0);
  const tokens = steps.reduce((a, s) => ({ in: a.in + (s.tokens?.in ?? 0), out: a.out + (s.tokens?.out ?? 0) }), { in: 0, out: 0 });
  return (
    <Modal title="Processo da IA" onClose={onClose} wide>
      {err && <Empty>{err}</Empty>}
      {!data && !err && <p className="small quiet">Carregando…</p>}
      {data && (
        <div className="audit">
          <div className="audit-sum">
            <span>
              <b className="num">{secs(total)}</b> <span className="small quiet">ao todo</span>
            </span>
            <span>
              <b className="num">{secs(sum('model'))}</b> <span className="small quiet">no modelo</span>
            </span>
            <span>
              <b className="num">{secs(sum('tool_result'))}</b> <span className="small quiet">em ferramentas</span>
            </span>
            <span>
              <b className="num">
                {tokens.in.toLocaleString('pt-BR')} / {tokens.out.toLocaleString('pt-BR')}
              </b>{' '}
              <span className="small quiet">tokens entrada / saída</span>
            </span>
          </div>
          <ol className="audit-list">
            {steps.map((s, i) => (
              <li key={i} className={`audit-step k-${s.kind} ${s.ms && s.ms === slow && slow > 2000 ? 'slow' : ''}`}>
                <span className="audit-t num">{secs(s.at)}</span>
                <div className="audit-main">
                  <div className="row between wrap">
                    <span>
                      <b>{KIND[s.kind]}</b>
                      {s.name ? <span className="quiet"> · {s.name}</span> : null}
                    </span>
                    <span className="small num quiet">
                      {s.ms !== undefined ? secs(s.ms) : ''}
                      {s.chars !== undefined ? ` · ${size(s.chars)}` : ''}
                      {s.tokens ? ` · ${s.tokens.in.toLocaleString('pt-BR')}→${s.tokens.out.toLocaleString('pt-BR')} tok` : ''}
                    </span>
                  </div>
                  {s.ms !== undefined && total > 0 && (
                    <span className="audit-bar" aria-hidden="true">
                      <i style={{ width: `${Math.max(1, (s.ms / total) * 100)}%` }} />
                    </span>
                  )}
                  {s.text && (
                    <Accordion summary={<span className="small">{s.kind === 'thinking' ? 'Ler o pensamento' : 'Ver o conteúdo'}</span>}>
                      <pre className="audit-pre">{s.text}</pre>
                    </Accordion>
                  )}
                </div>
              </li>
            ))}
          </ol>
          {!steps.length && <Empty>Sem etapas registradas.</Empty>}
          <p className="small quiet">O passo mais lento fica destacado. Pensamento só aparece nos modelos que pensam e quando a chamada pede.</p>
        </div>
      )}
    </Modal>
  );
}
