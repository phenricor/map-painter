// spec 0.5.0 bug-3: decrees do what they say — the overlord bond ends with its treaty, relations and leaving a
// multilateral treaty have their own operations, each operation checks its result, and no id reaches the player.
import { describe, expect, it } from 'vitest';
import { Ctx, addTreaty, applyEditorOp, humanizeIds, interventionMenu, previewIntervention } from '../src/index';
import { fresh } from './helpers';


describe('bug-3: decrees that do what they say', () => {
  it('undoing a vassalage treaty ends the bond: no overlord, out of the vassal list', () => {
    const s = fresh('bug3-vassal', 'ESP');
    const ctx = new Ctx(s);
    const t = addTreaty(ctx, 'vassalage', ['ESP', 'POR'])!;
    expect(s.states.POR.overlord).toBe('ESP');
    expect(applyEditorOp(ctx, { op: 'treaty_remove', id: t.id })).toBeNull();
    expect(s.states.POR.overlord).toBeUndefined();
    expect(s.states.ESP.vassals).not.toContain('POR');
    expect(s.states.POR.autonomy).toBeUndefined();
  });

  it('independence frees a vassal from the start of the game, which has no treaty record', () => {
    const s = fresh('bug3-lux', 'ESP');
    const ctx = new Ctx(s);
    expect(s.states.LUX.overlord).toBe('NLD');
    expect(applyEditorOp(ctx, { op: 'independence', state: 'LUX' })).toBeNull();
    expect(s.states.LUX.overlord).toBeUndefined();
    expect(s.states.NLD.vassals).not.toContain('LUX');
    expect(applyEditorOp(ctx, { op: 'independence', state: 'LUX' })).toMatch(/já é independente/);
  });

  it('relations are set to the value asked', () => {
    const s = fresh('bug3-rel', 'ESP');
    const ctx = new Ctx(s);
    expect(applyEditorOp(ctx, { op: 'relations', a: 'ESP', b: 'POR', value: -60 })).toBeNull();
    expect(ctx.relation('ESP', 'POR')).toBe(-60);
    expect(applyEditorOp(ctx, { op: 'relations', a: 'ESP', b: 'ESP', value: 0 })).not.toBeNull();
  });

  it('treaty_leave takes one member out of a customs union; the others stay in it', () => {
    const s = fresh('bug3-cu', 'ESP');
    const ctx = new Ctx(s);
    const t = addTreaty(ctx, 'customs_union', ['ESP', 'POR', 'SAR'])!;
    expect(applyEditorOp(ctx, { op: 'treaty_leave', id: t.id, state: 'POR' })).toBeNull();
    const after = s.diplomacy.treaties.find((x) => x.id === t.id)!;
    expect(after.members).toEqual(['ESP', 'SAR']);
    expect(applyEditorOp(ctx, { op: 'treaty_leave', id: t.id, state: 'POR' })).toMatch(/não faz parte/);
  });

  it('an operation whose effect does not show in the state is refused, and the decree with it', () => {
    const s = fresh('bug3-verify', 'ESP');
    // treaty_add of a vassalage over a state that already has an overlord: the record would form, the bond not
    const pv = previewIntervention(s, { mode: 'decree', request: 'x', narration: '', ops: [{ op: 'treaty_add', type: 'vassalage', members: ['ESP', 'LUX'] }], effects: [], consequences: [] });
    expect(pv.ops[0].invalid).toMatch(/Não teve efeito/);
  });

  it('the menu names treaties, overlords and relations; the text the player reads has no treaty id', () => {
    const s = fresh('bug3-menu', 'ESP');
    const ctx = new Ctx(s);
    const t = addTreaty(ctx, 'customs_union', ['ESP', 'POR'])!;
    addTreaty(ctx, 'vassalage', ['ESP', 'MOR']);
    const menu = interventionMenu(s, 'Portugal e Marrocos');
    expect(menu).toContain(`${t.id} = união aduaneira`);
    expect(menu).toMatch(/MOR é vassalo de ESP/);
    expect(menu).toMatch(/Relações: .*ESP–POR -?\d+/);
    const said = humanizeIds(s, `Portugal ainda consta na união aduaneira ${t.id}, ao lado de ESP.`);
    expect(said).not.toContain(t.id);
    expect(said).toBe(`Portugal ainda consta na união aduaneira, ao lado de ${s.states.ESP.name}.`);
  });
});
