// Spec 0.17.0 Parte F (ui-1 to ui-5, sub-6, age-3, ai-3): what the politics screens show of the living politics —
// parties with cohesion and wings, groups with grudge, threats, subgroups and a face, the government's program and
// agenda, and the seal of fit with the agenda on everything the player can back or refuse. Pure.
import type { Faction, InterestGroup, LawId, Party, StateId } from '@mp/shared';
import { formatDatePt, addMonths } from '@mp/shared';
import type { Ctx } from './ctx';
import { IDEOLOGY_PT } from './rules/describe';
import { GROUP_TYPE_PT, approvalTarget, governors, idealOf, lawLevel, lawLevelName, lawName, wordOf } from './systems/factions';
import { LAW_FX, fxText, lawDef, lawMax, lawMin, lawOption, optionLocks, lockText, missingRequirement, typeIdeal } from './systems/lawbook';
import { lawDetail } from './systems/laws';
import { disciplineOf, leaderTerm, platformOf, wingSeats } from './systems/parties';
import { askText, fatigueFactor, governmentProgram, leadingParty } from './systems/government';
import { defuseOptions, ladderSteps } from './systems/grudge';
import { agendaFit, balanceOf, governmentAgenda, type AgendaItem } from './systems/govagenda';
import { factionLeader, favorCost, fuseOf, fuseShift, groupFace, hegemonOf, hegemonyFxFor, hegemonyParts, idealsWith } from './systems/subgroups';
import { motionForecast } from './systems/internal';

const r0 = (v: number) => Math.round(v);

function seal(ctx: Ctx, id: StateId, subject: Parameters<typeof agendaFit>[2], agenda: AgendaItem[]) {
  const f = agendaFit(ctx, id, subject, agenda);
  return { label: f.label, score: f.score, parts: f.parts.map((p) => ({ text: p.text, value: p.value })) };
}

function partyView(ctx: Ctx, id: StateId, p: Party, agenda: AgendaItem[], isPlayer: boolean) {
  const st = ctx.s.states[id];
  const seats = st.parliament?.seats[p.id] ?? 0;
  const ws = wingSeats(p, seats);
  const pl = platformOf(ctx, id, p);
  const leader = p.leader ? ctx.s.characters[p.leader] : undefined;
  // the laws that weigh most, today against what it wants
  const laws = (Object.entries(pl.laws) as [LawId, [number, number]][])
    .filter(([, e]) => e[1] >= 0.4)
    .sort((a, b) => b[1][1] * Math.abs(lawLevel(ctx, id, b[0]) - b[1][0]) - a[1][1] * Math.abs(lawLevel(ctx, id, a[0]) - a[1][0]) || (a[0] < b[0] ? -1 : 1))
    .slice(0, 5)
    .map(([law, e]) => ({
      law,
      name: lawName(law),
      now: lawLevelName(law, lawLevel(ctx, id, law)),
      wants: lawLevelName(law, Math.round(e[0])),
      ok: Math.round(e[0]) === lawLevel(ctx, id, law),
      /** 0.17.1: the options as dots (■ today · ▢ wanted), counted from the law's lowest level */
      count: lawMax(law) - lawMin(law) + 1,
      nowAt: lawLevel(ctx, id, law) - lawMin(law),
      wantAt: Math.max(lawMin(law), Math.min(lawMax(law), Math.round(e[0]))) - lawMin(law),
    }));
  const aff = Object.entries(pl.affinity)
    .filter(([x, v]) => Math.abs(v ?? 0) >= 15 && ctx.exists(x))
    .sort((a, b) => Math.abs(b[1]!) - Math.abs(a[1]!) || (a[0] < b[0] ? -1 : 1))
    .slice(0, 4)
    .map(([x, v]) => ({ id: x, name: ctx.stateName(x), value: r0(v!), love: (v ?? 0) > 0 }));
  const cohesion = r0(p.cohesion ?? ctx.bal.parties.cohesionStart);
  return {
    id: p.id,
    name: p.name,
    short: p.short,
    color: p.color,
    family: IDEOLOGY_PT[p.ideology] ?? p.ideology,
    seats,
    banned: !!p.banned,
    inCabinet: !!st.parliament?.cabinet.includes(p.id),
    leads: st.parliament?.cabinet[0] === p.id,
    preferred: st.politics?.preferred === p.id,
    cohesion,
    splitLine: ctx.bal.parties.split.below,
    atRisk: cohesion < ctx.bal.parties.split.below + 5,
    discipline: disciplineOf(ctx, p),
    wings: { moderate: ws.moderate, hard: ws.hard },
    war: Math.round(pl.war * 10) / 10,
    warWord: pl.war >= 1 ? 'belicoso' : pl.war <= -1 ? 'pacifista' : pl.war > 0 ? 'firme' : pl.war < 0 ? 'cauteloso' : 'neutro',
    affinities: aff,
    leader: leader && !leader.died ? { id: leader.id, name: leader.name, culture: leader.culture, role: leader.role, loyalty: r0(p.loyalty ?? 50), temper: r0(p.temper ?? 50), term: Math.round(leaderTerm(ctx, p)), desc: leaderDesc(p.loyalty ?? 50, p.temper ?? 50) } : undefined,
    /** 0.17.1: consecutive years at the head of the government */
    govYears: st.parliament?.cabinet[0] === p.id ? p.fatigue ?? 0 : 0,
    trust: r0(p.trust),
    credibility: isPlayer ? wordOf(p) : undefined,
    fatigue: p.fatigue ?? 0,
    out: p.outUntil && p.outUntil > ctx.turn ? formatDatePt(addMonths(ctx.s.meta.date, p.outUntil - ctx.turn)) : undefined,
    platform: laws,
    history: (p.history ?? []).slice(-5).reverse().map((h) => ({ date: formatDatePt(addMonths(ctx.s.meta.date, h.turn - ctx.turn)), text: h.text })),
    fit: isPlayer ? seal(ctx, id, { kind: 'party', id: p.id }, agenda) : undefined,
  };
}

