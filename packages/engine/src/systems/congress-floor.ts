// The congress floor as the player reads it (spec 0.5.0 § 5, con-1 / con-2 / con-3): what each proposal gives and
// costs, the vote forecast with the engine's own count, and the proposals the player can table (engine templates).
import type { Congress, CongressProposal, EffectExpr, PeaceTerm, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { aiVotes, congressOutcome, recentAcquisitions, tallyProposal } from './congress';
import { desiredTerms, describeTerms, evaluatePeaceProposal, sideOf } from './war';
import { describeEffects } from '../rules/describe';
import { compileEffects } from '../rules/compile';
import { worldIndex } from '../director/validate';

type Extra = CongressProposal & { terms?: PeaceTerm[]; termsSide?: 'att' | 'def' };

// ------------------------------------------------------------------ con-2: forecast
export interface ProposalForecast {
  yes: number;
  no: number;
  passes: boolean;
  vetoBy: StateId[];
}

/** con-2: the votes the delegations would cast this month (the AI's own vote rule, run on a copy) counted with the
 * same tally as the final round: who wins today if nobody changes their vote. Pure. */
export function forecastCongress(ctx: Ctx, c: Congress): { byProposal: Record<string, ProposalForecast>; votes: Record<string, Record<StateId, 'yes' | 'no' | 'abstain'>>; winner?: string } {
  const sim = structuredClone(c);
  for (const m of sim.members) if (!ctx.isPlayer(m) && ctx.exists(m)) aiVotes(ctx, sim, m);
  const { best } = congressOutcome(ctx, sim);
  const byProposal: Record<string, ProposalForecast> = {};
  const votes: Record<string, Record<StateId, 'yes' | 'no' | 'abstain'>> = {};
  for (const p of sim.proposals) {
    const t = tallyProposal(ctx, sim, p);
    byProposal[p.id] = { yes: Math.round(t.yes), no: Math.round(t.no), passes: best?.id === p.id, vetoBy: t.vetoBy };
    votes[p.id] = { ...p.votes };
  }
  return { byProposal, votes, winner: best?.id };
}

// ------------------------------------------------------------------ "Se aprovada / Se rejeitada"
export interface Stakes {
  gains: string[];
  losses: string[];
  /** what changes for others */
  notes: string[];
}

function sign(desc: string): 'g' | 'l' {
  return /−|-\d/.test(desc) ? 'l' : 'g';
}

/** con-2: what adopting a proposal means for the player (and for the others), in the engine's own words */
export function proposalStakes(ctx: Ctx, c: Congress, p: CongressProposal): Stakes {
  const me = ctx.player;
  const b = ctx.bal.congress;
  const out: Stakes = { gains: [], losses: [], notes: [] };
  for (const e of p.effects) {
    if (e[0] === 'chronicle.note') continue;
    if (e[0] === 'province.transfer') {
      const pid = String(e[1]);
      const to = String(e[2]);
      const from = ctx.s.provinces[pid]?.owner;
      const name = ctx.provinceName(pid);
      if (to === me) out.gains.push(name);
      else if (from === me) out.losses.push(name);
      else out.notes.push(`${name} para ${ctx.stateName(to)}`);
    } else if (e[0] === 'as') {
      const scope = String(e[1]);
      const d = describeEffects((e as unknown[]).slice(2), ctx, scope, { $THIS: scope });
      if (scope === me) (sign(d) === 'l' ? out.losses : out.gains).push(d);
      else out.notes.push(`${ctx.stateName(scope)}: ${d}`);
    } else {
      const d = describeEffects([e], ctx, c.convokedBy, { $THIS: c.convokedBy });
      if (c.convokedBy === me) (sign(d) === 'l' ? out.losses : out.gains).push(d);
      else out.notes.push(d);
    }
  }
  const w = c.kind === 'war' && c.warId ? ctx.s.wars[c.warId] : undefined;
  if (w) {
    const x = p as Extra;
    const terms = x.terms;
    const side = x.termsSide ?? (w.warScore >= 0 ? 'att' : 'def');
    const mine = sideOf(w, me);
    (mine ? out.gains : out.notes).push('a guerra acaba');
    const white = !terms?.length || terms.every((t) => t.kind === 'white_peace');
    if (!white) {
      const text = describeTerms(ctx, terms!);
      if (mine === side) out.gains.push(text);
      else if (mine) out.losses.push(text);
      else out.notes.push(`para ${ctx.stateName(side === 'att' ? w.leaders[0] : w.leaders[1])}: ${text}`);
    } else if (mine) {
      const score = Math.round(mine === 'att' ? w.warScore : -w.warScore);
      if (score > 0) out.losses.push(`seu placar de +${score}`);
    }
  }
  const cp = ctx.bal.progression.congressProposal;
  if (p.by === me) out.gains.push(`prestígio +${cp} (autor)`);
  else if (c.convokedBy === me) out.gains.push(`prestígio +${Math.round(cp / 2)} (anfitrião)`);
  if (c.refound) out.gains.push(`coesão +${b.refoundGain}`);
  else if (p.just) out.gains.push(`coesão +${b.cohesionJust}`);
  else out.losses.push(`coesão −${b.cohesionUnjust} (premia quem atacou)`);
  if (c.parties?.length && (c.kind === 'war' || c.kind === 'settlement' || c.kind === 'infamy')) {
    if (c.parties.includes(me)) out.gains.push('garantia do concerto por 10 anos');
    else out.notes.push(`garantia do concerto por 10 anos para ${c.parties.map((x) => ctx.stateName(x)).join(', ')}`);
  }
  return out;
}

/** con-2: what happens when the single question is rejected, or when no alternative passes */
export function failureStakes(ctx: Ctx, c: Congress): { title: string; stakes: Stakes } {
  const b = ctx.bal.congress;
  const me = ctx.player;
  const motion = c.proposals.length === 1 && c.proposals[0].motion;
  if (motion && (c.kind === 'settlement' || c.kind === 'infamy') && c.subject)
    return { title: 'Se rejeitada', stakes: { gains: [`coesão +${b.cohesionDecided}`], losses: [], notes: [`o tratado de ${ctx.stateName(c.subject)} é mantido e garantido`] } };
  if (motion && c.refound) return { title: 'Se rejeitada', stakes: { gains: [], losses: c.convokedBy === me ? ['só o que a convocação custou (a coesão não cai)'] : [], notes: ['nada muda no concerto'] } };
  if (motion) return { title: 'Se rejeitada', stakes: { gains: [], losses: [`coesão −${b.cohesionRejected}`], notes: ['cada potência mantém liberdade de ação'] } };
  const w = c.kind === 'war' && c.warId ? ctx.s.wars[c.warId] : undefined;
  return { title: 'Se nenhuma passar', stakes: { gains: [], losses: [`coesão −${b.cohesionFail}`, ...(w && sideOf(w, me) ? ['a guerra segue'] : [])], notes: w && !sideOf(w, me) ? ['a guerra segue'] : [] } };
}

// ------------------------------------------------------------------ con-1: templates the player can table
export interface CongressTemplate {
  id: string;
  label: string;
  description: string;
  effects: EffectExpr[];
  just: boolean;
  terms?: PeaceTerm[];
  termsSide?: 'att' | 'def';
  blocked?: string;
}

/** con-1: the proposals the engine builds for this congress: white peace, the terms the other side would accept,
 * restoring the borders taken from each victim, a joint declaration under the concert's guarantee. */
export function congressTemplates(ctx: Ctx, c: Congress): CongressTemplate[] {
  const me = ctx.player;
  const out: CongressTemplate[] = [];
  const w = c.kind === 'war' && c.warId ? ctx.s.wars[c.warId] : undefined;
  if (w) {
    out.push({ id: 'white_peace', label: 'Paz branca', description: `Paz branca na ${w.name.toLowerCase()}`, effects: [['chronicle.note', `O Congresso de ${c.city} impõe a paz branca.`]], just: true, terms: [{ kind: 'white_peace' }] });
    const mine = sideOf(w, me);
    if (mine) {
      const myScore = mine === 'att' ? w.warScore : -w.warScore;
      const enemy = mine === 'att' ? 'def' : 'att';
      const enemyName = ctx.stateName(mine === 'att' ? w.leaders[1] : w.leaders[0]);
      // winning: what I would ask, trimmed until the enemy accepts it; losing: what the enemy itself asks
      let terms: PeaceTerm[];
      let side: 'att' | 'def';
      if (myScore > 0) {
        terms = desiredTerms(ctx, w, mine, Math.max(0, myScore));
        while (terms.length > 1 && !evaluatePeaceProposal(ctx, w, me, terms).accept) terms = terms.slice(0, -1);
        if (!evaluatePeaceProposal(ctx, w, me, terms).accept) terms = [];
        side = mine;
      } else {
        terms = desiredTerms(ctx, w, enemy, Math.max(10, -myScore));
        side = enemy;
      }
      terms = terms.filter((t) => t.kind !== 'white_peace');
      out.push(
        terms.length
          ? { id: 'terms', label: `Os termos que ${enemyName} aceitaria`, description: `Paz com ${describeTerms(ctx, terms)}`, effects: [['chronicle.note', `O Congresso de ${c.city} sanciona a paz.`]], just: side === 'def', terms, termsSide: side }
          : { id: 'terms', label: `Os termos que ${enemyName} aceitaria`, description: '', effects: [], just: false, blocked: `${enemyName} não aceitaria termos além da paz branca hoje.` },
      );
    } else out.push({ id: 'terms', label: 'Os termos que o outro lado aceitaria', description: '', effects: [], just: false, blocked: 'Só quem está na guerra propõe termos.' });
  }
  // restore a province: land taken recently from another party (the subject's, or a belligerent's in this war)
  const holders = c.subject ? [c.subject] : w ? [...w.attackers, ...w.defenders] : [];
  const restorable = holders.flatMap((h) => recentAcquisitions(ctx, h).map((a) => ({ ...a, holder: h }))).filter((a) => !w || sideOf(w, a.holder) !== sideOf(w, a.from));
  // spec 0.5.0 bug-4: restore the borders, not a single province — every province the holder took from each victim
  const pairs = new Map<string, { holder: StateId; from: StateId; pids: string[] }>();
  for (const a of restorable) {
    const k = `${a.holder}>${a.from}`;
    if (!pairs.has(k)) pairs.set(k, { holder: a.holder, from: a.from, pids: [] });
    pairs.get(k)!.pids.push(a.pid);
  }
  const restore = (id: string, label: string, groups: { holder: StateId; from: StateId; pids: string[] }[]): CongressTemplate => {
    const relief = new Map<StateId, number>();
    for (const g of groups) relief.set(g.holder, (relief.get(g.holder) ?? 0) + g.pids.length);
    return {
      id,
      label,
      description: groups.map((g) => `${ctx.stateName(g.holder)} restitui ${g.pids.map((p) => ctx.provinceName(p)).join(', ')} a ${ctx.stateName(g.from)}`).join('; '),
      effects: [
        ...groups.flatMap((g) => g.pids.map((p) => ['province.transfer', p, g.from] as EffectExpr)),
        ...[...relief].map(([h, n]) => ['as', h, ['state.infamy', -Math.min(30, 10 * n)]] as EffectExpr),
      ],
      just: true,
    };
  };
  const groups = [...pairs.values()];
  for (const g of groups) out.push(restore(`restore:${g.holder}:${g.from}`, `Restaurar as fronteiras de ${ctx.stateName(g.from)} (${g.pids.length} ${g.pids.length === 1 ? 'província' : 'províncias'})`, [g]));
  if (groups.length > 1) out.push(restore('restore:all', `Restaurar as fronteiras anteriores (${restorable.length} províncias)`, groups));
  if (!restorable.length) out.push({ id: 'restore', label: 'Restaurar as fronteiras', description: '', effects: [], just: true, blocked: 'Nenhuma terra tomada recentemente está em questão neste congresso.' });
  out.push(
    w
      ? { id: 'declaration', label: 'Declaração com garantia', description: '', effects: [], just: true, blocked: 'Num congresso de paz, a garantia vem com a própria paz.' }
      : {
          id: 'declaration',
          label: 'Declaração com garantia',
          description: `Declaração das potências sobre "${c.topic}", sob garantia do concerto por dez anos`,
          effects: [['chronicle.note', `As potências reunidas em ${c.city} subscrevem a declaração de ${ctx.stateName(me)} sobre "${c.topic}".`]],
          just: true,
        },
  );
  // what blocks every template
  const general = c.status !== 'open' ? 'O congresso já se encerrou.' : !c.members.includes(me) ? 'Sem assento no congresso.' : c.proposals.some((p) => p.by === me && /_q\d+$/.test(p.id)) ? 'Você já tem uma proposta na mesa.' : undefined;
  // spec 0.5.0 bug-6: a congress on one question (a revision, a condemnation, re-founding the concert) stays one
  // question — a second proposal would turn it into alternatives and split the votes of the first
  const motion = c.proposals.some((p) => p.motion);
  const single = motion ? (c.kind === 'settlement' || c.kind === 'infamy' ? 'Este congresso decide uma pergunta só: a revisão na mesa já devolve o que foi tomado. Vote nela.' : 'Este congresso decide uma pergunta só: vote nela.') : undefined;
  for (const t of out) {
    if (t.blocked) continue;
    if (general) t.blocked = general;
    else if (single) t.blocked = single;
    else if (c.proposals.some((p) => p.description === t.description)) t.blocked = 'Já está na mesa.';
  }
  return out;
}

/** spec 0.5.0 bug-6: the player takes back a proposal it tabled (the defaults of the congress stay) */
export function withdrawProposal(ctx: Ctx, congressId: string, proposalId: string): { ok: boolean; text: string } {
  const me = ctx.player;
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  if (!c || c.status !== 'open') return { ok: false, text: 'O congresso já se encerrou.' };
  const p = c.proposals.find((x) => x.id === proposalId);
  if (!p || p.by !== me || !/_q\d+$/.test(p.id)) return { ok: false, text: 'Só uma proposta que você apresentou pode ser retirada.' };
  c.proposals = c.proposals.filter((x) => x.id !== proposalId);
  if (c.pledged) for (const k of Object.keys(c.pledged)) if (k.endsWith(`/${proposalId}`)) delete c.pledged[k];
  ctx.chronicle('congress', [me], `${ctx.stateName(me)} retira a sua proposta do Congresso de ${c.city}: ${p.description}.`, { congress: c.id }, 1);
  return { ok: true, text: c.proposals.length === 1 && c.proposals[0].motion ? 'Proposta retirada: o congresso volta a decidir uma pergunta só.' : 'Proposta retirada.' };
}

/** con-1: the player tables an engine template; its effects are compiled (validated) before it reaches the table */
export function proposeTemplate(ctx: Ctx, congressId: string, templateId: string): { ok: boolean; text: string } {
  const me = ctx.player;
  const c = ctx.s.diplomacy.congresses.find((x) => x.id === congressId);
  if (!c) return { ok: false, text: 'Congresso inexistente.' };
  const t = congressTemplates(ctx, c).find((x) => x.id === templateId);
  if (!t) return { ok: false, text: 'Modelo de proposta inexistente.' };
  if (t.blocked) return { ok: false, text: t.blocked };
  try {
    compileEffects(t.effects as unknown[], worldIndex(ctx), {});
  } catch (e) {
    return { ok: false, text: `Proposta inválida: ${(e as Error).message}` };
  }
  // backing one's own proposal withdraws support from the others (the proposals are alternatives)
  for (const o of c.proposals) if (o.votes[me] === 'yes') o.votes[me] = 'abstain';
  const p: Extra = { id: `${c.id}_q${c.proposals.length + 1}`, by: me, description: t.description, effects: t.effects, votes: { [me]: 'yes' }, just: t.just || undefined };
  if (t.terms) p.terms = t.terms;
  if (t.termsSide) p.termsSide = t.termsSide;
  c.proposals.push(p);
  ctx.chronicle('congress', [me], `${ctx.stateName(me)} apresenta ao Congresso de ${c.city}: ${t.description}.`, { congress: c.id, proposal: p.id }, 1);
  return { ok: true, text: `Proposta apresentada: ${t.description}.` };
}
