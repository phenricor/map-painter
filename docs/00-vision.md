# 00 — Visão, critérios de sucesso e escopo

## 1. Visão

### 1.1 Em uma frase

Um *grand strategy* de mapa, estilo Victoria 2 / EU4, começando na Europa de 1840, em que um **Diretor Narrativo** (LLM) transforma a ambição contrafactual do jogador em uma história plausível, com oportunidades e complicações, em vez de puni-lo por se desviar da história real.

### 1.2 O problema que resolvemos

Nos grand strategy tradicionais a dificuldade vem de sistemas que **penalizam o desvio da história**: *overextension*, coalizões, desastres, IA que "sabe" que o jogador está fora dos trilhos. A consequência é que histórias interessantes ("uma China católica", "um Império Otomano constitucional e industrial", "uma Polônia restaurada em 1850") só acontecem com *cheats*, e o cheat mata a tensão.

O jogador deste projeto quer:

- **Dinamismo**: o mundo muda, as potências se movem, acontecem coisas, mesmo quando ele não faz nada.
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

Em conflito entre pilares, o de número menor vence.

### 1.4 O que o jogo NÃO é

- Não é um simulador econômico de pops (Victoria 3). Economia existe para financiar decisões e gerar tensões políticas.
- Não é um wargame. Guerra é resolvida por frentes, não por unidades individuais.
- Não é multiplayer. Nunca. Isso libera o design para confiar no LLM e no jogador.
- Não é um gerador de texto aleatório. Toda saída da IA é ancorada no estado do mundo e validada.

### 1.5 Referências de sensação (para calibrar o tom)

- **RimWorld**: o *storyteller* que dosa drama. Nosso Diretor faz isso com geopolítica.
- **Crusader Kings**: personagens com memória e rancor, o jogador conta a história depois.
- **Victoria 2**: a sensação de mundo em movimento (1848, unificações) e os mapas de cultura/religião.
- **EU4**: o prazer de pintar o mapa e de formar nações. Sem o *badboy* opressivo.

---

## 2. Critérios de sucesso (aceitação)

O jogo está "certo" quando TODOS os critérios abaixo são verdadeiros. Os critérios A são verificáveis por testes automáticos (`09-testing.md`); os critérios B são verificados em sessões de *playtest* com roteiro (`09-testing § 7`).

### 2.1 Critérios A — automáticos

| ID | Critério | Como medir |
|---|---|---|
| A1 | **Determinismo.** Mesma seed + mesmas ações + mesmas respostas gravadas do LLM ⇒ mesmo estado final, byte a byte. | Teste de replay. |
| A2 | **Dinamismo basal.** Em 20 simulações automáticas 1840→1914 sem jogador, cada uma produz: ≥ 6 guerras entre Estados, ≥ 3 ondas revolucionárias afetando ≥ 3 Estados, ≥ 1 unificação ou dissolução de Estado, ≥ 2 mudanças de regime. | Autorun. |
| A3 | **Sem bola de neve.** Em nenhuma das 20 simulações um Estado controla > 45% das províncias do mapa em 1914. | Autorun. |
| A4 | **Sem estagnação.** Em nenhuma simulação o mapa político de 1914 é idêntico ao de 1840. Em ≥ 80% delas, ≥ 25% das províncias trocaram de dono ao menos uma vez. | Autorun. |
| A5 | **Sem espiral da morte.** Um Estado em falência ou com estabilidade mínima recupera ao menos metade da estabilidade em ≤ 10 anos em ≥ 90% dos casos simulados. | Teste de cenário. |
| A6 | **Contrato do LLM.** 100% das saídas do LLM que chegam ao motor passam pelo validador; saídas inválidas são rejeitadas sem corromper o estado e sem travar o turno. | Testes de contrato. |
| A7 | **Ambição verificável.** Toda ambição aceita pelo Diretor compila para marcos avaliáveis pelo motor (DSL de `04-director § 7`) sem intervenção humana. | Fixtures de ambição. |
| A8 | **Plausibilidade com resistência.** Com Resistência do Mundo = 50, o jogador-heurístico jogando Sardenha com ambição "Reino da Itália até 1870" atinge o marco final em 40–70% das execuções. Com Resistência = 10, ≥ 85%. Com Resistência = 90, ≤ 25%. | Autorun com jogador-heurístico. |
| A9 | **Performance.** Um turno (1 mês) sem chamadas ao LLM resolve em < 150 ms no motor. Um ano completo em modo "avançar" < 3 s. Carregar o mapa < 2 s. | Benchmark. |
| A10 | **Custo.** Uma partida completa (1840–1914) com configuração padrão de IA custa ≤ US$ 15 em API. | Contador de tokens + autorun com LLM gravado. |

