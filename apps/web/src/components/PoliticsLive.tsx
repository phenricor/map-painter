// Spec 0.17.0 Parte F (ui-1 to ui-5, sub-6, age-3, ai-3): the living politics on the screens — the parties' cohesion
// and wings, the groups' grudge, threats, subgroups and face, the government's program and agenda, and the seal of
// fit with the agenda. A foreign state's politics shows the same, only to read.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { Badge, Info, Modal, Tip } from './ui';
import { Portrait } from './Portrait';

type PolV = NonNullable<StateV['politics']>;
export type LiveV = NonNullable<PolV['live']>;
export type LiveParty = LiveV['parties'][number];
export type LiveGroup = LiveV['groups'][number];
type Fit = { label: string; score: number; parts: { text: string; value: number }[] };

const SOURCE_PT: Record<string, string> = { ambition: 'ambição', ask: 'exigência', directive: 'diretriz', goal: 'meta sua', program: 'programa' };
const STEP_PT: Record<string, string> = { threat: 'ameaça', action: 'em ação' };

/** age-3: "agenda ✓ +3", "agenda ✕ −4" or "agenda ·", with the items that weigh in the tip */
export function FitSeal({ fit }: { fit?: Fit }) {
  if (!fit) return null;
  const tone = fit.score >= 1 ? 'good' : fit.score <= -1 ? 'bad' : 'neutral';
  const tip = fit.parts.length ? fit.parts.map((p) => `${p.text}: ${p.value > 0 ? '+' : ''}${String(p.value).replace('.', ',')}`).join(' · ') : 'Nada na agenda do governo pesa aqui.';
  return (
    <Badge tone={tone} tip={tip}>
      {fit.label}
    </Badge>
  );
}

/** ran-1: the grudge with the three ladder lines (40, 60, 80) */
export function GrudgeMeter({ v, lines }: { v: number; lines: number[] }) {
  return (
    <span className="pl-meter" aria-label={`rancor ${v}`}>
      <span className="pl-meter-l">rancor</span>
      <span className="pl-meter-bar">
        <span className={v >= 60 ? 'hot' : v >= 40 ? 'warm' : ''} style={{ width: `${Math.min(100, v)}%` }} />
        {lines.map((x) => (
          <i key={x} style={{ left: `${x}%` }} />
        ))}
      </span>
      <span className="num">{v}</span>
    </span>
  );
}

/** par-4: cohesion with the split line */
export function CohesionMeter({ p }: { p: LiveParty }) {
  return (
    <span className="pl-meter" aria-label={`coesão ${p.cohesion}`}>
      <span className="pl-meter-l">coesão</span>
      <span className="pl-meter-bar">
        <span className={p.cohesion < p.splitLine ? 'hot' : p.atRisk ? 'warm' : 'ok'} style={{ width: `${p.cohesion}%` }} />
        <i style={{ left: `${p.splitLine}%` }} />
      </span>
      <span className="num">{p.cohesion}</span>
    </span>
  );
}

/** sub-6: the subgroups as one stacked bar with the 50% mark; only the hegemon and the challenger are named */
export function FactionBar({ g }: { g: LiveGroup }) {
  if (g.factions.length < 2) return null;
  const named = g.factions.filter((f) => f.hegemon || g.challenger?.faction === f.name).slice(0, 2);
  const rest = g.factions.length - named.length;
  return (
    <span className="pl-fbar-wrap">
      <span className="pl-fbar" aria-hidden>
        {g.factions.map((f, i) => (
          <span key={f.id} className={`f${i % 4}${f.hegemon ? ' heg' : ''}`} style={{ width: `${f.share}%` }} />
        ))}
        <i />
      </span>
      <span className="small quiet pl-fbar-names">
        {named.map((f) => `${f.hegemon ? '♛ ' : ''}${f.name} ${f.share}%`).join(' · ')}
        {rest > 0 ? ` · +${rest}` : ''}
        {g.shifting ? ' ⚠' : ''}
      </span>
    </span>
  );
}

/** the face of a group (sub-4) or a party leader */
function Face({ who, size = 36 }: { who?: { id: string; name: string; culture: string; role: string }; size?: number }) {
  if (!who) return null;
  return <Portrait person={{ id: who.id, name: who.name, culture: who.culture, sex: 'm', role: who.role as never }} size={size} />;
}

