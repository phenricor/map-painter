// Spec 0.10.0 pib-15 and rnk-5: the GDP and the country's place in the world, in layers. The block shows the essentials
// (one line each, with a tip), the modal the chart since 1840, the sectors, the market of each good and the private
// fund, or the ten places and the evolution against two rivals.
import { useGame, useView } from '../game/GameContext';
import { n0, n1, signed } from '../lib/format';
import { Info, Meter, Peek, Tip } from './ui';
import { Icon } from './icons';
import { Lines, Sec } from './visual';

const pctTxt = (v: number | undefined) => (v === undefined ? '—' : `${v >= 0 ? '+' : ''}${String(v).replace('.', ',')}%`);
const delta = (d: number) => (d > 0 ? <span className="pos">▲{d}</span> : d < 0 ? <span className="neg">▼{-d}</span> : <span className="quiet">—</span>);

/** the GDP line of the State summary: GDP and the year's growth; the tip has the parts; a tap opens the detail */
export function GdpLine({ id }: { id?: string }) {
  const v = useView((e) => e.gdpLine(id), [id]);
  if (!v) return null;
  const tip = (
    <span className="bd">
      {v.sectors.map((s) => `${s.label} ${s.value}%`).join(' · ')}
      <br />
      PIB por mil habitantes {n1(v.perThousand)} ({String(v.wageIndex).replace('.', ',')}× a média do mundo)
      {v.worldPos !== undefined && (
        <>
          <br />
          {v.worldPos}º em PIB e {v.wealthPos}º em riqueza no mundo
        </>
      )}
    </span>
  );
  return (
    <Peek className="ov-gdp" title="PIB" wide detail={() => <GdpDetail id={id} />}>
      <Icon name="economy" />
      <b className="num">PIB {n0(v.gdp)}</b>
      <span className="small quiet">por ano</span>
      <span className={`num ${(v.growth ?? 0) < 0 ? 'neg' : 'pos'}`}>{pctTxt(v.growth)}</span>
      <Info tip={tip} label="Sobre o PIB" />
    </Peek>
  );
}

export function GdpDetail({ id }: { id?: string }) {
  const v = useView((e) => e.gdpDetail(id), [id]);
  if (!v) return <p className="quiet">Carregando…</p>;
  return (
    <div className="gdp-detail">
      <div className="kpis-3">
        <span className="big-stat">
          <span className="v">{n0(v.gdp)}</span>
          <span className="k">PIB por ano</span>
        </span>
        <span className="big-stat">
          <span className="v">{n1(v.perThousand)}</span>
          <span className="k">por mil habitantes</span>
        </span>
        <span className="big-stat">
          <span className={`v ${(v.growth ?? 0) < 0 ? 'neg' : 'pos'}`}>{pctTxt(v.growth)}</span>
          <span className="k">no ano</span>
        </span>
      </div>
      <p className="small quiet">A receita do Estado é {String(v.revenueShare).replace('.', ',')}% do PIB.</p>
      <>
<Sec>PIB desde 1840</Sec>
        <Lines label={`PIB de ${v.name} e de seus vizinhos de ranking desde 1840`} series={v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.map((p) => ({ year: p.year, v: p.gdp })) }))} />
      </>
      <>
