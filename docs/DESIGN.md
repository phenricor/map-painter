# Map Painter — Documento de Design

**Versão:** 1.0 · **Data:** 2026-10-07 · **Status:** aprovado para implementação
**Público:** o agente (ou pessoa) que vai implementar o jogo. Este documento é a fonte de verdade. Quando algo aqui conflitar com uma preferência sua de implementação, vale o documento; quando o documento for omisso, decida pelo que melhor serve a Seção 2 (critérios de sucesso) e registre a decisão em `docs/DECISIONS.md`.

---

## 0. Como usar este documento

1. Leia as Seções 1 e 2 inteiras antes de qualquer código. Elas definem *para quem* o jogo é e *o que* significa acertar.
2. Implemente pelas fases da Seção 18, na ordem. Cada fase tem critérios de "pronto" verificáveis. Não comece a fase N+1 sem a fase N verde.
3. A Seção 17 (testes) não é opcional nem "para depois". Os testes de determinismo e de contrato com o LLM são o que impede o projeto de virar um cassino de alucinações.
4. Regras marcadas com **[INVARIANTE]** nunca podem ser violadas, em nenhuma fase, nem "temporariamente".
5. Regras marcadas com **[AJUSTÁVEL]** são valores iniciais; o implementador deve calibrá-los com as simulações automáticas da Seção 17.5 e documentar os valores finais em `packages/content/balance.json`.
6. Tudo que o jogador lê (eventos, diplomacia, crônica, UI) é em **português do Brasil**. Identificadores de código, dados e prompts internos são em inglês.

---

## 1. Visão

### 1.1 Em uma frase

Um *grand strategy* de mapa, estilo Victoria 2 / EU4, começando na Europa de 1840, em que um **Diretor Narrativo** (LLM) transforma a ambição contrafactual do jogador em uma história plausível, com oportunidades e complicações, em vez de puni-lo por se desviar da história real.

### 1.2 O problema que resolvemos

Nos grand strategy tradicionais a dificuldade vem de sistemas que **penalizam o desvio da história**: *overextension*, coalizões, desastres, IA que "sabe" que você está fora dos trilhos. A consequência é que histórias interessantes ("uma China católica", "um Império Otomano constitucional e industrial", "uma Polônia restaurada em 1850") só acontecem com *cheats*, e o cheat mata a tensão.

O jogador deste projeto quer:

- **Dinamismo**: o mundo muda, as potências se movem, acontecem coisas — mesmo quando ele não faz nada.
- **Aventura e narrativa**: ser protagonista de uma história alternativa que ele mesmo imaginou.
- **História e diplomacia** como foco; guerra e economia como suporte, não como planilha.
- **Dificuldade narrativa, não aritmética**: desafio vindo de rivais, dilemas e reviravoltas, não de bloqueios de sistema.

### 1.3 Pilares (ordem de prioridade)

| # | Pilar | O que significa na prática |
|---|---|---|
| P1 | **A ambição do jogador é o roteiro** | O jogo existe para tornar a ambição declarada *possível e dramática*. Nunca impossível, nunca gratuita. |
| P2 | **O mundo é vivo** | IAs têm ambições próprias (históricas ou randomizadas). Em 75 anos de jogo acontecem guerras, revoluções, unificações e colapsos *sem* intervenção do jogador. |
| P3 | **Diplomacia é conversa** | Negociar é falar com um personagem que tem memória, personalidade e interesses, não clicar em "+25 relações". |
| P4 | **A IA propõe, o motor dispõe** | **[INVARIANTE]** O LLM nunca escreve no estado do jogo. Ele produz propostas estruturadas que o motor valida e aplica, ou rejeita. |
| P5 | **Fracasso gera história, não game over** | Perder uma guerra, uma revolução ou o trono abre novos caminhos. Não existe tela de derrota antes de 1914. |
| P6 | **Simples de aprender, profundo de contar** | Menos micro, mais decisão. Se um sistema exige planilha para ser jogado bem, ele está errado. |

### 1.4 O que o jogo NÃO é

- Não é um simulador econômico de pops (Victoria 3). Economia existe para financiar decisões e gerar tensões políticas.
- Não é um wargame. Guerra é resolvida por frentes/teatros, não por unidades individuais.
- Não é multiplayer. Nunca. Isso libera o design para confiar no LLM e no jogador.
- Não é um gerador de texto aleatório. Toda saída da IA é ancorada no estado do mundo e validada.

---

## 2. Critérios de sucesso (aceitação)

O jogo está "certo" quando TODOS os critérios abaixo são verdadeiros. Os critérios A são verificáveis por testes automáticos (Seção 17); os critérios B são verificados em sessões de *playtest* com roteiro (Seção 17.7).

### 2.1 Critérios A — automáticos

| ID | Critério | Como medir |
|---|---|---|
| A1 | **Determinismo.** Mesma seed + mesmas ações + mesmas respostas gravadas do LLM ⇒ mesmo estado final, byte a byte. | Teste de replay (17.2). |
| A2 | **Dinamismo basal.** Em 20 simulações automáticas 1840→1914 sem jogador, cada uma produz: ≥ 6 guerras entre Estados, ≥ 3 ondas revolucionárias afetando ≥ 3 Estados, ≥ 1 unificação ou dissolução de Estado, ≥ 2 mudanças de regime. | Autorun (17.5). |
| A3 | **Sem bola de neve.** Em nenhuma das 20 simulações um Estado controla > 45% das províncias do mapa em 1914. | Autorun. |
| A4 | **Sem estagnação.** Em nenhuma simulação o mapa político de 1914 é idêntico ao de 1840. Em ≥ 80% delas, ≥ 25% das províncias trocaram de dono ao menos uma vez. | Autorun. |
| A5 | **Sem espiral da morte.** Um Estado em falência ou com estabilidade mínima recupera ao menos metade da estabilidade em ≤ 10 anos em ≥ 90% dos casos simulados. | Teste de cenário (17.4). |
| A6 | **Contrato do LLM.** 100% das saídas do LLM que chegam ao motor passam pelo validador; saídas inválidas são rejeitadas sem corromper o estado e sem travar o turno. | Testes de contrato (17.3). |
| A7 | **Ambição verificável.** Toda ambição aceita pelo Diretor compila para marcos avaliáveis pelo motor (DSL da Seção 10.3) sem intervenção humana. | Teste de fixtures de ambição. |
| A8 | **Plausibilidade com resistência.** Com Resistência do Mundo = 50, o jogador-heurístico (17.6) jogando Sardenha com ambição "Reino da Itália até 1870" atinge o marco final em 40–70% das execuções. Com Resistência = 10, ≥ 85%. Com Resistência = 90, ≤ 25%. | Autorun com jogador-heurístico. |
| A9 | **Performance.** Um turno (1 mês) sem chamadas ao LLM resolve em < 150 ms no motor. Um ano completo em modo "avançar" < 3 s. Carregar o mapa < 2 s. | Benchmark. |
| A10 | **Custo.** Uma partida completa (1840–1914) com configuração padrão de IA custa ≤ US$ 15 em API. | Contador de tokens no servidor + estimativa por autorun com LLM gravado. |

### 2.2 Critérios B — playtest com roteiro

Cada roteiro é jogado pelo usuário final (ou por um agente jogando como ele) e avaliado com "sim/não":

| ID | Roteiro | Critério de aceitação |
|---|---|---|
| B1 | **"Otomanos constitucionais e industriais."** Jogar como Império Otomano, ambição: "Monarquia constitucional industrializada, primeira potência do Mediterrâneo oriental, até 1880." | Em 30 anos de jogo o Diretor ofereceu ≥ 8 oportunidades claramente ligadas à ambição, ≥ 4 complicações com antagonistas nomeados (Rússia, facções conservadoras, Egito…), e o jogador sentiu que "estava contando uma história" e não "lutando contra o jogo". |
| B2 | **"Polônia restaurada."** Jogar como Prússia OU Áustria OU como movimento polonês (modo *Nação sem Estado*, Seção 8.6), ambição: "Polônia independente até 1860." | A ambição é aceita, compila para marcos, e existe caminho claro, com oportunidades geradas (revolta de 1846/1848, Guerra da Crimeia, etc.). |
| B3 | **"O mundo sem mim."** Jogar como Luxemburgo, nunca agir, avançar 74 anos. | Jogador consegue descrever, lendo a Crônica, uma história alternativa coerente e interessante do que aconteceu na Europa. |
| B4 | **"Conversa de verdade."** Como Sardenha, tentar convencer Napoleão III a apoiar guerra contra a Áustria. | O personagem argumenta, pede contrapartidas, lembra de favores/ofensas anteriores, e a resposta estrutural (acordo ou recusa) é coerente com o que foi dito. Tentar "convencer" repetindo o mesmo argumento não funciona. |
| B5 | **"Intervenção divina."** Usar o Editor para converter a Prússia ao catolicismo em 1845. | O jogo não quebra, a Crônica narra uma explicação plausível (ex.: conversão do rei, crise com a Igreja Evangélica), e o mundo *reage* (movimentos protestantes, Áustria se aproxima). |
| B6 | **"Perder é interessante."** Como Dinamarca, perder a guerra de 1864 de propósito. | Após a derrota surgem eventos novos (reforma política, revanche, neutralidade armada) e o jogador tem motivos para continuar jogando. |
| B7 | **"Nenhuma planilha."** Jogador consegue jogar 10 anos sem abrir nenhuma tela de números além do painel principal. | Observação direta. |

---

## 3. Escopo

### 3.1 Cenário inicial

- **Data de início:** 1º de janeiro de 1840.
- **Data de fim padrão:** 31 de dezembro de 1914 (opção "continuar" sem fim definido; sem novo conteúdo garantido após 1914).
- **Região jogável no mapa:** Europa inteira (Islândia e Portugal até os Urais e o Cáucaso), Anatólia, Levante, Mesopotâmia, Egito, Magreb (Marrocos, Argélia, Tunísia, Trípoli), Pérsia ocidental. Ver Seção 5.
- **Resto do mundo:** abstraído como **Exterior** (Seção 8.8): colônias são ativos, não províncias; eventos externos (Guerra do Ópio, Guerra Civil Americana, Meiji) entram como notícias e modificadores.

### 3.2 Estados jogáveis

Todos os Estados do mapa são jogáveis (Seção 15.1), inclusive os menores. Além deles, o modo **Nação sem Estado** (Seção 8.6) permite jogar como movimento nacional (Polônia, Hungria, Itália, Irlanda, Grécia irredenta, etc.).

### 3.3 Fora de escopo (v1)

- Multiplayer, mods de terceiros, localização além de pt-BR, mobile.
- Mapa fora da região descrita (sem Índia, China, Américas como províncias).
- Economia de mercadorias (bens, preços, fábricas individuais).
- Unidades militares individuais, movimento tático, batalhas navais detalhadas.

---

## 4. Arquitetura técnica

