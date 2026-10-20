// Diplomacy mechanics (docs/03 § 5): relations, attitude, treaties, casus belli, infamy, acceptance S/T,
// AI diplomatic actions and messages to the player.
import { note, noteDrift, warKey } from './review';
import { affinityBlock, governmentAffinity } from './government';
import { joinWarLock, lawLock } from './lawbook';
import { applyTerms, termParts } from './treaties';
import { moveOpinion } from './opinion';
import type { AutonomyLevel, CasusBelli, CasusBelliType, DiploActionKind, GameDate, PeaceTerm, StateId, Treaty, TreatyType, War } from '@mp/shared';
import { addMonths, compareDates, pairKey, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { militaryStrength, powerScore, strengthRatio } from './rank';
import { TREATY_PT } from '../rules/describe';
import { transferProvince } from './territory';
import { provinceProduction } from './economy';
import { assessIntegration, executeIntegration } from './integration';
import { packageAcceptance, executePackage } from './agenda';
import { addGrievance, grievanceMonthly, grievanceTerm } from './grievance';
import { commitmentAct, defaultCommitment } from './commitments';
import { canHold, provinceInfamy, termCost } from './war';
import { AUTONOMY_PT, autonomyOf, enterSphere, influenceOf, leaveSphere, mission, setAutonomy, sphereBlock } from './spheres';
import { hasInterestIn, interestsOf, isSubregion, regionOf, subregionName, subregionProvinces, subregionsOf } from './regions';
import { PURPOSE_PT, laborShortage, preferList } from './population';
import { actAlone, dropThirdPartyTreaties, treatyBond } from './loyalty';
import { declareWar, sideOf } from './war';
import { blocHead, evaluateEnemyPeace, scoreAgainst, willOf } from './peace';
import { favorsMonthly, resolveFavor } from './favors';
import { LINKED_ACTIONS, canReach, linkRules, recordMarriage } from './links';
import { commonRivals, isRival } from './rivals';
import { celebrateMarriage, tieBetween } from './court';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

// ------------------------------------------------------------------ treaties
export function addTreaty(ctx: Ctx, type: TreatyType, members: StateId[], expires?: GameDate, name?: string, leader?: StateId): Treaty | undefined {
  if (members.some((m) => !ctx.s.states[m])) return undefined;
  if (members.length === 2 && ctx.hasTreaty(members[0], members[1], type) && type !== 'customs_union' && type !== 'confederation') return undefined;
  if (type === 'customs_union' || type === 'confederation') {
    // join existing multilateral treaty led by members[0] when it exists
    const existing = ctx.s.diplomacy.treaties.find((t) => t.type === type && t.members.includes(members[0]));
    if (existing) {
      for (const m of members) if (!existing.members.includes(m)) existing.members.push(m);
      ctx.treatiesChanged();
      return existing;
    }
  }
  // 0.17.6: a sphere is a bond, not only a record: the protected state's sphereOf is what the engine reads
  // (deterrence, release, the views); the Cronista or an audience asking for one goes through enterSphere
  if (type === 'sphere') {
    const [g, x] = members;
    const G = ctx.s.states[g];
    const X = ctx.s.states[x];
    if (members.length !== 2 || G.tier !== 'great_power' || X.tier === 'great_power' || X.overlord) return undefined;
    enterSphere(ctx, g, x);
    return ctx.s.diplomacy.treaties.find((t) => t.type === 'sphere' && t.members[0] === g && t.members[1] === x);
  }
  const t: Treaty = { id: ctx.uid('tr'), type, members: [...members], started: { ...ctx.date }, expires, name, leader: leader ?? (type === 'customs_union' ? members[0] : undefined) };
  ctx.s.diplomacy.treaties.push(t);
  if (type === 'vassalage' || type === 'personal_union') {
    const [o, v] = members;
    if (ctx.s.states[v] && !ctx.s.states[v].overlord) {
      ctx.s.states[v].overlord = o;
      if (!ctx.s.states[o].vassals.includes(v)) ctx.s.states[o].vassals.push(v);
      // a vassal's treaties with third parties fall (spec 0.5.0 vas-1)
      dropThirdPartyTreaties(ctx, v);
    }
  }
  if (type !== 'truce') {
    const text = `${TREATY_PT[type] ?? type}: ${members.map((m) => ctx.stateName(m)).join(' e ')}.`;
    ctx.chronicle('treaty', members, text.charAt(0).toUpperCase() + text.slice(1), { type }, type === 'alliance' || type === 'vassalage' ? 2 : 1);
  }
  return t;
}

export function breakTreaty(ctx: Ctx, a: StateId, b: StateId, type: TreatyType): void {
  const before = ctx.s.diplomacy.treaties.length;
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties
    .map((t) => {
      if (t.type !== type || !t.members.includes(a) || !t.members.includes(b)) return t;
      if (t.members.length > 2) {
        const members = t.members.filter((m) => m !== a);
        // the leader leaving hands the union to its largest industry (spec 0.5.0 dip-1)
        const leader = t.leader === a ? members.slice().sort((x, y) => ctx.industryTotal(y) - ctx.industryTotal(x) || (x < y ? -1 : 1))[0] : t.leader;
        return { ...t, members, leader };
      }
      return null;
    })
    .filter((t): t is Treaty => !!t && t.members.length >= 2);
  if (ctx.s.diplomacy.treaties.length !== before || type === 'customs_union') {
    if (type === 'vassalage' || type === 'personal_union') {
      const va = ctx.s.states[a];
      const vb = ctx.s.states[b];
      if (va?.overlord === b) {
        va.overlord = undefined;
        markIndependence(ctx, a, b);
      }
      if (vb?.overlord === a) {
        vb.overlord = undefined;
        markIndependence(ctx, b, a);
      }
      if (va) va.vassals = va.vassals.filter((x) => x !== b);
      if (vb) vb.vassals = vb.vassals.filter((x) => x !== a);
    }
    ctx.addRelation(a, b, -ctx.bal.bonds.breakRelations);
    ctx.chronicle('treaty', [a, b], `Rompida a ${TREATY_PT[type] ?? type} entre ${ctx.stateName(a)} e ${ctx.stateName(b)}.`, { type }, 1);
  }
}

// ------------------------------------------------------------------ goodwill (lasting diplomacy)
export const GOODWILL_CAP = 30;
export function goodwill(ctx: Ctx, a: StateId, b: StateId): number {
  return ctx.s.diplomacy.goodwill?.[pairKey(a, b)] ?? 0;
}
/** Only gestures involving the player accrue lasting goodwill: the AI's diplomacy was calibrated on the plain
 * monthly drift (autorun A4), and the problem goodwill solves — sustained courtship undone by drift — is the player's. */
export function addGoodwill(ctx: Ctx, a: StateId, b: StateId, d: number): void {
  if (!ctx.isPlayer(a) && !ctx.isPlayer(b)) return;
  const g = (ctx.s.diplomacy.goodwill ??= {});
  const k = pairKey(a, b);
  const v = clamp((g[k] ?? 0) + d, -GOODWILL_CAP, GOODWILL_CAP);
  if (Math.abs(v) < 0.5) delete g[k];
  else g[k] = Math.round(v * 10) / 10;
}

// ------------------------------------------------------------------ repeat limits
/** Months before the same gesture toward the same state can be repeated (a marriage is not renewed every month). */
export const DIPLO_COOLDOWN: Partial<Record<DiploActionKind, number>> = {
  improve_relations: 6,
  dynastic_marriage: 120,
  subsidy: 12,
  insult: 12,
  support_movement: 6,
  recognize: 9999,
  mission: 6,
  request_autonomy: 24,
  protest: 12,
  offer_subjection: 12,
};

/** what cannot be signed with a state at war against us (spec 0.5.0 dip-13) */
const WAR_BLOCKED: DiploActionKind[] = ['immigration_treaty', 'alliance', 'defensive_pact', 'non_aggression', 'military_access', 'guarantee', 'sphere', 'customs_union', 'join_union', 'dynastic_marriage', 'request_guarantee', 'request_sphere', 'join_war', 'integrate', 'mission', 'request_autonomy'];

/** the customs union a state leads, or the one it belongs to */
export function unionOf(ctx: Ctx, id: StateId): Treaty | undefined {
  return ctx.s.diplomacy.treaties.find((t) => t.type === 'customs_union' && t.members.includes(id));
}
export function unionLedBy(ctx: Ctx, id: StateId): Treaty | undefined {
  return ctx.s.diplomacy.treaties.find((t) => t.type === 'customs_union' && (t.leader ?? t.members[0]) === id);
}
function unionName(t: Treaty | undefined): string {
  return t?.name ?? 'união aduaneira';
}

/** a smaller state asks `gp` to take it into its sphere: everything a sphere needs except the influence (dip-9) */
function sphereAskBlock(ctx: Ctx, gp: StateId, asker: StateId): string | null {
  const G = ctx.s.states[gp];
  const A = ctx.s.states[asker];
  if (!G || !A) return 'Estado inexistente.';
  if (G.tier !== 'great_power') return 'Só uma grande potência tem esfera de influência.';
  if (A.tier === 'great_power') return 'Uma grande potência não entra na esfera de outra.';
  if (A.overlord) return `${A.name} é dependência de ${ctx.stateName(A.overlord)}.`;
  if (A.sphereOf === gp) return `${A.name} já está na esfera de ${G.name}.`;
  if (!hasInterestIn(ctx, gp, asker)) return `${A.name} fica fora dos continentes de interesse de ${G.name}.`;
  return null;
}
function cooldownKey(action: DiploActionKind, from: StateId, to: StateId, params: Record<string, unknown>): string {
  return action === 'support_movement' ? `${action}:${from}:${params.movement ?? to}` : `${action}:${from}:${to}`;
}
/** a refused offer to enter the empire waits a year (spec 0.6.1 imp-2; refused in the audience since 0.6.2) */
export function refuseSubjection(ctx: Ctx, from: StateId, to: StateId): void {
  startCooldown(ctx, 'offer_subjection', from, to);
}
function startCooldown(ctx: Ctx, action: DiploActionKind, from: StateId, to: StateId, params: Record<string, unknown> = {}): void {
  const m = DIPLO_COOLDOWN[action];
  if (!m) return;
  (ctx.s.diplomacy.cooldowns ??= {})[cooldownKey(action, from, to, params)] = ctx.turn + m;
}

/** Why this action cannot be taken now (repeat limits, things already done), or null. Pure. */
export function diploBlocked(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}, skipLaw = false): string | null {
  const B = ctx.s.states[to];
  if (!B) return 'Estado inexistente.';
  const A = ctx.s.states[from];
  if (WAR_BLOCKED.includes(action) && ctx.atWarWith(from, to)) return `Em guerra com ${B.name}: tratados só depois da paz.`;
  // a vassal's foreign policy belongs to its overlord (vas-1); the vassal may defy it at a price (vas-2)
  const bond = treatyBond(ctx, from, to, action);
  if (bond) {
    const own = !!A?.overlord && A.overlord !== to && !(B.overlord && B.overlord !== from);
    if (!(own && params.defy === true)) return bond;
  }
  const until = ctx.s.diplomacy.cooldowns?.[cooldownKey(action, from, to, params)];
  if (action === 'improve_relations') {
    const last = ctx.s.worldFlags[`improve:${from}:${to}`] as number | undefined;
    if (last !== undefined && ctx.turn - last < 6) return `Gestões recentes: aguarde ${6 - (ctx.turn - last)} mês(es).`;
  }
  if (until !== undefined && ctx.turn < until) {
    if (action === 'recognize') return `${B.name} já foi reconhecido.`;
    const left = until - ctx.turn;
    const when = left >= 12 ? `${Math.ceil(left / 12)} ano(s)` : `${left} mês(es)`;
    if (action === 'integrate') return `Um plebiscito acaba de rejeitar a união; nova consulta só em ${when}.`;
    if (action === 'offer_subjection') return `${B.name} recusou há pouco; nova proposta em ${left} mês(es).`;
    return action === 'dynastic_marriage' ? `Já houve um casamento entre as casas reinantes; outro só em ${when}.` : `Feito há pouco; de novo em ${when}.`;
  }
  const treatyOf: Partial<Record<DiploActionKind, TreatyType>> = { alliance: 'alliance', defensive_pact: 'defensive_pact', non_aggression: 'non_aggression', military_access: 'military_access', guarantee: 'guarantee', sphere: 'sphere' };
  const t = treatyOf[action];
  if (t && ctx.hasTreaty(from, to, t)) return `Já existe ${TREATY_PT[t] ?? t} com ${B.name}.`;
  if (action === 'sphere') {
    const why = sphereBlock(ctx, from, to);
    if (why) return why;
  }
  if (action === 'immigration_treaty') {
    const why = immigrationTreatyBlock(ctx, from, to, params);
    if (why) return why;
  }
  if (action === 'mission') {
    if (ctx.s.states[from]?.tier !== 'great_power') return 'Só uma grande potência disputa influência.';
    if (B.tier === 'great_power' || B.tier === 'insurgent') return 'Missões só em Estados menores.';
    if (!hasInterestIn(ctx, from, to)) return `${B.name} fica fora dos seus continentes de interesse.`;
  }
  // a protected state does not ally with its protector's rivals (docs/11 § 7.3)
  if (action === 'alliance' || action === 'defensive_pact') {
    const A = ctx.s.states[from];
    if (B.sphereOf && ctx.s.states[B.sphereOf]?.strategy?.contain.includes(from)) return `${B.name} está na esfera de ${ctx.stateName(B.sphereOf)}, rival de vocês.`;
    if (A?.sphereOf && ctx.s.states[A.sphereOf]?.strategy?.contain.includes(to)) return `${ctx.stateName(A.sphereOf)}, que nos protege, não admite essa aliança.`;
  }
  if (action === 'fabricate_claim') {
    // spec 0.10.0 dip-5: a claim on land no army of ours can reach is worth nothing
    if (ctx.bal.features.links && !canReach(ctx, from, to)) return `${A?.name ?? ''} não tem como levar tropas até ${B.name}.`.trim();
    if (ctx.s.worldFlags[`fabricate:${from}:${to}`] !== undefined) return 'Agentes já trabalham nessa reivindicação.';
    if (ctx.s.diplomacy.casusBelli.some((c) => c.from === from && c.to === to && c.type === 'fabricated' && compareDates(c.expires, ctx.date) >= 0)) return 'A reivindicação forjada já está pronta.';
  }
  if (action === 'support_movement') {
    const m = ctx.s.movements[params.movement as string];
    if (!m || m.dead || m.state !== to) return 'Escolha um movimento deste Estado.';
    if (Number(ctx.s.worldFlags[`protest:${from}:${to}`] ?? -1) > ctx.turn) return `Prometemos a ${B.name} parar de financiar agitadores lá.`;
  }
  // spec 0.5.0 § 2: unions, protection, autonomy, protests, spheres and vassals
  if (action === 'customs_union') {
    const mine = unionOf(ctx, from);
    const theirs = unionOf(ctx, to);
    if (mine && theirs === mine) return 'Já estão na mesma união aduaneira.';
    if (mine && (mine.leader ?? mine.members[0]) !== from) return `Só ${ctx.stateName(mine.leader ?? mine.members[0])}, que lidera a ${unionName(mine)}, convida novos membros.`;
    if (theirs) return `${B.name} já é membro da ${unionName(theirs)}; teria de sair antes.`;
  }
  if (action === 'join_union') {
    const u = unionLedBy(ctx, to);
    if (!u) return `${B.name} não lidera uma união aduaneira.`;
    if (u.members.includes(from)) return `Já somos membros da ${unionName(u)}.`;
    const mine = unionOf(ctx, from);
    if (mine) return `Para entrar, saia antes da ${unionName(mine)}.`;
  }
  if (action === 'request_guarantee') {
    if (A?.tier === 'great_power') return 'Uma grande potência não pede garantias.';
    if (B.tier !== 'great_power') return 'Só se pede garantia a uma grande potência.';
    if (ctx.hasTreaty(to, from, 'guarantee')) return `${B.name} já garante a nossa independência.`;
  }
  if (action === 'request_sphere') {
    const why = sphereAskBlock(ctx, to, from);
    if (why) return why;
  }
  if (action === 'request_autonomy') {
    if (A?.overlord !== to) return `Não somos vassalos de ${B.name}.`;
    if (autonomyOf(ctx, from) === 'dominion') return 'Já temos autogoverno pleno.';
  }
  if (action === 'protest') {
    const rec = (ctx.s.diplomacy.agents ?? []).find((x) => x.by === to && x.target === from && !x.protest && ctx.turn - x.turn <= 12);
    if (!rec) return `Não há agentes de ${B.name} a denunciar.`;
  }
  if (action === 'offer_subjection') {
    if (B.tier === 'great_power') return `${B.name} é uma grande potência: não se torna súdita de ninguém por tratado.`;
    if (B.overlord) return `${B.name} já é súdito de ${ctx.stateName(B.overlord)}.`;
    if (B.tier === 'insurgent' || B.flags.native !== undefined) return `${B.name} não é um Estado soberano.`;
    if (A?.overlord && A.autonomy !== 'dominion') return 'Sem política externa própria, não se recebem súditos.';
    if (!SUBJECTION_RUNGS.includes(subjectionRung(params))) return 'Degrau inválido.';
    if (B.sphereOf && B.sphereOf !== from) return `${B.name} está na esfera de ${ctx.stateName(B.sphereOf)}.`;
  }
  if (action === 'leave_sphere' && A?.sphereOf !== to) return `Não estamos na esfera de ${B.name}.`;
  if (action === 'release_sphere' && B.sphereOf !== from) return `${B.name} não está na nossa esfera.`;
  if (action === 'grant_independence' && B.overlord !== from) return `${B.name} não é nosso vassalo.`;
  if (action === 'break_treaty') {
    const type = params.type as TreatyType;
    if (!['alliance', 'defensive_pact', 'guarantee', 'non_aggression', 'military_access', 'customs_union', 'confederation'].includes(type)) return 'Esse vínculo não se rompe assim.';
    if (!ctx.s.diplomacy.treaties.some((t) => t.type === type && t.members.includes(from) && t.members.includes(to))) return `Não há ${TREATY_PT[type] ?? type} com ${B.name}.`;
  }
  // spec 0.17.0 leg-5: a law forbids it (the same check for the player, the AI and the LLM); the treaties check it
  // in acceptance, after their own reasons
  // spec 0.17.0 gov-2: the leading party bars a war on a friend, an alliance with a foe
  if (action === 'declare_war' || action === 'alliance') {
    const why = affinityBlock(ctx, from, to, action);
    if (why) return why;
  }
  const lock = skipLaw ? null : diploLawLock(ctx, from, to, action, params);
  if (lock) return lock;
  return null;
}

