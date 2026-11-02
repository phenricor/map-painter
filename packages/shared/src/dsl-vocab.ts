// Closed vocabulary of the condition/effect DSL (docs/04-director.md § 7).
// Single source of truth used by the engine compiler, LLM prompts and content validation.
import { GROUP_TYPES, LAW_IDS } from './types';

export type ArgKind =
  | 'state' // StateId or "$THIS" / "$PLAYER" / "$FROM"
  | 'province'
  | 'provinces' // array of province ids
  | 'states' // array of state ids
  | 'nation'
  | 'religion'
  | 'culture'
  | 'cultureOrNull'
  | 'government'
  | 'ideology'
  | 'reform'
  | 'number'
  | 'string'
  | 'value' // number | string | ["get", path]
  | 'treatyType'
  | 'tier'
  | 'rankCat' // spec 0.10.0 rnk-1: one of the ten ranking categories
  | 'movementKind'
  | 'movement'
  | 'goal'
  | 'character'
  | 'role'
  | 'trait'
  | 'yearMonth' // "YYYY-MM"
  | 'era'
  | 'cond'
  | 'conds' // rest args of conditions
  | 'techArea'
  | 'colony'
  | 'externalPower'
  | 'addRemove'
  | 'cbType'
  | 'warGoal'
  | 'eventId'
  | 'object' // structured spec, validated separately
  | 'group' // interest group id, "<STATE>.<type>"
  | 'party' // party id, "<STATE>.<slug>"
  | 'law' // a reform id or "tariff"
  | 'any'; // flag values

export interface VocabEntry {
  args: ArgKind[];
  description: string;
  /** how many of the last `args` may be left out (spec 0.5.0 usr-1: diplo.convokeCongress options) */
  optional?: number;
}

