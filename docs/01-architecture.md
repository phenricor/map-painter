# 01 — Arquitetura técnica

## 1. Stack

| Camada | Escolha | Motivo |
|---|---|---|
| Linguagem | TypeScript (strict) em tudo | Um só idioma; tipos compartilhados entre motor, servidor e UI. |
| Monorepo | pnpm workspaces | Simples; sem Nx/Turbo na v1. |
| Motor | Pacote puro `packages/engine`, zero dependência de DOM ou Node | Testável, determinístico, roda em Worker. |
| UI | `apps/web`: Vite + React + SVG para o mapa (Canvas 2D só se o SVG ficar lento com > 600 províncias) | SVG dá hit-test grátis e estilização por CSS; o volume de províncias é pequeno. |
| Servidor | `apps/server`: Node 22 + Hono. Proxy do LLM (guarda a API key), cache de prompts, gravação de fixtures, saves em disco, contador de uso. | A chave nunca vai ao browser. |
| LLM | SDK oficial `@anthropic-ai/sdk`. Modelos em § 6. | |
| Persistência | Saves em JSON (gzip) em `~/.map-painter/saves/`. Sem banco. | Uso pessoal. |
| Testes | Vitest. Playwright só para smoke de UI. | |
| Dados | `packages/content`: JSON/TS tipado, validado com Zod no build. | |
| Lint | ESLint + Prettier + regra customizada "sem aleatoriedade/tempo no motor" (§ 3). | |

## 2. Estrutura do repositório

```
map-painter/
  docs/                      ← esta documentação
  packages/
    engine/                  ← simulação pura, determinística
      src/
        state/               ← tipos do GameState, serialização, migrações de save
        systems/             ← economy, politics, diplomacy, war, characters, tech, exterior, movements
        rules/               ← DSL de condições e efeitos (parser, compilador, avaliador, pesos)
        director/            ← lado determinístico do Diretor: agenda, orçamento, validação, memória, fallback
        ai/                  ← IA heurística dos Estados (utility scoring)
        rng.ts               ← PRNG com seed (xoshiro128**), fork por subsistema
        tick.ts              ← loop de turno
      test/
    content/                 ← dados do cenário 1840
      map/                   ← provinces.geojson, provinces.json, adjacency.json, sea-zones.json
      states/                ← um arquivo por Estado
      characters/
      events/                ← eventos roteirizados
      ambitions/             ← ambições históricas e alternativas das IAs
      nations.json  cultures.json  religions.json  balance.json
    llm/                     ← cliente, prompts, schemas de saída, cache, fixtures, contador de uso
    shared/                  ← tipos e Zod schemas compartilhados (estado, propostas, DSL)
  apps/
    web/
    server/
  tools/
    map-pipeline/            ← gera packages/content/map a partir das fontes
    autorun/                 ← simulações em lote (calibração, A2–A8, A10)
```

Dependências permitidas (seta = "pode importar"): `shared` ← `engine` ← `llm` ← `server`/`web`; `content` ← `engine`. `engine` nunca importa `llm`.

## 3. Princípios e invariantes técnicas

- **[INVARIANTE] Motor puro.** `engine` expõe `step(state, actions, rng) → { state, events, llmRequests }`. Nenhuma I/O, nenhum `Date.now()`, nenhum `Math.random()`. Toda aleatoriedade vem do `rng` seedado. Regra ESLint em `packages/engine` proíbe `Math.random`, `Date`, `performance.now`, `fetch`, `setTimeout`.
- **[INVARIANTE] Iteração ordenada.** Todo `Record<Id, T>` é iterado via `sortedIds(record)` (ids em ordem lexicográfica). Nunca `Object.keys` direto em código de simulação.
- **[INVARIANTE] Fronteira do LLM.** Toda chamada ao LLM passa por `packages/llm`, retorna um objeto validado por Zod contra o schema correspondente e entra no motor como `DirectorProposal` / `AudienceReply` / `AmbitionDraft`. O motor valida de novo (semântica: alvos existem, orçamento, caps) antes de aplicar.
- **[INVARIANTE] Replay.** O log de ações do jogador + respostas do LLM (hash + conteúdo) é gravado no save. Um save pode ser reproduzido do zero e deve chegar ao mesmo estado.
- **Motor em Web Worker.** A UI nunca bloqueia durante o avanço de turnos. Comunicação por mensagens `{ type, payload }`; o estado completo só cruza a fronteira em save/load; a UI recebe *views* derivadas (ex.: `StateSummaryView`).
- **LLM assíncrono.** O motor emite `llmRequests` no turno em que são necessárias; o host (web+server) as resolve em paralelo e devolve como ações `llm.response` no turno seguinte ou no mesmo turno se o jogador ainda não terminou. Timeout 60 s → ação `llm.timeout` → fallback (`04-director § 10`).
- **Migração de saves.** `meta.version` + funções `migrate_vN_to_vN+1`. Um save de versão anterior sempre abre.

## 4. Modelo de estado

