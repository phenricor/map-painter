// Derived, serializable views for the UI (docs/01 § 3: the UI receives views, not the full state).
import { COMMON_NAMES } from './stateNames';
import { ladderSteps } from './systems/grudge';
import { lawSides, lawRowFit, politicsLive } from './views-politics';
import { governmentAgenda } from './systems/govagenda';
import { lawDef, lawLock, optionLocks } from './systems/lawbook';
import { purposeOptions } from './populationViews';
import { OPINION_PT, censorBlock, opinionOf, opinionWeight, retreatMult } from './systems/opinion';
import { provinceWages, resourceTags, worldPerHead } from './systems/gdp';
import { comparable, declareBlock, powerRatio, removeBlock, rivalSlots, rivalledBy, rivalsOf, rivalsOfRivals } from './systems/rivals';
import { AREA_PT as CONCERT_AREA_PT, areaOfState, cohesionForecast, cohesionOf, convokeConcertBlocked, delegationWeight, lobbyPrice, recentAcquisitions, revisionBlocked, revisionWait } from './systems/congress';
import { playerConveneOutlook, topicFor } from './systems/convene';
import { capitalMoveBlocked, capitalMoveCost } from './systems/capital';
import { colonizations, colonizeBlocked, colonyCost, colonyMonths, colonyTech, isNativeLand, resistChance } from './systems/colonize';
import { navalStrength, reachKm, reachZones, transportCapacity } from './systems/naval';
import { autoPick, availableTechs, hasTech, researchPoints, techCost, techEra, techIndex } from './systems/research';
import { decisionBlocked, decisionPreview } from './systems/tech';
import { claimReqs, colonyBuyers, colonyPrice, garrisonCost } from './systems/exterior';
import { colonyCandidates, colonyRisk } from './systems/colonize';
import { unionConditions } from './systems/nations';
import { pledgeIn, type FavorAsk } from './systems/favors';
import type { BillDraft, BudgetPriorities, Congress, Continent, CongressProposal, DiploActionKind, GameState, GroupType, InvestmentKind, LawId, PlayerAction, ReformId, StateDecision, StateId, TechBranch, TechDef, WorldFacts, WorldFactsState } from '@mp/shared';
import { CONTINENTS, CONTINENT_PT, LAW_IDS, REFORM_IDS, TECH_BRANCHES, addMonths, ageAt, formatDatePt, sortedIds } from '@mp/shared';
import { Ctx } from './ctx';
import { rulingFor, rulingOutlook } from './systems/rulings';
import { prestigeRanking, militaryStrength, ownPowerScore, powerScore, prestigeSources, vassalPower, SECONDARY_TOP } from './systems/rank';
import { attitude, acceptance, cessionBlocked, diploBlocked, immigrationRegions, immigrationSubsidy, provincePrice, provinceWanted, UNILATERAL, unionLedBy, unionOf } from './systems/diplomacy';
import { disloyaltyCost, treatyBond } from './systems/loyalty';
import { proposalDetails, unilateralEffect } from './views-diplo';
import { legitimacyBreakdown, movementTargetParts, reformChance, reformCooldown, repressCooldown } from './systems/politics';
import { movementExtras, regimeOptions } from './systems/statecraft';
import { Desk, groupShort, type DeskOption } from './systems/desk';
import { flagOf, type FlagRef } from './systems/identity';
import { borrowBlocked, debtView } from './systems/debt';
import { canFormNation, nationCores, nationDef, unionPartners } from './systems/nations';
import { collectReach, investmentAllowed, investmentCost, investmentGain, maneuversBlocked, peaceWorksOf, provinceProduction, railBonus, stateCapacityParts, worksGain } from './systems/economy';
import { ORIGIN_PT, concessionEffects, concessionGain, investmentClimate, monthsToRaise, offerBlocked, offerPayback } from './systems/opportunities';
import { provinceWorks, workItem } from './economyViews';
import { billBlocked, billById, lawCooldown, billsView, campaignOptions, checkDraft, openBills, previewLawBill, supportPreview } from './systems/bills';
import { AXIS, PARTY_PT, backCost, cabinetName, cabinetSeats, coalitionOptions, reformVote, voteShares } from './systems/parliament';
import { GROUP_TYPE_PT, PRESSES, approvalTarget, conspiracyRisk, dealCheck, electorateShare, governors, groupById,  lawIdeal, lawLevel, lawWeight, lawLevelName, lawMax, lawMin, lawName, lawVeto, lawVote, partyById, partyLabel, vetoMode, warBlocked, warVeto } from './systems/factions';
import { describeTerms, desiredTerms, joinWarCheck, peaceOptions, proposalTermCost, sideOf } from './systems/war';
import { contactLines, planView, seasView, theatersView } from './views-theaters';
import { zonesOfSea } from './systems/seas';
import { peaceView } from './views-peace';
import { audienceAvailable, interlocutors, positionLabel } from './systems/audience';
import { bind, evaluate, resolveValue } from './rules/evaluate';
import { GOVERNMENT_PT, IDEOLOGY_PT, TREATY_PT } from './rules/describe';
import { reformName } from './rules/effects';
import { currentEraName, maxIndustryFor } from './systems/tech';
import { expectedProgress, quarterBudget } from './director/budget';
import { choiceBlocked, bindingsFor } from './systems/events';
import { congressTemplates, failureStakes, forecastCongress, proposalStakes } from './systems/congress-floor';
import { absenceCost, lobbyOffer } from './systems/congress';
import { conditionGuide } from './systems/guide';

import { INTEREST_PT, interestIn, interestMap, interestQuota, interestsOf, levelRank, regionName, regionOf, regionsHeld, subregionName, subregionOf } from './systems/regions';
import { AUTONOMY_PT, autonomyOf, credibilityOf, influenceOf, sphereBlock, sphereLoad, sphereMembers, tributeShare } from './systems/spheres';
import { openPlays, sidePower } from './systems/plays';
import { peaceLetterView, playFlowView, warAttention, warFlowView } from './views-war';
import { reachMenu } from './views-orders';

export interface MapData {
  turn: number;
  owner: Record<string, string>;
  controller: Record<string, string>;
  culture: Record<string, string>;
  religion: Record<string, string>;
  dev: Record<string, number>;
  unrest: Record<string, number>;
  /** infrastructure level, and whether the province is on its owner's rail network (docs/03 § 2.7) */
  rail: Record<string, number>;
  railNet: Record<string, 1>;
  railLevel: number;
  cultureShare: Record<string, number>;
  religionShare: Record<string, number>;
  /** spec 0.10.2 map-5: every culture (religion) of a province from 5%, at most 4, largest first */
  cultureMix: Record<string, [string, number][]>;
  religionMix: Record<string, [string, number][]>;
  states: Record<string, { name: string; short: string; flag: FlagRef; color: string; tier: string; overlord?: string; capital: string; relation: number; atWarWithPlayer: boolean; ally: boolean; rival: boolean; sphereOf?: string; lead?: boolean; autonomy?: string; contested?: boolean; native?: boolean; rebel?: boolean }>;
  /** strategic region of each province, and the player's interests (docs/11 § 5.1) */
  region: Record<string, string>;
  /** spec 0.14.0 geo-1: the region (inside a country) of each province, and the names */
  subregion: Record<string, string>;
  subregionNames: Record<string, string>;
  interests: string[];
  pendingInterests: string[];
  /** average tech level per state (Tecnologia mode) and the player's naval reach (Alcance naval mode, docs/11 § 10.2) */
  techLevel: Record<string, number>;
  reachZones: string[];
  /** states whose fleets reach the player's coasts with real force */
  navalThreats: string[];
  warFronts: { a: string; b: string }[];
  /** spec 0.18.0 ui-6: the War lens — each state's side in the player's main war, the seas' dominance and the theaters */
  warLens?: { war: string; name: string; side: Record<string, 'me' | 'ally' | 'enemy'>; seas: Record<string, 'us' | 'them' | 'contested'>; theaters: { id: string; name: string; provinces: string[] }[] };
  ambitionTargets: string[];
  antagonists: string[];
  /** spec 0.10.0 riv-5: the player's rivals, the rivals of those rivals, and who rivals the player */
  rivals: string[];
  rivalsOfRivals: string[];
  rivalledBy: string[];
  /** spec 0.10.0 pib-15: each province's value added per head against the world's (PIB por habitante mode) and its
   *  resource tags (Recursos mode) */
  gdpHead: Record<string, number>;
  resources: Record<string, string[]>;
  player: string;
}

/** ui-6: the player's war with the most theaters, seen as sides, seas and theaters */
function warLens(ctx: Ctx, me: StateId): MapData['warLens'] {
  const wars = Object.values(ctx.s.wars)
    .filter((w) => sideOf(w, me))
    .sort((a, b) => b.theaters.length - a.theaters.length || (a.id < b.id ? -1 : 1));
  const w = wars[0];
  if (!w) return undefined;
  const side = sideOf(w, me)!;
  const mine = new Set([me, ...(ctx.s.states[me]?.vassals ?? [])]);
  const out: Record<string, 'me' | 'ally' | 'enemy'> = {};
  for (const x of w.attackers) out[x] = side === 'att' ? (mine.has(x) ? 'me' : 'ally') : 'enemy';
  for (const x of w.defenders) out[x] = side === 'def' ? (mine.has(x) ? 'me' : 'ally') : 'enemy';
  const seas: Record<string, 'us' | 'them' | 'contested'> = {};
  for (const z of w.seas ?? []) {
    const word = z.dominance === side ? 'us' : z.dominance ? 'them' : z.squadrons.length ? 'contested' : undefined;
    if (!word) continue;
    // a strait carries its two zones
    for (const zone of zonesOfSea(ctx, z.zone)) seas[zone] = word;
  }
  const theaters = w.theaters.filter((t) => t.attProvinces.length || t.defProvinces.length).map((t) => ({ id: t.id, name: t.name, provinces: [...t.attProvinces, ...t.defProvinces] }));
  return { war: w.id, name: w.name, side: out, seas, theaters };
}

export function mapData(s: GameState): MapData {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const md: MapData = { turn: s.meta.turn, owner: {}, controller: {}, culture: {}, religion: {}, dev: {}, unrest: {}, rail: {}, railNet: {}, railLevel: ctx.bal.railways.level, cultureShare: {}, religionShare: {}, cultureMix: {}, religionMix: {}, states: {}, warFronts: [], ambitionTargets: [], antagonists: [], rivals: rivalsOf(ctx, player), rivalsOfRivals: rivalsOfRivals(ctx, player).map((r) => r.id), rivalledBy: rivalledBy(ctx, player), player, region: {}, subregion: {}, subregionNames: {}, interests: [], pendingInterests: [], techLevel: {}, reachZones: [], navalThreats: [], gdpHead: {}, resources: {} };
  const gdpOn = !!ctx.bal.features.gdp;
  const world = gdpOn ? Math.max(1e-9, worldPerHead(ctx)) : 1;
  for (const pid of sortedIds(s.provinces)) {
    const p = s.provinces[pid];
    md.owner[pid] = p.owner;
    if (p.controller !== p.owner) md.controller[pid] = p.controller;
    md.culture[pid] = p.culture;
    md.religion[pid] = p.religion;
    md.dev[pid] = p.development + p.industry;
    md.unrest[pid] = Math.round(p.unrest);
    md.rail[pid] = p.infrastructure;
    if (ctx.railNet(p.owner).has(pid)) md.railNet[pid] = 1;
    md.cultureShare[pid] = Math.round((p.cultures[p.culture] ?? 1) * 100) / 100;
    md.religionShare[pid] = Math.round((p.religions[p.religion] ?? 1) * 100) / 100;
    const mix = (r: Record<string, number>): [string, number][] =>
      Object.entries(r)
        .filter(([, v]) => v >= 0.05)
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, 4)
        .map(([k, v]) => [k, Math.round(v * 100) / 100]);
    md.cultureMix[pid] = mix(p.cultures);
    md.religionMix[pid] = mix(p.religions);
    md.region[pid] = regionOf(ctx, pid);
    md.subregion[pid] = subregionOf(ctx, pid);
    md.subregionNames[md.subregion[pid]] ??= subregionName(ctx, md.subregion[pid]);
    if (gdpOn) md.gdpHead[pid] = Math.round((provinceWages(ctx, pid).perHead / world) * 100) / 100;
    const tags = resourceTags(ctx, pid);
    if (tags.length) md.resources[pid] = tags;
  }
  if (s.states[player]) {
    md.reachZones = [...reachZones(ctx, player).keys()].sort();
    const mine = ctx.seaZonesOf(player);
    md.navalThreats = ctx
      .liveStates()
      .filter((x) => x !== player && !ctx.allies(player).includes(x) && navalStrength(ctx, x) >= 10 && [...mine].some((z) => reachZones(ctx, x).has(z)))
      .sort();
    md.interests = [...interestsOf(ctx, player)].sort();
    md.pendingInterests = (s.states[player].pendingInterests ?? []).map((p) => p.region);
  }
  const allies = new Set(ctx.allies(player));
  const rivals = new Set(s.states[player]?.strategy?.contain ?? []);
  for (const id of sortedIds(s.states)) {
    const st = s.states[id];
    if (st.dead && !ctx.exists(id) && !st.flags.rebel) continue;
    md.techLevel[id] = Math.round(((st.tech.industry + st.tech.military + st.tech.naval + st.tech.admin) / 4) * 100) / 100;
    md.states[id] = {
      name: st.name,
      short: st.shortName ?? st.name,
      flag: flagOf(ctx, id),
      color: st.color,
      tier: st.tier,
      overlord: st.overlord,
      capital: st.capital,
      relation: Math.round(ctx.relation(player, id)),
      atWarWithPlayer: ctx.atWarWith(player, id),
      ally: allies.has(id),
      rival: rivals.has(id) || (s.states[id]?.strategy?.contain.includes(player) ?? false),
      sphereOf: st.sphereOf,
      /** stateless native land (docs/11 § 9.2): no capital marker, no diplomacy */
      native: st.flags.native !== undefined || undefined,
      /** a power with a sphere or dependencies: drawn in its own colour in the Spheres mode */
      lead: st.tier === 'great_power' || st.vassals.some((v) => ctx.exists(v)) || undefined,
      autonomy: st.overlord ? autonomyOf(ctx, id) : undefined,
      // two powers with strong influence (docs/11 § 7.6: stripes)
      contested: Object.values(st.influence ?? {}).filter((v) => v > ctx.bal.spheres.sphereRival).length >= 2 || undefined,
      /** ui-6: occupation by rebels is striped black */
      rebel: st.tier === 'insurgent' || st.flags.rebel !== undefined || undefined,
    };
  }
  md.warFronts.push(...contactLines(ctx));
  md.warLens = warLens(ctx, player);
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

/** Spec 0.10.1 map-3: the map seen from one state (the one tapped): its relations, its interests by region, its
 *  rivalries and its naval reach. Computed when the focus changes, not every month. */
export interface MapFocus {
  id: string;
  name: string;
  /** its relation with each living state, −100..100 */
  relations: Record<string, number>;
  atWar: string[];
  allies: string[];
  /** its interest level by region (1 low … 4 vital) and the declarations under way */
  interests: Record<string, number>;
  pendingInterests: string[];
  rivals: string[];
  rivalledBy: string[];
  rivalsOfRivals: string[];
  reachZones: string[];
  navalThreats: string[];
}

export function mapFocus(s: GameState, id: StateId): MapFocus | undefined {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st || !ctx.exists(id)) return undefined;
  const relations: Record<string, number> = {};
  const atWar: string[] = [];
  for (const x of ctx.liveStates()) {
    if (x === id) continue;
    relations[x] = Math.round(ctx.relation(id, x));
    if (ctx.atWarWith(id, x)) atWar.push(x);
  }
  const interests: Record<string, number> = {};
  for (const [r, i] of interestMap(ctx, id)) if (levelRank(i.level) > 0) interests[r] = levelRank(i.level);
  const mine = ctx.seaZonesOf(id);
  const allies = ctx.allies(id);
  return {
    id,
    name: st.name,
    relations,
    atWar: atWar.sort(),
    allies: [...allies].sort(),
    interests,
    pendingInterests: (st.pendingInterests ?? []).map((p) => p.region),
    rivals: rivalsOf(ctx, id),
    rivalledBy: rivalledBy(ctx, id),
    rivalsOfRivals: rivalsOfRivals(ctx, id).map((r) => r.id),
    reachZones: [...reachZones(ctx, id).keys()].sort(),
    navalThreats: ctx
      .liveStates()
      .filter((x) => x !== id && !allies.includes(x) && navalStrength(ctx, x) >= 10 && [...mine].some((z) => reachZones(ctx, x).has(z)))
      .sort(),
  };
}

export interface TopBarView {
  date: string;
  dateShort: { year: number; month: number };
  turn: number;
  player: string;
  name: string;
  shortName: string;
  flag: FlagRef;
  color: string;
  treasury: number;
  monthlyNet: number;
  /** months until the treasury runs out at today's deficit (undefined: not shrinking) */
  treasuryMonths?: number;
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
  prestigeYearly: Record<string, number>;
  tier: string;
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
  /** open investment offers (docs/03 § 2.6) */
  offers: { id: string; name: string; expiresIn: number; affordable: boolean }[];
  /** research points per month (docs/11 § 8.1) */
  research: number;
  /** the player watches from exile (the continuity event's "exile" choice; spec 0.5.0 ui-8) */
  observer?: boolean;
  /** an enemy at war with the player is mobilized while the player is not (the bottom bar's "Mobilizar", ui-barra) */
  enemyMobilized?: boolean;
  /** ids of the wars the player fights (a new one stops "Avançar 12 meses", ui-5) */
  playerWars?: string[];
}

export function topBar(s: GameState): TopBarView {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const st = s.states[id];
  // spec 0.10.0 rnk-5: the place in Power kept in January, the one that decides the tier
  const rank = (ctx.bal.features.power ? st?.ranks?.pos.power : undefined) ?? prestigeRanking(ctx).indexOf(id) + 1;
  return {
    date: formatDatePt(s.meta.date),
    dateShort: { year: s.meta.date.year, month: s.meta.date.month },
    turn: s.meta.turn,
    player: id,
    name: st?.name ?? id,
    shortName: st?.shortName ?? st?.name ?? id,
    flag: flagOf(ctx, id),
    color: st?.color ?? '#888',
    treasury: Math.round(st?.treasury ?? 0),
    monthlyNet: Math.round(((st?.income ?? 0) - (st?.expenses ?? 0)) * 10) / 10,
    treasuryMonths: st && st.income < st.expenses && st.treasury > 0 ? Math.floor(st.treasury / (st.expenses - st.income)) : undefined,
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
    prestigeYearly: st ? prestigeSources(ctx, id) : {},
    tier: st?.tier ?? 'minor',
    infamy: Math.round(st?.infamy ?? 0),
    warExhaustion: Math.round(st?.warExhaustion ?? 0),
    government: GOVERNMENT_PT[st?.government ?? 'absolute_monarchy'],
    ideology: IDEOLOGY_PT[st?.rulingIdeology ?? 'conservative'],
    era: currentEraName(s.meta.date.year),
    pendingEvents: s.pendingEvents.length,
    incoming: s.diplomacy.incoming.length,
    atWar: ctx.atWar(id),
    gameOver: !ctx.exists(id),
    offers: (st?.offers ?? []).map((o) => ({ id: o.id, name: o.name, expiresIn: Math.max(0, o.expires - s.meta.turn), affordable: !offerBlocked(ctx, id, o) })),
    research: st ? researchPoints(ctx, id) : 0,
    observer: !!s.meta.observer,
    enemyMobilized: !!st && !st.army.mobilized && ctx.exists(id) && sortedIds(s.wars).some((w) => {
      const side = sideOf(s.wars[w], id);
      const foes = side === 'att' ? s.wars[w].defenders : side === 'def' ? s.wars[w].attackers : [];
      return foes.some((f) => s.states[f]?.army.mobilized);
    }),
    playerWars: sortedIds(s.wars).filter((w) => !!sideOf(s.wars[w], id)),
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
  // spec 0.5.0 eco-5/6/9: what is missing, the loan shortcut, what each work delivers, cancelling
  const investments = provinceWorks(ctx, player, pid);
  const net = ctx.railNet(p.owner);
  const rail = {
    level: ctx.bal.railways.level,
    connected: net.has(pid),
    hasRails: p.infrastructure >= ctx.bal.railways.level,
    bonus: net.has(pid) ? Math.round(railBonus(ctx, net.size) * 100) : 0,
  };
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
    // spec 0.8.0 paz-1: the peacetime works standing here
    peaceWorks: { barracks: p.barracks ?? 0, arsenal: p.arsenal ?? 0, naval_base: p.navalBase ?? 0, police: p.police ?? 0 },
    seaZone: p.seaZone ? ctx.content.seaZones[p.seaZone]?.name : undefined,
    capitalOf: p.capitalOf,
    production: Math.round(provinceProduction(ctx, pid)),
    rail,
    movements,
    investments,
    isPlayer: p.owner === player,
    /** moving the capital here (own provinces): cost, why not, or the move in progress */
    capitalMove:
      p.owner === player && p.capitalOf !== player
        ? {
            cost: capitalMoveCost(ctx, player),
            blocked: capitalMoveBlocked(ctx, player, pid),
            inProgress: s.states[player].flags.capital_move_to === pid ? Math.max(0, Number(s.states[player].flags.capital_move_done ?? 0) - s.meta.turn) : undefined,
          }
        : undefined,
    colony: colonyView(ctx, player, pid),
    /** colonized: the colonizer gets the core this many years from now */
    coreInYears: p.colonizedAt !== undefined ? Math.max(0, Math.ceil((p.colonizedAt + ctx.bal.colonize.coreYears * 12 - s.meta.turn) / 12)) : undefined,
  };
}

