// Parliament (docs/03 § 3.6): the chamber as a seat bar, the cabinet and its majority, the next election; for the
// player, who forms the government, early elections, official candidates and the autopilot switch.
import { useState } from 'react';
import type { Ideology } from '@mp/shared';
import { useGame } from '../game/GameContext';
import type { StateV } from '../game/types';
import { n0 } from '../lib/format';
import { Tip } from './ui';
import { Icon } from './icons';

type ParlV = NonNullable<StateV['parliament']>;

/** One hue per party, readable on both themes (left–right: dark blue to red). */
export const PARTY_COLOR: Record<string, string> = {
  reactionary: '#3b4a6b',
  clerical: '#6b5a8e',
  conservative: '#4f7bb0',
  nationalist: '#8a6a3a',
  liberal: '#c9a23c',
  radical: '#d0703a',
  socialist: '#b23a3a',
};

function Seats({ p }: { p: ParlV }) {
  return (
    <div className="seats" role="img" aria-label={p.parties.map((x) => `${x.name} ${x.seats}`).join(', ')}>
      <div className="seats-bar">
        {p.parties
          .filter((x) => x.seats > 0)
          .map((x) => (
            <span key={x.id} className={x.inCabinet ? 'gov' : ''} style={{ width: `${x.seats}%`, background: PARTY_COLOR[x.id] }} title={`${x.name}: ${x.seats}`} />
          ))}
        <i className="seats-half" aria-hidden />
      </div>
      <ul className="seats-legend">
        {p.parties.map((x) => (
          <li key={x.id} className={x.inCabinet ? 'gov' : ''}>
            <b style={{ background: PARTY_COLOR[x.id] }} />
            {x.name} {x.seats}
            {x.swing ? <span className={x.swing > 0 ? 'pos' : 'neg'}> ({x.swing > 0 ? '+' : ''}{x.swing})</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Parliament({ p, isPlayer }: { p: ParlV; isPlayer: boolean }) {
  const g = useGame();
  const [back, setBack] = useState<Ideology>((p.cabinetIds[0] as Ideology) ?? 'liberal');
  const others = p.options.filter((o) => !o.current);
  return (
    <section className="parliament">
      <h4>
        <Icon name="government" /> Parlamento
      </h4>
      <Seats p={p} />
      <p className="small">
        Gabinete: <b>{p.cabinet || '—'}</b>, {p.cabinetSeats} de 100 cadeiras {p.majority ? <span className="pos">(maioria)</span> : <span className="neg">(minoria: pode cair)</span>}. Próxima eleição em {p.nextElection} ({p.nextElectionIn} meses).
      </p>
      {isPlayer && p.pending && (
        <div className="formation">
          <p className="small">
            <b>Quem forma o governo?</b> Nenhum partido tem maioria. Uma coalizão governa com folga; uma minoria governa, mas cai com facilidade.
          </p>
          <div className="row gap wrap">
            {p.options.map((o) => (
              <button key={o.name} className={`btn small ${o.majority ? 'primary' : ''}`} onClick={() => g.act({ type: 'parliament.cabinet', parties: o.parties })}>
                {o.name} ({o.seats})
              </button>
            ))}
          </div>
        </div>
      )}
      {isPlayer && (
        <>
          <div className="row gap wrap parl-actions">
            <Tip tip={<span className="bd">Novas eleições já. Custa estabilidade; serve para trocar uma câmara hostil, com risco de piorar.</span>}>
              <button className="btn small" disabled={!!p.dissolveWait || p.pending} onClick={() => g.act({ type: 'parliament.dissolve' })}>
                Convocar eleições{p.dissolveWait ? ` (em ${p.dissolveWait} m)` : ''}
              </button>
            </Tip>
            {p.constitutional && !p.pending && others.length > 0 && (
              <Tip tip={<span className="bd">Na monarquia constitucional, a coroa nomeia o gabinete. Trocá-lo custa estabilidade e só pode ser feito a cada 2 anos.</span>}>
                <select
                  className="small"
                  value=""
                  disabled={!!p.dismissWait}
                  onChange={(e) => {
                    const o = others.find((x) => x.name === e.target.value);
                    if (o) g.act({ type: 'parliament.cabinet', parties: o.parties });
                  }}
                  aria-label="Trocar o gabinete"
                >
                  <option value="">{p.dismissWait ? `Trocar gabinete (em ${p.dismissWait} m)` : 'Trocar gabinete…'}</option>
                  {others.map((o) => (
                    <option key={o.name} value={o.name}>
                      {o.name} ({o.seats}
                      {o.majority ? '' : ', minoria'})
                    </option>
                  ))}
                </select>
              </Tip>
            )}
          </div>
          <div className="row gap wrap parl-actions">
            {p.backed ? (
              <span className="small quiet">Candidatos oficiais desta eleição: {p.backed}.</span>
            ) : (
              <>
                <select className="small" value={back} onChange={(e) => setBack(e.target.value as Ideology)} aria-label="Partido a apoiar">
                  {p.parties.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
                <Tip tip={<span className="bd">O governo apoia os candidatos de um partido na próxima eleição: mais votos para ele, menos legitimidade para você.</span>}>
                  <button className="btn small" onClick={() => g.act({ type: 'parliament.back', party: back })}>
                    Candidatos oficiais ({n0(p.backCost)})
                  </button>
                </Tip>
              </>
            )}
          </div>
          <label className="check small">
            <input type="checkbox" checked={p.auto} onChange={(e) => g.act({ type: 'settings.set', settings: { autoPolitics: e.target.checked } }, { quiet: true })} /> Política automática: o gabinete se forma sozinho depois de eleições e quedas
          </label>
          <details className="forecast-votes">
            <summary className="small">Se a eleição fosse hoje</summary>
            <ul className="plain small">
              {p.parties.map((x) => (
                <li key={x.id}>
                  <b>{x.name}</b> ~{x.forecast}% dos votos{x.why?.length ? `: ${x.why.join('; ')}` : ''}
                </li>
              ))}
            </ul>
            <p className="small quiet">Com voto distrital, os partidos grandes ganham mais cadeiras do que votos.</p>
          </details>
        </>
      )}
    </section>
  );
}
