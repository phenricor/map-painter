# 04 — Ambições, Diretor Narrativo e eventos

Esta é a parte que diferencia o jogo. Leia duas vezes.

## 1. Visão geral

O Diretor é um componente híbrido:

- **Lado determinístico** (`engine/director`): agenda de chamadas, orçamento de efeitos, avaliação de marcos, validação de propostas, dedupe, memória, fallback sem LLM.
- **Lado LLM** (`packages/llm/director`): compila ambições, propõe oportunidades e complicações, redige texto, avalia plausibilidade, responde ao Conselheiro.

```
Jogador escreve ambição ──► LLM compila (Ambition + Milestones em DSL) ──► motor compila a DSL ──► jogador confirma/edita
                                                                                                │
   a cada trimestre / gatilho ◄──────────────────────────────────────────────────────────────────┘
        │
        ▼
 motor monta o BRIEFING (resumo do mundo + progresso + propostas recentes + orçamento + resistência)
        │
        ▼
 LLM devolve DirectorProposal { opportunities[], complications[], twists[], characters[], aiNudges[], notes }
        │
        ▼
 motor valida (schema, DSL, alvos, caps, orçamento, âncoras, dedupe, anacronismo) ──► eventos pendentes / ajustes
        │
        ▼
 Crônica registra o que foi oferecido e o que o jogador escolheu
```

**[INVARIANTE]** O LLM só produz propostas; o motor aplica. Nenhum caminho de código permite que texto do LLM altere estado sem passar pelo validador (§ 8).

## 2. Compilação de ambição

**Entrada:** texto livre do jogador, Estado (ou movimento), data, resumo do mundo.

**Saída** (structured output, schema `packages/shared/schemas/ambition.ts`): `title`, `plausibility` (0–100), `themes`, `antagonists` (com `why`), `deadline` (se o jogador deu uma), `milestones[3..7]` com `condition` em DSL (§ 7), `hint` e `requires`.

Regras:

- O motor **compila a DSL**; erro → devolve a mensagem ao LLM com 1 retry; novo erro → a UI mostra os marcos sugeridos como texto editável e pede reformulação.
- O jogador vê os marcos e pode: editar texto, remover, pedir "mais ambicioso" / "mais modesto" (nova chamada com a instrução), ou aceitar.
- **O Diretor nunca recusa uma ambição.** Plausibilidade baixa só significa mais complicações e mais marcos intermediários.
- Máximo de 2 ambições ativas. Trocar marca a anterior como `abandoned` e a Crônica comenta.
- O último marco deve ser a condição "final" da ambição; os anteriores devem ser **caminho**, não lista de compras: cada um deve ser plausível como etapa histórica.

### 2.1 Exemplo compilado

Entrada: Império Otomano, 1840, "Quero um Império Otomano constitucional e industrializado, a primeira potência do Mediterrâneo oriental, até 1880."

```json
{
  "title": "O Tanzimat triunfante",
  "plausibility": 35,
  "themes": ["reform", "industrialization", "hegemony"],
  "deadline": { "year": 1880, "month": 12 },
  "antagonists": [
    { "state": "RUS", "why": "Um Império Otomano forte fecha os Estreitos e bloqueia a ambição russa nos Bálcãs." },
    { "state": "EGY", "why": "Muhammad Ali disputa a primazia no mundo árabe e no Levante." },
    { "movement": "OTT.reactionary_ulema", "why": "Os ulemás e os janízaros remanescentes veem a constituição como heresia e perda de poder." },
    { "state": "GBR", "why": "Londres apoia a integridade otomana, mas não uma potência industrial que concorra no Levante." }
  ],
  "milestones": [
    { "id": "oriental_crisis", "title": "Sobreviver à Crise Oriental", "condition": ["and", ["atPeace", "OTT"], ["not", ["controls", "EGY", "PROV_DAMASCUS"]]], "requires": [], "hint": "Um congresso com apoio britânico e austríaco pode forçar o recuo egípcio sem guerra prolongada." },
    { "id": "tanzimat_edicts", "title": "Consolidar o Tanzimat", "condition": ["and", ["reform", "OTT", "religious_tolerance", 2], ["reform", "OTT", "public_education", 1]], "requires": ["oriental_crisis"], "hint": "Reşid Paxá tem apoio de Londres; os ulemás resistirão." },
    { "id": "railways", "title": "A ferrovia chega a Edirne e a Esmirna", "condition": ["and", ["gte", ["get", "province.PROV_EDIRNE.infrastructure"], 3], ["gte", ["get", "province.PROV_SMYRNA.infrastructure"], 3]], "requires": ["tanzimat_edicts"], "hint": "Capital estrangeiro exigirá concessões; o Diretor pode trazer banqueiros." },
    { "id": "constitution", "title": "Promulgar a Constituição", "condition": ["government", "OTT", "constitutional_monarchy"], "requires": ["tanzimat_edicts"], "hint": "Precisa de um sultão disposto ou de uma crise que force a mão." },
    { "id": "industrial_base", "title": "Base industrial", "condition": ["industryTotal", "OTT", 18], "requires": ["railways"], "hint": "Esmirna, Salônica, Bursa e Constantinopla são os polos naturais." },
    { "id": "eastern_med_primacy", "title": "Primazia no Mediterrâneo oriental", "condition": ["and", ["prestigeRank", "OTT", 5], ["gte", ["get", "state.OTT.navy.ships"], 40], ["or", ["vassalOf", "EGY", "OTT"], ["not", ["exists", "EGY"]]]], "requires": ["constitution", "industrial_base"], "hint": "Egito submetido ou absorvido, marinha a vapor, e reconhecimento das potências." }
  ]
}
```