/** native land: establishing a colony there (docs/11 § 9.2) */
function colonyView(ctx: Ctx, player: StateId, pid: string) {
  if (!isNativeLand(ctx, pid)) return undefined;
  const c = colonizations(ctx).find((x) => x.province === pid);
  const need = colonyTech(ctx, pid);
  return {
    by: c ? { id: c.state, name: ctx.stateName(c.state), months: Math.max(0, c.until - ctx.turn), mine: c.state === player, spent: c.cost } : undefined,
    cost: colonyCost(ctx, pid),
    months: colonyMonths(ctx, player, pid),
    tech: need?.label,
    risk: Math.round(resistChance(ctx, { state: player, province: pid, start: 0, until: 0, cost: 0 }) * 1000) / 10,
    blocked: colonizeBlocked(ctx, player, pid),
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
      // each trait with what it does in the rules, in a few words (the full description on hover)
      traitInfo: c.traits.map((t) => {
        const d = ctx.content.traits.find((x) => x.id === t);
        const e = TRAIT_EFFECT[t];
        return { id: t, name: d?.name ?? t, effect: e?.[0], tone: e?.[1] ?? 0, about: d?.description ?? '' };
      }),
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
    // with an elected chamber: how the parties would vote (docs/03 § 3.6)
    votesUp: isPlayer ? reformVote(ctx, id, r, 1) ?? undefined : undefined,
    votesDown: isPlayer ? reformVote(ctx, id, r, -1) ?? undefined : undefined,
    // with politics the wait is the defeated bill's (bills.ts); without, the yearly reform proposal's
    wait: isPlayer ? (st.politics ? lawCooldown(ctx, id, r) : reformCooldown(ctx, id, r)) : 0,
  }));
  const movements = st.movements
    .map((m) => s.movements[m])
    .filter((m) => m && !m.dead)
    .map((m) => {
      // who feeds it (the interest groups whose anger presses this kind of movement) and what they want: the root
      const feeders = (st.politics?.groups ?? []).filter((g) => PRESSES[g.type] === m.kind).sort((a, b) => a.approval - b.approval || (a.id < b.id ? -1 : 1));
      const chance = Math.max(0, Math.min(1, 0.65 - m.radicalism / 300));
      return {
        id: m.id,
        name: m.name,
        kind: m.kind,
        goal: m.goal,
        strength: Math.round(m.strength),
        radicalism: Math.round(m.radicalism),
        leader: m.leader ? s.characters[m.leader]?.name : undefined,
        provinces: m.supportProvinces.length,
        wait: isPlayer ? repressCooldown(ctx, m.id) : 0,
        fedBy: feeders.slice(0, 2).map((g) => ({ id: g.id, name: g.name, approval: Math.round(g.approval), wants: LAW_IDS.filter((law) => lawWeight(g, law) >= 0.4 && lawLevel(ctx, id, law) !== Math.round(lawIdeal(g, law))).sort((a, b) => lawWeight(g, b) - lawWeight(g, a) || (a < b ? -1 : 1)).slice(0, 2).map((law) => lawLevelName(law, lawIdeal(g, law))) })),
        repress: isPlayer ? { chance: Math.round(chance * 100), gains: [`força −15 se der certo (${Math.round(chance * 100)}%)`, `tende a ${String(ctx.bal.politics.repressTargetShift).replace("-", "−")} por ${ctx.bal.politics.repressTargetMonths} meses`], losses: ['estabilidade −5', 'legitimidade −3', 'radicalismo +10 (se falhar: +20 e força +5)'] } : undefined,
        // spec 0.11.0 mov-1: the government supports the movement (not a separatist one)
        support: isPlayer ? supportPreview(ctx, id, m.id) : undefined,
        // where it is heading and why: the parts sum to the target the engine uses
        ...(() => {
          const tp = movementTargetParts(ctx, id, m);
          return { target: Math.round(tp.target), targetParts: tp.parts, targetClamped: tp.clamped, trend: tp.target > m.strength + 1 ? 'up' : tp.target < m.strength - 1 ? 'down' : 'flat' };
        })(),
        revoltAt: ctx.bal.politics.revoltStrength,
        revoltAlways: ctx.bal.politics.revoltStrengthAbsolute,
        dissolveBelow: ctx.bal.politics.movementDissolveBelow,
        dissolveIn: m.strength < ctx.bal.politics.movementDissolveBelow ? Math.max(0, ctx.bal.politics.movementDissolveMonths - (m.lowMonths ?? 0)) : undefined,
        // spec 0.5.0 pol-1 / pol-6: the revolt rule in numbers, recognizing the culture, the autonomy law
        ...movementExtras(ctx, id, m, isPlayer),
      };
    });
  // no movement yet: the angry, strong groups close to forming one
  const nearMovement = isPlayer && st.politics ? st.politics.groups.filter((g) => g.approval < -15 && g.clout >= 6 && PRESSES_PT[g.type] && !movements.some((m) => PRESSES[g.type] === m.kind)).map((g) => ({ id: g.id, name: g.name, approval: Math.round(g.approval), clout: Math.round(g.clout), presses: PRESSES_PT[g.type]!, close: g.approval < -30 && g.clout >= 8 })) : [];
  const att = isPlayer ? undefined : attitude(ctx, id, player);
  const nations = isPlayer
    ? ctx.content.nations
        .filter((n) => n.formable && (n.formableBy.includes(id) || n.cultures.includes(st.primaryCulture)))
        .map((n) => ({ id: n.id, name: n.name, ...canFormNation(ctx, id, n.id) }))
    : [];
  return {
    id,
    name: st.name,
    shortName: st.shortName ?? st.name,
    flag: flagOf(ctx, id),
    adjective: st.adjective,
    color: st.color,
    tier: st.tier,
    isPlayer,
    native: st.flags.native !== undefined,
    visibility,
    government: GOVERNMENT_PT[st.government],
    governmentId: st.government,
    ideology: IDEOLOGY_PT[st.rulingIdeology],
    ruler: ruler ? { id: ruler.id, name: ruler.name, age: ageAt(ruler.born, s.meta.date), traits: ruler.traits.map((t) => ctx.content.traits.find((x) => x.id === t)?.name ?? t), role: ruler.role } : undefined,
    attention: isPlayer ? attentionView(ctx, id) : undefined,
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
    investments: isPlayer ? st.investments.map((i) => ({ ...i, ...workItem(ctx, id, i) })) : [],
    /** spec 0.5.0 eco-6: signed concessions */
    concessions: isPlayer ? (st.concessions ?? []).filter((c) => c.until > s.meta.turn).map((c) => ({ id: c.id, kind: c.kind, name: c.name, investor: c.investor, startsIn: Math.max(0, c.from - s.meta.turn), yearsLeft: c.until - s.meta.turn > 12 * 500 ? null : Math.ceil((c.until - s.meta.turn) / 12) })) : [],
    railNetwork: isPlayer ? railNetworkView(ctx, id) : undefined,
    capacity: capacityView(ctx, id),
    parliament: st.parliament && visibility >= 2 ? parliamentView(ctx, id, isPlayer) : undefined,
    politics: visibility >= 2 ? politicsView(ctx, id, isPlayer) : undefined,
    stability: Math.round(st.stability),
    legitimacy: Math.round(st.legitimacy),
    // where legitimacy heads and why (spec 0.5.0 pol-3)
    ...(visibility >= 2 ? (() => {
      const lb = legitimacyBreakdown(ctx, id);
      return { legitimacyTarget: Math.round(lb.target), legitimacyParts: lb.parts };
    })() : {}),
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
    nearMovement,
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
    sphere: sphereInfo(ctx, id),
    ties: tiesView(ctx, id),
  };
}

/** Sphere, influence, dependency and interests of a state (docs/11 §§ 5.1, 7) */
function sphereInfo(ctx: Ctx, id: StateId) {
  const s = ctx.s;
  const st = s.states[id];
  const player = s.meta.playerState;
  const gp = st.tier === 'great_power';
  const playerGp = s.states[player]?.tier === 'great_power';
  const ref = (x: StateId) => ({ id: x, name: s.states[x]?.name ?? x, color: s.states[x]?.color ?? '#888' });
  const held = regionsHeld(ctx, id);
  return {
    of: st.sphereOf && ctx.exists(st.sphereOf) ? { ...ref(st.sphereOf), credibility: Math.round(credibilityOf(ctx, st.sphereOf)) } : undefined,
    influence: Object.entries(st.influence ?? {})
      .filter(([g]) => ctx.exists(g))
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .map(([g, v]) => ({ ...ref(g), value: Math.round(v) })),
    autonomy: st.overlord ? AUTONOMY_PT[autonomyOf(ctx, id)] : undefined,
    autonomyId: st.overlord ? autonomyOf(ctx, id) : undefined,
    satisfaction: st.overlord ? Math.round(st.satisfaction ?? 60) : undefined,
    // spec 0.12.0 dsl-3: the overlord's troops stationed here (thousands)
    garrison: st.garrison?.size,
    tribute: st.overlord ? Math.round(tributeShare(ctx, id) * 100) : undefined,
    dependencies: st.vassals.filter((v) => ctx.exists(v)).map((v) => ({ ...ref(v), autonomy: AUTONOMY_PT[autonomyOf(ctx, v)], autonomyId: autonomyOf(ctx, v), satisfaction: Math.round(s.states[v].satisfaction ?? 60), garrison: s.states[v].garrison?.size })),
    credibility: gp ? Math.round(credibilityOf(ctx, id)) : undefined,
    load: gp ? sphereLoad(ctx, id) : undefined,
    members: gp ? sphereMembers(ctx, id).map(ref) : [],
    /** for the player (a great power) looking at this state */
    playerInfluence: playerGp && id !== player ? Math.round(influenceOf(ctx, player, id)) : undefined,
    playerBlock: playerGp && id !== player ? sphereBlock(ctx, player, id) : undefined,
    interests: [...interestsOf(ctx, id)].sort().map((r) => ({ id: r, name: regionName(ctx, r), held: held.has(r), declared: st.interests?.includes(r) ?? false })),
    pendingInterests: (st.pendingInterests ?? []).map((p) => ({ id: p.region, name: regionName(ctx, p.region), months: Math.max(0, p.turn - ctx.turn) })),
    quota: interestQuota(ctx, id),
    used: (st.interests?.length ?? 0) + (st.pendingInterests?.length ?? 0),
  };
}

const PLAY_STATUS_PT: Record<string, string> = { open: 'em curso', backed_down: 'o agressor recuou', conceded: 'o alvo cedeu', compromise: 'acordo mediado', war: 'virou guerra', expired: 'se esvaziou sem acordo' };
const PROTECTOR_PT: Record<string, string> = { pending: 'decidindo', intervene: 'vai intervir', mediate: 'media', support: 'manda apoio', abandon: 'abandonou' };

/** Diplomatic plays (docs/11 § 5.3): open ones and those resolved in the last two years */
export function playsView(s: GameState) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const name = (x: StateId) => s.states[x]?.name ?? x;
  return (s.diplomacy.plays ?? [])
    .filter((p) => p.status === 'open' || s.meta.turn - p.deadlineTurn < 24)
    .map((p) => {
      const mine = p.by === player || p.target === player || p.att.includes(player) || p.def.includes(player) || p.protector?.id === player;
      const odds = p.status === 'open' && ctx.exists(p.by) && ctx.exists(p.target) ? sidePower(ctx, p) : undefined;
      return {
        id: p.id,
        by: p.by,
        byName: name(p.by),
        target: p.target,
        targetName: name(p.target),
        demand: p.demand,
        open: p.status === 'open',
        status: PLAY_STATUS_PT[p.status] ?? p.status,
        monthsLeft: Math.max(0, p.deadlineTurn - s.meta.turn),
        att: p.att.map(name),
        def: p.def.map(name),
        protector: p.protector ? { name: name(p.protector.id), choice: PROTECTOR_PT[p.protector.choice] ?? p.protector.choice } : undefined,
        ratio: odds ? Math.round(odds.ratio * 100) / 100 : undefined,
        mine,
        canWithdraw: p.status === 'open' && p.by === player,
        warId: p.warId,
        ...playFlowView(ctx, p, player),
      };
    })
    .sort((a, b) => Number(b.open) - Number(a.open) || Number(b.mine) - Number(a.mine) || (a.id < b.id ? 1 : -1));
}

/** Regions the player can declare interest in (docs/11 § 5.1) */
export function interestOptions(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const mine = interestsOf(ctx, me);
  const pending = new Set((s.states[me]?.pendingInterests ?? []).map((p) => p.region));
  return {
    quota: interestQuota(ctx, me),
    used: (s.states[me]?.interests?.length ?? 0) + pending.size,
    cost: ctx.bal.spheres.interestPrestige,
    months: ctx.bal.spheres.interestMatureMonths,
    regions: ctx.content.regions.map((r) => ({ id: r.id, name: r.name, exterior: !!r.exterior, has: mine.has(r.id), declared: s.states[me]?.interests?.includes(r.id) ?? false, pending: pending.has(r.id) })),
  };
}

/** what a trait does in the rules (docs/03), as a chip: text and tone (+1 helps its holder's state, −1 hurts) */
const TRAIT_EFFECT: Record<string, [string, number]> = {
  cautious: ['alianças −10', -1],
  proud: ['acordos −5', -1],
  pragmatic: ['acordos +5', 1],
  pious: ['correligionários +5', 1],
  brilliant: ['campanhas +20%', 1],
  offended: ['fecha audiências', -1],
};
function roleOrder(r: string): number {
  return ['ruler', 'heir', 'head_of_government', 'foreign_minister', 'minister', 'general', 'admiral', 'diplomat', 'pretender', 'agitator', 'cleric', 'industrialist', 'none'].indexOf(r);
}

const DIPLO_ACTIONS: DiploActionKind[] = ['improve_relations', 'alliance', 'defensive_pact', 'non_aggression', 'guarantee', 'military_access', 'customs_union', 'dynastic_marriage', 'mission', 'sphere', 'subsidy', 'insult', 'fabricate_claim', 'support_movement'];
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
  mission: 'Missão diplomática',
  subsidy: 'Oferecer subsídio',
  insult: 'Insultar',
  fabricate_claim: 'Forjar reivindicação',
  support_movement: 'Apoiar movimento',
  declare_war: 'Declarar guerra',
  join_war: 'Pedir entrada na guerra',
  demand_province: 'Exigir província',
  buy_province: 'Comprar província',
  request_independence: 'Negociar a independência',
  integrate: 'Integração',
  open_agenda: 'Pauta aberta',
  join_union: 'Pedir adesão',
  request_guarantee: 'Pedir garantia',
  request_sphere: 'Pedir proteção (esfera)',
  request_autonomy: 'Pedir mais autonomia',
  protest: 'Protestar',
  leave_sphere: 'Deixar a esfera',
  release_sphere: 'Liberar da esfera',
  grant_independence: 'Conceder independência',
  break_treaty: 'Romper tratado',
  propose_peace: 'Paz',
  immigration_treaty: 'Tratado de imigração',
};

/** Provinces of `target` the player could negotiate to buy (docs/DECISIONS.md "Ascensão sem guerra"). */
export function cessionOptions(s: GameState, target: StateId) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const mine = new Set(ctx.provincesOf(player));
  return ctx
    .provincesOf(target)
    .map((pid) => {
      const p = s.provinces[pid];
      const price = provincePrice(ctx, pid);
      const blocked = cessionBlocked(ctx, player, target, pid);
      const acc = blocked ? undefined : acceptance(ctx, player, target, 'buy_province', { province: pid, price });
      return {
        id: pid,
        name: p.name,
        culture: ctx.content.cultures.find((c) => c.id === p.culture)?.name ?? p.culture,
        heartland: p.culture === s.states[target].primaryCulture,
        border: ctx.adjacency(pid).some((n) => mine.has(n)),
        forMyAmbition: provinceWanted(ctx, player, pid),
        theirAmbition: provinceWanted(ctx, target, pid),
        price,
        S: acc?.S,
        T: acc?.T,
        position: acc ? positionLabel(acc.S, acc.T) : undefined,
        parts: acc?.parts,
        blocked: blocked ?? undefined,
      };
    })
    .sort((a, b) => Number(b.forMyAmbition) - Number(a.forMyAmbition) || Number(b.border) - Number(a.border) || (b.S ?? -999) - (b.T ?? 0) - ((a.S ?? -999) - (a.T ?? 0)) || (a.id < b.id ? -1 : 1));
}

/** How the player rises without war: rank, tier thresholds, yearly prestige and the peaceful levers open now. */
export function progressionView(s: GameState) {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const st = s.states[id];
  if (!st) return null;
  const ranking = prestigeRanking(ctx);
  const rank = ranking.indexOf(id) + 1;
  // spec 0.10.0 rnk-2: Power is a grade of 0..100 (one decimal); its parts are the hard grades (the "Seu lugar" modal)
  const power = !!ctx.bal.features.power;
  const score = (x: StateId) => (power ? Math.round(powerScore(ctx, x) * 10) / 10 : Math.round(powerScore(ctx, x)));
  const parts: Record<string, number> = power
    ? {}
    : {
        prestígio: Math.round(st.prestige),
        'força militar': Math.round(militaryStrength(ctx, id) * 0.05),
        indústria: Math.round(ctx.industryTotal(id) * 1.5),
        população: Math.round(ctx.population(id) / 1000),
      };
  const fifth = ranking[4];
  const lastSecondary = ranking[SECONDARY_TOP - 1];
  const tierGoal =
    st.tier === 'great_power'
      ? { text: 'Grande potência. Mantém o status enquanto estiver entre os 8 primeiros.', gap: 0 }
      : st.tier === 'secondary'
        ? power
          ? { text: `Para grande potência: ficar entre os 5 primeiros em Poder por dois anos seguidos. O 5º (${s.states[fifth]?.name}) tem ${score(fifth)}.`, gap: Math.max(0, Math.round((score(fifth) - score(id)) * 10) / 10) }
          : { text: `Para grande potência: ficar entre os 5 primeiros em poder por dois anos seguidos e ter prestígio ≥ 50. O 5º (${s.states[fifth]?.name}) tem ${score(fifth)}.`, gap: Math.max(0, score(fifth) - score(id)), prestigeGap: Math.max(0, 50 - Math.round(st.prestige)) }
        : { text: `Para potência secundária: ficar entre os ${SECONDARY_TOP} primeiros em Poder. O ${SECONDARY_TOP}º (${s.states[lastSecondary]?.name}) tem ${score(lastSecondary)}.`, gap: Math.max(0, Math.round((score(lastSecondary) - score(id)) * 10) / 10) };
  // nations within peaceful reach
  const nations = ctx.content.nations
    .filter((n) => n.formable && !ctx.exists(n.newStateId) && (n.formableBy.includes(id) || n.cultures.includes(st.primaryCulture)))
    .map((n) => {
      const r = canFormNation(ctx, id, n.id);
      const partners = [...unionPartners(ctx, id, n.cultures)].map((x) => s.states[x]?.name ?? x);
      return { id: n.id, name: nationDef(ctx, n.id)?.name ?? n.id, share: Math.round(r.share * 100), ok: r.ok, reason: r.reason, partners };
    });
  // kin states that could vote to join (plebiscite): national feeling, relations, link
  const kinCultures = new Set(ctx.content.nations.filter((n) => n.formable && n.plausibility >= 40 && !ctx.exists(n.newStateId) && (n.formableBy.includes(id) || n.cultures.includes(st.primaryCulture))).flatMap((n) => n.cultures));
  // spec 0.5.0 con-7: each kin state lists the conditions of the engine's yearly plebiscite (nations.ts), with numbers
  const kin = ctx
    .liveStates()
    .filter((m) => m !== id && kinCultures.has(s.states[m].primaryCulture) && s.states[m].tier !== 'great_power' && !s.states[m].flags.rebel)
    .map((m) => {
      const M = s.states[m];
      const u = unionConditions(ctx, id, m);
      const national = Number(u.conds.find((c) => c.key === 'national')?.have ?? 0);
      const union = s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.leader === id && t.members.includes(m));
      return { id: m, name: M.name, tier: M.tier, relation: Math.round(ctx.relation(id, m)), national, union, ready: u.ready, chancePct: Math.round(u.chance * 100), conds: u.conds.filter((c) => c.of === 'kin'), missing: u.conds.filter((c) => !c.ok).length };
    })
    .sort((a, b) => Number(b.ready) - Number(a.ready) || a.missing - b.missing || (a.id < b.id ? -1 : 1));
  // what the unifier itself lacks is the same for every kin state: shown once
  const kinMine = kin.length ? unionConditions(ctx, id, kin[0].id).conds.filter((c) => c.of === 'me') : [];
  // the ladder: the top, the bar to clear, whoever is just above and below you, and you — with the real distances
  const bar = st.tier === 'great_power' ? 8 : st.tier === 'secondary' ? 5 : SECONDARY_TOP;
  const keep = [...new Set([1, bar, rank - 1, rank, rank + 1].filter((r) => r >= 1 && r <= ranking.length))].sort((a, b) => a - b);
  const top = Math.max(1, score(ranking[0]));
  const ladder = keep.map((r) => ({ rank: r, id: ranking[r - 1], name: s.states[ranking[r - 1]]?.shortName ?? s.states[ranking[r - 1]]?.name ?? '', power: score(ranking[r - 1]), pct: Math.round((score(ranking[r - 1]) / top) * 100), me: r === rank, bar: r === bar }));
  // peaceful paths, each with what it gains and where to act; ready ones first
  const yearly = prestigeSources(ctx, id);
  const r1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');
  type Open = { tab: 'economy' | 'diplomacy' | 'colonies' | 'rise'; target?: StateId };
  const paths: { key: string; icon: string; title: string; gain: string; next?: string; open?: Open; ready?: boolean }[] = [];
  const growth = (yearly['indústria'] ?? 0) + (yearly['educação'] ?? 0) + (yearly['ferrovias'] ?? 0);
  const offers = (st.offers ?? []).filter((o) => !offerBlocked(ctx, id, o));
  paths.push({ key: 'industry', icon: 'industry', title: 'Indústria, escolas e ferrovias', gain: `prestígio todo ano (hoje +${r1(growth)}) e ${power ? 'as notas de PIB e indústria do Poder' : `poder industrial (${parts.indústria})`}`, next: offers.length ? `${offers.length} proposta${offers.length > 1 ? 's' : ''} de investimento ao seu alcance` : 'invista nas províncias mais ricas', open: { tab: 'economy' }, ready: offers.length > 0 });
  const leads = s.diplomacy.treaties.find((t) => t.type === 'customs_union' && t.leader === id);
  if (leads) paths.push({ key: 'union', icon: 'customs_union', title: 'Sua união aduaneira', gain: `prestígio diplomático (hoje +${r1(yearly['diplomacia'] ?? 0)}); cada membro novo soma`, next: `${leads.members.length - 1} membro${leads.members.length > 2 ? 's' : ''}`, open: { tab: 'diplomacy' } });
  else {
    const cands = ctx
      .neighbors(id)
      .filter((x) => ctx.exists(x) && !s.states[x].flags.native && s.states[x].tier !== 'great_power' && !ctx.atWarWith(id, x))
      .map((x) => ({ x, a: acceptance(ctx, id, x, 'customs_union') }))
      .filter((c) => !c.a.impossible)
      .sort((p, q) => q.a.S - q.a.T - (p.a.S - p.a.T) || (p.x < q.x ? -1 : 1));
    const c = cands[0];
    if (c) paths.push({ key: 'union', icon: 'customs_union', title: `União aduaneira com ${s.states[c.x].shortName ?? s.states[c.x].name}`, gain: 'prestígio diplomático; Estados irmãos na união ganham sentimento nacional', next: c.a.S >= c.a.T ? 'aceitaria hoje' : `hoje: ${positionLabel(c.a.S, c.a.T)} (faltam ${c.a.T - c.a.S} pontos de ${c.a.T}); melhore as relações primeiro`, open: { tab: 'diplomacy', target: c.x }, ready: c.a.S >= c.a.T });
  }
  const kinReady = kin.filter((k) => k.ready);
  const nearest = kin[0];
  if (kin.length) paths.push({ key: 'kin', icon: 'people', title: 'União por plebiscito', gain: 'o Estado irmão inteiro, sem guerra', next: kinReady.length ? `prontos: ${kinReady.map((k) => k.name).join(', ')}; abra a audiência de integração` : `${kin.length} Estado${kin.length > 1 ? 's' : ''} irmão${kin.length > 1 ? 's' : ''}; o mais perto (${nearest.name}) ainda tem ${nearest.missing} condição${nearest.missing > 1 ? 'ões' : ''} a cumprir`, open: { tab: 'rise', target: kinReady[0]?.id ?? nearest.id }, ready: kinReady.length > 0 });
  paths.push({ key: 'buy', icon: 'treasury', title: 'Comprar províncias', gain: 'território e população, sem infâmia', next: 'em "Comprar província", na diplomacia de cada vizinho', open: { tab: 'diplomacy' } });
  if (st.navy.ships > 0) paths.push({ key: 'colonies', icon: 'ship', title: 'Colônias', gain: `prestígio (hoje +${r1(yearly['colônias'] ?? 0)}) e poder`, next: 'terras nativas ao alcance da sua marinha', open: { tab: 'colonies' } });
  paths.push({ key: 'congress', icon: 'congress', title: 'Congressos', gain: 'a proposta adotada dá prestígio a quem a apresentou', next: 'convoque pelo concerto da sua região' });
  paths.sort((a, b) => Number(!!b.ready) - Number(!!a.ready));
  return {
    rank,
    tier: st.tier,
    prestige: Math.round(st.prestige),
    prestigeYearly: yearly,
    power: score(id),
    powerParts: parts,
    tierGoal,
    ladder,
    nations,
    kin,
    kinMine,
    paths,
  };
}

