// The peace table on the map (docs/DECISIONS "Paz no mapa"): the provinces at stake are coloured on the map, a tap
// picks one and a card at the bottom says what it costs and demands it; the rest of the terms are quick chips. The
// draft is the same one the list in the war panel edits (GameContext.peaceDrafts), so both views stay in step.
import { useMemo, useState } from 'react';
import type { PeaceTerm } from '@mp/shared';
import { useGame } from '../game/GameContext';
import type { WarV } from '../game/types';
import { DARK, LIGHT, mix, type MapPalette } from '../lib/color';
import { n0 } from '../lib/format';
import { keyOf, usePeaceTable } from './peaceTable';
import { Icon } from './icons';

type Table = ReturnType<typeof usePeaceTable>;

/** everything the map needs while the peace table is open on it; null when it is not */
export function usePeaceMap() {
  const g = useGame();
  const war = g.peaceMap ? g.views.wars.find((w) => w.id === g.peaceMap) : undefined;
  const T = usePeaceTable(war);
  const [focus, setFocus] = useState<string | null>(null);
  const P: MapPalette = g.dark ? DARK : LIGHT;
  const opt = T.opt;
  const offered = useMemo(() => new Map((opt?.provinces ?? []).map((p) => [p.id, p])), [opt]);
  const picked = Object.values(T.pick)
    .filter((t): t is Extract<PeaceTerm, { kind: 'province' }> => t.kind === 'province')
    .map((t) => t.province);
  const pickedKey = picked.slice().sort().join(',');
  const enemies = useMemo(() => new Set((opt?.enemies ?? []).map((e) => e.id)), [opt]);
  const owner = g.views.map.owner;
  const fill = useMemo(() => {
    if (!opt) return undefined;
    const on = new Set(pickedKey ? pickedKey.split(',') : []);
    const faded = P.tint(mix(P.land, P.paper, 0.55));
    const enemyLand = P.tint(mix(P.war, P.paper, 0.78));
    return (id: string): string => {
      if (on.has(id)) return P.tint(P.gilt);
      const p = offered.get(id);
      if (p) {
        if (!p.holdable && !opt.isLeader) return P.tint(mix(P.ink, P.paper, 0.62));
        return P.tint(p.occupied ? mix(P.war, P.land, 0.15) : mix(P.war, P.paper, 0.5));
      }
      if (owner[id] === T.me) return P.tint(mix(P.good, P.paper, 0.35));
      return enemies.has(owner[id]) ? enemyLand : faded;
    };
  }, [opt, offered, enemies, owner, pickedKey, T.me, P]);
  if (!war || !opt) return null;
  const focusIds = { key: war.id, ids: opt.provinces.map((p) => p.id) };
  return { war, T, fill, highlight: picked, focusIds, focus, setFocus };
}

