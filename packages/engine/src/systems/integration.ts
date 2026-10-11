// Negotiated integration of two states (docs/DECISIONS.md "Integração negociada"): confederation, personal union
// or consented annexation (the ruler abdicates for a title and an income, or agrees to a plebiscite).
// Pure assessment feeds diplomacy.acceptance(); execution and the great powers' reaction run once agreed.
import { commitmentAct } from './commitments';
import type { NationDef, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { blocName, pactOf } from './blocs';
import { powerScore, strengthRatio } from './rank';
import { annexState } from './territory';
import { addTreaty, grantCb } from './diplomacy';
import { convokeCongress } from './congress';

export type IntegrationLevel = 'confederation' | 'personal_union' | 'annex';
export type AnnexTerms = 'title' | 'plebiscite';
export const INTEGRATION_LEVELS: IntegrationLevel[] = ['confederation', 'personal_union', 'annex'];
export const INTEGRATION_PT: Record<IntegrationLevel, string> = { confederation: 'Confederação', personal_union: 'União pessoal', annex: 'Anexação consentida' };
export const ANNEX_TERMS_PT: Record<AnnexTerms, string> = { title: 'abdicação com título e renda', plebiscite: 'plebiscito' };

const threshold = (ctx: Ctx, l: IntegrationLevel) => (l === 'annex' ? ctx.bal.integration.annexT : l === 'personal_union' ? ctx.bal.integration.personalUnionT : ctx.bal.integration.confederationT);
/** Weight of the great powers' displeasure by level (the minor fears it; the powers resent it). */
const gpWeight = (ctx: Ctx, l: IntegrationLevel) => (l === 'annex' ? ctx.bal.integration.gpWeightAnnex : l === 'personal_union' ? ctx.bal.integration.gpWeightPersonalUnion : ctx.bal.integration.gpWeightConfederation);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function levelOf(params: Record<string, unknown>): IntegrationLevel {
  const l = params.level;
  return l === 'personal_union' || l === 'annex' ? l : 'confederation';
}
export function termsOf(params: Record<string, unknown>): AnnexTerms {
  return params.terms === 'title' ? 'title' : 'plebiscite';
}

/** A formable nation whose cultures include both primary cultures (Italy for Sardinia and Tuscany). */
export function sharedNation(ctx: Ctx, a: StateId, b: StateId): NationDef | undefined {
  const A = ctx.s.states[a];
  const B = ctx.s.states[b];
  if (!A || !B) return undefined;
  return ctx.content.nations.find((n) => n.formable && n.plausibility >= 10 && n.cultures.includes(A.primaryCulture) && n.cultures.includes(B.primaryCulture));
}

/** Strength (0–100) of the national movement of the state's own culture. */
export function nationalism(ctx: Ctx, id: StateId): number {
  const M = ctx.s.states[id];
  let n = 0;
  for (const mid of M?.movements ?? []) {
    const mv = ctx.s.movements[mid];
    if (mv && !mv.dead && (mv.kind === 'nationalist' || mv.kind === 'pan_national') && (!mv.culture || mv.culture === M.primaryCulture)) n = Math.max(n, mv.strength);
  }
  return n;
}

/** What the ruler is paid to step down: about a year of the state's revenue. */
export function abdicationCost(ctx: Ctx, to: StateId): number {
  return Math.max(10, Math.round((ctx.s.states[to]?.income ?? 0) * 12));
}

const inCustomsUnion = (ctx: Ctx, a: StateId, b: StateId) => ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(a) && t.members.includes(b));
const confederationOf = (ctx: Ctx, id: StateId) => ctx.s.diplomacy.treaties.find((t) => t.type === 'confederation' && t.members.includes(id));
const married = (ctx: Ctx, a: StateId, b: StateId) => {
  const cd = ctx.s.diplomacy.cooldowns ?? {};
  return [`dynastic_marriage:${a}:${b}`, `dynastic_marriage:${b}:${a}`].some((k) => cd[k] !== undefined && ctx.turn < cd[k]);
};
const monarchy = (ctx: Ctx, id: StateId) => ctx.s.states[id]?.government.includes('monarchy');