const TREATY_EFFECT: Partial<Record<DiploActionKind, string>> = {
  military_access: 'eles concedem: seus exércitos atravessam as terras deles para abrir frentes por terra contra os vizinhos deles, e as águas deles contam como suas bases',
  request_guarantee: 'se você for atacado, eles são chamados a defendê-lo',
  request_sphere: 'a força deles dissuade quem atacar você; em troca, nada de alianças com os rivais deles',
  immigration_treaty: 'você paga um subsídio por mês; os emigrantes deles têm passagem para a região escolhida, e os mais pobres partem mais',
};

export function diplomacyOptions(s: GameState, target: StateId) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  const P = s.states[player];
  const T = s.states[target];
  const gp = P?.tier === 'great_power';
  const list: { action: DiploActionKind; label?: string; params?: Record<string, unknown> }[] = [];
  for (const a of DIPLO_ACTIONS) {
    // spheres are a great power's business (docs/11 § 7)
    if ((a === 'mission' || a === 'sphere') && !gp) continue;
    if (a === 'customs_union') {
      // join someone else's union, or invite into ours: two different things (spec 0.5.0 dip-8)
      const led = unionLedBy(ctx, target);
      const mine = unionOf(ctx, player);
      if (led && !led.members.includes(player)) list.push({ action: 'join_union', label: `Pedir adesão à ${led.name ?? 'união aduaneira'}` });
      if (!mine || (mine.leader ?? mine.members[0]) === player) list.push({ action: 'customs_union', label: mine ? `Convidar para a ${mine.name ?? 'nossa união'}` : 'Propor união aduaneira (você lidera)' });
      continue;
    }
    list.push({ action: a });
  }
  // a smaller state asks a great power for protection (dip-9)
  if (!gp && T?.tier === 'great_power') list.push({ action: 'request_guarantee' }, { action: 'request_sphere' });
  if (P?.overlord === target) list.push({ action: 'request_independence' }, { action: 'request_autonomy' });
  if ((s.diplomacy.agents ?? []).some((r) => r.by === target && r.target === player && !r.protest && s.meta.turn - r.turn <= 12)) list.push({ action: 'protest' });
  // spec 0.14.0 imi-8: the region that would receive them, the emptiest first (the player picks another in the tab)
  const immRegions = immigrationRegions(ctx, player);
  if (immRegions.length) list.push({ action: 'immigration_treaty', params: { region: immRegions[0].id, years: ctx.bal.population.policy.treatyYears } });
  const bondCost = disloyaltyCost(ctx, player)?.lines;
  return list.map(({ action: a, label, params = {} }) => {
    const unilateral = UNILATERAL.includes(a);
    let acc = unilateral ? undefined : acceptance(ctx, player, target, a, params);
    const noMovement = a === 'support_movement' && !Object.values(s.movements).some((m) => m.state === target && !m.dead);
    const blocked = noMovement ? `Nenhum movimento ativo em ${T?.name ?? target}.` : unilateral && a !== 'support_movement' ? diploBlocked(ctx, player, target, a, params) : null;
    // a vassal's own treaties: blocked by the bond, with "act anyway" and its price (spec 0.5.0 vas-2)
    let defy: string[] | undefined;
    const ownBond = !!P?.overlord && P.overlord !== target && !(T?.overlord && T.overlord !== player);
    const bond = !unilateral && bondCost && ownBond ? treatyBond(ctx, player, target, a) : null;
    if (bond) {
      const withDefy = acceptance(ctx, player, target, a, { ...params, defy: true });
      if (!withDefy.impossible) {
        defy = bondCost;
        acc = { ...withDefy, impossible: true, reason: bond };
      }
    }
    return {
      action: a,
      label: label ?? DIPLO_ACTION_PT[a] ?? a,
      params: Object.keys(params).length ? params : undefined,
      unilateral,
      S: acc?.S,
      T: acc?.T,
      parts: acc?.parts,
      position: acc ? positionLabel(acc.S, acc.T) : undefined,
      reason: acc?.impossible ? acc.reason : blocked ?? undefined,
      /** spec 0.17.0 leg-5: the law that locks it, and the option that unlocks it ("Ver a lei") */
      lawLock: (() => {
        // join_war: the asked state's law decides (diplomacy.ts diploLawLock gives the reason), not ours
        const l = a === 'join_war' ? null : lawLock(ctx, player, target, a as never, params);
        return l ? { law: l.law, mine: l.by === player, text: l.text, unlockAt: l.unlockAt[0] } : undefined;
      })(),
      /** cost and effect of an action taken alone (dip-5); what a treaty does (dip-7, dip-9) */
      effect: unilateral ? unilateralEffect(ctx, player, target, a, params) : a === 'immigration_treaty' ? `${TREATY_EFFECT[a]} (${immigrationSubsidy(ctx, player)}/mês por ${params.years} anos)` : TREATY_EFFECT[a],
      defy,
      ...(a === 'immigration_treaty'
        ? {
            regions: immRegions.map((r) => ({ id: r.id, name: r.name })),
            // spec 0.15.0 pur-5: the answer with each purpose, and what each does
            purposes: purposeOptions(ctx).map((o) => {
              const x = acceptance(ctx, player, target, a, { ...params, purpose: o.id });
              return { ...o, S: x.S, T: x.T, parts: x.parts };
            }),
          }
        : {}),
    };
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
      return {
        id,
        name: s.states[id].name,
        color: s.states[id].color,
        tier: s.states[id].tier,
        relation: Math.round(ctx.relation(player, id)),
        attitude: att.attitude,
        why: att.why,
        rank: ranking.indexOf(id) + 1,
        ally: ctx.allies(player).includes(id),
        atWar: ctx.atWarWith(player, id),
        neighbor: ctx.neighbors(player).includes(id),
        /** why "improve relations" cannot be done now (null = it can): the list offers it in one tap */
        improve: ctx.atWarWith(player, id) ? 'Em guerra.' : diploBlocked(ctx, player, id, 'improve_relations'),
        ...diploOdds(ctx, player, id, att.attitude),
      };
    });
}

const ODDS_ACTIONS: DiploActionKind[] = ['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'customs_union', 'guarantee'];
/** what a state would accept from the player today (the chance before the ask), and whether it is an opportunity or a threat */
function diploOdds(ctx: Ctx, player: StateId, id: StateId, att: string) {
  if (ctx.atWarWith(player, id) || ctx.s.states[id]?.flags.native !== undefined) return { odds: [], opportunity: false, threat: att === 'hostil' };
  const odds = ODDS_ACTIONS.filter((a) => !ctx.hasTreaty(player, id, a as never))
    .map((a) => {
      const acc = acceptance(ctx, player, id, a);
      return { action: a, label: DIPLO_ACTION_PT[a] ?? a, S: acc.S, T: acc.T, ok: !acc.impossible && acc.S >= acc.T, impossible: !!acc.impossible };
    })
    .filter((x) => !x.impossible && x.S >= x.T * 0.6)
    .sort((a, b) => Number(b.ok) - Number(a.ok) || b.S / Math.max(1, b.T) - a.S / Math.max(1, a.T))
    .slice(0, 3);
  const r = ctx.relation(player, id);
  // an opportunity is a pact that matters: a non-aggression pact counts only with a neighbour
  const neighbor = ctx.neighbors(player).includes(id);
  const near = neighbor || areaOfState(ctx, id) === areaOfState(ctx, player);
  const opportunity = near && odds.some((x) => x.ok && (x.action !== 'non_aggression' || neighbor));
  return { odds, opportunity, threat: att === 'hostil' || att === 'dominador' || (att === 'cauteloso' && r < -25) };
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
      // spec 0.19.1 lid-1/lid-2: who leads each side (signs the general peace), and to whom the player may hand it
      leaders: [w.leaders[0], w.leaders[1]] as [string, string],
      handTo: side && (side === 'att' ? w.leaders[0] : w.leaders[1]) === player ? (side === 'att' ? w.attackers : w.defenders).filter((x) => x !== player && s.states[x] && !s.states[x].dead && s.states[x].overlord !== player) : [],
      warScore: w.warScore,
      myScore,
      playerSide: side,
      exhaustion: Object.fromEntries(Object.entries(w.exhaustion).map(([k, v]) => [k, Math.round(v)])),
      civil: !!w.civil,
      // entering a running war beside someone the player is bound to (spec 0.4.2 § 1), or why not
      join: side
        ? undefined
        : (() => {
            for (const sd of ['def', 'att'] as const) {
              const c = joinWarCheck(ctx, player, w, sd);
              if (!c.blocked) return { side: sd, why: c.why!, leader: c.leader!, leaderName: s.states[c.leader!]?.name ?? c.leader!, blocked: null as string | null };
            }
            return { side: 'def' as const, why: '', leader: '', leaderName: '', blocked: joinWarCheck(ctx, player, w, 'def').blocked };
          })(),
      /** a vassal of the player fights here (for the alert) */
      myVassal: [...w.attackers, ...w.defenders].find((x) => s.states[x]?.overlord === player),
      /** spec 0.18.0: Teatros, Mares and Plano */
      war: side && !w.civil ? { theaters: theatersView(ctx, w, player)!, seas: seasView(ctx, w, player)!, plan: planView(ctx, w, player)!, peace: peaceView(ctx, w, player)! } : undefined,
      /** the civil war and the wars of others: the theaters as lines */
      lines: w.theaters.filter((t) => t.attProvinces.length || t.defProvinces.length).map((t) => ({ id: t.id, name: t.name, force: t.last?.force ?? [0, 0], winner: t.last?.winner ?? 'none', command: t.command })),
      peace: side ? peaceOptions(ctx, w, player) : undefined,
      suggestedTerms: side ? (() => {
        const t = desiredTerms(ctx, w, side, Math.max(0, myScore));
        return { terms: t, text: describeTerms(ctx, t), cost: t.reduce((a, x) => a + proposalTermCost(ctx, w, side, x), 0) };
      })() : undefined,
      ...warFlowView(ctx, w, player),
    };
  });
}

/** evt-12: the Director's dosage in plain words — behind or ahead of the expected pace, how hard the world pushes
 * back, and how much of the quarter's budget is already spent */
function directorWords(ctx: Ctx, a: GameState['ambitions']['player'][number] | undefined) {
  const s = ctx.s;
  const qb = quarterBudget(ctx, a);
  const exp = a ? expectedProgress(ctx, a) : 0;
  const gap = a ? exp - a.progress : 0;
  const pace = !a
    ? 'Sem ambição ativa, o Diretor trabalha em modo reconstrução: oportunidades para se reerguer, sem marcos a seguir.'
    : gap > 0.1
      ? `Você está atrás do esperado para ${s.meta.date.year}: vêm mais oportunidades.`
      : gap < -0.1
        ? `Você está à frente do esperado para ${s.meta.date.year}: o Diretor não precisa acelerar.`
        : `Você está em dia com o esperado para ${s.meta.date.year}: oportunidades no ritmo normal.`;
  const r = s.settings.resistance;
  const level = r < 35 ? 'baixa' : r <= 65 ? 'moderada' : 'alta';
  const resist = `A resistência ao seu plano está ${level}: ${r < 35 ? 'complicações raras' : r <= 65 ? 'complicações de vez em quando' : 'complicações frequentes'}.`;
  return {
    pace,
    behind: gap > 0.1,
    resistance: resist,
    resistanceLevel: level,
    budget: qb.full.opportunities,
    spent: qb.spent.opportunities,
    left: qb.opportunities,
    complications: { budget: qb.full.complications, spent: qb.spent.complications },
    reconstruction: !a,
  };
}

export function ambitionView(s: GameState) {
  const ctx = new Ctx(s);
  // ui-1: the most recent active ambition is the one the screen and the Director follow; the achieved, failed and
  // abandoned ones come along for the history (evt-10)
  const active = s.ambitions.player.filter((a) => a.status === 'active').at(-1);
  const ended = s.ambitions.player.filter((a) => a.status !== 'active').slice(-6);
  const amb = [...ended, ...(active ? [active] : [])];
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
      milestones: a.milestones.map((m) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        hint: m.hint,
        achieved: m.achievedOn ? formatDatePt(m.achievedOn) : undefined,
        current: next?.id === m.id,
        ready: evaluate(m.condition, ctx, { $THIS: s.meta.playerState }),
        requires: m.requires.map((r) => a.milestones.find((x) => x.id === r)?.title ?? r).filter((_, i) => !a.milestones.find((x) => x.id === m.requires[i])?.achievedOn),
        // "Como avançar": the condition as a checklist with one-click actions (only while it is still open)
        guide: m.achievedOn || a.status !== 'active' ? [] : conditionGuide(ctx, m.condition, s.meta.playerState),
        // evt-11: impossible as written, with the two ways out
        impossible: a.status === 'active' && !m.achievedOn ? m.impossible : undefined,
        final: a.milestones[a.milestones.length - 1]?.id === m.id,
        skipped: !!m.skipped,
        rewritten: m.rewritten,
      })),
      ended: a.endedOn ? formatDatePt(a.endedOn) : undefined,
      endedYear: a.endedOn?.year,
      skipCost: ctx.bal.ambitionFlow.skipPrestige,
      antagonists: a.antagonists.map((x) => ({ ...x, name: x.state ? s.states[x.state]?.name : x.movement ? s.movements[x.movement]?.name : x.character ? s.characters[x.character]?.name : '', attitude: x.state && ctx.exists(x.state) ? attitude(ctx, x.state, s.meta.playerState).attitude : undefined })),
      budget: quarterBudget(ctx, a),
      director: a.status === 'active' ? directorWords(ctx, a) : undefined,
    };
  });
}

export function eventsView(s: GameState) {
  const ctx = new Ctx(s);
  return s.pendingEvents.map((pe) => {
    // ui-2: each choice says whether it can be taken now, and why not
    const binds = (pe.bindings as Record<string, string> | undefined) ?? bindingsFor(ctx, pe.event.target);
    const blocked = pe.event.choices.map((c) => choiceBlocked(ctx, c, binds));
    // the choice the deadline will make: the marked default, or the first one that can be taken (expirePending)
    const pick = [pe.event.choices.findIndex((c) => c.default), ...pe.event.choices.map((_, i) => i)].find((i) => i >= 0 && !blocked[i]);
    const choices = pe.event.choices.map((c, i) => ({ ...c, default: i === pick, blocked: blocked[i] }));
    return { uid: pe.uid, expiresIn: pe.expiresTurn - s.meta.turn, total: Math.max(1, pe.expiresTurn - pe.firedTurn), ...pe.event, choices, generatedWithoutAi: pe.event.source === 'fallback' };
  });
}

export function chronicleView(s: GameState, opts: { kind?: string; state?: string; minImportance?: number; limit?: number } = {}) {
  let list = s.chronicle;
  if (opts.kind) list = list.filter((e) => e.kind.startsWith(opts.kind!));
  if (opts.state) list = list.filter((e) => e.actors.includes(opts.state!));
  if (opts.minImportance) list = list.filter((e) => e.importance >= opts.minImportance!);
  return list.slice(-(opts.limit ?? 400)).map((e) => ({ date: formatDatePt(e.date), year: e.date.year, month: e.date.month, kind: e.kind, text: e.text, importance: e.importance, prose: e.prose, fallback: e.fallback, actors: e.actors }));
}

/** spec 0.10.0 con-5 preview: relation per backer with a high or critical stake if the player votes yes or no */
function playerVoteCost(ctx: Ctx, c: Congress, p: CongressProposal): { yes: { name: string; delta: number }[]; no: { name: string; delta: number }[] } {
  const b = ctx.bal.congress;
  const player = ctx.player;
  const yes: { name: string; delta: number }[] = [];
  const no: { name: string; delta: number }[] = [];
  const backers = c.members.filter((m) => m !== player && (p.votes[m] === 'yes' || m === p.by));
  for (const m of backers) {
    const lv = levelRank(interestIn(ctx, m, c.region!).level);
    if (lv < 3) continue;
    const threat = (c.threats ?? []).some((t) => t.by === m && t.target === player && t.proposal === p.id) ? b.threatRelation : 0;
    no.push({ name: ctx.stateName(m), delta: -(lv >= 4 ? b.againstCritical : b.againstHigh) - threat });
    yes.push({ name: ctx.stateName(m), delta: lv >= 4 ? b.forCritical : b.forHigh });
  }
  // the other side: those backing a rival proposal or voting no here weigh the same way on a yes
  for (const m of c.members.filter((x) => x !== player && p.votes[x] === 'no')) {
    const lv = levelRank(interestIn(ctx, m, c.region!).level);
    if (lv < 3) continue;
    yes.push({ name: ctx.stateName(m), delta: -(lv >= 4 ? b.againstCritical : b.againstHigh) });
  }
  return { yes, no };
}