export const CONDITIONS: Record<string, VocabEntry> = {
  and: { args: ['conds'], description: 'all sub-conditions true' },
  or: { args: ['conds'], description: 'any sub-condition true' },
  not: { args: ['cond'], description: 'negation' },
  eq: { args: ['value', 'value'], description: 'a == b' },
  gt: { args: ['value', 'value'], description: 'a > b' },
  gte: { args: ['value', 'value'], description: 'a >= b' },
  lt: { args: ['value', 'value'], description: 'a < b' },
  lte: { args: ['value', 'value'], description: 'a <= b' },
  owns: { args: ['state', 'province'], description: 'state owns province' },
  ownsAll: { args: ['state', 'provinces'], description: 'state owns every listed province' },
  ownsShare: { args: ['state', 'nation', 'number'], description: 'state owns at least this fraction of the nation core provinces' },
  controls: { args: ['state', 'province'], description: 'state controls (occupies or owns) province' },
  religionShare: { args: ['state', 'religion', 'number'], description: 'fraction of state population of this religion >= n' },
  provinceReligion: { args: ['province', 'religion'], description: 'majority religion of the province' },
  provinceCulture: { args: ['province', 'culture'], description: 'majority culture of the province' },
  stateReligion: { args: ['state', 'religion'], description: 'official religion' },
  government: { args: ['state', 'government'], description: 'form of government' },
  rulingIdeology: { args: ['state', 'ideology'], description: 'ruling ideology' },
  reform: { args: ['state', 'reform', 'number'], description: 'reform level >= n' },
  flag: { args: ['state', 'string'], description: 'state has flag' },
  flagEq: { args: ['state', 'string', 'any'], description: 'state flag equals value' },
  worldFlag: { args: ['string'], description: 'world flag is set' },
  atWar: { args: ['state'], description: 'state is at war' },
  atWarWith: { args: ['state', 'state'], description: 'states at war with each other' },
  atPeace: { args: ['state'], description: 'state not at war' },
  treaty: { args: ['state', 'state', 'treatyType'], description: 'treaty of that type binds both states' },
  relations: { args: ['state', 'state', 'number'], description: 'relations >= n' },
  tier: { args: ['state', 'tier'], description: 'state tier' },
  prestigeRank: { args: ['state', 'number'], description: 'Power rank <= n (1 = most powerful; spec 0.10.0 rnk-2)' },
  rankPower: { args: ['state', 'number'], description: 'place in the Power ranking kept in January <= n (rnk-4)' },
  rankCategory: { args: ['state', 'rankCat', 'number'], description: 'place in a ranking category kept in January <= n (rnk-4)' },
  gdpGrowth: { args: ['state', 'number'], description: "last year's GDP growth in % >= n (negative n: a fall at least that deep is false; pib-15)" },
  wageIndex: { args: ['state', 'number'], description: "value added per head against the world's (1 = average) >= n (pib-15)" },
  exists: { args: ['state'], description: 'state exists (owns at least one province)' },
  independent: { args: ['state'], description: 'state exists and has no overlord' },
  vassalOf: { args: ['state', 'state'], description: 'first is vassal of second' },
  formed: { args: ['nation', 'state'], description: 'nation formed by (or now is) the state' },
  industryTotal: { args: ['state', 'number'], description: 'sum of province industry >= n' },
  avgLiteracy: { args: ['state', 'number'], description: 'population-weighted literacy >= n' },
  movementStrength: { args: ['state', 'movementKind', 'number'], description: 'strongest movement of kind in state >= n' },
  movementGoal: { args: ['movement', 'goal'], description: 'movement exists with goal' },
  characterAlive: { args: ['character'], description: 'character alive' },
  characterRole: { args: ['character', 'role'], description: 'character holds role' },
  rulerHasTrait: { args: ['state', 'trait'], description: 'ruler has trait' },
  dateAfter: { args: ['yearMonth'], description: 'current date >= YYYY-MM' },
  dateBefore: { args: ['yearMonth'], description: 'current date < YYYY-MM' },
  colonyCount: { args: ['state', 'number'], description: 'colonies owned >= n' },
  era: { args: ['era'], description: 'current global era is at least this' },
  stability: { args: ['state', 'number'], description: 'stability >= n' },
  provinceCount: { args: ['state', 'number'], description: 'owned provinces >= n' },
  isPlayer: { args: ['state'], description: 'state is the player state' },
  random: { args: ['number'], description: 'chance 0..1 (scripted events only; forbidden in milestones)' },
  // spec 0.5.0 (evt-1..evt-7): what generators and scripted events check before they speak
  inDispute: { args: ['state', 'state'], description: 'a live dispute between the two: at war on opposite sides, an open demand between them, or land one took from the other in the last ten years' },
  borders: { args: ['state', 'state'], description: 'the two states share a land border' },
  provinceBorders: { args: ['province', 'state'], description: 'province (not of the state) touches land of the state' },
  coastal: { args: ['state'], description: 'state owns a port' },
  provincePort: { args: ['province'], description: 'province has a port' },
  religiousMinority: { args: ['province', 'number'], description: 'share of the province population outside its majority religion >= n' },
  sharesCulture: { args: ['province', 'state'], description: "province majority culture is the state's primary culture" },
  characterHasTrait: { args: ['character', 'trait'], description: 'character alive with the trait' },
  movementSupports: { args: ['movement', 'province'], description: 'the movement draws support from the province' },
  movementClaims: { args: ['movement', 'state'], description: 'a movement with a culture that is the majority in some province of the state' },
  lostWarRecently: { args: ['state', 'number'], description: 'state lost a war in the last n months' },
  regionInterest: { args: ['state', 'province'], description: "the province's region is among the state's regions of interest" },
  warScore: { args: ['state', 'state', 'number'], description: "at war on opposite sides and the war score from the first one's side >= n" },
};

