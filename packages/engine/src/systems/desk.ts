// The politics desk (docs/03 § 3.7.9): what each political move would do, the paths to the State's agenda and who
// leans to whom. Every preview runs the real action on a shadow copy of the player's state and reports the
// difference, so the gains and losses shown are the ones the engine applies. Pure: the real state is never touched.
import type { GameState, InterestGroup, LawId, PlayerAction, StateId } from '@mp/shared';
import { LAW_IDS, addMonths, formatDatePt } from '@mp/shared';
import { Ctx } from '../ctx';
import { applyAction } from '../tick';
import { billBlocked, lawCooldown, previewLawBill } from './bills';
import { approvalTarget, changeValue, dealMenu, electorateShare, governors, groupSympathy, waitLeft, lawIdeal, lawLevel, lawLevelName, lawMax, lawMin, lawName, lawVeto, lawVote, lawWeight, legalParties, partyVotes, vetoMode } from './factions';
import { coalitionOptions, cabinetName, formCabinet, toSeats } from './parliament';
import { legitimacyBreakdown } from './politics';

export interface Outcome {
  ok: boolean;
  /** the engine's own answer (refusal or result) */
  text: string;
  gains: string[];
  losses: string[];
}
export interface DeskOption {
  key: string;
  label: string;
  /** short result next to the button: "passa 74–26", "· 25" */
  badge?: string;
  tone: 'primary' | 'normal' | 'danger' | 'ghost';
  /** one-click action (validated again when executed) */
  action?: PlayerAction;
  /** opens the internal audience, with a deal on the table */
  audience?: { party?: string; group?: string; ask?: string; offers?: string[] };
  /** opens a detail sheet instead */
  open?: { group?: string; party?: string; law?: LawId };
  outcome?: Outcome;
  /** why it cannot be done now */
  blocked?: string;
  /** what follows ("depois: passa 74–26", "a câmara ainda rejeita 26–74") */
  note?: string;
  /** how this path ranks toward a goal */
  path?: 'best' | 'fast' | 'dead' | 'long';
}
export interface DeskCard {
  id: string;
  kind: 'demand' | 'veto' | 'promise' | 'cabinet' | 'angry';
  title: string;
  text?: string;
  who?: { party?: string; group?: string };
  options: DeskOption[];
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const sign = (n: number) => (n > 0 ? `+${n}` : `−${-n}`);
const MAX_LINES = 9;

/** a short handle for a group in a list: "Barões do café e do açúcar" → "barões" */
export function groupShort(name: string): string {
  const w = name.split(/[\s,]+/).find((x) => x.length > 2) ?? name;
  return w.toLowerCase();
}
function joinPt(xs: string[]): string {
  return xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`;
}

export class Desk {
  readonly ctx: Ctx;
  private readonly mine: string[];
  constructor(
    readonly s: GameState,
    readonly id: StateId,
  ) {
    this.ctx = new Ctx(s);
    this.mine = Object.keys(s.characters).filter((c) => s.characters[c].state === id);
  }
  get st() {
    return this.s.states[this.id];
  }
  get P() {
    return this.st.politics!;
  }

  /** a copy of the world that shares everything the player's politics cannot touch */
  shadow(): GameState {
    const s = this.s;
    const st = s.states[this.id];
    const movements = { ...s.movements };
    for (const mid of st.movements) if (movements[mid]) movements[mid] = structuredClone(movements[mid]);
    const characters = { ...s.characters };
    for (const c of this.mine) characters[c] = structuredClone(characters[c]);
    return {
      ...s,
      meta: { ...s.meta, date: { ...s.meta.date } },
      states: { ...s.states, [this.id]: structuredClone(st) },
      movements,
      characters,
      chronicle: [],
      log: [],
      pendingEvents: [...s.pendingEvents],
      stats: structuredClone(s.stats),
      director: { ...s.director, pendingTriggers: [] },
      worldFlags: { ...s.worldFlags },
      // the year's record (spec 0.20.0) is the real game's: a preview keeps its own
      review: undefined,
    };
  }

  /** run a player action on a shadow; `then` may keep going on the shadow (e.g. vote after a deal) */
  run(a: PlayerAction): { ok: boolean; text: string; after: GameState } {
    const after = this.shadow();
    const r = applyAction(new Ctx(after), a);
    return { ok: r.ok, text: r.text, after };
  }

  outcome(a: PlayerAction): Outcome {
    const r = this.run(a);
    return { ok: r.ok, text: r.text, ...this.diff(r.after) };
  }

  /** nothing was spent: the action was refused before it did anything */
  static refused(o: Outcome): boolean {
    return !o.ok && !o.gains.length && !o.losses.length;
  }

  /** what changed for the player between now and `after`, as Ganha / Perde lines (pt-BR) */
  diff(after: GameState): { gains: string[]; losses: string[] } {
    const id = this.id;
    const c0 = this.ctx;
    const c1 = new Ctx(after);
    const a = this.st;
    const b = after.states[id];
    const A = a.politics!;
    const B = b.politics!;
    const gains: string[] = [];
    const losses: string[] = [];
    // spec 0.11.0: a bill opened is the first thing it does (the law moves only if it passes)
    for (const bl of B.bills ?? []) if (!(A.bills ?? []).some((x) => x.id === bl.id)) gains.push(`pauta aberta ${a.parliament ? 'na câmara' : 'na corte'}: ${bl.title} (votação em ${bl.ends - c1.turn} meses)`);
    const effects: { good: boolean; text: string }[] = [];
    for (const law of LAW_IDS) {
      const x = lawLevel(c0, id, law);
      const y = lawLevel(c1, id, law);
      if (x === y) continue;
      gains.push(`${lawName(law)} → ${lawLevelName(law, y)}`);
      effects.push(...lawEffects(law, x, y));
    }
    if (a.government !== b.government) gains.push(`regime novo`);
    if (A.demand && !B.demand) gains.push(`cumpre a exigência de ${this.whoName(A.demand.by)}`);
    for (const pr of A.promises) if (!B.promises.some((x) => x.to === pr.to && x.law === pr.law && x.dir === pr.dir)) gains.push(`cumpre a promessa a ${this.whoName(pr.to)}`);
    const num = (label: string, d: number, good = true) => {
      const n = Math.round(d);
      if (!n) return;
      ((n > 0) === good ? gains : losses).push(`${label} ${sign(n)}`);
    };
    num('legitimidade', b.legitimacy - a.legitimacy);
    num('estabilidade', b.stability - a.stability);
    num('tesouro', b.treasury - a.treasury);
    for (const p of B.parties) {
      const p0 = A.parties.find((x) => x.id === p.id);
      if (!p0) continue;
      num(`${p.short}: confiança`, p.trust - p0.trust);
      if (p.banned && !p0.banned) losses.push(`${p.short} fora da lei`);
    }
    if (a.parliament && b.parliament) {
      for (const pid of b.parliament.cabinet) if (!a.parliament.cabinet.includes(pid)) gains.push(`${this.partyShort(pid)} entra no gabinete`);
      for (const pid of a.parliament.cabinet) if (!b.parliament.cabinet.includes(pid)) losses.push(`${this.partyShort(pid)} sai do gabinete`);
      if (b.parliament.backed && b.parliament.backed !== a.parliament.backed) losses.push(`candidatos oficiais para ${this.partyShort(b.parliament.backed)} na próxima eleição`);
    }
    // humor of the groups, gathered by size of the change
    const byDelta = new Map<number, string[]>();
    for (const g of B.groups) {
      const g0 = A.groups.find((x) => x.id === g.id);
      if (!g0) continue;
      const d = Math.round(g.approval - g0.approval);
      if (!d) continue;
      byDelta.set(d, [...(byDelta.get(d) ?? []), groupShort(g.name)]);
      if (g.banned && !g0.banned) losses.push(`${groupShort(g.name)} na clandestinidade`);
      if ((g.repressedUntil ?? 0) > c1.turn && !((g0.repressedUntil ?? 0) > c0.turn)) losses.push(`${groupShort(g.name)} reprimidos por 3 anos`);
    }
    for (const [d, names] of [...byDelta.entries()].sort((x, y) => Math.abs(y[0]) - Math.abs(x[0]) || y[0] - x[0])) (d > 0 ? gains : losses).push(`${joinPt(names)}: humor ${sign(d)}`);
    // lasting humor (modifiers on where the approval heads)
    const mods0 = new Set((A.mods ?? []).map((m) => `${m.group}|${m.why}|${m.until}`));
    const modsBy = new Map<string, string[]>();
    for (const m of B.mods ?? []) {
      if (mods0.has(`${m.group}|${m.why}|${m.until}`) || m.why === 'repressão') continue;
      const g = B.groups.find((x) => x.id === m.group);
      const k = `${m.value}|${Math.round((m.until - c1.turn) / 12)}|${m.why}`;
      if (g) modsBy.set(k, [...(modsBy.get(k) ?? []), groupShort(g.name)]);
    }
    for (const [k, names] of modsBy) {
      const [v, years, why] = k.split('|');
      (Number(v) > 0 ? gains : losses).push(`${joinPt(names)}: humor ${sign(Number(v))} por ${years} anos (${why})`);
    }
    for (const mid of a.movements) {
      const m0 = this.s.movements[mid];
      const m1 = after.movements[mid];
      if (!m0 || !m1 || m0.dead) continue;
      const d = Math.round(m1.strength - m0.strength);
      if (d) (d < 0 ? gains : losses).push(`${m0.name.toLowerCase()} ${sign(d)}`);
    }
    for (const x of B.pledges)
      if (!A.pledges.some((y) => y.by === x.by && y.law === x.law && y.dir === x.dir))
        gains.push(x.law === 'war' ? `${this.whoName(x.by)} aceita uma guerra de agressão` : `${this.whoName(x.by)} se compromete por 2 anos: ${lawName(x.law)} → ${lawLevelName(x.law, lawLevel(c0, id, x.law) + x.dir)}`);
    for (const x of B.promises)
      if (!A.promises.some((y) => y.to === x.to && y.law === x.law && y.dir === x.dir)) losses.push(`você promete em 2 anos: ${lawName(x.law)} → ${lawLevelName(x.law, lawLevel(c0, id, x.law) + x.dir)}`);
    const bp0 = a.budgetPriorities;
    const bp1 = b.budgetPriorities;
    for (const k of Object.keys(bp1) as (keyof typeof bp1)[]) if (bp1[k] !== bp0[k]) losses.push(`orçamento preso: prioridade a ${BUDGET_PT[k] ?? k}`);
    for (const e of effects) (e.good ? gains : losses).push(e.text);
    return { gains: gains.slice(0, MAX_LINES), losses: losses.slice(0, MAX_LINES) };
  }

  whoName(id: string): string {
    return this.P.parties.find((p) => p.id === id)?.short ?? this.P.groups.find((g) => g.id === id)?.name ?? id;
  }
  partyShort(id: string): string {
    return this.P.parties.find((p) => p.id === id)?.short ?? id;
  }
  date(turn: number): string {
    return formatDatePt(addMonths(this.s.meta.date, Math.max(0, turn - this.s.meta.turn)));
  }

  // ------------------------------------------------------------------------------------------ deals

  /** the deal that gets `ask` from a leader for the least over-payment (at most 4 offers, sacrifices last) */
  bestDeal(w: { party?: string; group?: string }, askId: string): { offers: string[]; offered: number; needed: number; labels: string[] } | { impossible: true; needed: number; best: number } | null {
    const m = dealMenu(this.ctx, this.id, w);
    const ask = m?.asks.find((x) => x.id === askId);
    if (!m || !ask) return null;
    const needed = Math.round(ask.points * m.factor);
    const pool = m.offers.filter((o) => !o.invalid && o.points > 0).sort((a, b) => b.points - a.points || (a.id < b.id ? -1 : 1));
    const tryPool = (items: typeof pool) => {
      const top = items.slice(0, 10);
      let best: { ids: string[]; total: number } | null = null;
      const visit = (start: number, ids: string[], total: number) => {
        if (total >= needed) {
          if (!best || total < best.total || (total === best.total && ids.length < best.ids.length)) best = { ids: ids.slice(), total };
          return;
        }
        if (ids.length >= 4) return;
        for (let i = start; i < top.length; i++) visit(i + 1, [...ids, top[i].id], total + top[i].points);
      };
      visit(0, [], 0);
      return best as { ids: string[]; total: number } | null;
    };
    const found = tryPool(pool.filter((o) => !o.id.startsWith('sacrifice:'))) ?? tryPool(pool);
    if (!found) return { impossible: true, needed, best: pool.slice(0, 4).reduce((t, o) => t + o.points, 0) };
    return { offers: found.ids, offered: found.total, needed, labels: found.ids.map((i) => `${m.offers.find((o) => o.id === i)!.label} (${m.offers.find((o) => o.id === i)!.points})`) };
  }

  /** a negotiation option: the deal, its outcome and what it unlocks for the law */
  private dealOption(key: string, w: { party?: string; group?: string }, askId: string, law: LawId, dir: 1 | -1, label: string): DeskOption | null {
    const d = this.bestDeal(w, askId);
    if (!d) return null;
    if ('impossible' in d) return { key, label, tone: 'normal', path: 'dead', blocked: `Nada do que você pode oferecer basta: pedem ${d.needed}, o máximo é ${d.best}.`, audience: { ...w, ask: askId } };
    const action: PlayerAction = { type: 'politics.deal', ...w, ask: askId, offers: d.offers };
    const r = this.run(action);
    const o: Outcome = { ok: r.ok, text: r.text, ...this.diff(r.after) };
    if (Desk.refused(o)) return { key, label, tone: 'normal', blocked: r.text, audience: { ...w, ask: askId, offers: d.offers } };
    const c1 = new Ctx(r.after);
    const veto = lawVeto(c1, this.id, law, dir);
    const vote = lawVote(c1, this.id, law, dir);
    const note = veto ? `depois: ainda há o veto de ${veto.name}` : vote ? `depois: ${vote.passes ? 'passa' : 'a câmara rejeita'} ${vote.yes}–${vote.no}` : 'depois: sem veto';
    return { key, label, tone: 'primary', audience: { ...w, ask: askId, offers: d.offers }, outcome: o, note: `Oferta que fecha (${d.offered} de ${d.needed}): ${d.labels.join(' + ')}. ${note[0].toUpperCase()}${note.slice(1)}.`, path: !veto && (!vote || vote.passes) ? 'best' : 'dead' };
  }

  // ------------------------------------------------------------------------------------------ laws

  /** every way to move a law one step, with what each does (the agenda, the demand, a law's detail) */
  lawOptions(law: LawId, dir: 1 | -1): { to: string; vote?: { yes: number; no: number; passes: boolean }; veto?: string; options: DeskOption[] } | null {
    const ctx = this.ctx;
    const id = this.id;
    const from = lawLevel(ctx, id, law);
    const to = from + dir;
    if (to < lawMin(law) || to > lawMax(law)) return null;
    const toName = lawLevelName(law, to);
    const veto = lawVeto(ctx, id, law, dir);
    const vote = lawVote(ctx, id, law, dir);
    const mode = vetoMode(this.st.government);
    const options: DeskOption[] = [];
    const k = `${law}:${dir}`;
    // spec 0.11.0 pau-6: the step is a bill; the badge says where the count tends to settle
    const pv = previewLawBill(ctx, id, law, dir);
    const blocked = billBlocked(ctx, id, { law, dir });
    const tend = pv ? `tende a ${pv.settle.passes ? 'passar' : 'cair'} ${pv.settle.yesFinal}–${100 - pv.settle.yesFinal}` : 'sem votação';
    if (!veto) {
      const o = this.outcome({ type: 'reform.propose', reform: law, direction: dir });
      options.push({ key: `propose:${k}`, label: `Abrir pauta: ${toName}`, badge: tend, tone: pv && !pv.settle.passes ? 'normal' : 'primary', action: { type: 'reform.propose', reform: law, direction: dir }, outcome: o, blocked: blocked ?? (Desk.refused(o) ? o.text : undefined), path: pv && !pv.settle.passes ? 'dead' : 'best' });
      if (vote && pv && !pv.settle.passes) {
        // the largest party voting no whose seats would carry it
        const need = 51 - vote.yes;
        const flip = vote.parties.filter((p) => p.vote === 'no' && p.seats >= need).sort((a, b) => a.seats - b.seats)[0];
        if (flip) {
          const opt = this.dealOption(`vote:${k}`, { party: flip.id }, `vote:${law}:${dir}`, law, dir, `Negociar o voto de ${flip.name} (${flip.seats} cadeiras)`);
          if (opt) options.push(opt);
        } else options.push({ key: `short:${k}`, label: 'Nenhum partido sozinho vira o voto', tone: 'ghost', path: 'dead', note: `Faltam ${need} votos; é preciso campanha, mais de um acordo, ou outra câmara.` });
      }
    } else {
      const w = this.P.parties.some((p) => p.id === veto.by) ? { party: veto.by } : { group: veto.by };
      const lead = this.P.parties.find((p) => p.id === veto.by)?.leader ?? this.P.groups.find((g) => g.id === veto.by)?.leader;
      const leader = lead ? this.s.characters[lead]?.name : undefined;
      const opt = this.dealOption(`unveto:${k}`, w, `unveto:${law}:${dir}`, law, dir, `Negociar com ${leader ? `${leader} (${veto.name})` : veto.name}`);
      if (opt) options.push(opt);
      if (mode !== 'hard') {
        // outside the parliamentary regimes the bill opens against the veto, and can be imposed at the end
        const o = this.outcome({ type: 'reform.propose', reform: law, direction: dir });
        options.push({ key: `force:${k}`, label: 'Abrir pauta mesmo assim', badge: `${tend}; imposta no fim, a um preço`, tone: 'danger', action: { type: 'reform.propose', reform: law, direction: dir }, outcome: o, blocked: blocked ?? (Desk.refused(o) ? o.text : undefined), path: 'fast' });
      }
      const p = this.st.parliament;
      if (p && mode === 'decree' && !p.pending) {
        let shown = 0;
        for (const c of coalitionOptions(ctx, id)) {
          if (shown >= 2 || c.parties.join('+') === p.cabinet.join('+')) continue;
          const r = this.run({ type: 'parliament.cabinet', parties: c.parties });
          if (!r.ok) continue;
          const c1 = new Ctx(r.after);
          const v2 = lawVeto(c1, id, law, dir);
          if (v2) continue;
          const vt = lawVote(c1, id, law, dir);
          shown++;
          const name = cabinetName(ctx, c.parties);
          const works = !vt || vt.passes;
          options.push({
            key: `cabinet:${k}:${c.parties.join('+')}`,
            label: `Trocar o gabinete: ${name}`,
            badge: `· legitimidade ${sign(ctx.bal.factions.cabinetLegitimacy)}`,
            tone: 'normal',
            action: { type: 'parliament.cabinet', parties: c.parties },
            outcome: { ok: r.ok, text: r.text, ...this.diff(r.after) },
            note: works ? `Depois: sem veto${vt ? `, passa ${vt.yes}–${vt.no}` : ''}.` : `O veto some, mas a câmara rejeita ${vt!.yes}–${vt!.no}${c.majority ? '' : `: ${name} é minoria`}.`,
            path: works ? 'best' : 'dead',
          });
        }
      }
      if (p && mode === 'hard') {
        const months = Math.max(0, p.nextElection - this.s.meta.turn);
        options.push({ key: `election:${k}`, label: `Esperar a eleição (${months} meses) ou convocá-la`, tone: 'ghost', path: 'long', note: `Num regime parlamentar só outro governo tira o veto de ${veto.name}.` });
      }
    }
    // only one 'best': the first that works
    let best = false;
    for (const o of options) {
      if (o.path !== 'best') continue;
      if (best || o.blocked) o.path = o.blocked ? 'dead' : undefined;
      else best = true;
    }
    return { to: toName, vote: vote ? { yes: vote.yes, no: vote.no, passes: vote.passes } : undefined, veto: veto?.name, options };
  }

  /** who gains and who loses if a law goes from its level to `target` */
  sides(law: LawId, target: number) {
    const ctx = this.ctx;
    const id = this.id;
    const from = lawLevel(ctx, id, law);
    const groups = this.P.groups
      .filter((g) => !g.banned)
      .map((g) => ({ id: g.id, type: g.type, name: g.name, short: groupShort(g.name), clout: Math.round(g.clout), v: changeValue(ctx, id, [g], law, from, target) }))
      .filter((x) => Math.abs(x.v) >= 0.3)
      .sort((a, b) => b.clout - a.clout);
    const parties = legalParties(ctx, id)
      .map((p) => ({ id: p.id, name: p.short, color: p.color, v: changeValue(ctx, id, p, law, from, target), gov: !!this.st.parliament?.cabinet.includes(p.id) }))
      .filter((x) => Math.abs(x.v) >= 0.3);
    const pack = (x: { v: number }) => ({ strong: Math.abs(x.v) >= 1.5 });
    return {
      favor: { groups: groups.filter((x) => x.v > 0).map((x) => ({ ...x, ...pack(x) })), parties: parties.filter((x) => x.v > 0).map((x) => ({ ...x, ...pack(x) })) },
      against: { groups: groups.filter((x) => x.v < 0).map((x) => ({ ...x, ...pack(x) })), parties: parties.filter((x) => x.v < 0).map((x) => ({ ...x, ...pack(x) })) },
    };
  }

  /** the State's agenda, each goal with its status and the paths to its next step */
  agenda() {
    const ctx = this.ctx;
    const id = this.id;
    return (this.P.agenda ?? []).map((goal) => {
      const level = lawLevel(ctx, id, goal.law);
      const dir = (goal.target > level ? 1 : -1) as 1 | -1;
      const done = level === goal.target;
      const step = done ? null : this.lawOptions(goal.law, dir);
      const cd = this.cooldown(goal.law);
      const first = step?.options.find((o) => !o.blocked && o.path !== 'dead' && o.path !== 'long');
      const status = done
        ? { tone: 'ok' as const, text: 'meta alcançada' }
        : cd
          ? { tone: 'quiet' as const, text: `derrotada; de novo em ${cd} ${cd > 1 ? 'meses' : 'mês'}` }
          : step?.veto
            ? { tone: 'no' as const, text: `bloqueado por ${step.veto}` }
            : step?.vote && !step.vote.passes
              ? { tone: 'no' as const, text: `perde ${step.vote.yes}–${step.vote.no}` }
              : { tone: 'ok' as const, text: step?.vote ? `pronto: passa ${step.vote.yes}–${step.vote.no}` : 'pronto: sem veto' };
      const demand = this.P.demand && this.P.demand.law === goal.law && this.P.demand.dir === dir ? `e cumpre a exigência de ${this.whoName(this.P.demand.by)}` : undefined;
      const lo = Math.min(level, goal.target);
      const hi = Math.max(level, goal.target);
      return {
        law: goal.law,
        name: lawName(goal.law),
        level,
        levelName: lawLevelName(goal.law, level),
        target: goal.target,
        targetName: lawLevelName(goal.law, goal.target),
        done,
        dir,
        steps: Math.abs(goal.target - level),
        /** the level names along the way, in walking order */
        path: Array.from({ length: hi - lo }, (_, i) => lawLevelName(goal.law, dir > 0 ? lo + 1 + i : hi - 1 - i)),
        status,
        hint: first && first.path === 'best' && !status.text.startsWith('pronto') ? `caminho mais barato: ${first.label[0].toLowerCase()}${first.label.slice(1)}` : demand,
        sides: done ? undefined : this.sides(goal.law, goal.target),
        next: step ?? undefined,
      };
    });
  }

  /** the months before a bill on `law` may open again: the wait of a defeated or vetoed bill (bills.ts) */
  cooldown(law: LawId): number {
    return lawCooldown(this.ctx, this.id, law);
  }

  // ------------------------------------------------------------------------------------------ decisions

  /** what asks for the player's decision now, each option with its gains and losses */
  cards(): DeskCard[] {
    const ctx = this.ctx;
    const id = this.id;
    const P = this.P;
    const out: DeskCard[] = [];
    const p = this.st.parliament;
    if (p?.pending) {
      out.push({
        id: 'cabinet',
        kind: 'cabinet',
        title: 'Quem forma o governo?',
        text: 'Nenhum partido tem maioria. Uma coalizão governa com folga; uma minoria cai com facilidade.',
        options: coalitionOptions(ctx, id)
          .slice(0, 4)
          .map((c, i) => ({ key: `cab:${c.parties.join('+')}`, label: `${cabinetName(ctx, c.parties)} (${c.seats})`, badge: c.majority ? 'maioria' : 'minoria', tone: i === 0 ? ('primary' as const) : ('normal' as const), action: { type: 'parliament.cabinet' as const, parties: c.parties }, outcome: this.outcome({ type: 'parliament.cabinet', parties: c.parties }), note: `Legitimidade tende a ${this.cabinetLegitimacy(c.parties)}.` })),
      });
    }
    if (P.demand) {
      const d = P.demand;
      const step = this.lawOptions(d.law, d.dir);
      const by = this.whoName(d.by);
      const base = this.baseNames(d.by);
      const party = P.parties.find((x) => x.id === d.by);
      const junior = !!(party && p && p.cabinet[0] !== party.id && p.cabinet.includes(party.id));
      const ignore: DeskOption = {
        key: 'demand:ignore',
        label: 'Ignorar',
        tone: 'ghost',
        outcome: { ok: true, text: '', gains: [], losses: [`no prazo: ${party ? `${party.short}: confiança −18` : ''}${base.length ? `${party ? ' · ' : ''}${joinPt(base)}: humor −8` : ''}${junior ? ` · ${party!.short} sai do gabinete` : ''}`] },
      };
      if (step)
        out.push({
          id: 'demand',
          kind: 'demand',
          title: `${by} ${party ? 'exigem' : 'exige'} ${lawName(d.law).toLowerCase()} → ${step.to}`,
          text: `Prazo: ${this.date(d.until)} (${Math.max(0, d.until - ctx.turn)} meses).`,
          who: party ? { party: d.by } : { group: d.by },
          options: [...step.options.filter((o) => o.path !== 'long'), ignore],
        });
    }
    for (const pr of P.promises.filter((x) => x.until - ctx.turn <= 12)) {
      const step = this.lawOptions(pr.law, pr.dir);
      if (!step) continue;
      const base = this.baseNames(pr.to);
      out.push({
        id: `promise:${pr.to}:${pr.law}`,
        kind: 'promise',
        title: `Sua promessa a ${this.whoName(pr.to)}: ${lawName(pr.law).toLowerCase()} → ${step.to}`,
        text: `Vence em ${this.date(pr.until)} (${Math.max(0, pr.until - ctx.turn)} meses).`,
        options: [...step.options.filter((o) => o.path !== 'long'), { key: 'promise:lapse', label: 'Deixar vencer', tone: 'ghost', outcome: { ok: true, text: '', gains: [], losses: [`no prazo: ${this.whoName(pr.to)}: confiança −25${base.length ? ` · ${joinPt(base)}: humor −10` : ''}`] } }],
      });
    }
    for (const g of P.groups.filter((x) => !x.banned && x.approval <= -25 && x.clout >= 5).sort((a, b) => a.approval - b.approval).slice(0, 2)) {
      const fix = this.fixes(g)[0];
      out.push({
        id: `angry:${g.id}`,
        kind: 'angry',
        title: `${g.name} estão furiosos`,
        text: `${this.reasons(g)[0] ?? ''}${fix ? ` O que mais os acalmaria: ${fix.label.toLowerCase()} (${sign(fix.delta)}).` : ''}`.trim(),
        who: { group: g.id },
        options: [{ key: `open:${g.id}`, label: 'Ver por quê e o que fazer', tone: 'normal', open: { group: g.id } }],
      });
    }
    return out;
  }

  private baseNames(who: string): string[] {
    const party = this.P.parties.find((p) => p.id === who);
    if (party) return this.P.groups.filter((g) => (party.base[g.type] ?? 0) >= 0.4).map((g) => groupShort(g.name));
    const g = this.P.groups.find((x) => x.id === who);
    return g ? [groupShort(g.name)] : [];
  }

  // ------------------------------------------------------------------------------------------ groups and parties

  /** why a group feels as it does, most important first (pt-BR sentences) */
  reasons(g: InterestGroup): string[] {
    const ctx = this.ctx;
    const id = this.id;
    const items: { w: number; text: string }[] = [];
    for (const law of LAW_IDS) {
      const w = lawWeight(g, law);
      const ideal = lawIdeal(g, law);
      const lvl = lawLevel(ctx, id, law);
      if (w >= 0.4 && lvl !== ideal) items.push({ w: w * Math.abs(lvl - ideal), text: `${lawName(law)}: ${lawLevelName(law, lvl)}; querem ${lawLevelName(law, ideal)}.` });
    }
    const t = approvalTarget(ctx, id, g);
    if (t.parts.governo === undefined && !g.banned) items.push({ w: 1.2, text: 'Ninguém deles está no governo.' });
    if (t.parts.impostos) items.push({ w: 1, text: 'Os impostos estão altos.' });
    if ((t.parts.guerra ?? 0) < 0) items.push({ w: 1, text: 'A guerra leva os seus filhos.' });
    if ((t.parts.orcamento ?? 0) < 0) items.push({ w: 0.8, text: 'O orçamento os ignora.' });
    for (const [k, v] of Object.entries(t.parts)) if (!['base', 'leis', 'orcamento', 'impostos', 'guerra', 'governo', 'banido'].includes(k) && v < 0) items.push({ w: -v / 8, text: `Ainda pesa: ${k}.` });
    if (g.banned) items.unshift({ w: 99, text: 'Estão fora da lei.' });
    return items.sort((a, b) => b.w - a.w).map((x) => x.text).slice(0, 4);
  }

  /** what would raise a group's lasting humor most (one law step toward its ideal, a seat in power) */
  fixes(g: InterestGroup): { label: string; delta: number; law?: LawId; dir?: 1 | -1 }[] {
    const ctx = this.ctx;
    const id = this.id;
    const gov = governors(ctx, id);
    const now = approvalTarget(ctx, id, g, gov).value;
    const levels = Object.fromEntries(LAW_IDS.map((l) => [l, lawLevel(ctx, id, l)])) as Record<LawId, number>;
    const out: { label: string; delta: number; law?: LawId; dir?: 1 | -1 }[] = [];
    for (const law of LAW_IDS) {
      const ideal = lawIdeal(g, law);
      if (levels[law] === ideal) continue;
      const dir = (ideal > levels[law] ? 1 : -1) as 1 | -1;
      const v = approvalTarget(ctx, id, g, gov, { ...levels, [law]: levels[law] + dir }).value - now;
      if (Math.round(v) >= 1) out.push({ label: lawLevelName(law, levels[law] + dir).replace(/^./, (c) => c.toUpperCase()) + ` (${lawName(law).toLowerCase()})`, delta: Math.round(v), law, dir });
    }
    const t = approvalTarget(ctx, id, g, gov);
    if (t.parts.governo === undefined && !g.banned) out.push({ label: this.st.parliament ? 'Um partido deles no gabinete' : 'Um lugar no círculo do poder', delta: 10 });
    return out.sort((a, b) => b.delta - a.delta).slice(0, 4);
  }

  /** how each group's sympathy splits among the parties, and how much of it can vote */
  affiliation() {
    const ctx = this.ctx;
    const id = this.id;
    const parties = legalParties(ctx, id);
    const suffrage = clamp(this.st.reforms.suffrage ?? 0, 0, 3);
    const lit = ctx.avgLiteracy(id);
    const groups = this.P.groups
      .filter((g) => !g.banned)
      .slice()
      .sort((a, b) => b.clout - a.clout || (a.id < b.id ? -1 : 1))
      .map((g) => {
        const w = groupSympathy(ctx, id, g);
        const el = electorateShare(suffrage, g.type, lit) * (g.repressedUntil && g.repressedUntil > ctx.turn ? 0.3 : 1);
        return { id: g.id, type: g.type, name: g.name, short: groupShort(g.name), clout: g.clout, votes: Math.round(el * 100), shares: Object.fromEntries(parties.map((p) => [p.id, Math.round(w[p.id] * 100)])), raw: w, el };
      });
    const voters = Object.fromEntries(
      parties.map((p) => {
        const parts = groups.map((g) => ({ id: g.id, type: g.type, short: g.short, v: g.clout * g.el * g.raw[p.id] }));
        const tot = parts.reduce((t, x) => t + x.v, 0) || 1;
        return [p.id, parts.filter((x) => x.v / tot >= 0.02).sort((a, b) => b.v - a.v).map((x) => ({ id: x.id, type: x.type, short: x.short, pct: Math.round((x.v / tot) * 100) }))];
      }),
    );
    // sympathizers who cannot vote: a big group that mostly leans to this party but has little or no vote
    const voiceless = Object.fromEntries(
      parties.map((p) => [p.id, groups.filter((g) => g.raw[p.id] >= 0.5 && g.el < 0.25 && g.clout >= 6).map((g) => ({ id: g.id, type: g.type, short: g.short, clout: Math.round(g.clout) }))]),
    );
    return {
      parties: parties.map((p) => ({ id: p.id, name: p.short, color: p.color })),
      groups: groups.map(({ raw: _r, el: _e, ...g }) => ({ ...g, clout: Math.round(g.clout) })),
      voters,
      voiceless,
    };
  }

  /** seats if the election were held now at each suffrage level (the chamber's forecast) */
  suffrageForecast(): { level: number; name: string; seats: Record<string, number>; current: boolean }[] {
    if (!this.st.parliament) return [];
    const out: { level: number; name: string; seats: Record<string, number>; current: boolean }[] = [];
    const cur = clamp(this.st.reforms.suffrage ?? 0, 0, 3);
    for (let lvl = 0; lvl <= 3; lvl++) {
      const sh = this.shadow();
      sh.states[this.id].reforms.suffrage = lvl;
      const c1 = new Ctx(sh);
      const seats = toSeats(c1, partyVotes(c1, this.id).shares, this.ctx.bal.parliament.seatExponent);
      out.push({ level: lvl, name: lawLevelName('suffrage', lvl), seats: Object.fromEntries(Object.entries(seats).map(([k, v]) => [k, v ?? 0])), current: lvl === cur });
    }
    return out;
  }

  /** a group's sheet: the why, the fixes, the sympathy and the outcomes of talking, repressing and banning */
  groupSheet(gid: string) {
    const g = this.P.groups.find((x) => x.id === gid);
    if (!g) return null;
    const aff = this.affiliation().groups.find((x) => x.id === gid);
    const b = this.ctx.bal.factions;
    return {
      id: g.id,
      reasons: this.reasons(g),
      fixes: this.fixes(g),
      sympathy: aff ? { votes: aff.votes, shares: aff.shares } : undefined,
      // a repressed group cannot be repressed again; it shows until when, and the repression can be lifted (pol-12)
      repress: g.banned || this.repressed(g) ? undefined : { outcome: this.outcome({ type: 'politics.repress', group: g.id }) },
      unrepress: this.repressed(g) ? { until: this.date(g.repressedUntil!), months: g.repressedUntil! - this.s.meta.turn, outcome: this.outcome({ type: 'politics.unrepress', group: g.id }) } : undefined,
      ban: { unban: !!g.banned, outcome: this.outcome({ type: 'politics.ban', group: g.id, ban: !g.banned }) },
      talk: g.banned ? undefined : { wait: waitLeft(this.ctx, this.id, `deal:${g.id}`, b.waits.deal) },
    };
  }

  repressed(g: InterestGroup): boolean {
    return !!g.repressedUntil && g.repressedUntil > this.s.meta.turn;
  }

  /** where legitimacy would head with this cabinet (spec 0.5.0 pol-3): the engine's formCabinet run on a copy */
  cabinetLegitimacy(parties: string[]): number {
    const sh = this.shadow();
    const c = new Ctx(sh);
    formCabinet(c, this.id, parties, 'previsão');
    return Math.round(legitimacyBreakdown(c, this.id).target);
  }

  /** official candidates for each party, with what it gains and loses (spec 0.5.0 pol-13) */
  backOptions() {
    const p = this.st.parliament;
    if (!p || p.backed) return [];
    const boost = String(this.ctx.bal.parliament.backBoost).replace('.', ',');
    return legalParties(this.ctx, this.id).map((party) => {
      const o = this.outcome({ type: 'parliament.back', party: party.id });
      return { party: party.id, name: party.short, color: party.color, outcome: { ...o, gains: [`votos de ${party.short} ×${boost} na próxima eleição`, ...o.gains], losses: o.losses.filter((x) => !x.startsWith('candidatos oficiais')) }, blocked: Desk.refused(o) ? o.text : undefined };
    });
  }

  /** a party's sheet: who votes for it, what it wants, and the outcomes of the moves on it */
  partySheet(pid: string) {
    const ctx = this.ctx;
    const id = this.id;
    const p = this.P.parties.find((x) => x.id === pid);
    if (!p) return null;
    const aff = this.affiliation();
    const from = (law: LawId) => lawLevel(ctx, id, law);
    const changes: { law: LawId; dir: 1 | -1; v: number }[] = [];
    for (const law of LAW_IDS)
      for (const dir of [1, -1] as const) {
        const to = from(law) + dir;
        if (to < lawMin(law) || to > lawMax(law)) continue;
        changes.push({ law, dir, v: changeValue(ctx, id, p, law, from(law), to) });
      }
    const label = (c: { law: LawId; dir: 1 | -1 }) => `${lawName(c.law)} → ${lawLevelName(c.law, from(c.law) + c.dir)}`;
    const b = ctx.bal.factions;
    const pm = this.st.parliament;
    return {
      id: p.id,
      voters: aff.voters[p.id] ?? [],
      voiceless: aff.voiceless[p.id] ?? [],
      wants: changes.filter((c) => c.v >= 0.3).sort((a, b2) => b2.v - a.v).slice(0, 3).map(label),
      hates: changes.filter((c) => c.v <= -0.3).sort((a, b2) => a.v - b2.v).slice(0, 3).map(label),
      ban: { unban: !!p.banned, outcome: this.outcome({ type: 'politics.ban', party: p.id, ban: !p.banned }) },
      talk: p.banned ? undefined : { wait: waitLeft(ctx, this.id, `deal:${p.id}`, b.waits.deal) },
      inCabinet: !!pm?.cabinet.includes(p.id),
    };
  }

  /** dissolving the chamber: costs now, the forecast of the new one (an election has its own surprises) */
  dissolve(): Outcome & { forecast: Record<string, number> } {
    const ctx = this.ctx;
    const b = ctx.bal;
    const seats = this.st.parliament ? toSeats(ctx, partyVotes(ctx, this.id).shares, b.parliament.seatExponent) : {};
    const forecast = Object.fromEntries(Object.entries(seats).map(([k, v]) => [k, v ?? 0]));
    const line = legalParties(ctx, this.id)
      .filter((p) => forecast[p.id])
      .map((p) => `${p.short} ~${forecast[p.id]}`)
      .join(' · ');
    return { ok: true, text: '', gains: [line ? `câmara nova (previsão): ${line}` : 'câmara nova'], losses: [`legitimidade ${sign(b.factions.dissolveLegitimacy)}`, `estabilidade ${sign(b.parliament.dissolveStability)}`], forecast };
  }
}

/** what a law does beyond politics, for the Ganha/Perde lines (mirrors economy, war, ai and politics) */
function lawEffects(law: LawId, from: number, to: number): { good: boolean; text: string }[] {
  const up = to > from;
  switch (law) {
    case 'tariff':
      return [{ good: up, text: up ? 'receita de alfândega sobe' : 'receita de alfândega cai' }];
    case 'conscription':
      return [{ good: up, text: up ? 'mais homens para o exército' : 'menos homens para o exército' }];
    case 'foreign_policy':
      if (to === 0) return [{ good: false, text: 'guerras de agressão proibidas' }, { good: true, text: 'estabilidade com a neutralidade' }];
      if (from === 0) return [{ good: true, text: 'guerras de agressão voltam a ser possíveis' }];
      return [{ good: up, text: up ? 'o cansaço de guerra cresce mais devagar' : 'o cansaço de guerra cresce mais rápido' }];
    case 'public_education':
      return up ? [{ good: true, text: 'alfabetização e pesquisa mais rápidas' }, { good: false, text: 'gasto social maior' }] : [{ good: false, text: 'alfabetização e pesquisa mais lentas' }, { good: true, text: 'gasto social menor' }];
    case 'labor_laws':
      return up ? [{ good: true, text: 'menos força para o socialismo' }, { good: false, text: 'gasto social maior' }] : [{ good: false, text: 'mais força para o socialismo' }, { good: true, text: 'gasto social menor' }];
    case 'press_freedom':
      return [{ good: up, text: up ? 'pesquisa mais rápida, movimentos menos radicais' : 'pesquisa mais lenta, movimentos mais radicais' }];
    case 'regional_autonomy':
      return [{ good: up, text: up ? 'menos agitação regional e separatista' : 'mais agitação regional e separatista' }];
    case 'religious_tolerance':
      return [{ good: up, text: up ? 'menos agitação das minorias religiosas' : 'mais agitação das minorias religiosas' }];
    case 'serfdom_abolition':
      return from === 0 ? [{ good: true, text: 'menos agitação no campo pobre' }] : to === 0 ? [{ good: false, text: 'mais agitação no campo pobre' }] : [];
    case 'immigration':
      return [{ good: up, text: up ? 'mais imigrantes chegam' : 'menos imigrantes chegam' }];
    case 'emigration':
      return up ? [{ good: true, text: 'a pobreza tem uma válvula: menos agitação' }, { good: false, text: 'mais gente sai do país' }] : [{ good: true, text: 'menos gente sai do país' }, { good: false, text: 'a pobreza que fica vira agitação' }];
    case 'suffrage':
      return [{ good: true, text: up ? 'mais gente vota: muda quem ganha as eleições' : 'menos gente vota: muda quem ganha as eleições' }];
    default:
      return [];
  }
}

const BUDGET_PT: Record<string, string> = { army: 'exército', navy: 'marinha', education: 'educação', infrastructure: 'infraestrutura', industry: 'indústria' };