/** 0.17.1: the leader's card in one sentence, from loyalty (the Crown's bills) and temper (the noise of the vote) */
function leaderDesc(loyalty: number, temper: number): string {
  const t = temper >= 65 ? 'Dogmático: negocia pouco e vota com o coração.' : temper <= 35 ? 'Pragmático: aceita negociar.' : 'Temperamento comum.';
  const l = loyalty >= 60 ? `A lealdade de ${r0(loyalty)} ajuda nas pautas do governo.` : loyalty <= 40 ? `A lealdade de ${r0(loyalty)} torna o partido imprevisível nas pautas do governo.` : '';
  return [t, l].filter(Boolean).join(' ');
}

/** 0.17.1: who is for and against an option in force — each group by how close its ideal is, times its weight */
export function lawSides(ctx: Ctx, id: StateId, law: LawId, level = lawLevel(ctx, id, law)) {
  const P = ctx.s.states[id]?.politics;
  const rows: { id: string; name: string; value: number; s: number }[] = [];
  for (const g of P?.groups ?? []) {
    if (g.banned) continue;
    const w = typeIdeal(g.type, law)[1];
    if (w < 0.3) continue;
    const s = (1 - Math.abs(level - idealOf(g, law, lawLevel(ctx, id, law)))) * w;
    if (Math.abs(s) >= 0.3) rows.push({ id: g.id, name: g.name, value: s > 0 ? Math.max(1, Math.round(s)) : Math.min(-1, Math.round(s)), s });
  }
  const pick = (xs: typeof rows) => xs.slice(0, 2).map(({ id: gid, name, value }) => ({ id: gid, name, value }));
  return {
    favor: pick(rows.filter((x) => x.s > 0).sort((a, b) => b.s - a.s || (a.id < b.id ? -1 : 1))),
    against: pick(rows.filter((x) => x.s < 0).sort((a, b) => a.s - b.s || (a.id < b.id ? -1 : 1))),
  };
}

/** the special hegemony keys (the rest are the laws' effects, LAW_FX) */
const HEG_SPECIAL: Record<string, { pt: string; good: 1 | -1; unit: string }> = {
  peasantApproval: { pt: 'humor camponês', good: 1, unit: '' },
  peasantGrudgeYear: { pt: 'rancor camponês por ano', good: -1, unit: '' },
  coupRisk: { pt: 'risco de golpe', good: -1, unit: '%' },
};
/** 0.17.2: a hegemony effect as text, with whether it is good for the player */
function hegText(key: string, v: number): { text: string; good: boolean } {
  const sp = HEG_SPECIAL[key];
  if (sp) return { text: `${sp.pt} ${v > 0 ? '+' : '−'}${Math.abs(v)}${sp.unit}`, good: v * sp.good > 0 };
  return { text: fxText(key, v), good: v * (LAW_FX[key]?.good ?? 1) > 0 };
}

