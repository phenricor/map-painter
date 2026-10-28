// Spec 0.15.0 cro-4/cro-5/cro-7/cro-8: the Crônica's engine — test, price, snapshot, recap, suggestions.
import { describe, expect, it } from 'vitest';
import type { EditorOp } from '@mp/shared';
import { Ctx, GameHost } from '../src/index';
import { storyRecap, storySnapshot, storySuggestions, testProposal } from '../src/systems/story';
import { runLlmTool } from '../src/llm-tools';
import { fresh } from './helpers';

function china(n: number) {
  const s = fresh('story0150', 'GBR');
  const ctx = new Ctx(s);
  const ps = ctx.provincesOf('CHN').filter((p) => s.provinces[p].capitalOf !== 'CHN').slice(0, n);
  const ops: EditorOp[] = ps.map((p) => ({ op: 'transfer_province', province: p, to: 'GBR' }));
  return { s, ctx, ops };
}
const bundle = (ops: EditorOp[], effects: unknown[] = []) => ({ mode: (ops.length ? 'decree' : 'nudge') as 'decree' | 'nudge', request: 'teste', narration: '', ops, effects, consequences: [] });

describe('cro-4 — testing a proposal', () => {
  it('says which items the engine takes and which it refuses, with the reason', () => {
    const { s, ops } = china(1);
    const t = testProposal(s, bundle([...ops, { op: 'transfer_province', province: 'NOWHERE', to: 'GBR' } as EditorOp]));
    expect(t.ok).toBe(false);
    expect(t.items.filter((x) => x.invalid).length).toBe(1);
    expect(t.items.filter((x) => !x.invalid).length).toBe(1);
    // the numbers move: Britain gains a province
    const gbr = t.diffs.find((d) => d.id === 'GBR')!;
    expect(gbr.rows.find((r) => r.key === 'provinces')!.after).toBe(gbr.rows.find((r) => r.key === 'provinces')!.before + 1);
    // nothing was applied
    expect(new Ctx(s).provincesOf('GBR').includes(ops[0].op === 'transfer_province' ? ops[0].province : '')).toBe(false);
  });
});

describe('cro-4 — the test is the delivery', () => {
  it('a decree keeps its harsher price; the tool tests the proposal as it goes in the reply, consequences and caps included', () => {
    const { s, ops } = china(1);
    // the chronicler's harsher price rides on a decree too
    expect(testProposal(s, { ...bundle(ops), harsher: [['state.treasury', -10]] }).ok).toBe(true);
    const tool = (name: string, a: Record<string, unknown>) => JSON.parse(runLlmTool(s, name, a)) as Record<string, unknown>;
    const bad = { kind: 'complication', title: 'Revolta', text: 'Uma revolta.', anchors: ['NOWHERE'], choices: [{ id: 'a', label: 'Ceder', effects: [] }] };
    const r = tool('testar_proposta', { proposta: { kind: 'decree', title: 'Cessão', ops, harsher: [['state.treasury', -10]], consequences: [bad], narration: '' } });
    expect(r.aceita).toBe(false);
    expect((r.recusados as string[]).every((x) => x.startsWith('consequence'))).toBe(true);
    // the effects check uses the Director's caps, as every proposal does
    expect(tool('validar_efeitos', { efeitos: [['state.stability', 40]] }).erro).toBeTruthy();
  });
});

describe('cro-5 — the price', () => {
  it('taking ten provinces of China costs infamy, revanchism and a coalition of the powers with a stake in Asia', () => {
    const { s, ops } = china(10);
    const p = testProposal(s, bundle(ops)).price;
    const kinds = new Set(p.map((x) => x.kind));
    expect(kinds.has('infamy')).toBe(true);
    expect(p.some((x) => x.kind === 'grievance' && x.from === 'CHN' && x.to === 'GBR')).toBe(true);
    expect(p.some((x) => x.kind === 'relations' && x.b === 'GBR')).toBe(true);
    expect(p.some((x) => x.kind === 'cb' && x.against === 'GBR')).toBe(true);
  });

  it('a nudge that only stirs unrest costs nothing; without the provinces there is no conquest infamy', () => {
    const { s, ctx, ops } = china(3);
    const pid = ctx.provincesOf('CHN')[0];
    expect(testProposal(s, bundle([], [['province.unrest', pid, 5]])).price).toEqual([]);
    const full = testProposal(s, bundle(ops)).price;
    const less = testProposal(s, bundle(ops.slice(0, 1))).price;
    const inf = (xs: typeof full) => xs.filter((x) => x.kind === 'infamy').reduce((t, x) => t + (x as { value: number }).value, 0);
    expect(inf(less)).toBeLessThan(inf(full));
    expect(inf(testProposal(s, bundle([], [['province.unrest', pid, 5]])).price)).toBe(0);
  });

  it('the engine applies the price itself with a Crônica proposal; an old Intervenção action had none', () => {
    const { s, ops } = china(5);
    const price = testProposal(s, bundle(ops)).price;
    const inf = price.filter((x) => x.kind === 'infamy').reduce((t, x) => t + (x as { value: number }).value, 0);
    const h = new GameHost();
    h.state = structuredClone(s);
    const before = h.state.states.GBR.infamy;
    const r = h.intervene({ type: 'intervention.apply', requestId: 'r1', ...bundle(ops), priced: true });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.GBR.infamy).toBeCloseTo(Math.min(100, before + inf), 1);
    const h2 = new GameHost();
    h2.state = structuredClone(s);
    h2.intervene({ type: 'intervention.apply', requestId: 'r2', ...bundle(ops) });
    expect(h2.state.states.GBR.infamy).toBe(before);
  });
});

describe('cro-7 — since the last conversation', () => {
  it('the recap shows what changed between the snapshot and now', () => {
    const s = fresh('story0150-recap', 'BRA');
    const snap = storySnapshot(s, ['BRA', 'URU']);
    s.states.BRA.treasury += 120;
    s.diplomacy.relations[['BRA', 'URU'].sort().join('|')] = (s.diplomacy.relations[['BRA', 'URU'].sort().join('|')] ?? 0) + 20;
    const r = storyRecap(s, snap);
    const bra = r.changes.find((c) => c.id === 'BRA')!;
    const t = bra.rows.find((x) => x.key === 'treasury')!;
    expect(t.after - t.before).toBe(120);
    expect(r.since).toBe(snap.date);
  });
});

describe('cro-8 — suggestions', () => {
  it('a new session gets three requests from the moment', () => {
    const s = fresh('story0150-sug', 'BRA');
    const xs = storySuggestions(s);
    expect(xs.length).toBe(3);
    for (const x of xs) expect(x.length).toBeGreaterThan(10);
  });
});

describe('cro-3 — a program proposal', () => {
  it('becomes a program of the Administração when applied', () => {
    const h = new GameHost();
    h.newGame({ seed: 'story0150-prog', playerState: 'BRA' });
    const order = { kind: 'program' as const, title: 'Escolas no Sul', effects: [['province.literacy', h.state.states.BRA.capital, 0.002]], months: 12 };
    const chk = h.checkStoryOrder(order);
    expect(chk.ok, chk.text).toBe(true);
    const before = h.state.states.BRA.programs?.length ?? 0;
    const r = h.act({ type: 'order.issue', order });
    expect(r.ok, r.text).toBe(true);
    expect(h.state.states.BRA.programs?.length ?? 0).toBe(before + 1);
  });
});
