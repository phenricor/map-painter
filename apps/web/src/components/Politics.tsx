// Internal politics (docs/03 § 3.7, § 3.7.9), tabs as in the 0.17 prototype: Governo (what asks for a decision, the
// cabinet, program, demands and agenda, who governs, the regime), Partidos (the chamber), Grupos, Pautas (the bills in
// debate, spec 0.11.0) and Leis (by pillar) — and detail sheets for a group, a party or a law. Every option shows what it gains and loses; the numbers come from the engine, which runs the move
// on a copy of the state. Deals are struck in the internal audience (InternalAudience.tsx).
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GroupType, LawId } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { Accordion, ConfirmButton, Info, SubTabs, Tip } from './ui';
import { months, signed } from '../lib/format';
import { Icon } from './icons';
import { InternalAudience } from './InternalAudience';
import { GROUP_COLOR, GroupIcon, PartyBadge, partyInitials } from './PolIcons';
import { ConspiracyLine, FallChance, LegitimacyBox, OfficialCandidates, RegimeTab, RepressionBox } from './Politics050';
import { LawLevelsModal } from './LawLevels';
import { OpinionBox } from './OpinionBox';
import { BillsTab } from './Bills';
import { GovernmentLive, GroupBlock, GroupLiveSheet, LawOptionsModal, LawRow, PartyLiveSheet, PartyRow, type GroupFaces } from './PoliticsLive';

type PolV = NonNullable<StateV['politics']>;
type ParlV = NonNullable<PolV['parliament']>;
type DeskV = NonNullable<Awaited<ReturnType<ReturnType<typeof useGame>['engine']['politicsDesk']>>>;
type CardV = DeskV['cards'][number];
type OptionV = CardV['options'][number];
type Outcome = { gains: string[]; losses: string[] };
type Tab = 'bills' | 'gov' | 'groups' | 'laws' | 'chamber';
type Sheet = { kind: 'group'; id: string } | { kind: 'party'; id: string } | { kind: 'law'; law: LawId; dir?: 1 | -1 } | null;
type Talk = { with: { party?: string; group?: string }; initial?: { ask?: string; offers?: string[] } } | null;

/** spec 0.17.0 Parte J: the three pillars of the law groups (the engine says each law's pillar) */
const THEMES: { id: string; name: string }[] = [
  { id: 'power', name: 'Poder' },
  { id: 'economy', name: 'Economia' },
  { id: 'society', name: 'Sociedade' },
];

const HELP = {
  agenda: 'Até três leis que você quer alcançar. O painel mostra o caminho mais barato até cada uma; não custa nada pôr ou tirar.',
  bills: 'Leis passam por pauta: a câmara (ou a corte) debate por meses, os votos mudam com o humor, os movimentos e as campanhas, e no fim você sanciona ou veta. No máximo duas ao mesmo tempo. Não há capital político.',
  clout: 'Força: o peso do grupo no país, vindo da economia. As forças somam 100.',
  mood: 'Humor: o que o grupo acha das leis e do governo, de −100 a 100. Furiosos alimentam movimentos e conspirações.',
  sympathy: 'Simpatia: para que partido iriam os votos do grupo. Só conta a parte que o sufrágio deixa votar.',
};

function moodOf(v: number): { word: string; tone: string } {
  return v >= 25 ? { word: 'satisfeitos', tone: 'pos' } : v <= -25 ? { word: 'furiosos', tone: 'neg' } : v < 0 ? { word: 'insatisfeitos', tone: 'warn' } : { word: 'neutros', tone: '' };
}
function Mood({ v, n }: { v: number; n?: boolean }) {
  const m = moodOf(v);
  return (
    <span className={`pill ${m.tone}`}>
      {m.word}
      {n ? ` · ${signed(v)}` : ''}
    </span>
  );
}
/** the kit's Info, with the help text set as a breakdown */
function Help({ tip }: { tip: string }) {
  return <Info tip={<span className="bd">{tip}</span>} label="Ajuda" />;
}

function Hemicycle({ p, compact }: { p: ParlV; compact?: boolean }) {
  const total = 100;
  const rows = 5;
  const radii = Array.from({ length: rows }, (_, i) => 58 + i * 17);
  const circ = radii.reduce((a, r) => a + r, 0);
  const pts: { x: number; y: number; t: number }[] = [];
  let n = 0;
  radii.forEach((r, i) => {
    const k = i === rows - 1 ? total - n : Math.round((total * r) / circ);
    for (let j = 0; j < k; j++) {
      const t = Math.PI * (1 - (j + 0.5) / k);
      pts.push({ x: 160 + r * Math.cos(t), y: 150 - r * Math.sin(t), t });
    }
    n += k;
  });
  pts.sort((a, b) => b.t - a.t);
  const colors: string[] = [];
  for (const x of p.parties) for (let i = 0; i < x.seats; i++) colors.push(x.color);
  return (
    <svg className={`hemicycle${compact ? ' compact' : ''}`} viewBox="28 18 264 140" role="img" aria-label={`Câmara: ${p.parties.map((x) => `${x.name} ${x.seats}`).join(', ')}; maioria com 51`}>
      {pts.map((q, i) => (
        <circle key={i} cx={q.x.toFixed(1)} cy={q.y.toFixed(1)} r={4.6} fill={colors[i] ?? 'none'} className="seat" />
      ))}
      <text x="160" y="150" textAnchor="middle" className="hemi-n">
        {p.cabinetSeats}
      </text>
    </svg>
  );
}