<Sec>Setores · valor e trabalhadores</Sec>
        <ul className="gdp-sectors">
          {v.sectors.map((s) => (
            <li key={s.key}>
              <span>{s.label}</span>
              <Meter value={s.value} max={100} tone="gilt" label={`${s.label}: ${s.value}% do valor`} />
              <span className="num small">
                {s.value}% · <span className="quiet">{s.workers}% dos trabalhadores</span>
              </span>
            </li>
          ))}
        </ul>
      </>
      {v.goods.length > 0 && (
        <>
<Sec>Mercado · saldo e preço mundial</Sec>
          {v.trade && (
            <p className="small quiet">
              Exporta {n1(v.trade.exports)} e importa {n1(v.trade.imports)} por mês{v.trade.opium ? ` · ópio rende ${n1(v.trade.opium)} por mês` : ''}
              {v.cornLaws ? ' · Leis do Trigo em vigor' : ''}.
            </p>
          )}
          <ul className="gdp-goods">
            {v.goods.map((gd) => (
              <li key={gd.key}>
                <span className="gg-name">
                  <b>{gd.label}</b>
                  {gd.scarce && <span className="k-badge bad">falta</span>}
                  <span className="small quiet">
                    produz {n1(gd.made)} · usa {n1(gd.used)}
                  </span>
                </span>
                <span className={`num ${gd.balance < 0 ? 'neg' : gd.balance > 0 ? 'pos' : 'quiet'}`}>{signed(gd.balance)}</span>
                <span className="num small">
                  {String(gd.price).replace('.', ',')}× {gd.trend > 0 ? '↑' : gd.trend < 0 ? '↓' : ''}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {v.fund && (
        <>
<Sec>Investimento privado</Sec>
          <p className="small">
            Fundo {n0(v.fund.value)} · entram {n0(v.fund.inflow)} por ano{v.fund.incentive ? ` · incentivos do Estado (custam ${n1(v.fund.incentiveCost)} por ano)` : ''}.
          </p>
          <p className="small quiet">{v.fund.built.length ? `Construiu neste ano: ${v.fund.built.join('; ')}.` : 'Nada construído neste ano.'}</p>
          <FundIncentive on={v.fund.incentive} cost={v.fund.incentiveCost} />
        </>
      )}
    </div>
  );
}

function FundIncentive({ on, cost }: { on: boolean; cost: number }) {
  const g = useGame();
  return (
    <Tip tip={on ? 'Retirar os incentivos poupa o tesouro; o fundo cresce menos.' : `O fundo recebe 30% a mais por ano; custa ${n1(cost)} por ano ao tesouro.`}>
      <button className="btn small" onClick={() => void g.act({ type: 'fund.incentive', on: !on })}>
        {on ? 'Retirar incentivos' : 'Incentivar o investimento privado'}
      </button>
    </Tip>
  );
}

/** rnk-5 "Seu lugar": Power and Score, with the year's change; the tip has the ten places; a tap opens the evolution */
export function PlaceLine({ id }: { id?: string }) {
  const v = useView((e) => e.place(id), [id]);
  if (!v) return null;
  const tip = (
    <span className="place-ten">
      {v.ten.map((t) => (
        <span key={t.key}>
          {t.label} <b className="num">{t.pos}º</b> {delta(t.delta)}
        </span>
      ))}
    </span>
  );
  return (
    <Peek className="ov-place" title="Seu lugar no mundo" wide detail={() => <PlaceDetail id={id} />}>
      <Icon name="crown" />
      <span>
        Poder <b className="num">{v.power.pos}º</b> {delta(v.power.delta)}
      </span>
      <span>
        Pontuação <b className="num">{v.score.pos}º</b> {delta(v.score.delta)}
      </span>
      <Info tip={tip} label="As dez posições" />
    </Peek>
  );
}

export function PlaceDetail({ id }: { id?: string }) {
  const g = useGame();
  const v = useView((e) => e.place(id), [id]);
  const why = useView((e) => (v ? e.powerWhy(v.id) : Promise.resolve(undefined)), [v?.id]);
  if (!v) return <p className="quiet">Carregando…</p>;
  return (
    <div className="place-detail">
      <div className="kpis-2">
        <span className="big-stat">
          <span className="v">{v.power.pos}º</span>
          <span className="k">em Poder · {String(v.power.value).replace('.', ',')}</span>
        </span>
        <span className="big-stat">
          <span className="v">{v.score.pos}º</span>
          <span className="k">em Pontuação · {v.score.value}</span>
        </span>
      </div>
      <p className="small quiet">Poder é a força (PIB, indústria, exército, marinha, influência, estabilidade, em média geométrica) e decide a categoria. Pontuação é o país inteiro, com riqueza, liberdade e educação.</p>
      <>
<Sec>Poder ao longo dos anos</Sec>
        <Lines invert label={`Posição em Poder de ${v.name} e de dois rivais`} series={v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.map((p) => ({ year: p.year, v: p.power })) }))} />
      </>
      <>
<Sec>Pontuação ao longo dos anos</Sec>
        <Lines label={`Pontuação de ${v.name} e de dois rivais`} series={v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.map((p) => ({ year: p.year, v: p.score })) }))} />
      </>
      <>
<Sec>As dez posições</Sec>
        <ul className="place-list">
          {v.ten.map((t) => (
            <li key={t.key}>
              <span>{t.label}</span>
              <Meter value={t.note} max={100} tone="gilt" label={`${t.label}: nota ${t.note}`} />
              <b className="num">{t.pos}º</b>
              <span className="small">{delta(t.delta)}</span>
            </li>
          ))}
        </ul>
      </>
      {why && (
        <>
<Sec>De onde vem o Poder</Sec>
          <ul className="place-list">
            {why.parts.map((p) => (
              <li key={p.key}>
                <span>
                  {p.label} <span className="quiet small">peso {String(p.weight).replace('.', ',')}</span>
                </span>
                <Meter value={p.note} max={100} tone={p.note < 15 ? 'bad' : 'gilt'} label={`${p.label}: nota ${p.note}`} />
                <b className="num">{p.note}</b>
                <span />
              </li>
            ))}
          </ul>
          <p className="small quiet">Na média geométrica, uma nota muito baixa puxa o Poder inteiro para baixo.</p>
        </>
      )}
      <button className="btn small" onClick={() => g.setPanel({ kind: 'powers' })}>
        Ver os rankings
      </button>
    </div>
  );
}
