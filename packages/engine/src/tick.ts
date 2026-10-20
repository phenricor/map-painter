// The turn loop (docs/03 § 1.2). step(state, actions) → new state + outputs. Pure and deterministic.
import { ensureLedger, phase, recordAction, reviewMonthly } from './systems/review';
import { defuse, grudgeMonthly } from './systems/grudge';
import { cooptLeader, factionsYearly, setFavor } from './systems/subgroups';
import { typeIdeal } from './systems/lawbook';
import { internalMonthly } from './systems/internal';
import { againstProgram, preferParty } from './systems/government';
import { partiesMonthly } from './systems/parties';
import { ORDER_PT, automationMonthly, removeOrder, setOrder } from './systems/automation';
import { declareRival, removeRival, rivalsMonthly } from './systems/rivals';
import { opinionMonthly, setCensorship, setPressCampaign } from './systems/opinion';
import { annexDemandBlock, playerCrisisAct } from './systems/crises';
import { treatiesMonthly } from './systems/treaties';
import { gdpMonthly } from './systems/gdp';
import { marketsMonthly } from './systems/markets';
import { fundYearly } from './systems/fund';
import { commitmentsMonthly, wouldFire } from './systems/commitments';
import { enforceBlocked, joinEnforcers } from './systems/rulings';
import { blocsMonthly, syncBlocs, fillAgendas, findBloc, intakeBlocAgendas, playerBlocAction, renameAnyBloc } from './systems/blocs';
import { offerDominion } from './systems/dominion';
import { convokeConcert, lobbyVote, requestCongress } from './systems/congress';
import { borrow, renegotiate, repayDebt } from './systems/debt';
import { capitalsMonthly, startCapitalMove } from './systems/capital';
import type { CommitmentAct, GameState, PlayerAction, Ambition, PeaceTerm, StateId } from '@mp/shared';
import { regionOf } from './systems/regions';
import { addMonths, REFORM_IDS, sortedIds, type ReformId } from '@mp/shared';
import { Ctx, type StepOutput } from './ctx';
import { aiMonthly } from './ai/ai';
import { diplomacyMonthly, playerDiplomacy, renameBloc, replyToMessage } from './systems/diplomacy';
import { warsMonthly, declareWar, concludePeace, evaluatePeaceProposal, evaluateSeparatePeace, leaderConsent, mobilize, playerJoinWar, separatePeace, setSideLeader, sideLeader, sideOf } from './systems/war';
import { askCommand, landAllocations, livingGenerals, resetTheaterMemo, seaCap, theaterCapacity, theatersByState } from './systems/theaters';
import { fleetOrders, isStraitId, seaDistance, seaName } from './systems/seas';
import { adoptPlan, approvePlan, planTick, takeOrders } from './systems/warplan';
import { concludePeaceWith, enemyHeads, evaluateEnemyPeace } from './systems/peace';
import { callAlly } from './systems/allies';
import { applyOffer, civilTalks, clampTalksShift, declarationInfamy, evaluateOffer, interveneCheck, playerIntervene, refusePeaceLetter } from './systems/war';
import { appointMinister, cabinetMonthly, convictionOf, MINISTRY_PT, setPortfolio } from './systems/cabinet';
import { validatePath } from './systems/road';
import { addDirective, councilMonthly, decideItem, intakeMinutes, removeDirective } from './systems/council';
import { cancelInvestment, computeEconomy, ensureFiscal, holdManeuvers, investmentAllowed, investmentCost, startInvestment } from './systems/economy';
import { acceptOffer, declineOffer, opportunitiesMonthly } from './systems/opportunities';
import { backParty, chooseCabinet, dissolveParliament, parliamentMonthly } from './systems/parliament';
import { applyDeal, decree, factionsMonthly, lawLevel, partyLabel, repressGroup, setAgenda, setBanned, unrepressGroup, warBlocked } from './systems/factions';
import { endProgram, issueOrder, pauseProgram, programsMonthly } from './systems/orders';
import { setImmigrationFocus, setImmigrationPrefer, setImmigrationPurpose } from './systems/population';
import { billsMonthly, campaignBill, checkDraft, decideBill, extendBill, openBill, proposeLaw, supportMovement, toggleClause } from './systems/bills';
import { abdicate, acceptCulture, appointHeadOfGovernment, changeIdeology, decideRegime, designateHeir } from './systems/statecraft';
import { politicsMonthly, proposeReform, repressMovement, repressCooldown, REFORM_COOLDOWN, reformCooldown } from './systems/politics';
import { charactersMonthly } from './systems/characters';
import { courtMonthly, doAgenda, setMatch } from './systems/court';
import { pressMonthly, setEditionText } from './systems/press';
import { answerPetition, livesMonthly, setLivesText } from './systems/lives';
import { scenesMonthly, setSceneText } from './systems/scenes';
import { techYearly, takeDecision } from './systems/tech';
import { chooseResearch, researchMonthly } from './systems/research';
import { exteriorYearly, claimColony, claimBlocked, exteriorMonthly, garrisonCost, sellColony, setGarrison } from './systems/exterior';
import { answerRevolt, askRevision, demandUnequal, colonialMonthly, colonialYearly, EXTRACTION_PT, REGIME_PT, setColonyExtraction, setColonyRegime, unequalAgainst, unequalMonthly, unequalYearly } from './systems/colonial';
import { devastationMonthly, limitsYearly, peaksYearly, revanchismYearly, setDevastation, setSecretRearm } from './systems/punitive';
import { abandonColony, colonizeMonthly, startColony } from './systems/colonize';
import { scriptedEventsMonthly, chooseEvent, expirePending } from './systems/events';
import { abandonActive, ambitionsMonthly, resolveImpossible } from './systems/ambitions';
import { directorMonthly, intakeProposal, applyRetcon } from './director/director';
import { worldSummary } from './director/briefing';
import { recalcTiers, prestigeYearly } from './systems/rank';
import { rankingsYearly } from './systems/rankings';
import { setCornLaws } from './systems/markets';
import { setFundIncentive } from './systems/fund';
import { applyIntervention } from './systems/intervention';
import { nationsYearly, canFormNation, formNation } from './systems/nations';
import { congressMonthly, playerPropose, playerVote, playerWithdraw } from './systems/congress';
import { proposeTemplate, withdrawProposal } from './systems/congress-floor';
import { applyAudience, promisesMonthly, remember } from './systems/audience';
import { applyEditorOp } from './systems/editor';
import { chronicleYearly } from './systems/chronicle';
import { addMemoryNotes, forgetMemory } from './systems/memory';
import { spheresMonthly, setAutonomy, AUTONOMY_PT } from './systems/spheres';
import { playsMonthly, startPlay, backDown, playerConcede } from './systems/plays';
import { actAlone, warBond } from './systems/loyalty';
import { declareInterest, hasInterestIn, interestsYearly, containmentYearly, refreshInterests, regionName, withdrawInterest } from './systems/regions';

export interface ActionResult {
  action: PlayerAction['type'];
  ok: boolean;
  text: string;
  /** spec 0.7.0 cmp-3: the action would break commitments; send it again with confirmBreak to go ahead */
  breaks?: { commitment: string; with: string; source: string; consequence: string }[];
}
export interface StepResult {
  state: GameState;
  out: StepOutput & { results: ActionResult[] };
}

/** Pure step: clones the state, then mutates the clone. */
export function step(state: GameState, actions: PlayerAction[] = []): StepResult {
  const s = structuredClone(state);
  return stepInPlace(s, actions);
}