## 3. Ambições das IAs e dinamismo

Cada Estado-IA tem uma ambição (`07-content-1840 § 4`) com marcos em DSL e **estratégia** de pesos usada pela IA heurística (`03-engine-systems § 10`).

O slider **Fidelidade Histórica** (0–100) decide, no início da partida, para cada IA: com probabilidade = fidelidade/100 recebe a ambição histórica; senão, uma alternativa plausível sorteada. Isso é a principal fonte de dinamismo: o jogador nunca sabe ao certo o que cada potência quer, mas pode descobrir por diplomacia, audiências, espionagem (evento) e observação.

O LLM **não** controla as IAs turno a turno. Pode, via `aiNudges`, (a) propor troca de ambição de uma IA quando o mundo mudou muito (ex.: Prússia perdeu a Renânia → "Recuperação"); (b) adicionar um antagonista à ambição do jogador. O motor aceita no máximo 1 nudge por trimestre, exige `reason`, e registra na Crônica.

## 4. Agenda e gatilhos

O Diretor é chamado:

- **Agenda**: a cada 3 meses (padrão; `settings.directorPace`: mensal / trimestral / anual).
- **Gatilhos** (chamada extra no mesmo turno): marco atingido; ambição criada/trocada; guerra declarada envolvendo o jogador; revolução no Estado do jogador; morte do governante do jogador; congresso convocado; uso do Editor; antagonista perde ou ganha guerra; pedido explícito do jogador ao Conselheiro.
- Máximo de **1 chamada extra por turno**. Gatilhos excedentes enfileiram para o turno seguinte.
- O Conselheiro (modo explicação, sem efeitos) usa o mesmo briefing com instrução diferente e não consome orçamento.

## 5. Briefing (o que o LLM recebe)

Montado deterministicamente, partes estáveis primeiro (cache de prompt):

1. **System prompt** (estável; `PROMPTS.md § 1`): papel, regras, vocabulário de efeitos, gramática de condições, limites, estilo, exemplos bons e maus.
2. **Resumo do mundo** (estável por ano, gerado pelo motor em janeiro em texto template + lista de fatos): 1 parágrafo por grande potência, guerras, congressos, crises, tendências de movimentos. ≤ 2.500 tokens.
3. **Ambição do jogador**: marcos com status, progresso, antagonistas, e as propostas dos últimos 24 meses com a escolha do jogador.
4. **Delta recente** (desde a última chamada): eventos, ações do jogador, mudanças de relações, estado dos antagonistas, personagens relevantes (com persona), lista de ids disponíveis para âncoras (províncias do jogador e vizinhas, personagens em cena, tratados).
5. **Orçamento** (§ 6) e **resistência**.
6. **Instrução do turno**: "Proponha até N oportunidades e M complicações; opcionalmente 1 twist, até 2 personagens, até 1 nudge."

Tamanho alvo por chamada: ≤ 9k tokens de entrada (≥ 6k cacheados), ≤ 2.5k de saída.

## 6. Orçamento e resistência

