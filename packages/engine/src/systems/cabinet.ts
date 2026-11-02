// Spec 0.8.0 § 4 (gab-1..gab-5, gab-11): the cabinet — four ministers (War, Interior "Estado", Navy, Finance) with a
// party, a conviction and a loyalty; portfolios with their autonomy; appointing and dismissing at a cost. Only the
// player and the great powers have one (the save stays small); the AI keeps deciding as before: the convictions only
// weigh on the player's council (council.ts).
import type { Autonomy, Cabinet, Character, CharacterId, CharacterRole, Ideology, Ministry, PortfolioId, StateId } from '@mp/shared';
import { MINISTRIES, PORTFOLIO_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { generateCharacter } from './characters';

export const MINISTRY_PT: Record<Ministry, string> = { war: 'Guerra', interior: 'Interior', navy: 'Marinha', finance: 'Finanças', foreign: 'Exterior' };
export const MINISTRY_ROLE: Record<Ministry, CharacterRole> = { war: 'minister_war', interior: 'minister_interior', navy: 'minister_navy', finance: 'minister_finance', foreign: 'minister_foreign' };
/** the competence a portfolio reads (the scale is 1..5) */
export const MINISTRY_SKILL: Record<Ministry, 'admin' | 'diplo' | 'mil'> = { war: 'mil', interior: 'admin', navy: 'mil', finance: 'admin', foreign: 'diplo' };
export const PORTFOLIO_PT: Record<PortfolioId, string> = {
  'war.fronts': 'Condução das frentes (todo mês)',
  'war.army': 'Exército: prioridade e recrutamento',
  'war.works': 'Quartéis, fortalezas, arsenais e manobras',
  'navy.war': 'Esquadras na guerra (todo mês)',
  'navy.fleet': 'Frota e prioridade da marinha',
  'navy.works': 'Bases navais',
  'interior.order': 'Ordem pública (Guarda Civil, repressão)',
  'interior.deals': 'Leis levadas à câmara',
  'interior.elections': 'Eleições e coalizão',
  'interior.schools': 'Escolas e universidades',
  'finance.budget': 'Impostos e orçamento civil',
  'finance.works': 'Obras civis (ferrovias, indústria, portos)',
  'finance.tariff': 'Tarifa (lei: vai à câmara)',
  'foreign.relations': 'Relações: manter aliados e aproximar (todo mês)',
  'foreign.spheres': 'Acordos de esferas com os rivais (conselho)',
  'interior.relief': 'Obras públicas e socorro nas regiões (conselho)',
  'interior.localgov': 'Governos locais: governadores, notáveis, concessões, visitas (conselho)',
  'foreign.crises': 'Crises: subir, manter, recuar ou compromisso (todo mês)',
  'interior.press': 'Imprensa: campanha e censura (conselho)',
  'foreign.congress': 'Congressos: mandar ou não a delegação',
  'finance.trade': 'Comércio: Leis do Trigo e escassez (conselho)',
  'finance.industry': 'Indústria: incentivos ao fundo privado',
  'navy.coaling': 'Estações de carvão onde há esquadra',
  'war.devastation': 'Devastar ou não o território ocupado',
  'foreign.limitations': 'Limitações de tratado: vigiar e rearmar',
  'navy.colonies': 'Colônias: regime, extração e revoltas',
  'interior.groups': 'Política para os grupos: favorecer um subgrupo ou o equilíbrio',
};
export const AUTONOMY_PT: Record<Autonomy, string> = { auto: 'Autônoma', ask: 'Com permissão', advise: 'Sem permissão' };
export function portfolioMinistry(p: PortfolioId): Ministry {
  return p.split('.')[0] as Ministry;
}
/** the portfolios that act every month (fronts), not at the council */
export const MONTHLY_PORTFOLIOS: PortfolioId[] = ['war.fronts', 'navy.war', 'interior.elections'];

export type Conviction = 'hawk' | 'dove' | 'expansionist' | 'cautious' | 'reformer' | 'order' | 'austere' | 'spender';
export const CONVICTION_PT: Record<Conviction, string> = {
  hawk: 'belicista',
  dove: 'prudente',
  expansionist: 'expansionista',
  cautious: 'cauteloso',
  reformer: 'reformista',
  order: 'da ordem',
  austere: 'austero',
  spender: 'gastador',
};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}
const has = (c: Character, ...t: string[]) => t.some((x) => c.traits.includes(x));
const ideo = (c: Character, ...i: Ideology[]) => i.includes(c.ideology);

