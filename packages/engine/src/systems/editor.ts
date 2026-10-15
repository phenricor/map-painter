// Editor — "Intervenção divina" (docs/06 § 2). Every op passes integrity validation; invalid ops are refused with a reason.
import { makeCommitment } from './commitments';
import { parseFlagSpec } from './identity';
import type { EditorOp, StateId } from '@mp/shared';
import { sortedIds, ERAS, TECH_AREAS, GOVERNMENTS, IDEOLOGIES, TREATY_TYPES, REFORM_IDS, MOVEMENT_KINDS, MOVEMENT_GOALS, TRAITS, LAW_IDS, GROUP_TYPES } from '@mp/shared';
import { dissolveParty, groupById, lawLevelName, lawMax, lawMin, lawName, newParty, partyById, partyLabel, setBanned, setLaw, shiftClout, splitGroup, transformGroup } from './factions';
import { cabinetName, formCabinet, holdElection } from './parliament';
import type { Ctx } from '../ctx';
import { checkDraft, findBill, openBill, swayBill } from './bills';
import { transferProvince, createStateFromProvinces, annexState } from './territory';
import { findSubregion, subregionName, subregionProvinces } from './regions';
import { dissolveMovement, setGovernment } from './politics';
import { killCharacter, generateCharacter } from './characters';
import { addTreaty, endBond } from './diplomacy';
import { applyBlocOp } from './bloc-editor';
import { syncBlocs } from './blocs';
import { concludePeace } from './war';
import { AREA_PT, addCohesion, cohesionOf } from './congress';
import { instantiate, deliverEvent } from './events';
import { applyEffect, reformName, religionName } from '../rules/effects';
import { GOVERNMENT_PT, IDEOLOGY_PT, MOVEMENT_KIND_PT, TECH_AREA_PT, TREATY_PT } from '../rules/describe';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** spec 0.5.0 evt-14: the Chronicle never shows an internal id */
const FIELD_PT: Record<string, string> = {
  treasury: 'tesouro',
  debt: 'dívida',
  stability: 'estabilidade',
  legitimacy: 'legitimidade',
  prestige: 'prestígio',
  infamy: 'infâmia',
  armySize: 'exército (mil homens)',
  armyQuality: 'qualidade do exército',
  navyShips: 'navios',
  techIndustry: 'tecnologia de indústria',
  techMilitary: 'tecnologia militar',
  techNaval: 'tecnologia naval',
  techAdmin: 'tecnologia de administração',
};
/** the editor operations in words, for previews and refusals */
export const EDITOR_OP_PT: Record<string, string> = {
  transfer_province: 'transferir província',
  transfer_region: 'ceder região',
  payment: 'pagamento',
  state_religion: 'religião oficial',
  province_religion: 'religião da província',
  province_culture: 'cultura da província',
  government: 'forma de governo',
  ideology: 'orientação do governo',
  set_ruler: 'novo governante',
  create_state: 'criar Estado',
  dissolve_state: 'dissolver Estado',
  treaty_add: 'firmar tratado',
  treaty_remove: 'desfazer tratado',
  treaty_leave: 'sair de um tratado',
  treaty_rename: 'nome de tratado',
  independence: 'independência',
  relations: 'relações',
  numbers: 'ajustar números',
  kill_character: 'morte de personagem',
  character_trait: 'temperamento de personagem',
  force_peace: 'impor a paz',
  concert_cohesion: 'coesão do concerto',
  force_event: 'provocar evento',
  advance_era: 'salto técnico',
  reform: 'reforma',
  movement_strength: 'força de movimento',
  movement_create: 'criar movimento',
  law: 'lei',
  group_set: 'grupo de interesse',
  group_create: 'criar grupo',
  group_remove: 'extinguir grupo',
  party_set: 'partido',
  party_create: 'fundar partido',
  party_remove: 'extinguir partido',
  state_identity: 'nome e bandeira',
  seats: 'cadeiras na câmara',
  cabinet: 'gabinete',
  election: 'eleições',
  bill_open: 'abrir pauta',
  bill_sway: 'mexer votos numa pauta',
  bill_close: 'encerrar pauta',
  demand: 'exigência do governo',
  pledge: 'compromisso',
  bloc_create: 'criar bloco',
  bloc_dissolve: 'desfazer bloco',
  bloc_join: 'entrar em bloco',
  bloc_leave: 'sair de bloco',
  bloc_rename: 'nome de bloco',
  bloc_leader: 'líder de bloco',
  bloc_rung: 'degrau no império',
  bloc_cohesion: 'coesão de bloco',
  bloc_agenda: 'agenda de bloco',
  release_dominion: 'conceder domínio',
  commitment_add: 'compromisso entre Estados',
  commitment_remove: 'desfazer compromisso',
};
const NUMBER_FIELDS = ['treasury', 'debt', 'stability', 'legitimacy', 'prestige', 'infamy', 'armySize', 'armyQuality', 'navyShips', 'techIndustry', 'techMilitary', 'techNaval', 'techAdmin'];
const isOneOf = (v: unknown, list: readonly string[]) => typeof v === 'string' && list.includes(v);

