// One execution of the long determinism run (determinism.test.ts runs two of these in parallel, in separate processes):
// `node --import tsx det-run.ts <seed> <turns>` prints the state hash every 100 turns as JSON.
import { hashState } from '../src/index';
import { fresh, run } from './helpers';

const [seed = 'det-long', turns = '1000'] = process.argv.slice(2);
const s = fresh(seed);
const checkpoints: string[] = [];
for (let t = 1; t <= Number(turns); t++) {
  run(s, 1);
  if (t % 100 === 0) checkpoints.push(hashState(s));
}
process.stdout.write(JSON.stringify(checkpoints));