/** leg-5: the law that forbids the action (its text). For join_war it is the asked state's law, since it is the one
 *  that enters the war (with neutrality's exception: the defence of whoever guarantees it). */
function diploLawLock(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown>): string | null {
  if (action !== 'join_war') return lawLock(ctx, from, to, action, params)?.text ?? null;
  const w = ctx.warsOf(from).find((x) => !sideOf(x, to));
  const side = w && sideOf(w, from);
  if (!w || !side) return null;
  return joinWarLock(ctx, to, side === 'att' ? w.attackers : w.defenders, side, from)?.text ?? null;
}

// ------------------------------------------------------------------ casus belli
export function grantCb(ctx: Ctx, from: StateId, to: StateId, type: CasusBelliType, months: number): void {
  if (!ctx.s.states[from] || !ctx.s.states[to] || from === to) return;
  const existing = ctx.s.diplomacy.casusBelli.find((c) => c.from === from && c.to === to && c.type === type);
  const expires = addMonths(ctx.date, months);
  if (existing) {
    existing.expires = compareDates(expires, existing.expires) > 0 ? expires : existing.expires;
    return;
  }
  const cb: CasusBelli = { id: ctx.uid('cb'), from, to, type, expires };
  ctx.s.diplomacy.casusBelli.push(cb);
}
export function findCb(ctx: Ctx, from: StateId, to: StateId): CasusBelli | undefined {
  const cbs = ctx.s.diplomacy.casusBelli.filter((c) => c.from === from && c.to === to && compareDates(c.expires, ctx.date) >= 0);
  if (cbs.length) return cbs[0];
  // core CB: target owns a province that is a core of `from`
  if (ctx.provincesOf(to).some((p) => ctx.s.provinces[p].cores.includes(from))) return { id: `core:${from}:${to}`, from, to, type: 'core', expires: addMonths(ctx.date, 1) };
  return undefined;
}
export function consumeCb(ctx: Ctx, id: string): void {
  if (id.startsWith('core:')) return;
  ctx.s.diplomacy.casusBelli = ctx.s.diplomacy.casusBelli.filter((c) => c.id !== id);
}

