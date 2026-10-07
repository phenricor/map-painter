// Editor — "Intervenção divina" (docs/06 § 2). Every op passes integrity validation; invalid ops are refused with a reason.
import type { EditorOp, StateId } from '@mp/shared';
import { sortedIds, ERAS, TECH_AREAS, GOVERNMENTS, IDEOLOGIES, TREATY_TYPES, REFORM_IDS, MOVEMENT_KINDS, MOVEMENT_GOALS, TRAITS } from '@mp/shared';
import type { Ctx } from '../ctx';
import { transferProvince, createStateFromProvinces, annexState } from './territory';
import { setGovernment } from './politics';
import { killCharacter, generateCharacter } from './characters';
import { addTreaty } from './diplomacy';
import { concludePeace } from './war';
import { instantiate, deliverEvent } from './events';
import { applyEffect } from '../rules/effects';
import { GOVERNMENT_PT } from '../rules/describe';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const NUMBER_FIELDS = ['treasury', 'debt', 'stability', 'legitimacy', 'prestige', 'infamy', 'armySize', 'armyQuality', 'navyShips', 'techIndustry', 'techMilitary', 'techNaval', 'techAdmin'];
const isOneOf = (v: unknown, list: readonly string[]) => typeof v === 'string' && list.includes(v);

function live(ctx: Ctx, id: StateId): boolean {
  return ctx.exists(id);
}

