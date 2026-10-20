// Spec 0.8.0 gab-9: the minutes of the council, as an event of the month — the strategy, what the autonomous
// portfolios did, what asks leave, what the ministers recommend, the disputes to arbitrate and the directives.
// Empty sections do not show; what is not decided by the end of the month lapses.
import { useState, type ReactNode } from 'react';
import { useGame, useView } from '../game/GameContext';
import type { CabinetV, MinutesV } from '../game/types';
import { Badge, Info, Modal } from './ui';
import { Portrait } from './Portrait';
import { Sec } from './visual';

type Item = MinutesV['items'][number];
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

function Effects({ o }: { o: Item['options'][number] }) {
  return <span className="min-eff">{o.effects.join(' · ')}</span>;
}

function Decided({ i }: { i: Item }) {
  if (!i.decided) return null;
  const what = i.decided === 'veto' ? 'Vetado.' : i.decided === 'none' ? 'Nada feito.' : i.decided === 'lapsed' ? 'Caiu sem decisão.' : i.decided === 'opponent' ? 'O tesouro fica como está.' : i.result ?? 'Feito.';
  return <p className={`min-res small ${i.decided === 'failed' ? 'neg' : ''}`}>{what}</p>;
}

function Row({ i, children }: { i: Item; children?: ReactNode }) {
  const pick = i.options.find((o) => o.id === i.pick) ?? i.options[0];
  return (
    <div className="min-item">
      {i.minister && <Portrait person={i.minister} size={32} />}
      <div className="min-body">
        <span>
          <b>{i.ministryLabel}.</b> {pick?.label}
          {i.error && (
            <>
              {' '}
              <Badge tone="warn" tip="O ministro avaliou mal: havia opção melhor nesta pasta.">
                !
              </Badge>
            </>
          )}
        </span>
        {i.text && <span className="min-text">“{i.text}”</span>}
        {pick && i.mode !== 'advise' && <Effects o={pick} />}
        {children}
        <Decided i={i} />
      </div>
    </div>
  );
}

