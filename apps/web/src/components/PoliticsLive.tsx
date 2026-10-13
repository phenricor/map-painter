// Spec 0.17.0 Parte F (ui-1 to ui-5, sub-6, age-3, ai-3), redone in 0.17.1 as in the approved prototype: the party row and
// sheet (cohesion, stance, leader, wings, platform, countries), the group block and sheet (face, threat, subgroups,
// approval and grudge, the ladder), the Governo (cabinet, program, the party's demands, trust), the law row (today's
// option, locks, seal, faces for and against) and the law's options modal. A foreign state's politics only to read.
import { useState, type ReactNode } from 'react';
import { MINISTRIES, type GroupType } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { Badge, ConfirmButton, Info, Modal, Tip } from './ui';
import { Portrait } from './Portrait';
import { StateFlag } from './Flag';
import { GroupIcon } from './PolIcons';

type PolV = NonNullable<StateV['politics']>;
export type LiveV = NonNullable<PolV['live']>;
export type LiveParty = LiveV['parties'][number];
export type LiveGroup = LiveV['groups'][number];
type GroupV = PolV['groups'][number];
type LawV = PolV['laws'][number];
type Fit = { label: string; score: number; parts: { text: string; value: number }[] };
type Who = { id: string; name: string; value?: number };
export type GroupFaces = { live?: LiveV; all: GroupV[] };