```ts
interface GameState {
  meta: { seed: string; date: GameDate; turn: number; version: string; playerState: StateId | MovementId };
  settings: Settings;                      // sliders (06 § 4)
  provinces: Record<ProvinceId, Province>; // 02-map § 3
  states: Record<StateId, State>;
  characters: Record<CharacterId, Character>;
  movements: Record<MovementId, Movement>;
  diplomacy: DiplomacyState;
  wars: Record<WarId, War>;
  exterior: ExteriorState;
  ambitions: { player: Ambition[]; ai: Record<StateId, Ambition> };   // player: máx. 2 ativas
  director: DirectorState;
  chronicle: ChronicleEntry[];
  pendingEvents: PendingEvent[];
  log: ActionLogEntry[];
}

type GameDate = { year: number; month: 1|2|3|4|5|6|7|8|9|10|11|12 };
```

### 4.1 Estado (Nação)

```ts
interface State {
  id: StateId; name: string; adjective: string; color: string;
  tier: 'great_power'|'secondary'|'minor'|'insurgent';   // recalculado em janeiro por prestígio + força
  capital: ProvinceId;
  primaryCulture: CultureId; acceptedCultures: CultureId[];
  stateReligion: ReligionId; tolerance: number;            // 0–100
  government: Government;
  ruler: CharacterId; heir?: CharacterId; headOfGovernment?: CharacterId; foreignMinister?: CharacterId;
  treasury: number; income: number; expenses: number; debt: number; interestRate: number;
  taxLevel: 'low'|'medium'|'high'; tariffLevel: 'low'|'medium'|'high';
  budgetPriorities: { army: 0|1|2; navy: 0|1|2; education: 0|1|2; infrastructure: 0|1|2; industry: 0|1|2 };
  stability: number;      // -100..100
  legitimacy: number;     // 0..100
  prestige: number;       // 0..∞ (ranking relativo)
  infamy: number;         // 0..100, decai
  warExhaustion: number;  // 0..100
  army: Army; navy: Navy;
  tech: TechState;
  reforms: Record<ReformId, 0|1|2|3>;
  rulingIdeology: Ideology;
  movements: MovementId[];
  colonies: ColonyId[];
  overlord?: StateId; vassals: StateId[];
  sphereOf?: StateId;      // só grandes potências têm esfera
  flags: Record<string, true | number | string>;
  aiAmbition?: AmbitionId;
  investments: Investment[];   // em andamento
}
type Government = 'absolute_monarchy'|'constitutional_monarchy'|'parliamentary_monarchy'|'republic'|'dictatorship'|'theocracy'|'confederation';
type Ideology = 'reactionary'|'conservative'|'liberal'|'radical'|'socialist'|'nationalist'|'clerical';
```

### 4.2 Personagem

```ts
interface Character {
  id: CharacterId; name: string; born: GameDate; died?: GameDate;
  state: StateId; role: 'ruler'|'heir'|'minister'|'general'|'admiral'|'diplomat'|'agitator'|'cleric'|'industrialist'|'none';
  traits: TraitId[];
  ideology: Ideology; religion: ReligionId; culture: CultureId;
  competence: { admin: 1|2|3|4|5|6; diplo: 1|2|3|4|5|6; mil: 1|2|3|4|5|6 };
  health: number;                    // 0–100
  persona: string;                   // 2–4 frases para o LLM
  memory: MemoryEntry[];             // 05-audiences § 3
  opinionOf: Record<StateId, number>;// -100..100
  historical: boolean;
}
```

### 4.3 Movimento

```ts
interface Movement {
  id: MovementId; state: StateId;
  kind: 'liberal'|'nationalist'|'socialist'|'reactionary'|'clerical'|'separatist'|'pan_national';
  culture?: CultureId;
  goal: 'reform'|'independence'|'unification'|'restoration'|'republic'|'autonomy';
  strength: number; radicalism: number;      // 0–100
  leader?: CharacterId;
  supportProvinces: ProvinceId[];
  funds?: number; cells?: Record<ProvinceId, number>;   // só no modo Nação sem Estado
}
```

### 4.4 Diplomacia e guerra

```ts
interface DiplomacyState {
  relations: Record<PairKey, number>;   // -100..100, simétrico; PairKey = ids ordenados "AUS:PRU"
  treaties: Treaty[];
  rivalries: Record<StateId, StateId[]>;
  congresses: Congress[];
  casusBelli: CasusBelli[];
  concert: { active: boolean; members: StateId[]; cohesion: number };
}
type TreatyType = 'alliance'|'defensive_pact'|'guarantee'|'non_aggression'|'truce'|'vassalage'|'sphere'|'customs_union'|'personal_union'|'military_access'|'confederation'|'neutrality_guarantee';

interface War {
  id: WarId; name: string; started: GameDate;
  attackers: StateId[]; defenders: StateId[]; leaders: [StateId, StateId];
  goals: WarGoal[];
  fronts: Front[];
  warScore: number;        // -100..100, positivo favorece atacantes
  exhaustion: Record<StateId, number>;
  civil?: { movement: MovementId };
}
```

### 4.5 Ambição