function GainLoss({ o }: { o?: Outcome }) {
  if (!o || (!o.gains.length && !o.losses.length)) return null;
  return (
    <div className="gl-list">
      {o.gains.length > 0 && (
        <div className="gl">
          <span className="g">Ganha</span>
          <span>{o.gains.join(' · ')}</span>
        </div>
      )}
      {o.losses.length > 0 && (
        <div className="gl">
          <span className="l">Perde</span>
          <span>{o.losses.join(' · ')}</span>
        </div>
      )}
    </div>
  );
}

const PATH_PT: Record<string, string> = { best: 'mais barato', fast: 'rápido e caro', dead: 'não resolve', long: 'longo prazo' };

function OptionBlock({ o, onRun, tags }: { o: OptionV; onRun: (o: OptionV) => void; tags?: boolean }) {
  const can = !o.blocked && (o.action || o.audience || o.open);
  return (
    <div className={`opt${tags && o.path ? ` path-${o.path}` : ''}`}>
      {tags && o.path && <span className="path-tag">{PATH_PT[o.path]}</span>}
      {can ? (
        <button className={`btn small ${o.tone === 'primary' ? 'primary' : o.tone === 'danger' ? 'danger' : o.tone === 'ghost' ? 'ghost' : ''}`} onClick={() => onRun(o)}>
          {o.label}
          {o.badge && <small> {o.badge}</small>}
        </button>
      ) : (
        <span className="opt-label">
          {o.label}
          {o.badge && <small className="quiet"> {o.badge}</small>}
        </span>
      )}
      {o.blocked && <span className="small neg">{o.blocked}</span>}
      <GainLoss o={o.outcome} />
      {o.note && <span className="small quiet">{o.note}</span>}
    </div>
  );
}

function Stack({ parts, dim, tall }: { parts: { w: number; color: string; key: string }[]; dim?: boolean; tall?: boolean }) {
  return (
    <span className={`stack${dim ? ' dim' : ''}${tall ? ' tall' : ''}`} aria-hidden>
      {parts
        .filter((x) => x.w > 0)
        .map((x) => (
          <span key={x.key} style={{ width: `${x.w}%`, background: x.color }} />
        ))}
    </span>
  );
}

export function PoliticsPanel({ s, onMovements, openLaw }: { s: StateV; onMovements?: () => void; openLaw?: LawId }) {
  const g = useGame();
  const v = s.politics;
  // spec 0.11.0 ui-pau-1: the bills come first when there is one in debate
  const [tab, setTab] = useState<Tab>(s.politics?.bills?.list.length ? 'bills' : 'gov');
  const [sheet, setSheet] = useState<Sheet>(openLaw ? { kind: 'law', law: openLaw } : null);
  const [talk, setTalk] = useState<Talk>(null);
  const desk = useView((e) => (s.isPlayer ? e.politicsDesk() : Promise.resolve(null)), [s.isPlayer, s.id]) ?? undefined;
  if (!v) return null;
  const me = s.isPlayer;
  const run = (o: OptionV) => {
    if (o.audience) setTalk({ with: { party: o.audience.party, group: o.audience.group }, initial: { ask: o.audience.ask, offers: o.audience.offers } });
    else if (o.open?.group) setSheet({ kind: 'group', id: o.open.group });
    else if (o.open?.party) setSheet({ kind: 'party', id: o.open.party });
    else if (o.open?.law) setSheet({ kind: 'law', law: o.open.law });
    else if (o.action) void g.act(o.action);
  };
  const go = (t: Tab) => {
    setSheet(null);
    setTab(t);
  };
  const angry = v.groups.filter((x) => !x.banned && x.approval <= -25).length;
  const voted = v.bills?.list.filter((b) => b.result).length ?? 0;
  // 0.17.1: the prototype's tabs — Governo · Partidos · Grupos · Pautas N · Leis
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'gov', label: 'Governo', badge: (me ? desk?.cards.length ?? 0 : 0) + (v.live?.motion ? 1 : 0) + (v.live?.leaveThreat ? 1 : 0) || undefined },
    ...(v.parliament ? [{ id: 'chamber' as const, label: 'Partidos', badge: v.live?.parties.filter((x) => x.atRisk && x.seats > 0).length || undefined }] : []),
    { id: 'groups', label: 'Grupos', badge: angry + (v.live?.threats.length ?? 0) || undefined },
    ...(me && v.bills ? [{ id: 'bills' as const, label: v.bills.list.length ? `Pautas ${v.bills.list.length}` : 'Pautas', badge: voted || undefined }] : []),
    { id: 'laws', label: 'Leis' },
  ];
  const ctx: Ctx = { v, s, desk, me, run, setSheet, setTalk, go, movements: s.movements, onMovements };
  return (
    <section className="politics">
      <div className="pol-tabs" role="tablist" aria-label="Política interna">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={!sheet && tab === t.id} className={!sheet && tab === t.id ? 'on' : ''} onClick={() => go(t.id)}>
            {t.label}
            {t.badge ? <i className="pol-badge">{t.badge}</i> : null}
          </button>
        ))}
      </div>
      <div className="pol-body">
        {sheet?.kind === 'group' && <GroupSheet c={ctx} id={sheet.id} back={() => setSheet(null)} />}
        {sheet?.kind === 'party' && <PartySheet c={ctx} id={sheet.id} back={() => setSheet(null)} />}
        {sheet?.kind === 'law' && <LawSheet c={ctx} law={sheet.law} dir={sheet.dir} back={() => setSheet(null)} />}
        {!sheet && tab === 'bills' && me && <BillsTab v={v} onLaws={() => go('laws')} />}
        {!sheet && tab === 'gov' && <Summary c={ctx} />}
        {!sheet && tab === 'groups' && <Groups c={ctx} />}
        {!sheet && tab === 'laws' && <Laws c={ctx} />}
        {!sheet && tab === 'chamber' && v.parliament && <Chamber c={ctx} p={v.parliament} />}
      </div>
      {talk && createPortal(<InternalAudience with={talk.with} initial={talk.initial} onClose={() => setTalk(null)} />, document.querySelector('.game') ?? document.body)}
    </section>
  );
}