export function PeaceMapDock({ war, T, focus, setFocus }: { war: WarV; T: Table; focus: string | null; setFocus: (id: string | null) => void }) {
  const g = useGame();
  const { opt, sug, me, to, setTo, separate, terms, total, budget, fits, toggle, has, useSuggestion, clear, send, sending, verdict, defTo, costOf } = T;
  const [msg, setMsg] = useState<string | null>(null);
  if (!opt) return null;
  const exit = () => {
    g.setPeaceMap(null);
    g.setPanel({ kind: 'war', id: war.id });
  };
  const p = focus ? opt.provinces.find((x) => x.id === focus) : undefined;
  const focusName = focus && !p ? (g.views.map.states[g.views.map.owner[focus]]?.name ?? '') : '';
  const provTerm = (id: string): PeaceTerm => ({ kind: 'province', province: id, to: me });
  const chosen = terms.map((t) => ({ t, label: label(t, opt), cost: separate && (t.kind === 'indemnity' || t.kind === 'debt_transfer') ? Math.round(costOf(t) * opt.share) : costOf(t) }));
  const quick: { t: PeaceTerm; label: string; cost: number }[] = [];
  if (opt.indemnity) quick.push({ t: { kind: 'indemnity' }, label: 'Indenização', cost: separate ? Math.round(opt.indemnity.cost * opt.share) : opt.indemnity.cost });
  if (opt.debtTransfer) quick.push({ t: { kind: 'debt_transfer' }, label: 'Assumir dívida', cost: separate ? Math.round(opt.debtTransfer.cost * opt.share) : opt.debtTransfer.cost });
  if (opt.humiliate && !separate) quick.push({ t: { kind: 'humiliate' }, label: 'Humilhar', cost: opt.humiliate.cost });
  if (opt.vassalize && !separate) quick.push({ t: { kind: 'vassalize' }, label: 'Vassalizar', cost: opt.vassalize.cost });
  if (!separate) for (const l of opt.liberate) quick.push({ t: { kind: 'liberate', nation: l.nation }, label: `Libertar ${l.name}`, cost: l.cost });
  if (!separate) for (const r of opt.reforms) quick.push({ t: { kind: 'reform', reform: r.reform }, label: `Impor: ${r.name}`, cost: r.cost });
  const propose = async () => {
    const r = await send(terms);
    if (r.ok) {
      setMsg(null);
      exit();
    } else setMsg(r.text || 'A proposta não foi aceita.');
  };
  const enemyNames = opt.enemies.map((e) => e.name).join(', ');
  return (
    <section className="peace-dock" aria-label="Mesa de paz no mapa">
      <header className="pd-head">
        <button className="btn small ghost pd-back" onClick={exit} aria-label="Voltar à lista de termos">
          ‹ Lista
        </button>
        <div>
          <b className="serif">Paz com {enemyNames}</b>
          <span className="small quiet">
            {war.name} · {war.months} meses · toque nas províncias
          </span>
        </div>
      </header>
      {p ? (
        <div className={`pd-card ${has(provTerm(p.id)) ? 'on' : ''}`}>
          <div className="pd-card-head">
            <b>{p.name}</b>
            <span className="small">custa {p.cost} pontos</span>
          </div>
          <span className="small quiet">
            {[opt.enemies.length > 1 ? `de ${p.ownerName}` : '', p.occupied ? 'ocupada' : 'não ocupada (custa 50% mais)', p.capital ? 'capital (custa o dobro)' : '', p.claim ? 'reivindicada' : '', p.border && !p.occupied ? 'na fronteira' : '', !p.holdable && !opt.isLeader ? 'longe demais para você manter' : '']
              .filter(Boolean)
              .join(' · ')}
          </span>
          <div className="row gap wrap">
            <button className={`btn small ${has(provTerm(p.id)) ? 'ghost' : 'primary'}`} disabled={separate && !p.holdable} onClick={() => toggle(provTerm(p.id))}>
              {has(provTerm(p.id)) ? `Retirar ${p.name}` : `Exigir ${p.name}`}
            </button>
            {has(provTerm(p.id)) && !separate && opt.side.length > 1 && (
              <select className="term-to" value={to[p.id] ?? defTo(p.id)} onChange={(e) => setTo((x) => ({ ...x, [p.id]: e.target.value }))} aria-label={`Quem recebe ${p.name}`}>
                {opt.side
                  .filter((m) => m.id !== me || p.holdable || opt.isLeader)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      para {m.id === me ? 'você' : m.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>
      ) : focus ? (
        <div className="pd-card">
          <span className="small">Esta província{focusName ? ` (${focusName})` : ''} não está em jogo nesta paz. As que podem ser exigidas estão em vermelho.</span>
        </div>
      ) : null}
      <div className="pd-legend small" aria-hidden="true">
        <span>
          <i className="sw gilt" />
          exigida
        </span>
        <span>
          <i className="sw occ" />
          ocupada
        </span>
        <span>
          <i className="sw open" />
          não ocupada
        </span>
        {!opt.isLeader && (
          <span>
            <i className="sw far" />
            não dá para manter
          </span>
        )}
      </div>
      <div className="pd-score">
        <span className="small">
          Pontuação de guerra <b className={fits ? '' : 'neg'}>{total} de {budget}</b>
        </span>
        <div className={`peace-meter ${fits ? '' : 'over'}`} aria-label={`Custo ${total} de ${budget}`}>
          <span style={{ width: `${Math.min(100, budget ? (total / budget) * 100 : total ? 100 : 0)}%` }} />
        </div>
      </div>
      {chosen.length > 0 && (
        <div className="pd-chips">
          {chosen.map((c) => (
            <button
              key={keyOf(c.t)}
              className="chip on"
              onClick={() => (c.t.kind === 'province' ? setFocus(c.t.province) : toggle(c.t))}
              aria-label={c.t.kind === 'province' ? `${c.label}: ver no mapa` : `Retirar ${c.label}`}
            >
              {c.label} · {c.cost}
              {c.t.kind !== 'province' && <span aria-hidden="true"> ✕</span>}
            </button>
          ))}
        </div>
      )}
      {quick.some((q) => !has(q.t)) && (
        <div className="pd-chips quick">
          {quick
            .filter((q) => !has(q.t))
            .map((q) => (
              <button key={keyOf(q.t)} className="chip" onClick={() => toggle(q.t)}>
                + {q.label} · {q.cost}
              </button>
            ))}
        </div>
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
        </p>
      )}
      {msg && <p className="small neg">{msg}</p>}
      <div className="row gap wrap pd-actions">
        {sug && sug.terms.length > 0 && !separate && (
          <button className="btn small ghost" onClick={useSuggestion} title={sug.text}>
            Sugestão ({sug.cost})
          </button>
        )}
        {terms.length > 0 && (
          <button className="link small" onClick={clear}>
            Limpar
          </button>
        )}
        <button className="btn primary pd-send" disabled={!terms.length || sending} onClick={() => void propose()}>
          {separate ? 'Propor paz separada' : 'Propor a paz'}
        </button>
      </div>
    </section>
  );
}

function label(t: PeaceTerm, opt: NonNullable<Table['opt']>): string {
  switch (t.kind) {
    case 'province':
      return opt.provinces.find((p) => p.id === t.province)?.name ?? t.province;
    case 'indemnity':
      return opt.indemnity ? `Indenização ≈ ${n0(opt.indemnity.amount)}` : 'Indenização';
    case 'debt_transfer':
      return opt.debtTransfer ? `Assumir dívida ≈ ${n0(opt.debtTransfer.amount)}` : 'Assumir dívida';
    case 'humiliate':
      return 'Humilhação';
    case 'vassalize':
      return 'Vassalização';
    case 'liberate':
      return `Libertar ${opt.liberate.find((l) => l.nation === t.nation)?.name ?? t.nation}`;
    case 'reform':
      return `Impor: ${opt.reforms.find((r) => r.reform === t.reform)?.name ?? t.reform}`;
    case 'annex':
      return `Anexar ${opt.annex.find((a) => a.state === t.state)?.name ?? t.state}`;
    default:
      return 'Paz branca';
  }
}
