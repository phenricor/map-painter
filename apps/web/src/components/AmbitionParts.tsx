// The new parts of the Ambition sheet (spec 0.5.0 § 5: ui-1, evt-9, evt-10, evt-11, evt-12): an impossible milestone
// with its two ways out, the Director's dosage in plain words, switching or abandoning with confirmation, and the
// history of the ambitions that ended.
import { useState } from 'react';
import { useGame } from '../game/GameContext';
import type { AmbitionV } from '../game/types';
import { Icon } from './icons';
import { Gauge, Pips } from './visual';

type MilestoneV = AmbitionV['milestones'][number];

/** evt-11: "Impossível como está" — ask the Director to rewrite it, or skip it at a prestige cost */
export function ImpossibleBox({ a, m }: { a: AmbitionV; m: MilestoneV }) {
  const g = useGame();
  const [busy, setBusy] = useState(false);
  if (!m.impossible) return null;
  const run = async (op: 'skip' | 'rewrite') => {
    setBusy(true);
    try {
      await g.act({ type: 'ambition.milestone', ambition: a.id, milestone: m.id, op });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="vk-box warn amb-impossible">
      <span className="small neg">
        <Icon name="crisis" /> Impossível como está: {m.impossible}.
      </span>
      <div className="row gap wrap">
        <button className="btn small" disabled={busy} onClick={() => run('rewrite')}>
          Pedir ao Diretor que reescreva
        </button>
        {m.final ? (
          <span className="small quiet">O marco final não se pula.</span>
        ) : (
          <button className="btn small ghost" disabled={busy} onClick={() => run('skip')}>
            Pular · prestígio −{a.skipCost}
          </button>
        )}
      </div>
    </div>
  );
}

/** evt-12: the Director's budget and the world's resistance, shape first and then in plain words */
export function DirectorBox({ d }: { d: NonNullable<AmbitionV['director']> }) {
  const level = d.resistanceLevel === 'baixa' ? 1 : d.resistanceLevel === 'moderada' ? 2 : 3;
  return (
    <div className="vk-box amb-director">
      <span className="amb-mini">O Diretor</span>
      <Gauge value={d.spent} max={Math.max(1, d.budget)} label="Orçamento do trimestre" shown={`${d.spent} de ${d.budget}`} tone={d.left <= 0 ? 'bad' : 'gilt'} />
      <Pips level={level} label={`resistência ${d.resistanceLevel}`} />
      <span className="small">
        {d.pace} {d.resistance}
        {d.left <= 0 ? ' O orçamento deste trimestre acabou: novas oportunidades só no próximo.' : ''}
      </span>
    </div>
  );
}

/** ui-1 / evt-9: switching and abandoning ask first, and say what happens to the current ambition */
export function SwitchAbandon({ a, onSwitch }: { a: AmbitionV; onSwitch: () => void }) {
  const g = useGame();
  const [ask, setAsk] = useState<null | 'switch' | 'abandon'>(null);
  return (
    <>
      <div className="row gap wrap amb-actions">
        <button className="btn small" onClick={() => g.setPanel({ kind: 'advisor' })}>
          Falar com o Conselheiro
        </button>
        <button className="btn small ghost" onClick={() => setAsk('switch')}>
          Trocar ambição
        </button>
        <button className="link small" onClick={() => setAsk('abandon')}>
          Abandonar
        </button>
      </div>
      {ask && (
        <div className="vk-box warn amb-confirm" role="alertdialog" aria-label={ask === 'switch' ? 'Trocar de ambição?' : 'Abandonar a ambição?'}>
          <b className="small">{ask === 'switch' ? 'Trocar de ambição?' : 'Abandonar a ambição?'}</b>
          <span className="small">
            {ask === 'switch'
              ? `“${a.title}” será abandonada (registrada na crônica), e o Diretor passa a trabalhar só na nova.`
              : `“${a.title}” será abandonada (registrada na crônica). Sem ambição, o Diretor trabalha em modo reconstrução até você declarar outra.`}
          </span>
          <div className="row gap">
            <button
              className="btn small primary"
              onClick={async () => {
                if (ask === 'switch') {
                  setAsk(null);
                  onSwitch();
                } else {
                  await g.act({ type: 'ambition.abandon', id: a.id });
                  setAsk(null);
                }
              }}
            >
              {ask === 'switch' ? 'Trocar' : 'Abandonar'}
            </button>
            <button className="link small" onClick={() => setAsk(null)}>
              Voltar
            </button>
          </div>
        </div>
      )}
    </>
  );
}

const ENDED: Record<string, string> = { achieved: 'alcançada', failed: 'fracassou', abandoned: 'abandonada' };

/** evt-10: the ambitions that ended — achieved, failed and abandoned — with the year */
export function AmbitionHistory({ list }: { list: AmbitionV[] }) {
  const ended = list.filter((x) => x.status !== 'active');
  if (!ended.length) return null;
  return (
    <p className="small quiet amb-history">
      Histórico:{' '}
      {ended.map((x, i) => (
        <span key={x.id}>
          {i > 0 ? ' · ' : ''}
          <b>{x.title}</b> {ENDED[x.status] ?? x.status}
          {x.endedYear ? ` em ${x.endedYear}` : ''}
        </span>
      ))}
    </p>
  );
}

/** evt-10: without an ambition, the Director keeps working (reconstruction mode) */
export function ReconstructionNote({ list }: { list: AmbitionV[] }) {
  if (!list.length) return null;
  return (
    <div className="vk-box amb-director">
      <span className="amb-mini">O Diretor</span>
      <span className="small">Sem ambição ativa, o Diretor trabalha em modo reconstrução: oportunidades para se reerguer, sem marcos a seguir. Declare uma nova quando quiser.</span>
    </div>
  );
}
