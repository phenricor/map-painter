// Derived, serializable views for the UI (docs/01 § 3: the UI receives views, not the full state).
import type { DiploActionKind, GameState, ReformId, StateId } from '@mp/shared';
import { REFORM_IDS, ageAt, formatDatePt, sortedIds } from '@mp/shared';
import { Ctx } from './ctx';
import { prestigeRanking, militaryStrength } from './systems/rank';
import { attitude, acceptance } from './systems/diplomacy';
import { reformChance } from './systems/politics';
import { canFormNation, nationCores } from './systems/nations';
import { investmentAllowed, investmentCost, provinceProduction } from './systems/economy';
import { describeTerms, desiredTerms, peaceOptions, proposalTermCost, sideOf } from './systems/war';
import { audienceAvailable, interlocutors, positionLabel } from './systems/audience';
import { evaluate } from './rules/evaluate';
import { GOVERNMENT_PT, IDEOLOGY_PT, TREATY_PT } from './rules/describe';
import { reformName } from './rules/effects';
import { currentEraName, maxIndustryFor } from './systems/tech';
import { expectedProgress, directorBudget } from './director/budget';

export interface MapData {
  turn: number;
  owner: Record<string, string>;
  controller: Record<string, string>;
  culture: Record<string, string>;
  religion: Record<string, string>;
  dev: Record<string, number>;
  unrest: Record<string, number>;
  cultureShare: Record<string, number>;
  religionShare: Record<string, number>;
  states: Record<string, { name: string; color: string; tier: string; overlord?: string; capital: string; relation: number; atWarWithPlayer: boolean; ally: boolean; rival: boolean }>;
  warFronts: { a: string; b: string }[];
  ambitionTargets: string[];
  antagonists: string[];
  player: string;
}

export function mapData(s: GameState): MapData {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const md: MapData = { turn: s.meta.turn, owner: {}, controller: {}, culture: {}, religion: {}, dev: {}, unrest: {}, cultureShare: {}, religionShare: {}, states: {}, warFronts: [], ambitionTargets: [], antagonists: [], player };
  for (const pid of sortedIds(s.provinces)) {
    const p = s.provinces[pid];
    md.owner[pid] = p.owner;
    if (p.controller !== p.owner) md.controller[pid] = p.controller;
    md.culture[pid] = p.culture;
    md.religion[pid] = p.religion;
    md.dev[pid] = p.development + p.industry;
    md.unrest[pid] = Math.round(p.unrest);
    md.cultureShare[pid] = Math.round((p.cultures[p.culture] ?? 1) * 100) / 100;
    md.religionShare[pid] = Math.round((p.religions[p.religion] ?? 1) * 100) / 100;
  }
  const allies = new Set(ctx.allies(player));
  const rivals = new Set(s.states[player]?.strategy?.contain ?? []);
  for (const id of sortedIds(s.states)) {
    const st = s.states[id];
    if (st.dead && !ctx.exists(id) && !st.flags.rebel) continue;
    md.states[id] = {
      name: st.name,
      color: st.color,
      tier: st.tier,
      overlord: st.overlord,
      capital: st.capital,
      relation: Math.round(ctx.relation(player, id)),
      atWarWithPlayer: ctx.atWarWith(player, id),
      ally: allies.has(id),
      rival: rivals.has(id) || (s.states[id]?.strategy?.contain.includes(player) ?? false),
    };
  }
  for (const wid of sortedIds(s.wars)) for (const f of s.wars[wid].fronts) {
    for (const a of f.attackerProvinces) for (const b of ctx.adjacency(a)) if (f.defenderProvinces.includes(b)) md.warFronts.push({ a, b });
  }
  const amb = s.ambitions.player.find((a) => a.status === 'active');
  if (amb) {
    const out = new Set<string>();
    const walk = (c: unknown) => {
      if (Array.isArray(c)) {
        if ((c[0] === 'ownsShare' || c[0] === 'formed') && typeof c[c[0] === 'formed' ? 1 : 2] === 'string') for (const p of nationCores(ctx, c[0] === 'formed' ? (c[1] as string) : (c[2] as string))) out.add(p);
        c.forEach(walk);
      } else if (typeof c === 'string' && c.startsWith('PROV_')) out.add(ctx.resolveProvince(c));
    };
    for (const m of amb.milestones) if (!m.achievedOn) walk(m.condition);
    md.ambitionTargets = [...out].sort();
    md.antagonists = amb.antagonists.map((a) => a.state).filter((x): x is string => !!x);
  }
  return md;
}

