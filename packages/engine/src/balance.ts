// Tunable values ([AJUSTÁVEL]). Defaults live here; packages/content/balance.json overrides them
// and records the calibrated values (docs/03 header, docs/09 § 5).
import { loadContent } from '@mp/content';

export const DEFAULT_BALANCE = {
  /** spec 0.10.0 § 9.1: one switch per new system, to measure each one alone (ablation in the autorun). In the game
   * they are all on; turning one off brings back the 0.9.2 behaviour of what it replaced. */
  features: {
    relationsUpkeep: true,
    links: true,
    congressInterest: true,
    rivals: true,
    opinion: true,
    crises: true,
    treaties: true,
    gdp: true,
    power: true,
    markets: true,
    colonies: true,
    punitive: true,
  },
  /** spec 0.10.0 dip-1..dip-5: links, distance and the marriage of crowns [AJUSTÁVEL] */
  links: {
    penaltyMax: 20,
    reachKm: 8000,
    eraFloor: 0.4,
    eraFullYear: 1900,
    telegraph: 0.15,
    dynastyYears: 30,
    asianMarriageFrom: 1880,
    asianMarriagePenalty: 20,
  },
  /** spec 0.15.0 cro-5: the price of a Crônica proposal — action and reaction, computed by the engine [AJUSTÁVEL] */
  story: {
    /** the infamy of land gained, as a share of a conquest's */
    priceInfamyMult: 1,
    /** the revanchism of the loser, as a share of a peace's grievance */
    priceGrievance: 1,
    priceGrievanceMonths: 240,
    /** every interested great power of the continent cools by this */
    priceRelations: 15,
    /** past this share of its own size gained in land, the interested powers become a coalition (casus belli) */
    coalitionShare: 0.25,
    coalitionCbMonths: 60,
    /** windfalls (treasury, army, fleet, prestige, technology): stability −priceStability per step of stabilityStep */
    priceStability: 3,
    stabilityStep: 0.25,
    stabilityMax: 15,
    /** a regime or the laws changed by decree */
    priceLegitimacy: 8,
    /** sessions kept with messages; beyond, summarized; and the hard caps */
    liveSessions: 12,
    maxSessions: 40,
    maxMessages: 120,
  },
  /** spec 0.15.0 ali-1..ali-5: the call to arms — treaty partners join only when called, and weigh it [AJUSTÁVEL] */
  allies: {
    /** the will to join: a sum of parts against this threshold */
    joinThreshold: 30,
    /** obligation by treaty, in a defensive war of the caller */
    dutyDefensive: { alliance: 30, defensive_pact: 30, guarantee: 30, neutrality_guarantee: 25, confederation: 22, pact: 30 } as Record<string, number>,
    /** in an offensive war of the caller (only alliances and pacts oblige there) */
    dutyOffensive: { alliance: 15, pact: 12 } as Record<string, number>,
    relationDiv: 8,
    /** a rival, or a state to contain, on the other side */
    rival: 10,
    interestInEnemy: 5,
    /** the odds: (our side with it ÷ theirs − 1) × oddsK, between oddsMin and oddsMax */
    oddsK: 10,
    oddsMin: -15,
    oddsMax: 10,
    noReach: 12,
    /** fear: a neighbouring enemy at least fearRatio × its strength weighs −fearK × ratio, at most fearMax */
    fearRatio: 3,
    fearK: 3.5,
    fearMax: 25,
    atWar: 25,
    weary: 20,
    wearyMonths: 60,
    favorOwedMax: 15,
    favorDueMax: 10,
    opinionDiv: 5,
    /** the worth of keeping the alliance (when refusing breaks it): breakK × log2(caller ÷ ally strength) */
    breakK: 4,
    breakMax: 15,
    promise: 30,
    /** a refusal in the caller's defensive war: the treaty ends, and */
    refusePrestige: 10,
    refuseRelation: 30,
    refuseGrievance: 20,
    refuseGrievanceMonths: 60,
    /** in the caller's offensive war only the relation cools */
    refuseRelationOffensive: 15,
    callRetryMonths: 12,
    /** the AI calls in an offensive war only when its side is below this × the enemy's, or losing by this score */
    callAboveRatio: 1.5,
    callScoreBelow: 15,
  },
  /** spec 0.10.0 cri-1..cri-8: crises on top of the plays [AJUSTÁVEL] */
  crises: {
    /** pib-15: the means to sustain a war (yearly GDP × collectReach) weigh in the balance, as this many army points
     *  per unit (Britain of 1840: about 30% of its army) */
    warChest: 0.00025,
    /** min-3 "não ceder": the minister backs down only below this chance (%) */
    neverYieldBelow: 20,
    noCrisisInfamy: 1.5,
    noCrisisOpinion: -10,
    expireMonths: 12,
    ultimatumMonths: 3,
    mobilizeMonths: 3,
    ultimatumRelations: -5,
    /** cri-1b: infamy, tension and the target's opinion grow with the weight of the demand */
    infamyBase: 5,
    infamyWeight: 40,
    ownCores: 0.5,
    tensionBase: 10,
    tensionWeight: 40,
    tensionPerStep: 4,
    tensionPerBacker: 2,
    tensionDecay: 3,
    incidentAbove: 80,
    opinionBase: 10,
    opinionWeight: 30,
    supportWeight: 30,
    /** cri-3: backing down, by step (prestige, legitimacy) */
    retreatPrestige: [5, 15, 30],
    retreatLegitimacy: [0, 5, 10],
    retreatRival: 1.5,
    /** cri-6: the AI's odds (its side's share of the power) */
    backBelow: 0.4,
    raiseAbove: 0.55,
    yieldAbove: 0.75,
    /** above this weight the target yields only to an overwhelming balance */
    heavyWeight: 0.5,
    heavyYield: 0.85,
    annexYield: 0.95,
    /** spec 0.14.1 anx-1: a third party threatens: relation at most this, strength at least this × the target's */
    annexThreatRelation: -30,
    annexThreatRatio: 1.5,
    compromiseHalf: 0.5,
  },
  /** spec 0.10.0 pib-1..pib-4: sectors, productivity and the GDP [AJUSTÁVEL] */
  gdp: {
    /** the GDP in the budget's money (per unit of value added): Britain's revenue of 1840 is 10% of its GDP, the
     *  Qing's about 3% (screens, the Director, the cabinet's "% of GDP") */
    money: 0.113,
    activity: 0.42,
    /** share of the workers in industry: perLevel × level^exp (the content's levels run 0..10, Britain averaging 2) */
    industryPerLevel: 0.215,
    industryExp: 0.7,
    industryCap: 0.45,
    devExp: 1.3,
    /** institutions: (base + (1 − base) × literacy)^litExp × capacity^capExp */
    tfpBase: 0.55,
    tfpLitExp: 1,
    tfpCapExp: 0.15,
    extractionPerTag: { coal: 0.06, iron: 0.04, saltpeter: 0.04, rubber: 0.03 } as Record<string, number>,
    servicesBase: 0.06,
    servicesPerDev: 0.012,
    agriFloor: 0.15,
    /** value added per worker-year, by sector (money of the game) */
    prod: { agri: 1, ext: 2.2, ind: 3, serv: 2.4 } as Record<string, number>,
    agriPerDev: 0.04,
    landRefDensity: 0.1,
    landExp: 0.3,
    landMin: 0.7,
    landMax: 2,
    cropBonus: 1.15,
    tech: {
      // spec 0.10.2 pib-17: ids of the tree (fertilizers = the chemical industry, mechanization = the combustion engine)
      // the later lifts at 0.4 of the first draft's: with them at full, world income ran +27% over 0.9.2 [AJUSTÁVEL]
      agri: { crop_rotation: 0.15, chemical_industry: 0.08, internal_combustion: 0.1 },
      ext: { stationary_steam: 0.2, dynamite: 0.08, electric_power: 0.08 },
      ind: { stationary_steam: 0.25, bessemer_steel: 0.12, electric_power: 0.14, assembly_line: 0.12 },
      serv: {},
    } as Record<string, Record<string, number>>,
    laborShare: 0.6,
    /** pib-9: the wage of the country (army, navy and works costs): legacyMean × index^exp, between 0.4 and 1.6 */
    wageMean: 0.86,
    wageExp: 0.45,
    /** pib-9: poverty from income: (1 − index) × weight, between −cap and +cap */
    povertyIncome: 6,
    povertyIncomeCap: 8,
    migrationBlend: 0.5,
    migrationScale: 0.5,
    subsistenceBase: 0.45,
    subsistenceSerfdom: 0.15,
    subsistencePerInfra: 0.06,
    subsistencePerDev: 0.015,
  },
  /** spec 0.10.0 pib-8: the private fund [AJUSTÁVEL] */
  fund: {
    profitShare: 0.12,
    serfdom: 0.1,
    association: 1.3,
    lowTariff: 1.15,
    maxPerYear: 6,
    candidates: 12,
    /** below this the fund does not look for works */
    minFund: 20,
    /** the fund keeps at most this many years of inflow; the rest goes abroad */
    capYears: 3,
    /** min-2: the state's incentives raise the inflow by this much and cost the treasury this share of it a year */
    incentive: 1.3,
    incentiveCost: 0.3,
  },
  /** spec 0.10.0 pib-5..pib-7: goods, markets and prices [AJUSTÁVEL] */
  markets: {
    cropShare: 0.4,
    armsShare: 0.06,
    textilesShare: 0.6,
    textilesLate: 0.35,
    manufacturesTechFull: 60,
    perHead: { grain: 1, textiles: 0.3, colonial: 0.08, manufactures: 0.2, opium: 0.02 } as Record<string, number>,
    armsPerK: 0.02,
    armsPerShip: 0.05,
    coalPerSteamShip: 0.05,
    coalPerRail: 0.4,
    ironPerShip: 0.02,
    input: { cotton: 0.35, coal: 0.12, iron: 0.3, saltpeter: 0.15, rubber: 0.03 } as Record<string, number>,
    priceExp: 0.15,
    demandElasticity: 0.6,
    supplyElasticity: 0.4,
    priceMin: 0.4,
    priceMax: 3,
    freight1840: 0.25,
    freight1910: 0.08,
    suez: 0.02,
    inputsFloor: 0.4,
    scarceBelow: 0.6,
    grainPoverty: 0.3,
    /** pib-11: the Corn Laws: grain dearer at home, poverty in the towns that buy their bread */
    cornPremium: 0.3,
    cornPoverty: 3,
    /** pib-11: the tariff makes industrial imports dearer, +15% a level, and buys less of them */
    tariffProtection: 0.15,
    /** pib-10: the economic part of the groups' approval, at most ± this */
    moodCap: 15,
    /** pib-14: opium. The exporter with a port in China keeps this share of the trade as revenue; in China the
     *  imports (per head, against 1840's) make the poor poorer and the ports restless; under the ban, each January
     *  the chance the main exporter forces the question */
    opiumRevenue: 0.025,
    /** spec 0.14.0: where opium is wanted — the modern countries of the map (the old "china" region) */
    opiumCountries: ['CHN', 'TWN', 'MAC', 'HKG', 'MNG'] as string[],
    /** the opium bill, as a share of China's GDP, at which its harm is full */
    opiumShareFull: 0.024,
    opiumPoverty: 4,
    opiumUnrest: 0.3,
    opiumCrisisChance: 0.05,
  },
  /** spec 0.10.0 tra-1..tra-3: treaties with a term and clauses [AJUSTÁVEL] */
  treaties: {
    defaultYears: 10,
    migrateYears: 10,
    warnMonths: 6,
    term20: -10,
    term5: 5,
    clauseNeutrality: -5,
    clauseSupport: -15,
    clausePartition: -10,
    /** a subsidy adds acceptance by its size in months of the receiver's income */
    subsidyPerIncome: 10,
    subsidyMax: 30,
    leakBase: 0.05,
    leakSpy: 0.02,
    leakPress: 0.03,
    leakRelations: -10,
    leakInfamy: 10,
    leakLegitimacy: 5,
  },
  /** spec 0.10.0 opi-1..opi-5: public opinion [AJUSTÁVEL] */
  opinion: {
    decay: 0.03,
    insulted: 10,
    demanded: 10,
    rivalGains: 8,
    victory: 5,
    defeat: -15,
    warMonth: -2,
    warMonthExhaustion: 30,
    campaign: 5,
    campaignMonths: 6,
    /** a share of the treasury per month of campaign */
    campaignCost: 0.04,
    censorUnrest: 2,
    hawkish: 30,
    retreatMax: 1.5,
    retreatMin: 0.6,
    declareHawk: 5,
    declareDove: -10,
    exhaustHawk: 0.8,
    exhaustDove: 1.3,
    pressLiteracy: 0.5,
    pressEventChance: 0.3,
  },
  /** spec 0.10.0 gue-1..gue-3: devastating occupied land, and rebuilding [AJUSTÁVEL] */
  devastation: {
    infraEvery: 6,
    industryEvery: 4,
    devEvery: 12,
    devMaxPerWar: 3,
    devFloor: 1,
    poverty: 10,
    /** extra yearly mortality while devastated, and for a year after */
    mortality: 0.01,
    /** loot: months of the taxes a destroyed level yielded, at most these months of one's own revenue per war */
    lootMonths: 6,
    lootCapMonths: 2,
    infamy: { industry: 2, infrastructure: 1, development: 1.5 } as Record<string, number>,
    justified: 0.3,
    relationsPerLevel: 1,
    targetOpinion: 5,
    prestigePerLevel: 0.5,
    railBelow: 2,
    /** gue-3: below the peak, works cost this share and take this share of the time; development grows back */
    rebuildCost: 0.5,
    rebuildTime: 0.6,
    devRegrowYears: 3,
    /** gue-6: the AI devastates a declared rival within this many places in Power, with its own infamy below this */
    aiRivalPlaces: 3,
    aiInfamyMax: 30,
  },
  /** spec 0.10.0 gue-4/gue-5: peace that limits, and revanchism [AJUSTÁVEL] */
  limits: {
    /** gue-6: the war score the AI needs left to ask for limits */
    aiMinScore: 40,
    armyCost: 15,
    armyPer5: 5,
    armyHarsh: 1.5,
    navyCost: 10,
    navyPer5: 5,
    demilCost: 10,
    demilPerProvince: 3,
    demilMax: 25,
    reparationsCost: 10,
    reparationsPerPct: 4,
    reparationsPer5: 2,
    /** the navy cap: this share of the fleet before the war */
    navyShare: 0.4,
    detectBase: 0.2,
    detectPer10: 0.05,
    violationInfamy: 10,
    revanchism: { hardPeace: 30, perLimit: 10, perReparationPct: 5, perDevastated: 2, perCore: 5, decay: 2, decayFast: 3, cb: 30, aiRearm: 60, opinion: 0.05, nationalist: 0.1 },
  },
  /** spec 0.10.0 col-1..col-6: unequal treaties and colonial rule [AJUSTÁVEL] */
  colonial: {
    /** col-1: who can suffer an unequal treaty (not westernized) */
    unequalTargets: ['CHN', 'JAP', 'SIA', 'KOR', 'PER', 'OTT'] as string[],
    portCost: 6,
    extraterritorialityCost: 8,
    tariffCapCost: 8,
    indemnityCost: 10,
    /** the indemnity: months of the target's revenue, paid over 5 years */
    indemnityMonths: 12,
    extraterritorialityLegitimacy: 5,
    /** col-2: revision after these years, or with a key technology */
    revisionYears: 30,
    revisionTechs: ['meiji_reforms', 'modern_army'] as string[],
    /** col-6: the AI's yearly chance to force a treaty, with region interest and a fleet at least this many ships */
    aiChance: 0.06,
    aiShips: 20,
    /** a target that already gave in once gives in again more easily (most favoured nation) */
    mfnFactor: 1.5,
    /** cri: the target's yield line in an unequal-treaty or opium crisis, as a share of the usual one (and with MFN) */
    unequalYield: 0.75,
    mfnYield: 0.5,
    /** years between two unequal-treaty or revision crises against the same state */
    cooldownYears: 8,
    /** col-2: the target asks for revision when at least this strong against the power, with this yearly chance */
    revisionStrength: 0.8,
    revisionChance: 0.12,
    /** col-3/col-4: income multipliers, and shifts of the provinces' unrest target (points; the spec's ±1 a month,
     *  on the map's target-seeking unrest). Direct rule and normal extraction are the baseline. */
    indirectIncome: 0.7,
    indirectUnrest: -10,
    directUnrest: 0,
    changeMonths: 12,
    changeUnrest: 10,
    extraction: { mild: { income: 0.7, unrest: -8 }, normal: { income: 1, unrest: 0 }, harsh: { income: 1.5, unrest: 12 } } as Record<string, { income: number; unrest: number }>,
    scandalFrom: 1890,
    scandalChance: 0.1,
    scandalPrestige: 10,
    /** col-5: the holding's mean unrest above this for so many months revolts; lost after revoltLostMonths */
    revoltAbove: 70,
    revoltMonths: 6,
    revoltLostMonths: 24,
    /** troops cost so many months of the holding's taxes (at least troopsMin); the garrison bleeds the army */
    troopsMonths: 12,
    troopsMin: 10,
    revoltArmyDrain: 0.005,
    troopsUnrest: -40,
    negotiateUnrest: -25,
  },
  /** spec 0.10.0 rnk-1..rnk-3: the rankings [AJUSTÁVEL] */
  /** spec 0.20.0 Balanço do ano */
  review: {
    on: true,
    /** bal-3: a cost this much over the preview makes a decision "Saiu caro" */
    costOver: 0.3,
    /** bal-3: under this many months of effect, "Cedo para dizer" */
    earlyMonths: 6,
    /** bal-3: the smallest change (in common units) that counts as an effect */
    minEffect: 1,
    /** bal-3: the common units — what one point of each number is worth against a point of stability */
    weights: { treasury: 0.02, debt: -0.01, stability: 1, legitimacy: 1, prestige: 0.5, exhaustion: -0.5, esteem: 0.5, army: 0.1, navy: 0.2, group: 0.1, relation: 0.1 } as Record<string, number>,
    /** bal-5: whole reviews kept; the older keep the top, the highlights and the sentence */
    keepFull: 10,
    /** bal-1: decisions kept this many months unless something still points to them */
    keepMonths: 24,
    /** bal-2: a finished work's yield is claimed from the taxes this many months */
    yieldMonths: 120,
    /** bal-5 hooks */
    interestShare: 0.1,
    lowApproval: -30,
    lowRelation: -50,
  },
  rankings: {
    /** rnk-2: the weights of the hard grades in Power (a weighted geometric mean) */
    power: { gdp: 0.2, industry: 0.2, army: 0.2, navy: 0.15, influence: 0.15, stability: 0.1 } as Record<string, number>,
    /** rnk-3: the weights of the grades in the Score (population counts through the GDP and the army) */
    score: { gdp: 0.15, wealth: 0.15, industry: 0.1, army: 0.1, navy: 0.05, influence: 0.15, stability: 0.1, liberty: 0.1, education: 0.1 } as Record<string, number>,
    /** the army's reserve: the men a state could raise, as a share of the field army's worth */
    reserveWeight: 0.1,
    /** rnk-2: the lowest grade the geometric mean of Power counts, by category */
    noteFloor: { industry: 15 } as Record<string, number>,
    /** strength (rank.ts vassalPower): subjects add their own Power by rung (blocs.rungWeight) × this share; the
     *  ranking itself sums the commanded dependencies' hard values (rnk-6) */
    subjectShare: 0.25,
    /** strengthRatio: the Power ratio raised to this, on the scale of the old power score */
    ratioExp: 1.6,
    steamWeight: 1.5,
    influence: { sphere: 4, vassal: 4, alliance: 2, guarantee: 2, bloc: 6, region: 2 },
    strongMovement: 50,
    movementWeight: 5,
    universityWeight: 2,
    /** the grades are kept in the history for the top of the Power ranking only (the save stays small) */
    historyNotesTop: 40,
    /** rnk-2: the tiers */
    gpTop: 5,
    gpKeep: 8,
    secondaryTop: 30,
  },
  /** spec 0.10.0 riv-1..riv-4: declared rivals [AJUSTÁVEL] */
  rivals: {
    slots: { minor: 1, secondary: 2, great_power: 3 } as Record<string, number>,
    /** comparable Power (rnk-2: the grades compress the gaps, and Britain of 1840 stands far ahead of the rest) */
    powerMin: 0.3,
    powerMax: 3.33,
    removeYears: 5,
    removePrestige: 10,
    /** the baseline part of a declaration, in place of the hidden "wants to contain" (−20, the same: the AI declares
     *  from its contain weight, so the world's relations do not sour just because rivalries became visible) */
    baseline: 20,
    victoryPrestige: 1.5,
    demandInfamy: 0.7,
    commonAcceptance: 15,
    gpPrestige: 0.05,
    aiReviewYears: 5,
    interestPoints: 10,
  },
  /** spec 0.10.0 con-1: interest per region in four levels [AJUSTÁVEL] */
  /** spec 0.14.0: regions (inside countries) and continents (the regions of interest) */
  geography: {
    /** declared interests: a great power min(gpQuotaMax, 1 + ships / gpQuotaShips); a secondary power secondaryQuota */
    gpQuotaMax: 3,
    gpQuotaShips: 40,
    secondaryQuota: 1,
    /** geo-2: a DSL effect on a region reaches at most this many provinces */
    regionEffectMax: 12,
    /** below this |latitude| a province is tropical (army attrition, the emigrant's climate) and equatorial (fever) */
    tropicalLat: 23.5,
    equatorialLat: 12,
  },
  interests: {
    levels: { low: 10, medium: 30, high: 55, critical: 85 },
    points: { critical: 85, cores: 50, provincesMin: 10, provincesMax: 60, border: 15, colony: 25, partner: 15, partnerCap: 30, declared: 25, fleet: 10, rival: 10 },
    fleetMinShips: 20,
    fleetPresence: 25,
  },
  economy: {
    moneyScale: 0.25,
    taxRate: { low: 0.08, medium: 0.12, high: 0.16 },
    tariffRate: { low: 0.02, medium: 0.04, high: 0.06, closed: 0.01 },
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
    /** spec 0.10.0 pib-15: with the GDP, the debt limit is this share of the GDP the state reaches (GDP × collectReach);
     *  0,035 is the median of the 1840 limits of 5 years of income */
    debtLimitGdp: 0.028,
    /** renegotiation with the bankers (spec 0.4.2 § 2) [AJUSTÁVEL] */
    renegotiateCooldown: 60,
    renegotiateRateCut: 0.02,
    renegotiateRateMonths: 120,
    renegotiatePrestige: 5,
    commissionWriteOff: 0.25,
    commissionMonths: 60,
    commissionPrestige: 10,
    interestMin: 0.04,
    interestMax: 0.12,
    highTaxUnrestMonths: 24,
    crisisSeeds: [1847, 1857, 1873, 1890, 1907],
    crisisJitterYears: 3,
    crisisIncomePenalty: 0.2,
    crisisMonths: 24,
    /** spec 0.9.0 § 7.3: production per inhabitant, calibrated so world output stays near 0.8.2's with historical population */
    productionPerHead: 1.1,
    /** recruits per inhabitant (ai.ts military), same purpose */
    manpowerPerHead: 0.0145,
    investCost: { railway: 30, industry: 40, schools: 15, fortress: 25, port: 25, university: 45, barracks: 30, arsenal: 90, naval_base: 70, police: 20, mine: 35 },
    investMonths: { railway: 18, industry: 24, schools: 12, fortress: 18, port: 15, university: 30, barracks: 15, arsenal: 30, naval_base: 24, police: 12, mine: 18 },
    autoInvestShare: 0.45,
    // ---- spec 0.5.0 § 3 (economy flows) [AJUSTÁVEL]
    /** the player's own amortization (setting autoRepay): above this many months of income, down to `autoRepayKeepMonths` */
    autoRepayAboveMonths: 12,
    autoRepayKeepMonths: 6,
    /** after a repudiation: no credit for this long, and the defaulter's mark (rate ×defaultRateFactor) lasts this long */
    defaultNoCreditMonths: 60,
    defaultMemoryMonths: 240,
    defaultRateFactor: 1.4,
    /** the forced commission (restructuring) sits on the customs this long */
    restructuringCommissionMonths: 120,
    /** cancelling works gives back this share of what was still to spend */
    cancelRefund: 0.5,
    /** full mode: infrastructure / industry priority High costs this per month and makes works of the type faster
     *  and cheaper; Minimal saves half of it and slows them */
    prioAllot: 2,
    prioFastFactor: 0.75,
    prioCheapFactor: 0.85,
    prioSlowFactor: 1.25,
  },
  /** parliaments, elections and cabinets (docs/03 § 3.6) */
  parliament: {
    /** seats ∝ votes^k (districts favour the largest parties) */
    seatExponent: 1.3,
    /** months between elections */
    interval: { constitutional_monarchy: 60, parliamentary_monarchy: 48, republic: 48, confederation: 48 },
    /** an early election needs this many months since the last */
    dissolveAfterMonths: 12,
    dissolveStability: -3,
    /** the crown may dismiss a cabinet (constitutional monarchy) this often, at this cost */
    dismissCooldownMonths: 24,
    dismissStability: -3,
    /** official candidates: months of income, vote multiplier, legitimacy lost (constitutional / parliamentary) */
    backMonthsOfIncome: 3,
    backBoost: 1.25,
    backLegitimacy: { constitutional: -3, parliamentary: -6 },
    /** monthly chance that a minority cabinet falls (+ more in a crisis of stability) */
    minorityFall: 0.04,
    unstableFall: 0.04,
    /** a movement whose party sits in the cabinet calms down by this much */
    representation: 8,
    /** stability from the cabinet's majority */
    stability: { strong: 3, majority: 1, minority: -4 },
    /** a choice of government left unanswered resolves after this many months */
    formationExpiry: 4,
  },
  /** interest groups, parties and the agenda (docs/03 § 3.7) */
  factions: {
    /** groups move this fraction toward their economic share each January */
    cloutRate: 0.25,
    /** approval moves this fraction toward its target each month */
    approvalRate: 0.05,
    /** approval target: base, minus this × the weighted distance of the laws from the ideals (0..1) */
    approvalBase: 35,
    approvalLaws: 90,
    /** immediate approval change per point of a law's score when it moves */
    lawJolt: 10,
    /** a law change worth this much or less to a governing party (or the court) is vetoed */
    veto: -1.2,
    /** the government demands a law change worth more than this */
    demandMin: 0.35,
    /** spec 0.11.0 cap-1: no political capital; each gesture waits this many months on the same target */
    waits: { deal: 6, ban: 12 },
    unbanLegitimacy: -2,
    /** the crown dismisses a cabinet / dissolves the chamber (on top of the stability they cost) */
    cabinetLegitimacy: -4,
    cabinetLeavingTrust: -10,
    dissolveLegitimacy: -3,
    /** the vetoed war decreed: legitimacy, and the circle's (or the vetoing party's) mood */
    warDecreeLegitimacy: -6,
    warDecreeMood: -15,
    /** a conspiracy bought off by conceding the law it wants */
    concedeLegitimacy: -4,
    /** a party under this vote share in two elections in a row dissolves */
    partySurvival: 0.04,
    /** a group type with this much clout and this approval or less, unrepresented, founds a party */
    birthClout: 8,
    birthApproval: -20,
    /** conspiracies at court: approval below, clout at least, monthly chance (spec 0.5.0 pol-7/pol-8: from −50/20/1%,
     *  under which no court group ever conspired in 20 simulated years) */
    conspiracyApproval: -30,
    conspiracyClout: 10,
    conspiracyChance: 0.03,
    /** foreign policy: war exhaustion multiplier by level; conscription: manpower multiplier by level */
    exhaustionByForeign: [1, 1, 0.85, 0.7],
    manpowerByConscription: [0.7, 1, 1.2, 1.4],
    /** stability from neutrality */
    neutralStability: 3,
  },
  /** spec 0.17.0 Parte A: living parties [AJUSTÁVEL] */
  parties: {
    /** discipline = disciplineMax × cohesion / 100 (par-5), for the cabinet's parties on the government's bills */
    disciplineMax: 40,
    cohesionStart: 70,
    /** the hard wing: share at founding (by how far the family is from the centre), and how much more it cares */
    hardMin: 0.2,
    hardMax: 0.5,
    hardWeight: 1.25,
    /** par-4: cohesion */
    cohesion: { againstPlatform: -8, rebellion: -4, coalitionOpposite: -3, wearAfterYears: 8, wear: -2, badElection: -10, badElectionLoss: 0.3, goodElection: 5, opposition: 3 },
    /** par-4: split under this cohesion, monthly chance; the party left behind */
    split: { below: 25, chance: 0.2, keepCohesion: 60, keepHard: 0.15, newCohesion: 70, newHard: 0.3, trust: -10 },
    /** par-4: merger of two small parties of one family */
    merge: { eachBelow: 12, togetherAbove: 15, chance: 0.1 },
    /** par-3: the leader's term on the government's bills ((50 − loyalty) / 50 × this), noise ±temper / this */
    leaderTerm: 15,
    temperNoise: 10,
    leaderChallenge: { below: 40, chance: 0.05 },
    leaderDefeats: 2,
    /** par-5: a rebellion costs the party's trust in the government */
    rebelTrust: -2,
    /** par-6: a bill whose value to the preferred party is at most this warns; the break chance formula's factor */
    warnValue: -0.6,
    breakFactor: 40,
    breakTrust: -10,
    /** a party that broke with the government sits in no cabinet for this many months */
    breakMonths: 24,
    force: { trust: -15, cohesion: -8 },
    /** par-2: the yearly review */
    review: { maxLaws: 2, follow: 0.25, strongerNeighbour: 1.5, hostile: -30, invadedYears: 20, lostLandYears: 30 },
    /** par-1: initial affinities */
    affinity: { religion: 8, culture: 10, family: 6, rival: -15, lostLand: -20, protector: 10, invaded: -20, max: 4, cap: 30 },
  },
  /** spec 0.17.0 Parte B: the government that weighs [AJUSTÁVEL] */
  government: {
    /** gov-1: the program's fit: ±this on administrative efficiency; misaligned from this many steps */
    efficiency: 0.05,
    misalignedSteps: 3,
    investorsIndustrial: 0.1,
    investorsAgrarian: 0.1,
    interestIndustrial: 0.005,
    ruralCalm: 5,
    exhaustionBelligerent: 0.1,
    exhaustionPacifist: 0.2,
    mobilization: 0.2,
    againstProgram: -5,
    /** gov-2: an affinity this strong bars a war (≥) or an alliance (≤ −); its share of the base relation, capped */
    affinityBlock: 15,
    affinityRelationCap: 15,
    /** gov-3: demands */
    demandMonths: 24,
    demandMetTrust: 10,
    demandMetCohesion: 5,
    demandMissedTrust: -15,
    demandMissedCohesion: -5,
    demandMissedGrudge: 10,
    leaveMissed: 2,
    leaveTrust: 30,
    leaveMonths: 3,
    /** gov-4: wear in power and the price of preferring */
    fatigueFrom: 4,
    fatiguePerYear: 0.02,
    fatigueFloor: 0.8,
    fatigueReset: 4,
    preferOpposedTrust: -10,
    preferOpposedGrudge: 5,
    abandonTrust: -10,
    abandonGrudge: 10,
    /** ai-2: the AI changes its backed party after this many years of wear; bans with association at most this */
    aiChangeAfter: 10,
    aiBanAssociation: 1,
    aiBanGrudge: 10,
  },
  /** spec 0.17.0 Parte C: grudge and retaliation [AJUSTÁVEL] */
  grudge: {
    /** ran-1: a law moved against the ideal, per level; for it, per level; a group that cares this little ignores it */
    lawAgainst: 15,
    lawFor: 10,
    minWeight: 0.3,
    concedeBonus: 20,
    repressed: 25,
    banned: 25,
    purged: 30,
    /** −this a month while the group's mood is above 0 */
    decay: 1,
    /** ran-3 */
    concedeMonths: 3,
    buyMonths: [2, 4, 6],
    buyGrudge: 20,
    buyDelay: 6,
    buyOthers: 3,
    repressGrudge: 15,
    repressFail: 25,
    repressRelief: 5,
    /** ran-4: the pronunciamento */
    coupLegitimacy: 50,
    coupStability: -20,
    coupNoElections: 24,
  },
  /** spec 0.17.0 Parte C2: deals without the AI [AJUSTÁVEL] */
  deals: {
    maxOffers: 3,
    /** a promise is worth × this for each point of credibility lost */
    promiseLoss: 0.7,
    amnesty: 18,
    amnestyGrudge: 15,
    regionalMonths: [1, 3, 6],
    regionalPerMonth: 4,
    swap: 12,
    swapLean: 25,
    head: 22,
    cabinetDiscount: 0.15,
    brokenTrust: -20,
    brokenCohesion: -5,
    brokenGrudge: 25,
  },
  /** spec 0.17.0 Parte D: the engine's internal events [AJUSTÁVEL] */
  internalEvents: {
    /** evi-1: a motion after a lost majority, or after this many government bills fail within `failedWindow` months */
    failedBills: 2,
    failedWindow: 12,
    motionCooldown: 12,
    dissolveMonths: 3,
    dissolveLegitimacy: -3,
    crownLegitimacy: -8,
    crownMonths: 12,
    /** evi-2: a ministry for the partner */
    ministryTrust: 20,
    meetTrust: 10,
    /** evi-3: the warning before the government party splits */
    moderateCohesion: 15,
    hardCohesion: 50,
    /** evi-5: an attempt a month with a radical movement this strong and a group this angry */
    attemptChance: 0.01,
    attemptMovement: 50,
    attemptGrudge: 70,
    attemptDeath: 0.35,
    exceptionMonths: 12,
    exceptionGrudge: 20,
    /** evi-6: a scandal a year per corrupt or ambitious minister */
    scandalChance: 0.02,
    dismissTrust: -10,
    hushCost: 0.5,
    hushExposed: 0.3,
    defendLegitimacy: -5,
    defendOpposition: 0.03,
  },
  /** rail network (docs/03 § 2.7) */
  railways: {
    /** infrastructure level that counts as having railways */
    level: 2,
    /** production bonus of a connected province: base + per connected province, up to max */
    productionBase: 0.04,
    productionPerProvince: 0.01,
    productionMax: 0.12,
    /** war supply bonus when the provinces behind a front are on the network */
    supply: 0.08,
    /** unrest target of a connected province (the state reaches it) */
    unrest: -2,
  },
  /** private investment offers (docs/03 § 2.6) */
  /** spec 0.10.1 rec-3: the mines the state opens — each level adds this share of extraction, up to `max` [AJUSTÁVEL] */
  mines: { perLevel: 0.2, max: 3 },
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
    // ---- spec 0.5.0 eco-6: concessions (mines, national bank, telegraph, shipping company) [AJUSTÁVEL]
    /** chance that a drawn offer is a concession, when one fits */
    concessionChance: 0.35,
    /** concessions last this long */
    concessionYears: 15,
    /** mines: production of the province ×(1 + miningBoost); this share of the gain goes to the investor; influence gained */
    miningBoost: 0.4,
    miningProfitShare: 0.25,
    miningInfluence: 10,
    /** national bank: interest −bankRateCut (permanent); the treasury subscribes bankShareMonths of income; landed humor */
    bankRateCut: 0.005,
    bankShareMonths: 2,
    bankLandedMood: -6,
    /** telegraph: research ×(1 + telegraphResearch), front supply +telegraphSupply; cost in months of income */
    telegraphResearch: 0.06,
    telegraphSupply: 0.04,
    telegraphShareMonths: 1.5,
    telegraphMonths: 12,
    /** shipping company: customs ×(1 + shippingTariff), colonial income ×(1 + shippingColonyIncome); a mail subsidy
     *  per month (share of income) */
    shippingTariff: 0.15,
    shippingColonyIncome: 0.25,
    shippingSubsidyShare: 0.01,
    shippingShareMonths: 1,
  },
  politics: {
    /** a movement this weak for this many months in a row dissolves (docs/specs/0.4.2 § 4) [AJUSTÁVEL] */
    movementDissolveBelow: 10,
    movementDissolveMonths: 12,
    /** a victorious revolution's base groups are in power: humor bonus and how long it lasts (spec 0.5.0 bug-1) [AJUSTÁVEL] */
    victoryMood: 15,
    victoryMoodMonths: 60,
    /** a dispersed movement returns (at the threshold's strength) after this long, if what it tends to is this high */
    movementReviveAfter: 60,
    movementReviveTarget: 30,
    /** a successful repression lowers what the movement tends to, for a while [AJUSTÁVEL] */
    repressTargetShift: -8,
    repressTargetMonths: 24,
    /** spec 0.11.0 pau-1..pau-5, mov-1: bills debated month by month [AJUSTÁVEL] */
    bills: {
      max: 2,
      months: { law: 3, regime: 6, small: 3, medium: 6, large: 9 },
      extendMonths: 3,
      extendLegitimacy: -2,
      /** lean −100..100: a law's value to the platform × this; a free bill's stance × stanceLean */
      lawLean: 60,
      stanceLean: 35,
      /** the government's parties (or the circle) for its own bill, unless they start at or under the floor */
      discipline: 60,
      disciplineFloor: -72,
      pledge: 50,
      /** the base groups' approval of the government ÷ this */
      approvalDiv: 4,
      /** a movement of the party's family pushes it by its strength ÷ this */
      movementDiv: 5,
      /** the lean moves this share of the way to its target each month; the month's noise ±this */
      drift: 0.3,
      noise: 6,
      /** shown as yes/no beyond ±this; undecided in between (the final vote goes by the sign) */
      undecided: 15,
      /** at court the circle of power weighs this much more */
      circleWeight: 2,
      courtMinClout: 5,
      campaigns: { speeches: 10, speechesUndecided: 15, speechesCost: 0.5, patronage: 25, patronageCost: 1, patronageOthers: -5, crown: 15, crownLegitimacy: -3, movementFamily: 10, movementOpposite: -5 },
      /** a group with stance ±2 (or ±1 and clout ≥ groupCampaignClout) campaigns with this chance a month, once a bill */
      groupCampaignChance: 0.4,
      /** the AI imposes a failed bill under a constitutional crown only with this much legitimacy */
      aiImposeLegitimacy: 50,
      /** a brilliant ruler or head of government: the government's campaigns × this */
      brilliantCampaign: 1.2,
      groupCampaignClout: 15,
      groupCampaign: 8,
      groupCampaignBase: 0.4,
      veto: { legitimacy: -4, trust: -10, override: 0.6, overrideLegitimacy: -4 },
      impose: { courtLegitimacy: -6, courtApproval: -20, crownLegitimacy: -10, crownTrust: -20 },
      failedGovStability: -2,
      /** months before a failed or vetoed bill's law can return (0.17.2: 16) */
      cooldown: 16,
      /** a free bill's groups take ±this approval per point of stance when it becomes law */
      stanceApproval: 6,
      /** a free bill's effect caps × this, by size */
      capScale: { small: 0.5, medium: 1, large: 1.5 },
    },
    /** spec 0.17.0 leg-4: the AI's yearly chance to move one of the new law groups, and the least value it moves for */
    aiNewLawChance: 0.25,
    aiNewLawMin: 0.3,
    /** spec 0.11.0 mov-1: the government supports a movement [AJUSTÁVEL] */
    support: { costMonths: 1, strength: 5, target: 8, months: 24, radicalism: -10, legitimacyFit: 2, legitimacyMisfit: -3, opposedApproval: -5, cooldown: 12 },
    stabilityRecovery: 2,
    contagion: 15,
    revoltStrength: 60,
    revoltStrengthAbsolute: 80,
    revoltChancePerMonth: 0.08,
    reformVote: 0.5,
    movementDrift: 0.6,
    movementCooldownMonths: 72,
    /** after any civil war, every movement of that state waits this long before rising */
    aftermathMonths: 36,
  },
  /** internal politics, spec 0.5.0 § 4 [AJUSTÁVEL] */
  /** spec 0.12.0: the government's orders and programs (the Session) [AJUSTÁVEL] */
  orders: {
    /** a garrison costs the army's upkeep × this; it lowers the dependency's satisfaction target and calms it */
    garrisonUpkeep: 1.2,
    garrisonSatisfactionPerK: 0.5,
    garrisonSatisfactionMax: 15,
    garrisonUnrestPerK: 0.05,
    garrisonUnrestMax: 1,
    garrisonRiseFactor: 0.5,
    /** an order costs its weight × this, in months of income (a program: per month) */
    costPerWeight: 0.06,
    /** a program's monthly effects are capped at this share of the Director's caps */
    programCapShare: 0.25,
    maxPrograms: 3,
    actionsPerMonth: 2,
    programMonths: { min: 6, max: 240 },
    /** efficacy: own state 0.5 + 0.5 × capacity; a dependency × its rung */
    rungEfficacy: { vassal: 0.8, protectorate: 0.7, protected: 0.5, company: 0.5, dominion: 0 },
    /** the dependency's satisfaction lost per unit of weight (× 2 when it touches its government), by rung */
    subjectSatisfactionPerWeight: { vassal: 0.6, protectorate: 0.8, protected: 1.2, company: 1.2, dominion: 2 },
    subjectGovernmentFactor: 2,
    /** a forced culture or religion shift against the majority: unrest per point of share, movement strength, infamy per weight */
    forcedUnrestPerShare: 150,
    forcedMovement: 40,
    forcedInfamyPerWeight: 0.15,
    forcedRelations: -8,
    /** settlement on another people: unrest per thousand settlers */
    settleUnrestPerK: 0.4,
    /** the clergy of the state religion that loses ground */
    clergyLoss: -8,
    /** a group made weaker also loses this much mood with the government, per point lost */
    groupMoodPerClout: 1.5,
    partyTrustLoss: -3,
    /** an order against the ruling ideology */
    ideologyLegitimacy: -3,
  },
  internal: {
    /** pol-6: a movement may rise above revoltStrength only when stability is below this; a crisis lowers the bar and multiplies the chance */
    revoltStability: 10,
    crisisRevoltDrop: 10,
    crisisRevoltFactor: 2.2,
    /** a parliamentary regime concedes to a reformist movement this often when the revolt draw comes */
    concedeChance: 0.6,
    concedeCooldown: 36,
    /** pol-1: recognizing a culture */
    acceptLegitimacy: -7,
    acceptHumor: -6,
    /** what a recognized minority culture takes off its movement's target (besides the +10 of not being accepted) */
    acceptedRelief: 10,
    /** each level of regional autonomy takes this much off a national movement's target */
    autonomyRelief: 7,
    /** pol-3: legitimacy parts; the head of government's competence (court and cabinet) */
    legitimacyCoherence: 20,
    legitimacyRuler: 4,
    legitimacyHog: 1.5,
    legitimacyDefeat: -10,
    legitimacyRegency: -5,
    ideologyLegitimacy: -4,
    ideologyCooldown: 24,
    /** pol-4: the preferred party's trust each January */
    preferredTrust: 1,
    /** pol-2: regime decisions */
    regimeLegitimacy: -5,
    regimeStability: -5,
    regimeCooldown: 60,
    republicMovement: 50,
    republicMilitary: -25,
    republicLegitimacy: -15,
    selfCoupMilitary: 10,
    selfCoupLegitimacy: -20,
    selfCoupRelations: -10,
    restoreStability: -5,
    /** pol-7: who conspires, how close the warning starts, the coup's odds, how long coup plotters stay in power */
    conspiracyWarn: 10,
    coupChance: 0.4,
    coupPowerMonths: 120,
    /** pol-8: the AI's answer to a conspiracy (weights), its will to decree past a court veto */
    aiConspiracy: { concede: 0.5, purge: 0.2, ignore: 0.3 },
    aiDecreeChance: 0.5,
    /** pol-9: the court */
    appointLegitimacy: -2,
    appointWait: 12,
    heirLegitimacy: -5,
    heirWait: 120,
    abdicateStability: -5,
    abdicateCooldown: 120,
    regencyAge: 18,
    crisisBuyMonths: 6,
    crisisRepressStrength: 15,
    crisisMarriageLegitimacy: 8,
    crisisMarriageRelations: 20,
    /** pol-11: the leader's mood (validated LLM output) moves the price of a deal, once per audience */
    moodPrice: { warm: -0.1, cordial: -0.05, neutral: 0, cold: 0.05, irritated: 0.1 },
    /** pol-12: lifting a repression */
    unrepressHumor: 10,
  },
  characters: {
    baseAnnualMortality: 0.005,
    mortalityDoublingYears: 9,
    historicalDeathFactor: 8,
  },
  /** spec 0.16.0 pet-1: petitions [AJUSTÁVEL] */
  petitions: {
    /** a month's chance of a new petition, while fewer than `open` are open */
    chance: 0.15,
    open: 3,
    months: 3,
    approval: -10,
    unrest: 25,
    povertyRise: 3,
    /** answers */
    grantApproval: 8,
    grantPoverty: 4,
    grantUnrest: 5,
    grantCostMonths: 2,
    grantEsteem: 2,
    receiveApproval: 2,
    fileApproval: 6,
    fileUnrest: 3,
    fileEsteem: 1,
  },
  /** spec 0.16.0 cen-1: a month of mass deaths (thousands) opens a scene [AJUSTÁVEL] */
  scenes: { deaths: 8 },
  /** spec 0.16.0 est-1..esc-1: the court — public esteem, the family, the agenda and the scandals [AJUSTÁVEL] */
  court: {
    /** families are generated for great powers, secondary powers and the player (the rest keep ruler and heir) */
    familyTiers: ['great_power', 'secondary'] as string[],
    esteemStep: 1,
    base: { absolute_monarchy: 52, constitutional_monarchy: 55, parliamentary_monarchy: 55, republic: 50, dictatorship: 45, theocracy: 55 } as Record<string, number>,
    /** war: per war won in the last 3 years, per war lost, and the exhaustion's weight */
    warWon: 6,
    warLost: 8,
    exhaustionDiv: 6,
    /** family: a married ruler, per living child (to a cap), the consort's own warmth */
    married: 3,
    perChild: 1.5,
    childrenMax: 4,
    noHeir: 9,
    /** poverty: (mean poverty − povertyFrom) ÷ povertyDiv */
    povertyFrom: 25,
    povertyDiv: 2,
    /** old or sick ruler */
    oldAge: 70,
    oldPenalty: 4,
    sickBelow: 30,
    sickPenalty: 3,
    /** what the esteem does */
    esteemHigh: 60,
    esteemLow: 30,
    /** parts of the legitimacy target (which moves 5% of the gap a month) */
    legitHigh: 6,
    legitLow: 10,
    movementUp: 0.5,
    groupDiv: 10,
    electionK: 0.002,
    /** fam-1: births, child deaths, the age a couple can have children, marriage */
    birthChance: 0.28,
    fertileFrom: 18,
    fertileAge: 42,
    childMortality: 0.06,
    childAge: 5,
    marriageAge: 18,
    marriedAtStart: 0.85,
    childrenMaxGen: 6,
    siblingsMax: 3,
    /** fam-2: a tie's baseline part and its weight in an audience */
    tieRelation: 12,
    tieAudience: 6,
    /** fam-3: a marriage's effects */
    marriageRelation: 15,
    otherReligion: 4,
    ownCulture: 3,
    sameDynastyFear: 6,
    /** esc-1: scandals */
    scandalChance: 0.035,
    scandalTraitMult: 2.5,
    hushCostMonths: 1,
    leakChance: 0.2,
    leakYears: 5,
    leakMult: 1.6,
    denyEsteem: 3,
    denyLeak: 0.1,
    admitEsteem: 6,
    scandalBase: 8,
    scandalMonths: 18,
    /** est-2: an agenda action every `agendaMonths` */
    agendaMonths: 3,
    /** how long a part of the esteem lasts by default */
    modMonths: 18,
  },
  diplomacy: {
    infamyDecay: 1,
    infamyNoCb: 15,
    infamyHostile: 50,
    infamyCongress: 75,
    truceMonths: 60,
    /** spec 0.19.0 tre-1: breaking a truce (declaring on a truce partner): infamy, stability, prestige and the relation */
    truceBreak: { infamy: 20, stability: 10, prestige: 10, relation: 30 },
    aiActionIntervalMonths: 3,
    /** a freed nation and its liberator: relations on release, baseline bonus (fading over 60 years to the floor) */
    liberatorRelation: 75,
    liberatorBaseline: 45,
    liberatorFloor: 15,
    actionThreshold: 10,
  },
  /** docs/11 §§ 5 and 7: interests, influence, spheres as protectorates, dependencies, diplomatic plays */
  spheres: {
    /** spec 0.10.0 § 9.7: the influence from relations, by the stake in the region (medium, high or critical) */
    mediumStakeGain: 1.4,
    highStakeGain: 1.7,
    interestPrestige: 5,
    interestMatureMonths: 6,
    /** influence: monthly gain from relations (per 50 points), treaties, trade, navy; monthly decay share */
    influenceFromRelations: 0.6,
    influenceFromTreaty: 0.8,
    influenceFromContract: 0.5,
    influenceFromNavy: 0.4,
    influenceDecay: 0.03,
    missionCost: 0.5,
    missionGain: 12,
    /** a sphere needs this much influence and no rival above `sphereRival` */
    sphereInfluence: 60,
    sphereRival: 40,
    credibilityBase: 60,
    credibilityIntervene: 10,
    credibilityAbandon: 25,
    /** share of the protector's power that deters an attacker, × credibility/100 */
    deterrence: 1,
    /** yearly chance a protected state leaves when unhappy */
    leaveChance: 0.25,
    /** satisfaction of dependencies: base, per autonomy level */
    satisfactionBase: { dominion: 75, company: 70, protected: 60, protectorate: 55, vassal: 50 },
    tributeByAutonomy: { dominion: 0, company: 0.2, protected: 0.12, protectorate: 0.1, vassal: 0.15 },
    /** spec 0.18.0 dep-1..dep-3: the overlord's duty to defend its dependencies [AJUSTÁVEL] */
    protection: {
      /** while at war: the satisfaction target falls by this × the share of the dependency an enemy occupies */
      occupied: 40,
      /** a war that ends with this share occupied at its worst, or with a province lost, is remembered as abandonment */
      abandonedLine: 0.5,
      /** the memory of abandonment: so much off the target, fading over so many months; and the grievance */
      memory: 30,
      memoryMonths: 120,
      grievance: 20,
      /** a war fought without losing ground (at worst under this share occupied, at least so many months) is remembered well */
      defendedLine: 0.1,
      defendedMinMonths: 3,
      defended: 8,
      defendedMonths: 60,
    },
  },
  /** spec 0.5.0 § 2: treaties, blocs and vassals [AJUSTÁVEL] */
  bonds: {
    /** an overlord's power counts this share of each vassal's own power (vas-3; 0.5 in the spec, calibrated so the
     * United Kingdom leads China in 1840: see docs/DECISIONS.md) */
    vassalPowerShare: 0.9,
    /** an AI vassal acts alone only when its war utility clears the usual bar by this much (vas-2) */
    disloyaltyBar: 40,
    disloyalRelations: 50,
    disloyalPrestige: 20,
    rebellionCbMonths: 24,
    /** the player overlord's answers to a disloyal vassal */
    demandRelations: 20,
    demandThirdRelations: 10,
    annexInfamy: 5,
    tolerancePrestige: 10,
    toleranceSatisfaction: 5,
    /** breaking a treaty (dip-1): relations with the partner, prestige for an alliance or guarantee, infamy for a pact */
    breakRelations: 15,
    breakPrestige: 5,
    breakNonAggressionInfamy: 3,
    /** spheres (dip-2) */
    leaveSphereRelations: 20,
    releaseCredibility: 5,
    releasePrestige: 5,
    /** freeing a vassal (dip-3): prestige lost, gratitude gained */
    independencePrestige: 10,
    independenceRelations: 25,
    /** a refused independence request below this satisfaction becomes a war of independence (dip-3) */
    independenceWarSatisfaction: 10,
    /** answering a proposal (dip-4) */
    refuseRelations: 8,
    ignoreRelations: 5,
    /** foreign agents (dip-12): casus belli months; months a funder that heeds a protest keeps away */
    subversionCbMonths: 24,
    protestStopMonths: 36,
  },
  plays: {
    months: 3,
    /** attacker backs down below this odds ratio at the deadline; target yields above `yieldRatio` */
    backDownRatio: 0.95,
    yieldRatio: 2.3,
    backDownPrestige: 10,
    yieldPrestige: 8,
    /** an AI target with no backing yields at once above this ratio */
    yieldAtOnceRatio: 3.5,
    /** months of no new offensive play after a peace won/lost as aggressor */
    cooldownMonths: 24,
    /** regional share that triggers the counterweight (docs/11 § 5.5) */
    counterweightShare: 0.35,
    /** extra infamy for attacking a sovereign state without a demand first ("Atacar sem aviso") */
    surpriseInfamy: 5,
  },
  war: {
    /** spec 0.12.1 fra-2: an ally's front weighs this much against one's own (by the enemy's strength) */
    allySupportWeight: 0.6,
    /** spec 0.12.1 fra-2: to an ally's port the fleet carries this many times what it lands on a hostile coast */
    allySeaLift: 4,
    /** spec 0.12.1 tet-1: thousands of soldiers a side fits per province on the line, and the rails' bonus */
    /** spec 0.19.1 rot-1: how many provinces of the side's territory a land route to a theater may cross */
    landRouteHops: 25,
    frontPerProvince: 50,
    frontRailBonus: 0.5,
    noise: 0.2,
    maxMonths: 72,
    exhaustionPerMonth: 0.7,
    mobilizeBonus: 0.5,
    mobilizeMonths: 12,
    peaceCost: { province: 2, liberate: 25, vassalize: 40, humiliate: 10, indemnity: 10, reform: 15, debt_transfer: 10 },
    hardPeace: 60,
    /** taking a nation's heartland (its own culture) costs this much more war score and infamy */
    heartlandCost: 1.5,
    /** a conqueror with this much infamy draws great powers into its victims' defence (balance of power) */
    balanceInfamy: 25,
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
    /** spec 0.18.0 tea-1: a theater with fewer line provinces (both sides) joins the bigger neighbour */
    theaterMinProvinces: 4,
    /** tea-7: months without a line before a theater closes */
    theaterCloseMonths: 2,
    /** tea-2: ports a landing aims at, the army share it may carry, and what a failed landing loses */
    landingTargets: 2,
    landingArmyShare: 0.35,
    landingFailLoss: 0.3,
    /** tea-4: the relation an AI ally needs to give (or grant) the command, and the unified command bonus */
    commandRelation: 30,
    unifiedCommand: 0.1,
    /** spec 0.19.3 gen-1/gen-2: generals — how many a state keeps by tier, the yearly chance of a new one (more at war
     *  and with a general staff), and the chance a commander's victory teaches him (+1 military, up to 6) */
    generals: { target: { great_power: 3, secondary: 2, minor: 1, insurgent: 0 } as Record<string, number>, minArmy: 20, chance: 0.45, warChance: 0.25, staffChance: 0.15, battleGain: 0.15 },
    /** tea-5: Apoiar — force and own losses */
    supportForce: 0.9,
    supportLosses: 0.6,
    /** min-1: share of the army the War minister keeps in reserve */
    reserveShare: 0.12,
    /** min-3: the AI lands with a reserve this many times the defenders of the port's region */
    landingReserve: 2,
  },
  /** spec 0.18.0 § 6: peace with each enemy [AJUSTÁVEL] */
  peace: {
    /** spec 0.19.0 paz-14: a member signed in by its leader against its will: the relation it loses with that leader */
    draggedRelation: 15,
    /** paz-3: below this will, each point of will lost adds willWeight to what the enemy cedes */
    willPivot: 70,
    willWeight: 1,
    /** paz-4 */
    unoccupiedMult: 1.5,
    heartlandMult: 1.25,
    indemnityYears: 5,
    humiliate: 10,
    vassalize: 60,
    vassalizeUnoccupied: 40,
    reform: 15,
    /** paz-7: relation lost with an ally whose ask was left out */
    askDroppedRelation: 15,
    /** paz-10: an enemy proposes on its own below this will, at most every offerCooldown months */
    offerWill: 45,
    offerCooldown: 4,
    /** paz-11 */
    noContactMonths: 3,
    exhaustionRepeat: 12,
    memberLeaveWill: 10,
  },
  /** spec 0.5.0 § 1 (war and peace flows) [AJUSTÁVEL] */
  warFlow: {
    /** spec 0.10.0 gue-7: how far the peace audience may move the envoy, in war score */
    talksShift: 5,
    /** war-4: an AI demander accepts an indemnity instead below this odds ratio */
    compromiseRatio: 1.5,
    /** war-5: rebels negotiate while their war score is at most this */
    civilTalkScore: 10,
    /** war-5: amnesty: movement strength and legitimacy lost */
    amnestyStrength: 15,
    amnestyLegitimacy: 5,
    /** war-5: conceding the movement's goal deflates it this much */
    concedeStrength: 25,
    /** war-6: months a great power waits after its ultimatum before it joins */
    ultimatumMonths: 3,
    /** war-6: the player intervening in someone else's war */
    interveneInfamy: 8,
    interveneRelations: 40,
    /** war-7: refusing a peace letter while losing by this much (or more) */
    refuseScore: 40,
    refuseStability: 3,
    refuseExhaustion: 4,
    /** war-7: capitulation when losing by this much with the capital occupied; "fight to the end" costs */
    capitulationScore: 60,
    fightStability: 10,
    fightLegitimacy: 8,
    /** war-7: the exhaustion peace follows the score above this */
    exhaustionTermsScore: 20,
    /** war-9: terms that fulfil the declared war goal cost this much of their price */
    goalDiscount: 0.75,
    /** usr-2: an offer is accepted when worth this share of the enemy's score (less when it is exhausted) */
    offerShare: 0.8,
    offerShareExhausted: 0.6,
  },
  /** spec 0.7.0 § 5: standing orders and the automatic budget */
  /** spec 0.8.0 § 4: the cabinet and the council [AJUSTÁVEL] */
  cabinet: {
    /** spec 0.10.0 min-5: the Foreign minister's gestures per month, and the margin over a treaty's threshold he keeps */
    foreignSlots: 2,
    allyKeepAbove: 65,
    loyaltyStart: 6,
    vetoLoyalty: 1,
    /** 0.17.2: months an option vetoed in the minutes stays off the council's table */
    vetoMonths: 12,
    arbitrateLoyalty: 2,
    approveLoyalty: 0.5,
    yearlyLoyalty: 1,
    resignBelow: 2,
    /** appointing, in political capital, by the distance from the head of government's party */
    appointCost: { same: 10, coalition: 15, none: 15, opposition: 30 },
    /** an opposition minister: trust lost by every cabinet party */
    oppositionTrust: 10,
    /** without a chamber the court reacts: legitimacy = capital cost / this */
    courtLegitimacyDiv: 5,
    /** the minister's party: trust while in office, per successful item, and lost on dismissal */
    inOfficeTrust: 3,
    successTrust: 1,
    dismissTrust: 8,
    /** spare candidates kept per cabinet */
    spares: 3,
    /** the reserve the cabinet never spends below without permission to borrow: months of expenses */
    reserveMonths: 3,
    /** the rule (no LLM): a portfolio acts only when the option's score reaches this */
    ruleThreshold: 35,
    /** misjudgement by competence 1..5: ± share of the value */
    noise: [0.4, 0.3, 0.2, 0.12, 0.05],
    maxDisputes: 1,
    /** a cut wish becomes a dispute only when its score passes the bar by this much */
    disputeMargin: 15,
    maxDirectives: 3,
    /** an autonomous minister never represses a movement this radical without an order */
    repressMaxRadicalism: 70,
    recordKeep: 40,
    /** conviction and directives: score shifts */
    convictionShift: 15,
    directiveShift: 25,
    pathShift: 15,
  },
  /** spec 0.9.0: population — births and deaths, poverty, migration, assimilation [AJUSTÁVEL], calibrated by autorun to the
   *  1914 targets of docs/specs/0.9.0-populacao.md § 7.1 */
  population: {
    /** yearly rates: natality falls with literacy and industry; low density (a frontier) raises it */
    birthBase: 0.038,
    birthLiteracy: 0.006,
    birthIndustry: 0.0012,
    birthFrontier: 0.016,
    frontierDensity: 0.03,
    /** the tropical frontier (plantation, fever) keeps this share of the bonus */
    frontierTropical: 0.5,
    birthLowTax: 0.001,
    /** mortality falls with development (up to devCap) and the health techs; war, occupation and poverty raise it */
    deathBase: 0.036,
    deathPerDev: 0.0014,
    deathDevCap: 15,
    deathWar: 0.004,
    deathOccupied: 0.02,
    /** × (poverty − 20) / 80 */
    deathPoverty: 0.06,
    /** × the health techs' unlocks.population */
    healthTech: 1,
    deathFloor: 0.013,
    /** per-culture natality offsets (France's early fertility decline) */
    birthCulture: { french: -0.012 } as Record<string, number>,
    noise: 0.25,
    /** poverty target parts */
    povertyBase: 18,
    /** people per area a development level supports before the countryside runs out of land */
    densityPerDev: 0.008,
    /** the land feeds at least this × its 1840 density */
    capacityAt1840: 0.65,
    povertyLandless: 40,
    povertyLandlessCap: 2,
    povertyTax: { low: -3, medium: 2, high: 8 } as Record<string, number>,
    povertyWar: 6,
    povertyOccupied: 12,
    /** interest above debtShare of revenue */
    povertyDebt: 5,
    povertyDebtShare: 0.2,
    povertyIndustry: 3,
    povertyIndustryCap: 15,
    povertyRail: 6,
    povertyLabor: 3,
    povertyRelief: 8,
    povertyReliefFrom: 30,
    /** yearly move toward the target */
    povertyDrift: 0.25,
    /** effects above povertyEffectFrom */
    povertyEffectFrom: 40,
    productionPerPoverty: 0.002,
    unrestPerPoverty: 0.15,
    socialistPerPoverty: 0.2,
    /** emigration: max yearly share from poverty, the unrest term, persecuted minorities */
    emigrationMax: 0.0037,
    emigrationPovertyFrom: 18,
    emigrationPovertySpan: 60,
    emigrationUnrest: 0.002,
    emigrationPersecuted: 0.004,
    emigrationRestricted: 0.5,
    /** the share of emigration in 1840 and the year it reaches 1 (steam and railways) */
    emigrationEra: [0.5, 1880] as [number, number],
    destinations: 5,
    /** distance at which the pull halves: from..to over 1840..1880 */
    distance: [3000, 12000] as [number, number],
    immigrationLaw: [0.1, 0.5, 1],
    /** the pull of a destination: wage^wageExp × (1 + landWeight × free land) × size (millions^destSizeExp, ≤ cap) */
    wageExp: 1,
    landWeight: 4,
    /** a crowded destination (Belgium) pulls less: ÷ (1 + density / crowdDensity) */
    crowdDensity: 0.05,
    /** cultural groups that share a language for the emigrant (the Yankee speaks English) */
    groupAlias: { american: 'germanic' } as Record<string, string>,
    destSizeExp: 0.3,
    destSizeCap: 6,
    /** emigrants from outside the tropics pull × tropicalPull toward tropical lands; the map's equator and tropic (y) */
    tropicalPull: 0.2,
    equatorY: 9900,
    tropicY: 2820,
    sameGroup: 2,
    sameReligion: 1.15,
    sameRealm: 1.5,
    minDestination: 300,
    arrivalProvinces: 5,
    /** spec 0.13.0: the immigration preference, the focus provinces, the spread of arrivals and the tension [AJUSTÁVEL] */
    /** pop-6: the states whose law starts with emigration closed (content data, kept here since 0.9.0) */
    closedEmigration: ['RUS', 'OTT', 'CHN', 'JAP', 'KOR'] as string[],
    policy: {
      preferBonus: 1.5,
      preferOthers: 0.1,
      preferWaitMonths: 24,
      /** imi-6: at most this many countries in the list; the default list weighs language and faith (and the old metropole) */
      preferMax: 5,
      tieGroup: 4,
      tieReligion: 2,
      tieMetropole: 4,
      /** imi-7: focus regions */
      maxFocus: 2,
      focusArrival: 4,
      focusPull: 1.15,
      /** each focus costs this share of the month's income */
      focusCost: 0.01,
      /** a province takes at most this share of its population in immigrants a year */
      intakeCap: 0.025,
      tensionFrom: 0.35,
      tensionUnrest: 40,
      enclaveMin: 0.3,
      /** imi-5: emigration of the literate (letters home, cheap passages), from this literacy up, at most this a year */
      networkLiteracyFrom: 0.1,
      networkEmigration: 0.005,
      /** imi-8: the immigration treaty — its term, the monthly subsidy (share of the destination's income), the pull, and
       *  the extra emigration of the origin's provinces poorer than treatyPovertyFrom */
      treatyYears: 10,
      treatySubsidy: 0.02,
      treatyPull: 2,
      treatyEmigration: 0.002,
      treatyPovertyFrom: 25,
    },
    /** spec 0.15.0 pur-1..pur-5: the purpose of a focus region or a treaty [AJUSTÁVEL] */
    purpose: {
      /** labour shortage = clamp(laborK × log2(value per head ÷ the world's median), 0, laborMax) */
      laborK: 0.15,
      laborMax: 0.6,
      /** Mão de obra: arrival weight × (1 + laborPull × shortage); contracts; births and tension of the contracted */
      laborPull: 3,
      laborBirth: 0.4,
      laborTension: 1.5,
      contractYears: 5,
      contractReturn: 0.35,
      /** monthly income for the origin, per thousand of its contract workers abroad */
      remittance: 0.004,
      /** Técnicos: arrival weight × techArrivals × (1 + industry); focus cost × techCost; the stock decays */
      techArrivals: 0.2,
      techCost: 3,
      techTension: 0.5,
      techDecay: 0.05,
      /** at techFull thousand technicians per million people, the research speed and the industry gain their max */
      techFull: 2,
      techResearchMax: 0.15,
      techIndustryMax: 0.05,
      /** the origin's answer to a treaty, by purpose */
      treatySettle: 4,
      treatyLabor: 8,
      treatyTech: 18,
      /** the AI picks Mão de obra above this shortage */
      aiLaborFrom: 0.25,
    },
    /** assimilation of the immigrant share, per year */
    assimilateBase: 0.015,
    assimilateEducation: 0.03,
    assimilateTolerance: 0.02,
    assimilateAccepted: 0.03,
    /** rural exodus: max yearly share from poor agrarian provinces to industrial ones */
    internalMax: 0.005,
    internalPovertyFrom: 40,
    internalIndustry: 2,
    /** poor relief: monthly cost as a share of tax and tariff revenue (× average poverty / 40, 0.5..1.5); legitimacy */
    reliefShare: 0.06,
    reliefLegitimacy: 2,
    restrictedUnrest: 5,
    historyYears: 80,
  },
  /** spec 0.8.0 paz-1/paz-2: the peacetime works and the manoeuvres [AJUSTÁVEL] */
  peaceWorks: {
    /** target unrest of the province per barracks level, and the state's manpower per barracks level (capped) */
    barracksUnrest: 2,
    barracksManpowerPer: 0.01,
    barracksManpowerMax: 0.08,
    barracksMax: 2,
    /** the arsenal: one per state, in a province with industry ≥ arsenalIndustry; army quality target + */
    arsenalIndustry: 3,
    arsenalQuality: 4,
    /** naval bases (at most navalBaseMax): navy quality target and transport capacity per base */
    navalBaseMax: 2,
    navalBaseQuality: 3,
    navalBaseTransport: 0.15,
    /** Guarda Civil: target unrest of the province; repression of a movement whose support is mostly policed */
    policeUnrest: 3,
    policeShare: 0.5,
    policeRepressChance: 0.1,
    policeRepressLegitimacy: 0.5,
    /** the AI draws them in autoInvest with low weights: base + per priority level (army or navy) */
    aiBarracks: [0.1, 0.15],
    aiArsenal: [0.05, 0.1],
    aiNavalBase: [0.05, 0.15],
    aiPolice: 0.1,
    aiPoliceUnrest: 20,
    /** paz-2: yearly manoeuvres at peace (player only): cost and army quality */
    maneuversCost: 12,
    maneuversQuality: 1.5,
    maneuversCapitalCost: 4,
    maneuversCapitalQuality: 0.5,
  },
  automation: {
    maxOrders: 6,
    /** a standing subsidy leaves at least this many months of expenses in the treasury */
    reserveMonths: 3,
    /** a deficit acts when the treasury lasts fewer months than this */
    deficitMonths: 6,
    /** the tax rises only above this stability; falls for relief below reliefStability */
    taxStability: -20,
    reliefStability: 30,
    /** a surplus above this share of income, with this many months of income saved */
    surplusShare: 0.15,
    surplusMonths: 12,
    economyLog: 5,
  },
  /** spec 0.7.0 § 2: commitments */
  commitments: {
    maxClauses: 3,
    maxPerPair: 4,
    defaultMonths: 240,
    maxMonths: 360,
    /** a broken commitment: the other side remembers it */
    breakGrievance: 10,
    breakGrievanceMonths: 120,
    /** a commitment kept to its end */
    keptRelations: 10,
    /** ended commitments kept in the record */
    keepEnded: 40,
  },
  /** spec 0.7.0 § 1: wrongs remembered in proportion to what was taken (rel-1..rel-8) */
  grievance: {
    /** the most all of a pair's grievances lower its baseline */
    cap: 60,
    /** a peace term leaves this share of its war-score cost, for peaceMonths */
    peacePerCost: 0.6,
    peaceMonths: 360,
    /** a declaration: without casus belli, with one */
    warNoCb: 15,
    warNoCbMonths: 240,
    warCb: 5,
    warCbMonths: 120,
    /** the relation a declaration costs with the attacked, without and with a casus belli */
    warRelationNoCb: 50,
    warRelationCb: 30,
    /** the victim's allies and guarantors toward the attacker */
    allyRelation: 15,
    /** a conceded demand costs this share of the equivalent peace (infamy and grievance) */
    demandShare: 0.75,
    /** lowering a subject's autonomy, per step */
    autonomyPerStep: 10,
    autonomyMonths: 180,
    autonomyRelation: 10,
    /** cores held by another: a lasting grievance while they are held */
    irredentaBase: 5,
    irredentaPerProvince: 2,
    irredentaCap: 25,
    /** each point of infamy gained lowers relations with the states that see it: others, great powers */
    infamySpill: 0.5,
    infamySpillGreat: 1,
    /** vassalizing costs infamy by the vassal's development */
    vassalizeInfamyPerDev: 0.3,
    vassalizeInfamyMin: 5,
    /** total annexation: base + per development point without the annexer's cores */
    annexInfamyBase: 20,
    annexInfamyPerDev: 0.6,
    /** a subject's satisfaction target: per point of tribute above the usual; a subject made by force */
    tributeSatisfaction: 0.5,
    coercedSatisfaction: 10,
    coercedMonths: 240,
  },
  /** spec 0.7.0 chn-1: state capacity (0..1) — how much of its people and output a state can tax and levy */
  capacity: {
    floor: 0.35,
    literacy: 0.3,
    /** literacy at which the literate part is full */
    literacyFull: 0.6,
    admin: 0.35,
    /** admin tech at which the admin part is full */
    adminFull: 1,
    /** above this population (millions) size costs capacity: × (1 − perDecade × log10(pop/from)), never under sizeMin */
    sizeFromM: 100,
    sizePerDecade: 1.1,
    sizeMin: 0.2,
    /** share of the size drag the rail network makes up when it reaches every province (by reach²) */
    railReach: 0.7,
    /** each modernizing decision taken (modernize_*), up to modernMax */
    modernPerDecision: 0.05,
    modernMax: 0.15,
    /** tax takes capacity in part: × (taxBase + (1 − taxBase) × capacity) */
    taxBase: 0.2,
    /** manpower and army quality take capacity in part: × (base + (1 − base) × capacity) */
    manpowerBase: 0.1,
    qualityBase: 0.4,
    /** chn-3: quality target lost while the banners decline (flag banner_decline) */
    bannerDecline: 25,
  },
  tech: { frontierPerYear: 0.078, diffusion: 0.07, ownGrowth: 0.05 },
  /** docs/11 § 8.1: points/month = (literate millions × literate + industry × industry + universities × university + base)
   * × education × government, × scale; cost by era (base techs first), military branch cheaper (it holds army and navy) */
  research: {
    /** the automatic choice takes a doctrine or ocean-steam tech this many years ahead of its turn */
    milestoneLead: 6,
    scale: 3,
    /** raw points are compressed (raw^compress): the leaders' lead stays real without leaving the rest a century behind */
    compress: 0.8,
    literate: 0.5,
    /** spec 0.7.0 chn-2: people (millions) counted in full; above, by the square root */
    literateFullM: 30,
    industry: 0.3,
    university: 2,
    /** what any state musters with no schools and no industry (scribes, a few officers trained abroad) */
    base: 0.25,
    /** a closed country cuts itself off from foreign science, not only from diffusion */
    isolatedPoints: 0.25,
    /** weight of a great power that is not a neighbour in a state's diffusion (contact, not proximity) */
    distantPower: 0.3,
    eraCost: [40, 80, 110, 150, 200, 260],
    militaryBranch: 0.6,
    /** researching ahead of a tech's base year costs (1 + years/earlyYears)² */
    earlyYears: 3.5,
    diffusionDiscount: 0.6,
    /** literacy at which a state absorbs foreign techniques fully; below it, proportionally (never under absorbMin) */
    absorbLiteracy: 0.35,
    absorbMin: 0.15,
    /** below this literacy every tech costs 1 + gap × learnPenalty */
    learnLiteracy: 0.5,
    learnPenalty: 5,
    learnMilitary: 0.3,
    /** a tech older than oldYears gets cheaper, down to oldMin of its cost after oldYears + oldSpan × (1 − oldMin) */
    oldYears: 20,
    oldSpan: 50,
    oldMin: 0.4,
  },
  /** docs/11 § 6: naval reach, sea control, landings, tropical attrition */
  naval: {
    coastalKm: 1200,
    minShips: 3,
    oceanShips: 15,
    fullShips: 60,
    transportPerShip: 0.6,
    landingSuperiority: 1.2,
    reachPresence: 0.6,
    tropicalAttrition: 0.04,
    /** spec 0.10.0 pib-12: a steam fleet farther than this many zones from a coaling station fights weaker */
    coalHops: 2,
    coalPenalty: 0.3,
    /** mar-3: Defender a costa at one's own coast */
    coastDefense: 0.25,
    /** mar-4: a side dominates a zone with this many times the other's force */
    dominance: 1.5,
    /** mar-6: a strait's shore fort, in force per province of the shore */
    straitShore: 1,
    /** mar-7: battle chance when one side seeks it (1 when both do), the spread of the odds, losses */
    battleChance: 0.6,
    battleSpread: 1.2,
    navalLossWinner: 0.08,
    navalLossLoser: 0.2,
    navalQualityLoss: 3,
    /** min-2: share of the fleet kept in port, and the odds to seek battle */
    portShare: 0.1,
    seekBattleOdds: 0.6,
  },
  /** docs/11 § 9.2: colonizing native lands */
  colonize: {
    cost: 50,
    costPerDev: 10,
    costPerThousand: 0.02,
    monthsCoast: 12,
    monthsInterior: 24,
    monthsEquatorial: 36,
    monthsEquatorialMedicine: 12,
    riverFactor: 0.75,
    /** monthly chance of a native rising, at 300k people */
    resist: 0.02,
    failShare: 0.5,
    /** resistance multiplier on equatorial land before tropical medicine (fever) */
    fever: 3,
    maxGreat: 3,
    maxSecondary: 2,
    maxMinor: 1,
    startUnrest: 45,
    coreYears: 25,
    infamy: 0.5,
    relations: 3,
    aiEveryMonths: 3,
  },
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
  /** cohesion of the concerts (Europe starts at the height of the Vienna system), congresses, guarantees */
  congress: {
    /** spec 0.10.0 con-3: going or not (will = interest level − 1 − priorities + relation with the parties / 50) */
    attendAbove: 0.5,
    absentWar: 2,
    absentCrisis: 1,
    absentUnrest: 1,
    absentElection: 0.5,
    absentBankrupt: 1,
    /** con-6: what leaving a friend without your vote costs (relation; half for not going), and the withdrawal's prestige */
    friendRelation: 50,
    absenceRelationMin: 10,
    absenceRelationMax: 25,
    withdrawPrestige: 10,
    /** con-4: the lobby of a power with a stake: base chance + per level, minimum relation with the target */
    lobbyBase: 0.2,
    lobbyPerLevel: 0.15,
    lobbyMinRelation: 0,
    /** con-5: relation for voting against (or for) a proposal backed by a high or critical stake; a threat adds */
    againstHigh: 8,
    againstCritical: 15,
    forHigh: 3,
    forCritical: 5,
    threatRelation: 10,
    leakChance: 0.5,
    cohesionFail: 10,
    cohesionStart: 75,
    cohesionElsewhere: 25,
    minCohesion: 25,
    guaranteeMonths: 120,
    /** a decision that keeps the status quo (a treaty upheld) still knits the concert a little */
    cohesionDecided: 3,
    /** a joint declaration that did not carry */
    cohesionRejected: 4,
    /** yearly chance factor (× concert will) that a great power brings an untaken conquest to the concert */
    revisionChance: 0.5,
    /** months before a failed revision of the same conquests can be called again */
    revisionCooldown: 24,
    /** spec 0.18.2 rev-1..rev-4: a signed peace binds [AJUSTÁVEL] */
    revision: {
      /** the loser (or its ally) may call the revision only against a winner this infamous, or after a hard peace */
      infamy: 40,
      /** a revision that fails costs its convener this much relation with the winner */
      failRelation: 15,
      /** the vote: allies of either side, rivals, the precedent, the balance of power */
      ally: 30,
      rival: 20,
      precedent: 15,
      /** the winner grew by at least this share of its development: the neutrals worry */
      growth: 0.15,
      growthFear: 15,
      growthCalm: 10,
    },
    /** spec 0.4.2 § 3: a divided concert recovers toward the floor when no great powers fight each other [AJUSTÁVEL] */
    floorRecovery: 3,
    /** "Reafirmar o concerto": gain if adopted (more when below the floor), cost and wait for who convenes [AJUSTÁVEL] */
    refoundGain: 10,
    refoundGainLow: 15,
    refoundPrestige: 5,
    refoundTreasury: 10,
    refoundCooldown: 24,
    refoundMinPrestige: 30,
    /** a just settlement adopted (+), one that rewards the aggressor (−) */
    cohesionJust: 10,
    cohesionUnjust: 6,
    /** yearly: a year without war in the area knits the concert; each war unravels it (great powers on both sides weigh more) */
    peaceYear: 2,
    warYear: 1,
    gpWarYear: 4,
    /** the AI's cost of a war in an area, per point of cohesion above 20 (without and with a casus belli) */
    deterNoCb: 0.45,
    deterCb: 0.25,
    /** months into a war before a neutral power may call a peace congress; after a failed one, the wait */
    mediateAfter: 2,
    mediationWait: 6,
  },
  /** spec 0.6.0: power blocs [AJUSTÁVEL] */
  /** spec 0.6.2: congress rulings the obliged party may refuse */
  rulings: {
    /** months to answer (silence counts as acceptance) */
    answerMonths: 3,
    /** relations lost with each power that voted the ruling, by the relation before: friend, neutral, hostile */
    friendAt: 30,
    hostileAt: -20,
    relFriend: 5,
    relNeutral: 15,
    relHostile: 30,
    infamy: 10,
    embargoMonths: 24,
    /** share of the income lost to the embargo */
    embargoIncome: 0.05,
    cbMonths: 24,
    cohesionDefied: 8,
    /** spec 0.18.3 cgr-7: a coalition war to enforce a decision costs the concert this much more */
    cohesionEnforced: 6,
    /** a coalition forms only when its strength passes the refuser's (with its allies) by this ratio */
    coalitionRatio: 1.2,
    /** powers this friendly with the refuser do not join a coalition against it */
    coalitionRelation: 30,
    /** each month, the chance that willing powers strong enough actually declare */
    coalitionChance: 0.35,
    /** the AI's answer: risk of a coalition (per unit of strength ratio above 1, capped), the sanctions, the loss */
    riskStep: 25,
    riskMax: 60,
    sanctionWeight: 15,
    lossWeight: 0.5,
    proud: 10,
    cautious: 10,
  },
  /** spec 0.6.1 imp-2: a sovereign's answer to "enter my empire" — the parts of S (threshold 35) */
  subjection: {
    /** spec 0.6.2: nobody gives up its sovereignty for nothing — a fixed part against every offer */
    sovereignty: 30,
    /** the bar of each rung (a heavier rung is harder); only an audience, with concessions, gets there */
    threshold: { dominion: 50, protected: 60, protectorate: 65, vassal: 80 } as Record<string, number>,
    /** each neighbour more than twice as strong and hostile, up to dangerMax */
    dangerousNeighbour: 10,
    dangerMax: 25,
    /** (your power / theirs − strengthPar) × strengthStep, within ±strengthMax */
    strengthPar: 3,
    strengthStep: 3,
    strengthMax: 20,
    /** debt above this many months of income, or an empty treasury */
    debtMonths: 24,
    crisis: 15,
    sameCulture: 10,
    sameReligion: 5,
    /** a secondary power's pride, plus prestige / 5 up to prestigeMax */
    secondaryPride: 25,
    prestigeMax: 15,
    /** the cost of each rung */
    rungCost: { dominion: 0, protected: 10, protectorate: 15, vassal: 30 } as Record<string, number>,
    /** tribute away from the usual of the rung: per point above, per point below */
    tributeAbove: 200,
    tributeBelow: 100,
    /** independence from the proposer: memory − years × memoryFade, never below memoryFloor */
    memory: 50,
    memoryFade: 0.4,
    memoryFloor: 10,
    /** each great power that contains the proposer and watches the target */
    minder: 10,
    mindersMax: 20,
  },
  blocs: {
    /** share of a subject's own power counted for its overlord, by rung (blk-3); calibrated so the United Kingdom still
     *  leads China in 1840 with the princely states as protected (0.5 would put China first) */
    rungWeight: { sphere: 0.15, dominion: 0.4, protected: 0.8, protectorate: 0.85, vassal: 0.9, company: 0.9 } as Record<string, number>,
    /** a dominion called to its overlord's war refuses below this satisfaction; refusing costs satisfaction */
    dominionCallSatisfaction: 50,
    dominionRefuseSatisfaction: 10,
    /** founding: great powers or the top N in Power (18: the grades of spec 0.10.0 rnk-2 reorder the middle) */
    founderRank: 15,
    foundChance: 0.08,
    /** a founder needs two partners at least this likely to accept */
    foundPartnerChance: 0.6,
    maxMembers: 6,
    /** invitations: monthly chance an AI leader sends one; refusing costs relations */
    inviteChance: 0.05,
    refuseRelations: 8,
    /** acceptance: a common rival, the leader's strength (capped), the agenda's targets */
    joinCommonRival: 20,
    joinStrength: 15,
    agendaInvite: 15,
    /** the acceptance curve: a score of this many points is an even chance */
    joinMidpoint: 25,
    /** leaving: relations with the leader, cohesion lost; expelling costs more cohesion; a relation this low makes an
     *  AI member leave at `leaveChance` a month */
    leaveRelations: 25,
    leaveCohesion: 10,
    expelCohesion: 10,
    dissolvePrestige: 10,
    /** months a new pact may stay without members before it lapses */
    foundGraceMonths: 6,
    /** the negotiated dominion (blk-10): the smallest people, the wait after a refusal, the tribute margin over the
     *  rung's usual share, what the grant does, the AI's grants */
    releaseMinProvinces: 3,
    releaseWait: 12,
    releaseTributeMargin: 0.05,
    releaseUnrest: 25,
    releaseMovement: 30,
    releasePrestige: 5,
    releaseHeartlandLegitimacy: 10,
    aiReleaseUnrest: 55,
    aiReleaseChance: 0.5,
    leaveRelationBelow: -10,
    leaveChance: 0.05,
    /** cohesion: start, monthly step, the line below which members leave, its parts (blk-7) */
    cohesionStart: 60,
    cohesionStep: 2,
    cohesionLeave: 25,
    cohesionCommonRival: 15,
    cohesionLeaderPrestige: 20,
    cohesionAffinity: 10,
    cohesionWarBetween: 30,
    cohesionHumiliated: 15,
    cohesionUnhappy: 6,
    /** identities (blk-5) */
    ideologicalLegitimacy: 5,
    ideologicalMovements: 0.2,
    religiousStability: 3,
    religiousUnrest: 0.3,
    /** a pact member that refuses the call to arms */
    refuseCallCohesion: 10,
    refuseCallRelations: 20,
    /** the agenda (blk-12): how long it lasts, and its modifiers */
    agendaMonths: 12,
    /** months to wait for the Director's answer before the engine sets its own */
    agendaWaitMonths: 2,
    agendaRelations: 1,
    agendaConsolidate: 10,
    agendaDefend: 5,
    agendaWar: 10,
  },
  /** spec 0.5.0 bug-5: the will to convene = motive × hope × availability × personality [AJUSTÁVEL] */
  convene: {
    /** spec 0.10.0 con-2: each level of interest in the region adds this to the will to call */
    interestBoost: 0.4,
    /** monthly chance = 1 − e^(−rate × will) */
    rate: 0.25,
    /** below this motive × availability × personality the state does not even weigh it (and no forecast is run) */
    minScore: 0.05,
    maxCandidates: 3,
    /** revision: rival declared, the victim itself, an ally of the victim, the guardian of order (cohesion > 50) */
    rival: 0.5,
    victim: 1,
    victimAlly: 0.4,
    guardianRevision: 0.5,
    /** mediation: base, the guardian (cohesion > 40), great powers on both sides, a neighbour, stopping a hostile winner */
    mediateBase: 0.3,
    guardianWar: 1,
    greatWar: 1.5,
    neighbor: 0.4,
    weakenEnemy: 0.8,
    /** secondary powers (not victims) */
    secondary: 0.6,
    /** availability: at war over something else; each congress called in the last 12 months */
    atWar: 0.3,
    fatigue: 0.6,
    /** hope: the forecast margin (yes − no over the total) to a chance of carrying */
    forecastSlope: 6,
    /** the convener's prestige when its peace or revision congress fails (the player too) */
    failPrestige: 5,
    /** the ruler's traits */
    traitsMediate: { pacifist: 1.3, just: 1.2, honest: 1.15, warlike: 0.7 } as Record<string, number>,
    traitsRevise: { ambitious: 1.2, proud: 1.15, stubborn: 1.2 } as Record<string, number>,
    traitsAny: { shrewd: 1.15, charismatic: 1.1, cautious: 0.85 } as Record<string, number>,
  },
  /** spec 0.5.0 § 6, concert and peaceful paths [AJUSTÁVEL] */
  concertPaths: {
    /** a favour owed for a bought vote: the creditor calls it in after `favorMinMonths` (chance per month when it has a
     * congress vote or a demand to ask for), and by `favorCallMonths` at the latest with a plea for public support */
    favorMinMonths: 3,
    favorChance: 0.35,
    favorCallMonths: 18,
    favorReplyMonths: 3,
    favorRefuseRelations: 15,
    /** a pledged congress vote broken: credibility and relations with who was promised */
    pledgeCredibility: 10,
    pledgeRelations: 15,
    /** a guarantee broken by a demand: the player washes their hands */
    guaranteePlayPrestige: 8,
    /** the congress on a consented annexation: condemned costs prestige; recognized lifts the casus belli */
    unionCondemnPrestige: 10,
    unionCbMonths: 36,
    /** modernization below the pressure floor: everything doubled, and the clergy rises */
    modernizeFloor: 30,
    modernizeFactor: 2,
    clericalRise: 8,
    clericalModMonths: 36,
    /** colonies beyond the map: the same bar as the AI, a claim cost, a garrison, a sale */
    claimShips: 15,
    claimPrestige: 30,
    claimCost: 40,
    garrisonCostPerValue: 0.25,
    garrisonUnrest: 4,
    saleMonths: 36,
    salePrestige: 3,
  },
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
  /** spec 0.30.0 — the structures of power (docs/specs/poder/02-regras.md) [AJUSTÁVEL] */
  /** costs are shares of the monthly revenue (taxes + tariffs), of the region's share of it for regional levers */
  power: {
    classes: {
      // PRV-2: the starting composition
      eliteBase: 0.025, eliteIndustry: 0.015, middleBase: 0.04, middleLiteracy: 0.1, middleIndustry: 0.04, workersPerIndustry: 0.03, workersMax: 0.4, bondedRural: 0.35,
      // PRV-3: the yearly walk toward the target, and the abolition
      walk: 0.15, abolitionFirst: 0.6,
      // PRV-5: the weights of the basket levels
      levelWeight: { basic: 0.6, daily: 0.3, luxury: 0.1 },
      // PRV-7: status → voice, recruitment trust and tension
      voice: { dominant: 1, accepted: 1, tolerated: 0.5, discriminated: 0 },
      trust: { dominant: 1, accepted: 1, tolerated: 0.7, discriminated: 0.4 },
      // the tension is in unrest points for a fully foreign province, before regional autonomy (ADM-11)
      tension: { dominant: 0, accepted: 0, tolerated: 20, discriminated: 40 },
      // the same for religion, as a multiplier of the old tolerance term
      faith: { dominant: 0, accepted: 0.3, tolerated: 1, discriminated: 1.6 },
      // PRV-8: the elite's exemption at taxation 0 (it shrinks to none at the top level)
      exemption: 0.5,
      // PRV-9: the manpower reference share of peasants and workers
      laborRef: 0.7,
    },
    relief: {
      worksCost: 0.12, worksPoverty: 0.4, worksPovertyMax: 12, worksProduction: 0.01, worksUnrest: 2, worksMinMonths: 6, worksEndUnrest: 12, worksEndMonths: 6,
      reliefCost: 0.08, reliefBasic: 0.85, reliefCutUnrest: 8, reliefCutMonths: 6,
    },
    localgov: {
      electedYears: 4, notablesYears: 10, replaceRelPop: -10,
      effBase: 0.55, effAligned: 0.25, effCenter: 0.15, effPop: 0.05, effAppointed: 0.1, effNotables: -0.1, effMin: 0.3, effMax: 1,
      walk: 0.05,
      popTopLoyalty: 30, popSatisfaction: 20, popElected: 15, popForeignAppointee: -15,
      centerAligned: 40, centerUnaligned: -30,
      forceUnrest: 30, voiceLegitimacy: 20, unrestPerRelPop: 0.1,
      // ADM-5: the efficiency that leaves the state's capacity as it was before 0.30, and the factor's bounds
      effRef: 0.92, effFloor: 0.45, effCeil: 1.15,
      regionBase: 60, regionUnrest: 1.2, regionRelPop: 0.2, regionAligned: 8,
      nationalWeight: 0.4, nationalShift: 24,
      dealRelCenter: 30, dealYears: 5, dealCost: 3,
      concessionRelPop: 15, concessionRelCenter: -10, revokeRelPop: -25, revokeUnrest: 10,
      visitRelPop: 6, visitMonths: 6, visitCost: 0.3, visitEveryYears: 2,
      siegeUnrest: 30, siegeRelPop: -30, siegeGrudge: 15, siegeMonths: 12,
      literacyVoiceFrom: 0.5,
    },
    trade: {
      openness: { low: 0.35, medium: 0.28, high: 0.2, closed: 0.03 },
      blockadeOpenness: 0.5, inlandHops: 6,
      wIndustry: 6, wPresence: 10, wFleet: 4, wPort: 1, wTreaty: 3, wTreatyMax: 6, wTreatyPort: 2, wSea: 3,
      subsidy: 3, bounty: 1.5, charterStart: 2, charterMax: 6, charterYears: 5, loanPer1000: 2, loanMax: 6, coaling: 1.5,
      tariffDrag: 0.25, tariffWarCut: 0.5, minForce: 0.5,
      // calibrated (0.30.0): trade income ~12–20% of a power's revenue in 1840, on top of the customs
      marginStart: 0.006, marginEnd: 0.004, telegraphCut: 0.0005,
      dominance: 0.5, dominanceIncome: 0.05, dominanceAcceptance: 10,
      subsidyCost: 0.03, bountyCost: 0.02, charterCapital: 2, charterFail: 0.08, bountyRetaliation: 0.25,
      loanDefault: 0.05, loanInfluence: 10, tariffWarRelation: -20, tariffWarYears: 3, retaliateLoss: 0.1,
      suezForce: 2, reeferVolume: 0.3,
    },
    ambition: {
      target: { territorial: 0.8, influence: 0.5, commercial: 0.5, colonial: 0.5, naval: 1, ascent: 1 },
      keepFail: 0.6, cap: 1.2,
      capacity: { great_power: 2, secondary: 1, minor: 1, insurgent: 0 },
      overCost: 0.03, overStability: 1, outOfReach: 2,
      abandonPrestige: 5, abandonBlockYears: 5,
      rivalryDamp: 0.5, rivalryRelation: 40, rivalryAcceptance: 4, rivalFrom: 20,
      lostYears: 3, lostBelow: 0.5, riskRival: 0.9,
      failStability: 8, failStabilityYears: 5, failLeague: 1, failLeagueYears: 10, failPrestige: 15, rivalPrestige: 5, failBlockYears: 10, revengeYears: 30, govFallStability: 20,
      successPrestige: 10, successKeepYears: 20, achievedYears: 40,
      accordThreshold: 50, accordRelation: 20, accordBlockYears: 20,
      tableSize: 14,
    },
    league: {
      weights: { economy: 0.25, trade: 0.12, military: 0.25, influence: 0.15, ambitions: 0.08, stability: 0.15 },
      floor: 15, refTop: 30,
      // calibrated (0.30.0): the Pentarchy keeps its seats in the 1840s (Russia ~4.9% of the sum); a wide band
      worldUp: 0.065, worldKeep: 0.04, regionalUp: 0.08, regionalKeep: 0.05, unstableKeep: 0.01,
      // a regional league is for states of weight: a floor on the score, and no native polities
      regionalFloor: 22, regionalRefTop: 12,
      proofYears: 10, meritShare: 0.4, engagedShare: 0.3, treatyRatio: 0.5, domainYears: 5,
      protectionAcceptance: 10,
    },
    congress: { ambitionWeight: 1.25, crisisRivalry: 50, neutralYears: 20, enforceMonths: 12, omissionPts: 0.5, omissionYears: 5, omissionCohesion: 10 },
  },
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
