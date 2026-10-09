// The powers of the world (docs/DECISIONS "Painel de potências"): the ranking by power, by continent, with the
// great and secondary powers apart, last year's rises and falls, and the player highlighted. A tap opens a state.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { Meter, Swatch } from './ui';
import { Icon } from './icons';
import { StateFlag } from './Flag';
import { FlagStack } from './visual';

export function PowersPanel() {
  const g = useGame();
  const v = useView((e) => e.powers(), []);
  const [continent, setContinent] = useState<string | null>(null);
  if (!v) return <div className="quiet pad">Carregando…</div>;
  const rows = v.rows.filter((r) => !continent || r.continent === continent);
  const great = rows.filter((r) => r.tier === 'great_power');
  const second = rows.filter((r) => r.tier === 'secondary');
  const minor = rows.filter((r) => r.tier === 'minor');
  const me = v.rows.find((r) => r.mine);
  const row = (r: (typeof rows)[number]) => (
    <li key={r.id}>
      <button className={`power-row${r.mine ? ' mine' : ''}`} onClick={() => g.setPanel({ kind: 'state', id: r.id })}>
        <span className="pr-rank num">{r.rank}</span>
        <StateFlag id={r.id} size={13} color={r.color} />
        <span className="pr-name">
          {r.name}
          {r.mine && <small> · você</small>}
        </span>
        <Meter value={r.share * 100} max={100} tone="gilt" label={`Poder de ${r.name}`} />
        <span className={`pr-delta small ${r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : ''}`}>{r.delta > 0 ? `▲${r.delta}` : r.delta < 0 ? `▼${-r.delta}` : '—'}</span>
      </button>
      {r.fromVassals > 0 && (
        <span className="pr-vassals small quiet">
          <FlagStack ids={r.vassals.map((x) => x.id)} max={3} size={11} /> próprio {r.own} · <span className="gilt-text">vassalos +{r.fromVassals}</span>
          {r.vassals.length > 0 && ` (${r.vassals.slice(0, 2).map((x) => `${x.name} ${x.power}`).join(', ')}${r.vassals.length > 2 ? '…' : ''})`}
        </span>
      )}
    </li>
  );
  return (
    <div className="powers pad">
      <h2>
        <Icon name="crown" /> As potências do mundo
      </h2>
      <div className="seg powers-filter" role="tablist" aria-label="Filtrar por continente">
        <button role="tab" aria-selected={!continent} className={!continent ? 'on' : ''} onClick={() => setContinent(null)}>
          Mundo
        </button>
        {v.continents.map((c) => (
          <button key={c} role="tab" aria-selected={continent === c} className={continent === c ? 'on' : ''} onClick={() => setContinent(c)}>
            {c}
          </button>
        ))}
      </div>
      {great.length > 0 && (
        <>
          <h5 className="powers-head">Grandes potências</h5>
          <ul className="powers-list">{great.map(row)}</ul>
        </>
      )}
      {second.length > 0 && (
        <>
          <h5 className="powers-head">Potências secundárias · até o {v.secondaryTop}º</h5>
          <ul className="powers-list">{second.map(row)}</ul>
        </>
      )}
      {minor.length > 0 && (
        <details className="powers-minor">
          <summary>Demais Estados ({minor.length})</summary>
          <ul className="powers-list">{minor.map(row)}</ul>
        </details>
      )}
      {me && (
        <p className="small quiet powers-note">
          Você está em {me.rank}º. Grande potência: ficar entre os 5 primeiros em poder por dois anos seguidos, com prestígio ≥ 50. A barra é o poder (prestígio, exército, indústria, população); a seta, a mudança desde o ano passado.
        </p>
      )}
    </div>
  );
}