export interface TopBarView {
  date: string;
  dateShort: { year: number; month: number };
  turn: number;
  player: string;
  name: string;
  color: string;
  treasury: number;
  monthlyNet: number;
  income: number;
  expenses: number;
  incomeBreakdown: Record<string, number>;
  expenseBreakdown: Record<string, number>;
  debt: number;
  stability: number;
  stabilityBreakdown: Record<string, number>;
  legitimacy: number;
  prestige: number;
  prestigeRank: number;
  infamy: number;
  warExhaustion: number;
  government: string;
  ideology: string;
  era: string;
  pendingEvents: number;
  incoming: number;
  atWar: boolean;
  gameOver: boolean;
  aiCost?: number;
}

export function topBar(s: GameState): TopBarView {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const st = s.states[id];
  const rank = prestigeRanking(ctx).indexOf(id) + 1;
  return {
    date: formatDatePt(s.meta.date),
    dateShort: { year: s.meta.date.year, month: s.meta.date.month },
    turn: s.meta.turn,
    player: id,
    name: st?.name ?? id,
    color: st?.color ?? '#888',
    treasury: Math.round(st?.treasury ?? 0),
    monthlyNet: Math.round(((st?.income ?? 0) - (st?.expenses ?? 0)) * 10) / 10,
    income: Math.round((st?.income ?? 0) * 10) / 10,
    expenses: Math.round((st?.expenses ?? 0) * 10) / 10,
    incomeBreakdown: st?.incomeBreakdown ?? {},
    expenseBreakdown: st?.expenseBreakdown ?? {},
    debt: Math.round(st?.debt ?? 0),
    stability: Math.round(st?.stability ?? 0),
    stabilityBreakdown: st?.stabilityBreakdown ?? {},
    legitimacy: Math.round(st?.legitimacy ?? 0),
    prestige: Math.round(st?.prestige ?? 0),
    prestigeRank: rank,
    infamy: Math.round(st?.infamy ?? 0),
    warExhaustion: Math.round(st?.warExhaustion ?? 0),
    government: GOVERNMENT_PT[st?.government ?? 'absolute_monarchy'],
    ideology: IDEOLOGY_PT[st?.rulingIdeology ?? 'conservative'],
    era: currentEraName(s.meta.date.year),
    pendingEvents: s.pendingEvents.length,
    incoming: s.diplomacy.incoming.length,
    atWar: ctx.atWar(id),
    gameOver: !ctx.exists(id),
  };
}

export function provinceView(s: GameState, pid: string) {
  const ctx = new Ctx(s);
  const p = s.provinces[pid];
  if (!p) return null;
  const player = s.meta.playerState;
  const movements = sortedIds(s.movements)
    .map((m) => s.movements[m])
    .filter((m) => !m.dead && m.supportProvinces.includes(pid) && m.state === p.owner)
    .map((m) => ({ id: m.id, name: m.name, strength: Math.round(m.strength), kind: m.kind }));
  const owner = s.states[p.owner];
  const investments = (['railway', 'industry', 'schools', 'fortress', 'port'] as const).map((k) => ({
    kind: k,
    blocked: p.owner === player ? investmentAllowed(ctx, player, k, pid) : 'Província não é sua',
    cost: p.owner === player ? investmentCost(ctx, player, k, pid) : 0,
    inProgress: owner?.investments.find((i) => i.province === pid && i.kind === k)?.monthsLeft,
  }));
  return {
    id: pid,
    name: p.name,
    modernName: p.modernName,
    owner: p.owner,
    ownerName: owner?.name ?? p.owner,
    controller: p.controller,
    controllerName: s.states[p.controller]?.name ?? p.controller,
    cores: p.cores.map((c) => ({ id: c, name: s.states[c]?.name ?? c })),
    population: Math.round(p.population),
    cultures: Object.entries(p.cultures).sort((a, b) => b[1] - a[1]).map(([id, share]) => ({ id, name: ctx.content.cultures.find((c) => c.id === id)?.name ?? id, share, color: ctx.content.cultures.find((c) => c.id === id)?.color ?? '#999' })),
    religions: Object.entries(p.religions).sort((a, b) => b[1] - a[1]).map(([id, share]) => ({ id, name: ctx.content.religions.find((c) => c.id === id)?.name ?? id, share, color: ctx.content.religions.find((c) => c.id === id)?.color ?? '#999' })),
    development: p.development,
    industry: p.industry,
    maxIndustry: owner ? maxIndustryFor(owner.tech.industry) : 4,
    infrastructure: p.infrastructure,
    literacy: Math.round(p.literacy * 100),
    unrest: Math.round(p.unrest),
    terrain: p.terrain,
    port: p.port,
    fortLevel: p.fortLevel,
    seaZone: p.seaZone ? ctx.content.seaZones[p.seaZone]?.name : undefined,
    capitalOf: p.capitalOf,
    production: Math.round(provinceProduction(ctx, pid)),
    movements,
    investments,
    isPlayer: p.owner === player,
  };
}

