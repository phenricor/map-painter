# 09 — Testes e qualidade

Os testes não são opcionais nem "para depois". Os de determinismo e de contrato com o LLM são o que impede o projeto de virar um cassino de alucinações.

## 1. Pirâmide

| Nível | Ferramenta | Roda em | Objetivo |
|---|---|---|---|
| Unitário (motor, DSL, validação, IA heurística) | Vitest | cada commit | correção |
| Determinismo e replay | Vitest | cada commit | A1 |
| Contrato LLM com fixtures | Vitest + fixtures gravadas | cada commit | A6, A7 |
| Cenários (motor headless) | Vitest | cada commit | A5 e invariantes |
| Autorun em lote | `tools/autorun` | noturno / manual / antes de fechar fase | A2–A4, A8, A10, calibração |
| Smoke de UI | Playwright | antes de fechar fase | nada quebrado |
| Eval de qualidade do LLM (manual) | `pnpm llm:eval` | antes de fechar Fases 3–5 | rubrica |
| Playtest roteirizado | humano/agente | fim de cada fase | critérios B |

`pnpm test` = unitário + determinismo + contrato + cenários. `pnpm test:all` = + autorun curto (5 seeds, até 1870) + smoke.

## 2. Determinismo e replay

- `step()` com seed fixa 1.000 turnos → hash do estado idêntico em 2 execuções (eram 3; ver DECISIONS "CI mais rápido").
- Save → load → 120 turnos ≡ 120 turnos sem save (hash).
- Replay do log de uma partida gravada (com respostas do LLM gravadas) reproduz o estado final (hash).
- Fork de RNG: mudar o número de sorteios no sistema `economy` não altera os resultados de `war` no mesmo turno.
- Lint: `Math.random`, `Date`, `performance.now`, `fetch`, `setTimeout` proibidos em `packages/engine` (regra ESLint com teste do próprio lint).
- Iteração ordenada: teste que embaralha a ordem de inserção dos `Record`s do estado inicial e verifica hash idêntico após 100 turnos.

## 3. Contrato com o LLM

- **Fixtures**: `packages/llm/fixtures/<função>/<nome>.json` com `{ request, response, model, recordedAt }`. Gravadas via `pnpm llm:record <função> <nome>`. CI roda apenas com fixtures; a variável `LLM_LIVE=1` habilita chamadas reais em testes marcados `live` (nunca em CI).
- **Compilação de ambição**: 20 fixtures diversas — históricas (Itália, Alemanha, Polônia), exóticas (Otomanos católicos, Luxemburgo naval, Papa protestante, Estados Unidos da Europa), curtas ("quero a Itália"), longas, em pt-BR com erros de digitação. Todas compilam para 3–7 marcos válidos; o último marco é verificável; `plausibility` monotonicamente menor para as exóticas.
- **Validação de propostas**: cada linha da tabela `04-director § 8.2` tem fixture que **deve ser rejeitada** com o código de motivo correto. Mais: resposta vazia, JSON truncado, campo extra, enum inválido, texto de 500 palavras, 5 escolhas, `expiresInTurns: 1` → rejeitada, sem exceção, estado inalterado (hash), fallback acionado.
- **Audiências**: `delta: 9` → cortado para 5; `delta: +3` com todos `argumentTags` já usados → 0; `asks` com província inexistente → descartada a ask, mantida a resposta; promessa detectada vira `MemoryEntry`.
- **Orçamento**: proposta com soma de pesos exatamente no limite aceita; +1 rejeitada.
- **Anacronismo**: "telefone" em 1848 → texto reescrito (fixture do modelo de rotina) e efeitos mantidos.

### 3.1 Eval de qualidade (manual, `pnpm llm:eval`)

Roda 10 briefings reais (5 ambições × 2 momentos) e imprime as propostas para avaliação humana com rubrica de 1–5 em: ancoragem em fatos, plausibilidade histórica, presença de custo/risco, qualidade do pt-BR, ausência de anacronismo, variedade vs. propostas anteriores. Meta: média ≥ 4 em todos; nenhum item < 3. Resultados em `docs/EVALS.md` com data, modelo e versão do prompt. Para audiências: 5 conversas roteirizadas (bajulação, ameaça vazia, oferta concreta, repetição, promessa) com resultado esperado de `delta` por turno.