- Cada efeito da DSL tem **peso** (`balance.json/effectWeights`; ex.: `state.relations ±5` = 1; `province.addCore` = 8; `province.convert 0.1` = 6; `character.spawn` = 3; `diplo.grantCb` = 5; `state.stability +10` = 4).
- Por chamada, orçamento de oportunidades `B = base × (1 + déficit de progresso)`, com `base = 12/trimestre` (`director.budgetBase`) e `déficit = max(0, progressoEsperado − progressoReal)` em que o esperado é linear no prazo (ou em 40 anos se sem prazo). O Diretor deve gastar `R = B × resistência/50` em complicações.
- O motor **rejeita** propostas que estouram o orçamento (a proposta inteira, com motivo); o LLM vê o orçamento no briefing.
- **[INVARIANTE]** Toda oportunidade tem ≥ 2 escolhas, uma delas "recusar/ignorar" sem penalidade além de perder a chance; toda escolha que avança a ambição tem custo ou risco explícito.
- **[INVARIANTE]** Toda complicação tem ≥ 1 escolha que mitiga, mesmo que cara.
- **[INVARIANTE]** Toda proposta tem `anchors` com ≥ 1 id válido do estado do jogo.

## 7. DSL

### 7.1 Condições (`ConditionExpr`)

S-expressions em JSON, avaliadas pelo motor:

```
Cond := ["and", Cond...] | ["or", Cond...] | ["not", Cond]
      | ["eq"|"gt"|"gte"|"lt"|"lte", Value, Value]
      | ["owns", State, Province] | ["ownsAll", State, [Province...]]
      | ["ownsShare", State, NationId, number]        // fração das cores da nação
      | ["controls", State, Province]
      | ["religionShare", State, Religion, number]     // fração da população do Estado
      | ["provinceReligion", Province, Religion] | ["provinceCulture", Province, Culture]
      | ["stateReligion", State, Religion]
      | ["government", State, GovType] | ["rulingIdeology", State, Ideology]
      | ["reform", State, ReformId, number]            // >=
      | ["flag", State, key] | ["flagEq", State, key, value]
      | ["atWar", State] | ["atWarWith", State, State] | ["atPeace", State]
      | ["treaty", State, State, TreatyType]
      | ["relations", State, State, number]            // >=
      | ["tier", State, Tier] | ["prestigeRank", State, number]  // <= (0.10.0: o ranking de Poder)
      | ["rankPower", State, number] | ["rankCategory", State, RankCategory, number]  // <=, posições de janeiro (rnk-4)
      | ["gdpGrowth", State, number] | ["wageIndex", State, number]                  // >=, crescimento em % e renda contra o mundo (pib-15)
      | ["exists", State] | ["independent", State] | ["vassalOf", State, State]
      | ["formed", NationId, State]
      | ["industryTotal", State, number] | ["avgLiteracy", State, number]
      | ["movementStrength", State, kind, number] | ["movementGoal", MovementId, goal]
      | ["characterAlive", Char] | ["characterRole", Char, role] | ["rulerHasTrait", State, Trait]
      | ["dateAfter", "YYYY-MM"] | ["dateBefore", "YYYY-MM"]
      | ["colonyCount", State, number] | ["era", EraId]
      | ["random", number]                             // só em eventos roteirizados (MTTH); proibido em marcos
Value := number | string | ["get", path]
path  := "state.<id>.<campo numérico>" | "province.<id>.<campo numérico>" | "diplomacy.relations.<a>:<b>" | "world.year"
```

Campos numéricos permitidos em `get`: lista fechada em `rules/paths.ts`. O compilador rejeita ids inexistentes e caminhos fora da lista, com mensagem legível (`"Province PROV_LEMBURG not found; did you mean PROV_LEMBERG?"`).

### 7.2 Efeitos (`EffectExpr`)

Lista fechada. Qualquer outro → rejeição. Peso de cada um em `balance.json`.