function groupLive(ctx: Ctx, id: StateId, g: InterestGroup, agenda: AgendaItem[], isPlayer: boolean) {
  const st = ctx.s.states[id];
  const P = st.politics!;
  const face = groupFace(ctx, id, g);
  const heg = hegemonOf(g);
  const hp = hegemonyParts(ctx, id).filter((h) => h.group === g.id);
  const l = g.ladder;
  const step = l ? ladderSteps(g.type)[l.step - 1] : undefined;
  const favor = P.favor?.[g.id];
  // 0.17.1: the party that carries the group most ("base dos X (0,6)")
  const base = P.parties
    .filter((p) => !p.banned && (p.base[g.type] ?? 0) > 0)
    .sort((a, b) => (b.base[g.type] ?? 0) - (a.base[g.type] ?? 0) || (a.id < b.id ? -1 : 1))[0];
  // 0.17.2 "Se ♛": the group as it would be with another subgroup on top — its mood with today's laws, its fit with
  // the agenda, its leader's fuse. Computed on the group's ideals swapped for the moment (restored at once)
  const typeIdealOf = (law: LawId) => typeIdeal(g.type, law)[0];
  const gov = governors(ctx, id);
  const nowApproval = approvalTarget(ctx, id, g, gov).value;
  const nowFit = isPlayer ? agendaFit(ctx, id, { kind: 'group', id: g.id }, agenda).score : 0;
  const nowFuse = fuseShift(g);
  const ifHeg = (f: Faction) => {
    const saved = g.factionIdeals;
    try {
      g.factionIdeals = idealsWith(g, f, typeIdealOf);
      return {
        approval: r0(approvalTarget(ctx, id, g, gov).value - nowApproval),
        fit: isPlayer ? Math.round((agendaFit(ctx, id, { kind: 'group', id: g.id }, agenda).score - nowFit) * 10) / 10 : 0,
        fuse: fuseOf(f) - nowFuse,
      };
    } finally {
      g.factionIdeals = saved;
    }
  };
  // 0.17.2: the name is the hegemonic subgroup's; without one, the type's ("Militares", divided)
  const title = heg ? heg.name : (g.factions?.length ?? 0) > 1 ? GROUP_TYPE_PT[g.type] : g.name;
  return {
    id: g.id,
    title,
    divided: !heg && (g.factions?.length ?? 0) > 1,
    /** the group's own (historical) name, when the title is another */
    formerly: title !== g.name ? g.name : undefined,
    base: base ? { name: base.short ?? base.name, share: Math.round((base.base[g.type] ?? 0) * 10) / 10 } : undefined,
    /** 0.17.1: the three rungs (40, 60, 80): done (in action), next (the threat) or ahead */
    /** sub-4: the hegemon's leader moves the ladder's fuse */
    fuse: fuseShift(g) < 0 ? 'Liderança pouco leal e esquentada: a escada anda 1 mês mais rápido.' : fuseShift(g) > 0 ? 'Liderança leal à Coroa: a escada anda 1 mês mais devagar.' : undefined,
    ladder: ladderSteps(g.type).map((x, i) => ({ at: [40, 60, 80][i], name: x.name, threat: x.threat, state: l && (l.step > i + 1 || (l.step === i + 1 && l.phase === 'action')) ? 'done' : l?.step === i + 1 ? 'next' : '' })),
    grudge: r0(g.grudge ?? 0),
    lines: [40, 60, 80],
    grievances: (g.grievances ?? []).slice(-4).reverse().map((x) => ({ date: formatDatePt(addMonths(ctx.s.meta.date, x.turn - ctx.turn)), text: x.text, value: r0(x.value) })),
    threat: l && step ? { step: l.step, phase: l.phase, name: step.name, threat: step.threat, monthsLeft: Math.max(0, l.until - ctx.turn) } : undefined,
    defuse: isPlayer && l ? defuseOptions(ctx, id, g.id) : [],
    face: face ? { id: face.leader.id, name: face.leader.name, culture: face.leader.culture, role: face.leader.role, real: face.leader.real, influence: face.influence, faction: face.faction.name, loyalty: r0(face.faction.loyalty ?? 50), temper: r0(face.faction.temper ?? 50) } : undefined,
    challenger: face?.challenger ? { name: face.challenger.leader.name, faction: face.challenger.faction.name, influence: face.challenger.influence } : undefined,
    factions: (g.factions ?? []).map((f) => {
      const lead = factionLeader(ctx, id, g, f);
      const wants = (Object.entries(f.ideals ?? {}) as [LawId, number][])
        .filter(([law, v]) => Math.round(v) !== lawLevel(ctx, id, law))
        .slice(0, 2)
        .map(([law, v]) => lawLevelName(law, Math.round(v)));
      return {
        id: f.id,
        name: f.name,
        share: r0(f.share * 100),
        trend: f.trend ? Math.round(f.trend * 100) : 0,
        hegemon: f === heg,
        grudge: r0(f.grudge),
        approval: r0(f.approval),
        leader: { id: lead.id, name: lead.name, culture: lead.culture, role: lead.role },
        wants,
        favored: favor === f.id,
        /** what it gives while hegemonic (a benefit and a cost) */
        fx: hegemonyFxFor(ctx, id, g, f).map((e) => ({ key: e.key, value: e.value, ...hegText(e.key, e.value) })),
        /** 0.17.2: if it were the hegemon, against today */
        ifHeg: f !== heg ? ifHeg(f) : undefined,
        cost: isPlayer ? favorCost(ctx, id, f) : undefined,
      };
    }),
    hegemony: hp.map((h) => ({ text: h.key, value: h.value })),
    shifting: (g.factions ?? []).some((f) => f !== heg && f.share > 0.45),
    favor: favor ? (g.factions ?? []).find((f) => f.id === favor)?.name : undefined,
    fit: isPlayer ? seal(ctx, id, { kind: 'group', id: g.id }, agenda) : undefined,
  };
}

