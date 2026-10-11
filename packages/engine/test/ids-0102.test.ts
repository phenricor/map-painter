// Spec 0.10.2 ids-1: a movement id with a dot ("JAP.liberal_55_1067") never reaches the player's text.
import { describe, expect, it } from 'vitest';
import { GameHost, humanizeIds } from '../src/index';

describe('0.10.2 ids-1: movement ids in text', () => {
  const h = new GameHost();
  h.newGame({ seed: 'ids', playerState: 'GBR' });
  const s = h.state;
  it('a live movement id becomes its name', () => {
    const m = Object.values(s.movements).find((x) => x.id.includes('.'))!;
    expect(m).toBeDefined();
    const out = humanizeIds(s, `Apoiar o movimento ${m.id} com fundos.`);
    expect(out).toContain(m.name);
    expect(out).not.toContain(m.id);
  });
  it('a gone movement id becomes its kind and country', () => {
    const out = humanizeIds(s, 'Financiar JAP.liberal_55_1067 em segredo.');
    expect(out).not.toMatch(/liberal_55|JAP\./);
    expect(out).toContain('movimento liberal');
  });
});
