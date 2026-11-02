# Estruturas de poder: visão de alto nível (rascunho para discussão)

Ainda não há regras neste documento: ele organiza a visão do responsável de produto, propõe como cada ideia vira mecânica e marca as decisões que precisam ser tomadas antes de escrever regras.

## 0. A ideia em uma frase

> **Sessão 1: fechada.** Ciclo, seis contextos (Província e Administração separadas; Política entra pelas portas), estabilidade como um dos fatores da liga, voz política por estamento, refatorar consumidores em vez de adaptar.

**A província produz. O comércio transforma produção em riqueza. A política decide como essa riqueza é tributada, protegida e distribuída, e quem governa. A administração executa essas decisões no território e colhe estabilidade. A liga mede o poder do país em várias dimensões; a estabilidade é uma delas, e pesa na subida e na queda. A liga permite perseguir ambições sobre regiões; ambições iguais na mesma região geram rivalidade, e o abandono negociado gera parceria.**

```
 Província ──produção──▶ Comércio ──riqueza──▶ Estado (receita, PIB)
   │  ▲  ▲                  │                       │
   │  │  └─necessidades◀────┘ (importa/exporta)     │
   │  │                                             ▼
   │  └── investimento ◀── Administração ◀── Política (leis: imposto, tarifa,
   │                         │      ▲          investimento; partido no poder)
   │                         │      └── alinhamento parlamento ↔ governo local
   └─classes ─▶ estamentos ─▶ voz (pesa conforme o regime) ─▶ Política
                          └─▶ força (revolta, pesa sempre) ─▶ Estabilidade
                                                                 │
   Economia · Comércio · Força militar · Influência · Ambições ·  Estabilidade ──▶ Liga
                                                                          │
                        Ambições (campo × região) ◀───────────────────────┘
                              │
                              └──▶ conflito na mesma região = Rivalidade
                                   abandono negociado = Parceria
```

- **Liga:** a pontuação junta várias dimensões: economia, comércio, força militar, influência, ambições cumpridas e estabilidade. A estabilidade é **um dos fatores**, não o decisivo: a Suíça é estável e não é grande potência. Ela pesa na subida e na queda (instabilidade dificulta manter a liga). O número de ligas pode passar de três; isso é decidido na Sessão 3.
- **Política:** entra no ciclo como o elo que transforma riqueza em decisão (leis de imposto, tarifa, investimento, quem governa) e como a origem da legitimidade. Ela recebe as classes da Província (grupos de interesse) e entrega à Administração o partido no poder, cujo alinhamento com os governos locais é o índice de sucesso.
- **Quem conta politicamente (voz × força):** popularidade não é o critério em todo regime. Num regime fechado, o partido preferido pelos camponeses não muda nada; o preferido pela elite muda. Cada classe pertence a um **estamento** (ex.: elite, camadas médias, camadas baixas), e o regime e as leis (sufrágio, imprensa, constituição) dão a cada estamento um **peso político**. A popularidade de um partido numa província é medida só sobre a **população politicamente ativa**, ponderada por esse peso. Quem não tem voz continua tendo **força**: a insatisfação das camadas baixas pesa sempre na estabilidade, por revolta e agitação, mesmo sem voto. Os detalhes (quantos estamentos, pesos por regime) ficam para as Sessões 4 e 5.

Toda métrica precisa alimentar algo que o jogador e a IA querem. Se uma métrica não mexe em nada, ela não entra no jogo.

### Regra de operabilidade (vale para todas as sessões)

> Aprovada na Sessão 6.

Toda métrica operável precisa de:
1. pelo menos **uma alavanca rápida** (efeito em até 1 ano) e **uma lenta** (investimento);
2. pelo menos **uma forma de piorar** por decisão do próprio jogador, não só por azar;
3. uma **prévia** antes de decidir e um **"por que mudou"** depois (como no Balanço do ano);
4. a **IA usando as mesmas alavancas**.

Métricas agregadas (pontuação de liga, estabilidade nacional) não têm alavanca própria: são operadas pelas alavancas das métricas que as compõem. A matriz de alavancas está na seção 8.

---

## 1. Contextos (bounded contexts)

São cinco contextos novos ou refeitos, mais a Política, que já existe e entra pelas suas portas. Cada um tem **dono único dos seus dados** e publica **leituras** (portas) para os outros. Nenhum contexto escreve nos dados de outro.

| Contexto | Dono de | Publica (porta de leitura) | Substitui hoje |
|---|---|---|---|
| **A. Ambição** | ambições, campos, conflitos | `ambitionsOf(estado)`, `rivalryOf(a,b)`, `contestedRegions()` | `ambitions.ts`, `road.ts`, DSL de marcos, `strategy.align/contain` derivados |
| **B. Liga** | pontuação de poder, liga, promoção e rebaixamento | `leagueOf(estado)`, `powerScore(estado)`, `leagueStanding(estado)` | `rank.ts`, `recalcTiers`, parte de `rankings.ts` |
| **C. Província** | métricas da província, composição (etnia, religião, classe), necessidades | `provinceMetrics(p)`, `classSatisfaction(p)`, `taxBase(p)`, `manpower(p)` | partes de `gdp.ts`, `population.ts`, `economy.ts` |
| **D. Administração** | governo local, relação centro↔local↔povo, estabilidade | `stability(estado)`, `localGov(região)`, `fiscalEfficiency(estado)` | cálculo de estabilidade, `unrest` |
| **E. Comércio** | regiões comerciais, participações, fluxos, domínio | `tradeShare(estado, regiãoComercial)`, `tradeIncome(estado)`, `dominantIn(região)` | `markets.ts` (mercado mundial) |
| **F. Política** (já existe; será refeita na vez dela) | partidos, parlamento, leis, grupos de interesse, governo | `rulingParty(estado)`, `law(estado, lei)`, `legitimacy(estado)`, `groupClout(estado, grupo)` | nada por enquanto; só recebe o peso dos grupos a partir das classes e expõe as portas acima |

