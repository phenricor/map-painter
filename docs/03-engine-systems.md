# 03 — Motor e sistemas

Valores numéricos neste documento são **[AJUSTÁVEL]** salvo quando marcados **[INVARIANTE]**. Os valores finais ficam em `packages/content/balance.json`, com o nome da chave indicado entre parênteses onde relevante.

## 1. Tempo e loop de jogo

### 1.1 Turno

- **1 turno = 1 mês.** 12 turnos/ano, 900 turnos na campanha padrão.
- O jogador pode: (a) terminar o turno; (b) **avançar até acontecer algo** — o motor roda turnos até surgir um evento com escolha, uma mensagem diplomática, uma declaração de guerra envolvendo o jogador ou seus aliados, um marco de ambição, uma morte na família real do jogador ou o fim do ano; (c) avançar N meses com as mesmas interrupções.
- Durante o avanço, a UI mostra um ticker de uma linha por acontecimento relevante.

### 1.2 Ordem de resolução (`tick.ts`)

1. **Entrada**: ações do jogador na fila (ordens diplomáticas, orçamento, decisões, escolhas de eventos pendentes, respostas do LLM).
2. **IA dos Estados** (§ 10): cada Estado decide ações do mês.
3. **Diplomacia** (§ 5): propostas, respostas, tratados, declarações de guerra, expiração de tréguas, congressos em andamento.
4. **Guerra** (§ 6): resolução de frentes, ocupação, war score, propostas de paz da IA.
5. **Economia** (§ 2): receita, despesa, dívida, investimentos concluídos.
6. **Política** (§ 3): movimentos, agitação, revoltas, mudanças de regime, reformas em votação.
7. **Personagens** (§ 4): envelhecimento, mortalidade, sucessão, eventos de corte.
8. **Tecnologia** (§ 7) — só em janeiro.
9. **Exterior** (§ 9) — só em janeiro + eventos agendados.
10. **Eventos roteirizados** com condições satisfeitas (`04-director § 9`).
11. **Diretor Narrativo**: avalia marcos; se turno de agenda ou gatilho, emite `llmRequest`; propostas validadas viram eventos pendentes.
12. **Crônica**: registra o log estruturado do mês; em dezembro, emite pedido do capítulo anual.
13. **Recálculo** de tiers, prestígio relativo, esferas — só em janeiro.

Cada subsistema recebe um `rng` derivado (`rng.fork('economy')`) para que mudar um sistema não altere os sorteios de outro.

### 1.3 Eventos pendentes

Todo evento com escolha fica em `pendingEvents` e **não expira em menos de 3 turnos** **[INVARIANTE]**. Eventos sem escolha são apenas notícias. Ao expirar, aplica-se a escolha marcada `default: true` (sempre a mais neutra).

---

## 2. Economia

Objetivo: produzir decisões ("invisto em ferrovia ou em exército?"), tensão política (industrialização → movimentos) e restrição suave (dívida), **sem** gestão de mercadorias.

### 2.1 Produção e receita

- Produção da província: `P = population × (development/10) × (1 + 0.25·industry) × (1 + 0.1·infrastructure)` (`economy.production`).
- Receita = Σ P × taxa (`low` 8% / `medium` 12% / `high` 16%) × eficiência administrativa (0.5–1.0 por `tech.admin` e reformas) + tarifas (Σ P das províncias portuárias × 2/4/6%) + renda colonial + tributos de vassalos (10% da receita deles).
- Taxa `high` por > 24 meses: +agitação em províncias pobres; taxa `low`: +crescimento de produção.

### 2.2 Despesas

Manutenção do exército (por mil soldados, crescente com qualidade) + marinha + administração (função do nº de províncias e de culturas não aceitas: cada cultura não aceita custa +8%) + juros + reformas com custo recorrente (educação pública, assistência) + garantias e remessas dos contratos de investimento (§ 2.6).

Prioridades de orçamento (`budgetPriorities`, 0/1/2 em 5 áreas) distribuem o excedente automaticamente quando `settings.economyDetail = 'simple'`; no modo completo o jogador escolhe investimentos individuais.

### 2.3 Dívida