export function MinutesModal({ minutes: m, directives, onClose }: { minutes: MinutesV; directives?: CabinetV['directives']; onClose: () => void }) {
  const g = useGame();
  const decide = (item: string, choice: string) => void g.act({ type: 'cabinet.decide', item, choice });
  const open = m.status === 'open';
  const done = m.items.filter((i) => i.mode === 'done');
  const ask = m.items.filter((i) => i.mode === 'ask');
  const advise = m.items.filter((i) => i.mode === 'advise');
  const dispute = m.items.filter((i) => i.mode === 'dispute');
  const deferred = m.items.filter((i) => i.mode === 'deferred');
  const faces = [...m.items.map((i) => i.minister), ...m.positions.map((p) => p.minister)].filter((x, k, a) => x && a.findIndex((y) => y?.id === x.id) === k);
  return (
    <Modal title="Conselho de ministros" onClose={onClose} className="minutes">
      <div className="min-head">
        <span className="tag">ACONTECIMENTO{m.extraordinary ? ' · SESSÃO EXTRAORDINÁRIA' : ''}</span>
        {open && m.needsDecision && (
          <Badge tone="warn" tip="A ata vale para este mês. O que ficar sem decisão até o fim do mês cai, e tudo fica como está.">
            decida até o fim do mês
          </Badge>
        )}
        <h3>
          Ata de {MONTHS[(m.date.month + 10) % 12]} de {m.date.month === 1 ? m.date.year - 1 : m.date.year}
        </h3>
        <div className="min-faces">
          {faces.map((p) => p && <Portrait key={p.id} person={p} size={30} />)}
          <Info tip={m.source === 'llm' ? 'O gabinete pesou o tesouro, a reserva, as guerras e as suas diretrizes; o motor conferiu cada decisão.' : 'Sem resposta da IA a tempo: o motor decidiu pela competência e pela convicção de cada ministro.'} />
        </div>
      </div>
      {m.strategy && (
        <>
          <Sec>Estratégia adotada{m.followed ? ` · ${m.followed}` : ''}</Sec>
          <blockquote className="min-strategy">{m.strategy}</blockquote>
        </>
      )}
      {!m.items.length && !m.positions.length && <p className="quiet">Nada a decidir neste conselho.</p>}
      {done.length > 0 && (
        <>
          <Sec>Decidido</Sec>
          {done.map((i) => (
            <Row key={i.id} i={i} />
          ))}
        </>
      )}
      {ask.length > 0 && (
        <>
          <Sec>Pede sua permissão</Sec>
          {ask.map((i) => (
            <Row key={i.id} i={i}>
              {open && !i.decided && (
                <span className="min-opts">
                  <button className="btn small primary" onClick={() => decide(i.id, 'approve')}>
                    Aprovar
                  </button>
                  <button className="btn small" onClick={() => decide(i.id, 'veto')}>
                    Vetar
                  </button>
                </span>
              )}
            </Row>
          ))}
        </>
      )}
      {advise.length > 0 && (
        <>
          <Sec>Recomenda; você decide</Sec>
          {advise.map((i) => (
            <Row key={i.id} i={i}>
              {open && !i.decided && (
                <span className="min-opts col">
                  {i.options.map((o) => (
                    <button key={o.id} className="btn small min-opt" onClick={() => decide(i.id, o.id)}>
                      <span>
                        {o.label}
                        {o.recommended && <i className="min-rec"> recomendado</i>}
                      </span>
                      <Effects o={o} />
                    </button>
                  ))}
                  <button className="btn small" onClick={() => decide(i.id, 'none')}>
                    Nada agora
                  </button>
                </span>
              )}
            </Row>
          ))}
        </>
      )}
      {dispute.length > 0 && (
        <>
          <Sec>Sem decisão: arbitre</Sec>
          {dispute.map((i) => (
            <div key={i.id} className="min-dispute">
              <Row i={i} />
              <p className="small">
                <b>{i.against?.name ?? 'As Finanças'}</b> recusa: o gasto passaria da reserva do tesouro.
              </p>
              {open && !i.decided && (
                <span className="min-opts">
                  <button className="btn small" onClick={() => decide(i.id, 'minister')}>
                    Dar razão a {i.minister?.name.split(' ').slice(-1)[0] ?? 'o ministro'}
                  </button>
                  <button className="btn small" onClick={() => decide(i.id, 'opponent')}>
                    Dar razão às Finanças
                  </button>
                </span>
              )}
            </div>
          ))}
        </>
      )}
      {deferred.length > 0 && (
        <>
          <Sec>
            Ficou para depois{' '}
            <Info
              tip={
                m.budget
                  ? `O gabinete não gasta abaixo da reserva sem a sua licença: ${m.budget.months} meses de despesa (${m.budget.expenses}/mês × ${m.budget.months} = ${m.budget.reserve}). Na reunião, o tesouro tinha ${m.budget.treasury}; ${m.budget.treasury > m.budget.reserve ? `sobravam ${m.budget.treasury - m.budget.reserve} acima da reserva` : 'nada sobrava acima da reserva'}. Aprovar mesmo assim gasta a reserva; ninguém perde lealdade. Para o gabinete gastar sozinho, ligue "O gabinete pode endividar o Estado" na aba Gabinete, ou equilibre receita e despesa.`
                  : 'O gabinete não gasta abaixo da reserva do tesouro (3 meses de despesa) sem a sua licença. Aprovar mesmo assim gasta a reserva; ninguém perde lealdade.'
              }
              label="Por que ficou para depois"
            />
          </Sec>
          {deferred.map((i) => (
            <Row key={i.id} i={i}>
              {open && !i.decided && (
                <span className="min-opts">
                  <button className="btn small" onClick={() => decide(i.id, 'approve')}>
                    Aprovar mesmo assim
                  </button>
                </span>
              )}
            </Row>
          ))}
        </>
      )}
      {m.positions.length > 0 && (
        <>
          <Sec>Os demais ministros</Sec>
          {m.positions.map((p) => (
            <div key={p.ministry} className="min-item min-pos">
              {p.minister && <Portrait person={p.minister} size={32} />}
              <div className="min-body">
                <span>
                  <b>{p.ministryLabel}.</b> <span className="quiet">{p.text}</span>
                </span>
              </div>
            </div>
          ))}
        </>
      )}
      {directives && directives.length > 0 && (
        <>
          <Sec>Diretrizes para o gabinete</Sec>
          {directives.map((d) => (
            <div key={d.id} className="k-row min-dir">
              <span>{d.text}</span>
              <span className="seg small">
                <button className="on">Manter</button>
                <button onClick={() => void g.act({ type: 'cabinet.directive.remove', id: d.id })}>Remover</button>
              </span>
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}

/** gab-9: an open minutes shows once, as the month's event, after the event cards; the Ata button reopens it */
/** `after`: what opens once the minutes are read (0.20.0: the January review waits for them) */
export function MinutesWatcher({ after }: { after?: ReactNode }) {
  const g = useGame();
  const m = useView((e) => e.openMinutes(), []);
  const c = useView((e) => (m ? e.cabinet() : Promise.resolve(null)), [m?.id]);
  const [seen, setSeen] = useState<string | null>(null);
  if (g.eventOpen || g.overlay) return null;
  if (!m || seen === m.id) return <>{after}</>;
  return <MinutesModal minutes={m} directives={c?.directives} onClose={() => setSeen(m.id)} />;
}
