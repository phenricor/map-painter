// Builds a self-contained release: one bundled server file + the compiled web app + LLM fixtures + launchers.
// Runs with Node 22.13+ only (node:sqlite for the saves) — no clone, no pnpm, no node_modules. Usage: pnpm release [version]
//   → release/map-painter-v<version>/ and release/map-painter-v<version>.zip / .tar.gz
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const version = process.argv[2] ?? JSON.parse(readFileSync(join(root, 'apps/server/package.json'), 'utf8')).version;
const name = `map-painter-v${version}`;
const outRoot = join(root, 'release');
const out = join(outRoot, name);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. web app (already built by `pnpm build`, or build it now)
const dist = join(root, 'apps/web/dist');
if (!existsSync(join(dist, 'index.html'))) execFileSync('pnpm', ['build'], { cwd: root, stdio: 'inherit' });
cpSync(dist, join(out, 'web'), { recursive: true });

// 2. server: one ESM file with every dependency inside
await build({
  entryPoints: [join(root, 'apps/server/src/main.ts')],
  outfile: join(out, 'map-painter.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  define: { __MP_BUNDLE__: 'true', 'process.env.MP_VERSION': JSON.stringify(version) },
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
});

// 3. recorded LLM answers (MP_FAKE_LLM=1 lets you try the AI screens without a key)
cpSync(join(root, 'packages/llm/fixtures'), join(out, 'fixtures'), { recursive: true });

// 4. launchers and a short guide
writeFileSync(
  join(out, 'start.sh'),
  `#!/usr/bin/env sh
# map-painter — abre em http://localhost:\${PORT:-8787}
# IA opcional: ANTHROPIC_API_KEY=sk-ant-... ./start.sh   ou   MP_LLM_BACKEND=claude-cli ./start.sh
cd "$(dirname "$0")" && exec node map-painter.mjs
`,
);
chmodSync(join(out, 'start.sh'), 0o755);
writeFileSync(
  join(out, 'start.cmd'),
  `@echo off\r\nrem map-painter - abre em http://localhost:8787\r\nrem IA opcional: set ANTHROPIC_API_KEY=sk-ant-... antes de rodar, ou set MP_LLM_BACKEND=claude-cli\r\ncd /d "%~dp0"\r\nnode map-painter.mjs\r\npause\r\n`,
);
writeFileSync(
  join(out, 'LEIA-ME.md'),
  `# map-painter v${version}

Grand strategy na Europa de 1840–1914. Esta pasta já tem tudo compilado: só precisa do **Node 22.13 ou mais novo** (https://nodejs.org) — os saves usam o SQLite que já vem dentro do Node.

## Rodar

- macOS/Linux: \`./start.sh\` (ou \`node map-painter.mjs\`)
- Windows: dois cliques em \`start.cmd\`

Abra http://localhost:8787. No celular, use o endereço do computador na rede local (ex.: http://192.168.0.10:8787) e "Adicionar à tela inicial".

## IA (opcional)

| Modo | Como |
|---|---|
| API da Anthropic | \`ANTHROPIC_API_KEY=sk-ant-... ./start.sh\` |
| Assinatura do Claude (Claude Code instalado e logado) | \`MP_LLM_BACKEND=claude-cli ./start.sh\` |
| Respostas gravadas, sem custo | \`MP_FAKE_LLM=1 ./start.sh\` |
| Sem IA | \`./start.sh\` — o jogo inteiro funciona offline |

No Windows, defina a variável antes: \`set ANTHROPIC_API_KEY=sk-ant-...\` e depois \`start.cmd\`.

## Onde ficam os dados

\`~/.map-painter/\`: as partidas salvas ficam num banco SQLite (\`map-painter.db\`; o autosave é feito a cada avanço do tempo e há um por campanha), mais o registro de custo da IA (\`usage.jsonl\`) e as sugestões de recurso (\`feature-requests.jsonl\`). Copiar o \`map-painter.db\` leva todas as partidas para outro computador; \`MP_DB\` muda o caminho. A porta muda com \`PORT\`. Código-fonte e documentação: https://github.com/phenricor/map-painter
`,
);

// 5. archives
const tar = join(outRoot, `${name}.tar.gz`);
const zip = join(outRoot, `${name}.zip`);
rmSync(tar, { force: true });
rmSync(zip, { force: true });
execFileSync('tar', ['-czf', tar, name], { cwd: outRoot });
execFileSync('zip', ['-qr', zip, name], { cwd: outRoot });
console.log(`release pronta: ${out}\n  ${zip}\n  ${tar}`);