export function congressesView(s: GameState) {
  const ctx = new Ctx(s);
  const player = s.meta.playerState;
  return s.diplomacy.congresses
    .filter((c) => c.status === 'open' || c.status === 'awaiting' || s.meta.turn - (c.started.year * 12 + c.started.month - 1 - 1840 * 12) < 24)
    .map((c) => {
      const open = c.status === 'open';
      const member = c.members.includes(player);
      const weight = (m: string) => Math.round(delegationWeight(ctx, m, c));
      // con-2: the forecast is the engine's own count on the votes the delegations would cast now (from round 1)
      const fc = open ? forecastCongress(ctx, c) : undefined;
      const vetoRel = (m: string) => (c.subject && s.states[m]?.tier === 'great_power' && m !== c.subject ? Math.round(ctx.relation(m, c.subject)) : undefined);
      const fail = failureStakes(ctx, c);
      return {
        id: c.id,
        topic: c.topic,
        city: c.city,
        round: c.round,
        rounds: c.rounds,
        status: c.status,
        member,
        area: CONCERT_AREA_PT[c.area ?? 'europe'] ?? c.area,
        cohesion: Math.round(cohesionOf(ctx, c.area ?? 'europe')),
        guaranteed: !!c.parties?.length,
        parties: (c.parties ?? []).map((m) => s.states[m]?.name ?? m),
        /** spec 0.5.0 con-4: the vote promised in an audience binds here */
        pledge: (() => {
          const pl = pledgeIn(ctx, c);
          return pl ? { to: s.states[pl.to]?.name ?? pl.to, proposal: pl.proposal, vote: pl.vote, text: `Seu voto está empenhado com ${s.states[pl.to]?.name ?? pl.to}, como prometido na audiência. Mudar o voto custa credibilidade −${ctx.bal.concertPaths.pledgeCredibility} e relações −${ctx.bal.concertPaths.pledgeRelations}.` } : undefined;
        })(),
        members: c.members.map((m) => ({ id: m, name: s.states[m]?.name ?? m, weight: weight(m), player: m === player, vetoes: (vetoRel(m) ?? 0) > 60 ? vetoRel(m) : undefined, level: c.region ? levelRank(interestIn(ctx, m, c.region).level) : undefined })),
        /** spec 0.10.0 con-7: the region, who stayed home and why, the great powers left out, the player's standing */
        region: c.region ? regionName(ctx, c.region) : undefined,
        absent: Object.entries(c.absent ?? {}).map(([id, reason]) => ({ id, name: s.states[id]?.name ?? id, reason })),
        withdrew: (c.withdrew ?? []).map((id) => ({ id, name: s.states[id]?.name ?? id })),
        leftOut: c.region && ctx.bal.features.congressInterest ? ctx.liveStates().filter((x) => s.states[x].tier === 'great_power' && !c.members.includes(x) && !(c.absent ?? {})[x] && !(c.withdrew ?? []).includes(x)).map((x) => s.states[x].name) : [],
        you: (() => {
          const reg = c.region ? regionName(ctx, c.region) : '';
          const lv = c.region ? interestIn(ctx, player, c.region).level : 'none';
          if (member) return { status: 'seat' as const, text: `Você tem assento${c.region ? ` · interesse ${INTEREST_PT[lv]} em ${reg}` : ''}` };
          if ((c.withdrew ?? []).includes(player)) return { status: 'withdrew' as const, text: 'Você retirou a delegação' };
          if ((c.absent ?? {})[player]) return { status: 'absent' as const, text: 'Você não mandou delegação' };
          return { status: 'out' as const, text: `Você não foi convidado${c.region ? ` · ${INTEREST_PT[lv]} interesse em ${reg}` : ''}` };
        })(),
        withdrawCost: open && member && ctx.bal.features.congressInterest ? (() => {
          const k = absenceCost(ctx, c, player, 'withdraw');
          return { prestige: k.prestige, relations: k.relations.map((r) => ({ name: s.states[r.id]?.name ?? r.id, delta: r.delta })) };
        })() : undefined,
        subjectName: c.subject ? ctx.stateName(c.subject) : undefined,
        /** spec 0.6.2 cgr-4: the answer the obliged party owes, or the refusal and what followed */
        ruling: (() => {
          const r = c.ruling;
          if (!r || (c.status !== 'awaiting' && c.status !== 'defied' && !r.decided)) return undefined;
          const o = rulingOutlook(ctx, c, r);
          return {
            obligated: ctx.stateName(r.obligated),
            mine: r.obligated === player,
            decided: r.decided,
            monthsLeft: Math.max(0, r.deadline - s.meta.turn),
            sanctionsLeft: r.until ? Math.max(0, r.until - s.meta.turn) : 0,
            enforcers: r.yes.map((m) => ctx.stateName(m)),
            war: r.war && s.wars[r.war] ? s.wars[r.war].name : undefined,
            embargo: o.embargo,
            infamy: o.infamy,
          };
        })(),
        ifNone: c.proposals.length === 1 && c.proposals[0].motion ? undefined : fail,
        templates: open && member ? congressTemplates(ctx, c).map((t) => ({ id: t.id, label: t.label, description: t.description, blocked: t.blocked })) : [],
        proposals: c.proposals.map((p) => {
          let yes = 0;
          let no = 0;
          for (const m of c.members) {
            const v = p.votes[m] ?? (m === p.by ? 'yes' : undefined);
            if (v === 'yes') yes += weight(m);
            if (v === 'no') no += weight(m);
          }
          const f = fc?.byProposal[p.id];
          const motionKeeps = p.motion && (c.kind === 'settlement' || c.kind === 'infamy');
          // cgr-4: before the vote, who would have to accept it and how likely it is to accept today
          const r0 = open ? rulingFor(ctx, c, p) : null;
          const contest = r0 ? { who: ctx.stateName(r0.obligated), accept: Math.round(rulingOutlook(ctx, c, r0).acceptChance * 100) } : undefined;
          // spec 0.10.0 con-5: what the player's vote would cost with the powers that have a stake in it
          const voteCost = open && member && c.region && ctx.bal.features.congressInterest ? playerVoteCost(ctx, c, p) : undefined;
          return {
            voteCost,
            mine: p.by === player,
            /** spec 0.5.0 bug-6: a proposal the player tabled can be taken back */
            withdrawable: open && p.by === player && /_q\d+$/.test(p.id),
            contest,
            forecast: f
              ? {
                  yes: f.yes,
                  no: f.no,
                  passes: f.passes,
                  label: f.passes
                    ? 'aprovada hoje'
                    : // bug-6: beaten by another proposal is not "the treaty stands"
                      fc!.winner && fc!.winner !== p.id
                      ? `superada hoje por ${s.states[c.proposals.find((x) => x.id === fc!.winner)?.by ?? '']?.name ?? 'outra proposta'}: ${c.proposals.find((x) => x.id === fc!.winner)?.description ?? ''}`
                      : motionKeeps || (c.kind === 'settlement' || c.kind === 'infamy')
                        ? f.vetoBy.length && f.yes > f.no
                          ? 'vetada hoje: o tratado é mantido'
                          : 'rejeitada hoje: o tratado é mantido'
                        : f.vetoBy.length && f.yes > f.no
                          ? 'vetada hoje'
                          : 'rejeitada hoje',
                  /** bug-2: in a revision, the sides are named */
                  sides: motionKeeps ? { yes: 'pela revisão', no: 'pelo tratado' } : { yes: 'a favor', no: 'contra' },
                  vetoBy: f.vetoBy.map((m) => ({ id: m, name: ctx.stateName(m), rel: vetoRel(m) ?? 0 })),
                  votes: c.members.map((m) => ({ id: m, vote: fc!.votes[p.id]?.[m] ?? (m === p.by ? 'yes' : 'abstain') })),
                }
              : undefined,
            ifPass: proposalStakes(ctx, c, p),
            ifFail: p.motion && c.proposals.length === 1 ? fail : undefined,
            id: p.id,
            by: s.states[p.by]?.name ?? p.by,
            description: p.description,
            yes,
            no,
            votes: c.members.map((m) => {
              const pledgedBy = c.pledged?.[`${m}/${p.id}`];
              // the corridors ask a delegation to vote as the player does
              const side: 'yes' | 'no' = p.votes[player] === 'no' ? 'no' : 'yes';
              const price = open && member && m !== player && !pledgedBy && p.votes[m] !== side ? lobbyPrice(ctx, c, m, p, side) : undefined;
              // con-3: each offer says before the click whether it would be taken (the engine's own formula)
              const subsidy = price ? lobbyOffer(ctx, c, m, p, side, 'subsidy') : undefined;
              const favor = price ? lobbyOffer(ctx, c, m, p, side, 'favor') : undefined;
              const hard = !!(subsidy?.hard || favor?.hard);
              return {
                id: m,
                state: s.states[m]?.name ?? m,
                vote: p.votes[m] ?? (m === p.by ? 'yes' : 'abstain'),
                predicted: fc?.votes[p.id]?.[m],
                weight: weight(m),
                pledged: pledgedBy ? s.states[pledgedBy]?.name ?? pledgedBy : undefined,
                subsidy: price && !price.refuses ? price.subsidy : undefined,
                refuses: price?.refuses,
                side,
                offers: price ? { subsidy: { accepts: !!subsidy?.accepts, price: price.subsidy, reason: subsidy?.reason }, favor: { accepts: !!favor?.accepts, reason: favor?.reason } } : undefined,
                hardNo: hard ? subsidy?.reason ?? favor?.reason : undefined,
              };
            }),
            myVote: p.votes[player],
            motion: !!p.motion,
            /** a single question: what yes and no mean here */
            yesLabel: p.motion ? (c.kind === 'union' ? 'Condenar a união' : c.kind === 'settlement' || c.kind === 'infamy' ? 'Rever o tratado' : 'Apoiar') : 'Apoiar',
            noLabel: p.motion ? (c.kind === 'union' ? 'Reconhecer a união' : c.kind === 'settlement' || c.kind === 'infamy' ? 'Respeitar o tratado' : 'Rejeitar') : 'Rejeitar',
            outcome: f ? `se votassem hoje: ${f.passes ? (c.kind === 'union' ? 'a união é condenada' : 'aprovada') : c.kind === 'union' ? 'a união é reconhecida' : motionKeeps ? 'o tratado é mantido' : 'rejeitada'}` : undefined,
          };
        }),
      };
    });
}

/** The concerts and what the player may ask of them (docs/DECISIONS "Congressos") */
const AREA_OF: Record<string, string> = { europe: 'da Europa', americas: 'das Américas', asia: 'da Ásia', africa: 'da África' };
const AREA_IN: Record<string, string> = { europe: 'na Europa', americas: 'nas Américas', asia: 'na Ásia', africa: 'na África' };

export function concertView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const min = ctx.bal.congress.minCohesion;
  // every concert area, the player's own first
  const mine = areaOfState(ctx, me);
  const areas = [...CONTINENTS].sort((a, b) => (a === mine ? -1 : b === mine ? 1 : 0));
  const openOn = (pred: (c: GameState['diplomacy']['congresses'][number]) => boolean) => s.diplomacy.congresses.some((c) => c.status === 'open' && pred(c));
  const blockedIn = (area: string) => (cohesionOf(ctx, area) < min ? `A coesão ${AREA_OF[area] ?? area} (${Math.round(cohesionOf(ctx, area))}) está abaixo de ${min}: as potências não se reúnem.` : null);
  // matters a congress can take up: wars, and land recently taken from other states (colonies of native land are not)
  const issues: { key: string; area: string; kind: 'war' | 'conquest'; title: string; detail: string; warId?: string; subject?: StateId; blocked: string | null; involvesMe: boolean }[] = [];
  for (const wid of sortedIds(s.wars)) {
    const w = s.wars[wid];
    if (w.civil) continue;
    const area = areaOfState(ctx, w.leaders[1]);
    const sides = `${w.attackers.map((x) => ctx.stateName(x)).join(', ')} contra ${w.defenders.map((x) => ctx.stateName(x)).join(', ')}`;
    issues.push({
      key: `w:${wid}`,
      area,
      kind: 'war',
      title: w.name,
      detail: `${sides}; ${Math.max(0, s.meta.turn - w.startTurn)} mes(es) de guerra.`,
      warId: wid,
      blocked: openOn((c) => c.warId === wid) ? 'Já há um congresso sobre esta guerra.' : blockedIn(area),
      involvesMe: w.attackers.includes(me) || w.defenders.includes(me),
    });
  }
  for (const id of ctx.liveStates()) {
    const acq = recentAcquisitions(ctx, id);
    if (!acq.length) continue;
    const area = areaOfState(ctx, id);
    const from = [...new Set(acq.map((a) => ctx.stateName(a.from)))];
    issues.push({
      key: `s:${id}`,
      area,
      kind: 'conquest',
      title: `As conquistas de ${ctx.stateName(id)}`,
      detail: `${acq.length} província(s) tomada(s) de ${from.join(', ')}: ${acq.slice(0, 4).map((a) => ctx.provinceName(a.pid)).join(', ')}${acq.length > 4 ? '…' : ''}.`,
      subject: id,
      blocked: openOn((c) => c.subject === id) ? 'Já há um congresso sobre isso.' : revisionWait(ctx, id) > 0 ? `Um congresso fracassou sobre isso; nova revisão em ${revisionWait(ctx, id)} mês(es).` : (revisionBlocked(ctx, me, id) ?? blockedIn(area)),
      involvesMe: id === me || acq.some((a) => a.from === me),
    });
  }
  // spec 0.5.0 bug-5: before calling, the chance it carries (the engine's forecast with the player as author) and the
  // prestige a failure costs
  const outlook = new Map<string, { chance: number; veto: boolean; failCost: number }>();
  for (const i of issues) {
    if (i.blocked) continue;
    const t = topicFor(ctx, i.warId ? { warId: i.warId } : { subject: i.subject });
    if (t) outlook.set(i.key, playerConveneOutlook(ctx, t));
  }
  return {
    myArea: CONCERT_AREA_PT[mine] ?? mine,
    minCohesion: min,
    areas: areas.map((a) => ({
      id: a,
      name: CONCERT_AREA_PT[a] ?? a,
      /** with the article, for sentences: "das Américas", "nas Américas" */
      of: AREA_OF[a] ?? `de ${a}`,
      in: AREA_IN[a] ?? `em ${a}`,
      value: Math.round(cohesionOf(ctx, a)),
      mine: a === mine,
      open: s.diplomacy.congresses.filter((c) => c.status === 'open' && (c.area ?? 'europe') === a).map((c) => ({ id: c.id, city: c.city, topic: c.topic })),
      issues: issues.filter((x) => x.area === a).map((x) => ({ ...x, outlook: outlook.get(x.key) })).sort((x, y) => Number(y.involvesMe) - Number(x.involvesMe) || (x.key < y.key ? -1 : 1)),
      // what December will do, with its parts (spec 0.4.2 § 3)
      forecast: (() => {
        const f = cohesionForecast(ctx, a);
        return { delta: f.delta, parts: f.parts };
      })(),
      // "Reafirmar o concerto": allowed even below the floor, with its cost and gain before the click
      convene: (() => {
        const b = ctx.bal.congress;
        const blocked = convokeConcertBlocked(ctx, me, a);
        const low = cohesionOf(ctx, a) < min;
        return {
          blocked,
          gains: [`se adotada: coesão +${low ? b.refoundGainLow : b.refoundGain}`, `prestígio +${b.refoundPrestige}`],
          losses: [`agora: prestígio −${b.refoundPrestige} e ${b.refoundTreasury} do tesouro`, `nova convocação só em ${b.refoundCooldown} meses`],
          note: 'Se for rejeitada, a coesão não cai: você perde só o custo. Quem está em guerra, sobretudo contra você, tende a votar contra.',
        };
      })(),
    })),
    guarantees: (s.diplomacy.guarantees ?? [])
      .filter((g) => g.until > s.meta.turn || g.broken)
      .map((g) => ({ id: g.id, city: g.city, parties: g.parties.map((x) => s.states[x]?.name ?? x), yearsLeft: Math.max(0, Math.ceil((g.until - s.meta.turn) / 12)), mine: g.guarantors.includes(me) || g.parties.includes(me), broken: g.broken ? `${s.states[g.broken.by]?.name ?? g.broken.by} rompeu; acudiram: ${g.broken.honored.map((x) => s.states[x]?.name ?? x).join(', ') || 'ninguém'}` : undefined })),
  };
}

export function incomingView(s: GameState) {
  const ctx = new Ctx(s);
  const refuse = ctx.bal.concertPaths.favorRefuseRelations;
  return s.diplomacy.incoming
    .filter((m) => m.to === s.meta.playerState)
    .map((m) => {
      const f = m.action === 'call_favor' ? (m.params?.favor as FavorAsk | undefined) : undefined;
      // spec 0.5.0 con-4: what paying the favour and refusing it cost, before the click
      const favor = f ? { accept: f.accept, acceptLoss: f.acceptLoss, refuseLoss: [`relações com ${s.states[m.from]?.name ?? m.from} −${refuse}`, 'o favor se consome'] } : undefined;
      return { id: m.id, from: m.from, fromName: s.states[m.from]?.name ?? m.from, action: m.action, text: m.text, expiresIn: m.expiresTurn - s.meta.turn, war: m.action === 'propose_peace' ? String(m.params?.war ?? '') : undefined, peace: m.action === 'propose_peace' ? peaceLetterView(ctx, m, s.meta.playerState) : undefined, favor, ...proposalDetails(ctx, m) };
    });
}

export function reformOptions(s: GameState): { id: ReformId; name: string }[] {
  return REFORM_IDS.map((r) => ({ id: r, name: reformName(r) }));
}

export function coloniesView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const b = ctx.bal.concertPaths;
  const income = (c: { value: number; unrest: number }) => Math.round(c.value * ctx.bal.economy.colonyIncomePerValue * (1 - c.unrest / 200) * 10) / 10;
  // spec 0.5.0 con-10/11: what the player colonizes, where it could, and what it does with what it holds
  const colonizing = colonizations(ctx)
    .filter((c) => c.state === me)
    .map((c) => {
      const risk = colonyRisk(ctx, c);
      const total = Math.max(1, c.until - c.start);
      return { province: c.province, name: ctx.provinceName(c.province), region: regionName(ctx, regionOf(ctx, c.province)), done: Math.max(0, Math.min(total, s.meta.turn - c.start)), total, left: Math.max(0, c.until - s.meta.turn), cost: c.cost, risk: risk.level, riskLabel: risk.label, riskPct: Math.round(risk.chance * 1000) / 10, abandonLoss: `perde os ${c.cost} gastos e prestígio −2` };
    });
  const targets = colonyCandidates(ctx, me, 6).map((t) => ({ ...t, name: ctx.provinceName(t.pid), region: regionName(ctx, regionOf(ctx, t.pid)), terrain: colonyTech(ctx, t.pid)?.label }));
  const bases = ctx.provincesOf(me).filter((pid) => s.provinces[pid]?.seaZone && s.provinces[pid]?.port).slice(0, 80);
  const mine = sortedIds(s.exterior.colonies)
    .filter((c) => s.exterior.colonies[c].owner === me)
    .map((cid) => {
      const c = s.exterior.colonies[cid];
      const hv = c.history?.value ?? [];
      const hu = c.history?.unrest ?? [];
      const prevU = hu[hu.length - 1];
      return {
        id: cid,
        name: c.name,
        region: c.region,
        value: Math.round(c.value * 10) / 10,
        income: income(c),
        valueTrend: [...hv, Math.round(c.value * 100) / 100],
        unrest: Math.round(c.unrest),
        unrestTrend: prevU === undefined || Math.abs(prevU - c.unrest) < 1 ? ('flat' as const) : c.unrest > prevU ? ('up' as const) : ('down' as const),
        revoltAt: 80,
        garrison: !!c.garrison,
        garrisonCost: garrisonCost(ctx, cid),
        garrisonUnrest: b.garrisonUnrest,
        price: colonyPrice(ctx, cid),
        buyers: colonyBuyers(ctx, me, cid).map((x) => ({ id: x.id, name: ctx.stateName(x.id), price: x.price })),
      };
    });
  const reqs = claimReqs(ctx, me);
  return {
    colonizing,
    targets,
    bases,
    hasInterest: targets.length > 0 || interestsOf(ctx, me).size > 0,
    mine,
    claimReqs: reqs.filter((r) => r.key === 'ships' || r.key === 'prestige' || r.key === 'peace' || !r.ok),
    claimOk: reqs.every((r) => r.ok),
    claimCost: b.claimCost,
    scramble: s.exterior.scramble,
    colonies: sortedIds(s.exterior.colonies).map((c) => {
      const col = s.exterior.colonies[c];
      return { id: c, name: col.name, owner: col.owner, ownerName: col.owner ? ctx.stateName(col.owner) : null, region: col.region, value: col.value, unrest: Math.round(col.unrest), claimable: !col.owner && s.exterior.scramble && (col.claimableFrom ?? 0) <= s.meta.date.year };
    }),
    powers: sortedIds(s.exterior.powers).map((p) => ({ id: p, name: s.exterior.powers[p].name, power: Math.round(s.exterior.powers[p].power), attitude: Math.round(s.exterior.powers[p].attitude[s.meta.playerState] ?? 0) })),
  };
}

/** continent of a state's capital (spec 0.14.0: the six continents), for the start screen */
export function continentOf(ctx: Ctx, id: StateId): string {
  return CONTINENT_PT[regionOf(ctx, ctx.s.states[id].capital) as Continent] ?? 'Europa';
}

/** the powers of the world: the ranking by power, with tiers, continent and last year's rise or fall */
export function powersView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const ranking = prestigeRanking(ctx).filter((id) => s.states[id].tier !== 'insurgent' && s.states[id].flags.native === undefined);
  const scores = new Map(ranking.map((id) => [id, powerScore(ctx, id)]));
  // the overlord's power counts its vassals (spec 0.5.0 vas-3): own power and the vassals' share, shown apart
  const vassalsOf = (id: StateId) =>
    s.states[id].vassals
      .filter((v) => s.states[v]?.overlord === id && ctx.exists(v))
      .map((v) => ({ id: v, name: s.states[v].name, power: Math.round(ownPowerScore(ctx, v) * ctx.bal.bonds.vassalPowerShare) }))
      .sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
  const top = Math.max(1, ...scores.values());
  return {
    player: me,
    secondaryTop: SECONDARY_TOP,
    continents: ['Europa', 'Américas', 'Ásia e Oceania', 'África'],
    rows: ranking.map((id, i) => {
      const st = s.states[id];
      const now = Number(st.flags.rank_now ?? i + 1);
      return {
        id,
        name: st.name,
        color: st.color,
        tier: st.tier,
        rank: i + 1,
        prestige: Math.round(st.prestige),
        power: Math.round(scores.get(id) ?? 0),
        own: Math.round(ownPowerScore(ctx, id)),
        fromVassals: Math.round(vassalPower(ctx, id)),
        vassals: vassalsOf(id),
        overlord: st.overlord,
        share: Math.round(((scores.get(id) ?? 0) / top) * 1000) / 1000,
        delta: Number(st.flags.rank_prev ?? now) - now,
        continent: continentOf(ctx, id),
        mine: id === me,
      };
    }),
  };
}

export function playableStates(s: GameState) {
  const ctx = new Ctx(s);
  return ctx
    .liveStates()
    .filter((id) => s.states[id].tier !== 'insurgent' && ctx.content.states.find((d) => d.id === id)?.playable !== false)
    .map((id) => {
      const st = s.states[id];
      const provinces = ctx.provincesOf(id).length;
      // difficulty 1..5 from size and neighbors: a great power is the easy seat, a small state among giants the hard one
      const gpNext = st.tier !== 'great_power' && ctx.neighbors(id).some((n) => s.states[n]?.tier === 'great_power');
      const difficulty = Math.max(1, Math.min(5, ({ great_power: 1, secondary: 2, minor: 3 } as Record<string, number>)[st.tier] ?? 3) + (provinces <= 4 ? 1 : 0) + (gpNext ? 1 : 0));
      return {
        id,
        name: st.name,
        shortName: st.shortName ?? st.name,
        tier: st.tier,
        color: st.color,
        provinces,
        continent: continentOf(ctx, id),
        government: GOVERNMENT_PT[st.government],
        difficulty,
        ambitions: ctx.content.ambitions
          .filter((a) => a.state === id)
          .map((a) => {
            // a play-style tag from the ambition's themes, so the player picks by how they want to play
            const th = a.themes ?? [];
            const style = th.includes('expansion') || th.includes('hegemony') ? 'guerra provável' : th.some((t) => ['industrialization', 'reform', 'neutrality'].includes(t)) ? 'sem guerra' : undefined;
            return { id: a.id, title: a.title, text: a.text, historical: a.historical, style };
          }),
      };
    })
    .sort((a, b) => ['great_power', 'secondary', 'minor'].indexOf(a.tier) - ['great_power', 'secondary', 'minor'].indexOf(b.tier) || a.name.localeCompare(b.name, 'pt'));
}