export const VALUE_PATHS = {
  state: [
    'treasury',
    'income',
    'expenses',
    'debt',
    'stability',
    'legitimacy',
    'prestige',
    'infamy',
    'warExhaustion',
    'tolerance',
    'army.size',
    'army.quality',
    'navy.ships',
    'navy.quality',
    'tech.industry',
    'tech.military',
    'tech.naval',
    'tech.admin',
    'provinceCount',
    'industryTotal',
    'population',
    // spec 0.17.0 evi-8: internal politics for the events' conditions
    'politics.hasChamber',
    'politics.maxGrudge',
    'politics.threats',
    'politics.leadCohesion',
    'politics.leadTrust',
    'politics.leadFatigue',
    'politics.leadLoyalty',
    ...GROUP_TYPES.flatMap((t) => [`grudge.${t}`, `approval.${t}`, `clout.${t}`]),
    ...LAW_IDS.map((l) => `law.${l}`),
  ],
  province: ['population', 'development', 'industry', 'infrastructure', 'literacy', 'unrest', 'fortLevel'],
  world: ['year', 'month', 'turn'],
} as const;

export const EFFECTS: Record<string, VocabEntry & { weight: number; cap?: number; directorForbidden?: boolean }> = {
  'state.stability': { args: ['number'], description: 'target stability +/-n', weight: 0.4, cap: 20 },
  'state.legitimacy': { args: ['number'], description: 'target legitimacy +/-n', weight: 0.4, cap: 20 },
  'state.prestige': { args: ['number'], description: 'target prestige +/-n', weight: 0.3, cap: 30 },
  'state.treasury': { args: ['number'], description: 'target treasury +/-n (capped at 1 year of income)', weight: 0.02 },
  'state.infamy': { args: ['number'], description: 'target infamy +/-n', weight: 0.3, cap: 30 },
  'state.warExhaustion': { args: ['number'], description: 'target war exhaustion +/-n', weight: 0.2, cap: 30 },
  /** spec 0.10.0 opi-4: the press pushes public opinion (positive: belligerent, negative: pacifist) */
  'state.opinion': { args: ['number'], description: 'public opinion +/-n (positive is belligerent)', weight: 0.3, cap: 20 },
  'state.relations': { args: ['state', 'number'], description: 'relations between target and state +/-n', weight: 0.2, cap: 20 },
  'state.setFlag': { args: ['string', 'any'], description: 'set target flag', weight: 0.5 },
  'state.clearFlag': { args: ['string'], description: 'clear target flag', weight: 0.5 },
  'state.reform': { args: ['reform', 'number'], description: 'reform level +/-1', weight: 4, cap: 1 },
  'state.government': { args: ['government'], description: 'change government', weight: 12 },
  'state.religion': { args: ['religion'], description: 'change state religion', weight: 16 },
  'state.rulingIdeology': { args: ['ideology'], description: 'change ruling ideology', weight: 6 },
  'state.tech': { args: ['techArea', 'number'], description: 'tech level +/-n (0.1 ~ one year of progress)', weight: 20, cap: 0.5 },
  'state.armyQuality': { args: ['number'], description: 'army quality +/-n', weight: 0.5, cap: 15 },
  'state.armySize': { args: ['number'], description: 'army size +/-n thousand', weight: 0.05, cap: 100 },
  'state.navy': { args: ['number'], description: 'ships +/-n', weight: 0.3, cap: 20 },
  'state.tolerance': { args: ['number'], description: 'religious tolerance +/-n', weight: 0.2, cap: 20 },
  'province.unrest': { args: ['province', 'number'], description: 'unrest +/-n', weight: 0.1, cap: 30 },
  'province.mortality': { args: ['provinces', 'number'], description: 'a share of the people die (epidemic, famine): 0.01 = 1%', weight: 300, cap: 0.05 },
  'state.mortality': { args: ['number'], description: 'a share of the target state\'s people die (epidemic): 0.01 = 1%', weight: 300, cap: 0.02 },
  'province.poverty': { args: ['provinces', 'number'], description: 'poverty +/-n (0..100; it drifts back toward its target)', weight: 0.2, cap: 20 },
  'province.attract': { args: ['provinces', 'number', 'number'], description: 'immigrant pull × n for m years (a gold rush)', weight: 5, directorForbidden: true },
  'province.convert': { args: ['province', 'religion', 'number'], description: 'shift share toward religion', weight: 60, cap: 0.15 },
  'province.culture': { args: ['province', 'culture', 'number'], description: 'shift share toward culture', weight: 60, cap: 0.15 },
  'province.development': { args: ['province', 'number'], description: 'development +/-n', weight: 2, cap: 3 },
  'province.industry': { args: ['province', 'number'], description: 'industry +/-n', weight: 3, cap: 2 },
  'province.infrastructure': { args: ['province', 'number'], description: 'infrastructure +/-n', weight: 3, cap: 2 },
  'province.literacy': { args: ['province', 'number'], description: 'literacy +/-x', weight: 20, cap: 0.1 },
  'province.addCore': { args: ['province', 'state'], description: 'add core claim', weight: 8 },
  'province.removeCore': { args: ['province', 'state'], description: 'remove core claim', weight: 4 },
  'province.transfer': { args: ['province', 'state'], description: 'transfer sovereignty (scripted/congress/peace only)', weight: 20, directorForbidden: true },
  'movement.strength': { args: ['movement', 'number'], description: 'movement strength +/-n', weight: 0.3, cap: 25 },
  'movement.radicalism': { args: ['movement', 'number'], description: 'movement radicalism +/-n', weight: 0.2, cap: 25 },
  'movement.target': { args: ['movement', 'number', 'number'], description: 'strength the movement tends to +/-n for m months (a concession or a blow that lasts)', weight: 0.3, cap: 20 },
  'movement.rise': { args: ['state', 'movementKind'], description: 'the strongest movement of that kind rises in arms now: civil war, unless the state is at war (scripted only)', weight: 10, directorForbidden: true },
  'movement.spawn': { args: ['state', 'movementKind', 'cultureOrNull', 'goal', 'number', 'string', 'provinces'], optional: 2, description: 'create movement (optional: its name, and the provinces where it is strong)', weight: 6 },
  'character.spawn': { args: ['object'], description: 'create a character {id,name,state,role,traits,ideology,culture,religion,persona,age}', weight: 3 },
  'character.trait': { args: ['character', 'addRemove', 'trait'], description: 'add/remove trait', weight: 2 },
  'character.role': { args: ['character', 'role'], description: 'change role', weight: 3 },
  'character.kill': { args: ['character'], description: 'kill character (only if health < 30 or scripted)', weight: 8 },
  'character.opinion': { args: ['character', 'state', 'number'], description: 'opinion of state +/-n', weight: 0.2, cap: 30 },
  'diplo.grantCb': { args: ['state', 'state', 'cbType', 'number'], description: 'grant casus belli from→to for n months', weight: 5 },
  'diplo.treaty': { args: ['state', 'state', 'treatyType', 'number'], description: 'create treaty for n months (0 = permanent)', weight: 6 },
  'diplo.breakTreaty': { args: ['state', 'state', 'treatyType'], description: 'break treaty between states', weight: 4 },
  'diplo.convokeCongress': { args: ['string', 'states', 'object'], optional: 1, description: 'convoke a congress with substance: topic, members, optional {war?: war id, subject?: state}. A topic tied to a live war (the war id, a party or a province of a party named in the topic, or members on both sides) becomes a peace congress with the parties; a subject that took land in the last ten years, a revision congress. Without either it is rejected', weight: 4 },
  'diplo.cohesion': { args: ['string', 'number'], description: 'concert cohesion of a continent (europe|asia|north_america|south_america|africa|oceania) +/-n', weight: 1, cap: 10 },
  'diplo.convokeCrisis': { args: ['string', 'string', 'states'], description: 'open a crisis (spec 0.10.0 cri-7): kind (oriental_crisis, border_incident, succession, colonial_clash, opium, unequal_treaty), topic, members — the first two are challenger and target; oriental_crisis also convokes its congress (scripted only)', weight: 4, directorForbidden: true },
  'diplo.declareWar': { args: ['state', 'state', 'warGoal'], description: 'AI→AI war, or player war only as explicit player choice', weight: 10 },
  'exterior.colonyValue': { args: ['colony', 'number'], description: 'colony value +/-n', weight: 1, cap: 5 },
  'exterior.power': { args: ['externalPower', 'state', 'number'], description: 'external power attitude toward state +/-n', weight: 0.2, cap: 20 },
  /** spec 0.30.0 MIN-5: the local government of the province's region — relation with the centre and with the population +/-n */
  'localgov.relation': { args: ['province', 'number', 'number'], description: 'local government of the province\'s region: relation with the centre +/-a, with the population +/-b', weight: 0.2, cap: 30 },
  /** spec 0.30.0 MIN-5: martial law in the province's region for six months (scripted only) */
  'localgov.siege': { args: ['province'], description: 'state of siege in the province\'s region for six months: unrest falls, voice and efficiency suffer', weight: 3, directorForbidden: true },
  /** spec 0.30.0 MIN-5: a temporary trade force in a trade region (e.g. a new line, a treaty port) */
  'trade.factor': { args: ['state', 'string', 'number', 'number'], description: 'trade force of the state in the trade region (id) +n for m months', weight: 0.5, cap: 20 },
  /** spec 0.30.0 MIN-5: a tariff war between two states (AI→AI, or with the player only as its own choice) */
  'trade.tariffWar': { args: ['state', 'state'], description: 'tariff war from the first state on the second for two years', weight: 4 },
  /** spec 0.30.0 CON-5: the decisions of a congress on an area (scripted/congress only) */
  'ambition.partition': { args: ['string', 'string'], description: 'partition the area (scale, id) in zones between the two strongest rival ambitions; the others end renounced', weight: 6, directorForbidden: true },
  'ambition.neutralize': { args: ['string', 'string'], description: 'every ambition on the area (scale, id) ends neutralized; the area closes to ambitions for 20 years', weight: 6, directorForbidden: true },
  'ambition.renounce': { args: ['state', 'string', 'string'], description: 'the state\'s ambition on the area (scale, id) fails (imposed renunciation)', weight: 6, directorForbidden: true },
  /** spec 0.30.0 MIN-5: a state declares an ambition {field, area:{scale,id}} — the engine checks reach and capacity */
  'ambition.declare': { args: ['state', 'object'], description: 'the state declares an ambition {field: commercial|territorial|influence|colonial|naval|hegemonic, area: {scale, id}} — rejected out of reach or over capacity', weight: 3 },
  'event.schedule': { args: ['eventId', 'number'], description: 'schedule scripted event in n months', weight: 1 },
  'chronicle.note': { args: ['string'], description: 'chronicle note', weight: 0 },
  /** spec 0.12.0 dsl-2: people of a state's culture and faith leave its core provinces and settle a province (thousands) */
  'province.settle': { args: ['state', 'province', 'number'], description: 'settlers: n thousand people of the state\'s primary culture and religion move from its core provinces to the province (nobody is created)', weight: 0.4, cap: 30 },
  /** spec 0.12.0 dsl-3: the overlord's troops stationed in a dependency (thousands; negative withdraws) */
  'state.garrison': { args: ['state', 'number'], description: 'target stations n thousand troops in the dependency (negative withdraws): less unrest and revolt there, less satisfaction, upkeep paid by target', weight: 0.1, cap: 30 },
  /** spec 0.12.0 dsl-4: the overlord's gesture toward a dependency (or its opposite) */
  'state.satisfaction': { args: ['state', 'number'], description: 'satisfaction of the dependency with its overlord +/-n', weight: 0.3, cap: 15 },
  /** spec 0.11.0 pau-7: the chamber (or the court) takes up a bill nobody in government opened — the player sanctions or vetoes at the end */
  'bill.open': { args: ['any'], description: 'open a free bill in the target state: {title,summary,size small|medium|large,effects,stances [{group,stance -2..2,why}],clauses?}', weight: 1 },
  /** spec 0.11.0 pau-4: an event moves a voter's target lean on a bill ("*" = every bill in debate) */
  'bill.sway': { args: ['string', 'string', 'number'], description: 'bill id or "*", voter (party or group id), +/-n toward yes', weight: 0.2, cap: 20 },
  // Extensions (DECISIONS.md 2026-10-07 "Extensões da DSL")
  as: { args: ['state', 'any'], description: 'apply the nested state.* effects (or bill.open) to another state: ["as","RUS",["state.armySize",20]]', weight: 0 },
  'nation.form': { args: ['nation', 'state'], description: 'state forms nation (scripted only)', weight: 30, directorForbidden: true },
  'state.release': { args: ['nation', 'state'], description: 'release nation from state as independent (scripted/peace only)', weight: 30, directorForbidden: true },
  'state.annex': { args: ['state', 'state'], description: 'second annexes all of first (scripted only)', weight: 30, directorForbidden: true },
  'state.setRuler': { args: ['character'], description: 'character becomes ruler of target', weight: 10 },
  'state.movementGoal': { args: ['movement', 'goal'], description: 'movement changes goal', weight: 3 },
  'state.loan': { args: ['number'], description: 'take debt (treasury += n, debt += n); n > 0', weight: 0.01 },
  'state.debt': { args: ['number'], description: 'debt +/-n without touching the treasury (write-off, forgiveness, imposed burden); capped at 1 year of income for the Director, never below 0', weight: 0.02 },
  // Internal politics (docs/03 § 3.7.8): the Director decides when interest groups change identity
  'state.law': { args: ['law', 'number'], description: 'law (reform or tariff) level +/-1', weight: 4, cap: 1 },
  'group.transform': { args: ['group', 'object'], description: 'a group takes a new identity: {name?, ideals? {law: level}, declining?}', weight: 6 },
  'group.split': { args: ['group', 'object'], description: 'a new group of the same type rises: {name, share 0.1–0.6, ideals?}; the old one declines', weight: 8 },
  'group.clout': { args: ['group', 'number'], description: 'group influence +/-n (share of power)', weight: 0.5, cap: 10 },
  // spec 0.17.0 sub-3: subgroups the story creates (a "reformist clergy" after a scandal, a "western farmers' league")
  'faction.create': { args: ['group', 'object'], description: 'a new subgroup of the group: {name, share ≤ 0.15, ideals?: {law: level}} (taken from the others)', weight: 4 },
  'faction.shift': { args: ['string', 'number'], description: 'subgroup id ("<group>:<kind>") share +/-n points (at most 10)', weight: 0.4, cap: 10 },
  'faction.rename': { args: ['string', 'string'], description: 'subgroup id, new pt-BR name', weight: 1 },
  'group.approval': { args: ['group', 'number'], description: 'group approval +/-n', weight: 0.3, cap: 30 },
  'party.found': { args: ['state', 'object'], description: 'a new party: {name, short?, ideology, base? {groupType: 0–1}} (without base, the usual base of its ideology)', weight: 8 },
  'party.rename': { args: ['party', 'string'], description: 'rename a party', weight: 1 },
  'party.trust': { args: ['party', 'number'], description: 'party trust in the Crown +/-n', weight: 0.3, cap: 20 },
  'party.dissolve': { args: ['party'], description: 'a party dissolves (merger, collapse)', weight: 6 },
  // spec 0.17.0 evi-8: generic internal politics (the target state's group of a type; its leading party, or all)
  'politics.grudge': { args: ['string', 'number'], description: "grudge of the target's group of a type (landed, clergy, military, capital, industry, intelligentsia, peasantry, workers) +/-n", weight: 0.3, cap: 30 },
  'politics.approval': { args: ['string', 'number'], description: "approval of the target's group of a type +/-n", weight: 0.3, cap: 30 },
  'politics.cohesion': { args: ['string', 'number'], description: "cohesion of the target's leading party ('lead') or of every party ('all') +/-n", weight: 0.3, cap: 20 },
  'politics.trust': { args: ['string', 'number'], description: "trust in the government of the leading party ('lead') or of every party ('all') +/-n", weight: 0.3, cap: 20 },
  'politics.loyalty': { args: ['string', 'number'], description: "loyalty of the leading party's leader ('lead') +/-n", weight: 0.3, cap: 30 },
  'state.flag': { args: ['state', 'string'], description: 'a new flag for a state that has no historical one: "layout:#c1,#c2[,#c3][:emblem]" (layouts tri_v tri_h bi_h bi_v cross nordic saltire canton border diagonal plain; emblems star crescent sun crown eagle cross wreath circle)', weight: 1 },
  'state.rename': { args: ['state', 'string', 'string'], description: 'rename a state: official name, short name ("" keeps it)', weight: 2 },
  // spec 0.5.0 (evt-1, evt-4)
  'diplo.mediate': { args: ['state', 'state'], description: 'mediate a live dispute between two states: a war becomes a peace congress, an open demand a mediated settlement, a recent annexation a revision congress; rejected when they have no dispute', weight: 4 },
  'colony.release': { args: ['province'], description: "give up one of the target's overseas provinces to the natives of its region", weight: 8 },
};

