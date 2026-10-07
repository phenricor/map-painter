# 10 — Roadmap, riscos e decisões abertas

## 1. Fases

Cada fase termina com `pnpm test` verde, `pnpm autorun:check` dentro das metas aplicáveis e os itens de "Pronto quando" verificados. Não começar a fase N+1 sem a fase N pronta. Dentro de uma fase, a ordem é sugerida.

### Fase 0 — Fundação
Monorepo, lint (com a regra do motor puro), Vitest, Zod schemas do estado, PRNG com fork, `step()` vazio, save/load/migração, replay de log vazio, servidor com proxy LLM + gravação de fixtures + contador de uso, Web Worker com mensagens.
**Pronto quando:** A1 passa em estado vazio; CI roda `pnpm test`; chamada de teste ao LLM via servidor retorna, grava fixture e registra uso; `pnpm llm:record` funciona.

### Fase 1 — Mapa
Pipeline completo (`02-map § 4`), 450–650 províncias com dono de 1840, demografia, adjacência, zonas marítimas, render SVG com zoom/pan, modos Político, Cultura e Religião, painel de província, rótulos, atalhos.
**Pronto quando:** validações do pipeline passam; A9 (carregar < 2 s, recolorir < 50 ms); os 25 itens do checklist histórico conferem; `APPROXIMATIONS.md` escrito.

### Fase 2 — Motor base
Turnos e avanço automático, economia, política (movimentos, revoltas, reformas, contágio), personagens (sucessão, em espera), tecnologia por eras, IA heurística com ambições de conteúdo (históricas + alternativas), diplomacia por menu, infâmia e congressos (por menu, sem LLM), guerra por frentes, paz, formação de nações, Exterior básico, ≥ 30 eventos roteirizados, geradores paramétricos do Diretor (fallback), Crônica estruturada. UI mínima funcional para tudo isso.
**Pronto quando:** A2–A5, A9 passam em autorun sem LLM; cenários de `09 § 4` verdes; B3 "sim" lendo o log estruturado; `reports/latest.md` commitado.

### Fase 3 — Diretor Narrativo
Compilação de ambição com edição pelo jogador, briefing com cache, propostas de todos os tipos, validação completa, orçamento/resistência, memória/dedupe, gatilhos, Conselheiro, marcos e comentários, fixtures e testes de contrato, eval de qualidade. UI de ambição e eventos do Diretor.
**Pronto quando:** A6, A7, A8, A10 passam; eval ≥ 4 em todos os itens; B1, B2 (como Estado) e B8 "sim".

### Fase 4 — Audiências e congressos
Audiências com streaming e structured output, bandas de delta, argumentos repetidos, contrapropostas, promessas, memória de personagem com resumo, congressos com delegações e vazamento, Crise Oriental de 1840 como primeiro congresso com LLM.
**Pronto quando:** testes de banda/repetição/promessa passam; eval de audiências ok; B4 e B6 "sim".

### Fase 5 — Crônica, imprensa, Editor, polimento
Capítulo anual com regeneração, jornais, exportação com mapas, Editor completo com retcon narrado e desfazer, sliders e presets, modo escuro, tutorial de 5 cartões, acessibilidade mínima, verificação de contraste do mapa.
**Pronto quando:** B5, B7 e B3 (lendo a Crônica) "sim"; exportação de uma partida de 74 anos abre e lê bem; smoke de UI verde.

### Fase 6 — Nação sem Estado e conteúdo expandido
Modo movimento, ≥ 60 eventos roteirizados com variantes "outros atores", personagens em espera completos, ambições alternativas para todos os Estados, corrida colonial completa, potências externas com eventos, nações exóticas via congresso.
**Pronto quando:** B2 "sim" jogando como movimento polonês; autorun com 20 seeds mostra ≥ 8 nações formáveis diferentes aparecendo ao menos uma vez no conjunto; cobertura de ambições das IAs conforme `07 § 4`.

## 2. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| LLM gera propostas genéricas ("uma oportunidade surge") | Âncoras obrigatórias; rejeitar texto sem nome próprio do estado do mundo; exemplos fortes no system prompt; eval com rubrica. |
| Custo por partida acima de A10 | Cache de prompt verificado; ritmo trimestral; modelo de rotina para volume; contador visível; modo offline. |
| Mapa de 1840 impreciso | Checklist de 25 fronteiras; overrides manuais; aceitar imprecisão periférica documentada. |
| Guerra abstrata parece "sorteio" | Decomposição da força visível; ruído limitado a ±20%; generais e terreno explícitos. |
| IA heurística previsível | Ambições alternativas; traços de governantes; nudges do Diretor; linhas vermelhas visíveis dão a sensação de "ela tem plano". |
| Jogador trapaceia a conversa diplomática | Bandas de delta; argumentos repetidos valem 0; limite anual; o LLM nunca decide o aceite. |
| Determinismo quebrado por ordem de iteração ou por mudanças em um sistema afetando outro | `sortedIds`; fork de RNG por sistema; testes de § 2 de `09-testing`. |
| Escopo cresce (economia de mercadorias, unidades) | `00-vision § 3.3` é lei; novas ideias vão para `docs/BACKLOG.md`, não para o código. |
| Conteúdo histórico (eventos, personagens) consome mais tempo que o motor | Fase 2 exige só 30 eventos; o resto é Fase 6; geradores paramétricos cobrem lacunas. |
| Fable/Opus mudam comportamento com atualização de modelo | Fixtures gravadas com `model` e data; eval re-rodado ao trocar modelo; prompts versionados em `PROMPTS.md`. |

## 3. Decisões abertas (o implementador decide e registra em `DECISIONS.md`)

1. SVG vs Canvas se o render passar de 600 províncias ou não atingir 60 fps.
2. Projeção exata e tamanho da viewBox.
3. Formato das ilustrações genéricas (SVG próprio minimalista vs. placeholders com ícones).
4. Modelo de rotina padrão: Haiku 4.5 ou Sonnet 5.5 (medir no eval).
5. Nomes definitivos dos ids de Estado (3 letras) e convenção de ids de província para nomes com acento.
6. Se o Zollverein é um único tratado multilateral ou tratados bilaterais com PRU (afeta a DSL `treaty`).
7. Granularidade de `cultures`/`religions` por província: 2 ou 3 entradas máximas por província para simplificar dados.

## 4. Backlog (fora da v1, para `docs/BACKLOG.md`)

Cenário 1815 (Congresso de Viena) · cenário 1870 · mapa do mundo inteiro · mods de ambições compartilháveis · modo "dois Diretores" (um a favor, um contra) · narração em áudio da Crônica · galeria de "histórias" exportadas.