interface Ctx {
  v: PolV;
  s: StateV;
  desk?: DeskV;
  me: boolean;
  run: (o: OptionV) => void;
  setSheet: (s: Sheet) => void;
  setTalk: (t: Talk) => void;
  go: (t: Tab) => void;
  movements: StateV['movements'];
  onMovements?: () => void;
}

// ---------------------------------------------------------------------------------------------- Resumo

/** Movements live outside parliament: no vote, but pressure and revolt. Shown here with their number and heading,
 *  since this is where the player looks for "who are the Carlists" (docs/specs/0.4.2 § 4). */
function OutsidePolitics({ c }: { c: Ctx }) {
  if (!c.movements.length) return null;
  return (
    <div className="pol-box">
      <span className="eyebrow">Fora da política</span>
      <span className="small quiet">Movimentos não votam nem têm cadeira, mas pressionam e podem se revoltar.</span>
      {c.movements.map((m) => (
        <button key={m.id} className="mov-row" onClick={() => c.onMovements?.()}>
          <span className="mov-row-h">
            <b>{m.name}</b>
            <span className={`num ${m.strength >= m.revoltAt ? 'neg' : ''}`}>
              força {m.strength} {m.trend === 'up' ? '▲' : m.trend === 'down' ? '▼' : '▬'}
            </span>
          </span>
          <span className="mov-scale" aria-hidden>
            <span style={{ width: `${m.strength}%` }} />
            <i style={{ left: `${m.target}%` }} />
            <i className="revolt" style={{ left: `${m.revoltAt}%` }} />
          </span>
          <span className="small quiet">
            tende a {m.target} · revolta possível acima de {m.revoltAt}
            {c.onMovements ? ' ›' : ''}
          </span>
        </button>
      ))}
    </div>
  );
}

function Summary({ c }: { c: Ctx }) {
  const { v, me } = c;
  const d = c.desk;
  const p = v.parliament;
  const lead = p?.parties.find((x) => p.cabinetIds[0] === x.id);
  const ini = partyInitials(p?.parties ?? []);
  return (
    <>
      {/* spec 0.8.0 kit-3a: what asks for a decision comes first */}
      {me && d && d.cards.length > 0 && (
        <>
          <span className="eyebrow">Pedem decisão</span>
          {d.cards.map((card) => (
            <DecisionCard key={card.id} c={c} card={card} />
          ))}
        </>
      )}
      {/* 0.17.1 v-governo: the cabinet, program, the party's demands, the agenda and the trust */}
      {v.live && <GovernmentLive live={v.live} me={me} trust={me ? v.live.parties.filter((x) => x.seats > 0 && !x.banned).map((x) => ({ id: x.id, name: x.short ?? x.name, trust: x.trust })) : []} />}
      {me && d && (
        <div className="pol-box">
          <span className="eyebrow">
            Sua agenda <Help tip={HELP.agenda} />
          </span>
          {d.agenda.map((x) => (
            <button key={x.law} className="goal" onClick={() => c.setSheet({ kind: 'law', law: x.law })}>
              <span className="goal-h">
                <b>{x.name}</b>
                <span className="small quiet">
                  {x.done ? 'alcançada' : `${x.levelName} → ${x.targetName}`}
                </span>
              </span>
              <span className="track" aria-hidden>
                {(x.done ? [x.targetName] : x.path).map((step, i) => (
                  <span key={step + i} className={x.done ? 'done' : i === 0 ? 'next' : ''} />
                ))}
              </span>
              <span className="small">
                <span className={x.status.tone === 'ok' ? 'pos' : x.status.tone === 'no' ? 'neg' : 'quiet'}>{x.status.text}</span>
                {x.hint && <span className="quiet"> · {x.hint} ›</span>}
              </span>
            </button>
          ))}
          {d.agenda.length < 3 && (
            <button className="addgoal" onClick={() => c.go('laws')}>
              + {d.agenda.length ? 'escolher outra meta' : 'escolher uma meta'} <span className="quiet">(na aba Leis, abra a lei e marque ☆ meta)</span>
            </button>
          )}
        </div>
      )}
      <div className="pol-box">
        <span className="eyebrow">{v.governors.kind === 'cabinet' ? 'Quem governa' : 'Círculo do poder'}</span>
        {p ? (
          <>
            <span className="who">
              {lead && <PartyBadge name={lead.name} color={lead.color} initials={ini[lead.id]} />}
              <b>{p.cabinet || '—'}</b>
              <span className="small">
                {p.cabinetSeats} de 100 cadeiras · {p.majority ? 'maioria' : <FallChance fall={p.fall} />}
              </span>
            </span>
            <span className="legend-row">
              {p.parties
                .filter((x) => x.seats > 0)
                .map((x) => (
                  <span key={x.id}>
                    <b className="sw" style={{ background: x.color }} />
                    {x.name} {x.seats}
                    {x.inCabinet ? ' · governo' : ''}
                  </span>
                ))}
              <button className="link small" onClick={() => c.go('chamber')}>
                eleição em {p.nextElection} · partidos ›
              </button>
            </span>
          </>
        ) : (
          <span className="who-list">
            {v.groups
              .filter((x) => v.governors.names.includes(x.name))
              .map((x) => (
                <button key={x.id} className="who" onClick={() => c.setSheet({ kind: 'group', id: x.id })}>
                  <GroupIcon type={x.type as GroupType} />
                  <b>{x.name}</b>
                  <Mood v={x.approval} />
                </button>
              ))}
          </span>
        )}
        <span className="small">
          {v.government}
          {v.embodied ? ` · ${v.embodied}` : ''}. {me ? v.persona : ''}
        </span>
      </div>
      {me && v.bills && (
        <div className="means">
          <button className="mean" onClick={() => c.go('bills')}>
            <span className="small">
              Pautas em debate <Help tip={HELP.bills} />
            </span>
            <b className="num">
              {v.bills.list.length} de {v.bills.max}
            </b>
            <span className="small quiet">{v.bills.list.find((x) => x.result) ? 'uma votação pede decisão' : v.bills.list[0] ? v.bills.list[0].hook : 'abra pelas leis'}</span>
          </button>
        </div>
      )}
      {me && v.warBlocked && <p className="small neg">Guerra: {v.warBlocked}</p>}
      {me && <LegitimacyBox s={c.s} />}
      {me && <OpinionBox />}
      <OutsidePolitics c={c} />
      {me && (
        <Accordion summary={<b>Regime e constituição</b>} className="pol-regime">
          <RegimeTab v={v} s={c.s} />
        </Accordion>
      )}
    </>
  );
}

