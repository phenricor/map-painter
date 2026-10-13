// Internal politics (docs/03 § 3.7, § 3.7.9): the bills in debate (spec 0.11.0), then Resumo (the State's agenda, who governs, the means, what
// asks for a decision), Grupos, Leis (by theme) and Câmara (who votes for whom) — and detail sheets for a group, a
// party or a law. Every option shows what it gains and loses; the numbers come from the engine, which runs the move
// on a copy of the state. Deals are struck in the internal audience (InternalAudience.tsx).
import { useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { GroupType, LawId } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { Accordion, Info, Tip } from './ui';
import { Icon } from './icons';
import { InternalAudience } from './InternalAudience';
import { GROUP_COLOR, GroupIcon, PartyBadge, partyInitials } from './PolIcons';
import { ConspiracyLine, FallChance, LegitimacyBox, OfficialCandidates, RegimeTab, RepressionBox } from './Politics050';
import { LawLevelsModal } from './LawLevels';
import { OpinionBox } from './OpinionBox';
import { BillsTab } from './Bills';
import { FitSeal, GovernmentTab, GroupLiveLines, GroupLiveSheet, LawOptionsModal, PartyLiveLines, PartyLiveSheet } from './PoliticsLive';

type PolV = NonNullable<StateV['politics']>;
type ParlV = NonNullable<PolV['parliament']>;
type DeskV = NonNullable<Awaited<ReturnType<ReturnType<typeof useGame>['engine']['politicsDesk']>>>;
type CardV = DeskV['cards'][number];
type OptionV = CardV['options'][number];
type Outcome = { gains: string[]; losses: string[] };
type Tab = 'bills' | 'summary' | 'gov' | 'groups' | 'laws' | 'chamber' | 'regime';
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
      {n ? ` · ${v}` : ''}
    </span>
  );
}
function Help({ tip }: { tip: string }) {
  return (
    <Tip tip={<span className="bd">{tip}</span>}>
      <span className="help-q" aria-label={tip}>
        ?
      </span>
    </Tip>
  );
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
  const [tab, setTab] = useState<Tab>(s.politics?.bills?.list.length ? 'bills' : 'summary');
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
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    ...(me && v.bills?.list.length ? [{ id: 'bills' as const, label: 'Pautas', badge: voted || undefined }] : []),
    { id: 'summary', label: 'Resumo', badge: me ? desk?.cards.length || undefined : undefined },
    ...(me && v.bills && !v.bills.list.length ? [{ id: 'bills' as const, label: 'Pautas' }] : []),
    // spec 0.17.0 ui-3: the government's program and agenda (a foreign state's, to read)
    ...(v.live ? [{ id: 'gov' as const, label: 'Governo', badge: (v.live.motion ? 1 : 0) + (v.live.leaveThreat ? 1 : 0) || undefined }] : []),
    { id: 'groups', label: 'Grupos', badge: angry + (v.live?.threats.length ?? 0) || undefined },
    { id: 'laws', label: 'Leis' },
    ...(v.parliament ? [{ id: 'chamber' as const, label: 'Câmara' }] : []),
    ...(me ? [{ id: 'regime' as const, label: 'Regime' }] : []),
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
        {!sheet && tab === 'summary' && <Summary c={ctx} />}
        {!sheet && tab === 'gov' && v.live && <GovernmentTab live={v.live} me={me} />}
        {!sheet && tab === 'groups' && <Groups c={ctx} />}
        {!sheet && tab === 'laws' && <Laws c={ctx} />}
        {!sheet && tab === 'chamber' && v.parliament && <Chamber c={ctx} p={v.parliament} />}
        {!sheet && tab === 'regime' && me && <RegimeTab v={v} s={s} />}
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
      {me && <LegitimacyBox s={c.s} />}
      {me && <OpinionBox />}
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
              + {d.agenda.length ? 'escolher outra meta' : 'escolher uma meta'} <span className="quiet">(na aba Leis, toque na estrela)</span>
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
            <button className="hemi-link" onClick={() => c.go('chamber')} aria-label="Abrir a câmara">
              <Hemicycle p={p} compact />
            </button>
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
              <span className="quiet">eleição em {p.nextElection} ›</span>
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
      <OutsidePolitics c={c} />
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

function Groups({ c }: { c: Ctx }) {
  const { v } = c;
  const aff = c.desk?.affiliation;
  const parties = v.parliament?.parties ?? [];
  const max = Math.max(1, ...v.groups.map((x) => x.clout));
  return (
    <>
      <p className="legend-row small">
        <span>
          <b>Força</b>: peso no país <Help tip={HELP.clout} />
        </span>
        <span>
          <b>Humor</b> <Help tip={HELP.mood} />
        </span>
        {parties.length > 0 && (
          <span>
            <b>Simpatia</b> <Help tip={HELP.sympathy} />
          </span>
        )}
      </p>
      <ul className="pol-groups">
        {v.groups.map((x) => {
          const a = aff?.groups.find((y) => y.id === x.id);
          const top = a ? Object.entries(a.shares).sort((p1, p2) => p2[1] - p1[1]) : [];
          const named = top.filter(([, n]) => n >= 10).map(([pid, n]) => `${parties.find((p) => p.id === pid)?.name ?? pid} ${n}`);
          return (
            <li key={x.id}>
              <button className={`pol-group${x.banned ? ' banned' : ''}`} onClick={() => c.setSheet({ kind: 'group', id: x.id })}>
                <span className="pg-head">
                  <span className="pg-name">
                    <GroupIcon type={x.type as GroupType} />
                    <b>{x.name}</b>
                  </span>
                  {x.banned ? <span className="pill neg">banidos</span> : <Mood v={x.approval} />}
                </span>
                <span className="small quiet pg-line">
                  {x.wants.length ? `Querem: ${x.wants.join(', ')}` : 'Satisfeitos com as leis'}
                  {x.inPower ? ' · no poder' : ''}
                  {x.repressed ? ` · reprimidos${x.repressedUntil ? ` até ${x.repressedUntil}` : ''}` : ''}
                  {x.declining ? ' · em declínio' : ''}
                </span>
                <ConspiracyLine x={x} />
                <GroupLiveLines g={v.live?.groups.find((y) => y.id === x.id)} />
                <span className="pol-meters">
                  <span>força</span>
                  <span className="bar">
                    <span style={{ width: `${(x.clout / max) * 100}%` }} />
                  </span>
                  <span className="num">{x.clout}%</span>
                </span>
                {a && parties.length > 0 && (
                  <span className="split">
                    <Stack dim={a.votes < 20} parts={top.map(([pid, n]) => ({ key: pid, w: n, color: parties.find((p) => p.id === pid)?.color ?? '#888' }))} />
                    <span>
                      Simpatia: <b>{named.join(' · ') || '—'}</b> · {a.votes >= 95 ? 'todos votam' : a.votes <= 0 ? 'não votam' : `${a.votes}% votam`}
                    </span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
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
  return (
    <>
      <SheetHead back={back} backLabel="Grupos">
        <GroupIcon type={x.type as GroupType} size="lg" />
        <h3>{x.name}</h3>
      </SheetHead>
      <div className="pol-box">
        <span className="who">
          {x.banned ? <span className="pill neg">banidos</span> : <Mood v={x.approval} n />}
          <span className="small">
            força {x.clout}%{x.votes !== undefined ? ` · ${x.votes}% votam` : ''}
          </span>
        </span>
        <span className="small">
          {x.typeName}
          {x.leader ? ` · líder: ${x.leader}` : ''}
          {x.inPower ? ' · no poder' : ''}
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
      <GroupLiveSheet g={c.v.live?.groups.find((y) => y.id === id)} me={c.me} onNegotiate={c.me ? () => c.setTalk({ with: { group: id } }) : undefined} />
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
                <Icon name="audience" /> Conversar com o líder{sh.talk.wait ? <small> · acordo de novo em {sh.talk.wait} m</small> : null}
              </button>
            </div>
          )}
          {sh.unrepress && <RepressionBox id={id} sheet={sh} />}
          {sh.repress && (
            <div className="opt">
              <button className="btn small" onClick={() => void g.act({ type: 'politics.repress', group: id })}>
                Reprimir
              </button>
              <GainLoss o={sh.repress.outcome} />
            </div>
          )}
          <div className="opt">
            <button className={`btn small ${sh.ban.unban ? '' : 'danger'}`} onClick={() => void g.act({ type: 'politics.ban', group: id, ban: !sh.ban.unban })}>
              {sh.ban.unban ? 'Legalizar' : 'Banir'}
            </button>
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

function Laws({ c }: { c: Ctx }) {
  const g = useGame();
  const { v, me } = c;
  const d = c.desk;
  const [pick, setPick] = useState<LawId | null>(null);
  const [levels, setLevels] = useState<LawId | null>(null);
  // spec 0.17.0 leg-3: every option of the law, any of them can be asked for
  const [opts, setOpts] = useState<LawId | null>(null);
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
      {opts && (
        <LawOptionsModal
          law={opts}
          me={me}
          onClose={() => setOpts(null)}
          onPropose={
            me
              ? (to) => {
                  const lv = v.laws.find((x) => x.id === opts)?.level ?? 0;
                  setOpts(null);
                  void g.act({ type: 'reform.propose', reform: opts, direction: to > lv ? 1 : -1, to });
                }
              : undefined
          }
        />
      )}
      {me && (
        <p className="small quiet">
          Cada passo de lei vira uma pauta, votada mês a mês; no máximo {v.bills?.max ?? 2} em debate.{' '}
          {v.mode === 'hard' ? 'Uma lei vetada pelo governo só vai a pauta negociando ou com outro governo.' : 'Uma lei vetada abre pauta mesmo assim e pode ser imposta no fim, a um preço.'}
        </p>
      )}
      {THEMES.map((t) => (
        <div key={t.name}>
          <span className="eyebrow">{t.name}</span>
          {v.laws.filter((x) => x.pillar === t.id).map((x) => x.id).map((lid) => {
            const l = v.laws.find((x) => x.id === lid);
            if (!l) return null;
            const target = d?.agendaSet[lid] as number | undefined;
            const dir: 1 | -1 = target !== undefined && target !== l.level ? (target > l.level ? 1 : -1) : l.up ? 1 : -1;
            const a = dir > 0 ? l.up : l.down;
            const sides = d?.sides[`${lid}:${dir}`];
            const cd = (d?.cooldowns as Record<string, number> | undefined)?.[lid];
            return (
              <div key={lid} className="law">
                <div className="law-h">
                  <button className="link law-name" onClick={() => (me ? setLevels(lid) : c.setSheet({ kind: 'law', law: lid }))}>
                    <b>{l.name}</b>
                  </button>
                  {l.locks ? <span className="small warn" title="trava ações diplomáticas">⛓</span> : null}
                  {me && <FitSeal fit={l.fit} />}
                  <button className="chip-btn law-opts" onClick={() => setOpts(lid)}>
                    opções ›
                  </button>
                  {me && (
                    <button className={`star${target !== undefined ? '' : ' off'}`} onClick={() => setPick(pick === lid ? null : lid)} aria-expanded={pick === lid}>
                      {target !== undefined ? `★ meta: ${l.levels[target - l.min]}` : '☆ pôr na agenda'}
                    </button>
                  )}
                </div>
                <span className="small quiet">hoje: {l.levels[l.level - l.min]}</span>
                {me && pick === lid && (
                  <div className="picker">
                    <span className="small">Até onde levar?</span>
                    <span className="row gap wrap">
                      {l.levels.map((name, k) => {
                        const i = k + l.min;
                        return i === l.level ? null : (
                          <button
                            key={name}
                            className={`chip-btn${target === i ? ' on' : ''}`}
                            onClick={() => {
                              setPick(null);
                              void g.act({ type: 'politics.agenda', law: lid, target: i });
                            }}
                          >
                            {name}
                          </button>
                        );
                      })}
                      {target !== undefined && (
                        <button
                          className="chip-btn ghost"
                          onClick={() => {
                            setPick(null);
                            void g.act({ type: 'politics.agenda', law: lid, target: null });
                          }}
                        >
                          tirar da agenda
                        </button>
                      )}
                    </span>
                  </div>
                )}
                {me && a && (
                  <div className="next">
                    <button className={`btn small${a.veto || (a.vote && !a.vote.passes) ? '' : ' primary'}`} onClick={() => c.setSheet({ kind: 'law', law: lid, dir })}>
                      {dir > 0 ? '→' : '←'} {a.to}
                    </button>
                    {cd ? (
                      <span className="small quiet">de novo em {cd} meses</span>
                    ) : a.veto ? (
                      <span className="small neg">bloqueado por {a.veto}</span>
                    ) : a.vote ? (
                      <span className={`small ${a.vote.passes ? 'pos' : 'neg'}`}>
                        {a.vote.passes ? 'passa' : 'perde'} {a.vote.yes}–{a.vote.no}
                      </span>
                    ) : (
                      <span className="small pos">sem veto</span>
                    )}
                  </div>
                )}
                {sides && (sides.favor.length > 0 || sides.against.length > 0) && (
                  <span className="pol-sides">
                    {sides.favor.length ? `A favor: ${sides.favor.join(', ')}` : ''}
                    {sides.favor.length && sides.against.length ? ' · ' : ''}
                    {sides.against.length ? `contra: ${sides.against.join(', ')}` : ''}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      ))}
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
  const sf = c.desk?.suffrage ?? [];
  const act = (a: Parameters<typeof g.act>[0]) => void g.act(a);
  return (
    <>
      <Hemicycle p={p} />
      <p className="small">
        Gabinete: <b>{p.cabinet || '—'}</b>, {p.cabinetSeats} de 100 cadeiras {p.majority ? <span className="pos">(maioria)</span> : <>(<FallChance fall={p.fall} />)</>}. Próxima eleição em {p.nextElection} ({p.nextElectionIn} meses).
      </p>
      {me && p.pending && <p className="small neg">Nenhum partido tem maioria: escolha o governo no Resumo.</p>}
      {me && (
        <>
          <span className="eyebrow">Ações sobre a câmara</span>
          {c.desk?.dissolve && (
            <div className="opt">
              <button className="btn small" data-primary disabled={!!p.dissolveWait || p.pending} onClick={() => act({ type: 'parliament.dissolve' })}>
                Convocar eleições{p.dissolveWait ? ` (em ${p.dissolveWait} m)` : ''}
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
              <option value="">{p.dismissWait ? `Trocar gabinete (em ${p.dismissWait} m)` : 'Trocar gabinete (legitimidade −4)…'}</option>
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
        </>
      )}
      {me && (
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
      )}
      <div>
        {p.parties.map((x) => {
          const voters = aff?.voters[x.id] ?? [];
          const voiceless = aff?.voiceless[x.id] ?? [];
          const better = sf.filter((f) => !f.current && (f.seats[x.id] ?? 0) > x.seats);
          return (
            <Accordion
              key={x.id}
              className={`pcard${x.banned ? ' banned' : ''}`}
              summary={
                <span className="pcard-sum">
                  <PartyBadge name={x.name} color={x.color} initials={ini[x.id]} />
                  <b>{x.name}</b>
                  <span className="num">{x.seats}</span>
                  <span className="small quiet">{x.banned ? 'banido' : x.inCabinet ? 'governo' : 'oposição'}</span>
                  {v.live?.parties.find((y) => y.id === x.id)?.atRisk ? <b className="neg">!</b> : null}
                </span>
              }
            >
              <PartyLiveLines p={v.live?.parties.find((y) => y.id === x.id)} />
              <button className="pcard-h" onClick={() => c.setSheet({ kind: 'party', id: x.id })}>
                <PartyBadge name={x.name} color={x.color} size="lg" initials={ini[x.id]} />
                <span className="pcard-name">
                  <b>{x.name}</b>
                  <span className="small">
                    {x.family}
                    {x.leader ? ` · ${x.leader}` : ''}
                  </span>
                </span>
                <span className="small pcard-seats">
                  <b className="num">{x.seats}</b>
                  {x.swing ? <small className={x.swing > 0 ? 'pos' : 'neg'}> {x.swing > 0 ? '+' : ''}{x.swing}</small> : null}
                  <br />
                  {x.banned ? 'banido' : x.inCabinet ? 'governo' : 'oposição'}
                </span>
              </button>
              {voters.length > 0 && (
                <>
                  <span className="eyebrow">Quem vota neles</span>
                  <Stack tall parts={voters.map((y) => ({ key: y.id, w: y.pct, color: GROUP_COLOR[y.type as GroupType] }))} />
                  <span className="comp">
                    {voters.map((y) => (
                      <span key={y.id}>
                        <GroupIcon type={y.type as GroupType} size="sm" />
                        {y.short} {y.pct}%
                      </span>
                    ))}
                  </span>
                </>
              )}
              {voiceless.length > 0 && (
                <p className="hint">
                  Simpatizantes sem voto:{' '}
                  {voiceless.map((y) => (
                    <span key={y.id}>
                      <GroupIcon type={y.type as GroupType} size="sm" /> {y.short} (<b>{y.clout}% da força do país</b>){' '}
                    </span>
                  ))}
                  {better.length > 0 && `. Com mais sufrágio: ${better.map((f) => `${f.name} ~${f.seats[x.id]}`).join(', ')} cadeiras.`}
                </p>
              )}
              {me && !x.banned && (
                <div className="acts">
                  <button className="btn small" onClick={() => c.setTalk({ with: { party: x.id } })}>
                    <Icon name="audience" /> Conversar
                  </button>
                  {!x.preferred ? (
                    <button className="btn small ghost" onClick={() => act({ type: 'politics.prefer', party: x.id })}>
                      Preferir
                    </button>
                  ) : (
                    <span className="small quiet">seu preferido</span>
                  )}
                  {me && <span className="small quiet">confiança {x.trust}</span>}
                </div>
              )}
            </Accordion>
          );
        })}
      </div>
      {aff && aff.parties.length > 0 && (
        <>
          <span className="eyebrow">Afiliação · % da simpatia de cada grupo</span>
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
        </>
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
  return (
    <>
      <SheetHead back={back} backLabel="Câmara">
        <PartyBadge name={x.name} color={x.color} size="lg" initials={ini[x.id]} />
        <h3>{x.name}</h3>
      </SheetHead>
      <div className="pol-box">
        <span className="small">
          {x.fullName !== x.name ? `${x.fullName} · ` : ''}
          {x.family}
          {x.leader ? ` · líder: ${x.leader}` : ''}
        </span>
        <span className="small">
          {x.seats} cadeiras · {x.inCabinet ? 'no governo' : 'na oposição'}
          {c.me ? ` · confiança ${x.trust}` : ''}
        </span>
      </div>
      <PartyLiveSheet p={c.v.live?.parties.find((y) => y.id === id)} />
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
          <span className="eyebrow">O que fazer</span>
          {sh.talk && (
            <div className="opt">
              <button className="btn small primary" onClick={() => c.setTalk({ with: { party: id } })}>
                <Icon name="audience" /> Conversar com {x.leader ?? 'o líder'}{sh.talk.wait ? <small> · acordo de novo em {sh.talk.wait} m</small> : null}
              </button>
              <span className="small quiet">Na conversa: votos, retirar vetos, entrar no gabinete, acalmar a base.</span>
            </div>
          )}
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