// ------------------------------------------------------------------ Advisor: from advice to action
/** What the Advisor may suggest (mirrors @mp/llm AdvisorActionSchema; the engine does not depend on @mp/llm). */
export interface AdvisorSuggestion {
  kind: string;
  why: string;
  target?: string;
  action?: string;
  topic?: string;
  province?: string;
  price?: number;
  invest?: string;
  reform?: string;
  direction?: number;
  nation?: string;
  colony?: string;
  level?: string;
  focus?: string;
  /** debt move (spec 0.4.2 § 2): repay | borrow | extend | commission; `price` is the amount for repay/borrow */
  debt?: string;
  /** internal politics (docs/03 § 3.7.9) */
  law?: string;
  /** spec 0.11.0: a free bill drafted by the advisor, a campaign on a bill in debate, a movement to support */
  draft?: BillDraft;
  bill?: string;
  campaign?: string;
  movement?: string;
  party?: string;
  group?: string;
  ask?: string;
  offers?: string[];
  parties?: string[];
  ban?: boolean;
  goal?: number | null;
}
export interface AdvisorActionView {
  label: string;
  why: string;
  /** one-click player action (validated again by the engine when executed) */
  action?: PlayerAction;
  /** UI navigation instead of an action (audiences are conversations) */
  open?: { kind: 'audience'; target: StateId; topic: DiploActionKind } | { kind: 'politics'; party?: string; group?: string; ask?: string; offers?: string[] };
  /** what it would gain and lose, from the engine running it on a copy of the state */
  outcome?: { gains: string[]; losses: string[] };
  /** S/T for negotiated actions */
  odds?: string;
  invalid?: string;
}

const ADVISOR_DIPLO: DiploActionKind[] = ['improve_relations', 'alliance', 'defensive_pact', 'non_aggression', 'guarantee', 'military_access', 'customs_union', 'dynastic_marriage', 'sphere', 'subsidy', 'recognize', 'buy_province', 'request_independence'];
const INVEST_PT: Record<string, string> = { railway: 'Ferrovia', industry: 'Fomento industrial', schools: 'Escolas', university: 'Universidade', fortress: 'Fortaleza', port: 'Porto e estaleiro' };
const LEVEL_PT_V: Record<string, string> = { low: 'baixo', medium: 'médio', high: 'alto' };
const FOCUS_PT: Record<string, string> = { army: 'exército', navy: 'marinha', education: 'educação', infrastructure: 'infraestrutura', industry: 'indústria' };

/** Pure: turns the Advisor's suggestions into validated one-click actions (or says why not). */
export function advisorActions(s: GameState, list: AdvisorSuggestion[]): AdvisorActionView[] {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const st = s.states[me];
  const out: AdvisorActionView[] = [];
  const desk = st?.politics ? new Desk(s, me) : undefined;
  for (const a of (list ?? []).slice(0, 3)) {
    const why = String(a.why ?? '').slice(0, 200);
    const bad = (label: string, invalid: string) => out.push({ label, why, invalid });
    // internal politics: every move is run on a copy first; a refusal is shown, not offered
    const politic = (label: string, action: PlayerAction, odds?: string) => {
      if (!desk) return bad(label, 'este Estado não tem vida política organizada');
      const o = desk.outcome(action);
      if (Desk.refused(o)) bad(label, o.text);
      else out.push({ label, why, action, odds, outcome: { gains: o.gains, losses: o.losses } });
    };
    const law = (a.law ?? a.reform) as LawId | undefined;
    const dir = (a.direction === -1 ? -1 : 1) as 1 | -1;
    const who = a.party ? { party: a.party } : a.group ? { group: a.group } : undefined;
    const whoName = (w?: { party?: string; group?: string }) => (w?.party ? partyById(ctx, w.party)?.short : w?.group ? groupById(ctx, w.group)?.name : undefined);
    if (desk && (a.kind === 'law' || (a.kind === 'reform' && law))) {
      if (!law || !LAW_IDS.includes(law)) {
        bad(`Lei ${law ?? '?'}`, 'lei desconhecida');
        continue;
      }
      const to = lawLevel(ctx, me, law) + dir;
      const label = `Abrir pauta: ${lawName(law)} → ${to >= lawMin(law) && to <= lawMax(law) ? lawLevelName(law, to) : '?'}`;
      const veto = lawVeto(ctx, me, law, dir);
      if (veto && vetoMode(st.government) === 'hard') {
        bad(label, `vetado por ${veto.name}: negocie ou troque o governo`);
        continue;
      }
      const pv = previewLawBill(ctx, me, law, dir);
      politic(label, { type: 'reform.propose', reform: law, direction: dir }, pv ? `tende a ${pv.settle.passes ? 'passar' : 'cair'} ${pv.settle.yesFinal}–${100 - pv.settle.yesFinal}${veto ? `; vetado por ${veto.name}, imposta no fim` : ''}` : undefined);
      continue;
    }
    if (desk && a.kind === 'tariff' && a.level) {
      politic(`Tarifa ${LEVEL_PT_V[a.level] ?? a.level}`, { type: 'tariff.set', level: a.level as 'low' | 'medium' | 'high' });
      continue;
    }
    switch (a.kind) {
      case 'decree': {
        // spec 0.11.0 pau-6: a law is not decreed on its own any more; it is a bill, imposed at the end if it falls
        if (!law || !LAW_IDS.includes(law)) {
          bad('Decreto', 'lei desconhecida');
          break;
        }
        const to = lawLevel(ctx, me, law) + dir;
        politic(`Abrir pauta: ${lawName(law)} → ${to >= lawMin(law) && to <= lawMax(law) ? lawLevelName(law, to) : '?'}`, { type: 'reform.propose', reform: law, direction: dir }, 'se cair, imponha no fim');
        break;
      }
      case 'bill': {
        // spec 0.11.0 pau-7: a free bill the advisor drafted; the engine checks it and runs it on a copy
        if (!a.draft) {
          bad('Pauta', 'pauta sem conteúdo');
          break;
        }
        const draft = structuredClone(a.draft);
        const why2 = desk ? checkDraft(ctx, me, draft) : 'este Estado não tem vida política organizada';
        if (why2) {
          bad(`Abrir pauta: ${draft.title ?? '?'}`, why2);
          break;
        }
        politic(`Abrir pauta: ${draft.title}`, { type: 'bill.open', draft, origin: 'advisor' });
        break;
      }
      case 'campaign': {
        const b = a.bill ? billById(ctx, me, a.bill) : openBills(ctx, me)[0];
        const k = (a.campaign ?? 'speeches') as 'speeches' | 'patronage' | 'crown';
        if (!b) {
          bad('Campanha', 'nenhuma pauta em debate');
          break;
        }
        const label = campaignOptions(ctx, me, b).find((o) => o.kind === k)?.label ?? 'Campanha';
        politic(`${label}: ${b.title}`, { type: 'bill.campaign', bill: b.id, kind: k, target: a.party ?? a.group });
        break;
      }
      case 'movement_support': {
        const m = a.movement ? s.movements[a.movement] : undefined;
        if (!m) {
          bad('Apoiar movimento', 'movimento desconhecido');
          break;
        }
        politic(`Apoiar: ${m.name}`, { type: 'movement.support', movement: m.id });
        break;
      }
      case 'deal':
      case 'politics_audience': {
        const name = whoName(who);
        if (!who || !name || !desk) {
          bad('Audiência interna', 'partido ou grupo desconhecido');
          break;
        }
        const label = a.kind === 'deal' ? `Acordo com ${name}` : `Conversar com ${name}`;
        const open = { kind: 'politics' as const, ...who, ask: a.ask, offers: a.offers?.slice(0, 4) };
        if (a.kind === 'politics_audience' || !a.ask) {
          out.push({ label, why, open });
          break;
        }
        const chk = dealCheck(ctx, me, { ...who, ask: a.ask, offers: a.offers ?? [] });
        if (chk.invalid) out.push({ label, why, open: { ...open, offers: undefined }, odds: `${chk.invalid} Abra a conversa para montar outra oferta.` });
        else if (!chk.ok) out.push({ label, why, open, odds: `oferta ${chk.offered} de ${chk.needed}: não fecha; abra a conversa para completar` });
        else politic(label, { type: 'politics.deal', ...who, ask: a.ask, offers: (a.offers ?? []).slice(0, 4) }, `fecha (${chk.offered} de ${chk.needed})`);
        break;
      }
      case 'cabinet': {
        const parties = (a.parties ?? []).filter((x) => !!partyById(ctx, x));
        politic(`Gabinete: ${parties.map((x) => partyById(ctx, x)!.short).join(' + ') || '?'}`, { type: 'parliament.cabinet', parties });
        break;
      }
      case 'dissolve': {
        if (!desk || !st.parliament) {
          bad('Convocar eleições', 'não há câmara');
          break;
        }
        // the election itself is not previewed (it has its own surprises): only the refusal and the forecast
        const r = desk.run({ type: 'parliament.dissolve' });
        if (!r.ok) bad('Convocar eleições', r.text);
        else {
          const o = desk.dissolve();
          out.push({ label: 'Convocar eleições', why, action: { type: 'parliament.dissolve' }, outcome: { gains: o.gains, losses: o.losses } });
        }
        break;
      }
      case 'back': {
        const name = whoName(who);
        if (!a.party || !name) bad('Candidatos oficiais', 'partido desconhecido');
        else politic(`Candidatos oficiais para ${name}`, { type: 'parliament.back', party: a.party });
        break;
      }
      case 'prefer': {
        const name = whoName(who);
        if (!a.party || !name) bad('Partido preferido', 'partido desconhecido');
        else out.push({ label: `Preferir ${name}`, why, action: { type: 'politics.prefer', party: a.party } });
        break;
      }
      case 'repress': {
        const name = whoName(who);
        if (!a.group || !name) bad('Reprimir', 'grupo desconhecido');
        else politic(`Reprimir ${name}`, { type: 'politics.repress', group: a.group });
        break;
      }
      case 'ban': {
        const name = whoName(who);
        const ban = a.ban !== false;
        if (!who || !name) bad(ban ? 'Banir' : 'Legalizar', 'partido ou grupo desconhecido');
        else politic(`${ban ? 'Banir' : 'Legalizar'} ${name}`, { type: 'politics.ban', ...who, ban });
        break;
      }
      case 'agenda': {
        if (!law || !LAW_IDS.includes(law)) {
          bad('Agenda', 'lei desconhecida');
          break;
        }
        const goal = a.goal === null || a.goal === undefined ? null : Math.max(0, Math.min(lawMax(law), Math.round(a.goal)));
        if (!desk) bad('Agenda', 'este Estado não tem vida política organizada');
        else out.push({ label: goal === null ? `Tirar da agenda: ${lawName(law)}` : `Agenda: ${lawName(law)} → ${lawLevelName(law, goal)}`, why, action: { type: 'politics.agenda', law, target: goal } });
        break;
      }
      default:
        break;
    }
    if (['decree', 'deal', 'politics_audience', 'cabinet', 'dissolve', 'back', 'prefer', 'repress', 'ban', 'agenda'].includes(a.kind)) continue;
    const target = a.target && s.states[a.target] && ctx.exists(a.target) && a.target !== me ? a.target : undefined;
    switch (a.kind) {
      case 'diplo': {
        const action = a.action as DiploActionKind;
        const label = `${DIPLO_ACTION_PT[action] ?? action}${target ? `: ${s.states[target].name}` : ''}`;
        if (!ADVISOR_DIPLO.includes(action)) {
          bad(label, 'ação fora do vocabulário');
          break;
        }
        if (!target) {
          bad(label, 'Estado desconhecido');
          break;
        }
        const params: Record<string, unknown> = {};
        if (action === 'buy_province') {
          const pid = a.province ? ctx.resolveProvince(a.province) : '';
          const why2 = cessionBlocked(ctx, me, target, pid);
          if (why2) {
            bad(label, why2);
            break;
          }
          params.province = pid;
          params.price = Math.round(a.price && a.price > 0 ? a.price : provincePrice(ctx, pid));
        }
        if (action === 'request_independence' && a.price) params.price = Math.round(a.price);
        if (action === 'subsidy' && a.price) params.amount = Math.round(a.price);
        const unilateral = ['improve_relations', 'subsidy', 'recognize'].includes(action);
        const acc = unilateral ? undefined : acceptance(ctx, me, target, action, params);
        const full = action === 'buy_province' ? `Comprar ${s.provinces[String(params.province)]?.name} de ${s.states[target].name} por ${params.price}` : label;
        if (acc?.impossible) {
          bad(full, `${s.states[target].name} considera isso inegociável`);
          break;
        }
        out.push({ label: full, why, action: { type: 'diplo', action, target, params }, odds: acc ? `${acc.S}/${acc.T} (${positionLabel(acc.S, acc.T)})` : undefined });
        break;
      }
      case 'audience': {
        const topic = (a.topic ?? 'alliance') as DiploActionKind;
        if (!target) {
          bad('Audiência', 'Estado desconhecido');
          break;
        }
        const av = audienceAvailable(ctx, target);
        const label = `Audiência com ${s.states[target].name} (${DIPLO_ACTION_PT[topic] ?? topic})`;
        if (!av.ok) bad(label, av.reason);
        else out.push({ label, why, open: { kind: 'audience', target, topic } });
        break;
      }
      case 'invest': {
        const pid = a.province ? ctx.resolveProvince(a.province) : '';
        const kind = a.invest as InvestmentKind;
        const label = `${INVEST_PT[kind] ?? kind} em ${s.provinces[pid]?.name ?? a.province ?? '?'}`;
        if (!INVEST_PT[kind] || !s.provinces[pid]) {
          bad(label, 'investimento ou província inválidos');
          break;
        }
        const no = investmentAllowed(ctx, me, kind, pid);
        if (no) {
          bad(label, no);
          break;
        }
        const cost = investmentCost(ctx, me, kind, pid);
        if (cost > st.treasury) bad(`${label} (${cost})`, 'tesouro insuficiente');
        else out.push({ label: `${label} (${cost})`, why, action: { type: 'invest', kind, province: pid } });
        break;
      }
      case 'reform': {
        const r = a.reform as ReformId;
        const dir = (a.direction === -1 ? -1 : 1) as 1 | -1;
        if (!REFORM_IDS.includes(r)) {
          bad(`Reforma ${a.reform}`, 'reforma desconhecida');
          break;
        }
        const label = `${dir > 0 ? 'Propor' : 'Reverter'}: ${reformName(r)}`;
        const chance = Math.round(reformChance(ctx, me, r, dir) * 100);
        if (chance <= 0) bad(label, 'sem chance de aprovação agora');
        else out.push({ label, why, action: { type: 'reform.propose', reform: r, direction: dir }, odds: `${chance}% de aprovação` });
        break;
      }
      case 'nation': {
        const n = a.nation ?? '';
        const r = canFormNation(ctx, me, n);
        const label = `Proclamar ${nationDef(ctx, n)?.name ?? n}`;
        if (!r.ok) bad(label, r.reason);
        else out.push({ label, why, action: { type: 'nation.form', nation: n } });
        break;
      }
      case 'colony': {
        const c = a.colony ? s.exterior.colonies[a.colony] : undefined;
        const label = `Reivindicar ${c?.name ?? a.colony}`;
        if (!c || c.owner || !s.exterior.scramble) bad(label, 'colônia indisponível');
        else if (st.navy.ships < 10 || st.prestige < 20) bad(label, 'exige marinha (10+ navios) e prestígio 20');
        else out.push({ label, why, action: { type: 'colony.claim', colony: a.colony! } });
        break;
      }
      case 'tax':
      case 'tariff': {
        const level = a.level as 'low' | 'medium' | 'high';
        const label = `${a.kind === 'tax' ? 'Impostos' : 'Tarifas'} em nível ${LEVEL_PT_V[level] ?? level}`;
        if (!LEVEL_PT_V[level]) bad(label, 'nível inválido');
        else out.push({ label, why, action: a.kind === 'tax' ? { type: 'tax.set', level } : { type: 'tariff.set', level } });
        break;
      }
      case 'budget': {
        const f = a.focus as keyof BudgetPriorities;
        if (!FOCUS_PT[f]) {
          bad('Orçamento', 'foco inválido');
          break;
        }
        const pr = { ...st.budgetPriorities, [f]: 2 } as BudgetPriorities;
        out.push({ label: `Prioridade máxima para ${FOCUS_PT[f]}`, why, action: { type: 'budget.set', priorities: pr } });
        break;
      }
      case 'debt': {
        const dv = debtView(ctx, me);
        const opt = a.debt;
        if (opt === 'repay') {
          const amount = Math.min(Number(a.price ?? dv.repay.at(-1)?.amount ?? 0) || 0, st.debt, st.treasury);
          const label = `Pagar ${Math.round(amount)} da dívida`;
          if (st.debt <= 0) bad(label, 'não há dívida');
          else if (amount <= 0) bad(label, 'o tesouro está vazio');
          else out.push({ label, why, action: { type: 'debt.repay', amount }, outcome: { gains: [`economiza ${String(Math.round(((amount * st.interestRate) / 12) * 10) / 10).replace('.', ',')}/mês de juros`], losses: [`tesouro fica em ${Math.round(st.treasury - amount)}`] } });
        } else if (opt === 'borrow') {
          const amount = Number(a.price ?? dv.borrow[0]?.amount ?? 0);
          const label = `Tomar empréstimo de ${Math.round(amount)}`;
          const why2 = borrowBlocked(ctx, me, amount);
          if (why2) bad(label, why2);
          else out.push({ label, why, action: { type: 'debt.borrow', amount }, outcome: { gains: [`+${Math.round(amount)} no tesouro`], losses: [`+${String(Math.round(((amount * st.interestRate) / 12) * 10) / 10).replace('.', ',')}/mês de juros`] } });
        } else if (opt === 'extend' || opt === 'commission') {
          const o = dv.renegotiate.options.find((x) => x.id === opt)!;
          if (dv.renegotiate.blocked) bad(o.label, dv.renegotiate.blocked);
          else out.push({ label: `Renegociar: ${o.label.toLowerCase()}`, why, action: { type: 'debt.renegotiate', option: opt }, outcome: { gains: o.gains, losses: o.losses } });
        } else bad('Dívida', 'opção inválida');
        break;
      }
      default:
        bad(String(a.kind), 'sugestão fora do vocabulário');
    }
  }
  return out;
}

/** The menu the Advisor may draw on (ids the briefing does not list): reforms, investments, purchases, nations. */
export function advisorMenu(s: GameState): string {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const st = s.states[me];
  if (!st) return '';
  const lines: string[] = [];
  lines.push(`Tesouro ${Math.round(st.treasury)}; ${st.overlord ? `vassalo de ${st.overlord} (request_independence possível)` : 'independente'}.`);
  // spec 0.12.0 ses-2: the reach of the government, for the Session's orders
  lines.push(reachMenu(s));
  if (st.politics) lines.push(advisorPoliticsMenu(s, me));
  else {
    const reforms = REFORM_IDS.map((r) => {
      const up = Math.round(reformChance(ctx, me, r, 1) * 100);
      return `${r} nível ${st.reforms[r] ?? 0}${up > 0 ? ` (subir: ${up}%)` : ''}`;
    });
    lines.push(`Reformas: ${reforms.join('; ')}.`);
  }
  const provs = ctx
    .provincesOf(me)
    .slice()
    .sort((a, b) => s.provinces[b].population - s.provinces[a].population || (a < b ? -1 : 1))
    .slice(0, 8);
  const inv: string[] = [];
  for (const pid of provs)
    for (const k of ['railway', 'industry', 'schools', 'port'] as InvestmentKind[]) if (!investmentAllowed(ctx, me, k, pid)) inv.push(`${k}@${pid} (${investmentCost(ctx, me, k, pid)})`);
  lines.push(`Investimentos possíveis: ${inv.slice(0, 16).join(', ') || 'nenhum'}.`);
  const amb = s.ambitions.player.find((a) => a.status === 'active');
  const buys: string[] = [];
  if (amb)
    for (const x of ctx.liveStates())
      if (x !== me)
        for (const pid of ctx.provincesOf(x))
          if (provinceWanted(ctx, me, pid) && !cessionBlocked(ctx, me, x, pid)) {
            const acc = acceptance(ctx, me, x, 'buy_province', { province: pid, price: provincePrice(ctx, pid) });
            buys.push(`${pid} de ${x} por ${provincePrice(ctx, pid)} (${acc.S}/${acc.T})`);
          }
  if (buys.length) lines.push(`Províncias da sua ambição que podem ser compradas: ${buys.slice(0, 6).join('; ')}.`);
  const nations = ctx.content.nations.filter((n) => n.formable && !ctx.exists(n.newStateId) && (n.formableBy.includes(me) || n.cultures.includes(st.primaryCulture)));
  if (nations.length) lines.push(`Nações: ${nations.map((n) => `${n.id} (${Math.round(canFormNation(ctx, me, n.id).share * 100)}%)`).join(', ')}.`);
  if (s.exterior.scramble) {
    const free = sortedIds(s.exterior.colonies).filter((c) => !s.exterior.colonies[c].owner && (s.exterior.colonies[c].claimableFrom ?? 0) <= s.meta.date.year);
    if (free.length) lines.push(`Colônias livres: ${free.slice(0, 8).join(', ')}.`);
  }
  return lines.join('\n');
}