function DecisionCard({ c, card }: { c: Ctx; card: CardV }) {
  const group = card.who?.group ? c.v.groups.find((x) => x.id === card.who?.group) : undefined;
  const party = card.who?.party ? c.v.parliament?.parties.find((x) => x.id === card.who?.party) : undefined;
  return (
    <div className={`pol-alert ${card.kind === 'angry' ? 'angry' : card.kind === 'demand' || card.kind === 'promise' ? 'demand' : 'block'}`}>
      <p className="t who">
        {group && <GroupIcon type={group.type as GroupType} />}
        {party && <PartyBadge name={party.name} color={party.color} />}
        {card.title}
      </p>
      {card.text && <p className="small">{card.text}</p>}
      {card.options.map((o) => (
        <OptionBlock key={o.key} o={o} onRun={c.run} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- Grupos

/** v-grupos: the groups with grudge, threats or anger first; the calm ones behind "ver todos" */
function Groups({ c }: { c: Ctx }) {
  const { v } = c;
  const [all, setAll] = useState(false);
  // 0.17.2: by tension (threats, grudge, anger first) or by weight in the country
  const [order, setOrder] = useState<'tension' | 'weight'>('tension');
  const live = (id: string) => v.live?.groups.find((y) => y.id === id);
  const heat = (x: PolV['groups'][number]) => {
    const g = live(x.id);
    return (g?.threat ? 200 : 0) + (g?.grudge ?? 0) + Math.max(0, -x.approval) / 2 + (x.banned ? 50 : 0);
  };
  const sorted = v.groups.slice().sort((a, b) => (order === 'weight' ? b.clout - a.clout || heat(b) - heat(a) : heat(b) - heat(a) || b.clout - a.clout));
  const relevant = sorted.filter((x) => heat(x) >= 20);
  const shown = all || order === 'weight' ? sorted : sorted.slice(0, Math.max(4, relevant.length));
  return (
    <>
      <SubTabs
        tabs={[
          { id: 'tension', label: 'Tensão', tip: 'Ameaças, rancor e raiva primeiro' },
          { id: 'weight', label: 'Peso', tip: 'O peso de cada grupo no país (soma 100%)' },
        ]}
        value={order}
        onChange={setOrder}
      />
      <p className="small quiet">
        Aprovação é o humor de agora; rancor é a memória das traições. Os traços marcam os 3 degraus. <Help tip={`${HELP.mood} ${HELP.clout}`} />
      </p>
      <ul className="pol-groups">
        {shown.map((x) => (
          <li key={x.id}>
            <GroupBlock x={x} g={live(x.id)} onOpen={() => c.setSheet({ kind: 'group', id: x.id })} extra={<ConspiracyLine x={x} />} />
          </li>
        ))}
      </ul>
      {shown.length < sorted.length && (
        <button className="k-more" onClick={() => setAll(true)}>
          +{sorted.length - shown.length} {sorted.length - shown.length === 1 ? 'grupo' : 'grupos'} sem rancor relevante · ver todos
        </button>
      )}
    </>
  );
}

function GroupSheet({ c, id, back }: { c: Ctx; id: string; back: () => void }) {
  const g = useGame();
  const x = c.v.groups.find((y) => y.id === id);
  const sh = useView((e) => (c.me ? e.politicsGroup(id) : Promise.resolve(null)), [id, c.me]);
  if (!x) return null;
  const parties = c.v.parliament?.parties ?? [];
  const top = sh?.sympathy ? Object.entries(sh.sympathy.shares).sort((a, b) => b[1] - a[1]) : [];
  const live = c.v.live?.groups.find((y) => y.id === id);
  return (
    <>
      <SheetHead back={back} backLabel="Grupos">
        <GroupIcon type={x.type as GroupType} size="lg" />
        <span className="pl-sheet-t">
          <h3>{live?.title ?? x.name}</h3>
          <small className="quiet">
            peso {x.clout}%{live?.divided ? ' · dividido' : ''}
            {live?.base ? ` · base dos ${live.base.name} (${String(live.base.share).replace('.', ',')})` : ''}
            {live?.formerly ? ` · grupo: ${live.formerly}` : ''}
          </small>
        </span>
      </SheetHead>
      <div className="pol-box">
        <span className="who">
          {x.banned ? <span className="pill neg">banidos</span> : <Mood v={x.approval} n />}
          {x.votes !== undefined && <span className="small">{x.votes}% votam</span>}
        </span>
        <span className="small">
          {x.typeName}
          {x.inPower ? ' · no poder' : ''}
          {x.repressed ? ` · reprimidos${x.repressedUntil ? ` até ${x.repressedUntil}` : ''}` : ''}
          {x.declining ? ' · em declínio' : ''}
        </span>
        <ConspiracyLine x={x} />
        {top.length > 0 && parties.length > 0 && (
          <span className="split">
            <Stack parts={top.map(([pid, n]) => ({ key: pid, w: n, color: parties.find((p) => p.id === pid)?.color ?? '#888' }))} />
            <span>
              Simpatia:{' '}
              {top
                .filter(([, n]) => n >= 5)
                .map(([pid, n]) => `${parties.find((p) => p.id === pid)?.name ?? pid} ${n}`)
                .join(' · ')}
            </span>
          </span>
        )}
      </div>
      <GroupLiveSheet g={live} x={x} me={c.me} onNegotiate={c.me ? () => c.setTalk({ with: { group: id } }) : undefined} />
      {sh && (
        <>
          {sh.reasons.length > 0 && (
            <>
              <span className="eyebrow">Por que estão assim</span>
              <ol className="reasons">
                {sh.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </>
          )}
          {sh.fixes.length > 0 && (
            <>
              <span className="eyebrow">O que os acalmaria</span>
              <div>
                {sh.fixes.map((f) => (
                  <div key={f.label} className="fix">
                    {f.law ? (
                      <button className="link" onClick={() => c.setSheet({ kind: 'law', law: f.law as LawId, dir: f.dir as 1 | -1 })}>
                        {f.label}
                      </button>
                    ) : (
                      <span>{f.label}</span>
                    )}
                    <b>+{f.delta} humor</b>
                  </div>
                ))}
              </div>
              <span className="small quiet">Humor a prazo: o grupo caminha para esse valor mês a mês.</span>
            </>
          )}
          <span className="eyebrow">O que fazer</span>
          {sh.talk && (
            <div className="opt">
              <button className="btn small primary" onClick={() => c.setTalk({ with: { group: id } })}>
                <Icon name="audience" /> Conversar com o líder{sh.talk.wait ? <small> · acordo de novo em {months(sh.talk.wait)}</small> : null}
              </button>
            </div>
          )}
          {sh.unrepress && <RepressionBox id={id} sheet={sh} />}
          {sh.repress && (
            <div className="opt">
              <ConfirmButton label="Reprimir" confirm="Reprimir o grupo" onConfirm={() => void g.act({ type: 'politics.repress', group: id })} />
              <GainLoss o={sh.repress.outcome} />
            </div>
          )}
          <div className="opt">
            {sh.ban.unban ? (
              <button className="btn small" onClick={() => void g.act({ type: 'politics.ban', group: id, ban: false })}>
                Legalizar
              </button>
            ) : (
              <ConfirmButton className="btn small danger" label="Banir" confirm="Banir o grupo" onConfirm={() => void g.act({ type: 'politics.ban', group: id, ban: true })} />
            )}
            <GainLoss o={sh.ban.outcome} />
          </div>
        </>
      )}
    </>
  );
}

function SheetHead({ back, backLabel, children }: { back: () => void; backLabel: string; children: ReactNode }) {
  return (
    <div className="sheet-head">
      <span className="who">{children}</span>
      <button className="link small" onClick={back}>
        ‹ {backLabel}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------- Leis

/** v-leis: the pillars as sub-tabs, a compact row a law; the row opens the options modal (v-lei) */
function Laws({ c }: { c: Ctx }) {
  const g = useGame();
  const { v, me } = c;
  const d = c.desk;
  const [pillar, setPillar] = useState(THEMES[0].id);
  const [levels, setLevels] = useState<LawId | null>(null);
  // spec 0.17.0 leg-3: every option of the law, any of them can be asked for
  const [opts, setOpts] = useState<LawId | null>(null);
  const faces: GroupFaces = { live: v.live, all: v.groups };
  const level = (lid: LawId) => v.laws.find((x) => x.id === lid)?.level ?? 0;
  return (
    <>
      {levels && (
        <LawLevelsModal
          law={levels}
          onClose={() => setLevels(null)}
          onPropose={
            me
              ? (dir) => {
                  setLevels(null);
                  c.setSheet({ kind: 'law', law: levels, dir });
                }
              : undefined
          }
        />
      )}
      {opts && !levels && (
        <LawOptionsModal
          law={opts}
          me={me}
          groups={faces}
          target={d?.agendaSet[opts] as number | undefined}
          onClose={() => setOpts(null)}
          onLevels={() => setLevels(opts)}
          onPropose={
            me
              ? (to) => {
                  const lv = level(opts);
                  setOpts(null);
                  void g.act({ type: 'reform.propose', reform: opts, direction: to > lv ? 1 : -1, to });
                }
              : undefined
          }
          onTarget={me ? (t) => void g.act({ type: 'politics.agenda', law: opts, target: t }) : undefined}
          onSteps={
            me
              ? (dir) => {
                  setOpts(null);
                  c.setSheet({ kind: 'law', law: opts, dir });
                }
              : undefined
          }
        />
      )}
      <SubTabs tabs={THEMES.map((t) => ({ id: t.id, label: t.name, count: v.laws.filter((x) => x.pillar === t.id).length }))} value={pillar} onChange={setPillar} />
      <p className="small quiet">
        {me ? 'O selo compara a opção de hoje à agenda do governo. ' : ''}⛓ marca as leis que travam ações diplomáticas.
        {me && (
          <Help
            tip={`Cada passo de lei vira uma pauta, votada mês a mês; no máximo ${v.bills?.max ?? 2} em debate. ${
              v.mode === 'hard' ? 'Uma lei vetada pelo governo só vai a pauta negociando ou com outro governo.' : 'Uma lei vetada abre pauta mesmo assim e pode ser imposta no fim, a um preço.'
            }`}
          />
        )}
      </p>
      <div className="pl-lawlist">
        {v.laws
          .filter((x) => x.pillar === pillar)
          .map((l) => {
            const target = d?.agendaSet[l.id] as number | undefined;
            const cd = (d?.cooldowns as Record<string, number> | undefined)?.[l.id];
            return (
              <LawRow
                key={l.id}
                l={l}
                groups={faces}
                me={me}
                star={target !== undefined && target !== l.level ? `meta: ${l.levels[target - l.min]}` : cd ? `de novo em ${months(cd)}` : undefined}
                onOpen={() => setOpts(l.id)}
              />
            );
          })}
      </div>
    </>
  );
}

function LawSheet({ c, law, dir, back }: { c: Ctx; law: LawId; dir?: 1 | -1; back: () => void }) {
  const l = c.v.laws.find((x) => x.id === law);
  const goal = c.desk?.agenda.find((x) => x.law === law);
  const want: 1 | -1 = dir ?? (goal && !goal.done ? goal.dir : l?.up ? 1 : -1);
  const [d, setD] = useState<1 | -1>(want);
  const step = useView((e) => (c.me ? e.politicsLaw(law, d) : Promise.resolve(null)), [law, d, c.me]);
  const [levels, setLevels] = useState(false);
  if (!l) return null;
  const parties = c.v.parliament?.parties ?? [];
  const ini = partyInitials(parties);
  const lo = goal ? Math.min(goal.level, goal.target) : 0;
  return (
    <>
      <SheetHead back={back} backLabel="Voltar">
        <h3>{l.name}</h3>
        {c.me && (
          <button className="link small" onClick={() => setLevels(true)}>
            todos os níveis ›
          </button>
        )}
      </SheetHead>
      {levels && (
        <LawLevelsModal
          law={law}
          onClose={() => setLevels(false)}
          onPropose={(x) => {
            setLevels(false);
            setD(x);
          }}
        />
      )}
      <div className="pol-box">
        <span className="steps-row" role="img" aria-label={`${l.name}: ${l.levels[l.level - l.min]}${goal ? `; meta ${goal.targetName}` : ''}`}>
          {l.levels.map((name, k) => {
            const i = k + l.min;
            return (
              <span key={name} className={`${i === l.level ? 'on' : ''}${goal && i === goal.target ? ' tgt' : ''}${goal && i > lo && i <= Math.max(goal.level, goal.target) && i !== l.level ? ' path' : ''}`}>
                {name}
              </span>
            );
          })}
        </span>
        <span className="small">
          Hoje: <b>{l.levels[l.level - l.min]}</b>
          {goal && !goal.done ? (
            <>
              . Meta: <b>{goal.targetName}</b>, em {goal.steps} {goal.steps > 1 ? 'passos' : 'passo'}; uma lei por ano, então no mínimo {goal.steps} {goal.steps > 1 ? 'anos' : 'ano'}.
            </>
          ) : goal?.done ? (
            '. Meta alcançada.'
          ) : (
            '.'
          )}
        </span>
      </div>
      {c.me && l.up && l.down && (
        <div className="seg2" role="tablist" aria-label="Direção">
          {l.down && (
            <button role="tab" aria-selected={d === -1} className={d === -1 ? 'on' : ''} onClick={() => setD(-1)}>
              ← {l.down.to}
            </button>
          )}
          {l.up && (
            <button role="tab" aria-selected={d === 1} className={d === 1 ? 'on' : ''} onClick={() => setD(1)}>
              → {l.up.to}
            </button>
          )}
        </div>
      )}
      {step && (
        <>
          <span className="eyebrow">Quem ajuda e quem trava</span>
          <SideLine label="A favor" side={step.sides.favor} ini={ini} />
          <SideLine label="Contra" side={step.sides.against} ini={ini} />
          {step.cooldown > 0 && <p className="small quiet">Essa lei já foi proposta este ano; de novo em {step.cooldown} meses.</p>}
          <span className="eyebrow">Caminhos para: {step.to}</span>
          {step.options.map((o) => (
            <OptionBlock key={o.key} o={o} onRun={c.run} tags />
          ))}
        </>
      )}
    </>
  );
}

function SideLine({ label, side, ini }: { label: string; side: { groups: { id: string; type: string; short: string; strong: boolean }[]; parties: { id: string; name: string; color: string; strong: boolean; gov: boolean }[] }; ini: Record<string, string> }) {
  if (!side.groups.length && !side.parties.length) return null;
  return (
    <span className="comp">
      <span>{label}:</span>
      {side.groups.map((x) => (
        <span key={x.id}>
          <GroupIcon type={x.type as GroupType} size="sm" />
          {x.short}
          {x.strong ? <b className="quiet"> muito</b> : null}
        </span>
      ))}
      {side.parties.map((x) => (
        <span key={x.id}>
          <PartyBadge name={x.name} color={x.color} size="sm" initials={ini[x.id]} />
          {x.name}
          {x.gov ? ' (governo)' : ''}
        </span>
      ))}
    </span>
  );
}

// ---------------------------------------------------------------------------------------------- Câmara

function Chamber({ c, p }: { c: Ctx; p: ParlV }) {
  const g = useGame();
  const { v, me } = c;
  const aff = c.desk?.affiliation;
  const ini = partyInitials(p.parties);
  const others = p.options.filter((o) => !o.current);
  const act = (a: Parameters<typeof g.act>[0]) => void g.act(a);
  return (
    <>
      <div className="pol-box">
        <span className="eyebrow">
          Câmara <span className="quiet">· 100 cadeiras · maioria 51</span>
        </span>
        <Hemicycle p={p} />
        <span className="small">
          Gabinete: <b>{p.cabinet || '—'}</b>, {p.cabinetSeats} de 100 cadeiras {p.majority ? <span className="pos">(maioria)</span> : <>(<FallChance fall={p.fall} />)</>}. Próxima eleição em {p.nextElection} ({p.nextElectionIn} meses).
        </span>
        {me && p.pending && <span className="small neg">Nenhum partido tem maioria: escolha o governo no Governo.</span>}
      </div>
      <span className="eyebrow pl-seclabel">
        <span>Partidos</span>
        <span className="quiet">coesão · postura</span>
      </span>
      <div className="pl-parties">
        {p.parties.map((x) => (
          <PartyRow
            key={x.id}
            name={x.name}
            color={x.color}
            seats={x.seats}
            role={x.banned ? 'banido' : `${x.inCabinet ? 'governo' : 'oposição'}${me && x.preferred ? ' · seu partido' : ''}`}
            p={v.live?.parties.find((y) => y.id === x.id)}
            onOpen={() => c.setSheet({ kind: 'party', id: x.id })}
          />
        ))}
      </div>
      <p className="small quiet">Toque num partido para ver líder, alas, plataforma e afinidades.</p>
      {me && (
        <Accordion summary={<b>Ações sobre a câmara</b>}>
          {c.desk?.dissolve && (
            <div className="opt">
              <button className="btn small" data-primary disabled={!!p.dissolveWait || p.pending} onClick={() => act({ type: 'parliament.dissolve' })}>
                Convocar eleições{p.dissolveWait ? ` (em ${months(p.dissolveWait)})` : ''}
              </button>
              <GainLoss o={c.desk.dissolve} />
            </div>
          )}
          {p.constitutional && !p.pending && others.length > 0 && (
            <select
              className="small"
              value=""
              disabled={!!p.dismissWait}
              onChange={(e) => {
                const o = others.find((x) => x.name === e.target.value);
                if (o) act({ type: 'parliament.cabinet', parties: o.parties });
              }}
              aria-label="Trocar o gabinete"
            >
              <option value="">{p.dismissWait ? `Trocar gabinete (em ${months(p.dismissWait)})` : 'Trocar gabinete (legitimidade −4)…'}</option>
              {others.map((o) => (
                <option key={o.name} value={o.name}>
                  {o.name} ({o.seats}
                  {o.majority ? '' : ', minoria'})
                  {c.desk?.cabinetLegitimacy[o.parties.join('+')] !== undefined ? ` · legitimidade tende a ${c.desk.cabinetLegitimacy[o.parties.join('+')]}` : ''}
                </option>
              ))}
            </select>
          )}
          <OfficialCandidates back={c.desk?.back ?? []} backed={p.backed} cost={p.backCost !== undefined ? Math.round(p.backCost) : undefined} />
          <label className="check small">
            <input type="checkbox" checked={p.auto} onChange={(e) => g.act({ type: 'settings.set', settings: { autoPolitics: e.target.checked } }, { quiet: true })} /> Política automática: o gabinete se forma sozinho depois de eleições e quedas
          </label>
          <details className="forecast-votes">
            <summary className="small">Se a eleição fosse hoje</summary>
            <ul className="plain small">
              {p.parties
                .filter((x) => !x.banned)
                .map((x) => (
                  <li key={x.id}>
                    <b>{x.name}</b> ~{x.forecast}% dos votos{x.why?.length ? `: ${x.why.join('; ')}` : ''}
                  </li>
                ))}
            </ul>
            <p className="small quiet">Só votam os grupos que o sufrágio admite. Com voto distrital, os partidos grandes ganham mais cadeiras do que votos.</p>
          </details>
          <p className="small quiet p050-pref">
          {v.preferred ? (
            <>
              Preferido: <b>{v.preferred}</b>{' '}
            </>
          ) : (
            <>Sem partido preferido </>
          )}
          <Info tip="O partido preferido é a escolha padrão quando o gabinete cai (se puder governar com maioria), ganha confiança +1 por ano, e o Diretor considera a preferência." label="Partido preferido" />
        </p>
        </Accordion>
      )}
      {aff && aff.parties.length > 0 && (
        <Accordion summary={<b>Afiliação · % da simpatia de cada grupo</b>}>
          <div className="hscroll">
            <div className="matrix" style={{ ['--n' as string]: aff.parties.length }}>
              <span className="corner" />
              {aff.parties.map((x) => (
                <span key={x.id} className="hd" title={x.name}>
                  <PartyBadge name={x.name} color={x.color} initials={ini[x.id]} />
                </span>
              ))}
              {aff.groups.map((y) => (
                <Row key={y.id} y={y} parties={aff.parties} />
              ))}
            </div>
          </div>
          {aff.parties.length > 4 && <span className="small quiet">← arraste a tabela; a coluna dos grupos fica fixa</span>}
        </Accordion>
      )}
    </>
  );
}

function Row({ y, parties }: { y: { id: string; type: string; short: string; shares: Record<string, number> }; parties: { id: string; color: string }[] }) {
  return (
    <>
      <span className="lab">
        <GroupIcon type={y.type as GroupType} size="sm" />
        {y.short}
      </span>
      {parties.map((x) => {
        const n = y.shares[x.id] ?? 0;
        return (
          <span key={x.id} className="c" style={{ background: `color-mix(in srgb, ${x.color} ${Math.max(8, n)}%, transparent)` }}>
            {n}
          </span>
        );
      })}
    </>
  );
}

function PartySheet({ c, id, back }: { c: Ctx; id: string; back: () => void }) {
  const g = useGame();
  const p = c.v.parliament;
  const x = p?.parties.find((y) => y.id === id);
  const sh = useView((e) => (c.me ? e.politicsParty(id) : Promise.resolve(null)), [id, c.me]);
  if (!p || !x) return null;
  const ini = partyInitials(p.parties);
  const live = c.v.live?.parties.find((y) => y.id === id);
  return (
    <>
      <SheetHead back={back} backLabel="Partidos">
        <PartyBadge name={x.name} color={x.color} size="lg" initials={ini[x.id]} />
        <span className="pl-sheet-t">
          <h3>{x.name}</h3>
          <small className="quiet">
            {x.family} · {x.seats} cadeiras · {x.inCabinet ? (live?.govYears ? `no governo há ${live.govYears} ${live.govYears === 1 ? 'ano' : 'anos'}` : 'no governo') : 'na oposição'}
            {c.me ? ` · confiança ${x.trust}` : ''}
          </small>
        </span>
      </SheetHead>
      {c.me && !x.banned && (
        <span className="pl-acts">
          {sh?.talk && (
            <button className="btn small primary" onClick={() => c.setTalk({ with: { party: id } })}>
              Negociar{sh.talk.wait ? <small> · de novo em {months(sh.talk.wait)}</small> : null}
            </button>
          )}
          {x.preferred ? (
            <button className="btn small ghost" onClick={() => void g.act({ type: 'politics.prefer', party: null })}>
              Deixar de apoiar
            </button>
          ) : (
            <button className="btn small ghost" onClick={() => void g.act({ type: 'politics.prefer', party: id })}>
              Preferir
            </button>
          )}
          <Info tip="Negociar abre o acordo com o líder (com a IA ligada, também a conversa). O partido preferido é a escolha padrão quando o gabinete cai e ganha confiança; os outros perdem um pouco." />
        </span>
      )}
      <PartyLiveSheet p={live} />
      {sh && (
        <>
          {sh.voters.length > 0 && (
            <>
              <span className="eyebrow">Quem vota neles</span>
              <Stack tall parts={sh.voters.map((y) => ({ key: y.id, w: y.pct, color: GROUP_COLOR[y.type as GroupType] }))} />
              <span className="comp">
                {sh.voters.map((y) => (
                  <span key={y.id}>
                    <GroupIcon type={y.type as GroupType} size="sm" />
                    {y.short} {y.pct}%
                  </span>
                ))}
              </span>
            </>
          )}
          {sh.wants.length > 0 && (
            <>
              <span className="eyebrow">O que querem</span>
              <ul className="reasons">
                {sh.wants.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          )}
          {sh.hates.length > 0 && (
            <>
              <span className="eyebrow">O que vetariam ou votariam contra</span>
              <ul className="reasons">
                {sh.hates.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          )}
          <span className="eyebrow">Banir</span>
          <div className="opt">
            <button className={`btn small ${sh.ban.unban ? '' : 'danger'}`} onClick={() => void g.act({ type: 'politics.ban', party: id, ban: !sh.ban.unban })}>
              {sh.ban.unban ? 'Legalizar' : 'Banir'}
            </button>
            <GainLoss o={sh.ban.outcome} />
          </div>
        </>
      )}
    </>
  );
}
