// The Colonies tab (spec 0.5.0 con-10/11, prototype c-colonias): a mini-map of where you colonize, the targets and the
// reach of your navy; colonies in progress with a ring of months and risk in steps; target tiles with cost and time as
// chips (blocked ones grey, with the reason); colonies beyond the map with value trend, unrest against the revolt line,
// a garrison and a sale; and a claim whose requirements tick off.
import { useEffect, useState } from 'react';
import type * as E from '@mp/engine';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { loadGeometry, type Geometry } from '../lib/geometry';
import { n0, n1 } from '../lib/format';
import { Icon } from './icons';
import { ColonialSections } from './Colonial';
import { Empty } from './ui';
import { Chip, Chips, Gauge, MiniMap, Pips, Req, Ring, Sec, Spark, type MiniMark } from './visual';

type ColoniesV = ReturnType<typeof E.coloniesView>;

const RISK_WORD = ['', 'baixo', 'médio', 'alto', 'muito alto'];

/** the mini-map shows one region at a time: where you colonize, else the best open target */
function cluster(col: ColoniesV): { region: string; marks: MiniMark[] } | null {
  const region = col.colonizing[0]?.region ?? col.targets.find((t) => !t.blocked)?.region ?? col.targets[0]?.region;
  if (!region) return null;
  const open = (t: ColoniesV['targets'][number]) => !t.blocked || t.short === 'falta tesouro' || t.short === 'colônias demais em curso';
  const marks: MiniMark[] = [
    ...col.colonizing.filter((c) => c.region === region).map((c) => ({ id: c.province, kind: 'col' as const, label: c.name })),
    ...col.targets.filter((t) => t.region === region && open(t)).slice(0, 3).map((t) => ({ id: t.pid, kind: 'tgt' as const, label: t.name })),
    ...col.targets.filter((t) => t.region === region && !open(t)).slice(0, 2).map((t) => ({ id: t.pid, kind: 'blk' as const, label: t.name })),
  ];
  return { region, marks };
}