// ------------------------------------------------------------------ attitude (UI, 1 line)
export type Attitude = 'amigável' | 'neutro' | 'cauteloso' | 'hostil' | 'ameaçado' | 'protetor' | 'dominador';
export function attitude(ctx: Ctx, of: StateId, toward: StateId): { attitude: Attitude; why: string } {
  const r = ctx.relation(of, toward);
  const a = ctx.s.states[of];
  const b = ctx.s.states[toward];
  const sa = militaryStrength(ctx, of);
  const sb = militaryStrength(ctx, toward);
  const neighbor = ctx.neighbors(of).includes(toward);
  if (ctx.atWarWith(of, toward)) return { attitude: 'hostil', why: 'Estão em guerra.' };
  if (b?.overlord === of || ctx.hasTreaty(of, toward, 'guarantee')) return { attitude: 'protetor', why: `${a.name} se vê como protetora de ${b.name}.` };
  if (a?.overlord === toward) return { attitude: 'cauteloso', why: `${a.name} é vassala de ${b.name}.` };
  if (a?.strategy?.contain.includes(toward) && r < 0) return { attitude: 'hostil', why: `${b.name} atrapalha os planos de ${a.name}.` };
  if (neighbor && sb > sa * 2 && r < 30) return { attitude: 'ameaçado', why: `O exército de ${b.name} é o dobro do seu, e na fronteira.` };
  if (neighbor && sa > sb * 3 && a.tier === 'great_power' && r < 20) return { attitude: 'dominador', why: `${a.name} vê ${b.name} como peça do seu tabuleiro.` };
  if (r >= 40) return { attitude: 'amigável', why: ctx.allies(of).includes(toward) ? 'Aliados de tratado.' : `Relações de ${Math.round(r)}.` };
  if (r <= -40) return { attitude: 'hostil', why: `Relações de ${Math.round(r)}.` };
  if (r < -10 || (b?.infamy ?? 0) > 50) return { attitude: 'cauteloso', why: (b?.infamy ?? 0) > 50 ? `A infâmia de ${b.name} preocupa.` : `Relações frias (${Math.round(r)}).` };
  return { attitude: 'neutro', why: `Relações de ${Math.round(r)}.` };
}

// ------------------------------------------------------------------ acceptance S/T (docs/03 § 5.2)
export interface Acceptance {
  S: number;
  T: number;
  parts: Record<string, number>;
  impossible?: boolean;
  /** why it cannot even be discussed (pt-BR), when impossible */
  reason?: string;
}

function sharedRivals(ctx: Ctx, a: StateId, b: StateId): number {
  const ca = new Set(ctx.s.states[a]?.strategy?.contain ?? []);
  // a rival both declared counts once, in the open (riv-3), not again here
  const declared = new Set(commonRivals(ctx, a, b));
  return (ctx.s.states[b]?.strategy?.contain ?? []).filter((x) => ca.has(x) && ctx.exists(x) && !declared.has(x)).length;
}

const THRESHOLD: Partial<Record<DiploActionKind, number>> = {
  alliance: 50,
  defensive_pact: 35,
  guarantee: -10,
  non_aggression: 10,
  military_access: 20,
  customs_union: 40,
  dynastic_marriage: 10,
  sphere: 45,
  join_war: 45,
  demand_province: 999,
  demand_tribute: 70,
  recognize: 0,
  mediate: 20,
  propose_peace: 0,
  buy_province: 45,
  request_independence: 40,
  join_union: 35,
  request_guarantee: 25,
  request_sphere: 30,
  request_autonomy: 25,
  protest: 20,
  offer_subjection: 50,
  immigration_treaty: 15,
};

/** the war in which `a` and `b` fight on opposite sides */
export function warBetween(ctx: Ctx, a: StateId, b: StateId): War | undefined {
  return ctx.warsOf(a).find((w) => {
    const x = sideOf(w, a);
    const y = sideOf(w, b);
    return !!x && !!y && x !== y;
  });
}

/** Peace in an audience (spec 0.5.0 dip-13): the peace table's measure — the war score must sustain the terms — with
 * the tone of the conversation worth ±10% of their cost. */
function peaceAcceptance(ctx: Ctx, from: StateId, to: StateId, params: Record<string, unknown>): Acceptance {
  const w = warBetween(ctx, from, to);
  const out = (reason: string): Acceptance => ({ S: 0, T: 999, parts: {}, impossible: true, reason });
  if (!w) return out(`Não há guerra entre ${ctx.stateName(from)} e ${ctx.stateName(to)}.`);
  if (w.civil) return out('Numa guerra civil, negocia-se no cartão da guerra.');
  // spec 0.18.0 paz-12: the same measure as the peace page, with this enemy's bloc only
  const side = sideOf(w, from)!;
  const x = blocHead(ctx, w, to);
  const terms = (Array.isArray(params.terms) ? (params.terms as PeaceTerm[]) : []).filter((t) => t.kind !== 'white_peace');
  const r = evaluateEnemyPeace(ctx, w, from, x, terms);
  if (!r.accept && /não|Só|só|isolada|repetido/.test(r.reason) && r.price === 0 && r.budget === 0) return out(r.reason);
  const offset = ctx.s.audiences.sOffsets[`${from}:${to}:propose_peace`] ?? 0;
  const score = scoreAgainst(ctx, w, side, x);
  const parts: Record<string, number> = { placar: score, vontade: Math.max(0, ctx.bal.peace.willPivot - willOf(w, x)) * ctx.bal.peace.willWeight };
  const T = Math.max(0, r.price);
  const cap = Math.max(2, Math.round(Math.max(10, T) * 0.1));
  parts.audiencia = clamp(offset, -cap, cap);
  return { S: Math.round(Object.values(parts).reduce((a, b) => a + b, 0)), T, parts };
}

// ------------------------------------------------------------------ peaceful territory (docs/DECISIONS.md "Ascensão sem guerra")
/** Price of a province in a negotiated cession: about six years of the revenue it yields (×2 for the seller's heartland). */
export function provincePrice(ctx: Ctx, pid: string): number {
  const p = ctx.s.provinces[pid];
  if (!p) return 0;
  const st = ctx.s.states[p.owner];
  const b = ctx.bal.economy;
  const yearly = provinceProduction(ctx, pid) * b.taxRate.medium * b.moneyScale + (p.port ? provinceProduction(ctx, pid) * b.tariffRate.medium * b.moneyScale * 2 : 0);
  const heart = st && p.culture === st.primaryCulture ? 2 : 1;
  return Math.max(8, Math.round(yearly * ctx.bal.progression.provincePriceYears * heart));
}

function mentions(ctx: Ctx, c: unknown, pid: string): boolean {
  if (typeof c === 'string') return c.startsWith('PROV_') && ctx.resolveProvince(c) === pid;
  return Array.isArray(c) && c.some((x) => mentions(ctx, x, pid));
}
/** The owner's own active ambition names this province: it is not for sale. */
export function provinceWanted(ctx: Ctx, owner: StateId, pid: string): boolean {
  const amb = ctx.isPlayer(owner) ? ctx.s.ambitions.player.find((a) => a.status === 'active') : ctx.s.ambitions.ai[owner];
  return !!amb?.milestones.some((m) => mentions(ctx, m.condition, pid));
}

/** Why a cession cannot even be discussed (null = negotiable). */
export function cessionBlocked(ctx: Ctx, buyer: StateId, seller: StateId, pid: string | undefined): string | null {
  const p = pid ? ctx.s.provinces[pid] : undefined;
  if (!p || p.owner !== seller) return 'Escolha uma província deste Estado.';
  if (p.capitalOf || ctx.s.states[seller].capital === pid) return 'A capital não está à venda.';
  if (ctx.atWarWith(buyer, seller)) return 'Em guerra, territórios se negociam na mesa de paz.';
  if (ctx.provincesOf(seller).length <= 1) return 'Seria o fim do Estado: só por anexação.';
  if (p.controller !== seller) return 'Província ocupada.';
  // no enclaves: the buyer must reach it by land or from its ports (docs/03 § 6.4)
  if (!canHold(ctx, p.id, buyer)) return `${p.name} ficaria isolada de ${ctx.stateName(buyer)}: sem fronteira por terra e fora do alcance dos seus portos.`;
  return null;
}

// ------------------------------------------------------------------ entering the empire (spec 0.6.1 imp-2)
export const SUBJECTION_RUNGS: AutonomyLevel[] = ['dominion', 'protected', 'protectorate', 'vassal'];
export function subjectionRung(params: Record<string, unknown>): AutonomyLevel {
  return (SUBJECTION_RUNGS as string[]).includes(params.rung as string) ? (params.rung as AutonomyLevel) : 'dominion';
}
export function subjectionTribute(ctx: Ctx, params: Record<string, unknown>): number {
  const usual = ctx.bal.spheres.tributeByAutonomy[subjectionRung(params)] ?? 0.1;
  const t = Number(params.tribute);
  return Math.round(clamp(Number.isFinite(t) ? t : usual, 0, 0.5) * 100) / 100;
}
/** the parts of a sovereign's answer to "enter my empire": fear and need for it, pride and memory against it */
export function subjectionParts(ctx: Ctx, from: StateId, to: StateId, params: Record<string, unknown>): Record<string, number> {
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  const b = ctx.bal.subjection;
  const parts: Record<string, number> = { soberania: -b.sovereignty };
  const sb = militaryStrength(ctx, to);
  let danger = 0;
  for (const n of ctx.neighbors(to)) if (n !== from && ctx.exists(n) && militaryStrength(ctx, n) > sb * 2 && ctx.relation(n, to) < 0) danger += b.dangerousNeighbour;
  if (danger) parts.vizinho_perigoso = Math.min(b.dangerMax, danger);
  parts.sua_forca = Math.round(clamp((strengthRatio(ctx, from, to) - b.strengthPar) * b.strengthStep, -b.strengthMax, b.strengthMax));
  if (B.treasury < 0 || B.debt > Math.max(1, B.income) * b.debtMonths) parts.crise_financeira = b.crisis;
  if (A.primaryCulture === B.primaryCulture) parts.mesma_cultura = b.sameCulture;
  if (A.stateReligion === B.stateReligion) parts.mesma_religiao = b.sameReligion;
  parts.orgulho = -(B.tier === 'secondary' ? b.secondaryPride : 0) - Math.min(b.prestigeMax, Math.round(B.prestige / 5));
  parts.degrau = -(b.rungCost[subjectionRung(params)] ?? 0);
  const usual = ctx.bal.spheres.tributeByAutonomy[subjectionRung(params)] ?? 0.1;
  const t = subjectionTribute(ctx, params);
  parts.tributo = Math.round(t > usual ? -(t - usual) * b.tributeAbove : (usual - t) * b.tributeBelow);
  const year = Number(B.flags.independence);
  if (B.flags.metropole === from && Number.isFinite(year)) parts.independencia = -Math.max(b.memoryFloor, Math.round(b.memory - (ctx.date.year - year) * b.memoryFade));
  const minders = ctx.liveStates().filter((g) => g !== from && ctx.s.states[g].tier === 'great_power' && ctx.s.states[g].strategy?.contain.includes(from) && hasInterestIn(ctx, g, to)).length;
  if (minders) parts.potencias = -Math.min(b.mindersMax, minders * b.minder);
  return parts;
}