export interface PowerConcern {
  gp: StateId;
  name: string;
  /** strong: guarantor, ally or sphere master of the target; moderate: a rival neighbour */
  kind: 'strong' | 'moderate';
  why: string;
}

/** Pure: which great powers would mind `from` absorbing `to`, and why. */
export function powerConcerns(ctx: Ctx, from: StateId, to: StateId): PowerConcern[] {
  const out: PowerConcern[] = [];
  const B = ctx.s.states[to];
  for (const gp of ctx.liveStates()) {
    if (gp === from || gp === to || ctx.s.states[gp].tier !== 'great_power') continue;
    const name = ctx.s.states[gp].name;
    const guarantees = ctx.s.diplomacy.treaties.some((t) => t.type === 'guarantee' && t.members[0] === gp && t.members[1] === to);
    const ally = ctx.hasTreaty(gp, to, 'alliance') || ctx.hasTreaty(gp, to, 'defensive_pact');
    const sphere = B?.sphereOf === gp;
    if (guarantees || ally || sphere) {
      out.push({ gp, name, kind: 'strong', why: guarantees ? `garante a independência de ${B.name}` : sphere ? `tem ${B.name} na sua esfera` : `é aliado de ${B.name}` });
      continue;
    }
    if (ctx.neighbors(gp).some((n) => n === to || n === from) && ctx.relation(gp, from) < 0) out.push({ gp, name, kind: 'moderate', why: `vizinho e rival de ${ctx.stateName(from)}` });
  }
  return out;
}

export interface IntegrationAssessment {
  T: number;
  interest: number;
  blockers: string[];
  parts: Record<string, number>;
}

