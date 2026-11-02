import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { INVEST_PT, MOVEMENT_KIND_PT, TERRAIN_PT, n0, pop } from '../lib/format';
import { Icon } from './icons';
import { ProvinceRuin } from './Punitive';
import { ProvinceWorks } from './EconomyParts';
import { GoodModal, MineButton } from './Econ';
import { Badge, Info, Meter, ShareBar, SubTabs, Tip } from './ui';
import { RegionModal, TradeRegionModal } from './Power';

export function ProvincePanel({ id }: { id: string }) {
  const g = useGame();
  const p = useView((e) => e.province(id), [id]);
  const pp = useView((e) => e.provincePopulation(id), [id]);
  const [tab, setTab] = useState<'summary' | 'invest'>('summary');
  const [region, setRegion] = useState(false);
  const [trade, setTrade] = useState(false);
  if (!p) return <div className="pad quiet">Carregando província…</div>;
  const occupied = p.controller !== p.owner;
  return (
    <div className="province">
      {region && <RegionModal region={p.power.region} owner={p.owner} onClose={() => setRegion(false)} />}
      {trade && p.power.trade && <TradeRegionModal id={p.power.trade.id} onClose={() => setTrade(false)} />}
      <header className="ph">
        <h2>{p.name}</h2>
        <p className="modern">{p.modernName}</p>
        <p className="owner">
          <button className="link" onClick={() => g.setPanel({ kind: 'state', id: p.owner })}>
            {p.ownerName}
          </button>
          {p.capitalOf && <span className="tag">capital</span>}
          {occupied && (
            <span className="neg">
              {' '}
              — ocupada por{' '}
              <button className="link" onClick={() => g.setPanel({ kind: 'state', id: p.controller })}>
                {p.controllerName}
              </button>
            </span>
          )}
        </p>
        {p.cores.length > 0 && p.cores.some((c) => c.id !== p.owner) && <p className="small quiet">Reivindicada por {p.cores.map((c) => c.name).join(', ')}</p>}
        {/* 0.8.1: acting on the owner comes first, in the header */}
        {!p.isPlayer && !p.colony && (
          <div className="row gap wrap ph-actions">
            <button className="btn small" onClick={() => g.setPanel({ kind: 'state', id: p.owner })}>
              Ver {p.ownerName}
            </button>
            <button className="btn small" onClick={() => g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'diplomacy', target: p.owner })}>
              <Icon name="diplomacy" /> Diplomacia
            </button>
          </div>
        )}
      </header>

      {p.isPlayer && (
        <SubTabs
          tabs={[
            { id: 'summary', label: 'Resumo' },
            { id: 'invest', label: 'Investir', count: p.investments.filter((i) => i.work).length || undefined },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {(!p.isPlayer || tab === 'summary') && (
        <>
        <dl className="facts">
          <div>
            <dt>População</dt>
            <dd>{pop(p.population)}</dd>
          </div>
          {pp && (
            <div>
              <dt>Região</dt>
              <dd>
                {pp.region.name} · {pp.region.continent}
              </dd>
            </div>
          )}
          {p.power.localGov && (
            <div>
              <dt>Governo local</dt>
              <dd>
                <button className="link" onClick={() => setRegion(true)}>
                  {p.power.localGov.loyalty} · {p.power.localGov.aligned ? 'alinhado' : 'desalinhado'} ›
                </button>
              </dd>
            </div>
          )}
          {p.power.trade && (
            <div>
              <dt>Comércio</dt>
              <dd>
                <button className="link" onClick={() => setTrade(true)}>
                  {p.power.trade.name}
                  {p.power.trade.dominant ? ` · domina ${p.power.trade.dominant}` : ''} ›
                </button>
              </dd>
            </div>
          )}
          <div>
            <dt>Produção</dt>
            <dd>{n0(p.production)}</dd>
          </div>
          <div>
            <dt>Terreno</dt>
            <dd>{TERRAIN_PT[p.terrain] ?? p.terrain}</dd>
          </div>
          <div>
            <dt>Porto</dt>
            <dd>{p.port ? (p.seaZone ? `sim (${p.seaZone})` : 'sim') : 'não'}</dd>
          </div>
          <div>
            <dt>Fortaleza</dt>
            <dd>{p.fortLevel ? `nível ${p.fortLevel}` : 'nenhuma'}</dd>
          </div>
          {Object.entries(p.peaceWorks)
            .filter(([, n]) => Number(n) > 0)
            .map(([k, n]) => (
              <div key={k}>
                <dt>{INVEST_PT[k]}</dt>
                <dd>{Number(n) > 1 ? `nível ${n}` : 'sim'}</dd>
              </div>
            ))}
        </dl>

        {pp && (
          <>
            {/* spec 0.9.0 pop-10: poverty and the immigrant minorities */}
            <h4>
              Pobreza{' '}
              <Info
                tip={
                  <span className="bd">
                    {Object.entries(pp.parts).map(([k, v]) => (
                      <span key={k} className="bd-row">
                        <span>{k}</span>
                        <b className={v < 0 ? 'pos' : 'neg'}>{`${v > 0 ? '+' : '−'}${String(Math.abs(v)).replace('.', ',')}`}</b>
                      </span>
                    ))}
                    <span className="small">Anda devagar até {pp.target}.</span>
                  </span>
                }
                label="Partes da pobreza"
              />
            </h4>
            <div className="prov-poverty">
              <Meter value={pp.poverty} tone={pp.poverty >= 40 ? 'bad' : 'gilt'} marker={50} label="Pobreza" />
              <b className="num">{pp.poverty}</b>
            </div>
            {pp.immigrants.length > 0 && (
              <p className="small">
                Imigrantes ({pp.immigrantShare}%): {pp.immigrants.slice(0, 3).map((x) => `${x.name} ${Math.round(x.share * 100)}%`).join(' · ')}
                {pp.tension && (
                  <>
                    {' '}
                    <Badge tone={pp.tension.enclave ? 'bad' : 'warn'} tip={`Agitação +${pp.tension.unrest}${pp.tension.enclave ? '; com mais imigrantes que locais, a assimilação anda mais devagar (enclave)' : ''}.`}>
                      {pp.tension.enclave ? 'tensão nativista' : 'tensão'}
                    </Badge>
                  </>
                )}
              </p>
            )}
            {/* spec 0.15.0 pur-1/pur-3: work waiting for hands, and the contract workers */}
            {(pp.labor.shortage > 0 || pp.labor.contractedK > 0) && (
              <div className="prov-labor">
                <Tip tip={`Postos de trabalho ${pop(pp.labor.jobs)} · braços ${pop(pp.labor.hands)}. A falta de braços vem do que a província produz por habitante comparado ao resto do mundo; ela puxa os contratados de uma região-foco de Mão de obra.`}>
                  <span className="prov-poverty">
                    <Meter value={pp.labor.shortage} max={60} tone="bad" label="Falta de braços" />
                    <b className="num">{pp.labor.shortage}% ⓘ</b>
                  </span>
                </Tip>
                {pp.labor.contractedK > 0 && (
                  <p className="small">
                    Contratados: {pop(pp.labor.contractedK)} ({String(pp.labor.contracted).replace('.', ',')}%) · vencem no ano que vem {pop(pp.labor.endingNextYear)}, dos quais ~{pop(pp.labor.goingHome)} voltam
                  </p>
                )}
                {pp.labor.purpose && <p className="small quiet">Região-foco: {pp.labor.purpose}</p>}
              </div>
            )}
            {/* spec 0.14.0 imi-7: the focus of immigration is the province's region */}
            {pp.mine && (
              <p className="small prov-focus">
                {pp.focus ? <Badge tone="good">região-foco de imigração</Badge> : null}{' '}
                <Tip tip={pp.focus ? `${pp.region.name} deixa de receber as chegadas primeiro; a despesa do foco acaba.` : pp.canFocus ?? `Quem chega ao país vem antes para as províncias de ${pp.region.name}, e o país atrai um pouco mais; custa 1% da receita por mês.`}>
                  <button className="btn tiny" disabled={!pp.focus && !!pp.canFocus} onClick={() => void g.act({ type: 'immigration.focus', region: pp.region.id, on: !pp.focus })}>
                    {pp.focus ? 'Tirar o foco da região' : 'Tornar a região foco de imigração'}
                  </button>
                </Tip>
              </p>
            )}
          </>
        )}
        <h4>Cultura</h4>
        <ShareBar items={p.cultures} />
        <h4>Religião</h4>
        <ShareBar items={p.religions} />

        <ProvinceResources id={id} />
        <h4>Economia e sociedade</h4>
        <p className="small quiet rail-status">
          <Icon name="railway" /> {p.rail.connected ? `Na rede ferroviária: +${p.rail.bonus}% de produção` : p.rail.hasRails ? 'Trilhos isolados: falta ligá-los à capital' : 'Fora da rede ferroviária'}
        </p>
        <div className="meters">
          <MeterRow label="Desenvolvimento" value={p.development} max={20} />
          <MeterRow label="Indústria" value={p.industry} max={10} hint={`Teto atual: ${p.maxIndustry} (tecnologia industrial)`} />
          <MeterRow
            label="Infraestrutura"
            value={p.infrastructure}
            max={5}
            hint={`Ferrovias a partir do nível ${p.rail.level}. ${p.rail.connected ? `Na rede ferroviária de ${p.ownerName}: +${p.rail.bonus}% de produção, mais suprimento na guerra e menos agitação.` : p.rail.hasRails ? 'Tem trilhos, mas não está ligada à capital.' : 'Ainda sem ferrovia.'}`}
          />
          <MeterRow label="Alfabetização" value={p.literacy} max={100} suffix="%" />
          <MeterRow label="Agitação" value={p.unrest} max={100} tone={p.unrest > 40 ? 'bad' : 'ink'} />
          {p.coreInYears !== undefined && <p className="small">Colônia recente: vira núcleo em {p.coreInYears} anos.</p>}
        </div>
        <ProvinceRuin pid={p.id} />
        {p.movements.length > 0 && (
          <ul className="plain small">
            {p.movements.map((m) => (
              <li key={m.id}>
                {m.name} <span className="quiet">({MOVEMENT_KIND_PT[m.kind] ?? m.kind}, força {m.strength})</span>
              </li>
            ))}
          </ul>
        )}
        </>
      )}

      {p.isPlayer ? (
        tab === 'invest' && (
          <>
          <ProvinceWorks province={p.id} items={p.investments} />
          {p.capitalMove && (
            <div className="capital-move">
              {p.capitalMove.inProgress !== undefined ? (
                <p className="small">A capital está sendo transferida para cá: faltam {p.capitalMove.inProgress} meses.</p>
              ) : (
                <Tip
                  tip={
                    <span className="bd">
                      {p.capitalMove.blocked ??
                        `Custa ${n0(p.capitalMove.cost)} e leva 24 meses. A corte, a velha capital e os conservadores resistem: legitimidade e estabilidade caem, e no meio do caminho será preciso insistir, comprar apoio ou desistir.`}
                    </span>
                  }
                >
                  <button className="btn small ghost" disabled={!!p.capitalMove.blocked} onClick={() => g.act({ type: 'capital.move', province: p.id })}>
                    Tornar capital ({n0(p.capitalMove.cost)})
                  </button>
                </Tip>
              )}
            </div>
          )}
          </>
        )
      ) : p.colony ? (
        <div className="colony">
          {p.colony.by ? (
            <p className="small">
              {p.colony.by.mine ? 'Nossa colônia' : `Colônia de ${p.colony.by.name}`} em curso: faltam {p.colony.by.months} meses.
            </p>
          ) : (
            <p className="small">Terra nativa, sem Estado: pode ser colonizada.</p>
          )}
          {p.colony.by?.mine ? (
            <AbandonColony province={p.id} spent={p.colony.by.spent} />
          ) : (
            !p.colony.by && (
              <Tip
                tip={
                  <span className="bd">
                    {p.colony.blocked ??
                      `Custa ${n0(p.colony.cost)} e leva ${p.colony.months} meses${p.colony.tech ? ` (exige ${p.colony.tech})` : ''}. Os nativos resistem: ${p.colony.risk}% ao mês de revolta, que atrasa ou destrói a colônia. A colônia nova começa pobre e agitada; o núcleo vem só depois de 25 anos.`}
                  </span>
                }
              >
                <button className="btn small" disabled={!!p.colony.blocked} onClick={() => g.act({ type: 'colony.establish', province: p.id })}>
                  Estabelecer colônia ({n0(p.colony.cost)})
                </button>
              </Tip>
            )
          )}
        </div>
      ) : null}
    </div>
  );
}

function MeterRow(props: { label: string; value: number; max: number; suffix?: string; tone?: 'bad' | 'ink'; hint?: string }) {
  const row = (
    <div className="meter-row">
      <span>{props.label}</span>
      <Meter value={props.value} max={props.max} tone={props.tone} label={props.label} />
      <span className="num">
        {props.value}
        {props.suffix ?? ''}
      </span>
    </div>
  );
  return props.hint ? <Tip tip={<span className="bd">{props.hint}</span>}>{row}</Tip> : row;
}

/** Abandoning a colony in progress shows the loss first (spec 0.5.0 con-10): the money spent and prestige. */
function AbandonColony({ province, spent }: { province: string; spent: number }) {
  const g = useGame();
  const [ask, setAsk] = useState(false);
  const loss = `perde os ${n0(spent)} gastos e prestígio −2`;
  if (!ask)
    return (
      <span className="col-abandon">
        <button className="btn small ghost" title={`Abandonar: ${loss}`} onClick={() => setAsk(true)}>
          Abandonar a colônia
        </button>
        <span className="small quiet">Abandonar: {loss}.</span>
      </span>
    );
  return (
    <span className="col-confirm small">
      <span>
        Abandonar a colônia: <b className="neg">{loss}</b>.
      </span>
      <span className="row gap">
        <button className="btn small" onClick={() => void g.act({ type: 'colony.abandon', province }).then(() => setAsk(false))}>
          Abandonar
        </button>
        <button className="btn small ghost" onClick={() => setAsk(false)}>
          Manter
        </button>
      </span>
    </span>
  );
}

/** spec 0.10.1 rec-2: the goods the province makes (icons, worth per year) and its mines, with the button */
function ProvinceResources({ id }: { id: string }) {
  const v = useView((e) => e.provinceResources(id), [id]);
  const [good, setGood] = useState<string | null>(null);
  if (!v || (!v.goods.length && !v.mine)) return null;
  const top = v.goods.slice(0, 5);
  return (
    <>
      <h4>
        Recursos{' '}
        <Info
          tip={
            <span className="bd">
              {v.goods.map((x) => (
                <span key={x.key} className="bd-row">
                  <span>{x.label}</span>
                  <b>{String(x.value).replace('.', ',')}/ano</b>
                </span>
              ))}
              {v.mine && <span className="small">Minas: cada nível dá +{v.mine.perLevel}% de extração (até {v.mine.max}).</span>}
              {v.extTechs.length > 0 && <span className="small">Também aumentam a extração: {v.extTechs.map((t) => `${t.name} (+${t.gain}%)`).join(', ')}.</span>}
            </span>
          }
          label="O que a província produz"
        />
      </h4>
      <div className="prov-goods">
        {top.map((x) => (
          <button key={x.key} type="button" className="vk-chip prov-good" onClick={() => setGood(x.key)} aria-label={`${x.label}: ${x.value} por ano`}>
            <Icon name={x.icon} /> {x.label} <span className="quiet num">{String(x.value).replace('.', ',')}</span>
          </button>
        ))}
        {v.mine && <MineButton m={v.mine} pid={id} compact />}
      </div>
      {good && <GoodModal good={good} onClose={() => setGood(null)} />}
    </>
  );
}
