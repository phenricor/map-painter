# @mp/server

Servidor local do map-painter (Node 22 + Hono). Guarda a chave da API (ela nunca vai ao navegador), faz o proxy das chamadas ao LLM, registra o custo em `~/.map-painter/usage.jsonl`, grava saves em `~/.map-painter/saves/` e serve a web compilada.

O servidor **só devolve propostas**: o motor (no Worker do navegador) valida, aplica ou rejeita, e decide o aceite diplomático.

## Rodar com o LLM de verdade

```sh
ANTHROPIC_API_KEY=sk-ant-... pnpm build && pnpm server
```

Abra http://localhost:8787. Porta configurável com `PORT`.

## Rodar com a sua assinatura do Claude (sem chave da API)

Com o [Claude Code](https://code.claude.com/docs/en/setup) instalado e logado na sua conta (`claude` uma vez no terminal):

```sh
pnpm build && pnpm server:claude      # = MP_LLM_BACKEND=claude-cli pnpm server
```

Cada chamada do jogo vira um `claude -p` independente: o prompt do jogo substitui o do Claude Code, o contexto montado pelo motor (com a memória da campanha) vai inteiro na chamada, e nada fica em sessão — sem ferramentas, sem MCP, sem `CLAUDE.md`, sem histórico salvo. A chave `ANTHROPIC_API_KEY`, se existir, é tirada do ambiente da chamada para não cobrar da API. As chamadas consomem os limites da sua assinatura e são mais lentas que a API (um processo por chamada).

| Variável | Para quê |
|---|---|
| `MP_CLAUDE_BIN` | caminho do executável (padrão `claude`) |
| `MP_CLAUDE_ARGS` | argumentos extras, separados por espaço |
| `MP_CLAUDE_TOOLS` | valor de `--tools` (padrão vazio = nenhuma); `-` omite o flag |
| `MP_CLAUDE_KEEP_KEY=1` | não remove `ANTHROPIC_API_KEY` do ambiente |

## Memória da campanha

Como nenhuma chamada lembra das anteriores, o Diretor, os interlocutores e o cronista podem deixar até 3 notas por resposta (`memory`). O motor valida, limita e guarda as notas no save, e devolve a parte relevante em cada prompt. Você vê, acrescenta e apaga notas no Diário → Memória.

## Outros modos

| Modo | Comando | O que acontece |
|---|---|---|
| Sem LLM | `pnpm server` | `/api/health` responde `llm: false`; o jogo usa eventos roteirizados e geradores (fallback). |
| LLM falso | `MP_FAKE_LLM=1 pnpm server` | As rotas de LLM respondem com as fixtures de `packages/llm/fixtures` (ciclando por função), passando pela mesma validação. Bom para testar a UI sem chave. |
| Desenvolvimento | `pnpm dev` | Vite em :5173 com proxy de `/api` para :8787. |

Variáveis: `MP_HOME` (troca `~/.map-painter`), `MP_LLM_STRUCTURED=tool` (força saída estruturada por ferramenta em vez de `output_config`).

## Rotas

- `GET /api/health` → `{ ok, llm, mode: 'live' | 'claude-cli' | 'fake' | 'off', models, version, prompts }`
- `GET /api/usage?game=` → `{ totalUsd, calls, byFn }`
- `POST /api/llm/director/propose` `{ request }` → `{ proposal }` (1 nova tentativa se a saída não passar no schema)
- `POST /api/llm/director/compile` `{ context, feedback? }` → `{ ambition, draft }` (`context` = `GameHost.compileContext(texto)`)
- `POST /api/llm/audience` `{ context, history, message, mood? }` → `AudienceReply` (`context` = `GameHost.audienceContext(...)`)
- `POST /api/llm/chronicle/chapter` `{ request }` → `{ prose, title, memory }`
- `POST /api/llm/director/advisor` `{ briefing, question }` → `{ text }`
- `POST /api/llm/director/retcon` `{ request }` → `{ narration, proposal }`
- `GET /api/saves`, `POST /api/saves` `{ name, file }`, `GET /api/saves/:name`

Falhas do modelo (recusa, `max_tokens`, saída fora do schema, timeout de 60 s) viram HTTP 502; o cliente envia `llm.timeout` e o motor usa o fallback.

## Fixtures

`pnpm llm:record <fn> <nome> [--state OTT --text "…"]` faz uma chamada real (exige a chave) e grava `packages/llm/fixtures/<fn>/<nome>.json`. As fixtures atuais foram escritas à mão e estão marcadas para regravação.
