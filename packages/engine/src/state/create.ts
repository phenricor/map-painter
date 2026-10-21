// Builds the 1 January 1840 GameState from content (docs/07).
import { seedCourts } from '../systems/court';
import { defaultPopulationLaws, seedPoverty } from '../systems/population';
import { ensureCabinets } from '../systems/cabinet';
import { ensureResearch } from '../systems/tech';
import type { Ambition, Character, GameState, Movement, Province, Settings, State, StateId, Treaty } from '@mp/shared';
import { parseYearMonth, REFORM_IDS, sortedIds, START_DATE, pairKey } from '@mp/shared';
import type { AmbitionDef } from '@mp/shared';
import { loadContent } from '@mp/content';
import { Rng } from '../rng';
import { Ctx } from '../ctx';
import { computeEconomy, ensureFiscal } from '../systems/economy';
import { initParliaments } from '../systems/parliament';
import { ensureLeaders, initAllPolitics } from '../systems/factions';
import { ensureLaws, initialLevel, lawDef, typeIdeal } from '../systems/lawbook';
import { ensureFactionLeaders, ensureFactions } from '../systems/subgroups';
import { shortNameOf } from '../systems/identity';
import { startWar } from '../systems/war';
import { recalcTiers } from '../systems/rank';
import { syncBlocs } from '../systems/blocs';
import { worldSummary } from '../director/briefing';
import { ensureLedger } from '../systems/review';

export const SAVE_VERSION = 6;

export const DEFAULT_SETTINGS: Settings = {
  resistance: 50,
  historicalFidelity: 60,
  volatility: 50,
  directorPace: 'quarterly',
  models: { director: 'claude-opus-5-5', audience: 'claude-sonnet-5-5', routine: 'claude-haiku-4-5', advisor: 'claude-opus-5-5' },
  economyDetail: 'simple',
  autoWar: false,
  overseasExpeditions: false,
  autoPolitics: false,
  showAiAmbitions: false,
  showAiCost: true,
  totalAnnexation: false,
};

export const PRESETS: Record<string, Pick<Settings, 'resistance' | 'historicalFidelity' | 'volatility'>> = {
  aventura: { resistance: 25, historicalFidelity: 40, volatility: 60 },
  cronica: { resistance: 50, historicalFidelity: 60, volatility: 50 },
  historiador: { resistance: 75, historicalFidelity: 85, volatility: 40 },
  caos: { resistance: 50, historicalFidelity: 10, volatility: 90 },
};

export interface NewGameOptions {
  seed: string;
  playerState: StateId;
  settings?: Partial<Settings>;
  observer?: boolean;
  gameName?: string;
}

export function ambitionFromDef(def: AmbitionDef, owner: StateId): Ambition {
  return {
    id: def.id,
    owner,
    text: def.text,
    title: def.title,
    plausibility: def.historical ? 70 : 40,
    milestones: def.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, condition: m.condition as never, requires: m.requires, hint: m.hint })),
    antagonists: def.antagonists.map((a) => ({ state: a, why: '' })),
    themes: def.themes as Ambition['themes'],
    status: 'active',
    progress: 0,
    createdOn: { ...START_DATE },
    historical: def.historical,
    strategy: { ...def.strategy },
    redLines: def.redLines.map((r) => ({ description: r.description, condition: r.condition as never, against: r.against })),
    ...(def.path?.length ? { path: def.path as never } : {}),
  };
}