/** Mutating step (autorun / worker hot path). */
export function stepInPlace(s: GameState, actions: PlayerAction[] = []): StepResult {
  const ctx = new Ctx(s);
  const results: ActionResult[] = [];
  // spec 0.20.0 bal-2: every system of the turn runs as a cause of what it changes
  const P = (name: string, fn: () => void) => phase(ctx, name, fn);
  ensureLedger(ctx);
  // 1. input
  for (const a of actions) {
    s.log.push({ turn: s.meta.turn, kind: 'player', action: a });
    results.push(applyAction(ctx, a));
  }
  // spec 0.10.0 con-1: the interest levels of the year and of this map
  P('interests', () => refreshInterests(ctx));
  // 2–13 systems
  if (s.meta.date.month === 1) {
    P('interests', () => interestsYearly(ctx));
    P('containment', () => containmentYearly(ctx));
  }
  P('ai', () => aiMonthly(ctx));
  P('diplomacy', () => diplomacyMonthly(ctx));
  P('rivals', () => rivalsMonthly(ctx));
  P('opinion', () => opinionMonthly(ctx));
  P('treaties', () => treatiesMonthly(ctx));
  P('commitments', () => commitmentsMonthly(ctx));
  P('spheres', () => spheresMonthly(ctx));
  P('blocs', () => blocsMonthly(ctx));
  P('plays', () => playsMonthly(ctx));
  P('capitals', () => capitalsMonthly(ctx));
  P('colonize', () => colonizeMonthly(ctx));
  P('exterior', () => exteriorMonthly(ctx));
  // spec 0.10.0 col-1..col-5: unequal treaties and colonial rule
  P('unequal', () => unequalMonthly(ctx));
  P('colonial', () => colonialMonthly(ctx));
  P('congress', () => congressMonthly(ctx));
  P('wars', () => warsMonthly(ctx));
  P('plan', () => planTick(ctx));
  // gue-1: the devastation ordered in each war
  P('devastation', () => devastationMonthly(ctx));
  ctx.invalidate();
  P('economy', () => economyCycles(ctx));
  // spec 0.10.0 pib-4: each state's rate on its GDP, the first time; pib-7: the world market of the month
  P('economy', () => ensureFiscal(ctx));
  P('markets', () => marketsMonthly(ctx));
  P('economy', () => computeEconomy(ctx));
  P('gdp', () => gdpMonthly(ctx));
  P('fund', () => fundYearly(ctx));
  P('automation', () => automationMonthly(ctx));
  // spec 0.8.0 § 4: the cabinets, then the player's council (after the economy, so its numbers are this month's)
  P('cabinet', () => cabinetMonthly(ctx));
  P('council', () => councilMonthly(ctx, (x) => applyAction(ctx, x)));
  P('opportunities', () => opportunitiesMonthly(ctx));
  P('factions', () => factionsMonthly(ctx));
  // spec 0.17.0 sub-3: the subgroups' shares, births, deaths and hegemony move once a year
  if (ctx.date.month === 1)
    P('factions', () =>
      factionsYearly(ctx, (t, law) => typeIdeal(t, law)[0], (id, m) => {
        const c = ctx.s.characters[ctx.s.states[id].cabinet?.ministers[m] ?? ''];
        return c && !c.died ? convictionOf(c, m) : undefined;
      }),
    );
  // spec 0.17.0 Parte A: the parties' wings, cohesion, splits, leaders and yearly review
  P('parties', () => partiesMonthly(ctx));
  // spec 0.17.0 Parte C: grudge, the ladders, threats and actions
  P('grudge', () => grudgeMonthly(ctx));
  P('internal', () => internalMonthly(ctx));
  // spec 0.11.0 pau-3/pau-5: the bills in debate walk, and those that end are voted
  P('bills', () => {
    for (const id of ctx.liveStates()) billsMonthly(ctx, id);
  });
  // spec 0.12.0 prg-2: the government's programs walk a month
  P('programs', () => {
    for (const id of ctx.liveStates()) programsMonthly(ctx, id);
  });
  P('politics', () => politicsMonthly(ctx));
  P('parliament', () => parliamentMonthly(ctx));
  P('characters', () => charactersMonthly(ctx));
  // spec 0.16.0 est-1..esc-1: the court (esteem, family, ties, scandals)
  P('court', () => courtMonthly(ctx));
  P('promises', () => promisesMonthly(ctx));
  P('research', () => researchMonthly(ctx));
  if (s.meta.date.month === 1) {
    P('tech', () => techYearly(ctx));
    P('exterior', () => exteriorYearly(ctx));
    P('nations', () => nationsYearly(ctx));
    // spec 0.10.0 gue-3..gue-5 and col-2..col-6
    P('peaks', () => peaksYearly(ctx));
    P('limits', () => limitsYearly(ctx));
    P('revanchism', () => revanchismYearly(ctx));
    P('unequal', () => unequalYearly(ctx));
    P('colonial', () => colonialYearly(ctx));
  }
  P('events', () => scriptedEventsMonthly(ctx));
  P('ambitions', () => ambitionsMonthly(ctx));
  P('director', () => directorMonthly(ctx));
  P('events', () => expirePending(ctx));
  if (s.meta.date.month === 12) P('chronicle', () => chronicleYearly(ctx));
  if (s.meta.date.month === 1) P('prestige', () => prestigeYearly(ctx));
  // spec 0.10.0 rnk-1: the rankings at the end of January, just before the tiers they decide
  if (s.meta.date.month === 1 || s.worldFlags.ranks === undefined) P('rankings', () => rankingsYearly(ctx));
  // spec 0.16.0 jor-3..jor-5: the yearly editions (after the year's numbers are in)
  P('press', () => pressMonthly(ctx));
  // spec 0.16.0 vid-1..let-1: the common lives, the petitions and the letters
  P('lives', () => livesMonthly(ctx));
  // spec 0.16.0 cen-1: the month's great moment, illustrated
  P('scenes', () => scenesMonthly(ctx));
  if (s.meta.date.month === 1) P('tiers', () => recalcTiers(ctx));
  // spec 0.20.0 bal-5: January (and July, half-yearly) closes the period's review
  reviewMonthly(ctx);
  ctx.rev = undefined;
  // advance time
  s.meta.turn += 1;
  s.meta.date = addMonths(s.meta.date, 1);
  // freeze the Director's world summary for the new year before anyone reads it (prompt cache, pure UI reads)
  if (s.director.worldSummary.year !== s.meta.date.year) worldSummary(new Ctx(s));
  return { state: s, out: { ...ctx.out, results } };
}

function economyCycles(ctx: Ctx): void {
  const s = ctx.s;
  if (s.meta.date.month === 1 && s.worldFlags[`crisis_${s.meta.date.year}`] !== undefined) {
    const vol = s.settings.volatility / 100;
    s.worldFlags.crisis_active = s.meta.turn + Math.round(ctx.bal.economy.crisisMonths * (0.7 + 0.6 * vol));
    ctx.chronicle('economy.crisis', [], `Pânico financeiro: bancos quebram de Londres a Viena e a crise de ${s.meta.date.year} se espalha pelas cidades industriais.`, {}, 3);
  }
  if (typeof s.worldFlags.crisis_active === 'number' && s.meta.turn >= s.worldFlags.crisis_active) {
    delete s.worldFlags.crisis_active;
    ctx.chronicle('economy.crisis', [], 'A crise econômica arrefece; o crédito volta a circular.', {}, 1);
  }
}

function ok(action: PlayerAction['type'], text: string): ActionResult {
  return { action, ok: true, text };
}
function fail(action: PlayerAction['type'], text: string): ActionResult {
  return { action, ok: false, text };
}

/** a player action; the bloc records follow at once, so a union or pact just made shows this month (spec 0.6.0) */
export function applyAction(ctx: Ctx, a: PlayerAction): ActionResult {
  // spec 0.7.0 cmp-3: an action that would break a commitment is shown its price first and needs a confirmation
  if (!(a as { confirmBreak?: boolean }).confirmBreak && !ctx.s.meta.observer) {
    const breaks = breaksOf(ctx, a);
    if (breaks.length) return { action: a.type, ok: false, text: `Isso rompe ${breaks.length === 1 ? 'um compromisso' : `${breaks.length} compromissos`}: ${breaks.map((b) => `${b.commitment} (com ${b.with}) — ${b.consequence}`).join('; ')}.`, breaks };
  }
  // spec 0.20.0 bal-1: the action is a decision (the player's, or the minister's who applies it)
  const r = recordAction(ctx, a, () => applyActionInner(ctx, a));
  if (r.ok) syncBlocs(ctx);
  return r;
}

