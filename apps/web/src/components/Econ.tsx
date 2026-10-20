// Spec 0.10.0 pib-15 and rnk-5: the GDP and the country's place in the world, in layers. The block shows the essentials
// (one line each, with a tip), the modal the chart since 1840, the sectors, the market of each good and the private
// fund, or the ten places and the evolution against two rivals.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { n0, n1, signed } from '../lib/format';
import { Info, Meter, Modal, Peek, Tip } from './ui';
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
  const [good, setGood] = useState<string | null>(null);
  if (!v) return <p className="quiet">Carregando…</p>;
  const mine = !id || id === v.id;
  return (
    <div className="gdp-detail">
      {mine ? (
        <GdpCompare />
      ) : (
        <>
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
          <Sec>PIB desde 1840</Sec>
          <Lines log label={`PIB de ${v.name} e de seus vizinhos de ranking desde 1840`} series={v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.map((p) => ({ year: p.year, v: p.gdp })) }))} />
        </>
      )}
      <p className="small quiet">A receita do Estado é {String(v.revenueShare).replace('.', ',')}% do PIB.</p>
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
                <button type="button" className="gg-row" onClick={() => setGood(gd.key)} aria-label={`${gd.label}: de onde vem e o que fazer`}>
                  <span className="gg-name">
                    <Icon name={gd.icon} />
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
                  <span className="k-chev" aria-hidden>
                    ›
                  </span>
                </button>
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
      {good && <GoodModal good={good} onClose={() => setGood(null)} />}
    </div>
  );
}

type Compare = NonNullable<Awaited<ReturnType<import('../engineClient').Engine['gdpCompare']>>>;

