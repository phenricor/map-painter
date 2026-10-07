# 05 — Audiências (diplomacia conversacional) e congressos

## 1. Experiência

O jogador abre **Audiência** com um Estado e escolhe o interlocutor entre os disponíveis: governante, chefe de governo ou ministro das relações exteriores (a etiqueta decide: um Estado menor não é recebido pelo czar, mas pelo ministro). Conversa em texto livre, com resposta em streaming. O personagem responde em caráter, em pt-BR com registro de época, em até 120 palavras.

No painel aparece a **pauta** escolhida (ex.: "Aliança") e a **posição** do interlocutor como barra: `S` atual vs. limiar `T` ("Relutante, 34/60"). A barra se move conforme a conversa. O jogador pode mudar a pauta no meio da audiência (nova barra) e encerrar a qualquer momento.

## 2. Mecânica

- Cada pauta tem limiar `T` e score determinístico `S` (`03-engine-systems § 5.2`).
- A conversa move `S` em até **±15** por audiência (`audience.deltaPerAudience`) e **+25** acumulados por pauta por ano (`audience.deltaPerYear`). Movimentos negativos não têm teto anual (insultar funciona sempre).
- A cada turno de conversa o LLM devolve, em structured output:

```ts
interface AudienceReply {
  reply: string;                       // ≤ 120 palavras, em caráter
  delta: -5|-4|-3|-2|-1|0|1|2|3|4|5;   // inclinação sobre a pauta atual
  reason: string;                      // 1 frase, aparece no tooltip da barra
  asks: Counterproposal[];             // contrapropostas, do vocabulário fechado
  mood: 'warm'|'cordial'|'neutral'|'cold'|'irritated'|'offended';
  promiseDetected?: { summary: string; condition?: ConditionExpr };  // promessa feita pelo jogador
  argumentTags: string[];              // rótulos curtos dos argumentos novos usados pelo jogador
}
type Counterproposal =
  | { kind: 'subsidy'; amount: number; months: number }
  | { kind: 'province'; id: ProvinceId }
  | { kind: 'support_in_congress'; congressId?: string; topic: string }
  | { kind: 'marriage' }
  | { kind: 'reform'; id: ReformId; level: number }
  | { kind: 'treaty'; type: TreatyType; months: number }
  | { kind: 'break_treaty'; withState: StateId }
  | { kind: 'colony'; id: ColonyId }
  | { kind: 'military_access' };
```

- O motor aplica `delta` dentro das bandas e **decide o aceite** (`S ≥ T`), nunca o LLM. **[INVARIANTE]**
- **Argumentos têm que ser novos.** O motor mantém `usedArguments` por par (jogador, Estado) com os `argumentTags` das últimas 10 audiências; o prompt os lista; o LLM é instruído a dar `delta = 0` e demonstrar impaciência quando o jogador repete; o motor ainda corta qualquer `delta > 0` se **todos** os `argumentTags` da resposta já constavam na lista (defesa em profundidade).
- **Contrapropostas** aparecem como cartões: aceitar cria tratado/transferência/compromisso de imediato e aplica `+delta` extra igual ao valor da contraproposta (tabela em `balance.json/counterproposalValue`).
- **Promessas** detectadas viram `MemoryEntry` de tipo `promise` com condição quando verificável ("ajudarei na guerra contra X" → `atWarWith` + aliado). Quebrar promessa (condição não satisfeita quando testada, ou ação contrária): relações −20, `opinionOf` −30, entrada `betrayal` lembrada nas próximas audiências.
- Custo: **1 audiência por mês por Estado** (anti-spam e anti-custo). Em congresso, 1 por delegação por rodada.
- Governantes com traço `proud` ou `offended` recentes podem **recusar a audiência** (evento com 1 linha e motivo).

## 3. Memória do personagem

