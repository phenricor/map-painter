// Spec 0.30.0 — the structures of power (docs/specs/poder/02-regras.md): classes, local government, trade regions,
// ambitions by field and area, leagues. Types only.
import type { GroupType, ProvinceId, StateId } from './types';

// ---------------------------------------------------------------- PRV: classes and estates
export type ClassId = 'aristocracy' | 'clergy' | 'bourgeoisie' | 'professionals' | 'officials' | 'petty' | 'peasants' | 'workers' | 'bonded';
export const CLASS_IDS: ClassId[] = ['aristocracy', 'clergy', 'bourgeoisie', 'professionals', 'officials', 'petty', 'peasants', 'workers', 'bonded'];
export type Estate = 'elite' | 'middle' | 'lower';
export const CLASS_ESTATE: Record<ClassId, Estate> = {
  aristocracy: 'elite',
  clergy: 'elite',
  bourgeoisie: 'elite',
  professionals: 'middle',
  officials: 'middle',
  petty: 'middle',
  peasants: 'lower',
  workers: 'lower',
  bonded: 'lower',
};
/** PRV-1/ADM-6: the interest groups each class gives its weight and its voice to (the bonded have none) */
export const CLASS_GROUPS: Record<ClassId, Partial<Record<GroupType, number>>> = {
  aristocracy: { landed: 1 },
  clergy: { clergy: 1 },
  bourgeoisie: { capital: 0.5, industry: 0.5 },
  professionals: { intelligentsia: 1 },
  officials: { military: 0.6, intelligentsia: 0.4 },
  petty: { industry: 0.6, capital: 0.4 },
  peasants: { peasantry: 1 },
  workers: { workers: 1 },
  bonded: {},
};
export const CLASS_PT: Record<ClassId, string> = {
  aristocracy: 'Aristocracia',
  clergy: 'Alto clero',
  bourgeoisie: 'Grande burguesia',
  professionals: 'Profissionais',
  officials: 'Funcionários',
  petty: 'Pequena burguesia',
  peasants: 'Camponeses',
  workers: 'Operários',
  bonded: 'Cativos',
};
export const ESTATE_PT: Record<Estate, string> = { elite: 'Elite', middle: 'Camadas médias', lower: 'Camadas baixas' };
export type BasketLevel = 'basic' | 'daily' | 'luxury';
export type CultureStatus = 'dominant' | 'accepted' | 'tolerated' | 'discriminated';
export const CULTURE_STATUS_PT: Record<CultureStatus, string> = { dominant: 'dominante', accepted: 'aceita', tolerated: 'tolerada', discriminated: 'discriminada' };

// ---------------------------------------------------------------- ADM: local government
export type LocalGovMode = 'appointed' | 'elected' | 'notables';
export const LOCALGOV_MODE_PT: Record<LocalGovMode, string> = { appointed: 'nomeado', elected: 'eleito', notables: 'notáveis' };
export interface LocalGov {
  owner: StateId;
  region: string;
  /** a party id, or `group:<group id>` in a court regime */
  loyalty: string;
  mode: LocalGovMode;
  /** −100..100 */
  relCenter: number;
  relPop: number;
  /** the turn of the next scheduled change (elected, notables) */
  next: number;
  since: number;
}
export interface RegionPrograms {
  /** turn the public works began */
  works?: number;
  /** the works ended at this turn (the closing unrest runs 6 months) */
  worksEnded?: number;
  relief?: number;
  reliefCut?: number;
  concession?: number;
  concessionRevoked?: number;
  visitUntil?: number;
  lastVisit?: number;
  siegeUntil?: number;
  dealUntil?: number;
}

// ---------------------------------------------------------------- COM: trade
export interface TradeRegionDef {
  id: string;
  name: string;
  zones: string[];
}
export interface TradeLever {
  id: string;
  by: StateId;
  kind: 'subsidy' | 'bounty' | 'charter' | 'loan';
  region: string;
  since: number;
  /** charter capital, loan principal */
  amount?: number;
  /** loan debtor */
  to?: StateId;
  rate?: number;
}
export interface TradeState {
  regionOf: Record<ProvinceId, string>;
  volume: Record<string, number>;
  shares: Record<string, Record<StateId, number>>;
  income: Record<StateId, number>;
  levers: TradeLever[];
  tariffWars: { a: StateId; b: StateId; since: number }[];
  /** fixed events already fired (suez, telegraph, reefer, panama) */
  events: string[];
  /** temporary factor modifiers from effects (P-2): +force in a region until a turn */
  boosts: { by: StateId; region: string; force: number; until: number }[];
  seq: number;
}

