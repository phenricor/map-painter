// The old peace table's draft and rules (docs/03 § 6.6), kept for the envoy's audience (PeaceTalks) and the peace map
// (PeaceMap); the war page's Paz tab (spec 0.18.0 ui-5) builds its own proposal per enemy.
import { useEffect, useState } from 'react';
import type { PeaceTerm } from '@mp/shared';
import { EMPTY_DRAFT, useGame } from '../game/GameContext';
import type { WarV } from '../game/types';

type Pick = Record<string, PeaceTerm>;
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
      const r = await g.act({ type: 'peace.propose', warId: wid, terms: ts });
      if (r.ok) clear();
      return r;
    } finally {
      setSending(false);
    }
  };
  return { opt, sug, me, pick, setPick, to, setTo, mode, setMode, separate, terms, total, budget, fits, toggle, has, picked, setTerm, useSuggestion, clear, send, sending, verdict, defTo, costOf, hasRegion, toggleRegion, regionPids };
}