export function stateView(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st) return null;
  const player = s.meta.playerState;
  const isPlayer = id === player;
  const rel = ctx.relation(player, id);
  const ruler = s.characters[st.ruler];
  const chars = sortedIds(s.characters)
    .map((c) => s.characters[c])
    .filter((c) => c.state === id && !c.died && c.role !== 'none')
    .sort((a, b) => roleOrder(a.role) - roleOrder(b.role))
    .slice(0, 16)
    .map((c) => ({
      id: c.id,
      name: c.name,
      title: c.title,
      role: c.role,
      age: ageAt(c.born, s.meta.date),
      traits: c.traits.map((t) => ctx.content.traits.find((x) => x.id === t)?.name ?? t),
      ideology: IDEOLOGY_PT[c.ideology],
      competence: c.competence,
      persona: isPlayer || rel > 0 ? c.persona : '',
      memoryOfPlayer: c.memory.filter((m) => m.withState === player).slice(-6).map((m) => ({ date: formatDatePt(m.date), kind: m.kind, summary: m.summary, sentiment: m.sentiment })),
      opinionOfPlayer: Math.round(c.opinionOf[player] ?? 0),
    }));
  const visibility = isPlayer ? 3 : rel < 0 ? 1 : rel > 50 ? 3 : 2;
  const amb = isPlayer ? undefined : s.ambitions.ai[id];
  const treaties = ctx.treatiesOf(id).filter((t) => t.type !== 'truce' || isPlayer).map((t) => ({ id: t.id, type: t.type, typeName: TREATY_PT[t.type], name: t.name, members: t.members.map((m) => s.states[m]?.name ?? m), expires: t.expires ? formatDatePt(t.expires) : undefined }));
  const reforms = REFORM_IDS.map((r) => ({
    id: r,
    name: reformName(r),
    level: st.reforms[r] ?? 0,
    chanceUp: isPlayer ? Math.round(reformChance(ctx, id, r, 1) * 100) : undefined,
    chanceDown: isPlayer ? Math.round(reformChance(ctx, id, r, -1) * 100) : undefined,
  }));
  const movements = st.movements
    .map((m) => s.movements[m])
    .filter((m) => m && !m.dead)
    .map((m) => ({ id: m.id, name: m.name, kind: m.kind, goal: m.goal, strength: Math.round(m.strength), radicalism: Math.round(m.radicalism), leader: m.leader ? s.characters[m.leader]?.name : undefined, provinces: m.supportProvinces.length }));
  const att = isPlayer ? undefined : attitude(ctx, id, player);
  const nations = isPlayer
    ? ctx.content.nations
        .filter((n) => n.formable && (n.formableBy.includes(id) || n.cultures.includes(st.primaryCulture)))
        .map((n) => ({ id: n.id, name: n.name, ...canFormNation(ctx, id, n.id) }))
    : [];
  return {
    id,
    name: st.name,
    adjective: st.adjective,
    color: st.color,
    tier: st.tier,
    isPlayer,
    visibility,
    government: GOVERNMENT_PT[st.government],
    governmentId: st.government,
    ideology: IDEOLOGY_PT[st.rulingIdeology],
    ruler: ruler ? { id: ruler.id, name: ruler.name, age: ageAt(ruler.born, s.meta.date), traits: ruler.traits.map((t) => ctx.content.traits.find((x) => x.id === t)?.name ?? t) } : undefined,
    capital: s.provinces[st.capital]?.name,
    provinces: ctx.provincesOf(id).length,
    population: Math.round(ctx.population(id)),
    culture: ctx.content.cultures.find((c) => c.id === st.primaryCulture)?.name,
    religion: ctx.content.religions.find((c) => c.id === st.stateReligion)?.name,
    treasury: visibility >= 2 ? Math.round(st.treasury) : undefined,
    income: visibility >= 2 ? Math.round(st.income * 10) / 10 : undefined,
    expenses: visibility >= 2 ? Math.round(st.expenses * 10) / 10 : undefined,
    debt: visibility >= 2 ? Math.round(st.debt) : undefined,
    taxLevel: st.taxLevel,
    tariffLevel: st.tariffLevel,
    budgetPriorities: isPlayer ? st.budgetPriorities : undefined,
    investments: isPlayer ? st.investments.map((i) => ({ ...i, provinceName: s.provinces[i.province]?.name })) : [],
    stability: Math.round(st.stability),
    legitimacy: Math.round(st.legitimacy),
    prestige: Math.round(st.prestige),
    infamy: Math.round(st.infamy),
    warExhaustion: Math.round(st.warExhaustion),
    army: { size: Math.round(st.army.size), quality: Math.round(st.army.quality), doctrine: st.army.doctrine, mobilized: st.army.mobilized, strength: Math.round(militaryStrength(ctx, id)) },
    navy: { ships: st.navy.ships, quality: Math.round(st.navy.quality), steam: st.navy.steam },
    tech: Object.fromEntries(Object.entries(st.tech).map(([k, v]) => [k, Math.round(v * 100) / 100])),
    literacy: Math.round(ctx.avgLiteracy(id) * 100),
    industry: ctx.industryTotal(id),
    reforms: visibility >= 2 ? reforms : [],
    movements: visibility >= 2 ? movements : [],
    characters: visibility >= 2 ? chars : chars.filter((c) => c.role === 'ruler'),
    treaties,
    relation: Math.round(rel),
    attitude: att?.attitude,
    attitudeWhy: att?.why,
    ambition: (isPlayer || s.settings.showAiAmbitions) && amb ? { title: amb.title, text: amb.text, progress: amb.progress } : undefined,
    overlord: st.overlord ? s.states[st.overlord]?.name : undefined,
    vassals: st.vassals.map((v) => s.states[v]?.name ?? v),
    colonies: sortedIds(s.exterior.colonies).filter((c) => s.exterior.colonies[c].owner === id).map((c) => ({ id: c, name: s.exterior.colonies[c].name, value: s.exterior.colonies[c].value, unrest: Math.round(s.exterior.colonies[c].unrest) })),
    nations,
    atWar: ctx.atWar(id),
    canAudience: isPlayer ? undefined : audienceAvailable(ctx, id),
    interlocutors: isPlayer ? [] : interlocutors(ctx, id).map((c) => ({ id: c, name: s.characters[c]?.name, role: s.characters[c]?.role })),
    casusBelli: s.diplomacy.casusBelli.filter((c) => c.from === player && c.to === id).map((c) => ({ type: c.type, expires: formatDatePt(c.expires) })),
  };
}

