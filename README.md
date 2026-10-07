# map-painter

Grand strategy pessoal na Europa de 1840–1914, com um Diretor Narrativo opcional movido a LLM. O design completo está em [`docs/`](docs/README.md); este arquivo só diz como rodar.

## Requisitos

- Node 22+ e pnpm 10 (`corepack enable`)
- Opcional: uma chave da API da Anthropic, para o Diretor, as audiências e a crônica em prosa
- Opcional (só para regenerar o mapa): Python 3.11+ com `shapely`, `pyproj` e `numpy`

## Jogar

```sh
pnpm install
pnpm build                                  # compila a interface (apps/web/dist)
ANTHROPIC_API_KEY=sk-ant-... pnpm server    # abre em http://localhost:8787
```

Para usar a sua assinatura do Claude em vez de uma chave da API, com o Claude Code instalado e logado: `pnpm build && pnpm server:claude` (detalhes em [`apps/server/README.md`](apps/server/README.md)).

Sem a chave o jogo funciona inteiro em **modo offline**: eventos roteirizados, geradores e o Diretor de fallback do motor. Para testar a interface das funções de IA sem gastar nada: `MP_FAKE_LLM=1 pnpm server` (respostas gravadas).

Desenvolvimento com recarga: `pnpm dev` (Vite em :5173 com proxy de `/api` para o servidor em :8787).

Saves e o registro de custo ficam em `~/.map-painter/`. Detalhes do servidor: [`apps/server/README.md`](apps/server/README.md).

## Estrutura

| Pasta | O que é |
|---|---|
| `packages/shared` | Tipos, vocabulário da DSL, schemas de conteúdo |
| `packages/content` | Dados: 52 Estados, 186 personagens, 83 eventos, 130 ambições, nações, mapa (635 províncias), `balance.json` |
| `packages/engine` | Motor puro e determinístico (economia, política, diplomacia, guerra por frentes, congressos, nações, eventos, IA, Diretor de fallback, save/replay) |
| `packages/llm` | Prompts, schemas e cliente do LLM; fixtures |
| `apps/web` | Interface (Vite + React); o motor roda num Web Worker |
| `apps/server` | Servidor local (Hono): proxy do LLM, custo, saves |
| `tools/map-pipeline` | Gera o mapa a partir de Natural Earth + geoBoundaries |
| `tools/autorun` | Simulações em lote para calibração e critérios de aceite |

## Testes e calibração

```sh
pnpm test             # vitest: determinismo (1000 turnos), replay, cenários, DSL, Diretor, audiências, LLM, servidor
pnpm typecheck
pnpm lint             # inclui a regra de pureza do motor
pnpm autorun -- --runs 20 --until 1914   # relatório em reports/latest.md
pnpm autorun -- --runs 10 --player heuristic:SAR:italy1870
```

Estado da calibração: [`reports/latest.md`](reports/latest.md). Decisões fora da documentação: [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Dados e licenças

Geometria derivada de Natural Earth (domínio público) e geoBoundaries (DEU: DL-DE-BY-2.0; POL: ODbL). Veja [`tools/map-pipeline/APPROXIMATIONS.md`](tools/map-pipeline/APPROXIMATIONS.md).