/** gab-2: the minister's line in his ministry, from ideology and traits (the id breaks ties) */
export function convictionOf(c: Character, m: Ministry): Conviction {
  const coin = hash(`${c.id}/${m}`) % 2 === 0;
  switch (m) {
    case 'war':
      if (has(c, 'warlike', 'ambitious', 'proud') || ideo(c, 'nationalist')) return 'hawk';
      if (has(c, 'cautious', 'pragmatic', 'honest', 'pious')) return 'dove';
      return coin ? 'hawk' : 'dove';
    case 'navy':
      if (has(c, 'ambitious', 'warlike', 'cosmopolitan') || ideo(c, 'nationalist')) return 'expansionist';
      if (has(c, 'cautious', 'pious', 'stubborn')) return 'cautious';
      return coin ? 'expansionist' : 'cautious';
    case 'interior':
      if (has(c, 'reformer', 'liberal') || ideo(c, 'liberal', 'radical', 'socialist')) return 'reformer';
      if (has(c, 'authoritarian', 'reactionary') || ideo(c, 'reactionary', 'conservative', 'clerical', 'nationalist')) return 'order';
      return coin ? 'reformer' : 'order';
    case 'foreign':
      if (has(c, 'warlike', 'proud', 'ambitious') || ideo(c, 'nationalist')) return 'hawk';
      if (has(c, 'cautious', 'pragmatic', 'cosmopolitan', 'honest')) return 'dove';
      return coin ? 'hawk' : 'dove';
    case 'finance':
      if (has(c, 'cautious', 'pragmatic', 'pious', 'honest') || ideo(c, 'conservative', 'clerical')) return 'austere';
      if (has(c, 'ambitious', 'charismatic') || ideo(c, 'radical', 'socialist', 'nationalist')) return 'spender';
      return coin ? 'austere' : 'spender';
  }
}
/** Finance: free trade or protection */
export function tradeOf(c: Character): 'free' | 'protect' {
  if (ideo(c, 'liberal', 'radical') || has(c, 'cosmopolitan')) return 'free';
  if (ideo(c, 'nationalist', 'conservative', 'reactionary')) return 'protect';
  return hash(`${c.id}/trade`) % 2 === 0 ? 'free' : 'protect';
}

/** gab-1: who keeps a cabinet — the player (not in observer or autopilot) and the great powers */
export function hasCabinet(ctx: Ctx, id: StateId): boolean {
  const st = ctx.s.states[id];
  if (!st || !ctx.exists(id) || st.tier === 'insurgent' || st.flags.rebel) return false;
  return (id === ctx.player && !ctx.s.meta.observer) || st.tier === 'great_power';
}

/** gab-4: the portfolios at the start, from the switches the player had (0.7.0 saves keep their choices) */
export function defaultPortfolios(ctx: Ctx, id: StateId): Record<PortfolioId, Autonomy> {
  const st = ctx.s.settings; // the player's switches; a great power's portfolios only show at its court
  const out = {} as Record<PortfolioId, Autonomy>;
  for (const p of PORTFOLIO_IDS) out[p] = 'ask';
  out['war.fronts'] = st.autoWar ? 'auto' : 'advise';
  out['navy.war'] = out['war.fronts'];
  out['war.army'] = 'ask';
  out['war.works'] = 'ask';
  out['navy.fleet'] = 'auto';
  out['navy.works'] = 'ask';
  out['interior.order'] = 'ask';
  out['interior.deals'] = 'advise';
  out['interior.elections'] = st.autoPolitics ? 'auto' : 'advise';
  out['interior.schools'] = 'auto';
  out['finance.budget'] = st.autoEconomy ? 'auto' : 'ask';
  out['finance.works'] = 'auto';
  out['finance.tariff'] = 'ask';
  out['foreign.relations'] = 'auto';
  out['foreign.spheres'] = 'auto';
  out['interior.relief'] = 'auto';
  out['interior.localgov'] = 'auto';
  out['foreign.crises'] = 'ask';
  out['interior.press'] = 'ask';
  out['foreign.congress'] = 'ask';
  out['finance.trade'] = 'ask';
  out['finance.industry'] = 'auto';
  out['navy.coaling'] = 'auto';
  out['war.devastation'] = 'ask';
  out['foreign.limitations'] = 'ask';
  out['navy.colonies'] = 'ask';
  out['interior.groups'] = 'advise';
  return out;
}