function roleOrder(r: string): number {
  return ['ruler', 'heir', 'head_of_government', 'foreign_minister', 'minister', 'general', 'admiral', 'diplomat', 'pretender', 'agitator', 'cleric', 'industrialist', 'none'].indexOf(r);
}

const DIPLO_ACTIONS: DiploActionKind[] = ['improve_relations', 'alliance', 'defensive_pact', 'non_aggression', 'guarantee', 'military_access', 'customs_union', 'dynastic_marriage', 'sphere', 'subsidy', 'insult', 'fabricate_claim', 'support_movement'];
export const DIPLO_ACTION_PT: Record<string, string> = {
  improve_relations: 'Melhorar relações',
  alliance: 'Propor aliança',
  defensive_pact: 'Pacto defensivo',
  non_aggression: 'Não agressão',
  guarantee: 'Garantir independência',
  military_access: 'Acesso militar',
  customs_union: 'União aduaneira',
  dynastic_marriage: 'Casamento dinástico',
  sphere: 'Esfera de influência',
  subsidy: 'Oferecer subsídio',
  insult: 'Insultar',
  fabricate_claim: 'Forjar reivindicação',
  support_movement: 'Apoiar movimento',
  declare_war: 'Declarar guerra',
  join_war: 'Pedir entrada na guerra',
  demand_province: 'Exigir província',
};

