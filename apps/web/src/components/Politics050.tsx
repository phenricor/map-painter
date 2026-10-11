// Internal politics, spec 0.5.0 § 4: the pieces the politics screens gained — legitimacy with its target (pol-3),
// regime decisions with their checks (pol-2), the ruling ideology at court, the revolt rule and the ways out of a
// national movement (pol-1, pol-6), conspiracy risk (pol-7), repression with a deadline (pol-12), official
// candidates with gains and losses (pol-13) and the court's moves (pol-9). Shapes first, sentences after (principle 9).
import { useState } from 'react';
import type { Government, Ideology, LawId, RegimeDecision } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { Chip, Chips, Gauge, Req } from './visual';
import { Icon } from './icons';

type PolV = NonNullable<StateV['politics']>;
type MovV = StateV['movements'][number];
type GroupV = PolV['groups'][number];

const num = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',').replace('-', '−');
const signed = (v: number) => (v > 0 ? `+${num(v)}` : num(v));

/** "ganha / perde" in two lines, the 0.4.1 pattern */
export function GlPair({ title, gains, losses }: { title?: string; gains: string[]; losses: string[] }) {
  if (!gains.length && !losses.length) return null;
  return (
    <span className="gl-pair small">
      {title && <b className="gl-title">{title}</b>}
      {gains.length > 0 && (
        <span className="gl-line">
          <span className="g">ganha</span>
          <span>{gains.join(' · ')}</span>
        </span>
      )}
      {losses.length > 0 && (
        <span className="gl-line">
          <span className="l">perde</span>
          <span>{losses.join(' · ')}</span>
        </span>
      )}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------- pol-3

/** Legitimacy now, where it heads and why: the parts sum to the engine's target. */
export function LegitimacyBox({ s }: { s: StateV }) {
  if (s.legitimacyTarget === undefined || !s.legitimacyParts) return null;
  const t = s.legitimacyTarget;
  const trend = t > s.legitimacy + 0.5 ? 'up' : t < s.legitimacy - 0.5 ? 'down' : 'flat';
  return (
    <div className="pol-box p050-leg">
      <div className="row between">
        <b>Legitimidade {s.legitimacy}</b>
        <span className="small">
          tende a <b className={trend === 'up' ? 'pos' : trend === 'down' ? 'neg' : ''}>{t} {trend === 'up' ? '▲' : trend === 'down' ? '▼' : '▬'}</b>
        </span>
      </div>
      <Gauge value={s.legitimacy} tone="gilt" marks={[{ at: t, tone: 'ink', label: `alvo ${t}` }]} />
      <span className="p050-kv">
        {Object.entries(s.legitimacyParts).map(([k, v]) => (
          <span key={k} className="p050-kv-row">
            <span>{k}</span>
            <span className={`num ${k === 'base' ? '' : v > 0 ? 'pos' : v < 0 ? 'neg' : ''}`}>{k === 'base' ? num(v) : signed(v)}</span>
          </span>
        ))}
        <span className="p050-kv-row tot">
          <span>alvo</span>
          <span className="num">{t}</span>
        </span>
      </span>
      <span className="small quiet">Anda até 1 ponto por mês em direção ao alvo.</span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- pol-2 and the ideology at court

const REGIME_ICON: Record<RegimeDecision, string> = { proclaim_republic: 'reform', self_coup: 'swords', restore_constitution: 'government' };

export function RegimeTab({ v, s }: { v: PolV; s: StateV }) {
  const g = useGame();
  const court = useView((e) => e.court(), [s.id]);
  const opts = v.regime ?? [];
  return (
    <>
      <LegitimacyBox s={s} />
      <h4 className="p050-h">Regime: {v.government}</h4>
      {opts.length === 0 && <p className="small quiet">Nenhuma mudança de regime cabe agora.</p>}
      {opts.map((o) => (
        <div key={`${o.decision}:${o.target ?? ''}`} className="pol-box p050-regime" data-decision={o.decision}>
          <b className="row gap">
            <Icon name={REGIME_ICON[o.decision]} /> {o.title}
          </b>
          <span className="p050-reqs">
            {o.checks.map((c) => (
              <Req key={c.label} label={c.label} have={c.have} need={c.need} ok={c.ok} />
            ))}
          </span>
          <GlPair gains={o.gains} losses={o.losses} />
          <button className={`btn small ${o.danger ? 'danger' : 'primary'}`} disabled={!!o.blocked} onClick={() => void g.act({ type: 'regime.decide', decision: o.decision, target: o.target as Government | undefined })}>
            {o.button}
          </button>
          {o.blocked && <span className="small neg">{o.blocked}</span>}
        </div>
      ))}
      {court?.ideology && (
        <>
          <h4 className="p050-h">Ideologia do governo</h4>
          <p className="small quiet">
            Na corte, a linha do governo é escolha sua: custa {String(court.ideology.legitimacy).replace('-', '−')} de legitimidade, uma vez a cada dois anos. Uma linha coerente com o regime sustenta a legitimidade.
          </p>
          <ul className="debt-opts p050-ideo">
            {court.ideology.options.map((o) => (
              <li key={o.id}>
                <span className="small">
                  <b>{o.name}</b> {o.coherent ? <span className="quiet">· coerente</span> : <span className="neg">· incoerente</span>}
                </span>
                <span className="small">
                  legitimidade tende a <b className={o.legitimacy >= (s.legitimacyTarget ?? 0) ? 'pos' : 'neg'}>{o.legitimacy}</b>
                </span>
                {o.current ? (
                  <span className="small quiet">atual</span>
                ) : (
                  <button className="btn small ghost" disabled={!!court.ideology!.blocked} onClick={() => void g.act({ type: 'court.ideology', ideology: o.id as Ideology })}>
                    Adotar · legitimidade {String(court.ideology!.legitimacy).replace('-', '−')}
                  </button>
                )}
              </li>
            ))}
          </ul>
          {court.ideology.blocked && <span className="small neg">{court.ideology.blocked}</span>}
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- pol-7 and pol-12 on a group

export function ConspiracyLine({ x }: { x: GroupV }) {
  const c = x.conspiracy;
  if (!c) return null;
  return (
    <span className="small neg p050-consp">
      <Icon name="crisis" /> Risco de conspiração: abaixo de {num(c.approvalAt)} com força {c.cloutAt} ou mais, cerca de {Math.round(c.chance * 100)}% ao mês.{' '}
      {c.ready ? 'Já estão na linha.' : `Faltam ${c.gap} pontos de humor${c.cloutGap ? ` e ${c.cloutGap} de força` : ''}.`}
    </span>
  );
}

type Sheet = { unrepress?: { until: string; months: number; outcome: { gains: string[]; losses: string[] } } };
export function RepressionBox({ id, sheet }: { id: string; sheet: Sheet }) {
  const g = useGame();
  const u = sheet.unrepress;
  if (!u) return null;
  return (
    <div className="pol-box p050-repressed">
      <span className="small">
        Reprimidos até <b>{u.until}</b> ({u.months} meses): votam a 30% e não pressionam. Não dá para reprimir de novo.
      </span>
      <div className="row gap wrap">
        <button className="btn small" onClick={() => void g.act({ type: 'politics.unrepress', group: id })}>
          Suspender a repressão
        </button>
        <span className="small quiet">humor +10, sem custo</span>
      </div>
      <GlPair gains={u.outcome.gains} losses={u.outcome.losses} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- pol-13

type BackV = { party: string; name: string; color: string; outcome: { gains: string[]; losses: string[] }; blocked?: string };
export function OfficialCandidates({ back, backed, cost }: { back: BackV[]; backed?: string; cost?: number }) {
  const g = useGame();
  const [pick, setPick] = useState<string | null>(null);
  if (backed) return <span className="small quiet">Candidatos oficiais desta eleição: {backed}.</span>;
  if (!back.length) return null;
  const sel = back.find((b) => b.party === pick);
  return (
    <div className="mil-lever p050-back">
      <span className="prio-name">Candidatos oficiais{cost !== undefined ? ` · ${cost} do tesouro` : ''}</span>
      <span className="seg p050-seg" role="radiogroup" aria-label="Candidatos oficiais">
        <button className={!pick ? 'on' : ''} onClick={() => setPick(null)}>
          Não
        </button>
        {back.map((b) => (
          <button key={b.party} className={pick === b.party ? 'on' : ''} onClick={() => setPick(b.party)}>
            {b.name}
          </button>
        ))}
      </span>
      {sel ? (
        <>
          <GlPair title={`${sel.name}:`} gains={sel.outcome.gains} losses={sel.outcome.losses} />
          <button className="btn small" disabled={!!sel.blocked} onClick={() => void g.act({ type: 'parliament.back', party: sel.party })}>
            Apoiar {sel.name}
          </button>
          {sel.blocked && <span className="small neg">{sel.blocked}</span>}
        </>
      ) : (
        <span className="small quiet">Escolha um partido para ver o que ganha e o que perde.</span>
      )}
    </div>
  );
}

/** "minoria: chance de cair 4% ao mês (≈ 39% ao ano)" */
export function FallChance({ fall }: { fall?: { month: number; year: number } }) {
  if (!fall || !fall.month) return <span className="neg">minoria: pode cair</span>;
  return (
    <span className="neg">
      minoria: chance de cair <b>{num(fall.month)}% ao mês</b> (≈ {fall.year}% ao ano)
    </span>
  );
}

// ---------------------------------------------------------------------------------------------- pol-1 and pol-6 on the movement card

export function MovementGauge({ m }: { m: MovV }) {
  const r = m.revolt;
  return (
    <Gauge
      value={m.strength}
      tone={m.strength >= r.at ? 'bad' : 'ink'}
      label="força"
      shown={m.strength}
      trend={m.trend === 'up' ? 'up' : m.trend === 'down' ? 'down' : undefined}
      marks={[
        { at: m.target, tone: 'ink', label: `tende ${m.target}`, start: m.target < 15 },
        { at: r.at, tone: 'bad', label: `revolta ${r.at}` },
      ]}
    />
  );
}

export function RevoltRule({ m }: { m: MovV }) {
  const r = m.revolt;
  const per = r.chance > 0 ? Math.round(100 / r.chance) : 0;
  return (
    <div className="pol-box p050-revolt">
      <span className="eyebrow">Quando se revolta</span>
      <span className="small">
        Acima de <b>{r.at}</b> com o país instável (estabilidade abaixo de {r.stabilityBelow}; hoje <b className={r.unstable ? 'neg' : 'pos'}>{num(r.stability)}</b>), ou acima de {r.always} em qualquer caso.
      </span>
      <span className="small">
        Chance por mês acima do limiar: <b>{num(r.chance)}%</b>
        {per ? ` (≈ 1 em ${per} meses)` : ''}
        {r.crisis ? ` · em crise: ×${num(r.crisisFactor)} (já contado)` : ` · em crise, ×${num(r.crisisFactor)}`}.
      </span>
      <span className="small quiet">
        Não se levanta enquanto houver guerra{r.atWar ? ' (há guerra agora)' : ''}. {r.cooldown > 0 ? `Em trégua por mais ${r.cooldown} meses.` : `Trégua depois de uma concessão: ${r.truceAfterConcession} meses.`}
        {r.goalMet ? ' O que quer já é a ordem das coisas: não tem por que se levantar.' : ''}
      </span>
    </div>
  );
}

export function NationalWays({ m, onLaw }: { m: MovV; onLaw: (law: LawId) => void }) {
  const g = useGame();
  return (
    <>
      {m.accept && (
        <div className="mov-way p050-way">
          <button className="btn small" disabled={!!m.accept.blocked} onClick={() => void g.act({ type: 'culture.accept', culture: m.accept!.culture })}>
            <Icon name="culture" /> Reconhecer a cultura: {m.accept.name}
          </button>
          <GlPair gains={m.accept.gains} losses={m.accept.losses} />
          {m.accept.blocked && <span className="small neg">{m.accept.blocked}</span>}
        </div>
      )}
      {m.autonomy && (
        <div className="mov-way p050-way">
          <button className="btn small" onClick={() => onLaw('regional_autonomy')}>
            <Icon name="government" /> Autonomia regional (lei)
          </button>
          <span className="small quiet">
            A raiz dos movimentos nacionais: cada nível tira {m.autonomy.relief} da tendência. Hoje: {m.autonomy.name}
            {m.autonomy.next ? `; o próximo nível é ${m.autonomy.next}` : ''}. Leva à política interna.
          </span>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- pol-9 the court

export function CourtActions() {
  const g = useGame();
  const c = useView((e) => e.court(), []);
  const [hog, setHog] = useState('');
  const [heir, setHeir] = useState('');
  const [abd, setAbd] = useState(false);
  if (!c) return null;
  const comp = (n: number) => (n >= 4 ? 'competente' : n <= 2 ? 'pouco competente' : 'mediano');
  return (
    <div className="p050-court">
      {c.ruler && (
        <div className="pol-box">
          <div className="row between">
            <b className="row gap">
              <Icon name="crown" /> {c.ruler.name}
            </b>
            <span className="small quiet">{c.ruler.age} anos</span>
          </div>
          <span className="small quiet">
            competência {comp(c.ruler.competence)}
            {c.regencyLeft > 0 ? ` · sob regência por mais ${Math.ceil(c.regencyLeft / 12)} ano(s)` : ''}
          </span>
          {c.abdicate && (
            <>
              <div className="row gap wrap">
                <button className="btn small ghost" disabled={!!c.abdicate.blocked} onClick={() => setAbd(!abd)} aria-expanded={abd}>
                  Abdicar…
                </button>
                {c.abdicate.blocked && <span className="small quiet">{c.abdicate.blocked}</span>}
              </div>
              {c.abdicate.preview && (
                <GlPair
                  title={`Abdicar em favor de ${c.abdicate.preview.heir}:`}
                  gains={[`legitimidade tende a ${c.abdicate.preview.legitimacyAfter} (hoje ${c.abdicate.preview.legitimacyNow})`]}
                  losses={[...(c.abdicate.preview.regencyYears ? [`regência por ${c.abdicate.preview.regencyYears} anos (legitimidade −5 no alvo)`] : []), `estabilidade ${c.abdicate.stability}`]}
                />
              )}
              {abd && !c.abdicate.blocked && (
                <button className="btn small danger" onClick={() => void g.act({ type: 'court.abdicate' }).then(() => setAbd(false))}>
                  Confirmar a abdicação
                </button>
              )}
            </>
          )}
        </div>
      )}
      {c.court && (
        <div className="pol-box">
          <div className="row between">
            <b>Chefe de governo</b>
            <span className="small">{c.headOfGovernment?.name ?? '—'}</span>
          </div>
          <div className="row gap wrap">
            <select aria-label="Novo chefe de governo" value={hog} onChange={(e) => setHog(e.target.value)}>
              <option value="">Um nome novo da corte</option>
              {c.appoint.candidates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} ({comp(x.competence)})
                </option>
              ))}
            </select>
            <button className="btn small" disabled={!!c.appoint.blocked} onClick={() => void g.act({ type: 'court.appoint', character: hog || undefined })}>
              Nomear · legitimidade {String(c.appoint.legitimacy).replace('-', '−')}
            </button>
          </div>
          <span className="small quiet">A competência do chefe de governo pesa na legitimidade.</span>
          {c.appoint.blocked && <span className="small neg">{c.appoint.blocked}</span>}
        </div>
      )}
      {c.heirChoice && (
        <div className="pol-box">
          <div className="row between">
            <b>Herdeiro</b>
            <span className="small">{c.heir ? `${c.heir.name}, ${c.heir.age} anos` : 'nenhum: crise sucessória à vista'}</span>
          </div>
          <div className="row gap wrap">
            <select aria-label="Novo herdeiro" value={heir} onChange={(e) => setHeir(e.target.value)}>
              <option value="">Designar outro herdeiro…</option>
              {c.heirChoice.candidates.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}, {x.age} anos ({comp(x.competence)})
                </option>
              ))}
            </select>
            <button className="btn small ghost" disabled={!heir || !!c.heirChoice.blocked} onClick={() => void g.act({ type: 'court.heir', character: heir }).then(() => setHeir(''))}>
              Designar
            </button>
          </div>
          <Chips>
            <Chip icon="government">depois, 10 anos sem mudar</Chip>
            <Chip icon="legitimacy" tone="bad">
              legitimidade {num(c.heirChoice.legitimacy)}
            </Chip>
          </Chips>
          {c.heirChoice.blocked && <span className="small neg">{c.heirChoice.blocked}</span>}
        </div>
      )}
    </div>
  );
}