- Limite: 5 anos de receita. Juros 4–12% conforme prestígio, estabilidade e histórico de calote.
- Acima do limite → **reestruturação** (evento com escolhas: aceitar comissão de credores com perda de prestígio e tarifas controladas por 10 anos; repudiar com infâmia + relações −30 com credores; vender colônia). **Nunca é game over.**

### 2.4 Investimentos (12–36 meses)

| Investimento | Efeito | Pré-requisito |
|---|---|---|
| Ferrovia | +1 infraestrutura | era ≥ Ferrovia; infra < 5 |
| Fomento industrial | +1 indústria | infra ≥ 2, literacy ≥ 0.2, indústria < máx. da era |
| Escolas | +0.05 literacy (província) | — |
| Fortaleza | +1 fortLevel | fronteira |
| Porto / estaleiro | +tarifa, +navios | costa |

### 2.5 População e ciclos

- Crescimento 0.5–1.2%/ano; mais com desenvolvimento, menos com guerra, fome e emigração.
- Emigração para o Exterior de culturas em agitação e províncias pobres (reduz agitação, reduz população).
- Ciclos econômicos globais com sementes em 1847, 1857, 1873, 1890, 1907 (±3 anos, `economy.crisisSeeds`): −20% receita por 2 anos, +10 agitação em províncias industriais.

### 2.6 Propostas de investimento

De tempos em tempos, capitalistas propõem obras ao Estado e pagam a maior parte (`systems/opportunities.ts`, valores em `opportunities`):

| Origem | Quem | O Estado paga | Contrapartida (depois da obra) | Tamanho |
|---|---|---|---|---|
| Local | notáveis, câmara de comércio, fabricantes da província | 50% | nenhuma | 1 província |
| Nacional | banqueiros e capitalistas da capital | 30% | garantia de juros: 5% ao ano sobre a parte dos investidores, por 10 anos | linha de até 3 províncias |
| Estrangeira | bancos de uma grande potência amiga (City de Londres, Rothschild, Crédit Mobilier, Creditanstalt, Deutsche Bank…) | 12% | remessa de 50% do ganho ao exterior por 15 anos; +5 de relações com o país do banco; pesa a favor de uma esfera de influência dele | linha de até 4 províncias |

- **Obras:** ferrovia (linha por províncias vizinhas), indústria e porto, com o mesmo efeito do investimento comum em cada província. Uma linha leva 4 meses a mais por província extra.
- **Retorno:** o ganho é a receita líquida a mais por mês depois da obra, pela mesma conta da receita (impostos e tarifas, menos administração e gastos sociais). A proposta mostra quanto se paga agora, quanto rende, a contrapartida e em quantos anos o negócio se paga.
- **Do tamanho do bolso [INVARIANTE]:** o investidor olha o saldo mensal projetado (`netTrend`, média móvel de receita − despesa) e só propõe o que o tesouro consegue juntar antes de a proposta expirar: `parte ≤ tesouro + saldo × 12`. A contrapartida mensal não passa de 35% do saldo, e o negócio tem que se pagar em até 25 anos. Com saldo negativo, ninguém propõe. Entre as obras possíveis, o investidor prefere as que rendem mais, então economias maiores recebem projetos maiores.
- **Prazo:** a parte do Estado dividida pelo saldo projetado, de 3 a 12 meses (saldo 30/mês e parte 90 → 3 meses). Proposta não respondida expira.
- **Frequência (clima de investimento):** chance mensal base de 18%, multiplicada por fatores à vista na interface: estabilidade (×0,5 a ×1,5), guerra (×0,4), crise financeira (×0,4), dívida acima de 2 ou 4 anos de receita (×0,6 ou ×0,4), calote (×0,5), comissão de credores (×0,8), constituição (+10% por nível) e propostas recusadas ou deixadas expirar (×0,85 cada; uma é perdoada a cada 6 meses). Cada origem tem o seu peso: a local cresce com o desenvolvimento e cai com impostos altos; a nacional cresce com a alfabetização e com tarifas altas; a estrangeira exige uma grande potência amiga e cresce com tarifas baixas e com a esfera de influência. No máximo 3 propostas abertas.
- **Contratos:** a garantia e a remessa entram nas despesas do mês (`garantias`, `remessas`) a partir da conclusão da obra. A remessa fica suspensa durante uma guerra com o país do banco. Se as províncias se perderem antes do fim da obra, o contrato caduca.
- **IA:** recebe propostas a um quarto do ritmo do jogador (`aiChanceFactor`, calibrado) e assina na hora quando o ganho em 20 anos supera a parte e as contrapartidas, guardando um colchão de 2 meses de receita.