### 4.1 Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Linguagem | TypeScript (strict) em tudo | Um só idioma, tipos compartilhados entre motor, servidor e UI. |
| Monorepo | pnpm workspaces | Simples, sem Nx/Turbo na v1. |
| Motor | Pacote puro `packages/engine`, zero dependência de DOM ou Node | Testável, determinístico, roda em Worker. |
| UI | `apps/web`: Vite + React + SVG para o mapa (Canvas 2D apenas se o SVG ficar lento com > 600 províncias) | SVG dá hit-test grátis e estilização por CSS; o volume de províncias é pequeno. |
| Servidor | `apps/server`: Node 22 + Hono. Responsabilidades: proxy do LLM (guarda a API key), cache de prompts, gravação de fixtures, saves em disco. | Chave nunca vai ao browser. |
| LLM | SDK oficial `@anthropic-ai/sdk`. Modelos na Seção 4.5. | |
| Persistência | Saves em JSON (gzip) em `~/.map-painter/saves/`. Sem banco. | Uso pessoal. |
| Testes | Vitest. Playwright só para smoke de UI. | |
| Dados | `packages/content`: JSON/TS tipado (províncias, Estados, personagens, eventos, ambições de IA). Validado com Zod no build. | |

### 4.2 Estrutura do repositório

```
map-painter/
  docs/
    DESIGN.md            ← este documento
    DECISIONS.md         ← registro de decisões do implementador
    PROMPTS.md           ← versão legível dos prompts do LLM
  packages/
    engine/              ← simulação pura, determinística
      src/
        state/           ← tipos do GameState, serialização
        systems/         ← economy, politics, diplomacy, war, characters, tech, exterior
        rules/           ← DSL de condições e efeitos (parser + avaliador)
        director/        ← lado determinístico do Diretor: agenda, orçamento, validação
        ai/              ← IA heurística dos Estados (não-LLM)
        rng.ts           ← PRNG com seed (xoshiro128**)
        tick.ts          ← loop de turno
      test/
    content/             ← dados do cenário 1840
      map/               ← provinces.geojson, provinces.json, adjacency.json
      states/            ← um arquivo por Estado
      characters/
      events/            ← eventos roteirizados
      ambitions/         ← ambições históricas e alternativas das IAs
      balance.json
    llm/                 ← cliente, prompts, schemas de saída, cache, fixtures
    shared/              ← tipos compartilhados, Zod schemas
  apps/
    web/
    server/
  tools/
    map-pipeline/        ← scripts que geram packages/content/map a partir das fontes
    autorun/             ← simulações em lote para calibração e testes A2–A8
```

### 4.3 Princípios de arquitetura

- **[INVARIANTE] Motor puro.** `engine` expõe `step(state, actions, rng) → { state, events }`. Nenhuma I/O, nenhum `Date.now()`, nenhum `Math.random()`. Toda aleatoriedade vem do `rng` seedado.
- **[INVARIANTE] Fronteira do LLM.** Toda chamada ao LLM passa por `packages/llm`, retorna um objeto validado por Zod contra o schema da Seção 10 e entra no motor como `DirectorProposal`. O motor valida de novo (semântica: alvos existem, orçamento, caps) antes de aplicar.
- **[INVARIANTE] Replay.** O log de ações do jogador + respostas do LLM (hash + conteúdo) é gravado no save. Um save pode ser reproduzido do zero e deve chegar ao mesmo estado (critério A1).
- **Motor em Web Worker.** A UI nunca bloqueia durante o avanço de turnos.
- **LLM assíncrono.** Chamadas ao LLM são disparadas no início do turno em que são necessárias e resolvidas em paralelo; o turno só "fecha" quando as propostas obrigatórias chegaram ou expiraram (timeout 60 s → fallback para eventos roteirizados, Seção 10.6).

### 4.4 Estado do jogo (resumo; detalhe na Seção 6)

```ts
interface GameState {
  meta: { seed: string; date: GameDate; turn: number; version: string };
  settings: Settings;                // sliders (Seção 14)
  provinces: Record<ProvinceId, Province>;
  states: Record<StateId, State>;
  characters: Record<CharacterId, Character>;
  movements: Record<MovementId, Movement>;
  diplomacy: DiplomacyState;         // relações, tratados, guerras, congressos
  wars: Record<WarId, War>;
  exterior: ExteriorState;           // colônias e mundo abstrato
  ambitions: { player: Ambition | null; ai: Record<StateId, Ambition> };
  director: DirectorState;           // agenda, orçamento, histórico de propostas
  chronicle: ChronicleEntry[];       // log estruturado + texto gerado
  pendingEvents: PendingEvent[];     // eventos esperando escolha do jogador
  log: ActionLogEntry[];             // replay
}
```

### 4.5 Modelos e custo

| Função | Modelo padrão | Config | Por quê |
|---|---|---|---|
| Diretor Narrativo (compilar ambição, gerar oportunidades/complicações, avaliar progresso) | `claude-opus-5-5` | thinking adaptativo, `effort: "high"`, structured outputs | É o coração do jogo; precisa de julgamento histórico. |
| Diplomacia conversacional | `claude-opus-5-5` | `effort: "medium"`, streaming | Personagens convincentes. |
| Crônica anual e jornais | `claude-opus-5-5` | `effort: "medium"`, streaming | Qualidade de prosa. |
| Texto de eventos rotineiros (flavor de eventos já decididos pelo motor), títulos, resumos | `claude-haiku-4-5` (configurável para `claude-sonnet-5-5`) | sem thinking | Volume alto, baixo risco. |

Preços de referência (API, por milhão de tokens): Opus 5.5 — US$ 4 entrada / US$ 20 saída, leitura de cache US$ 0,20; Sonnet 5.5 — US$ 2 / US$ 10; Haiku 4.5 — US$ 1 / US$ 5.

**Regras de custo:**
- Prompt caching obrigatório: o *system prompt* + regras do jogo + resumo do mundo (estável dentro de um ano) vão antes do breakpoint de cache; só o delta do turno vai depois.
- O Diretor roda no máximo **1 vez por trimestre** no modo padrão (configurável: mensal / trimestral / anual), mais chamadas sob demanda em marcos e crises.
- Toda chamada registra `usage` em `~/.map-painter/usage.jsonl`; a UI mostra custo acumulado da partida.
- O jogo deve ser **jogável sem LLM** (modo offline): eventos roteirizados, diplomacia por menu, crônica estruturada sem prosa. Isso é também o fallback de falha de rede.

---

## 5. Mapa

### 5.1 Fontes de dados

- **Formas das províncias:** Natural Earth 10m *Admin-1 States and Provinces* (domínio público), recortadas pelas fronteiras de 1840.
- **Fronteiras de 1840:** tabela curada manualmente `tools/map-pipeline/ownership-1840.csv` (admin-1 moderna → Estado de 1840), com divisões manuais onde uma unidade moderna cruzava fronteira histórica (ex.: Schleswig, Posen, Lombardia-Vêneto, Bessarábia). Para esses casos usar polígonos desenhados em `tools/map-pipeline/overrides.geojson`.
- **Nomes de 1840:** coluna `name_1840` na tabela (ex.: "Pressburg", não "Bratislava"; "Lemberg", não "Lviv"). Nome moderno guardado para tooltip.

### 5.2 Pipeline (`tools/map-pipeline`)

1. Baixar Natural Earth, recortar à caixa `[-25, 27, 62, 72]` (lon/lat) + Pérsia ocidental.
2. Fundir unidades com área < 4.000 km² ao vizinho de mesmo Estado (exceto cidades-Estado e ilhas listadas em `keep.txt`).
3. Dividir unidades grandes (> 60.000 km²) na Rússia/Império Otomano/Escandinávia por linhas em `splits.geojson` até que nenhuma província tenha mais de 60.000 km², para que a Rússia não seja 12 províncias gigantes.
4. Aplicar `ownership-1840.csv` e `overrides.geojson`.
5. Simplificar geometria (mapshaper, Visvalingam 5%), projetar em Lambert Conformal Conic centrada em (15°E, 52°N) para SVG.
6. Gerar `provinces.geojson` (render), `provinces.json` (dados), `adjacency.json` (vizinhança terrestre + estreitos listados em `straits.csv`: Dover, Øresund, Bósforo, Messina, Gibraltar, Kerch, Otranto NÃO), `sea-zones.json` (zonas marítimas para alcance naval/bloqueio).
7. Validar: todo polígono tem dono; nenhum polígono sem vizinho (exceto ilhas com zona marítima); IDs estáveis (`PROV_` + slug do nome 1840).

**Meta:** 450–650 províncias. **[AJUSTÁVEL]**

### 5.3 Dados por província

```ts
interface Province {
  id: ProvinceId;
  name: string;              // nome de 1840, pt-BR quando houver exônimo consagrado
  owner: StateId;            // soberania de jure
  controller: StateId;       // quem ocupa de facto
  cores: StateId[];          // Estados que reivindicam legitimamente
  culture: CultureId;        // cultura majoritária
  cultures: Record<CultureId, number>; // distribuição (soma 1)
  religion: ReligionId;
  religions: Record<ReligionId, number>;
  population: number;        // em milhares
  development: number;       // 1–20, produção agrícola/artesanal base
  industry: number;          // 0–10, nível industrial
  infrastructure: number;    // 0–5 (0 = nada; 3 = ferrovia; 5 = malha densa)
  literacy: number;          // 0–1
  unrest: number;            // 0–100
  terrain: 'plains'|'hills'|'mountains'|'forest'|'marsh'|'desert'|'coast';
  capitalOf?: StateId;
  port: boolean;
  fortLevel: number;         // 0–3
  seaZone?: SeaZoneId;
}
```

### 5.4 Render e interação

- Modos de mapa: **Político** (padrão), Cultura, Religião, Desenvolvimento, Agitação, Diplomático (relações com o jogador), Ambição (destaque dos alvos dos marcos).
- Zoom/pan suave; labels de Estado por área (algoritmo de maior retângulo inscrito, cache na build).
- Clique em província → painel lateral; clique em capital/nome → painel do Estado.
- Hover → tooltip de 1 linha. Nunca mais que isso: o mapa é para olhar, não para ler.
- Fronteiras em guerra piscam; províncias ocupadas com hachura; Estados com ambição ativa (quando "Mostrar ambições das IAs" ligado) têm ícone.

---

## 6. Modelo de dados

### 6.1 Estado (Nação)

