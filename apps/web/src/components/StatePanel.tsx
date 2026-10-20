import { SubjectionOffer, WarCalls } from './BlocsPower';
import { Fragment, useEffect, useRef, useState } from 'react';
import { StateSearch } from './StateSearch';
import { AudiencesLink } from './Audiences';
import type { AutonomyLevel, BudgetPriorities, DiploActionKind, LawId, ReformId, WarGoalKind } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { AmbitionPathV, StateTab, StateV } from '../game/types';
import { BUDGET_PT, DOCTRINE_PT, MOVEMENT_GOAL_PT, MOVEMENT_KIND_PT, ROLE_PT, TIER_PT_ONE, months, n0, n1, nm, plural, pop, signed, toneOf } from '../lib/format';
import { Accordion, Badge, Breakdown, Empty, Info, Meter, STBar, SubTabs, Swatch, Tabs, Tip } from './ui';
import { Icon } from './icons';
import { LimitsCard } from './Punitive';
import { Chip, Chips, FlagStack, Gauge as VGauge, Sec } from './visual';
import { Rivals } from './Rivals';
import { WillChip, WillModal, willHint } from './AlliesCall';
import { TERM_ACTIONS, TreatyTerms, type Terms } from './TreatyTerms';
import { Flag, StateFlag } from './Flag';
import { ForecastCost, PlayFlow } from './WarFlows';
import { Blocs, TreatiesWithBox, VassalBond, defyFlag, diploIcon } from './Blocs';
import { Opportunities } from './Opportunities';
import { ConcessionsList, DebtBox, EconomyModeNote, TaxTariff, WorksInProgress } from './EconomyParts';
import { WorksTop } from './WorksPlanner';
import { Parliament } from './Parliament';
import { PoliticsPanel } from './Politics';
import { CourtActions, MovementGauge, NationalWays, RevoltRule } from './Politics050';
import { ColoniesTab } from './ColoniesTab';
import { KinUnion, Modernization, openIntegration } from './PeacefulPaths';
import { CabinetTab } from './CabinetTab';
import { PopulationTab, PurposeOptions } from './PopulationTab';
import { GdpDetail, GdpLine, PlaceLine } from './Econ';
import { CourtTab } from './Immersion';

// spec 0.7.0 ui-3: the most used first; spec 0.8.0 gab-12: the court and cabinet second (spec 0.10.0 adm-1: Administração)
const ALL_TABS: { id: StateTab; label: string; min: number; playerOnly?: boolean; icon?: string }[] = [
  { id: 'overview', label: 'Visão geral', min: 1, icon: 'overview' },
  { id: 'characters', label: 'Administração', min: 1, icon: 'characters' },
  // spec 0.16.0 cor-1: the ruler, the family, the esteem and the public agenda
  { id: 'court', label: 'Corte', min: 1, playerOnly: true, icon: 'crown' },
  { id: 'diplomacy', label: 'Diplomacia', min: 1, icon: 'diplomacy' },
  { id: 'economy', label: 'Economia', min: 2, icon: 'economy' },
  { id: 'government', label: 'Política interna', min: 2, icon: 'government' },
  { id: 'military', label: 'Militar', min: 2, icon: 'military' },
  // spec 0.9.0 pop-10: after Militar
  { id: 'population', label: 'População', min: 2, icon: 'population' },
  { id: 'movements', label: 'Movimentos', min: 2, icon: 'movements' },
  { id: 'research', label: 'Pesquisa', min: 3, playerOnly: true, icon: 'research' },
  { id: 'rise', label: 'Ascensão', min: 3, playerOnly: true, icon: 'rise' },
  { id: 'colonies', label: 'Colônias', min: 2, icon: 'colonies' },
  { id: 'nations', label: 'Nações formáveis', min: 3, playerOnly: true, icon: 'nations' },
];

const TAB_SHORT: Partial<Record<StateTab, string>> = { overview: 'Geral', court: 'Corte', government: 'Política', diplomacy: 'Diplomacia', characters: 'Administração', nations: 'Nações', research: 'Pesquisa', movements: 'Movim.', economy: 'Economia', military: 'Militar', population: 'População', colonies: 'Colônias', rise: 'Ascensão' };

export function StatePanel(props: { id: string; tab?: StateTab; target?: string; law?: string }) {
  const g = useGame();
  const s = useView((e) => e.stateInfo(props.id), [props.id]);
  const [tab, setTab] = useState<StateTab>(props.tab ?? 'overview');
  // a law to open in internal politics (the autonomy law from a national movement, spec 0.5.0 pol-1)
  const [polLaw, setPolLaw] = useState<LawId | undefined>(props.law as LawId | undefined);
  useEffect(() => setTab(props.tab ?? 'overview'), [props.id, props.tab]);
  // spec 0.17.0 leg-5: "Ver a lei" from a locked diplomatic action opens the law
  useEffect(() => setPolLaw(props.law as LawId | undefined), [props.law]);
  if (!s) return <div className="pad quiet">Carregando…</div>;
  const tabs = ALL_TABS.filter((t) => (!t.playerOnly || s.isPlayer) && s.visibility >= t.min);
  const cur = tabs.some((t) => t.id === tab) ? tab : 'overview';
  return (
    <div className="state">
      <header className="ph">
        <h2>
          <Flag flag={s.flag} size={24} large label={`Bandeira: ${s.shortName}`} /> {s.name}
        </h2>
        <p className="small quiet">
          <Icon name={s.tier} /> {TIER_PT_ONE[s.tier] ?? s.tier}, <Icon name="government" /> {s.government}
          {s.overlord ? `, vassalo de ${s.overlord}` : ''}
        </p>
        {!s.isPlayer && (
          <p className="small">
            Relações {signed(s.relation, 0)}
            {s.attitude && (
              <>
                {' '}
                — <span className={`att ${toneOf(s.attitude)}`}>{s.attitude}</span>
                {s.attitudeWhy && (
                  <>
                    {' '}
                    <Info tip={s.attitudeWhy} label="Por quê" />
                  </>
                )}
              </>
            )}
          </p>
        )}
        {/* 0.8.1: talking to a state and acting on it come first, in the header (they were at the end of the scroll) */}
        {!s.isPlayer && !s.native && (
          <div className="row gap wrap ph-actions">
            <button className="btn small primary" onClick={() => g.openAudience(s.id)}>
              <Icon name="audience" /> Audiência
            </button>
            <button className="btn small" onClick={() => g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'diplomacy', target: s.id })}>
              <Icon name="diplomacy" /> Ações diplomáticas
            </button>
          </div>
        )}
        {!s.isPlayer && s.visibility < 3 && (
          <Badge tip={s.visibility === 1 ? 'Relações ruins: só o essencial é conhecido.' : 'Relações acima de 50 abrem tudo.'}>{s.visibility === 1 ? 'pouco se sabe' : 'informação parcial'}</Badge>
        )}
      </header>
      <Tabs compact stacked tabs={tabs.map((t) => ({ id: t.id, label: t.label, short: TAB_SHORT[t.id], icon: t.icon, badge: s.attention?.byTab[t.id] || undefined }))} value={cur} onChange={setTab} />
      <div className="tab-body">
        {cur === 'overview' && <Overview s={s} onTab={setTab} />}
        {cur === 'court' && <CourtTab id={s.id} />}
        {cur === 'rise' && <Rise />}
        {cur === 'research' && <ResearchTab />}
        {cur === 'government' && <Government s={s} onTab={setTab} openLaw={polLaw} />}
        {cur === 'movements' && (
          <Movements
            s={s}
            onTab={(t) => {
              setPolLaw(undefined);
              setTab(t);
            }}
            onLaw={(law) => {
              setPolLaw(law);
              setTab('government');
            }}
          />
        )}
        {cur === 'economy' && <Economy s={s} />}
        {cur === 'military' && <Military s={s} />}
        {cur === 'population' && <PopulationTab s={s} />}
        {cur === 'diplomacy' && (s.isPlayer ? <DiplomacyTab initialTarget={props.target} /> : <ForeignDiplomacy s={s} />)}
        {cur === 'characters' && (
          <CabinetTab
            s={s}
            court={
              <>
                {s.isPlayer && <CourtActions />}
                <Characters s={s} />
              </>
            }
          />
        )}
        {cur === 'colonies' && <ColoniesTab s={s} />}
        {cur === 'nations' && <Nations s={s} />}
      </div>
      {s.native && <p className="small panel-foot">Terras sem Estado: não há com quem negociar. Abra uma província para estabelecer uma colônia.</p>}
    </div>
  );
}