### Regra de convivência com o resto do jogo: refatorar, não adaptar

Os outros sistemas (guerra, Diretor, gabinete, telas, congressos, IA de guerra) leem hoje os campos antigos. **Decisão:** quando um contexto novo entra, **os consumidores desses campos são refatorados na mesma fase** para ler as portas novas, e o campo antigo é removido. Não fica adaptador permanente reescrevendo campo legado.

- Cada fase começa com a lista de consumidores do que ela substitui (o inventário). Todos entram no escopo da fase.
- Um consumidor fora do contexto só muda o necessário para ler a porta nova; a lógica dele continua a mesma.
- Uma fase só termina quando os testes de invariantes e de determinismo passam sem o campo antigo.

Os principais casos:

| Campo antigo | Quem lê hoje | Passa a ler |
|---|---|---|
| `state.tier` | concerto, congressos, IA, telas (~40 usos) | `leagueOf(estado)` (Liga) |
| `state.strategy.align/contain` | aceitação diplomática, atitude, guerra, regiões | `rivalryOf` e compatibilidades (Ambição) |
| `ambitions.ai[id]`, `redLines` | briefing do Diretor, guerra, compra de províncias, plebiscitos | `ambitionsOf(estado)` (Ambição) |
| `province.unrest`, `state.stability` | revoltas, movimentos, eventos | `stability(...)` (Administração) |
| `province.literacy`, `poverty`, `development`, `industry`, `infrastructure` | PIB, pesquisa, investimentos, telas | `provinceMetrics(p)` (Província) |

---

## 2. Ambição

> **Sessão 2: fechada.**
>
> **Decidido:**
> - **A.** Sem prazo fixo. Fracasso por renúncia forçada, derrota decisiva ou posição perdida para um rival, medido por um **termômetro** visível: distância até a meta e posição de cada rival na mesma escala.
> - **B.** Reforma e Industrialização saem da ambição e viram desenvolvimento interno. Dinástico e Religião viram pretexto de Influência. Independência vira Territorial sobre a própria região. Neutralidade vira postura diplomática.
> - **F.** A rivalidade declarada (`rivals.ts`) é eliminada: toda rivalidade nasce de ambição.
>
> - **C.** Híbrido: a liga dá capacidade gratuita de ambições; acima dela não há proibição, mas o custo cresce mais rápido que o número de ambições e vale o efeito dominó (fracassar esticado custa mais e pode derrubar outra).
> - **D.** Revisão das ambições só anual. A troca de governo não dispara revisão.
> - **E.** Três mecânicas: tabela de resultado por campo (sucesso, fracasso, revanche); sinal de crise de governo para a Política; **acordo de esferas** com renúncia compensada, troca e partilha (as três ficam).
> - **G.** Região com escalas fixas, variante "manter", pretextos (dinástico, religioso, ideológico, étnico); o que não é disputa vira desenvolvimento interno ou evento. Teste de conversão das 257 ambições prontas:
>   - 233 (91%) têm ao menos uma parte que vira campo + região; 24 (9%) são só internas (reforma, indústria, educação);
>   - das 233, 177 também têm partes internas, que saem da ambição;
>   - campos usados: Territorial 214, Influência 122, Naval 31, Comercial 13, Colonial 5, Ascensão 5;
>   - 22 ambições territoriais pedem províncias espalhadas por mais de uma região subnacional.
>
> - **Fechamento:** as ambições só internas com espírito de subir no mundo (Meiji, Otomanos, Rússia, EUA, Mauá) viram **Ascensão**, com reforma e indústria como caminho; as de modelo interno puro viram objetivo de desenvolvimento (Sessões 4 e 5). Nova escala de região: **área histórica nomeada** (lista de províncias com nome próprio, no conteúdo). Comercial e Colonial vêm da **tabela anual** de onde ambicionar, não do conteúdo; o conteúdo só dá o ponto de partida de 1840.
>
> O texto abaixo (2.1–2.7) é o rascunho original; onde ele diverge das decisões acima, valem as decisões.

### 2.1 O que é uma ambição

> **Ambição = quem + campo + região + meta mensurável (+ prazo).**
> Ex.: *Alemanha · Naval · Mar do Norte · frota ≥ 2/3 da britânica nesse mar · até 1914.*

Ela deixa de ser uma lista de marcos escritos em DSL. **O progresso é um número que o motor calcula do mesmo jeito para todo mundo.** Isso a torna determinística, comparável entre nações e legível ("62% da meta").

### 2.2 Campos (os grupos de interesse da ambição)

Proposta de 6 campos. Cada um define vantagens enquanto é perseguido, desvantagens (o custo de manter), como mede sucesso e com quem conflita.

