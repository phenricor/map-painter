# Estruturas de poder: mapa de escopo

Preparação para a versão 1. A revisão é incremental: nada novo, só refazer o que existe. As quatro estruturas são Ambição, Diplomacia, Administração e Política. A Ambição vem primeiro porque conecta as outras três: ela diz o que o Estado quer, e as outras três são os meios.

## Processo (acordado)

Cada estrutura passa pelas mesmas etapas, sempre nesta ordem. Uma etapa só começa quando a anterior foi fechada pelo responsável de produto.

1. **Inventário.** Como funciona hoje, tirado do código. Cada regra numerada. Só descreve, não opina.
2. **Diagnóstico.** O que está quebrado, injusto, irrealista, sem graça ou redundante.
3. **Proposta.** Regras revisadas, com alternativas.
4. **Decisão.** O responsável aprova, corta ou ajusta cada regra.
5. **Spec congelada.**
6. **Implementação.** Só o que está na spec.
7. **Verificação e release.**

### Formato de regra

Cada regra traz:

- um `ID` e o enunciado;
- o gatilho, o efeito e os números, marcados **[AJUSTÁVEL]** ou **[INVARIANTE]**;
- a base histórica;
- o que o jogador vê e decide;
- os quatro critérios:
  - **funcional:** nenhuma regra morta, e o jogador vê a causa e o efeito;
  - **justa:** a mesma regra para a IA e para o jogador, e nenhuma punição sem aviso;
  - **realista:** prática da época, 1840–1914;
  - **divertida:** a decisão tem um custo real.

### Prefixos

| Estrutura | Inventário (como é) | Regra nova (proposta e spec) |
|---|---|---|
| Ambição | `AMB-I-nn` | `AMB-nn` |
| Diplomacia | `DIP-I-nn` | `DIP-nn` |
| Administração | `ADM-I-nn` | `ADM-nn` |
| Política | `POL-I-nn` | `POL-nn` |

## Arquivos por estrutura

A lista vem da leitura do código. Para Diplomacia, Administração e Política ela ainda é provisória e será confirmada no inventário de cada uma.

### Ambição: lida a fundo para o inventário 01

- **Motor:**
  - `packages/engine/src/systems/ambitions.ts`: marcos, prazo, fracasso, marcos impossíveis, próxima ambição da IA;
  - `systems/road.ts`: o "caminho";
  - `systems/guide.ts`: "Como avançar".
- **Criação:**
  - `state/create.ts`: sorteio das ambições da IA;
  - `host.ts` (`compileContext`, `validateAmbition`);
  - `tick.ts` (`ambition.set`, `ambition.abandon`, `ambition.milestone`).
- **Diretor:**
  - `director/budget.ts`: orçamento pelo atraso;
  - `director/director.ts`: gatilhos e nudges;
  - `director/briefing.ts`;
  - `director/fallback.ts`;
  - `rules/effects.ts` (`ambition.addMilestone`, `ambition.addAntagonist`).
- **Conteúdo:**
  - `packages/content/ambitions/*.json`: 257 ambições prontas para 109 Estados;
  - `packages/shared/src/content.ts` (`AmbitionDefSchema`);
  - `balance.ts` (`ambitionFlow`).
- **LLM:** `packages/llm/src/prompts/compile.ts`, que transforma texto livre em ambição.
- **Telas:**
  - `apps/web/src/components/LeftPanel.tsx`: folha da Ambição e declaração;
  - `AmbitionParts.tsx`;
  - `StartScreen.tsx`: ambição pronta na escolha do país;
  - `StatePanel.tsx` (`AmbitionRoad`).

### Diplomacia: provisório

- **Núcleo:** `diplomacy.ts` (aceitação S/T, ações), `treaties.ts`, `allies.ts`, `spheres.ts`.
- **Rivalidade e reputação:** `rivals.ts`, `grudge.ts`, `favors.ts`.
- **Paz:** `peace.ts`, `peaceTalks.ts`, `mediation.ts`.
- **Concertos e blocos:** `congress.ts`, `convene.ts`, `blocs.ts`.
- **Audiências:** `agenda.ts` (pauta aberta de audiência), `audience.ts`.
- **Território e influência:** `plays.ts` (jogadas), `integration.ts`, `exterior.ts`.

### Administração: provisório

- **Território:** `regions.ts`, `territory.ts`, `capital.ts`.
- **Ordens e programas:** `orders.ts`, `automation.ts`.
- **Gabinete:** `cabinet.ts`, `council.ts` (gabinete e conselho).
- **Fronteira com outras estruturas:**
  - `loyalty.ts` e `dominion.ts`, que também tocam a Diplomacia;
  - `economy.ts` e `fund.ts`, só na parte de investimentos.

### Política: provisório

- **Partidos e parlamento:** `politics.ts`, `parties.ts`, `parliament.ts`, `congress-floor.ts`.
- **Leis:** `bills.ts`, `laws.ts`, `lawbook.ts`.
- **Grupos de interesse:** `factions.ts`, `subgroups.ts`, `grievance.ts`.
- **Governo:** `government.ts`, `govagenda.ts` (agenda do governo), `opinion.ts`.
- **Petições e corte:** `petitions.ts`, `court.ts`.

## Onde as estruturas se cruzam

A Ambição é a origem. As setas mostram onde ela já alimenta outra estrutura hoje.

| Ambição alimenta → | Como, hoje |
|---|---|
| Diplomacia | `strategy.align/contain` entra na aceitação (S) e na atitude. Linhas vermelhas geram ultimato e CB. Uma província citada num marco não está à venda. |
| Diplomacia (guerra) | Os alvos da ambição pesam na decisão de guerra da IA, na escolha de províncias na paz e no apoio de terceiros. |
| Administração | O caminho (`path`) puxa as obras e a ordem da pesquisa. O gabinete dá peso extra ao que está no caminho. |
| Política | Os passos de lei do caminho entram na agenda do governo com peso 3 e aparecem no detalhe de cada lei. |
| Mundo | O tema `unification` habilita plebiscitos e o campeão de movimentos. O tema `colonial` muda a colonização e a disputa por terras externas. |

## Fora do escopo desta revisão

- Guerra (teatros, plano, paz): só aparece onde a ambição a alimenta.
- Economia, população, tecnologia.
- Diretor narrativo como um todo. Entra só a parte em que ele lê ou altera a ambição.