export function createInitialState(opts: NewGameOptions): GameState {
  const c = loadContent();
  const rng = new Rng(`${opts.seed}/setup`);
  const settings: Settings = { ...DEFAULT_SETTINGS, ...(opts.settings ?? {}) };

  const states: Record<StateId, State> = {};
  const characters: Record<string, Character> = {};
  const movements: Record<string, Movement> = {};
  const provinces: Record<string, Province> = {};

  // provinces ---------------------------------------------------------------
  for (const p of c.provinces) {
    provinces[p.id] = {
      id: p.id,
      name: p.name,
      modernName: p.modernName,
      owner: p.owner,
      controller: p.owner,
      cores: [p.owner],
      culture: p.culture,
      cultures: { ...p.cultures },
      religion: p.religion,
      religions: { ...p.religions },
      population: p.population,
      development: Math.max(1, Math.min(20, p.development)),
      industry: 0,
      infrastructure: 0,
      literacy: 0.1,
      unrest: 0,
      terrain: p.terrain,
      capitalOf: p.capitalOf,
      port: p.port,
      fortLevel: 0,
      seaZone: p.seaZone ?? undefined,
      area: p.area,
      centroid: p.centroid,
    };
  }

  // states ------------------------------------------------------------------
  for (const d of c.states) {
    const capital = c.provinces.find((p) => p.capitalOf === d.id)?.id ?? c.provinces.find((p) => p.owner === d.id)?.id ?? '';
    states[d.id] = {
      id: d.id,
      name: d.name,
      adjective: d.adjective,
      color: d.color,
      tier: d.tier as State['tier'],
      capital,
      primaryCulture: d.primaryCulture,
      acceptedCultures: [...d.acceptedCultures],
      stateReligion: d.stateReligion,
      tolerance: d.tolerance,
      government: d.government as State['government'],
      ruler: d.ruler,
      heir: d.heir,
      headOfGovernment: d.headOfGovernment,
      foreignMinister: d.foreignMinister,
      treasury: 0,
      income: 0,
      expenses: 0,
      debt: 0,
      interestRate: 0.05,
      taxLevel: d.taxLevel,
      tariffLevel: d.tariffLevel,
      highTaxMonths: 0,
      budgetPriorities: { army: 1, navy: d.navy.ships > 20 ? 1 : 0, education: 1, infrastructure: 1, industry: 1 },
      stability: d.stability,
      legitimacy: d.legitimacy,
      prestige: d.prestige,
      infamy: 0,
      warExhaustion: 0,
      army: { size: d.army.size, quality: d.army.quality, generals: [], doctrine: 'linear', mobilized: false, mobilizedMonths: 0 },
      navy: { ships: d.navy.ships, quality: d.navy.quality, steam: d.navy.steam },
      tech: { ...d.tech },
      reforms: { suffrage: 0, press_freedom: 0, association: 0, serfdom_abolition: 0, religious_tolerance: 0, public_education: 0, labor_laws: 0, regional_autonomy: 0, constitution: 0, ...d.reforms } as State['reforms'],
      rulingIdeology: d.rulingIdeology as State['rulingIdeology'],
      movements: d.movements.map((m) => m.id),
      colonies: [...d.colonies],
      overlord: d.overlord,
      autonomy: d.autonomy,
      sphereOf: d.sphereOf,
      influence: Object.keys(d.influence ?? {}).length ? { ...d.influence } : undefined,
      vassals: [],
      flags: { ...d.flags },
      investments: [],
    };
    // province-level literacy and industry from state targets
    const provs = c.provinces.filter((p) => p.owner === d.id);
    const avgDev = provs.reduce((t, p) => t + p.development * p.population, 0) / Math.max(1, provs.reduce((t, p) => t + p.population, 0));
    for (const p of provs) {
      const pr = provinces[p.id];
      pr.literacy = Math.max(0.02, Math.min(0.95, d.literacy * (0.6 + 0.4 * (p.development / Math.max(1, avgDev)))));
      pr.infrastructure = p.development >= 14 ? 2 : p.development >= 8 ? 1 : 0;
      pr.fortLevel = p.capitalOf ? 2 : p.development >= 10 || p.terrain === 'mountains' ? 1 : 0;
    }
    // distribute industry points by development × population (largest remainder)
    const weights = provs.map((p) => ({ id: p.id, w: Math.pow(p.development, 2) * Math.sqrt(p.population) }));
    const totalW = weights.reduce((t, x) => t + x.w, 0) || 1;
    let remaining = Math.round(d.industry);
    const alloc = weights.map((x) => ({ id: x.id, raw: (d.industry * x.w) / totalW }));
    for (const a of alloc) {
      const v = Math.min(4, Math.floor(a.raw));
      provinces[a.id].industry = v;
      remaining -= v;
    }
    const byRemainder = alloc.slice().sort((a, b) => b.raw - Math.floor(b.raw) - (a.raw - Math.floor(a.raw)) || (a.id < b.id ? -1 : 1));
    let guard = 0;
    while (remaining > 0 && guard++ < 1000) {
      for (const a of byRemainder) {
        if (remaining <= 0) break;
        if (provinces[a.id].industry < 4) {
          provinces[a.id].industry++;
          remaining--;
        }
      }
      if (byRemainder.every((a) => provinces[a.id].industry >= 4)) break;
    }
    // movements
    for (const m of d.movements) {
      const support =
        m.supportProvinces?.map((x) => c.aliases[x] ?? x) ??
        provs.filter((p) => !m.culture || (p.cultures[m.culture] ?? 0) >= 0.15).map((p) => p.id);
      movements[m.id] = {
        id: m.id,
        state: d.id,
        name: m.name,
        kind: m.kind as Movement['kind'],
        culture: m.culture,
        goal: m.goal as Movement['goal'],
        strength: m.strength,
        radicalism: m.radicalism,
        leader: m.leader,
        supportProvinces: support.length ? support : provs.map((p) => p.id).slice(0, 5),
        nation: m.nation,
      };
    }
    // unrest from non-accepted cultures
    for (const p of provs) {
      const pr = provinces[p.id];
      const accepted = new Set([d.primaryCulture, ...d.acceptedCultures]);
      let foreign = 0;
      for (const [cu, sh] of Object.entries(pr.cultures)) if (!accepted.has(cu)) foreign += sh;
      pr.unrest = Math.round(foreign * 20);
    }
  }
  for (const id of sortedIds(states)) {
    const o = states[id].overlord;
    if (o && states[o]) states[o].vassals.push(id);
  }

  // characters --------------------------------------------------------------
  for (const d of c.characters) {
    characters[d.id] = {
      id: d.id,
      name: d.name,
      title: d.title,
      born: parseYearMonth(d.born),
      state: d.state,
      role: d.role as Character['role'],
      traits: [...d.traits],
      ideology: d.ideology as Character['ideology'],
      religion: d.religion,
      culture: d.culture,
      competence: { ...d.competence },
      health: d.health,
      persona: d.persona,
      ...(d.sex ? { sex: d.sex } : {}),
      memory: [],
      opinionOf: {},
      historical: true,
    };
    if (d.role === 'general' && states[d.state]) states[d.state].army.generals.push(d.id);
  }

  // diplomacy ---------------------------------------------------------------
  const treaties: Treaty[] = c.treaties.map((t) => ({
    id: t.id,
    type: t.type as Treaty['type'],
    members: [...t.members],
    leader: t.leader,
    name: t.name,
    started: { year: 1839, month: 1 },
    expires: t.expires ? parseYearMonth(t.expires) : undefined,
  }));
  // spheres at the start (docs/11 § 7): the treaty mirrors `sphereOf` for the UI
  for (const id of sortedIds(states)) {
    const g = states[id].sphereOf;
    if (g && states[g] && !treaties.some((t) => t.type === 'sphere' && t.members.includes(g) && t.members.includes(id)))
      treaties.push({ id: `TR_SPHERE_${g}_${id}`, type: 'sphere', members: [g, id], started: { year: 1839, month: 1 } });
  }

  const state: GameState = {
    meta: {
      seed: opts.seed,
      date: { ...START_DATE },
      turn: 0,
      version: SAVE_VERSION,
      playerState: opts.playerState,
      scenario: '1840',
      observer: opts.observer,
      nextUid: 1,
      gameName: opts.gameName,
      createSettings: opts.settings ? { ...opts.settings } : undefined,
      log0Player: opts.playerState,
    },
    settings,
    provinces,
    states,
    characters,
    movements,
    diplomacy: {
      relations: {},
      treaties,
      rivalries: {},
      congresses: [],
      casusBelli: [],
      concert: { active: true, members: ['AUS', 'FRA', 'GBR', 'PRU', 'RUS'], cohesion: 75 },
      incoming: [],
      favors: {},
    },
    wars: {},
    exterior: { colonies: {}, powers: {}, scramble: false },
    ambitions: { player: [], ai: {} },
    director: {
      nextScheduledTurn: 3,
      pendingTriggers: [],
      proposals: [],
      rejections: [],
      introducedCharacters: [],
      themeCounts: {},
      worldSummary: { year: 0, text: '' },
      budgetSpent: { opportunities: 0, complications: 0, quarter: '' },
      nudgesThisQuarter: 0,
    },
    chronicle: [],
    pendingEvents: [],
    log: [],
    firedEvents: {},
    worldFlags: {},
    stats: {
      wars: 0,
      revolutions: 0,
      revolutionWaves: 0,
      regimeChanges: 0,
      unifications: 0,
      dissolutions: 0,
      congresses: 0,
      congressesSucceeded: 0,
      bankruptcies: 0,
      provincesChangedOwner: [],
      revolutionsByYear: {},
    },
    audiences: { used: {}, yearlyDelta: {}, lastTurn: {}, sOffsets: {} },
    memory: { notes: [], seq: 0 },
  };

  // exterior ------------------------------------------------------------------
  for (const col of c.colonies) state.exterior.colonies[col.id] = { id: col.id, name: col.name, owner: col.owner, region: col.region, value: col.value, unrest: 10, claimableFrom: col.claimableFrom };
  for (const p of c.externalPowers) state.exterior.powers[p.id] = { id: p.id, name: p.name, power: p.power, attitude: { ...p.attitude }, interests: [...p.interests] };

  // AI ambitions (docs/04 § 3: historical with probability = fidelity) ------------
  for (const id of sortedIds(states)) {
    const defs = c.ambitions.filter((a) => a.state === id);
    if (!defs.length) continue;
    const hist = defs.filter((a) => a.historical);
    const alts = defs.filter((a) => !a.historical);
    const useHist = rng.chance(settings.historicalFidelity / 100) || alts.length === 0;
    const chosen = useHist && hist.length ? hist[0] : rng.weighted(alts, (a) => a.weight) ?? defs[0];
    const amb = ambitionFromDef(chosen, id);
    state.ambitions.ai[id] = amb;
    states[id].aiAmbition = amb.id;
    states[id].strategy = { ...chosen.strategy, align: [...chosen.strategy.align], contain: [...chosen.strategy.contain] };
  }

  // initial relations ---------------------------------------------------------
  const ids = sortedIds(states);
  const groupOf = new Map(c.cultures.map((x) => [x.id, x.group]));
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = states[ids[i]];
      const b = states[ids[j]];
      let r = 0;
      if (a.stateReligion === b.stateReligion) r += 10;
      if (groupOf.get(a.primaryCulture) === groupOf.get(b.primaryCulture)) r += 5;
      if (a.primaryCulture === b.primaryCulture) r += 10;
      if (a.strategy?.align.includes(b.id)) r += 20;
      if (b.strategy?.align.includes(a.id)) r += 20;
      if (a.strategy?.contain.includes(b.id)) r -= 25;
      if (b.strategy?.contain.includes(a.id)) r -= 25;
      if (a.overlord === b.id || b.overlord === a.id) r += 30;
      for (const t of treaties) if (t.members.includes(a.id) && t.members.includes(b.id)) r += t.type === 'alliance' || t.type === 'defensive_pact' ? 30 : 10;
      if (r !== 0) state.diplomacy.relations[pairKey(a.id, b.id)] = Math.max(-100, Math.min(100, r));
    }
  }
  // the Oriental Crisis: Egypt in open rebellion
  state.diplomacy.relations[pairKey('EGY', 'OTT')] = -60;

  // crisis cycles with jitter (docs/03 § 2.5)
  const ctx = new Ctx(state);
  for (const y of ctx.bal.economy.crisisSeeds) {
    const yy = y + Math.round(rng.range(-ctx.bal.economy.crisisJitterYears, ctx.bal.economy.crisisJitterYears));
    state.worldFlags[`crisis_${yy}`] = yy;
  }

  // treasury and debt in months of income (docs/07 § 5)
  // technologies known in 1840, from the content's levels per area (docs/11 § 8.2)
  for (const id of sortedIds(states)) ensureResearch(ctx, id);
  // spec 0.9.0 pop-6: the immigration and emigration laws by region
  defaultPopulationLaws(ctx);
  initAllPolitics(ctx);
  // spec 0.17.0 Parte J: the new law groups at their starting options; an older law the state file leaves out takes
  // the content's starting rule when it has one (the land law: no serfs in the Americas or Asia)
  ensureLaws(ctx);
  for (const d of c.states)
    for (const law of REFORM_IDS) if (lawDef(law).initial && (d.reforms as Record<string, number> | undefined)?.[law] === undefined && states[d.id]) states[d.id].reforms[law] = initialLevel(ctx, d.id, law);
  for (const id of sortedIds(states)) states[id].shortName ??= shortNameOf(ctx, id, states[id].name);
  initParliaments(ctx);
  // spec 0.17.0 sub-1: every group starts with its subgroups; the player's get faces
  for (const id of ctx.liveStates()) ensureFactions(ctx, id, (t, law) => typeIdeal(t, law)[0]);
  ensureLeaders(ctx, ctx.player);
  ensureFactionLeaders(ctx, ctx.player);
  // spec 0.9.0 pop-2: each province starts at its poverty target
  seedPoverty(ctx);
  // the fiscal rate the first tick would store, stored now: before it, every province's production summed the country
  ensureFiscal(ctx);
  computeEconomy(ctx, true);
  for (const d of c.states) {
    const st = states[d.id];
    const months = d.tier === 'great_power' ? 6 : d.tier === 'secondary' ? 4 : 3;
    st.treasury = Math.round(Math.max(5, st.income) * months);
    st.debt = Math.round(st.income * d.debtMonths);
  }

  // standing colonial claims: France over Algeria, Russia over the Caucasus (docs/07 § 1.3)
  for (const [a, b] of [['FRA', 'ALG'], ['RUS', 'CAU']] as const) {
    if (states[a] && states[b]) state.diplomacy.casusBelli.push({ id: `cb_colonial_${a}_${b}`, from: a, to: b, type: 'core', expires: { year: 1914, month: 12 } });
  }
  // ongoing colonial wars of 1840: France × Abd el-Kader, Russia × Imamate
  if (states.FRA && states.ALG) startWar(ctx, 'FRA', 'ALG', { kind: 'conquer', by: 'FRA', target: 'ALG' }, 'core', true);
  if (states.RUS && states.CAU) startWar(ctx, 'RUS', 'CAU', { kind: 'conquer', by: 'RUS', target: 'CAU' }, 'core', true);
  recalcTiersInitial(ctx);
  // spec 0.6.0: empires, leagues and confederations as blocs from the start
  syncBlocs(ctx);
  // spec 0.8.0 gab-1: the cabinets of the player and the great powers
  ensureCabinets(ctx);
  // spec 0.16.0 fam-1: the royal families are there from the first screen
  seedCourts(ctx);
  state.chronicle = [];
  // the Director's world summary is frozen per year (prompt cache); computed once here and each January
  worldSummary(ctx);
  // spec 0.20.0: the first period opens with the game, before any action is measured
  ensureLedger(ctx);
  return state;
}

function recalcTiersInitial(ctx: Ctx): void {
  // keep the content tiers at start; only refresh concert membership
  void recalcTiers;
  ctx.s.diplomacy.concert.members = ['AUS', 'FRA', 'GBR', 'PRU', 'RUS'];
}