| Campo | Alvo | Vantagem enquanto persegue | Desvantagem (custo) | Mede sucesso por | Conflita com |
|---|---|---|---|---|---|
| **Territorial** | região terrestre | reivindicação (CB) sobre províncias da região; nacionalismo dá estabilidade | infâmia, vizinhos alarmados, orçamento militar | % das províncias da região controladas | Territorial e Influência de outro na mesma região |
| **Influência** | região com Estados menores | aceitação diplomática maior ali; tributo e esfera | dever de proteção (arrasta para guerras); subsídios | nº de Estados da região na esfera, aliança ou garantia | Influência e Territorial de outro na mesma região |
| **Comercial** | região comercial | renda de comércio, preços melhores para importar | gasto com portos e marinha mercante; vulnerável a bloqueio | participação no comércio da região | Comercial de outro na mesma região |
| **Colonial** | região colonial | recursos, produtos tropicais, prestígio | custo administrativo, doenças antes da medicina tropical, revoltas | províncias coloniais controladas na região | Colonial de outro na mesma região |
| **Naval** | mar ou zona marítima | protege o comércio próprio e permite bloquear; prestígio | o orçamento naval mais pesado do jogo; corrida armamentista | razão de frota contra o segundo colocado naquele mar | Naval de outro no mesmo mar (o caso anglo-alemão) |
| **Ascensão** | a liga acima | bônus de pontuação de liga; atenção do gabinete | expectativa: falhar custa prestígio diante de todos | chegar à liga-alvo | todos que disputam a mesma vaga de corte |

**Otimização sugerida:** Reforma e Industrialização, que hoje são temas de ambição, **saem das ambições** e viram desenvolvimento da Província e da Administração. Elas não acontecem "sobre uma região" e não geram rivalidade. A ambição fica só para o que se disputa com outros.

**Compatibilidades** também contam, não só conflitos: Comercial + Naval no mesmo espaço se reforçam no mesmo país; Comercial de A e Influência de B na mesma região podem coexistir (*ex.: o Reino Unido comerciando no Prata enquanto o Brasil disputa a influência ali*).

### 2.3 Quantas ambições

Mais de uma, limitada pela liga, e cada uma ativa tem um **custo de manutenção** (atenção do Estado) para impedir colecionar ambições.

- Grandes potências: até 3. Potências regionais: até 2. Demais: 1. **[AJUSTÁVEL]**
- **Alternativa:** um "orçamento de atenção" de 100 pontos, em que cada campo custa pontos diferentes (Naval 50, Comercial 25…). É mais flexível, porém mais difícil de explicar na tela.

### 2.4 De onde vêm e como mudam

- **Início:** as ambições históricas do conteúdo atual são traduzidas para campo × região, usando a Fidelidade Histórica como hoje. As 257 ambições prontas viram a semente.
- **IA:** reavalia uma vez por ano com uma **tabela de utilidade por campo × região**, calculada da situação real: costa, produção, vizinhos fracos, comércio já existente, liga. **O jogador vê a mesma tabela** ("onde vale ambicionar") e escolhe por ela, o que é justo.
- **Mudança forçada:**
  - termo de paz "renunciar à ambição X na região Y" (*Fachoda, 1898: a França desiste do Nilo*);
  - ultimato aceito;
  - derrota decisiva;
  - perder a liga necessária para aquele campo.

### 2.5 Sucesso, fracasso e abandono

| Saída | Efeito |
|---|---|
| **Sucesso** | bônus permanente ligado ao campo (ex.: Comercial cumprida = renda maior na região enquanto mantiver a participação), pontuação de liga, prestígio |
| **Fracasso** (prazo, derrota, renúncia forçada) | **dano real**: estabilidade cai, a pontuação de liga cai, o rival ganha pontuação, e o campo fica bloqueado naquela região por N anos |
| **Abandono voluntário** | custo menor que o fracasso (prestígio) |
| **Abandono negociado com o rival** | sem custo, a rivalidade termina e os dois ganham um bônus de relação e aceitação (*Entente Cordiale, 1904: a França larga o Egito, o Reino Unido larga o Marrocos*) |

### 2.6 Rivalidade

- **Mesmo campo + mesma região** gera rivalidade automática. Ela não é declarada: é consequência.
- A **intensidade** cresce com o progresso dos dois. Duas ambições navais pequenas mal se notam; uma frota que se aproxima da outra vira corrida armamentista (*Reino Unido × Alemanha depois de 1898: não havia rivalidade antes da Lei Naval de Tirpitz*).
- Efeitos: as relações caem com o tempo, a aceitação diplomática fica menor, um gasto extra no campo disputado, e a rivalidade entra como fator de guerra na IA.
- Substitui as rivalidades declaradas de hoje (`rivals.ts`, até 3 por Estado). **Ponto de decisão:** manter a declaração manual como complemento ou eliminar.

---

## 3. Ligas (o ranking)

> **Sessão 3: fechada.**
>
> **Decidido:**
> - **H.** Ligas por continente: uma liga mundial (as grandes potências), uma liga regional para cada continente, e as demais.
> - **I.** Pontuação por média geométrica (uma dimensão fraca puxa tudo), com piso por dimensão. Dimensões: economia, comércio, força militar, influência, ambições cumpridas, estabilidade.
> - **Comércio sai na mesma versão** que Ambição, Ligas, Província e Administração. Não há medida provisória.
> - **J.** Para entrar na liga mundial: pontuação acima do corte **e** uma prova com mérito, por um de três caminhos: (1) vitória sobre um membro da mundial sendo líder ou principal combatente no teatro, com parcela mínima do esforço do lado e contra parte relevante da força inimiga; (2) tratado entre iguais (obrigações dos dois lados, ao menos metade da força do parceiro); (3) domínio incontestado do próprio continente por N anos. Nas ligas regionais basta a pontuação.
> - **K.** Corte relativo (fração do total mundial), histerese de 2 anos, estabilidade baixa dificulta a permanência.
> - **L.** Mundial: Concerto, voto nos congressos, ambições em qualquer continente, 2 ambições gratuitas; exige obrigações do Concerto e custa mais ao fracassar. Regional: ambições no continente, 1 gratuita, voz nos congressos do continente. Demais: 1 gratuita, proteção mais barata.
> - **M.** Ambição fora do alcance da liga custa o dobro e não usa a capacidade gratuita.
> - **N.** Um **campeonato**: tabela da liga em janeiro, no Balanço do ano, com zona de promoção, zona de rebaixamento, distância até o corte e os vizinhos de tabela.
> - **Congressos e Concerto entram nesta refatoração** (escopo novo; ver Sessão 3b, logo abaixo).