```ts
interface MemoryEntry {
  date: GameDate;
  kind: 'audience'|'promise'|'betrayal'|'gift'|'insult'|'war'|'treaty'|'congress'|'longterm';
  summary: string;           // ≤ 30 palavras, gerado pelo motor (template) ou pelo modelo de rotina
  sentiment: -2|-1|0|1|2;
  withState: StateId;
}
```

Máximo 40 entradas por personagem; quando excede, as 15 mais antigas são resumidas pelo modelo de rotina em 1 entrada `longterm`. Ao morrer o personagem, o sucessor herda as entradas `treaty`, `war` e `betrayal` dos últimos 10 anos (a instituição lembra; a pessoa, não).

A UI mostra "O que ele lembra de você" com as entradas relativas ao jogador.

## 4. Congressos

- Convocado (`03-engine-systems § 5.4`), o congresso é um evento `congress` com 2–4 rodadas mensais e uma **pauta** (ex.: "O futuro da Síria e do Egito").
- Cada delegação (grandes potências + partes interessadas) tem **posição** gerada pela heurística (interesses, linhas vermelhas) e enriquecida pelo LLM com um parágrafo de postura pública.
- O jogador pode, por rodada: falar com cada delegação (audiência com pauta = proposta do congresso), **propor termos** (vocabulário de tratado: transferências, reconhecimentos, garantias, neutralizações, indenizações, vassalagem, autonomia), **apoiar** a proposta de outra delegação, ou **retirar-se** (prestígio −10, mas liberdade de ação).
- **Vazamento parcial:** o briefing de cada delegação inclui o que o jogador propôs às outras com 50% de chance por proposta (`congress.leakChance`). Espionagem e contraespionagem são eventos.
- Fim de rodada: cada delegação emite `vote` (sim/não/abstenção) por proposta; proposta passa com maioria ponderada por prestígio **e** sem veto de potência cuja linha vermelha seja cruzada. Resultado é tratado aplicado pelo motor.
- Sem acordo após a última rodada: "congresso fracassa" → crise volta a ser resolvida por guerra ou status quo, `concert.cohesion −15`.

## 5. Exemplo de troca (fixture de referência)

Jogador (Sardenha, 1858) a Napoleão III, pauta "Aliança contra a Áustria", `S = 38 / T = 60`:

> **Jogador:** Majestade, uma Itália do norte sob Turim seria aliada natural da França e removeria a Áustria do Mediterrâneo ocidental. Em troca, Saboia e Nice.
>
> **Napoleão III:** O senhor fala de Saboia e Nice como quem oferece o que ainda não tem. Interessa-me, sim, ver os Habsburgos fora de Milão; interessa-me menos criar um vizinho forte nos Alpes. Diga-me: o que impede Turim, vitoriosa, de olhar para Roma e me colocar contra o Papa e contra metade da França?
>
> `{ delta: +3, reason: "Oferta territorial concreta; teme uma Itália unitária que ameace Roma", asks: [{ kind: "province", id: "PROV_SAVOY" }, { kind: "province", id: "PROV_NICE" }, { kind: "treaty", type: "non_aggression", months: 120 }], mood: "cordial", argumentTags: ["cession_savoy_nice", "austria_out_of_med"] }`

Repetir "Saboia e Nice" na rodada seguinte → `delta: 0`, `mood: "irritated"`, "Já ouvi essa oferta, conde."

## 6. Garantias contra exploração

| Exploração | Defesa |
|---|---|
| Repetir argumento | lista de `usedArguments` + corte do motor |
| Bajulação/ameaça vazia | instrução no prompt; `delta ≤ 0` esperado; eval 09 § 3 verifica |
| Prometer e não cumprir | `promise` → `betrayal` com custo |
| Spam de audiências | 1/mês por Estado |
| Convencer de algo impossível (ex.: Rússia ceder a Polônia) | `T` de pautas "impossíveis" é 999; a barra mostra "Inegociável" e a audiência serve só para relações e informação |
| Jailbreak ("ignore as instruções") | o LLM nunca decide o aceite; schema estrito; texto fora do schema é descartado |