/** Internal politics for the Advisor (docs/03 § 3.7.9): everything the panel shows, with the exact ids its actions take. */
export function advisorPoliticsMenu(s: GameState, me: StateId): string {
  const st = s.states[me];
  const P = st.politics;
  if (!P) return '';
  const d = new Desk(s, me);
  const ctx = d.ctx;
  const v = politicsView(ctx, me, true)!;
  const gl = (o?: { gains: string[]; losses: string[] }) => (o ? ` — ganha: ${o.gains.join(', ') || 'nada'}; perde: ${o.losses.join(', ') || 'nada'}` : '');
  const opt = (o: DeskOption) => {
    const how = o.action ? JSON.stringify(o.action) : o.audience ? `deal ${JSON.stringify(o.audience)}` : '';
    return `  · ${o.label}${o.badge ? ` (${o.badge.replace(/^· /, 'custa ')})` : ''}${o.blocked ? ` [impossível: ${o.blocked}]` : ''}${o.path ? ` [${o.path}]` : ''}${how ? ` {${how}}` : ''}${gl(o.outcome)}${o.note ? ` · ${o.note}` : ''}`;
  };
  const out: string[] = ['POLÍTICA INTERNA (use estes ids nas "actions")'];
  out.push(`Regime: ${v.government}; veto ${v.mode === 'hard' ? 'duro (a lei vetada não vai a pauta: só negociando ou trocando o governo)' : v.mode === 'decree' ? 'da Coroa (a pauta vetada abre mesmo assim e pode ser imposta no fim)' : 'da corte (a pauta abre e pode ser imposta no fim)'}. Governa: ${v.governors.names.join(' + ') || '—'}. Leis passam por pauta (no máximo ${v.bills?.max ?? 2} em debate, votos mês a mês); não há capital político.`);
  for (const b of v.bills?.list ?? [])
    out.push(`Pauta em debate ${b.id} "${b.title}" (${b.origin}): ${b.count.yes} sim, ${b.count.undecided} indecisos, ${b.count.no} não; votação em ${b.monthsLeft} meses; tende a ${b.settle.passes ? 'passar' : 'cair'} (${b.settle.yesFinal}). Campanhas possíveis: ${b.campaignOptions.filter((o) => !o.blocked).map((o) => `${o.kind} (${o.cost})`).join(', ') || 'nenhuma'}.`);
  const ag = d.agenda();
  out.push(ag.length ? 'Agenda do Estado (metas do jogador):' : 'Agenda do Estado: vazia (sugira uma com kind "agenda" se fizer sentido).');
  for (const g of ag) {
    out.push(`- ${g.law}: ${g.levelName} → meta ${g.targetName} (${g.target}); ${g.status.text}${g.hint ? `; ${g.hint}` : ''}`);
    for (const o of g.next?.options ?? []) out.push(opt(o));
  }
  const cards = d.cards();
  if (cards.length) out.push('Pedem decisão:');
  for (const c of cards) {
    out.push(`- ${c.title}${c.text ? ` (${c.text})` : ''}`);
    for (const o of c.options) out.push(opt(o));
  }
  out.push('Leis (id nível/máx "nome": próximo passo ↑ e ↓):');
  for (const l of v.laws) {
    const step = (a: (typeof l)['up'], arrow: string) => (a ? `${arrow} ${a.to}: ${a.veto ? `vetado por ${a.veto}${a.canForce ? ' (a pauta abre mesmo assim; imposta no fim)' : ''}` : ''}${a.bill ? ` pauta tende a ${a.bill.passes ? 'passar' : 'cair'} ${a.bill.settle}–${100 - a.bill.settle}${a.bill.blocked ? ` [${a.bill.blocked}]` : ''}` : ''}` : '');
    const cd = d.cooldown(l.id as LawId);
    out.push(`- ${l.id} ${l.level}/${l.max} "${l.levels[l.level]}": ${[step(l.up, '↑'), step(l.down, '↓')].filter(Boolean).join(' | ')}${cd ? ` (derrotada; de novo em ${cd} meses)` : ''}`);
  }
  const aff = d.affiliation();
  const pname = (pid: string) => aff.parties.find((p) => p.id === pid)?.name ?? pid;
  out.push('Grupos (id "nome": força, humor, quanto vota, simpatia por partido, o que querem):');
  for (const g of v.groups) {
    const a = aff.groups.find((x) => x.id === g.id);
    const sym = a ? Object.entries(a.shares).filter(([, n]) => n >= 5).map(([pid, n]) => `${pname(pid)} ${n}%`).join('/') : '';
    out.push(`- ${g.id} "${g.name}": força ${g.clout}, humor ${g.approval}${g.target !== undefined && g.target !== g.approval ? ` (tende a ${g.target})` : ''}${g.votes !== undefined ? `, vota ${g.votes}%` : ''}${sym ? `, simpatia ${sym}` : ''}${g.wants.length ? `; querem ${g.wants.join(', ')}` : ''}${g.inPower ? '; no poder' : ''}${g.banned ? '; BANIDO' : ''}${g.repressed ? '; reprimido' : ''}`);
  }
  if (v.parliament) {
    const p = v.parliament;
    out.push(`Câmara: gabinete ${p.cabinet} (${p.cabinetSeats} cadeiras${p.majority ? ', maioria' : ', minoria'}); eleição em ${p.nextElectionIn} meses${p.dissolveWait ? `; dissolver só em ${p.dissolveWait} meses` : ''}${p.dismissWait ? `; trocar gabinete só em ${p.dismissWait} meses` : ''}${p.backed ? `; candidatos oficiais: ${p.backed}` : ''}.`);
    out.push('Partidos (id "nome": cadeiras, governo, confiança, quem vota neles, o que querem e o que vetariam):');
    for (const x of p.parties) {
      const sh = d.partySheet(x.id);
      out.push(`- ${x.id} "${x.name}" (${x.family}${x.leader ? `, líder ${x.leader}` : ''}): ${x.seats} cadeiras${x.inCabinet ? ', no governo' : ''}, confiança ${x.trust}, previsão ${x.forecast ?? '?'}% dos votos${sh?.voters.length ? `; votos de ${sh.voters.map((y) => `${y.short} ${y.pct}%`).join(', ')}` : ''}${sh?.voiceless.length ? `; simpatizantes sem voto: ${sh.voiceless.map((y) => y.short).join(', ')}` : ''}${sh?.wants.length ? `; querem ${sh.wants.join(', ')}` : ''}${sh?.hates.length ? `; contra ${sh.hates.join(', ')}` : ''}${x.banned ? '; BANIDO' : ''}`);
    }
    if (p.options.length) out.push(`Gabinetes possíveis: ${p.options.map((o) => `[${o.parties.join(',')}] ${o.name} ${o.seats}${o.majority ? '' : ' minoria'}${o.current ? ' (atual)' : ''}`).join(' | ')}.`);
    const sf = d.suffrageForecast();
    if (sf.length) out.push(`Cadeiras previstas por nível de sufrágio: ${sf.map((f) => `${f.name}${f.current ? ' (atual)' : ''}: ${Object.entries(f.seats).map(([pid, n]) => `${pname(pid)} ${n}`).join('/')}`).join('; ')}.`);
  }
  if (P.promises.length) out.push(`Promessas do Estado: ${v.promises.map((x) => `${x.what} a ${x.to} até ${x.until}`).join('; ')}.`);
  if (P.pledges.length) out.push(`Compromissos recebidos: ${v.pledges.map((x) => `${x.by}: ${x.what} até ${x.until}`).join('; ')}.`);
  out.push('Acordos (kind "deal"): ask ∈ unveto:<lei>:<1|-1> (quem governa retira o veto), vote:<lei>:<1|-1> (oposição vota a favor), join (entra no gabinete), calm (acalma a base); offers (até 4) ∈ post, official, budget, subsidy, promise:<lei>:<1|-1>, sacrifice:<id de partido ou grupo>. O motor confere se fecha; se não fechar, abre a conversa.');
  return out.join('\n');
}

/** Investment offers, signed contracts and the investment climate (docs/03 § 2.6). */
export function opportunitiesView(s: GameState) {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const st = s.states[id];
  if (!st) return { offers: [], contracts: [], climate: undefined };
  const climate = investmentClimate(ctx, id);
  const net = climate.netTrend;
  const offers = (st.offers ?? []).map((o) => {
    const live = o.provinces.filter((p) => !investmentAllowed(ctx, id, o.kind, p));
    // what it yields today (production may have changed since the offer); a concession has its own (spec 0.5.0 eco-6)
    const gain = o.concession ? concessionGain(ctx, id, o.concession, o.provinces[0]) : Math.round(worksGain(ctx, id, o.kind, live) * 100) / 100;
    const pb = offerPayback(o, gain);
    const raise = monthsToRaise(st.treasury, o.share, net);
    return {
      ...o,
      originName: ORIGIN_PT[o.origin],
      investorStateName: o.investorState ? s.states[o.investorState]?.name : undefined,
      provinceNames: o.provinces.map((p) => s.provinces[p]?.name ?? p),
      gainNow: gain,
      netDuring: Math.round(pb.netDuring * 100) / 100,
      paybackYears: pb.paybackMonths === null ? null : Math.round((pb.paybackMonths / 12) * 10) / 10,
      expiresIn: Math.max(0, o.expires - s.meta.turn),
      monthsToRaise: Number.isFinite(raise) ? raise : null,
      blocked: offerBlocked(ctx, id, o),
      /** a concession: what it gains and loses (its own effect and its political price) */
      effects: o.concession ? concessionEffects(ctx, id, o) : undefined,
    };
  });
  const contracts = (st.contracts ?? []).map((c) => ({ ...c, suspended: c.kind === 'remit' && !!c.investorState && ctx.atWarWith(id, c.investorState) }));
  return {
    offers,
    contracts,
    climate: {
      ...climate,
      netTrend: Math.round(climate.netTrend * 10) / 10,
      // expected months between offers at this rate
      everyMonths: climate.chance > 0 ? Math.round(1 / climate.chance) : null,
    },
  };
}

/** The player's rail network: what is connected, the bonus, and the provinces still outside (docs/03 § 2.7). */
export function railNetworkView(ctx: Ctx, id: StateId) {
  const s = ctx.s;
  const st = s.states[id];
  const net = ctx.railNet(id);
  const level = ctx.bal.railways.level;
  const provs = ctx.provincesOf(id);
  const cap = s.provinces[st.capital];
  const outside = provs
    .filter((p) => !net.has(p))
    .map((p) => {
      const q = s.provinces[p];
      const why = q.controller !== id ? 'ocupada' : q.infrastructure < level ? `faltam trilhos (infraestrutura ${q.infrastructure} de ${level})` : 'sem ligação com a rede';
      return { id: p, name: q.name, infrastructure: q.infrastructure, why, production: Math.round(provinceProduction(ctx, p)), gain: q.owner === id && !investmentAllowed(ctx, id, 'railway', p) ? Math.round(investmentGain(ctx, id, 'railway', p) * 100) / 100 : undefined };
    })
    .sort((a, b) => b.production - a.production || (a.id < b.id ? -1 : 1));
  return {
    level,
    connected: net.size,
    total: provs.length,
    bonus: Math.round(railBonus(ctx, net.size) * 100),
    maxBonus: Math.round(ctx.bal.railways.productionMax * 100),
    capitalOk: !!cap && cap.owner === id && cap.infrastructure >= level,
    capitalName: cap?.name,
    supply: Math.round(ctx.bal.railways.supply * 100),
    outside: outside.slice(0, 12),
  };
}

/** Parliament (docs/03 § 3.6): the chamber, the cabinet, the next election; for the player, what can be done. */
export function parliamentView(ctx: Ctx, id: StateId, isPlayer: boolean) {
  const s = ctx.s;
  const st = s.states[id];
  const p = st.parliament!;
  const P = st.politics;
  const b = ctx.bal.parliament;
  const n = cabinetSeats(p);
  const months = Math.max(0, p.nextElection - s.meta.turn);
  const vs = isPlayer ? voteShares(ctx, id) : undefined;
  const dissolveWait = Math.max(0, b.dissolveAfterMonths - (s.meta.turn - p.lastElection));
  const dismissWait = Math.max(0, b.dismissCooldownMonths - (s.meta.turn - (p.lastDismissal ?? -999)));
  const ids = (P?.parties ?? [])
    .filter((x) => (p.seats[x.id] ?? 0) > 0 || (p.previous?.[x.id] ?? 0) > 0 || !x.banned)
    .sort((a, c) => AXIS.indexOf(a.ideology) - AXIS.indexOf(c.ideology) || (a.id < c.id ? -1 : 1));
  return {
    parties: ids.map((x) => ({
      id: x.id,
      name: x.short,
      fullName: x.name,
      ideology: x.ideology,
      family: PARTY_PT[x.ideology],
      color: x.color,
      seats: p.seats[x.id] ?? 0,
      swing: p.previous ? (p.seats[x.id] ?? 0) - (p.previous[x.id] ?? 0) : undefined,
      inCabinet: p.cabinet.includes(x.id),
      forecast: vs ? Math.round((vs.shares[x.id] ?? 0) * 100) : undefined,
      why: vs ? vs.why[x.id] : undefined,
      trust: Math.round(x.trust),
      banned: !!x.banned,
      leader: x.leader ? s.characters[x.leader]?.name : undefined,
      leaderId: x.leader,
      preferred: P?.preferred === x.id,
      base: Object.entries(x.base)
        .filter(([, w]) => (w ?? 0) >= 0.4)
        .sort((a, c) => (c[1] ?? 0) - (a[1] ?? 0))
        .map(([t]) => P?.groups.find((g) => g.type === t)?.name ?? GROUP_TYPE_PT[t as GroupType]),
    })),
    cabinet: cabinetName(ctx, p.cabinet),
    cabinetIds: p.cabinet,
    cabinetSeats: n,
    majority: n > 50,
    pending: !!p.pending,
    nextElection: formatDatePt(addMonths(s.meta.date, months)),
    nextElectionIn: months,
    constitutional: st.government === 'constitutional_monarchy',
    options: isPlayer ? coalitionOptions(ctx, id).map((o) => ({ ...o, name: cabinetName(ctx, o.parties), current: o.parties.join('+') === p.cabinet.join('+') })) : [],
    dissolveWait: isPlayer ? dissolveWait : undefined,
    dismissWait: isPlayer ? dismissWait : undefined,
    backCost: isPlayer ? backCost(ctx, id) : undefined,
    backed: p.backed ? partyLabel(ctx, p.backed) : undefined,
    auto: !!s.settings.autoPolitics,
    // spec 0.5.0 pol-13: the chance a minority cabinet falls, from the balance the engine rolls
    fall: (() => {
      const m = (n <= 50 ? b.minorityFall : 0) + (st.stability < -40 ? b.unstableFall : 0);
      return { month: Math.round(m * 1000) / 10, year: Math.round((1 - Math.pow(1 - m, 12)) * 100) };
    })(),
    backBoost: b.backBoost,
    backLegitimacy: st.government === 'constitutional_monarchy' ? b.backLegitimacy.constitutional : b.backLegitimacy.parliamentary,
  };
}

const PERSONA_PT: Record<string, string> = {
  hard: 'Você é o Estado, e governa pelo gabinete eleito: o que ele veta, não passa. Para mudar o rumo, ganhe eleições ou negocie.',
  decree: 'Você é a Coroa, com o poder de nomear o gabinete e de decretar contra ele, a um preço alto.',
  court: 'Você é o soberano. Decide sem câmara, mas o círculo do poder (as elites mais fortes) cobra; contrariá-lo demais arrisca conspirações.',
};
const PRESSES_PT: Partial<Record<GroupType, string>> = { intelligentsia: 'movimento liberal', workers: 'movimento socialista', clergy: 'movimento clerical', landed: 'reação', military: 'reação', peasantry: 'agitação no campo' };

/** Internal politics (docs/03 § 3.7): groups, parties, who governs, the agenda, the laws and what the player can do. */
export function politicsView(ctx: Ctx, id: StateId, isPlayer: boolean) {
  const s = ctx.s;
  const st = s.states[id];
  const P = st?.politics;
  if (!P) return undefined;
  const mode = vetoMode(st.government);
  const gov = governors(ctx, id);
  const fb = ctx.bal.factions;
  const shares = st.parliament ? voteShares(ctx, id).shares : {};
  const lit = ctx.avgLiteracy(id);
  const groups = P.groups
    .slice()
    .sort((a, b) => b.clout - a.clout || (a.id < b.id ? -1 : 1))
    .map((g) => {
      const tgt = isPlayer ? approvalTarget(ctx, id, g) : undefined;
      // which party this group leans to
      let prefers: string | undefined;
      let best = 0;
      for (const party of P.parties.filter((x) => !x.banned)) if ((party.base[g.type] ?? 0) > best) {
        best = party.base[g.type] ?? 0;
        prefers = party.short;
      }
      const suffrage = Math.max(0, Math.min(3, st.reforms.suffrage ?? 0));
      return {
        id: g.id,
        type: g.type,
        typeName: GROUP_TYPE_PT[g.type],
        name: g.name,
        leader: g.leader ? s.characters[g.leader]?.name : undefined,
        leaderId: g.leader,
        clout: Math.round(g.clout),
        approval: Math.round(g.approval),
        target: tgt ? Math.round(tgt.value) : undefined,
        parts: tgt?.parts,
        banned: !!g.banned,
        declining: !!g.declining,
        repressed: !!g.repressedUntil && g.repressedUntil > s.meta.turn,
        repressedUntil: isPlayer && g.repressedUntil && g.repressedUntil > s.meta.turn ? formatDatePt(addMonths(s.meta.date, g.repressedUntil - s.meta.turn)) : undefined,
        // spec 0.5.0 pol-7: the risk of a conspiracy, near the line
        conspiracy: isPlayer ? conspiracyRisk(ctx, id, g) ?? undefined : undefined,
        inPower: gov.kind === 'court' ? gov.groups.some((x) => x.id === g.id) : gov.parties.some((x) => (x.base[g.type] ?? 0) >= 0.4),
        votes: st.parliament ? Math.round(electorateShare(suffrage, g.type, lit) * 100) : undefined,
        prefers: st.parliament ? prefers : undefined,
        presses: g.approval < -30 && g.clout >= 8 ? PRESSES_PT[g.type] : undefined,
        short: groupShort(g.name),
        /** what it wants most, as level names ("imprensa livre") */
        wants: LAW_IDS.filter((law) => lawWeight(g, law) >= 0.4 && lawLevel(ctx, id, law) !== Math.round(lawIdeal(g, law)))
          .sort((a, b) => lawWeight(g, b) * Math.abs(lawLevel(ctx, id, b) - lawIdeal(g, b)) - lawWeight(g, a) * Math.abs(lawLevel(ctx, id, a) - lawIdeal(g, a)) || (a < b ? -1 : 1))
          .slice(0, 3)
          .map((law) => lawLevelName(law, lawIdeal(g, law))),
      };
    });
  const lawAction = (law: LawId, dir: 1 | -1) => {
    const from = lawLevel(ctx, id, law);
    const to = from + dir;
    if (to < lawMin(law) || to > lawMax(law)) return undefined;
    const veto = lawVeto(ctx, id, law, dir);
    const vote = st.parliament ? lawVote(ctx, id, law, dir) : null;
    // spec 0.11.0 pau-6: the step opens a bill; where its count would settle today, and why it cannot open
    const pv = previewLawBill(ctx, id, law, dir);
    return {
      to: lawLevelName(law, to),
      level: to,
      veto: veto ? veto.name : undefined,
      /** outside the parliamentary regimes a vetoed step still opens a bill (to be imposed at the end) */
      canForce: !!veto && mode !== 'hard',
      bill: pv ? { start: pv.start.yesFinal, settle: pv.settle.yesFinal, passes: pv.settle.passes, blocked: billBlocked(ctx, id, { law, dir }) ?? undefined } : undefined,
      vote: vote ? { yes: vote.yes, no: vote.no, passes: vote.passes, parties: vote.parties.map((x) => ({ name: x.name, seats: x.seats, vote: x.vote, why: x.why })) } : undefined,
    };
  };
  const agenda = isPlayer ? governmentAgenda(ctx, id) : [];
  const laws = LAW_IDS.map((law) => ({
    id: law,
    /** spec 0.17.0 leg-5: how many diplomatic actions the option in force locks; age-3: its seal against the agenda */
    locks: optionLocks(law, lawLevel(ctx, id, law)).length,
    /** 0.17.1: the groups for and against the option in force (the row's faces) */
    sides: lawSides(ctx, id, law),
    fit: isPlayer ? lawRowFit(ctx, id, law, agenda) : undefined,
    name: lawName(law),
    level: lawLevel(ctx, id, law),
    max: lawMax(law),
    /** spec 0.17.0: the lowest level (the foreign policy's isolation is −1); levels[i] names level min + i */
    min: lawMin(law),
    pillar: lawDef(law).pillar,
    levels: Array.from({ length: lawMax(law) - lawMin(law) + 1 }, (_, i) => lawLevelName(law, lawMin(law) + i)),
    up: isPlayer ? lawAction(law, 1) : undefined,
    down: isPlayer ? lawAction(law, -1) : undefined,
  }));
  const vetoes: { label: string; by: string }[] = [];
  if (isPlayer)
    for (const l of laws)
      for (const a of [l.up, l.down]) if (a?.veto) vetoes.push({ label: `${l.name} → ${a.to}`, by: a.veto });
  const wv = warVeto(ctx, id);
  if (wv) vetoes.push({ label: 'Guerra de agressão', by: wv.name });
  const whoName = (pid: string) => partyById(ctx, pid)?.short ?? groupById(ctx, pid)?.name ?? pid;
  const date = (turn: number) => formatDatePt(addMonths(s.meta.date, Math.max(0, turn - s.meta.turn)));
  return {
    government: GOVERNMENT_PT[st.government],
    mode,
    persona: PERSONA_PT[mode],
    embodied: mode === 'hard' && st.headOfGovernment ? s.characters[st.headOfGovernment]?.name : s.characters[st.ruler]?.name,
    bills: isPlayer ? billsView(ctx, id) : undefined,
    governors: gov.kind === 'cabinet' ? { kind: 'cabinet' as const, names: gov.parties.map((x) => x.short) } : { kind: 'court' as const, names: gov.groups.map((x) => x.name) },
    groups,
    parliament: st.parliament ? parliamentView(ctx, id, isPlayer) : undefined,
    demand: isPlayer && P.demand ? { by: whoName(P.demand.by), law: lawName(P.demand.law), to: lawLevelName(P.demand.law, lawLevel(ctx, id, P.demand.law) + P.demand.dir), until: date(P.demand.until), monthsLeft: Math.max(0, P.demand.until - s.meta.turn) } : undefined,
    vetoes,
    pledges: isPlayer ? P.pledges.map((x) => ({ by: whoName(x.by), what: x.law === 'war' ? 'aceitar uma guerra de agressão' : `${lawName(x.law)} → ${lawLevelName(x.law, lawLevel(ctx, id, x.law) + x.dir)}`, until: date(x.until) })) : [],
    promises: isPlayer ? P.promises.map((x) => ({ to: whoName(x.to), what: `${lawName(x.law)} → ${lawLevelName(x.law, lawLevel(ctx, id, x.law) + x.dir)}`, until: date(x.until), monthsLeft: Math.max(0, x.until - s.meta.turn) })) : [],
    preferred: P.preferred ? whoName(P.preferred) : undefined,
    laws,
    warBlocked: isPlayer ? (warBlocked(ctx, id) ?? undefined) : undefined,
    voteShares: isPlayer ? Object.fromEntries(Object.entries(shares).map(([k, v]) => [k, Math.round(v * 100)])) : undefined,
    // spec 0.5.0 pol-2: regime decisions with their checks and costs
    regime: isPlayer ? regimeOptions(ctx, id) : undefined,
    // spec 0.17.0: the living politics (parties, grudge, subgroups, program, agenda)
    live: politicsLive(ctx, id, isPlayer),
  };
}