/** spec 0.7.0 cmp-3: the acts a player action would do, and the commitments they would break */
export function actsOf(ctx: Ctx, a: PlayerAction): [CommitmentAct, string][] {
  const me = ctx.player;
  switch (a.type) {
    case 'war.declare':
      return [['war', a.target]];
    case 'play.start':
      return [['demand', a.target]];
    case 'dependency.autonomy': {
      const order = ['vassal', 'protectorate', 'protected', 'company', 'dominion'];
      const cur = ctx.s.states[a.subject]?.autonomy ?? 'protectorate';
      return order.indexOf(a.level) < order.indexOf(cur) ? [['autonomy_down', a.subject]] : [];
    }
    case 'diplo': {
      const t = a.target;
      switch (a.action) {
        case 'alliance':
          return [['ally', t]];
        case 'insult':
          return [['insult', t]];
        case 'support_movement':
          return [['support_movement', t]];
        case 'break_treaty':
          return [['break_treaty', t]];
        case 'demand_province':
          return [
            ['demand', t],
            ['take_province', t],
          ];
        case 'demand_tribute':
          return [['demand', t]];
        case 'sphere':
          return [['sphere', t]];
        case 'integrate':
          return a.params?.level === 'annex' ? [['annex', t]] : [];
        default:
          return [];
      }
    }
    case 'peace.propose':
    case 'peace.offer':
    case 'peace.general': {
      const out: [CommitmentAct, string][] = [];
      for (const t of a.type === 'peace.general' ? a.deals.flatMap((d) => d.terms) : a.terms) {
        if (t.kind === 'province') {
          const owner = ctx.s.provinces[t.province]?.owner;
          if (owner && owner !== me && !out.some((x) => x[0] === 'take_province' && x[1] === owner)) out.push(['take_province', owner]);
        } else if (t.kind === 'annex') out.push(['annex', t.state]);
      }
      return out;
    }
    case 'bloc.leave': {
      const b = (ctx.s.diplomacy.blocs ?? []).find((x) => x.id === a.bloc);
      return b ? [['leave_bloc', b.leader]] : [];
    }
    case 'colony.establish':
      return [['colonize', regionOf(ctx, a.province)]];
    default:
      return [];
  }
}

export function breaksOf(ctx: Ctx, a: PlayerAction): { commitment: string; with: string; source: string; consequence: string }[] {
  const out: { commitment: string; with: string; source: string; consequence: string }[] = [];
  for (const [act, target] of actsOf(ctx, a))
    for (const f of wouldFire(ctx, ctx.player, act, target))
      if (f.breaks && !out.some((x) => x.commitment === f.commitment.text)) out.push({ commitment: f.commitment.text, with: ctx.stateName(f.commitment.party), source: f.commitment.source.title, consequence: f.clause.text });
  return out;
}

