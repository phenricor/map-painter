// Spec 0.10.0 col-7: the colonial holdings on the Colonies tab (regime, crop and extraction with the effect in a tip,
// the revolt risk, the coaling station), the treaty ports the state holds and the unequal treaties it suffers.
import { useGame, useView } from '../game/GameContext';
import { n1 } from '../lib/format';
import { Info } from './ui';
import { Icon } from './icons';
import { Chip, Chips, Gauge, Sec } from './visual';

type ColonialV = NonNullable<Awaited<ReturnType<import('../engineClient').Engine['colonial']>>>;
type Holding = ColonialV['holdings'][number];

const signed = (v: number) => (v > 0 ? `+${v}` : `${v}`);

export function ColonialSections({ id, mine }: { id?: string; mine: boolean }) {
  const v = useView((e) => e.colonial(id), [id]);
  if (!v) return null;
  return (
    <>
      {mine && v.holdings.length > 0 && (
        <>
          <Sec icon="globe">Posses coloniais</Sec>
          <p className="small quiet">
            Províncias fora da sua área com outro povo. O regime e a extração mudam os impostos e a agitação <Info tip={`Domínio indireto: impostos −${v.rule.indirectIncome}%, menos agitação. Extração dura: +50% e mais agitação; branda: −30% e menos agitação. Agitação média acima de ${v.rule.revoltAbove} por ${v.rule.revoltMonths} meses vira revolta. Mudar de regime leva ${v.rule.changeMonths} meses e agita.`} label="Como funciona o domínio colonial" />
          </p>
          {v.holdings.map((h) => (
            <HoldingBox key={h.region} h={h} revoltAt={v.rule.revoltAbove} />
          ))}
        </>
      )}
      {v.ports.length > 0 && (
        <>
          <Sec icon="ship">Portos de tratado</Sec>
          {v.ports.map((t) => (
            <div key={t.id} className="vk-box col-ports">
              <div className="row between">
                <b>{t.targetName}</b>
                <span className="small quiet">desde {t.since}</span>
              </div>
              <span className="small">{t.ports.length ? t.ports.join(', ') : 'sem portos'} · comércio e carvão para a sua marinha</span>
              <Chips>
                {t.extraterritoriality && <Chip icon="balance">extraterritorialidade</Chip>}
                {t.tariffCap && <Chip icon="treasury">tarifa no mínimo</Chip>}
                {t.indemnity && (
                  <Chip icon="treasury">
                    indenização {n1(t.indemnity.perMonth)}/mês · {t.indemnity.months} m
                  </Chip>
                )}
              </Chips>
              <span className="small quiet">Revisão possível a partir de {t.revision}, ou antes se o país se modernizar.</span>
            </div>
          ))}
        </>
      )}
      {v.suffered.length > 0 && <Suffered v={v} mine={mine} />}
    </>
  );
}

function HoldingBox({ h, revoltAt }: { h: Holding; revoltAt: number }) {
  const g = useGame();
  const act = (a: Parameters<typeof g.act>[0]) => void g.act(a);
  const parts = Object.entries(h.parts);
  const tip = (
    <span className="bd">
      Impostos da posse: {n1(h.tax)}/mês ({h.mult}% do normal)
      {parts.length > 0 && (
        <>
          <br />
          Agitação: {parts.map(([k, v]) => `${k} ${signed(v)}`).join(' · ')}
        </>
      )}
    </span>
  );
  return (
    <div className={`vk-box col-hold${h.revolt ? ' revolt' : ''}`}>
      <div className="row between">
        <b>{h.name}</b>
        <span className="small quiet">
          {h.provinces} prov. <Info tip={tip} label={`Efeito do domínio em ${h.name}`} />
        </span>
      </div>
      <Gauge value={h.unrest} label="agitação" tone={h.unrest >= revoltAt ? 'bad' : h.unrest >= 50 ? 'warn' : 'ink'} marks={[{ at: revoltAt, label: `revolta ${revoltAt}`, tone: 'bad' }]} />
      <Chips>
        <Chip icon="crown">
          {h.regimeLabel}
          {h.changeMonths !== undefined ? ` · troca em ${h.changeMonths} m` : ''}
        </Chip>
        {h.crop && <Chip icon="economy">{h.crop}</Chip>}
        <Chip icon="treasury" tone={h.extraction === 'harsh' ? 'bad' : undefined}>
          extração {h.extractionLabel}
        </Chip>
        {h.coaling && <Chip icon="ship">estação de carvão</Chip>}
        {h.risk.above && !h.revolt && <Chip tone="bad">revolta em {h.risk.months} m</Chip>}
      </Chips>
      {h.revolt ? (
        <div className="col-revolt">
          <span className="small neg">
            <Icon name="break" /> Em revolta há {h.revolt.months} meses: a receita parou; perde-se a posse em {h.revolt.lostIn} meses.
          </span>
          <div className="row gap wrap">
            <button className="btn small" onClick={() => act({ type: 'colony.revolt', region: h.region, answer: 'troops' })}>
              Mandar tropas <Chip icon="treasury">{h.revolt.troops}</Chip>
            </button>
            <button className="btn small ghost" onClick={() => act({ type: 'colony.revolt', region: h.region, answer: 'negotiate' })}>
              Negociar
            </button>
          </div>
          <span className="small quiet">Negociar passa a posse ao domínio indireto com extração branda.</span>
        </div>
      ) : (
        <div className="col-rule">
          <div className="seg" role="group" aria-label={`Regime em ${h.name}`}>
            {(['indirect', 'direct'] as const).map((r) => (
              <button key={r} className={h.regime === r ? 'on' : ''} aria-pressed={h.regime === r} disabled={h.changeMonths !== undefined} onClick={() => act({ type: 'colony.regime', region: h.region, regime: r })}>
                {r === 'indirect' ? 'Indireto' : 'Direto'}
              </button>
            ))}
          </div>
          <div className="seg" role="group" aria-label={`Extração em ${h.name}`}>
            {(['mild', 'normal', 'harsh'] as const).map((x) => (
              <button key={x} className={h.extraction === x ? 'on' : ''} aria-pressed={h.extraction === x} onClick={() => act({ type: 'colony.extraction', region: h.region, level: x })}>
                {x === 'mild' ? 'Branda' : x === 'normal' ? 'Normal' : 'Dura'}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Suffered({ v, mine }: { v: ColonialV; mine: boolean }) {
  const g = useGame();
  return (
    <>
      <Sec icon="break">Tratados desiguais sofridos</Sec>
      {v.suffered.map((t) => (
        <div key={t.id} className="vk-box col-ports">
          <div className="row between">
            <b>{t.byName}</b>
            <span className="small quiet">desde {t.since}</span>
          </div>
          <span className="small">{t.ports.length ? `Portos abertos: ${t.ports.join(', ')}` : 'Sem portos abertos'}</span>
          <Chips>
            {t.extraterritoriality && <Chip tone="bad">extraterritorialidade: legitimidade em queda</Chip>}
            {t.tariffCap && <Chip tone="bad">tarifa presa no mínimo</Chip>}
            {t.indemnity && (
              <Chip tone="bad">
                indenização {n1(t.indemnity.perMonth)}/mês · {t.indemnity.months} m
              </Chip>
            )}
          </Chips>
          {mine &&
            (t.canRevise ? (
              <button className="btn small" onClick={() => void g.act({ type: 'unequal.revise', treaty: t.id })}>
                Pedir a revisão
              </button>
            ) : (
              <span className="small quiet">Revisão a partir de {t.revision}, ou com as reformas e o exército moderno.</span>
            ))}
        </div>
      ))}
    </>
  );
}