function live(ctx: Ctx, id: StateId): boolean {
  return ctx.exists(id);
}

/** Returns an error message, or null on success. Adds a narrated trigger for the Director. */
export function applyEditorOp(ctx: Ctx, op: EditorOp): string | null {
  const s = ctx.s;
  let diff = '';
  let post: (() => string | null) | undefined;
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
    case 'transfer_region': {
      if (!s.states[op.to] || s.states[op.to].dead) return 'Estado de destino inexistente';
      if (op.from && !s.states[op.from]) return 'Estado de origem inexistente';
      const region = findSubregion(ctx, op.region);
      if (!region) return `Região inexistente: ${op.region}`;
      const provs = subregionProvinces(ctx, region).filter((p) => s.provinces[p] && s.provinces[p].owner !== op.to && (!op.from || s.provinces[p].owner === op.from));
      if (!provs.length) return `${subregionName(ctx, region)}: nenhuma província a ceder${op.from ? ` de ${ctx.stateName(op.from)}` : ''}`;
      const from = op.from ?? s.provinces[provs[0]].owner;
      for (const p of provs) transferProvince(ctx, p, op.to);
      diff = `${subregionName(ctx, region)} (${provs.length} província${provs.length > 1 ? 's' : ''}) passou de ${ctx.stateName(from)} para ${ctx.stateName(op.to)}`;
      post = () => (provs.some((p) => s.provinces[p].owner !== op.to) ? 'a região não mudou de dono' : null);
      break;
    }
    case 'payment': {
      if (!live(ctx, op.from) || !live(ctx, op.to)) return 'Estado inexistente';
      if (!(op.amount > 0) || !Number.isFinite(op.amount)) return 'Valor inválido';
      if (op.from === op.to) return 'Pagamento para si mesmo';
      s.states[op.from].treasury -= op.amount;
      s.states[op.to].treasury += op.amount;
      diff = `${ctx.stateName(op.from)} pagou ${Math.round(op.amount)} a ${ctx.stateName(op.to)}`;
      break;
    }
    case 'state_religion': {
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!ctx.content.religions.some((r) => r.id === op.religion)) return 'Religião inexistente';
      applyEffect(['state.religion', op.religion], ctx, op.state, { $THIS: op.state }, { source: 'editor' });
      diff = `${ctx.stateName(op.state)} adotou a religião ${religionName(ctx, op.religion)}`;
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
      diff = `${ctx.stateName(op.state)} passou a ter um governo de orientação ${IDEOLOGY_PT[op.ideology] ?? op.ideology}`;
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
      {
        const name = typeof op.name === 'string' && op.name.trim() ? op.name.trim().slice(0, 60) : undefined;
        const t = addTreaty(ctx, op.type, op.members, undefined, name);
        // a multilateral treaty joined (not created) keeps its members; the name still applies
        if (t && name) t.name = name;
        diff = `firmou-se ${name ? `o tratado "${name}", de ${TREATY_PT[op.type] ?? op.type},` : `um tratado de ${TREATY_PT[op.type] ?? op.type}`} entre ${op.members.map((m) => ctx.stateName(m)).join(', ')}`;
      }
      break;
    case 'treaty_rename': {
      const t = s.diplomacy.treaties.find((x) => x.id === op.id);
      if (!t) return 'Tratado inexistente';
      const name = typeof op.name === 'string' ? op.name.trim().slice(0, 60) : '';
      if (!name) return 'Nome vazio';
      const before = treatyWords(ctx, t);
      t.name = name;
      diff = `${before.charAt(0).toLowerCase() + before.slice(1)} passa a se chamar "${name}"`;
      break;
    }
    case 'treaty_remove': {
      const t = s.diplomacy.treaties.find((x) => x.id === op.id);
      if (!t) return 'Tratado inexistente';
      s.diplomacy.treaties = s.diplomacy.treaties.filter((x) => x.id !== op.id);
      ctx.treatiesChanged();
      // a vassalage or personal union ends the bond itself, not only its record (spec 0.5.0 bug-3)
      if ((t.type === 'vassalage' || t.type === 'personal_union') && t.members.length === 2) endBond(ctx, t.members[0], t.members[1]);
      // 0.17.6: likewise a sphere: the protected state leaves it
      if (t.type === 'sphere' && t.members.length === 2 && s.states[t.members[1]]?.sphereOf === t.members[0]) s.states[t.members[1]].sphereOf = undefined;
      diff = `desfez-se ${treatyWords(ctx, t)}`;
      break;
    }
    case 'treaty_leave': {
      const t = s.diplomacy.treaties.find((x) => x.id === op.id);
      if (!t) return 'Tratado inexistente';
      if (!t.members.includes(op.state)) return `${ctx.stateName(op.state)} não faz parte desse tratado`;
      const before = treatyWords(ctx, t);
      if (t.members.length <= 2) {
        s.diplomacy.treaties = s.diplomacy.treaties.filter((x) => x.id !== op.id);
        if (t.type === 'vassalage' || t.type === 'personal_union') endBond(ctx, t.members[0], t.members[1]);
      } else {
        const members = t.members.filter((m) => m !== op.state);
        const leader = t.leader === op.state ? members.slice().sort((x, y) => ctx.industryTotal(y) - ctx.industryTotal(x) || (x < y ? -1 : 1))[0] : t.leader;
        s.diplomacy.treaties = s.diplomacy.treaties.map((x) => (x.id === op.id ? { ...x, members, leader } : x));
      }
      ctx.treatiesChanged();
      diff = `${ctx.stateName(op.state)} deixa ${before}`;
      break;
    }
    case 'independence': {
      const st = s.states[op.state];
      if (!st || !live(ctx, op.state)) return 'Estado inexistente';
      if (!st.overlord) return `${st.name} já é independente`;
      const o = st.overlord;
      endBond(ctx, o, op.state);
      diff = `${st.name} deixa de ser vassalo de ${ctx.stateName(o)}`;
      break;
    }
    case 'relations': {
      if (!live(ctx, op.a) || !live(ctx, op.b) || op.a === op.b) return 'Relações precisam de dois Estados existentes';
      if (typeof op.value !== 'number' || !Number.isFinite(op.value)) return 'Valor inválido';
      ctx.setRelation(op.a, op.b, clamp(Math.round(op.value), -100, 100));
      diff = `as relações entre ${ctx.stateName(op.a)} e ${ctx.stateName(op.b)} passam a ${clamp(Math.round(op.value), -100, 100)}`;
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
      diff = `${ctx.stateName(op.state)}: ${FIELD_PT[op.field] ?? op.field} passa a ${v}`;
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
    case 'concert_cohesion': {
      if (!AREA_PT[op.area]) return 'Área desconhecida';
      if (!(op.value >= 0 && op.value <= 100)) return 'Coesão fora de 0–100';
      const before = Math.round(cohesionOf(ctx, op.area));
      addCohesion(ctx, op.area, op.value - cohesionOf(ctx, op.area));
      diff = `coesão do concerto (${AREA_PT[op.area]}) ${before} → ${Math.round(cohesionOf(ctx, op.area))}`;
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
      diff = `o progresso técnico deu um salto (${op.area ? TECH_AREA_PT[op.area] ?? op.area : 'todas as áreas'})`;
      break;
    }
    case 'reform': {
      const st = s.states[op.state];
      if (!st || !live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.reform, REFORM_IDS)) return 'Reforma inexistente';
      if (!Number.isFinite(op.level)) return 'Nível inválido';
      st.reforms[op.reform] = clamp(Math.round(op.level), lawMin(op.reform), lawMax(op.reform));
      diff = `${st.name}: ${reformName(op.reform).toLowerCase()} no nível ${st.reforms[op.reform]}`;
      break;
    }
    case 'movement_strength': {
      const m = s.movements[op.movement];
      if (!m || m.dead) return 'Movimento inexistente';
      if (!Number.isFinite(op.strength)) return 'Valor inválido';
      m.strength = clamp(op.strength, 0, 100);
      diff = `${m.name} em ${ctx.stateName(m.state)} tem agora força ${m.strength}`;
      // below the dispersal line the movement is gone now, not after a year of weakness (spec 0.5.0 bug-1)
      if (m.strength < ctx.bal.politics.movementDissolveBelow) {
        dissolveMovement(ctx, m, `${m.name}: o movimento se dispersa em ${ctx.stateName(m.state)}.`);
        diff = `${m.name} em ${ctx.stateName(m.state)} se dispersa`;
      }
      break;
    }
    case 'movement_create': {
      if (!live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.kind, MOVEMENT_KINDS) || !isOneOf(op.goal, MOVEMENT_GOALS)) return 'Tipo ou objetivo de movimento inexistente';
      if (op.culture !== undefined && !ctx.content.cultures.some((c) => c.id === op.culture)) return 'Cultura inexistente';
      if (!Number.isFinite(op.strength)) return 'Valor inválido';
      applyEffect(['movement.spawn', op.state, op.kind, op.culture ?? null, op.goal, op.strength], ctx, op.state, {}, { source: 'editor' });
      diff = `surgiu um movimento ${MOVEMENT_KIND_PT[op.kind] ?? op.kind} em ${ctx.stateName(op.state)}`;
      break;
    }
    // ---------------------------------------------------------------- internal politics (docs/03 § 3.7.8)
    case 'law': {
      const st = s.states[op.state];
      if (!st || !live(ctx, op.state)) return 'Estado inexistente';
      if (!isOneOf(op.law, LAW_IDS)) return 'Lei inexistente';
      if (!Number.isFinite(op.level)) return 'Nível inválido';
      const lvl = clamp(Math.round(op.level), lawMin(op.law), lawMax(op.law));
      if (st.politics) setLaw(ctx, op.state, op.law, lvl, 'intervenção');
      else if (op.law === 'tariff') st.tariffLevel = (['low', 'medium', 'high'] as const)[lvl];
      else st.reforms[op.law] = lvl;
      diff = `${st.name}: ${lawName(op.law).toLowerCase()} em ${lawLevelName(op.law, lvl)}`;
      break;
    }
    case 'group_set': {
      const st = s.states[op.state];
      const g = st?.politics?.groups.find((x) => x.id === op.group);
      if (!st || !g) return 'Grupo inexistente';
      if (op.name !== undefined || op.ideals !== undefined || op.declining !== undefined) transformGroup(ctx, g.id, { name: op.name, ideals: op.ideals, declining: op.declining });
      if (op.clout !== undefined) {
        if (!Number.isFinite(op.clout)) return 'Influência inválida';
        shiftClout(ctx, g.id, clamp(op.clout, 0, 100) - g.clout);
      }
      if (op.approval !== undefined) {
        if (!Number.isFinite(op.approval)) return 'Aprovação inválida';
        g.approval = clamp(op.approval, -100, 100);
      }
      if (op.banned !== undefined) setBanned(ctx, op.state, { group: g.id }, op.banned, true);
      if (op.leaderName) g.leader = generateCharacter(ctx, { state: op.state, role: 'none', name: op.leaderName.slice(0, 60), culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 35, maxAge: 65 }).id;
      diff = `${st.name}: ${g.name} (influência ${Math.round(g.clout)}, aprovação ${Math.round(g.approval)}${g.banned ? ', banidos' : ''})`;
      break;
    }
    case 'group_create': {
      const st = s.states[op.state];
      if (!st?.politics) return 'Estado sem vida política';
      if (!isOneOf(op.type, GROUP_TYPES)) return 'Tipo de grupo inexistente';
      if (typeof op.name !== 'string' || !op.name.trim()) return 'Grupo sem nome';
      const base = st.politics.groups.find((x) => x.type === op.type);
      let gid: string | null;
      if (base) gid = splitGroup(ctx, base.id, { name: op.name, share: 0.5, ideals: op.ideals, approval: op.approval });
      else {
        gid = `${op.state}.${op.type}`;
        st.politics.groups.push({ id: gid, type: op.type, name: op.name.slice(0, 60), clout: 0, approval: op.approval ?? 0, ideals: op.ideals, since: ctx.turn });
      }
      if (!gid) return 'Não foi possível criar o grupo';
      if (base) base.declining = undefined;
      if (Number.isFinite(op.clout)) shiftClout(ctx, gid, clamp(op.clout, 0, 100) - (st.politics.groups.find((x) => x.id === gid)?.clout ?? 0));
      if (op.leaderName) st.politics.groups.find((x) => x.id === gid)!.leader = generateCharacter(ctx, { state: op.state, role: 'none', name: op.leaderName.slice(0, 60), culture: st.primaryCulture, religion: st.stateReligion, ideology: st.rulingIdeology, minAge: 35, maxAge: 65 }).id;
      diff = `${st.name}: surgem ${op.name}`;
      break;
    }
    case 'group_remove': {
      const st = s.states[op.state];
      const P = st?.politics;
      const g = P?.groups.find((x) => x.id === op.group);
      if (!st || !P || !g) return 'Grupo inexistente';
      P.groups = P.groups.filter((x) => x.id !== g.id);
      const tot = P.groups.reduce((t, x) => t + x.clout, 0) || 1;
      for (const x of P.groups) x.clout = Math.round(((x.clout * 100) / tot) * 10) / 10;
      diff = `${st.name}: ${g.name} deixam de existir como força política`;
      break;
    }
    case 'party_set': {
      const st = s.states[op.state];
      const p = st?.politics?.parties.find((x) => x.id === op.party);
      if (!st || !p) return 'Partido inexistente';
      if (op.ideology !== undefined && !isOneOf(op.ideology, IDEOLOGIES)) return 'Ideologia inexistente';
      if (op.base && Object.entries(op.base).some(([k, w]) => !isOneOf(k, GROUP_TYPES) || typeof w !== 'number' || w < 0 || w > 1)) return 'Base inválida';
      if (op.name) p.name = op.name.slice(0, 60);
      if (op.short) p.short = op.short.slice(0, 30);
      else if (op.name) p.short = p.name.replace(/^Partido /, '');
      if (op.ideology) p.ideology = op.ideology;
      if (op.color && /^#[0-9a-fA-F]{6}$/.test(op.color)) p.color = op.color;
      if (op.base) p.base = { ...op.base };
      if (op.trust !== undefined && Number.isFinite(op.trust)) p.trust = clamp(op.trust, 0, 100);
      if (op.banned !== undefined) setBanned(ctx, op.state, { party: p.id }, op.banned, true);
      if (op.leaderName) p.leader = generateCharacter(ctx, { state: op.state, role: 'minister', name: op.leaderName.slice(0, 60), culture: st.primaryCulture, religion: st.stateReligion, ideology: p.ideology, minAge: 35, maxAge: 65 }).id;
      if (st.parliament?.cabinet[0] === p.id) st.rulingIdeology = p.ideology;
      diff = `${st.name}: ${p.name}${p.banned ? ' (banido)' : ''}`;
      break;
    }
    case 'party_create': {
      const st = s.states[op.state];
      if (!st?.politics) return 'Estado sem vida política';
      if (!isOneOf(op.ideology, IDEOLOGIES)) return 'Ideologia inexistente';
      if (typeof op.name !== 'string' || !op.name.trim()) return 'Partido sem nome';
      if (op.base && Object.entries(op.base).some(([k, w]) => !isOneOf(k, GROUP_TYPES) || typeof w !== 'number' || w < 0 || w > 1)) return 'Base inválida';
      const p = newParty(ctx, op.state, { name: op.name.slice(0, 60), short: op.short, ideology: op.ideology, base: op.base, color: op.color && /^#[0-9a-fA-F]{6}$/.test(op.color) ? op.color : undefined });
      if (op.leaderName) p.leader = generateCharacter(ctx, { state: op.state, role: 'minister', name: op.leaderName.slice(0, 60), culture: st.primaryCulture, religion: st.stateReligion, ideology: p.ideology, minAge: 35, maxAge: 65 }).id;
      if (st.parliament) {
        st.parliament.seats[p.id] = 0;
        if (op.seats && op.seats > 0) setSeats(st.parliament.seats, { ...(st.parliament.seats as Record<string, number>), [p.id]: op.seats }, p.id);
      }
      diff = `${st.name}: nasce o ${p.name}`;
      break;
    }
    case 'state_identity': {
      const st = s.states[op.state];
      if (!st) return 'Estado inexistente';
      const before = ctx.stateName(op.state);
      const parts: string[] = [];
      if (op.name?.trim()) {
        st.name = op.name.trim().slice(0, 60);
        st.flags.renamed = ctx.turn;
        parts.push(`passa a se chamar ${st.name}`);
      }
      if (op.shortName?.trim()) {
        st.shortName = op.shortName.trim().slice(0, 30);
        parts.push(`nome curto ${st.shortName}`);
      }
      if (op.flag !== undefined) {
        const f = op.flag.trim();
        if (!f) {
          st.flagSpec = undefined;
          st.flagKey = undefined;
          parts.push('volta à bandeira histórica');
        } else if (ctx.content.flags.keys.includes(f)) {
          st.flagKey = f;
          st.flagSpec = undefined;
          parts.push('adota outra bandeira histórica');
        } else if (parseFlagSpec(f)) {
          st.flagSpec = f.toLowerCase();
          parts.push('adota uma bandeira nova');
        } else return 'Bandeira inválida: use uma chave do acervo ou "layout:#c1,#c2[:emblema]"';
      }
      if (!parts.length) return 'Nada a mudar';
      diff = `${before}: ${parts.join('; ')}`;
      break;
    }
    case 'party_remove': {
      const st = s.states[op.state];
      if (!st?.politics?.parties.some((x) => x.id === op.party)) return 'Partido inexistente';
      const name = partyById(ctx, op.party)!.name;
      dissolveParty(ctx, op.state, op.party, 'intervenção');
      diff = `${st.name}: ${name} deixa de existir`;
      break;
    }
    case 'seats': {
      const st = s.states[op.state];
      const p = st?.parliament;
      if (!st || !p) return 'Não há câmara';
      for (const k of Object.keys(op.seats ?? {})) if (!st.politics?.parties.some((x) => x.id === k && !x.banned)) return `Partido ${k} inexistente ou banido`;
      setSeats(p.seats, op.seats, undefined);
      p.cabinet = p.cabinet.filter((x) => (p.seats[x] ?? 0) > 0);
      diff = `${st.name}: a câmara fica ${Object.entries(p.seats).filter(([, n]) => n).map(([k, n]) => `${partyLabel(ctx, k)} ${n}`).join(', ')}`;
      break;
    }
    case 'cabinet': {
      const st = s.states[op.state];
      const p = st?.parliament;
      if (!st || !p) return 'Não há câmara';
      if (!op.parties?.length || op.parties.some((x) => !st.politics?.parties.some((y) => y.id === x && !y.banned))) return 'Partido inexistente ou banido';
      formCabinet(ctx, op.state, op.parties, 'por intervenção');
      diff = `${st.name}: gabinete ${cabinetName(ctx, op.parties)}`;
      break;
    }
    case 'election': {
      const st = s.states[op.state];
      if (!st?.parliament) return 'Não há câmara';
      holdElection(ctx, op.state, 'eleições convocadas por intervenção', ctx.rng(`editor-election/${op.state}/${ctx.turn}`));
      diff = `${st.name}: eleições`;
      break;
    }
    case 'bill_open': {
      // spec 0.11.0: the Intervention opens a bill — a law step, or a free bill the engine checks like any other
      const st = s.states[op.state];
      if (!st?.politics) return 'Sem vida política';
      if (op.draft) {
        const why = checkDraft(ctx, op.state, op.draft);
        if (why) return why;
      } else if (!op.law || (op.dir !== 1 && op.dir !== -1)) return 'Falta a lei e o sentido, ou a pauta';
      const r = openBill(ctx, op.state, { law: op.law, dir: op.dir, draft: op.draft, origin: 'intervention', government: op.government ?? true });
      if (!r.ok) return r.text;
      diff = `${st.name}: pauta aberta — ${r.bill!.title}`;
      break;
    }
    case 'bill_sway': {
      const st = s.states[op.state];
      if (!Number.isFinite(op.value)) return 'Valor inválido';
      if (!swayBill(ctx, op.state, op.bill, op.voter, op.value, 'Intervenção')) return 'Pauta ou votante desconhecido';
      diff = `${st?.name}: votos mexidos na pauta`;
      break;
    }
    case 'bill_close': {
      const st = s.states[op.state];
      const b = findBill(ctx, op.state, op.bill);
      if (!st?.politics || !b) return 'Pauta desconhecida';
      if (op.vote) {
        b.ends = ctx.turn;
        diff = `${st.name}: "${b.title}" vai a votação no fim do mês`;
      } else {
        st.politics.bills = (st.politics.bills ?? []).filter((x) => x.id !== b.id);
        diff = `${st.name}: "${b.title}" sai de pauta`;
      }
      break;
    }
    case 'demand': {
      const st = s.states[op.state];
      const P = st?.politics;
      if (!st || !P) return 'Estado sem vida política';
      if (!op.law) {
        P.demand = undefined;
        P.demandAfter = ctx.turn + 12;
        diff = `${st.name}: o governo retira a exigência`;
        break;
      }
      if (!isOneOf(op.law, LAW_IDS)) return 'Lei inexistente';
      const by = op.by ?? st.parliament?.cabinet[0] ?? P.groups.slice().sort((x, y) => y.clout - x.clout)[0]?.id;
      if (!by || (!partyById(ctx, by) && !groupById(ctx, by))) return 'Quem exige não existe';
      P.demand = { by, law: op.law, dir: op.dir === -1 ? -1 : 1, until: ctx.turn + clamp(Math.round(op.months ?? 36), 1, 120) };
      diff = `${st.name}: exigência de ${lawName(op.law).toLowerCase()}`;
      break;
    }
    case 'pledge': {
      const st = s.states[op.state];
      const P = st?.politics;
      if (!st || !P) return 'Estado sem vida política';
      if (op.law !== 'war' && !isOneOf(op.law, LAW_IDS)) return 'Lei inexistente';
      if (!partyById(ctx, op.by) && !groupById(ctx, op.by)) return 'Partido ou grupo inexistente';
      P.pledges.push({ by: op.by, law: op.law, dir: op.dir === -1 ? -1 : 1, until: ctx.turn + clamp(Math.round(op.months ?? 24), 1, 120) });
      diff = `${st.name}: compromisso de ${partyById(ctx, op.by)?.short ?? groupById(ctx, op.by)?.name}`;
      break;
    }
    // spec 0.6.0 blk-13: the bloc system
    case 'bloc_create':
    case 'bloc_dissolve':
    case 'bloc_join':
    case 'bloc_leave':
    case 'bloc_rename':
    case 'bloc_leader':
    case 'bloc_rung':
    case 'bloc_cohesion':
    case 'bloc_agenda':
    case 'release_dominion': {
      const r = applyBlocOp(ctx, op);
      if ('err' in r) return r.err;
      diff = r.diff;
      post = r.check;
      break;
    }
    // spec 0.7.0 cmp-4: the Intervention binds a state to another, or releases it
    case 'commitment_add': {
      const r = makeCommitment(ctx, { bound: op.bound, party: op.party, text: op.text, clauses: op.clauses, months: op.months, source: { kind: 'intervention', title: `Intervenção, ${ctx.date.year}` } });
      if (!r.commitment) return `Compromisso recusado: ${r.dropped.join('; ')}`;
      diff = `${ctx.stateName(op.bound)} se compromete com ${ctx.stateName(op.party)}: ${r.commitment.text}${r.dropped.length ? ` (cláusulas recusadas: ${r.dropped.join('; ')})` : ''}`;
      break;
    }
    case 'commitment_remove': {
      // by its id, or by its text (as a bloc by its name)
      const c = (ctx.s.diplomacy.commitments ?? []).find((x) => (x.id === op.id || x.text === op.id) && x.status === 'active');
      if (!c) return 'Compromisso inexistente ou já encerrado';
      c.status = 'kept';
      diff = `Compromisso desfeito: ${c.text}`;
      break;
    }
    default:
      return 'Operação desconhecida';
  }
  // the bloc records follow the treaties and bonds at once (spec 0.6.0)
  syncBlocs(ctx);
  // the operation checks its own result: what it says it did must be true of the state (spec 0.5.0 bug-3)
  const wrong = post ? post() : verifyOp(ctx, op);
  if (wrong) return `Não teve efeito: ${wrong}`;
  integrityCheck(ctx);
  ctx.chronicle('editor.intervention', [ctx.player], diff.charAt(0).toUpperCase() + diff.slice(1) + '.', { op }, 2);
  // with the LLM on, the narrated retcon (director.retcon) is the Director's reaction; offline, the fallback reacts
  // the detail leads with the operation so the fallback can answer the kind of change (spec 0.5.0 evt-13)
  if (s.worldFlags.llm_available === undefined) s.director.pendingTriggers.unshift({ kind: 'editor', turn: ctx.turn, detail: `${op.op}: ${diff}` });
  return null;
}

/** a treaty in words: its name, or its kind and members (never its id) */
function treatyWords(ctx: Ctx, t: { type: string; name?: string; members: StateId[] }): string {
  return t.name ? `o tratado ${t.name}` : `o tratado de ${TREATY_PT[t.type] ?? t.type} (${t.members.map((m) => ctx.stateName(m)).join(', ')})`;
}

/** spec 0.5.0 bug-3: the post-condition of the operations whose effect the player checks on the map and panels */
function verifyOp(ctx: Ctx, op: EditorOp): string | null {
  const s = ctx.s;
  const bonded = (a: StateId, b: StateId) => s.states[a]?.overlord === b || s.states[b]?.overlord === a;
  switch (op.op) {
    case 'treaty_add': {
      const ok = s.diplomacy.treaties.some((t) => t.type === op.type && op.members.every((m) => t.members.includes(m)));
      if (!ok) return 'o tratado não consta';
      if ((op.type === 'vassalage' || op.type === 'personal_union') && !bonded(op.members[0], op.members[1])) return 'o vínculo de suserania não se formou';
      return null;
    }
    case 'treaty_remove':
      return s.diplomacy.treaties.some((t) => t.id === op.id) ? 'o tratado ainda consta' : null;
    case 'treaty_rename':
      return s.diplomacy.treaties.find((t) => t.id === op.id)?.name !== op.name.trim().slice(0, 60) ? 'o nome não mudou' : null;
    case 'treaty_leave':
      return s.diplomacy.treaties.some((t) => t.id === op.id && t.members.includes(op.state)) ? `${ctx.stateName(op.state)} ainda é membro` : null;
    case 'independence':
      return s.states[op.state]?.overlord ? `${ctx.stateName(op.state)} ainda tem suserano` : null;
    case 'relations':
      return Math.round(ctx.relation(op.a, op.b)) !== clamp(Math.round(op.value), -100, 100) ? 'as relações não mudaram' : null;
    case 'transfer_province':
      return s.provinces[op.province]?.owner !== op.to ? 'a província não mudou de dono' : null;
    case 'government':
      return s.states[op.state]?.government !== op.government ? 'a forma de governo não mudou' : null;
    default:
      return null;
  }
}

/** set seats to the given counts, scaled to 100 (largest remainder); `keep` keeps its count when scaling */
function setSeats(target: Partial<Record<string, number>>, want: Record<string, number>, keep: string | undefined): void {
  const keys = Object.keys(want).filter((k) => (want[k] ?? 0) > 0).sort();
  for (const k of Object.keys(target)) delete target[k];
  const tot = keys.reduce((t, k) => t + Math.max(0, want[k]), 0);
  if (!tot) return;
  const fixed = keep && want[keep] ? clamp(Math.round(want[keep]), 0, 100) : 0;
  const rest = keys.filter((k) => k !== keep);
  const rtot = rest.reduce((t, k) => t + want[k], 0) || 1;
  const pool = 100 - fixed;
  const parts = rest.map((k) => ({ k, v: (want[k] * pool) / rtot }));
  let left = pool;
  for (const x of parts) {
    target[x.k] = Math.floor(x.v);
    left -= Math.floor(x.v);
  }
  for (const x of parts.sort((a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)) || (a.k < b.k ? -1 : 1))) {
    if (left <= 0) break;
    target[x.k] = (target[x.k] ?? 0) + 1;
    left--;
  }
  if (keep && fixed) target[keep] = fixed;
  else if (left > 0 && parts[0]) target[parts[0].k] = (target[parts[0].k] ?? 0) + left;
}

/** Integrity invariants (docs/06 § 2): no province without owner; no live state without capital. */
export function integrityCheck(ctx: Ctx): string[] {
  const problems: string[] = [];
  for (const pid of ctx.provinceIds()) {
    const p = ctx.s.provinces[pid];
    if (!ctx.s.states[p.owner]) problems.push(`${pid} sem dono válido`);
  }
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.tier !== 'insurgent' && ctx.s.provinces[st.capital]?.owner !== id) problems.push(`${id} sem capital`);
  }
  return problems;
}