/** the group block's extra lines: face, subgroups, grudge and threat (in the Grupos list) */
export function GroupLiveLines({ g }: { g?: LiveGroup }) {
  if (!g) return null;
  return (
    <>
      {g.face && (
        <span className="pl-face-line small">
          <Face who={g.face} size={24} />
          <span>{g.face.name}</span>
          <FitSeal fit={g.fit} />
        </span>
      )}
      <FactionBar g={g} />
      <GrudgeMeter v={g.grudge} lines={g.lines} />
      {g.threat && (
        <span className={`small ${g.threat.phase === 'action' ? 'neg' : 'warn'}`}>
          ! {g.threat.phase === 'action' ? `${g.threat.name} em curso` : `${g.threat.name} em ${g.threat.monthsLeft} ${g.threat.monthsLeft === 1 ? 'mês' : 'meses'}`}
        </span>
      )}
    </>
  );
}

/** the group sheet's sections: leader card, subgroups, grievances, the ways out of a threat (ran-3) */
export function GroupLiveSheet({ g, me, onNegotiate }: { g?: LiveGroup; me: boolean; onNegotiate?: () => void }) {
  const game = useGame();
  if (!g) return null;
  return (
    <>
      {g.face && (
        <div className="pol-box pl-leader">
          <Face who={g.face} size={56} />
          <span className="pl-leader-txt">
            <b>{g.face.name}</b>
            <span className="small quiet">
              {g.face.faction} · influência {g.face.influence}
            </span>
            {g.challenger && (
              <span className="small warn">
                desafiante: {g.challenger.name} ({g.challenger.faction}, {g.challenger.influence})
              </span>
            )}
            <FitSeal fit={g.fit} />
          </span>
        </div>
      )}
      <div className="pol-box">
        <span className="eyebrow">
          Rancor <Info tip="Sobe com leis contra o grupo, promessas quebradas, repressão e expurgos. Só cai com concessões, ou devagar se o grupo estiver satisfeito. Os traços são os degraus da escada (40, 60, 80)." />
        </span>
        <GrudgeMeter v={g.grudge} lines={g.lines} />
        {g.grievances.length > 0 && (
          <ul className="pl-list small">
            {g.grievances.map((x) => (
              <li key={`${x.date}${x.text}`}>
                {x.date}: {x.text} <span className="num neg">+{x.value}</span>
              </li>
            ))}
          </ul>
        )}
        {g.threat && (
          <>
            <span className={g.threat.phase === 'action' ? 'neg' : 'warn'}>
              <b>{g.threat.name}</b> — {g.threat.phase === 'action' ? 'em curso' : `${g.threat.threat}; em ${g.threat.monthsLeft} ${g.threat.monthsLeft === 1 ? 'mês' : 'meses'}`} ({STEP_PT[g.threat.phase]}, degrau {g.threat.step})
            </span>
            {me && (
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
                    <span className="small quiet">acordo com o líder; vira compromisso vigiado</span>
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>
      {g.factions.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">
            Subgrupos <Info tip="Quem tem mais de 50% é hegemônico (♛): dá o rosto, decide as exigências e conduz a escada. As fatias mudam uma vez por ano, até 10 pontos." />
          </span>
          <ul className="pl-factions">
            {g.factions.map((f) => (
              <li key={f.id}>
                <Face who={f.leader} size={28} />
                <span className="pl-f-txt">
                  <span>
                    {f.hegemon ? '♛ ' : ''}
                    <b>{f.name}</b> <span className="num">{f.share}%</span>
                    {f.trend ? <span className={`num ${f.trend > 0 ? 'pos' : 'neg'}`}> {f.trend > 0 ? '↑' : '↓'}{Math.abs(f.trend)}</span> : null}
                    {f.favored ? ' · favorecidos' : ''}
                  </span>
                  {f.wants.length > 0 && <span className="small quiet">querem: {f.wants.join(', ')}</span>}
                </span>
              </li>
            ))}
          </ul>
          {g.hegemony.length > 0 && (
            <span className="small quiet">
              Hegemonia: {g.hegemony.map((h) => `${HEG_PT[h.text] ?? h.text} ${h.value > 0 ? '+' : ''}${h.value}`).join(' · ')}
            </span>
          )}
          <span className="small quiet">Interior: {g.favor ? `favorece ${g.favor.toLowerCase()}` : 'equilíbrio'} (Administração › Gabinete)</span>
        </div>
      )}
    </>
  );
}
const HEG_PT: Record<string, string> = {
  legitimacy: 'legitimidade',
  stability: 'estabilidade',
  peasantApproval: 'humor camponês',
  peasantGrudgeYear: 'rancor camponês/ano',
  coupRisk: 'risco de golpe %',
  armyQuality: 'doutrina %',
};

/** ui-1: the party block's extra line (cohesion, war stance, affinities, "!" when at risk) */
export function PartyLiveLines({ p }: { p?: LiveParty }) {
  if (!p) return null;
  return (
    <>
      <CohesionMeter p={p} />
      <span className="small quiet">
        {p.warWord}
        {p.affinities.map((a) => ` · ${a.love ? '♥' : '✕'} ${a.name}`).join('')}
        {p.atRisk ? <b className="neg"> · ! cisão no ar</b> : null}
        {p.out ? ` · fora do gabinete até ${p.out}` : ''}
      </span>
      <FitSeal fit={p.fit} />
    </>
  );
}

/** ui-1: inside the party — leader, wings, platform, what changed */
export function PartyLiveSheet({ p }: { p?: LiveParty }) {
  if (!p) return null;
  return (
    <>
      {p.leader && (
        <div className="pol-box pl-leader">
          <Face who={p.leader} size={56} />
          <span className="pl-leader-txt">
            <b>{p.leader.name}</b>
            <span className="small">
              lealdade à Coroa {p.leader.loyalty} · temperamento {p.leader.temper}
              <Info tip="A lealdade baixa torna o partido imprevisível nas pautas do governo; o temperamento é o ruído do voto." />
            </span>
          </span>
        </div>
      )}
      <div className="pol-box">
        <span className="eyebrow">Por dentro</span>
        <CohesionMeter p={p} />
        <span className="small">
          disciplina {p.discipline} · alas: moderada {p.wings.moderate}, dura {p.wings.hard} · guerra: {p.warWord}
          {p.credibility !== undefined ? ` · sua palavra vale ×${String(p.credibility).replace('.', ',')}` : ''}
        </span>
        {p.platform.length > 0 && (
          <ul className="pl-list small">
            {p.platform.map((x) => (
              <li key={x.law} className={x.ok ? 'pos' : ''}>
                {x.name}: hoje {x.now}
                {x.ok ? ' ✓' : ` → querem ${x.wants}`}
              </li>
            ))}
          </ul>
        )}
        {p.affinities.length > 0 && <span className="small">{p.affinities.map((a) => `${a.love ? '♥' : '✕'} ${a.name} (${a.value > 0 ? '+' : ''}${a.value})`).join(' · ')}</span>}
      </div>
      {p.history.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">O que mudou</span>
          <ul className="pl-list small">
            {p.history.map((h) => (
              <li key={`${h.date}${h.text}`}>
                {h.date}: {h.text}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** ui-3: Governo — the program, the agenda (with remove and pin), the demands, the threat to leave, the motion */
export function GovernmentTab({ live, me }: { live: LiveV; me: boolean }) {
  const game = useGame();
  return (
    <>
      {live.motion && (
        <div className="pol-box warnbox">
          <span className="eyebrow">Moção de desconfiança</span>
          <span>
            {live.motion.yes} a favor × {live.motion.no} contra — <b className={live.motion.passes ? 'neg' : 'pos'}>{live.motion.passes ? 'o gabinete cai' : 'o gabinete fica'}</b>
          </span>
          <span className="small quiet">{live.motion.rows.map((r) => `${r.name}${r.wing ? ' (ala dura)' : ''} ${r.seats} ${r.vote === 'yes' ? 'a favor' : 'contra'}`).join(' · ')}</span>
        </div>
      )}
      {live.leaveThreat && (
        <div className="pol-box warnbox">
          <span>
            ! <b>{live.leaveThreat.party}</b> ameaçam deixar o gabinete em {live.leaveThreat.monthsLeft} {live.leaveThreat.monthsLeft === 1 ? 'mês' : 'meses'}.
          </span>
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
                    <button className="tiny" onClick={() => void game.act({ type: 'government.agenda', item: a.id, pin: !a.pinned })}>
                      {a.pinned ? 'soltar' : 'fixar'}
                    </button>
                    <button className="tiny" onClick={() => void game.act({ type: 'government.agenda', item: a.id, off: true })}>
                      tirar
                    </button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {live.program && (
        <div className="pol-box">
          <span className="eyebrow">
            Programa de {live.program.party} <Info tip="O alinhamento do orçamento e do imposto ao programa vira eficiência administrativa (±5%). A linha militar mexe na mobilização e no cansaço de guerra; a econômica, em juros e investidores." />
          </span>
          <span>
            eficiência <b className={live.program.efficiency > 0 ? 'pos' : live.program.efficiency < 0 ? 'neg' : ''}>{live.program.efficiency > 0 ? '+' : ''}{live.program.efficiency}%</b>
            {live.program.war ? ` · ${live.program.war === 'belligerent' ? 'belicoso' : 'pacifista'}` : ''}
            {live.program.line ? ` · linha ${live.program.line === 'industrial' ? 'industrial' : 'agrária'}` : ''}
          </span>
          {live.program.gaps.length > 0 ? (
            <ul className="pl-list small">
              {live.program.gaps.map((x) => (
                <li key={x.label}>
                  {x.label}: quer {x.want}, hoje {x.now}
                </li>
              ))}
            </ul>
          ) : (
            <span className="small pos">Orçamento, imposto e tarifa alinhados ao programa.</span>
          )}
        </div>
      )}
      {live.asks.length > 0 && (
        <div className="pol-box">
          <span className="eyebrow">Exigências com prazo</span>
          <ul className="pl-list small">
            {live.asks.map((a) => (
              <li key={`${a.by}${a.text}`}>
                <b>{a.by}</b>: {a.text} — {a.monthsLeft} {a.monthsLeft === 1 ? 'mês' : 'meses'}
              </li>
            ))}
          </ul>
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

/** leg-3: every option of a law, to pick any of them (with the jump's price), the fit and the balance */
export function LawOptionsModal({ law, me, onClose, onPropose }: { law: string; me: boolean; onClose: () => void; onPropose?: (to: number) => void }) {
  const v = useView((e) => e.lawOptions(law as never), [law]);
  const [pick, setPick] = useState<number | null>(null);
  const chosen = v?.options.find((o) => o.level === pick);
  return (
    <Modal
      title={v?.name ?? 'Lei'}
      className="law-options"
      onClose={onClose}
      footer={
        me && onPropose ? (
          <button className="btn primary" disabled={!chosen || chosen.now || !!chosen.missing} onClick={() => chosen && onPropose(chosen.level)}>
            {chosen && !chosen.now ? `Abrir pauta: ${chosen.name}` : 'Escolha uma opção'}
          </button>
        ) : undefined
      }
    >
      {!v ? (
        <p className="small quiet">Carregando…</p>
      ) : (
        <>
          {v.note && <p className="small warn">{v.note}</p>}
          <ul className="pl-options">
            {v.options.map((o) => (
              <li key={o.level}>
                <button className={`pl-opt${pick === o.level ? ' on' : ''}${o.now ? ' now' : ''}${o.missing ? ' off' : ''}`} onClick={() => !o.now && !o.missing && setPick(o.level)} aria-pressed={pick === o.level}>
                  <span className="pl-opt-h">
                    <b>{o.name}</b>
                    {o.now ? <Badge>hoje</Badge> : <FitSeal fit={o.fit} />}
                    {!o.now && <Badge tone={o.balance.verdict === 'vantajoso' ? 'good' : o.balance.verdict === 'desvantajoso' ? 'bad' : 'neutral'}>{o.balance.verdict}</Badge>}
                  </span>
                  {o.effects.length > 0 && <span className="small">{o.effects.join(' · ')}</span>}
                  {o.locks.length > 0 && <span className="small warn">⛓ {o.locks.join(' · ')}</span>}
                  {!o.now && (o.backers.length > 0 || o.opponents.length > 0) && (
                    <span className="small quiet">
                      {o.backers.length ? `a favor: ${o.backers.join(', ')}` : ''}
                      {o.backers.length && o.opponents.length ? ' · ' : ''}
                      {o.opponents.length ? `contra: ${o.opponents.join(', ')}` : ''}
                    </span>
                  )}
                  {!o.now && o.jump > 1 && <span className="small quiet">salto de {o.jump}: oposição ×{o.jump}, +{o.extraMonths} meses de debate</span>}
                  {o.missing && (
                    <Tip tip={o.missing}>
                      <span className="small neg">pré-requisito em falta ⓘ</span>
                    </Tip>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  );
}
