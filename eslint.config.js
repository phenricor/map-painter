// ESLint flat config. The rule that matters: the engine is pure and deterministic (docs/01 § 3, docs/09 § 2) —
// no Math.random, Date, performance.now, fetch or timers in packages/engine/src. Tested by
// packages/engine/test/lint-purity.test.ts. Other rules are kept minimal on purpose.
import tseslint from 'typescript-eslint';

export const ENGINE_PURITY_RULES = {
  'no-restricted-globals': [
    'error',
    { name: 'Date', message: 'The engine is deterministic: use GameState.meta.date, never the wall clock.' },
    { name: 'performance', message: 'The engine is deterministic: no performance.now().' },
    { name: 'fetch', message: 'The engine does no I/O.' },
    { name: 'setTimeout', message: 'The engine has no timers.' },
    { name: 'setInterval', message: 'The engine has no timers.' },
    { name: 'setImmediate', message: 'The engine has no timers.' },
    { name: 'XMLHttpRequest', message: 'The engine does no I/O.' },
  ],
  'no-restricted-properties': [
    'error',
    { object: 'Math', property: 'random', message: 'Use the seeded Rng (packages/engine/src/rng.ts).' },
    { object: 'Date', property: 'now', message: 'The engine is deterministic: no wall clock.' },
    { object: 'performance', property: 'now', message: 'The engine is deterministic: no wall clock.' },
    { object: 'globalThis', property: 'fetch', message: 'The engine does no I/O.' },
    { object: 'globalThis', property: 'setTimeout', message: 'The engine has no timers.' },
  ],
  'no-restricted-syntax': [
    'error',
    { selector: "NewExpression[callee.name='Date']", message: 'The engine is deterministic: no new Date().' },
    { selector: "CallExpression[callee.name=/^(fetch|setTimeout|setInterval)$/]", message: 'The engine does no I/O and has no timers.' },
  ],
  'no-restricted-imports': ['error', { patterns: [{ group: ['node:*', 'fs', 'path', 'http', 'https', 'child_process'], message: 'The engine does no I/O.' }] }],
};

export default [
  { ignores: ['**/node_modules/**', '**/dist/**', '**/build/**', '**/coverage/**', 'reports/**'] },
  {
    files: ['**/*.ts', '**/*.tsx', '**/*.mts'],
    languageOptions: { parser: tseslint.parser, ecmaVersion: 'latest', sourceType: 'module' },
  },
  {
    files: ['packages/engine/src/**/*.ts'],
    rules: ENGINE_PURITY_RULES,
  },
];