export function acceptance(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}): Acceptance {
  if (action === 'open_agenda') return packageAcceptance(ctx, from, to, params);
  if (action === 'propose_peace') return peaceAcceptance(ctx, from, to, params);
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  const rel = ctx.relation(from, to);
  const parts: Record<string, number> = { relacoes: rel / 2 };
  const strat = B.strategy;
  let interest = 0;
  if (strat?.align.includes(from)) interest += 20;
  if (strat?.contain.includes(from)) interest -= 30;
  interest += 12 * sharedRivals(ctx, from, to);
  const sa = militaryStrength(ctx, from);
  const sb = militaryStrength(ctx, to);
  const neighbor = ctx.neighbors(to).includes(from);
  const threat = neighbor && sa > sb * 1.5 ? Math.min(25, (sa / Math.max(1, sb)) * 5) : 0;
  const ruler = ctx.s.characters[B.ruler];
  let traits = 0;
  if (ruler?.traits.includes('cautious') && (action === 'alliance' || action === 'join_war')) traits -= 10;
  if (ruler?.traits.includes('proud')) traits -= 5;
  if (ruler?.traits.includes('pragmatic')) traits += 5;
  if (ruler?.traits.includes('pious') && A.stateReligion === B.stateReligion) traits += 5;
  const favors = ctx.s.diplomacy.favors[`${to}>${from}`] ?? 0;
  const offset = ctx.s.audiences.sOffsets[`${from}:${to}:${action}`] ?? 0;
  let T = THRESHOLD[action] ?? 30;
  let impossible = false;
  let reason: string | undefined;
  const no = (why: string) => {
    impossible = true;
    reason ??= why;
  };
  const blocked = diploBlocked(ctx, from, to, action, params, true);
  if (blocked) no(blocked);
  // spec 0.10.0 dip-1..dip-5: a link between them, the distance, isolation, the marriage of crowns, geography
  const lr = linkRules(ctx, from, to, action);
  if (lr.block) no(lr.block);
  // spec 0.17.0 leg-5: the laws of either side, after the treaty's own reasons
  const lock = diploLawLock(ctx, from, to, action, params);
  if (lock) no(lock);
  Object.assign(parts, lr.parts);
  // spec 0.10.0 riv-3: the enemy of my enemy — two states that declared the same rival, for the treaties
  if (LINKED_ACTIONS.includes(action) && commonRivals(ctx, from, to).length) parts.rival_comum = ctx.bal.rivals.commonAcceptance;
  // spec 0.10.0 tra-1/tra-2: the term and the clauses
  Object.assign(parts, termParts(ctx, from, to, action, params));
  switch (action) {
    case 'alliance':
    case 'defensive_pact':
      if (ctx.atWar(from) && !ctx.warsOf(from).some((w) => ctx.atWar(to) && w.attackers.concat(w.defenders).includes(to))) interest -= 15;
      if (sa > sb) interest += 10;
      if (ctx.allies(to).some((x) => ctx.s.states[x]?.strategy?.contain.includes(from) || ctx.atWarWith(x, from))) interest -= 25;
      parts.ameaca = 0;
      break;
    case 'non_aggression':
      interest += threat; // threatened states like non-aggression
      break;
    case 'guarantee':
      // a guarantee is protection: only of a smaller, weaker state (Piedmont cannot guarantee France)
      if ((B.tier === 'great_power' && A.tier !== 'great_power') || powerScore(ctx, to) > powerScore(ctx, from)) no(`Só se garante a independência de um Estado menor e mais fraco que ${A.name}.`);
      if (ctx.hasTreaty(from, to, 'guarantee')) no('A garantia já existe.');
      interest += 10;
      break;
    case 'customs_union': {
      if (ctx.s.diplomacy.treaties.some((t) => t.type === 'customs_union' && t.members.includes(to) && t.members.includes(from))) no('Já estão na mesma união aduaneira.');
      const leaderIsBigger = ctx.industryTotal(from) > ctx.industryTotal(to);
      interest += leaderIsBigger ? 10 : -20;
      if (A.primaryCulture === B.primaryCulture) interest += 15;
      break;
    }
    case 'join_union': {
      // the leader weighs the applicant (spec 0.5.0 dip-8): a smaller economy, a kindred people, a neighbour of the union
      interest += ctx.industryTotal(to) > ctx.industryTotal(from) ? 10 : -20;
      if (A.primaryCulture === B.primaryCulture) interest += 15;
      const u = unionLedBy(ctx, to);
      if (u && ctx.neighbors(from).some((n) => u.members.includes(n))) interest += 5;
      break;
    }
    case 'request_guarantee': {
      // judged by the power (dip-9): it must be the stronger; influence, and rivals at the asker's door, weigh in
      if (powerScore(ctx, to) <= powerScore(ctx, from)) no(`${B.name} não é mais forte que ${A.name}.`);
      parts.influencia = Math.round((influenceOf(ctx, to, from) - 30) / 3);
      for (const n of ctx.neighbors(from)) if (strat?.contain.includes(n) && ctx.exists(n)) interest += 10;
      if (!hasInterestIn(ctx, to, from)) interest -= 15;
      break;
    }
    case 'offer_subjection': {
      Object.assign(parts, subjectionParts(ctx, from, to, params));
      // spec 0.6.2: each rung has its own bar
      T = ctx.bal.subjection.threshold[subjectionRung(params)] ?? T;
      break;
    }
    case 'request_sphere': {
      parts.influencia = Math.round((influenceOf(ctx, to, from) - 30) / 2);
      for (const n of ctx.neighbors(from)) if (strat?.contain.includes(n) && ctx.exists(n)) interest += 10;
      break;
    }
    case 'request_autonomy': {
      // an unhappy vassal is safer appeased than pushed into revolt (dip-3)
      const sat = A.satisfaction ?? 60;
      parts.satisfacao = clamp(Math.round((50 - sat) / 2), -20, 25);
      if (sa > sb * 0.3) interest += 10;
      if (ctx.atWar(to)) interest += 10;
      break;
    }
    case 'protest':
      // the funder backs off before a strong or friendly protester (dip-12)
      interest += sa > sb ? 15 : sa > sb * 0.5 ? 5 : -10;
      break;
    case 'dynastic_marriage':
      if (![A, B].every((s) => s.government.includes('monarchy'))) no('Casamento dinástico só entre monarquias.');
      break;
    case 'sphere':
      if (A.tier !== 'great_power' || B.tier === 'great_power') no('Esfera de influência: só de uma grande potência sobre quem não é.');
      interest += threat;
      // influence built up over the years is what makes the offer acceptable (docs/11 § 7.2)
      parts.influencia = Math.round((influenceOf(ctx, from, to) - 50) / 2);
      // a weak state with a dangerous neighbour values protection
      for (const n of ctx.neighbors(to)) if (n !== from && militaryStrength(ctx, n) > sb * 2 && ctx.relation(n, to) < 0) interest += 8;
      {
        // capital from the power's bankers binds the debtor (docs/03 § 2.6)
        const contracts = (B.contracts ?? []).filter((c) => c.investorState === from).length;
        if (contracts) parts.capital = contracts * ctx.bal.opportunities.sphereInterestPerContract;
      }
      break;
    case 'join_war': {
      interest += 10 * sharedRivals(ctx, from, to);
      const w = ctx.warsOf(from).find((x) => !x.attackers.includes(to) && !x.defenders.includes(to));
      if (!w) no('Não há guerra sua em que ele possa entrar.');
      else {
        const foes = w.attackers.includes(from) ? w.defenders : w.attackers;
        if (foes.some((f) => ctx.allies(to).includes(f))) no('Ele é aliado do seu inimigo.');
        if (foes.some((f) => strat?.contain.includes(f))) interest += 15;
      }
      break;
    }
    case 'demand_province': {
      const pid = params.province as string | undefined;
      const p = pid ? ctx.s.provinces[pid] : undefined;
      if (p && p.capitalOf) no('Ninguém cede a capital.');
      if (p && !canHold(ctx, p.id, from)) no(`${p.name} ficaria isolada de ${A.name}.`);
      if (sa > sb * 3 && A.tier === 'great_power') T = 70;
      interest += threat;
      break;
    }
    case 'demand_tribute':
      interest += threat;
      break;
    case 'buy_province': {
      const pid = params.province as string | undefined;
      const blockedWhy = cessionBlocked(ctx, from, to, pid);
      if (blockedWhy) {
        no(blockedWhy);
        break;
      }
      const p = ctx.s.provinces[pid!];
      const base = provincePrice(ctx, pid!);
      const offered = Number(params.price ?? base);
      const c = ctx.bal.progression.cession;
      // Selling land is a loss of sovereignty: friendship alone never pays for it (docs/DECISIONS.md "Compra realista").
      parts.relacoes = Math.min(parts.relacoes, c.relationsCap);
      parts.soberania = B.tier === 'great_power' ? -c.sovereigntyGreat : -c.sovereignty;
      if (p.cores.includes(to)) parts.nucleo = -c.core; // a core province (Corsica for France)
      if (p.culture === B.primaryCulture || B.acceptedCultures.includes(p.culture)) parts.coracao = -c.heartland;
      if (provinceWanted(ctx, to, pid!)) parts.ambicao = -35;
      // what actually pushes a seller (Alaska, the Danish Antilles, Lombardy in 1859)
      const contiguous = ctx.adjacency(pid!).some((n) => ctx.s.provinces[n]?.owner === to);
      if (!contiguous) parts.isolada = c.isolated; // an island or an exclave, costly to hold
      const restless = B.movements.some((mid) => {
        const m = ctx.s.movements[mid];
        return m && !m.dead && (m.kind === 'nationalist' || m.kind === 'separatist') && m.culture === p.culture && m.culture !== B.primaryCulture && m.strength >= 25;
      });
      if (restless) parts.agitacao = c.restless; // a foreign people that wants out
      let money = 0;
      if (B.debt > Math.max(10, B.income * 24)) money += c.debt; // creditors at the door
      if (B.treasury < B.income * 2) money += c.emptyTreasury;
      if (B.flags.restructuring !== undefined && ctx.turn - Number(B.flags.restructuring) < 36) money += c.bankrupt; // recent bankruptcy
      if (money) parts.financas = money;
      if (ctx.atWar(to)) parts.vendedor_em_guerra = c.atWar;
      const exposed = ctx.adjacency(pid!).some((n) => {
        const o = ctx.s.provinces[n]?.owner;
        return o && o !== to && o !== from && ctx.relation(to, o) < -30;
      });
      if (exposed) parts.exposta = c.exposed; // hard to defend next to a rival
      if (p.culture === A.primaryCulture) interest += 5;
      if (B.tier === 'great_power' && A.tier !== 'great_power') traits -= 10;
      parts.preco = clamp(Math.round(((offered - base) / Math.max(1, base)) * 32), -40, 30);
      break;
    }
    case 'integrate': {
      const ia = assessIntegration(ctx, from, to, params);
      for (const b of ia.blockers) no(b);
      T = ia.T;
      Object.assign(parts, ia.parts); // each reason as its own part of S (nação comum, união aduaneira, potências…)
      break;
    }
    case 'request_independence': {
      if (A.overlord !== to) {
        no(`${A.name} não é vassalo de ${B.name}.`);
        break;
      }
      const ransom = Number(params.price ?? 0);
      const fair = Math.max(10, B.income * 12);
      parts.preco = clamp(Math.round((ransom / fair) * 20), 0, 30);
      if (sa > sb * 0.5) interest += 15; // a vassal strong enough to be a costly enemy
      if (ctx.atWar(to)) interest += 10;
      if (B.stability < 0) interest += 10;
      const backers = ctx.s.diplomacy.concert.members.filter((g) => g !== to && g !== from && ctx.relation(g, from) > 40 && ctx.relation(g, to) < 10);
      interest += Math.min(20, backers.length * 10);
      if (A.primaryCulture === B.primaryCulture) interest -= 10;
      break;
    }
    case 'immigration_treaty': {
      // spec 0.14.0 imi-8: the subsidy, against the origin's income; and how much the origin has people to spare
      const subsidy = immigrationSubsidy(ctx, from);
      parts.subsidio = clamp(Math.round(5 + (subsidy / Math.max(1, B.income)) * 400), 0, 30);
      const provs = ctx.provincesOf(to);
      const pop = provs.reduce((t, p) => t + ctx.s.provinces[p].population, 0);
      const pov = pop > 0 ? provs.reduce((t, p) => t + (ctx.s.provinces[p].poverty ?? 0) * ctx.s.provinces[p].population, 0) / pop : 0;
      parts.excedente = clamp(Math.round(pov - ctx.bal.population.policy.treatyPovertyFrom), -15, 25);
      // spec 0.15.0 pur-5: families poor at home, remittances and a return, or skilled people lost
      const P = ctx.bal.population.purpose;
      const purpose = String(params.purpose ?? 'settle');
      if (purpose === 'labor') parts.proposito = P.treatyLabor;
      else if (purpose === 'tech') {
        parts.proposito = -Math.round(P.treatyTech * (0.5 + ctx.avgLiteracy(to)));
        delete parts.excedente;
      } else if (parts.excedente > 0) parts.proposito = P.treatySettle;
      break;
    }
    default:
      break;
  }
  parts.interesse = clamp(interest, -40, 40);
  parts.tracos = traits;
  parts.favores = favors;
  parts.ameaca = action === 'non_aggression' || action === 'demand_province' || action === 'demand_tribute' || action === 'sphere' || action === 'offer_subjection' ? 0 : -threat;
  parts.audiencia = offset;
  // a deal the interlocutor himself proposed in an audience (counter-offer) starts closer to yes
  if (params.counterOffer === true && !impossible) parts.contraproposta = ctx.bal.audience.counterOfferBonus;
  const S = Object.values(parts).reduce((a, b) => a + b, 0);
  return { S: Math.round(S), T: impossible ? 999 : T, parts, impossible: impossible || T >= 999, reason: reason ?? (T >= 999 ? 'Inegociável.' : undefined) };
}