## 4. Cenários (motor headless)

| Cenário | Esperado |
|---|---|
| Estado com tesouro 0 e dívida no limite, sem guerra | reestruturação em ≤ 12 meses; receita positiva em ≤ 36; estabilidade ≥ −50 em 10 anos (A5) |
| Estado com estabilidade −100, sem guerra | ≥ −50 em ≤ 25 meses (recuperação +2/mês) |
| Guerra GP × GP sem paz aceita | evento "Paz branca por exaustão" no mês 72 |
| Revolução vitoriosa em FRA | +15 em movimentos iguais de BEL, PRU, AUS, SAR, ESP no mesmo ano (contágio) |
| PRU satisfaz condições de formar Alemanha | formação disponível; ao formar, `DEU` existe, `PRU` não, personagens mantidos, cores herdadas |
| Jogador perde todo o território | evento de continuidade; estado válido; jogo continua |
| Evento com escolha | não expira antes de 3 turnos; ao expirar aplica `default` |
| Infâmia 80 | congresso convocado em ≤ 6 meses; nenhuma guerra automática |
| Editor: cada operação da tabela `06 § 2` | invariantes de integridade mantidas; operação inválida recusada com motivo |
| Promessa quebrada | relações −20, `opinionOf` −30, entrada `betrayal` |
| Ruído de batalha | 10.000 resoluções: razão resultado/força esperada dentro de ±20% |
| Marco com `random` | compilador rejeita |
| Ambição com `deadline` vencido | status `failed`, evento de reflexão, jogo continua |
| Cessão sem enclaves (03 § 6.4) | província cedida só se liga ao novo dono por terra (direto ou pelo tratado) ou pelo litoral ao alcance dos portos; cabeça de ponte não leva o interior (`borders.test.ts`) |
| Guerra civil com apoiador estrangeiro | o apoiador nunca é tomado pelo rebelde; nenhuma grande potência fica "morta" com terras; guerras civis acabam em < 48 meses (`borders.test.ts`) |
| Parlamento (03 § 3.6) | câmaras de 100 cadeiras nos Estados constitucionais; coalizões mínimas e contíguas; reformas por votos; sem maioria, escolha do jogador ou piloto automático; quedas de minoria (`parliament.test.ts`) |
| Veto por regime (03 § 3.7.4) | parlamentar bloqueia (sem decreto); constitucional decreta com capital −25 e legitimidade −6; corte decreta mais barato (`factions.test.ts`) |
| Iniciativas (03 § 3.7.5) | 2 por ano, +1 legitimidade ≥ 70, +1 ministro brilhante, +1 em guerra, nunca mais de 5; sem iniciativa ou capital, a ação é recusada (`factions.test.ts`) |
| Acordo interno (03 § 3.7.6) | fecha só se ofertas ≥ pedido × fator; compromisso retira o veto; acordo fora do cardápio é descartado (`factions.test.ts`) |
| Prévia política (03 § 3.7.9) | a prévia não muda o estado (hash igual antes e depois); o que a prévia mostra é o que a ação aplica; a agenda tem no máximo 3 leis (`factions.test.ts`) |
| Conselheiro na política (03 § 3.7.9) | o cardápio traz leis, grupos e partidos com ids; propostas vetadas são recusadas com o motivo; acordos que não fecham abrem a conversa (`factions.test.ts`) |
| Rede ferroviária (03 § 2.7) | rede parte da capital; ocupação corta; portos ligam ilhas; ganho projetado = o que a economia lança (`railways.test.ts`) |
| População (spec 0.9.0) | natalidade e mortalidade = soma das partes; tecnologias de saúde reduzem a mortalidade no valor mostrado; alvo de pobreza = soma das partes; destino fechado ≤ 10% do aberto; assimilação mais rápida com escola, tolerância e cultura aceita, em ordem; minoria histórica estável; êxodo rural conserva a população do Estado; registro anual bate com a variação; save antigo ganha as leis e a pobreza; replay atravessa janeiro (`population-090.test.ts`) |
| Proposta de investimento (03 § 2.6) | parte ≤ tesouro + saldo projetado × 12; prazo = parte ÷ saldo, entre 3 e 12 meses; contrapartida ≤ 35% do saldo; paga-se em ≤ 25 anos; saldo negativo → nenhuma proposta (`opportunities.test.ts`) |

