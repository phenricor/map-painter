// Spec 0.12.0 ses-3/ses-4: what the screen shows of the government's orders and programs (read-only).
import type { GameState, OrderDraft, StateId } from '@mp/shared';
import { Ctx } from './ctx';
import { checkOrder, efficacyIn, programHook } from './systems/orders';
import { AUTONOMY_PT, autonomyOf } from './systems/spheres';
import { MINISTRY_PT } from './systems/cabinet';

/** ses-3: the engine's preview of an order the Session proposed (nothing changes in the game) */
export function orderPreview(s: GameState, draft: OrderDraft) {
  return checkOrder(new Ctx(s), s.meta.playerState, structuredClone(draft));
}

/** ses-4: the programs in course, and how many actions the month still allows */
export function programsView(s: GameState) {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const st = s.states[id];
  const ob = ctx.bal.orders;
  const used = st?.ordersMonth?.turn === ctx.turn ? st.ordersMonth.n : 0;
  const programs = (st?.programs ?? []).map((pr) => {
    const pv = checkOrder(ctx, id, { kind: 'program', title: pr.title, effects: pr.effects, months: pr.months }, { month: true });
    return {
      id: pr.id,
      title: pr.title,
      ministry: pr.ministry ? MINISTRY_PT[pr.ministry] : undefined,
      months: pr.months,
      done: pr.done,
      left: pr.months - pr.done,
      paused: pr.paused,
      spent: pr.spent,
      cost: pv.ok ? pv.cost : undefined,
      efficacy: pv.ok ? pv.efficacy : undefined,
      lines: pv.ok ? pv.lines : [],
      reactionLines: pv.ok ? pv.reactionLines : [],
      problem: pv.ok ? undefined : pv.text,
      hook: programHook(ctx, pr),
      history: pr.history ?? [],
      why: pr.why,
    };
  });
  return { programs, max: ob.maxPrograms, actionsLeft: Math.max(0, ob.actionsPerMonth - used), actionsPerMonth: ob.actionsPerMonth };
}

/** ses-2/ord-1: what the Session needs to write orders — the reach of the government, with the ids it may touch */
export function reachMenu(s: GameState): string {
  const ctx = new Ctx(s);
  const me = s.meta.playerState;
  const st = s.states[me];
  if (!st) return '';
  const ob = ctx.bal.orders;
  const pv = programsView(s);
  const out: string[] = ['ALCANCE DO GOVERNO (ordens: "orders")'];
  out.push(`Ações este mês: ${pv.actionsLeft} de ${pv.actionsPerMonth}. Programas: ${pv.programs.length} de ${pv.max}${pv.programs.length ? ` (${pv.programs.map((p) => `"${p.title}", ${p.left} meses`).join('; ')})` : ''}.`);
  out.push(`Preço: cada unidade de peso custa ${Math.round(ob.costPerWeight * Math.max(5, st.income) * 10) / 10} (um programa paga por mês). Tesouro ${Math.round(st.treasury)}.`);
  const provs = (id: StateId, n: number) =>
    ctx
      .provincesOf(id)
      .slice()
      .sort((a, b) => s.provinces[b].population - s.provinces[a].population || (a < b ? -1 : 1))
      .slice(0, n)
      .map((pid) => {
        const p = s.provinces[pid];
        return `${pid} ${p.name} (${p.culture}/${p.religion}, ${Math.round(p.population)} mil, agitação ${Math.round(p.unrest)})`;
      })
      .join('; ');
  const politics = (id: StateId) => {
    const P = s.states[id].politics;
    const groups = (P?.groups ?? []).filter((g) => !g.banned).map((g) => `${g.id} ${Math.round(g.clout)}%`);
    const movs = Object.values(s.movements).filter((m) => !m.dead && m.state === id).sort((a, b) => b.strength - a.strength).slice(0, 4).map((m) => `${m.id} (${m.kind}${m.culture ? `, ${m.culture}` : ''}, força ${Math.round(m.strength)})`);
    return `${groups.length ? `grupos ${groups.join(', ')}` : 'sem grupos'}${movs.length ? `; movimentos ${movs.join(', ')}` : ''}`;
  };
  out.push(`Seu Estado ${me} (eficácia ${Math.round(efficacyIn(ctx, me, me) * 100)}%; cultura ${st.primaryCulture}, religião ${st.stateReligion}): províncias, grupos, partidos, movimentos, estabilidade, legitimidade, tolerância; leis por pauta; o próprio regime não. Províncias: ${provs(me, 6)}. ${politics(me)}.`);
  const deps = ctx.liveStates().filter((t) => s.states[t].overlord === me);
  if (!deps.length) out.push('Sem dependentes.');
  for (const t of deps) {
    const rung = autonomyOf(ctx, t);
    const T = s.states[t];
    const what: Record<string, string> = {
      vassal: 'províncias, política, governo (regime, ideologia, governante), guarnição, estabilidade e legitimidade',
      protectorate: 'províncias, política, governo (regime, ideologia, governante), guarnição, estabilidade e legitimidade',
      protected: 'províncias (lealdade custa o dobro), guarnição; política e leis só por pauta',
      company: 'províncias (lealdade custa o dobro), guarnição; política e leis só por pauta',
      dominion: 'só pautas e gestos (state.satisfaction)',
    };
    out.push(`- ${t} ${T.name} (${AUTONOMY_PT[rung]}, eficácia ${Math.round(efficacyIn(ctx, me, t) * 100)}%, satisfação ${Math.round(T.satisfaction ?? 60)}, perde ${ob.subjectSatisfactionPerWeight[rung]} por unidade de peso${T.garrison ? `; guarnição ${T.garrison.size} mil` : ''}): ${what[rung]}. Províncias: ${provs(t, 5)}. ${rung === 'dominion' ? '' : politics(t)}.`);
  }
  return out.join('\n');
}
