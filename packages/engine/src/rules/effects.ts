// Effect application (docs/04 § 7.2). All effects target a "scope" state ($THIS) unless explicit.
import { createFaction, renameFaction, shiftFaction } from '../systems/subgroups';
import { addGrudge } from '../systems/grudge';
import { lawFxOf } from '../systems/lawbook';
import { moveOpinion } from '../systems/opinion';
import { openScriptedCrisis } from '../systems/crises';
import { parseFlagSpec } from '../systems/identity';
import { grantResearch } from '../systems/research';
import type { AmbitionField, AreaScale, BillDraft, CasusBelliType, Government, GroupType, Ideology, LawId, MovementGoal, MovementKind, ReformId, StateId, TechArea, TreatyType, WarGoalKind } from '@mp/shared';
import { dissolveParty, groupById, lawLevel, lawMax, lawMin, newParty, partyById, setLaw, shiftClout, splitGroup, transformGroup } from '../systems/factions';
import { addMonths, normalizeCbType, normalizeWarGoal, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { bind, type Bindings } from './evaluate';
import { transferProvince, annexState } from '../systems/territory';
import { killCharacter, generateCharacter } from '../systems/characters';
import { formNation, releaseNation } from '../systems/nations';
import { addTreaty, breakTreaty, grantCb } from '../systems/diplomacy';
import { declareWar, startCivilWar } from '../systems/war';
import { addCohesion, convokeCongress } from '../systems/congress';
import { setGovernment } from '../systems/politics';
import { congressPlan, convokePlanned, mediate } from '../systems/mediation';
import { nativeOf, subregionOf } from '../systems/regions';
import { localGovOf, setSiege } from '../systems/localgov';
import { setTariffWar } from '../systems/trade';
import { declareAmbition } from '../systems/ambitions';
import { imposeRenunciation, neutralizeArea, partitionArea } from '../systems/congress-power';
import { homeArea, provinceDef } from '../systems/colonize';
import { killShare, settlePeople } from '../systems/population';
import { checkDraft, openBill, swayBill } from '../systems/bills';

export interface EffectOptions {
  source: 'scripted' | 'director' | 'system' | 'fallback' | 'editor' | 'congress' | 'peace' | 'commitment';
  /** event title, for chronicle */
  label?: string;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function applyEffects(effects: unknown[], ctx: Ctx, scope: StateId, b: Bindings, opts: EffectOptions): void {
  for (const e of effects) applyEffect(e, ctx, scope, b, opts);
}

export function applyEffect(e: unknown, ctx: Ctx, scope: StateId, b: Bindings, opts: EffectOptions): void {
  if (!Array.isArray(e) || typeof e[0] !== 'string') return;
  const [name, ...raw] = e as [string, ...unknown[]];
  if (name === 'as') {
    const other = bind(raw[0], b) as StateId;
    if (!ctx.exists(other)) return;
    for (const inner of raw.slice(1)) applyEffect(inner, ctx, other, { ...b, $THIS: other }, opts);
    return;
  }
  const a = raw.map((x) => bind(x, b));
  const s = ctx.s;
  const st = s.states[scope];
  const num = (i: number) => (typeof a[i] === 'number' ? (a[i] as number) : 0);
  const prov = (i: number) => s.provinces[ctx.resolveProvince(String(a[i]))];
  switch (name) {
    case 'state.stability':
      if (st) st.stability = clamp(st.stability + num(0), -100, 100);
      return;
    case 'state.legitimacy':
      if (st) st.legitimacy = clamp(st.legitimacy + num(0), 0, 100);
      return;
    case 'state.prestige':
      if (st) st.prestige = Math.max(0, st.prestige + num(0));
      return;
    case 'state.treasury': {
      if (!st) return;
      let v = num(0);
      if (opts.source === 'director') {
        const cap = Math.max(10, st.income * 12);
        v = clamp(v, -cap, cap);
      }
      st.treasury += v;
      return;
    }
    case 'state.loan':
      if (st && num(0) > 0) {
        st.treasury += num(0);
        st.debt += num(0);
      }
      return;
    case 'state.debt': {
      if (!st) return;
      let v = num(0);
      if (opts.source === 'director') {
        const cap = Math.max(10, st.income * 12);
        v = clamp(v, -cap, cap);
      }
      st.debt = Math.max(0, st.debt + v);
      return;
    }
    case 'state.infamy':
      if (st) st.infamy = clamp(st.infamy + num(0), 0, 100);
      return;
    case 'state.warExhaustion':
      if (st) st.warExhaustion = clamp(st.warExhaustion + num(0), 0, 100);
      return;
    case 'state.opinion':
      if (st) moveOpinion(ctx, scope, num(0), opts.source === 'scripted' ? 'a imprensa' : 'um acontecimento');
      return;
    case 'state.relations': {
      const other = a[0] as StateId;
      if (st && s.states[other] && other !== scope) ctx.addRelation(scope, other, num(1));
      return;
    }
    case 'state.setFlag':
      if (st) st.flags[String(a[0])] = (a[1] as string | number | true) ?? true;
      return;
    case 'state.clearFlag':
      if (st) delete st.flags[String(a[0])];
      return;
    case 'state.reform': {
      if (!st) return;
      const r = a[0] as ReformId;
      const before = st.reforms[r] ?? 0;
      // through the law system (spec 0.5.0 pol-5): groups react, demands and promises settle, the regime may change
      setLaw(ctx, scope, r, clamp(before + Math.sign(num(1)), lawMin(r), lawMax(r)), opts.label ? `efeito de ${opts.label}` : undefined);
      return;
    }
    case 'state.government':
      if (st) setGovernment(ctx, scope, a[0] as Government, opts.label ?? 'decisão');
      return;
    case 'state.religion':
      if (st && st.stateReligion !== a[0]) {
        const old = st.stateReligion;
        st.stateReligion = String(a[0]);
        st.legitimacy = clamp(st.legitimacy - 15, 0, 100);
        ctx.chronicle('regime.change', [scope], `${st.name} adota a religião ${religionName(ctx, st.stateReligion)} (antes ${religionName(ctx, old)}).`, { religion: st.stateReligion }, 3);
      }
      return;
    case 'state.rulingIdeology':
      if (st) st.rulingIdeology = a[0] as Ideology;
      return;
    case 'state.tech':
      if (st) grantResearch(ctx, scope, a[0] as TechArea, num(1));
      return;
    case 'state.armyQuality':
      if (st) st.army.quality = clamp(st.army.quality + num(0), 5, 100);
      return;
    case 'state.armySize':
      if (st) st.army.size = Math.max(0, st.army.size + num(0));
      return;
    case 'state.navy':
      if (st) st.navy.ships = Math.max(0, st.navy.ships + num(0));
      return;
    case 'state.tolerance':
      if (st) st.tolerance = clamp(st.tolerance + num(0), 0, 100);
      return;
    case 'state.setRuler': {
      const c = s.characters[String(a[0])];
      if (!st || !c || c.died || st.ruler === c.id) return;
      const old = s.characters[st.ruler];
      if (old && !old.died) old.role = 'none';
      st.ruler = c.id;
      c.role = 'ruler';
      c.state = scope;
      if (st.heir === c.id) st.heir = undefined;
      ctx.chronicle('succession', [scope], `${c.name} passa a governar ${st.name}.`, { ruler: c.id }, 2);
      return;
    }
    case 'state.movementGoal': {
      const m = s.movements[String(a[0])];
      if (m) m.goal = a[1] as MovementGoal;
      return;
    }
    case 'province.unrest': {
      const p = prov(0);
      if (p) p.unrest = clamp(p.unrest + num(1), 0, 100);
      return;
    }
    case 'province.mortality':
    case 'province.poverty':
    case 'province.attract': {
      // spec 0.9.0 pop-7: shocks of the era, on a list of provinces
      const ids = (Array.isArray(a[0]) ? a[0] : [a[0]]).map((x) => ctx.resolveProvince(String(x)));
      for (const pid of ids) {
        const p = s.provinces[pid];
        if (!p) continue;
        if (name === 'province.mortality') killShare(ctx, pid, clamp(num(1) * (1 + lawFxOf(ctx, ctx.s.provinces[pid]?.owner ?? '', 'epidemic') / 100), 0, 0.5));
        else if (name === 'province.poverty') p.poverty = clamp((p.poverty ?? 0) + num(1), 0, 100);
        else p.attract = { mult: Math.max(1, num(1)), until: ctx.date.year + Math.max(0, Math.round(num(2))) };
      }
      return;
    }
    case 'state.mortality':
      if (st) for (const pid of ctx.provincesOf(scope)) killShare(ctx, pid, clamp(num(0) * (1 + lawFxOf(ctx, scope, 'epidemic') / 100), 0, 0.5));
      return;
    case 'province.convert':
    case 'province.culture': {
      const p = prov(0);
      if (!p) return;
      const key = String(a[1]);
      const share = clamp(num(2), 0, 1);
      const field = name === 'province.convert' ? p.religions : p.cultures;
      for (const k of Object.keys(field)) field[k] = field[k] * (1 - share);
      field[key] = (field[key] ?? 0) + share;
      const best = Object.keys(field).sort((x, y) => field[y] - field[x] || (x < y ? -1 : 1))[0];
      if (name === 'province.convert') p.religion = best;
      else p.culture = best;
      return;
    }
    case 'province.development': {
      const p = prov(0);
      if (p) p.development = clamp(p.development + num(1), 1, 20);
      return;
    }
    case 'province.industry': {
      const p = prov(0);
      if (p) p.industry = clamp(p.industry + num(1), 0, 10);
      return;
    }
    case 'province.infrastructure': {
      const p = prov(0);
      if (p) p.infrastructure = clamp(p.infrastructure + num(1), 0, 5);
      return;
    }
    case 'province.literacy': {
      const p = prov(0);
      if (p) p.literacy = clamp(p.literacy + num(1), 0, 1);
      return;
    }
    case 'province.addCore': {
      const p = prov(0);
      const who = String(a[1]);
      if (p && !p.cores.includes(who)) {
        p.cores.push(who);
        ctx.coresChanged();
      }
      return;
    }
    case 'province.removeCore': {
      const p = prov(0);
      if (p) {
        p.cores = p.cores.filter((c) => c !== a[1]);
        ctx.coresChanged();
      }
      return;
    }
    case 'province.transfer': {
      const p = prov(0);
      const to = String(a[1]);
      if (p && s.states[to] && !s.states[to].dead) {
        const from = p.owner;
        // 0.17.3: what the player wrote (and paid for) in the Crônica or the editor, and what a congress decided, is
        // settled — not a conquest to revise
        transferProvince(ctx, p.id, to, { consensual: opts.source === 'editor' || opts.source === 'congress' });
        ctx.chronicle('treaty', [from, to], `${p.name} passa de ${ctx.stateName(from)} a ${ctx.stateName(to)}.`, { province: p.id }, 2);
      }
      return;
    }
    case 'state.law':
      if (st) setLaw(ctx, scope, a[0] as LawId, lawLevel(ctx, scope, a[0] as LawId) + Math.sign(num(1)), opts.label);
      return;
    case 'group.transform':
      transformGroup(ctx, String(a[0]), (a[1] ?? {}) as Parameters<typeof transformGroup>[2]);
      return;
    case 'group.split': {
      const spec = (a[1] ?? {}) as { name?: string; share?: number; ideals?: Partial<Record<LawId, number>> };
      if (spec.name) splitGroup(ctx, String(a[0]), { name: spec.name, share: spec.share ?? 0.3, ideals: spec.ideals });
      return;
    }
    case 'faction.create':
      createFaction(ctx, String(a[0]), (a[1] ?? {}) as never);
      return;
    case 'faction.shift':
      shiftFaction(ctx, String(a[0]), num(1));
      return;
    case 'faction.rename':
      renameFaction(ctx, String(a[0]), String(a[1] ?? ''));
      return;
    case 'group.clout':
      shiftClout(ctx, String(a[0]), num(1));
      return;
    case 'group.approval': {
      const g = groupById(ctx, String(a[0]));
      if (g) g.approval = clamp(g.approval + num(1), -100, 100);
      return;
    }
    case 'party.found': {
      const target = s.states[String(a[0])];
      const spec = (a[1] ?? {}) as { name?: string; short?: string; ideology?: Ideology; base?: Partial<Record<GroupType, number>> };
      if (!target?.politics || !spec.name || !spec.ideology) return;
      const p = newParty(ctx, String(a[0]), { name: spec.name, short: spec.short, ideology: spec.ideology, base: spec.base });
      if (target.parliament) target.parliament.seats[p.id] = target.parliament.seats[p.id] ?? 0;
      ctx.s.stats.partiesFounded = (ctx.s.stats.partiesFounded ?? 0) + 1;
      ctx.chronicle('news', [String(a[0])], `${target.name}: nasce o ${p.name}.`, { party: p.id }, 2);
      return;
    }
    case 'party.rename': {
      const p = partyById(ctx, String(a[0]));
      if (p && typeof a[1] === 'string' && a[1].trim()) {
        p.name = a[1].slice(0, 60);
        p.short = p.name.replace(/^Partido /, '');
      }
      return;
    }
    case 'party.trust': {
      const p = partyById(ctx, String(a[0]));
      if (p) p.trust = clamp(p.trust + num(1), 0, 100);
      return;
    }
    case 'state.flag': {
      const st = s.states[String(a[0])];
      if (st && parseFlagSpec(String(a[1]))) st.flagSpec = String(a[1]).trim().toLowerCase();
      return;
    }
    case 'state.rename': {
      const st = s.states[String(a[0])];
      const name = String(a[1] ?? '').trim();
      if (!st || !name) return;
      st.name = name.slice(0, 60);
      const short = String(a[2] ?? '').trim();
      if (short) st.shortName = short.slice(0, 30);
      st.flags.renamed = ctx.turn;
      return;
    }
    case 'party.dissolve': {
      const pid = String(a[0]);
      dissolveParty(ctx, pid.split('.')[0], pid, opts.label ?? 'fusão e colapso');
      return;
    }
    case 'movement.strength': {
      const m = s.movements[String(a[0])];
      if (m && !m.dead) m.strength = clamp(m.strength + num(1), 0, 100);
      return;
    }
    case 'movement.radicalism': {
      const m = s.movements[String(a[0])];
      if (m && !m.dead) m.radicalism = clamp(m.radicalism + num(1), 0, 100);
      return;
    }
    case 'movement.target': {
      const m = s.movements[String(a[0])];
      if (m && !m.dead) (m.mods ??= []).push({ value: num(1), until: ctx.turn + Math.round(num(2)), why: opts.label ?? 'evento' });
      return;
    }
    case 'movement.rise': {
      // spec 0.7.0 chn-3: a rising that history did not wait for (the Taiping in 1851)
      const stateId = String(a[0]);
      const st = s.states[stateId];
      if (!st || !ctx.exists(stateId) || ctx.atWar(stateId)) return;
      const m = st.movements
        .map((x) => s.movements[x])
        .filter((x) => x && !x.dead && x.kind === a[1])
        .sort((x, y) => y.strength - x.strength || (x.id < y.id ? -1 : 1))[0];
      if (m) startCivilWar(ctx, stateId, m.id);
      return;
    }
    case 'movement.spawn': {
      const stateId = String(a[0]);
      const target = s.states[stateId];
      if (!target || !ctx.exists(stateId)) return;
      const kind = a[1] as MovementKind;
      const culture = (a[2] as string | null) ?? undefined;
      const existing = target.movements.map((m) => s.movements[m]).find((m) => m && !m.dead && m.kind === kind && m.culture === culture);
      if (existing) {
        existing.strength = clamp(existing.strength + num(4) / 2, 0, 100);
        return;
      }
      const id = `${stateId}.${kind}_${ctx.turn}_${s.meta.nextUid++}`;
      s.movements[id] = {
        id,
        state: stateId,
        name: typeof a[5] === 'string' && a[5] ? a[5] : movementName(kind, culture, ctx),
        kind,
        culture,
        goal: a[3] as MovementGoal,
        strength: clamp(num(4), 0, 100),
        radicalism: 30,
        // spec 0.7.0 chn-3: a rising may name where it is strong (the Taiping in the south)
        supportProvinces: (Array.isArray(a[6]) && (a[6] as string[]).some((p) => s.provinces[p]?.owner === stateId)
          ? (a[6] as string[]).filter((p) => s.provinces[p]?.owner === stateId)
          : ctx.provincesOf(stateId).filter((p) => !culture || (s.provinces[p].cultures[culture] ?? 0) > 0.2)
        ).slice(0, 12),
      };
      target.movements.push(id);
      return;
    }
    case 'character.spawn': {
      const spec = a[0] as Record<string, unknown>;
      const id = String(spec.id);
      if (s.characters[id]) return;
      const stateId = String(spec.state);
      const target = s.states[stateId];
      if (!target) return;
      const c = generateCharacter(ctx, {
        id,
        state: stateId,
        role: (spec.role as never) ?? 'none',
        culture: (spec.culture as string) ?? target.primaryCulture,
        religion: (spec.religion as string) ?? target.stateReligion,
        ideology: (spec.ideology as Ideology) ?? target.rulingIdeology,
        minAge: typeof spec.age === 'number' ? spec.age : 35,
        maxAge: typeof spec.age === 'number' ? spec.age : 55,
        name: String(spec.name),
        traits: Array.isArray(spec.traits) ? (spec.traits as string[]) : undefined,
        persona: typeof spec.persona === 'string' ? spec.persona : undefined,
      });
      if (!s.director.introducedCharacters.includes(c.id)) s.director.introducedCharacters.push(c.id);
      return;
    }
    case 'character.trait': {
      const c = s.characters[String(a[0])];
      if (!c) return;
      const t = String(a[2]);
      if (a[1] === 'add' && !c.traits.includes(t)) c.traits.push(t);
      if (a[1] === 'remove') c.traits = c.traits.filter((x) => x !== t);
      return;
    }
    case 'character.role': {
      const c = s.characters[String(a[0])];
      if (c && !c.died) {
        const cs = s.states[c.state];
        // a ruler leaves the throne only by succession (state.setRuler, death), never by a change of role
        if (cs && cs.ruler === c.id) return;
        c.role = a[1] as never;
        if (cs) {
          // spec 0.5.0 evt-5: whoever loses an office leaves it, and the office is filled at once
          if (cs.headOfGovernment === c.id && a[1] !== 'head_of_government') {
            cs.headOfGovernment = undefined;
            appointSubstitute(ctx, c.state, 'head_of_government', c.name);
          }
          if (cs.foreignMinister === c.id && a[1] !== 'foreign_minister') {
            cs.foreignMinister = undefined;
            appointSubstitute(ctx, c.state, 'foreign_minister', c.name);
          }
          if (cs.heir === c.id && a[1] !== 'heir') cs.heir = undefined;
          if (a[1] !== 'general') cs.army.generals = cs.army.generals.filter((g) => g !== c.id);
          if (a[1] === 'head_of_government') {
            const old = cs.headOfGovernment ? s.characters[cs.headOfGovernment] : undefined;
            if (old && old.id !== c.id && !old.died) old.role = 'minister';
            cs.headOfGovernment = c.id;
          }
          if (a[1] === 'foreign_minister') {
            const old = cs.foreignMinister ? s.characters[cs.foreignMinister] : undefined;
            if (old && old.id !== c.id && !old.died) old.role = 'minister';
            cs.foreignMinister = c.id;
          }
          if (a[1] === 'general' && !cs.army.generals.includes(c.id)) cs.army.generals.push(c.id);
        }
      }
      return;
    }
    case 'character.kill': {
      const c = s.characters[String(a[0])];
      if (!c || c.died) return;
      if (opts.source === 'director' && c.health >= 30) return; // docs/04 § 7.2
      killCharacter(ctx, c.id);
      return;
    }
    case 'character.opinion': {
      const c = s.characters[String(a[0])];
      if (c) c.opinionOf[String(a[1])] = clamp((c.opinionOf[String(a[1])] ?? 0) + num(2), -100, 100);
      return;
    }
    case 'diplo.grantCb':
      grantCb(ctx, String(a[0]), String(a[1]), (normalizeCbType(a[2]) ?? 'director') as CasusBelliType, num(3) || 24);
      return;
    case 'diplo.treaty':
      addTreaty(ctx, a[2] as TreatyType, [String(a[0]), String(a[1])], num(3) > 0 ? addMonths(ctx.date, num(3)) : undefined);
      return;
    case 'diplo.breakTreaty':
      breakTreaty(ctx, String(a[0]), String(a[1]), a[2] as TreatyType);
      return;
    case 'diplo.convokeCrisis': {
      const members = (a[2] as string[]).map((m) => String(bind(m, b)));
      if (a[0] === 'oriental_crisis') convokeCongress(ctx, { topic: String(a[1]), members, convokedBy: scope, kind: 'oriental_crisis' });
      // spec 0.10.0 cri-7: every crisis kind opens a ladder between the first two named (the oriental one: Russia and
      // the Ottomans, with its congress already called)
      openScriptedCrisis(ctx, String(a[0]) as 'oriental_crisis', a[0] === 'oriental_crisis' ? 'RUS' : members[0], a[0] === 'oriental_crisis' ? 'OTT' : members[1]);
      return;
    }
    case 'diplo.convokeCongress': {
      // spec 0.5.0 usr-1: a congress with substance (a live war, a treaty under revision); scripts may still gather
      // the concert on a question of their own, whose only proposal is to reaffirm it
      const topic = String(a[0]);
      const members = (a[1] as string[]).map((m) => String(bind(m, b)));
      const o = (a[2] ?? {}) as { war?: string; subject?: string };
      const plan = congressPlan(ctx, topic, members, scope, { war: o.war, subject: o.subject ? String(bind(o.subject, b)) : undefined });
      if ('kind' in plan) convokePlanned(ctx, plan, scope, members);
      else if (opts.source === 'scripted') convokeCongress(ctx, { topic, members, convokedBy: scope, kind: 'generic' });
      else ctx.chronicle('news', [scope], `As potências não se reúnem sobre "${topic}": ${plan.why}.`, { congress: 'none' }, 1, opts.source === 'fallback');
      return;
    }
    case 'diplo.mediate': {
      const x = String(a[0]);
      const y = String(a[1]);
      if (!mediate(ctx, scope, x, y)) ctx.chronicle('news', [scope], `Não há mais o que mediar entre ${ctx.stateName(x)} e ${ctx.stateName(y)}.`, {}, 1, opts.source === 'fallback');
      return;
    }
    case 'colony.release': {
      const p = prov(0);
      if (!p || p.owner !== scope) return;
      const native = releaseTarget(ctx, p.id);
      if (!native) return;
      const from = p.owner;
      transferProvince(ctx, p.id, native);
      p.controller = native;
      ctx.chronicle('colony', [from], `${ctx.stateName(from)} abandona ${p.name}, que volta aos povos da região.`, { province: p.id }, 2);
      return;
    }
    case 'diplo.cohesion':
      addCohesion(ctx, String(a[0]), num(1));
      return;
    case 'diplo.declareWar': {
      const from = String(a[0]);
      const to = String(a[1]);
      if (ctx.exists(from) && ctx.exists(to) && from !== to && !ctx.atWarWith(from, to))
        declareWar(ctx, from, to, { kind: (normalizeWarGoal(a[2]) ?? 'humiliate') as WarGoalKind, by: from, target: to }, 'director');
      return;
    }
    case 'exterior.colonyValue': {
      const c = s.exterior.colonies[String(a[0])];
      if (c) c.value = Math.max(0, c.value + num(1));
      return;
    }
    case 'exterior.power': {
      const p = s.exterior.powers[String(a[0])];
      if (p) p.attitude[String(a[1])] = clamp((p.attitude[String(a[1])] ?? 0) + num(2), -100, 100);
      return;
    }
    // spec 0.30.0 MIN-5: narrative hooks into the power structures (the engine keeps every rule)
    case 'localgov.relation': {
      const p = prov(0);
      const lg = p ? localGovOf(ctx, p.owner, subregionOf(ctx, String(a[0]))) : undefined;
      if (lg) {
        lg.relCenter = clamp(lg.relCenter + num(1), -100, 100);
        lg.relPop = clamp(lg.relPop + num(2), -100, 100);
      }
      return;
    }
    case 'localgov.siege': {
      const p = prov(0);
      if (p) setSiege(ctx, p.owner, subregionOf(ctx, String(a[0])), true);
      return;
    }
    case 'trade.factor': {
      const who = String(a[0]);
      const region = String(a[1]);
      if (ctx.exists(who) && ctx.content.tradeRegions.some((r) => r.id === region))
        ctx.s.power.trade.boosts.push({ by: who, region, force: num(2), until: ctx.turn + Math.max(1, Math.round(num(3))) });
      return;
    }
    case 'trade.tariffWar':
      setTariffWar(ctx, String(a[0]), String(a[1]), true);
      return;
    case 'ambition.partition':
      partitionArea(ctx, { scale: String(a[0]) as AreaScale, id: String(a[1]) }, opts.label ?? 'decisão de congresso');
      return;
    case 'ambition.neutralize':
      neutralizeArea(ctx, { scale: String(a[0]) as AreaScale, id: String(a[1]) }, opts.label ?? 'decisão de congresso');
      return;
    case 'ambition.renounce':
      imposeRenunciation(ctx, String(a[0]), { scale: String(a[1]) as AreaScale, id: String(a[2]) }, `renúncia imposta: ${opts.label ?? 'congresso'}`);
      return;
    case 'ambition.declare': {
      const spec = (a[1] ?? {}) as { field?: string; area?: { scale?: string; id?: string }; variant?: string };
      if (spec.field && spec.area?.scale && spec.area.id)
        declareAmbition(ctx, String(a[0]), spec.field as AmbitionField, { scale: spec.area.scale as AreaScale, id: spec.area.id }, spec.variant === 'keep' ? 'keep' : 'gain');
      return;
    }
    case 'event.schedule': {
      const key = `sched:${String(a[0])}:${scope}`;
      s.worldFlags[key] = ctx.turn + Math.max(1, num(1));
      return;
    }
    // spec 0.17.0 evi-8: generic internal politics on the target state
    case 'politics.grudge':
    case 'politics.approval': {
      for (const g of st?.politics?.groups ?? []) {
        if (g.type !== String(a[0]) || g.banned) continue;
        if (name === 'politics.grudge') addGrudge(ctx, g, num(1), opts.label ?? 'acontecimento');
        else g.approval = clamp(g.approval + num(1), -100, 100);
      }
      return;
    }
    case 'politics.cohesion':
    case 'politics.trust':
    case 'politics.loyalty': {
      const cab = st?.parliament?.cabinet ?? [];
      for (const p of st?.politics?.parties ?? []) {
        if (p.banned || (String(a[0]) === 'lead' && p.id !== cab[0])) continue;
        if (name === 'politics.cohesion') p.cohesion = clamp((p.cohesion ?? 70) + num(1), 0, 100);
        else if (name === 'politics.trust') p.trust = clamp(p.trust + num(1), 0, 100);
        else p.loyalty = clamp((p.loyalty ?? 50) + num(1), 0, 100);
      }
      return;
    }
    case 'chronicle.note':
      ctx.chronicle('news', [scope], String(a[0]), {}, 1, opts.source === 'fallback');
      return;
    case 'province.settle': {
      // spec 0.12.0 dsl-2: people of a state's culture move from its core provinces to a province
      const from = String(a[0]);
      const pid = ctx.resolveProvince(String(a[1]));
      if (ctx.exists(from) && s.provinces[pid]) settlePeople(ctx, from, pid, Math.max(0, num(2)));
      return;
    }
    case 'state.garrison': {
      // spec 0.12.0 dsl-3: the scope (the overlord) stations troops in its dependency
      const dep = s.states[String(a[0])];
      if (!st || !dep || dep.overlord !== scope) return;
      const size = Math.max(0, Math.round(((dep.garrison?.by === scope ? dep.garrison.size : 0) + num(1)) * 10) / 10);
      dep.garrison = size > 0 ? { by: scope, size } : undefined;
      return;
    }
    case 'state.satisfaction': {
      const dep = s.states[String(a[0])];
      if (dep?.overlord) dep.satisfaction = clamp((dep.satisfaction ?? 60) + num(1), 0, 100);
      return;
    }
    case 'bill.open': {
      // spec 0.11.0 pau-7: an opposition bill (or the Intervention's) — checked like any other, then debated
      const d = structuredClone(a[0]) as BillDraft;
      if (!st?.politics || checkDraft(ctx, scope, d)) return;
      openBill(ctx, scope, { draft: d, origin: opts.source === 'editor' ? 'intervention' : 'director', government: opts.source === 'editor' });
      return;
    }
    case 'bill.sway':
      swayBill(ctx, scope, String(a[0]), String(a[1]), num(2), opts.label ?? 'Acontecimento');
      return;
    case 'nation.form': {
      const who = String(a[1]);
      if (ctx.exists(who)) formNation(ctx, who, String(a[0]));
      return;
    }
    case 'state.release': {
      const from = String(a[1]);
      if (ctx.exists(from)) releaseNation(ctx, from, String(a[0]));
      return;
    }
    case 'state.annex': {
      const target = String(a[0]);
      const by = String(a[1]);
      if (ctx.exists(target) && ctx.exists(by)) {
        const tn = ctx.stateName(target);
        annexState(ctx, target, by);
        ctx.chronicle('nation.formed', [target, by], `${ctx.stateName(by)} anexa ${tn}.`, { target, by }, 3);
      }
      return;
    }
    default:
      return;
  }
}

/** the natives an overseas province goes back to when it is abandoned: the live native state of its region */
export function releaseTarget(ctx: Ctx, pid: string): StateId | undefined {
  const p = ctx.s.provinces[pid];
  if (!p) return undefined;
  const native = nativeOf(ctx, pid);
  // only land outside the owner's home area is a colony that can be given up (colonize.ts overseasProvinces)
  if (provinceDef(ctx, pid).area === homeArea(ctx, p.owner)) return undefined;
  if (!native || native === p.owner) return undefined;
  const st = ctx.s.states[native];
  return st && !st.dead && st.flags.native !== undefined ? native : undefined;
}

const OFFICE_PT: Record<string, string> = { head_of_government: 'a chefia do governo', foreign_minister: 'as relações exteriores' };
/** fills an office emptied by a dismissal (spec 0.5.0 evt-5) */
function appointSubstitute(ctx: Ctx, stateId: StateId, role: 'head_of_government' | 'foreign_minister', leaving: string): void {
  const st = ctx.s.states[stateId];
  if (!st || !ctx.exists(stateId)) return;
  const n = generateCharacter(ctx, { state: stateId, role, culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 40, maxAge: 66 });
  if (role === 'head_of_government') st.headOfGovernment = n.id;
  else st.foreignMinister = n.id;
  ctx.chronicle('regime.change', [stateId], `${leaving} deixa o cargo em ${st.name}; ${n.name} assume ${OFFICE_PT[role]}.`, { id: n.id, cabinet: true }, 1);
}

export function reformName(r: ReformId): string {
  return {
    suffrage: 'Sufrágio',
    press_freedom: 'Liberdade de imprensa',
    association: 'Direito de associação',
    serfdom_abolition: 'Abolição da servidão',
    religious_tolerance: 'Tolerância religiosa',
    public_education: 'Educação pública',
    labor_laws: 'Leis trabalhistas',
    foreign_policy: 'Política externa',
    conscription: 'Recrutamento',
    regional_autonomy: 'Autonomia regional',
    constitution: 'Constituição',
    immigration: 'Imigração',
    emigration: 'Emigração',
  }[r];
}

export function religionName(ctx: Ctx, id: string): string {
  return ctx.content.religions.find((r) => r.id === id)?.name.toLowerCase() ?? id;
}
export function cultureName(ctx: Ctx, id: string): string {
  return ctx.content.cultures.find((r) => r.id === id)?.name ?? id;
}

export function movementName(kind: MovementKind, culture: string | undefined, ctx: Ctx): string {
  const c = culture ? cultureName(ctx, culture).toLowerCase() : '';
  switch (kind) {
    case 'liberal':
      return 'Liberais';
    case 'nationalist':
      return c ? `Nacionalistas (${c})` : 'Nacionalistas';
    case 'socialist':
      return 'Socialistas';
    case 'reactionary':
      return 'Reacionários';
    case 'clerical':
      return 'Partido clerical';
    case 'separatist':
      return c ? `Separatistas (${c})` : 'Separatistas';
    case 'pan_national':
      return c ? `Pan-${c}s` : 'Pan-nacionalistas';
  }
}

void sortedIds;
