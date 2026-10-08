# Map Painter — Documentação de design

**Versão:** 1.1 · **Data:** 2026-10-07 · **Status:** aprovado para implementação

Esta pasta é a fonte de verdade do projeto. Quando algo aqui conflitar com uma preferência de implementação, vale a documentação; quando ela for omissa, decida pelo que melhor serve os critérios de sucesso (`00-vision.md`, Seção 2) e registre em `DECISIONS.md`.

## Ordem de leitura

| # | Documento | O que define | Leia antes de |
|---|---|---|---|
| 0 | [`00-vision.md`](00-vision.md) | Para quem é o jogo, pilares, critérios de sucesso, escopo | qualquer código |
| 1 | [`01-architecture.md`](01-architecture.md) | Stack, monorepo, invariantes técnicas, modelo de estado, fronteira do LLM, custo | Fase 0 |
| 2 | [`02-map.md`](02-map.md) | Fontes, pipeline, dados por província, render, checklist histórico | Fase 1 |
| 3 | [`03-engine-systems.md`](03-engine-systems.md) | Loop de turno, economia, política, personagens, diplomacia, guerra, tecnologia, Exterior, IA heurística | Fase 2 |
| 4 | [`04-director.md`](04-director.md) | Ambições, Diretor Narrativo, eventos, DSL de condições e efeitos, validação | Fase 3 |
| 5 | [`05-audiences.md`](05-audiences.md) | Diplomacia conversacional, memória de personagens, congressos | Fase 4 |
| 6 | [`06-chronicle-editor-settings.md`](06-chronicle-editor-settings.md) | Crônica, imprensa, Editor (Intervenção), filosofia de dificuldade, sliders | Fase 5 |
| 7 | [`07-content-1840.md`](07-content-1840.md) | Estados, culturas, religiões, personagens, ambições das IAs, calibração inicial | Fases 2 e 6 |
| 8 | [`08-ui.md`](08-ui.md) | Layout, painéis, eventos, audiências, princípios visuais | Fases 1–5 |
| 9 | [`09-testing.md`](09-testing.md) | Pirâmide de testes, determinismo, contrato do LLM, autorun, playtests | todas as fases |
| 10 | [`10-roadmap.md`](10-roadmap.md) | Fases, critérios de "pronto", riscos, decisões abertas | planejar qualquer fase |
| 11 | [`11-world-map.md`](11-world-map.md) | Mapa mundial: horizonte, esferas, interesses, projeção naval, árvore de tecnologia, colonização (em discussão) | Fases W1–W7 |
| — | [`PROMPTS.md`](PROMPTS.md) | Versão legível dos prompts do LLM | Fases 3–5 |
| — | [`GLOSSARY.md`](GLOSSARY.md) | Vocabulário do projeto | em dúvida sobre um termo |
| — | [`DECISIONS.md`](DECISIONS.md) | Registro de decisões do implementador (append-only) | ao decidir algo não coberto |
| — | [`BACKLOG.md`](BACKLOG.md) | Ideias aceitas mas ainda não agendadas | ao planejar a próxima leva |

## Convenções

- **[INVARIANTE]** — regra que nunca pode ser violada, em nenhuma fase, nem "temporariamente". Deve ter teste correspondente em `09-testing.md`.
- **[AJUSTÁVEL]** — valor inicial; calibrar com `tools/autorun` e registrar o valor final em `packages/content/balance.json`.
- Tudo que o jogador lê (eventos, diplomacia, crônica, UI) é em **português do Brasil**. Identificadores de código, dados e prompts internos são em inglês.
- Referências cruzadas usam `documento § seção` (ex.: `04-director § 6`).
- Trechos de código são ilustrativos de forma e nomes; a implementação pode mudar detalhes de tipo desde que preserve o significado.