/** the reach circle: from the base nearest the marks, wide enough to hold the ones the fleet reaches */
function useReach(marks: MiniMark[] | undefined, bases: string[] | undefined): { center: string; radius: number }[] | undefined {
  const [geo, setGeo] = useState<Geometry | null>(null);
  useEffect(() => {
    let live = true;
    loadGeometry()
      .then((g) => live && setGeo(g))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  if (!geo || !marks || !bases?.length) return undefined;
  const pts = marks.filter((m) => m.kind !== 'blk').map((m) => geo.centroids[m.id]).filter(Boolean);
  if (!pts.length) return undefined;
  const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
  let best = '';
  let bestD = Infinity;
  for (const b of bases) {
    const c = geo.centroids[b];
    if (!c) continue;
    const d = Math.hypot(c[0] - cx, c[1] - cy);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  if (!best) return undefined;
  const c = geo.centroids[best];
  const radius = Math.max(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))) * 1.15 + 150;
  // a base on the other side of the world says nothing about the reach here
  if (radius > 5000) return undefined;
  return [{ center: best, radius }];
}

export function ColoniesTab({ s }: { s: StateV }) {
  const col = useView((e) => e.colonies(), []);
  const cl = s.isPlayer && col ? cluster(col) : null;
  const reach = useReach(cl?.marks, col?.bases);
  if (!s.isPlayer) return <ForeignColonies s={s} />;
  if (!col) return <div className="pad quiet">Carregando…</div>;
  const marks = cl?.marks ?? [];
  const focus = marks.map((m) => m.id);
  const beyond = col.mine.length > 0 || col.colonies.some((c) => c.claimable);
  return (
    <div className="colonies-tab">
      {focus.length > 0 ? (
        <>
          <MiniMap focus={focus} marks={marks} reach={reach} label={`Mini-mapa de ${cl?.region}: ${marks.map((m) => m.label).join(', ')} e o alcance da marinha`} />
          <div className="vk-legend">
            <span>
              <i style={{ background: 'var(--gilt)' }} />
              colonizando
            </span>
            <span>
              <i style={{ border: '1.5px dashed var(--ink)' }} />
              alvo
            </span>
            <span>
              <i style={{ background: 'var(--ink-3)' }} />
              bloqueado
            </span>
            {reach && (
              <span>
                <i style={{ border: '1.5px dashed var(--gilt)' }} />
                alcance naval
              </span>
            )}
          </div>
        </>
      ) : (
        <Empty>{col.hasInterest ? 'Nenhuma terra nativa ao seu alcance nos continentes de interesse.' : 'Sem continentes de interesse com terras nativas. Declare interesse num continente (Diplomacia) para ver onde colonizar.'}</Empty>
      )}

      {col.colonizing.length > 0 && (
        <>
          <Sec icon="flag">Colonizando</Sec>
          {col.colonizing.map((c) => (
            <Colonizing key={c.province} c={c} />
          ))}
        </>
      )}

      {col.targets.length > 0 && (
        <>
          <Sec icon="ship">Ao alcance da marinha</Sec>
          <div className="vk-tiles">
            {col.targets.map((t) => (
              <Target key={t.pid} t={t} />
            ))}
          </div>
        </>
      )}

      <ColonialSections mine />

      <Sec icon="globe">Além do mapa</Sec>
      {!beyond && <p className="small quiet">{col.scramble ? 'Nenhuma colônia além do mapa está livre ou é sua.' : 'A partilha colonial ainda não começou: nada a reivindicar além do mapa por ora.'}</p>}
      {col.mine.map((c) => (
        <OwnColony key={c.id} c={c} />
      ))}
      {col.colonies
        .filter((c) => c.claimable)
        .map((c) => (
          <Claim key={c.id} id={c.id} name={c.name} col={col} />
        ))}
    </div>
  );
}

function ForeignColonies({ s }: { s: StateV }) {
  return (
    <>
      <ColonialSections id={s.id} mine={false} />
      <h4>Colônias</h4>
      {s.colonies.length === 0 ? (
        <Empty>Nenhuma.</Empty>
      ) : (
        <ul className="plain small">
          {s.colonies.map((c) => (
            <li key={c.id}>
              {c.name} — valor {c.value}, agitação {c.unrest}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Colonizing({ c }: { c: ColoniesV['colonizing'][number] }) {
  const g = useGame();
  const [ask, setAsk] = useState(false);
  return (
    <div className="col-going">
      <div className="vk-row">
        <Ring value={c.done} total={c.total} label={`${c.name}: ${c.done} de ${c.total} meses`} />
        <div className="grow">
          <b>{c.name}</b>
          <Chips>
            <Chip icon="treasury">{n0(c.cost)} gastos</Chip>
            <Chip icon="calendar">faltam {c.left} m</Chip>
            <span className="vk-chip">
              <Pips level={c.risk} label={`${c.riskLabel} · risco ${RISK_WORD[c.risk]}`} />
            </span>
          </Chips>
        </div>
        <button className="btn small ghost vk-iconbtn" aria-label={`Abandonar ${c.name}`} title={`Abandonar: ${c.abandonLoss}`} onClick={() => setAsk(!ask)}>
          <Icon name="break" />
        </button>
      </div>
      {ask ? (
        <div className="col-confirm small">
          <span>
            Abandonar {c.name}: <b className="neg">{c.abandonLoss}</b>.
          </span>
          <span className="row gap">
            <button className="btn small" onClick={() => void g.act({ type: 'colony.abandon', province: c.province }).then(() => setAsk(false))}>
              Abandonar
            </button>
            <button className="btn small ghost" onClick={() => setAsk(false)}>
              Manter
            </button>
          </span>
        </div>
      ) : (
        <span className="small quiet col-loss">Abandonar: {c.abandonLoss}.</span>
      )}
    </div>
  );
}

function Target({ t }: { t: ColoniesV['targets'][number] }) {
  const g = useGame();
  const off = !!t.blocked && t.short !== 'falta tesouro' && t.short !== 'colônias demais em curso';
  return (
    <div className={`vk-tile ${t.blocked ? 'off' : ''}`}>
      <h5>
        {off && <Icon name="break" />}
        {t.name}
      </h5>
      {!off && (
        <Chips>
          <Chip icon="treasury" tone={t.short === 'falta tesouro' ? 'bad' : undefined}>
            {n0(t.cost)}
          </Chip>
          <Chip icon="calendar">{t.months} m</Chip>
        </Chips>
      )}
      {t.blocked ? <span className="small neg">{t.short}</span> : <span className="small quiet">terra nativa{t.terrain ? ` · ${t.terrain}` : ''}</span>}
      {t.blocked && <span className="small quiet">{t.blocked}</span>}
      <div className="row gap">
        {!t.blocked && (
          <button className="btn small" onClick={() => void g.act({ type: 'colony.establish', province: t.pid })}>
            Colonizar
          </button>
        )}
        <button className="btn tiny ghost" aria-label={`Ver ${t.name} no mapa`} title="Ver no mapa" onClick={() => g.setPanel({ kind: 'province', id: t.pid })}>
          <Icon name="map" />
        </button>
      </div>
    </div>
  );
}

function OwnColony({ c }: { c: ColoniesV['mine'][number] }) {
  const g = useGame();
  const [sell, setSell] = useState(false);
  return (
    <div className="vk-box col-own">
      <div className="row between">
        <b>{c.name}</b>
        <span className="small">
          {n1(c.income)}/mês <Spark values={c.valueTrend} label={`Valor de ${c.name} nos últimos anos`} />
        </span>
      </div>
      <Gauge value={c.unrest} label="agitação" tone={c.unrest >= 60 ? 'bad' : c.unrest >= 40 ? 'warn' : 'ink'} trend={c.unrestTrend} marks={[{ at: c.revoltAt, label: `revolta ${c.revoltAt}`, tone: 'bad' }]} />
      <div className="row gap wrap">
        <button
          className={`btn small vk-iconbtn ${c.garrison ? 'primary' : ''}`}
          aria-pressed={c.garrison}
          title={c.garrison ? 'Retirar a guarnição' : `Guarnição: agitação −${c.garrisonUnrest} por mês, custa ${n1(c.garrisonCost)} por mês`}
          onClick={() => void g.act({ type: 'colony.garrison', colony: c.id, on: !c.garrison })}
        >
          <Icon name="army" /> {c.garrison ? 'Guarnição ✓' : 'Guarnição'} <Chip icon="treasury">{n1(c.garrisonCost)}/mês</Chip>
        </button>
        <button className="btn small ghost vk-iconbtn" aria-expanded={sell} onClick={() => setSell(!sell)}>
          <Icon name="treasury" /> Vender…
        </button>
      </div>
      <span className="small quiet">Guarnição: agitação −{c.garrisonUnrest} por mês enquanto pagar.</span>
      {sell && (
        <div className="col-buyers">
          {c.buyers.length === 0 ? (
            <span className="small quiet">Nenhuma potência quer comprar agora (precisa de relações boas, dinheiro e interesse na região).</span>
          ) : (
            c.buyers.map((b) => (
              <div key={b.id} className="row between">
                <span className="small">
                  {b.name} paga <b>{n0(b.price)}</b>
                </span>
                <button className="btn tiny" title={`Perde a colônia (${n1(c.income)}/mês) e prestígio −3`} onClick={() => void g.act({ type: 'colony.sell', colony: c.id, to: b.id })}>
                  Vender
                </button>
              </div>
            ))
          )}
          <span className="small quiet">Vender: perde {n1(c.income)}/mês de renda e prestígio −3.</span>
        </div>
      )}
    </div>
  );
}

function Claim({ id, name, col }: { id: string; name: string; col: ColoniesV }) {
  const g = useGame();
  return (
    <div className="vk-box col-claim">
      <div className="row between">
        <b>Reivindicar {name}</b>
        <Chip icon="treasury">{n0(col.claimCost)}</Chip>
      </div>
      {col.claimReqs.map((r) => (
        <Req key={r.key} icon={r.icon} label={r.label} have={r.have} need={r.need} ok={r.ok} />
      ))}
      <button className="btn small" disabled={!col.claimOk} onClick={() => void g.act({ type: 'colony.claim', colony: id })}>
        Reivindicar
      </button>
      {!col.claimOk && <span className="small quiet">Os mesmos requisitos que as outras potências cumprem.</span>}
    </div>
  );
}