export function diplomacyOptions(s: GameState, target: StateId) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  return DIPLO_ACTIONS.map((a) => {
    const unilateral = ['improve_relations', 'insult', 'subsidy', 'fabricate_claim', 'support_movement'].includes(a);
    const acc = unilateral ? undefined : acceptance(ctx, player, target, a);
    return { action: a, label: DIPLO_ACTION_PT[a] ?? a, unilateral, S: acc?.S, T: acc?.T, parts: acc?.parts, position: acc ? positionLabel(acc.S, acc.T) : undefined };
  });
}

export function diplomacyOverview(s: GameState) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const ranking = prestigeRanking(ctx);
  return ranking
    .filter((id) => id !== player)
    .map((id) => {
      const att = attitude(ctx, id, player);
      return { id, name: s.states[id].name, color: s.states[id].color, tier: s.states[id].tier, relation: Math.round(ctx.relation(player, id)), attitude: att.attitude, why: att.why, rank: ranking.indexOf(id) + 1, ally: ctx.allies(player).includes(id), atWar: ctx.atWarWith(player, id) };
    });
}

export function warsView(s: GameState) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  return sortedIds(s.wars).map((wid) => {
    const w = s.wars[wid];
    const side = sideOf(w, player);
    const myScore = side === 'att' ? w.warScore : side === 'def' ? -w.warScore : w.warScore;
    return {
      id: wid,
      name: w.name,
      started: formatDatePt(w.started),
      months: s.meta.turn - w.startTurn,
      attackers: w.attackers.map((a) => ({ id: a, name: s.states[a]?.name ?? a })),
      defenders: w.defenders.map((a) => ({ id: a, name: s.states[a]?.name ?? a })),
      warScore: w.warScore,
      myScore,
      playerSide: side,
      exhaustion: Object.fromEntries(Object.entries(w.exhaustion).map(([k, v]) => [k, Math.round(v)])),
      civil: !!w.civil,
      fronts: w.fronts
        .filter((f) => !side || [f.attacker, f.defender].some((x) => (side === 'att' ? w.attackers : w.defenders).includes(x)))
        .map((f) => {
          const mine = side ? (side === 'att' ? w.attackers.includes(f.attacker) : w.defenders.includes(f.defender)) : false;
          const iAmAttacker = mine && f.attacker === player;
          const r = f.last;
          const myForce = r ? (iAmAttacker || (mine && side === 'att') ? r.attackerForce : r.defenderForce) : 0;
          const theirForce = r ? (iAmAttacker || (mine && side === 'att') ? r.defenderForce : r.attackerForce) : 0;
          const ratio = theirForce > 0 ? myForce / theirForce : 1;
          return {
            id: f.id,
            name: f.name,
            attacker: s.states[f.attacker]?.name ?? f.attacker,
            defender: s.states[f.defender]?.name ?? f.defender,
            mine: f.attacker === player || f.defender === player,
            posture: f.attacker === player ? f.attackerPosture : f.defenderPosture,
            share: s.states[player]?.frontOrders?.[`${wid}/${f.id}`]?.share,
            last: r,
            forecast: ratio > 1.3 ? 'vantagem clara' : ratio > 1.05 ? 'vantagem' : ratio > 0.95 ? 'equilíbrio' : ratio > 0.75 ? 'em risco' : 'desvantagem séria',
            provinces: [...f.attackerProvinces, ...f.defenderProvinces].length,
            naval: !!f.naval,
          };
        }),
      peace: side ? peaceOptions(ctx, w, player) : undefined,
      suggestedTerms: side ? (() => {
        const t = desiredTerms(ctx, w, side, Math.max(0, myScore));
        return { terms: t, text: describeTerms(ctx, t), cost: t.reduce((a, x) => a + proposalTermCost(ctx, w, side, x), 0) };
      })() : undefined,
    };
  });
}

export function ambitionView(s: GameState) {
  const ctx = new Ctx(s);
  const amb = s.ambitions.player.filter((a) => a.status === 'active' || a.status === 'achieved').slice(-2);
  return amb.map((a) => {
    const next = a.milestones.find((m) => !m.achievedOn && m.requires.every((r) => a.milestones.find((x) => x.id === r)?.achievedOn));
    return {
      id: a.id,
      title: a.title,
      text: a.text,
      status: a.status,
      progress: a.progress,
      expected: Math.round(expectedProgress(ctx, a) * 100) / 100,
      plausibility: a.plausibility,
      deadline: a.deadline ? formatDatePt(a.deadline) : undefined,
      milestones: a.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, hint: m.hint, achieved: m.achievedOn ? formatDatePt(m.achievedOn) : undefined, current: next?.id === m.id, ready: evaluate(m.condition, ctx, { $THIS: s.meta.playerState }) })),
      antagonists: a.antagonists.map((x) => ({ ...x, name: x.state ? s.states[x.state]?.name : x.movement ? s.movements[x.movement]?.name : x.character ? s.characters[x.character]?.name : '', attitude: x.state && ctx.exists(x.state) ? attitude(ctx, x.state, s.meta.playerState).attitude : undefined })),
      budget: directorBudget(ctx, a),
    };
  });
}