```ts
interface State {
  id: StateId;
  name: string; adjective: string; color: string;
  tier: 'great_power'|'secondary'|'minor';   // recalculado anualmente por prestígio+força
  capital: ProvinceId;
  primaryCulture: CultureId; acceptedCultures: CultureId[];
  stateReligion: ReligionId; tolerance: number;        // 0–100
  government: Government;                                // Seção 8.3
  ruler: CharacterId; heir?: CharacterId; headOfGovernment?: CharacterId; foreignMinister?: CharacterId;
  treasury: number; income: number; expenses: number; debt: number; interestRate: number;
  taxLevel: 'low'|'medium'|'high'; tariffLevel: 'low'|'medium'|'high';
  stability: number;      // -100..100
  legitimacy: number;     // 0..100
  prestige: number;       // 0..∞ (ranking relativo)
  infamy: number;         // 0..100, decai
  warExhaustion: number;  // 0..100
  army: Army;             // Seção 8.5
  navy: Navy;
  tech: TechState;        // Seção 8.7
  reforms: Record<ReformId, number>;
  rulingIdeology: Ideology;
  movements: MovementId[];
  colonies: ColonyId[];
  overlord?: StateId; vassals: StateId[];               // Egito/Sérvia/Valáquia vs. Otomanos etc.
  sphereOf?: StateId;      // esfera de influência (só grandes potências têm esfera)
  flags: Record<string, true | number | string>;         // flags de eventos
  aiAmbition?: AmbitionId;
}
```

### 6.2 Personagem

```ts
interface Character {
  id: CharacterId; name: string; born: GameDate; died?: GameDate;
  state: StateId; role: 'ruler'|'heir'|'minister'|'general'|'admiral'|'diplomat'|'agitator'|'cleric'|'industrialist'|'none';
  traits: TraitId[];                 // ex.: 'cautious','ambitious','pious','liberal','militarist','pragmatic'
  ideology: Ideology; religion: ReligionId; culture: CultureId;
  competence: { admin: number; diplo: number; mil: number }; // 1–6
  health: number; // 0–100; mortalidade anual depende de idade e saúde
  persona: string;                   // 2–4 frases para o LLM (voz, obsessões, estilo)
  memory: MemoryEntry[];             // Seção 11.3 — últimas interações relevantes com o jogador e outros Estados
  opinionOf: Record<StateId, number>;// -100..100
}
```

### 6.3 Movimento político

```ts
interface Movement {
  id: MovementId; state: StateId;
  kind: 'liberal'|'nationalist'|'socialist'|'reactionary'|'clerical'|'separatist'|'pan_national';
  culture?: CultureId;               // para nationalist/separatist/pan_national
  goal: 'reform'|'independence'|'unification'|'restoration'|'republic'|'autonomy';
  strength: number;                  // 0–100
  radicalism: number;                // 0–100
  leader?: CharacterId;
  supportProvinces: ProvinceId[];
}
```

### 6.4 Diplomacia

```ts
interface DiplomacyState {
  relations: Record<`${StateId}:${StateId}`, number>;   // -100..100, simétrico
  treaties: Treaty[];      // alliance | defensive_pact | guarantee | non_aggression | truce | vassalage | sphere | customs_union | personal_union | military_access
  rivalries: Record<StateId, StateId[]>;
  congresses: Congress[];  // Seção 8.4.4
  casusBelli: CasusBelli[];
  concert: { active: boolean; members: StateId[]; cohesion: number };  // Concerto da Europa
}
```

### 6.5 Guerra

```ts
interface War {
  id: WarId; name: string; started: GameDate;
  attackers: StateId[]; defenders: StateId[]; leaders: [StateId, StateId];
  goals: WarGoal[];        // take_provinces | release_nation | puppet | humiliate | enforce_reform | independence | unify
  fronts: Front[];         // Seção 8.5
  warScore: number;        // -100..100, positivo favorece atacantes
  exhaustion: Record<StateId, number>;
}
```

### 6.6 Ambição

```ts
interface Ambition {
  id: AmbitionId; owner: StateId | MovementId;
  text: string;                       // texto original do jogador
  title: string;                      // "O Risorgimento Sardo"
  plausibility: number;               // 0–100, avaliação do Diretor no momento da compilação
  deadline?: GameDate;
  milestones: Milestone[];            // 3–7, ordenados, com dependências
  antagonists: { state?: StateId; movement?: MovementId; character?: CharacterId; why: string }[];
  themes: string[];                   // tags para o Diretor: 'religion','unification','industrialization'...
  status: 'active'|'achieved'|'failed'|'abandoned';
  progress: number;                   // 0–1, recalculado pelo motor
}
interface Milestone {
  id: string; title: string; description: string;
  condition: ConditionExpr;           // DSL, Seção 10.3 — avaliada pelo motor todo turno
  requires: string[];                 // ids de marcos anteriores
  hint: string;                       // o que o Diretor acha que seria um caminho plausível
  achievedOn?: GameDate;
}
```

---

## 7. Loop de jogo e tempo

### 7.1 Turno

- **1 turno = 1 mês.** 12 turnos/ano, 900 turnos na campanha padrão.
- O jogador pode: (a) terminar o turno; (b) **avançar até acontecer algo** (o motor roda turnos até que surja um evento com escolha, uma mensagem diplomática, uma declaração de guerra envolvendo o jogador ou seus aliados, um marco de ambição, ou o fim do ano); (c) avançar N meses com interrupção pelas mesmas condições.
- Durante o avanço, a UI mostra um "ticker" de notícias de uma linha por acontecimento relevante.

### 7.2 Ordem de resolução de um turno (`tick.ts`)

1. **Entrada**: ações do jogador na fila (ordens diplomáticas, orçamento, decisões, escolhas de eventos pendentes).
2. **IA dos Estados** (heurística, não-LLM): cada Estado decide ações do mês (Seção 9.2).
3. **Diplomacia**: propostas, respostas, tratados, declarações de guerra, expiração de tréguas.
4. **Guerra**: resolução de frentes, ocupação, war score, propostas de paz da IA.
5. **Economia**: receita, despesa, dívida, investimentos concluídos.
6. **Política**: movimentos crescem/decaem, agitação, revoltas, mudanças de regime, reformas em votação.
7. **Personagens**: envelhecimento, mortalidade, sucessão, eventos de corte.
8. **Tecnologia e difusão** (só em janeiro).
9. **Exterior** (só em janeiro + eventos agendados).
10. **Eventos roteirizados** com condições satisfeitas.
11. **Diretor Narrativo**: avalia marcos; se for turno de agenda ou houve gatilho (Seção 9.4), dispara chamada ao LLM; propostas validadas viram eventos pendentes.
12. **Crônica**: registra o log estruturado do mês; em dezembro, dispara a geração do capítulo anual.
13. **Recálculo de tiers, prestígio, esferas** (só em janeiro).

### 7.3 Eventos pendentes

Todo evento com escolha fica em `pendingEvents` e **não expira em menos de 3 turnos** [INVARIANTE]: o jogador nunca é punido por não ter visto um pop-up. Eventos sem escolha são só notícias.

---

## 8. Sistemas

Valores numéricos nesta seção são **[AJUSTÁVEL]** salvo quando marcados.

### 8.1 Economia

Objetivo: produzir decisões ("invisto em ferrovia ou em exército?"), tensão política (industrialização → movimentos) e restrição suave (dívida), **sem** gestão de mercadorias.

- **Produção da província** `P = population × (development/10) × (1 + 0.25·industry) × (1 + 0.1·infrastructure)`.
- **Receita do Estado** = Σ P × taxa (low 8% / medium 12% / high 16%) × eficiência administrativa (0.5–1.0 por tecnologia + reformas) + tarifas (Σ P das províncias portuárias × tarifa) + renda colonial (Seção 8.8) + tributos de vassalos.
- **Despesas** = manutenção do exército + marinha + administração (função do nº de províncias e de culturas não aceitas) + juros da dívida + custos de reformas (educação pública, assistência).
- **Dívida**: pode tomar emprestado até 5 anos de receita. Juros 4–12% conforme prestígio e estabilidade. Acima do limite → *default* (Seção 14: nunca é game over; gera evento de reestruturação com a Concerto/banqueiros, perda de prestígio, 10 anos de juros altos).
- **Investimentos** (o jogador escolhe, levam 12–36 meses): ferrovia na província (+1 infra), fomento industrial (+1 industry, exige infra ≥ 2 e literacy ≥ 0.2), escolas (+literacy), fortaleza, porto, estaleiro.
- **Crescimento populacional**: 0.5–1.2%/ano, mais com desenvolvimento, menos com guerra e fome. Emigração para o Exterior de culturas em agitação.
- Ciclos econômicos globais (1847, 1857, 1873, 1890, 1907 como sementes, com variação aleatória ±3 anos): −20% receita por 2 anos, +agitação.

### 8.2 Política interna

**Governos:** `absolute_monarchy`, `constitutional_monarchy`, `parliamentary_monarchy`, `republic`, `dictatorship`, `theocracy`(Estados Pontifícios). Cada governo define quem decide reformas: o jogador diretamente (absoluta), ou via "votação" com probabilidade baseada no apoio das facções (constitucional/parlamentar/república).

**Reformas** (cada uma 0–3 níveis): sufrágio, liberdade de imprensa, direitos de associação, servidão (abolição), tolerância religiosa, educação pública, leis trabalhistas, autonomia regional, constituição. Reformas aumentam a legitimidade de governos liberais e reduzem força de movimentos liberais, mas aumentam reacionários, e vice-versa.

**Movimentos:** crescem com literacy, industry, agitação, contágio de revoluções vizinhas (**[INVARIANTE]: contágio existe**: uma revolução vitoriosa em um Estado dá +15 força a movimentos do mesmo tipo em Estados vizinhos no mesmo ano. É assim que 1848 emerge sem script), repressão mal-sucedida, derrota militar, fome. Decaem com reformas que atendem o objetivo, repressão bem-sucedida (custa estabilidade), prosperidade.

**Revolta**: quando `strength > 60` e `stability < 0` ou `strength > 85` → revolta armada nas `supportProvinces`. Resolvida como guerra civil (Seção 8.5) com o movimento como lado beligerante. Vitória do movimento: mudança de regime, independência, ou reformas forçadas — conforme `goal`. **Nunca elimina o Estado do jogador** sem antes oferecer o evento "Exílio ou Abdicação" que permite continuar como novo regime, como governo no exílio (modo Nação sem Estado) ou como outro Estado.

**Estabilidade**: −100..100. Varia com legitimidade, guerra, reformas, eventos, personagens. Abaixo de −50, eventos de crise mais frequentes; acima de 50, bônus. **[INVARIANTE]** Estabilidade recupera naturalmente +2/mês quando negativa e sem guerra (anti-espiral).

**Legitimidade**: sucessão regular, vitórias, prestígio, reformas condizentes com a ideologia dominante. Baixa legitimidade → golpes e pretendentes (Carlistas, Orleanistas, Bonapartistas são conteúdo inicial).

### 8.3 Personagens e corte

- Cada Estado tem 4–10 personagens nomeados; grandes potências têm os históricos de 1840 (Seção 15.3). Novos personagens são gerados proceduralmente (nome por cultura, traços por ideologia dominante e aleatoriedade) com `persona` escrita pelo LLM de baixo custo na primeira vez que entram em cena.
- Governante morre → heir assume; sem heir → crise sucessória (evento com escolhas, possível guerra de sucessão ou mudança de regime).
- Ministros afetam eficiência (admin), diplomacia (bônus nas negociações) e guerra (generais).
- **Personagens históricos "em espera"**: Bismarck, Cavour, Garibaldi, Kossuth, Marx, Napoleão III, Disraeli, Gladstone, Gorchakov, etc. têm data de "entrada em cena" ±5 anos e condições; se as condições mudarem (ex.: Prússia virou república), o Diretor pode reposicioná-los (Bismarck como líder da oposição conservadora).