/** Executes an accepted (or unilateral) diplomatic action. Returns pt-BR outcome text. */
export function executeAction(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}): string {
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  // treaty actions guard against duplicates (no free relations from re-signing)
  const dup = (['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'guarantee', 'sphere'] as DiploActionKind[]).includes(action) ? diploBlocked(ctx, from, to, action, params) : null;
  if (dup) return dup;
  if (action !== 'subsidy' && action !== 'support_movement') startCooldown(ctx, action, from, to, params);
  switch (action) {
    case 'alliance':
      applyTerms(ctx, addTreaty(ctx, 'alliance', [from, to]), from, to, params);
      ctx.addRelation(from, to, 15);
      // spec 0.7.0 cmp-2: either side may have promised not to ally with the other
      commitmentAct(ctx, from, 'ally', to);
      commitmentAct(ctx, to, 'ally', from);
      return `${B.name} aceita a aliança.`;
    case 'defensive_pact':
      applyTerms(ctx, addTreaty(ctx, 'defensive_pact', [from, to]), from, to, params);
      ctx.addRelation(from, to, 10);
      return `${B.name} assina o pacto defensivo.`;
    case 'guarantee':
      applyTerms(ctx, addTreaty(ctx, 'guarantee', [from, to]), from, to, params);
      ctx.addRelation(from, to, 10);
      return `${A.name} garante a independência de ${B.name}.`;
    case 'non_aggression':
      applyTerms(ctx, addTreaty(ctx, 'non_aggression', [from, to], addMonths(ctx.date, 120)), from, to, params);
      ctx.addRelation(from, to, 5);
      // spec 0.7.0 cmp-4: the pact binds both: an attack breaks it, with its price
      defaultCommitment(ctx, 'non_aggression', from, to, { months: 120, title: `Pacto de não agressão de ${ctx.date.year}` });
      defaultCommitment(ctx, 'non_aggression', to, from, { months: 120, title: `Pacto de não agressão de ${ctx.date.year}` });
      return `Pacto de não agressão com ${B.name} por dez anos.`;
    case 'military_access':
      applyTerms(ctx, addTreaty(ctx, 'military_access', [from, to], addMonths(ctx.date, 60)), from, to, params);
      return `${B.name} concede acesso militar: nossos exércitos podem atravessar as terras de ${B.name}.`;
    case 'join_union': {
      const u = unionLedBy(ctx, to);
      if (!u) return `${B.name} não lidera uma união aduaneira.`;
      if (!u.members.includes(from)) u.members.push(from);
      ctx.treatiesChanged();
      ctx.chronicle('treaty', [from, to], `${A.name} entra na ${unionName(u)}.`, { type: 'customs_union' }, 2);
      return `${A.name} entra na ${unionName(u)}.`;
    }
    case 'customs_union': {
      // the inviter's own union (it leads it); never a second union for anyone (spec 0.5.0 dip-8)
      const existing = unionLedBy(ctx, from);
      if (existing?.members.includes(to)) return `${B.name} já é membro da união aduaneira.`;
      if (existing) {
        existing.members.push(to);
        ctx.treatiesChanged();
      }
      else addTreaty(ctx, 'customs_union', [from, to], undefined, `União aduaneira de ${A.name}`, from);
      if (existing) ctx.chronicle('treaty', [from, to], `${B.name} entra na ${existing.name ?? 'união aduaneira'}.`, { type: 'customs_union' }, 2);
      return `${B.name} adere à união aduaneira.`;
    }
    case 'dynastic_marriage':
      ctx.addRelation(from, to, 20);
      addGoodwill(ctx, from, to, 10);
      A.legitimacy = clamp(A.legitimacy + 3, 0, 100);
      recordMarriage(ctx, from, to);
      // spec 0.16.0 fam-3: the chosen match (or the best pair of the two families) marries; the tie follows
      const wed = celebrateMarriage(ctx, from, to);
      if (!wed) ctx.chronicle('treaty', [from, to], `Casamento dinástico une as casas reinantes de ${A.name} e ${B.name}.`, {}, 1);
      return wed ? `O casamento é celebrado: ${wed}` : 'O casamento é celebrado.';
    case 'sphere':
      enterSphere(ctx, from, to);
      commitmentAct(ctx, from, 'sphere', to);
      return `${B.name} entra na esfera de influência de ${A.name}.`;
    case 'mission':
      return mission(ctx, from, to);
    case 'improve_relations':
      ctx.addRelation(from, to, 8);
      addGoodwill(ctx, from, to, 5);
      ctx.s.worldFlags[`improve:${from}:${to}`] = ctx.turn;
      return `Relações com ${B.name} melhoram.`;
    case 'insult':
      ctx.addRelation(from, to, -25);
      addGoodwill(ctx, from, to, -10);
      grantCb(ctx, to, from, 'humiliation', 24);
      A.prestige += 2;
      commitmentAct(ctx, from, 'insult', to);
      ctx.chronicle('news', [from, to], `${A.name} insulta publicamente ${B.name}.`, {}, 1);
      moveOpinion(ctx, to, ctx.bal.opinion.insulted, `insulto de ${A.name}`);
      return `${B.name} recebe o insulto com fúria.`;
    case 'immigration_treaty': {
      const region = String(params.region ?? '');
      const years = clamp(Math.round(Number(params.years ?? ctx.bal.population.policy.treatyYears)), 5, 20);
      const t = addTreaty(ctx, 'immigration', [from, to], addMonths(ctx.date, years * 12));
      if (!t) return 'O tratado não pôde ser firmado.';
      t.years = years;
      const purpose = (['settle', 'labor', 'tech'] as const).find((x) => x === params.purpose) ?? 'settle';
      t.immigration = { region, subsidy: immigrationSubsidy(ctx, from), arrived: 0, ...(purpose !== 'settle' ? { purpose } : {}) };
      addGoodwill(ctx, from, to, 2);
      return `${B.name} firma o tratado de imigração (${PURPOSE_PT[purpose].toLowerCase()}): por ${years} anos, ${A.name} paga ${t.immigration.subsidy} por mês, e os emigrantes de ${B.name} vão para ${subregionName(ctx, region)}.`;
    }
    case 'subsidy': {
      const amount = Math.round(Number(params.amount ?? Math.max(5, A.income * 2)));
      if (!(amount > 0)) return 'Valor inválido.';
      if (A.treasury < amount) return 'Tesouro insuficiente.';
      A.treasury -= amount;
      B.treasury += amount;
      startCooldown(ctx, 'subsidy', from, to);
      ctx.addRelation(from, to, Math.min(20, 5 + amount / Math.max(1, B.income)));
      ctx.s.diplomacy.favors[`${to}>${from}`] = (ctx.s.diplomacy.favors[`${to}>${from}`] ?? 0) + 5;
      addGoodwill(ctx, from, to, 3);
      return `${B.name} agradece o subsídio de ${amount}.`;
    }
    case 'fabricate_claim': {
      ctx.s.worldFlags[`fabricate:${from}:${to}`] = ctx.turn + 12;
      A.prestige = Math.max(0, A.prestige - 3);
      return `Agentes começam a forjar uma reivindicação contra ${B.name} (12 meses).`;
    }
    case 'support_movement': {
      const mid = params.movement as string;
      const m = ctx.s.movements[mid];
      if (!m || m.state !== to) return 'Movimento inválido.';
      const cost = Math.max(5, A.income);
      if (A.treasury < cost) return 'Tesouro insuficiente.';
      A.treasury -= cost;
      startCooldown(ctx, 'support_movement', from, to, params);
      const was = m.strength;
      m.strength = clamp(m.strength + 8, 0, 100);
      m.funds = (m.funds ?? 0) + cost;
      ctx.addRelation(from, to, -15);
      if (ctx.isPlayer(to) && !ctx.isPlayer(from)) foreignAgents(ctx, from, to, mid, was, m.strength);
      commitmentAct(ctx, from, 'support_movement', to);
      return `${m.name} recebe fundos e armas (${cost} do tesouro).`;
    }
    case 'recognize':
      ctx.addRelation(from, to, 15);
      return `${A.name} reconhece ${B.name}.`;
    case 'demand_province': {
      const pid = params.province as string;
      if (pid && ctx.s.provinces[pid]?.owner === to) {
        // spec 0.7.0 rel-5: priced like the province itself, as a conceded demand
        const g = ctx.bal.grievance;
        const pr = ctx.s.provinces[pid];
        A.infamy = clamp(A.infamy + provinceInfamy(ctx, pr, from, B.primaryCulture, !interestsOf(ctx, from).has(regionOf(ctx, pid))) * g.demandShare, 0, 100);
        addGrievance(ctx, to, from, termCost(ctx, { kind: 'province', province: pid, to: from }) * g.peacePerCost * g.demandShare, `Exigência de ${ctx.date.year}: ${pr.name}`, g.peaceMonths);
        transferProvince(ctx, pid, from);
        commitmentAct(ctx, from, 'demand', to);
        commitmentAct(ctx, from, 'take_province', to);
        ctx.chronicle('treaty', [from, to], `${B.name} cede ${ctx.provinceName(pid)} a ${A.name} sob ameaça.`, {}, 2);
        return `${B.name} cede ${ctx.provinceName(pid)}.`;
      }
      return 'Exigência sem efeito.';
    }
    case 'demand_tribute': {
      const amount = Math.max(5, B.income * 6);
      B.treasury -= amount;
      A.treasury += amount;
      // spec 0.7.0 rel-5: six months of income, remembered like an indemnity
      const g = ctx.bal.grievance;
      addGrievance(ctx, to, from, ctx.bal.war.peaceCost.indemnity * g.peacePerCost * g.demandShare, `Tributo exigido em ${ctx.date.year}`, g.peaceMonths);
      commitmentAct(ctx, from, 'demand', to);
      return `${B.name} paga tributo.`;
    }
    case 'buy_province': {
      const pid = params.province as string;
      const why = cessionBlocked(ctx, from, to, pid);
      if (why) return why;
      const price = Math.round(Number(params.price ?? provincePrice(ctx, pid)));
      if (A.treasury < price) return `Tesouro insuficiente (preço ${price}).`;
      A.treasury -= price;
      B.treasury += price;
      const name = ctx.provinceName(pid);
      transferProvince(ctx, pid, from, { consensual: true });
      ctx.addRelation(from, to, 5);
      A.prestige += 2;
      B.prestige = Math.max(0, B.prestige - 2);
      ctx.s.worldFlags[`ceded:${pid}`] = ctx.turn;
      ctx.chronicle('treaty', [from, to], `${B.name} cede ${name} a ${A.name} mediante pagamento de ${price}.`, { province: pid, price }, 2);
      return `${B.name} cede ${name} por ${price}.`;
    }
    case 'integrate':
      return executeIntegration(ctx, from, to, params);
    case 'open_agenda':
      return executePackage(ctx, from, to, params);
    case 'request_independence': {
      const price = Math.round(Number(params.price ?? 0));
      if (price > 0) {
        if (A.treasury < price) return `Tesouro insuficiente (${price}).`;
        A.treasury -= price;
        B.treasury += price;
      }
      breakTreaty(ctx, from, to, 'vassalage');
      breakTreaty(ctx, from, to, 'personal_union');
      if (A.overlord === to) {
        A.overlord = undefined;
        markIndependence(ctx, from, to);
      }
      B.vassals = B.vassals.filter((v) => v !== from);
      ctx.addRelation(from, to, 20);
      A.prestige += 5;
      ctx.chronicle('treaty', [from, to], `${B.name} reconhece por tratado a plena independência de ${A.name}${price > 0 ? ` mediante indenização de ${price}` : ''}.`, {}, 3);
      return `${B.name} reconhece a independência de ${A.name}.`;
    }
    case 'break_treaty': {
      const type = params.type as TreatyType;
      const b = ctx.bal.bonds;
      breakTreaty(ctx, from, to, type);
      commitmentAct(ctx, from, 'break_treaty', to);
      if (type === 'alliance' || type === 'guarantee') A.prestige = Math.max(0, A.prestige - b.breakPrestige);
      if (type === 'non_aggression') A.infamy = clamp(A.infamy + b.breakNonAggressionInfamy, 0, 100);
      if (type === 'customs_union') return `${A.name} deixa a união aduaneira.`;
      if (type === 'confederation') return `${A.name} deixa a confederação.`;
      return `Rompida a ${TREATY_PT[type] ?? type} com ${B.name}.`;
    }
    case 'request_guarantee':
      addTreaty(ctx, 'guarantee', [to, from]);
      ctx.addRelation(from, to, 10);
      return `${B.name} garante a independência de ${A.name}.`;
    case 'offer_subjection': {
      const rung = subjectionRung(params);
      const V = ctx.s.states[to];
      addTreaty(ctx, 'vassalage', [from, to]);
      V.autonomy = rung;
      V.satisfaction = 65;
      V.tribute = subjectionTribute(ctx, params);
      // spec 0.7.0 cmp-4: the rung agreed is promised
      defaultCommitment(ctx, 'rung', from, to, { rung: AUTONOMY_PT[rung], title: `Entrada no império, ${ctx.date.year}` });
      ctx.chronicle('treaty', [from, to], `${V.name} aceita entrar no império de ${A.name}, como ${AUTONOMY_PT[rung]}.`, { autonomy: rung }, 3);
      return `${V.name} entra no seu império como ${AUTONOMY_PT[rung]}.`;
    }
    case 'request_sphere':
      enterSphere(ctx, to, from);
      commitmentAct(ctx, to, 'sphere', from);
      return `${A.name} entra na esfera de influência de ${B.name}.`;
    case 'request_autonomy': {
      const cur = autonomyOf(ctx, from);
      const next: AutonomyLevel = cur === 'vassal' ? 'protectorate' : cur === 'protectorate' ? 'protected' : 'dominion';
      const why = setAutonomy(ctx, to, from, next);
      return why ?? `${B.name} concede mais autonomia a ${A.name}.`;
    }
    case 'protest': {
      const b = ctx.bal.bonds;
      for (const r of ctx.s.diplomacy.agents ?? []) if (r.by === to && r.target === from && !r.protest) r.protest = 'stopped';
      ctx.s.worldFlags[`protest:${to}:${from}`] = ctx.turn + b.protestStopMonths;
      ctx.addRelation(from, to, 5);
      ctx.chronicle('news', [from, to], `${B.name} promete a ${A.name} parar de financiar agitadores.`, {}, 1);
      return `${B.name} promete parar de financiar agitadores em ${A.name} (${Math.round(b.protestStopMonths / 12)} anos).`;
    }
    case 'leave_sphere':
      // leaveSphere('unhappy') costs relations −20 with the protector (spec 0.5.0 dip-2)
      leaveSphere(ctx, from, 'unhappy');
      return `${A.name} deixa a esfera de ${B.name}.`;
    case 'release_sphere': {
      const b = ctx.bal.bonds;
      leaveSphere(ctx, to, 'abandoned');
      A.credibility = Math.max(0, (A.credibility ?? ctx.bal.spheres.credibilityBase) - b.releaseCredibility);
      A.prestige = Math.max(0, A.prestige - b.releasePrestige);
      return `${B.name} deixa a nossa esfera.`;
    }
    case 'grant_independence':
      return grantIndependence(ctx, from, to);
    default:
      return 'Ação registrada.';
  }
}

/** Ends the overlord bond itself (the treaty record, if any, and overlord, vassals, autonomy, satisfaction), with no
 * cost: the same release for a granted independence and a decree (spec 0.5.0 bug-3). */
/** a subject freed remembers from whom and when (spec 0.6.1 imp-2: an offer to come back weighs it) */
function markIndependence(ctx: Ctx, v: StateId, from: StateId): void {
  const V = ctx.s.states[v];
  if (!V) return;
  V.flags.metropole = from;
  V.flags.independence = ctx.date.year;
}

export function endBond(ctx: Ctx, overlord: StateId, v: StateId): void {
  const O = ctx.s.states[overlord];
  const V = ctx.s.states[v];
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !((t.type === 'vassalage' || t.type === 'personal_union') && t.members.includes(overlord) && t.members.includes(v)));
  ctx.treatiesChanged();
  if (V && V.overlord === overlord) {
    markIndependence(ctx, v, overlord);
    V.overlord = undefined;
    V.autonomy = undefined;
    V.satisfaction = undefined;
  }
  if (O) O.vassals = O.vassals.filter((x) => x !== v);
}

/** The overlord frees a vassal (spec 0.5.0 dip-3): the bond ends, prestige is lost, gratitude is won. */
function grantIndependence(ctx: Ctx, overlord: StateId, v: StateId): string {
  const O = ctx.s.states[overlord];
  const V = ctx.s.states[v];
  const b = ctx.bal.bonds;
  endBond(ctx, overlord, v);
  O.prestige = Math.max(0, O.prestige - b.independencePrestige);
  ctx.addRelation(overlord, v, b.independenceRelations);
  ctx.chronicle('treaty', [overlord, v], `${O.name} reconhece a plena independência de ${V.name}.`, {}, 3);
  return `${V.name} é independente.`;
}

/** A power funded a movement inside the player's state (spec 0.5.0 dip-12): alert, chronicle, casus belli. */
function foreignAgents(ctx: Ctx, by: StateId, target: StateId, movement: string, from: number, to: number): void {
  const b = ctx.bal.bonds;
  const list = (ctx.s.diplomacy.agents ??= []);
  list.push({ id: ctx.uid('ag'), by, target, movement, from: Math.round(from), to: Math.round(to), turn: ctx.turn });
  if (list.length > 12) list.splice(0, list.length - 12);
  grantCb(ctx, target, by, 'subversion', b.subversionCbMonths);
  const m = ctx.s.movements[movement];
  ctx.chronicle('news', [by, target], `Agentes de ${ctx.stateName(by)} financiam ${m?.name ?? 'um movimento'} em ${ctx.stateName(target)}: força ${Math.round(from)} → ${Math.round(to)}.`, { movement, by }, 2);
  ctx.out.interrupts.push(`Agentes de ${ctx.stateName(by)} financiam ${m?.name ?? 'um movimento'}`);
}

/** Why an accepted action cannot be carried out now (money, a treaty that already exists, land that changed hands). */
export function executeBlocked(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}): string | null {
  const A = ctx.s.states[from];
  const B = ctx.s.states[to];
  if (!A || !B || !ctx.exists(from) || !ctx.exists(to)) return 'Estado inexistente.';
  const why = diploBlocked(ctx, from, to, action, params);
  if (why) return why;
  if (action === 'subsidy') {
    const amount = Math.round(Number(params.amount ?? Math.max(5, A.income * 2)));
    if (!(amount > 0)) return 'Valor inválido.';
    if (A.treasury < amount) return `Tesouro insuficiente (${Math.round(A.treasury)} de ${amount}).`;
  }
  if (action === 'support_movement' && A.treasury < Math.max(5, A.income)) return 'Tesouro insuficiente.';
  if (action === 'buy_province') {
    const pid = params.province as string;
    const c = cessionBlocked(ctx, from, to, pid);
    if (c) return c;
    const price = Math.round(Number(params.price ?? provincePrice(ctx, pid)));
    if (A.treasury < price) return `${A.name} não tem mais os ${price} (tesouro ${Math.round(A.treasury)}).`;
  }
  if (action === 'request_independence') {
    if (A.overlord !== to) return `${A.name} não é mais vassalo de ${B.name}.`;
    const price = Math.round(Number(params.price ?? 0));
    if (price > 0 && A.treasury < price) return `Tesouro insuficiente (${price}).`;
  }
  return null;
}