```
state.stability(+/-n)        state.legitimacy(+/-n)       state.prestige(+/-n)
state.treasury(+/-n)         state.infamy(+/-n)           state.warExhaustion(+/-n)
state.relations(target, +/-n)  state.setFlag(key, value)  state.clearFlag(key)
state.reform(id, +/-1)       state.government(type)       state.religion(id)        [peso alto]
state.rulingIdeology(id)     state.tech(area, +/-n)       state.armyQuality(+/-n)
state.armySize(+/-n)         state.navy(+/-n)             state.tolerance(+/-n)
province.unrest(id, +/-n)    province.convert(id, religion, share)   province.culture(id, culture, share)
province.development(id, +/-n)  province.industry(id, +/-n)  province.infrastructure(id, +/-n)  province.literacy(id, +/-x)
province.addCore(id, state)  province.removeCore(id, state)
province.transfer(id, toState)        [só em eventos de congresso/paz/scripted; proibido para o Diretor]
movement.strength(id, +/-n)  movement.radicalism(id, +/-n)  movement.spawn(state, kind, culture?, goal, strength)
character.spawn(spec)        character.trait(id, add|remove, trait)  character.role(id, role)
character.kill(id)           [só se health < 30 ou scripted]
character.opinion(id, state, +/-n)
diplo.grantCb(from, to, type, months)   diplo.treaty(a, b, type, months)   diplo.breakTreaty(id)
diplo.convokeCongress(topic, members, {war?, subject?})   [só com substância: guerra viva ou tratado em revisão — spec 0.5.0 usr-1]
diplo.mediate(a, b)                   [só entre Estados em disputa: guerra, exigência ou tratado em revisão — spec 0.5.0 evt-1]
diplo.declareWar(from, to, goal)   [só IA→IA, ou com escolha explícita do jogador]
colony.release(province)              [devolve aos nativos da região uma província de ultramar do próprio Estado]
exterior.colonyValue(id, +/-n)   exterior.power(id, attitude, +/-n)
ambition.addMilestone(spec)      ambition.addAntagonist(spec)
event.schedule(eventId, inMonths)   chronicle.note(text)
```

**Caps por efeito [INVARIANTE]:** `stability`/`legitimacy`/`relations` ≤ ±20; `treasury` ≤ 1 ano de receita; `convert`/`culture` share ≤ 0.15; `movement.strength` ≤ ±25; `transfer` proibido ao Diretor; `declareWar` proibido ao Diretor contra o jogador (só IA→IA ou como escolha do jogador).

## 8. Validação de propostas (ordem)

1. Schema Zod (estrutura, enums, tamanhos de texto: título ≤ 80 chars, texto ≤ 180 palavras, rótulo ≤ 60 chars).
2. Compilação de todas as `ConditionExpr` e `EffectExpr`.
3. Existência de alvos (ids de província, Estado, personagem, movimento, tratado).
4. Caps por efeito; orçamento total; proporção oportunidade/complicação.
5. Invariantes de escolha (§ 6).
6. Âncoras válidas; dedupe por assinatura `tipo + âncoras + tema` nos últimos 36 meses.
7. Anacronismo: lista por data em `balance.json/anachronisms` ("tanque" < 1916, "telefone" < 1876, "aeroplano" < 1903…). Falha → mantém efeitos, pede reescrita do texto ao modelo de rotina.
8. Rejeição → `director.rejections` com motivo; 1 retry com o motivo anexado; depois descarta e usa fallback (§ 10) se nenhuma proposta sobreviveu.

### 8.1 Exemplo de proposta válida (trecho)

```json
{
  "opportunities": [{
    "kind": "opportunity",
    "title": "O banqueiro de Esmirna",
    "text": "Um consórcio anglo-levantino liderado por David Baltazzi oferece financiar a linha Esmirna–Aydın em troca de uma concessão de 99 anos e isenção de tarifas sobre o material. Reşid Paxá apoia; os guildas de carroceiros e os ulemás de Esmirna protestam contra 'a serpente de ferro dos infiéis'.",
    "anchors": ["PROV_SMYRNA", "CHAR_RESID_PASHA", "OTT.reactionary_ulema"],
    "choices": [
      { "id": "accept", "label": "Aceitar a concessão", "effects": [["province.infrastructure", "PROV_SMYRNA", 1], ["state.treasury", -200], ["movement.strength", "OTT.reactionary_ulema", 8], ["state.relations", "GBR", 5]] },
      { "id": "renegotiate", "label": "Exigir participação do Estado", "requires": ["gte", ["get", "state.OTT.prestige"], 30], "effects": [["event.schedule", "director.smyrna_counteroffer", 3], ["state.relations", "GBR", -3]] },
      { "id": "refuse", "label": "Recusar", "effects": [] }
    ],
    "expiresInTurns": 4
  }]
}
```

### 8.2 Exemplos de rejeição (fixtures obrigatórias)