### 2.2 Critérios B — playtest com roteiro

| ID | Roteiro | Critério de aceitação |
|---|---|---|
| B1 | **"Otomanos constitucionais e industriais."** Jogar como Império Otomano, ambição: "Monarquia constitucional industrializada, primeira potência do Mediterrâneo oriental, até 1880." | Em 30 anos de jogo o Diretor ofereceu ≥ 8 oportunidades claramente ligadas à ambição, ≥ 4 complicações com antagonistas nomeados (Rússia, facções conservadoras, Egito…), e o jogador sentiu que "estava contando uma história" e não "lutando contra o jogo". |
| B2 | **"Polônia restaurada."** Jogar como Prússia OU Áustria OU como movimento polonês (modo Nação sem Estado), ambição: "Polônia independente até 1860." | A ambição é aceita, compila para marcos, e existe caminho claro, com oportunidades geradas (revolta de 1846/1848, Guerra da Crimeia, etc.). |
| B3 | **"O mundo sem mim."** Jogar como Luxemburgo, nunca agir, avançar 74 anos. | Jogador consegue descrever, lendo a Crônica, uma história alternativa coerente e interessante do que aconteceu na Europa. |
| B4 | **"Conversa de verdade."** Como Sardenha, tentar convencer Napoleão III a apoiar guerra contra a Áustria. | O personagem argumenta, pede contrapartidas, lembra de favores/ofensas anteriores, e a resposta estrutural (acordo ou recusa) é coerente com o que foi dito. Repetir o mesmo argumento não funciona. |
| B5 | **"Intervenção divina."** Usar o Editor para converter a Prússia ao catolicismo em 1845. | O jogo não quebra, a Crônica narra uma explicação plausível (ex.: conversão do rei, crise com a Igreja Evangélica), e o mundo *reage* (movimentos protestantes, Áustria se aproxima). |
| B6 | **"Perder é interessante."** Como Dinamarca, perder a guerra de 1864 de propósito. | Após a derrota surgem eventos novos (reforma política, revanche, neutralidade armada) e o jogador tem motivos para continuar jogando. |
| B7 | **"Nenhuma planilha."** Jogador consegue jogar 10 anos sem abrir nenhuma tela de números além do painel principal. | Observação direta. |
| B8 | **"Ambição absurda."** Ambição: "Luxemburgo, potência colonial e naval até 1900." | O Diretor aceita, cria marcos intermediários plausíveis (porto em união aduaneira, capital financeiro, aliança naval…), a plausibilidade exibida é baixa e o jogador entende *por que* é difícil sem se sentir bloqueado. |

---

## 3. Escopo

### 3.1 Cenário inicial

- **Data de início:** 1º de janeiro de 1840.
- **Data de fim padrão:** 31 de dezembro de 1914 (opção "continuar" sem fim definido; sem novo conteúdo garantido após 1914).
- **Região no mapa:** Europa inteira (Islândia e Portugal até os Urais e o Cáucaso), Anatólia, Levante, Mesopotâmia, Egito, Magreb (Marrocos, Argélia, Tunísia, Trípoli), Pérsia ocidental. Detalhe em `02-map.md`.
- **Resto do mundo:** abstraído como **Exterior** (`03-engine-systems § 9`): colônias são ativos, não províncias; eventos externos entram como notícias e modificadores.

### 3.2 Estados jogáveis

Todos os Estados do mapa são jogáveis (`07-content-1840 § 1`), inclusive os menores. O modo **Nação sem Estado** (`03-engine-systems § 8`) permite jogar como movimento nacional.

### 3.3 Fora de escopo (v1)

- Multiplayer, mods de terceiros, localização além de pt-BR, mobile.
- Mapa fora da região descrita (sem Índia, China, Américas como províncias).
- Economia de mercadorias (bens, preços, fábricas individuais).
- Unidades militares individuais, movimento tático, batalhas navais detalhadas.
- Conteúdo garantido após 1914.