### 2.7 Rede ferroviária

- **Ter ferrovia** é ter infraestrutura no nível 2 ou mais (`railways.level`).
- **A rede** de um Estado são as províncias com ferrovia ligadas à **capital** por trilhos contínuos, por províncias próprias e não ocupadas. Sem ferrovia na capital, não há rede. Um porto com trilhos liga ilhas e costas à rede, desde que a rede já chegue ao mar (Sardenha, Sicília).
- **Efeitos numa província ligada:**
  - **Produção:** +4% mais 1% por província da rede, até +12% (`productionBase`, `productionPerProvince`, `productionMax`).
  - **Guerra:** +8% de suprimento nas frentes cujas províncias de retaguarda estão na rede.
  - **Agitação:** −2 no alvo de agitação.
- **Retorno:** o ganho de uma ferrovia conta a rede (`worksGain`). Ligar uma província à capital aumenta a produção dela e o bônus de todas as outras, e o painel da província mostra esse valor. Uma linha das propostas de investimento vale mais que a soma das estações.
- **IA:** ao investir em ferrovia, a IA começa pela capital e segue pelas províncias vizinhas da rede, escolhendo o melhor retorno por custo.
- **Interface:** modo de mapa "Ferrovias" (tecla 8). Na aba Economia, o painel mostra quantas províncias estão ligadas, o bônus e as províncias fora da rede, com o motivo e o ganho de uma ferrovia em cada uma.
---

## 3. Política interna

### 3.1 Governos

`absolute_monarchy`, `constitutional_monarchy`, `parliamentary_monarchy`, `republic`, `dictatorship`, `theocracy`, `confederation` (Suíça). O governo define **quem decide reformas**: o jogador diretamente (absoluta, ditadura, teocracia) ou por "votação" (constitucional, parlamentar, república), em que a probabilidade de aprovação depende do apoio das facções (`politics.reformVote`).

### 3.2 Reformas (0–3 cada)

Sufrágio · liberdade de imprensa · direitos de associação · abolição da servidão · tolerância religiosa · educação pública · leis trabalhistas · autonomia regional · constituição.

Efeitos gerais: reformas liberais sobem legitimidade de governos liberais e reduzem força de movimentos liberais, mas aumentam reacionários (e vice-versa ao revogar). Tolerância religiosa reduz agitação de minorias e habilita conversões voluntárias lentas. Autonomia regional reduz separatismo em 30% ao custo de receita.

### 3.3 Movimentos

Crescem com: literacy, indústria, agitação, repressão mal-sucedida, derrota militar, fome, e **contágio**. **[INVARIANTE] Contágio:** uma revolução vitoriosa em um Estado dá +15 de força a movimentos do mesmo tipo em Estados vizinhos no mesmo ano (`politics.contagion`). É assim que 1848 emerge sem script.

Decaem com: reformas que atendem o `goal`, repressão bem-sucedida (custa estabilidade e legitimidade), prosperidade, vitória militar.

### 3.4 Revoltas

Quando `strength > 60 && stability < 0` ou `strength > 85` (`politics.revoltThreshold`) → revolta armada nas `supportProvinces`, resolvida como **guerra civil** (§ 6) com o movimento como beligerante e exército proporcional à força. Vitória do movimento: conforme `goal` — mudança de regime, independência (novo Estado), reformas forçadas, restauração.

**[INVARIANTE]** Nunca elimina o Estado do jogador sem antes oferecer o evento "Exílio ou abdicação", com opções: continuar como o novo regime; governo no exílio (modo Nação sem Estado); assumir outro Estado.

### 3.5 Estabilidade e legitimidade