/** Returns an error message, or null on success. Adds a narrated trigger for the Director. */
export function applyEditorOp(ctx: Ctx, op: EditorOp): string | null {
  const s = ctx.s;
  let diff = '';
  switch (op.op) {
    case 'transfer_province': {
      const p = s.provinces[op.province];
      if (!p) return 'Província inexistente';
      if (!s.states[op.to] || s.states[op.to].dead) return 'Estado de destino inexistente';
      const from = p.owner;
      transferProvince(ctx, op.province, op.to);
      if (op.controller && s.states[op.controller]) p.controller = op.controller;
      diff = `${p.name} passou de ${ctx.stateName(from)} para ${ctx.stateName(op.to)}`;
      break;
    }
    case 'state_religion': {
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!ctx.content.religions.some((r) => r.id === op.religion)) return 'Religião inexistente';
      applyEffect(['state.religion', op.religion], ctx, op.state, { $THIS: op.state }, { source: 'editor' });
      diff = `${ctx.stateName(op.state)} adotou a religião ${op.religion}`;
      break;
    }
    case 'province_religion':
    case 'province_culture': {
      const p = s.provinces[op.province];
      if (!p) return 'Província inexistente';
      const share = clamp(op.share, 0, 1);
      if (op.op === 'province_religion') {
        if (!ctx.content.religions.some((r) => r.id === op.religion)) return 'Religião inexistente';
        applyEffect(['province.convert', op.province, op.religion, share], ctx, p.owner, {}, { source: 'editor' });
      } else {
        if (!ctx.content.cultures.some((r) => r.id === op.culture)) return 'Cultura inexistente';
        applyEffect(['province.culture', op.province, op.culture, share], ctx, p.owner, {}, { source: 'editor' });
      }
      diff = `a população de ${p.name} mudou de composição`;
      break;
    }
    case 'government':
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.government, GOVERNMENTS)) return 'Governo inexistente';
      setGovernment(ctx, op.state, op.government, 'intervenção');
      diff = `${ctx.stateName(op.state)} tornou-se ${GOVERNMENT_PT[op.government]}`;
      break;
    case 'ideology':
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.ideology, IDEOLOGIES)) return 'Ideologia inexistente';
      s.states[op.state].rulingIdeology = op.ideology;
      diff = `${ctx.stateName(op.state)} passou a ser governado por ${op.ideology}s`;
      break;
    case 'set_ruler': {
      if (!live(ctx, op.state)) return 'Estado inexistente';
      const st = s.states[op.state];
      let cid = op.character;
      if (cid && (!s.characters[cid] || s.characters[cid].died)) return 'Personagem inexistente ou morto';
      if (!cid) {
        if (!op.name) return 'Informe um personagem ou um nome';
        cid = generateCharacter(ctx, { state: op.state, role: 'ruler', culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 30, maxAge: 55, name: op.name, traits: op.traits }).id;
      }
      applyEffect(['state.setRuler', cid], ctx, op.state, { $THIS: op.state }, { source: 'editor' });
      diff = `${s.characters[cid].name} passou a governar ${st.name}`;
      break;
    }
    case 'create_state': {
      if (!/^[A-Z]{3}$/.test(op.id) || (s.states[op.id] && !s.states[op.id].dead)) return 'Id inválido ou já usado (3 letras maiúsculas)';
      if (!op.provinces.length || op.provinces.some((p) => !s.provinces[p])) return 'Províncias inválidas';
      if (!ctx.content.cultures.some((c) => c.id === op.culture)) return 'Cultura inexistente';
      if (op.religion !== undefined && !ctx.content.religions.some((r) => r.id === op.religion)) return 'Religião inexistente';
      if (!isOneOf(op.government, GOVERNMENTS)) return 'Governo inexistente';
      const prevOwners = [...new Set(op.provinces.map((p) => s.provinces[p].owner))];
      const st = createStateFromProvinces(ctx, { id: op.id, name: op.name, adjective: op.name, color: op.color, provinces: op.provinces, culture: op.culture, religion: op.religion, government: op.government, ideology: 'nationalist', rulerName: op.rulerName, from: prevOwners[0] });
      if (!st) return 'Falha ao criar Estado';
      diff = `surgiu ${op.name} a partir de terras de ${prevOwners.map((o) => ctx.stateName(o)).join(', ')}`;
      break;
    }
    case 'dissolve_state': {
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!live(ctx, op.to) || op.to === op.state) return 'Destino inválido';
      const name = ctx.stateName(op.state);
      annexState(ctx, op.state, op.to);
      diff = `${name} foi dissolvido e absorvido por ${ctx.stateName(op.to)}`;
      break;
    }
    case 'treaty_add':
      if (!isOneOf(op.type, TREATY_TYPES)) return 'Tipo de tratado inexistente';
      if (op.members.length < 2 || op.members.some((m) => !live(ctx, m))) return 'Tratado precisa de Estados existentes';
      addTreaty(ctx, op.type, op.members);
      diff = `firmou-se ${op.type} entre ${op.members.map((m) => ctx.stateName(m)).join(', ')}`;
      break;
    case 'treaty_remove': {
      const t = s.diplomacy.treaties.find((x) => x.id === op.id);
      if (!t) return 'Tratado inexistente';
      s.diplomacy.treaties = s.diplomacy.treaties.filter((x) => x.id !== op.id);
      diff = `desfez-se o tratado ${t.name ?? t.type}`;
      break;
    }
    case 'numbers': {
      const st = s.states[op.state];
      if (!st || !live(ctx, op.state)) return 'Estado inexistente';
      const v = op.value;
      if (!Number.isFinite(v)) return 'Valor inválido';
      if (!NUMBER_FIELDS.includes(op.field)) return 'Campo inexistente';
      switch (op.field) {
        case 'treasury':
          st.treasury = v;
          break;
        case 'debt':
          st.debt = Math.max(0, v);
          break;
        case 'stability':
          st.stability = clamp(v, -100, 100);
          break;
        case 'legitimacy':
          st.legitimacy = clamp(v, 0, 100);
          break;
        case 'prestige':
          st.prestige = Math.max(0, v);
          break;
        case 'infamy':
          st.infamy = clamp(v, 0, 100);
          break;
        case 'armySize':
          st.army.size = Math.max(0, v);
          break;
        case 'armyQuality':
          st.army.quality = clamp(v, 0, 100);
          break;
        case 'navyShips':
          st.navy.ships = Math.max(0, Math.round(v));
          break;
        case 'techIndustry':
          st.tech.industry = clamp(v, 0.5, 7);
          break;
        case 'techMilitary':
          st.tech.military = clamp(v, 0.5, 7);
          break;
        case 'techNaval':
          st.tech.naval = clamp(v, 0.5, 7);
          break;
        case 'techAdmin':
          st.tech.admin = clamp(v, 0.5, 7);
          break;
      }
      diff = `${ctx.stateName(op.state)}: ${op.field} ajustado para ${v}`;
      break;
    }
    case 'kill_character': {
      const c = s.characters[op.character];
      if (!c || c.died) return 'Personagem inexistente ou já morto';
      killCharacter(ctx, op.character, 'morre subitamente');
      diff = `morreu ${c.name}`;
      break;
    }
    case 'character_trait': {
      const c = s.characters[op.character];
      if (!c) return 'Personagem inexistente';
      if (!isOneOf(op.trait, TRAITS)) return 'Traço inexistente';
      if (op.add && !c.traits.includes(op.trait)) c.traits.push(op.trait);
      if (!op.add) c.traits = c.traits.filter((t) => t !== op.trait);
      diff = `${c.name} mudou de temperamento`;
      break;
    }
    case 'force_peace': {
      const w = s.wars[op.war];
      if (!w) return 'Guerra inexistente';
      concludePeace(ctx, w, [{ kind: 'white_peace' }], 'none');
      diff = `terminou a ${w.name.toLowerCase()}`;
      break;
    }
    case 'force_event': {
      const def = ctx.content.events.find((e) => e.id === op.eventId);
      if (!def) return 'Evento inexistente';
      const target = op.target ?? (def.target === '$ANY' ? ctx.player : def.target);
      if (!live(ctx, target)) return 'Alvo inexistente';
      deliverEvent(ctx, instantiate(ctx, def, target, 'scripted'));
      s.firedEvents[def.id] = ctx.turn;
      diff = `aconteceu: ${def.title}`;
      break;
    }
    case 'advance_era': {
      if (op.area !== undefined && !isOneOf(op.area, TECH_AREAS)) return 'Área inexistente';
      const areas = op.area ? [op.area] : TECH_AREAS;
      for (const id of ctx.liveStates()) for (const a of areas) s.states[id].tech[a] = Math.min(ERAS.length, s.states[id].tech[a] + 1);
      diff = `o progresso técnico deu um salto (${op.area ?? 'todas as áreas'})`;
      break;
    }
    case 'reform': {
      const st = s.states[op.state];
      if (!st || !live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.reform, REFORM_IDS)) return 'Reforma inexistente';
      if (!Number.isFinite(op.level)) return 'Nível inválido';
      st.reforms[op.reform] = clamp(Math.round(op.level), 0, 3);
      diff = `${st.name}: reforma ${op.reform} no nível ${st.reforms[op.reform]}`;
      break;
    }
    case 'movement_strength': {
      const m = s.movements[op.movement];
      if (!m || m.dead) return 'Movimento inexistente';
      if (!Number.isFinite(op.strength)) return 'Valor inválido';
      m.strength = clamp(op.strength, 0, 100);
      diff = `${m.name} em ${ctx.stateName(m.state)} tem agora força ${m.strength}`;
      break;
    }
    case 'movement_create': {
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.kind, MOVEMENT_KINDS) || !isOneOf(op.goal, MOVEMENT_GOALS)) return 'Tipo ou objetivo de movimento inexistente';
      if (op.culture !== undefined && !ctx.content.cultures.some((c) => c.id === op.culture)) return 'Cultura inexistente';
      if (!Number.isFinite(op.strength)) return 'Valor inválido';
      applyEffect(['movement.spawn', op.state, op.kind, op.culture ?? null, op.goal, op.strength], ctx, op.state, {}, { source: 'editor' });
      diff = `surgiu um movimento ${op.kind} em ${ctx.stateName(op.state)}`;
      break;
    }
    default:
      return 'Operação desconhecida';
  }
  integrityCheck(ctx);
  ctx.chronicle('editor.intervention', [ctx.player], diff.charAt(0).toUpperCase() + diff.slice(1) + '.', { op }, 2);
  // with the LLM on, the narrated retcon (director.retcon) is the Director's reaction; offline, the fallback reacts
  if (s.worldFlags.llm_available === undefined) s.director.pendingTriggers.unshift({ kind: 'editor', turn: ctx.turn, detail: diff });
  return null;
}

/** Integrity invariants (docs/06 § 2): no province without owner; no live state without capital. */
export function integrityCheck(ctx: Ctx): string[] {
  const problems: string[] = [];
  for (const pid of sortedIds(ctx.s.provinces)) {
    const p = ctx.s.provinces[pid];
    if (!ctx.s.states[p.owner]) problems.push(`${pid} sem dono válido`);
  }
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier !== 'insurgent' && ctx.s.provinces[st.capital]?.owner !== id) problems.push(`${id} sem capital`);
  }
  return problems;
}