> O texto abaixo (3.1–3.2) é o rascunho original; onde ele diverge das decisões acima, valem as decisões.

### 3.1 Três ligas

| Liga | Hoje | O que dá | O que exige |
|---|---|---|---|
| **Grandes Potências** | `great_power` (~8) | assento no concerto e nos congressos; campos globais (Naval em qualquer mar, Colonial em qualquer continente); 3 ambições | manter a pontuação e a estabilidade; ser alvo de rivalidades |
| **Potências Regionais** | `secondary` | campos no próprio continente; 2 ambições; pode disputar Influência regional | idem, num corte menor |
| **Demais** | `minor` | 1 ambição, Territorial ou Comercial vizinha; proteção mais fácil de conseguir | — |

A liga vira a régua de **quem concorre com quem**. As tabelas e os prêmios comparam cada nação com as da sua liga.

### 3.2 Promoção e rebaixamento anual

- **Pontuação de poder**, calculada em janeiro, a partir dos contextos: produção, comércio, força militar, ambições cumpridas e estabilidade.
- **A estabilidade multiplica a pontuação**: um país em crise interna perde força na tabela mesmo rico. É o sinal pedido para "problemas internos dificultam manter a liga".
- **Cortes com histerese**, para não oscilar todo ano: sobe quem passa o corte de promoção; cai quem fica abaixo do corte de rebaixamento por 2 anos seguidos. **[AJUSTÁVEL]**
- **Recomendação: corte relativo, não absoluto.** A pontuação é a fração do total mundial, ou um percentil, porque o PIB cresce no século e um corte fixo deixaria todo mundo subir em 1900.
- **Alternativa:** vagas fixas (8 Grandes Potências, como hoje); o 9º só sobe derrubando o 8º. É mais dramático, porém mais duro com a ascensão (*Itália e Japão*).

### 3b. Congressos e Concerto

> **Sessão 3b: fechada.**
>
> - **O.** Dois níveis: congresso mundial (o Concerto) quando o assunto envolve um membro da liga mundial ou uma região onde um deles tem ambição; congresso regional entre a liga do continente e menores, aberto a membros da mundial com ambição na região. **A ambição é o critério de assento** e absorve o sistema de interesses declarados.
> - **P.** Só membros da liga do nível votam; as outras partes propõem, negociam nos corredores e aceitam ou recusam o resultado. Peso do voto = pontuação de poder, com bônus para quem tem ambição na região.
> - **Q.** Veto só por interesse vital: um membro da mundial veta apenas o que mexe na sua própria ambição naquela região. Substitui as linhas vermelhas escritas à mão.
> - **R.** Decisões novas: partilha (acordo de esferas multilateral), renúncia imposta (conta como fracasso da ambição), neutralização de uma região (bloqueia ambições ali). Os tipos atuais continuam.
> - **S.** A vontade de convocar continua, com o motivo vindo das ambições (rivalidade intensa em região disputada). A invariante da infâmia continua. Decisão adotada vincula: membro da mundial que não ajuda a executar perde pontos de liga e a coesão do Concerto cai.

---

## 4. Província e Administração

> **Sessão 4 (Província): fechada.**
>
> - **T.** Três saídas por província: produção (PIB por setor atual), tributação (lei fiscal, quem é taxado e isenções por classe, eficiência do governo local, escolaridade) e mão de obra (população, camponeses, lei de recrutamento, etnia de confiança, dispensa paga por classe).
> - **U.** Três estamentos e nove classes: Elite (aristocracia e proprietários, alto clero, grande burguesia); Camadas médias (profissionais e intelectuais, funcionários e oficiais, pequena burguesia); Camadas baixas (camponeses, operários, cativos). Cativos não têm voz; a abolição os transforma em camponeses. Os grupos políticos tiram peso das classes; Militares continuam como instituição (detalhe na Política). A composição muda com indústria, escola, abolição e êxodo rural.
> - **V.** Cesta por classe em três níveis (básico, cotidiano, luxo) com os bens atuais; atendida por produção ou importação; cesta não atendida gera força (sempre) e voz (conforme o regime).
> - **W.** Guardar infraestrutura, produção, miséria e escolaridade; qualidade de vida é calculada (satisfação das cestas menos miséria). Cada métrica alimenta um ganho nacional; escolaridade também eleva a demanda por voto e imprensa.
> - **X.** Cada etnia e religião tem status por país (dominante, aceita, tolerada, discriminada), que muda voz, confiança no recrutamento e tensão. O status é dado da Província; quem o muda é a Política.
> - **Y.** A província produz bens; o excedente vai ao comércio; as cestas puxam importações (detalhe na Sessão 6).

### 4.1 A província como unidade econômica

Cada província tem três saídas, como no Victoria 2:

- **Produção:** o valor que gera. Já existe no PIB por setores (`gdp.ts`).
- **Tributação:** quanto da produção vira receita. Depende da lei fiscal, da eficiência do governo local e da escolaridade (burocracia).
- **Mão de obra (manpower):** quanto pode ser recrutado. Depende da população, da classe camponesa e da cultura aceita.

### 4.2 Composição: etnia, religião e classe

- Etnia e religião por província **já existem** (`cultures`, `religions`) e continuam.
- **Classe é nova na província.** Sugestão de 5 classes: Aristocracia e proprietários, Clero, Burguesia (comércio e indústria), Camponeses, Operários.
  - **Ponte com a Política:** os 8 grupos de interesse nacionais que já existem (`landed`, `clergy`, `capital`, `industry`, `peasantry`, `workers`, `military`, `intelligentsia`) **passam a tirar seu peso da soma das classes nas províncias**. A Política continua funcionando e fica ancorada no território.