export const TRAITS = [
  'ambitious',
  'cautious',
  'pious',
  'reformer',
  'reactionary',
  'warlike',
  'pacifist',
  'proud',
  'shrewd',
  'gullible',
  'charismatic',
  'sickly',
  'brilliant',
  'incompetent',
  'liberal',
  'authoritarian',
  'nationalist',
  'cosmopolitan',
  'industrialist',
  'scholar',
  'cruel',
  'just',
  'paranoid',
  'honest',
  'deceitful',
  'stubborn',
  'pragmatic',
  'offended',
] as const;

/** spec 0.6.3: the casus belli and war goals the DSL accepts (the Director reads them in its vocabulary), with the
 * names the Director tends to use for them, normalized instead of refused */
export const DSL_CB_TYPES = ['core', 'fabricated', 'ally_protection', 'liberation', 'humiliation', 'counter_revolution', 'succession', 'treaty_violation', 'revanche', 'containment', 'red_line', 'director'] as const;
export const DSL_WAR_GOALS = ['conquer', 'liberate', 'vassalize', 'humiliate', 'independence', 'regime', 'unify', 'contain'] as const;
const CB_ALIAS: Record<string, string> = {
  regime: 'counter_revolution',
  restoration: 'counter_revolution',
  restore: 'counter_revolution',
  counterrevolution: 'counter_revolution',
  legitimacy: 'counter_revolution',
  conquest: 'fabricated',
  conquer: 'fabricated',
  claim: 'fabricated',
  liberate: 'liberation',
  humiliate: 'humiliation',
  contain: 'containment',
  revenge: 'revanche',
  violation: 'treaty_violation',
};
const GOAL_ALIAS: Record<string, string> = {
  conquest: 'conquer',
  restoration: 'regime',
  restore: 'regime',
  counter_revolution: 'regime',
  regime_change: 'regime',
  humiliation: 'humiliate',
  liberation: 'liberate',
  containment: 'contain',
  vassalage: 'vassalize',
  unification: 'unify',
};
/** a casus belli type, or the one an alias stands for; undefined when it is neither */
export function normalizeCbType(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const k = v.trim().toLowerCase();
  return (DSL_CB_TYPES as readonly string[]).includes(k) ? k : CB_ALIAS[k];
}
export function normalizeWarGoal(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const k = v.trim().toLowerCase();
  return (DSL_WAR_GOALS as readonly string[]).includes(k) ? k : GOAL_ALIAS[k];
}