```ts
interface Ambition {
  id: AmbitionId; owner: StateId | MovementId;
  text: string; title: string;
  plausibility: number;               // 0–100
  deadline?: GameDate;
  milestones: Milestone[];            // 3–7
  antagonists: { state?: StateId; movement?: MovementId; character?: CharacterId; why: string }[];
  themes: Theme[];
  status: 'active'|'achieved'|'failed'|'abandoned';
  progress: number;                   // 0–1
  createdOn: GameDate;
}
interface Milestone {
  id: string; title: string; description: string;
  condition: ConditionExpr;           // 04-director § 7
  requires: string[];
  hint: string;
  achievedOn?: GameDate;
}
type Theme = 'religion'|'unification'|'industrialization'|'reform'|'expansion'|'independence'|'colonial'|'dynastic'|'naval'|'hegemony'|'neutrality';
```

### 4.6 Diretor, crônica e log

```ts
interface DirectorState {
  nextScheduledCall: GameDate;
  pendingTriggers: DirectorTrigger[];
  proposals: ProposalRecord[];          // id, turno, tipo, âncoras, tema, escolha do jogador
  rejections: { turn: number; reason: string; payloadHash: string }[];
  introducedCharacters: CharacterId[];
  themeCounts: Record<Theme, number>;
  worldSummary: { year: number; text: string };   // cacheado por ano
  budgetSpent: { opportunities: number; complications: number; quarter: string };
}
interface ChronicleEntry {
  date: GameDate; kind: ChronicleKind; actors: string[];
  summaryTemplate: string; data: Record<string, unknown>;
  prose?: string;                      // texto do LLM (capítulo anual, jornal)
}
type ActionLogEntry =
  | { turn: number; kind: 'player'; action: PlayerAction }
  | { turn: number; kind: 'llm'; requestId: string; requestHash: string; response: unknown }
  | { turn: number; kind: 'llm.timeout'; requestId: string }
  | { turn: number; kind: 'editor'; op: EditorOp };
```

## 5. Formato de save

```
~/.map-painter/saves/<slug>-<timestamp>.mps.gz   ← JSON gzip: { state: GameState }
~/.map-painter/saves/<slug>.index.json           ← lista de saves da partida, último autosave
```

Autosave em todo mês de janeiro e antes de qualquer operação do Editor. Replay (`pnpm replay <save>`) reconstrói o estado a partir de `meta.seed` + `log` e compara hash com `state`.

## 6. Modelos de IA e custo

| Função | Modelo padrão | Config | Por quê |
|---|---|---|---|
| Diretor Narrativo (compilar ambição, propor oportunidades/complicações, nudges, Conselheiro) | `claude-opus-5-5` | thinking adaptativo, `effort: "high"`, structured outputs | Coração do jogo; exige julgamento histórico. |
| Audiências (diplomacia conversacional) | `claude-opus-5-5` | `effort: "medium"`, streaming, structured output no fim | Personagens convincentes. |
| Crônica anual | `claude-opus-5-5` | `effort: "medium"`, streaming | Qualidade de prosa. |
| Rotina: flavor de eventos decididos pelo motor, jornais, personas de personagens gerados, resumo de memória | `claude-haiku-4-5` (configurável para `claude-sonnet-5-5`) | sem thinking, `max_tokens` curto | Volume alto, baixo risco. |

Preços de referência (API, por milhão de tokens): Opus 5.5 — US$ 4 entrada / US$ 20 saída, leitura de cache US$ 0,20; Sonnet 5.5 — US$ 2 / US$ 10; Haiku 4.5 — US$ 1 / US$ 5.

### 6.1 Regras de custo

- **Prompt caching obrigatório.** Ordem do prompt: system prompt (estável) → regras e vocabulário (estável) → resumo do mundo (estável por ano) → `cache_control` → ambição e delta do turno. Verificar `usage.cache_read_input_tokens > 0` em teste de integração manual.
- O Diretor roda no máximo **1 vez por trimestre** no ritmo padrão, mais 1 chamada por turno por gatilho (`04-director § 4`).
- Toda chamada registra `usage` em `~/.map-painter/usage.jsonl` (modelo, tokens, custo estimado, partida, turno, função). A UI mostra custo acumulado da partida.
- **Orçamento estimado por partida padrão** (74 anos, ritmo trimestral): ~300 chamadas do Diretor (~8k entrada cacheada + 2k saída) + ~150 audiências + 74 crônicas + rotina. Meta: ≤ US$ 15 (critério A10). O autorun com `--llm recorded` reporta a estimativa.
- **Jogável sem LLM** (modo offline / falha de rede): eventos roteirizados + geradores paramétricos, diplomacia por menu, crônica estruturada sem prosa. O jogo nunca para por causa da rede.

### 6.2 Integração (resumo; detalhes nos prompts em `PROMPTS.md`)

- Saídas estruturadas via `output_config.format` com JSON Schema derivado dos Zod schemas de `packages/shared`. Nunca parsear JSON de texto livre.
- Streaming para audiências e crônica; `finalMessage()` para o resto.
- Tratar `stop_reason === "refusal"` e `max_tokens` como falha de chamada → fallback, nunca exceção para o motor.
- Fixtures: `pnpm llm:record <nome>` grava request + resposta real em `packages/llm/fixtures/`; testes rodam só com fixtures.
