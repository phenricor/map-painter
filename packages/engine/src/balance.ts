// Tunable values ([AJUSTÁVEL]). Defaults live here; packages/content/balance.json overrides them
// and records the calibrated values (docs/03 header, docs/09 § 5).
import { loadContent } from '@mp/content';

export const DEFAULT_BALANCE = {
  economy: {
    moneyScale: 0.25,
    taxRate: { low: 0.08, medium: 0.12, high: 0.16 },
    tariffRate: { low: 0.02, medium: 0.04, high: 0.06 },
    colonyIncomePerValue: 0.7,
    vassalTribute: 0.1,
    customsUnionBonus: 0.05,
    armyCostPerK: 0.06,
    armyCostPerQuality: 0.0008,
    navyCostPerShip: 0.25,
    adminBase: 0.15,
    adminPerSqrtProvince: 0.006,
    adminPerUnacceptedCulture: 0.08,
    debtLimitYears: 5,
    interestMin: 0.04,
    interestMax: 0.12,
    highTaxUnrestMonths: 24,
    crisisSeeds: [1847, 1857, 1873, 1890, 1907],
    crisisJitterYears: 3,
    crisisIncomePenalty: 0.2,
    crisisMonths: 24,
    popGrowthBase: 0.006,
    popGrowthPerDev: 0.0004,
    investCost: { railway: 30, industry: 40, schools: 15, fortress: 25, port: 25 },
    investMonths: { railway: 18, industry: 24, schools: 12, fortress: 18, port: 15 },
    autoInvestShare: 0.45,
  },
  /** private investment offers (docs/03 § 2.6) */
  opportunities: {
    /** chance per month of a new offer with every factor neutral */
    baseChance: 0.18,
    maxChance: 0.6,
    /** AI states draw offers at this fraction of the rate (they also auto-invest); calibrated in balance.json */
    aiChanceFactor: 0.25,
    maxOpen: 3,
    /** expiry = the share ÷ projected monthly net, within these bounds; offered only if the share fits savings + maxExpiry months of net */
    minExpiry: 3,
    maxExpiry: 12,
    /** share of the total the treasury pays on signing */
    share: { local: 0.5, national: 0.3, foreign: 0.12 },
    maxProvinces: { local: 1, national: 3, foreign: 4 },
    /** extra construction months per extra province on a line */
    extraMonthsPerProvince: 4,
    /** national capital: yearly interest guaranteed on the investors' part, for `guaranteeYears` */
    guaranteeRate: 0.05,
    guaranteeYears: 10,
    /** foreign capital: share of the projected gain remitted abroad, for `remitYears` */
    remitShare: 0.5,
    remitYears: 15,
    /** an obligation may not exceed this share of the projected monthly net */
    obligationCap: 0.35,
    /** investors only propose deals that pay the state back within this many years */
    maxPaybackYears: 25,
    /** relations with the investor's country on signing foreign capital */
    foreignRelation: 5,
    /** acceptance of a sphere of influence: interest per active contract with that power */
    sphereInterestPerContract: 8,
    /** declined or ignored offers cool the investors: ×snubFactor each, one forgiven every snubDecayMonths */
    snubFactor: 0.85,
    snubDecayMonths: 6,
    /** AI accepts when the gain over this horizon beats everything it pays */
    aiHorizonMonths: 240,
  },
  politics: {
    stabilityRecovery: 2,
    contagion: 15,
    revoltStrength: 60,
    revoltStrengthAbsolute: 80,
    revoltChancePerMonth: 0.08,
    reformVote: 0.5,
    movementDrift: 0.6,
    movementCooldownMonths: 72,
  },
  characters: {
    baseAnnualMortality: 0.005,
    mortalityDoublingYears: 9,
    historicalDeathFactor: 8,
  },
  diplomacy: {
    relationDecay: 1,
    affinityPerMonth: 1,
    affinityCap: 30,
    rivalryPerMonth: 2,
    infamyDecay: 1,
    infamyNoCb: 15,
    infamyHostile: 50,
    infamyCongress: 75,
    truceMonths: 60,
    aiActionIntervalMonths: 3,
    actionThreshold: 10,
  },
  war: {
    noise: 0.2,
    maxMonths: 72,
    exhaustionPerMonth: 0.7,
    mobilizeBonus: 0.5,
    mobilizeMonths: 12,
    peaceCost: { province: 2, liberate: 25, vassalize: 40, humiliate: 10, indemnity: 10, reform: 15 },
    hardPeace: 60,
    revancheYears: 15,
    aiPeaceExhaustion: 70,
    /** coalition peace proposed by a non-leader: share of the spoils the side leader wants (less if friendly or exhausted) */
    leaderShare: 0.5,
    leaderShareFriendly: 0.35,
    leaderShareExhausted: 0.2,
    /** separate peace: the enemy lets a member go in white peace unless it is losing worse than this */
    separateWhiteFloor: -25,
    /** relations lost by the abandoned leader (allies lose half) */
    separateResentment: 25,
    casualtyLoser: 0.035,
    casualtyWinner: 0.015,
  },
  tech: { frontierPerYear: 0.078, diffusion: 0.07, ownGrowth: 0.05 },
  /** triggerGapMonths: minimum months between trigger-driven calls, by pace (queued triggers merge into one call) */
  director: { budgetBase: 12, maxExtraCallsPerTurn: 1, dedupeMonths: 36, triggerGapMonths: { monthly: 1, quarterly: 2, yearly: 4 } as Record<string, number> },
  /** counterOfferBonus: the interlocutor proposed that deal himself in the audience */
  audience: { deltaPerAudience: 15, deltaPerYear: 25, deltaCapPerReply: 5, counterOfferBonus: 15 },
  // non-military ascent (docs/DECISIONS.md "Ascensão sem guerra")
  progression: {
    prestigeFloor: 20,
    prestigeDecay: 0.04,
    industry: 4,
    literacy: 1.5,
    infrastructure: 1,
    stability: 1,
    colonyEach: 0.3,
    colonyCap: 3,
    treatyEach: 0.5,
    treatyCap: 2,
    congressProposal: 5,
    provincePriceYears: 10,
    /** province purchase: what a sale costs the seller and what pushes it (docs/DECISIONS.md "Compra realista") */
    cession: { relationsCap: 10, sovereignty: 20, sovereigntyGreat: 35, core: 25, heartland: 30, isolated: 10, restless: 15, debt: 20, emptyTreasury: 8, bankrupt: 20, atWar: 10, exposed: 10 },
    customsUnionNationalism: 6,
    unionPartnerRelation: 60,
  },
  /** negotiated integration and the open audience agenda (docs/DECISIONS.md "Integração negociada") */
  integration: {
    confederationT: 55,
    personalUnionT: 70,
    annexT: 85,
    /** national movement strength that makes annexation discussable without a prior union or confederation */
    annexNationalism: 40,
    plebisciteBase: 0.35,
    plebisciteRetryMonths: 36,
    /** weight of the great powers' displeasure (fear in the minor, resentment in the powers) by level */
    gpWeightConfederation: 0.5,
    gpWeightPersonalUnion: 0.75,
    gpWeightAnnex: 1,
    packageT: 50,
    packageExtraAsk: 5,
  },
  congress: { leakChance: 0.5, cohesionFail: 15 },
  effectCaps: { relations: 20, stability: 20, legitimacy: 20, convert: 0.15, movementStrength: 25 },
  anachronisms: [
    { word: 'telefone', from: 1876 },
    { word: 'tanque', from: 1916 },
    { word: 'aeroplano', from: 1903 },
    { word: 'avião', from: 1906 },
    { word: 'automóvel', from: 1886 },
    { word: 'rádio', from: 1896 },
    { word: 'metralhadora', from: 1884 },
    { word: 'dínamo', from: 1866 },
    { word: 'dinamite', from: 1867 },
    { word: 'encouraçado', from: 1859 },
    { word: 'socialismo científico', from: 1880 },
    { word: 'comunismo', from: 1840 },
    { word: 'fotografia', from: 1839 },
    { word: 'cinema', from: 1895 },
    { word: 'eletricidade pública', from: 1880 },
  ],
};

export type Balance = typeof DEFAULT_BALANCE;

function deepMerge<T>(base: T, over: unknown): T {
  if (over === null || typeof over !== 'object' || Array.isArray(over)) return (over as T) ?? base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [k, v] of Object.entries(over as Record<string, unknown>)) {
    const b = (base as Record<string, unknown>)[k];
    out[k] = b && typeof b === 'object' && !Array.isArray(b) ? deepMerge(b, v) : v;
  }
  return out as T;
}

let cached: Balance | undefined;
export function balance(): Balance {
  if (!cached) cached = deepMerge(DEFAULT_BALANCE, loadContent().balance);
  return cached;
}
/** test hook */
export function setBalanceOverride(over: unknown): void {
  cached = deepMerge(DEFAULT_BALANCE, deepMerge(loadContent().balance, over));
}
