// Spec 0.17.0 Parte F (ui-1 to ui-5, sub-6, age-3, ai-3): what the politics screens show of the living politics —
// parties with cohesion and wings, groups with grudge, threats, subgroups and a face, the government's program and
// agenda, and the seal of fit with the agenda on everything the player can back or refuse. Pure.
import type { InterestGroup, LawId, Party, StateId } from '@mp/shared';
import { formatDatePt, addMonths } from '@mp/shared';
import type { Ctx } from './ctx';
import { IDEOLOGY_PT } from './rules/describe';
import { governors, lawLevel, lawLevelName, lawName, wordOf } from './systems/factions';
import { lawDef, lawMax, lawMin, lawOption, fxText, optionLocks, lockText, missingRequirement, typeIdeal } from './systems/lawbook';
import { disciplineOf, leaderTerm, platformOf, wingSeats } from './systems/parties';
import { askText, governmentProgram, leadingParty } from './systems/government';
import { defuseOptions, ladderSteps } from './systems/grudge';
import { agendaFit, balanceOf, governmentAgenda, type AgendaItem } from './systems/govagenda';
import { factionLeader, favorCost, groupFace, hegemonOf, hegemonyParts } from './systems/subgroups';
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
    .map(([law, e]) => ({ law, name: lawName(law), now: lawLevelName(law, lawLevel(ctx, id, law)), wants: lawLevelName(law, Math.round(e[0])), ok: Math.round(e[0]) === lawLevel(ctx, id, law) }));
  const aff = Object.entries(pl.affinity)
    .filter(([x, v]) => Math.abs(v ?? 0) >= 15 && ctx.exists(x))
    .sort((a, b) => Math.abs(b[1]!) - Math.abs(a[1]!) || (a[0] < b[0] ? -1 : 1))
    .slice(0, 2)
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
    leader: leader && !leader.died ? { id: leader.id, name: leader.name, culture: leader.culture, role: leader.role, loyalty: r0(p.loyalty ?? 50), temper: r0(p.temper ?? 50), term: Math.round(leaderTerm(ctx, p)) } : undefined,
    trust: r0(p.trust),
    credibility: isPlayer ? wordOf(p) : undefined,
    fatigue: p.fatigue ?? 0,
    out: p.outUntil && p.outUntil > ctx.turn ? formatDatePt(addMonths(ctx.s.meta.date, p.outUntil - ctx.turn)) : undefined,
    platform: laws,
    history: (p.history ?? []).slice(-5).reverse().map((h) => ({ date: formatDatePt(addMonths(ctx.s.meta.date, h.turn - ctx.turn)), text: h.text })),
    fit: isPlayer ? seal(ctx, id, { kind: 'party', id: p.id }, agenda) : undefined,
  };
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
  return {
    id: g.id,
    grudge: r0(g.grudge ?? 0),
    lines: [40, 60, 80],
    grievances: (g.grievances ?? []).slice(-4).reverse().map((x) => ({ date: formatDatePt(addMonths(ctx.s.meta.date, x.turn - ctx.turn)), text: x.text, value: r0(x.value) })),
    threat: l && step ? { step: l.step, phase: l.phase, name: step.name, threat: step.threat, monthsLeft: Math.max(0, l.until - ctx.turn) } : undefined,
    defuse: isPlayer && l ? defuseOptions(ctx, id, g.id) : [],
    face: face ? { id: face.leader.id, name: face.leader.name, culture: face.leader.culture, role: face.leader.role, real: face.leader.real, influence: face.influence, faction: face.faction.name } : undefined,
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
        cost: isPlayer ? favorCost(ctx, id, f) : undefined,
      };
    }),
    hegemony: hp.map((h) => ({ text: h.key, value: h.value })),
    shifting: (g.factions ?? []).some((f) => f !== heg && f.share > 0.45),
    favor: favor ? (g.factions ?? []).find((f) => f.id === favor)?.name : undefined,
    fit: isPlayer ? seal(ctx, id, { kind: 'group', id: g.id }, agenda) : undefined,
  };
}

/** age-3: the seal of a law row — the step toward the agenda's target for it, or else one step up */
export function lawRowFit(ctx: Ctx, id: StateId, law: LawId, agenda: AgendaItem[]) {
  const now = lawLevel(ctx, id, law);
  const item = agenda.find((a) => a.kind === 'law' && a.law === law);
  const to = item?.level !== undefined && item.level !== now ? now + Math.sign(item.level - now) : now < lawMax(law) ? now + 1 : now - 1;
  return seal(ctx, id, { kind: 'law', law, to }, agenda);
}

