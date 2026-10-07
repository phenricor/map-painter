# @mp/server

Servidor local do map-painter (Node 22 + Hono). Guarda a chave da API (ela nunca vai ao navegador), faz o proxy das chamadas ao LLM, registra o custo em `~/.map-painter/usage.jsonl`, grava saves em `~/.map-painter/saves/` e serve a web compilada.

O servidor **só devolve propostas**: o motor (no Worker do navegador) valida, aplica ou rejeita, e decide o aceite diplomático.

## Rodar com o LLM de verdade

```sh
ANTHROPIC_API_KEY=sk-ant-... pnpm build && pnpm server
```

Abra http://localhost:8787. Porta configurável com `PORT`.

## Outros modos

| Modo | Comando | O que acontece |
|---|---|---|
| Sem LLM | `pnpm server` | `/api/health` responde `llm: false`; o jogo usa eventos roteirizados e geradores (fallback). |
| LLM falso | `MP_FAKE_LLM=1 pnpm server` | As rotas de LLM respondem com as fixtures de `packages/llm/fixtures` (ciclando por função), passando pela mesma validação. Bom para testar a UI sem chave. |
| Desenvolvimento | `pnpm dev` | Vite em :5173 com proxy de `/api` para :8787. |

Variáveis: `MP_HOME` (troca `~/.map-painter`), `MP_LLM_STRUCTURED=tool` (força saída estruturada por ferramenta em vez de `output_config`).

## Rotas

- `GET /api/health` → `{ ok, llm, mode, models, version, prompts }`
- `GET /api/usage?game=` → `{ totalUsd, calls, byFn }`
- `POST /api/llm/director/propose` `{ request }` → `{ proposal }` (1 nova tentativa se a saída não passar no schema)
- `POST /api/llm/director/compile` `{ context, feedback? }` → `{ ambition, draft }` (`context` = `GameHost.compileContext(texto)`)
- `POST /api/llm/audience` `{ context, history, message, mood? }` → `AudienceReply` (`context` = `GameHost.audienceContext(...)`)
- `POST /api/llm/chronicle/chapter` `{ request }` → `{ prose, title }`
- `POST /api/llm/director/advisor` `{ briefing, question }` → `{ text }`
- `POST /api/llm/director/retcon` `{ request }` → `{ narration, proposal }`
- `GET /api/saves`, `POST /api/saves` `{ name, file }`, `GET /api/saves/:name`

Falhas do modelo (recusa, `max_tokens`, saída fora do schema, timeout de 60 s) viram HTTP 502; o cliente envia `llm.timeout` e o motor usa o fallback.

## Fixtures

`pnpm llm:record <fn> <nome> [--state OTT --text "…"]` faz uma chamada real (exige a chave) e grava `packages/llm/fixtures/<fn>/<nome>.json`. As fixtures atuais foram escritas à mão e estão marcadas para regravação.
