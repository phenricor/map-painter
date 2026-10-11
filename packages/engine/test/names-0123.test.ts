// Spec 0.12.3 nom-1..nom-3: the AI sees the provinces of the states the player names.
import { describe, expect, it } from 'vitest';
import { GameHost } from '../src/index';
import { runLlmTool } from '../src/llm-tools';
import { interventionMenu } from '../src/systems/intervention';

const host = () => {
  const h = new GameHost();
  h.newGame({ seed: 'nom', playerState: 'JAP' });
  return h;
};
const REQUEST = 'Fazer paz total com a China: Toda a Manchuria será anexada ao Japão. China será dividida em 3 países e dissolvida.';

describe('nom-1 — the names the player uses', () => {
  it('"China" is the Qing empire, in the tools and in the Intervention', () => {
    const h = host();
    expect(JSON.parse(runLlmTool(h.state, 'estado', { estado: 'China', partes: ['governo'] })).id).toBe('CHN');
    expect(interventionMenu(h.state, REQUEST)).toMatch(/Estados citados: [^\n]*CHN/);
  });
});

describe('nom-2 — the provinces tool', () => {
  it('lists every province of a state, by culture, with pages', () => {
    const h = host();
    const all = JSON.parse(runLlmTool(h.state, 'provincias', { estado: 'China' }));
    expect(all.total).toBeGreaterThan(100);
    expect(all.paginas).toBeGreaterThan(1);
    expect(all.por_cultura.manchu).toBeGreaterThan(0);
    const manchu = JSON.parse(runLlmTool(h.state, 'provincias', { estado: 'CHN', cultura: 'manchu' }));
    expect(manchu.provincias).toHaveLength(all.por_cultura.manchu);
    expect(manchu.provincias[0]).toMatch(/^PROV_\S+ .* · manchu · /);
  });
});

describe('nom-3 — the Intervention menu', () => {
  it('the provinces of the state the request is about come first, inside the window the model reads', () => {
    const h = host();
    const menu = interventionMenu(h.state, REQUEST);
    const head = menu.slice(0, 16000);
    expect((head.match(/, CHN, /g) ?? []).length).toBeGreaterThan(100);
  });
});