/** age-3 (0.17.1): the seal of a law row — the option in force against the government's agenda */
export function lawRowFit(ctx: Ctx, id: StateId, law: LawId, agenda: AgendaItem[]) {
  return seal(ctx, id, { kind: 'lawLevel', law, level: lawLevel(ctx, id, law) }, agenda);
}

/** Leis (leg-3, 0.17.1): every option of a law, with its effects (the engine's own, from lawDetail), what it locks and
 *  unlocks, the groups for and against with their mood change, the jump, the fit with the agenda and the balance */
export function lawOptionsView(ctx: Ctx, id: StateId, law: LawId) {
  const st = ctx.s.states[id];
  if (!st?.politics) return null;
  const agenda = governmentAgenda(ctx, id);
  const now = lawLevel(ctx, id, law);
  const def = lawDef(law);
  const detail = lawDetail(ctx, id, law);
  const FILLER = ['nível em vigor', 'sem efeito além do humor dos grupos'];
  const out = detail.map((d) => {
    const lv = d.level;
    const fit = agendaFit(ctx, id, { kind: 'lawLevel', law, level: lv }, agenda);
    const isNow = lv === now;
    const sides = isNow ? lawSides(ctx, id, law, lv) : undefined;
    const top = (xs: { id: string; name: string; delta: number }[]) => xs.slice(0, 3).map((x) => ({ id: x.id, name: x.name, value: x.delta }));
    const backers = sides ? sides.favor : top(d.groups.filter((x) => x.delta > 0));
    const opponents = sides ? sides.against : top(d.groups.filter((x) => x.delta < 0).sort((a, b) => a.delta - b.delta || (a.id < b.id ? -1 : 1)));
    const support = isNow ? 0 : Math.max(-3, Math.min(3, Math.round(d.groups.reduce((t, x) => t + x.delta, 0) / 5) / 2));
    const bal = balanceOf(fit, [{ text: 'humor dos grupos', value: support }]);
    return {
      level: lv,
      name: lawOption(law, lv)?.name ?? d.name,
      desc: d.desc,
      now: isNow,
      effects: d.lines.filter((x) => (x.kind === 'gain' || x.kind === 'loss' || x.kind === 'info') && !FILLER.includes(x.text)).map((x) => ({ text: x.text, tone: x.kind === 'gain' ? 'g' : x.kind === 'loss' ? 'r' : '' })),
      locks: d.lines.filter((x) => x.kind === 'forbid').map((x) => x.text),
      unlocks: d.lines.filter((x) => x.kind === 'permit').map((x) => x.text),
      backers,
      opponents,
      jump: Math.abs(lv - now),
      extraMonths: Math.max(0, Math.abs(lv - now) - 1),
      fit: { label: fit.label, score: fit.score, parts: fit.parts },
      balance: { total: bal.total, verdict: bal.verdict },
      missing: isNow ? undefined : missingRequirement(ctx, id, law, lv) ?? undefined,
    };
  });
  const others = out.filter((o) => !o.now && !o.missing);
  const best = (key: (o: (typeof out)[number]) => number) => {
    const top = Math.max(...others.map(key));
    return others.length && top > 0 ? others.filter((o) => key(o) === top).map((o) => o.name) : [];
  };
  const item = agenda.find((a) => a.kind === 'law' && a.law === law);
  return {
    law,
    name: def.name,
    pillar: def.pillar,
    now,
    today: {
      name: lawOption(law, now)?.name ?? lawLevelName(law, now),
      locks: optionLocks(law, now).map((x) => lockText(x)),
      agenda: item ? `A agenda do governo pede ${lawLevelName(law, item.level!).toLowerCase()} (peso ${item.weight}).` : undefined,
    },
    options: out,
    bestFit: best((o) => o.fit.score),
    bestBalance: best((o) => o.balance.total),
  };
}