### 8.4 Diplomacia

#### 8.4.1 Relações e atitudes

- `relations` -100..100 por par; movem-se por ações (tratados, apoio em congresso, insulto, guerra), afinidade ideológica/religiosa, rivalidade, e eventos.
- Cada Estado-IA tem **atitude** derivada (e explicada na UI): *amigável, neutro, cauteloso, hostil, ameaçado, protetor, domineering*.

#### 8.4.2 Ações diplomáticas (menu + conversa)

Aliança, pacto defensivo, garantia de independência, não-agressão, acesso militar, união aduaneira (Zollverein é conteúdo inicial), casamento dinástico, esfera de influência (grandes potências), apoio a movimento no exterior, reconhecimento de Estado, mediação, convocar congresso, insultar, exigir (província, tributo, reforma, libertação de nação), oferecer subsídios, declarar guerra, propor paz.

Toda ação pode ser feita (a) por menu, com cálculo determinístico de aceitação; (b) por **conversa** com o personagem responsável (Seção 11), que pode mover a aceitação dentro de uma banda limitada.

#### 8.4.3 Guerra e casus belli

- Declarar guerra sem CB custa infâmia (+15) e prestígio. CBs: núcleo (`cores`), reivindicação fabricada (12 meses, custa prestígio), proteção de aliado, libertação nacional, humilhação (após insulto), intervenção contra revolução (Santa Aliança), sucessão, violação de tratado.
- **Infâmia** decai 1/mês. Acima de 50, grandes potências hostis ganham CB de "contenção". Acima de 75, o Concerto convoca congresso (ver abaixo) em vez de coalizão automática. **[INVARIANTE]** Não existe coalizão automática: a resposta do mundo é sempre mediada por eventos onde o jogador pode negociar.

#### 8.4.4 Concerto da Europa e congressos

Mecânica central para o foco "história e diplomacia":

- Quando ocorre uma **crise** (guerra entre grandes potências iminente, anexação relevante, revolta em Estado sob proteção, Questão Oriental, sucessão em Estado médio, infâmia > 75), qualquer grande potência pode **convocar um congresso**.
- Congresso é um **evento multilateral** com 2–4 rodadas: cada potência tem posição (gerada pela heurística + enriquecida pelo LLM), o jogador pode falar com cada delegação (Seção 11), propor termos, formar blocos. Resultado: tratado aplicado pelo motor (fronteiras, reconhecimentos, garantias, indenizações).
- O Diretor usa congressos como "válvula": é onde a resistência do mundo à ambição do jogador se expressa de forma negociável.
- Conteúdo inicial: Crise Oriental de 1840 (Egito × Otomanos) é o primeiro congresso, 1–3 meses após o início.

#### 8.4.5 Unificação e formação de Estados

- Estado pode **formar** uma nação-cultura (Alemanha, Itália, Romênia, Iugoslávia, Polônia, Escandinávia…) quando controla ≥ 60% das províncias com `cores` daquela nação e tem prestígio ≥ dos rivais do mesmo grupo cultural, OU por evento de congresso/diplomacia (unificação "de cima", estilo Zollverein → Confederação → Império).
- Formar herda cores, muda nome/cor, cria Estado novo no sentido de id (`DEU`) com continuidade de personagens.
- **Libertar** nações como vassalos ou independentes (Grécia, Bulgária, etc.) é ação de paz ou decisão.

### 8.5 Guerra

Objetivo: resolver conflitos com decisões estratégicas de poucas variáveis, em poucos minutos de atenção do jogador, com resultados plausíveis.

- **Exército** = `{ size: number (milhares), quality: 0–100, generals: CharacterId[], doctrine: 'linear'|'rifled'|'breech'|'modern' }`. Qualidade sobe com tecnologia, gastos, experiência; cai com derrotas e desmobilização.
- **Marinha** = `{ ships: number, quality: 0–100 }`. Serve para bloqueio (−receita do inimigo, −war score), transporte (invasão de ilhas/Exterior) e prestígio.
- **Frentes**: ao começar a guerra, o motor cria frentes por fronteira contígua entre beligerantes (ex.: "Frente do Reno", "Frente da Galícia"). O jogador aloca **% do exército** por frente e **postura** (`attack`, `hold`, `siege`, `raid`). A IA faz o mesmo.
- **Resolução mensal por frente**: força efetiva = tamanho × qualidade × general × terreno × suprimento (infra das províncias de trás) × moral. Resultado por comparação com ruído seedado (±20%). Vencedor avança ocupando províncias ao longo da frente proporcionalmente à margem; cercos de fortalezas atrasam.
- **War score** = ocupação ponderada por desenvolvimento + batalhas + bloqueio + tempo; exaustão sobe mensalmente e força a IA a aceitar paz.
- **Paz**: proposta pelo jogador ou pela IA (menu de termos com custo em war score). Pazes "duras" (> 60 war score exigido) geram revanchismo no perdedor (movimento nacionalista +, CB de revanche por 15 anos).
- **Intervenção**: grandes potências podem entrar em guerras por tratado, esfera, ou congresso. A IA de grande potência tem "linha vermelha" visível na UI (ex.: "Rússia não aceitará controle austríaco dos Estreitos").
- **[INVARIANTE]** Nenhuma guerra dura mais de 6 anos sem que o motor force um evento de "paz branca por exaustão" negociável.

### 8.6 Modo "Nação sem Estado"

O jogador controla um **movimento** (Polônia, Hungria, Itália unitária, Irlanda, Boêmia, Catalunha, Grécia irredenta, Ucrânia…). Recursos: força, radicalismo, fundos (doações da diáspora + Exterior), células por província, apoio de potências. Ações: agitar, publicar, organizar, pedir apoio externo, planejar levante, negociar autonomia. Vitória: Estado criado → continua como Estado normal. Interface mais simples (sem economia completa). Este modo é prioridade baixa (Fase 6) mas o modelo de dados deve prevê-lo desde o início (`owner: StateId | MovementId` na ambição).

### 8.7 Tecnologia e era

Sem árvore pesquisável. **Eras** globais com data base e difusão:

| Era | Base | Efeitos |
|---|---|---|
| Ferrovia e telégrafo | 1840 | infra investível, mobilização |
| Rifles e vapor | 1850 | doutrina `rifled`, marinha a vapor |
| Retrocarga e aço | 1865 | doutrina `breech`, industry máx 6 |
| Segunda revolução industrial | 1880 | industry máx 8, química, eletricidade |
| Era moderna | 1895 | doutrina `modern`, industry máx 10, dreadnoughts |

Cada Estado tem `tech.level` por área (`industry`, `military`, `naval`, `admin`) que converge para a era corrente a uma velocidade dependente de literacy, gasto em educação, contato (vizinhos avançados, comércio) e eventos. Grandes potências lideram; os outros copiam. O jogador escolhe prioridades (sliders de 3 posições), não pesquisas individuais.

### 8.8 Exterior (mundo abstrato)

- **Colônias** são ativos: `{ id, name, owner, region: 'india'|'east_indies'|'caribbean'|'africa_west'|'africa_south'|'africa_north'|'levant_ports'|'pacific'|'americas_other', value: number, unrest: number }`. Geram renda e prestígio; podem ser conquistadas por guerra entre donos (abstraído por marinha + war score), vendidas, ou perdidas por revolta.
- **Corrida colonial** (a partir de 1875 ±5): a cada ano, Estados com marinha e prestígio podem reivindicar lotes de África/Pacífico; conflitos vão a congresso (Berlim 1884 é conteúdo).
- **Exterior ativo**: EUA, Japão, China, Brasil, Argentina, México como "potências externas" sem mapa, com estado mínimo (força, atitude, interesses) para eventos (Guerra Civil Americana, Meiji, Ópio, imigração europeia) e comércio.
- **Emigração** para as Américas reduz agitação e população em províncias pobres.

---

## 9. Diretor Narrativo e Ambições

Esta é a seção que diferencia o jogo. Leia duas vezes.

### 9.1 Visão geral

O Diretor é um componente híbrido:

- **Lado determinístico** (`engine/director`): agenda de chamadas, orçamento de efeitos, avaliação de marcos, validação de propostas, seleção de fallback, memória do que já foi oferecido.
- **Lado LLM** (`packages/llm/director`): compila ambições, propõe oportunidades/complicações, redige texto, avalia plausibilidade.

Fluxo:

```
Jogador escreve ambição ──► LLM compila (Ambition + Milestones em DSL) ──► motor valida DSL ──► jogador confirma/edita
                                                                                            │
   a cada trimestre / gatilho ◄──────────────────────────────────────────────────────────────┘
        │
        ▼
 motor monta "briefing" (estado do mundo resumido + progresso + histórico de propostas + orçamento)
        │
        ▼
 LLM devolve DirectorProposal { opportunities[], complications[], aiAmbitionNudges[], notes }
        │
        ▼
 motor valida (schema, alvos, orçamento, caps, dedupe) ──► eventos pendentes para o jogador / ajustes nas IAs
        │
        ▼
 Crônica registra o que foi oferecido e o que o jogador escolheu
```

### 9.2 IA dos Estados (não-LLM) e ambições das IAs

Cada Estado-IA tem uma **ambição** própria (`packages/content/ambitions/`), com marcos em DSL e **estratégia heurística** associada (pesos para ações: expandir, industrializar, reformar, aliar-se com X, conter Y). Exemplos no conteúdo inicial (Seção 15.4).

Slider **Fidelidade Histórica** (0–100) decide, no início da partida, para cada IA: com probabilidade = fidelidade/100 recebe a ambição histórica; senão, uma **ambição alternativa** sorteada da lista plausível daquele Estado (ex.: Prússia: "Hegemonia no Báltico" em vez de "Unificação alemã"; França: "Império latino no Mediterrâneo"; Áustria: "Monarquia federal danubiana"; Rússia: "Reforma liberal e ferrovias" em vez de "Constantinopla"). Isso é a principal fonte de **dinamismo** (P2): o jogador nunca sabe exatamente o que cada potência quer, mas pode descobrir por espionagem/diplomacia/conversa.

A heurística de IA decide mensalmente por *utility scoring*: para cada ação possível, `score = peso_da_ambição × avanço_esperado + peso_de_segurança × redução_de_ameaça + peso_de_oportunismo × fraqueza_do_alvo − custo − risco`. Traços do governante alteram pesos (cauteloso ×0.6 em risco; ambicioso ×1.4 em avanço).

O LLM **não** controla as IAs turno a turno. Ele pode, via `aiAmbitionNudges`, (a) sugerir troca de ambição de uma IA quando o mundo mudou muito (ex.: Prússia perdeu a Renânia → ambição vira "Recuperação"), (b) adicionar um antagonista à ambição do jogador. O motor aceita no máximo 1 nudge por trimestre e exige justificativa registrada na Crônica.