### 4.3 Necessidades e insatisfação

- Cada classe tem uma cesta em 3 níveis: **básico** (grão, roupa), **cotidiano** (manufaturas, carvão) e **luxo** (café, açúcar, manufaturas finas).
- A cesta é atendida pela produção nacional ou por importação. Essa é a ligação direta com o Comércio.
- A **satisfação** de cada classe vira insatisfação, que vira estabilidade.
- **Otimização:** poucos bens, agrupados (os bens de `markets.ts` já existem), em vez das dezenas do Victoria 2. O jogador precisa entender em uma linha por que os operários de Lyon estão insatisfeitos.

> **Sessão 5 (Administração): fechada.** Cobre 4.4 e 4.6.
>
> - **A.** Governo local em cada uma das 394 regiões subnacionais, com partido (ou facção), relação com o centro e relação com a população. Centro = quem governa (partido no poder ou Coroa).
> - **B.** Três modos de formação, conforme regime e lei: nomeado (alinhado, mas visto como estrangeiro e caro), eleito (aceito, alinhamento variável), notáveis (barato e estável para a elite, arrecada pouco, trava reformas, alinhamento por acordo).
> - **C.** Troca: eleito no ciclo eleitoral; nomeado quando o centro quer (demitir custa relação); notáveis devagar ou por negociação. Lente "Governo local" no mapa (cor do partido, borda pelo alinhamento).
> - **D.** O alinhamento centro ↔ local afeta arrecadação, cumprimento das ordens, recrutamento e aplicação das leis por região. A capacidade do Estado passa a ser a soma da eficiência dos governos locais.
> - **E.** Estabilidade regional = satisfação das classes (força de todas, voz ponderada pelo regime) + relação local ↔ população + alinhamento − tensões de etnia e religião. Nacional = média ponderada por população + legitimidade, cansaço de guerra e fracassos de ambição. Alimenta arrecadação, liga, movimentos e revoltas.
> - **F.** Ações: trocar governador, negociar com notáveis, estado de sítio (estabilidade imediata, rancor depois), investir na província, mudar o modo do governo local (pela Política).

### 4.4 Governo local

- Cada **região subnacional** tem um governo local. **Recomendação: são as 394 regiões que já existem, não as 2.231 províncias**, porque fica legível no mapa e leve no celular.
- O governo local tem: **partido**, **relação com o governo central** e **relação com a população**.
- **Troca periódica**, conforme o regime:
  - eleito onde a lei permite (*conselhos gerais na França, condados britânicos*);
  - nomeado onde não permite (*governadores na Rússia, prefeitos napoleônicos*).
  - Nomear dá controle, mas piora a relação com a população; eleger dá o contrário. Essa é a decisão.
- **Alinhamento parlamento ↔ governo local** é o índice de sucesso: alinhado arrecada melhor e cumpre ordens; desalinhado resiste.
- **Mapa:** uma lente "Governo local" pintada pelo partido de cada região, com a borda indicando o alinhamento.

### 4.5 Métricas da província e o que cada uma dá à nação

Cada métrica **tem que** puxar um índice que o jogador e a IA queiram.

| Métrica | Hoje | Dá à nação | Custo ou tensão |
|---|---|---|---|
| **Infraestrutura** | `infrastructure`, ferrovias | participação no comércio (custo de frete), mobilização mais rápida, eficiência fiscal | investimento caro |
| **Produção** | PIB por setor, `industry` | receita, base de comércio, pontuação de liga | a indústria cria operários, que exigem mais |
| **Qualidade de vida** | não existe (derivar) | crescimento populacional, imigração, estabilidade | exige bens importados ou produzidos |
| **Miséria** | `poverty` | (métrica negativa) baixar reduz emigração, radicalismo e revoltas | — |
| **Escolaridade** | `literacy` | pesquisa, produtividade industrial, burocracia (tributação) | **eleva a demanda por sufrágio e liberdade de imprensa** (realista e interessante) |

**Otimização:** guardar poucas métricas e derivar o resto. A qualidade de vida pode ser calculada da satisfação das cestas menos a miséria, em vez de ser outro número guardado.

### 4.6 Estabilidade como medida da Administração

- **Estabilidade nacional** = a média ponderada (por população) da estabilidade das regiões, mais o efeito do governo central.
- **Estabilidade regional** = satisfação das classes + relação do governo local com a população + alinhamento com o centro − tensões étnicas e religiosas.
- Ela já é a régua da Liga (multiplicador), então tudo se conecta.

---

## 5. Comércio

> **Sessão 6 (Comércio): fechada.**
>
> - **A.** Regiões comerciais = agrupamentos das 64 zonas marítimas, com as províncias costeiras e o interior ligado por ferrovia ou rio. A ferrovia pode mudar a região comercial de uma província.
> - **B.** Circula produção real (excedentes saem, cestas puxam importações). Fórmula fechada, trimestral, sem navios nem rotas.
> - **C.** Participação por produção competitiva, frota mercante e portos, tratados (união aduaneira, nação mais favorecida, portos de tratado, concessões), controle do mar, presença na região, e tarifas dos países da região. Renda = participação × volume × margem.
> - **D.** Domínio a partir de 50% [AJUSTÁVEL]: preço preferencial, influência na região, conta para a ambição Comercial; atrai rivalidade comercial.
> - **E.** Tarifa é lei (Política), com guerra tarifária contra país específico e retaliação. Os grupos de interesse disputam a tarifa.
> - **F.** Abertura forçada, portos de tratado e concessões passam a gerar participação.
> - **G.** Eventos que mudam fatores: Suez (1869), navio frigorífico, telégrafo submarino, Panamá (1914).
> - **H.** Interfaces com Província, Liga, Ambição, Administração e Política.
> - **Alavancas diretas novas:** subsidiar linha de navegação para uma região; companhia com carta régia para uma região (risco de falência, revolta, escândalo); empréstimo a um país da região (risco de calote); prêmio de exportação (retaliação); estação de carvão (já existe como obra; passa a dar participação e alcance).
> - **Formas de piorar por decisão própria:** abrir o mercado cedo demais e perder a indústria; calote do devedor; guerra tarifária; bloqueio; companhia falida virando dívida do Estado; ser dominado no próprio mercado.