/** the living politics of a state, for the screens (the player's with actions; a foreign one only to read) */
export function politicsLive(ctx: Ctx, id: StateId, isPlayer: boolean) {
  const st = ctx.s.states[id];
  const P = st?.politics;
  if (!P) return undefined;
  const agenda = governmentAgenda(ctx, id);
  const prog = governmentProgram(ctx, id);
  const lead = leadingParty(ctx, id);
  const date = (turn: number) => formatDatePt(addMonths(ctx.s.meta.date, Math.max(0, turn - ctx.turn)));
  const motionOpen = ctx.s.pendingEvents.some((pe) => pe.event.id === 'system.no_confidence' && pe.event.target === id);
  return {
    parties: P.parties.map((p) => partyView(ctx, id, p, agenda, isPlayer)),
    banned: P.parties.filter((p) => p.banned).map((p) => p.name),
    groups: P.groups.map((g) => groupLive(ctx, id, g, agenda, isPlayer)),
    program: prog
      ? {
          party: prog.name,
          budget: prog.budget,
          tax: prog.tax,
          tariff: lawLevelName('tariff', prog.tariff),
          war: prog.military,
          line: prog.line,
          efficiency: Math.round(prog.efficiency * 100),
          gaps: prog.gaps.map((x) => ({ label: x.label, want: x.want, now: x.now, steps: x.steps })),
        }
      : undefined,
    agenda: agenda.map((a) => ({ id: a.id, text: a.text, weight: a.weight, source: a.source, pinned: !!a.pinned })),
    asks: (P.asks ?? []).map((a) => ({
      by: P.parties.find((p) => p.id === a.by)?.short ?? a.by,
      text: askText(ctx, a),
      until: date(a.until),
      monthsLeft: Math.max(0, a.until - ctx.turn),
      kind: a.kind,
      /** 0.17.1: the budget demand is met in one tap */
      fix: a.kind === 'budget' && a.key ? { type: 'budget.set' as const, priorities: { ...st.budgetPriorities, [a.key]: 2 } } : undefined,
    })),
    /** 0.17.1: the cabinet's line — since when, the fatigue (the vote's factor) and the majority */
    cabinet:
      lead && st.parliament
        ? {
            name: lead.name,
            years: lead.fatigue ?? 0,
            vote: Math.round(fatigueFactor(ctx, lead) * 100) / 100,
            seats: st.parliament.cabinet.reduce((t, pid) => t + (st.parliament!.seats[pid] ?? 0), 0),
            total: Object.values(st.parliament.seats).reduce((t: number, n) => t + (n ?? 0), 0),
          }
        : undefined,
    leaveThreat: P.leaveThreat ? { party: P.parties.find((p) => p.id === P.leaveThreat!.party)?.short ?? P.leaveThreat.party, monthsLeft: Math.max(0, P.leaveThreat.until - ctx.turn) } : undefined,
    motion: motionOpen ? motionForecast(ctx, id) ?? undefined : undefined,
    lead: lead ? { short: lead.short, fatigue: lead.fatigue ?? 0, cohesion: r0(lead.cohesion ?? 0) } : undefined,
    governs: governors(ctx, id).kind,
    exceptionUntil: P.exceptionUntil && P.exceptionUntil > ctx.turn ? date(P.exceptionUntil) : undefined,
    crownUntil: P.crownUntil && P.crownUntil > ctx.turn ? date(P.crownUntil) : undefined,
    threats: P.groups.filter((g) => g.ladder && !g.banned).map((g) => ({ group: g.name, id: g.id, step: g.ladder!.step, phase: g.ladder!.phase, name: ladderSteps(g.type)[g.ladder!.step - 1]?.name ?? '', monthsLeft: Math.max(0, g.ladder!.until - ctx.turn) })),
  };
}
