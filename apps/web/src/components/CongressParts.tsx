// The readable congress (spec 0.5.0 § 5, con-1 / con-2 / con-3): what each proposal gives and costs, the vote
// forecast with the engine's own count (vetoes marked), the corridors that say before the click who would take an
// offer, and the engine-built proposals the player can table.
import { useState } from 'react';
import { useGame } from '../game/GameContext';
import type { CongressV } from '../game/types';
import { Icon } from './icons';

type ProposalV = CongressV['proposals'][number];
type StakesV = ProposalV['ifPass'];

export function Stakes({ title, s }: { title: string; s: StakesV }) {
  if (!s.gains.length && !s.losses.length && !s.notes.length) return null;
  return (
    <span className="gl-pair small cg-stakes">
      <b className="gl-title">{title}:</b>
      {s.gains.length > 0 && (
        <span className="gl-line">
          <span className="g">ganha</span>
          <span>{s.gains.join(' · ')}</span>
        </span>
      )}
      {s.losses.length > 0 && (
        <span className="gl-line">
          <span className="l">perde</span>
          <span>{s.losses.join(' · ')}</span>
        </span>
      )}
      {s.notes.length > 0 && (
        <span className="gl-line">
          <span className="n">muda</span>
          <span>{s.notes.join(' · ')}</span>
        </span>
      )}
    </span>
  );
}

/** con-2: the forecast bar (yes against no, weighted), the verdict and the vetoes */
export function Forecast({ p }: { p: ProposalV }) {
  const f = p.forecast;
  if (!f) return null;
  const total = Math.max(1, f.yes + f.no);
  return (
    <div className="cg-forecast">
      <span className="cg-bar" role="img" aria-label={`Previsão: ${f.yes} ${f.sides.yes}, ${f.no} ${f.sides.no}`}>
        <span className="y" style={{ width: `${(f.yes / total) * 100}%` }} />
        <span className="n" style={{ width: `${(f.no / total) * 100}%` }} />
      </span>
      <p className="small quiet">
        Previsão: <b>{f.yes}</b> {f.sides.yes} × <b>{f.no}</b> {f.sides.no} · <span className={f.passes ? 'pos' : 'neg'}>{f.label}</span>
        {f.vetoBy.length > 0 && (
          <>
            {' · '}
            {f.vetoBy.map((v) => (
              <span key={v.id} className="cg-veto-wrap">
                <span className="cg-veto">veto</span> {v.name} (relação {v.rel} com o réu)
              </span>
            ))}
          </>
        )}
      </p>
    </div>
  );
}

/** con-3: one delegation in the corridors: its vote, its weight, and whether it would take each offer */
export function LobbyRow({ c, p, v }: { c: CongressV; p: ProposalV; v: ProposalV['votes'][number] }) {
  const g = useGame();
  const word = v.vote === 'yes' ? (p.forecast?.sides.yes ?? 'a favor') : v.vote === 'no' ? (p.forecast?.sides.no ?? 'contra') : 'indeciso';
  const ask = v.side === 'yes' ? p.yesLabel.toLowerCase() : p.noLabel.toLowerCase();
  const offer = (o: 'subsidy' | 'favor') => void g.act({ type: 'congress.lobby', congressId: c.id, proposalId: p.id, target: v.id, offer: o, vote: v.side });
  return (
    <li className="cg-lobby-row">
      <span className="small">
        <b>{v.state}</b> · {word} · peso {v.weight}
        {c.members.find((m) => m.id === v.id)?.vetoes ? <span className="cg-veto">veto</span> : null}
      </span>
      {v.pledged ? (
        <span className="small quiet">voto empenhado com {v.pledged}</span>
      ) : v.vote === v.side || !v.offers ? null : v.hardNo ? (
        <span className="small neg">{v.hardNo}</span>
      ) : (
        <span className="small cg-offers">
          <span className="quiet">pedir: {ask}</span>
          <span className="cg-offer">
            <button className="btn tiny" disabled={!v.offers.subsidy.accepts} onClick={() => offer('subsidy')} title={v.offers.subsidy.reason}>
              Subsídio {v.offers.subsidy.price}
            </button>{' '}
            {v.offers.subsidy.accepts ? <span className="pos">aceitaria</span> : <span className="neg">{v.offers.subsidy.reason?.startsWith('Tesouro') ? v.offers.subsidy.reason : 'recusaria'}</span>}
          </span>
          <span className="cg-offer">
            <button className="btn tiny ghost" disabled={!v.offers.favor.accepts} onClick={() => offer('favor')} title={v.offers.favor.reason}>
              Dever um favor
            </button>{' '}
            {v.offers.favor.accepts ? <span className="pos">aceitaria</span> : <span className="neg">recusaria</span>}
          </span>
        </span>
      )}
    </li>
  );
}

/** con-1: "Apresentar proposta" — the engine's templates for this congress, the blocked ones with their reason */
export function ProposeBox({ c }: { c: CongressV }) {
  const g = useGame();
  const [open, setOpen] = useState(false);
  if (!c.templates.length) return null;
  return (
    <div className="cg-propose">
      <button className="btn small" onClick={() => setOpen((x) => !x)} aria-expanded={open}>
        <Icon name="treaty" /> Apresentar proposta…
      </button>
      {!open && <p className="small quiet">Modelos: {c.templates.map((t) => t.label.toLowerCase()).join(' · ')}.</p>}
      {open && (
        <ul className="plain cg-templates">
          {c.templates.map((t) => (
            <li key={t.id}>
              <button className="choice" disabled={!!t.blocked} onClick={async () => (await g.act({ type: 'congress.template', congressId: c.id, template: t.id })).ok && setOpen(false)}>
                <span className="c-label">{t.label}</span>
                {t.description && <span className="c-fx">{t.description}</span>}
                {t.blocked && <span className="small neg">{t.blocked}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
