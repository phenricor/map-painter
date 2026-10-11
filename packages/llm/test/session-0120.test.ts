// Spec 0.12.0 ses-3: a recorded Session reply with the three kinds of card (conselho, ação, programa) passes the
// schema, and the engine previews each one (nothing applies before the player confirms).
import { describe, expect, it } from 'vitest';
import { Ctx } from '@mp/engine';
import { AdvisorSchema, parseOutput } from '../src';
import { newHost } from './helpers';

describe('ses-3 — the three kinds of card', () => {
  it('a reply with a counsel, an action and a program: each card has its engine preview', () => {
    const h = newHost('OTT');
    h.state.states.EGY.autonomy = 'vassal';
    h.state.states.OTT.treasury = 5000;
    const ctx = new Ctx(h.state);
    const pid = ctx.provincesOf('EGY')[0];
    const reply = {
      text: 'Majestade, o Egito está quieto, mas o Cairo ainda olha para si mesmo. Podemos acalmar a província e assentar colonos turcos aos poucos; o custo é a paciência dos egípcios.',
      speaker: 'interior',
      actions: [{ kind: 'tax', level: 'medium', why: 'O tesouro precisa de fôlego para os programas.' }],
      orders: [
        { kind: 'action', title: 'Guarnição no Cairo', ministry: 'war', effects: [['state.garrison', 'EGY', 10]], why: 'Tropas nossas acalmam o país.' },
        { kind: 'program', title: 'Colonos turcos no Egito', ministry: 'interior', effects: [['province.settle', 'OTT', pid, 5]], months: 24, why: 'Gente nossa no Nilo.' },
      ],
    };
    const parsed = parseOutput(AdvisorSchema, reply);
    expect(parsed.ok).toBe(true);
    const counsel = h.advisorActions(reply.actions as never);
    expect(counsel).toHaveLength(1);
    expect(counsel[0].invalid).toBeUndefined();
    for (const o of reply.orders) {
      const pv = h.orderPreview(o as never);
      expect(pv.ok, pv.text).toBe(true);
      expect(pv.lines.length).toBeGreaterThan(0);
      expect(pv.cost).toBeGreaterThanOrEqual(0);
    }
    // nothing applied by the preview
    expect(h.state.states.EGY.garrison).toBeUndefined();
    expect(h.state.states.OTT.programs).toBeUndefined();
  });

  it('more than 3 cards in all is refused by the schema', () => {
    const o = { kind: 'action', title: 'x', effects: [['state.stability', 1]], why: 'x' };
    const r = parseOutput(AdvisorSchema, { text: 'x', actions: [{ kind: 'tax', level: 'low', why: 'x' }, { kind: 'tax', level: 'low', why: 'x' }], orders: [o, o] });
    expect(r.ok).toBe(false);
  });
});
