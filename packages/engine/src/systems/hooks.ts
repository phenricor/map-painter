// Post-choice hooks for engine-generated (system) events whose consequences go beyond the DSL.
import { coupTrial } from './grudge';
import { resolveAttempt, resolveBlackmail, resolveGroupAction, resolveMotion, resolveScandalMinister, resolveSplit } from './internal';
import { answerRenewal } from './treaties';
import { applyCrisisChoice } from './crises';
import type { CrisisChoice } from '@mp/shared';
import { blocById, blocName, joinPact } from './blocs';
import { addCohesion, honourGuarantee, honourGuaranteePlay, playerWithdraw, playerBoycott } from './congress';
import { abandonCapitalMove } from './capital';
import { applyProtectorChoice, concedePlay, resolvePlayDecision, takeSide } from './plays';
import type { Choice, GameEvent, StateId } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { joinWar, concludePeace, sideOf } from './war';
import { concludePeaceWith } from './peace';
import { answerCall } from './allies';
import { resolveRestructuring } from './economy';
import { resolveCabinetEvent } from './parliament';
import { resolveConspiracy } from './factions';
import { resolveDisloyal } from './loyalty';
import { resolveConcession } from './politics';
import { resolveSuccessionCrisis } from './statecraft';
import { spawnPretenderMovement } from './characters';
import { ambitionsOf } from './ambitions';
import { answerAccord } from './accords';
import { acceptRuling, defyRuling } from './rulings';
import { resolveScandal } from './court';