- Estabilidade −100..100. Fontes: legitimidade, guerra, reformas, eventos, personagens. **[INVARIANTE]** Recupera +2/mês quando negativa e sem guerra (`politics.stabilityRecovery`). Abaixo de −50: crises mais frequentes; acima de 50: bônus de receita e de aceitação de reformas.
- Legitimidade 0..100: sucessão regular, vitórias, prestígio, coerência entre ideologia dominante e governo. Baixa → golpes e pretendentes (Carlistas, Orleanistas, Bonapartistas são conteúdo inicial).


### 3.6 Parlamento, eleições e gabinetes

Estados com câmara: monarquia constitucional, monarquia parlamentar, república e confederação (`systems/parliament.ts`, valores em `parliament`).

- **Câmara:** 100 cadeiras e sete partidos, que são as ideologias. No eixo esquerda–direita, a ordem é reacionários, clericais, conservadores, nacionalistas, liberais, radicais e socialistas.
- **Votos:**
  - **Base:** conservadores e liberais.
  - **Sufrágio:** o voto censitário (sufrágio 0) favorece os conservadores; o sufrágio ampliado traz radicais e clericais.
  - **Alfabetização:** pesa nos liberais.
  - **Indústria:** pesa nos socialistas a partir de 1848.
  - **Movimentos:** a força de cada movimento vira votos no seu partido.
  - **Governo:** os partidos do gabinete ganham ou perdem conforme estabilidade, exaustão de guerra, crise e derrota.
  - **Candidatos oficiais:** ×1,25 para o partido apoiado.
  - **Acaso:** ±15% por partido.
- **Cadeiras:** proporcionais a votos^1,6 (`seatExponent`). O voto distrital do século XIX dava aos partidos grandes mais cadeiras do que votos.
- **Eleições:** a cada 5 anos na monarquia constitucional e a cada 4 nos demais regimes. Uma constituição nova convoca a primeira eleição.
- **Gabinete:** as opções são coalizões vencedoras mínimas e contíguas no eixo, com o maior partido primeiro, o menor número de parceiros e a maioria mais justa. O líder da coalizão define a ideologia dominante e, quando o partido líder muda, há um novo chefe de governo.
  - Um partido com maioria própria governa sozinho.
  - Sem maioria, o jogador escolhe quem forma o governo, num evento ou no painel; o evento expira em 4 meses com a primeira opção.
  - Com **"Política automática"** (`settings.autoPolitics`), o gabinete se forma sozinho. A IA é sempre automática.
- **Reformas:** num Estado com câmara, as reformas precisam de votos (`reformVote`). Cada partido tem uma posição sobre cada reforma: por exemplo, os liberais têm reservas com o sufrágio e com as leis trabalhistas, e os clericais são contra a educação pública e a tolerância religiosa. Os partidos do gabinete seguem o governo, salvo se forem fortemente contra. A chance de aprovar sai da margem de votos.
- **Quedas:** um gabinete de minoria cai com 4% de chance por mês, e mais 4% se a estabilidade estiver abaixo de −40. Na queda, forma-se novo governo.
- **Estabilidade:** um gabinete com 60 cadeiras ou mais dá +3; com maioria simples, +1; em minoria ou em formação, −4.
- **Movimentos representados:** um movimento cujo partido está no gabinete tem o alvo de força reduzido em 8.
- **Ações do jogador:**
  - **Convocar eleições:** só 12 meses depois da última; custa −3 de estabilidade.
  - **Trocar o gabinete:** só na monarquia constitucional, a cada 2 anos; custa −3 de estabilidade.
  - **Candidatos oficiais:** custam 3 meses de receita e legitimidade (−3 na monarquia constitucional, −6 nos demais regimes).
- **Diretor:** a briefing inclui a câmara e o gabinete do jogador.
---

## 4. Personagens e corte

