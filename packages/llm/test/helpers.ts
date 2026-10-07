import { GameHost } from '@mp/engine';
import { loadFixtures } from '../src/node/store';
import type { Fixture } from '../src/fake';

export const FIXTURES = loadFixtures();
export const fx = (fn: string, name: string): Fixture => {
  const f = FIXTURES.find((x) => x.fn === fn && x.name === name);
  if (!f) throw new Error(`fixture ${fn}/${name} not found`);
  return f;
};
export const byFn = (fn: string) => FIXTURES.filter((f) => f.fn === fn);

export function newHost(state: string, llm = true): GameHost {
  const h = new GameHost();
  h.newGame({ seed: 'llm-contract', playerState: state });
  if (llm) h.act({ type: 'llm.available', on: true });
  return h;
}