/** Pure: threshold, interest and blockers of an integration proposal from `from` to `to`. */
export function assessIntegration(ctx: Ctx, from: StateId, to: StateId, params: Record<string, unknown>): IntegrationAssessment {
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  const level = levelOf(params);
  const blockers: string[] = [];
  const parts: Record<string, number> = {};
  if (!A || !B) return { T: 999, interest: 0, blockers: ['Estado inexistente.'], parts };
  if (ctx.atWarWith(from, to)) blockers.push('Estão em guerra entre si.');
  if (B.tier === 'great_power') blockers.push('Uma grande potência não abre mão da soberania.');
  if (B.overlord && B.overlord !== from) blockers.push(`${B.name} é vassalo de ${ctx.stateName(B.overlord)}.`);
  if (A.overlord === to) blockers.push(`${A.name} é vassalo de ${B.name}.`);
  const nation = sharedNation(ctx, from, to);
  const union = inCustomsUnion(ctx, from, to);
  const confA = confederationOf(ctx, from);
  const confB = confederationOf(ctx, to);
  const sameConf = !!confA && confA === confB;
  const nat = nationalism(ctx, to);
  let interest = 0;
  if (union) parts.uniao_aduaneira = level === 'confederation' ? 15 : 10;
  if (nation) parts.nacao_comum = level === 'annex' ? Math.round(clamp(nat / 3, 0, 25)) : Math.round(clamp(nat / 4, 0, 20));
  switch (level) {
    case 'confederation': {
      if (!nation && !union) blockers.push('Sem nação comum nem união aduaneira, uma confederação não tem razão de ser.');
      if (sameConf) blockers.push('Já estão na mesma confederação.');
      else if (confB && confB.leader !== from) blockers.push(`${B.name} já pertence à ${confB.name ?? 'outra confederação'}.`);
      // spec 0.6.2 conf-1: a confederation is the country's pact; one pact each (its own confederation aside)
      for (const x of [from, to]) {
        const p = pactOf(ctx, x);
        if (p && !p.treatyId) blockers.push(`${ctx.stateName(x)} já está em ${blocName(ctx, p)}; saia antes para formar uma confederação.`);
      }
      // a common threat (a great power hostile to both) brings small states together
      const threat = ctx.liveStates().some((g) => ctx.s.states[g].tier === 'great_power' && g !== from && ctx.relation(g, from) < 0 && ctx.relation(g, to) < 0);
      if (threat) parts.ameaca_comum = 10;
      break;
    }
    case 'personal_union': {
      if (!monarchy(ctx, from) || !monarchy(ctx, to)) blockers.push('União pessoal só entre monarquias.');
      const heir = B.heir && ctx.s.characters[B.heir] && !ctx.s.characters[B.heir].died;
      const wed = married(ctx, from, to);
      if (heir && !wed) blockers.push(`A casa reinante de ${B.name} tem herdeiro; sem um casamento dinástico recente não há união pessoal.`);
      if (ctx.provincesOf(to).length > ctx.provincesOf(from).length) blockers.push(`${B.name} é maior: a coroa iria para o outro lado.`);
      if (wed) parts.casamento = 15;
      if (!heir) parts.sem_herdeiro = 15;
      break;
    }
    case 'annex': {
      if (!nation) blockers.push('Não há nação comum que justifique a união.');
      if (B.government === 'theocracy') blockers.push('O soberano pontífice não abdica do poder temporal.');
      const small = B.tier === 'minor' || (B.tier === 'secondary' && ctx.provincesOf(to).length * 2 <= ctx.provincesOf(from).length);
      if (!small) blockers.push(`${B.name} é grande demais para aceitar ser absorvido.`);
      if (strengthRatio(ctx, from, to) < 1.5) blockers.push(`${B.name} não vê em ${A.name} força para protegê-lo.`);
      // the ladder: a customs union or a confederation first, unless the nation already feels real
      if (!union && !sameConf && nat < ctx.bal.integration.annexNationalism) blockers.push(`Falta um laço prévio: união aduaneira, confederação ou um movimento nacional forte (${ctx.bal.integration.annexNationalism}+) em ${B.name}.`);
      const terms = termsOf(params);
      if (terms === 'title') {
        const cost = abdicationCost(ctx, to);
        if (A.treasury < cost) blockers.push(`Tesouro insuficiente para a compensação do soberano (${cost}).`);
        parts.compensacao = 15;
      } else parts.plebiscito = 5;
      if (sameConf) parts.confederacao = 10;
      if (B.stability < 0) parts.instabilidade = 10;
      break;
    }
  }
  // the minor fears the great powers that would mind
  const concerns = powerConcerns(ctx, from, to);
  const fear = concerns.reduce((s, c) => s + (c.kind === 'strong' ? (ctx.relation(c.gp, from) < 0 ? 25 : 10) : 5), 0);
  if (fear) parts.potencias = -Math.round(Math.min(40, fear) * gpWeight(ctx, level));
  interest = Object.values(parts).reduce((a, b) => a + b, 0);
  return { T: threshold(ctx, level), interest, blockers, parts };
}

