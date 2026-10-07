// Conversational intervention (docs/DECISIONS.md "Intervenção conversada"): the LLM proposes, the engine
// previews item by item on a copy, the player keeps what they want; one logged action applies it.
import { describe, expect, it } from 'vitest';
import { GameHost, hashState, replay, type InterventionBundle } from '../src/index';

function host() {
  const h = new GameHost();
  h.newGame({ seed: 'intervene', playerState: 'SAR' });
  h.act({ type: 'llm.available', on: true });
  return h;
}

const consequence = {
  kind: 'complication',
  title: 'Radetzky reforça o Quadrilátero',
  text: 'Viena desconfia de Turim e reforça Verona e Mântua.',
  anchors: ['AUS', 'PROV_VERONA'],
  choices: [
    { id: 'calm', label: 'Desautorizar os emissários', effects: [['state.relations', 'AUS', 8]] },
    { id: 'defy', label: 'Proteger os exilados', effects: [['state.relations', 'AUS', -10], ['state.prestige', 3]] },
  ],
};

const nudge: InterventionBundle = {
  mode: 'nudge',
  request: 'Quero que a Lombardia se revolte contra a Áustria.',
  narration: 'Nos cafés de Milão, cartas de Turim circulam de mão em mão.',
  ops: [],
  effects: [
    ['movement.strength', 'AUS.italian_nationalists', 20],
    ['province.unrest', 'PROV_MILAN', 25],
    ['state.relations', 'AUS', -10],
  ],
  consequences: [consequence],
  memory: [{ scope: 'thread', text: 'Levante preparado na Lombardia.' }],
};

const decree: InterventionBundle = {
  mode: 'decree',
  request: 'Milão passa ao Piemonte agora.',
  narration: 'Cinco dias de barricadas expulsam a guarnição de Milão.',
  ops: [{ op: 'transfer_province', province: 'PROV_MILAN', to: 'SAR' }],
  effects: [],
  consequences: [],
};

describe('intervention: preview', () => {
  it('previews every item on a copy, never touching the state', () => {
    const h = host();
    const before = hashState(h.state);
    const p = h.interventionPreview(nudge);
    expect(p.effects.every((e) => !e.invalid)).toBe(true);
    expect(p.consequences[0].invalid).toBeUndefined();
    const d = h.interventionPreview(decree);
    expect(d.ops[0].label).toContain('Milão');
    expect(hashState(h.state)).toBe(before);
    expect(h.state.provinces.PROV_MILAN.owner).toBe('AUS');
  });

  it('flags items outside the mode, unknown ids and caps', () => {
    const h = host();
    const p = h.interventionPreview({
      ...nudge,
      ops: [{ op: 'transfer_province', province: 'PROV_MILAN', to: 'SAR' }],
      effects: [['state.stability', 90], ['province.unrest', 'PROV_ATLANTIS', 5]],
    });
    expect(p.ops[0].invalid).toMatch(/decreto/);
    expect(p.effects[0].invalid).toBeTruthy();
    expect(p.effects[1].invalid).toBeTruthy();
    const d = h.interventionPreview({ ...decree, ops: [{ op: 'transfer_province', province: 'PROV_NOWHERE', to: 'SAR' }] });
    expect(d.ops[0].invalid).toBeTruthy();
  });

  it('the menu carries the ids the request mentions', () => {
    const h = host();
    const ctx = h.interventionContext('Quero que Milão se revolte contra a Áustria');
    expect(ctx.menu).toContain('PROV_MILAN');
    expect(ctx.menu).toContain('AUS.italian_nationalists');
    expect(ctx.briefing.dynamic).toContain('Sardenha');
  });
});

describe('intervention: apply', () => {
  it('a nudge applies capped effects, narrates once, delivers the confirmed consequence, replays and can be undone', () => {
    const h = host();
    const before = hashState(h.state);
    const mv = h.state.movements['AUS.italian_nationalists'].strength;
    const r = h.intervene({ type: 'intervention.apply', requestId: 'req-1', ...nudge });
    expect(r.ok).toBe(true);
    expect(h.state.movements['AUS.italian_nationalists'].strength).toBeGreaterThan(mv);
    expect(h.state.chronicle.some((e) => e.kind === 'news' && e.text.startsWith('Nos cafés de Milão'))).toBe(true);
    expect(h.state.chronicle.some((e) => e.kind === 'editor.intervention' && e.text.startsWith('Empurrão'))).toBe(true);
    expect(h.state.pendingEvents.some((p) => p.event.title === consequence.title)).toBe(true);
    expect(h.state.memory.notes.some((n) => n.text.includes('Lombardia'))).toBe(true);
    // already narrated: no separate retcon is offered
    expect(h.retconRequest()).toBeNull();
    h.advance(2);
    expect(hashState(replay(h.state))).toBe(hashState(h.state));
    expect(h.undoEditor()).toBe(true);
    expect(hashState(h.state)).toBe(before);
  });

  it('a decree applies editor operations as one logged action', () => {
    const h = host();
    const r = h.intervene({ type: 'intervention.apply', requestId: 'req-2', ...decree });
    expect(r.ok).toBe(true);
    expect(h.state.provinces.PROV_MILAN.owner).toBe('SAR');
    h.advance(1);
    expect(hashState(replay(h.state))).toBe(hashState(h.state));
  });

  it('any invalid item refuses the whole intervention without changing anything', () => {
    const h = host();
    const before = hashState(h.state);
    const r = h.intervene({ type: 'intervention.apply', requestId: 'req-3', ...decree, ops: [...decree.ops, { op: 'transfer_province', province: 'PROV_NOWHERE', to: 'SAR' }] });
    expect(r.ok).toBe(false);
    expect(h.state.provinces.PROV_MILAN.owner).toBe('AUS');
    expect(hashState(h.state)).toBe(before);
  });
});