/** the switches the engine reads follow the portfolios (gab-4) */
export function syncSwitches(ctx: Ctx): void {
  const me = ctx.player;
  const cab = ctx.s.states[me]?.cabinet;
  if (!cab || ctx.s.meta.observer || ctx.s.meta.autopilot) return;
  ctx.s.settings.autoWar = cab.portfolios['war.fronts'] === 'auto';
  ctx.s.settings.autoEconomy = cab.portfolios['finance.budget'] === 'auto';
  ctx.s.settings.autoPolitics = cab.portfolios['interior.elections'] === 'auto';
}

function alive(ctx: Ctx, cid: CharacterId | undefined, id: StateId): boolean {
  const c = cid ? ctx.s.characters[cid] : undefined;
  return !!c && !c.died && c.state === id;
}

/** the party a character stands for: his own, or the party of the state that shares his ideology (cabinet first) */
export function partyOf(ctx: Ctx, id: StateId, c: Character): string | undefined {
  const P = ctx.s.states[id]?.politics;
  if (!P) return undefined;
  if (c.party && P.parties.some((p) => p.id === c.party && !p.banned)) return c.party;
  const led = P.parties.find((p) => p.leader === c.id && !p.banned);
  if (led) return led.id;
  const cab = ctx.s.states[id].parliament?.cabinet ?? [];
  const same = P.parties.filter((p) => !p.banned && p.ideology === c.ideology);
  return (same.find((p) => cab.includes(p.id)) ?? same[0])?.id;
}

const CANDIDATE_ROLES: CharacterRole[] = ['minister', 'minister_war', 'minister_interior', 'minister_navy', 'minister_finance', 'minister_foreign', 'diplomat', 'industrialist', 'general', 'admiral', 'none'];
/** gab-5: the best candidates for a ministry among the state's people (not the ruler, heir, head of government or another minister) */
export function candidatesFor(ctx: Ctx, id: StateId, m: Ministry, n = 3): Character[] {
  const st = ctx.s.states[id];
  const cab = st.cabinet;
  const busy = new Set<string>([st.ruler, st.heir ?? '', st.headOfGovernment ?? '', ...(cab ? Object.values(cab.ministers) : [])]);
  const skill = MINISTRY_SKILL[m];
  const fits = (c: Character) => {
    if (c.role === 'general') return m === 'war';
    if (c.role === 'admiral') return m === 'navy' || m === 'war';
    if (c.role === 'industrialist') return m === 'finance';
    if (c.role === 'diplomat') return m === 'foreign';
    return true;
  };
  return Object.values(ctx.s.characters)
    .filter((c) => c.state === id && !c.died && !busy.has(c.id) && CANDIDATE_ROLES.includes(c.role) && fits(c))
    .sort((a, b) => b.competence[skill] - a.competence[skill] || (a.id < b.id ? -1 : 1))
    .slice(0, n);
}

function newMinister(ctx: Ctx, id: StateId, m: Ministry | null): Character {
  const st = ctx.s.states[id];
  const P = st.politics;
  const cabParties = st.parliament?.cabinet ?? [];
  // a party of the cabinet (or any party when the chamber has none in office); no chamber: the ruling ideology
  const party = P?.parties.filter((p) => !p.banned && (cabParties.length ? cabParties.includes(p.id) : true)).sort((a, b) => (a.id < b.id ? -1 : 1));
  const pick = party?.length ? party[(hash(`${id}/${ctx.turn}/${m ?? 'spare'}/${Object.keys(ctx.s.characters).length}`) % party.length) >>> 0] : undefined;
  const c = generateCharacter(ctx, {
    state: id,
    role: m ? MINISTRY_ROLE[m] : 'minister',
    culture: st.primaryCulture,
    religion: st.stateReligion,
    ideology: pick?.ideology ?? st.rulingIdeology,
    minAge: 38,
    maxAge: 66,
  });
  if (pick) c.party = pick.id;
  return c;
}

