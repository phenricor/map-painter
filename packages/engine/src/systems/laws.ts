// Spec 0.8.0 lei-1: what a law level does, read from the engine's own rules — never hand-written apart from them.
// Each line comes from the function or balance value the engine uses when it decides (cited next to it), so the
// tooltip cannot lie: the permissions (`LAW_PERMITS`) are the same checks the actions run.
import type { GroupType, LawId, StateId } from '@mp/shared';
import { GROUP_TYPES, LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { Desk } from './desk';
import { approvalTarget, electorateShare, governors, lawLevel, lawLevelName, lawMax, lawMin, lawVote, LAW_PT, type LawVote } from './factions';
import { fxText, LAW_FX, lawOption, lockText, missingRequirement, optionLocks, TARIFF_LEVELS } from './lawbook';

export interface LawLine {
  /** gain/loss compared with the level in force; permit/forbid: what the level allows or bars */
  kind: 'gain' | 'loss' | 'permit' | 'forbid' | 'info';
  text: string;
}
export interface LawLevelDetail {
  law: LawId;
  level: number;
  name: string;
  current: boolean;
  lines: LawLine[];
  /** suffrage: share of each group type that votes */
  electorate?: { type: GroupType; share: number }[];
  /** suffrage: the chamber if the election were held now at this level */
  seats?: Record<string, number>;
  /** the groups' mood at this level compared with today */
  groups: { id: string; name: string; delta: number }[];
  /** the vote today, for a level one step away */
  vote?: LawVote | null;
  /** steps (votes) between today and this level */
  steps: number;
  /** a step of the ambition's road */
  path?: boolean;
  /** spec 0.17.0: what the option is, and why it cannot be asked for now */
  desc?: string;
  requires?: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const sgn = (x: number) => `${x > 0 ? '+' : '−'}${String(Math.abs(Math.round(x * 10) / 10)).replace('.', ',')}`;

/**
 * lei-1: the permissions a law level gives or takes, with the engine check that enforces them. Every entry names the
 * function (or balance value) the action runs; tests try the forbidden action and expect the same refusal.
 */
export const LAW_PERMITS: Partial<Record<LawId, (level: number) => LawLine[]>> = {
  // factions.ts partyBirths: new parties need association or press freedom ≥ 1
  association: (l) => (l >= 1 ? [{ kind: 'permit', text: 'novos partidos podem nascer na câmara' }] : []),
  press_freedom: (l) => (l >= 1 ? [{ kind: 'permit', text: 'novos partidos podem nascer na câmara' }] : []),
  // economy.ts investmentAllowed('schools'): above 35% literacy needs public education
  public_education: (l) => (l >= 1 ? [{ kind: 'permit', text: 'escolas acima de 35% de alfabetização' }] : [{ kind: 'forbid', text: 'escolas acima de 35% de alfabetização' }]),
};

/** lei-1: the detail of every level of a law for a state (pure; dry runs on a copy for the chamber) */
export function lawDetail(ctx: Ctx, id: StateId, law: LawId): LawLevelDetail[] {
  const st = ctx.s.states[id];
  const cur = lawLevel(ctx, id, law);
  const max = lawMax(law);
  const min = lawMin(law);
  const b = ctx.bal.factions;
  const P = st.politics;
  const gov = P ? governors(ctx, id) : undefined;
  const levelsNow = () => Object.fromEntries(LAW_IDS.map((l) => [l, lawLevel(ctx, id, l)])) as Record<LawId, number>;
  const forecast = law === 'suffrage' && st.parliament && P ? new Desk(ctx.s, id).suffrageForecast() : [];
  const amb = ctx.isPlayer(id) ? ctx.s.ambitions.player.filter((a) => a.status === 'active').at(-1) : undefined;
  const out: LawLevelDetail[] = [];
  for (let level = min; level <= max; level++) {
    const lines: LawLine[] = [];
    const up = level > cur;
    const d = level - cur;
    const add = (good: boolean, text: string) => lines.push({ kind: level === cur ? 'info' : good ? 'gain' : 'loss', text });
    switch (law) {
      case 'tariff': {
        // economy.ts: tariffRate by level (closed: the ports shut, little left to tax)
        const rate = (lv: number) => ctx.bal.economy.tariffRate[TARIFF_LEVELS[lv] ?? 'medium'];
        const more = rate(level) >= rate(cur);
        add(more, `tarifa de ${pct(rate(level))} sobre o comércio`);
        if (level !== cur) add(more, `receita de alfândega ${more ? 'sobe' : 'cai'}; o comércio exterior ${up ? 'encolhe' : 'cresce'}`);
        break;
      }
      case 'conscription': {
        // ai.ts military: manpower × manpowerByConscription[level]
        const f = b.manpowerByConscription[level] ?? 1;
        add(level >= cur, `recrutamento ×${String(f).replace('.', ',')}`);
        break;
      }
      case 'foreign_policy': {
        // war.ts: war exhaustion × exhaustionByForeign[level]; politics.ts: neutrality stability
        const f = b.exhaustionByForeign[level] ?? 1;
        if (f !== 1) add(true, `cansaço de guerra ×${String(f).replace('.', ',')}`);
        if (level === 0) add(true, `estabilidade +${b.neutralStability} com a neutralidade`);
        break;
      }
      case 'public_education':
        // research.ts: +4% research a level; economy.ts: social spending 2% of revenue a level; literacy growth
        if (d) add(up, `pesquisa ${sgn(4 * d)}%`);
        if (d) add(!up, `gasto social ${sgn(2 * d)}% da receita`);
        if (d) add(up, `alfabetização ${up ? 'cresce mais rápido' : 'cresce mais devagar'} (${sgn(0.4 * d)} ponto/ano)`);
        break;
      case 'labor_laws':
        // economy.ts: social spending 1,5% a level; politics.ts: socialist movement target −9 a level
        if (d) add(!up, `gasto social ${sgn(1.5 * d)}% da receita`);
        if (d) add(up, `força do movimento socialista ${sgn(-9 * d)}`);
        break;
      case 'press_freedom':
        // research.ts +4% a level; politics.ts movements' radicalism target −4 a level
        if (d) add(up, `pesquisa ${sgn(4 * d)}%`);
        if (d) add(up, `radicalismo dos movimentos ${sgn(-4 * d)}`);
        break;
      case 'regional_autonomy':
        // politics.ts: unrest of unaccepted cultures max(5, 35 − 8 × level) per share; ≥ 2 answers nationalists
        add(level >= cur, `agitação das culturas não aceitas até ${Math.max(5, 35 - 8 * level)} pontos`);
        if (level >= 2) lines.push({ kind: level === cur ? 'info' : cur >= 2 ? 'info' : 'gain', text: 'atende os movimentos nacionalistas e separatistas' });
        break;
      case 'religious_tolerance':
        // politics.ts: unrest of other religions −5 a level; factions.ts: clergy clout −1,5 a level
        if (d) add(up, `agitação das minorias religiosas ${sgn(-5 * d)}`);
        if (d) add(!up, `peso do clero ${sgn(-1.5 * d)}`);
        break;
      case 'serfdom_abolition':
        // politics.ts: serfdom keeps unrest +4 in poor provinces
        if (level === 0) lines.push({ kind: cur === 0 ? 'info' : 'loss', text: 'agitação +4 nas províncias pobres' });
        else if (cur === 0) add(true, 'agitação −4 nas províncias pobres');
        break;
      case 'constitution':
        // economy.ts: administration efficiency +2% a level; opportunities.ts: investors ×(1 + 0,1 × level)
        if (d) add(up, `eficiência da administração ${sgn(2 * d)}%`);
        if (d) add(up, `confiança dos investidores ${sgn(10 * d)}%`);
        break;
      case 'immigration': {
        // population.ts attraction × immigrationLaw[level]; selective admits only the same religion
        const f = ctx.bal.population.immigrationLaw[level] ?? 1;
        add(level >= cur, `atração de imigrantes ×${String(f).replace('.', ',')}${level === 1 ? ', só da mesma religião' : ''}`);
        if (level !== cur) add(up, up ? 'mais braços: a população cresce com quem chega' : 'menos estrangeiros: menos minorias a assimilar');
        break;
      }
      case 'emigration': {
        // population.ts emigration × emigrationRestricted; politics.ts restricted unrest
        const pb = ctx.bal.population;
        if (level === 0) {
          lines.push({ kind: cur === 0 ? 'info' : 'gain', text: `emigração ×${String(pb.emigrationRestricted).replace('.', ',')}: ficam braços e recrutas` });
          lines.push({ kind: cur === 0 ? 'info' : 'loss', text: `a pobreza que fica pesa até +${pb.restrictedUnrest} na agitação` });
        } else add(true, 'quem quer sai: a pobreza tem uma válvula');
        break;
      }
      case 'suffrage': {
        // factions.ts electorateShare, weighted by the groups' clout
        const lit = ctx.avgLiteracy(id);
        const gs = P?.groups ?? [];
        const tot = gs.reduce((t, g) => t + g.clout, 0) || 1;
        const share = gs.reduce((t, g) => t + g.clout * electorateShare(level, g.type, lit), 0) / tot;
        add(level >= cur, `votam cerca de ${pct(share)} da força dos grupos`);
        if (level !== cur) add(true, 'muda quem ganha as eleições (veja as cadeiras)');
        break;
      }
    }
    // spec 0.17.0 leg-1: the option's effects from the content (the engine applies each key: lawbook.ts LAW_FX)
    const now = lawOption(law, cur)?.effects ?? {};
    for (const [k, v] of Object.entries(lawOption(law, level)?.effects ?? {})) {
      const good = (LAW_FX[k]?.good ?? 1) * v > 0;
      lines.push({ kind: level === cur ? 'info' : now[k] === v ? 'info' : good ? 'gain' : 'loss', text: fxText(k, v) });
    }
    if (!lines.length) lines.push({ kind: 'info', text: level === cur ? 'nível em vigor' : 'sem efeito além do humor dos grupos' });
    for (const p of LAW_PERMITS[law]?.(level) ?? []) lines.push(p);
    // leg-5: what the option locks in the diplomacy, and what it frees compared with today
    const locks = optionLocks(law, level);
    for (const l of locks) lines.push({ kind: 'forbid', text: lockText(l) });
    if (level !== cur) for (const l of optionLocks(law, cur)) if (!locks.some((x) => x.action === l.action && x.if === l.if)) lines.push({ kind: 'permit', text: lockText(l) });
    const req = level !== cur ? missingRequirement(ctx, id, law, level) : null;
    const det: LawLevelDetail = { law, level, name: lawLevelName(law, level), current: level === cur, lines, groups: [], steps: Math.abs(d), desc: lawOption(law, level)?.desc, ...(req ? { requires: req } : {}) };
    if (law === 'suffrage') {
      const lit = ctx.avgLiteracy(id);
      det.electorate = GROUP_TYPES.map((t) => ({ type: t, share: Math.round(electorateShare(level, t, lit) * 100) / 100 }));
      const f = forecast.find((x) => x.level === level);
      if (f) det.seats = f.seats;
    }
    // the groups' mood: the engine's approval target with this level in force (factions.ts approvalTarget)
    if (P && gov && level !== cur) {
      const levels = { ...levelsNow(), [law]: level } as Record<LawId, number>;
      for (const g of P.groups) {
        const dlt = Math.round(approvalTarget(ctx, id, g, gov, levels).value - approvalTarget(ctx, id, g, gov).value);
        if (dlt) det.groups.push({ id: g.id, name: g.name, delta: dlt });
      }
      det.groups.sort((a, c) => c.delta - a.delta || (a.id < c.id ? -1 : 1));
    }
    if (Math.abs(d) === 1 && st.parliament) det.vote = lawVote(ctx, id, law, d > 0 ? 1 : -1);
    if (amb?.path?.some((p) => p.kind === 'law' && p.law === law && p.level === level)) det.path = true;
    out.push(det);
  }
  return out;
}

export function lawTitle(law: LawId): string {
  return LAW_PT[law];
}