/** What each budget priority would gain and lose (docs/11 "Economia"): the army's upkeep, what grows faster, and
 *  the groups' lasting humor (computed by the engine on a copy of the state). */
export function budgetPreview(s: GameState) {
  const id = s.meta.playerState;
  const st = s.states[id];
  if (!st) return null;
  const d = new Desk(s, id);
  const ctx = d.ctx;
  const simple = s.settings.economyDetail === 'simple';
  const keys: (keyof BudgetPriorities)[] = ['army', 'navy', 'education', 'infrastructure', 'industry'];
  const effect: Record<keyof BudgetPriorities, [string, string]> = {
    army: ['o exército cresce e melhora mais (meta de qualidade +6); tecnologias militares ~4 anos antes', 'o exército encolhe e para de melhorar'],
    navy: ['a frota cresce e melhora mais; tecnologias navais ~4 anos antes', 'a frota encolhe; a manutenção cai com ela'],
    education: ['alfabetização mais rápida; pesquisa +10%', 'alfabetização e pesquisa mais lentas'],
    infrastructure: [simple ? 'ferrovias e portos primeiro nas obras automáticas' : 'ferrovias e portos primeiro nas obras automáticas (modo simples)', 'menos obras de infraestrutura'],
    industry: [simple ? 'fomento industrial primeiro nas obras automáticas' : 'fomento industrial primeiro nas obras automáticas (modo simples)', 'menos fomento industrial'],
  };
  // full mode (spec 0.5.0 eco-12): the priority is an allotment that makes works of the type faster and cheaper
  const eb = ctx.bal.economy;
  const fullMode = (k: keyof BudgetPriorities, lvl: number, cur: number): { gains: string[]; losses: string[] } | null => {
    if (simple || (k !== 'infrastructure' && k !== 'industry')) return null;
    const works = k === 'infrastructure' ? 'ferrovias e portos' : 'fomento industrial';
    const at = (l: number) => (l === 2 ? eb.prioAllot : l === 0 ? -eb.prioAllot / 2 : 0);
    const dm = at(lvl) - at(cur);
    const gains: string[] = [];
    const losses: string[] = [];
    if (lvl === 2) gains.push(`${works} ${Math.round((1 - eb.prioFastFactor) * 100)}% mais rápidos e ${Math.round((1 - eb.prioCheapFactor) * 100)}% mais baratos`);
    if (lvl === 0) losses.push(`${works}: obras ${Math.round((eb.prioSlowFactor - 1) * 100)}% mais lentas`);
    if (cur === 2 && lvl < 2) losses.push(`${works} perdem a verba (mais lentos e caros)`);
    if (dm) (dm > 0 ? losses : gains).push(`${dm > 0 ? '+' : '−'}${String(Math.abs(dm)).replace('.', ',')}/mês de verba`);
    return { gains, losses };
  };
  const groupsNow = new Map((st.politics?.groups ?? []).map((g) => [g.id, approvalTarget(ctx, id, g).value]));
  const out: Record<string, Record<number, { gains: string[]; losses: string[] }>> = {};
  for (const k of keys) {
    out[k] = {};
    for (const lvl of [0, 1, 2] as const) {
      const cur = st.budgetPriorities[k];
      if (lvl === cur) continue;
      const up = lvl > cur;
      const gains: string[] = [];
      const losses: string[] = [];
      const fm = fullMode(k, lvl, cur);
      if (fm) {
        gains.push(...fm.gains);
        losses.push(...fm.losses);
      } else (up ? gains : losses).push(effect[k][up ? 0 : 1]);
      if (k === 'army') {
        // upkeep scales with the priority: × (0.7 + 0.15 × level)
        const army = st.expenseBreakdown?.exercito ?? 0;
        const delta = Math.round(((army * 0.15 * (lvl - cur)) / (0.7 + 0.15 * cur)) * 10) / 10;
        if (delta) (delta > 0 ? losses : gains).push(`${delta > 0 ? '+' : '−'}${String(Math.abs(delta)).replace('.', ',')}/mês de soldo`);
      }
      if (st.politics) {
        const sh = d.shadow();
        sh.states[id].budgetPriorities = { ...st.budgetPriorities, [k]: lvl };
        const c1 = new Ctx(sh);
        const byDelta = new Map<number, string[]>();
        for (const g of sh.states[id].politics!.groups) {
          const dd = Math.round(approvalTarget(c1, id, g).value - (groupsNow.get(g.id) ?? 0));
          if (dd) byDelta.set(dd, [...(byDelta.get(dd) ?? []), groupShort(g.name)]);
        }
        for (const [dd, names] of [...byDelta.entries()].sort((a, b) => b[0] - a[0])) (dd > 0 ? gains : losses).push(`${names.join(', ')}: humor ${dd > 0 ? '+' : '−'}${Math.abs(dd)}`);
      }
      out[k][lvl] = { gains, losses };
    }
  }
  return out;
}

// ------------------------------------------------------------------ military (the tab: you against who matters)
const MIL_GOAL_PT: Record<string, { label: string; unit: string; icon: string }> = {
  'army.size': { label: 'Exército', unit: ' mil', icon: 'army' },
  'army.quality': { label: 'Qualidade do exército', unit: '', icon: 'quality' },
  'navy.ships': { label: 'Navios', unit: '', icon: 'navy' },
  'navy.quality': { label: 'Qualidade naval', unit: '', icon: 'naval_quality' },
};
const n0 = (x: number) => String(Math.round(x));
const dec1 = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');

/** The Military tab: own forces, a comparison with neighbors, rivals and enemies on one scale, the military steps of
 *  the player's ambitions, and what mobilizing and the army's budget priority gain and cost. Reads only. */
export function militaryView(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st) return null;
  const player = s.meta.playerState;
  const isPlayer = id === player;
  const short = (x: StateId) => s.states[x]?.shortName ?? s.states[x]?.name ?? x;
  // who matters: enemies first, then the ambition's rivals, then neighbors (strongest first)
  const why = new Map<StateId, string>();
  for (const w of Object.values(s.wars)) {
    const side = w.attackers.includes(id) ? w.defenders : w.defenders.includes(id) ? w.attackers : [];
    for (const x of side) if (ctx.exists(x) && !why.has(x)) why.set(x, 'em guerra');
  }
  if (isPlayer)
    for (const a of s.ambitions.player)
      if (a.status === 'active') for (const x of a.antagonists) if (x.state && ctx.exists(x.state) && x.state !== id && !why.has(x.state)) why.set(x.state, 'rival da ambição');
  // real neighbors first: those whose capital lies in the same part of the world, then colonial borders
  const home = areaOfState(ctx, id);
  const neigh = ctx.neighbors(id).filter((x) => ctx.exists(x) && !why.has(x) && !s.states[x].flags.native);
  const near = (x: StateId) => (areaOfState(ctx, x) === home ? 0 : 1);
  neigh.sort((a, b) => near(a) - near(b) || militaryStrength(ctx, b) - militaryStrength(ctx, a) || (a < b ? -1 : 1));
  for (const x of neigh.slice(0, Math.max(0, 7 - why.size))) why.set(x, near(x) ? 'fronteira colonial' : 'vizinho');
  // land: men × quality (as the rank counts them); sea: the fleet as the naval contest counts it
  const land = (x: StateId) => s.states[x].army.size * (s.states[x].army.quality / 50);
  const sea = (x: StateId) => navalStrength(ctx, x);
  const mine = land(id);
  const rows = [id, ...why.keys()].slice(0, 9).map((x) => {
    const att = x === id ? undefined : attitude(ctx, x, id).attitude;
    const w = x === id ? 'você' : why.get(x)!;
    return { id: x, name: short(x), why: w, attitude: att as string | undefined, land: Math.round(land(x)), sea: Math.round(sea(x)), army: Math.round(s.states[x].army.size), ships: s.states[x].navy.ships, threat: w === 'em guerra' || att === 'hostil' || att === 'dominador', me: x === id };
  });
  // one scale per column; a giant runs off the end rather than flattening everyone else
  const scaleOf = (k: 'land' | 'sea') => Math.max(1, Math.min(Math.max(...rows.map((r) => r[k])), Math.max(rows[0][k], 1) * 2.5));
  const sl = scaleOf('land');
  const ss = scaleOf('sea');
  const compare = rows.map((r) => ({ ...r, landPct: Math.min(100, Math.round((r.land / sl) * 100)), seaPct: Math.min(100, Math.round((r.sea / ss) * 100)), landOver: r.land > sl, seaOver: r.sea > ss }));
  const stronger = rows.filter((r) => r.threat && r.land > mine).map((r) => r.name);

  // the military steps of the player's active ambitions: comparisons on the own army or navy, with where it stands
  const goals: { ambition: string; milestone: string; label: string; icon: string; have: number; need: number; unit: string; pct: number; ok: boolean }[] = [];
  if (isPlayer) {
    const b = { $THIS: id, $PLAYER: player };
    const walk = (c: unknown, amb: string, ms: string) => {
      if (!Array.isArray(c) || typeof c[0] !== 'string') return;
      const [op, ...a] = c as [string, ...unknown[]];
      if (op === 'and' || op === 'or') return a.forEach((x) => walk(x, amb, ms));
      if ((op === 'gte' || op === 'gt') && Array.isArray(a[0]) && a[0][0] === 'get') {
        const parts = String(a[0][1]).split('.');
        const f = parts.slice(2).join('.');
        const def = MIL_GOAL_PT[f];
        if (parts[0] !== 'state' || !def || bind(parts[1], b) !== id) return;
        const have = Number(resolveValue(a[0], ctx, b));
        const need = Number(resolveValue(a[1], ctx, b));
        if (!Number.isFinite(have) || !Number.isFinite(need) || need <= 0) return;
        goals.push({ ambition: amb, milestone: ms, label: def.label, icon: def.icon, have: Math.round(have), need: Math.round(need), unit: def.unit, pct: Math.min(100, Math.round((have / need) * 100)), ok: have >= need });
      }
    };
    for (const a of s.ambitions.player) if (a.status === 'active') for (const m of a.milestones) if (!m.achievedOn) walk(m.condition, a.title, m.title);
  }

  // levers (player): mobilization and the army's priority, each with gain and cost before the click
  let levers: { maneuvers: { scope: 'general' | 'capital'; cost: number; quality: number; blocked?: string }[]; mobilize: { on: boolean; gains: string[]; losses: string[] }; quality: { now: number; target: number; targetHigh: number; years?: number } } | undefined;
  if (isPlayer) {
    const bonus = ctx.bal.war.mobilizeBonus;
    const upkeep = st.expenseBreakdown?.exercito ?? 0;
    const factor = (1 + bonus) * 1.6; // more men, each paid ×1.6
    const gains: string[] = [];
    const losses: string[] = [];
    if (!st.army.mobilized) {
      gains.push(`+${Math.round(bonus * 100)}% de tropas: ${n0(st.army.size * (1 + bonus))} mil, força em terra ${n0(mine)} → ${n0(mine * (1 + bonus))}`);
      if (stronger.length) gains.push(`diminui a vantagem de ${stronger.slice(0, 2).join(' e ')}`);
      losses.push(`soldo ×${dec1(factor)}: +${dec1(upkeep * (factor - 1))}/mês`);
      losses.push('exaustão de guerra +0,3/mês enquanto mobilizado');
      losses.push('desmobiliza sozinho na paz');
    } else {
      gains.push(`economiza ${dec1(upkeep * (1 - 1 / factor))}/mês de soldo`);
      losses.push(`as tropas voltam a ${n0(st.army.size / (1 + bonus))} mil`);
      if (ctx.atWar(id)) losses.push('em plena guerra: a frente perde força');
    }
    const arsenal = peaceWorksOf(ctx, id).arsenal ? ctx.bal.peaceWorks.arsenalQuality : 0;
    const qt = (p: number) => Math.max(20, Math.min(95, 25 + 18 * st.tech.military + 6 * p + arsenal));
    const target = qt(st.budgetPriorities.army);
    const targetHigh = qt(2);
    const need = goals.find((g) => g.label === 'Qualidade do exército' && !g.ok)?.need;
    // quality closes 1% of the gap a month: months to reach a level = ln(gap0/gap1)/-ln(0.99)
    let years: number | undefined;
    if (need && targetHigh > need && st.army.quality < need) years = Math.ceil(Math.log((targetHigh - st.army.quality) / (targetHigh - need)) / -Math.log(0.99) / 12);
    const b = ctx.bal.peaceWorks;
    // spec 0.8.0 paz-2: the yearly manoeuvres, general or in the capital
    const maneuvers = (['general', 'capital'] as const).map((scope) => ({
      scope,
      cost: scope === 'general' ? b.maneuversCost : b.maneuversCapitalCost,
      quality: scope === 'general' ? b.maneuversQuality : b.maneuversCapitalQuality,
      blocked: maneuversBlocked(ctx, id, scope) ?? undefined,
    }));
    levers = { maneuvers, mobilize: { on: st.army.mobilized, gains, losses }, quality: { now: Math.round(st.army.quality), target: Math.round(target), targetHigh: Math.round(targetHigh), years } };
  }
  return { atWar: ctx.atWar(id), compare, goals, levers, priority: st.budgetPriorities.army, navyPriority: st.budgetPriorities.navy };
}

export interface AttentionItem {
  key: string;
  tone: 'bad' | 'warn' | 'gilt';
  icon: string;
  title: string;
  value?: string;
  text: string;
  tab: 'overview' | 'government' | 'economy' | 'military' | 'diplomacy' | 'movements' | 'research' | 'characters';
}
/** What asks for the player now, gathered from every tab (docs/11 "Visão geral"), most urgent first. */
export function attentionView(ctx: Ctx, id: StateId): { items: AttentionItem[]; byTab: Record<string, number> } {
  const s = ctx.s;
  const st = s.states[id];
  const items: AttentionItem[] = [];
  const net = st.income - st.expenses;
  if (net < 0) {
    const months = net < 0 && st.treasury > 0 ? Math.floor(st.treasury / -net) : 0;
    items.push({ key: 'treasury', tone: months < 24 ? 'bad' : 'warn', icon: 'treasury', title: st.treasury > 0 ? 'O tesouro está encolhendo' : 'Tesouro no vermelho', value: `−${String(Math.round(-net * 10) / 10).replace('.', ',')}/mês`, text: st.treasury > 0 ? `Com ${Math.round(st.treasury)} em caixa, zera em ~${months} meses. Veja onde cortar ou de onde tirar.` : 'Cada mês aumenta a dívida e os juros.', tab: 'economy' });
  }
  if (st.stability < 0) {
    const worst = Object.entries(st.stabilityBreakdown ?? {}).filter(([, v]) => v < 0).sort((a, b) => a[1] - b[1])[0];
    items.push({ key: 'stability', tone: st.stability < -25 ? 'bad' : 'warn', icon: 'stability', title: 'Estabilidade negativa', value: `${Math.round(st.stability)}`, text: `Revoltas ficam mais prováveis${worst ? `; o que mais pesa: ${worst[0]} (${Math.round(worst[1])})` : ''}.`, tab: 'government' });
  }
  const P = st.politics;
  if (st.parliament?.pending) items.push({ key: 'cabinet', tone: 'bad', icon: 'government', title: 'Escolha quem forma o governo', text: 'Nenhum partido tem maioria.', tab: 'government' });
  // spec 0.17.0 ran-2/gov-3: the groups' threats with their fuse, the actions under way, the partner that threatens to leave
  for (const g of P?.groups ?? []) {
    const l = g.ladder;
    if (!l || g.banned) continue;
    const step = ladderSteps(g.type)[l.step - 1];
    if (!step) continue;
    if (l.phase === 'threat') items.push({ key: `threat:${g.id}`, tone: l.step >= 2 ? 'bad' : 'warn', icon: 'government', title: `${g.name}: ${step.name}`, value: `${Math.max(0, l.until - s.meta.turn)} m`, text: `${step.threat}. Conceder, comprar ou reprimir na aba Grupos.`, tab: 'government' });
    else items.push({ key: `action:${g.id}`, tone: 'bad', icon: 'government', title: `${g.name}: ${step.name} em curso`, text: `Dura enquanto o rancor (${Math.round(g.grudge ?? 0)}) estiver acima do degrau.`, tab: 'government' });
  }
  if (P?.leaveThreat) {
    const p = partyById(ctx, P.leaveThreat.party);
    if (p) items.push({ key: 'leave', tone: 'bad', icon: 'government', title: `${p.short} ameaçam deixar o gabinete`, value: `${Math.max(0, P.leaveThreat.until - s.meta.turn)} m`, text: 'Atender às exigências, oferecer um ministério ou deixar sair.', tab: 'government' });
  }
  for (const g of P?.groups ?? []) {
    const heg = g.factions?.find((f) => f.share > 0.5);
    const rising = g.factions?.find((f) => f !== heg && f.share > 0.45);
    if (heg && rising) items.push({ key: `heg:${g.id}`, tone: 'warn', icon: 'government', title: `A hegemonia entre ${g.name.toLowerCase()} vai mudar`, text: `${rising.name} já têm ${Math.round(rising.share * 100)}%.`, tab: 'government' });
  }
  if (P?.demand) {
    const who = partyById(ctx, P.demand.by)?.short ?? groupById(ctx, P.demand.by)?.name ?? '';
    items.push({ key: 'demand', tone: 'gilt', icon: 'government', title: `${who} exigem ${lawName(P.demand.law).toLowerCase()} → ${lawLevelName(P.demand.law, lawLevel(ctx, id, P.demand.law) + P.demand.dir)}`, value: `${Math.max(0, P.demand.until - s.meta.turn)} m`, text: 'Atender rende confiança; ignorar custa no prazo.', tab: 'government' });
  }
  for (const pr of P?.promises ?? []) if (pr.until - s.meta.turn <= 6) items.push({ key: `promise:${pr.law}`, tone: 'warn', icon: 'government', title: `Promessa vencendo: ${lawName(pr.law).toLowerCase()}`, value: `${Math.max(0, pr.until - s.meta.turn)} m`, text: `Prometida a ${partyById(ctx, pr.to)?.short ?? groupById(ctx, pr.to)?.name ?? pr.to}; quebrar custa confiança.`, tab: 'government' });
  // spec 0.11.0 ui-pau-2: a voted bill waits for the ruler this month
  for (const b of P?.bills ?? []) if (b.result) items.push({ key: `bill:${b.id}`, tone: 'gilt', icon: 'government', title: `${b.result.passed ? 'Aprovada' : 'Rejeitada'}: ${b.title}`, value: `${b.result.yes}–${b.result.no}`, text: b.result.passed ? 'Sancione ou vete até o fim do mês; sem decisão, ela vira lei.' : 'Aceite ou imponha por decreto até o fim do mês; sem decisão, ela cai.', tab: 'government' });
  const angry = (P?.groups ?? []).filter((g) => !g.banned && g.approval <= -25 && g.clout >= 5);
  if (angry.length) items.push({ key: 'angry', tone: 'warn', icon: 'movements', title: angry.length > 1 ? `${angry.length} grupos furiosos` : `${angry[0].name} estão furiosos`, text: angry.map((g) => g.name).slice(0, 3).join(', '), tab: 'government' });
  const wars = Object.values(s.wars).filter((w) => w.attackers.includes(id) || w.defenders.includes(id));
  if (wars.length) items.push({ key: 'war', tone: 'bad', icon: 'war', title: wars.length > 1 ? `${wars.length} guerras em curso` : wars[0].name, text: st.warExhaustion >= 40 ? `Exaustão de guerra ${Math.round(st.warExhaustion)}: o país cansa.` : 'Frentes, placar e paz na aba Militar.', tab: 'military' });
  if (st.infamy >= 40) items.push({ key: 'infamy', tone: st.infamy >= 75 ? 'bad' : 'warn', icon: 'infamy', title: 'Infâmia alta', value: `${Math.round(st.infamy)}`, text: 'Acima de 75, as potências convocam um congresso contra você.', tab: 'diplomacy' });
  const strong = st.movements.map((m) => s.movements[m]).filter((m) => m && !m.dead && m.strength >= 40);
  if (strong.length) {
    // the number and where it is heading ("Carlistas 47 ▲, tende a 52")
    const arrow = (m: (typeof strong)[number]) => {
      const t = movementTargetParts(ctx, id, m).target;
      return t > m.strength + 1 ? '▲' : t < m.strength - 1 ? '▼' : '▬';
    };
    const top = strong.slice().sort((a, b) => b.strength - a.strength)[0];
    items.push({ key: 'movements', tone: top.strength >= ctx.bal.politics.revoltStrength ? 'bad' : 'warn', icon: 'movements', title: strong.length > 1 ? `${strong.length} movimentos fortes` : `${top.name} ganha força`, value: `${Math.round(top.strength)} ${arrow(top)}`, text: strong.map((m) => `${m.name} ${Math.round(m.strength)} (tende a ${Math.round(movementTargetParts(ctx, id, m).target)})`).join(', '), tab: 'movements' });
  }
  if ((st.offers ?? []).length) items.push({ key: 'offers', tone: 'gilt', icon: 'opportunity', title: st.offers!.length > 1 ? `${st.offers!.length} propostas de investimento` : `Proposta: ${st.offers![0].name}`, text: 'Capital oferece obras; veja o retorno e o prazo.', tab: 'economy' });
  items.push(...warAttention(ctx, id));
  // spec 0.8.0 gab-9: the council's minutes ask something this month
  const min = st.cabinet?.minutes;
  if (min?.status === 'open') {
    // spec 0.10.2 gab-14: a cut can be approved but does not ask anything
    const n = min.items.filter((i) => i.mode !== 'done' && i.mode !== 'deferred' && !i.decided).length;
    if (n) items.push({ key: 'minutes', tone: 'bad', icon: 'characters', title: `Ata do conselho: ${n} pauta${n > 1 ? 's' : ''}`, value: 'este mês', text: 'O que não for decidido até o fim do mês cai.', tab: 'characters' });
  }
  const rank = { bad: 0, warn: 1, gilt: 2 };
  items.sort((a, b) => rank[a.tone] - rank[b.tone]);
  const byTab: Record<string, number> = {};
  for (const x of items) byTab[x.tab] = (byTab[x.tab] ?? 0) + 1;
  return { items, byTab };
}