/** executeAction with the outcome checked first: ok is false (with the reason) when nothing happens. */
export function tryExecute(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}): { ok: boolean; text: string } {
  const why = executeBlocked(ctx, from, to, action, params);
  if (why) return { ok: false, text: why };
  const own = params.defy === true && ownTreatyBond(ctx, from, to, action);
  const text = executeAction(ctx, from, to, action, params);
  // a vassal that signs on its own pays for it (spec 0.5.0 vas-2)
  if (own) actAlone(ctx, from, { kind: 'treaty', other: to, type: action as TreatyType });
  return { ok: true, text };
}
function ownTreatyBond(ctx: Ctx, from: StateId, to: StateId, action: DiploActionKind): boolean {
  const o = ctx.s.states[from]?.overlord;
  return !!o && o !== to && ['alliance', 'defensive_pact', 'guarantee', 'non_aggression'].includes(action);
}

/** actions the player takes alone, without an answer to wait for */
export const UNILATERAL: DiploActionKind[] = ['improve_relations', 'insult', 'subsidy', 'fabricate_claim', 'support_movement', 'recognize', 'break_treaty', 'mission', 'leave_sphere', 'release_sphere', 'grant_independence'];

/** Player menu action (docs/03 § 5.2): returns outcome and acceptance numbers. */
export function playerDiplomacy(ctx: Ctx, to: StateId, action: DiploActionKind, params: Record<string, unknown> = {}): { ok: boolean; text: string; acc?: Acceptance } {
  const from = ctx.player;
  if (!ctx.exists(to) || to === from) return { ok: false, text: 'Alvo inválido.' };
  if (UNILATERAL.includes(action)) return tryExecute(ctx, from, to, action, params);
  // spec 0.6.2: entering an empire is negotiated at the table, with concessions — never from the menu
  if (action === 'offer_subjection') return { ok: false, text: 'Isso só se negocia em audiência: peça uma audiência e ofereça contrapartidas.' };
  const acc = acceptance(ctx, from, to, action, params);
  if (acc.S >= acc.T) return { ...tryExecute(ctx, from, to, action, params), acc };
  ctx.addRelation(from, to, -2);
  if (action === 'protest' && !acc.impossible) for (const r of ctx.s.diplomacy.agents ?? []) if (r.by === to && r.target === from && !r.protest) r.protest = 'refused';
  return { ok: false, text: acc.impossible ? acc.reason ?? `${ctx.stateName(to)} considera isso inegociável.` : `${ctx.stateName(to)} recusa (${acc.S}/${acc.T}).`, acc };
}