export function eventsView(s: GameState) {
  return s.pendingEvents.map((pe) => ({ uid: pe.uid, expiresIn: pe.expiresTurn - s.meta.turn, ...pe.event }));
}

export function chronicleView(s: GameState, opts: { kind?: string; state?: string; minImportance?: number; limit?: number } = {}) {
  let list = s.chronicle;
  if (opts.kind) list = list.filter((e) => e.kind.startsWith(opts.kind!));
  if (opts.state) list = list.filter((e) => e.actors.includes(opts.state!));
  if (opts.minImportance) list = list.filter((e) => e.importance >= opts.minImportance!);
  return list.slice(-(opts.limit ?? 400)).map((e) => ({ date: formatDatePt(e.date), year: e.date.year, month: e.date.month, kind: e.kind, text: e.text, importance: e.importance, prose: e.prose, fallback: e.fallback, actors: e.actors }));
}

export function congressesView(s: GameState) {
  const player = s.meta.playerState;
  return s.diplomacy.congresses
    .filter((c) => c.status === 'open' || s.meta.turn - (c.started.year * 12 + c.started.month - 1 - 1840 * 12) < 24)
    .map((c) => ({
      id: c.id,
      topic: c.topic,
      city: c.city,
      round: c.round,
      rounds: c.rounds,
      status: c.status,
      member: c.members.includes(player),
      members: c.members.map((m) => ({ id: m, name: s.states[m]?.name ?? m })),
      proposals: c.proposals.map((p) => ({ id: p.id, by: s.states[p.by]?.name ?? p.by, description: p.description, votes: Object.entries(p.votes).map(([k, v]) => ({ state: s.states[k]?.name ?? k, vote: v })), myVote: p.votes[player] })),
    }));
}

export function incomingView(s: GameState) {
  return s.diplomacy.incoming.filter((m) => m.to === s.meta.playerState).map((m) => ({ id: m.id, from: m.from, fromName: s.states[m.from]?.name ?? m.from, action: m.action, text: m.text, expiresIn: m.expiresTurn - s.meta.turn }));
}

export function reformOptions(s: GameState): { id: ReformId; name: string }[] {
  return REFORM_IDS.map((r) => ({ id: r, name: reformName(r) }));
}

export function coloniesView(s: GameState) {
  const ctx = new Ctx(s);
  return {
    scramble: s.exterior.scramble,
    colonies: sortedIds(s.exterior.colonies).map((c) => {
      const col = s.exterior.colonies[c];
      return { id: c, name: col.name, owner: col.owner, ownerName: col.owner ? ctx.stateName(col.owner) : null, region: col.region, value: col.value, unrest: Math.round(col.unrest), claimable: !col.owner && s.exterior.scramble && (col.claimableFrom ?? 0) <= s.meta.date.year };
    }),
    powers: sortedIds(s.exterior.powers).map((p) => ({ id: p, name: s.exterior.powers[p].name, power: Math.round(s.exterior.powers[p].power), attitude: Math.round(s.exterior.powers[p].attitude[s.meta.playerState] ?? 0) })),
  };
}

export function playableStates(s: GameState) {
  const ctx = new Ctx(s);
  return ctx
    .liveStates()
    .filter((id) => s.states[id].tier !== 'insurgent')
    .map((id) => ({ id, name: s.states[id].name, tier: s.states[id].tier, color: s.states[id].color, provinces: ctx.provincesOf(id).length, government: GOVERNMENT_PT[s.states[id].government], ambitions: ctx.content.ambitions.filter((a) => a.state === id).map((a) => ({ id: a.id, title: a.title, text: a.text, historical: a.historical })) }))
    .sort((a, b) => ['great_power', 'secondary', 'minor'].indexOf(a.tier) - ['great_power', 'secondary', 'minor'].indexOf(b.tier) || a.name.localeCompare(b.name, 'pt'));
}