function applyActionInner(ctx: Ctx, a: PlayerAction): ActionResult {
  const s = ctx.s;
  const me = ctx.player;
  const st = s.states[me];
  switch (a.type) {
    case 'noop':
      return ok(a.type, '');
    case 'event.choose': {
      // spec 0.5.0 war-3: the deadline of the player's demand — "Ir à guerra" checks the vetoes again; an answer given
      // is told apart from one decided by omission
      const pe = s.pendingEvents.find((x) => x.uid === a.uid);
      if (pe?.event.id === 'system.play_deadline') {
        const play = s.diplomacy.plays?.find((p) => p.id === pe.event.anchors[0] && p.status === 'open');
        if (a.choiceId === 'war') {
          const blocked = warBlocked(ctx, me);
          if (blocked) return fail(a.type, blocked);
        }
        if (play) play.answered = true;
      }
      const err = chooseEvent(ctx, a.uid, a.choiceId);
      return err ? fail(a.type, err) : ok(a.type, 'Decisão tomada.');
    }
    // spec 0.7.0 aut-1: standing orders
    case 'order.set': {
      const err = setOrder(ctx, a.kind, a.target, a.goal, a.amount);
      return err ? fail(a.type, err) : ok(a.type, `Ordem permanente: ${ORDER_PT[a.kind].toLowerCase()} — ${ctx.stateName(a.target)}, até ${a.goal}.`);
    }
    case 'rival.declare': {
      const err = declareRival(ctx, ctx.player, a.target);
      return err ? fail(a.type, err) : ok(a.type, `${ctx.stateName(a.target)} é agora sua rival declarada.`);
    }
    case 'rival.remove': {
      const err = removeRival(ctx, ctx.player, a.target);
      return err ? fail(a.type, err) : ok(a.type, `${ctx.stateName(a.target)} deixa de ser sua rival.`);
    }
    case 'crisis.act': {
      const r = playerCrisisAct(ctx, a.playId, a.choice);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'press.campaign': {
      const err = setPressCampaign(ctx, ctx.player, a.dir);
      return err ? fail(a.type, err) : ok(a.type, a.dir === 0 ? 'Campanha de imprensa encerrada.' : a.dir > 0 ? 'Campanha de imprensa pela firmeza: 6 meses.' : 'Campanha de imprensa pela paz: 6 meses.');
    }
    case 'press.censor': {
      const err = setCensorship(ctx, ctx.player, a.on);
      return err ? fail(a.type, err) : ok(a.type, a.on ? 'Censura imposta: a opinião pesa a metade.' : 'Censura suspensa.');
    }
    case 'order.remove': {
      const err = removeOrder(ctx, a.id);
      return err ? fail(a.type, err) : ok(a.type, 'Ordem cancelada.');
    }
    case 'budget.set': {
      const before = { budget: { ...st.budgetPriorities }, tax: st.taxLevel };
      st.budgetPriorities = { ...a.priorities };
      // spec 0.17.0 gov-1: against the leading party's program, it loses trust
      againstProgram(ctx, me, before);
      return ok(a.type, 'Prioridades de orçamento atualizadas.');
    }
    case 'poorRelief.set':
      st.poorRelief = a.on || undefined;
      return ok(a.type, a.on ? 'Socorro aos pobres criado.' : 'Socorro aos pobres encerrado.');
    case 'tax.set': {
      const before = { budget: { ...st.budgetPriorities }, tax: st.taxLevel };
      st.taxLevel = a.level;
      againstProgram(ctx, me, before);
      return ok(a.type, 'Impostos ajustados.');
    }
    case 'tariff.set': {
      // spec 0.10.0 col-1: an unequal treaty caps the tariff at the lowest level
      if (a.level !== 'low' && unequalAgainst(ctx, me).some((t) => t.unequal?.tariffCap)) return fail(a.type, 'Um tratado desigual fixa a tarifa no nível mais baixo.');
      // the tariff is a law (docs/03 § 3.7.1): one step at a time, through the chamber or the court
      const to = { low: 0, medium: 1, high: 2 }[a.level];
      const cur = lawLevel(ctx, me, 'tariff');
      if (to === cur) return ok(a.type, 'A tarifa já é essa.');
      if (!st.politics) {
        st.tariffLevel = a.level;
        return ok(a.type, 'Tarifas ajustadas.');
      }
      const r = proposeLaw(ctx, me, 'tariff', to > cur ? 1 : -1);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'cornLaws.set': {
      const why = setCornLaws(ctx, me, a.on);
      if (why) return fail(a.type, why);
      return ok(a.type, st.politics ? `Pauta aberta: ${a.on ? 'Leis do Trigo' : 'revogação das Leis do Trigo'}.` : a.on ? 'Leis do Trigo em vigor.' : 'Leis do Trigo revogadas.');
    }
    case 'fund.incentive': {
      const why = setFundIncentive(ctx, me, a.on);
      return why ? fail(a.type, why) : ok(a.type, a.on ? 'Incentivos ao fundo privado em vigor.' : 'Incentivos ao fundo privado retirados.');
    }
    case 'invest': {
      // spec 0.5.0 eco-6: the reason when it cannot start; with `borrow`, what the treasury lacks is taken as a loan first
      const no = investmentAllowed(ctx, me, a.kind, a.province);
      if (no) return fail(a.type, no);
      let loan = '';
      if (a.borrow) {
        const missing = investmentCost(ctx, me, a.kind, a.province) - st.treasury;
        if (missing > 0) {
          const r = borrow(ctx, me, Math.ceil(missing * 10) / 10 + 0.1);
          if (!r.ok) return fail(a.type, r.text);
          loan = ` ${r.text}`;
        }
      }
      const err = startInvestment(ctx, me, a.kind, a.province);
      return err ? fail(a.type, err) : ok(a.type, `Investimento iniciado.${loan}`);
    }
    case 'army.maneuvers': {
      const err = holdManeuvers(ctx, me, a.scope);
      return err ? fail(a.type, err) : ok(a.type, a.scope === 'general' ? 'Manobras gerais: o exército treina.' : 'A guarnição da capital faz manobras.');
    }
    case 'cabinet.appoint': {
      const err = appointMinister(ctx, me, a.ministry, a.character);
      return err ? fail(a.type, err) : ok(a.type, `${s.characters[a.character]?.name ?? 'O novo ministro'} assume a pasta de ${MINISTRY_PT[a.ministry]}.`);
    }
    case 'cabinet.portfolio': {
      const err = setPortfolio(ctx, a.portfolio, a.autonomy);
      return err ? fail(a.type, err) : ok(a.type, 'Autonomia da pasta ajustada.');
    }
    case 'cabinet.directive.add': {
      const err = addDirective(ctx, a.kind, a.target, a.level);
      return err ? fail(a.type, err) : ok(a.type, 'Diretriz dada ao gabinete.');
    }
    case 'cabinet.directive.remove': {
      const err = removeDirective(ctx, a.id);
      return err ? fail(a.type, err) : ok(a.type, 'Diretriz retirada.');
    }
    case 'cabinet.minutes':
      return ok(a.type, intakeMinutes(ctx, a.requestId, a.answer));
    case 'cabinet.decide': {
      const r = decideItem(ctx, a.item, a.choice, (x) => applyAction(ctx, x));
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'invest.cancel': {
      const r = cancelInvestment(ctx, me, a.id);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'parliament.dissolve': {
      const err = dissolveParliament(ctx, me);
      return err ? fail(a.type, err) : ok(a.type, 'Câmara dissolvida: eleições antecipadas.');
    }
    case 'parliament.cabinet': {
      const err = chooseCabinet(ctx, me, a.parties);
      return err ? fail(a.type, err) : ok(a.type, 'Novo gabinete empossado.');
    }
    case 'parliament.back': {
      const err = backParty(ctx, me, a.party);
      return err ? fail(a.type, err) : ok(a.type, 'Candidatos oficiais apoiados para a próxima eleição.');
    }
    case 'offer.accept': {
      const o = st.offers?.find((x) => x.id === a.id);
      if (!o) return fail(a.type, 'Essa proposta não está mais de pé.');
      const err = acceptOffer(ctx, me, o);
      return err ? fail(a.type, err) : ok(a.type, `Contrato assinado: ${o.name}.`);
    }
    case 'offer.decline':
      return declineOffer(ctx, me, a.id) ? ok(a.type, 'Proposta recusada.') : fail(a.type, 'Essa proposta não está mais de pé.');
    case 'reform.propose': {
      if (st.politics) {
        const r = proposeLaw(ctx, me, a.reform, a.to !== undefined ? (a.to > lawLevel(ctx, me, a.reform) ? 1 : -1) : a.direction, undefined, a.to);
        return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
      }
      if (a.reform === 'tariff' || !REFORM_IDS.includes(a.reform as ReformId)) return fail(a.type, 'Essa lei pede vida política organizada.');
      const r = proposeReform(ctx, me, a.reform as ReformId, a.direction);
      if (r.wait) return fail(a.type, `Essa reforma já foi proposta este ano; de novo em ${r.wait} mês(es).`);
      if (!r.passed && r.chance === 0) return fail(a.type, 'Reforma já no limite.');
      return r.passed ? ok(a.type, 'Reforma aprovada.') : fail(a.type, `Reforma rejeitada (chance era ${Math.round(r.chance * 100)}%). Nova proposta em ${REFORM_COOLDOWN} meses.`);
    }
    case 'diplo': {
      const r = playerDiplomacy(ctx, a.target, a.action, a.params);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'diplo.reply': {
      const msg = s.diplomacy.incoming.find((m) => m.id === a.messageId);
      if (msg?.action === 'propose_peace') {
        s.diplomacy.incoming = s.diplomacy.incoming.filter((m) => m.id !== a.messageId);
        const w = s.wars[String(msg.params?.war)];
        if (!w) return fail(a.type, 'A guerra já terminou.');
        // spec 0.5.0 war-7: refusing while losing badly has a price
        if (!a.accept) return ok(a.type, `Proposta de paz recusada.${refusePeaceLetter(ctx, w, me)}`);
        // spec 0.18.0 paz-10: a peace with one enemy bloc — its offer (it cedes) or its leader's demand on ours
        if (msg.params?.perEnemy) {
          const enemy = String(msg.params.enemy ?? msg.from);
          const terms = (msg.params.terms ?? []) as PeaceTerm[];
          if (!sideOf(w, enemy) || !sideOf(w, me)) return fail(a.type, 'Esse inimigo já saiu da guerra.');
          const text = msg.params.offer ? concludePeaceWith(ctx, w, me, enemy, terms) : concludePeaceWith(ctx, w, msg.from, enemy, terms);
          return ok(a.type, text);
        }
        // the letter says who gains: the AI winner's demands, or the AI loser's offer (spec 0.5.0 usr-2)
        const side = (msg.params?.winner as 'att' | 'def' | undefined) ?? sideOf(w, msg.from);
        concludePeace(ctx, w, msg.params?.terms as never, side ?? 'none');
        return ok(a.type, 'Paz assinada.');
      }
      const r = replyToMessage(ctx, a.messageId, a.accept, a.price);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'war.declare': {
      // enforcing a congress ruling is the concert's mandate, not an aggression the government could veto (spec 0.6.2)
      // a vassal goes to war only for its overlord, unless it defies it (spec 0.5.0 vas-2): the bond speaks first
      const bondW = warBond(ctx, me, a.target);
      if (bondW && !a.defy) return fail(a.type, bondW);
      const blocked = a.goal.kind === 'enforce' ? null : warBlocked(ctx, me);
      if (blocked) return fail(a.type, blocked);
      // attacking without a demand first, or outside our regions of interest, costs more infamy (docs/11 §§ 5.1, 5.3)
      // charged before the war starts, so the interventions see it — the same parts the forecast shows (spec 0.5.0 war-2)
      // spec 0.6.2 cgr-3: enforcing a refused congress ruling (its own casus belli, no surprise infamy)
      const enforce = a.goal.kind === 'enforce';
      if (enforce) {
        const why = enforceBlocked(ctx, me, a.target, a.goal.congress);
        if (why) return fail(a.type, why);
      }
      const extra = enforce ? 0 : declarationInfamy(ctx, me, a.target, true).parts.filter((x) => x.label === 'ataque surpresa' || x.label === 'fora dos seus continentes de interesse').reduce((t, x) => t + x.value, 0);
      const w = declareWar(ctx, me, a.target, a.goal, undefined, extra);
      if (!w) return fail(a.type, 'Não foi possível declarar guerra.');
      if (enforce && a.goal.congress) joinEnforcers(ctx, w.id, a.goal.congress);
      // spec 0.15.0 ali-2: the partners the player chose to call
      const answers = (a.call ?? []).map((x) => callAlly(ctx, w, me, x).text);
      const foes = w.defenders.slice(1).map((x) => ctx.stateName(x));
      const friends = w.attackers.slice(1).map((x) => ctx.stateName(x));
      return ok(a.type, `Guerra declarada: ${w.name}.${foes.length ? ` Entram contra nós: ${foes.join(', ')}.` : ''}${friends.length ? ` Do nosso lado: ${friends.join(', ')}.` : ''}${answers.length ? ` ${answers.join(' ')}` : ''}`);
    }
    case 'war.call': {
      const w = s.wars[a.war];
      if (!w || !sideOf(w, me)) return fail(a.type, 'Você não está nesta guerra.');
      const r = callAlly(ctx, w, me, a.ally);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'play.start': {
      const T = s.states[a.target];
      if (!T) return fail(a.type, 'Alvo inválido.');
      const blockedPlay = warBlocked(ctx, me);
      if (blockedPlay) return fail(a.type, blockedPlay);
      if (s.diplomacy.plays?.some((p) => p.status === 'open' && p.by === me)) return fail(a.type, 'Já há uma exigência nossa em curso.');
      const bondP = warBond(ctx, me, a.target);
      if (bondP && !a.defy) return fail(a.type, bondP);
      // spec 0.10.0 cri-1b: the whole state needs the rule
      const annexWhy = a.goal.annex ? annexDemandBlock(ctx, me, a.target) : null;
      if (annexWhy) return fail(a.type, annexWhy);
      const play = startPlay(ctx, me, a.target, a.goal);
      if (!play) return fail(a.type, 'Não é possível fazer essa exigência agora.');
      if (bondP) actAlone(ctx, me, { kind: 'demand', other: a.target });
      if (!hasInterestIn(ctx, me, a.target)) st.infamy = Math.min(100, st.infamy + ctx.bal.diplomacy.infamyNoCb / 2);
      if (play.status !== 'open') return ok(a.type, `${T.name} cede sem resistir.`);
      return ok(a.type, ctx.bal.features.crises ? `Crise aberta: ${play.demand}. A nota foi entregue.` : `Exigência feita: ${play.demand}. Prazo de ${ctx.bal.plays.months} meses.`);
    }
    case 'play.withdraw': {
      const play = s.diplomacy.plays?.find((p) => p.id === a.playId && p.status === 'open' && p.by === me);
      if (!play) return fail(a.type, 'Exigência inexistente.');
      backDown(ctx, play);
      return ok(a.type, 'Retiramos a exigência.');
    }
    case 'interest.declare': {
      const why = declareInterest(ctx, me, a.region);
      return why ? fail(a.type, why) : ok(a.type, `Interesse declarado em ${regionName(ctx, a.region)}; vale em ${ctx.bal.spheres.interestMatureMonths} meses.`);
    }
    case 'interest.withdraw':
      return withdrawInterest(ctx, me, a.region) ? ok(a.type, `Retiramos o interesse em ${regionName(ctx, a.region)}.`) : fail(a.type, 'Não havia interesse declarado ali.');
    case 'congress.request': {
      const r = requestCongress(ctx, me, { warId: a.warId, subject: a.subject });
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'debt.repay': {
      const r = repayDebt(ctx, me, a.amount);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'debt.borrow': {
      const r = borrow(ctx, me, a.amount);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'debt.renegotiate': {
      const r = renegotiate(ctx, me, a.option);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'war.join': {
      const r = playerJoinWar(ctx, me, a.war, a.side);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'concert.convene': {
      const r = convokeConcert(ctx, me, a.area);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'congress.lobby': {
      const r = lobbyVote(ctx, a.congressId, a.proposalId, a.target, a.offer, a.vote);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'colony.establish': {
      const why = startColony(ctx, me, a.province);
      return why ? fail(a.type, why) : ok(a.type, `A colônia em ${ctx.provinceName(a.province)} começou a ser estabelecida.`);
    }
    case 'colony.abandon':
      return abandonColony(ctx, me, a.province) ? ok(a.type, 'Colônia abandonada.') : fail(a.type, 'Não há colônia em curso aí.');
    case 'capital.move': {
      const why = startCapitalMove(ctx, me, a.province);
      return why ? fail(a.type, why) : ok(a.type, `A mudança da capital para ${ctx.provinceName(a.province)} começou; leva 24 meses.`);
    }
    case 'research.choose': {
      const why = chooseResearch(ctx, me, a.branch, a.tech);
      return why ? fail(a.type, why) : ok(a.type, a.tech ? 'Próxima pesquisa definida.' : 'Pesquisa automática neste ramo.');
    }
    case 'decision.take': {
      const why = takeDecision(ctx, me, a.decision);
      return why ? fail(a.type, why) : ok(a.type, 'Decisão tomada.');
    }
    case 'dependency.autonomy': {
      const why = setAutonomy(ctx, me, a.subject, a.level);
      return why ? fail(a.type, why) : ok(a.type, `${ctx.stateName(a.subject)} passa a ${AUTONOMY_PT[a.level]}.`);
    }
    case 'war.troops': {
      const w = s.wars[a.warId];
      const t = w?.theaters.find((x) => x.id === a.theater);
      if (!w || !t) return fail(a.type, 'Teatro inexistente.');
      const side = sideOf(w, me);
      if (!side) return fail(a.type, 'Você não está nesta guerra.');
      const key = `${w.id}/${t.id}`;
      const ref = (theatersByState(ctx).get(me) ?? []).find((r) => r.key === key);
      if (!ref) return fail(a.type, `Suas tropas não alcançam ${t.name}.`);
      if (a.posture && t.command[side] !== me) return fail(a.type, `A postura em ${t.name} é de ${ctx.stateName(t.command[side])}, que comanda o teatro.`);
      // 0.19.0: the ± works on the troops as they stand (the screen's numbers), never on old orders that losses or a
      // plan left above the army: those are frozen to what each theater really gets before the change
      const effective = new Map(landAllocations(ctx).get(me) ?? []);
      const o = takeOrders(ctx, me);
      ctx.s.settings.autoWar = false;
      setPortfolio(ctx, 'war.fronts', 'advise');
      for (const r of theatersByState(ctx).get(me) ?? []) if (r.key !== key) o.land[r.key] = { ...(o.land[r.key] ?? {}), troops: Math.round((effective.get(r.key) ?? 0) * 10) / 10 };
      for (const k of Object.keys(o.land)) if (k !== key && !effective.has(k)) delete o.land[k];
      const cur = effective.get(key) ?? 0;
      const others = [...effective.entries()].reduce((n, [k, v]) => n + (k === key ? 0 : v), 0);
      const max = Math.max(cur, Math.min(Math.max(0, st.army.size - others), theaterCapacity(ctx, t, side), seaCap(ctx, me, ref.how)));
      const want = a.troops !== undefined ? a.troops : cur + (a.delta ?? 0);
      o.land[key] = { ...(o.land[key] ?? {}), troops: Math.round(Math.max(0, Math.min(max, want)) * 10) / 10 };
      if (a.posture) o.land[key].posture = a.posture;
      resetTheaterMemo(ctx);
      return ok(a.type, `${t.name}: ${Math.round(o.land[key].troops)} mil${a.posture ? `, ${a.posture === 'attack' ? 'atacar' : a.posture === 'hold' ? 'segurar' : 'apoiar'}` : ''}.`);
    }
    case 'war.ships': {
      if (!ctx.atWar(me)) return fail(a.type, 'Sem guerra, a frota não se divide em esquadras.');
      if (seaDistance(ctx, me, a.zone) === undefined) return fail(a.type, `${seaName(ctx, a.zone)} está fora do alcance da frota.`);
      const strait = isStraitId(ctx, a.zone);
      if (a.mission === 'bar' && !strait) return fail(a.type, 'Só se barra um estreito.');
      // 0.19.0: as with the troops, the squadrons as they stand (fleetOrders), not old orders above the fleet
      const effective = fleetOrders(ctx, me);
      const o = takeOrders(ctx, me);
      ctx.s.settings.autoWar = false;
      setPortfolio(ctx, 'war.fronts', 'advise');
      for (const z of Object.keys(o.sea)) {
        if (z === a.zone) continue;
        if (effective[z]) o.sea[z] = { ...o.sea[z], ships: effective[z].ships };
        else delete o.sea[z];
      }
      const cur = effective[a.zone]?.ships ?? 0;
      const others = Object.entries(effective).reduce((n, [k, v]) => n + (k === a.zone ? 0 : v.ships), 0);
      const want = a.ships !== undefined ? a.ships : cur + (a.delta ?? 0);
      const ships = Math.max(0, Math.min(st.navy.ships - others, Math.round(want)));
      const mission = a.mission ?? o.sea[a.zone]?.mission ?? (strait ? 'bar' : ctx.seaZonesOf(me).has(a.zone) ? 'coast' : 'escort');
      if (ships <= 0) delete o.sea[a.zone];
      else o.sea[a.zone] = { ships, mission };
      return ok(a.type, `${seaName(ctx, a.zone)}: ${ships} navios.`);
    }
    case 'war.command': {
      const w = s.wars[a.warId];
      const t = w?.theaters.find((x) => x.id === a.theater);
      if (!w || !t) return fail(a.type, 'Teatro inexistente.');
      if (a.op === 'ask') {
        const r = askCommand(ctx, w, t, me);
        return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
      }
      const o = takeOrders(ctx, me);
      const key = `${w.id}/${t.id}`;
      o.land[key] = { ...(o.land[key] ?? { troops: 0 }), own: a.op === 'keep' };
      return ok(a.type, a.op === 'give' ? `Suas tropas em ${t.name} passam ao comando de ${ctx.stateName(t.command[sideOf(w, me) ?? 'att'])}.` : `Suas tropas em ${t.name} voltam ao seu comando.`);
    }
    case 'war.plan': {
      const r = a.op === 'approve' ? approvePlan(ctx, me) : adoptPlan(ctx, me, a.orders, a.ops);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'war.mobilize':
      mobilize(ctx, me, a.mobilize);
      return ok(a.type, a.mobilize ? 'Exército mobilizado.' : 'Exército desmobilizado.');
    case 'peace.propose': {
      const w = s.wars[a.warId];
      if (!w) return fail(a.type, 'Guerra inexistente.');
      const side = sideOf(w, me);
      if (!side) return fail(a.type, 'Você não está nesta guerra.');
      // spec 0.18.0 paz-6: with one enemy bloc; a member leaves alone through the enemy leader
      const enemy = a.enemy ?? sideLeader(w, side === 'att' ? 'def' : 'att');
      const wait = w.peaceWait?.[enemy];
      if (wait !== undefined && ctx.turn < wait) return fail(a.type, `${ctx.stateName(enemy)} acabou de recusar; nova proposta no mês que vem.`);
      const r = evaluateEnemyPeace(ctx, w, me, enemy, a.terms, a.give ?? [], a.asks ?? [], clampTalksShift(ctx, a.shift));
      if (!r.accept) {
        if (r.price !== 0 || r.budget !== 0) (w.peaceWait ??= {})[enemy] = ctx.turn + 1;
        return fail(a.type, r.reason);
      }
      return ok(a.type, concludePeaceWith(ctx, w, me, enemy, a.terms, a.give ?? [], a.asks ?? []));
    }
    case 'war.leader': {
      // spec 0.19.1 lid-2: the leader hands its side to an ally
      const w = s.wars[a.warId];
      if (!w) return fail(a.type, 'Guerra inexistente.');
      const side = sideOf(w, me);
      if (!side) return fail(a.type, 'Você não está nesta guerra.');
      if (sideLeader(w, side) !== me) return fail(a.type, 'Só quem lidera o lado passa a liderança.');
      if (a.to === me || sideOf(w, a.to) !== side || !ctx.exists(a.to)) return fail(a.type, `${ctx.stateName(a.to)} não luta do seu lado.`);
      if (s.states[a.to]?.overlord === me) return fail(a.type, `${ctx.stateName(a.to)} é sua dependência: a liderança fica com o suserano.`);
      setSideLeader(ctx, w, side, a.to, `passada por ${ctx.stateName(me)}`);
      return ok(a.type, `${ctx.stateName(a.to)} lidera agora o seu lado: faz a paz geral e assina por ele.`);
    }
    case 'war.general': {
      // spec 0.19.3 gen-3: a general at the head of one's men in a theater (null: the War minister chooses)
      const w = s.wars[a.warId];
      if (!w) return fail(a.type, 'Guerra inexistente.');
      if (!sideOf(w, me)) return fail(a.type, 'Você não está nesta guerra.');
      const t = w.theaters.find((x) => x.id === a.theater);
      if (!t) return fail(a.type, 'Teatro inexistente.');
      const key = `${w.id}/${t.id}`;
      const st = s.states[me];
      const chosen = (st.theaterGenerals ??= {});
      if (a.general === null) {
        delete chosen[key];
        resetTheaterMemo(ctx);
        return ok(a.type, `O ministro da Guerra escolhe quem comanda seus homens em ${t.name}.`);
      }
      const c = s.characters[a.general];
      if (!c || c.died || !livingGenerals(ctx, me).includes(c.id)) return fail(a.type, 'Esse general não serve no seu exército.');
      for (const k of Object.keys(chosen)) if (chosen[k] === c.id) delete chosen[k];
      chosen[key] = c.id;
      resetTheaterMemo(ctx);
      return ok(a.type, `${c.name} assume seus homens em ${t.name}. A força muda no próximo mês.`);
    }
    case 'peace.general': {
      // spec 0.18.0 paz-13 / 0.19.0 paz-14: one treaty with every enemy bloc. The enemy leader signs for its side and
      // weighs the whole package: what all of them are asked against what all of them would cede. A member that
      // alone would refuse is carried along, and resents the leader that signed for it.
      const w = s.wars[a.warId];
      if (!w) return fail(a.type, 'Guerra inexistente.');
      const side = sideOf(w, me);
      if (!side) return fail(a.type, 'Você não está nesta guerra.');
      if (sideLeader(w, side) !== me) return fail(a.type, 'Só quem lidera o lado propõe a paz geral; você pode fazer a sua paz separada.');
      const foeLeader = sideLeader(w, side === 'att' ? 'def' : 'att');
      const heads = enemyHeads(ctx, w, side);
      const deal = (x: StateId) => a.deals.find((d) => d.enemy === x);
      const termsOf = (x: StateId) => (deal(x)?.terms.length || deal(x)?.give?.length ? deal(x)!.terms : [{ kind: 'white_peace' as const }]);
      const waiting = heads.filter((x) => w.peaceWait?.[x] !== undefined && ctx.turn < w.peaceWait[x]);
      if (waiting.length) return fail(a.type, `${waiting.map((x) => ctx.stateName(x)).join(', ')} acabou de recusar; nova proposta no mês que vem.`);
      const evals = heads.map((x) => ({ x, r: evaluateEnemyPeace(ctx, w, me, x, termsOf(x), deal(x)?.give ?? [], x === foeLeader ? (a.asks ?? []) : []) }));
      const invalid = evals.filter((e) => e.r.invalid);
      if (invalid.length) return fail(a.type, `A paz geral não sai. ${invalid.map((e) => `${ctx.stateName(e.x)}: ${e.r.reason}`).join(' ')}`);
      const price = evals.reduce((t, e) => t + e.r.price, 0);
      const budget = evals.reduce((t, e) => t + e.r.budget, 0);
      if (price > budget) {
        (w.peaceWait ??= {})[foeLeader] = ctx.turn + 1;
        for (const e of evals) if (!e.r.accept) (w.peaceWait ??= {})[e.x] = ctx.turn + 1;
        return fail(a.type, `${ctx.stateName(foeLeader)} recusa pelo seu lado: você pede ${price} ao todo, o lado cede até ${budget}.`);
      }
      const dragged = evals.filter((e) => !e.r.accept && e.x !== foeLeader).map((e) => e.x);
      for (const x of dragged) ctx.addRelation(x, foeLeader, -ctx.bal.peace.draggedRelation);
      // the enemy leader signs last, so the treaty closes the war with it
      const order = [...heads.filter((x) => x !== foeLeader), ...heads.filter((x) => x === foeLeader)];
      const texts: string[] = [];
      for (const x of order) if (s.wars[w.id] && sideOf(w, x)) texts.push(concludePeaceWith(ctx, w, me, x, termsOf(x), deal(x)?.give ?? [], x === foeLeader ? (a.asks ?? []) : []));
      if (dragged.length) texts.push(`${dragged.map((x) => ctx.stateName(x)).join(', ')} assina${dragged.length > 1 ? 'm' : ''} a contragosto: ${ctx.stateName(foeLeader)} assinou pelo lado.`);
      return ok(a.type, texts.join(' '));
    }
    case 'nation.form': {
      const r = canFormNation(ctx, me, a.nation);
      if (!r.ok) return fail(a.type, r.reason);
      formNation(ctx, me, a.nation);
      return ok(a.type, 'Nação proclamada!');
    }
    case 'ambition.set': {
      // ui-1 / evt-9: one ambition at a time — declaring a new one abandons the current one (noted in the chronicle)
      abandonActive(ctx, me);
      const amb: Ambition = { ...a.ambition, owner: me, status: 'active', progress: 0, createdOn: { ...s.meta.date } };
      // spec 0.8.0 amb-2: the road the LLM (or the content) gave, validated; invalid steps are dropped
      if (a.ambition.path !== undefined) {
        const v = validatePath(ctx, a.ambition.path);
        if (v.path.length) amb.path = v.path;
        else delete amb.path;
        if (v.dropped.length) ctx.ticker(`Ambição: ${v.dropped.length} passo(s) do caminho descartado(s) por não existirem no jogo.`, undefined, 1);
      }
      s.ambitions.player.push(amb);
      ctx.chronicle('milestone', [me], `${st.name} declara uma ambição: ${amb.title}.`, { ambition: amb.id }, 3);
      s.director.pendingTriggers.push({ kind: 'ambition_set', turn: s.meta.turn, detail: amb.id });
      return ok(a.type, 'Ambição declarada.');
    }
    case 'ambition.abandon': {
      if (!abandonActive(ctx, me, a.id)) return fail(a.type, 'Ambição não encontrada.');
      return ok(a.type, 'Ambição abandonada. Sem ambição, o Diretor trabalha em modo reconstrução.');
    }
    case 'ambition.milestone': {
      const r = resolveImpossible(ctx, a.ambition, a.milestone, a.op);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bill.campaign': {
      const r = campaignBill(ctx, me, a.bill, a.kind, a.target);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bill.extend': {
      const r = extendBill(ctx, me, a.bill);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bill.clause': {
      const r = toggleClause(ctx, me, a.bill, a.clause, a.on);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bill.decide': {
      const r = decideBill(ctx, me, a.bill, a.choice);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bill.open': {
      const why = checkDraft(ctx, me, a.draft);
      if (why) return fail(a.type, why);
      const r = openBill(ctx, me, { draft: a.draft, origin: a.origin ?? 'player', government: true });
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'movement.support': {
      const r = supportMovement(ctx, me, a.movement);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'order.issue': {
      const r = issueOrder(ctx, me, a.order);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'program.pause': {
      const r = pauseProgram(ctx, me, a.program, a.pause);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'program.end': {
      const r = endProgram(ctx, me, a.program);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'immigration.prefer': {
      const r = setImmigrationPrefer(ctx, me, a.prefer, a.from ?? []);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'immigration.purpose': {
      const r = setImmigrationPurpose(ctx, me, a.region, a.purpose);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'immigration.focus': {
      const r = setImmigrationFocus(ctx, me, a.region ?? a.province ?? '', a.on);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'politics.decree': {
      const r = decree(ctx, me, a.law, a.direction);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'politics.ban': {
      const r = setBanned(ctx, me, { party: a.party, group: a.group }, a.ban);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'politics.repress': {
      const r = repressGroup(ctx, me, a.group);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'politics.deal': {
      const r = applyDeal(ctx, me, a);
      if (a.characterId && ctx.s.characters[a.characterId])
        remember(ctx, a.characterId, { date: { ...ctx.date }, kind: 'audience', summary: `${r.ok ? 'Acordo' : 'Sem acordo'} com o Estado: ${(a.summary ?? a.ask).slice(0, 160)}`, sentiment: r.ok ? 1 : -1, withState: me });
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'politics.prefer': {
      if (!st.politics) return fail(a.type, 'Sem vida política organizada.');
      if (a.party && !st.politics.parties.some((p) => p.id === a.party)) return fail(a.type, 'Partido inexistente.');
      // spec 0.17.0 gov-4: preferring a party has a price with the others
      preferParty(ctx, me, a.party ?? undefined);
      return ok(a.type, a.party ? `Partido preferido: ${partyLabel(ctx, a.party)}.` : 'Sem partido preferido.');
    }
    // spec 0.17.0 ran-3: defuse a group's threat
    case 'grudge.defuse': {
      const r = defuse(ctx, me, a.group, a.how);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    // spec 0.17.0 age-1: the player removes or pins an item of the government's agenda
    // spec 0.17.0 sub-5: the Interior favors a subgroup (or the balance); sub-4: the group's leader made minister
    case 'interior.favor': {
      const r = setFavor(ctx, me, a.group, a.faction);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'group.coopt': {
      const r = cooptLeader(ctx, me, a.group, a.ministry);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'government.agenda': {
      const P = ctx.s.states[me]?.politics;
      if (!P) return fail(a.type, 'Sem política interna.');
      const toggle = (list: string[] | undefined, on: boolean | undefined) => (on === undefined ? list : on ? [...new Set([...(list ?? []), a.item])] : (list ?? []).filter((x) => x !== a.item));
      P.agendaOff = toggle(P.agendaOff, a.off);
      P.agendaPins = toggle(P.agendaPins, a.pin);
      return ok(a.type, a.off ? 'Pauta tirada da agenda.' : a.pin ? 'Pauta fixada no topo da agenda.' : 'Agenda atualizada.');
    }
    case 'politics.agenda': {
      const r = setAgenda(ctx, me, a.law, a.target);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    // spec 0.5.0 § 4 (internal politics)
    case 'culture.accept':
    case 'regime.decide':
    case 'court.ideology':
    case 'court.appoint':
    case 'court.heir':
    case 'court.abdicate':
    case 'politics.unrepress': {
      const r =
        a.type === 'culture.accept' ? acceptCulture(ctx, me, a.culture)
        : a.type === 'regime.decide' ? decideRegime(ctx, me, a.decision, a.target)
        : a.type === 'court.ideology' ? changeIdeology(ctx, me, a.ideology)
        : a.type === 'court.appoint' ? appointHeadOfGovernment(ctx, me, a.character)
        : a.type === 'court.heir' ? designateHeir(ctx, me, a.character)
        : a.type === 'court.abdicate' ? abdicate(ctx, me)
        : unrepressGroup(ctx, me, a.group);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    // spec 0.16.0 est-2 / fam-3: the public agenda and the choice of a match
    case 'court.agenda': {
      const err = doAgenda(ctx, me, a.action, a.region);
      return err ? fail(a.type, err) : ok(a.type, 'Ação da agenda pública marcada.');
    }
    case 'press.text': {
      const err = setEditionText(ctx, me, a.year, a.text);
      return err ? fail(a.type, err) : ok(a.type, 'Edição publicada.');
    }
    case 'petition.answer': {
      const err = answerPetition(ctx, me, a.petition, a.answer);
      return err ? fail(a.type, err) : ok(a.type, 'Petição respondida.');
    }
    case 'lives.text': {
      const err = setLivesText(ctx, a.year, a.entries);
      return err ? fail(a.type, err) : ok(a.type, 'Vidas do ano registradas.');
    }
    case 'scene.text': {
      const err = setSceneText(ctx, a.id, a.title, a.text);
      return err ? fail(a.type, err) : ok(a.type, 'Cena escrita.');
    }
    case 'court.match': {
      const err = setMatch(ctx, me, a.ours, a.theirs);
      if (err) return fail(a.type, err);
      return ok(a.type, a.theirs === 'noble' ? 'O casamento é celebrado.' : 'Pretendente escolhido: negocie o casamento com a casa dele numa audiência ou numa proposta.');
    }
    case 'settings.set':
      s.settings = { ...s.settings, ...a.settings };
      return ok(a.type, 'Configurações atualizadas.');
    case 'movement.repress': {
      const wait = repressCooldown(ctx, a.movement);
      if (wait > 0) return fail(a.type, `A polícia ainda está nas ruas; nova repressão em ${wait} mês(es).`);
      return repressMovement(ctx, a.movement) ? ok(a.type, 'Repressão bem-sucedida.') : fail(a.type, 'A repressão falhou.');
    }
    case 'audience.apply':
      return applyAudience(ctx, a);
    case 'congress.propose': {
      const r = playerPropose(ctx, a.congressId, a.proposal.description, a.proposal.effects);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'congress.template': {
      const r = proposeTemplate(ctx, a.congressId, a.template);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bloc.rename': {
      const r = findBloc(ctx, a.treatyId) ? renameAnyBloc(ctx, me, a.treatyId, a.name) : renameBloc(ctx, me, a.treatyId, a.name);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'empire.release': {
      const r = offerDominion(ctx, me, a.nation, a.rung, a.tribute);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'bloc.found':
    case 'bloc.invite':
    case 'bloc.leave':
    case 'bloc.expel':
    case 'bloc.dissolve': {
      const r = playerBlocAction(ctx, me, a);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'congress.unpropose': {
      const r = withdrawProposal(ctx, a.congressId, a.proposalId);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'congress.vote':
      playerVote(ctx, a.congressId, a.proposalId, a.vote);
      return ok(a.type, 'Voto registrado.');
    case 'congress.withdraw':
      playerWithdraw(ctx, a.congressId);
      return ok(a.type, 'Delegação retirada.');
    case 'intervention.apply': {
      const r = applyIntervention(ctx, a.requestId, a);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'director.retcon': {
      const r = applyRetcon(ctx, a.requestId, a.narration, a.proposal);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'director.proposal': {
      const r = intakeProposal(ctx, a.requestId, a.proposal);
      return ok(a.type, `Diretor: ${r.accepted.length} proposta(s) aceita(s), ${r.rejections.length} rejeitada(s).`);
    }
    case 'colony.claim': {
      // the same bar as the AI, and a claim cost (spec 0.5.0 con-11)
      const why = claimBlocked(ctx, me, a.colony);
      if (why) return fail(a.type, why);
      claimColony(ctx, me, a.colony);
      return ok(a.type, `${s.exterior.colonies[a.colony].name} reivindicada (custou ${ctx.bal.concertPaths.claimCost}).`);
    }
    case 'chronicle.prose': {
      const ch = s.chronicle.find((e) => e.kind === 'chapter' && e.date.year === a.year);
      if (!ch) return fail(a.type, 'Capítulo inexistente.');
      ch.prose = String(a.prose).slice(0, 12000);
      if (a.memory?.length) addMemoryNotes(ctx, a.memory, 'chronicle', { allowedScopes: (sc) => sc === 'world' || sc === 'thread' || sc.startsWith('state:') });
      return ok(a.type, `Capítulo de ${a.year} escrito.`);
    }
    case 'memory.note': {
      const src = a.source && a.source !== 'engine' ? a.source : 'player';
      const r = addMemoryNotes(ctx, a.notes, src, { pinned: src === 'player' && !!a.pinned });
      if (!r.added.length) return fail(a.type, r.rejected[0] ?? 'Nada a registrar.');
      return ok(a.type, r.added.length === 1 ? 'Nota registrada na memória da campanha.' : `${r.added.length} notas registradas.`);
    }
    case 'memory.forget':
      return forgetMemory(ctx, a.id) ? ok(a.type, 'Nota esquecida.') : fail(a.type, 'Nota inexistente.');
    case 'llm.available':
      if (a.on) s.worldFlags.llm_available = true;
      else delete s.worldFlags.llm_available;
      return ok(a.type, a.on ? 'IA conectada.' : 'IA desligada.');
    case 'director.blocs': {
      const r = intakeBlocAgendas(ctx, a.requestId, a.response);
      return ok(a.type, `Agenda dos blocos: ${r.applied} aplicada(s)${r.rejected.length ? `, ${r.rejected.length} recusada(s): ${r.rejected.slice(0, 3).join('; ')}` : ''}.`);
    }
    case 'llm.timeout': {
      const pending = s.worldFlags.director_pending as string | undefined;
      if (pending?.startsWith(a.requestId)) {
        s.worldFlags.director_pending = `${a.requestId}@-99`;
        // spec 0.12.0 ia-5: the reserve event will say why
        s.worldFlags.director_fallback = a.reason ?? 'timeout';
      }
      // the blocs' agenda without an answer: the engine's own, now (spec 0.6.0 blk-12)
      if ((s.worldFlags.blocs_pending as string | undefined)?.startsWith(a.requestId)) {
        delete s.worldFlags.blocs_pending;
        fillAgendas(ctx);
        return ok(a.type, 'Diretor indisponível: agenda dos blocos de reserva.');
      }
      return ok(a.type, 'Diretor indisponível: usando eventos de reserva.');
    }
    // ---- spec 0.5.0 § 1: war and peace flows
    case 'play.concede': {
      const r = playerConcede(ctx, me, a.playId, !!a.partial);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'war.intervene': {
      const iw = s.wars[a.war];
      const why = iw ? interveneCheck(ctx, me, iw, a.side).blocked : 'Guerra inexistente.';
      if (why) return fail(a.type, why);
      const blocked = warBlocked(ctx, me);
      if (blocked) return fail(a.type, blocked);
      const r = playerIntervene(ctx, me, a.war, a.side);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'peace.offer': {
      const w = s.wars[a.warId];
      if (!w) return fail(a.type, 'Guerra inexistente.');
      const r = evaluateOffer(ctx, w, me, a.terms);
      if (!r.accept) return fail(a.type, r.reason);
      return ok(a.type, applyOffer(ctx, w, me, a.terms));
    }
    case 'civil.talks': {
      const w = s.wars[a.warId];
      if (!w) return fail(a.type, 'Guerra inexistente.');
      const r = civilTalks(ctx, w, me, a.option);
      return r.ok ? ok(a.type, r.text) : fail(a.type, r.text);
    }
    case 'colony.garrison': {
      const why = setGarrison(ctx, me, a.colony, a.on);
      const name = s.exterior.colonies[a.colony]?.name ?? a.colony;
      return why ? fail(a.type, why) : ok(a.type, a.on ? `Guarnição enviada a ${name} (${garrisonCost(ctx, a.colony)} por mês).` : `A guarnição deixa ${name}.`);
    }
    case 'colony.regime': {
      const why = setColonyRegime(ctx, me, a.region, a.regime);
      return why ? fail(a.type, why) : ok(a.type, `${regionName(ctx, a.region)} passa ao ${REGIME_PT[a.regime]} em ${ctx.bal.colonial.changeMonths} meses.`);
    }
    case 'colony.extraction': {
      const why = setColonyExtraction(ctx, me, a.region, a.level);
      return why ? fail(a.type, why) : ok(a.type, `Extração ${EXTRACTION_PT[a.level]} em ${regionName(ctx, a.region)}.`);
    }
    case 'colony.revolt': {
      const why = answerRevolt(ctx, me, a.region, a.answer);
      return why ? fail(a.type, why) : ok(a.type, a.answer === 'troops' ? 'Tropas enviadas.' : 'Acordo com os chefes locais.');
    }
    case 'unequal.demand': {
      const why = demandUnequal(ctx, me, a.target);
      return why ? fail(a.type, why) : ok(a.type, `Exigimos de ${ctx.stateName(a.target)} um tratado desigual: abre-se uma crise.`);
    }
    case 'unequal.revise': {
      const why = askRevision(ctx, me, a.treaty);
      return why ? fail(a.type, why) : ok(a.type, 'Pedimos a revisão do tratado: abre-se uma crise.');
    }
    case 'war.devastate': {
      const why = setDevastation(ctx, me, a.warId, a.on, a.all, a.provinces);
      return why ? fail(a.type, why) : ok(a.type, a.on ? 'Ordem de devastar dada.' : 'A devastação para.');
    }
    case 'limits.rearm': {
      const why = setSecretRearm(ctx, me, a.on);
      return why ? fail(a.type, why) : ok(a.type, a.on ? 'Rearmamos em segredo.' : 'Voltamos aos limites do tratado.');
    }
    case 'colony.sell': {
      const name = s.exterior.colonies[a.colony]?.name ?? a.colony;
      const why = sellColony(ctx, me, a.colony, a.to);
      return why ? fail(a.type, why) : ok(a.type, `${name} vendida a ${ctx.stateName(a.to)}.`);
    }
    case 'player.switch': {
      // spec 0.5.0 ui-8: with the state gone (exile, or before the continuity choice) the player takes another throne
      if (ctx.exists(me) && !s.meta.observer) return fail(a.type, 'Só dá para assumir outro Estado depois de perder o seu.');
      const next = s.states[a.state];
      if (!next || !ctx.exists(a.state) || next.tier === 'insurgent' || next.flags.rebel !== undefined || next.flags.native !== undefined) return fail(a.type, 'Esse Estado não pode ser assumido.');
      s.meta.playerState = a.state;
      s.meta.observer = false;
      for (const x of s.ambitions.player) if (x.status === 'active') x.status = 'abandoned';
      // the continuity choice, if still open, no longer applies
      s.pendingEvents = s.pendingEvents.filter((p) => p.event.id !== 'system.continuity');
      ctx.chronicle('regime.change', [a.state], `A partir de agora, a história é contada de ${next.name}.`, { from: me }, 2);
      return ok(a.type, `Você agora governa ${next.name}.`);
    }
    default:
      return fail((a as PlayerAction).type, 'Ação desconhecida.');
  }
}

/** Editor ops are logged separately (docs/06 § 2). */
export function applyEditor(state: GameState, op: Parameters<typeof applyEditorOp>[1]): { state: GameState; error?: string } {
  const s = structuredClone(state);
  const ctx = new Ctx(s);
  const err = applyEditorOp(ctx, op);
  if (err) return { state, error: err };
  s.log.push({ turn: s.meta.turn, kind: 'editor', op });
  return { state: s };
}


void sortedIds;