/** spec 0.10.1 pib-16: the four numbers and the chart against the states the player picks */
function GdpCompare() {
  const [pick, setPick] = useState<string[] | undefined>(undefined);
  const [group, setGroup] = useState<'default' | 'rivals' | 'neighbours' | 'great' | 'custom'>('default');
  const v = useView((e) => e.gdpCompare(pick), [JSON.stringify(pick)]) as Compare | null | undefined;
  if (!v) return <p className="quiet">Carregando…</p>;
  const choose = (gk: typeof group, ids: string[] | undefined) => {
    setGroup(gk);
    setPick(ids);
  };
  const groups: { k: typeof group; label: string; ids?: string[] }[] = [
    { k: 'default', label: 'Padrão' },
    ...(v.groups.rivals.length ? [{ k: 'rivals' as const, label: 'Rivais', ids: v.groups.rivals.map((x) => x.id).slice(0, 4) }] : []),
    { k: 'neighbours', label: 'Vizinhos de ranking', ids: v.groups.neighbours.map((x) => x.id).slice(0, 4) },
    { k: 'great', label: 'Grandes potências', ids: v.groups.great.map((x) => x.id).slice(0, 4) },
  ];
  const remove = (x: string) => choose('custom', v.chosen.filter((c) => c !== x));
  return (
    <>
      <div className="kpis-wrap">
        <span className="big-stat">
          <span className="v">{n0(v.gdp)}</span>
          <span className="k">PIB por ano</span>
        </span>
        <span className="big-stat">
          <span className={`v ${(v.growth1 ?? 0) < 0 ? 'neg' : 'pos'}`}>{pctTxt(v.growth1)}</span>
          <span className="k">em 1 ano</span>
        </span>
        <span className="big-stat">
          <span className={`v ${(v.growth10 ?? 0) < 0 ? 'neg' : 'pos'}`}>{pctTxt(v.growth10)}</span>
          <span className="k">em 10 anos</span>
        </span>
        <span className="big-stat">
          <span className={`v ${(v.growthAll ?? 0) < 0 ? 'neg' : 'pos'}`}>{pctTxt(v.growthAll)}</span>
          <span className="k">desde {v.since ?? '—'}</span>
        </span>
      </div>
      <Sec>
        PIB comparado <Info tip="Escala logarítmica: a inclinação da linha é o ritmo de crescimento. Linhas paralelas crescem no mesmo ritmo." label="Como ler o gráfico" />
      </Sec>
      <div className="seg gdp-cmp" role="group" aria-label="Comparar com">
        {groups.map((x) => (
          <button key={x.k} className={group === x.k ? 'on' : ''} aria-pressed={group === x.k} onClick={() => choose(x.k, x.ids)}>
            {x.label}
          </button>
        ))}
      </div>
      <Lines log label="PIB do seu país e dos comparados" series={v.series.map((s) => ({ id: s.id, name: s.name, color: s.color, note: s.growth10 !== undefined ? `${pctTxt(s.growth10)} em 10 anos` : undefined, points: s.points.map((p) => ({ year: p.year, v: p.gdp })) }))} />
      <div className="row gap wrap gdp-cmp-pick">
        {v.chosen.map((x) => (
          <button key={x} className="btn tiny ghost" onClick={() => remove(x)} aria-label={`Tirar ${v.all.find((a) => a.id === x)?.name ?? x} da comparação`}>
            {v.all.find((a) => a.id === x)?.name ?? x} <Icon name="no" />
          </button>
        ))}
        {v.chosen.length < 4 && (
          <select aria-label="Comparar com outro Estado" value="" onChange={(e) => e.target.value && choose('custom', [...v.chosen, e.target.value])}>
            <option value="">+ outro Estado</option>
            {v.all
              .filter((a) => !v.chosen.includes(a.id))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
          </select>
        )}
      </div>
    </>
  );
}

type GoodV = NonNullable<Awaited<ReturnType<import('../engineClient').Engine['good']>>>;

/** spec 0.10.1 rec-4: one good — your provinces that make it, the world's producers and exporters, the price, and
 *  what to do when it is short */
export function GoodModal({ good, onClose }: { good: string; onClose: () => void }) {
  const g = useGame();
  const v = useView((e) => e.good(good), [good]) as GoodV | null | undefined;
  return (
    <Modal title={v ? v.label : 'Bem'} onClose={onClose} className="good-modal">
      {!v ? (
        <p className="quiet">Carregando…</p>
      ) : (
        <div className="good-detail">
          <p className="row gap wrap good-head">
            <Icon name={v.icon} size={22} />
            <span className="small">
              Preço mundial <b className="num">{String(v.price).replace('.', ',')}×</b> · você produz <b className="num">{n1(v.made)}</b> e usa <b className="num">{n1(v.used)}</b> por ano
            </span>
            {v.scarce && <span className="k-badge bad">em falta</span>}
          </p>
          {v.hints.length > 0 && (
            <>
              <Sec>{v.scarce ? 'O que fazer' : 'Como ter mais'}</Sec>
              <ul className="good-hints small">
                {v.hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </>
          )}
          <Sec>Suas províncias</Sec>
          {v.provinces.length ? (
            <ul className="place-list good-provs">
              {v.provinces.map((p) => (
                <li key={p.id}>
                  <button className="link" onClick={() => g.setPanel({ kind: 'province', id: p.id })}>
                    {p.name}
                  </button>
                  <span className="num small">
                    {n1(p.value)}/ano · {p.share}%
                  </span>
                  {p.mine && <MineButton m={p.mine} pid={p.id} compact />}
                </li>
              ))}
            </ul>
          ) : (
            <p className="small quiet">Nenhuma província sua produz {v.label.toLowerCase()}.</p>
          )}
          <Sec>No mundo</Sec>
          <p className="small">Maiores produtores: {v.producers.map((x) => `${x.name} ${x.share}%`).join(' · ') || '—'}</p>
          <p className="small">Exportadores: {v.exporters.map((x) => x.name).join(' · ') || 'ninguém exporta'}</p>
          {v.prices.length > 1 && <Lines label={`Preço mundial de ${v.label}`} fmt={(x) => `${String(Math.round(x * 100) / 100).replace('.', ',')}×`} series={[{ id: v.key, name: 'preço mundial', color: 'var(--gilt)', points: v.prices.map((p) => ({ year: p.year, v: p.price })) }]} />}
        </div>
      )}
    </Modal>
  );
}

type MineV = NonNullable<NonNullable<Awaited<ReturnType<import('../engineClient').Engine['provinceResources']>>>['mine']>;

/** spec 0.10.1 rec-3: the mine works of a province — the level, what one more gives, and the button */
export function MineButton({ m, pid, compact }: { m: MineV; pid: string; compact?: boolean }) {
  const g = useGame();
  const full = m.level >= m.max;
  const label = m.building ? 'Minas em obra' : full ? `Minas ${m.level}/${m.max}` : `Abrir minas ${m.level}/${m.max}`;
  const tip = full
    ? 'As minas estão no nível máximo.'
    : `+${m.perLevel}% de extração${m.gain !== undefined ? ` · +${n1(m.gain)} por mês ao tesouro` : ''}${m.cost !== undefined ? ` · custa ${n0(m.cost)}` : ''}${m.months ? ` · ${m.months} meses` : ''}${m.blocked ? ` · ${m.blocked}` : ''}`;
  return (
    <Tip tip={tip}>
      <button className={`btn ${compact ? 'tiny' : 'small'} ${!full && !m.blocked ? 'primary' : ''}`} disabled={full || m.building || !m.allowed} onClick={() => void g.act({ type: 'invest', kind: 'mine', province: pid, borrow: !!m.blocked && m.allowed })}>
        <Icon name="mine" /> {label}
      </button>
    </Tip>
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
      <span className="quiet">Atualizam todo janeiro (o próximo: janeiro de {v.next}); a seta compara com o janeiro anterior.</span>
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

/** 0.19.7: the change since the first year on record */
const sinceTxt = (x?: { year: number; delta: number }) => (x ? <span className="small">{delta(x.delta)} desde {x.year}</span> : null);

export function PlaceDetail({ id, embedded }: { id?: string; embedded?: boolean }) {
  const g = useGame();
  const v = useView((e) => e.place(id), [id]);
  const why = useView((e) => (v ? e.powerWhy(v.id) : Promise.resolve(undefined)), [v?.id]);
  const [cat, setCat] = useState('gdp');
  if (!v) return <p className="quiet">Carregando…</p>;
  const ci = Math.max(0, v.ten.findIndex((t) => t.key === cat));
  const sel = v.ten[ci];
  const catSeries = v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.flatMap((p) => (p.pos?.[ci] ? [{ year: p.year, v: p.pos[ci] }] : [])) }));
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
      <p className="small quiet">
        Atualizam todo janeiro; o próximo é janeiro de {v.next}.{' '}
        <Info
          label="Sobre os rankings"
          tip="Poder é a força (PIB, indústria, exército, marinha, influência, estabilidade, em média geométrica) e decide a categoria. Pontuação é o país inteiro, com riqueza, liberdade e educação. As posições são medidas uma vez por ano, em janeiro, e ficam até o janeiro seguinte; a seta compara com o janeiro anterior."
        />
      </p>
      <>
<Sec>Poder ao longo dos anos</Sec>
        {sinceTxt(v.power.since)}
        <Lines invert label={`Posição em Poder de ${v.name} e de dois rivais`} series={v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.map((p) => ({ year: p.year, v: p.power })) }))} />
      </>
      <>