function freshCabinet(ctx: Ctx, id: StateId): Cabinet {
  return {
    ministers: {} as Cabinet['ministers'],
    portfolios: defaultPortfolios(ctx, id),
    nextCouncil: ctx.turn + (ctx.s.settings.councilEvery ?? 3),
    directives: [],
    record: [],
  };
}

/** Fills a ministry with the best candidate (or a new one), free: deaths, resignations and a new game (gab-1). */
function fillMinistry(ctx: Ctx, id: StateId, m: Ministry): Character {
  const st = ctx.s.states[id];
  const c = candidatesFor(ctx, id, m, 1)[0] ?? newMinister(ctx, id, m);
  st.cabinet!.ministers[m] = c.id;
  if (m === 'foreign') st.foreignMinister = c.id;
  c.party ??= partyOf(ctx, id, c);
  c.loyalty = ctx.bal.cabinet.loyaltyStart;
  return c;
}

export function ensureCabinet(ctx: Ctx, id: StateId): void {
  if (!hasCabinet(ctx, id)) return;
  const st = ctx.s.states[id];
  st.cabinet ??= freshCabinet(ctx, id);
  // a save from before a portfolio existed (0.10.0 min-1: the Foreign ministry) gets its default
  const defaults = defaultPortfolios(ctx, id);
  for (const p of PORTFOLIO_IDS) st.cabinet.portfolios[p] ??= defaults[p];
  const filled: string[] = [];
  for (const m of MINISTRIES) {
    if (alive(ctx, st.cabinet.ministers[m], id)) continue;
    const before = st.cabinet.ministers[m];
    const c = fillMinistry(ctx, id, m);
    if (before && ctx.isPlayer(id)) filled.push(`${c.name} assume a pasta de ${MINISTRY_PT[m]}.`);
  }
  // spare candidates, so every ministry has someone to choose from
  const spare = Object.values(ctx.s.characters).filter((c) => c.state === id && !c.died && c.role === 'minister' && !Object.values(st.cabinet!.ministers).includes(c.id)).length;
  for (let i = spare; i < ctx.bal.cabinet.spares; i++) newMinister(ctx, id, null).loyalty = ctx.bal.cabinet.loyaltyStart;
  for (const t of filled) ctx.ticker(t, { kind: 'state', id }, 1);
}

export function ensureCabinets(ctx: Ctx): void {
  const ids = [ctx.player, ...ctx.liveStates().filter((x) => ctx.s.states[x].tier === 'great_power')].filter((x, i, a) => a.indexOf(x) === i).sort();
  for (const id of ids) ensureCabinet(ctx, id);
  // a great power that fell from the rank keeps nobody: its cabinet is dropped (its people stay at court)
  for (const id of ctx.liveStates()) if (ctx.s.states[id].cabinet && !hasCabinet(ctx, id)) delete ctx.s.states[id].cabinet;
}

/** gab-5: what appointing `c` costs: legitimacy by distance from the cabinet (spec 0.11.0 cap-1: no political capital) */
export function appointCost(ctx: Ctx, id: StateId, c: Character): { legitimacy: number; tier: 'same' | 'coalition' | 'none' | 'opposition'; trustLoss?: number } {
  const b = ctx.bal.cabinet;
  const st = ctx.s.states[id];
  const cab = st.parliament?.cabinet ?? [];
  const party = partyOf(ctx, id, c);
  const tier: 'same' | 'coalition' | 'none' | 'opposition' = !party ? 'none' : party === cab[0] ? 'same' : cab.includes(party) ? 'coalition' : cab.length ? 'opposition' : 'same';
  const cost = b.appointCost[tier];
  const legitimacy = Math.round((cost / b.courtLegitimacyDiv) * 10) / 10;
  if (!st.politics || !st.parliament) return { legitimacy, tier };
  return { legitimacy, tier, trustLoss: tier === 'opposition' ? b.oppositionTrust : undefined };
}

function trust(ctx: Ctx, id: StateId, party: string | undefined, d: number): void {
  const p = party ? ctx.s.states[id].politics?.parties.find((x) => x.id === party) : undefined;
  if (p) p.trust = Math.max(0, Math.min(100, Math.round((p.trust + d) * 10) / 10));
}

