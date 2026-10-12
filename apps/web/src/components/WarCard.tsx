import { useEffect, useState, type ReactNode } from 'react';
import type { FrontPosture, PeaceTerm } from '@mp/shared';
import { EMPTY_DRAFT, useGame } from '../game/GameContext';
import type { FrontV, WarV } from '../game/types';
import { POSTURE_PT, n0 } from '../lib/format';
import { Accordion, Breakdown, Info, StickyFooter, SubTabs, Tip } from './ui';
import { Icon } from './icons';
import { FlagStack } from './visual';
import { ConductBox } from './Punitive';
import { PeaceTalks } from './PeaceTalks';
import { CallAllies } from './AlliesCall';
import { CivilTalksBox, ExhaustionBox, InterveneBox, MobilizeLever, OfferTable, PostureHelp, UltimatumBanner } from './WarFlows';

type WarTab = 'summary' | 'fronts' | 'conduct' | 'peace' | 'sides';

/** spec 0.8.0 kit-2: a war is a page with fixed sub-tabs — Resumo · Frentes · Paz · Lados; it opens on Paz when an
 *  ultimatum waits, and the peace actions stay in a sticky footer however many fronts the war grows */
export function WarCard({ war, interactive, initialTab }: { war: WarV; interactive: boolean; initialTab?: WarTab }) {
  const g = useGame();
  const mine = !!war.playerSide && interactive;
  const score = Math.round(war.myScore);
  const scorePct = Math.max(0, Math.min(100, (score + 100) / 2));
  const first = (): WarTab => initialTab ?? (mine && war.flow.ultimatums.length ? 'peace' : 'summary');
  const [tab, setTab] = useState<WarTab>(first);
  useEffect(() => setTab(first()), [war.id, initialTab]);
  const fronts = [...war.fronts].sort((a, b) => Number(b.mine) - Number(a.mine));
  const tabs: { id: WarTab; label: string; count?: number; dot?: boolean }[] = [
    { id: 'summary', label: 'Resumo' },
    { id: 'fronts', label: 'Frentes', count: war.fronts.length || undefined, dot: war.fronts.some((f) => f.mine && war.flow.fronts[f.id]?.stalled) },
    // spec 0.10.0 gue-6: Conduta — the order to devastate
    ...(mine && !war.civil ? [{ id: 'conduct' as const, label: 'Conduta' }] : []),
    ...(mine ? [{ id: 'peace' as const, label: 'Paz', dot: war.flow.ultimatums.length > 0 }] : []),
    { id: 'sides', label: 'Lados' },
  ];
  return (
    <article className="war-card">
      <header>
        <h3>{war.name}</h3>
        <p className="small quiet">
          Desde {war.started} ({war.months} meses){war.civil ? ' · guerra civil' : ''}
        </p>
        <p className="sides">
          <FlagStack ids={war.attackers.map((a) => a.id)} />
          <span className="vs">contra</span>
          <FlagStack ids={war.defenders.map((a) => a.id)} />
        </p>
      </header>
      <Tip
        tip={
          <span className="bd">
            Placar de guerra do {war.playerSide ? 'seu lado' : 'atacante'}: {score > 0 ? '+' : ''}
            {score}. Exaustão: {war.flow.exhaustionList.map((x) => `${x.name} ${x.value}`).join(', ')}
          </span>
        }
      >
        <div className="score">
          <span className="score-bar">
            <span className="score-mid" />
            <span className={`score-fill ${score >= 0 ? 'pos' : 'neg'}`} style={score >= 0 ? { left: '50%', width: `${scorePct - 50}%` } : { left: `${scorePct}%`, width: `${50 - scorePct}%` }} />
          </span>
          <span className="num">
            {score > 0 ? '+' : ''}
            {score}
          </span>
        </div>
      </Tip>
      <SubTabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'summary' && (
        <>
          {war.join && (
            <div className="war-join">
              {war.join.blocked ? (
                <span className="small quiet">Entrar nesta guerra: {war.join.blocked}</span>
              ) : (
                <>
                  <button className="btn small primary" data-primary onClick={() => void g.act({ type: 'war.join', war: war.id, side: war.join!.side })}>
                    <Icon name="war" /> Entrar na guerra ao lado de {war.join.leaderName}
                  </button>
                  <Info tip={`Por ${war.join.why}. Suas tropas entram nas frentes; a paz segue as regras da guerra.`} />
                </>
              )}
            </div>
          )}
          {!war.playerSide && <InterveneBox war={war} />}
          <UltimatumBanner flow={war.flow} />
          {war.playerSide && <ExhaustionBox flow={war.flow} />}
          {mine && <MobilizeLever flow={war.flow} />}
          {mine && <CivilTalksBox war={war} />}
        </>
      )}
      {tab === 'fronts' && (
        <div className="fronts">
          {fronts.map((f, i) => (
            <Accordion
              key={f.id}
              open={i === 0}
              summary={
                <span className="front-head">
                  <b>{f.name}</b>
                  {f.naval && <span className="tag">naval</span>}
                  {!f.mine && <span className="small quiet">aliado</span>}
                  <span className={`forecast ${forecastTone(f)}`}>{f.forecast}</span>
                </span>
              }
            >
              <FrontCard war={war} f={f} interactive={mine && (f.mine || f.support)} />
            </Accordion>
          ))}
          {war.fronts.length === 0 && <p className="quiet small">Sem frentes terrestres ativas.</p>}
          {mine && war.fronts.some((f) => f.mine) && <PostureHelp />}
        </div>
      )}
      {tab === 'conduct' && mine && <ConductBox warId={war.id} />}
      {tab === 'peace' && mine && (
        <>
          <UltimatumBanner flow={war.flow} />
          <PeaceBox war={war} />
        </>
      )}
      {tab === 'sides' && mine && <CallAllies war={war} />}
      {tab === 'sides' && (
        <div className="war-sides">
          {[
            { label: 'Atacantes', list: war.attackers },
            { label: 'Defensores', list: war.defenders },
          ].map((side) => (
            <div key={side.label}>
              <span className="eyebrow">{side.label}</span>
              <ul className="plain">
                {side.list.map((x) => (
                  <li key={x.id}>
                    <button className="link" onClick={() => g.setPanel({ kind: 'state', id: x.id })}>
                      <FlagStack ids={[x.id]} /> {x.name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

const forecastTone = (f: FrontV) => (f.forecast.includes('vantagem') && !f.forecast.includes('des') ? 'good' : f.forecast === 'equilíbrio' ? 'neutral' : 'bad');

function FrontCard({ war, f, interactive }: { war: WarV; f: FrontV; interactive: boolean }) {
  const g = useGame();
  const fl = war.flow.fronts[f.id];
  const [share, setShare] = useState(fl?.weight ?? 1);
  useEffect(() => setShare(fl?.weight ?? 1), [fl?.weight]);
  const r = f.last;
  const iAmAtt = war.playerSide === 'att';
  const myF = r ? (iAmAtt ? r.attackerForce : r.defenderForce) : 0;
  const thF = r ? (iAmAtt ? r.defenderForce : r.attackerForce) : 0;
  const ratio = myF + thF > 0 ? myF / (myF + thF) : 0.5;
  const commitShare = (v: number) => g.act({ type: 'war.front', warId: war.id, frontId: f.id, share: v }, { quiet: true });
  return (
    <div className="front">
      <p className="small quiet">
        {f.attacker} ataca {f.defender} · {f.provinces} províncias na linha
      </p>
      {(f.attackerAllies.length > 0 || f.defenderAllies.length > 0) && (
        <p className="small front-allies">
          {f.attackerAllies.length > 0 && <span>Com {f.attacker}: {f.attackerAllies.map((x) => `${x.name} (${n0(x.troops)} mil)`).join(', ')}. </span>}
          {f.defenderAllies.length > 0 && <span>Com {f.defender}: {f.defenderAllies.map((x) => `${x.name} (${n0(x.troops)} mil)`).join(', ')}.</span>}
        </p>
      )}
      {r && (
        <Tip
          tip={
            <span className="bd-pair">
              <Breakdown title={`${war.playerSide ? 'Nossa força' : f.attacker} ${n0(iAmAtt || !war.playerSide ? r.attackerForce : r.defenderForce)}`} rows={iAmAtt || !war.playerSide ? r.attackerBreakdown : r.defenderBreakdown} multiplier />
              <Breakdown title={`${war.playerSide ? 'Inimigo' : f.defender} ${n0(iAmAtt || !war.playerSide ? r.defenderForce : r.attackerForce)}`} rows={iAmAtt || !war.playerSide ? r.defenderBreakdown : r.attackerBreakdown} multiplier />
              <span className="bd-note">
                Tropas em milhares; os demais são multiplicadores. Sorte do mês ×{r.noise.toFixed(2)}.
                {r.cap && (r.cap.attCapped || r.cap.defCapped) ? ` A linha comporta ${n0(r.cap.attCapped ? r.cap.att : r.cap.def)} mil por lado${r.cap.attCapped && r.cap.defCapped ? '' : ` (${r.cap.attCapped ? f.attacker : f.defender} bate no teto; o resto fica na reserva)`}.` : ''}
              </span>
            </span>
          }
        >
          <span className="force">
            <span className="force-bar">
              <span className="mine" style={{ width: `${(war.playerSide ? ratio : r.attackerForce / Math.max(1, r.attackerForce + r.defenderForce)) * 100}%` }} />
            </span>
            <span className="small num">
              {n0(war.playerSide ? myF : r.attackerForce)} × {n0(war.playerSide ? thF : r.defenderForce)}
            </span>
          </span>
        </Tip>
      )}
      {interactive ? (
        <div className="front-orders">
          {f.support ? (
            <span className="small quiet">Postura do aliado que comanda a frente: {POSTURE_PT[f.posture] ?? f.posture}</span>
          ) : (
          <label>
            <span className="small">Postura</span>
            <select value={f.posture} onChange={(e) => g.act({ type: 'war.front', warId: war.id, frontId: f.id, posture: e.target.value as FrontPosture })}>
              {(['attack', 'hold', 'siege', 'raid'] as const).map((p) => (
                <option key={p} value={p} title={POSTURE_HELP_SHORT[p]}>
                  {POSTURE_PT[p]}
                </option>
              ))}
            </select>
          </label>
          )}
          <label className="grow">
            <span className="small">Peso desta frente{fl && !fl.ordered ? ' (automático)' : ''}</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={share}
              onChange={(e) => setShare(Number(e.target.value))}
              onPointerUp={(e) => commitShare(Number((e.target as HTMLInputElement).value))}
              onKeyUp={(e) => commitShare(Number((e.target as HTMLInputElement).value))}
            />
          </label>
        </div>
      ) : (
        <p className="small">Postura: {POSTURE_PT[f.posture] ?? f.posture}</p>
      )}
      {interactive && fl && (
        <span className="small wf-share">
          Recebe <b>{fl.pct}% do exército</b> (≈ {n0(fl.troops)} mil). {POSTURE_PT[f.posture] ?? f.posture}: {fl.postureFx}.
        </span>
      )}
      {fl?.stalled && f.mine && <span className="small neg">Frente parada: os dois lados estão em Manter, e ninguém avança.</span>}
    </div>
  );
}

const POSTURE_HELP_SHORT: Record<string, string> = { attack: 'força ×1,0', hold: 'defende ×1,15, ataca ×0,8', siege: 'força ×0,9; cercos 2× mais rápidos', raid: 'força ×0,65; baixas do inimigo +30%' };

type Pick = Record<string, PeaceTerm>;
const LIMIT_KINDS: string[] = ['limit_army', 'limit_navy', 'demilitarize', 'reparations'];
export const keyOf = (t: PeaceTerm) => (t.kind === 'province' ? `p:${t.province}` : t.kind === 'liberate' ? `l:${t.nation}` : t.kind === 'reform' ? `r:${t.reform}` : t.kind === 'annex' ? `a:${t.state}` : t.kind === 'restore' ? `g:${t.state}` : t.kind);

/**
 * The peace table's state and rules, shared by the list (PeaceBox) and the map (PeaceMapDock): the draft lives in the
 * game context, so terms picked on the map show in the list and back.
 */
export function usePeaceTable(war: WarV | undefined) {
  const g = useGame();
  const opt = war?.peace;
  const sug = war?.suggestedTerms;
  const wid = war?.id ?? '';
  const me = g.views.top.player;
  const d = g.peaceDrafts[wid] ?? EMPTY_DRAFT;
  const { pick, to, mode } = d;
  const setPick = (f: (p: Pick) => Pick) => g.setPeaceDraft(wid, (x) => ({ ...x, pick: f(x.pick) }));
  const setTo = (f: (t: Record<string, string>) => Record<string, string>) => g.setPeaceDraft(wid, (x) => ({ ...x, to: f(x.to) }));
  const setMode = (m: 'coalition' | 'separate') => g.setPeaceDraft(wid, (x) => ({ ...x, pick: {}, to: {}, mode: m }));
  const [sending, setSending] = useState(false);
  const [verdict, setVerdict] = useState<{ leader: { ok: boolean; reason: string } | null; enemy: { accept: boolean; reason: string }; revanchism?: { name: string; value: number } } | null>(null);
  const pickKey = Object.keys(pick).sort().join(',') + JSON.stringify(to) + mode;
  // a member cannot keep land it cannot hold: by default such a province goes to the side leader
  const defTo = (pid: string) => (opt && !opt.isLeader && !opt.provinces.find((p) => p.id === pid)?.holdable ? opt.leader.id : me);
  const separate = !!opt && mode === 'separate' && !opt.isLeader;
  const terms = Object.values(pick).map((t) => (t.kind === 'province' ? { ...t, to: separate ? me : (to[t.province] ?? defTo(t.province)) } : t));
  useEffect(() => {
    if (!wid || !terms.length) return setVerdict(null);
    g.engine.peacePreview(wid, terms, mode).then((v) => setVerdict(v ? { leader: v.leader, enemy: v.enemy, revanchism: v.revanchism } : null));
  }, [wid, pickKey, g.rev]);
  const costOf = (t: PeaceTerm): number => {
    if (!opt) return 0;
    if (t.kind === 'province') return opt.provinces.find((p) => p.id === t.province)?.cost ?? 0;
    if (t.kind === 'indemnity') return opt.indemnity?.cost ?? 0;
    if (t.kind === 'debt_transfer') return opt.debtTransfer?.cost ?? 0;
    if (t.kind === 'humiliate') return opt.humiliate?.cost ?? 0;
    if (t.kind === 'vassalize') return opt.vassalize?.cost ?? 0;
    if (t.kind === 'liberate') return opt.liberate.find((l) => l.nation === t.nation)?.cost ?? 0;
    if (t.kind === 'reform') return opt.reforms.find((r) => r.reform === t.reform)?.cost ?? 0;
    if (t.kind === 'annex') return opt.annex.find((a) => a.state === t.state)?.cost ?? 0;
    if (t.kind === 'restore') return opt.restore?.find((r) => r.state === t.state)?.cost ?? 0;
    // spec 0.10.0 gue-4/col-1: the limits by length (and share or percentage), the unequal treaty by its depth
    if (t.kind === 'limit_army' || t.kind === 'limit_navy' || t.kind === 'demilitarize' || t.kind === 'reparations') {
      const l = opt.limits?.find((x) => x.kind === t.kind);
      const c = l?.costs.find((x) => x.years === t.years);
      if (!l || !c) return 0;
      if (t.kind === 'limit_army' && t.share === 0.25) return c.harsh ?? c.cost;
      if (t.kind === 'reparations') return c.cost + (l.perPct ?? 0) * (t.pct - 2);
      return c.cost;
    }
    if (t.kind === 'unequal') return t.extraterritoriality ? (opt.unequal?.full ?? 0) : (opt.unequal?.cost ?? 0);
    return 0;
  };
  // in a separate peace the indemnity is scaled by the member's weight, like its budget
  const total = opt ? terms.reduce((a, t) => a + (separate && (t.kind === 'indemnity' || t.kind === 'debt_transfer') ? Math.round(costOf(t) * opt.share) : costOf(t)), 0) : 0;
  const budget = opt ? Math.max(0, separate ? opt.separateBudget : opt.budget) : 0;
  const fits = total <= budget;
  const toggle = (t: PeaceTerm) =>
    setPick((p) => {
      const k = keyOf(t);
      const n = { ...p };
      if (n[k]) delete n[k];
      else n[k] = t;
      return n;
    });
  const has = (t: PeaceTerm) => !!pick[keyOf(t)];
  /** spec 0.14.0 geo-2: a region whole — every province of it the enemy has; in a separate peace, only those you can hold */
  const regionPids = (rid: string) => (opt?.regions.find((r) => r.id === rid)?.provinces ?? []).filter((pid) => !(separate && !opt?.provinces.find((p) => p.id === pid)?.holdable));
  const hasRegion = (rid: string) => regionPids(rid).length > 0 && regionPids(rid).every((pid) => !!pick[`p:${pid}`]);
  const toggleRegion = (rid: string) =>
    setPick((p) => {
      const n = { ...p };
      const all = regionPids(rid);
      const on = all.every((pid) => n[`p:${pid}`]);
      for (const pid of all) {
        if (on) delete n[`p:${pid}`];
        else n[`p:${pid}`] = { kind: 'province', province: pid, to: me };
      }
      return n;
    });
  /** the term picked under this key (the length, share or depth the player set), else `t` */
  const picked = <T extends PeaceTerm>(t: T): T => (pick[keyOf(t)] as T | undefined) ?? t;
  const setTerm = (t: PeaceTerm) => setPick((p) => (p[keyOf(t)] ? { ...p, [keyOf(t)]: t } : p));
  const useSuggestion = () => {
    const n: Pick = {};
    for (const t of (sug?.terms ?? []) as PeaceTerm[]) if (t.kind !== 'white_peace') n[keyOf(t.kind === 'province' ? { ...t, to: me } : t)] = t.kind === 'province' ? { ...t, to: me } : t;
    setPick(() => n);
  };
  const clear = () => setPick(() => ({}));
  const send = async (ts: PeaceTerm[]) => {
    setSending(true);
    try {
      const r = await g.act({ type: 'peace.propose', warId: wid, terms: ts, mode: opt?.isLeader ? undefined : mode });
      if (r.ok) clear();
      return r;
    } finally {
      setSending(false);
    }
  };
  return { opt, sug, me, pick, setPick, to, setTo, mode, setMode, separate, terms, total, budget, fits, toggle, has, picked, setTerm, useSuggestion, clear, send, sending, verdict, defTo, costOf, hasRegion, toggleRegion, regionPids };
}

/** Peace table (docs/03 § 6.6): pick terms, see their cost against the war score the enemy will honour. */
function PeaceBox({ war }: { war: WarV }) {
  const g = useGame();
  const P = usePeaceTable(war);
  const { opt, sug, me, to, setTo, mode, setMode, separate, terms, total, budget, fits, toggle, has, picked, setTerm, costOf, useSuggestion, clear, send, sending, verdict, defTo, hasRegion, toggleRegion, regionPids } = P;
  const [showAll, setShowAll] = useState(false);
  const dir = g.peaceDrafts[war.id]?.dir ?? 'demand';
  const setDir = (d: 'demand' | 'offer') => g.setPeaceDraft(war.id, (x) => ({ ...x, dir: d }));
  // war-9: the terms that fulfil the declared goal come pre-marked (once, on a fresh table)
  useEffect(() => {
    const goal = war.peace?.goal;
    if (!goal?.terms.length || g.peaceDrafts[war.id]) return;
    g.setPeaceDraft(war.id, (x) => ({ ...x, pick: Object.fromEntries(goal.terms.map((t) => [keyOf(t), t])) }));
  }, [war.id, war.peace?.goal?.terms.length]);
  const [talks, setTalks] = useState(false);
  if (!opt) return null;
  const wp = war.flow.whitePeace;
  // spec 0.10.0 gue-7: the same draft, negotiated face to face with the enemy's envoy
  const talkSeg = (
    <div className="seg wf-dir" role="tablist" aria-label="Como negociar">
      <button role="tab" aria-selected={!talks} className={!talks ? 'on' : ''} onClick={() => setTalks(false)}>
        Mesa de paz
      </button>
      <button role="tab" aria-selected={talks} className={talks ? 'on' : ''} onClick={() => setTalks(true)}>
        Audiência com o enviado
      </button>
    </div>
  );
  if (talks)
    return (
      <div className="peace">
        {talkSeg}
        <PeaceTalks war={war} />
      </div>
    );
  const provs = showAll ? opt.provinces : opt.provinces.filter((p) => p.occupied || p.claim || p.border).slice(0, 24);
  const hidden = opt.provinces.length - provs.length;
  const row = (t: PeaceTerm, label: ReactNode, cost: number, note?: string, disabled?: boolean, base?: number, extra?: ReactNode) => (
    <li key={keyOf(t)} className={extra ? 'term-limit' : undefined}>
      <label className={`term ${has(t) ? 'on' : ''} ${disabled ? 'off' : ''}`}>
        <input type="checkbox" checked={has(t)} disabled={disabled} onChange={() => toggle(t)} />
        <span className="term-label">
          <Icon name={t.kind} /> {label}
          {note && <span className="small quiet"> · {note}</span>}
          {base !== undefined && <span className="tag wf-goal-tag">objetivo −{Math.round((1 - (opt.goal?.discount ?? 0.75)) * 100)}%</span>}
        </span>
        <span className="term-cost">
          {base !== undefined && base !== cost && <s className="quiet">{base}</s>} {cost}
        </span>
      </label>
      {extra && <span className="term-opts">{extra}</span>}
    </li>
  );
  return (
    <div className="peace">
      {!separate && talkSeg}
      <h4>Mesa de paz</h4>
      {war.flow.offer && (
        <div className="seg wf-dir" role="tablist">
          <button className={dir === 'demand' ? 'on' : ''} onClick={() => setDir('demand')}>
            Exigir
          </button>
          <button className={dir === 'offer' ? 'on' : ''} onClick={() => setDir('offer')}>
            Oferecer
          </button>
        </div>
      )}
      {dir === 'offer' ? (
        <OfferTable war={war} />
      ) : (
        <>
      {opt.goal && (
        <p className="small">
          Seu objetivo: <b>{opt.goal.label}</b>. Termos do objetivo custam {Math.round((1 - opt.goal.discount) * 100)}% menos.
        </p>
      )}
      {opt.provinces.length > 0 && (
        <button className="btn small peace-map-btn" onClick={() => g.setPeaceMap(war.id)}>
          <Icon name="map" /> Escolher as províncias no mapa
        </button>
      )}
      {!opt.isLeader && (
        <div className="seg peace-mode" role="tablist">
          <button className={mode === 'coalition' ? 'on' : ''} onClick={() => setMode('coalition')}>
            Pela coalizão
          </button>
          <button className={mode === 'separate' ? 'on' : ''} onClick={() => setMode('separate')}>
            Paz separada
          </button>
        </div>
      )}
      {!opt.isLeader && (
        <p className="small">
          {separate ? (
            <>
              Só você sai da guerra; {opt.leader.name} e os demais seguem lutando e não vão gostar. Seu peso na coalizão é <b>{Math.round(opt.share * 100)}%</b>, e é isso que você pode cobrar: províncias e uma parte da indenização.
            </>
          ) : (
            <>
              A paz encerra a guerra para todos, e quem lidera o seu lado, <b>{opt.leader.name}</b>, precisa concordar: ele quer a parte dele dos ganhos (indenização, prestígio e províncias destinadas a ele).
            </>
          )}
        </p>
      )}
      <p className="small quiet">
        Cada exigência custa pontos de placar. {opt.enemies.map((e) => e.name).join(', ')} aceita{opt.enemies.length > 1 ? 'm' : ''} se o total couber em <b>{budget}</b>
        {opt.budget > opt.score ? ' (o inimigo está exausto e cede um pouco mais)' : ''}. Terras não ocupadas custam 50% mais; capitais, o dobro.
      </p>
      <div className={`peace-meter ${fits ? '' : 'over'}`} aria-label={`Custo ${total} de ${budget}`}>
        <span style={{ width: `${Math.min(100, budget ? (total / budget) * 100 : total ? 100 : 0)}%` }} />
      </div>
      <p className={`small ${fits ? '' : 'neg'}`}>
        Exigências: {total} de {budget}
        {!fits && ' — será recusado'}
      </p>
      {total > 0 && opt.grievancePerCost > 0 && (
        <p className="small quiet">
          Deixa rancor de {Math.round(total * opt.grievancePerCost)} em {opt.enemies.map((e) => e.name).join(', ')} por {opt.grievanceYears} anos: a relação cai agora e demora a voltar.
        </p>
      )}
      {verdict && (
        <p className="small peace-verdict">
          {verdict.leader?.reason && (
            <span className={verdict.leader.ok ? 'pos' : 'neg'}>
              <Icon name={verdict.leader.ok ? 'done' : 'break'} /> {verdict.leader.reason}.{' '}
            </span>
          )}
          <span className={verdict.enemy.accept ? 'pos' : 'neg'}>
            <Icon name={verdict.enemy.accept ? 'done' : 'break'} /> {verdict.enemy.reason}.
          </span>
          {verdict.revanchism && (
            <span className="neg">
              {' '}
              {verdict.revanchism.name}: revanchismo +{verdict.revanchism.value}{' '}
              <Info tip="Paz dura, limites, reparações e núcleos perdidos alimentam a vontade de revanche contra você. Cai 2 por ano; acima de 60, o perdedor rearma em segredo." label="Sobre o revanchismo" />
            </span>
          )}
        </p>
      )}
      <div className="terms-scroll">
        <Accordion open summary={<b>Dinheiro e prestígio</b>}>
        <ul className="terms">
          {opt.indemnity &&
            row(
              { kind: 'indemnity' },
              'Indenização de guerra',
              separate ? Math.round(opt.indemnity.cost * opt.share) : opt.indemnity.cost,
              separate ? `≈ ${n0(opt.indemnity.amount * opt.share)} para o seu tesouro` : opt.isLeader ? `≈ ${n0(opt.indemnity.amount)} para o seu tesouro` : `≈ ${n0(opt.indemnity.amount)} para ${opt.leader.name}`,
            )}
          {opt.debtTransfer &&
            row(
              { kind: 'debt_transfer' },
              'Assumir dívida',
              separate ? Math.round(opt.debtTransfer.cost * opt.share) : opt.debtTransfer.cost,
              separate ? `o inimigo assume ≈ ${n0(opt.debtTransfer.amount * opt.share)} da sua dívida` : `o inimigo assume ≈ ${n0(opt.debtTransfer.amount)} da dívida ${opt.isLeader ? 'sua' : `de ${opt.leader.name}`}`,
            )}
          {opt.humiliate && !separate && row({ kind: 'humiliate' }, 'Humilhação', opt.humiliate.cost, `+${opt.humiliate.prestige} de prestígio`, false, opt.humiliate.goal ? opt.humiliate.base : undefined)}
          {opt.vassalize && !separate && row({ kind: 'vassalize' }, 'Vassalização', opt.vassalize.cost, 'passa a seguir sua política externa', false, opt.vassalize.goal ? opt.vassalize.base : undefined)}
          {!separate && (opt.restore ?? []).map((r) => row({ kind: 'restore', state: r.state }, `Restaurar o governo de ${r.name}`, r.cost, `${r.government} de volta, deposto há ${r.years} ano(s)`))}
        </ul>
        </Accordion>
        {opt.regions.length > 0 && (
          <Accordion open={opt.regions.some((r) => hasRegion(r.id))} summary={<b>Regiões inteiras ({opt.regions.length})</b>}>
            <ul className="terms">
              {opt.regions.map((r) => {
                const n = regionPids(r.id).length;
                const left = r.provinces.length - n;
                return (
                  <li key={r.id}>
                    <label className={`term ${hasRegion(r.id) ? 'on' : ''} ${n === 0 ? 'off' : ''}`}>
                      <input type="checkbox" checked={hasRegion(r.id)} disabled={n === 0} onChange={() => toggleRegion(r.id)} />
                      <span className="term-label">
                        <Icon name="province" /> {r.name}
                        <span className="small quiet">
                          {' '}
                          · {n} de {r.provinces.length} províncias{r.occupied ? `, ${r.occupied} ocupadas` : ''}
                          {left > 0 ? ` · ${left} longe demais para você manter` : ''}
                        </span>
                      </span>
                      <span className="term-cost">{regionPids(r.id).reduce((t, pid) => t + (opt.provinces.find((p) => p.id === pid)?.cost ?? 0), 0)}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </Accordion>
        )}
        {opt.provinces.length > 0 && (
          <Accordion open={provs.some((p) => has({ kind: 'province', province: p.id, to: me }))} summary={<b>Províncias ({opt.provinces.length})</b>}>
            <ul className="terms">
              {provs.map((p) =>
                row(
                  { kind: 'province', province: p.id, to: me },
                  <>
                    {p.name}
                    {opt.enemies.length > 1 && <span className="small quiet"> ({p.ownerName})</span>}
                    {!separate && opt.side.length > 1 && has({ kind: 'province', province: p.id, to: me }) && (
                      <select className="term-to" value={to[p.id] ?? defTo(p.id)} onClick={(e) => e.stopPropagation()} onChange={(e) => setTo((x) => ({ ...x, [p.id]: e.target.value }))} aria-label={`Quem recebe ${p.name}`}>
                        {opt.side.filter((m) => m.id !== me || p.holdable || opt.isLeader).map((m) => (
                          <option key={m.id} value={m.id}>
                            para {m.id === me ? 'você' : m.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </>,
                  p.cost,
                  [p.occupied ? 'ocupada' : 'não ocupada', p.capital ? 'capital' : '', p.claim ? 'reivindicada' : '', p.border && !p.occupied ? 'fronteira' : '', !p.holdable && !opt.isLeader ? 'longe demais para você manter' : ''].filter(Boolean).join(', '),
                  separate && !p.holdable,
                  p.goal ? p.base : undefined,
                ),
              )}
            </ul>
            {hidden > 0 && !showAll && (
              <button className="link small" onClick={() => setShowAll(true)}>
                Mostrar todas as {opt.provinces.length} províncias
              </button>
            )}
          </Accordion>
        )}
        {opt.annex.length > 0 && !separate && (
          <Accordion summary={<b>Anexação total</b>}>
            <ul className="terms">
              {opt.annex.map((a) =>
                row(
                  { kind: 'annex', state: a.state },
                  <>Anexar {a.name} inteiro</>,
                  a.cost,
                  a.blocked ? `${a.blocked}` : `infâmia +${a.infamy}; as potências reagem e a resistência nacional nasce forte`,
                  !!a.blocked,
                ),
              )}
            </ul>
          </Accordion>
        )}
        {(opt.limits.length > 0 || opt.unequal) && !separate && (
          <Accordion open={terms.some((t) => LIMIT_KINDS.includes(t.kind) || t.kind === 'unequal')} summary={<b>Limites e tratados</b>}>
            <ul className="terms">
              {opt.limits.map((l) => {
                const base = { limit_army: { kind: 'limit_army', share: 0.5, years: 10 }, limit_navy: { kind: 'limit_navy', years: 10 }, demilitarize: { kind: 'demilitarize', years: 10 }, reparations: { kind: 'reparations', pct: 2, years: 10 } }[l.kind] as Extract<PeaceTerm, { years: number }>;
                const t = picked(base);
                return row(
                  t,
                  l.label,
                  costOf(t),
                  l.note,
                  false,
                  undefined,
                  <>
                      <select aria-label={`Duração: ${l.label}`} value={t.years} onChange={(e) => setTerm({ ...t, years: Number(e.target.value) as 10 | 15 | 20 })}>
                        {l.costs.map((c) => (
                          <option key={c.years} value={c.years}>
                            {c.years} anos
                          </option>
                        ))}
                      </select>
                      {t.kind === 'limit_army' && (
                        <select aria-label="Teto do exército" value={t.share} onChange={(e) => setTerm({ ...t, share: Number(e.target.value) as 0.25 | 0.5 })}>
                          <option value={0.5}>metade</option>
                          <option value={0.25}>um quarto</option>
                        </select>
                      )}
                      {t.kind === 'reparations' && (
                        <select aria-label="Reparações por ano" value={t.pct} onChange={(e) => setTerm({ ...t, pct: Number(e.target.value) })}>
                          {[1, 2, 3, 4, 5].map((x) => (
                            <option key={x} value={x}>
                              {x}% do PIB
                            </option>
                          ))}
                        </select>
                      )}
                    </>,
                );
              })}
              {opt.unequal &&
                (() => {
                  const t = picked<Extract<PeaceTerm, { kind: 'unequal' }>>({ kind: 'unequal', ports: opt.unequal.ports, tariffCap: true });
                  return row(t, 'Tratado desigual', costOf(t), `portos de tratado em ${opt.unequal.candidates.join(' e ')}; a tarifa fica no mínimo`, false, undefined, <>
                        <select aria-label="Termos do tratado desigual" value={t.extraterritoriality ? 'full' : 'ports'} onChange={(e) => setTerm(e.target.value === 'full' ? { ...t, extraterritoriality: true, indemnity: true } : { kind: 'unequal', ports: t.ports, tariffCap: true })}>
                          <option value="ports">portos e tarifa</option>
                          <option value="full">com extraterritorialidade e indenização</option>
                        </select>
                      </>);
                })()}
            </ul>
          </Accordion>
        )}
        {(opt.liberate.length > 0 || opt.reforms.length > 0) && !separate && (
          <Accordion summary={<b>Imposições</b>}>
            <ul className="terms">
              {opt.liberate.map((l) => row({ kind: 'liberate', nation: l.nation }, `Libertar ${l.name}`, l.cost, `${l.provinces} províncias viram Estado independente`))}
              {opt.reforms.map((r) => row({ kind: 'reform', reform: r.reform }, `Impor: ${r.name}`, r.cost))}
            </ul>
          </Accordion>
        )}
      </div>
      <StickyFooter>
        <button className="btn small primary" data-primary disabled={!terms.length || sending} onClick={() => void send(terms)}>
          {separate ? 'Propor paz separada' : 'Propor'} {terms.length ? `${terms.length} termo${terms.length > 1 ? 's' : ''}` : 'termos'}
        </button>
        {sug && sug.terms.length > 0 && !separate && (
          <button className="btn small ghost" onClick={useSuggestion} title={sug.text}>
            Usar sugestão ({sug.cost})
          </button>
        )}
        <button className="btn small ghost" disabled={sending} onClick={() => void send([{ kind: 'white_peace' }])}>
          {separate ? 'Sair com paz branca' : 'Paz branca'}
        </button>
        {terms.length > 0 && (
          <button className="link small" onClick={clear}>
            Limpar
          </button>
        )}
      </StickyFooter>
      {wp && !separate && (
        <p className="small quiet wf-white">
          Paz branca: <span className={wp.enemy.accept && (!wp.leader || wp.leader.ok) ? 'pos' : 'neg'}>{wp.enemy.accept && (!wp.leader || wp.leader.ok) ? 'aceita' : 'recusada'}</span>. {wp.enemy.reason}.{wp.leader && !wp.leader.ok ? ` ${wp.leader.reason}.` : ''}
        </p>
      )}
        </>
      )}
    </div>
  );
}
