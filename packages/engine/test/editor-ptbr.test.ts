// Spec 0.5.0 evt-14: the Chronicle lines of the Intervention (editor) are pt-BR — no internal id, every operation.
import { describe, expect, it } from 'vitest';
import type { EditorOp } from '@mp/shared';
import { GOVERNMENTS, GROUP_TYPES, IDEOLOGIES, LAW_IDS, MOVEMENT_GOALS, MOVEMENT_KINDS, REFORM_IDS, TECH_AREAS, TREATY_TYPES } from '@mp/shared';
import { Ctx, addTreaty, applyEditorOp, startWar } from '../src/index';
import { EDITOR_OP_PT } from '../src/systems/editor';
import { fresh } from './helpers';

describe('evt-14 — the Intervention writes the Chronicle in pt-BR', () => {
  it('no Chronicle line of any editor operation carries a raw id', () => {
    const s = fresh('evt14-ops', 'GBR');
    const ctx = new Ctx(s);
    const P = 'GBR';
    const st = s.states[P];
    const pol = st.politics!;
    const party = pol.parties[0].id;
    const party2 = pol.parties[1]?.id ?? party;
    const group = pol.groups[0].id;
    const group2 = pol.groups[pol.groups.length - 1].id;
    const gbrProv = ctx.provincesOf(P).find((p) => p !== st.capital && ctx.adjacency(p).some((n) => s.provinces[n]?.owner === P))!;
    const smallProv = ctx.provincesOf('SAX').find((p) => p !== s.states.SAX.capital)!;
    const someChar = Object.keys(s.characters).sort().find((c) => s.characters[c].state === 'FRA' && s.characters[c].role !== 'ruler' && !s.characters[c].died)!;
    const treaty = s.diplomacy.treaties.find((t) => !t.name)!;
    const cu = addTreaty(ctx, 'customs_union', ['ESP', 'POR', 'SAR'])!;
    const movement = st.movements[0];
    const w = startWar(ctx, 'SAR', 'MOD', { kind: 'conquer', by: 'SAR', target: 'MOD' }, 'none', true);
    const event = ctx.content.events.find((e) => e.target === P && e.choices.length > 1)!;
    const ops: EditorOp[] = [
      { op: 'transfer_province', province: gbrProv, to: 'FRA' },
      { op: 'state_religion', state: 'PRU', religion: 'catholic' },
      { op: 'province_religion', province: smallProv, religion: 'catholic', share: 0.3 },
      { op: 'province_culture', province: smallProv, culture: s.provinces[smallProv].culture, share: 0.2 },
      { op: 'government', state: 'SAX', government: 'republic' },
      { op: 'ideology', state: 'FRA', ideology: 'liberal' },
      { op: 'set_ruler', state: 'BAV', name: 'Otão de Wittelsbach' },
      { op: 'create_state', id: 'ZZZ', name: 'República da Lusácia', color: '#887766', provinces: [smallProv], culture: s.provinces[smallProv].culture, religion: 'protestant', government: 'republic', rulerName: 'Jan Smoler' },
      { op: 'dissolve_state', state: 'LUC', to: 'TUS' },
      { op: 'treaty_add', type: 'alliance', members: ['PRU', 'AUS'] },
      { op: 'treaty_remove', id: treaty.id },
      { op: 'treaty_leave', id: cu.id, state: 'POR' },
      { op: 'treaty_rename', id: cu.id, name: 'Liga Ibérica' },
      { op: 'independence', state: 'LUX' },
      { op: 'relations', a: 'ESP', b: 'POR', value: -40 },
      { op: 'numbers', state: P, field: 'treasury', value: 500 },
      { op: 'numbers', state: P, field: 'techNaval', value: 2 },
      { op: 'numbers', state: P, field: 'armyQuality', value: 60 },
      { op: 'kill_character', character: someChar },
      { op: 'character_trait', character: st.ruler, trait: 'brilliant', add: true },
      { op: 'force_peace', war: w.id },
      { op: 'concert_cohesion', area: 'europe', value: 55 },
      { op: 'force_event', eventId: event.id },
      { op: 'advance_era', area: 'naval' },
      { op: 'advance_era' },
      { op: 'reform', state: 'FRA', reform: 'press_freedom', level: 2 },
      { op: 'movement_strength', movement, strength: 40 },
      { op: 'movement_create', state: 'FRA', kind: 'socialist', goal: MOVEMENT_GOALS[0], strength: 20 },
      { op: 'movement_create', state: 'SAR', kind: 'pan_national', goal: MOVEMENT_GOALS[0], strength: 20, culture: s.provinces[s.states.SAR.capital].culture },
      { op: 'law', state: P, law: 'press_freedom', level: 2 },
      { op: 'group_set', state: P, group, clout: 30, approval: 10 },
      { op: 'group_create', state: P, type: GROUP_TYPES[0], name: 'Liga dos Proprietários', clout: 10 },
      { op: 'party_set', state: P, party, name: 'Partido da Ordem' },
      { op: 'party_create', state: P, name: 'Partido Radical Inglês', ideology: 'radical', base: { [GROUP_TYPES[0]]: 0.5 } },
      { op: 'state_identity', state: 'SAX', name: 'Estado Livre da Saxônia', shortName: 'Saxônia' },
      { op: 'seats', state: P, seats: { [party]: 60, [party2]: 40 } },
      { op: 'cabinet', state: P, parties: [party] },
      { op: 'election', state: P },
      { op: 'bill_open', state: P, law: 'public_education', dir: 1 },
      { op: 'bill_sway', state: P, bill: '*', voter: party, value: 10 },
      { op: 'bill_close', state: P, bill: '*', vote: true },
      { op: 'demand', state: P, law: 'suffrage', dir: 1, months: 24 },
      { op: 'pledge', state: P, by: party, law: 'suffrage', dir: 1, months: 24 },
      { op: 'bloc_create', kind: 'pact', identity: 'military', leader: 'ESP', members: ['SAR', 'AUS'], name: 'Liga Latina' },
      { op: 'bloc_rename', bloc: 'Liga Latina', name: 'Liga do Sul' },
      { op: 'bloc_join', bloc: 'Liga do Sul', state: 'SIC' },
      { op: 'bloc_leader', bloc: 'Liga do Sul', state: 'SAR' },
      { op: 'bloc_cohesion', bloc: 'Liga do Sul', value: 70 },
      { op: 'bloc_agenda', bloc: 'Liga do Sul', stance: 'contain', rivals: ['FRA'], why: 'Paris ameaça a península.' },
      { op: 'bloc_leave', bloc: 'Liga do Sul', state: 'SIC' },
      { op: 'bloc_dissolve', bloc: 'Liga do Sul' },
      { op: 'bloc_join', bloc: 'emp:GBR', state: 'HAW', rung: 'protected' },
      { op: 'bloc_rung', bloc: 'emp:GBR', state: 'HAW', rung: 'dominion' },
      { op: 'release_dominion', nation: 'philippines', from: 'ESP', rung: 'dominion' },
      { op: 'commitment_add', bound: 'ESP', party: 'POR', text: 'Não atacar Portugal', clauses: [{ on: 'war', then: [['state.infamy', 10]], text: 'infâmia +10' }] },
      { op: 'commitment_remove', id: 'Não atacar Portugal' },
      { op: 'transfer_region', region: 'rus_far_east', to: 'JAP', from: 'RUS' },
      { op: 'payment', from: 'GBR', to: 'FRA', amount: 50 },
      { op: 'group_remove', state: P, group: group2 },
      { op: 'party_remove', state: P, party: pol.parties[pol.parties.length - 1].id },
    ];
    const covered = new Set(ops.map((o) => o.op));
    // every operation of the editor is exercised
    for (const k of Object.keys(EDITOR_OP_PT)) expect(covered.has(k as EditorOp['op']), `operação ${k} sem teste`).toBe(true);
    const failures: string[] = [];
    for (const op of ops) {
      const n = s.chronicle.length;
      const err = applyEditorOp(ctx, op);
      ctx.invalidate();
      if (err) failures.push(`${op.op}: ${err}`);
      else if (!s.chronicle.slice(n).some((e) => e.kind === 'editor.intervention')) failures.push(`${op.op}: sem linha na crônica`);
    }
    expect(failures).toEqual([]);
    const pt = new Set(['liberal', 'radical', 'clerical', 'naval', 'hindu', 'sikh', 'other']);
    const enumWords = [...GOVERNMENTS, ...IDEOLOGIES, ...TREATY_TYPES, ...REFORM_IDS, ...MOVEMENT_KINDS, ...TECH_AREAS, ...LAW_IDS, ...ctx.content.religions.map((r) => r.id), 'treasury', 'debt', 'stability', 'legitimacy', 'prestige', 'infamy', 'armySize', 'armyQuality', 'navyShips', 'techIndustry', 'techMilitary', 'techNaval', 'techAdmin'].filter((w) => !pt.has(w));
    const bad: string[] = [];
    for (const e of s.chronicle.filter((x) => x.kind === 'editor.intervention')) {
      const t = e.text;
      if (/\b[A-Z]{3}\b/.test(t)) bad.push(`id de Estado: ${t}`);
      if (/PROV_|CHAR_|EXT_|war_|cg_/.test(t)) bad.push(`id: ${t}`);
      if (/\b[a-z]+_[a-z_]+\b/.test(t)) bad.push(`snake_case: ${t}`);
      for (const w of enumWords) if (new RegExp(`(^|[^\\p{L}])${w}($|[^\\p{L}])`, 'u').test(t)) bad.push(`"${w}": ${t}`);
    }
    expect(bad).toEqual([]);
  });

  it('the intervention preview names an invalid operation in words', () => {
    for (const [k, v] of Object.entries(EDITOR_OP_PT)) {
      expect(v, k).not.toMatch(/_/);
      expect(v.length, k).toBeGreaterThan(2);
    }
  });
});