/**
 * spec 0.12.0 dsl-1: where an effect may be used in the player's government orders (the Session):
 * 'any' — in the player's own state and in its dependencies, by the reach of each rung (ord-1);
 * 'own' — only in the player's own state;
 * 'subject-government' — the government of a dependency (regime, ideology, ruler, religion), at a high price;
 * 'never' — not an order (war, diplomacy, borders, mortality, money, scripted only…).
 * [INVARIANTE] every effect declares its policy (test).
 */
export type OrdersPolicy = 'any' | 'own' | 'subject-government' | 'never';
export const EFFECT_ORDERS: Record<string, OrdersPolicy> = {
  'state.stability': 'any',
  'state.legitimacy': 'any',
  'state.prestige': 'never',
  'state.treasury': 'never',
  'state.infamy': 'never',
  'state.warExhaustion': 'never',
  'state.opinion': 'own',
  'state.relations': 'never',
  'state.setFlag': 'own',
  'state.clearFlag': 'never',
  'state.reform': 'never',
  'state.government': 'subject-government',
  'state.religion': 'subject-government',
  'state.rulingIdeology': 'subject-government',
  'state.tech': 'never',
  'state.armyQuality': 'own',
  'state.armySize': 'never',
  'state.navy': 'never',
  'state.tolerance': 'any',
  'province.unrest': 'any',
  'province.mortality': 'never',
  'state.mortality': 'never',
  'province.poverty': 'any',
  'province.attract': 'never',
  'province.convert': 'any',
  'province.culture': 'any',
  'province.development': 'any',
  'province.industry': 'never',
  'province.infrastructure': 'never',
  'province.literacy': 'any',
  'province.addCore': 'never',
  'province.removeCore': 'never',
  'province.transfer': 'never',
  'province.settle': 'any',
  'state.garrison': 'any',
  'state.satisfaction': 'any',
  'movement.strength': 'any',
  'movement.radicalism': 'any',
  'movement.target': 'any',
  'movement.rise': 'never',
  'movement.spawn': 'never',
  'character.spawn': 'any',
  'character.trait': 'never',
  'character.role': 'any',
  'character.kill': 'never',
  'character.opinion': 'never',
  'diplo.grantCb': 'never',
  'diplo.treaty': 'never',
  'diplo.breakTreaty': 'never',
  'diplo.convokeCongress': 'never',
  'diplo.cohesion': 'never',
  'diplo.convokeCrisis': 'never',
  'diplo.declareWar': 'never',
  'diplo.mediate': 'never',
  'exterior.colonyValue': 'never',
  'exterior.power': 'never',
  'localgov.relation': 'any',
  'localgov.siege': 'never',
  'trade.factor': 'any',
  'trade.tariffWar': 'never',
  'ambition.declare': 'never',
  'ambition.partition': 'never',
  'ambition.neutralize': 'never',
  'ambition.renounce': 'never',
  'event.schedule': 'never',
  'chronicle.note': 'any',
  'bill.open': 'any',
  'bill.sway': 'never',
  'nation.form': 'never',
  'state.release': 'never',
  'state.annex': 'never',
  'state.setRuler': 'subject-government',
  'state.movementGoal': 'never',
  'state.loan': 'never',
  'state.debt': 'never',
  'state.law': 'never',
  'group.transform': 'any',
  'group.split': 'any',
  'group.clout': 'any',
  'faction.create': 'any',
  'faction.shift': 'any',
  'faction.rename': 'any',
  'group.approval': 'any',
  'party.found': 'never',
  'party.rename': 'never',
  'party.trust': 'any',
  'party.dissolve': 'never',
  'politics.grudge': 'any',
  'politics.approval': 'any',
  'politics.cohesion': 'any',
  'politics.trust': 'any',
  'politics.loyalty': 'any',
  'state.flag': 'subject-government',
  'state.rename': 'subject-government',
  'colony.release': 'never',
  as: 'any',
};