| Proposta | Motivo |
|---|---|
| `["state.stability", 40]` | cap ±20 |
| `["province.transfer", "PROV_CRETE", "OTT"]` | efeito proibido ao Diretor |
| âncora `CHAR_NAPOLEON_IV` | personagem inexistente |
| oportunidade com 1 escolha | invariante de escolha |
| texto com "telefone" em 1848 | anacronismo |
| mesma assinatura de proposta de 1847 | dedupe |
| soma de pesos 19 com orçamento 12 | orçamento |

## 9. Eventos

### 9.1 Schema

```ts
interface GameEvent {
  id: string;                       // 'scripted.oriental_crisis_1840' | 'director.<uuid>'
  source: 'scripted'|'director'|'system';
  kind: 'opportunity'|'complication'|'twist'|'character'|'news'|'crisis'|'congress'|'milestone';
  target: StateId | MovementId;
  title: string; text: string;
  image?: ImageKey;                 // 'court'|'battle'|'port'|'parliament'|'church'|'factory'|'street'|'palace'|'ship'|'countryside'
  anchors: string[];
  choices: Choice[];                // 1..4; news/twist/milestone têm exatamente 1
  expiresInTurns: number;           // ≥ 3 se houver escolha real
  weight?: number; trigger?: ConditionExpr; meanTimeToHappenMonths?: number; once?: boolean;   // scripted
}
interface Choice {
  id: string; label: string;
  tooltipEffects: string;           // gerado pelo motor a partir de effects; nunca pelo LLM
  effects: EffectExpr[];
  aiWeight?: number;                // quando uma IA recebe o evento
  requires?: ConditionExpr;         // desabilitada (visível, com motivo) se falso
  default?: boolean;                // aplicada ao expirar
}
```

### 9.2 Eventos roteirizados (conteúdo mínimo, ≥ 60)

Condições, não datas fixas (datas são `dateAfter` + MTTH). Cada evento histórico tem variante "com outros atores" quando o Estado histórico não existe mais ou mudou de regime.

Crise Oriental 1840 · expansão do Zollverein · Fome na Irlanda · fim da Guerra Carlista · revoltas de 1846 (Galícia, Cracóvia) · Sonderbund · ciclo revolucionário (por contágio) · Parlamento de Frankfurt (se Alemanha não unida e liberais fortes) · golpe bonapartista (se França república e legitimidade baixa) · Lugares Santos → Crimeia · Guerra de Schleswig (1848 e 1864) · Expedição dos Mil · Guerra austro-prussiana · Ems → Guerra franco-prussiana · Comuna · Ausgleich · Berlim 1878 · Conferência de Berlim · Fashoda · crises marroquinas · Guerra russo-japonesa (Exterior) · Guerras balcânicas · Sarajevo (se os blocos existirem) · epidemias de cólera (1848, 1854, 1866, 1892) · atentados anarquistas (1890s) · emancipação judaica · Kulturkampf (se Alemanha protestante com minoria católica grande) · abolição da servidão russa · Risorgimento tardio (Roma, se Estados Pontifícios existirem após 1870).

### 9.3 Marcos e comentários

Ao atingir um marco, o motor gera evento `milestone` com texto curto do modelo de rotina (ou template) e dispara gatilho do Diretor para `milestone_commentary` (reflexão de 1 parágrafo, sem efeitos) e, se for o último marco, um capítulo especial da Crônica.

## 10. Fallback sem LLM

Se o LLM falha, expira (60 s) ou está desligado: o Diretor determinístico usa eventos roteirizados elegíveis + **geradores paramétricos** (`engine/director/generators/`): 12 templates de oportunidade e 12 de complicação por tema (`religion`, `unification`, `industrialization`, `reform`, `expansion`, `independence`, `colonial`, `dynastic`, `naval`, `hegemony`, `neutrality`), com texto em pt-BR por template e slots preenchidos por âncoras reais (província mais relevante, antagonista mais forte, personagem com traço compatível). Qualidade menor; o jogo nunca para. A Crônica marca entradas de fallback para que o jogador saiba.

## 11. Memória do Diretor

`DirectorState` guarda propostas (id, tipo, resumo, âncoras, tema, escolha do jogador), personagens introduzidos, contagem de temas, rejeições. O briefing inclui os últimos 24 meses completos + contagem agregada de temas desde o início. Regra de dedupe em § 8.