## 5. Autorun

`pnpm autorun --runs 20 --seed-base 1000 --until 1914 --llm off|recorded --player none|heuristic:<STATE>:<ambition-fixture> --resistance 50`

Produz `reports/autorun-<data>.json` e um resumo em markdown com: guerras (contagem, duração média, participantes), ondas revolucionárias, unificações/dissoluções, mudanças de regime, maior Estado (% províncias) por década, províncias que trocaram de dono, distribuição de prestígio, falências, congressos (convocados/bem-sucedidos), custo estimado de tokens (com `recorded`), tempo de execução (A9).

Desde a 0.9.0, o resumo traz também a população de 1914 por área e pelos Estados de 1840, e a emigração acumulada da Europa para as Américas e a Oceania, contra as metas da spec 0.9.0 § 7.1.

`pnpm autorun:check` falha se A2, A3, A4, A9 ou A10 não valem. Rodar após toda mudança em `balance.json` ou em `systems/`. O relatório mais recente fica commitado em `reports/latest.md` para que a calibração seja rastreável.

### 5.1 Portões de plausibilidade (W-P)

`pnpm autorun --runs 12 --plausibility --label plausibility` mede os arcos históricos de 1840 a 1910 (até 1910, salvo `--until`), em várias sementes e sem jogador. O resumo ganha a tabela dos portões e uma linha por execução; com `--check`, uma falha W-P também falha.

As medidas são feitas no laço do autorun (`tools/autorun/src/simulate.ts`), a cada janeiro, sobre o estado do motor (Estados, províncias, guerras, níveis). O motor não muda. As faixas são **[AJUSTÁVEL]** e ficam em `tools/autorun/src/plausibility.ts`, como as dos portões W-A em `cli.ts`.

| ID | Critério | Faixa inicial |
|---|---|---|
| W-P1 | **Unificação alemã:** a Alemanha (ou a Grande Alemanha) é formada, um só Estado detém ≥ 60% das províncias-núcleo da Alemanha, ou algum Estado pode formá-la. Mostra o ano mediano (história: 1871). | em 50–90% das execuções |
| W-P2 | **Unificação italiana:** idem para a Itália (história: 1861). | em 50–90% das execuções |
| W-P3 | **Grandes potências:** de 4 a 7 em toda amostra anual. Mostra mínimo, máximo e mediana por execução. | ≤ 20% das execuções saem da faixa |
| W-P4 | **Duração das guerras:** mediana das guerras encerradas, somando as execuções. Mostra o p90. | mediana < 30 meses |
| W-P5 | **Potências de 1840 anexadas ou destruídas** até o fim. Trocar de nome (Prússia → Alemanha) não conta. | ≤ 10% das potências |
| W-P6 | **Províncias com outro dono no fim:** o dono final não é o de 1840. A troca de nome é seguida até o Estado de origem. | mediana entre 25% e 55% |

Uma falha é relatório para calibrar, não motivo para roteirizar a história.

## 6. Jogador-heurístico

`tools/autorun/heuristic-player.ts`: joga um Estado seguindo a ambição de forma gananciosa — escolhe a opção de evento que mais avança marcos (avaliando efeitos contra as condições), aceita oportunidades, recusa complicações pela saída mais barata, aloca frentes proporcionalmente à ameaça, propõe paz ao atingir objetivos, investe por prioridade derivada dos marcos, faz audiências por menu (sem LLM). Usado para A8 com LLM gravado: fixtures de uma partida completa por Estado-teste (SAR "Itália até 1870", OTT "Tanzimat triunfante", PRU "Alemanha"), em 3 níveis de resistência (10, 50, 90), 20 seeds cada.

## 7. Playtests roteirizados (critérios B)