- Cada Estado tem 4–10 personagens nomeados; os históricos de 1840 em `07-content-1840 § 3`. Novos são gerados proceduralmente (nome por cultura, traços por ideologia dominante + sorteio); a `persona` é escrita pelo modelo de rotina na primeira vez que entram em cena, e cacheada.
- Mortalidade anual por idade e `health`; morte do governante → herdeiro; sem herdeiro → **crise sucessória** (evento com escolhas; pode gerar guerra de sucessão, regência ou mudança de regime).
- Ministros afetam eficiência (admin), diplomacia (bônus nas audiências e no score de aceitação) e guerra (generais por frente).
- **Personagens históricos em espera** (`07-content-1840 § 3`) têm data de entrada ±5 anos e condições. Se as condições mudarem, o Diretor pode reposicioná-los via proposta `character` (ex.: Bismarck como líder da oposição conservadora numa Prússia republicana).

---

## 5. Diplomacia (mecânica)

A parte conversacional está em `05-audiences.md`. Aqui, o que o motor calcula.

### 5.1 Relações e atitude

- `relations` −100..100 por par. Movem-se por ações, afinidade ideológica/religiosa (±1/mês até um teto), rivalidade (−2/mês), guerra, eventos. Decaem para 0 em ±1/mês quando nada acontece.
- **Atitude** derivada e explicada na UI em 1 linha: *amigável, neutro, cauteloso, hostil, ameaçado, protetor, dominador*. Calculada de: relações, ameaça percebida (força relativa × proximidade), ambição da IA (o jogador atrapalha ou ajuda?), tratados.

### 5.2 Ações

Aliança, pacto defensivo, garantia de independência, não-agressão, acesso militar, união aduaneira, casamento dinástico, esfera de influência (só grandes potências), apoio a movimento no exterior, reconhecimento de Estado, mediação, convocar congresso, insultar, exigir (província, tributo, reforma, libertação de nação), oferecer subsídios, declarar guerra, propor paz.

Toda ação tem **score de aceitação** `S` determinístico e **limiar** `T`. Por menu: aceita se `S ≥ T`. Por audiência: a conversa move `S` dentro de bandas (`05-audiences § 2`). Fórmula base: `S = relações/2 + interesse (−40..+40, da ambição e da segurança da IA) + traços do governante + favores devidos − ameaça que o jogador representa`.

### 5.3 Casus belli e infâmia

- Guerra sem CB: +15 infâmia, −prestígio. CBs: núcleo, reivindicação fabricada (12 meses, custa prestígio), proteção de aliado, libertação nacional, humilhação (após insulto), intervenção contra revolução, sucessão, violação de tratado, revanche (15 anos após paz dura).
- Infâmia decai 1/mês. > 50: grandes potências hostis ganham CB de contenção. > 75: o Concerto convoca congresso. **[INVARIANTE]** Não existe coalizão automática; a resposta do mundo é sempre um evento negociável.

### 5.4 Concerto da Europa e congressos

- **Crise** = guerra entre grandes potências iminente, anexação relevante, revolta em Estado sob proteção, Questão Oriental, sucessão em Estado médio, infâmia > 75, disputa colonial. Qualquer grande potência pode convocar um congresso; a IA convoca quando o utility scoring favorece (ela está em desvantagem militar ou quer legitimar um ganho).
- Congresso: evento multilateral com 2–4 rodadas mensais. Cada delegação tem posição (heurística + LLM); o jogador fala com delegações (`05-audiences § 4`), propõe termos, forma blocos. Resultado: tratado aplicado pelo motor (fronteiras, reconhecimentos, garantias, indenizações, neutralizações).
- `concert.cohesion` 0–100 sobe com congressos bem-sucedidos e cai com guerras entre membros; abaixo de 30 o Concerto está "morto" até um novo congresso o reviver.
- Conteúdo inicial: Crise Oriental (Egito × Otomanos) é o primeiro congresso, 1–3 meses após o início.

### 5.5 Formação e libertação de nações

- **Formar** uma nação (`nations.json`): controlar ≥ 60% das províncias com `cores` daquela nação **e** ter prestígio ≥ dos rivais do mesmo grupo cultural, **ou** por evento de congresso/diplomacia (unificação "de cima": união aduaneira → confederação → império).
- Formar: herda cores, muda nome/cor/id (`DEU`, `ITA`…), mantém personagens, dispara proposta `milestone_commentary` do Diretor e capítulo especial da Crônica.
- **Libertar** nações como vassalos ou independentes: ação de paz ou decisão.
- **Gratidão:** a nação libertada, seja na paz ou por uma revolta vitoriosa apoiada de fora, começa com relações de pelo menos 75 com quem a libertou (`liberatorRelation`). A base das relações entre os dois ganha +45, que cai ao longo de 60 anos até um piso de +15.

