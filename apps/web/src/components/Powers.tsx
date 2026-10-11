// Spec 0.10.0 rnk-5: the Rankings (once the powers panel). A row of categories on top (Power, Score and the ten) that
// scrolls inside itself; the list with flag, place, value, the grade's bar and the year's change; the player
// highlighted; the continent filter. In Power, the great, secondary and minor powers apart, with "rising" and
// "declining" between them. A tap opens a state.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { n0, n1 } from '../lib/format';
import { Info, Meter } from './ui';
import { Icon } from './icons';
import { StateFlag } from './Flag';

type Row = NonNullable<Awaited<ReturnType<import('../engineClient').Engine['rankings']>>>['rows'][number];

/** a category's value as the screen shows it */
function valueTxt(key: string, v: number | undefined): string {
  if (v === undefined) return '—';
  if (key === 'population') return `${n1(v / 1000)} mi`;
  if (key === 'wealth') return n1(v);
  if (key === 'power') return n1(v);
  return n0(v);
}

export function PowersPanel() {
  const g = useGame();
  const v = useView((e) => e.rankings(), []);
  const [key, setKey] = useState('power');
  const [continent, setContinent] = useState<string | null>(null);
  if (!v) return <div className="quiet pad">Carregando…</div>;
  const pos = (r: Row) => r.pos[key] ?? 999;
  const rows = v.rows.filter((r) => !continent || r.continent === continent).sort((a, b) => pos(a) - pos(b));
  const top = v.tops[key] ?? 1;
  const grade = (r: Row) => (key === 'power' || key === 'score' ? ((r.value[key] ?? 0) / top) * 100 : (r.note[key] ?? 0));
  const label = v.keys.find((k) => k.key === key)?.label ?? key;
  const row = (r: Row) => {
    const d = r.delta[key] ?? 0;
    return (
      <li key={r.id}>
        <button className={`power-row${r.mine ? ' mine' : ''}`} onClick={() => g.setPanel({ kind: 'state', id: r.id })}>
          <span className="pr-rank num">{pos(r)}</span>
          <StateFlag id={r.id} size={13} color={r.color} />
          <span className="pr-name">
            {r.name} <small className="num">· {valueTxt(key, r.value[key])}</small>
            {(key === 'army' || key === 'navy') && r.locked?.[key] && <Icon name="lock" label="Limitado por tratado" />}
            {key === 'power' && r.mark && <span className={`k-badge ${r.mark === 'rising' ? 'good' : 'warn'}`}>{r.mark === 'rising' ? 'em ascensão' : 'em declínio'}</span>}
          </span>
          <Meter value={grade(r)} max={100} tone="gilt" label={`${label} de ${r.name}`} />
          <span className={`pr-delta small ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>{d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '—'}</span>
        </button>
      </li>
    );
  };
  const me = v.rows.find((r) => r.mine);
  const shown = key === 'power' ? rows : rows.slice(0, 15);
  const meOutside = me && !shown.includes(me) && rows.includes(me);
  return (
    <div className="powers pad">
      <h2>
        <Icon name="crown" /> Rankings <span className="small quiet">janeiro de {v.year}</span>
      </h2>
      <div className="seg rank-cats" role="tablist" aria-label="Categoria">
        {v.keys.map((k) => (
          <button key={k.key} role="tab" aria-selected={key === k.key} className={key === k.key ? 'on' : ''} onClick={() => setKey(k.key)}>
            {k.label}
          </button>
        ))}
      </div>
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
      {key === 'power' ? (
        <>
          <p className="small quiet">
            Poder decide a categoria <Info tip={`Os ${v.gpTop} primeiros por dois anos seguidos são grandes potências e mantêm o posto até o ${v.gpKeep}º; secundárias vão até o ${v.secondaryTop}º. Poder é a média geométrica das notas de PIB, indústria, exército, marinha, influência e estabilidade.`} label="Como o Poder decide" />
          </p>
          {(['great_power', 'secondary'] as const).map((t) => {
            const list = rows.filter((r) => r.tier === t);
            return list.length ? (
              <section key={t}>
                <h5 className="powers-head">{t === 'great_power' ? 'Grandes potências' : `Secundárias · até o ${v.secondaryTop}º`}</h5>
                <ul className="powers-list">{list.map(row)}</ul>
              </section>
            ) : null;
          })}
          {rows.some((r) => r.tier === 'minor') && (
            <details className="powers-minor">
              <summary>Demais Estados ({rows.filter((r) => r.tier === 'minor').length})</summary>
              <ul className="powers-list">{rows.filter((r) => r.tier === 'minor').map(row)}</ul>
            </details>
          )}
        </>
      ) : (
        <>
          <ul className="powers-list">{shown.map(row)}</ul>
          {meOutside && (
            <>
              <p className="small quiet powers-gap">⋯</p>
              <ul className="powers-list">{row(me)}</ul>
            </>
          )}
          {rows.length > shown.length && (
            <details className="powers-minor">
              <summary>Todos ({rows.length})</summary>
              <ul className="powers-list">{rows.slice(15).map(row)}</ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}