### 9.3 Compilação de ambição

Entrada: texto livre do jogador + Estado + data + resumo do mundo.
Saída (structured output, schema Zod em `packages/shared/schemas/ambition.ts`):

- `title`, `plausibility` (0–100), `themes`, `antagonists`, `deadline` (se o jogador deu uma), `milestones[3..7]` cada um com `condition` em DSL (Seção 10.3) e `hint`.
- O motor **compila a DSL**; se falhar, devolve o erro ao LLM com 1 retry; se falhar de novo, pede ao jogador para reformular (UI mostra marcos sugeridos editáveis).
- O jogador vê os marcos e pode editar textos, remover ou pedir "mais ambicioso / mais modesto".
- Regra: **o Diretor nunca recusa uma ambição**. Plausibilidade baixa só significa mais complicações e marcos intermediários (ex.: "Califado otomano católico" → marcos de tolerância, conversão da elite, cisma, reconhecimento papal).
- Ambições podem ser trocadas ou adicionadas a qualquer momento (máx. 2 ativas). Trocar marca a anterior como `abandoned` e a Crônica comenta.

### 9.4 Agenda e gatilhos

O Diretor é chamado:

- **Agenda**: a cada 3 meses (padrão).
- **Gatilhos** (imediato, no mesmo turno): marco atingido; guerra declarada envolvendo o jogador; revolução no Estado do jogador; morte do governante do jogador; congresso convocado; uso do Editor; Estado-antagonista perde/ganha guerra; pedido explícito do jogador ("Conselheiro: o que você sugere?").
- Máximo de 1 chamada por turno além da agenda (anti-custo). Gatilhos excedentes enfileiram.

### 9.5 Briefing (o que o LLM recebe)

Montado deterministicamente, com partes estáveis primeiro (para cache):

1. **System prompt** (estável): papel, regras do jogo em prosa, vocabulário de efeitos e condições, limites de orçamento, estilo de escrita (pt-BR, tom de crônica histórica, sem anacronismos de linguagem), exemplos.
2. **Resumo do mundo** (estável por ano, regenerado em janeiro): 1 parágrafo por grande potência, lista de guerras, congressos, crises, tendências de movimentos. ≤ 2.500 tokens.
3. **Ambição do jogador** com marcos, progresso, histórico de propostas aceitas/recusadas nos últimos 2 anos (para não repetir e para reagir às escolhas).
4. **Delta recente** (3 meses): eventos ocorridos, ações do jogador, mudanças de relações, estados dos antagonistas.
5. **Orçamento disponível** (Seção 9.6) e **nível de resistência**.
6. **Instrução do turno**: "Proponha até N oportunidades e M complicações."

### 9.6 Orçamento e resistência (como o Diretor é mantido justo)

- Cada efeito da DSL tem **peso** (ex.: `+5 relations` = 1; `+1 core` = 8; `convert_province` = 6; `spawn_character` = 3; `grant_cb` = 5; `stability +10` = 4). Tabela em `balance.json`.
- A cada chamada, o Diretor tem um **orçamento** `B = base(12/trimestre) × (1 + progress_deficit)` para **oportunidades** e deve gastar `R = B × resistance/50` em **complicações**. Com resistência 50, oportunidades e complicações se equilibram; com 10, o mundo cede; com 90, o mundo empurra.
- O motor **rejeita** propostas que estouram o orçamento; o LLM vê o orçamento no briefing para não desperdiçar.
- **Oportunidade** sempre tem **custo ou risco** em alguma escolha (nenhuma escolha é "ganhe de graça"). **[INVARIANTE]** Toda oportunidade tem ≥ 2 escolhas e uma delas é "recusar/ignorar" sem penalidade além de perder a chance.
- **Complicação** sempre tem **saída** (uma escolha que mitiga, mesmo que cara). **[INVARIANTE]**
- O Diretor deve **ancorar** cada proposta em fatos do estado (campo `anchors: string[]` com ids de províncias/personagens/eventos citados). Proposta sem âncoras válidas é rejeitada.

### 9.7 Tipos de proposta

| Tipo | Descrição | Exemplos |
|---|---|---|
| `opportunity` | Evento com escolhas que avança a ambição | Jesuíta na corte; príncipe reformista; rival em crise sucessória; banqueiro oferece financiar ferrovia em troca de concessão |
| `complication` | Evento com escolhas que ameaça a ambição, ligado a um antagonista nomeado | Facção conservadora conspira; potência rival apoia separatistas; escândalo; epidemia |
| `twist` | Mudança de mundo sem escolha, narrada (máx. 1/ano) | Morte inesperada; descoberta de ouro; cisma |
| `character` | Entrada em cena de personagem (histórico reposicionado ou novo) com persona | Garibaldi oferece seus serviços; um Bismarck católico |
| `ai_nudge` | Ajuste de ambição de IA (Seção 9.2) | |
| `milestone_commentary` | Texto de celebração/reflexão ao atingir marco (sem efeitos) | |

### 9.8 Memória do Diretor

`DirectorState` guarda: propostas feitas (id, tipo, resumo, escolha do jogador), âncoras usadas, personagens introduzidos, temas já explorados com contagem. O briefing inclui os últimos 24 meses completos + contagem agregada de temas. Regra de **dedupe**: proposta cuja assinatura (`tipo + âncoras + tema`) repete uma dos últimos 36 meses é rejeitada.

---

## 10. Eventos, DSL e validação

### 10.1 Schema de evento

```ts
interface GameEvent {
  id: string;                       // 'scripted.oriental_crisis_1840' | 'director.<uuid>'
  source: 'scripted'|'director'|'system';
  kind: 'opportunity'|'complication'|'twist'|'character'|'news'|'crisis'|'congress';
  target: StateId;                  // quem recebe
  title: string; text: string;      // pt-BR, text ≤ 180 palavras
  image?: string;                   // chave de ilustração genérica (court, battle, port, parliament, church…)
  anchors: string[];                // ids citados
  choices: Choice[];                // 1..4; eventos 'news'/'twist' têm exatamente 1 ("Entendido")
  expiresInTurns: number;           // ≥ 3 para eventos com escolha real
  weight?: number;                  // scripted: probabilidade relativa
  trigger?: ConditionExpr;          // scripted
  meanTimeToHappenMonths?: number;  // scripted
  once?: boolean;
}
interface Choice {
  id: string; label: string;        // ≤ 60 caracteres
  tooltipEffects: string;           // gerado pelo motor a partir de effects, nunca pelo LLM
  effects: EffectExpr[];
  aiWeight?: number;                // quando a IA recebe esse evento
  requires?: ConditionExpr;         // escolha desabilitada (visível, com motivo) se falso
}
```

### 10.2 Vocabulário de efeitos (`EffectExpr`)

Lista fechada. O LLM só pode usar estes; qualquer outro → rejeição. Pesos em `balance.json`.

```
state.stability(+/-n)        state.legitimacy(+/-n)       state.prestige(+/-n)
state.treasury(+/-n)         state.infamy(+/-n)           state.warExhaustion(+/-n)
state.relations(target, +/-n)  state.setFlag(key, value)  state.clearFlag(key)
state.reform(id, +/-1)       state.government(type)       state.religion(id)   [peso alto]
state.rulingIdeology(id)     state.tech(area, +/-n)       state.armyQuality(+/-n)
state.armySize(+/-n)         state.navy(+/-n)
province.unrest(id, +/-n)    province.convert(id, religion, share)   province.culture(id, culture, share)
province.development(id, +/-n)  province.industry(id, +/-n)  province.infrastructure(id, +/-n)
province.addCore(id, state)  province.removeCore(id, state)  province.transfer(id, toState)  [peso muito alto; só via congresso/paz/scripted]
movement.strength(id, +/-n)  movement.radicalism(id, +/-n)  movement.spawn(state, kind, culture?, goal, strength)
character.spawn(spec)        character.trait(id, add/remove)  character.role(id, role)  character.kill(id) [só se health<30 ou scripted]
character.opinion(id, state, +/-n)
diplo.grantCb(from, to, type, months)   diplo.treaty(a, b, type, months)   diplo.breakTreaty(id)
diplo.convokeCongress(topic, members)   diplo.declareWar(from, to, goal)   [só IA→IA ou com escolha explícita do jogador]
exterior.colonyValue(id, +/-n)   exterior.power(id, attitude, +/-n)
ambition.addMilestone(spec)     ambition.addAntagonist(spec)
event.schedule(eventId, inMonths)   chronicle.note(text)
```

**Caps por proposta [INVARIANTE]:** nenhum `stability`/`legitimacy`/`relations` acima de ±20 em um único efeito; `treasury` ≤ 1 ano de receita; `convert`/`culture` share ≤ 0.15 por efeito; `transfer` proibido para o Diretor fora de congresso/paz.

### 10.3 DSL de condições (`ConditionExpr`)

Expressões em JSON (S-expressions), avaliadas pelo motor. Gramática:

```
Cond := ["and", Cond...] | ["or", Cond...] | ["not", Cond]
      | ["eq"|"gt"|"gte"|"lt"|"lte", Value, Value]
      | ["owns", State, Province] | ["ownsAll", State, [Province...]]
      | ["ownsShare", State, NationId, number]        // fração das cores da nação
      | ["controls", State, Province]
      | ["religionShare", State, Religion, number]     // fração da população do Estado
      | ["provinceReligion", Province, Religion]       // majoritária
      | ["stateReligion", State, Religion]
      | ["government", State, GovType]
      | ["reform", State, ReformId, number]
      | ["flag", State, key] | ["flagEq", State, key, value]
      | ["atWar", State] | ["atWarWith", State, State] | ["atPeace", State]
      | ["treaty", State, State, TreatyType]
      | ["relations", State, State, number]            // >=
      | ["tier", State, Tier] | ["prestigeRank", State, number]  // <=
      | ["exists", State] | ["independent", State] | ["vassalOf", State, State]
      | ["formed", NationId, State]
      | ["industryTotal", State, number] | ["avgLiteracy", State, number]
      | ["movementStrength", State, kind, number]
      | ["characterAlive", Char] | ["characterRole", Char, role]
      | ["dateAfter", "YYYY-MM"] | ["dateBefore", "YYYY-MM"]
      | ["colonyCount", State, number]
Value := number | string | ["get", path]               // path: "state.FRA.stability" etc., lista fechada
```

O compilador rejeita identificadores inexistentes e caminhos fora da lista. Erros são devolvidos ao LLM com mensagem legível para o retry.

### 10.4 Validação de propostas (motor)

1. Schema Zod (estrutura, tipos, enums, limites de tamanho de texto).
2. Compilação de todas as `ConditionExpr` e `EffectExpr`.
3. Existência de alvos (ids de província, Estado, personagem, movimento).
4. Caps por efeito; orçamento total; proporção oportunidade/complicação.
5. Invariantes de escolha (≥ 2 escolhas em oportunidades, saída em complicações).
6. Âncoras válidas e dedupe.
7. Anacronismo grosseiro: lista de termos proibidos por data (`balance.json/anachronisms`: "tanque" antes de 1916, "telefone" antes de 1876…). Falha → rejeita o texto, mantém efeitos, pede reescrita ao modelo barato.
8. Proposta rejeitada → log em `director.rejections` com motivo; 1 retry com o motivo; depois descarta.