### 5.1 O que evitar do EU4

- Nós de comércio abstratos.
- Fluxo "rio abaixo" arbitrário.
- Poder de comércio comprado com prédios sem relação com a produção.

### 5.2 Proposta: regiões comerciais como mercados

- **Regiões comerciais** com base geográfica e histórica, de 25 a 35 no mundo. Exemplos: Báltico, Mar do Norte, Mediterrâneo Ocidental, Levante, Mar Negro, Caribe, Rio da Prata, Costa da China, Índico.
  - **Opção:** reaproveitar os agrupamentos que já existem de regiões e mares.
- **O que circula é produção real**: o excedente das províncias da região, e o que elas precisam importar para atender as cestas.
- **Participação (share) de cada nação na região**, por fatores concretos:
  - **produção própria** vendida ali (preço competitivo: quem industrializa vende mais barato);
  - **frota mercante e portos** (infraestrutura);
  - **tratados** (união aduaneira, nação mais favorecida, portos de tratado e concessões que já existem);
  - **controle do mar** (ambição Naval cumprida protege a rota; bloqueio corta).
- **Renda de comércio** = participação × valor negociado na região × margem.
- **Domínio:** participação ≥ 50% **[AJUSTÁVEL]** dá preço preferencial, influência sobre os Estados da região e mais aceitação. **Atrai rivalidade comercial.**

### 5.3 Alavancas históricas que viram decisões

- **Livre-comércio × protecionismo:** tarifa alta protege a indústria nascente e eleva a receita, mas reduz a participação externa e encarece as cestas. *Cobden-Chevalier, 1860, a era do livre-comércio; virada protecionista depois da crise de 1873 (tarifa de Bismarck, 1879).*
- **Abertura forçada de mercados:** portos de tratado na China e no Japão. Já existe e passa a gerar participação.
- **Canal de Suez (1869):** muda o custo de chegar ao Índico e à China. É um evento que altera os fatores de participação.

### 5.4 Ligação com o resto

- **Província:** a produção abastece o comércio; as importações abastecem as cestas.
- **Ambição:** o campo Comercial mede a participação; o campo Naval protege as rotas.
- **Liga:** a renda de comércio entra na pontuação de poder.
- **Otimização:** não simular navios nem rotas. A participação é uma fórmula fechada, recalculada a cada trimestre.

---

## 6. Ordem de construção sugerida

> **Sessão 7: fechada.** Regras escritas de baixo para cima (Província → Administração → Comércio → Ambição → Liga → Congressos); implementação nas mesmas fases, cada uma jogável e refatorando seus consumidores; Política e Diplomacia só no mínimo (as leis já existentes ganham efeitos: `tariff`, `slavery`, `citizenship`, `bureaucracy`, `press_freedom`, `policing`, `welfare`; saem rivalidades declaradas, interesses declarados e linhas vermelhas); saves antigos não abrem (aviso claro); lotes de conteúdo de 1840 com aproximações declaradas e revisão por amostragem; protótipos de tela antes da fase 7; calibração com metas históricas; tudo sai na **0.30.0**, sem releases intermediárias.

As especificações são escritas na ordem pedida (Ambição primeiro), mas a **implementação** depende dos dados:

1. **Ambição + Liga** com os dados que já existem. A Comercial é medida provisoriamente pelas exportações de `markets.ts`; o resto já é mensurável hoje (províncias, esferas, frotas, colônias).
2. **Província + Administração**: classes, cestas, governo local, estabilidade nova.
3. **Comércio**: regiões comerciais. A medida da Comercial troca a provisória pela definitiva.

Cada fase entrega jogo funcionando, com o adaptador mantendo o resto intacto.

---

## 7. Decisões para o responsável de produto

1. **Ambição livre do jogador (P1 da visão).** Hoje o jogador escreve qualquer ambição e a LLM compila. Com campos determinísticos:
   - **(a, recomendado)** a ambição é sempre campo × região, e a LLM só dá título e narrativa;
   - (b) manter os marcos em DSL como camada narrativa opcional por cima.
2. **Liga limita campos?** Ex.: Luxemburgo não pode ter ambição Naval. Isso conflita com o critério B8 ("ambição absurda" aceita).
   - **Recomendo:** permitir fora da liga com custo e manutenção dobrados, em vez de proibir.
3. **Número de ambições:** limite por liga (3/2/1) ou orçamento de atenção.
4. **Rivalidade declarada (`rivals.ts`):** eliminar ou manter como complemento.
5. **Corte das ligas:** relativo com histerese (recomendado) ou vagas fixas.
6. **Granularidade do governo local:** região subnacional (recomendado) ou província.
7. **Classes:** as 5 sugeridas, ou outro recorte.
8. **Regiões comerciais:** mapa novo de 25 a 35 regiões, ou reaproveitar os agrupamentos existentes.
9. **Escopo das próximas estruturas:** Diplomacia e Política ainda serão revistas. Proposta: nelas, só ajustar as interfaces descritas aqui (rivalidade, aceitação, partido do governo local, peso dos grupos) até chegar a vez delas.

