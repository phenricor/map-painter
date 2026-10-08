import { useGame, useView } from '../game/GameContext';
import { INVEST_PT, MOVEMENT_KIND_PT, TERRAIN_PT, n0, n1, nm, pop } from '../lib/format';
import { Icon } from './icons';
import { Meter, ShareBar, Tip } from './ui';
import type { InvestmentKind } from '@mp/shared';

export function ProvincePanel({ id }: { id: string }) {
  const g = useGame();
  const p = useView((e) => e.province(id), [id]);
  if (!p) return <div className="pad quiet">Carregando província…</div>;
  const occupied = p.controller !== p.owner;
  return (
    <div className="province">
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
      </header>

      <dl className="facts">
        <div>
          <dt>População</dt>
          <dd>{pop(p.population)}</dd>
        </div>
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
      </dl>

      <h4>Cultura</h4>
      <ShareBar items={p.cultures} />
      <h4>Religião</h4>
      <ShareBar items={p.religions} />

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
      {p.movements.length > 0 && (
        <ul className="plain small">
          {p.movements.map((m) => (
            <li key={m.id}>
              {m.name} <span className="quiet">({MOVEMENT_KIND_PT[m.kind] ?? m.kind}, força {m.strength})</span>
            </li>
          ))}
        </ul>
      )}

      {p.isPlayer ? (
        <>
          <h4>Investimentos</h4>
          <ul className="invest">
            {p.investments.map((i) => (
              <li key={i.kind}>
                <span>{INVEST_PT[i.kind]}</span>
                {i.inProgress !== undefined ? (
                  <span className="quiet small">em obras, {i.inProgress} meses</span>
                ) : (
                  <span className="row gap">
                    {!i.blocked && i.gain !== undefined && <span className={`small ${i.gain > 0 ? 'pos' : 'quiet'}`}>+{nm(i.gain)}/mês</span>}
                    <Tip
                      tip={
                        i.blocked ? (
                          <span className="bd">{i.blocked}</span>
                        ) : (
                          <span className="bd">
                            Custa {n0(i.cost)} do tesouro.
                            {i.gain !== undefined && i.gain > 0 ? ` Rende +${nm(i.gain)}/mês depois da obra: paga-se em ${n1(i.cost / i.gain / 12)} anos.` : ''}
                            {i.kind === 'railway' ? ' Ferrovias contam a rede: ligar províncias à capital aumenta a produção de todas elas.' : ''}
                          </span>
                        )
                      }
                    >
                      <button className="btn small" disabled={!!i.blocked} onClick={() => g.act({ type: 'invest', kind: i.kind as InvestmentKind, province: p.id })}>
                        Investir {n0(i.cost)}
                      </button>
                    </Tip>
                  </span>
                )}
              </li>
            ))}
          </ul>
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
            <button className="btn small ghost" onClick={() => g.act({ type: 'colony.abandon', province: p.id })}>
              Abandonar a colônia
            </button>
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
      ) : (
        <div className="row gap wrap">
          <button className="btn small" onClick={() => g.setPanel({ kind: 'state', id: p.owner })}>
            Ver {p.ownerName}
          </button>
          <button className="btn small" onClick={() => g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'diplomacy', target: p.owner })}>
            Diplomacia
          </button>
        </div>
      )}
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