/** Executes an agreed integration and the great powers' reaction. Returns pt-BR text. */
export function executeIntegration(ctx: Ctx, from: StateId, to: StateId, params: Record<string, unknown>): string {
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  const level = levelOf(params);
  const bName = B.name;
  const nation = sharedNation(ctx, from, to);
  // judged before anything changes hands (after an annexation `to` no longer exists)
  const concerns = powerConcerns(ctx, from, to);
  let text: string;
  let happened = true;
  const infamyBefore = A.infamy;
  switch (level) {
    case 'confederation': {
      const name = confederationOf(ctx, from)?.name ?? (nation ? `Confederação da ${nation.name}` : `Confederação de ${A.name}`);
      addTreaty(ctx, 'confederation', [from, to], undefined, name, from);
      ctx.addRelation(from, to, 10);
      A.prestige += 3;
      text = `${bName} entra na confederação liderada por ${A.name}: política externa e defesa em comum.`;
      break;
    }
    case 'personal_union':
      addTreaty(ctx, 'personal_union', [from, to]);
      ctx.addRelation(from, to, 10);
      A.prestige += 5;
      text = `As coroas de ${A.name} e ${bName} passam à mesma cabeça: ${bName} entra em união pessoal.`;
      break;
    case 'annex': {
      const terms = termsOf(params);
      if (terms === 'title') {
        const cost = abdicationCost(ctx, to);
        A.treasury -= cost;
        const ruler = ctx.s.characters[B.ruler];
        commitmentAct(ctx, from, 'annex', to);
        annexState(ctx, to, from);
        text = `${ruler?.name ?? 'O soberano'} abdica em troca de título e renda (${cost}); ${bName} integra-se a ${A.name}.`;
      } else {
        const union = inCustomsUnion(ctx, from, to);
        const conf = !!confederationOf(ctx, from) && confederationOf(ctx, from) === confederationOf(ctx, to);
        const p = clamp(ctx.bal.integration.plebisciteBase + nationalism(ctx, to) / 100 + (union ? 0.1 : 0) + (conf ? 0.1 : 0) + (B.stability < 0 ? 0.1 : 0), 0.2, 0.95);
        const yes = ctx.rng(`plebiscite:${to}:${ctx.turn}`).chance(p);
        if (yes) {
          commitmentAct(ctx, from, 'annex', to);
          annexState(ctx, to, from);
          text = `Plebiscito em ${bName}: a união com ${A.name} vence; ${bName} integra-se a ${A.name}.`;
        } else {
          happened = false;
          ctx.addRelation(from, to, -10);
          (ctx.s.diplomacy.cooldowns ??= {})[`integrate:${from}:${to}`] = ctx.turn + ctx.bal.integration.plebisciteRetryMonths;
          ctx.chronicle('treaty', [from, to], `Plebiscito em ${bName} rejeita a união com ${A.name}.`, { plebiscite: false }, 2);
          text = `O plebiscito em ${bName} rejeita a união (${Math.round(p * 100)}% de chance). ${bName} segue soberano.`;
        }
      }
      if (happened) {
        A.prestige += 5;
        A.infamy = Math.min(100, A.infamy + 2);
        ctx.s.stats.unifications++;
        ctx.chronicle('nation.formed', [from, to], `${bName} une-se a ${A.name} por acordo${terms === 'plebiscite' ? ' e plebiscito' : ''}.`, { by: from, joined: to, terms }, 3);
      }
      break;
    }
  }
  if (happened) {
    const reaction = reactToIntegration(ctx, from, concerns, level, bName, { before: infamyBefore, added: Math.max(0, A.infamy - infamyBefore) });
    if (reaction) text += ` ${reaction}`;
  }
  return text;
}

/** The great powers resent the integration: relations, a casus belli for the guarantors, a congress if several mind. */
function reactToIntegration(ctx: Ctx, from: StateId, concerns: PowerConcern[], level: IntegrationLevel, bName: string, infamy: { before: number; added: number }): string {
  const list = concerns.filter((c) => ctx.exists(c.gp));
  const w = gpWeight(ctx, level);
  const said: string[] = [];
  for (const c of list) {
    const delta = Math.round((c.kind === 'strong' ? 30 : 12) * w);
    ctx.addRelation(c.gp, from, -delta);
    if (c.kind === 'strong' && (level === 'annex' || ctx.relation(c.gp, from) < 0)) {
      grantCb(ctx, c.gp, from, 'treaty_violation', 36);
      said.push(`${c.name} protesta e reserva-se o direito de agir`);
    } else said.push(`${c.name} vê com desconfiança`);
  }
  const strong = list.filter((c) => c.kind === 'strong');
  if (level === 'annex' && strong.length >= 1 && list.length >= 2) {
    // its own question: recognize the union under guarantee, or condemn it (spec 0.5.0 con-6)
    convokeCongress(ctx, { topic: `A questão de ${bName}`, members: list.map((c) => c.gp), convokedBy: strong[0].gp, kind: 'union', subject: from, union: { joined: bName, infamyBefore: infamy.before, infamyAdded: infamy.added, objectors: list.map((c) => c.gp).sort() } });
    said.push('convoca-se um congresso');
  }
  if (said.length) ctx.chronicle('news', [from, ...list.map((c) => c.gp)], `Reação à integração de ${bName}: ${said.join('; ')}.`, {}, 2);
  return said.length ? `Reação: ${said.join('; ')}.` : '';
}
