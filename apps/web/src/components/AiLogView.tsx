// Diário → Registro da IA: every LLM call of this game (saved with it): totals per function, the Director's
// waits and timeouts, and each conversation with what the engine made of it.
import { useMemo, useState } from 'react';
import { useGame } from '../game/GameContext';
import { summarize, type AiLogEntry } from '../lib/aiLog';
import { Empty } from './ui';
import { AuditButton } from './ProcessAudit';

const FN_PT: Record<string, string> = {
  'director.propose': 'Diretor (eventos)',
  'director.blocs': 'Diretor (agenda dos blocos)',
  'director.compile': 'Diretor (ambição)',
  'director.advisor': 'Sessão de governo',
  'director.intervene': 'Crônica',
  'director.retcon': 'Diretor (narrar intervenção)',
  'chronicle.chapter': 'Anais',
  'press.edition': 'Jornais',
  'lives.chapter': 'Vidas',
  'scene.text': 'Cena',
  audience: 'Audiência',
  'audience.frame': 'Audiência (montar pauta)',
  'audience.close': 'Audiência (desfecho)',
  'director.intervene.close': 'Crônica (aplicação)',
};
const OUTCOME_PT: Record<string, string> = { ok: 'ok', error: 'erro', aborted: 'cancelada', skipped: 'seguiu sem esperar', offline: 'IA fora do ar' };

const sec = (ms?: number) => (ms === undefined ? '—' : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 1 : 0)} s`);
const usd = (v: number) => (v ? `US$ ${v < 0.01 ? v.toFixed(4) : v.toFixed(2)}` : '—');

export function AiLogView() {
  const g = useGame();
  const entries = useMemo(() => g.aiLog(), [g.aiRev]);
  const [fn, setFn] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const sum = useMemo(() => summarize(entries), [entries]);
  if (!entries.length) return <Empty>Nenhuma chamada de IA nesta partida ainda.</Empty>;
  const dir = entries.filter((e) => e.fn === 'director.propose');
  const waits = dir.filter((e) => (e.blockedMs ?? 0) > 0);
  const total = sum.reduce((a, x) => a + x.usd, 0);
  const totalEst = sum.reduce((a, x) => a + x.usdEstimate, 0);
  const list = [...entries].reverse().filter((e) => !fn || e.fn === fn || e.fn === `${fn}.close`);
  return (
    <div className="ailog">
      <p className="small">
        {entries.length} registros · custo {usd(total)}
        {totalEst ? ` (assinatura: estimativa ${usd(totalEst)}, não cobrada por chamada)` : ''} · guardado no save desta partida.
      </p>
      <table className="ailog-sum small">
        <thead>
          <tr>
            <th>Função</th>
            <th>Chamadas</th>
            <th>Ok</th>
            <th>Falhas</th>
            <th>Canceladas</th>
            <th>Mediana</th>
            <th>Média</th>
            <th>90%</th>
            <th>Máx.</th>
            <th>Custo</th>
          </tr>
        </thead>
        <tbody>
          {sum.map((x) => (
            <tr key={x.fn} className={fn === x.fn ? 'on' : ''} onClick={() => setFn(fn === x.fn ? '' : x.fn)} title="Filtrar a lista por esta função">
              <td>{FN_PT[x.fn] ?? x.fn}</td>
              <td>{x.calls}</td>
              <td>{x.ok}</td>
              <td className={x.failed ? 'neg' : ''}>{x.failed}</td>
              <td>{x.skipped}</td>
              <td>{x.ok ? sec(x.p50Ms) : '—'}</td>
              <td>{x.ok ? sec(x.avgMs) : '—'}</td>
              <td>{x.ok ? sec(x.p90Ms) : '—'}</td>
              <td>{x.ok ? sec(x.maxMs) : '—'}</td>
              <td>{usd(x.usd || x.usdEstimate)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {dir.length > 0 && (
        <p className="small">
          <b>Diretor:</b> {dir.length} pedidos · {dir.filter((e) => e.outcome === 'ok').length} respondidos · {dir.filter((e) => e.outcome === 'skipped').length} pulados ("Seguir sem esperar") ·{' '}
          {dir.filter((e) => e.outcome === 'error' || e.outcome === 'offline').length} falharam (eventos de reserva) · o mês esperou {waits.length}× (total {sec(waits.reduce((a, e) => a + (e.blockedMs ?? 0), 0))}).
        </p>
      )}
      <ul className="ailog-list">
        {list.slice(0, 300).map((e) => (
          <Entry key={e.id} e={e} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} />
        ))}
      </ul>
      {list.length > 300 && <p className="small quiet">Mostrando os 300 mais recentes de {list.length}.</p>}
    </div>
  );
}

function Entry({ e, open, onToggle }: { e: AiLogEntry; open: boolean; onToggle: () => void }) {
  const bad = e.outcome !== 'ok';
  return (
    <li className={`ailog-item ${bad ? 'bad' : ''}`}>
      <button className="ailog-head" onClick={onToggle} aria-expanded={open}>
        <span className="small quiet">{e.date}</span> <b>{FN_PT[e.fn] ?? e.fn}</b>
        {e.target ? <span className="small"> · {e.target}</span> : null}
        <span className="small quiet">
          {' '}
          · {OUTCOME_PT[e.outcome] ?? e.outcome}
          {e.ms !== undefined ? ` · ${sec(e.ms)}` : ''}
          {e.blockedMs ? ` · mês parado ${sec(e.blockedMs)}` : ''}
          {e.hops ? ` · ${e.hops} consulta${e.hops > 1 ? 's' : ''} ao motor` : ''}
          {e.model ? ` · ${e.model.replace(/^claude-/, '')}` : ''}
          {e.usd || e.usdEstimate ? ` · ${usd(e.usd || e.usdEstimate || 0)}` : ''}
        </span>
      </button>
      {open && (
        <div className="ailog-body small">
          {e.prompt && (
            <p>
              <b>Pedido:</b> {e.prompt}
            </p>
          )}
          {e.reply && (
            <p className="serif">
              <b>Resposta:</b> {e.reply}
            </p>
          )}
          {e.toolCalls?.length ? (
            <p>
              <b>Consultas:</b> {e.toolCalls.join(', ')}
            </p>
          ) : null}
          {e.result && (
            <p>
              <b>Motor:</b> {e.result}
            </p>
          )}
          {e.error && <p className="neg">Erro: {e.error}</p>}
          {e.trace && (
            <p className="row gap">
              <AuditButton trace={e.trace} /> <span className="quiet">Processo: pensamento, ferramentas, tempos e tamanhos</span>
            </p>
          )}
          <p className="quiet">
            {new Date(e.at).toLocaleString('pt-BR')} · turno {e.turn}
            {e.serverMs !== undefined ? ` · servidor ${sec(e.serverMs)}` : ''}
            {e.attempts && e.attempts > 1 ? ` · ${e.attempts} tentativas` : ''}
            {e.tokensIn !== undefined ? ` · tokens ${e.tokensIn}/${e.tokensOut}` : ''}
          </p>
        </div>
      )}
    </li>
  );
}