const SOURCE_PT: Record<string, string> = { ambition: 'ambição', ask: 'exigência', directive: 'diretriz', goal: 'meta sua', program: 'programa' };
const MINISTRY_PT: Record<string, string> = { war: 'Guerra', interior: 'Interior', navy: 'Marinha', finance: 'Finanças', foreign: 'Exterior' };
const sgn = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${String(Math.abs(n)).replace('.', ',')}`;
const months = (n: number) => `${n} ${n === 1 ? 'mês' : 'meses'}`;

/** age-3: "agenda ✓ +3", "agenda ✕ −4" or "agenda ·", with the items that weigh in the tip */
export function FitSeal({ fit }: { fit?: Fit }) {
  if (!fit) return null;
  const tone = fit.score >= 1 ? 'good' : fit.score <= -1 ? 'bad' : 'neutral';
  const tip = fit.parts.length ? fit.parts.map((p) => `${p.text}: ${sgn(p.value)}`).join(' · ') : 'Nada na agenda do governo pesa aqui.';
  return (
    <Badge tone={tone} tip={tip}>
      {fit.label}
    </Badge>
  );
}

/** ran-1: the grudge with the three ladder lines (40, 60, 80) */
export function GrudgeMeter({ v, lines }: { v: number; lines: number[] }) {
  return (
    <span className="pl-meter" role="meter" aria-label="Rancor" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <span className="pl-meter-l">rancor</span>
      <span className="pl-meter-bar">
        <span className={v >= 60 ? 'hot' : v >= 40 ? 'warm' : ''} style={{ width: `${Math.min(100, v)}%` }} />
        {lines.map((x) => (
          <i key={x} className={v >= x ? 'lit' : ''} style={{ left: `${x}%` }} />
        ))}
      </span>
      <span className="num">{v}</span>
    </span>
  );
}

/** 0.17.1: the mood of now (−100..100) beside the grudge, the memory */
export function ApprovalMeter({ v }: { v: number }) {
  return (
    <span className="pl-meter" role="meter" aria-label="Aprovação" aria-valuemin={-100} aria-valuemax={100} aria-valuenow={v}>
      <span className="pl-meter-l">aprovação</span>
      <span className="pl-meter-bar">
        <span className={v < 0 ? 'hot' : v >= 20 ? 'ok' : ''} style={{ width: `${Math.max(2, (v + 100) / 2)}%` }} />
        <i style={{ left: '50%' }} />
      </span>
      <span className="num">{sgn(v) || '0'}</span>
    </span>
  );
}

/** par-4: cohesion with the split line */
export function CohesionMeter({ p }: { p: LiveParty }) {
  return (
    <span className="pl-meter" role="meter" aria-label="Coesão" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p.cohesion}>
      <span className="pl-meter-l">coesão</span>
      <span className="pl-meter-bar">
        <span className={p.cohesion < p.splitLine ? 'hot' : p.atRisk ? 'warm' : 'ok'} style={{ width: `${p.cohesion}%` }} />
        <i style={{ left: `${p.splitLine}%` }} />
      </span>
      <span className="num">{p.cohesion}</span>
    </span>
  );
}

/** a trait on 0..100 (loyalty, temper, influence, trust) */
function Trait({ label, v, bad }: { label: string; v: number; bad?: boolean }) {
  return (
    <span className="pl-meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v}>
      <span className="pl-meter-l">{label}</span>
      <span className="pl-meter-bar">
        <span className={bad ? 'hot' : ''} style={{ width: `${Math.max(0, Math.min(100, v))}%` }} />
      </span>
      <span className="num">{v}</span>
    </span>
  );
}

/** sub-6: the subgroups as one stacked bar with the 50% mark; the hegemon and the challenger are named */
export function FactionBar({ g, all }: { g: LiveGroup; all?: boolean }) {
  if (g.factions.length < 2) return null;
  const named = all ? [] : g.factions.filter((f) => f.hegemon || g.challenger?.faction === f.name || f.share >= 30).slice(0, 2);
  const rest = g.factions.length - named.length;
  return (
    <span className="pl-fbar-wrap">
      <span className="pl-fbar" aria-hidden>
        {g.factions.map((f, i) => (
          <span key={f.id} className={`f${i % 4}${f.hegemon ? ' heg' : ''}`} style={{ width: `${f.share}%` }} />
        ))}
        <i />
      </span>
      {(!all || g.shifting) && (
        <span className="small quiet pl-fbar-names">
          {named.map((f) => `${f.hegemon ? '♛ ' : ''}${f.name} ${f.share}%`).join(' · ')}
          {!all && rest > 0 ? ` · +${rest}` : ''}
          {g.shifting ? <b className="warn"> · a hegemonia pode mudar ⚠</b> : null}
        </span>
      )}
    </span>
  );
}

/** the face of a group (sub-4) or a party leader */
function Face({ who, size = 36 }: { who?: { id: string; name: string; culture: string; role: string }; size?: number }) {
  if (!who) return null;
  return <Portrait person={{ id: who.id, name: who.name, culture: who.culture, sex: 'm', role: who.role as never }} size={size} />;
}

/** 0.17.1 kit: groups as small faces (their leader's portrait, or the group's icon), each with an optional value */
export function FaceChips({ items, groups }: { items: Who[]; groups: GroupFaces }) {
  return (
    <>
      {items.map((w) => {
        const face = groups.live?.groups.find((x) => x.id === w.id)?.face;
        const type = groups.all.find((x) => x.id === w.id)?.type as GroupType | undefined;
        return (
          <Tip key={w.id} tip={`${w.name}${w.value !== undefined ? `: humor ${sgn(w.value)}` : ''}`}>
            <span className="pl-fchip" aria-label={w.name}>
              {face ? <Face who={face} size={16} /> : type ? <GroupIcon type={type} size="sm" /> : <b>{w.name.slice(0, 1)}</b>}
              {w.value !== undefined && <b className={`num ${w.value > 0 ? 'pos' : 'neg'}`}>{sgn(w.value)}</b>}
            </span>
          </Tip>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- Grupos

/** v-grupos: the group's block — face, name and leader, the threat (or "calmo"), subgroups, approval and grudge */
export function GroupBlock({ x, g, onOpen, extra }: { x: GroupV; g?: LiveGroup; onOpen: () => void; extra?: ReactNode }) {
  const t = g?.threat;
  return (
    <button className={`pol-group pl-gblock${t ? ' hot' : ''}${x.banned ? ' banned' : ''}`} onClick={onOpen}>
      <span className="pl-gface">
        {g?.face ? <Face who={g.face} size={28} /> : <GroupIcon type={x.type as GroupType} />}
        <span className="pg-name">
          <b>{g?.title ?? x.name}</b>
          <small className="quiet">
            peso {x.clout}%{g?.divided ? ' · dividido' : ''} · {g?.face?.name ?? x.leader ?? x.typeName}
          </small>
        </span>
        {x.banned ? (
          <span className="pill neg">banidos</span>
        ) : t ? (
          <span className={`pl-fuse${t.phase === 'action' ? ' act' : ''}`}>{t.phase === 'action' ? t.name.toLowerCase() : `⏳ ${t.name.toLowerCase()} em ${months(t.monthsLeft)}`}</span>
        ) : (
          <span className="small quiet">calmo</span>
        )}
      </span>
      {g && <FactionBar g={g} />}
      <span className="pl-two">
        <ApprovalMeter v={x.approval} />
        {g && <GrudgeMeter v={g.grudge} lines={g.lines} />}
      </span>
      {extra}
    </button>
  );
}

/** 0.17.2 "Se ♛": what changes in the group if this subgroup takes the lead (mood with today's laws, agenda, ladder) */
function IfHeg({ d, me }: { d: { approval: number; fit: number; fuse: number }; me: boolean }) {
  const parts: { text: string; good: boolean }[] = [];
  if (d.approval) parts.push({ text: `aprovação do grupo ${sgn(d.approval)}`, good: d.approval > 0 });
  if (me && d.fit) parts.push({ text: `agenda ${sgn(d.fit)}`, good: d.fit > 0 });
  if (d.fuse) parts.push({ text: `escada 1 mês mais ${d.fuse > 0 ? 'lenta' : 'rápida'}`, good: d.fuse > 0 });
  return (
    <span className="pl-hegfx small">
      <Tip tip="Com este subgrupo no topo, o grupo pesa mais o que ele quer: muda o humor com as suas leis de hoje e o encaixe com a agenda do governo. O líder dele passa a conduzir a escada.">
        <span className="quiet">e o grupo:</span>
      </Tip>
      {parts.length ? (
        parts.map((p) => (
          <span key={p.text} className={p.good ? 'pos' : 'neg'}>
            {p.text}
          </span>
        ))
      ) : (
        <span className="quiet">quase igual a hoje</span>
      )}
    </span>
  );
}

/** v-grupo: the sheet's sections — leader card, subgroups, the Interior, the threat, the grudge's reasons, the ladder, the ways out */
export function GroupLiveSheet({ g, x, me, onNegotiate }: { g?: LiveGroup; x: GroupV; me: boolean; onNegotiate?: () => void }) {
  const game = useGame();
  const [coopt, setCoopt] = useState('');
  if (!g) return null;
  return (
    <>
      {g.face && (
        <div className="pol-box">
          <span className="eyebrow">
            Líder do grupo <span className="quiet">· o mais influente da classe</span>
          </span>
          <span className="pl-leader">
            <Face who={g.face} size={52} />
            <span className="pl-leader-txt">
              <b>{g.face.name}</b>
              <span className="small quiet">vem dos {g.face.faction}</span>
              <Trait label="influência" v={g.face.influence} />
              <Trait label="lealdade à Coroa" v={g.face.loyalty} bad={g.face.loyalty < 40} />
              <Trait label="temperamento" v={g.face.temper} />
            </span>
          </span>
          {g.fuse && <span className="small quiet">{g.fuse}</span>}
          {(x.wants.length > 0 || g.challenger) && (
            <ul className="pl-ol small">
              {x.wants.length > 0 && (
                <li>
                  <span className="pl-ic">◎</span>
                  <span>Quer: {x.wants.join(', ').toLowerCase()}</span>
                  <span />
                </li>
              )}
              {g.challenger && (
                <li>
                  <span className="pl-ic neg">!</span>
                  <span>
                    Desafiante: {g.challenger.name} ({g.challenger.faction}), influência {g.challenger.influence}
                  </span>
                  <span />
                </li>
              )}
            </ul>
          )}
          {me && (
            <span className="pl-acts">
              {/* the choice of ministry only picks; the appointment needs the second tap, with its cost in sight */}
              <select className="small" value={coopt} aria-label="Nomear o líder ministro" onChange={(e) => setCoopt(e.target.value)}>
                <option value="">Nomear ministro…</option>
                {MINISTRIES.map((m) => (
                  <option key={m} value={m}>
                    {MINISTRY_PT[m] ?? m}
                  </option>
                ))}
              </select>
              {coopt && (
                <span className="k-confirm">
                  <span className="small">aprovação +10; o subgrupo rival ganha 10 de rancor</span>
                  <button
                    className="btn small primary"
                    onClick={() => {
                      void game.act({ type: 'group.coopt', group: g.id, ministry: coopt as never });
                      setCoopt('');
                    }}
                  >
                    Nomear
                  </button>
                  <button className="btn small ghost" onClick={() => setCoopt('')}>
                    Cancelar
                  </button>
                </span>
              )}
            </span>
          )}
        </div>
      )}
      {g.factions.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">
            Subgrupos <span className="quiet">· ♛ hegemonia acima de 50%</span>
          </span>
          <FactionBar g={g} all />
          <ul className="pl-factions">
            {g.factions.map((f) => (
              <li key={f.id} className={f.hegemon ? 'heg' : ''}>
                <Face who={f.leader} size={26} />
                <span className="pl-f-txt">
                  <span>
                    {f.hegemon ? '♛ ' : ''}
                    <b>{f.name}</b>
                    {f.favored ? <span className="small pos"> · favorecidos</span> : null}
                  </span>
                  {f.wants.length > 0 && <span className="small quiet">querem {f.wants.join(', ').toLowerCase()}</span>}
                  {f.fx.length > 0 && (
                    <span className="pl-hegfx small">
                      <span className="quiet">{f.hegemon ? 'dá:' : 'se ♛:'}</span>
                      {f.fx.map((e) => (
                        <span key={e.key} className={e.good ? 'pos' : 'neg'}>
                          {e.text}
                        </span>
                      ))}
                    </span>
                  )}
                  {f.ifHeg && <IfHeg d={f.ifHeg} me={me} />}
                </span>
                <span className={`num pl-pct ${f.trend > 0 ? 'pos' : f.trend < 0 ? 'neg' : ''}`}>
                  {f.share}%{f.trend ? ` ${f.trend > 0 ? '↑' : '↓'}` : ''}
                  {f.trend ? <small className="quiet">{sgn(f.trend)}/ano</small> : null}
                </span>
              </li>
            ))}
          </ul>
          <span className="small quiet">Quem perder a hegemonia ganha +15 de rancor. As fatias mudam uma vez por ano, até 10 pontos.</span>
          <span className="pl-row small">
            <span className="pl-ic">⚖</span>
            <span>
              <b>Interior: {g.favor ? `favorece ${g.favor.toLowerCase()}` : 'equilíbrio'}</b>
              <br />
              <span className="quiet">a política para os subgrupos se decide em Administração › Gabinete</span>
            </span>
          </span>
        </div>
      )}
      {g.threat && (
        <div className="pl-risk">
          <span className="pl-risk-l">{g.threat.phase === 'action' ? `${g.threat.name} · em curso` : `⏳ Ameaça · ${months(g.threat.monthsLeft)}`}</span>
          {g.threat.phase === 'action' ? `Em ação: ${g.threat.threat}.` : `Se nada mudar: ${g.threat.name.toLowerCase()}, ${g.threat.threat}.`}
        </div>
      )}
      <div className="pol-box">
        <span className="eyebrow">
          Por que estão com rancor <span className="num">{g.grudge}</span>{' '}
          <Info tip="Sobe com leis contra o grupo, promessas quebradas, repressão e expurgos. Só cai com concessões, ou devagar se o grupo estiver satisfeito." />
        </span>
        <GrudgeMeter v={g.grudge} lines={g.lines} />
        {g.grievances.length > 0 ? (
          <ul className="pl-hist small">
            {g.grievances.map((r) => (
              <li key={`${r.date}${r.text}`}>
                <time>{r.date}</time>
                <span>
                  {r.text}: <b className="neg">+{r.value}</b>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="small quiet">Nenhuma mágoa registrada.</span>
        )}
      </div>
      {g.ladder.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">A escada</span>
          <ul className="pl-ladder">
            {g.ladder.map((r) => (
              <li key={r.at} className={r.state}>
                <span className="num pl-rung">
                  {r.at}
                  {r.state === 'done' ? <small>✓</small> : r.state === 'next' && g.threat ? <small>{g.threat.monthsLeft} m</small> : null}
                </span>
                <span>
                  <b>{r.name}</b>
                  <br />
                  <span className="small quiet">{r.threat}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {me && g.threat && (g.defuse.length > 0 || onNegotiate) && (
        <>
          <span className="eyebrow">Desarmar · efeito previsto</span>
          <div className="pl-defuse">
            {g.defuse.map((o) => (
              <button key={o.id} className="btn small" disabled={!!o.blocked} onClick={() => void game.act({ type: 'grudge.defuse', group: g.id, how: o.id })}>
                <b>{o.label}</b>
                <span className="small quiet">{o.blocked ?? o.fx}</span>
              </button>
            ))}
            {onNegotiate && (
              <button className="btn small" onClick={onNegotiate}>
                <b>Negociar</b>
                <span className="small quiet">acordo com o líder; quebrar vira rancor</span>
              </button>
            )}
          </div>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- Partidos

/** v-partidos: the party's row — swatch, name, role, cohesion with the split line, war stance and countries, seats */
export function PartyRow({ name, color, seats, role, p, onOpen }: { name: string; color: string; seats: number; role: string; p?: LiveParty; onOpen: () => void }) {
  return (
    <button className="pl-party" onClick={onOpen}>
      <span className="pl-sw" style={{ background: color }} />
      <span className="pl-party-in">
        <span className="pl-party-h">
          <b>{name}</b>
          {p?.atRisk && (
            <b className="pl-alert" aria-label="Cisão no ar">
              ! <span className="small">cisão</span>
            </b>
          )}
          <span className="pill">{role}</span>
        </span>
        {p && <CohesionMeter p={p} />}
        {p && (
          <span className="pl-stance small">
            <span className={p.war >= 1 ? 'neg' : p.war <= -1 ? 'pos' : 'quiet'}>
              {p.war >= 1 ? '⚔ ' : p.war <= -1 ? '☮ ' : '· '}
              {p.warWord}
            </span>
            {p.affinities.slice(0, 2).map((a) => (
              <span key={a.id}>
                {a.love ? '♥' : '✕'} <StateFlag id={a.id} size={11} /> {a.name}
              </span>
            ))}
            {p.out ? <span className="quiet">fora do gabinete até {p.out}</span> : null}
          </span>
        )}
      </span>
      <span className="pl-seats num">
        {seats}
        <small>cadeiras</small>
      </span>
    </button>
  );
}

/** v-partido: inside the party — the split warning, leader, wings, platform, war and countries, what changed */
export function PartyLiveSheet({ p }: { p?: LiveParty }) {
  if (!p) return null;
  const total = p.wings.moderate + p.wings.hard || 1;
  return (
    <>
      {p.atRisk && (
        <div className="pl-risk">
          <span className="pl-risk-l">⚠ Cisão no ar</span>A coesão está em {p.cohesion}. Abaixo de {p.splitLine}, a ala dura pode sair e levar {p.wings.hard} cadeiras.
        </div>
      )}
      {p.leader && (
        <div className="pol-box">
          <span className="eyebrow">Líder</span>
          <span className="pl-leader">
            <Face who={p.leader} size={52} />
            <span className="pl-leader-txt">
              <b>{p.leader.name}</b>
              <Trait label="lealdade à Coroa" v={p.leader.loyalty} bad={p.leader.loyalty < 40} />
              <Trait label="temperamento" v={p.leader.temper} />
            </span>
          </span>
          <span className="small quiet">{p.leader.desc}</span>
        </div>
      )}
      <div className="pol-box">
        <span className="eyebrow">
          Alas <span className="quiet">· a dura quer um nível a mais em cada lei · disciplina {p.discipline}</span>
        </span>
        <span className="pl-wings" aria-label={`moderada ${p.wings.moderate}, dura ${p.wings.hard}`}>
          {p.wings.moderate > 0 && <span style={{ width: `${(p.wings.moderate / total) * 100}%` }}>moderada · {p.wings.moderate}</span>}
          {p.wings.hard > 0 && (
            <span className="hard" style={{ width: `${(p.wings.hard / total) * 100}%` }}>
              dura · {p.wings.hard}
            </span>
          )}
        </span>
        <CohesionMeter p={p} />
        {p.credibility !== undefined && <span className="small quiet">Sua palavra com eles vale ×{String(p.credibility).replace('.', ',')}.</span>}
      </div>
      {p.platform.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">
            Plataforma <span className="quiet">· ■ hoje · ▢ querem</span>
          </span>
          <ul className="pl-plat">
            {p.platform.map((x) => (
              <li key={x.law}>
                <Tip tip={x.ok ? `${x.name}: ${x.now}, como querem.` : `${x.name}: hoje ${x.now}; querem ${x.wants}.`}>
                  <span>{x.name}</span>
                </Tip>
                <span className="pl-lv" aria-label={`hoje ${x.now}, querem ${x.wants}`}>
                  {Array.from({ length: x.count }, (_, i) => (
                    <i key={i} className={`${i === x.nowAt ? 'now' : ''}${i === x.wantAt ? ' want' : ''}`} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <span className="small quiet">As 5 leis em que o partido mais pesa contra o que está em vigor.</span>
        </div>
      )}
      <div className="pol-box">
        <span className="eyebrow">Guerra e países</span>
        <ul className="pl-ol small">
          <li>
            <span className={`pl-ic ${p.war >= 1 ? 'neg' : ''}`}>{p.war >= 1 ? '⚔' : p.war <= -1 ? '☮' : '·'}</span>
            <span>
              {p.warWord[0].toUpperCase() + p.warWord.slice(1)} <span className="quiet">({sgn(p.war) || '0'})</span>
            </span>
            <span />
          </li>
          {p.affinities.map((a) => (
            <li key={a.id}>
              <StateFlag id={a.id} size={12} />
              <span>{a.name}</span>
              <b className={`num ${a.value > 0 ? 'pos' : 'neg'}`}>{sgn(a.value)}</b>
            </li>
          ))}
        </ul>
        <span className="small quiet">Com afinidade ≤ −15, o partido bloqueia alianças com o país; com ≥ +15, bloqueia guerra contra ele.</span>
      </div>
      {p.history.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">O que mudou</span>
          <ul className="pl-hist small">
            {p.history.map((h) => (
              <li key={`${h.date}${h.text}`}>
                <time>{h.date}</time>
                <span>{h.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- Governo

/** v-governo: the motion, the threat to leave, the cabinet, the program, the party's demands, the agenda, the trust */
export function GovernmentLive({ live, me, trust }: { live: LiveV; me: boolean; trust: { id: string; name: string; trust: number }[] }) {
  const game = useGame();
  const prog = live.program;
  const steps = prog ? prog.gaps.reduce((t, x) => t + x.steps, 0) : 0;
  return (
    <>
      {live.motion && (
        <div className="pl-risk">
          <span className="pl-risk-l">Moção de desconfiança</span>
          {live.motion.yes} a favor × {live.motion.no} contra: <b className={live.motion.passes ? 'neg' : 'pos'}>{live.motion.passes ? 'o gabinete cai' : 'o gabinete fica'}</b>.
          <span className="small quiet"> {live.motion.rows.map((r) => `${r.name}${r.wing ? ' (ala dura)' : ''} ${r.seats} ${r.vote === 'yes' ? 'a favor' : 'contra'}`).join(' · ')}</span>
        </div>
      )}
      {live.leaveThreat && (
        <div className="pl-risk">
          <span className="pl-risk-l">⚠ Ameaça de sair do gabinete</span>
          {live.leaveThreat.party} saem em {months(live.leaveThreat.monthsLeft)} se nada mudar.
        </div>
      )}
      {live.cabinet && (
        <div className="pol-box">
          <span className="eyebrow">
            Gabinete {live.cabinet.name} <span className="quiet">· {live.cabinet.years ? `há ${live.cabinet.years} ${live.cabinet.years === 1 ? 'ano' : 'anos'}` : 'recém-formado'}</span>
          </span>
          <ul className="pl-ol small">
            <li>
              <span className="pl-ic">◷</span>
              <span>
                Desgaste no poder <Info tip="Cada ano seguido à frente do governo pesa no voto do partido na eleição." />
              </span>
              <b className={`num ${live.cabinet.vote < 1 ? 'neg' : ''}`}>voto ×{live.cabinet.vote.toFixed(2).replace('.', ',')}</b>
            </li>
            <li>
              <span className="pl-ic">◐</span>
              <span>Maioria</span>
              <b className={`num ${live.cabinet.seats * 2 > live.cabinet.total ? '' : 'neg'}`}>
                {live.cabinet.seats} de {live.cabinet.total}
                {live.cabinet.seats * 2 > live.cabinet.total ? '' : ' · minoria'}
              </b>
            </li>
          </ul>
        </div>
      )}
      {prog && (
        <div className="pol-box">
          <span className="eyebrow">
            Programa de {prog.party} <span className="quiet">· {steps ? `alinhamento −${steps} ${steps === 1 ? 'passo' : 'passos'}` : 'alinhado'}</span>{' '}
            <Info tip="O alinhamento do orçamento, do imposto e da tarifa ao programa vira eficiência administrativa: até 1 passo, +5%; 3 ou mais, −5%." />
          </span>
          <ul className="pl-ol small">
            {prog.gaps.map((x) => (
              <li key={x.label}>
                <span className="pl-ic neg">✕</span>
                <span>
                  {x.label}
                  <br />
                  <span className="quiet">
                    querem {x.want}; está {x.now}
                  </span>
                </span>
                <b className="num neg">−{x.steps}</b>
              </li>
            ))}
            {!prog.gaps.length && (
              <li>
                <span className="pl-ic pos">✓</span>
                <span>Orçamento, imposto e tarifa como querem</span>
                <span />
              </li>
            )}
            <li>
              <span className="pl-ic">⚙</span>
              <span>Eficiência administrativa</span>
              <b className={`num ${prog.efficiency > 0 ? 'pos' : prog.efficiency < 0 ? 'neg' : ''}`}>{sgn(prog.efficiency) || '0'}%</b>
            </li>
          </ul>
          {(prog.war || prog.line) && (
            <span className="small quiet">
              {prog.war ? `Linha militar (${prog.war === 'belligerent' ? 'belicosa' : 'pacifista'}): mexe na mobilização e no cansaço de guerra. ` : ''}
              {prog.line ? `Linha ${prog.line === 'industrial' ? 'industrial' : 'agrária'}: mexe em juros e investidores.` : ''}
            </span>
          )}
        </div>
      )}
      {live.asks.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">
            Agenda do partido <span className="quiet">· exigências</span>
          </span>
          <ul className="pl-ol small">
            {live.asks.map((a) => (
              <li key={`${a.by}${a.text}`}>
                <span className={`pl-ic ${a.monthsLeft <= 3 ? 'neg' : ''}`}>{a.monthsLeft <= 3 ? '!' : '◷'}</span>
                <span>
                  {a.by}: {a.text}
                  <br />
                  <span className="quiet">
                    vence em {months(a.monthsLeft)} · {a.kind === 'budget' ? 'orçamento' : 'externa'}
                  </span>
                </span>
                {me && a.fix ? (
                  <button className="btn small" onClick={() => void game.act(a.fix!)}>
                    Fazer
                  </button>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
          <span className="small quiet">Exigência vencida: confiança e coesão caem; com a confiança baixa, o partido ameaça sair do gabinete.</span>
        </div>
      )}
      {live.agenda.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">
            Agenda do governo <Info tip="Pautas com peso (1 a 3): o programa do partido líder, as exigências com prazo, a sua ambição e as diretrizes. Tudo o que você apoia ou recusa mostra o encaixe com ela." />
          </span>
          <ul className="pl-agenda">
            {live.agenda.map((a) => (
              <li key={a.id}>
                <span className="pl-weight num">{'●'.repeat(a.weight)}</span>
                <span className="pl-a-txt">
                  {a.pinned ? '📌 ' : ''}
                  {a.text}
                  <span className="small quiet"> · {SOURCE_PT[a.source] ?? a.source}</span>
                </span>
                {me && a.source !== 'program' && a.source !== 'ask' && (
                  <span className="pl-a-acts">
                    <button className="btn tiny" onClick={() => void game.act({ type: 'government.agenda', item: a.id, pin: !a.pinned })}>
                      {a.pinned ? 'soltar' : 'fixar'}
                    </button>
                    <ConfirmButton className="btn tiny" label="tirar" confirm="Tirar da agenda" onConfirm={() => void game.act({ type: 'government.agenda', item: a.id, off: true })} />
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {trust.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">
            Confiança na Coroa <Info tip="Preferir um partido tira confiança dos outros; trocar de partido custa ao abandonado e dá rancor aos grupos dele." />
          </span>
          {trust.map((t) => (
            <Trait key={t.id} label={t.name} v={t.trust} bad={t.trust < 30} />
          ))}
        </div>
      )}
      {(live.exceptionUntil || live.crownUntil || live.banned.length > 0) && (
        <div className="pol-box">
          {live.exceptionUntil && <span className="small">Leis de exceção até {live.exceptionUntil}: toda ameaça é reprimida.</span>}
          {live.crownUntil && <span className="small">Governo da Coroa até {live.crownUntil}.</span>}
          {live.banned.length > 0 && <span className="small">Proibidos: {live.banned.join(', ')}</span>}
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------------------------- Leis

/** v-leis: a law's row — name and today's option, "⛓ trava N", the seal of today's option, the faces for and against */
export function LawRow({ l, groups, me, star, onOpen }: { l: LawV; groups: GroupFaces; me: boolean; star?: string; onOpen: () => void }) {
  const sides = l.sides;
  return (
    <button className="pl-lawrow law-name" onClick={onOpen}>
      <span className="pl-ln">
        <b>{l.name}</b>
        <small className="quiet">{l.levels[l.level - l.min]}</small>
        {l.locks > 0 && <span className="pl-lock">⛓ trava {l.locks}</span>}
        {star && <span className="small warn">★ {star}</span>}
      </span>
      {me && l.fit ? <FitSeal fit={l.fit} /> : <span />}
      <span className="pl-chev" aria-hidden>
        ›
      </span>
      {(sides.favor.length > 0 || sides.against.length > 0) && (
        <span className="pl-lf small quiet">
          {sides.favor.length > 0 && (
            <>
              <span>a favor</span>
              <FaceChips items={sides.favor.map((x) => ({ id: x.id, name: x.name }))} groups={groups} />
            </>
          )}
          {sides.favor.length > 0 && sides.against.length > 0 && <span>·</span>}
          {sides.against.length > 0 && (
            <>
              <span>contra</span>
              <FaceChips items={sides.against.map((x) => ({ id: x.id, name: x.name }))} groups={groups} />
            </>
          )}
        </span>
      )}
    </button>
  );
}

/** v-lei (leg-3): today, then every option — jump, effects, what it locks and unlocks, the groups for and against with
 *  their mood change, the fit and the balance; the footer opens the bill for the chosen option */
export function LawOptionsModal(props: {
  law: string;
  me: boolean;
  groups: GroupFaces;
  /** the player's goal for this law (the agenda's star) */
  target?: number;
  onClose: () => void;
  onPropose?: (to: number) => void;
  onLevels?: () => void;
  onTarget?: (level: number | null) => void;
  /** one step away: the vote and the ways (campaign, force) */
  onSteps?: (dir: 1 | -1) => void;
}) {
  const { law, me, groups, target, onClose, onPropose, onLevels, onTarget, onSteps } = props;
  const v = useView((e) => e.lawOptions(law as never), [law]);
  const [pick, setPick] = useState<number | null>(null);
  const chosen = v?.options.find((o) => o.level === pick);
  const note = !chosen
    ? 'Escolha uma opção.'
    : chosen.jump > 1
      ? `Salto de ${chosen.jump}: oposição ×${chosen.jump}, +${chosen.extraMonths} ${chosen.extraMonths === 1 ? 'mês' : 'meses'} de debate.`
      : 'Um passo: uma pauta, votada mês a mês.';
  const levels = v?.options.map((o) => o.level) ?? [];
  return (
    <Modal
      title={v?.name ?? 'Lei'}
      className="law-options"
      onClose={onClose}
      footer={
        me && onPropose ? (
          <>
            <span className="small quiet pl-pathnote">{note}</span>
            {chosen && !chosen.now && onTarget && (
              <button className="btn small ghost" onClick={() => onTarget(target === chosen.level ? null : chosen.level)}>
                {target === chosen.level ? '★ meta' : '☆ meta'}
              </button>
            )}
            <button className="btn primary" disabled={!chosen || chosen.now || !!chosen.missing} onClick={() => chosen && onPropose(chosen.level)}>
              Abrir pauta
            </button>
          </>
        ) : undefined
      }
    >
      {!v ? (
        <p className="small quiet">Carregando…</p>
      ) : (
        <>
          <div className="pol-box">
            <span className="eyebrow">Hoje</span>
            <b className="pl-now">{v.today.name}</b>
            {v.today.locks.length > 0 && (
              <span className="small">
                Trava {v.today.locks.length} {v.today.locks.length === 1 ? 'ação' : 'ações'}: {v.today.locks.join(', ')}.
              </span>
            )}
            {v.today.agenda && <span className="small quiet">{v.today.agenda}</span>}
            <span className="pl-acts">
              {onLevels && (
                <button className="link small" onClick={onLevels}>
                  detalhe dos níveis ›
                </button>
              )}
              {me && onSteps && v.now < Math.max(...levels) && (
                <button className="link small" onClick={() => onSteps(1)}>
                  um passo acima: votação e caminhos ›
                </button>
              )}
              {me && onSteps && v.now > Math.min(...levels) && (
                <button className="link small" onClick={() => onSteps(-1)}>
                  um passo abaixo ›
                </button>
              )}
            </span>
          </div>
          <span className="eyebrow">
            Opções <span className="quiet">· salto · encaixe · balanço</span>
          </span>
          <ul className="pl-options">
            {v.options.map((o) => (
              <li key={o.level}>
                <button className={`pl-opt${pick === o.level ? ' on' : ''}${o.now ? ' now' : ''}${o.missing ? ' off' : ''}`} disabled={!!o.missing} onClick={() => !o.now && !o.missing && setPick(o.level)} aria-pressed={pick === o.level}>
                  <span className="pl-opt-h">
                    <b>{o.name}</b>
                    {o.now ? <Badge>hoje</Badge> : <Badge>salto {o.jump}</Badge>}
                    {target === o.level && <Badge tone="warn">★ meta</Badge>}
                  </span>
                  {o.effects.length > 0 && (
                    <span className="pl-eff small">
                      <em>efeitos</em>
                      {o.effects.map((e) => (
                        <span key={e.text} className={e.tone === 'g' ? 'pos' : e.tone === 'r' ? 'neg' : ''}>
                          {e.text}
                        </span>
                      ))}
                    </span>
                  )}
                  {o.locks.length > 0 && (
                    <span className="pl-eff small">
                      <em>trava</em>
                      {o.locks.map((t) => (
                        <span key={t} className="neg">
                          {t}
                        </span>
                      ))}
                    </span>
                  )}
                  {o.unlocks.length > 0 && (
                    <span className="pl-eff small">
                      <em>destrava</em>
                      {o.unlocks.map((t) => (
                        <span key={t} className="pos">
                          {t}
                        </span>
                      ))}
                    </span>
                  )}
                  {(o.backers.length > 0 || o.opponents.length > 0) && (
                    <span className="pl-lf small quiet">
                      {o.backers.length > 0 && (
                        <>
                          <span>a favor</span>
                          <FaceChips items={o.backers.map((x) => ({ id: x.id, name: x.name, value: o.now ? undefined : x.value }))} groups={groups} />
                        </>
                      )}
                      {o.opponents.length > 0 && (
                        <>
                          <span>contra</span>
                          <FaceChips items={o.opponents.map((x) => ({ id: x.id, name: x.name, value: o.now ? undefined : x.value }))} groups={groups} />
                        </>
                      )}
                    </span>
                  )}
                  <span className="pl-fitline small">
                    {me && <FitSeal fit={o.fit} />}
                    {!o.now && (
                      <span>
                        balanço <Badge tone={o.balance.verdict === 'vantajoso' ? 'good' : o.balance.verdict === 'desvantajoso' ? 'bad' : 'neutral'}>{o.balance.verdict}</Badge>
                      </span>
                    )}
                  </span>
                  {o.missing && (
                    <Tip tip={o.missing}>
                      <span className="small neg">pré-requisito em falta ⓘ</span>
                    </Tip>
                  )}
                </button>
              </li>
            ))}
          </ul>
          {me && (v.bestFit.length > 0 || v.bestBalance.length > 0) && (
            <p className="small">
              {v.bestFit.length > 0 && (
                <>
                  Melhor pela agenda: <b>{v.bestFit.join(' ou ').toLowerCase()}</b>.{' '}
                </>
              )}
              {v.bestBalance.length > 0 && (
                <>
                  Melhor pelo balanço: <b>{v.bestBalance.join(' ou ').toLowerCase()}</b>.
                </>
              )}
            </p>
          )}
        </>
      )}
    </Modal>
  );
}