// ------------------------------------------------------------------ monthly
/** spec 0.7.0 rel-10: the baseline a pair's relation drifts to, in named parts (the screen shows exactly these) */
export function baselineParts(ctx: Ctx, a: StateId, b: StateId): { parts: { text: string; value: number }[]; total: number } {
  const A = ctx.s.states[a];
  const B = ctx.s.states[b];
  const parts: { text: string; value: number }[] = [];
  const add = (text: string, value: number) => {
    if (Math.abs(value) >= 0.5) parts.push({ text, value: Math.round(value) });
  };
  if (A.stateReligion === B.stateReligion) add('mesma religião', 8);
  if (A.primaryCulture === B.primaryCulture) add('mesma cultura', 8);
  const libA = ['liberal', 'radical', 'socialist'].includes(A.rulingIdeology);
  const libB = ['liberal', 'radical', 'socialist'].includes(B.rulingIdeology);
  add(libA === libB ? 'governos afins' : 'governos opostos', libA === libB ? 6 : -6);
  if (A.strategy?.align.includes(b) || B.strategy?.align.includes(a)) add('interesses alinhados', 15);
  // spec 0.10.0 riv-2: a declared rivalry takes the place of the hidden wish to contain
  const rv = ctx.bal.rivals.baseline;
  if (isRival(ctx, a, b)) add(`${A.name} declarou ${B.name} rival`, -rv);
  else if (A.strategy?.contain.includes(b)) add(`${A.name} quer conter ${B.name}`, -20);
  if (isRival(ctx, b, a)) add(`${B.name} declarou ${A.name} rival`, -rv);
  else if (B.strategy?.contain.includes(a)) add(`${B.name} quer conter ${A.name}`, -20);
  if (ctx.allies(a).includes(b)) add('aliança', 30);
  if (A.overlord === b || B.overlord === a) add('suserania', 20);
  // gratitude of a freed nation: strong at first, fading over two generations to a lasting warmth
  const freed = A.flags[`liberated_by:${b}`] ?? B.flags[`liberated_by:${a}`];
  if (typeof freed === 'number') add('gratidão pela libertação', Math.max(ctx.bal.diplomacy.liberatorFloor, ctx.bal.diplomacy.liberatorBaseline * (1 - (ctx.turn - freed) / 720)));
  if (A.infamy > 50) add(`infâmia de ${A.name}`, -(A.infamy - 50) / 2);
  if (B.infamy > 50) add(`infâmia de ${B.name}`, -(B.infamy - 50) / 2);
  add('boa vontade', goodwill(ctx, a, b));
  // spec 0.16.0 fam-2: a family tie between the reigning houses
  const tie = ctx.s.diplomacy.ties ? tieBetween(ctx, a, b) : undefined;
  if (tie) add(`laço de família (${tie.name})`, ctx.bal.court.tieRelation);
  // spec 0.7.0 rel-1/rel-2: the wrongs the pair remembers
  add('rancores', -grievanceTerm(ctx, a, b));
  // spec 0.17.0 gov-2: the leading party's affinities, on both sides
  const cap = ctx.bal.government.affinityRelationCap;
  const ga = governmentAffinity(ctx, a, b);
  if (ga) add(`governo de ${A.name}`, clamp(ga / 2, -cap, cap));
  const gb = governmentAffinity(ctx, b, a);
  if (gb) add(`governo de ${B.name}`, clamp(gb / 2, -cap, cap));
  const raw = parts.reduce((t, p) => t + p.value, 0);
  return { parts, total: clamp(raw, -60, 70) };
}

function baseline(ctx: Ctx, a: StateId, b: StateId): number {
  return baselineParts(ctx, a, b).total;
}

export function diplomacyMonthly(ctx: Ctx): void {
  grievanceMonthly(ctx);
  // spec 0.14.0 imi-8: the AI's immigration treaties, in January
  if (ctx.date.month === 1) immigrationTreatiesYearly(ctx);
  const live = ctx.liveStates().filter((id) => !ctx.s.states[id].flags.rebel);
  const liveSet = new Set(live);
  // relations drift toward baseline (affinity, rivalry, treaties) between states in contact (docs/11 § 4.2);
  // pairs that never meet keep their relation. Each state's pairs move every other month, two points at a time
  // (same pace, half the work: docs/11 § 4.1)
  for (const [i, a] of live.entries()) {
    if ((ctx.turn + i) % 2 !== 0) continue;
    for (const b of ctx.horizon(a)) {
      if (b <= a || !liveSet.has(b)) continue;
      if (ctx.atWarWith(a, b)) {
        const r0 = ctx.relation(a, b);
        ctx.addRelation(a, b, -2);
        if (ctx.rev && (ctx.isPlayer(a) || ctx.isPlayer(b))) {
          const other = ctx.isPlayer(a) ? b : a;
          const w = Object.values(ctx.s.wars).find((x) => (x.attackers.includes(a) && x.defenders.includes(b)) || (x.attackers.includes(b) && x.defenders.includes(a)));
          if (w) note(ctx, warKey(ctx, w.id), `rel:${other}`, ctx.relation(a, b) - r0);
        }
        continue;
      }
      const r = ctx.relation(a, b);
      const base = baseline(ctx, a, b);
      if (Math.abs(r - base) < 0.5) continue;
      ctx.setRelation(a, b, r + Math.sign(base - r) * Math.min(2, Math.abs(base - r)));
      // spec 0.20.0 bal-2: the player's drift, with the parts of the baseline
      if (ctx.rev && (ctx.isPlayer(a) || ctx.isPlayer(b))) {
        const other = ctx.isPlayer(a) ? b : a;
        noteDrift(ctx, `rel:${other}`, ctx.relation(a, b) - r, Object.fromEntries(baselineParts(ctx, ctx.player, other).parts.map((p) => [p.text, p.value])));
      }
    }
  }
  // expired repeat limits
  if (ctx.s.diplomacy.cooldowns) for (const k of Object.keys(ctx.s.diplomacy.cooldowns)) if (ctx.s.diplomacy.cooldowns[k] <= ctx.turn) delete ctx.s.diplomacy.cooldowns[k];
  // goodwill fades slowly
  if (ctx.date.month === 1 && ctx.s.diplomacy.goodwill) {
    for (const k of Object.keys(ctx.s.diplomacy.goodwill).sort()) {
      const v = ctx.s.diplomacy.goodwill[k];
      const nv = Math.sign(v) * Math.max(0, Math.abs(v) - 2);
      if (nv === 0) delete ctx.s.diplomacy.goodwill[k];
      else ctx.s.diplomacy.goodwill[k] = nv;
    }
  }
  // treaties expire
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => {
    if (t.expires && compareDates(ctx.date, t.expires) >= 0) {
      if (t.type !== 'truce') ctx.chronicle('treaty', t.members, `Expira ${TREATY_PT[t.type]}: ${t.members.map((m) => ctx.stateName(m)).join(', ')}.`, { type: t.type }, 1);
      return false;
    }
    return t.members.every((m) => ctx.s.states[m] && !ctx.s.states[m].dead);
  });
  // casus belli expire
  ctx.s.diplomacy.casusBelli = ctx.s.diplomacy.casusBelli.filter((c) => compareDates(c.expires, ctx.date) >= 0 && ctx.exists(c.from) && ctx.exists(c.to));
  // fabricated claims complete
  for (const k of Object.keys(ctx.s.worldFlags).sort()) {
    if (!k.startsWith('fabricate:')) continue;
    if (ctx.turn >= (ctx.s.worldFlags[k] as number)) {
      const [, from, to] = k.split(':');
      delete ctx.s.worldFlags[k];
      if (ctx.exists(from) && ctx.exists(to)) {
        grantCb(ctx, from, to, 'fabricated', 36);
        if (ctx.isPlayer(from)) ctx.ticker(`Reivindicação forjada contra ${ctx.stateName(to)} pronta: casus belli por 3 anos.`, { kind: 'state', id: to }, 2, true);
      }
    }
  }
  // infamy
  for (const id of live) {
    const st = ctx.s.states[id];
    st.infamy = Math.max(0, st.infamy - ctx.bal.diplomacy.infamyDecay);
    if (st.infamy > ctx.bal.diplomacy.infamyHostile && ctx.date.month % 6 === 0) {
      for (const gp of ctx.s.diplomacy.concert.members) if (gp !== id && ctx.exists(gp)) grantCb(ctx, gp, id, 'containment', 12);
    }
  }
  // incoming messages expire (default decline)
  const expired: typeof ctx.s.diplomacy.incoming = [];
  ctx.s.diplomacy.incoming = ctx.s.diplomacy.incoming.filter((m) => {
    if (ctx.turn >= m.expiresTurn) {
      // a favour called in and left unanswered is a favour refused (spec 0.5.0 con-4)
      if (m.action === 'call_favor') resolveFavor(ctx, m, false);
      else {
        ctx.addRelation(m.from, m.to, -ctx.bal.bonds.ignoreRelations);
        expired.push(m);
      }
      return false;
    }
    return true;
  });
  for (const m of expired) if (m.action === 'request_independence') independenceRefused(ctx, m.from, m.to);
  // vassals keep no treaties of their own with third parties (spec 0.5.0 vas-1; older saves on the first pass)
  dropThirdPartyTreaties(ctx);
  favorsMonthly(ctx);
  void sortedIds;
  void pairKey;
}