function Overview({ s, onTab }: { s: StateV; onTab: (t: StateTab) => void }) {
  const g = useGame();
  const t = g.views.top;
  const att = s.attention;
  const net = (s.income ?? 0) - (s.expenses ?? 0);
  const why = (parts: Record<string, number> | undefined, n = 2) =>
    Object.entries(parts ?? {})
      .filter(([, v]) => Math.round(v) !== 0)
      .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
      .slice(0, n)
      .map(([k, v]) => `${k} ${signed(Math.round(v), 0)}`)
      .join(' · ');
  if (s.isPlayer)
    return (
      <div className="overview">
        {s.ruler && (
          <div className="ov-ruler">
            <span className="medal" style={{ ['--c' as string]: s.color }} aria-hidden>
              {s.ruler.name.slice(0, 1)}
              <span className="role">
                <Icon name="crown" />
              </span>
            </span>
            <span>
              <b>{s.ruler.name}</b> <Info tip={`${s.ruler.age} anos${s.ruler.traits.length ? ` · ${s.ruler.traits.join(', ')}` : ''}`} label="Sobre o governante" />
            </span>
          </div>
        )}
        <p className="small quiet">
          <span className="k-chip">{s.government[0].toUpperCase() + s.government.slice(1)}</span> <span className="k-chip">{pop(s.population)}</span>{' '}
          <Info tip={`Ideologia ${s.ideology} · capital ${s.capital ?? '—'} · ${s.provinces} províncias · ${pop(s.population)} de habitantes`} />
        </p>
        {att && (
          <>
            <h4 className="ov-eyebrow">Pede atenção</h4>
            {att.items.length === 0 ? (
              <p className="small quiet">Nada urgente agora. A ambição e a agenda do Estado dizem o próximo passo.</p>
            ) : (
              <ul className="ov-attention">
                {att.items.map((x) => (
                  <li key={x.key} className="ov-att-row">
                    <button className={`ov-alert ${x.tone}`} onClick={() => onTab(x.tab as StateTab)}>
                      <span className={`ov-ico ${x.tone}`}>
                        <Icon name={x.icon} />
                      </span>
                      <span className="ov-alert-main">
                        <b>{x.title}</b>
                      </span>
                      {x.value && <span className={`ov-val num ${x.tone}`}>{x.value}</span>}
                      <span className="small quiet">›</span>
                    </button>
                    {x.text && <Info tip={x.text} label={`Sobre: ${x.title}`} />}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        <h4 className="ov-eyebrow">Saúde do Estado</h4>
        <div className="ov-health">
          <Gauge icon="stability" label="Estabilidade" v={s.stability} min={-100} max={100} why={why(t.stabilityBreakdown) || 'sem pressões fortes'} />
          <Gauge icon="legitimacy" label="Legitimidade" v={s.legitimacy} why={s.legitimacyTarget !== undefined ? `tende a ${s.legitimacyTarget}${s.legitimacyParts ? `: ${Object.entries(s.legitimacyParts).filter(([k, v]) => k !== 'base' && v).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 2).map(([k, v]) => `${k} ${v > 0 ? '+' : '−'}${Math.abs(Math.round(v))}`).join(' · ')}` : ''}` : 'decretos e banimentos a gastam; reformas bem-vindas e vitórias a repõem'} />
          <Gauge icon="prestige" label="Prestígio" v={s.prestige} max={Math.max(100, s.prestige)} why={`${t.prestigeRank}º do mundo${why(t.prestigeYearly) ? ` · por ano: ${why(t.prestigeYearly, 3)}` : ''}`} />
          <Gauge icon="infamy" label="Infâmia" v={s.infamy} bad why="conquistas sem direito a sobem; acima de 75 o concerto reage" />
          {s.atWar && <Gauge icon="exhaustion" label="Exaustão de guerra" v={s.warExhaustion} bad why="cresce com a guerra; acima de 50 o país exige paz" />}
        </div>
        {s.treasury !== undefined && (
          // spec 0.7.0 ui-1: the treasury in one line; the detail is in Economia
          <button className="ov-money" onClick={() => onTab('economy')}>
            <Icon name="treasury" /> <b className="num">{n0(s.treasury)}</b>
            <span className={`num ${net < 0 ? 'neg' : 'pos'}`}>{signed(net)}/mês</span>
            {(s.debt ?? 0) > 0 && <span className="num quiet">dívida {n0(s.debt)}</span>}
            {net < 0 && (s.treasury ?? 0) > 0 && (
              <Badge tone="bad" tip="No ritmo de hoje, o tesouro acaba neste prazo.">
                ~{Math.floor((s.treasury ?? 0) / -net)} meses
              </Badge>
            )}
            <span className="small quiet">›</span>
          </button>
        )}
        {/* spec 0.10.0 pib-15 and rnk-5: the GDP and the country's place, one line each */}
        <GdpLine />
        <PlaceLine />
        <OverviewRest s={s} />
      </div>
    );
  return (
    <>
      {s.ruler && (
        <div className="ruler">
          <span className="label">Governante</span>
          <b>{s.ruler.name}</b> <Info tip={`${s.ruler.age} anos${s.ruler.traits.length ? ` · ${s.ruler.traits.join(', ')}` : ''}`} label="Sobre o governante" />
        </div>
      )}
      <p className="small quiet">
        <span className="k-chip">{s.government[0].toUpperCase() + s.government.slice(1)}</span> <span className="k-chip">{pop(s.population)}</span>{' '}
        <Info tip={`${s.ideology} · capital ${s.capital ?? '—'} · ${s.provinces} províncias · ${s.culture}, ${s.religion}`} />
      </p>
      {s.treasury !== undefined && (
        <div className="three">
          <Tip tip={<span className="bd">Receita {n1(s.income)} − despesa {n1(s.expenses)} por mês</span>}>
            <span className="big-stat">
              <span className="v">{n0(s.treasury)}</span>
              <span className="k">tesouro</span>
            </span>
          </Tip>
          <span className="big-stat">
            <span className={`v ${(s.income ?? 0) - (s.expenses ?? 0) < 0 ? 'neg' : 'pos'}`}>{signed((s.income ?? 0) - (s.expenses ?? 0))}</span>
            <span className="k">por mês</span>
          </span>
          <span className="big-stat">
            <span className="v">{n0(s.debt)}</span>
            <span className="k">dívida</span>
          </span>
        </div>
      )}
      <div className="meters">
        <Row label="Estabilidade" v={s.stability} min={-100} />
        <Row label="Legitimidade" v={s.legitimacy} />
        <Row label="Prestígio" v={s.prestige} max={Math.max(100, s.prestige)} />
        <Row label="Infâmia" v={s.infamy} bad />
        {s.atWar && <Row label="Exaustão de guerra" v={s.warExhaustion} bad />}
      </div>
      <OverviewRest s={s} />
    </>
  );
}

/** spec 0.7.0 ui-1: the state's ties by kind, each a row of flags (a tap opens the state); then, for others, their ambition */
function OverviewRest({ s }: { s: StateV }) {
  return (
    <>
      <Ties s={s} />
      {s.ambition && !s.isPlayer && (
        <div className="their-amb">
          <span className="label">Ambição</span>
          <b>{s.ambition.title}</b>
          <p className="small serif">{s.ambition.text}</p>
          <Meter value={s.ambition.progress * 100} tone="gilt" label="Progresso da ambição" />
        </div>
      )}
    </>
  );
}

function Ties({ s }: { s: StateV }) {
  const g = useGame();
  const [open, setOpen] = useState<string | null>(null);
  if (!s.ties.length) return null;
  const name = (id: string) => g.views.map.states[id]?.name ?? id;
  return (
    <>
      <h4 className="ov-eyebrow">Laços</h4>
      <div className="ties">
        {s.ties.map((t) => (
          <div key={t.key} className={`tie ${t.tone ?? ''}`}>
            <span className="tie-head small">
              <Icon name={t.icon} /> {t.label} <span className="quiet num">· {t.ids.length}</span>
            </span>
            <span className="tie-flags">
              {t.ids.map((id) => (
                <button key={id} className="tie-flag" aria-label={name(id)} title={name(id)} onClick={() => g.setPanel({ kind: 'state', id })} onFocus={() => setOpen(`${t.key}:${id}`)}>
                  <StateFlag id={id} size={22} />
                </button>
              ))}
            </span>
            {t.ids.length <= 3 && <span className="tie-names small quiet">{t.ids.map(name).join(', ')}</span>}
            {open?.startsWith(`${t.key}:`) && t.ids.length > 3 && <span className="tie-names small quiet">{t.ids.map(name).join(', ')}</span>}
          </div>
        ))}
      </div>
    </>
  );
}

function Gauge({ icon, label, v, min = 0, max = 100, bad, why }: { icon: string; label: string; v: number; min?: number; max?: number; bad?: boolean; why: string }) {
  const tone = bad ? (v >= 50 ? 'bad' : v >= 25 ? 'warn' : '') : v < 0 ? 'bad' : '';
  // spec 0.7.0 ui-1: the reason shows when the gauge is in trouble; otherwise it is a touch away
  return (
    <div className="ov-gauge">
      <span className={`ov-ico ${tone}`}>
        <Icon name={icon} />
      </span>
      <span className="ov-g-main">
        <span className="ov-g-head">
          <b>
            {label} {!tone && why && <Info tip={why} label={`Sobre ${label.toLowerCase()}`} />}
          </b>
          <span className={`num ${tone}`}>{v < 0 ? signed(v, 0) : v}</span>
        </span>
        <Meter value={v - min} max={max - min} min={min} tone={tone === 'bad' ? 'bad' : bad ? 'ink' : 'gilt'} marker={min < 0 ? -min : undefined} label={label} />
        {tone && <span className="small quiet">{why}</span>}
      </span>
    </div>
  );
}

const ROW_ICON: Record<string, string> = { Estabilidade: 'stability', Legitimidade: 'legitimacy', Prestígio: 'prestige', Infâmia: 'infamy', 'Exaustão de guerra': 'exhaustion' };
function Row({ label, v, max = 100, min = 0, bad }: { label: string; v: number; max?: number; min?: number; bad?: boolean }) {
  return (
    <div className="meter-row">
      <span>
        {ROW_ICON[label] && <Icon name={ROW_ICON[label]} />} {label}
      </span>
      <Meter value={v - min} max={max - min} min={min} tone={bad ? (v > 50 ? 'bad' : 'ink') : v < 0 ? 'bad' : 'ink'} label={label} />
      <span className="num">{v}</span>
    </div>
  );
}

type VoteV = NonNullable<StateV['reforms'][number]['votesUp']>;
function voteTip(v: VoteV | undefined, chance: number | undefined, what: string): string {
  if (!v) return `Chance de o governo aprovar ${what}: ${chance}%`;
  const side = (k: 'yes' | 'no' | 'split') => v.parties.filter((x) => x.vote === k).map((x) => x.name).join(', ');
  return `Votos previstos para ${what}: ${v.yes} a favor, ${v.no} contra (chance ${chance}%). A favor: ${side('yes') || 'ninguém'}. Contra: ${side('no') || 'ninguém'}.${side('split') ? ` Divididos: ${side('split')}.` : ''}`;
}

function Government({ s, onTab, openLaw }: { s: StateV; onTab: (t: StateTab) => void; openLaw?: LawId }) {
  const g = useGame();
  return (
    <>
      {!s.politics && (
        <p className="small">
          {s.government[0].toUpperCase() + s.government.slice(1)}, ideologia {s.ideology}.
        </p>
      )}
      {s.politics && <PoliticsPanel s={s} onMovements={() => onTab('movements')} openLaw={openLaw} />}
      {!s.politics && s.parliament && <Parliament p={s.parliament} isPlayer={s.isPlayer} />}
      {!s.politics && s.parliament && <h4>Reformas</h4>}
      {!s.politics && <ul className="reforms">
        {s.reforms.map((r) => (
          <li key={r.id}>
            <span className="r-name">{r.name}</span>
            <span className="pips" aria-label={`nível ${r.level}`}>
              {[1, 2, 3].map((i) => (
                <i key={i} className={i <= r.level ? 'on' : ''} />
              ))}
            </span>
            {s.isPlayer && (
              <span className="r-act">
                <Tip tip={<span className="bd">{voteTip(r.votesDown, r.chanceDown, 'a redução')}</span>}>
                  <button className="btn tiny" disabled={r.level <= 0 || r.wait > 0} onClick={() => g.act({ type: 'reform.propose', reform: r.id as ReformId, direction: -1 })} aria-label={`Reduzir ${r.name}`}>
                    −1 <small>{r.chanceDown}%</small>
                  </button>
                </Tip>
                <Tip tip={<span className="bd">{voteTip(r.votesUp, r.chanceUp, 'o avanço')}</span>}>
                  <button className="btn tiny" disabled={r.level >= 3 || r.wait > 0} onClick={() => g.act({ type: 'reform.propose', reform: r.id as ReformId, direction: 1 })} aria-label={`Avançar ${r.name}`}>
                    +1 <small>{r.chanceUp}%</small>
                  </button>
                </Tip>
                {r.wait > 0 && <span className="small quiet"> nova proposta em {months(r.wait)}</span>}
              </span>
            )}
          </li>
        ))}
      </ul>}
      {s.isPlayer && !s.politics && <p className="small quiet">Cada proposta mexe com facções: quem ganha agradece, quem perde se organiza.</p>}
    </>
  );
}

const MOVEMENT_ICON: Record<string, string> = { liberal: 'reform', nationalist: 'flag', socialist: 'people', reactionary: 'crown', clerical: 'religion', separatist: 'flag', pan_national: 'nation', agrarian: 'revolt' };
const moodOf = (a: number) => (a <= -30 ? 'furiosos' : a < -10 ? 'insatisfeitos' : a < 10 ? 'indiferentes' : 'satisfeitos');

/** Movimentos: each with strength and radicalism, what it wants, who feeds it (the groups of internal politics) and
 *  the two ways out: the root (the law, in internal politics) or the symptom (repression), each with gain and cost. */
function Movements({ s, onTab, onLaw }: { s: StateV; onTab: (t: StateTab) => void; onLaw: (law: LawId) => void }) {
  const g = useGame();
  if (!s.movements.length)
    return (
      <div className="mov">
        <div className="empty-card">
          <b>Nenhum movimento organizado</b>
          <span className="small">{s.nearMovement.length ? 'Mas há grupos perto de formar um. Resolva na raiz, na política interna, antes que se organizem:' : 'Movimentos nascem de grupos de interesse furiosos e fortes. Nenhum está perto disso agora.'}</span>
        </div>
        {s.nearMovement.length > 0 && (
          <ul className="mov-near">
            {s.nearMovement.map((n) => (
              <li key={n.id}>
                <span className={`att ${n.close ? 'bad' : 'warn'}`}>{n.close ? 'a um passo' : 'perto'}</span>
                <span>
                  <b>{n.name}</b> <span className="small quiet">({moodOf(n.approval)} {signed(n.approval, 0)}, força {n.clout})</span>
                  <span className="small quiet"> · {n.presses}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {s.isPlayer && s.nearMovement.length > 0 && (
          <button className="btn" onClick={() => onTab('government')}>
            <Icon name="government" /> Abrir a política interna
          </button>
        )}
      </div>
    );
  return (
    <div className="mov">
      <p className="small quiet">
        Forças fora do parlamento <Info tip="Movimentos não votam, mas pressionam e podem se revoltar. Os grupos que os alimentam estão na política interna." />
      </p>
      {/* spec 0.8.0 kit-3a: one accordion per movement, the strongest open */}
      <ul className="mov-list">
        {[...s.movements].sort((a, b) => b.strength - a.strength).map((m, mi) => (
          <li key={m.id}>
            <Accordion
              open={mi === 0}
              summary={
                <span className="mov-h">
                  <span className={`ov-ico${m.strength > 60 ? ' bad' : m.strength > 30 ? ' warn' : ''}`}>
                    <Icon name={MOVEMENT_ICON[m.kind] ?? 'movements'} />
                  </span>
                  <b>{m.name}</b>
                  <span className="small quiet">{MOVEMENT_KIND_PT[m.kind] ?? m.kind}</span>
                  <Badge tone={m.strength >= m.revolt.at ? 'bad' : m.strength > 30 ? 'warn' : 'neutral'}>{m.strength}</Badge>
                </span>
              }
            >
            <span className="small">
              Quer: <b>{MOVEMENT_GOAL_PT[m.goal] ?? m.goal}</b> · {m.provinces} província{m.provinces === 1 ? '' : 's'}
              {m.leader ? ` · liderado por ${m.leader}` : ''}
            </span>
            {m.fedBy.length > 0 && (
              <span className="small quiet">
                Alimentado por{' '}
                {m.fedBy.map((f, i) => (
                  <span key={f.id}>
                    {i > 0 ? ' e ' : ''}
                    <b className={f.approval <= -30 ? 'neg' : ''}>{f.name.toLowerCase()}</b> ({moodOf(f.approval)}){f.wants.length ? `, que querem ${f.wants.join(' e ').toLowerCase()}` : ''}
                  </span>
                ))}
                .
              </span>
            )}
            <span className="p050-movgauge" role="img" aria-label={`Força ${m.strength}, tende a ${m.target}, revolta possível acima de ${m.revolt.at}`}>
              <MovementGauge m={m} />
            </span>
            <div className="mov-meters p050-rad">
              <span>radicalismo</span>
              <Meter value={m.radicalism} tone={m.radicalism > 60 ? 'bad' : 'ink'} label="Radicalismo" />
              <span className="num">{m.radicalism}</span>
            </div>
            <div className="mov-target">
              <span className="small">
                <b>
                  Tende a {m.target} {m.trend === 'up' ? '▲' : m.trend === 'down' ? '▼' : '▬'}
                </b>
                {' '}
                <Info tip="A força ganha ou perde 2,5% da distância até a tendência por mês." />
              </span>
              <span className="mov-parts small">
                {Object.entries(m.targetParts).map(([k, v]) => (
                  <span key={k}>
                    {k} <b className={v < 0 ? 'pos' : k === 'base' ? '' : 'neg'}>{v > 0 && k !== 'base' ? '+' : ''}{String(v).replace('.', ',').replace('-', '−')}</b>
                  </span>
                ))}
                {m.targetClamped && <span className="quiet">(limitado a 0–95)</span>}
              </span>
              <RevoltRule m={m} />
              <span className="small quiet">
                {m.dissolveIn !== undefined ? `Dispersa em ${m.dissolveIn} ${m.dissolveIn === 1 ? 'mês' : 'meses'}` : `Irrelevante abaixo de ${m.dissolveBelow}`}{' '}
                <Info tip={`Abaixo de ${m.dissolveBelow}, o movimento se dispersa após 12 meses seguidos assim, e só volta depois de 5 anos se as causas o empurrarem a 30 ou mais.`} />
              </span>
            </div>
            {s.isPlayer && (
              <div className="mov-ways">
                <NationalWays m={m} onLaw={onLaw} />
                {m.fedBy.length > 0 && (
                  <div className="mov-way">
                    <button className="btn small" onClick={() => onTab('government')}>
                      <Icon name="government" /> Resolver na raiz
                    </button>
                    <Info tip={`Atender ${m.fedBy[0].name.toLowerCase()} pela lei, na política interna: acalma o grupo e esvazia o movimento.`} />
                  </div>
                )}
                {m.support && (
                  <div className="mov-way">
                    <button className="btn small" disabled={!!m.support.blocked} onClick={() => g.act({ type: 'movement.support', movement: m.id })}>
                      Apoiar
                    </button>
                    {m.support.blocked ? <span className="small quiet">{m.support.blocked}</span> : <GainLoss gains={m.support.gains} losses={m.support.losses} />}
                  </div>
                )}
                {m.repress && (
                  <div className="mov-way">
                    <button className="btn small danger" disabled={m.wait > 0} onClick={() => g.act({ type: 'movement.repress', movement: m.id })}>
                      Reprimir{m.wait > 0 ? ` (em ${m.wait} m)` : ''}
                    </button>
                    <GainLoss gains={m.repress.gains} losses={m.repress.losses} />
                  </div>
                )}
              </div>
            )}
            </Accordion>
          </li>
        ))}
      </ul>
    </div>
  );
}

const BUDGET_ICON: Record<string, string> = { army: 'army', navy: 'navy', education: 'school', infrastructure: 'railway', industry: 'industry' };
const INCOME_PT: Record<string, string> = { impostos: 'impostos', tarifas: 'alfândega', colonias: 'colônias', tributos: 'tributos', opio: 'ópio' };
const INCOME_COLOR: Record<string, string> = { impostos: '#5d7a45', tarifas: '#d6ad3c', colonias: '#86602c', tributos: '#7b5ea7', opio: '#9c4f6b' };
const EXPENSE_PT: Record<string, string> = { exercito: 'exército', marinha: 'marinha', administracao: 'administração', juros: 'juros', social: 'social', garantias: 'garantias', remessas: 'remessas', tributo: 'tributo ao suserano', obras: 'verba de obras', guarnicoes: 'guarnições', imigracao: 'imigração subsidiada' };
const EXPENSE_COLOR: Record<string, string> = { exercito: '#a8322d', marinha: '#3d5a8a', administracao: '#3f8fa8', juros: '#6b4a4a', social: '#8f9a3a', garantias: '#6f7c8a', remessas: '#c8693a', tributo: '#7b5ea7', obras: '#9c7a3c', guarnicoes: '#5a6b3c', imigracao: '#4a7a8c' };

function MoneyFlow({ label, total, parts, colors, names }: { label: string; total: number; parts: Record<string, number>; colors: Record<string, string>; names: Record<string, string> }) {
  const items = Object.entries(parts ?? {}).filter(([, v]) => v > 0.005).sort((a, b) => b[1] - a[1]);
  const sum = items.reduce((t, [, v]) => t + v, 0) || 1;
  return (
    <div className="flow-box">
      <span className="small">
        {label} <b className="num">{n1(total)}</b>/mês
      </span>
      <span className="flow" role="img" aria-label={`${label}: ${items.map(([k, v]) => `${names[k] ?? k} ${n1(v)}`).join(', ')}`}>
        {items.map(([k, v]) => (
          <span key={k} style={{ width: `${(v / sum) * 100}%`, background: colors[k] ?? '#888' }} />
        ))}
      </span>
      <span className="flow-legend">
        {items.map(([k, v]) => (
          <span key={k}>
            <i style={{ background: colors[k] ?? '#888' }} />
            {names[k] ?? k} {n1(v)}
          </span>
        ))}
      </span>
    </div>
  );
}

function Economy({ s }: { s: StateV }) {
  const g = useGame();
  const t = g.views.top;
  const preview = useView((e) => (s.isPlayer ? e.budgetPreview() : Promise.resolve(null)), [s.isPlayer]);
  const [ecoTab, setEcoTab] = useState<'budget' | 'gdp' | 'debt' | 'invest'>('budget');
  if (!s.isPlayer)
    return (
      <dl className="facts">
        <div>
          <dt>Tesouro</dt>
          <dd>{n0(s.treasury)}</dd>
        </div>
        <div>
          <dt>Receita/mês</dt>
          <dd>{n1(s.income)}</dd>
        </div>
        <div>
          <dt>Despesa/mês</dt>
          <dd>{n1(s.expenses)}</dd>
        </div>
        <div>
          <dt>Dívida</dt>
          <dd>{n0(s.debt)}</dd>
        </div>
        <div>
          <dt>Indústria</dt>
          <dd>{s.industry}</dd>
        </div>
        <div>
          <dt>Alfabetização</dt>
          <dd>{s.literacy}%</dd>
        </div>
        <div>
          <dt>Capacidade do Estado</dt>
          <dd>{s.capacity.value}%</dd>
        </div>
      </dl>
    );
  const pr = s.budgetPriorities!;
  const setPr = (k: keyof BudgetPriorities, v: 0 | 1 | 2) => g.act({ type: 'budget.set', priorities: { ...pr, [k]: v } }, { quiet: true });
  const works = s.investments.length;
  // spec 0.8.0 kit-3a: Orçamento · Dívida · Investimentos
  return (
    <>
      <SubTabs
        tabs={[
          { id: 'budget', label: 'Orçamento' },
          // spec 0.10.1 pib-16: the GDP, compared, and the market of each good
          { id: 'gdp', label: 'PIB' },
          { id: 'debt', label: 'Dívida', dot: t.debt > 0 && t.income < t.expenses },
          { id: 'invest', label: 'Investimentos', count: works || undefined },
        ]}
        value={ecoTab}
        onChange={setEcoTab}
      />
      {ecoTab === 'budget' && (
        <>
          <div className="three">
            <span className="big-stat">
              <span className="v">{n1(t.income)}</span>
              <span className="k">receita/mês</span>
            </span>
            <span className="big-stat">
              <span className="v">{n1(t.expenses)}</span>
              <span className="k">despesa/mês</span>
            </span>
            <span className="big-stat">
              <span className="v">{n0(t.treasury)}</span>
              <span className="k">tesouro</span>
            </span>
          </div>
          <h4>Prioridades do orçamento</h4>
          <ul className="prios" data-primary>
            {(Object.keys(BUDGET_PT) as (keyof BudgetPriorities)[]).map((k) => {
              // the alternative worth showing: one step up (or down, at the top)
              const alt = pr[k] < 2 ? ((pr[k] + 1) as 0 | 1 | 2) : 1;
              const o = preview?.[k]?.[alt];
              return (
                <li key={k} className="prio-row">
                  <span className="prio-name">
                    <Icon name={BUDGET_ICON[k]} /> {BUDGET_PT[k]}
                    {o && (o.gains.length > 0 || o.losses.length > 0) && (
                      <>
                        {' '}
                        <Info
                          label={`Com ${['Mínima', 'Normal', 'Alta'][alt]}`}
                          tip={
                            <span className="tip-gl">
                              <b>Com {['Mínima', 'Normal', 'Alta'][alt].toLowerCase()}</b>
                              {o.gains.map((x) => (
                                <span key={`g${x}`} className="pos">
                                  ▲ {x}
                                </span>
                              ))}
                              {o.losses.map((x) => (
                                <span key={`l${x}`} className="neg">
                                  ▼ {x}
                                </span>
                              ))}
                            </span>
                          }
                        />
                      </>
                    )}
                  </span>
                  <span className="seg" role="radiogroup" aria-label={BUDGET_PT[k]}>
                    {([0, 1, 2] as const).map((v) => (
                      <button key={v} role="radio" aria-checked={pr[k] === v} className={pr[k] === v ? 'on' : ''} onClick={() => setPr(k, v)}>
                        {['Mínima', 'Normal', 'Alta'][v]}
                      </button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
          <EconomyModeNote />
          <AutoEconomy />
          <h4>Para onde vai o dinheiro</h4>
          <MoneyFlow label="Receita" total={t.income} parts={t.incomeBreakdown} colors={INCOME_COLOR} names={INCOME_PT} />
          <MoneyFlow label="Despesa" total={t.expenses} parts={t.expenseBreakdown} colors={EXPENSE_COLOR} names={EXPENSE_PT} />
          <TaxTariff />
          <Capacity c={s.capacity} />
        </>
      )}
      {ecoTab === 'gdp' && <GdpDetail />}
      {ecoTab === 'debt' && (
        <>
          <div className="three">
            <span className="big-stat">
              <span className="v">{n0(t.debt)}</span>
              <span className="k">dívida</span>
            </span>
            <span className="big-stat">
              <span className="v">{n0(t.treasury)}</span>
              <span className="k">tesouro</span>
            </span>
            <span className="big-stat">
              <span className="v">{n1(t.income - t.expenses)}</span>
              <span className="k">saldo/mês</span>
            </span>
          </div>
          <DebtBox />
        </>
      )}
      {ecoTab === 'invest' && (
        <>
          <WorksTop />
          <Opportunities />
          {s.railNetwork && <RailNetwork r={s.railNetwork} />}
          <h4>Obras em andamento{works ? ` (${works})` : ''}</h4>
          <WorksInProgress items={s.investments} />
          <ConcessionsList items={s.concessions} />
        </>
      )}
    </>
  );
}

/** Rail network (docs/03 § 2.7): what is joined to the capital and where rails would pay most. */
/** spec 0.7.0 aut-1: the standing orders, all of them, with where each stands */
function OrdersBox() {
  const g = useGame();
  const a = useView((e) => e.automation(), []);
  if (!a?.orders.length) return null;
  return (
    <div className="vk-box orders-box">
      <Sec icon="handshake">Ordens permanentes</Sec>
      {a.orders.map((o) => (
        <div key={o.id} className="order-row">
          <StateFlag id={o.target} size={18} />
          <span className="grow small">
            <b>{o.label}</b> — {o.name} <span className="quiet num">({o.now} → {o.goal})</span>
            {o.last && <span className="quiet"> · {o.last}</span>}
          </span>
          <button className="link small" onClick={() => void g.act({ type: 'order.remove', id: o.id })}>
            Cancelar
          </button>
        </div>
      ))}
    </div>
  );
}

const ORDER_GOALS = [25, 50, 75, 100];
/** spec 0.7.0 aut-1: a standing order toward this state */
function StandingOrder({ target, name }: { target: string; name: string }) {
  const g = useGame();
  const a = useView((e) => e.automation(target), [target]);
  const [kind, setKind] = useState<'improve' | 'subsidy' | 'influence'>('improve');
  const [goal, setGoal] = useState(50);
  const [amount, setAmount] = useState<number | null>(null);
  if (!a) return null;
  const mine = a.orders.filter((o) => o.target === target);
  const k = a.kinds.find((x) => x.kind === kind);
  return (
    <details className="vk-box order-box small">
      <summary>
        <Icon name="handshake" /> Ordem permanente{mine.length ? `: ${mine.map((o) => `${o.label.toLowerCase()} até ${o.goal}`).join('; ')}` : ''}
      </summary>
      {mine.map((o) => (
        <div key={o.id} className="order-row">
          <span className="grow">
            <b>{o.label}</b> <span className="quiet num">({o.now} → {o.goal})</span>
            {o.last && <span className="quiet"> · {o.last}</span>}
          </span>
          <button className="link small" onClick={() => void g.act({ type: 'order.remove', id: o.id })}>
            Cancelar
          </button>
        </div>
      ))}
      <div className="seg" role="radiogroup" aria-label="Tipo de ordem">
        {a.kinds.map((x) => (
          <button key={x.kind} role="radio" aria-checked={kind === x.kind} className={kind === x.kind ? 'on' : ''} onClick={() => setKind(x.kind)}>
            {x.label}
          </button>
        ))}
      </div>
      <div className="row gap wrap">
        <span>até</span>
        <span className="seg" role="radiogroup" aria-label="Meta">
          {ORDER_GOALS.map((v) => (
            <button key={v} role="radio" aria-checked={goal === v} className={goal === v ? 'on' : ''} onClick={() => setGoal(v)}>
              {v}
            </button>
          ))}
        </span>
        {kind === 'subsidy' && (
          <label className="row gap">
            de
            <input type="number" min={1} className="num" style={{ width: 70 }} value={amount ?? a.suggestedSubsidy} onChange={(e) => setAmount(Number(e.target.value))} aria-label="Quantia de cada subsídio" />
            por ano
          </label>
        )}
      </div>
      <p className="quiet">
        {kind === 'influence' ? 'Influência' : 'Relação'} hoje: {k?.now ?? '—'}. O governo {kind === 'improve' ? 'faz gestões a cada 6 meses' : kind === 'subsidy' ? 'paga o subsídio a cada 12 meses, sem baixar o tesouro de 3 meses de despesa,' : 'manda uma missão sempre que puder'} até {name} chegar a {goal}, com as regras e o custo de sempre.
      </p>
      <button className="btn small" onClick={() => void g.act({ type: 'order.set', kind, target, goal, ...(kind === 'subsidy' ? { amount: amount ?? a.suggestedSubsidy } : {}) })}>
        Dar a ordem
      </button>
    </details>
  );
}

/** spec 0.7.0 aut-2: the government balances the budget, taxes and the tariff by itself */
function AutoEconomy() {
  const g = useGame();
  const a = useView((e) => e.automation(), []);
  if (!a) return null;
  return (
    <div className="vk-box auto-eco small">
      <label className="row gap">
        <input type="checkbox" checked={a.autoEconomy} onChange={(e) => void g.act({ type: 'settings.set', settings: { autoEconomy: e.target.checked } as never })} /> <b>Governo cuida do orçamento e do comércio</b>
      </label>
      <span className="quiet">A cada 3 meses: imposto e prioridades contra o déficit ou a sobra; uma vez por ano, a tarifa (livre comércio se a sua indústria lidera).</span>
      {a.economyLog.length > 0 && (
        <ul className="quiet">
          {a.economyLog.map((x, i) => (
            <li key={i}>
              {x.monthsAgo === 0 ? 'este mês' : `há ${x.monthsAgo} ${x.monthsAgo === 1 ? 'mês' : 'meses'}`}: {x.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** spec 0.7.0 cmp-5: what each side promised, and what breaking it costs */
function CommitmentsBox({ target, name }: { target: string; name: string }) {
  const c = useView((e) => e.commitmentsWith(target), [target]);
  if (!c || (!c.mine.length && !c.theirs.length)) return null;
  const list = (xs: typeof c.mine) =>
    xs.map((x) => (
      <div key={x.id} className={`cmt-row ${x.status}`}>
        <span className="small">
          <Icon name="treaty" /> <b>{x.text}</b>{' '}
          <span className="quiet">
            · {x.source} · {x.status === 'active' ? `até ${x.until}` : x.status === 'broken' ? 'rompido' : 'cumprido'}
          </span>
        </span>
        {x.status === 'active' && (
          <ul className="small quiet">
            {x.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        )}
      </div>
    ));
  return (
    <div className="vk-box cmt-box">
      {c.mine.length > 0 && (
        <>
          <Sec icon="treaty">Seus compromissos com {name}</Sec>
          {list(c.mine)}
        </>
      )}
      {c.theirs.length > 0 && (
        <>
          <Sec icon="treaty">Compromissos de {name} com você</Sec>
          {list(c.theirs)}
        </>
      )}
    </div>
  );
}

/** spec 0.10.0 dip-1/dip-2: the links that make treaties possible, and the distance that weighs on them */
function LinkChips({ target }: { target: string }) {
  const r = useView((e) => e.relationWhy(target), [target]);
  if (!r) return null;
  const far = r.distance.value < 0 ? `Distância ${Math.round(r.distance.km / 100) * 100} km: ${r.distance.value} na aceitação dos tratados.` : '';
  return (
    <div className="link-chips small">
      {r.links.length ? (
        <Chips>
          {r.links.map((l) => (
            <Chip key={l.label} icon="treaty" tone="good">
              {l.label}
            </Chip>
          ))}
          {far && <Chip title={far}>{r.distance.value} distância</Chip>}
        </Chips>
      ) : (
        <span className="quiet">
          Sem vínculo: só gestos de contato. <Info tip={`Tratados pedem fronteira, rival comum, continente de interesse, bloco, casa reinante, antiga metrópole ou tratado vigente.${far ? ' ' + far : ''}`} label="Vínculos" />
        </span>
      )}
    </div>
  );
}

/** spec 0.7.0 rel-10: where the relation drifts and why, with the wrongs each side remembers */
function RelationWhy({ target }: { target: string }) {
  const r = useView((e) => e.relationWhy(target), [target]);
  if (!r) return null;
  return (
    <details className="rel-why small">
      <summary>
        Por que a relação está assim · tende a {signed(r.drifts, 0)} ({r.direction})
      </summary>
      <span className="gl-pair">
        {r.parts.map((x) => (
          <span key={x.text} className="gl-line">
            <span className={x.value >= 0 ? 'g' : 'l'}>{signed(x.value, 0)}</span>
            <span>{x.text}</span>
          </span>
        ))}
      </span>
      {r.grievances.length > 0 && (
        <>
          <b>Rancores</b>
          <ul className="rel-griev">
            {r.grievances.map((g, i) => (
              <li key={i}>
                <span className="neg">−{g.value}</span> {g.why} <span className="quiet">· de {g.side} · {g.left}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </details>
  );
}

/** spec 0.7.0 chn-1: how much of its people and output the state reaches, and what raises it */
function Capacity({ c }: { c: StateV['capacity'] }) {
  return (
    <>
      <h4>Capacidade do Estado · {c.value}%</h4>
      <Meter value={c.value} label={`${c.value}%`} />
      <span className="gl-pair small">
        {c.parts.map((x) => (
          <span key={x.text} className="gl-line">
            <span className="g">+{x.value}</span>
            <span>{x.text}</span>
          </span>
        ))}
        {c.size && (
          <span className="gl-line">
            <span className="l">×{c.size.factor}%</span>
            <span>{c.size.text}</span>
          </span>
        )}
      </span>
      <ul className="small quiet capacity-fx">
        {c.effects.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
      <p className="small quiet">Sobe com escolas, tecnologia administrativa e decisões de modernização; num país muito populoso, as ferrovias levam o Estado às províncias.{c.banners ? ' Modernizar o exército ou o arsenal encerra o declínio dos estandartes.' : ''}</p>
    </>
  );
}

function RailNetwork({ r }: { r: NonNullable<StateV['railNetwork']> }) {
  const g = useGame();
  return (
    <section className="railnet">
      <h4>
        <Icon name="railway" /> Rede ferroviária
      </h4>
      <p className="small">
        {r.capitalOk ? (
          <>
            <b>
              {r.connected} de {r.total}
            </b>{' '}
            províncias ligadas a {r.capitalName} por trilhos: +{r.bonus}% de produção nelas (até {r.maxBonus}% com uma rede maior), +{r.supply}% de suprimento nas frentes ligadas e menos agitação.
          </>
        ) : (
          <>A rede começa na capital: {r.capitalName} ainda não tem ferrovia (infraestrutura nível {r.level}). Comece por ela.</>
        )}
      </p>
      {r.outside.length > 0 && (
        <ul className="plain small rail-outside">
          {r.outside.map((o) => (
            <li key={o.id}>
              <button className="link" onClick={() => g.setPanel({ kind: 'province', id: o.id })}>
                {o.name}
              </button>{' '}
              <span className="quiet">— {o.why}</span>
              {o.gain !== undefined && o.gain > 0 && <span className="pos"> · ferrovia +{nm(o.gain)}/mês</span>}
            </li>
          ))}
        </ul>
      )}
      <button className="btn small" onClick={() => g.setMode('rail')}>
        Ver no mapa
      </button>
    </section>
  );
}

/** Military: own forces, then you against who matters (enemies, the ambition's rivals, neighbors) on one scale, the
 *  ambition's military steps, and the levers with what they gain and cost before the click. */
function Military({ s }: { s: StateV }) {
  const g = useGame();
  const v = useView((e) => e.military(s.id), [s.id]);
  const preview = useView((e) => (s.isPlayer ? e.budgetPreview() : Promise.resolve(null)), [s.isPlayer]);
  const [side, setSide] = useState<'land' | 'sea'>('land');
  const wars = g.views.wars.filter((w) => w.attackers.some((a) => a.id === s.id) || w.defenders.some((d) => d.id === s.id));
  const pr = s.budgetPriorities;
  const setPr = (k: 'army' | 'navy', lv: 0 | 1 | 2) => pr && g.act({ type: 'budget.set', priorities: { ...pr, [k]: lv } }, { quiet: true });
  return (
    <div className="mil">
      <div className="mil-kpi">
        <span>
          <Icon name="army" />
          <b>{n0(s.army.size)} mil</b>
          <span className="k">exército{s.army.mobilized ? ' · mobilizado' : ''}</span>
        </span>
        <span>
          <Icon name="navy" />
          <b>{s.navy.ships}</b>
          <span className="k">
            navios{s.navy.steam ? ' a vapor' : ''} · qualidade {s.navy.quality}
          </span>
        </span>
        <span>
          <Icon name="quality" />
          <b>{s.army.quality}</b>
          <span className="k">qualidade · {(DOCTRINE_PT[s.army.doctrine] ?? s.army.doctrine).toLowerCase()}</span>
        </span>
      </div>
      <LimitsCard id={s.id} mine={!!s.isPlayer} />
      {wars.length > 0 && (
        <>
          <p className="ov-eyebrow">Em guerra</p>
          {/* spec 0.8.0 kit-2: one line per war; the fronts and the peace table live on the war's page */}
          {wars.map((w) => {
            const sc = Math.round(w.myScore);
            return (
              <button key={w.id} className="war-row" onClick={() => g.setPanel({ kind: 'war', id: w.id })}>
                <FlagStack ids={w.attackers.map((a) => a.id)} />
                <span className="war-row-name">
                  <b>{w.name}</b>
                  <span className="small quiet">{plural(w.lines.length, 'teatro', 'teatros')}</span>
                </span>
                {w.flow.ultimatums.length > 0 && <Badge tone="warn">ultimato</Badge>}
                <span className={`num ${sc > 0 ? 'pos' : sc < 0 ? 'neg' : ''}`}>{signed(sc, 0)}</span>
                <span className="chev">›</span>
              </button>
            );
          })}
        </>
      )}
      {v && v.compare.length > 1 && (
        <>
          <div className="mil-head">
            <p className="ov-eyebrow">{s.isPlayer ? 'Você' : s.shortName} e quem importa</p>
            <span className="seg" role="radiogroup" aria-label="Comparar forças">
              {(['land', 'sea'] as const).map((k) => (
                <button key={k} role="radio" aria-checked={side === k} className={side === k ? 'on' : ''} onClick={() => setSide(k)}>
                  <Icon name={k === 'land' ? 'army' : 'navy'} /> {k === 'land' ? 'Em terra' : 'No mar'}
                </button>
              ))}
            </span>
          </div>
          <ul className="mil-cmp">
            {v.compare.map((r) => {
              const val = side === 'land' ? r.land : r.sea;
              const pct = side === 'land' ? r.landPct : r.seaPct;
              const over = side === 'land' ? r.landOver : r.seaOver;
              return (
                <li key={r.id} className={r.me ? 'me' : r.threat ? 'threat' : ''}>
                  <StateFlag id={r.id} size={12} />
                  <span className="mil-name">
                    <b>{r.name}</b>
                    {r.me ? null : r.attitude ? (
                      <span className={`att ${toneOf(r.attitude)}`}>{r.why === 'vizinho' ? r.attitude : `${r.why} · ${r.attitude}`}</span>
                    ) : (
                      <span className="small quiet">{r.why}</span>
                    )}
                  </span>
                  <span className="mil-bar" title={side === 'land' ? `${r.army} mil homens` : `${r.ships} navios`}>
                    <span style={{ width: `${pct}%` }} />
                    {over && <i aria-label="passa do fim da escala">›</i>}
                  </span>
                  <span className="num">{val}</span>
                </li>
              );
            })}
          </ul>
          <p className="small quiet">
            {side === 'land' ? 'Em terra: homens × qualidade.' : 'No mar: navios × qualidade.'} Todos na mesma escala; › passa do fim.
          </p>
        </>
      )}
      {v && v.goals.length > 0 && (
        <>
          <p className="ov-eyebrow">Para a sua ambição</p>
          <ul className="mil-goals">
            {v.goals.map((x, i) => (
              <li key={i} className={x.ok ? 'ok' : ''}>
                <span className="mil-goal-h">
                  <Icon name={x.icon} />
                  <b>
                    {x.label} ≥ {x.need}
                    {x.unit}
                  </b>
                  <span className="small quiet">
                    agora {x.have}
                    {x.unit} · {x.pct}%
                  </span>
                </span>
                <Meter value={x.pct} tone={x.ok ? 'good' : 'gilt'} label={x.label} />
                <span className="small quiet">{x.milestone}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      {s.isPlayer && v?.levers && pr && (
        <>
          <p className="ov-eyebrow">Alavancas</p>
          <div className="mil-lever">
            <button className={`btn${v.levers.mobilize.on ? '' : ' primary'}`} onClick={() => g.act({ type: 'war.mobilize', mobilize: !v.levers!.mobilize.on })}>
              <Icon name="army" /> {v.levers.mobilize.on ? 'Desmobilizar o exército' : 'Mobilizar o exército'}
            </button>
            <GainLoss gains={v.levers.mobilize.gains} losses={v.levers.mobilize.losses} />
          </div>
          {!v.atWar && (
            <div className="mil-lever">
              <span className="prio-name">
                <Icon name="barracks" /> Manobras do ano{' '}
                <Info tip="Uma vez por ano, só na paz. A qualidade sobe na hora e depois volta devagar para a meta do orçamento." />
              </span>
              <span className="row gap wrap">
                {v.levers.maneuvers.map((m) => (
                  <Tip key={m.scope} tip={<span className="bd">{m.blocked ?? `Custa ${n0(m.cost)}; qualidade +${String(m.quality).replace('.', ',')}.`}</span>}>
                    <button className="btn small" disabled={!!m.blocked} onClick={() => g.act({ type: 'army.maneuvers', scope: m.scope })}>
                      {m.scope === 'general' ? 'Grandes manobras' : 'Revista na capital'} ({n0(m.cost)})
                    </button>
                  </Tip>
                ))}
              </span>
            </div>
          )}
          {(['army', 'navy'] as const).map((k) => {
            const alt = pr[k] < 2 ? ((pr[k] + 1) as 0 | 1 | 2) : 1;
            const o = preview?.[k]?.[alt];
            const q = v.levers!.quality;
            return (
              <div key={k} className="mil-lever">
                <span className="prio-name">
                  <Icon name={k === 'army' ? 'army' : 'navy'} /> Prioridade {k === 'army' ? 'ao exército' : 'à marinha'}
                </span>
                <span className="seg" role="radiogroup" aria-label={BUDGET_PT[k]}>
                  {([0, 1, 2] as const).map((lv) => (
                    <button key={lv} role="radio" aria-checked={pr[k] === lv} className={pr[k] === lv ? 'on' : ''} onClick={() => setPr(k, lv)}>
                      {['Mínima', 'Normal', 'Alta'][lv]}
                    </button>
                  ))}
                </span>
                {k === 'army' && (
                  <span className="small quiet">
                    Qualidade {q.now}, tende a {q.target}
                    {pr.army < 2 ? ` (com Alta: ${q.targetHigh}${q.years ? `; a meta da ambição em ~${q.years} ano${q.years > 1 ? 's' : ''}` : ''})` : ''}.
                  </span>
                )}
                {o && <GainLoss title={['Mínima', 'Normal', 'Alta'][alt]} gains={o.gains} losses={o.losses} />}
              </div>
            );
          })}
        </>
      )}
      {wars.length === 0 && (
        <div className="empty-card">
          <b>Em paz</b>
          <span className="small">
            {s.isPlayer ? 'Nenhuma guerra. Para declarar uma, abra o Estado na Diplomacia; frentes, placar e paz aparecem aqui.' : 'Nenhuma guerra em curso.'}
          </span>
        </div>
      )}
    </div>
  );
}

function GainLoss({ title, gains, losses }: { title?: string; gains: string[]; losses: string[] }) {
  return (
    <span className="gl-pair small">
      {title && <b className="gl-title">{title}:</b>}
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


const GOALS: { id: WarGoalKind; label: string }[] = [
  { id: 'conquer', label: 'Conquistar províncias' },
  { id: 'humiliate', label: 'Humilhar' },
  { id: 'vassalize', label: 'Vassalizar' },
];

function DiplomacyTab({ initialTarget }: { initialTarget?: string }) {
  const g = useGame();
  const list = useView((e) => e.diplomacy(), []);
  const [target, setTarget] = useState<string | undefined>(initialTarget);
  const [filter, setFilter] = useState<'opportunities' | 'threats' | 'recent' | 'neighbors' | 'allies' | 'war' | 'all' | null>(null);
  const [view, setView] = useState<'states' | 'blocs' | 'rivals'>('states');
  useEffect(() => setTarget(initialTarget), [initialTarget]);
  if (!list) return <div className="quiet">Carregando…</div>;
  if (target) return <DiploTarget target={target} onBack={() => setTarget(undefined)} />;
  // the Blocs view (spec 0.5.0 dip-8): spheres, customs unions and confederations, yours first
  const viewSeg = (
    <div className="seg diplo-view" role="tablist" aria-label="Diplomacia">
      <button role="tab" aria-selected={view === 'states'} className={view === 'states' ? 'on' : ''} onClick={() => setView('states')}>
        Estados
      </button>
      <button role="tab" aria-selected={view === 'blocs'} className={view === 'blocs' ? 'on' : ''} onClick={() => setView('blocs')}>
        Blocos
      </button>
      <button role="tab" aria-selected={view === 'rivals'} className={view === 'rivals' ? 'on' : ''} onClick={() => setView('rivals')}>
        Rivais
      </button>
    </div>
  );
  if (view === 'rivals')
    return (
      <>
        {viewSeg}
        <Rivals onOpen={setTarget} />
      </>
    );
  if (view === 'blocs')
    return (
      <>
        {viewSeg}
        <Blocs />
      </>
    );
  const recentSet = new Set(g.recent);
  const pick = (f: NonNullable<typeof filter>) =>
    f === 'recent'
      ? g.recent.map((id) => list.find((r) => r.id === id)).filter((r): r is (typeof list)[number] => !!r)
      : list.filter((r) => (f === 'opportunities' ? r.opportunity : f === 'threats' ? r.threat : f === 'neighbors' ? r.neighbor : f === 'allies' ? r.ally : f === 'war' ? r.atWar : true));
  const count = (f: NonNullable<typeof filter>) => pick(f).length;
  // opens on what can be done today, else on what threatens, else on the neighbours
  const cur = filter ?? (count('opportunities') ? 'opportunities' : count('threats') ? 'threats' : g.recent.length ? 'recent' : 'neighbors');
  const shown = pick(cur);
  return (
    <>
      {viewSeg}
      <OrdersBox />
      <ConcertBox />
      <PlaysBox />
      <InterestsBox />
      <DependenciesBox />
      <StateSearch />
      <AudiencesLink />
      <div className="seg diplo-filter" role="tablist" aria-label="Filtrar Estados">
        {(
          [
            ['opportunities', 'Oportunidades'],
            ['threats', 'Ameaças'],
            ['recent', 'Recentes'],
            ['neighbors', 'Vizinhos'],
            ['allies', 'Aliados'],
            ['war', 'Em guerra'],
            ['all', 'Todos'],
          ] as const
        ).map(([f, l]) => (
          <button key={f} className={cur === f ? 'on' : ''} onClick={() => setFilter(f)} disabled={count(f) === 0 && f !== 'all'}>
            {l}
            {f !== 'all' && count(f) > 0 ? <span className="n"> {count(f)}</span> : null}
          </button>
        ))}
      </div>
      {shown.length === 0 && <p className="small quiet">Ninguém aqui ainda.</p>}
      <ul className="diplo-list">
        {shown.map((r) => (
          <li key={r.id} className="diplo-item">
            <button className="diplo-row" onClick={() => setTarget(r.id)}>
              <StateFlag id={r.id} size={14} color={r.color} />
              <span className="d-name">
                <Icon name={r.tier} label={TIER_PT_ONE[r.tier]} className="tier-ico" /> {r.name}
                {r.ally && (
                  <span className="tag">
                    <Icon name="alliance" /> aliado
                  </span>
                )}
                {r.atWar && (
                  <span className="tag war">
                    <Icon name="war" /> em guerra
                  </span>
                )}
              </span>
              <span className={`att ${toneOf(r.attitude)}`}>
                <Icon name={r.attitude} /> {r.attitude}
              </span>
              <span className="num">{signed(r.relation, 0)}</span>
              <span className="d-why small quiet">{r.why}</span>
              {r.odds.length > 0 && (
                <span className="d-odds">
                  {r.odds.map((o) => (
                    <span key={o.action} className={`odds-chip${o.ok ? ' ok' : ''}`} title={`${o.label}: ${o.S} de ${o.T}`}>
                      <Icon name={o.action} /> {o.label.toLowerCase()} <b>{o.ok ? 'fecha' : `${o.S}/${o.T}`}</b>
                    </span>
                  ))}
                </span>
              )}
            </button>
            <span className="diplo-quick">
              <button
                className="btn tiny"
                disabled={!!r.improve}
                title={r.improve ?? 'Melhorar relações (+8)'}
                aria-label={`Melhorar relações com ${r.name}`}
                onClick={() => void g.act({ type: 'diplo', action: 'improve_relations', target: r.id })}
              >
                <Icon name="improve_relations" />
              </button>
              <button className="btn tiny" title="Audiência" aria-label={`Audiência com ${r.name}`} onClick={() => g.openAudience(r.id)}>
                <Icon name="audience" />
              </button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

function DiploTarget({ target, onBack }: { target: string; onBack: () => void }) {
  const g = useGame();
  const opts = useView((e) => e.diplomacyOptions(target), [target]);
  const info = useView((e) => e.stateInfo(target), [target]);
  const [goal, setGoal] = useState<WarGoalKind>('conquer');
  const [movement, setMovement] = useState('');
  const [confirmWar, setConfirmWar] = useState(false);
  const [ransom, setRansom] = useState(0);
  const [subsidy, setSubsidy] = useState<number | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  // spec 0.15.0 ali-2: the partners to call with the declaration (null: the default, those who would come)
  const [calls, setCalls] = useState<string[] | null>(null);
  const defaultCalls = useRef<string[]>([]);
  const [terms, setTerms] = useState<(Terms & { action: string }) | null>(null);
  useEffect(() => setTerms(null), [target]);
  const [immRegion, setImmRegion] = useState('');
  const [immPurpose, setImmPurpose] = useState<'settle' | 'labor' | 'tech'>('settle');
  // spec 0.8.0 kit-3a: Relação · Ações · Guerra
  const [dtab, setDtab] = useState<'rel' | 'act' | 'war'>('act');
  useEffect(() => setDtab('act'), [target]);
  const plays = useView((e) => e.plays(), []);
  const enforce = useView((e) => e.enforceOption(target), [target]);
  const restore = useView((e) => e.restoreOption(target), [target]);
  const openPlay = plays?.find((p) => p.open && ((p.by === g.views.top.player && p.target === target) || (p.target === g.views.top.player && p.by === target)));
  const me = g.views.top.player;
  const myInterests = useView((e) => e.interestOptions(), []);
  const outside = !!info && !!myInterests && !info.sphere.interests.some((r) => r.held && myInterests.regions.some((x) => x.id === r.id && x.has));
  const run = (action: DiploActionKind) => {
    const params: Record<string, unknown> = {};
    if (action === 'support_movement') {
      if (!movement) return g.toast('Escolha um movimento para apoiar.', 'bad');
      params.movement = movement;
    }
    if (action === 'request_independence') params.price = ransom;
    // spec 0.14.0 imi-8: the region that receives them (the emptiest by default)
    if (action === 'immigration_treaty') {
      const o = (opts ?? []).find((x) => x.action === 'immigration_treaty');
      Object.assign(params, o?.params ?? {});
      if (immRegion) params.region = immRegion;
      params.purpose = immPurpose;
    }
    if (action === 'subsidy' && subsidy !== null) params.amount = subsidy;
    // spec 0.10.0 tra-1/tra-2: the term and the clauses chosen for this treaty
    if (terms && terms.action === action) {
      params.years = terms.years;
      params.clauses = terms.clauses.filter((c) => (c.kind !== 'support' && c.kind !== 'partition') || c.against);
    }
    return g.act({ type: 'diplo', action, target, params });
  };
  // spec 0.10.0 dip-6: what can be done first; the impossible folded under "Outras", each with its reason
  const possible = (opts ?? []).filter((o) => !o.reason || o.defy);
  // spec 0.17.0 leg-5: what a law of ours locks goes to its own list, with "Ver a lei"
  const byLaw = (opts ?? []).filter((o) => o.reason && !o.defy && o.lawLock?.mine);
  const others = (opts ?? []).filter((o) => o.reason && !o.defy && !o.lawLock?.mine);
  const subsidyEffectAny = useView((e) => e.diploEffect(target, 'subsidy', subsidy !== null ? { amount: subsidy } : {}), [target, subsidy]);
  const subsidyEffect = subsidy !== null ? subsidyEffectAny : null;
  return (
    <div className="diplo-target">
      <button className="link small" onClick={onBack}>
        ‹ Todos os Estados
      </button>
      <h3>
        {info && <Flag flag={info.flag} size={20} large />} {info?.name ?? target}
      </h3>
      {info && (
        <p className="small">
          Relações {signed(info.relation, 0)}
          {info.attitude ? `, ${info.attitude}` : ''}
          {info.attitudeWhy && (
            <>
              {' '}
              <Info tip={info.attitudeWhy} label="Por quê" />
            </>
          )}
        </p>
      )}
      <div className="row gap">
        <button className="btn small" onClick={() => g.openAudience(target)}>
          <Icon name="audience" /> Pedir audiência
        </button>
        <button className="btn small ghost" onClick={() => g.setPanel({ kind: 'state', id: target })}>
          Ver Estado
        </button>
      </div>
      <SubTabs
        tabs={[
          { id: 'rel', label: 'Relação' },
          { id: 'act', label: 'Ações', count: (opts ?? []).filter((o) => !o.reason).length || undefined },
          { id: 'war', label: 'Guerra', dot: !!openPlay },
        ]}
        value={dtab}
        onChange={setDtab}
      />
      {dtab === 'rel' && (
        <>
          <RelationWhy target={target} />
          <CommitmentsBox target={target} name={info?.name ?? target} />
          <StandingOrder target={target} name={info?.name ?? target} />
          <TreatiesWithBox target={target} name={info?.name ?? target} />
        </>
      )}
      {dtab === 'act' && (
        <>
      <LinkChips target={target} />
      <ul className="diplo-opts">
        {possible.map((o) => (
          <li key={o.action} className={o.effect ? 'has-effect' : ''}>
            <span className="o-label">
              <Icon name={diploIcon(o.action)} /> {o.label}
            </span>
            {o.reason && !o.defy ? (
              <span className="small quiet">{o.reason}</span>
            ) : o.unilateral ? (
              <span className="small o-effect">{o.action === 'subsidy' && subsidyEffect ? subsidyEffect : o.effect}</span>
            ) : (
              <STBar S={o.S ?? 0} T={o.T ?? 100} label={o.position} parts={o.parts} />
            )}
            <button className="btn tiny" data-primary onClick={() => run(o.action as DiploActionKind)} disabled={!!o.reason || (!o.unilateral && (o.T ?? 0) >= 999)}>
              Executar
            </button>
            {!o.unilateral && o.effect && <span className="o-extra small quiet">{o.effect}</span>}
            {!o.unilateral && !o.reason && TERM_ACTIONS.includes(o.action) && (
              <button className="link small o-extra" onClick={() => setTerms(terms?.action === o.action ? null : { action: o.action, years: 10, clauses: [] })}>
                {terms?.action === o.action ? 'Fechar prazo e cláusulas' : 'Prazo e cláusulas ›'}
              </button>
            )}
            {terms?.action === o.action && <TreatyTerms target={target} action={o.action as DiploActionKind} value={terms} onChange={(t) => setTerms({ ...t, action: o.action })} />}
            {o.defy && (
              <span className="o-extra small">
                <span className="neg">{o.reason}</span>{' '}
                <button className="btn tiny ghost" onClick={() => void g.act({ type: 'diplo', action: o.action as DiploActionKind, target, params: { ...(o.params ?? {}), defy: true } })}>
                  Agir mesmo assim
                </button>{' '}
                <span className="quiet">custa: {o.defy.join(' · ')}</span>
              </span>
            )}
            {o.action === 'subsidy' && (
              <label className="o-extra small">
                valor{' '}
                <input type="number" min={1} step={5} value={subsidy ?? ''} placeholder="automático" onChange={(e) => setSubsidy(e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value) || 0)))} style={{ width: '6em' }} aria-label="Valor do subsídio" />
              </label>
            )}
            {o.action === 'request_independence' && (
              <label className="o-extra small">
                indenização{' '}
                <input type="number" min={0} step={5} value={ransom} onChange={(e) => setRansom(Math.max(0, Number(e.target.value) || 0))} style={{ width: '5em' }} />
              </label>
            )}
            {o.action === 'immigration_treaty' && o.regions && (
              <select className="o-extra" value={immRegion || String(o.params?.region ?? '')} onChange={(e) => setImmRegion(e.target.value)} aria-label="Região que recebe os imigrantes">
                {o.regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    para {r.name}
                  </option>
                ))}
              </select>
            )}
            {/* spec 0.15.0 pur-5: the purpose of the treaty, and the answer it gets */}
            {o.action === 'immigration_treaty' && o.purposes && (
              <div className="o-extra">
                <PurposeOptions options={o.purposes} value={immPurpose} onChange={setImmPurpose} name={`treaty-purpose-${target}`} />
                {(() => {
                  const sel = o.purposes.find((x) => x.id === immPurpose)!;
                  return <STBar S={sel.S} T={sel.T} label={sel.S >= sel.T ? 'aceita' : 'recusa'} parts={sel.parts} />;
                })()}
              </div>
            )}
            {o.action === 'support_movement' && (
              <select className="o-extra" value={movement} onChange={(e) => setMovement(e.target.value)} aria-label="Movimento a apoiar">
                <option value="">movimento…</option>
                {(info?.movements ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            )}
          </li>
        ))}
      </ul>
      {byLaw.length > 0 && (
        <details className="diplo-others" open>
          <summary>Travadas por lei ({byLaw.length})</summary>
          <ul>
            {byLaw.map((o) => (
              <li key={o.action}>
                <Icon name={diploIcon(o.action)} /> <span className="o-label">{o.label}</span> <Info tip={o.lawLock?.text ?? ''} label="Por que não" />{' '}
                <button className="btn tiny" onClick={() => g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'government', law: o.lawLock!.law })}>
                  Ver a lei
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {others.length > 0 && (
        <details className="diplo-others">
          <summary>Outras ({others.length})</summary>
          <ul>
            {others.map((o) => (
              <li key={o.action}>
                <Icon name={diploIcon(o.action)} /> <span className="o-label">{o.label}</span> <Info tip={o.reason ?? ''} label="Por que não" />
              </li>
            ))}
          </ul>
        </details>
      )}
      <Cessions target={target} />
      <SubjectionOffer target={target} />
        </>
      )}
      {dtab === 'war' && (
      <div className="declare-war">
        <h4>
          <Icon name="war" /> Exigir ou declarar guerra
        </h4>
        <WarForecastBox target={target} />
        <WarCalls target={target} />
        <VassalBond target={target} />
        <label>
          <span className="small">Objetivo</span>
          <select value={goal} onChange={(e) => setGoal(e.target.value as WarGoalKind)}>
            {GOALS.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
            {enforce && <option value="enforce">Impor a decisão do Congresso de {enforce.city}</option>}
            {restore && <option value="regime">Restaurar o governo deposto ({restore.government})</option>}
          </select>
        </label>
        {goal === 'enforce' && enforce && (
          <p className="small">
            <Icon name="congress" /> {enforce.description}. Casus belli do congresso: sem infâmia de ataque surpresa.
            {enforce.allies.length > 0 && ` Podem vir com você: ${enforce.allies.join(', ')}.`}
          </p>
        )}
        {goal === 'regime' && restore && (
          <p className="small">
            <Icon name="government" /> Vencendo, a paz restaura em {info?.name ?? target} o governo deposto há {restore.years} ano(s): {restore.government}. O casus belli de contra-revolução evita a infâmia de guerra sem motivo.
          </p>
        )}
        {goal === 'enforce' || goal === 'regime' ? null : openPlay ? (
          <p className="small">
            <Icon name="play" /> Exigência em curso: {openPlay.demand} — {months(openPlay.monthsLeft)} de prazo.
          </p>
        ) : (
          <>
            <DemandPreview target={target} goal={goal} me={me} outside={outside} onChosen={setChosen} />
          </>
        )}
        <DeclareCalls target={target} value={calls} onChange={setCalls} defaults={defaultCalls} />
        {!confirmWar ? (
          <button className="btn small danger" onClick={() => setConfirmWar(true)}>
            Atacar sem aviso
          </button>
        ) : (
          <span className="row gap">
            <button
              className="btn small danger"
              onClick={async () => {
                setConfirmWar(false);
                await g.act({ type: 'war.declare', target, goal: { kind: goal, by: me, target, ...(goal === 'conquer' && chosen.length && !openPlay ? { provinces: chosen } : {}), ...(goal === 'enforce' && enforce ? { congress: enforce.congress } : {}) }, ...defyFlag(), call: calls ?? defaultCalls.current });
              }}
            >
              Confirmar guerra
            </button>
            <button className="btn small ghost" onClick={() => setConfirmWar(false)}>
              Cancelar
            </button>
          </span>
        )}
      </div>
      )}
    </div>
  );
}

function ForeignDiplomacy({ s }: { s: StateV }) {
  return (
    <>
      <p className="small">
        Relações com você: {signed(s.relation, 0)}
        {s.attitude ? ` (${s.attitude})` : ''}.
      </p>
      {s.attitudeWhy && <p className="small quiet">{s.attitudeWhy}</p>}
      <SphereBox s={s} />
      {s.ties.length ? <Ties s={s} /> : <Empty>Sem tratados conhecidos.</Empty>}
    </>
  );
}

const ROLE_ICON: Record<string, string> = { ruler: 'crown', heir: 'crown', head_of_government: 'government', foreign_minister: 'diplomacy', minister: 'government', general: 'swords', admiral: 'ship', diplomat: 'handshake', pretender: 'flag', agitator: 'movements', cleric: 'religion', industrialist: 'industry' };
type CharV = StateV['characters'][number];

function Medal({ c, color, small }: { c: CharV; color: string; small?: boolean }) {
  return (
    <span className={`medal${small ? ' sm' : ''}`} style={{ ['--c' as string]: color }} aria-hidden>
      {c.name.replace(/^(D\.|Dom|Dona|Sir|Lord|Lady)\s+/i, '').slice(0, 1)}
      <span className="role">
        <Icon name={ROLE_ICON[c.role] ?? 'characters'} />
      </span>
    </span>
  );
}

function Pips({ n, label }: { n: number; label: string }) {
  return (
    <span className="pips5" role="img" aria-label={`${label} ${n} de 5`}>
      <span className="k">{label}</span>
      {[1, 2, 3, 4, 5].map((i) => (
        <i key={i} className={i <= n ? 'on' : ''} />
      ))}
    </span>
  );
}

/** Personagens: the court as a small chart, then each person with a medal, the post, competence as pips and traits
 *  that say what they do; persona and what they remember of you open on tap. */
function Characters({ s }: { s: StateV }) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  if (!s.characters.length) return <Empty>Ninguém de destaque.</Empty>;
  const top = s.characters.find((c) => c.role === 'ruler');
  const court = s.characters.filter((c) => c !== top && ['head_of_government', 'foreign_minister', 'minister', 'general', 'admiral', 'heir'].includes(c.role)).slice(0, 4);
  const shown = all ? s.characters : s.characters.slice(0, 5);
  const best = (k: 'admin' | 'diplo' | 'mil') => Math.max(...s.characters.map((c) => c.competence[k]));
  return (
    <div className="chars-tab">
      {top && court.length > 0 && (
        <div className="court" aria-label="A corte">
          <span className="court-who">
            <Medal c={top} color={s.color} />
            <span>{top.name.split(' ').slice(0, 2).join(' ')}</span>
          </span>
          <span className="court-line" />
          <span className="court-row">
            {court.map((c) => (
              <span key={c.id} className="court-who">
                <Medal c={c} color={s.color} small />
                <span>{c.name.split(' ').slice(-1)[0]}</span>
                <span className="quiet">{(c.title || ROLE_PT[c.role] || c.role).toLowerCase()}</span>
              </span>
            ))}
          </span>
        </div>
      )}
      <ul className="people">
        {shown.map((c) => {
          const isOpen = open === c.id;
          const tops = (['admin', 'diplo', 'mil'] as const).filter((k) => c.competence[k] >= 4 && c.competence[k] === best(k));
          return (
            <li key={c.id}>
              <button className="person" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : c.id)}>
                <Medal c={c} color={s.color} small />
                <span className="person-main">
                  <b>{c.name}</b>
                  <span className="small quiet">
                    {c.title || ROLE_PT[c.role] || c.role} · {c.age} anos{c.ideology ? ` · ${c.ideology}` : ''}
                  </span>
                  <span className="skills">
                    <Pips n={c.competence.admin} label="admin." />
                    <Pips n={c.competence.diplo} label="diplom." />
                    <Pips n={c.competence.mil} label="guerra" />
                  </span>
                  {(c.traitInfo.length > 0 || tops.length > 0) && (
                    <span className="traits">
                      {c.traitInfo.map((t) => (
                        <span key={t.id} className="trait" title={t.about}>
                          {t.name}
                          {t.effect && <b className={t.tone < 0 ? 'neg' : 'pos'}>{t.effect}</b>}
                        </span>
                      ))}
                      {tops.map((k) => (
                        <span key={k} className="trait best">
                          melhor em {k === 'admin' ? 'administração' : k === 'diplo' ? 'diplomacia' : 'guerra'}
                        </span>
                      ))}
                    </span>
                  )}
                </span>
                <span className="chev">{isOpen ? '⌃' : '›'}</span>
              </button>
              {isOpen && (
                <div className="person-more">
                  {c.persona ? <p className="persona serif">{c.persona}</p> : <p className="small quiet">Pouco se sabe sobre esta pessoa por aqui.</p>}
                  {c.traitInfo.length > 0 && (
                    <ul className="plain small">
                      {c.traitInfo.map((t) => (
                        <li key={t.id}>
                          <b>{t.name}:</b> {t.about}
                        </li>
                      ))}
                    </ul>
                  )}
                  {!s.isPlayer && (
                    <>
                      <p className="small">
                        O que lembra de você <span className="quiet">(opinião {signed(c.opinionOfPlayer, 0)})</span>
                      </p>
                      {c.memoryOfPlayer.length === 0 ? (
                        <p className="small quiet">Ainda nada.</p>
                      ) : (
                        <ul className="plain small">
                          {c.memoryOfPlayer.map((m, i) => (
                            <li key={i} className={m.sentiment > 0 ? 'pos' : m.sentiment < 0 ? 'neg' : ''}>
                              {m.date}: {m.summary}
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {!all && s.characters.length > shown.length && (
        <button className="btn ghost" onClick={() => setAll(true)}>
          Mais {s.characters.length - shown.length} personagens
        </button>
      )}
    </div>
  );
}

/** How to rise without war: rank, the next tier, yearly prestige, nations and kin states within peaceful reach. */
const POWER_COLOR: Record<string, string> = { prestígio: 'var(--gilt)', 'força militar': '#a8322d', indústria: '#6f7c8a', população: '#5d7a45' };
// spec 0.8.0 amb-5: the road to the active ambition, one line per step with today's number and the screen that solves it
const ROAD_TAB: Record<AmbitionPathV['steps'][number]['screen'], StateTab> = { laws: 'government', groups: 'government', research: 'research', diplomacy: 'diplomacy', province: 'economy' };
export function AmbitionRoad({ go }: { go: (tab: StateTab) => void }) {
  const a = useView((e) => e.ambitionPath(), []);
  if (!a || !a.steps.length) return null;
  const done = a.steps.filter((x) => x.done).length;
  return (
    <>
      <p className="ov-eyebrow">
        Para chegar lá · {done}/{a.steps.length}{' '}
        <Info tip={`${a.title}. ${a.derived ? 'Caminho deduzido dos temas da ambição.' : 'Caminho escrito com a ambição.'} O gabinete e a IA seguem estes passos quando você não dá diretrizes.`} />
      </p>
      <ul className="road">
        {a.steps.map((x, i) => (
          <li key={i} className={x.done ? 'done' : ''}>
            <span className="road-mark" aria-hidden>
              {x.done ? '✓' : i + 1}
            </span>
            <span className="road-main">
              <span>{x.label}</span>
              <span className="small quiet num">{x.now}</span>
            </span>
            {x.against && !x.done && <Info tip={x.against} label="Quem se opõe" />}
            {!x.done && (
              <button className="btn small" onClick={() => go(ROAD_TAB[x.screen])} aria-label={`Resolver: ${x.label}`}>
                ›
              </button>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function Rise() {
  const g = useGame();
  const r = useView((e) => e.progression(), []);
  if (!r) return <div className="pad quiet">Carregando…</div>;
  const yearly = Object.values(r.prestigeYearly).reduce((a, v) => a + v, 0);
  const goalPower = r.power + r.tierGoal.gap;
  const ringPct = r.tierGoal.gap > 0 ? Math.max(0.04, Math.min(1, r.power / Math.max(1, goalPower))) : 1;
  const C = 2 * Math.PI * 23;
  const me = g.views.top.player;
  const go = (o?: { tab: string; target?: string }) => o && g.setPanel({ kind: 'state', id: me, tab: o.tab as StateTab, target: o.target });
  const powerTotal = Math.max(1, Object.values(r.powerParts).reduce((a, v) => a + v, 0));
  return (
    <div className="rise">
      <div className="rise-head">
        <svg className="ring" viewBox="0 0 56 56" role="img" aria-label={`${r.rank}º em poder`}>
          <circle className="bg" cx="28" cy="28" r="23" />
          <circle className="fg" cx="28" cy="28" r="23" strokeDasharray={`${C * ringPct} ${C}`} transform="rotate(-90 28 28)" />
          <text x="28" y="33" textAnchor="middle">
            {r.rank}º
          </text>
        </svg>
        <span>
          <b>
            <Icon name={r.tier} /> {TIER_PT_ONE[r.tier] ?? r.tier} · poder {r.power}
          </b>
          <span className="small">{r.tierGoal.text}</span>
          {r.tierGoal.gap > 0 && (
            <span className="small quiet">
              Faltam {r.tierGoal.gap} de poder{r.tierGoal.prestigeGap ? ` e ${r.tierGoal.prestigeGap} de prestígio` : ''}.
            </span>
          )}
        </span>
      </div>
      <PlaceLine />
      <AmbitionRoad go={(tab) => go({ tab })} />
      <p className="ov-eyebrow">A escada</p>
      <ul className="ladder">
        {r.ladder.map((x, i) => {
          const prev = r.ladder[i - 1];
          return (
            <Fragment key={x.rank}>
              {prev && x.rank - prev.rank > 1 && <li className="ladder-gap">⋯ {x.rank - prev.rank - 1} entre eles · {prev.power - x.power} de poder ⋯</li>}
              <li className={`${x.me ? 'me' : ''}${x.bar ? ' bar' : ''}`}>
                <span className="num">{x.rank}º</span>
                <StateFlag id={x.id} size={12} />
                <span className="ladder-name">
                  {x.name}
                  {x.bar && !x.me && <span className="small quiet"> · a marca</span>}
                </span>
                <span className="mil-bar">
                  <span style={{ width: `${Math.max(1, x.pct)}%` }} />
                </span>
                <span className="num">{x.power}</span>
              </li>
            </Fragment>
          );
        })}
      </ul>
      {Object.keys(r.powerParts).length > 0 && <p className="ov-eyebrow">De onde vem o seu poder</p>}
      <div className="flow" hidden={Object.keys(r.powerParts).length === 0} role="img" aria-label={Object.entries(r.powerParts).map(([k, v]) => `${k} ${v}`).join(', ')}>
        {Object.entries(r.powerParts).map(([k, v]) => (v > 0 ? <span key={k} style={{ width: `${(v / powerTotal) * 100}%`, background: POWER_COLOR[k] ?? 'var(--ink-3)' }} /> : null))}
      </div>
      <div className="flow-legend" hidden={Object.keys(r.powerParts).length === 0}>
        {Object.entries(r.powerParts).map(([k, v]) => (
          <span key={k}>
            <i style={{ background: POWER_COLOR[k] ?? 'var(--ink-3)' }} />
            {k} {v}
          </span>
        ))}
      </div>
      <Breakdown title={`Prestígio ${r.prestige} — por ano, sem guerra`} rows={r.prestigeYearly} total={yearly} />
      <p className="ov-eyebrow">Caminhos sem guerra</p>
      <ul className="rise-paths">
        {r.paths.map((p) => (
          <li key={p.key} className={p.ready ? 'ready' : ''}>
            <button
              className="rise-path"
              disabled={!p.open || (p.open.tab === 'rise' && !p.open.target)}
              onClick={() => {
                // the plebiscite path opens the integration audience when a kin state is ready (spec 0.5.0 con-7)
                if (p.key === 'kin' && p.open?.target) {
                  if (p.ready) return openIntegration(g, p.open.target);
                  return document.getElementById(`kin-${p.open.target}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
                go(p.open);
              }}
            >
              <span className="ov-ico">
                <Icon name={p.icon} />
              </span>
              <span className="rise-path-main">
                {p.ready && <span className="rise-tag">pronto agora</span>}
                <b>{p.title}</b>
                <span className="gl-line small">
                  <span className="g">ganha</span>
                  <span>{p.gain}</span>
                </span>
                {p.next && <span className="small quiet">{p.next}</span>}
              </span>
              {p.open && p.open.tab !== 'rise' && <span className="chev">›</span>}
            </button>
          </li>
        ))}
      </ul>
      {r.nations.length > 0 && (
        <>
          <p className="ov-eyebrow">
            <Icon name="nation" /> Nações ao alcance
          </p>
          <ul className="nations">
            {r.nations.map((n) => (
              <li key={n.id}>
                <div className="row between">
                  <b>{n.name}</b>
                  <button className="btn small" disabled={!n.ok} onClick={() => g.act({ type: 'nation.form', nation: n.id })}>
                    Proclamar
                  </button>
                </div>
                <Meter value={n.share} marker={60} tone="gilt" label={`Progresso para ${n.name}`} />
                <p className="small quiet">
                  {n.ok ? 'Pronto para proclamar.' : n.reason}
                  {n.partners.length ? ` Contam como seus pela união aduaneira: ${n.partners.join(', ')}.` : ''}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
      {r.kin.length > 0 && <KinUnion r={r} />}
    </div>
  );
}

/** Negotiated cession (docs/DECISIONS.md "Ascensão sem guerra"): buy a province at a price. */
function Cessions({ target }: { target: string }) {
  const g = useGame();
  const [mult, setMult] = useState(1);
  const [all, setAll] = useState(false);
  const list = useView((e) => e.cessionOptions(target), [target]);
  const treasury = g.views.top.treasury;
  if (!list?.length) return null;
  const shown = list.filter((c) => all || c.forMyAmbition || c.border).slice(0, all ? 60 : 8);
  return (
    <details className="cessions">
      <summary>
        <Icon name="buy_province" /> Comprar província
      </summary>
      <p className="small quiet">Cerca de seis anos da receita da província (o dobro se for do povo do vendedor). Ofertas acima do preço convencem mais; endividados e Estados com províncias de outro povo vendem mais fácil.</p>
      <label className="small">
        Oferta{' '}
        <select value={mult} onChange={(e) => setMult(Number(e.target.value))}>
          {[0.8, 1, 1.25, 1.5, 2].map((m) => (
            <option key={m} value={m}>
              {Math.round(m * 100)}% do preço
            </option>
          ))}
        </select>
      </label>
      <ul className="diplo-opts">
        {shown.map((c) => {
          const price = Math.round(c.price * mult);
          return (
            <CessionRow key={c.id} target={target} c={c} price={price} poor={price > treasury} />
          );
        })}
      </ul>
      {!all && list.length > shown.length && (
        <button className="link small" onClick={() => setAll(true)}>
          Ver todas as {list.length} províncias
        </button>
      )}
    </details>
  );
}

function CessionRow({ target, c, price, poor }: { target: string; c: { id: string; name: string; culture: string; heartland: boolean; border: boolean; forMyAmbition: boolean; theirAmbition: boolean; blocked?: string }; price: number; poor: boolean }) {
  const g = useGame();
  const acc = useView((e) => e.audienceScore(target, 'buy_province', { province: c.id, price }), [target, c.id, price]);
  return (
    <li>
      <span className="o-label">
        {c.name}
        <span className="small quiet">
          {' '}
          · {c.culture}
          {c.forMyAmbition ? ' · sua ambição' : ''}
          {c.theirAmbition ? ' · eles querem' : ''}
        </span>
      </span>
      {c.blocked ? <span className="small quiet">{c.blocked}</span> : acc && <STBar S={acc.S} T={acc.T} parts={acc.parts} label={`${price}`} />}
      <button className="btn tiny" disabled={!!c.blocked || poor} title={poor ? 'Tesouro insuficiente' : undefined} onClick={() => g.act({ type: 'diplo', action: 'buy_province', target, params: { province: c.id, price } })}>
        Oferecer {price}
      </button>
    </li>
  );
}

function Nations({ s }: { s: StateV }) {
  const g = useGame();
  if (!s.nations.length) return <Empty>Nenhuma nação pode ser formada por {s.name}.</Empty>;
  return (
    <ul className="nations">
      {s.nations.map((n) => (
        <li key={n.id}>
          <div className="row between">
            <b>{n.name}</b>
            <button className="btn small" disabled={!n.ok} onClick={() => g.act({ type: 'nation.form', nation: n.id })}>
              Proclamar
            </button>
          </div>
          <Meter value={(n.share ?? 0) * 100} marker={60} tone="gilt" label={`Progresso para ${n.name}`} />
          {!n.ok && n.reason && <p className="small quiet">{n.reason}</p>}
        </li>
      ))}
    </ul>
  );
}

const PCT = (x: number) => `${Math.round(x * 100)}%`;

/** Before declaring: both coalitions with who comes for sure, who might, and the expected balance. */
const RATIO = (r: number) => (r >= 1 ? `${n1(r)}×` : r > 0 ? `1 : ${n1(1 / r)}` : '—');

/** "Exigir o quê?": what the demand asks before it is made, the provinces to ask for (up to 3), and what each answer
 *  brings (docs/specs/0.4.2). The text shown is the one the target and the powers will read. */
function DemandPreview({ target, goal, me, outside, onChosen }: { target: string; goal: WarGoalKind; me: string; outside: boolean; onChosen?: (ids: string[]) => void }) {
  const g = useGame();
  const [picks, setPicks] = useState<string[] | null>(null);
  const [filter, setFilter] = useState('');
  useEffect(() => setPicks(null), [target, goal]);
  const p = useView((e) => e.playPreview(target, { kind: goal, provinces: goal === 'conquer' && picks ? picks : undefined }), [target, goal, picks?.join(',')]);
  // "Conquistar províncias" with nothing pre-picked (no cores, no ambition targets): start from the most valuable
  // province you can hold, so the goal and the demand agree; untick it to ask for money instead
  useEffect(() => {
    if (p && goal === 'conquer' && picks === null && p.candidates.length && !p.candidates.some((c) => c.selected)) setPicks([p.candidates[0].id]);
  }, [p, goal, picks]);
  const chosenKey = p ? p.candidates.filter((c) => c.selected).map((c) => c.id).join(',') : '';
  useEffect(() => onChosen?.(chosenKey ? chosenKey.split(',') : []), [chosenKey]);
  if (!p) return null;
  const chosen = p.candidates.filter((c) => c.selected).map((c) => c.id);
  const toggle = (id: string) => {
    const cur = picks ?? chosen;
    setPicks(cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < p.max ? [...cur, id] : cur);
  };
  // a region: all of it on (within the limit), or all of it off when it was all on
  const toggleRegion = (ids: string[]) => {
    const cur = picks ?? chosen;
    const all = ids.every((x) => cur.includes(x));
    if (all) setPicks(cur.filter((x) => !ids.includes(x)));
    else {
      const next = [...new Set([...cur, ...ids])];
      setPicks(next.length <= p.max ? next : [...ids]);
    }
  };
  const cr = p.crisis;
  const shownCands = filter ? p.candidates.filter((c) => c.selected || c.name.toLowerCase().includes(filter.toLowerCase())) : p.candidates.slice(0, cr ? 16 : 12);
  return (
    <div className="demand">
      {goal === 'conquer' && p.candidates.length > 0 && (
        <>
          <span className="small">
            Províncias a exigir <span className="quiet">({cr ? 'quanto mais, mais cara a exigência' : `até ${p.max}`}; você consegue segurar estas)</span>
          </span>
          {/* 0.17.2: a whole region at once, and the provinces on the map */}
          {p.regions.length > 0 && (
            <span className="demand-provs">
              <span className="small quiet">regiões:</span>
              {p.regions.map((r) => (
                <button key={r.id} className={`chip-btn${r.selected ? ' on' : ''}`} aria-pressed={r.selected} title={`${r.provinces.length} de ${r.held} províncias de ${p.targetName} em ${r.name} (as que você consegue segurar)`} onClick={() => toggleRegion(r.provinces)}>
                  {r.name} · {r.provinces.length}
                </button>
              ))}
            </span>
          )}
          <button className="btn small ghost demand-map" onClick={() => g.showOnMap(chosen.length ? chosen : p.candidates.map((c) => c.id), chosen)}>
            <Icon name="map" /> Ver no mapa{chosen.length ? ` (${chosen.length} escolhida${chosen.length > 1 ? 's' : ''})` : ''}
          </button>
          {cr && p.candidates.length > 16 && <input className="demand-search" type="search" placeholder="buscar província…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Buscar província" />}
          <span className="demand-provs">
            {shownCands.map((c) => (
              <button key={c.id} className={`chip-btn${c.selected ? ' on' : ''}`} aria-pressed={c.selected} onClick={() => toggle(c.id)}>
                {c.name}
                {c.core ? ' · núcleo' : c.wanted ? ' · da ambição' : ''}
              </button>
            ))}
          </span>
        </>
      )}
      <span className="small">
        <b>Exige:</b> {p.demand}.
      </span>
      {cr && (
        <div className="demand-weight">
          <VGauge value={cr.weight} label="Peso da exigência" shown={`${cr.weight}%`} tone={cr.weight > 50 ? 'bad' : 'ink'} marks={[{ at: 50, tone: 'bad' }]} />
          <span className="small">
            Infâmia +{String(cr.infamy).replace('.', ',')} · tensão {cr.tension} · ceder: <b>{cr.yields}</b>{' '}
            <Info tip={`Nossa parte da força: ${cr.odds}%. A opinião de ${p.targetName} sobe ${cr.opinion}, e quem tem interesse alto no continente tende a apoiá-lo mais quanto maior o peso.`} />
          </span>
        </div>
      )}
      {p.note && <span className="small quiet">{p.note}</span>}
      <GainLoss title="Se ceder" gains={p.yields} losses={[]} />
      <span className="small quiet">
        Se resistir: {p.resists} Atacar sem aviso custa mais infâmia.
        {outside && ' Fora dos nossos continentes de interesse: infâmia em dobro e nenhum apoio do Concerto.'}
      </span>
      <button className="btn small primary" onClick={() => void g.act({ type: 'play.start', target, goal: { kind: goal, by: me, target, ...(goal === 'conquer' && chosen.length ? { provinces: chosen } : {}) }, ...defyFlag() })}>
        <Icon name="play" /> Exigir de {p.targetName}: {p.demand}
      </button>
      {cr && goal === 'conquer' && (
        <>
          <button className="btn small ghost" disabled={!!cr.annex.block} onClick={() => void g.act({ type: 'play.start', target, goal: { kind: 'conquer', by: me, target, annex: true }, ...defyFlag() })}>
            Exigir a anexação de {p.targetName} inteiro
          </button>
          <span className="small quiet">
            {cr.annex.block ??
              `Infâmia ${signed(cr.annex.infamy)} · cultura próxima ${cr.annex.kin ? '✓' : '✗'} · ameaça de um terceiro ${cr.annex.threat ? `✓ (${cr.annex.threat})` : '✗'}${cr.annex.kin && cr.annex.threat ? '' : ' · sem as duas, termina em guerra'}`}
          </span>
        </>
      )}
    </div>
  );
}

/** spec 0.15.0 ali-2: which treaty partners to call with the declaration; each shows whether it would come */
function DeclareCalls({ target, value, onChange, defaults }: { target: string; value: string[] | null; onChange: (v: string[]) => void; defaults: { current: string[] } }) {
  const f = useView((e) => e.warForecast(target, false), [target]);
  const [open, setOpen] = useState<string | null>(null);
  const rows = (f?.attacker ?? []).filter((x) => x.call);
  defaults.current = rows.filter((x) => x.call!.will.joins).map((x) => x.id);
  if (!rows.length) return null;
  const on = value ?? defaults.current;
  const sel = rows.find((x) => x.id === open);
  return (
    <div className="call-allies">
      <Sec icon="diplomacy">Aliados · quem você chama</Sec>
      {rows.map((x) => (
        <label key={x.id} className="toggle call-row">
          <input type="checkbox" checked={on.includes(x.id)} onChange={(e) => onChange(e.target.checked ? [...on, x.id] : on.filter((y) => y !== x.id))} />
          <FlagStack ids={[x.id]} size={14} />
          <span className="call-name">
            {x.name}
            <button type="button" className="link small block" onClick={(e) => (e.preventDefault(), setOpen(x.id))}>
              {x.why} · {willHint(x.call!.will)} ›
            </button>
          </span>
          <WillChip will={x.call!.will} />
        </label>
      ))}
      <p className="small quiet">Guerra ofensiva: quem recusar não rompe o tratado, só esfria a relação. Você pode chamar depois, na aba Lados da guerra.</p>
      {sel && <WillModal id={sel.id} name={sel.name} will={sel.call!.will} onClose={() => setOpen(null)} />}
    </div>
  );
}

function WarForecastBox({ target }: { target: string }) {
  const [mob, setMob] = useState(false);
  const [showOut, setShowOut] = useState(false);
  const f = useView((e) => e.warForecast(target, mob), [target, mob]);
  if (!f) return null;
  const tone = f.label === 'vantagem clara' || f.label === 'vantagem' ? 'pos' : f.label === 'equilíbrio' ? '' : 'neg';
  const side = (title: string, xs: typeof f.attacker) => (
    <div className="fc-side">
      <h5>{title}</h5>
      <ul>
        {xs.filter((x) => showOut || x.chance > 0).map((x) => (
          <li key={x.id} className={x.chance === 0 ? 'out' : x.chance < 1 ? 'maybe' : ''}>
            <span className="fc-name">
              {x.name}
              <span className="small quiet"> · {x.why}</span>
            </span>
            <span className="fc-chance small">{x.chance >= 1 ? 'certo' : x.chance === 0 ? 'não vem' : PCT(x.chance)}</span>
            <Tip tip={<span className="bd">{n0(x.army)} mil homens · {x.ships} navios. Força de campo = tropas × qualidade × doutrina{x.player ? '' : ', já mobilizado'}.</span>}>
              <span className="fc-str">{n0(x.strength)}</span>
            </Tip>
          </li>
        ))}
      </ul>
    </div>
  );
  const total = f.mine.expected + f.theirs.expected || 1;
  return (
    <div className="forecast">
      <p className="fc-head">
        Estimativa: <b className={tone}>{f.label}</b>
        <span className="small quiet">
          {' '}
          · razão de forças {RATIO(f.ratio)} (pior caso {RATIO(f.ratioWorst)})
        </span>
      </p>
      <div className="fc-bar" aria-label={`Sua coalizão ${f.mine.expected} contra ${f.theirs.expected}`}>
        <span className="fc-mine" style={{ width: `${(f.mine.expected / total) * 100}%` }} />
        <span className="fc-theirs" />
      </div>
      <div className="fc-sides">
        {side(`Seu lado · ${n0(f.mine.expected)}`, f.attacker)}
        {side(`Lado inimigo · ${n0(f.theirs.expected)}`, f.defender)}
      </div>
      <p className="small">
        Fronteira: {f.fronts.land ? `${f.fronts.provinces} ${f.fronts.provinces === 1 ? 'província' : 'províncias'} do outro lado, terreno ×${n1(f.fronts.terrain)} para quem defende${f.fronts.fort ? `, fortalezas até nível ${f.fronts.fort}` : ''}` : f.fronts.navalOk ? 'só por desembarque' : 'nenhuma'}.{' '}
        {f.cb.has ? `Motivo de guerra: sim${f.cb.type ? ` (${f.cb.type})` : ''}.` : 'Sem motivo de guerra.'}
      </p>
      <ForecastCost cost={f.cost} has={f.cb.has} />
      {f.notes.map((n, i) => (
        <p key={i} className="small quiet">
          {n}
        </p>
      ))}
      <label className="toggle small">
        <input type="checkbox" checked={mob} onChange={(e) => setMob(e.target.checked)} />
        <span>Considerar meu exército mobilizado</span>
      </label>
      {[...f.attacker, ...f.defender].some((x) => x.chance === 0) && (
        <button className="link small" onClick={() => setShowOut((v) => !v)}>
          {showOut ? 'Esconder quem não viria' : 'Mostrar quem tem tratado mas não viria'}
        </button>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ spheres, interests, plays (docs/11 §§ 5 and 7)
function SphereBox({ s }: { s: StateV }) {
  const g = useGame();
  const sp = s.sphere;
  return (
    <div className="sphere-box">
      <h4>
        <Icon name="sphere" /> Esfera e influência
      </h4>
      {sp.of ? (
        <p className="small">
          Na esfera de <StateFlag id={sp.of.id} size={12} color={sp.of.color} /> {sp.of.name} (credibilidade {sp.of.credibility}).
        </p>
      ) : s.tier !== 'great_power' && !sp.autonomy ? (
        <p className="small quiet">Fora de qualquer esfera.</p>
      ) : null}
      {sp.autonomy && (
        <p className="small">
          Dependência: {sp.autonomy}, satisfação {sp.satisfaction}, tributo {sp.tribute}% da renda{sp.garrison ? `; guarnição do suserano: ${sp.garrison} mil` : ''}.
        </p>
      )}
      {s.tier === 'great_power' && (
        <p className="small">
          Credibilidade como protetor {sp.credibility}; esfera de {sp.load} províncias{sp.members.length ? `: ${sp.members.map((m) => m.name).join(', ')}` : ''}.
        </p>
      )}
      {sp.influence.length > 0 && (
        <ul className="plain small influence">
          {sp.influence.map((i) => (
            <li key={i.id}>
              <StateFlag id={i.id} size={12} color={i.color} /> {i.name} <Meter value={i.value} tone={i.value >= 60 ? 'gilt' : 'ink'} marker={60} label={`Influência de ${i.name}`} /> {i.value}
            </li>
          ))}
        </ul>
      )}
      {sp.playerInfluence !== undefined && (
        <p className="small">
          Nossa influência: {sp.playerInfluence}.{' '}
          {sp.playerBlock ? (
            <span className="quiet">{sp.playerBlock}</span>
          ) : (
            <button className="btn tiny" onClick={() => void g.act({ type: 'diplo', action: 'sphere', target: s.id })}>
              Propor esfera
            </button>
          )}
        </p>
      )}
      {sp.interests.length > 0 && <p className="small quiet">Regiões de interesse: {sp.interests.map((r) => r.name).join(', ')}.</p>}
    </div>
  );
}

function PlaysBox() {
  const g = useGame();
  const plays = useView((e) => e.plays(), []);
  const [all, setAll] = useState(false);
  if (!plays?.length) return null;
  const shown = plays.filter((p) => all || p.mine || p.open);
  if (!shown.length) return null;
  return (
    <div className="plays-box">
      <h4>
        <Icon name="play" /> Exigências diplomáticas
      </h4>
      <ul className="plain small plays">
        {shown.slice(0, all ? 30 : 6).map((p) => (
          <li key={p.id} className={p.mine ? 'mine' : ''}>
            <b>{p.byName}</b> exige de <b>{p.targetName}</b> {p.demand} — {p.open ? months(p.monthsLeft) : p.status}.
            {p.open && (p.att.length > 1 || p.def.length > 1) && (
              <span className="quiet">
                {' '}
                Lados: {p.att.join(', ')} × {p.def.join(', ')}.
              </span>
            )}
            {p.protector && <span className="quiet"> Protetor ({p.protector.name}): {p.protector.choice}.</span>}
            {p.ratio !== undefined && p.mine && !p.iAmTarget && !p.canWithdraw && <span className="quiet"> Forças {p.ratio}:1.</span>}
            {p.mine && <PlayFlow p={p} />}
            {p.canWithdraw && (
              <button className="btn tiny ghost" onClick={() => void g.act({ type: 'play.withdraw', playId: p.id })}>
                Recuar
              </button>
            )}
            {p.warId && (
              <button className="link small" onClick={() => g.setPanel({ kind: 'war', id: p.warId! })}>
                ver guerra
              </button>
            )}
          </li>
        ))}
      </ul>
      {plays.length > shown.length || plays.length > 6 ? (
        <button className="link small" onClick={() => setAll(!all)}>
          {all ? 'Só as nossas e as em curso' : 'Todas as do mundo'}
        </button>
      ) : null}
    </div>
  );
}

function InterestsBox() {
  const g = useGame();
  const o = useView((e) => e.interestOptions(), []);
  const [pick, setPick] = useState('');
  if (!o || o.quota === 0) return null;
  const declared = o.regions.filter((r) => r.declared || r.pending);
  const free = o.regions.filter((r) => !r.has && !r.pending);
  return (
    <div className="interests-box">
      <h4>
        <Icon name="interest" /> Regiões de interesse
      </h4>
      <p className="small">
        {o.regions.filter((r) => r.has).length} regiões, {o.used}/{o.quota} declaradas.{' '}
        {declared.map((r) => (
          <span key={r.id} className="tag">
            {r.name}
            {r.pending ? ' (em curso)' : ''}
            {r.declared && (
              <button className="link small" aria-label={`Retirar interesse em ${r.name}`} onClick={() => void g.act({ type: 'interest.withdraw', region: r.id })}>
                ×
              </button>
            )}
          </span>
        ))}
      </p>
      {o.used < o.quota && (
        <span className="row gap">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Região a declarar">
            <option value="">declarar interesse em…</option>
            {free.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
                {r.exterior ? ' (ultramar)' : ''}
              </option>
            ))}
          </select>
          <button className="btn tiny" disabled={!pick} title={`Custa ${o.cost} de prestígio e vale em ${o.months} meses`} onClick={() => void g.act({ type: 'interest.declare', region: pick }).then(() => setPick(''))}>
            Declarar
          </button>
        </span>
      )}
    </div>
  );
}

const AUTONOMY_LEVELS: { id: AutonomyLevel; label: string }[] = [
  { id: 'dominion', label: 'Domínio' },
  { id: 'protected', label: 'Principado protegido' },
  { id: 'protectorate', label: 'Protetorado' },
  { id: 'vassal', label: 'Vassalo' },
];

function DependenciesBox() {
  const g = useGame();
  const me = useView((e) => e.stateInfo(g.views.top.player), [g.views.top.player]);
  const deps = me?.sphere.dependencies ?? [];
  if (!deps.length) return null;
  return (
    <div className="deps-box">
      <h4>
        <Icon name="vassalage" /> Dependências
      </h4>
      <ul className="plain small">
        {deps.map((d) => (
          <li key={d.id}>
            <StateFlag id={d.id} size={12} color={d.color} /> {d.name}: satisfação <span className={d.satisfaction < 30 ? 'bad' : ''}>{d.satisfaction}</span>{d.garrison ? ` · guarnição ${d.garrison} mil` : ''}{' '}
            <select
              value={d.autonomyId}
              aria-label={`Autonomia de ${d.name}`}
              onChange={(e) => void g.act({ type: 'dependency.autonomy', subject: d.id, level: e.target.value as AutonomyLevel })}
            >
              {d.autonomyId === 'company' && <option value="company">Companhia</option>}
              {AUTONOMY_LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.label}
                </option>
              ))}
            </select>{' '}
            <button className="btn tiny ghost" onClick={() => void g.act({ type: 'diplo', action: 'grant_independence', target: d.id })}>
              Conceder independência
            </button>
            {d.satisfaction < 10 && <span className="small neg"> · abaixo de 10, se você recusar o pedido de independência, pega em armas</span>}
          </li>
        ))}
      </ul>
      <p className="small quiet">Reduzir a autonomia de uma dependência inquieta todas as outras.</p>
    </div>
  );
}

// ------------------------------------------------------------------ research (docs/11 § 8)
const DOCTRINE_NAME: Record<string, string> = { linear: 'linha', rifled: 'raiada', breech: 'retrocarga', modern: 'moderna' };

function ResearchTab() {
  const g = useGame();
  const r = useView((e) => e.research(), []);
  const [pick, setPick] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  // open on the column where research is happening now
  const nowCol = r ? Math.max(0, ...r.branches.flatMap((b) => b.tree.filter((t) => t.status === 'current').map((t) => t.col))) : 0;
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = Math.max(0, (nowCol - 1) * 148);
  }, [nowCol, !!r]);
  if (!r) return <div className="quiet">Carregando…</div>;
  const all = r.branches.flatMap((b) => b.tree.map((t) => ({ ...t, branch: b.id, branchName: b.name })));
  const sel = all.find((t) => t.id === pick) ?? all.find((t) => t.status === 'current');
  const choose = (branch: string, tech: string | null) => void g.act({ type: 'research.choose', branch: branch as never, tech });
  return (
    <div className="research">
      <div className="research-stats">
        <span className="chip">
          <Icon name="research" /> {n1(r.points)} pts/mês
        </span>
        <span className="chip">
          <Icon name="doctrine" /> doutrina {DOCTRINE_NAME[r.doctrine] ?? r.doctrine}
        </span>
        <span className="chip">
          <Icon name="ship" /> {r.steam ? 'frota a vapor' : 'frota a vela'}
        </span>
        <span className="chip">
          <Icon name="globe" /> alcance {n0(r.reachKm)} km
        </span>
      </div>
      <p className="ov-eyebrow">Pesquisando agora</p>
      <ul className="rs-now">
        {r.branches.map((b) => {
          const c = b.current;
          const pct = c ? Math.min(1, (c.progress ?? 0) / Math.max(1, c.cost)) : 0;
          const C = 2 * Math.PI * 17;
          return (
            <li key={b.id}>
              <div className="rs-cur">
                <svg className="ring sm" viewBox="0 0 44 44" role="img" aria-label={c ? `${Math.round(pct * 100)}% de ${c.name}` : 'parado'}>
                  <circle className="bg" cx="22" cy="22" r="17" />
                  <circle className="fg" cx="22" cy="22" r="17" strokeDasharray={`${C * pct} ${C}`} transform="rotate(-90 22 22)" />
                  <text x="22" y="26" textAnchor="middle">
                    {Math.round(pct * 100)}%
                  </text>
                </svg>
                <span className="rs-main">
                  <span className="small quiet">{b.name}</span>
                  <b>{c ? c.name : 'Nada em pesquisa'}</b>
                  {c && (
                    <span className="small quiet">
                      {c.progress}/{c.cost} pts · ~{c.months} {c.months === 1 ? 'mês' : 'meses'}
                    </span>
                  )}
                  {c && c.effects.length > 0 && (
                    <span className="tech-effects">
                      {c.effects.map((e) => (
                        <span key={e} className="chip">
                          {e}
                        </span>
                      ))}
                    </span>
                  )}
                  {b.opens.length > 0 && <span className="small quiet">abre: {b.opens.slice(0, 3).join(', ').toLowerCase()}</span>}
                </span>
              </div>
              {b.next && (
                <div className="rs-next">
                  <span className="small">
                    <span className="rise-tag">a seguir</span> <b>{b.next.name}</b> · {b.next.why} · {n0(b.next.cost)} pts
                    <NextHeadline id={b.next.id} />
                  </span>
                  <GainLoss gains={b.next.gains.slice(0, 3)} losses={b.next.delays ? [b.next.delays] : []} />
                  {b.next.automatic && !b.next.queued ? (
                    <span className="small quiet">Já é a próxima automática.</span>
                  ) : (
                    <button className={`btn small${b.next.queued ? ' primary' : ''}`} aria-pressed={b.next.queued} onClick={() => choose(b.id, b.next!.queued ? null : b.next!.id)}>
                      {b.next.queued ? 'Na fila ✓' : 'Pôr na fila'}
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="ov-eyebrow">A árvore</p>
      <p className="small quiet">Arraste para os lados para ver as eras. Toque numa tecnologia para ver o que ela dá.</p>
      <div className="tech-tree" ref={scroller}>
        <div className="tt-grid" style={{ gridTemplateColumns: `72px repeat(${r.cols.length}, 140px)` }}>
          <span className="tt-corner" />
          {r.cols.map((c) => (
            <span key={c} className="tt-col small">
              {c}
            </span>
          ))}
          {r.branches.map((b) => (
            <Fragment key={b.id}>
              <span className="tt-branch">
                {b.name}
                <small>
                  {b.known}/{b.total}
                </small>
              </span>
              {r.cols.map((_, ci) => (
                <span key={ci} className="tt-cell">
                  {b.tree
                    .filter((t) => t.col === ci)
                    .map((t) => (
                      <button key={t.id} className={`tt-node ${t.status}${sel?.id === t.id ? ' sel' : ''}`} onClick={() => setPick(t.id)} aria-pressed={sel?.id === t.id}>
                        <span className="tt-name">{t.name}</span>
                        {t.status === 'current' && t.progress !== undefined && <Meter value={t.progress} max={t.cost} tone="gilt" label={`Progresso de ${t.name}`} />}
                        {t.status === 'queued' && <span className="tt-tag">na fila</span>}
                      </button>
                    ))}
                </span>
              ))}
            </Fragment>
          ))}
        </div>
      </div>
      <div className="tt-legend small">
        <span>
          <i className="known" /> conhecida
        </span>
        <span>
          <i className="current" /> pesquisando
        </span>
        <span>
          <i className="queued" /> na fila
        </span>
        <span>
          <i className="available" /> disponível
        </span>
        <span>
          <i className="locked" /> bloqueada
        </span>
      </div>
      {sel && (
        <div className={`tech-card detail ${sel.status}`}>
          <span className="tech-title">
            <b>{sel.name}</b>
            <span className="small quiet">
              {sel.year} · {sel.branchName}
            </span>
            {sel.early && sel.status !== 'known' && <span className="tag war">adiantada</span>}
          </span>
          <span className="small quiet">{sel.text}</span>
          {(sel.effects.length > 0 || sel.requires.length > 0) && (
            <span className="tech-effects">
              {sel.effects.map((e) => (
                <span key={e} className="chip">
                  {e}
                </span>
              ))}
              {sel.requires.map((q) => (
                <span key={q.name} className={`chip${q.known ? '' : ' missing'}`}>
                  exige {q.name}
                  {q.known ? ' ✓' : ''}
                </span>
              ))}
            </span>
          )}
          {sel.status !== 'known' && <TechImpact id={sel.id} />}
          {sel.status === 'known' ? (
            <span className="small">Conhecida.</span>
          ) : sel.status === 'current' ? (
            <span className="small">
              Pesquisando: {sel.progress ?? 0}/{sel.cost} pts · cerca de {months(sel.months)}
            </span>
          ) : sel.status === 'locked' ? (
            <span className="small quiet">Faltam pré-requisitos.</span>
          ) : (
            <span className="tech-foot">
              <span className="small">
                {n0(sel.cost)} pts · ~{months(sel.months)}
              </span>
              <button className={`btn small${sel.status === 'queued' ? ' primary' : ''}`} onClick={() => choose(sel.branch, sel.status === 'queued' ? null : sel.id)} aria-pressed={sel.status === 'queued'}>
                {sel.status === 'queued' ? 'Na fila ✓' : 'Pesquisar a seguir'}
              </button>
            </span>
          )}
        </div>
      )}
      <Modernization r={r} />
    </div>
  );
}

type ImpactV = NonNullable<Awaited<ReturnType<import('../engineClient').Engine['techImpact']>>>;

/** spec 0.10.2 pes-1/pes-2: what the tech changes in your country (computed by the engine on a copy), and why now */
function TechImpact({ id }: { id: string }) {
  const g = useGame();
  const v = useView((e) => e.techImpact(id), [id, g.rev]) as ImpactV | null | undefined;
  if (!v) return <span className="small quiet">Calculando o efeito no seu país…</span>;
  return (
    <span className="tech-impact">
      <span className="ov-eyebrow">No seu país</span>
      {v.changes.length ? (
        <span className="tech-effects">
          {v.changes.map((c) => (
            <span key={c.label} className={`chip ${c.good ? 'pos' : 'neg'}`}>
              {c.label} {c.text}
            </span>
          ))}
        </span>
      ) : (
        <span className="small">Nada muda de imediato.</span>
      )}
      {v.level && (
        <span className="small quiet">
          Soma ao nível de {v.level.area}: {String(v.level.from).replace('.', ',')} → {String(v.level.to).replace('.', ',')}
          {v.level.nextGives ? `; no nível ${v.level.next}, ${v.level.nextGives} (faltam ${String(v.level.toNext).replace('.', ',')})` : ''}.
        </span>
      )}
      {v.opens.length > 0 && <span className="small quiet">Abre: {v.opens.slice(0, 3).join(', ').toLowerCase()}.</span>}
      {v.why.length > 0 && (
        <>
          <span className="ov-eyebrow">Por que importa agora</span>
          <ul className="tech-why small">
            {v.why.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </>
      )}
    </span>
  );
}

/** pes-3: the biggest gain of the recommended tech, in numbers */
function NextHeadline({ id }: { id: string }) {
  const g = useGame();
  const v = useView((e) => e.techImpact(id), [id, g.rev]) as ImpactV | null | undefined;
  if (!v?.headline) return null;
  return <span className="pos"> · {v.headline}</span>;
}

function TechEffects({ list }: { list: string[] }) {
  return (
    <span className="tech-effects">
      {list.map((e) => (
        <span key={e} className="chip">
          {e}
        </span>
      ))}
    </span>
  );
}

// ------------------------------------------------------------------ concert and congresses (docs/DECISIONS "Congressos")
function ConcertBox() {
  const g = useGame();
  const v = useView((e) => e.concert(), []);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!v) return null;
  const cur = v.areas.find((a) => a.id === areaId) ?? v.areas[0];
  const meets = cur.value >= v.minCohesion;
  const convoke = (i: (typeof cur.issues)[number]) => {
    setBusy(i.key);
    void g.act(i.warId ? { type: 'congress.request', warId: i.warId } : { type: 'congress.request', subject: i.subject! }).finally(() => setBusy(null));
  };
  return (
    <section className="concert-box">
      <h4>
        <Icon name="congress" /> Concerto das potências
      </h4>
      <div className="cohesion-tabs" role="tablist" aria-label="Coesão por área">
        {v.areas.map((a) => (
          <button key={a.id} role="tab" aria-selected={a.id === cur.id} className={`cohesion-tab${a.id === cur.id ? ' on' : ''}`} onClick={() => setAreaId(a.id)}>
            <span className="ct-head">
              <span className="ct-name">
                {a.name}
                {a.mine && <small> · sua</small>}
              </span>
              <span className="num">{a.value}</span>
            </span>
            <Meter value={a.value} max={100} marker={v.minCohesion} tone={a.value < v.minCohesion ? 'bad' : 'gilt'} label={`Coesão ${a.name}`} />
            {a.issues.length + a.open.length > 0 && <span className="ct-count small">{a.open.length ? `${a.open.length} congresso(s)` : `${a.issues.length} questão(ões)`}</span>}
          </button>
        ))}
      </div>
      <p className="small quiet">
        {meets
          ? `Coesão ${cur.value}: as potências ${cur.of} aceitam se reunir (mínimo ${v.minCohesion}).`
          : `Coesão ${cur.value}: abaixo de ${v.minCohesion}, as potências ${cur.of} não aceitam congressos de paz ou de revisão; só reafirmar o concerto.`}{' '}
        Cai com guerras, conquistas sem direito e garantias traídas; sobe com congressos bem-sucedidos e anos sem grandes potências em guerra.
      </p>
      <div className="coh-forecast">
        <span className="small">
          <b>
            Em dezembro: {cur.forecast.delta > 0 ? '+' : cur.forecast.delta < 0 ? '−' : '±'}
            {Math.abs(cur.forecast.delta)}
          </b>{' '}
          <span className="quiet">se nada mudar</span>
        </span>
        <span className="mov-parts small">
          {Object.entries(cur.forecast.parts).map(([k, x]) => (
            <span key={k}>
              {k} <b className={x < 0 ? 'neg' : 'pos'}>{x > 0 ? '+' : '−'}{Math.abs(x)}</b>
            </span>
          ))}
        </span>
      </div>
      <div className="coh-convene">
        <span className="small">
          <b>Reafirmar o concerto</b> <span className="quiet">· uma pergunta só, votada pelas potências {cur.of}</span>
        </span>
        <GainLoss gains={cur.convene.gains} losses={cur.convene.losses} />
        <span className="small quiet">{cur.convene.note}</span>
        {cur.convene.blocked ? (
          <span className="small quiet">{cur.convene.blocked}</span>
        ) : (
          <button
            className="btn small primary"
            disabled={busy === 'refound'}
            onClick={() => {
              setBusy('refound');
              void g.act({ type: 'concert.convene', area: cur.id }).finally(() => setBusy(null));
            }}
          >
            <Icon name="congress" /> Reunir o concerto
          </button>
        )}
      </div>
      {cur.open.length > 0 && (
        <ul className="issue-list">
          {cur.open.map((c) => (
            <li key={c.id} className="issue-card open">
              <span className="issue-title">
                <Icon name="congress" /> Congresso de {c.city}
              </span>
              <span className="small">{c.topic}</span>
              <button className="btn small" onClick={() => g.setPanel({ kind: 'congress', id: c.id })}>
                Acompanhar
              </button>
            </li>
          ))}
        </ul>
      )}
      <h5 className="issue-head">Questões em aberto</h5>
      {cur.issues.length === 0 ? (
        <p className="empty">Nenhuma guerra nem conquista recente {cur.in}.</p>
      ) : (
        <ul className="issue-list">
          {cur.issues.map((i) => (
            <li key={i.key} className={`issue-card${i.involvesMe ? ' mine' : ''}`}>
              <span className="issue-title">
                <Icon name={i.kind === 'war' ? 'war' : 'province'} /> {i.title}
                {i.involvesMe && <span className="tag">envolve você</span>}
              </span>
              <span className="small">{i.detail}</span>
              {!i.blocked && i.outlook && (
                <span className="small">
                  {i.outlook.veto ? (
                    <span className="neg">Previsão: vetada hoje</span>
                  ) : (
                    <>
                      Chance de aprovação hoje: <b className={i.outlook.chance >= 50 ? 'pos' : 'neg'}>{i.outlook.chance}%</b>
                    </>
                  )}
                  <span className="quiet"> · se fracassar: prestígio −{i.outlook.failCost}</span>
                </span>
              )}
              {i.blocked ? (
                <span className="small quiet">{i.blocked}</span>
              ) : (
                <button className="btn small" disabled={busy === i.key} onClick={() => convoke(i)}>
                  {i.kind === 'war' ? 'Convocar congresso de paz' : 'Convocar congresso de revisão'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {v.guarantees.length > 0 && (
        <>
          <h5 className="issue-head">Garantias dos congressos</h5>
          <ul className="plain small">
            {v.guarantees.map((x) => (
              <li key={x.id} className={x.mine ? 'mine' : ''}>
                <Icon name="guarantee" /> Garantia de {x.city} ({x.parties.join(', ')}): {x.broken ?? `mais ${x.yearsLeft} ano(s)`}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