Ao final das fases 3, 4, 5 e 6, executar os roteiros B1–B8 (`00-vision § 2.2`) atribuídos à fase e registrar em `docs/PLAYTESTS.md`: data, fase, roteiro, resultado sim/não, duração, observações, bugs abertos (links). Uma fase só é "pronta" com os roteiros atribuídos em "sim".

| Fase | Roteiros |
|---|---|
| 2 | B3 (lendo o log estruturado) |
| 3 | B1, B2 (como Estado), B8 |
| 4 | B4, B6 |
| 5 | B5, B7, B3 (lendo a Crônica) |
| 6 | B2 (como movimento) |

## 8. Smoke de UI (Playwright)

Nova partida → escolher Estado → escrever ambição → ver marcos → fim do turno ×12 → abrir evento e escolher → abrir audiência (fixture) → salvar → recarregar → carregar → hash do estado igual. Roda contra o servidor em modo fixtures.

## 0.17.0 — Política viva
- **Motor:** `laws-0170`, `parties-0170`, `government-0170`, `grudge-0170`, `internal-0170` (eventos internos, catálogo, agenda, briefing) e `subgroups-0170` (subgrupos, hegemonia, rostos, Interior, regras da IA). Esses testes cobrem os critérios da spec.
- **Calibragem:** `politics-050` pol-8 (vetos e conspirações das IAs), com a linha de veto e a de conspiração em `balance.json`.
- **Ainda sem portão automático:** a frequência de eventos internos (evi-7), a fração de pautas do governo que caem (par-5) e os golpes e jacqueries por partida (ran-5). Ficam para a próxima rodada do autorun.
- **e2e no celular:** `apps/web/e2e/politics-0170.mjs` (Governo, Grupos, Câmara, opções da lei, política do Interior, sem rolagem lateral).

## 0.17.1 — Revisão da Política viva
- **Motor:** `politics-0171` — rev-1 (toda opção de toda lei diz o que faz: efeitos, travas, destravas ou grupos a favor e contra, com o sinal certo), rev-2 (o selo da linha compara a opção de hoje à agenda; no máximo dois grupos de cada lado, nunca o mesmo nos dois) e rev-3 (subgrupos seguem o país: mais tecnologia sobe ferro e carvão e cientistas; rancor faz um subgrupo perder espaço).
- **Medição (sonda de 30 anos, sem portão automático):** 582 de 872 grupos mudaram de composição, 144 trocas de hegemonia e 34 subgrupos novos.
- **e2e no celular:** `apps/web/e2e/politics-0170.mjs` cobre as abas novas (Governo, Partidos, Grupos, Leis com subabas e rostos, modal da lei com efeitos, acordo).

## 0.17.2
- **Motor:** `politics-0172` — rev-5 (benefício e custo de hegemonia para todo tipo, chaves conhecidas; a de lei soma aos efeitos das leis), rev-6 (título pelo hegemônico ou "dividido"; "Se ♛" nos demais; nome de opção arredondado), rev-7 (pauta derrotada tira a exigência, espera de 16 meses) e rev-8 (proposta vetada fora do conselho por 12 meses).
- **e2e no celular:** `apps/web/e2e/demand.mjs` cobre as regiões e "Ver no mapa" na exigência.

## 0.17.3
- **Motor:** `politics-0173` — rev-10 (neutralidade trava entrar numa guerra por aliança; política aberta não), rev-11 (toda opção de tarifa tem taxa, sem NaN) e rev-12 (favor a subgrupo sem dinheiro no Tesouro não acontece e não vira dívida). `politics-0172` rev-9: compra e cessão consentida não ficam revisáveis.
- **IA:** `packages/llm/test/pipeline.test.ts` lê as instruções no bloco de sistema e confere a marca de cache na primeira mensagem.

## 0.17.5
- **IA:** `packages/llm/test/lookups-0175.test.ts` — no modo assinatura, a Crônica e a Sessão recebem as consultas ao mapa (só com o retrato do mapa e sem as ferramentas do motor); `listar_provincias` dá os ids de um Estado ("China" vale); as âncoras vão no prefixo em cache, não na mensagem; "Reino Unido" não cita Havaí, Duas Sicílias e outros "Reinos". `pipeline.test.ts`: as instruções do Diretor e o resumo com as âncoras têm cada um o seu ponto de cache.