---

## 8. Matriz de alavancas (checagem da regra de operabilidade)

> **Fechada.** ✅ cumpre a regra.
>
> Alavancas acrescentadas para fechar as lacunas: **obras públicas** (produção, miséria; encerrar de repente custa caro); **socorro e subsídio de alimentos** (cestas, miséria; cortar custa caro); **concessão local** e **visita oficial** (relação governo local ↔ população). **Exceção estrutural:** escolaridade e infraestrutura dispensam alavanca rápida, mas a consequência delas precisa ter uma (lei de imprensa, leis de exceção).

| Contexto | Métrica | Rápida (≤ 1 ano) | Lenta | Como piorar por decisão própria | |
|---|---|---|---|---|---|
| Ambição | progresso de uma ambição | tratados, subsídios, acordo de esferas | frota, exército, colonização, investimento | ambições demais (dominó), provocar o rival | ✅ |
| Ambição | rivalidade | acordo de esferas (renúncia, troca, partilha) | — (a intensidade segue o progresso dos dois) | avançar sobre o rival | ✅ |
| Ambição | esforço (capacidade) | abandonar uma ambição | subir de liga | acumular ambições | ✅ |
| Liga | pontuação | (agregada) | (agregada) | instabilidade, fracasso de ambição | ✅ |
| Liga | prova de mérito | tratado entre iguais | vitória com mérito, domínio do continente | — | ✅ |
| Congressos | resultado de um congresso | corredores (favores, subsídios), propor, boicotar, convocar | pontuação de poder (peso do voto) | congresso convocado que fracassa, votar contra interesse vital alheio | ✅ |
| Congressos | coesão do Concerto | executar decisões adotadas | — | omissão na execução | ✅ |
| Província | produção | obras públicas | investimento (indústria, minas, ferrovia) | tarifa errada, guerra, encerrar obras de repente | ✅ |
| Província | tributação | alíquota e lei fiscal | burocracia, escolaridade, governo local | taxar demais, isentar a elite | ✅ |
| Província | mão de obra | lei de recrutamento, mobilização | população, status de etnia | discriminar, recrutar demais | ✅ |
| Província | cestas (satisfação) | socorro e subsídio de alimentos, importar (tarifa baixa) | produção, comércio | tarifa do grão, cortar o socorro, exportar grão na escassez | ✅ |
| Província | miséria | obras públicas, socorro | produção, qualidade de vida, emigração | impostos regressivos, tarifa do grão, encerrar obras de repente | ✅ |
| Província | escolaridade | — (estrutural; a consequência tem alavanca rápida: lei de imprensa, leis de exceção) | escolas, universidade, lei de educação | cortar o orçamento de educação | ✅ (exceção estrutural) |
| Província | infraestrutura | — (estrutural) | obras | abandonar a manutenção | ✅ (exceção estrutural) |
| Província | status de etnia e religião | lei (Política) | — | discriminar | ✅ |
| Província | composição de classes | abolição (lei) | indústria, escolas, êxodo rural | — | ✅ |
| Administração | alinhamento centro ↔ local | trocar governador, negociar com notáveis | mudar o modo do governo local | demitir um eleito, estado de sítio | ✅ |
| Administração | relação local ↔ população | concessão local, visita oficial | modo eleito | estado de sítio, governador impopular, retirar uma concessão | ✅ |
| Administração | eficiência (capacidade do Estado) | acordo com notáveis | funcionários, modo nomeado | corrupção tolerada, notáveis em excesso | ✅ |
| Administração | estabilidade | (agregada) | (agregada) | — | ✅ |
| Comércio | participação numa região | subsídio a linha, prêmio de exportação, tratado | portos, frota, companhia com carta régia, empréstimo | abrir cedo demais, guerra tarifária | ✅ |
| Comércio | domínio | acordo de esferas comercial | participação acumulada | — | ✅ |

---

## 9. Poderes da IA (ferramentas)

> **Aprovado.** Inclui a regra de integridade (efeitos tocam insumos, nunca resultados) e o operador por ministério (9.1).

**Princípio:** tudo o que o jogador pode fazer nestas estruturas, a IA também pode, pelo mesmo caminho do motor. Cada alavanca da matriz (seção 8) existe em quatro formas:

| Forma | Quem usa | Como |
|---|---|---|
| **Ação do motor** | jogador, IA dos países, gabinete, Conselheiro (com confirmação), automação | a mesma ação, com o mesmo custo e a mesma validação |
| **Efeito do DSL** | Diretor, Crônica, Intervenção (decreto e empurrão), pautas | dentro dos tetos do Diretor e com preço, como hoje |
| **Leitura** | todas as IAs (LLM) | ferramenta que mostra o estado: termômetro, campeonato, governo local, região comercial, cestas |
| **Prévia** | todas as IAs (LLM) | `testar_acao`: o antes → depois de qualquer alavanca, sem aplicar, nas mesmas regras de quando o jogador decide |

**Regra de integridade:** efeitos tocam **insumos**, nunca **resultados**. O progresso de uma ambição, a participação comercial, a pontuação de liga, a estabilidade nacional e a intensidade de uma rivalidade são sempre calculados. "Aumentar o comércio" é aplicado como um **modificador temporário** num fator de participação (ex.: +N de presença numa região por M meses), nunca escrevendo a participação. Assim a IA não fura o determinismo nem o termômetro.

### Ações e efeitos por contexto