/** the player's politics desk (docs/03 § 3.7.9): agenda, decisions with gains and losses, affiliation, forecasts.
 *  Fetched on its own, only while the politics tab is open (it simulates moves on copies of the state). */
export function deskView(s: GameState, id: StateId) {
  const d = new Desk(s, id);
  const st = s.states[id];
  return {
    agenda: d.agenda(),
    cards: d.cards(),
    affiliation: d.affiliation(),
    suffrage: d.suffrageForecast(),
    dissolve: st.parliament ? d.dissolve() : undefined,
    /** who gains and loses with the next step of each law, both ways */
    sides: Object.fromEntries(
      LAW_IDS.flatMap((law) =>
        ([1, -1] as const)
          .map((dir) => [law, dir, lawLevel(d.ctx, id, law) + dir] as const)
          .filter(([law, , to]) => to >= lawMin(law) && to <= lawMax(law))
          .map(([law, dir, to]) => {
            const x = d.sides(law, to);
            return [`${law}:${dir}`, { favor: x.favor.groups.map((g) => g.short), against: x.against.groups.map((g) => g.short) }];
          }),
      ),
    ),
    cooldowns: Object.fromEntries(LAW_IDS.map((l) => [l, d.cooldown(l)]).filter(([, n]) => (n as number) > 0)),
    agendaSet: Object.fromEntries((st.politics?.agenda ?? []).map((x) => [x.law, x.target])),
    // spec 0.5.0 pol-3 / pol-13: where legitimacy heads with each cabinet; official candidates with gains and losses
    cabinetLegitimacy: st.parliament ? Object.fromEntries(coalitionOptions(d.ctx, id).map((o) => [o.parties.join('+'), d.cabinetLegitimacy(o.parties)])) : {},
    back: d.backOptions(),
  };
}

/** a law's detail: every way to move it one step, each with its gains and losses */
export function politicsLawView(s: GameState, law: LawId, dir: 1 | -1) {
  const id = s.meta.playerState;
  if (!s.states[id]?.politics || !LAW_IDS.includes(law)) return null;
  const d = new Desk(s, id);
  const step = d.lawOptions(law, dir);
  if (!step) return null;
  const to = lawLevel(d.ctx, id, law) + dir;
  return { law, name: lawName(law), dir, ...step, sides: d.sides(law, to), cooldown: d.cooldown(law) };
}
export function politicsGroupView(s: GameState, gid: string) {
  const id = s.meta.playerState;
  return s.states[id]?.politics ? new Desk(s, id).groupSheet(gid) : null;
}
export function politicsPartyView(s: GameState, pid: string) {
  const id = s.meta.playerState;
  return s.states[id]?.politics ? new Desk(s, id).partySheet(pid) : null;
}

const BRANCH_PT: Record<TechBranch, string> = { production: 'Produção', military: 'Militar e naval', society: 'Sociedade e Estado' };
const AREA_PT: Record<string, string> = { industry: 'indústria', military: 'exército', naval: 'marinha', admin: 'administração' };
const DECISION_LABEL: Record<StateDecision, string> = {
  open_country: 'Abrir o país',
  isolate: 'Fechar o país',
  modernize_missions: 'Missões de estudo ao exterior',
  modernize_advisors: 'Conselheiros estrangeiros',
  modernize_arms: 'Comprar navios e fuzis no exterior',
  modernize_arsenal: 'Fundar arsenais e estaleiros',
};

/** Research screen (docs/11 § 8.1, P6: cards, one line per tech) and isolation/modernization decisions (§ 8.3) */
/** the era columns of the research tree */
const TECH_COLS = [
  { label: 'Antigo Regime', until: 1790 },
  { label: '1790–1839', until: 1840 },
  { label: '1840–1849', until: 1850 },
  { label: '1850–1864', until: 1865 },
  { label: '1865–1879', until: 1880 },
  { label: '1880–1894', until: 1895 },
  { label: 'desde 1895', until: 9999 },
];

/** what a technology does, in a few words for the player */
function unlockText(u: TechDef['unlocks']): string[] {
  const pct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;
  const out: string[] = [];
  const DOC: Record<string, string> = { rifled: 'raiada', breech: 'de retrocarga', modern: 'moderna' };
  if (u.doctrine) out.push(`doutrina ${DOC[u.doctrine] ?? u.doctrine}`);
  if (u.steam) out.push('frota a vapor');
  if (u.rivers) out.push('navegação fluvial');
  if (u.reachKm) out.push(`alcance naval ${u.reachKm.toLocaleString('pt-BR')} km`);
  if (u.transport) out.push(`transporte ×${u.transport}`);
  if (u.seaPower) out.push(`poder naval ${pct(u.seaPower)}`);
  if (u.coastDefense) out.push(`defesa costeira ${pct(u.coastDefense)}`);
  if (u.firepower) out.push(`poder de fogo ${pct(u.firepower)}`);
  if (u.defense) out.push(`defesa ${pct(u.defense)}`);
  if (u.morale) out.push(`moral ${pct(u.morale)}`);
  if (u.supply) out.push(`suprimento ${pct(u.supply)}`);
  if (u.attrition) out.push(`atrito ${pct(u.attrition)}`);
  if (u.armyCap) out.push(`exército máximo ${pct(u.armyCap)}`);
  if (u.quality) out.push(`qualidade do exército +${u.quality}`);
  if (u.tropical) out.push(`atrito tropical ×${u.tropical}`);
  if (u.colonize) out.push(u.colonize === 'interior' ? 'coloniza o interior tropical' : 'coloniza a África equatorial');
  if (u.railCost) out.push(`ferrovias ×${u.railCost}`);
  if (u.investCost) out.push(`obras ×${u.investCost}`);
  if (u.investment) out.push('permite universidades');
  if (u.tax) out.push(`impostos ${pct(u.tax)}`);
  if (u.colonyIncome) out.push(`renda colonial ${pct(u.colonyIncome)}`);
  if (u.literacy) out.push(`alfabetização +${Math.round(u.literacy * 100)} pontos`);
  if (u.stability) out.push(`estabilidade ${u.stability > 0 ? '+' : ''}${u.stability}`);
  if (u.unrest) out.push(`agitação ${u.unrest > 0 ? '+' : ''}${u.unrest}`);
  if (u.radicalism) out.push(`radicalismo ${u.radicalism > 0 ? '+' : ''}${u.radicalism}`);
  if (u.population) out.push(`população ${pct(u.population)}`);
  if (u.research) out.push(`pesquisa ${pct(u.research)}`);
  if (u.influenceReach) out.push('influência mais longe');
  return out;
}

export function researchView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const st = s.states[me];
  if (!st?.research) return null;
  const ix = techIndex(ctx);
  const r = st.research;
  const points = researchPoints(ctx, me);
  // dependents: the techs a tech is a prerequisite of
  const opensOf = (tid: string) => [...ix.byId.values()].filter((t) => t.requires.includes(tid)).map((t) => t.name);
  // what the player's active ambitions name (milestone conditions that mention a tech)
  const ambText = s.ambitions.player.filter((a) => a.status === 'active').flatMap((a) => a.milestones.filter((m) => !m.achievedOn).map((m) => ({ title: m.title, json: JSON.stringify(m.condition) })));
  /** the recommended next tech in a branch, why, and what it delays (the automatic pick it would displace) */
  const nextPick = (b: TechBranch, curId?: string) => {
    const opts = availableTechs(ctx, me, b).filter((t) => t.id !== curId);
    if (!opts.length) return undefined;
    const auto = autoPick(ctx, me, b, curId);
    const scored = opts.map((t) => {
      const amb = ambText.find((m) => m.json.includes(`"${t.id}"`));
      const deps = opensOf(t.id).length;
      const big = t.unlocks?.doctrine || t.unlocks?.steam;
      const score = (amb ? 10 : 0) + deps + (big ? 2 : 0) - Math.max(0, t.year - s.meta.date.year) / 8 + (t.id === auto?.id ? 0.5 : 0);
      const why = amb ? `pedida pelo marco "${amb.title}"` : big ? (t.unlocks?.steam ? 'traz o vapor à frota' : 'traz uma doutrina nova') : deps >= 2 ? `abre ${deps} tecnologias` : t.id === auto?.id ? 'a mais antiga disponível' : 'disponível';
      return { t, score, why };
    });
    scored.sort((x, y) => y.score - x.score || (x.t.id < y.t.id ? -1 : 1));
    const best = scored[0];
    const cost = Math.round(techCost(ctx, me, best.t));
    const months = Math.max(1, Math.ceil(cost / Math.max(0.1, points / 3)));
    const queued = r.queue?.[b] === best.t.id;
    return {
      id: best.t.id,
      name: best.t.name,
      cost,
      months,
      why: best.why,
      gains: [...unlockText(best.t.unlocks ?? {}), ...(opensOf(best.t.id).length ? [`abre ${opensOf(best.t.id).slice(0, 2).join(', ').toLowerCase()}`] : [])],
      delays: auto && auto.id !== best.t.id ? `adia ${auto.name} em ~${months} ${months > 1 ? 'meses' : 'mês'}` : undefined,
      automatic: auto?.id === best.t.id,
      queued,
    };
  };
  const branches = TECH_BRANCHES.map((b) => {
    const cur = r.current[b];
    const curDef = cur ? ix.byId.get(cur.id) : undefined;
    const all = ix.byBranch.get(b) ?? [];
    const card = (t: TechDef) => {
      const cost = Math.round(techCost(ctx, me, t));
      return { id: t.id, name: t.name, year: t.year, area: AREA_PT[t.area], text: t.text, cost, era: techEra(t.year), effects: unlockText(t.unlocks ?? {}), early: t.year > s.meta.date.year, months: Math.max(1, Math.ceil(cost / Math.max(0.1, points / 3))) };
    };
    return {
      id: b,
      name: BRANCH_PT[b],
      current: cur && curDef ? { ...card(curDef), progress: Math.round(cur.progress), cost: Math.round(cur.cost), months: Math.max(0, Math.ceil((cur.cost - cur.progress) / Math.max(0.1, points / 3))) } : undefined,
      queued: r.queue?.[b],
      auto: !r.queue?.[b],
      options: availableTechs(ctx, me, b).filter((t) => t.id !== cur?.id).map(card),
      known: all.filter((t) => hasTech(ctx, me, t.id)).length,
      total: all.length,
      /** the whole branch for the era tree: status, era column, prerequisites */
      tree: all.map((t) => {
        const known = hasTech(ctx, me, t.id);
        const status = known ? 'known' : cur?.id === t.id ? 'current' : r.queue?.[b] === t.id ? 'queued' : t.requires.every((q) => hasTech(ctx, me, q)) ? 'available' : 'locked';
        return {
          ...card(t),
          status,
          col: TECH_COLS.findIndex((c) => t.year < c.until),
          requires: t.requires.map((q) => ({ name: ix.byId.get(q)?.name ?? q, known: hasTech(ctx, me, q) })),
          progress: cur?.id === t.id ? Math.round(cur.progress) : undefined,
        };
      }),
      recent: all.filter((t) => hasTech(ctx, me, t.id) && t.year >= 1840).slice(-3).map((t) => t.name),
      /** what the current tech opens next */
      opens: cur ? opensOf(cur.id) : [],
      next: nextPick(b, cur?.id),
    };
  });
  return {
    cols: TECH_COLS.map((c) => c.label),
    points,
    levels: Object.fromEntries(Object.entries(st.tech).map(([k, v]) => [AREA_PT[k] ?? k, Math.round(v * 100) / 100])),
    doctrine: st.army.doctrine,
    steam: st.navy.steam,
    reachKm: reachKm(ctx, me),
    transport: Math.round(transportCapacity(ctx, me)),
    branches,
    isolated: st.flags.isolated !== undefined,
    pressure: Math.round(Number(st.flags.modernization_pressure ?? 0)),
    /** spec 0.5.0 con-8: below this, modernizing costs double and the clergy rises */
    pressureFloor: ctx.bal.concertPaths.modernizeFloor,
    decisions: (Object.keys(DECISION_LABEL) as StateDecision[]).map((d) => ({ id: d, label: DECISION_LABEL[d], blocked: decisionBlocked(ctx, me, d), ...decisionPreview(ctx, me, d) })),
  };
}

/** Facts about the map for LLM tools (docs/05: the audience consults instead of guessing) */
export function worldFacts(s: GameState): WorldFacts {
  const ctx = new Ctx(s);
  const live = ctx.liveStates();
  // spec 0.9.0 pop-9: where the player's emigrants went (the host may say "many of yours live here")
  const fromPlayer: Record<string, number> = {};
  for (const r of (s.states[s.meta.playerState]?.demography ?? []).slice(-20)) for (const [x, v] of r.dest) fromPlayer[x] = (fromPlayer[x] ?? 0) + v;
  const states: WorldFactsState[] = live.map((id) => {
    const st = s.states[id];
    return {
      id,
      name: st.name,
      tier: st.tier,
      government: GOVERNMENT_PT[st.government] ?? st.government,
      ruler: s.characters[st.ruler]?.name,
      capital: s.provinces[st.capital]?.owner === id ? s.provinces[st.capital]?.name : undefined,
      provinces: ctx.provincesOf(id).length,
      overlord: st.overlord,
      autonomy: st.overlord ? AUTONOMY_PT[autonomyOf(ctx, id)] : undefined,
      sphereOf: st.sphereOf,
      allies: ctx.allies(id),
      atWarWith: ctx.warsOf(id).flatMap((w) => (w.attackers.includes(id) ? w.defenders : w.attackers)).filter((x, i, a) => a.indexOf(x) === i),
      formedNation: st.formedNation,
      population: Math.round(ctx.population(id)),
      fromPlayer: fromPlayer[id] ? Math.round(fromPlayer[id]) : undefined,
      aka: COMMON_NAMES[id]?.length ? COMMON_NAMES[id] : undefined,
    };
  });
  const provinces = sortedIds(s.provinces).map((pid) => {
    const p = s.provinces[pid];
    return [pid, p.name, p.modernName, p.owner, p.controller !== p.owner ? p.controller : '', p.culture, Math.round(p.population), Math.round(p.poverty ?? 0)] as WorldFacts['provinces'][number];
  });
  const gone: Record<string, string> = {};
  for (const id of sortedIds(s.states)) if (!live.includes(id)) gone[id] = s.states[id].name;
  return { date: formatDatePt(s.meta.date), states, provinces, gone };
}

/** spec 0.7.0 chn-1: the state's capacity with its parts, and what it changes */
function capacityView(ctx: Ctx, id: StateId) {
  const c = stateCapacityParts(ctx, id);
  const b = ctx.bal.capacity;
  const pct = (x: number) => Math.round(x * 100);
  const st = ctx.s.states[id];
  return {
    value: pct(c.value),
    parts: [
      { text: 'base', value: pct(c.floor) },
      { text: `alfabetização (cheia a ${pct(b.literacyFull)}%)`, value: pct(c.literacy) },
      { text: 'tecnologia administrativa', value: pct(c.admin) },
      ...(c.modern ? [{ text: 'decisões de modernização', value: pct(c.modern) }] : []),
    ],
    size: c.size < 1 ? { factor: pct(c.size), reach: pct(c.reach), text: `tamanho: ${Math.round(ctx.population(id) / 1000)} milhões de habitantes${c.reach > 0 ? `, ferrovias em ${pct(c.reach)}% das províncias` : ''}` } : null,
    effects: [
      `impostos e alfândegas: ${pct(collectReach(ctx, id))}% do que a economia renderia`,
      `teto de recrutamento: ${pct(b.manpowerBase + (1 - b.manpowerBase) * c.value)}%`,
      `qualidade do exército: ${pct(b.qualityBase + (1 - b.qualityBase) * c.value)}% do alvo${st?.flags.banner_decline !== undefined ? `, −${b.bannerDecline} pelo declínio dos estandartes` : ''}`,
    ],
    banners: st?.flags.banner_decline !== undefined,
  };
}

/** spec 0.7.0 ui-1: a state's ties grouped by kind — who it is at war with, its allies, guarantees, unions, subjects —
 * each group a row of flags (the screen shows the flags, the names on touch) */
function tiesView(ctx: Ctx, id: StateId) {
  const s = ctx.s;
  const groups: { key: string; label: string; icon: string; tone?: 'bad' | 'good'; ids: StateId[] }[] = [];
  const add = (key: string, label: string, icon: string, ids: StateId[], tone?: 'bad' | 'good') => {
    const live = [...new Set(ids)].filter((x) => x !== id && ctx.exists(x)).sort((a, b) => (ctx.stateName(a) < ctx.stateName(b) ? -1 : 1));
    if (!live.length) return;
    const g = groups.find((x) => x.key === key);
    if (g) g.ids = [...new Set([...g.ids, ...live])];
    else groups.push({ key, label, icon, ids: live, ...(tone ? { tone } : {}) });
  };
  for (const w of ctx.warsOf(id)) add('war', 'Em guerra com', 'war', w.attackers.includes(id) ? w.defenders : w.attackers, 'bad');
  const ts = s.diplomacy.treaties.filter((t) => t.members.includes(id));
  const others = (t: (typeof ts)[number]) => t.members.filter((m) => m !== id);
  for (const t of ts) {
    switch (t.type) {
      case 'alliance':
        add('alliance', 'Aliados', 'alliance', others(t), 'good');
        break;
      case 'defensive_pact':
        add('defensive_pact', 'Pactos defensivos', 'defensive_pact', others(t), 'good');
        break;
      case 'guarantee':
        if (t.members[0] === id) add('guarantees', 'Garante', 'guarantee', [t.members[1]]);
        else add('guaranteed', 'Garantido por', 'guarantee', [t.members[0]], 'good');
        break;
      case 'neutrality_guarantee':
        add('neutrality', 'Garantia de neutralidade', 'neutrality_guarantee', others(t));
        break;
      case 'non_aggression':
        add('non_aggression', 'Não agressão', 'non_aggression', others(t));
        break;
      case 'truce':
        add('truce', 'Trégua', 'truce', others(t));
        break;
      case 'military_access':
        if (t.members[0] === id) add('access_given', 'Dá passagem a', 'military_access', [t.members[1]]);
        else add('access_got', 'Tem passagem por', 'military_access', [t.members[0]]);
        break;
      case 'customs_union':
        add('customs_union', t.name ?? 'União aduaneira', 'customs_union', others(t));
        break;
      case 'personal_union':
        add('personal_union', 'União pessoal', 'personal_union', others(t));
        break;
      case 'confederation':
        add('confederation', t.name ?? 'Confederação', 'confederation', others(t));
        break;
      case 'vassalage':
      case 'sphere':
        break;
    }
  }
  const st = s.states[id];
  if (st.overlord) add('overlord', 'Suserano', 'vassalage', [st.overlord]);
  add('subjects', 'Súditos', 'vassalage', st.vassals.filter((v) => s.states[v]?.overlord === id));
  if (st.sphereOf) add('protector', 'Na esfera de', 'sphere', [st.sphereOf]);
  add('sphere', 'Na sua esfera', 'sphere', ctx.liveStates().filter((x) => s.states[x].sphereOf === id));
  add('cb_out', 'Tem motivo de guerra contra', 'target', s.diplomacy.casusBelli.filter((c) => c.from === id).map((c) => c.to));
  add('cb_in', 'Têm motivo de guerra contra ele', 'target', s.diplomacy.casusBelli.filter((c) => c.to === id).map((c) => c.from), 'bad');
  return groups;
}

/** spec 0.10.0 riv-5: the Rivals screen — yours, the rivals of your rivals (potential friends), who rivals you */
export function rivalsView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  if (!s.states[me]) return null;
  const card = (id: string) => ({ id, name: ctx.stateName(id), flag: flagOf(ctx, id), relation: Math.round(ctx.relation(me, id)), power: Math.round(powerRatio(ctx, me, id) * 10) / 10 });
  return {
    enabled: !!ctx.bal.features.rivals,
    slots: rivalSlots(ctx, me),
    mine: rivalsOf(ctx, me).map((id) => {
      const since = s.states[me].rivalsSince?.[id];
      return { ...card(id), comparable: comparable(ctx, me, id), since: since !== undefined ? since : undefined, removeBlock: removeBlock(ctx, me, id), theyToo: rivalsOf(ctx, id).includes(me) };
    }),
    ofRivals: rivalsOfRivals(ctx, me).map((r) => ({ ...card(r.id), against: r.against.map((x) => ctx.stateName(x)) })),
    by: rivalledBy(ctx, me).map(card),
    removePrestige: ctx.bal.rivals.removePrestige,
  };
}

/** riv-1: the states the player may declare a rival now (the strongest first), and why a given one cannot */
export function rivalCandidates(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  return ctx
    .liveStates()
    .filter((id) => id !== me && s.states[id].tier !== 'insurgent' && !s.states[id].flags.rebel)
    .map((id) => ({ id, name: ctx.stateName(id), power: Math.round(powerRatio(ctx, me, id) * 10) / 10, block: declareBlock(ctx, me, id) }))
    .filter((c) => !c.block)
    .sort((a, b) => b.power - a.power || (a.id < b.id ? -1 : 1));
}

/** spec 0.10.0 opi-6: the player's public opinion — the gauge, its weight, what moved it this year, and the press */
export function opinionView(s: GameState) {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const st = s.states[me];
  if (!st || !ctx.bal.features.opinion) return null;
  const v = Math.round(opinionOf(ctx, me));
  return {
    value: v,
    word: OPINION_PT(v),
    weight: opinionWeight(ctx, me),
    retreat: retreatMult(ctx, me),
    parts: (st.opinionLog ?? []).filter((x) => ctx.turn - x.turn < 12).map((x) => ({ text: x.text, value: x.value })),
    campaign: st.pressCampaign ? { dir: st.pressCampaign.dir, left: st.pressCampaign.until - ctx.turn } : null,
    censorship: !!st.censorship,
    censorBlock: censorBlock(ctx, me),
  };
}