/** A refused (or unanswered) independence request: below the line, the vassal takes up arms (spec 0.5.0 dip-3). */
function independenceRefused(ctx: Ctx, vassal: StateId, overlord: StateId): string | null {
  const V = ctx.s.states[vassal];
  if (!V || V.overlord !== overlord || !ctx.exists(vassal) || ctx.atWarWith(vassal, overlord)) return null;
  if ((V.satisfaction ?? 60) >= ctx.bal.bonds.independenceWarSatisfaction) return null;
  const w = declareWar(ctx, vassal, overlord, { kind: 'independence', by: vassal, target: overlord });
  return w ? `${V.name} pega em armas pela independência.` : null;
}

/** The highest price an AI buyer would pay for a province it asked to buy (a counter-offer, spec 0.5.0 dip-4). */
export function counterCeiling(ctx: Ctx, buyer: StateId, pid: string): number {
  return Math.max(0, Math.min(Math.round(ctx.s.states[buyer]?.treasury ?? 0), Math.round(provincePrice(ctx, pid) * 1.5)));
}

export function replyToMessage(ctx: Ctx, messageId: string, accept: boolean, price?: number): { ok: boolean; text: string } {
  const m = ctx.s.diplomacy.incoming.find((x) => x.id === messageId);
  if (!m) return { ok: false, text: 'Mensagem não encontrada.' };
  // a favour called in (spec 0.5.0 con-4): paying it or refusing it
  if (m.action === 'call_favor') {
    ctx.s.diplomacy.incoming = ctx.s.diplomacy.incoming.filter((x) => x.id !== messageId);
    return { ok: true, text: resolveFavor(ctx, m, accept) };
  }
  if (!accept) {
    ctx.s.diplomacy.incoming = ctx.s.diplomacy.incoming.filter((x) => x.id !== messageId);
    ctx.addRelation(m.from, m.to, -ctx.bal.bonds.refuseRelations);
    if (m.action === 'request_independence') {
      const war = independenceRefused(ctx, m.from, m.to);
      if (war) return { ok: true, text: `Proposta recusada. ${war}` };
    }
    return { ok: true, text: 'Proposta recusada.' };
  }
  const params = { ...(m.params ?? {}) };
  if (price !== undefined && m.action === 'buy_province') {
    // asking for more: the buyer pays up to its ceiling; above it the offer stays as it was
    const max = counterCeiling(ctx, m.from, String(params.province));
    const ask = Math.round(price);
    if (ask > max) return { ok: false, text: `${ctx.stateName(m.from)} não paga ${ask}: o máximo seria ${max}. A oferta de ${params.price} segue de pé.` };
    params.price = Math.max(Number(params.price ?? 0), ask);
  }
  ctx.s.diplomacy.incoming = ctx.s.diplomacy.incoming.filter((x) => x.id !== messageId);
  return tryExecute(ctx, m.from, m.to, m.action, params);
}

/** The leader names the bloc it leads (a customs union, a confederation): the name shows on every bloc screen */
export function renameBloc(ctx: Ctx, by: StateId, treatyId: string, name: string): { ok: boolean; text: string } {
  const t = ctx.s.diplomacy.treaties.find((x) => x.id === treatyId);
  if (!t || (t.type !== 'customs_union' && t.type !== 'confederation')) return { ok: false, text: 'Bloco inexistente.' };
  const live = t.members.filter((m) => ctx.exists(m));
  const leader = t.leader && live.includes(t.leader) ? t.leader : undefined;
  if (leader !== by) return { ok: false, text: 'Só quem lidera o bloco pode dar nome a ele.' };
  const n = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 60);
  if (!n) return { ok: false, text: 'Dê um nome ao bloco.' };
  const before = t.name;
  t.name = n;
  ctx.chronicle('treaty', live, before ? `"${before}" passa a se chamar "${n}".` : `O bloco liderado por ${ctx.stateName(by)} passa a se chamar "${n}".`, { treaty: t.id }, 1);
  return { ok: true, text: `O bloco agora se chama "${n}".` };
}

// ------------------------------------------------------------------ spec 0.14.0 imi-8: immigration treaties

/** the monthly subsidy the destination pays the country of origin */
export function immigrationSubsidy(ctx: Ctx, dest: StateId): number {
  return Math.round(Math.max(0, ctx.s.states[dest]?.income ?? 0) * ctx.bal.population.policy.treatySubsidy * 100) / 100;
}

/** the regions a state could open to immigrants, the most room first (its own provinces there, the emptier the better) */
export function immigrationRegions(ctx: Ctx, id: StateId): { id: string; name: string; room: number }[] {
  return subregionsOf(ctx, id)
    .map((r) => {
      const mine = subregionProvinces(ctx, r.id).filter((p) => ctx.s.provinces[p]?.owner === id);
      const room = mine.reduce((t, p) => t + Math.max(0, 1 - ctx.s.provinces[p].population / Math.max(1, ctx.s.provinces[p].area) / 0.03), 0);
      return { id: r.id, name: r.name, room: Math.round(room * 10) / 10 };
    })
    .sort((a, b) => b.room - a.room || (a.id < b.id ? -1 : 1));
}

/** why `dest` cannot propose an immigration treaty to `origin` for that region, or null */
export function immigrationTreatyBlock(ctx: Ctx, dest: StateId, origin: StateId, params: Record<string, unknown>): string | null {
  const B = ctx.s.states[origin];
  if (!B) return 'Alvo inválido.';
  const region = String(params.region ?? '');
  if (!isSubregion(ctx, region)) return 'Escolha a região que receberá os imigrantes.';
  if (!subregionProvinces(ctx, region).some((p) => ctx.s.provinces[p]?.owner === dest)) return `Você não tem terra em ${subregionName(ctx, region)}.`;
  if (ctx.hasTreaty(dest, origin, 'immigration')) return `Já há um tratado de imigração com ${B.name}.`;
  if ((B.reforms.emigration ?? 1) === 0) return `${B.name} não deixa o seu povo emigrar.`;
  if (B.flags.native !== undefined || B.tier === 'insurgent') return `${B.name} não firma tratados assim.`;
  return null;
}

/** spec 0.14.0 imi-8 (AI): in January, a state with open immigration and room to fill offers a treaty to one of the
 *  countries it prefers — to the AI it is signed if accepted; to the player it comes as a proposal */
export function immigrationTreatiesYearly(ctx: Ctx): void {
  const rng = ctx.rng('immigration-treaty');
  for (const dest of ctx.liveStates()) {
    const D = ctx.s.states[dest];
    if ((ctx.isPlayer(dest) && !ctx.s.meta.autopilot) || (D.reforms.immigration ?? 1) < 2 || D.tier === 'insurgent' || D.flags.native !== undefined || D.flags.rebel) continue;
    if (D.treasury <= 0 || D.income <= 0 || ctx.atWar(dest)) continue;
    if (ctx.s.diplomacy.treaties.filter((t) => t.type === 'immigration' && t.members[0] === dest).length >= 2) continue;
    if (rng.next() > 0.35) continue;
    const best = immigrationRegions(ctx, dest).find((r) => r.room > 1);
    if (!best) continue;
    // spec 0.15.0 pur-5: labour where hands are short, families otherwise
    const short = subregionProvinces(ctx, best.id).filter((p) => ctx.s.provinces[p]?.owner === dest);
    const shortage = short.length ? short.reduce((t, p) => t + laborShortage(ctx, p), 0) / short.length : 0;
    const params = { region: best.id, years: ctx.bal.population.policy.treatyYears, purpose: shortage > ctx.bal.population.purpose.aiLaborFrom ? 'labor' : 'settle' };
    for (const origin of preferList(ctx, dest)) {
      if (immigrationTreatyBlock(ctx, dest, origin, params) || ctx.atWarWith(dest, origin)) continue;
      if (ctx.isPlayer(origin) && !ctx.s.meta.autopilot) {
        if (ctx.s.diplomacy.incoming.some((m) => m.action === 'immigration_treaty' && m.from === dest)) break;
        ctx.s.diplomacy.incoming.push({
          id: ctx.uid('msg'),
          from: dest,
          to: origin,
          action: 'immigration_treaty',
          turn: ctx.turn,
          expiresTurn: ctx.turn + 3,
          text: `${D.name} propõe um tratado de imigração: paga ${immigrationSubsidy(ctx, dest)} por mês por ${params.years} anos, e os seus emigrantes mais pobres terão passagem para ${subregionName(ctx, best.id)}.`,
          params,
        });
        break;
      }
      const acc = acceptance(ctx, dest, origin, 'immigration_treaty', params);
      if (!acc.impossible && acc.S >= acc.T) {
        executeAction(ctx, dest, origin, 'immigration_treaty', params);
        break;
      }
    }
  }
}