---

## 6. Guerra

Objetivo: decisões estratégicas com poucas variáveis, em poucos minutos de atenção, com resultados plausíveis e explicáveis.

### 6.1 Forças

```ts
interface Army { size: number; quality: number; generals: CharacterId[]; doctrine: 'linear'|'rifled'|'breech'|'modern'; mobilized: boolean }
interface Navy  { ships: number; quality: number; steam: boolean }
```

- Qualidade sobe com tecnologia, gastos e experiência; cai com derrotas e desmobilização.
- Mobilização (só em guerra): +50% tamanho por 12 meses, −receita, +exaustão.
- Marinha: bloqueio (−20% receita do bloqueado, +war score), transporte (invasões por mar exigem superioridade na zona), prestígio.

### 6.2 Frentes

Ao começar a guerra, o motor cria **frentes** por fronteira contígua entre beligerantes (nomes de `fronts.json`: "Frente do Reno", "Frente da Galícia", "Frente do Danúbio"…; fallback: "Frente de <província central>"). O jogador aloca **% do exército** por frente e **postura** (`attack`, `hold`, `siege`, `raid`). Com `settings.autoWar`, a IA aloca por ele.

### 6.3 Resolução mensal por frente

`força = tamanho × qualidade × general.mil × terreno × suprimento (infra média das 2 províncias atrás da frente) × moral (estabilidade, exaustão)`. Resultado = comparação com ruído seedado **±20% [INVARIANTE máximo]**. Vencedor avança ocupando províncias ao longo da frente proporcionalmente à margem; fortalezas exigem `siege` e atrasam 1 mês por nível. Baixas reduzem tamanho dos dois lados.

A UI mostra a decomposição da força de cada lado (`08-ui § 2`): nada é "sorte invisível".

### 6.4 War score, exaustão e paz

- War score = ocupação ponderada por desenvolvimento + batalhas vencidas + bloqueio + tempo em vantagem.
- Exaustão sobe mensalmente (mais com baixas e ocupação própria); acima de 70 a IA aceita qualquer paz com war score ≤ 0; o jogador recebe eventos de pressão interna.
- Paz: menu de termos com custo em war score (província: dev × 3; libertar nação: 25; vassalizar: 40; humilhar: 10; indenização: 10; reforma imposta: 15). Pazes "duras" (≥ 60 exigido) geram revanchismo no perdedor: movimento nacionalista +20 e CB de revanche por 15 anos.
- **[INVARIANTE]** Nenhuma guerra dura mais de 72 meses sem que o motor force o evento "Paz branca por exaustão", negociável mas com forte penalidade para quem recusar.
- **[INVARIANTE] Sem enclaves:** uma província cedida (na paz, na compra ou na exigência) precisa se ligar ao novo dono por terra, diretamente ou pelas outras províncias do mesmo tratado, ou estar no litoral ao alcance dos portos dele (mesma zona de mar ou vizinha). Uma cabeça de ponte litorânea não leva o interior junto. O que um aliado não pode manter vai para o líder do lado, se ele puder; senão, fica com quem tinha (`canHold`, `resolveCessions`).
- **Coração da nação:** tomar uma província da cultura principal do perdedor (sem ser da cultura do vencedor) custa 1,5× em war score e em infâmia (`heartlandCost`).
- **Equilíbrio de poder:** um conquistador com infâmia 25 ou mais atrai a intervenção das grandes potências vizinhas dele ou da vítima, ou que alcançam a vítima por mar, desde que tenham relação abaixo de 30 com o conquistador (`balanceInfamy`).
- **Guerras civis:** o rebelde é sempre o Estado insurgente (`War.civil.rebel`), nunca um apoiador estrangeiro. Se a revolta acaba, a guerra acaba com ela. Ocupações de quem já não existe, ou de quem não está mais em guerra com o dono, voltam ao dono.

### 6.5 Intervenção