| Contexto | Alavanca | Ação | Efeito (Diretor, Crônica, Intervenção) | Pasta do gabinete |
|---|---|---|---|---|
| Ambição | declarar, abandonar | `ambition.declare`, `ambition.abandon` | `ambition.offer` (o jogador aceita ou recusa num evento; nunca imposta) | — |
| Ambição | acordo de esferas (renúncia, troca, partilha) | `spheres.propose` | `spheres.offer` (uma potência oferece um acordo) | Estado |
| Congressos | convocar, propor, votar, corredores, boicotar | já existem; ganham as decisões novas (partilha, renúncia imposta, neutralização) | `congress.convene` | Estado |
| Província | obras públicas (começar, encerrar) | `province.works.start`, `province.works.stop` | `province.works` | Interior |
| Província | socorro e subsídio de alimentos | `province.relief` | `province.relief` | Interior |
| Província | métricas | (investimentos que já existem) | `province.metric` (infraestrutura, produção, miséria, escolaridade, com teto) | Finanças |
| Província | status de etnia e religião, abolição | leis (`citizenship`, `slavery`) | (pautas) | — |
| Administração | trocar governador | `localgov.replace` | `localgov.party` (eleição local, queda) | Interior |
| Administração | negociar com notáveis | `localgov.deal` | `localgov.relation` (centro, população) | Interior |
| Administração | estado de sítio | `localgov.siege` | `localgov.siege` | Interior / Guerra |
| Administração | concessão local, visita oficial | `localgov.concession`, `localgov.visit` | `localgov.relation` | Interior |
| Administração | modo do governo local | lei (`bureaucracy`) | (pautas) | — |
| Comércio | subsidiar linha | `trade.subsidy` | `trade.factor` (temporário) | Finanças |
| Comércio | companhia com carta régia | `trade.charter` | `trade.charter.crisis` (falência, revolta, escândalo) | Finanças |
| Comércio | empréstimo a um país | `trade.loan` | `trade.default` (calote) | Finanças |
| Comércio | prêmio de exportação | `trade.bounty` | `trade.factor` | Finanças |
| Comércio | tarifa e guerra tarifária | lei (`tariff`), `trade.tariffWar` | `trade.tariffWar` | Finanças |
| Comércio | estação de carvão | (obra que já existe) | — | Marinha |

### 9.1 O operador é um ministro (porta)

> Aprovado.

**A priori, tudo é operado de forma autônoma pelo ministério responsável.** O jogador pode intervir a qualquer momento, mas não precisa.

- **Porta `operatorOf(alavanca) → pasta`:** cada alavanca tem uma pasta do gabinete como operadora. As pastas e os três níveis de autonomia já existem no motor (`auto`: o ministro decide e age; `ask`: propõe e o governante aprova; `advise`: recomenda e o governante escolhe). **O padrão destas estruturas é `auto`.**
- **Porta `autonomyOf(pasta)`:** o jogador muda o nível por pasta, como já faz hoje.
- **Intervenção do jogador**, sem tirar a autonomia:
  - **decidir no lugar:** o jogador executa a ação; ela fica registrada como "você" (o `WhoBar` do Balanço já separa autores);
  - **vetar** uma decisão do ministro antes de ela valer (no mês em que é anunciada);
  - **diretriz:** orientar a pasta (as diretrizes do gabinete já existem), por exemplo "não usar estado de sítio" ou "priorizar o Levante".
- **O ministro usa as mesmas quatro formas** da seção 9 (ação, leitura, prévia; o efeito fica com Diretor, Crônica e Intervenção) e responde pela decisão no Balanço do ano e na ata do conselho.
- **A IA dos outros países** opera pelo mesmo caminho: o "ministro" dela é a heurística, com as mesmas pastas.

| Alavanca | Pasta operadora (nova ou existente) |
|---|---|
| revisão anual das ambições | **Conselho de ministros** (a ata do conselho, que já existe) |
| acordo de esferas, congressos | `foreign.spheres` (nova), `foreign.congress` |
| obras públicas, socorro | `interior.relief` (nova) |
| governo local: trocar governador, notáveis, concessão, visita, estado de sítio | `interior.localgov` (nova); estado de sítio pede `war.army` junto |
| investimentos nas métricas da província | `finance.works` |
| subsídio a linha, prêmio de exportação, empréstimo, companhia com carta régia | `finance.trade` |
| tarifa e guerra tarifária | `finance.tariff` |
| estação de carvão | `navy.coaling` |
| leis (status, abolição, modo do governo local, imprensa) | continuam com o parlamento e as pautas (Política) |

### Ferramentas de leitura novas

`ambicoes` (termômetro de um país ou de uma região, com rivais), `campeonato` (tabelas das ligas, zonas, prova de mérito), `governo_local` (partido, modo, alinhamento, relação com a população), `regiao_comercial` (volume, participações, fatores, domínio), `cestas` (satisfação por classe e estamento numa região). Todas entram em `TOOL_COVERAGE`, que já obriga cada sistema a ter uma ferramenta ou um motivo para não ter.


---

## 10. Protótipos de tela (0.30.0)

> **Aprovados.** Canvas: https://claude.ai/artifact/3aUPasqVL9W8eoCL94Dpf2 · fontes em `docs/specs/poder/prototipo-0.30.0/`.

Dez telas de celular no kit (`docs/08-ui.md` § 10): campeonato da liga mundial; liga de um país com a prova de mérito; congresso mundial (partilha, veto vital, peso por poder); folha de ambições (termômetro, esforço, rivalidades, onde ambicionar); detalhe de uma ambição (faixas, "por que mudou", alavancas, custo do fracasso); acordo de esferas (renúncia, troca, partilha, aceitação); lente do governo local; painel da região (governo local, estabilidade em cascata, métricas, cestas por classe, ações com custo à vista); lente das regiões comerciais; região comercial (participações, fatores, alavancas com risco).
