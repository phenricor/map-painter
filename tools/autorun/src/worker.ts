// Child process: runs a list of simulations (JSON in argv[2]) and prints one JSON result per line.
import { readFileSync } from 'node:fs';
import { simulate, type RunOptions } from './simulate';
const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8')) as RunOptions[];
for (const j of jobs) process.stdout.write(JSON.stringify(simulate(j)) + '\n');