export function onEventChosen(ctx: Ctx, ev: GameEvent, choice: Choice, target: StateId): void {
  switch (ev.id) {
    case 'system.call_to_arms': {
      const warId = ev.anchors[0];
      const leader = ev.anchors[1];
      const w = ctx.s.wars[warId];
      if (!w) return;
      if (ctx.s.states[leader]?.overlord === target) {
        // a vassal asks its overlord (civil war): declining is remembered, the vassalage stands
        if (choice.id === 'honor') {
          const side = sideOf(w, leader);
          if (side) joinWar(ctx, warId, target, side);
        } else ctx.chronicle('treaty', [target, leader], `${ctx.stateName(target)} recusa socorrer ${ctx.stateName(leader)}, seu vassalo.`, {}, 2);
        return;
      }
      // spec 0.15.0 ali-4: a treaty partner's answer; a refusal ends the treaty only in the caller's defensive war
      answerCall(ctx, w, leader, target, choice.id === 'honor', ev.anchors[2]);
      return;
    }
    // diplomatic plays (docs/11 § 5.3)
    case 'system.play_protector':
    case 'system.play_side':
    case 'system.play_demand': {
      const play = (ctx.s.diplomacy.plays ?? []).find((p) => p.id === ev.anchors[0] && p.status === 'open');
      if (!play) return;
      if (ev.id === 'system.play_protector') applyProtectorChoice(ctx, play, choice.id as 'intervene' | 'mediate' | 'support' | 'abandon');
      else if (ev.id === 'system.play_side') takeSide(ctx, play, target, choice.id as 'att' | 'def' | 'none');
      else if (choice.id === 'yield') concedePlay(ctx, play);
      return;
    }
    // spec 0.10.0 tra-1: renew, renegotiate or let a treaty lapse
    // spec 0.16.0 esc-1: hush, deny or admit a scandal
    // spec 0.17.0 ran-4: the trial of a failed pronunciamento
    case 'system.coup_trial':
      coupTrial(ctx, target, ev.anchors[0], choice.id);
      return;
    // spec 0.17.0 evi-1..evi-6: the internal events
    case 'system.no_confidence':
      resolveMotion(ctx, target, choice.id);
      return;
    case 'system.partner_blackmail':
      resolveBlackmail(ctx, target, ev.anchors[0], choice.id);
      return;
    case 'system.split_warning':
      resolveSplit(ctx, target, ev.anchors[0], choice.id);
      return;
    case 'system.group_action':
      resolveGroupAction(ctx, target, ev.anchors[0], choice.id);
      return;
    case 'system.attempt':
      resolveAttempt(ctx, target, choice.id);
      return;
    case 'system.minister_scandal':
      resolveScandalMinister(ctx, target, ev.anchors[1] as never, choice.id);
      return;
    case 'system.scandal':
      resolveScandal(ctx, target, ev.anchors[0], choice.id as 'hush' | 'deny' | 'admit');
      return;
    case 'system.treaty_expiring': {
      const r = answerRenewal(ctx, ev.anchors[0], choice.id);
      if (ctx.isPlayer(target)) ctx.ticker(r, undefined, 1, true);
      return;
    }
    // spec 0.10.0 min-2: the month's move in a crisis, decided at the minister's request
    case 'system.crisis_move': {
      const play = (ctx.s.diplomacy.plays ?? []).find((p) => p.id === ev.anchors[0] && p.status === 'open');
      if (play && choice.id !== 'hold') applyCrisisChoice(ctx, play, target, choice.id as CrisisChoice);
      return;
    }
    // spec 0.6.2: the player answers a congress ruling against it; a coalition invites the player to enforce one
    case 'system.congress_ruling': {
      const c = ctx.s.diplomacy.congresses.find((x) => x.id === ev.anchors[0]);
      if (!c || c.status !== 'awaiting') return;
      if (choice.id === 'defy') defyRuling(ctx, c);
      else acceptRuling(ctx, c);
      return;
    }
    case 'system.coalition_invite': {
      const w = ctx.s.wars[ev.anchors[0]];
      if (choice.id === 'join' && w && !w.attackers.includes(target) && !w.defenders.includes(target)) joinWar(ctx, w.id, target, ev.anchors[1] === 'def' ? 'def' : 'att', 'coalizão');
      return;
    }
    case 'system.bloc_invite': {
      const b = blocById(ctx, ev.anchors[0]);
      if (b && choice.id === 'join') joinPact(ctx, b, target);
      return;
    }
    case 'system.congress_open':
      if (choice.id === 'boycott') playerBoycott(ctx, ev.anchors[0]);
      return;
    case 'system.congress_guarantee': {
      const g = ctx.s.diplomacy.guarantees?.find((x) => x.id === ev.anchors[2]);
      // broken by a war (anchors[0] is the war) or by a demand (anchors[0] is the play, spec 0.5.0 con-5)
      if (choice.id === 'honor') {
        if (!ctx.s.wars[ev.anchors[0]] && honourGuaranteePlay(ctx, ev.anchors[0], ev.anchors[2])) return;
        honourGuarantee(ctx, ev.anchors[0], ev.anchors[1], ev.anchors[2]);
      }
      else if (g) {
        g.broken?.refused.push(target);
        addCohesion(ctx, g.area, -3);
      }
      return;
    }
    case 'system.conspiracy':
      resolveConspiracy(ctx, target, ev.anchors[0], choice.id);
      return;
    // spec 0.5.0 § 4: "Ceder ou resistir" (pol-5) and the succession crisis (pol-9)
    case 'system.concession':
      resolveConcession(ctx, target, ev.anchors[0], choice.id);
      return;
    case 'system.succession_crisis':
      resolveSuccessionCrisis(ctx, target, choice.id, (strength, radicalism) => spawnPretenderMovement(ctx, target, strength, radicalism));
      return;
    case 'system.capital_move':
      if (choice.id === 'abandon') abandonCapitalMove(ctx, target);
      return;
    case 'system.exhaustion_peace': {
      const w = ctx.s.wars[ev.anchors[0]];
      if (!w) return;
      // spec 0.5.0 war-7: the peace follows the score (terms kept on the war when the event was sent)
      const pt = w.pendingTerms?.kind === 'exhaustion' ? w.pendingTerms : undefined;
      if (choice.id === 'accept') concludePeace(ctx, w, pt?.terms ?? [{ kind: 'white_peace' }], pt?.winner ?? 'none');
      else delete w.pendingTerms;
      return;
    }
    // spec 0.5.0 war-7: capitulation (the default, on expiry, is to sign)
    case 'system.capitulation': {
      const w = ctx.s.wars[ev.anchors[0]];
      const pt = w?.pendingTerms?.kind === 'capitulation' ? w.pendingTerms : undefined;
      if (!w || !pt) return;
      if (choice.id === 'sign') {
        if (pt.enemy && pt.signer && sideOf(w, pt.enemy) && sideOf(w, pt.signer)) concludePeaceWith(ctx, w, pt.signer, pt.enemy, pt.terms);
        else concludePeace(ctx, w, pt.terms, pt.winner);
      }
      // "fight to the end": new, harsher terms two months from now
      else pt.turn = ctx.turn - 3;
      return;
    }
    // spec 0.5.0 war-3: the player's demand at its deadline
    case 'system.play_deadline': {
      const play = (ctx.s.diplomacy.plays ?? []).find((p) => p.id === ev.anchors[0] && p.status === 'open');
      if (play) resolvePlayDecision(ctx, play, choice.id);
      return;
    }
    case 'system.restructuring':
      resolveRestructuring(ctx, target);
      return;
    case 'system.cabinet':
      resolveCabinetEvent(ctx, target, choice.id);
      return;
    case 'system.continuity': {
      const next = choice.id === 'successor' ? ev.anchors[0] : choice.id === 'kin' ? ev.anchors[1] : undefined;
      if (next && ctx.exists(next)) {
        ctx.s.meta.playerState = next;
        for (const a of ambitionsOf(ctx, target)) {
          a.status = 'abandoned';
          a.ended = ctx.turn;
        }
        ctx.chronicle('regime.change', [next], `A partir de agora, a história é contada de ${ctx.stateName(next)}.`, { from: target }, 2);
      } else {
        ctx.s.meta.observer = true;
        ctx.chronicle('news', [target], 'O governo no exílio observa, de longe, o rumo da Europa.', {}, 2);
      }
      return;
    }
    case 'system.ambition_failed':
      return;
    case 'system.accord_offer':
      answerAccord(ctx, ev.anchors[0], choice.id);
      return;
    case 'system.ultimatum': {
      const from = ev.anchors[0];
      if (choice.id === 'defy') ctx.s.worldFlags[`ultimatum_defied:${from}:${target}`] = ctx.turn;
      return;
    }
    // a vassal acted alone (spec 0.5.0 vas-2)
    case 'system.vassal_disloyal':
      resolveDisloyal(ctx, target, ev.anchors, choice.id);
      return;
    default:
      return;
  }
}

void sortedIds;