Grandes potências entram por tratado, esfera ou congresso. Cada grande potência tem **linhas vermelhas** derivadas da ambição e visíveis na UI (ex.: "A Rússia não aceitará controle austríaco dos Estreitos"). Cruzar uma linha vermelha gera CB para a potência e um evento de ultimato antes da guerra.

---

## 7. Tecnologia e eras

Sem árvore pesquisável. Eras globais com data base e difusão:

| Era | Base | Efeitos |
|---|---|---|
| Ferrovia e telégrafo | 1840 | infra investível, mobilização |
| Rifles e vapor | 1850 | doutrina `rifled`, marinha a vapor |
| Retrocarga e aço | 1865 | doutrina `breech`, indústria máx. 6 |
| Segunda revolução industrial | 1880 | indústria máx. 8, química, eletricidade |
| Era moderna | 1895 | doutrina `modern`, indústria máx. 10, dreadnoughts |

`tech.level` por área (`industry`, `military`, `naval`, `admin`) converge para a era corrente a uma velocidade dependente de literacy, prioridade de educação, contato (vizinhos avançados, comércio) e eventos. Grandes potências lideram; os outros copiam. O jogador escolhe prioridades, não pesquisas.

---

## 8. Modo Nação sem Estado

O jogador controla um **movimento** (Polônia, Hungria, Itália unitária, Irlanda, Boêmia, Catalunha, Grécia irredenta, Ucrânia…).

- Recursos: força, radicalismo, fundos (diáspora + Exterior + potências simpáticas), células por província, apoio de potências.
- Ações mensais (2 por turno): agitar (+força, +risco de repressão), publicar (+literacy e +força lenta), organizar (+células), pedir apoio externo (audiência com potência), planejar levante (exige células ≥ X e força ≥ 60), negociar autonomia com o Estado dominante (audiência).
- Repressão do Estado dominante: pode prender o líder (novo líder gerado), reduzir células.
- Vitória: Estado criado → o jogador continua como Estado normal com a mesma ambição.
- Interface reduzida (sem economia completa). Prioridade baixa (Fase 6), mas `owner: StateId | MovementId` existe desde o início.

---

## 9. Exterior (mundo abstrato)

- **Colônias** são ativos: `{ id, name, owner, region, value, unrest }` com regiões `india | east_indies | caribbean | africa_west | africa_south | africa_north | levant_ports | pacific | americas_other`. Geram renda e prestígio; podem ser conquistadas por guerra entre donos (marinha + war score), vendidas, perdidas por revolta.
- **Corrida colonial** (a partir de 1875 ± 5): a cada ano, Estados com marinha e prestígio podem reivindicar lotes de África/Pacífico (lista finita em `colonies.json`); conflitos de reivindicação vão a congresso.
- **Potências externas** (EUA, Japão, China, Brasil, Argentina, México): estado mínimo `{ power, attitude: Record<StateId, number>, interests }` para eventos (Guerra Civil Americana, Meiji, Ópio, imigração) e comércio (+tarifas para quem tem relações boas).
- **Emigração** reduz agitação e população de províncias pobres; aumenta `power` das Américas.

---

## 10. IA heurística dos Estados

Não usa LLM. Cada Estado-IA tem uma **ambição** (`07-content-1840 § 4`) com marcos e uma **estratégia** de pesos, mais os traços do governante.

Decisão mensal por *utility scoring*: para cada ação candidata,

```
score = w.ambition × avançoEsperadoNosMarcos
      + w.security × reduçãoDeAmeaça
      + w.opportunism × fraquezaDoAlvo
      − custo − risco × (1 − riskTolerance)
```

Traços do governante alteram pesos (cauteloso: risco ×1.6; ambicioso: avanço ×1.4; piedoso: +interesse em correligionários). Ações com score abaixo de `ai.actionThreshold` não são tomadas (a IA não age por agir). Grandes potências avaliam também "linhas vermelhas" e reagem com ultimato antes de guerra.

Em guerra, a IA aloca frentes por proporção de ameaça e escolhe postura por razão de força; propõe paz quando `warScore` atinge os objetivos ou exaustão > 70.

O Diretor pode ajustar a ambição de uma IA (`04-director § 3`), nunca suas decisões mensais.