### 10.5 Eventos roteirizados (conteúdo mínimo)

Para o mundo ser vivo mesmo sem LLM e para dar âncoras históricas, `packages/content/events/` contém ≥ 60 eventos com condições (não datas fixas; datas são `dateAfter` + MTTH para variação):

Crise Oriental 1840 · Zollverein se expande · Fome na Irlanda · Guerra Carlista termina · Revoltas de 1846 (Galícia/Cracóvia) · Ciclo revolucionário (gatilhos de contágio, não data) · Parlamento de Frankfurt (se Alemanha não unida e liberais fortes) · Golpe bonapartista (se França república e legitimidade baixa) · Questão dos Lugares Santos → Crimeia · Guerra de Schleswig · Expedição dos Mil (se Sardenha forte e Duas Sicílias instáveis) · Guerra austro-prussiana (se Prússia e Áustria rivais e Alemanha não formada) · Ems/Guerra franco-prussiana · Comuna · Berlim 1878 · Conferência de Berlim · Fashoda · Crises marroquinas · Guerras balcânicas · Atentado de Sarajevo (se Áustria-Hungria existe, Sérvia existe, blocos formados). Cada um com variantes "ocorre com outros atores" quando o Estado histórico não existe mais.

### 10.6 Fallback sem LLM

Se o LLM falha/expira/está desligado: o Diretor determinístico escolhe dos eventos roteirizados + **geradores paramétricos** (`engine/director/generators/`): 12 templates de oportunidade e 12 de complicação por tema (`religion`, `unification`, `industrialization`, `reform`, `expansion`, `independence`, `colonial`, `dynastic`) com texto por template em pt-BR. Qualidade menor, jogo nunca para.

---

## 11. Diplomacia conversacional

### 11.1 Experiência

O jogador abre "Audiência" com um Estado e escolhe o interlocutor (governante, chefe de governo ou ministro das relações exteriores — quem está disponível e com quem a etiqueta permite). Conversa em texto livre, com streaming. O personagem responde em caráter, em pt-BR, com registro de época. No painel, aparece a **posição** atual do interlocutor sobre a pauta (ex.: "Aliança: relutante (34/60)") que se move conforme a conversa.

### 11.2 Mecânica

- Cada pauta diplomática tem um **limiar de aceitação** `T` e um **score determinístico** `S` calculado pela heurística (relações, interesses, ameaças, ambição da IA, traços).
- A conversa pode mover `S` em até **±15** [AJUSTÁVEL] por audiência, e no máximo **+25** acumulado por pauta por ano. O LLM devolve, a cada resposta, `{ reply, delta: -5..+5, reason, asks: Counterproposal[], mood }` (structured output). O motor aplica o delta dentro das bandas.
- **Argumentos têm que ser novos**: o motor passa ao LLM a lista de argumentos já usados nesta e nas últimas audiências; repetição → delta 0 e o personagem demonstra impaciência.
- **Contrapropostas** são reais: o LLM pode pedir termos do vocabulário (subsídio, província, apoio em congresso, casamento, reforma), o motor valida e, se o jogador aceitar, vira tratado.
- **Promessas** feitas na conversa (ex.: "ajudarei na Crimeia") viram `MemoryEntry` com condição verificável quando possível; quebrar promessa → relações −20 e `opinionOf` do personagem −30, lembrado em conversas futuras.
- Audiências custam **1 ação diplomática/mês** com cada Estado (anti-spam e anti-custo).

### 11.3 Memória do personagem

`memory: MemoryEntry[]` com `{ date, kind: 'audience'|'promise'|'betrayal'|'gift'|'insult'|'war'|'treaty'|'congress', summary (≤ 30 palavras), sentiment }`. Máx. 40 entradas; as mais antigas são resumidas pelo modelo barato em 1 entrada "memória de longo prazo". Entradas são passadas ao LLM no prompt da audiência.

### 11.4 Congressos

Audiências em congresso são multilaterais: o jogador fala com uma delegação por vez, mas o briefing de cada delegação inclui o que o jogador propôs às outras (vazamento parcial: 50% de chance de cada proposta ser conhecida — espionagem é tema de evento). Resultado de rodada: cada delegação emite `vote` por proposta; o motor resolve o tratado.

---

## 12. Crônica e imprensa

- **Log estruturado** (sempre, sem LLM): toda mudança relevante gera `ChronicleEntry { date, kind, actors, summaryTemplate, data }`.
- **Capítulo anual** (LLM, dezembro): o modelo recebe o log do ano + capítulo anterior resumido + ambição e escreve 400–900 palavras em tom de livro de história alternativa, com título de capítulo. Pode ser regenerado com instruções do jogador ("mais foco na Itália", "tom irônico").
- **Jornais** (LLM barato, opcional, 1 por trimestre): 3 manchetes de 1 linha de jornais de 3 países diferentes, com viés (o *Times* não vê o mundo como o *Journal des Débats*).
- **Exportação**: "Publicar Crônica" gera `~/.map-painter/chronicles/<partida>.md` e `.html` com mapa político de cada década embutido (SVG estático).
- **Retcon do Editor** (Seção 13): a Crônica narra intervenções como eventos do mundo, nunca como "o jogador usou o editor".

---

## 13. Editor (Intervenção Divina)

O "cheat" como recurso oficial. Painel `Intervenção` com:

- Transferir província, mudar religião/cultura (de Estado ou província), mudar governo/governante, adicionar/remover tratado, ajustar tesouro/estabilidade/prestígio, criar Estado a partir de províncias, matar/criar personagem, forçar paz, forçar evento roteirizado, avançar era tecnológica.
- Toda intervenção é uma **ação gravada** (replay) e dispara gatilho do Diretor, que recebe a instrução: "O mundo mudou assim: [diff]. Narre uma causa plausível (1 parágrafo) e proponha as reações do mundo (até 2 complicações, sem orçamento extra de oportunidades)."
- Opção por intervenção: **"Silenciosa"** (sem reação do mundo, sem narração) ou **"Narrada"** (padrão).
- Partidas com intervenção não são marcadas, julgadas, nem limitadas. Não existe "modo ferro".

---

## 14. Filosofia de dificuldade e sliders

### 14.1 Regras anti-frustração [INVARIANTE]

1. Sem game over antes de 1914. Perder o Estado → evento de continuidade (novo regime, exílio, outro Estado, modo Nação sem Estado).
2. Sem coalizão automática; a resistência do mundo passa por congressos e eventos negociáveis.
3. Sem espiral da morte: estabilidade e exaustão recuperam sozinhas; dívida tem reestruturação; revoltas vencidas reduzem o movimento.
4. Eventos com escolha nunca expiram em < 3 turnos.
5. Toda complicação tem saída; toda oportunidade tem custo.
6. Nenhum sistema exige mais de 3 variáveis para ser decidido bem.
7. O jogador sempre pode perguntar ao Conselheiro ("o que está acontecendo? o que você sugere?") — chamada ao Diretor em modo explicação, sem efeitos.

### 14.2 Sliders (em "Configurações da Partida", alteráveis a qualquer momento)

| Slider | Faixa | Padrão | Efeito |
|---|---|---|---|
| **Resistência do Mundo** | 0–100 | 50 | Proporção complicações/oportunidades do Diretor; agressividade das IAs antagonistas contra a ambição. |
| **Fidelidade Histórica** | 0–100 | 60 | Probabilidade das IAs terem ambições históricas; força dos eventos roteirizados históricos. |
| **Volatilidade** | 0–100 | 50 | Frequência de twists, mortalidade de governantes, amplitude de crises econômicas, contágio revolucionário. |
| **Ritmo do Diretor** | mensal / trimestral / anual | trimestral | Custo e densidade narrativa. |
| **Modelo de IA** | Opus 5.5 / Sonnet 5.5 / Haiku 4.5 / desligado | Opus 5.5 (Diretor, diplomacia, crônica) + Haiku (rotina) | |
| **Detalhe econômico** | simples / completo | simples | "Simples" esconde tarifas e investimentos individuais; o Estado investe automaticamente por prioridade. |
| **Guerra automática** | ligada / desligada | desligada | Ligada: a IA aloca frentes por você; você só decide paz. |

---

## 15. Conteúdo inicial — 1840

### 15.1 Estados (lista obrigatória)

Formato: Estado · tier · governante (1/1/1840) · governo · observações. Dados numéricos iniciais são do implementador, seguindo as faixas por tier em `balance.json` e ajustados pelos autoruns.

**Grandes potências**
- Reino Unido · GP · Vitória · parlamentar · colônias: Índia (valor máximo), Canadá, Austrália, Caribe, Cabo, Ceilão. Irlanda como cultura não aceita com movimento nacionalista. Cartismo como movimento liberal/socialista.
- França · GP · Luís Filipe · constitucional · Argélia em conquista (províncias costeiras francesas, interior "não reivindicado"/tribal com agitação). Movimentos: republicano, bonapartista, legitimista.
- Áustria · GP · Fernando I (Metternich como chefe de governo) · absoluta · culturas: alemã (primária), húngara, tcheca, polonesa, italiana, croata, romena, rutena, eslovaca, eslovena, sérvia. Lombardia-Vêneto. Movimentos nacionalistas fortes.
- Prússia · GP · Frederico Guilherme IV (ascende em junho de 1840; iniciar com Frederico Guilherme III e morte agendada) · absoluta · Renânia, Posen (polonês), Zollverein como união aduaneira existente.
- Rússia · GP · Nicolau I · absoluta · Polônia do Congresso (polonês, agitação), Finlândia (autonomia), Cáucaso em guerra (Imamato do Cáucaso como entidade rebelde), servidão nível 0 (não abolida).

**Secundárias**
- Império Otomano · Abdülmecid I · absoluta (Tanzimat como reforma em curso: flag) · vassalos: Egito (em revolta — Crise Oriental), Sérvia, Valáquia, Moldávia, Tunísia (nominal). Culturas: turca, árabe, grega, armênia, búlgara, albanesa, curda, bósnia.
- Egito (vassalo otomano em rebelião) · Muhammad Ali · absoluta · controla Síria, Creta, Hejaz no início; a Crise Oriental decide.
- Espanha · Isabel II (regência; Espartero assume regência em 1840) · constitucional · instabilidade alta, carlismo residual, Cuba e Filipinas como colônias.
- Sardenha-Piemonte · Carlos Alberto · absoluta → constitucional por evento
- Duas Sicílias · Fernando II · absoluta
- Países Baixos · Guilherme I (abdica outubro de 1840) · constitucional · Índias Orientais (valor alto). Luxemburgo em união pessoal.
- Bélgica · Leopoldo I · parlamentar · recém-independente (Tratado de 1839), neutralidade garantida por GPs (tratado inicial de garantia).
- Suécia-Noruega · Carlos XIV João · constitucional (união pessoal com Noruega modelada como Estado-vassalo com autonomia alta)
- Dinamarca · Cristiano VIII · absoluta · Schleswig e Holstein (alemão) como núcleo de crise; Islândia.
- Portugal · Maria II · constitucional · Angola, Moçambique, Goa.
- Baviera · Luís I · constitucional
- Pérsia · Mohammad Shah · absoluta · só províncias ocidentais no mapa.
- Grécia · Oto · absoluta → constitucional (1843) por evento · irredentismo (Megali Idea como ambição histórica).