<Sec>Pontuação ao longo dos anos</Sec>
        {sinceTxt(v.score.since)}
        <Lines label={`Pontuação de ${v.name} e de dois rivais`} series={v.history.map((s) => ({ id: s.id, name: s.name, color: s.color, points: s.points.map((p) => ({ year: p.year, v: p.score })) }))} />
      </>
      <>
<Sec>As dez posições</Sec>
        <p className="small quiet">Toque numa categoria para ver como ela evoluiu.</p>
        <ul className="place-list place-cats">
          {v.ten.map((t) => (
            <li key={t.key}>
              <button type="button" className={t.key === sel.key ? 'on' : ''} aria-pressed={t.key === sel.key} onClick={() => setCat(t.key)}>
                <span>{t.label}</span>
                <Meter value={t.note} max={100} tone="gilt" label={`${t.label}: nota ${t.note}`} />
                <b className="num">{t.pos}º</b>
                <span className="small">{delta(t.delta)}</span>
              </button>
            </li>
          ))}
        </ul>
        <Sec>{sel.label} ao longo dos anos</Sec>
        {sinceTxt(sel.since)}
        {catSeries.some((s) => s.points.length > 1) ? (
          <Lines invert label={`Posição em ${sel.label} de ${v.name} e de dois rivais`} series={catSeries} />
        ) : (
          <p className="small quiet">As posições por categoria começam a ser guardadas agora; o gráfico ganha um ponto a cada janeiro.</p>
        )}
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
          {why.subjects.length > 0 && (
            <p className="small">
              Com {why.subjects.map((x) => x.name).join(', ')}
              {why.own !== undefined && <span className="quiet"> · sozinho, {String(why.own).replace('.', ',')}</span>}{' '}
              <Info
                label="Dependências no Poder"
                tip={`O exército, a marinha, o PIB, a indústria e a população das dependências cuja política externa e tropas ${why.name} comanda somam no Poder (${why.subjects.map((x) => `${x.name}, ${x.autonomy}`).join('; ')}). Domínios decidem as próprias guerras e não entram.`}
              />
            </p>
          )}
        </>
      )}
      {!embedded && (
        <button className="btn small" onClick={() => g.setPanel({ kind: 'powers' })}>
          Ver os rankings
        </button>
      )}
    </div>
  );
}
