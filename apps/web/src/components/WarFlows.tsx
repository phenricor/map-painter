// The war and peace flows of spec 0.5.0 § 1, as pieces the war card, the state panel and the alerts use: ultimatums,
// exhaustion by name, the mobilization lever, what each posture does, the rebels' table, interventions, the loser's
// offer, peace letters, the demand box and the cost of declaring.
import { useEffect, useState, type ReactNode } from 'react';
import type { PeaceTerm } from '@mp/shared';
import { useGame } from '../game/GameContext';
import type { IncomingV, PlayV, WarV } from '../game/types';
import { POSTURE_PT, n0, plural } from '../lib/format';
import { Icon } from './icons';
import { Chip, Gauge, Ring, Sec } from './visual';

type Flow = WarV['flow'];
const keyT = (t: PeaceTerm) => (t.kind === 'province' ? `p:${t.province}` : t.kind);
const comma = (x: number) => String(Math.round(x * 100) / 100).replace('.', ',');

export function GL({ title, gains, losses }: { title?: string; gains: string[]; losses: string[] }) {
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

/** war-6: a great power's ultimatum, with the months left as a ring. */
export function UltimatumBanner({ flow }: { flow: Flow }) {
  if (!flow.ultimatums.length) return null;
  return (
    <>
      {flow.ultimatums.map((u) => (
        <div key={u.by} className={`vk-box wf-ultimatum ${u.against ? 'warn' : ''}`}>
          <div className="vk-row">
            <Ring value={u.monthsLeft} total={u.total} sub="meses" label={`${u.monthsLeft} meses de prazo`} />
            <span className="grow small">
              <b>Ultimato de {u.byName}.</b>{' '}
              {u.against ? `Se não houver paz em ${plural(u.monthsLeft, 'mês', 'meses')}, ${u.byName} entra na guerra contra você. A paz se faz na mesa abaixo.` : `${u.byName} exige do inimigo a paz em ${plural(u.monthsLeft, 'mês', 'meses')}; senão, entra do nosso lado.`}
            </span>
          </div>
        </div>
      ))}
    </>
  );
}

/** war-10: exhaustion by name, with the line of 70, and the countdown to the exhaustion peace. */
export function ExhaustionBox({ flow }: { flow: Flow }) {
  const lim = flow.exhaustionLimit;
  const shown = flow.exhaustionList.filter((x) => x.leader || x.mine).slice(0, 4);
  const near = shown.filter((x) => !x.mine && x.value < lim && x.value >= lim - 15);
  return (
    <div className="vk-box wf-exh">
      <Sec icon="exhaustion">Exaustão de guerra</Sec>
      {shown.map((x) => (
        <Gauge key={x.id} label={x.mine ? `${x.name} (você)` : x.name} value={x.value} tone={x.value >= lim ? 'bad' : 'ink'} marks={[{ at: lim, label: String(lim), tone: 'bad' }]} />
      ))}
      <span className="small quiet">
        Acima de {lim}, um lado cede mais na mesa de paz.
        {near.map((x) => ` ${x.name} está a ${lim - x.value} pontos disso.`).join('')}
      </span>
      {flow.exhaustionPeaceIn !== null && (
        <span className="small">
          <Icon name="calendar" /> Paz por exaustão em <b>{plural(flow.exhaustionPeaceIn, 'mês', 'meses')}</b> (a guerra faz {flow.maxMonths} meses), com termos conforme o placar.
        </span>
      )}
    </div>
  );
}

/** war-11: mobilize from the war card, highlighted when the enemy already did. */
export function MobilizeLever({ flow }: { flow: Flow }) {
  const g = useGame();
  const m = flow.mobilize;
  if (!m) return null;
  if (m.mobilized)
    return (
      <p className="small quiet wf-mob-on">
        <Icon name="army" /> Exército mobilizado: exaustão +0,3/mês enquanto durar; desmobiliza sozinho na paz.
      </p>
    );
  return (
    <div className={`mil-lever wf-mob ${m.enemyMobilized.length ? 'hot' : ''}`}>
      {m.enemyMobilized.length > 0 && (
        <span className="small neg">
          <Icon name="crisis" /> {m.enemyMobilized.join(', ')} {m.enemyMobilized.length > 1 ? 'mobilizaram' : 'mobilizou'}. Você não.
        </span>
      )}
      <button className={`btn small ${m.enemyMobilized.length ? 'primary' : ''}`} onClick={() => void g.act({ type: 'war.mobilize', mobilize: true })}>
        <Icon name="army" /> Mobilizar o exército
      </button>
      <GL gains={m.gains} losses={m.losses} />
    </div>
  );
}

const POSTURE_HELP: [string, string][] = [
  ['attack', 'força ×1,0; toma províncias se vencer o mês'],
  ['hold', 'defende ×1,15, ataca ×0,8'],
  ['siege', 'força ×0,9; fortalezas caem 2× mais rápido'],
  ['raid', 'força ×0,65; baixas do inimigo +30%'],
];

/** war-12: what each posture does. */
export function PostureHelp() {
  return (
    <details className="small wf-postures">
      <summary>O que cada postura faz</summary>
      <ul className="plain">
        {POSTURE_HELP.map(([k, v]) => (
          <li key={k}>
            <b>{POSTURE_PT[k]}</b>: {v}
          </li>
        ))}
      </ul>
    </details>
  );
}

function Way({ label, onClick, disabled, why, gains, losses, primary }: { label: ReactNode; onClick: () => void; disabled?: boolean; why?: string | null; gains: string[]; losses: string[]; primary?: boolean }) {
  return (
    <div className="mov-way">
      <button className={`btn small ${primary ? 'primary' : ''}`} disabled={disabled} onClick={onClick}>
        {label}
      </button>
      {disabled && why ? <span className="small quiet">{why}</span> : <GL gains={gains} losses={losses} />}
    </div>
  );
}

/** war-5: the government's table with the rebels, and how the civil war ends by itself. */
export function CivilTalksBox({ war }: { war: WarV }) {
  const g = useGame();
  const c = war.flow.civilTalks;
  if (!c) return null;
  const talk = (option: 'concede' | 'amnesty' | 'independence') => void g.act({ type: 'civil.talks', warId: war.id, option });
  return (
    <>
      <div className="vk-box wf-civil-rules">
        <div className="vk-row">
          {c.collapseIn > 0 && <Ring value={c.collapseIn} total={31} sub="meses" label={`${c.collapseIn} meses até a revolta se desfazer`} />}
          <ul className="plain small grow">
            {c.rules.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
      <div className="peace wf-civil">
        <h4>Negociar com os rebeldes</h4>
        <p className="small quiet">
          {c.movement.name} querem <b>{c.movement.goalText}</b>. Aceitam negociar com o placar deles até +{c.limit} (hoje {c.score > 0 ? '+' : ''}
          {c.score}).
        </p>
        {c.blocked && <p className="small neg">{c.blocked}</p>}
        <div className="mov-ways">
          <Way label={c.concede.label} onClick={() => talk('concede')} disabled={!!c.blocked || !!c.concede.blocked} why={c.blocked ? null : c.concede.blocked} gains={c.concede.gains} losses={c.concede.losses} />
          <Way label="Anistia" onClick={() => talk('amnesty')} disabled={!!c.blocked} gains={c.amnesty.gains} losses={c.amnesty.losses} />
          <Way label="Reconhecer a independência" onClick={() => talk('independence')} disabled={!!c.blocked || !!c.independence.blocked} why={c.blocked ? null : c.independence.blocked} gains={c.independence.gains} losses={c.independence.losses} />
        </div>
      </div>
    </>
  );
}

/** war-6: someone else's war — intervene where you have an interest, or back the rising. */
export function InterveneBox({ war }: { war: WarV }) {
  const g = useGame();
  const opts = war.flow.intervene;
  if (!opts?.length) return null;
  return (
    <div className="mov-ways wf-intervene">
      <span className="small quiet">{war.civil ? 'Uma revolta alheia: você pode apoiar os rebeldes.' : 'Você não tem obrigação com nenhum dos lados.'}</span>
      {opts.map((o) => (
        <Way
          key={o.side}
          label={
            <>
              <Icon name="swords" /> {war.civil ? 'Apoiar a revolta' : `Intervir ao lado de ${o.leaderName}`}
            </>
          }
          onClick={() => void g.act({ type: 'war.intervene', war: war.id, side: o.side })}
          disabled={!!o.blocked}
          why={o.blocked}
          gains={o.gains}
          losses={o.losses}
        />
      ))}
    </div>
  );
}

/** usr-2: "Oferecer" — what the player gives to leave the war, against what the enemy wants. */
export function OfferTable({ war }: { war: WarV }) {
  const g = useGame();
  const o = war.flow.offer;
  const d = g.peaceDrafts[war.id];
  const pick = d?.offer ?? {};
  const setPick = (f: (p: Record<string, PeaceTerm>) => Record<string, PeaceTerm>) => g.setPeaceDraft(war.id, (x) => ({ ...x, offer: f(x.offer ?? {}) }));
  const [asked, setAsked] = useState(false);
  const [verdict, setVerdict] = useState<{ accept: boolean; reason: string; value: number; need: number } | null>(null);
  const [sending, setSending] = useState(false);
  const terms = Object.values(pick);
  const pickKey = Object.keys(pick).sort().join(',');
  useEffect(() => {
    if (!terms.length) return setVerdict(null);
    g.engine.offerPreview(war.id, terms).then((v) => setVerdict(v));
  }, [war.id, pickKey, g.rev]);
  if (!o) return null;
  const valueOf = (t: PeaceTerm) => (t.kind === 'province' ? o.provinces.find((p) => p.id === t.province)?.value ?? 0 : t.kind === 'indemnity' ? o.indemnity?.value ?? 0 : t.kind === 'humiliate' ? o.humiliate?.value ?? 0 : t.kind === 'debt_transfer' ? o.debtTransfer?.value ?? 0 : 0);
  const total = terms.reduce((a, t) => a + valueOf(t), 0);
  const toggle = (t: PeaceTerm) =>
    setPick((p) => {
      const n = { ...p };
      if (n[keyT(t)]) delete n[keyT(t)];
      else n[keyT(t)] = t;
      return n;
    });
  const has = (t: PeaceTerm) => !!pick[keyT(t)];
  const ask = () => {
    setAsked(true);
    setPick(() => Object.fromEntries(o.ask.terms.map((t) => [keyT(t), t])));
  };
  const send = async () => {
    setSending(true);
    try {
      const r = await g.act({ type: 'peace.offer', warId: war.id, terms, mode: o.separate ? 'separate' : undefined });
      if (r.ok) setPick(() => ({}));
    } finally {
      setSending(false);
    }
  };
  const row = (t: PeaceTerm, icon: string | null, label: ReactNode, note: string, value: number | null, disabled?: boolean) => (
    <li key={keyT(t)}>
      <label className={`term ${has(t) ? 'on' : ''} ${disabled ? 'off' : ''}`}>
        <input type="checkbox" checked={has(t)} disabled={disabled} onChange={() => toggle(t)} />
        <span className="term-label">
          {icon && <Icon name={icon} />} {label}
          <span className="small quiet"> · {note}</span>
        </span>
        <span className="term-cost">{value ?? '—'}</span>
      </label>
    </li>
  );
  const need = o.need;
  const pct = need ? Math.min(100, (total / need) * 100) : terms.length ? 100 : 0;
  return (
    <>
      <p className="small quiet">
        {o.enemyScore > 0 ? 'Você está perdendo. ' : ''}Escolha o que cede para sair da guerra. {o.enemy.name} aceita se a oferta valer ao menos <b>{need}</b> ({Math.round(o.share * 100)}% do placar dele{o.exhausted ? '; está exausto e pede menos' : ''}
        {o.separate ? `, na proporção do seu peso na coalizão, ${Math.round(o.weight * 100)}%: é uma paz separada` : ''}).
      </p>
      <div className={`peace-meter ${verdict && !verdict.accept ? 'over' : ''}`} aria-label={`Oferta ${total} de ${need}`}>
        <span style={{ width: `${pct}%` }} />
      </div>
      <p className="small">
        Oferta: {total} de {need}
        {total < need ? ` · falta ${need - total}` : ''}
      </p>
      {verdict && (
        <p className="small peace-verdict">
          <span className={verdict.accept ? 'pos' : 'neg'}>
            <Icon name={verdict.accept ? 'done' : 'break'} /> {verdict.reason}.
          </span>
        </p>
      )}
      <button className="btn small wf-ask" onClick={ask}>
        <Icon name="audience" /> Perguntar o que ele aceitaria
      </button>
      {asked && (
        <p className="small">
          <b>Resposta de {o.enemy.name}:</b> “{o.ask.text || 'nada além da paz'} encerram a questão.”
        </p>
      )}
      <div className="terms-scroll">
        <h5>O que você cede</h5>
        <ul className="terms">
          {o.indemnity && row({ kind: 'indemnity' }, 'indemnity', 'Indenização de guerra', `≈ ${n0(o.indemnity.amount)} saem do seu tesouro`, o.indemnity.value)}
          {o.humiliate && row({ kind: 'humiliate' }, 'humiliate', 'Humilhação', `seu prestígio −${o.humiliate.prestige}, para ${o.enemy.name}`, o.humiliate.value)}
          {o.debtTransfer && row({ kind: 'debt_transfer' }, 'debt', 'Assumir dívida', `≈ ${n0(o.debtTransfer.amount)} da dívida de ${o.enemy.name} passam para você`, o.debtTransfer.value)}
        </ul>
        <h5>Suas províncias</h5>
        <ul className="terms">
          {o.provinces.slice(0, 30).map((p) => row({ kind: 'province', province: p.id, to: p.to }, null, p.name, [p.occupied ? 'ocupada pelo inimigo' : 'não ocupada', p.holdable ? (p.to !== o.enemy.id ? `para ${p.toName}` : '') : `longe demais para ${p.toName} manter`].filter(Boolean).join(', '), p.value, !p.holdable))}
          {row({ kind: 'province', province: o.capital.id, to: o.enemy.id }, null, o.capital.name, 'capital: não se oferece', null, true)}
        </ul>
      </div>
      <div className="row gap wrap">
        <button className="btn small primary" disabled={!terms.length || sending} onClick={() => void send()}>
          Oferecer {terms.length ? `${terms.length} termo${terms.length > 1 ? 's' : ''}` : 'termos'}
        </button>
        {terms.length > 0 && (
          <button className="link small" onClick={() => setPick(() => ({}))}>
            Limpar
          </button>
        )}
      </div>
    </>
  );
}

/** war-7 / usr-2: a peace letter in the alerts, with what accepting and refusing bring, and the way to the table. */
export function PeaceLetterAlert({ m }: { m: IncomingV }) {
  const g = useGame();
  const p = m.peace!;
  const toTable = () => {
    const entries = Object.fromEntries(p.terms.filter((t) => t.kind !== 'white_peace').map((t) => [keyT(t), t.kind === 'province' && p.iWin ? { ...t, to: g.views.top.player } : t]));
    g.setPeaceDraft(p.warId, (d) => (p.iWin ? { ...d, dir: 'demand', pick: entries } : { ...d, dir: 'offer', offer: entries }));
    g.setPanel({ kind: 'war', id: p.warId });
  };
  return (
    <li className="alert war wf-letter">
      <div className="alert-row">
        <span className={`ov-ico ${p.iWin ? 'gilt' : 'bad'}`}>
          <Icon name="peace" />
        </span>
        <span>
          <b>
            {m.fromName} {p.iWin ? 'oferece' : 'propõe'} a paz
          </b>
          <span className="small">
            {p.warName} · placar {p.myScore > 0 ? '+' : ''}
            {p.myScore} · {m.expiresIn > 0 ? `responder em ${plural(m.expiresIn, 'mês', 'meses')}` : 'responder este mês'}
          </span>
        </span>
      </div>
      <GL title="Aceitar" gains={p.accept.gains} losses={p.accept.losses} />
      {p.refuse ? <GL title="Recusar" gains={[]} losses={[p.refuse]} /> : <span className="small quiet">Recusar não custa nada agora.</span>}
      <div className="row gap wrap">
        <button className="btn small primary" onClick={() => void g.act({ type: 'diplo.reply', messageId: m.id, accept: true })}>
          Aceitar
        </button>
        <button className="btn small" onClick={toTable}>
          Abrir na mesa de paz
        </button>
        <button className="btn small ghost" onClick={() => void g.act({ type: 'diplo.reply', messageId: m.id, accept: false })}>
          Recusar
        </button>
      </div>
    </li>
  );
}

/** war-3 / war-4: a demand's rules against the odds, and the target's ways out. */
export function PlayFlow({ p }: { p: PlayV }) {
  const g = useGame();
  if (!p.open || p.ratioExact === undefined) return null;
  const t = p.thresholds;
  const max = Math.max(3, t.yieldRatio * 1.3, p.ratioExact * 1.1);
  if (p.iAmTarget)
    return (
      <div className="vk-box warn wf-play">
        <span className="small">
          Forças <b>{comma(p.ratioExact)} : 1</b>
          {p.ratioExact < 1 ? ' (você é o mais forte)' : ' (você é o mais fraco)'}
          {p.resisted ? ' · você resistiu' : ''}
        </span>
        <div className="mov-ways">
          <Way label="Ceder agora" onClick={() => void g.act({ type: 'play.concede', playId: p.id })} gains={p.concede!.gains} losses={p.concede!.losses} />
          {p.compromise && (
            <div className="mov-way">
              <button className="btn small" disabled={!p.compromise.ok} onClick={() => void g.act({ type: 'play.concede', playId: p.id, partial: true })}>
                Oferecer indenização de {p.compromise.amount}
              </button>
              {p.compromise.ok ? <GL gains={['fica com o que foi exigido', 'sem guerra']} losses={p.compromise.losses} /> : <span className="small quiet">{p.compromise.reason}</span>}
              <span className="small quiet">
                {p.byName} aceita um meio-termo com forças abaixo de {comma(p.compromise.threshold)} : 1. Hoje: {comma(p.compromise.ratio)} : 1{p.compromise.ok ? ', provável' : ''}.
              </span>
            </div>
          )}
        </div>
      </div>
    );
  if (!p.canWithdraw && !p.awaiting) return null;
  return (
    <div className="vk-box wf-play">
      <span className="small">
        Forças <b>{comma(p.ratioExact)} : 1</b>
        {p.awaiting ? ' · o prazo venceu: decida no evento' : ''}
      </span>
      <span className="small quiet">
        {p.targetName} cede acima de {comma(t.yieldRatio)} : 1. Você recua abaixo de {comma(t.backDownRatio)} : 1. Entre os dois, você decide no prazo: recuar ou guerra.
      </span>
      <Gauge
        value={p.ratioExact}
        max={max}
        tone={p.ratioExact > t.yieldRatio ? 'good' : p.ratioExact < t.backDownRatio ? 'bad' : 'ink'}
        marks={[
          { at: t.backDownRatio, label: `${comma(t.backDownRatio)} você recua`, tone: 'ink', start: true },
          { at: t.yieldRatio, label: `${comma(t.yieldRatio)} eles cedem`, tone: 'good' },
        ]}
      />
    </div>
  );
}

/** war-2: what each way in costs, part by part. */
export function ForecastCost({ cost, has }: { cost: { surprise: { total: number; parts: { label: string; value: number }[] }; demand: { now: number; war: number; parts: { label: string; value: number }[] }; prestige: number; infamyNow: number; infamyAfter: number; relations?: { target: number; grievance: number; years: number; friends: string[]; friendsValue: number } }; has: boolean }) {
  return (
    <div className="vk-box wf-cost">
      <Sec icon="infamy">Quanto custa</Sec>
      <div className="wf-kv small">
        <span>
          <b>Exigir</b>
        </span>
        <span className="num">infâmia +{n0(cost.demand.now)}</span>
        {cost.demand.parts.map((p, i) => (
          <span key={`d${i}`} className="wf-sub">
            <span className="quiet">· {p.label}</span>
            <span className="num quiet">+{n0(p.value)}</span>
          </span>
        ))}
        <span>
          <b>Atacar sem aviso</b>
        </span>
        <span className="num neg">infâmia +{n0(cost.surprise.total)}</span>
        {cost.surprise.parts.map((p, i) => (
          <span key={`s${i}`} className="wf-sub">
            <span className="quiet">· {p.label}</span>
            <span className="num quiet">+{n0(p.value)}</span>
          </span>
        ))}
      </div>
      <Chip icon="infamy" tone={cost.infamyAfter >= 25 ? 'bad' : undefined}>
        infâmia {cost.infamyNow} → {cost.infamyAfter}
      </Chip>
      {!has && cost.prestige > 0 && <span className="small quiet">Sem casus belli, ainda: prestígio −{cost.prestige}.</span>}
      {cost.relations && (
        <span className="small quiet">
          Na guerra: relações −{cost.relations.target} com o alvo, que guarda rancor de {cost.relations.grievance} por {cost.relations.years} anos
          {cost.relations.friends.length > 0 && `; −${cost.relations.friendsValue} com ${cost.relations.friends.join(', ')}`}. A paz deixa mais rancor quanto mais tomar.
        </span>
      )}
    </div>
  );
}