**Menores (todos jogáveis)**
- Alemanha: Saxônia, Hanôver, Württemberg, Baden, Hesse-Kassel, Hesse-Darmstadt, Nassau, Mecklemburgo-Schwerin, Oldemburgo, Brunswick, Saxe-Weimar, "Estados Turíngios" (agregado), Anhalt, Holstein (ducado dinamarquês, modelado dentro da Dinamarca com flag), Frankfurt, Hamburgo, Bremen, Lübeck, Luxemburgo (vassalo NL), Liechtenstein (não; absorvido em Vorarlberg).
- Itália: Estados Pontifícios (Gregório XVI, teocracia), Toscana, Parma, Modena, Lucca (evento de anexação à Toscana 1847), San Marino (não; absorvido).
- Suíça (confederação; governo `republic`, evento Sonderbund 1847).
- Bálcãs/Leste: Sérvia (vassalo), Valáquia, Moldávia (vassalos com proteção russa — tratado inicial), Montenegro (independente de facto), Cracóvia (cidade livre, protetorado tripartite, evento 1846).
- Norte da África: Marrocos (independente), Tunísia (vassalo nominal otomano), Trípoli (província otomana).
- Entidades rebeldes com território: Imamato do Cáucaso (Shamil), tribos argelinas (Abd el-Kader) — modeladas como "Estado" de tier `insurgent`, não jogáveis na v1.

Confederação Germânica: modelada como **tratado multilateral** `confederation` entre os Estados alemães + Áustria + Prússia (efeitos: pacto defensivo, intervenção contra revoluções, pré-requisito do caminho "unificação de cima").

### 15.2 Culturas, religiões, nações

- **Grupos culturais**: germânico (alemão, holandês, flamengo, dinamarquês, sueco, norueguês, inglês, escocês…), latino (francês, italiano norte/sul, espanhol, catalão, português, romeno, occitano), eslavo (russo, ucraniano, polonês, tcheco, eslovaco, sérvio, croata, búlgaro, esloveno, bósnio), outros (húngaro, grego, turco, árabe, armênio, curdo, albanês, irlandês, galês, basco, finlandês, báltico, judaico — judaico como cultura minoritária distribuída, importante para eventos de emancipação).
- **Religiões**: católica, protestante (luterana/reformada/anglicana como subtipo só para texto), ortodoxa, islâmica sunita, islâmica xiita, judaica, armênia apostólica, outros.
- **Nações formáveis** (`nations.json`): Alemanha (variante Grande/Pequena), Itália, Polônia, Romênia, Iugoslávia/Ilíria, Escandinávia, Hungria independente, Boêmia, Irlanda, Grécia ampliada, Bulgária, Albânia, Arábia, Curdistão, Armênia, Ucrânia, Finlândia, Países Bálticos, Catalunha, Bretanha (plausibilidade baixa), Israel (plausibilidade muito baixa; existe para ambições), e "Império Latino", "Confederação Danubiana", "Estados Unidos da Europa" como construções exóticas disponíveis via ambição.

### 15.3 Personagens iniciais (mínimo)

Governantes e herdeiros de todos os Estados; chefes de governo e ministros das GPs e secundárias (Metternich, Guizot/Thiers, Palmerston, Nesselrode, Aberdeen, Reşid Paxá…). "Em espera" com data e condições: Bismarck (1847–62), Cavour (1850), Garibaldi (1848), Mazzini (ativo desde 1840 como agitador), Kossuth (1847), Napoleão III (pretendente desde 1840, exilado), Marx/Engels (agitadores 1848), Gorchakov (1856), Disraeli/Gladstone (1850s), Franz Joseph (herdeiro 1848), Vítor Emanuel (herdeiro), Abdülaziz, Alexandre II (herdeiro), Guilherme I da Prússia (herdeiro), Moltke, Cristiano IX, Leopoldo II da Bélgica, Herzl (1895), Lenin (1900, agitador). Cada um com `persona` escrita à mão (3–4 frases) e traços.

### 15.4 Ambições das IAs (exemplo do formato; o conteúdo deve cobrir GPs e secundárias com ≥ 1 histórica + ≥ 2 alternativas; menores com ≥ 1 histórica + ≥ 1 alternativa)

```json
{
  "id": "PRU.historical.german_unification",
  "state": "PRU", "historical": true, "weight": 1,
  "title": "Unificação alemã sob a Prússia",
  "milestones": [
    { "id": "zollverein_dominance", "condition": ["and", ["treaty","PRU","BAV","customs_union"], ["treaty","PRU","SAX","customs_union"]] },
    { "id": "exclude_austria", "condition": ["or", ["not", ["treaty","PRU","AUS","confederation"]], ["atWarWith","PRU","AUS"]] },
    { "id": "north_german_hegemony", "condition": ["ownsShare","PRU","north_germany",0.7] },
    { "id": "form_germany", "condition": ["formed","germany","PRU"] }
  ],
  "strategy": { "expand": 0.6, "industrialize": 0.8, "reform": 0.3, "align": ["RUS"], "contain": ["AUS","FRA"], "riskTolerance": 0.5 },
  "antagonists": ["AUS","FRA"]
}
```

Alternativas obrigatórias no conteúdo (resumo): PRU: *Hegemonia báltica*, *Monarquia constitucional modelo (reforma antes de expansão)*; AUS: *Monarquia federal danubiana*, *Primazia na Itália e na Alemanha (Grande Alemanha)*; FRA: *Império latino mediterrâneo*, *República liberal exportadora de revolução*, *Entente anglo-francesa permanente*; RUS: *Constantinopla*, *Reforma e ferrovias*, *Pan-eslavismo balcânico*; GBR: *Equilíbrio continental*, *Império mercantil (foco Exterior)*, *Esplêndido isolamento*; OTT: *Tanzimat até o fim (constitucional)*, *Califado pan-islâmico*, *Recuperação do Egito*; SAR: *Itália*, *Reino alpino neutro*; EGY: *Império árabe*; ESP: *Recuperação ibérica (Portugal)*, *Modernização*; DEN: *Escandinavismo*; SWE: *Escandinavismo*, *Neutralidade armada*; GRE: *Megali Idea*; SRB: *Grande Sérvia*; BEL: *Congo e indústria*; NLD: *Império das Índias*; PAP: *Primazia espiritual (resistir à Itália)*, *Reconciliação com a modernidade*.

### 15.5 Tabela de calibração inicial por tier (`balance.json`, [AJUSTÁVEL])

| | GP | Secundária | Menor |
|---|---|---|---|
| Tesouro inicial (meses de receita) | 6 | 4 | 3 |
| Exército (mil) | 250–600 | 60–200 | 5–40 |
| Qualidade | 50–70 | 40–60 | 30–50 |
| Prestígio | 60–100 | 20–50 | 0–20 |
| Estabilidade | 20–50 | 0–40 | −10–40 |
| Literacy média | 0.3–0.6 | 0.15–0.4 | 0.1–0.5 |

Exceções nomeadas: GBR literacy 0.6, qualidade naval 90; RUS exército 800 mil qualidade 40, literacy 0.1; AUS estabilidade 10; ESP estabilidade −20; OTT estabilidade −10, qualidade 35.

---

## 16. UI/UX

### 16.1 Layout

- **Mapa** ocupa a tela. Barra superior: data, tesouro (com tendência), estabilidade, prestígio (ranking), botões "Fim do turno" / "Avançar até algo acontecer" / "Avançar 12 meses", custo de IA da partida.
- **Painel esquerdo recolhível**: Ambição (marcos com progresso, próximo "hint"), Alertas.
- **Painel direito contextual**: província / Estado / audiência / congresso / guerra.
- **Diário** (ícone): Crônica + jornais + log.
- **Conselheiro** (ícone): chat com o Diretor em modo explicação.
- **Intervenção** (ícone): Editor.

### 16.2 Painel do Estado do jogador (abas)

Visão geral · Governo e reformas · Movimentos · Economia (simples por padrão) · Militar (frentes quando em guerra) · Diplomacia (lista de Estados com atitude e botão "Audiência") · Personagens.

### 16.3 Eventos

Modal com ilustração genérica, título, texto, escolhas com tooltip de efeitos gerado pelo motor (texto exato, ex.: "Estabilidade +5, Relações com Áustria −10, risco: facção clerical ganha força"). Tecla `Esc` adia. Fila visível no canto.

### 16.4 Audiência

Janela de chat: retrato (ilustração genérica por cultura/era/papel), nome, cargo, humor, "posição" sobre a pauta escolhida com barra. Entrada de texto + botões rápidos ("Propor aliança", "Pedir apoio no congresso", "Encerrar"). Streaming da resposta. Contrapropostas aparecem como cartões aceitáveis.

### 16.5 Princípios

- Nada que o jogador precise ler tem mais de 180 palavras, exceto a Crônica.
- Todo número mostrado tem tooltip explicando de onde vem (decomposição).
- A UI explica a atitude de cada IA em 1 linha ("Hostil: rivalidade, religião diferente, você ameaça a ambição deles de X").
- Tema visual: papel envelhecido, tipografia serifada para textos, sans para números. Sem skeumorfismo pesado. Modo escuro com mapa escurecido.

---

## 17. Testes e qualidade

### 17.1 Pirâmide

| Nível | Ferramenta | Roda em | Objetivo |
|---|---|---|---|
| Unitário (motor, DSL, validação) | Vitest | cada commit | correção |
| Determinismo e replay | Vitest | cada commit | A1 |
| Contrato LLM com fixtures | Vitest + fixtures gravadas | cada commit | A6, A7 |
| Cenários | Vitest (motor headless) | cada commit | A5 e regras invariantes |
| Autorun em lote | `tools/autorun` | noturno / manual | A2–A4, A8, A10, calibração |
| Smoke de UI | Playwright | antes de release de fase | nada quebrado |
| Playtest roteirizado | humano/agente | fim de cada fase | critérios B |

### 17.2 Determinismo e replay

- `step()` com seed fixa 1.000 vezes → hash do estado idêntico.
- Save → load → continuar 120 turnos ≡ continuar 120 turnos sem save.
- Replay do log de uma partida gravada (com respostas do LLM gravadas) reproduz o estado final (hash).
- Lint customizado: proibido `Math.random`, `Date.now`, `new Date()` em `packages/engine` (regra ESLint).

### 17.3 Contrato com o LLM