// ---------------------------------------------------------------- AMB: ambitions
export type AmbitionField = 'territorial' | 'influence' | 'commercial' | 'colonial' | 'naval' | 'ascent';
export const AMBITION_FIELDS: AmbitionField[] = ['territorial', 'influence', 'commercial', 'colonial', 'naval', 'ascent'];
export const FIELD_PT: Record<AmbitionField, string> = { territorial: 'Territorial', influence: 'Influência', commercial: 'Comercial', colonial: 'Colonial', naval: 'Naval', ascent: 'Ascensão' };
export type AreaScale = 'subregion' | 'nation' | 'area' | 'sea' | 'trade' | 'continent' | 'league';
export interface AreaRef {
  scale: AreaScale;
  id: string;
}
export type AmbitionPretext = 'dynastic' | 'religious' | 'ideological' | 'ethnic';
export const PRETEXT_PT: Record<AmbitionPretext, string> = { dynastic: 'dinástico', religious: 'religioso', ideological: 'ideológico', ethnic: 'étnico' };
export type AmbitionStatus = 'active' | 'achieved' | 'failed' | 'abandoned' | 'renounced' | 'neutralized';
export interface PowerAmbition {
  id: string;
  owner: StateId;
  field: AmbitionField;
  area: AreaRef;
  variant: 'gain' | 'keep';
  pretext?: AmbitionPretext;
  title: string;
  text?: string;
  historical?: boolean;
  status: AmbitionStatus;
  since: number;
  ended?: number;
  /** current progress (measure / target), refreshed monthly */
  progress: number;
  /** progress at each January, oldest first (last 12) */
  history: number[];
  /** consecutive Januaries at or above the target */
  okYears: number;
  /** consecutive Januaries lost (a rival achieved, this one under half) */
  lostYears: number;
  /** keep: the provinces held when declared */
  base?: ProvinceId[];
  /** ascent: the league it started from */
  fromTier?: string;
  /** a keep granted after a success: free of capacity until the turn */
  freeUntil?: number;
}
export interface AmbitionBlock {
  owner: StateId;
  field: AmbitionField;
  area: string;
  until: number;
  why: string;
}

// ---------------------------------------------------------------- LIG: leagues
export type LeagueKind = 'world' | 'regional' | 'minor';
export interface LeagueRow {
  id: StateId;
  score: number;
  /** share of the reference sum (world: top 30; regional: the continent) */
  share: number;
  delta: number;
  zone: 'safe' | 'danger' | 'up' | 'promoted' | 'relegated' | 'candidate';
}
export interface LeagueTable {
  kind: 'world' | 'regional';
  continent?: string;
  rows: LeagueRow[];
  /** promotion cut and keep cut, as shares */
  up: number;
  keep: number;
}
export interface LeagueProof {
  kind: 'war' | 'treaty' | 'domain';
  year: number;
  with?: StateId;
}
export interface LeagueStanding {
  below: number;
  domainYears: number;
  proof?: LeagueProof;
  /** score penalties (failed ambitions, omission in the Concert) */
  penalties: { pts: number; until: number; why: string }[];
  /** ambitions achieved, by year (they count 40 years) */
  achieved: number[];
  /** stability damage of failed ambitions still running (AMB-11) */
  failures: { pts: number; since: number }[];
}
export interface PowerState {
  localGov: Record<string, LocalGov>;
  programs: Record<string, RegionPrograms>;
  trade: TradeState;
  ambitions: PowerAmbition[];
  ambSeq: number;
  blocks: AmbitionBlock[];
  leagues: { year: number; tables: LeagueTable[] }[];
  standing: Record<StateId, LeagueStanding>;
  neutralized: { area: AreaRef; until: number }[];
  /** AMB-13: the zones partitions created (areas of their own) */
  customAreas: Record<string, NamedAreaDef>;
}
export interface NamedAreaDef {
  id: string;
  name: string;
  provinces: ProvinceId[];
}
export interface Disposition {
  expand: number;
  industrialize: number;
  reform: number;
  riskTolerance: number;
}
