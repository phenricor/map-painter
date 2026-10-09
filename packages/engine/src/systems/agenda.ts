// Open audience agenda (docs/DECISIONS.md "Pauta aberta"): the player says what he wants in his own words, an LLM
// frames it as a package of ordinary diplomatic asks, the player confirms it, and the engine judges the package
// as a whole. Nothing outside the vocabulary below can be granted this way.
import type { DiploActionKind, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { SUBJECTION_RUNGS, acceptance, executeAction, subjectionRung, type Acceptance } from './diplomacy';
import { AUTONOMY_PT } from './spheres';
import { INTEGRATION_PT, levelOf, termsOf, ANNEX_TERMS_PT } from './integration';
import { TREATY_PT } from '../rules/describe';

/** What a package may ask for: the audience agendas plus integration. */
export const PACKAGE_ACTIONS: DiploActionKind[] = ['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'customs_union', 'dynastic_marriage', 'guarantee', 'join_war', 'buy_province', 'request_independence', 'integrate', 'offer_subjection'];
export const PACKAGE_MAX = 3;

export interface PackageAsk {
  action: DiploActionKind;
  params?: Record<string, unknown>;
}

/** Reads `params.package.asks`, keeping only known actions, without duplicates, at most PACKAGE_MAX. Pure. */
export function packageAsks(params: Record<string, unknown>): PackageAsk[] {
  const raw = (params.package as { asks?: unknown } | undefined)?.asks;
  if (!Array.isArray(raw)) return [];
  const out: PackageAsk[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const a = r as { action?: unknown; params?: unknown };
    if (typeof a?.action !== 'string' || !PACKAGE_ACTIONS.includes(a.action as DiploActionKind)) continue;
    const p = a.params && typeof a.params === 'object' ? (a.params as Record<string, unknown>) : {};
    const key = `${a.action}:${a.action === 'buy_province' ? p.province : ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ action: a.action as DiploActionKind, params: p });
    if (out.length >= PACKAGE_MAX) break;
  }
  return out;
}

const ACTION_PT: Partial<Record<DiploActionKind, string>> = {
  alliance: 'aliança',
  defensive_pact: 'pacto defensivo',
  non_aggression: 'pacto de não agressão',
  military_access: 'acesso militar',
  customs_union: 'união aduaneira',
  dynastic_marriage: 'casamento dinástico',
  guarantee: 'garantia de independência',
  join_war: 'entrada na guerra ao seu lado',
  buy_province: 'compra de província',
  request_independence: 'reconhecimento da sua independência',
  offer_subjection: 'entrada no seu império',
};

/** pt-BR label of one ask ("Confederação", "compra de Nice por 40"). */
export function askLabelPt(ctx: Ctx, a: PackageAsk): string {
  const p = a.params ?? {};
  if (a.action === 'integrate') {
    const l = levelOf(p);
    return l === 'annex' ? `${INTEGRATION_PT[l]} (${ANNEX_TERMS_PT[termsOf(p)]})` : INTEGRATION_PT[l];
  }
  if (a.action === 'offer_subjection') return `entrada no seu império como ${AUTONOMY_PT[subjectionRung(p)]}${p.tribute !== undefined ? `, tributo ${Math.round(Number(p.tribute) * 100)}%` : ''}`;
  if (a.action === 'buy_province' && typeof p.province === 'string') return `compra de ${ctx.provinceName(p.province)}${p.price ? ` por ${p.price}` : ''}`;
  return ACTION_PT[a.action] ?? TREATY_PT[a.action] ?? a.action;
}

/**
 * Pure: the package as a whole. Every ask must be negotiable on its own; what is missing on each adds up, what is
 * left over on one helps the others a little, and every extra ask costs. Shown as one bar against T = balance.integration.packageT (50).
 */
export function packageAcceptance(ctx: Ctx, from: StateId, to: StateId, params: Record<string, unknown>): Acceptance {
  const asks = packageAsks(params);
  const offset = ctx.s.audiences.sOffsets[`${from}:${to}:open_agenda`] ?? 0;
  if (!asks.length) return { S: 0, T: 999, parts: {}, impossible: true, reason: 'Pauta vazia: diga o que quer propor.' };
  let short = 0;
  let spare = 0;
  for (const a of asks) {
    const acc = acceptance(ctx, from, to, a.action, a.params ?? {});
    if (acc.impossible) return { S: 0, T: 999, parts: {}, impossible: true, reason: `${capital(askLabelPt(ctx, a))}: ${acc.reason ?? 'inegociável.'}` };
    const m = acc.S - acc.T;
    if (m < 0) short += m;
    else spare += m;
  }
  // on the same scale as the single agendas: 50 means "every ask just reaches its own bar"
  // each extra ask in the same package makes the whole harder to swallow
  const { packageT, packageExtraAsk } = ctx.bal.integration;
  const pacote = Math.round(packageT + short + Math.min(15, spare / 4) - packageExtraAsk * (asks.length - 1));
  const parts = { pacote, audiencia: offset };
  return { S: pacote + offset, T: packageT, parts };
}

/** Executes every ask of an agreed package, in order. */
export function executePackage(ctx: Ctx, from: StateId, to: StateId, params: Record<string, unknown>): string {
  const texts: string[] = [];
  for (const a of packageAsks(params)) {
    if (!ctx.exists(to)) break; // an annexation ends the package
    texts.push(executeAction(ctx, from, to, a.action, a.params ?? {}));
  }
  return texts.join(' ');
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Pure: what each possible ask looks like with this state now, one line each (fed to the framing prompt). */
export function agendaMenu(ctx: Ctx, from: StateId, to: StateId): string {
  const lines: string[] = [];
  const variants: PackageAsk[] = [];
  for (const action of PACKAGE_ACTIONS) {
    if (action === 'integrate') {
      variants.push({ action, params: { level: 'confederation' } }, { action, params: { level: 'personal_union' } }, { action, params: { level: 'annex', terms: 'title' } }, { action, params: { level: 'annex', terms: 'plebiscite' } });
    } else if (action === 'buy_province') variants.push({ action, params: {} });
    else if (action === 'offer_subjection') variants.push(...SUBJECTION_RUNGS.map((rung) => ({ action, params: { rung } })));
    else if (action === 'request_independence' && ctx.s.states[from]?.overlord !== to) continue;
    else variants.push({ action, params: {} });
  }
  for (const v of variants) {
    const p = v.params ?? {};
    const tag = `${v.action}${p.level ? ` level=${p.level}` : ''}${p.terms ? ` terms=${p.terms}` : ''}${p.rung ? ` rung=${p.rung}` : ''}`;
    if (v.action === 'buy_province') {
      lines.push(`- ${tag}: depende da província (indique province)`);
      continue;
    }
    const acc = acceptance(ctx, from, to, v.action, p);
    lines.push(`- ${tag} (${askLabelPt(ctx, v)}): ${acc.impossible ? `impossível — ${acc.reason ?? 'inegociável'}` : `possível, posição ${acc.S}/${acc.T}`}`);
  }
  return lines.join('\n');
}

export interface AgendaItemView {
  label: string;
  ok: boolean;
  reason?: string;
  S?: number;
  T?: number;
}

/** Pure: turns framed asks (flat LLM shape) into package params, with the engine's view of each ask and the whole. */
export function agendaPreview(ctx: Ctx, from: StateId, to: StateId, raw: { action: string; province?: string; price?: number; level?: string; terms?: string; rung?: string; tribute?: number }[]) {
  const asks = packageAsks({
    package: {
      asks: (raw ?? []).map((r) => ({
        action: r.action,
        params: Object.fromEntries(Object.entries({ province: r.province, price: r.price, level: r.level, terms: r.terms, rung: r.rung, tribute: r.tribute }).filter(([, v]) => v !== undefined)),
      })),
    },
  });
  const params = { package: { asks } };
  const items: AgendaItemView[] = asks.map((a) => {
    const acc = acceptance(ctx, from, to, a.action, a.params ?? {});
    return { label: askLabelPt(ctx, a), ok: !acc.impossible, reason: acc.impossible ? acc.reason : undefined, S: acc.S, T: acc.T };
  });
  const total = packageAcceptance(ctx, from, to, params);
  return { params, items, S: total.S, T: total.T, impossible: !!total.impossible, reason: total.reason };
}

/** Pure: an audience counter-offer (flat LLM shape) as a topic the player can switch to, with the engine's verdict. */
export function counterOfferPreview(ctx: Ctx, from: StateId, to: StateId, raw: { action: string; province?: string; price?: number; level?: string; terms?: string; rung?: string; tribute?: number }) {
  const [ask] = packageAsks({ package: { asks: [{ action: raw?.action, params: Object.fromEntries(Object.entries({ province: raw?.province, price: raw?.price, level: raw?.level, terms: raw?.terms, rung: raw?.rung, tribute: raw?.tribute }).filter(([, v]) => v !== undefined)) }] } });
  if (!ask) return null;
  const params = { ...(ask.params ?? {}), counterOffer: true };
  const acc = acceptance(ctx, from, to, ask.action, params);
  return { topic: ask.action, params, label: askLabelPt(ctx, ask), S: acc.S, T: acc.T, ok: !acc.impossible, reason: acc.impossible ? acc.reason : undefined };
}

