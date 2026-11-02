// Spec 0.10.0 rnk-5: the Rankings (once the powers panel). A row of categories on top (Power, Score and the ten) that
// scrolls inside itself; the list with flag, place, value, the grade's bar and the year's change; the player
// highlighted; the continent filter. In Power, the great, secondary and minor powers apart, with "rising" and
// "declining" between them. A tap opens a state.
import { Fragment, useState } from 'react';
import { PlaceDetail } from './Econ';
import { useGame, useView } from '../game/GameContext';
import { n0, n1 } from '../lib/format';
import { Info, Meter, Modal, SubTabs } from './ui';
import { LeagueBlock } from './Power';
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
  const [detail, setDetail] = useState<string | null>(null);
  // spec 0.30.0: the championship of the leagues first; the rankings are its raw material
  const [view, setView] = useState<'league' | 'rankings'>('league');
  const head = <SubTabs tabs={[{ id: 'league', label: 'Campeonato' }, { id: 'rankings', label: 'Rankings' }]} value={view} onChange={setView} />;
  if (view === 'league')
    return (
      <div className="powers pad">
        {head}
        <LeagueBlock />
      </div>
    );
  if (!v) return <div className="quiet pad">Carregando…</div>;
  const pos = (r: Row) => r.pos[key] ?? 999;
  const rows = v.rows.filter((r) => !continent || r.continent === continent).sort((a, b) => pos(a) - pos(b));
  const top = v.tops[key] ?? 1;
  const grade = (r: Row) => (key === 'power' || key === 'score' ? ((r.value[key] ?? 0) / top) * 100 : (r.note[key] ?? 0));
  const label = v.keys.find((k) => k.key === key)?.label ?? key;
  const TIER_PT: Record<string, string> = { great_power: 'liga mundial', secondary: 'liga regional', minor: 'demais' };
  const row = (r: Row) => {
    const d = r.delta[key] ?? 0;
    const gp = r.tier === 'great_power';
    return (
      <li key={r.id}>
        <button className={`power-row${r.mine ? ' mine' : ''}${gp ? ' gp' : ''}`} onClick={() => setDetail(r.id)} aria-label={`${pos(r)}º ${r.name}: detalhe`}>
          <span className="pr-rank num">{pos(r)}</span>
          <StateFlag id={r.id} size={13} color={r.color} />
          <span className="pr-name">
            <span className="pr-title">
              {gp && <Icon name="crown" label="Grande potência" />} {r.name}
            </span>
            <small className="pr-sub">
              <span className="num">{valueTxt(key, r.value[key])}</span>
              {key === 'power' && <> · {TIER_PT[r.tier] ?? r.tier}</>}
              {key === 'power' && r.subjects ? <> · com {r.subjects} {r.subjects > 1 ? 'dependências' : 'dependência'}</> : null}
              {(key === 'army' || key === 'navy') && r.locked?.[key] && <Icon name="lock" label="Limitado por tratado" />}
              {key === 'power' && r.mark && <span className={`k-badge ${r.mark === 'rising' ? 'good' : 'warn'}`}>{r.mark === 'rising' ? 'em ascensão' : 'em declínio'}</span>}
            </small>
          </span>
          <Meter value={grade(r)} max={100} tone="gilt" label={`${label} de ${r.name}`} />
          <span className={`pr-delta small ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>{d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '—'}</span>
        </button>
      </li>
    );
  };
  const me = v.rows.find((r) => r.mine);
  const shown = rows.slice(0, key === 'power' ? Math.max(15, v.secondaryTop) : 15);
  const meOutside = me && !shown.includes(me) && rows.includes(me);
  return (
    <div className="powers pad">
      {head}
      <h2>
        <Icon name="crown" /> Rankings <span className="small quiet">janeiro de {v.year}</span>{' '}
        <Info label="Quando os rankings mudam" tip={`As posições são medidas uma vez por ano, em janeiro, e ficam até o janeiro seguinte (o próximo: janeiro de ${v.year + 1}). A seta compara com o janeiro anterior. Toque num país para ver a evolução de cada categoria.`} />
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
      {key === 'power' && (
        <p className="small quiet">
          Em ordem de Poder; a coroa marca a liga mundial <Info tip="As ligas são decididas pelo campeonato (aba Campeonato): pontuação acima do corte e uma prova de mérito para subir, dois anos abaixo do corte de permanência para cair. Poder é a média geométrica das notas de PIB, indústria, exército, marinha, influência e estabilidade. Toque num país para ver o detalhe." label="Como as ligas se decidem" />
        </p>
      )}
      <ul className="powers-list">
        {shown.map((r, i) => (
          <Fragment key={r.id}>
            {key === 'power' && !continent && i > 0 && pos(shown[i - 1]) <= v.gpTop && pos(r) > v.gpTop && (
              <li key={`cut-${r.id}`} className="powers-cut small quiet" aria-hidden="true">
                as {v.gpTop} primeiras em Poder
              </li>
            )}
            {row(r)}
          </Fragment>
        ))}
      </ul>
      {meOutside && (
        <>
          <p className="small quiet powers-gap">⋯</p>
          <ul className="powers-list">{row(me)}</ul>
        </>
      )}
      {rows.length > shown.length && (
        <details className="powers-minor">
          <summary>Todos ({rows.length})</summary>
          <ul className="powers-list">{rows.slice(shown.length).map(row)}</ul>
        </details>
      )}
      {detail && <RankDetail id={detail} rows={v.rows} gpTop={v.gpTop} gpKeep={v.gpKeep} secondaryTop={v.secondaryTop} onClose={() => setDetail(null)} />}
    </div>
  );
}

/** a country's place in the rankings: its category and why, its Power and where it comes from, the ten places */
function RankDetail({ id, rows, gpTop, gpKeep, secondaryTop, onClose }: { id: string; rows: Row[]; gpTop: number; gpKeep: number; secondaryTop: number; onClose: () => void }) {
  const g = useGame();
  const r = rows.find((x) => x.id === id);
  if (!r) return null;
  const p = r.pos.power;
  const tier =
    r.tier === 'great_power'
      ? r.mark === 'falling'
        ? `Grande potência em declínio: caiu para ${p}º. Mantém o posto até o ${gpKeep}º; abaixo disso, perde.`
        : `Grande potência: está entre os ${gpTop} primeiros. Mantém o posto enquanto ficar até o ${gpKeep}º.`
      : r.mark === 'rising'
        ? `Em ascensão: está entre os ${gpTop} primeiros. Depois de dois anos seguidos, vira grande potência.`
        : r.tier === 'secondary'
          ? `Secundária: está até o ${secondaryTop}º. Para virar grande potência, precisa ficar entre os ${gpTop} primeiros por dois anos.`
          : `Estado menor: abaixo do ${secondaryTop}º em Poder.`;
  return (
    <Modal
      title={`${p}º · ${r.name}`}
      onClose={onClose}
      footer={
        <button
          className="btn small"
          onClick={() => {
            onClose();
            g.setPanel({ kind: 'state', id });
          }}
        >
          Abrir {r.name}
        </button>
      }
    >
      <p className="rank-tier">
        <StateFlag id={id} size={13} color={r.color} /> {tier}
      </p>
      <PlaceDetail id={id} embedded />
    </Modal>
  );
}