export function appointBlocked(ctx: Ctx, id: StateId, m: Ministry, cid: CharacterId): string | null {
  const st = ctx.s.states[id];
  if (!st?.cabinet) return 'Sem gabinete.';
  const c = ctx.s.characters[cid];
  if (!c || c.died || c.state !== id) return 'Candidato inexistente.';
  if (st.cabinet.ministers[m] === cid) return 'Já é o ministro.';
  if (Object.values(st.cabinet.ministers).includes(cid)) return `${c.name} já tem outra pasta.`;
  if ([st.ruler, st.heir, st.headOfGovernment].includes(cid)) return `${c.name} não pode ser ministro.`;
  const cost = appointCost(ctx, id, c);
  if (st.legitimacy < cost.legitimacy) return 'Legitimidade insuficiente.';
  return null;
}

/** gab-5: dismiss the minister of `m` and appoint `cid`, paying the cost; the parties feel it */
export function appointMinister(ctx: Ctx, id: StateId, m: Ministry, cid: CharacterId): string | null {
  const why = appointBlocked(ctx, id, m, cid);
  if (why) return why;
  const b = ctx.bal.cabinet;
  const st = ctx.s.states[id];
  const cab = st.cabinet!;
  const c = ctx.s.characters[cid];
  const cost = appointCost(ctx, id, c);
  st.legitimacy = Math.max(0, st.legitimacy - cost.legitimacy);
  if (cost.trustLoss) for (const p of st.parliament?.cabinet ?? []) trust(ctx, id, p, -cost.trustLoss);
  const old = ctx.s.characters[cab.ministers[m]];
  if (old && !old.died) {
    trust(ctx, id, old.party, -(b.inOfficeTrust + b.dismissTrust));
    if (old.role === MINISTRY_ROLE[m]) old.role = 'minister';
  }
  cab.ministers[m] = cid;
  c.party ??= partyOf(ctx, id, c);
  c.loyalty = b.loyaltyStart;
  trust(ctx, id, c.party, b.inOfficeTrust);
  record(ctx, id, m, `Nomeado para a pasta de ${MINISTRY_PT[m]}${old ? `, no lugar de ${old.name}` : ''}.`);
  return null;
}

export function record(ctx: Ctx, id: StateId, m: Ministry, text: string, error?: boolean): void {
  const cab = ctx.s.states[id]?.cabinet;
  if (!cab) return;
  cab.record.unshift({ turn: ctx.turn, ministry: m, minister: cab.ministers[m], text, ...(error ? { error: true } : {}) });
  cab.record = cab.record.slice(0, ctx.bal.cabinet.recordKeep);
}

export function changeLoyalty(ctx: Ctx, cid: CharacterId | undefined, d: number): void {
  const c = cid ? ctx.s.characters[cid] : undefined;
  if (!c) return;
  c.loyalty = Math.max(0, Math.min(10, Math.round(((c.loyalty ?? ctx.bal.cabinet.loyaltyStart) + d) * 10) / 10));
}
export const partyTrust = trust;

/** Monthly: cabinets filled, a year of service adds loyalty, the switches follow the portfolios. */
export function cabinetMonthly(ctx: Ctx): void {
  ensureCabinets(ctx);
  if (ctx.date.month === 1)
    for (const id of ctx.liveStates()) {
      const cab = ctx.s.states[id].cabinet;
      if (cab) for (const m of MINISTRIES) changeLoyalty(ctx, cab.ministers[m], ctx.bal.cabinet.yearlyLoyalty);
    }
  syncSwitches(ctx);
}

/** gab-4: the ruler sets a portfolio's autonomy (the fronts and the squadrons move together) */
export function setPortfolio(ctx: Ctx, p: PortfolioId, a: Autonomy): string | null {
  const cab = ctx.s.states[ctx.player]?.cabinet;
  if (!cab) return 'Sem gabinete.';
  if (!PORTFOLIO_IDS.includes(p)) return 'Pasta inexistente.';
  cab.portfolios[p] = a;
  if (p === 'war.fronts') cab.portfolios['navy.war'] = a;
  if (p === 'navy.war') cab.portfolios['war.fronts'] = a;
  syncSwitches(ctx);
  return null;
}