/** Leis (leg-3): every option of a law, with its effects, locks, who backs it, the jump, the fit and the balance */
export function lawOptionsView(ctx: Ctx, id: StateId, law: LawId) {
  const st = ctx.s.states[id];
  if (!st?.politics) return null;
  const agenda = governmentAgenda(ctx, id);
  const now = lawLevel(ctx, id, law);
  const def = lawDef(law);
  const out = [];
  let bestFit: number | undefined;
  let bestBal: number | undefined;
  for (let lv = lawMin(law); lv <= lawMax(law); lv++) {
    const o = lawOption(law, lv);
    const fit = agendaFit(ctx, id, { kind: 'law', law, to: lv }, agenda);
    // who is for and against (the groups, by how they would feel the move)
    const backers: string[] = [];
    const opponents: string[] = [];
    for (const g of st.politics.groups) {
      if (g.banned || lv === now) continue;
      const w = typeIdeal(g.type, law)[1];
      if (w < 0.3) continue;
      const ideal = g.ideals?.[law] ?? g.factionIdeals?.[law] ?? typeIdeal(g.type, law)[0];
      const d = Math.abs(now - ideal) - Math.abs(lv - ideal);
      if (d > 0) backers.push(g.name);
      else if (d < 0) opponents.push(g.name);
    }
    const effects = Object.entries(o?.effects ?? {}).map(([k, v]) => fxText(k, v));
    const bal = balanceOf(fit, [{ text: 'apoio', value: (backers.length - opponents.length) / 2 }]);
    const missing = missingRequirement(ctx, id, law, lv);
    out.push({
      level: lv,
      name: o?.name ?? lawLevelName(law, lv),
      now: lv === now,
      effects,
      locks: optionLocks(law, lv).map((x) => lockText(x)),
      backers: backers.slice(0, 3),
      opponents: opponents.slice(0, 3),
      jump: Math.abs(lv - now),
      extraMonths: Math.max(0, Math.abs(lv - now) - 1),
      fit: { label: fit.label, score: fit.score, parts: fit.parts },
      balance: { total: bal.total, verdict: bal.verdict },
      missing: missing ?? undefined,
    });
    if (lv !== now) {
      if (bestFit === undefined || fit.score > out[bestFit - lawMin(law)].fit.score) bestFit = lv;
      if (bestBal === undefined || bal.total > out[bestBal - lawMin(law)].balance.total) bestBal = lv;
    }
  }
  return {
    law,
    name: def.name,
    pillar: def.pillar,
    now,
    options: out,
    note: bestFit !== undefined && bestBal !== undefined && bestFit !== bestBal ? 'A melhor opção pela agenda não é a melhor pelo balanço.' : undefined,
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
    asks: (P.asks ?? []).map((a) => ({ by: P.parties.find((p) => p.id === a.by)?.short ?? a.by, text: askText(ctx, a), until: date(a.until), monthsLeft: Math.max(0, a.until - ctx.turn) })),
    leaveThreat: P.leaveThreat ? { party: P.parties.find((p) => p.id === P.leaveThreat!.party)?.short ?? P.leaveThreat.party, monthsLeft: Math.max(0, P.leaveThreat.until - ctx.turn) } : undefined,
    motion: motionOpen ? motionForecast(ctx, id) ?? undefined : undefined,
    lead: lead ? { short: lead.short, fatigue: lead.fatigue ?? 0, cohesion: r0(lead.cohesion ?? 0) } : undefined,
    governs: governors(ctx, id).kind,
    exceptionUntil: P.exceptionUntil && P.exceptionUntil > ctx.turn ? date(P.exceptionUntil) : undefined,
    crownUntil: P.crownUntil && P.crownUntil > ctx.turn ? date(P.crownUntil) : undefined,
    threats: P.groups.filter((g) => g.ladder && !g.banned).map((g) => ({ group: g.name, id: g.id, step: g.ladder!.step, phase: g.ladder!.phase, name: ladderSteps(g.type)[g.ladder!.step - 1]?.name ?? '', monthsLeft: Math.max(0, g.ladder!.until - ctx.turn) })),
  };
}
