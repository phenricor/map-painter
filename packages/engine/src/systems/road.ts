// Spec 0.8.0 amb-1..amb-3: the road to an ambition — laws, groups, techs, ties and works that lead to it. Content
// ambitions may carry their own; the others get a road derived from their themes (pure, never stored); the LLM's
// compiled ambitions bring theirs, validated here. The road never changes the milestones' progress.
import type { Ambition, GroupType, InvestmentKind, LawId, PathStep, StateId } from '@mp/shared';
import { GROUP_TYPES, LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { investmentName, peaceWorksOf } from './economy';
import { approvalTarget, governors, lawLevel, lawLevelName, lawMax, LAW_PT } from './factions';
import { knownTechs } from './research';

const INVEST: InvestmentKind[] = ['railway', 'industry', 'schools', 'fortress', 'port', 'university', 'barracks', 'arsenal', 'naval_base', 'police'];
const GROUP_PT: Record<GroupType, string> = { landed: 'Proprietários', clergy: 'Clero', military: 'Militares', capital: 'Finança', industry: 'Burguesia industrial', intelligentsia: 'Intelectuais', peasantry: 'Campesinato', workers: 'Operários' };

/** amb-2: validates a road from the LLM or the content; invalid steps are dropped with the reason */
export function validatePath(ctx: Ctx, raw: unknown): { path: PathStep[]; dropped: string[] } {
  const out: PathStep[] = [];
  const dropped: string[] = [];
  const techs = new Set(ctx.content.techs.map((t) => t.id));
  for (const r of Array.isArray(raw) ? raw.slice(0, 8) : []) {
    const x = r as Record<string, unknown>;
    if (x.kind === 'law' && LAW_IDS.includes(x.law as LawId) && Number.isInteger(x.level) && (x.level as number) >= 0 && (x.level as number) <= lawMax(x.law as LawId)) out.push({ kind: 'law', law: x.law as LawId, level: x.level as number, ...(x.atMost ? { atMost: true } : {}) });
    else if (x.kind === 'group' && GROUP_TYPES.includes(x.group as GroupType) && Number(x.clout) > 0 && Number(x.clout) <= 100) out.push({ kind: 'group', group: x.group as GroupType, clout: Math.round(Number(x.clout)) });
    else if (x.kind === 'tech' && techs.has(String(x.tech))) out.push({ kind: 'tech', tech: String(x.tech) });
    else if (x.kind === 'tie' && Array.isArray(x.anyOf) && x.anyOf.every((s) => ctx.exists(String(s))) && ['alliance', 'guarantee', 'sphere'].includes(String(x.tie))) out.push({ kind: 'tie', anyOf: (x.anyOf as string[]).slice(0, 4), tie: x.tie as 'alliance' });
    else if (x.kind === 'build' && INVEST.includes(x.investment as InvestmentKind) && Number(x.count) >= 1 && Number(x.count) <= 30) out.push({ kind: 'build', investment: x.investment as InvestmentKind, count: Math.round(Number(x.count)) });
    else dropped.push(`passo inválido: ${JSON.stringify(x).slice(0, 80)}`);
  }
  return { path: out, dropped };
}

/** amb-2: the road a content ambition without one implies, from its themes and where the state stands now */
export function derivePath(ctx: Ctx, amb: Pick<Ambition, 'owner' | 'themes'>): PathStep[] {
  const id = amb.owner as StateId;
  const st = ctx.s.states[id];
  if (!st) return [];
  const out: PathStep[] = [];
  const lv = (l: LawId) => lawLevel(ctx, id, l);
  const t = new Set(amb.themes);
  const coastal = ctx.provincesOf(id).some((p) => ctx.s.provinces[p].port);
  if (t.has('reform')) {
    const l = (['constitution', 'press_freedom', 'suffrage'] as LawId[]).sort((a, b) => lv(a) - lv(b) || (a < b ? -1 : 1))[0];
    if (lv(l) < 3) out.push({ kind: 'law', law: l, level: lv(l) + 1 });
  }
  if (t.has('industrialization')) {
    out.push({ kind: 'build', investment: 'railway', count: ctx.railNet(id).size + 4 });
    if (lv('public_education') < 1) out.push({ kind: 'law', law: 'public_education', level: 1 });
  }
  if ((t.has('naval') || t.has('colonial')) && coastal) out.push({ kind: 'build', investment: 'naval_base', count: 1 });
  if (t.has('hegemony') || t.has('expansion') || t.has('unification')) {
    if (lv('conscription') < 2) out.push({ kind: 'law', law: 'conscription', level: 2 });
    out.push({ kind: 'build', investment: 'arsenal', count: 1 });
  }
  if (t.has('independence')) out.push({ kind: 'build', investment: 'barracks', count: 2 });
  if (t.has('neutrality') && lv('foreign_policy') > 0) out.push({ kind: 'law', law: 'foreign_policy', level: 0, atMost: true });
  return out.slice(0, 5);
}

export function pathOf(ctx: Ctx, amb: Ambition | undefined): PathStep[] {
  if (!amb) return [];
  return amb.path?.length ? amb.path : derivePath(ctx, amb);
}

function built(ctx: Ctx, id: StateId, k: InvestmentKind): number {
  const ps = ctx.provincesOf(id).map((p) => ctx.s.provinces[p]);
  const w = peaceWorksOf(ctx, id);
  switch (k) {
    case 'railway':
      return ctx.railNet(id).size;
    case 'industry':
      return ps.filter((p) => p.industry >= 3).length;
    case 'schools':
      return ps.filter((p) => p.literacy >= 0.5).length;
    case 'university':
      return ps.reduce((t, p) => t + (p.university ?? 0), 0);
    case 'fortress':
      return ps.filter((p) => p.fortLevel >= 2).length;
    case 'port':
      return ps.filter((p) => p.port && p.development >= 10).length;
    case 'barracks':
      return w.barracks;
    case 'arsenal':
      return w.arsenal ? 1 : 0;
    case 'naval_base':
      return w.navalBases;
    case 'police':
      return w.police;
    case 'mine':
      return ps.reduce((t, p) => t + (p.mines ?? 0), 0);
  }
}

export interface PathStepView {
  step: PathStep;
  label: string;
  done: boolean;
  /** where it stands now, e.g. "18/25" */
  now: string;
  /** the groups against (a law), or why it is hard */
  against?: string;
  /** the screen that solves it */
  screen: 'laws' | 'groups' | 'research' | 'diplomacy' | 'province';
}

/** amb-1: where each step stands (pure) */
export function evaluatePath(ctx: Ctx, id: StateId, path: PathStep[]): PathStepView[] {
  const st = ctx.s.states[id];
  if (!st) return [];
  const known = knownTechs(ctx, id);
  return path.map((step) => {
    switch (step.kind) {
      case 'law': {
        const cur = lawLevel(ctx, id, step.law);
        const done = step.atMost ? cur <= step.level : cur >= step.level;
        let against: string | undefined;
        if (!done && st.politics) {
          const gov = governors(ctx, id);
          const levels = Object.fromEntries(LAW_IDS.map((l) => [l, lawLevel(ctx, id, l)])) as Record<LawId, number>;
          levels[step.law] = step.level;
          const opp = st.politics.groups.filter((g) => approvalTarget(ctx, id, g, gov, levels).value < approvalTarget(ctx, id, g, gov).value - 2).sort((a, b) => b.clout - a.clout);
          if (opp.length) against = `Contra: ${opp.slice(0, 3).map((g) => `${g.name} (peso ${Math.round(g.clout)})`).join(', ')}.`;
        }
        return { step, label: `${LAW_PT[step.law]}: ${lawLevelName(step.law, step.level)}`, done, now: `hoje: ${lawLevelName(step.law, cur)}`, against, screen: 'laws' };
      }
      case 'group': {
        const g = st.politics?.groups.filter((x) => x.type === step.group).sort((a, b) => b.clout - a.clout)[0];
        const clout = Math.round(g?.clout ?? 0);
        return { step, label: `${g?.name ?? GROUP_PT[step.group]} com peso ${step.clout}`, done: clout >= step.clout, now: `${clout}/${step.clout}`, screen: 'groups' };
      }
      case 'tech': {
        const def = ctx.content.techs.find((t) => t.id === step.tech);
        return { step, label: `Tecnologia: ${def?.name ?? step.tech}`, done: known.has(step.tech), now: known.has(step.tech) ? 'feito' : 'a pesquisar', screen: 'research' };
      }
      case 'tie': {
        const ok = step.anyOf.some((o) =>
          step.tie === 'sphere' ? ctx.s.states[o]?.sphereOf === id || st.sphereOf === o : ctx.treatiesOf(id).some((t) => t.members.includes(o) && (step.tie === 'alliance' ? t.type === 'alliance' : t.type === 'guarantee')),
        );
        const what = step.tie === 'alliance' ? 'Aliança' : step.tie === 'guarantee' ? 'Garantia' : 'Esfera';
        return { step, label: `${what} com ${step.anyOf.map((o) => ctx.stateName(o)).join(' ou ')}`, done: ok, now: ok ? 'feito' : 'a buscar', screen: 'diplomacy' };
      }
      case 'build': {
        const n = built(ctx, id, step.investment);
        return { step, label: `${investmentName(step.investment)[0].toUpperCase()}${investmentName(step.investment).slice(1)}: ${step.count}`, done: n >= step.count, now: `${n}/${step.count}`, screen: 'province' };
      }
    }
  });
}
