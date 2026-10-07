// Engine purity (docs/09 § 2): Math.random, Date, performance.now, fetch and timers are forbidden in
// packages/engine/src. Two independent checks — an AST scan and the ESLint rule — each with a test of itself.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import ts from 'typescript';
import { ESLint } from 'eslint';

const ROOT = resolve(__dirname, '../../..');
const SRC = resolve(__dirname, '../src');

function tsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const f of readdirSync(dir).sort()) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

/** Finds forbidden APIs in TS source (comments and strings are ignored because we walk the AST). */
export function findImpurities(source: string, fileName = 'x.ts'): string[] {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  const hits: string[] = [];
  const at = (n: ts.Node) => `${fileName}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
  const visit = (n: ts.Node) => {
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression)) {
      const obj = n.expression.text;
      const prop = n.name.text;
      if ((obj === 'Math' && prop === 'random') || (obj === 'Date' && prop === 'now') || (obj === 'performance' && prop === 'now')) hits.push(`${obj}.${prop} @ ${at(n)}`);
    }
    if (ts.isNewExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'Date') hits.push(`new Date( @ ${at(n)}`);
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && ['fetch', 'setTimeout', 'setInterval'].includes(n.expression.text)) hits.push(`${n.expression.text}( @ ${at(n)}`);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return hits;
}

const PLANTED = [
  'export const a = Math.random();',
  'export const b = Date.now();',
  'export const c = new Date();',
  'export const d = performance.now();',
  "export const e = () => fetch('https://example.com');",
  'export const f = () => setTimeout(() => 0, 10);',
  'export const g = () => setInterval(() => 0, 10);',
].join('\n');

describe('engine purity — AST scan', () => {
  it('the scanner detects every forbidden API (self-test) and ignores comments/strings', () => {
    const hits = findImpurities(PLANTED);
    expect(hits.map((h) => h.split(' @ ')[0])).toEqual(['Math.random', 'Date.now', 'new Date(', 'performance.now', 'fetch(', 'setTimeout(', 'setInterval(']);
    expect(findImpurities("// Math.random() is forbidden\nconst s = 'Date.now() new Date( fetch(';\nexport { s };")).toEqual([]);
  });

  it('packages/engine/src contains none of Math.random, Date.now, new Date(, performance.now, fetch(, setTimeout(, setInterval(', () => {
    const files = tsFiles(SRC);
    expect(files.length).toBeGreaterThan(20);
    const hits = files.flatMap((f) => findImpurities(readFileSync(f, 'utf8'), relative(ROOT, f)));
    expect(hits).toEqual([]);
  });
});

describe('engine purity — ESLint rule (eslint.config.js)', () => {
  const eslint = new ESLint({ cwd: ROOT });

  it('`eslint packages/engine/src` passes', { timeout: 60_000 }, async () => {
    const results = await eslint.lintFiles(['packages/engine/src']);
    const errors = results.flatMap((r) => r.messages.filter((m) => m.severity === 2).map((m) => `${relative(ROOT, r.filePath)}:${m.line} ${m.ruleId} ${m.message}`));
    expect(results.length).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });

  it('the rule flags each forbidden API inside packages/engine/src (self-test)', { timeout: 60_000 }, async () => {
    const [r] = await eslint.lintText(PLANTED, { filePath: join(ROOT, 'packages/engine/src/__planted__.ts') });
    const lines = new Set(r.messages.filter((m) => m.severity === 2).map((m) => m.line));
    // one or more errors on every planted line
    expect([...lines].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    const [r2] = await eslint.lintText("import { readFileSync } from 'node:fs';\nexport { readFileSync };", { filePath: join(ROOT, 'packages/engine/src/__planted_io__.ts') });
    expect(r2.messages.some((m) => m.ruleId === 'no-restricted-imports')).toBe(true);
  });

  it('the restriction is scoped to the engine (other packages may use the clock)', async () => {
    const [r] = await eslint.lintText(PLANTED, { filePath: join(ROOT, 'tools/autorun/__planted__.ts') });
    expect(r.messages.filter((m) => m.severity === 2)).toEqual([]);
  });
});
