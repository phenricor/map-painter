// Peaceful paths (spec 0.5.0 § 6): the union by plebiscite with the engine's own conditions per kin state (con-7,
// prototype c-uniao), and modernization with its threshold and each decision's cost, gain and loss (con-8/9,
// prototype c-moderniza).
import type * as E from '@mp/engine';
import { useGame } from '../game/GameContext';
import type { ResearchV } from '../game/types';
import { Icon } from './icons';
import { StateFlag } from './Flag';
import { presetAudience } from './Audience';
import { Gauge, Req } from './visual';

type Progression = NonNullable<ReturnType<typeof E.progressionView>>;

function GainLoss({ gains, losses }: { gains: string[]; losses: string[] }) {
  return (
    <span className="gl-pair small">
      {gains.length > 0 && (
        <span className="gl-line">
          <span className="g">ganha</span>
          <span>{gains.join(' · ')}</span>
        </span>
      )}
      {losses.length > 0 && (
        <span className="gl-line">
          <span className="l">perde</span>
          <span>{losses.join(' · ')}</span>
        </span>
      )}
    </span>
  );
}

/** opens the integration audience with a kin state, on the annexation by plebiscite */
export function openIntegration(g: ReturnType<typeof useGame>, target: string): void {
  presetAudience(target, { topic: 'integrate', level: 'annex', terms: 'plebiscite' });
  g.openAudience(target);
}

/** Kin states and the union by plebiscite: what is missing, state by state, with the engine's numbers. */
export function KinUnion({ r, focus }: { r: Progression; focus?: string }) {
  const g = useGame();
  const mineMissing = r.kinMine.filter((c) => !c.ok);
  return (
    <section className="kin-union" id="kin-union">
      <p className="ov-eyebrow">
        <Icon name="people" /> União por plebiscito
      </p>
      <p className="small quiet">Todo ano, um Estado irmão pronto pode votar pela união. Cada um lista as condições do motor; “pronto” só quando todas valem.</p>
      {mineMissing.length > 0 && (
        <div className="vk-box warn">
          <b className="small">Do seu lado falta</b>
          {mineMissing.map((c) => (
            <Req key={c.key} label={c.label} have={c.have} need={c.need} ok={c.ok} />
          ))}
        </div>
      )}
      <ul className="kin-boxes">
        {r.kin.map((k) => {
          const shown = k.conds.filter((c) => !c.ok || ['national', 'relation', 'link', 'power'].includes(c.key));
          return (
            <li key={k.id} id={`kin-${k.id}`} className={`vk-box ${focus === k.id ? 'focus' : ''}`}>
              <div className="row between">
                <b>
                  <StateFlag id={k.id} size={12} /> {k.name}
                </b>
                {k.ready ? <span className="small pos">pronto</span> : <span className="small neg">faltam {k.missing}</span>}
              </div>
              {k.ready && mineMissing.length === 0 ? (
                <Req label="Todas as condições" ok />
              ) : (
                shown.map((c) => <Req key={c.key} label={c.label} have={c.have} need={c.need} ok={c.ok} />)
              )}
              {k.ready && <span className="small quiet">Chance de votar pela união: cerca de {Math.max(1, k.chancePct)}% ao ano, ou na audiência, agora.</span>}
              <span className="row gap">
                <button className={`btn small ${k.ready ? 'primary' : ''}`} onClick={() => openIntegration(g, k.id)}>
                  Abrir audiência de integração
                </button>
                <button className="btn small ghost" onClick={() => g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'diplomacy', target: k.id })}>
                  Diplomacia
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Opening and modernization: the pressure against its threshold, and what each decision costs, gains and loses. */
export function Modernization({ r }: { r: ResearchV }) {
  const g = useGame();
  // modernization first, then opening or closing the country (prototype c-moderniza)
  const open = r.decisions.filter((d) => !d.blocked).sort((a, b) => Number(a.id === 'isolate' || a.id === 'open_country') - Number(b.id === 'isolate' || b.id === 'open_country'));
  return (
    <section className="research-branch modernize">
      <h4>Abertura e modernização</h4>
      <p className="small">{r.isolated ? 'O país está fechado ao estrangeiro: pesquisa e difusão de técnicas são mínimas.' : 'O país está aberto.'}</p>
      <Gauge
        value={r.pressure}
        label="Pressão para modernizar"
        shown={
          <>
            {r.pressure} <span className="quiet">de {r.pressureFloor}</span>
          </>
        }
        tone={r.pressure >= r.pressureFloor ? 'good' : 'warn'}
        marks={[{ at: r.pressureFloor, label: `${r.pressureFloor}`, tone: 'ink' }]}
      />
      {r.pressure < r.pressureFloor && <span className="small quiet">Abaixo de {r.pressureFloor}, modernizar custa o dobro e irrita o clero. Sobe com derrotas para grandes potências e exigências delas.</span>}
      {open.length === 0 ? (
        <div className="empty-card">
          <b>{r.isolated ? 'Fechado ao estrangeiro' : 'Nada a decidir agora'}</b>
          <span className="small">{[...new Set(r.decisions.map((d) => d.blocked))].slice(0, 2).join(' ')}</span>
        </div>
      ) : (
        <ul className="debt-opts decision-gl">
          {open.map((d) => (
            <li key={d.id}>
              <button className={`btn small ${d.id === 'isolate' ? 'ghost' : ''}`} onClick={() => void g.act({ type: 'decision.take', decision: d.id })}>
                {d.label}
              </button>
              <GainLoss gains={d.gains} losses={d.losses} />
            </li>
          ))}
        </ul>
      )}
      {r.decisions.some((d) => d.blocked && !d.blocked.startsWith('O país já')) && (
        <p className="small quiet">
          {r.decisions
            .filter((d) => d.blocked && !d.blocked.startsWith('O país já'))
            .map((d) => `${d.label}: ${d.blocked}`)
            .join(' · ')}
        </p>
      )}
    </section>
  );
}