- **Fixtures gravadas**: `packages/llm/fixtures/*.json` com request + resposta real do modelo, gravadas via `pnpm llm:record <nome>`. CI roda com fixtures, nunca com API ao vivo.
- Testes: (a) 20 ambições diversas (incluindo absurdas: "Luxemburgo conquista a Rússia", "Papa vira protestante") compilam para marcos válidos; (b) propostas com efeito fora do vocabulário, alvo inexistente, orçamento estourado, sem âncora, duplicada, anacrônica → rejeitadas com o motivo certo; (c) resposta malformada/truncada/vazia → sem exceção, fallback acionado; (d) diplomacia: delta fora da banda é cortado; argumento repetido → delta 0.
- **Teste de qualidade ao vivo (manual, opcional)** `pnpm llm:eval`: roda 10 briefings reais e imprime as propostas para avaliação humana com rubrica (ancoragem, plausibilidade, custo/risco presente, pt-BR, sem anacronismo). Registrar resultados em `docs/EVALS.md`.

### 17.4 Cenários (motor headless)

- Estado com tesouro 0 e dívida máxima recupera (A5).
- Estado com estabilidade −100 sem guerra chega a ≥ −50 em 10 anos (A5).
- Guerra GP × GP termina em ≤ 72 meses (invariante).
- Revolução vitoriosa em FRA em 1848 produz +movimento em BEL, PRU, AUS, SAR no mesmo ano (contágio).
- Prússia forma Alemanha quando satisfaz condições; Áustria sai da confederação.
- Evento com escolha não expira antes de 3 turnos.
- Jogador perde todo o território → evento de continuidade é gerado, estado continua válido.
- Editor: cada operação mantém invariantes de integridade (nenhuma província sem dono, nenhum Estado sem capital exceto `insurgent`).

### 17.5 Autorun

`pnpm autorun --runs 20 --seed-base 1000 --until 1914 --llm off|recorded` produz `reports/autorun-<data>.json` com métricas: guerras, revoluções, unificações, mudanças de regime, maior Estado (% províncias), províncias que trocaram de dono, distribuição de prestígio, falências, duração média das guerras, custo estimado de tokens (com `recorded`). Script de verificação falha se A2–A4 não valem. Rodar após toda mudança em `balance.json` ou em sistemas.

### 17.6 Jogador-heurístico

`tools/autorun/heuristic-player.ts`: joga um Estado seguindo a ambição de forma gananciosa (escolhe a opção de evento que mais avança marcos, aceita oportunidades, aloca frentes de forma razoável, aceita paz ao atingir metas). Usado para A8 com LLM gravado (fixtures de 1 partida completa por Estado-teste: SAR, OTT, PRU).

### 17.7 Playtests roteirizados (critérios B)

Ao final das fases 4, 5 e 6, executar os roteiros B1–B7 e registrar em `docs/PLAYTESTS.md`: data, fase, roteiro, resultado sim/não, observações, bugs abertos. Uma fase só é "pronta" com os roteiros atribuídos a ela em "sim".

---

## 18. Roadmap por fases

Cada fase termina com `pnpm test` verde, `pnpm autorun` dentro das metas aplicáveis, e os itens de "Pronto quando" verificados.

### Fase 0 — Fundação (infra)
Monorepo, lint, Vitest, Zod schemas do estado, PRNG, `step()` vazio, save/load, replay de log vazio, servidor com proxy LLM + gravação de fixtures + contador de uso.
**Pronto quando:** A1 passa em estado vazio; CI roda; chamada de teste ao LLM via servidor retorna e grava fixture.

### Fase 1 — Mapa
Pipeline de mapa, 450–650 províncias com dono de 1840, adjacência, render SVG com zoom/pan, modos de mapa Político e Cultura/Religião, painel de província, labels.
**Pronto quando:** validações do pipeline passam; A9 (carregar < 2 s); screenshot do mapa de 1840 confere visualmente com atlas histórico (checklist de 25 fronteiras em `tools/map-pipeline/CHECKLIST.md`).

### Fase 2 — Motor base
Turnos, economia, política (movimentos, revoltas, reformas), personagens (sucessão), tecnologia por eras, IA heurística com ambições de conteúdo (histórico + alternativas), diplomacia por menu, guerra por frentes, paz, formação de nações, Exterior básico, eventos roteirizados (≥ 30), fallback paramétrico do Diretor. UI mínima funcional para tudo isso.
**Pronto quando:** A2–A5, A9 passam em autorun sem LLM; cenários 17.4 verdes; roteiro B3 "sim" lendo o log estruturado.

### Fase 3 — Diretor Narrativo
Compilação de ambição, briefing com cache, propostas, validação completa, orçamento/resistência, memória/dedupe, gatilhos, Conselheiro, fixtures e testes de contrato. UI de ambição e eventos do Diretor.
**Pronto quando:** A6, A7, A8, A10 passam; B1 e B2 "sim".

### Fase 4 — Diplomacia conversacional e congressos
Audiências com streaming, bandas de delta, contrapropostas, promessas, memória de personagem, congressos multilaterais, Crise Oriental de 1840 como primeiro congresso.
**Pronto quando:** testes de banda/repetição passam; B4 "sim"; B6 "sim".

### Fase 5 — Crônica, imprensa, Editor
Capítulo anual, jornais, exportação, Editor com retcon narrado, sliders completos, modo escuro, polimento de UI.
**Pronto quando:** B5 e B7 "sim"; exportação de crônica de uma partida de 74 anos abre e lê bem.

### Fase 6 — Nação sem Estado, conteúdo expandido
Modo movimento, ≥ 60 eventos roteirizados, personagens em espera completos, ambições alternativas para todos os Estados, variantes de eventos históricos "com outros atores", corrida colonial completa.
**Pronto quando:** B2 "sim" jogando como movimento polonês; autorun com 20 seeds mostra ≥ 8 nações formáveis diferentes aparecendo ao menos uma vez no conjunto.

---

## 19. Riscos e decisões abertas

| Risco | Mitigação |
|---|---|
| LLM gera propostas genéricas ("uma oportunidade surge") | Âncoras obrigatórias; rubrica de eval 17.3; exemplos fortes no system prompt; rejeitar texto sem nome próprio do estado do mundo. |
| Custo por partida acima de A10 | Cache; ritmo trimestral; modelo barato para rotina; contador visível; modo offline. |
| Mapa de 1840 impreciso | Checklist de 25 fronteiras; overrides manuais; aceitar imprecisão em áreas periféricas (interior da Anatólia, Pérsia). |
| Guerra abstrata parece "sorteio" | Mostrar decomposição da força por frente; ruído limitado a ±20%; generais e terreno visíveis. |
| IA heurística previsível | Ambições alternativas; traços de governantes; nudges do Diretor. |
| Jogador trapaceia a conversa diplomática | Bandas de delta; argumentos repetidos valem 0; limite anual; o LLM nunca decide o aceite final. |
| Determinismo quebrado por ordem de iteração de objetos | Usar arrays ordenados por id em todos os `Record` ao iterar; teste 17.2. |

**Decisões abertas (o implementador decide e registra em `DECISIONS.md`):**
1. SVG vs Canvas se o render passar de 600 províncias.
2. Projeção exata e tamanho da viewBox.
3. Formato dos retratos/ilustrações genéricas (SVG próprio vs. placeholders; nenhuma imagem com licença duvidosa).
4. Se o modelo de rotina padrão será Haiku 4.5 ou Sonnet 5.5 (medir qualidade no eval 17.3).

---

## Apêndice A — Esqueleto do system prompt do Diretor (versão legível em `docs/PROMPTS.md`)

```
Você é o Diretor Narrativo de um jogo de grande estratégia ambientado na Europa a partir de 1840.
Seu papel: tornar a AMBIÇÃO do jogador possível e dramática, propondo OPORTUNIDADES (eventos com escolhas que abrem caminhos plausíveis) e COMPLICAÇÕES (reações do mundo, sempre ligadas a um antagonista nomeado e sempre com uma saída).
Regras:
- Você PROPÕE; o motor do jogo valida. Use somente os efeitos e condições do vocabulário abaixo. Respeite o orçamento informado.
- Ancore cada proposta em fatos concretos do estado do mundo (cite ids em `anchors`). Nunca invente províncias, pessoas ou tratados que não estejam no briefing; você PODE criar personagens novos via `character.spawn`.
- Toda oportunidade tem ao menos duas escolhas, uma delas "recusar" sem custo; toda escolha que avança a ambição tem um custo ou risco explícito.
- Plausibilidade histórica em primeiro lugar: pense em como aquilo poderia ter acontecido de verdade naquele contexto (facções, interesses, pessoas, tecnologia da época). Nunca use linguagem ou conceitos anacrônicos.
- Não repita temas, âncoras ou estruturas das propostas recentes listadas.
- Escreva em português do Brasil, tom de crônica histórica, textos de evento com no máximo 180 palavras, rótulos de escolha com no máximo 60 caracteres.
- Nível de resistência do mundo: {resistance}/100. Em níveis altos, as complicações devem ser mais frequentes e mais caras de resolver; em níveis baixos, o mundo cede com mais facilidade, mas nunca de graça.
[vocabulário de efeitos] [gramática de condições] [exemplos de boas e más propostas] [formato de saída]
```

## Apêndice B — Esqueleto do prompt de audiência

```
Você interpreta {nome}, {cargo} de {Estado}, em {data}. Persona: {persona}. Traços: {traits}.
Posição atual sobre a pauta "{pauta}": {S}/{T} ({descrição}). Interesses do seu Estado: {resumo da ambição da IA, sem revelar marcos}. Linhas vermelhas: {...}.
Memória relevante: {memory}. Argumentos que o interlocutor já usou (não valem de novo): {usedArguments}.
Responda em caráter, em português do Brasil com registro da época, em até 120 palavras. Depois preencha o objeto de saída: delta (-5..+5) com `reason`, `asks` (contrapropostas do vocabulário, se fizer sentido), `mood`.
Você não decide o resultado final; apenas sua inclinação. Não ceda a repetição, bajulação ou ameaças vazias; ceda a argumentos novos, ofertas concretas e fatos.
```

## Apêndice C — Glossário

- **Ambição**: objetivo contrafactual do jogador, compilado em marcos verificáveis.
- **Diretor**: componente que gera oportunidades e complicações a serviço da ambição.
- **Resistência do Mundo**: slider que regula o quanto o mundo empurra de volta.
- **Âncora**: id de entidade do estado do jogo citado por uma proposta para garantir que ela é concreta.
- **Orçamento**: soma de pesos de efeitos que o Diretor pode gastar por chamada.
- **Congresso**: evento diplomático multilateral que resolve crises por negociação.
- **Frente**: segmento de fronteira entre beligerantes onde a guerra é resolvida mensalmente.
- **Exterior**: o mundo fora do mapa, abstraído em colônias e potências externas.
- **Nação sem Estado**: modo em que o jogador controla um movimento nacional.
- **Intervenção**: edição direta do estado pelo jogador, narrada pelo Diretor.
