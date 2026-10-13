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

- **Câmara:** 100 cadeiras. Os partidos são entidades com nome, base e líder (§ 3.7.3); cada um pertence a uma das sete famílias ideológicas. No eixo esquerda–direita, a ordem é reacionários, clericais, conservadores, nacionalistas, liberais, radicais e socialistas.
- **Votos:**
  - **Base:** conservadores e liberais.
  - **Sufrágio:** o voto censitário (sufrágio 0) favorece os conservadores; o sufrágio ampliado traz radicais e clericais.
  - **Alfabetização:** pesa nos liberais.
  - **Indústria:** pesa nos socialistas a partir de 1848.
  - **Movimentos:** a força de cada movimento vira votos no seu partido.
  - **Governo:** os partidos do gabinete ganham ou perdem conforme estabilidade, exaustão de guerra, crise e derrota.
  - **Candidatos oficiais:** ×1,25 para o partido apoiado.
  - **Acaso:** ±15% por partido.
- **Cadeiras:** proporcionais a votos^1,3 (`seatExponent`; era 1,6 antes dos grupos de interesse, que já concentram o voto). O voto distrital do século XIX dava aos partidos grandes mais cadeiras do que votos.
- **Eleições:** a cada 5 anos na monarquia constitucional e a cada 4 nos demais regimes. Uma constituição nova convoca a primeira eleição.
- **Gabinete:** as opções são coalizões vencedoras mínimas e contíguas no eixo, com o maior partido primeiro, o menor número de parceiros e a maioria mais justa. O líder da coalizão define a ideologia dominante e, quando o partido líder muda, há um novo chefe de governo.
  - Um partido com maioria própria governa sozinho.
  - Sem maioria, o jogador escolhe quem forma o governo, num evento ou no painel; o evento expira em 4 meses com a primeira opção.
  - Com **"Política automática"** (`settings.autoPolitics`), o gabinete se forma sozinho. A IA é sempre automática.
- **Reformas:** num Estado com câmara, as reformas passam por pauta (§ 3.7.5) e precisam de votos. Cada partido tem uma posição sobre cada reforma: por exemplo, os liberais têm reservas com o sufrágio e com as leis trabalhistas, e os clericais são contra a educação pública e a tolerância religiosa. Os partidos do gabinete seguem o governo, salvo se forem fortemente contra. A chance de aprovar sai da margem de votos.
- **Quedas:** um gabinete de minoria cai com 4% de chance por mês, e mais 4% se a estabilidade estiver abaixo de −40. Na queda, forma-se novo governo.
- **Estabilidade:** um gabinete com 60 cadeiras ou mais dá +3; com maioria simples, +1; em minoria ou em formação, −4.
- **Movimentos representados:** um movimento cujo partido está no gabinete tem o alvo de força reduzido em 8.
- **Ações do jogador:**
  - **Convocar eleições:** só 12 meses depois da última; custa −3 de estabilidade.
  - **Trocar o gabinete:** só na monarquia constitucional, a cada 2 anos; custa −3 de estabilidade.
  - **Candidatos oficiais:** custam 3 meses de receita e legitimidade (−3 na monarquia constitucional, −6 nos demais regimes).
- **Diretor:** a briefing inclui a câmara e o gabinete do jogador.
### 3.7 Grupos de interesse, partidos e agenda

O jogador é **o Estado**: a continuidade do país (Coroa, burocracia, diplomacia), não uma pessoa. O regime define o quanto ele manda e quem ele "veste" (a interface mostra quem encarna o poder: o rei, a Coroa com o Poder Moderador, o gabinete eleito). Ele tem um **partido preferido**, mas não é esse partido: precisa fazê-lo vencer ou contornar quem venceu.

Motor: `systems/factions.ts` (grupos, partidos, agenda, acordos, banimentos), `systems/parliament.ts` (câmara, votos, gabinetes), valores em `factions` no `balance`.

#### 3.7.1 Leis

As leis são as reformas (§ 3.2) mais três:
- **Política externa** (`foreign_policy`, 0–3): neutralidade, equilíbrio, intervenção, expansão.
  - Na neutralidade o Estado não declara guerra ofensiva e ganha +3 de estabilidade.
  - Intervenção e expansão reduzem o cansaço de guerra (×0,85 e ×0,7).
- **Recrutamento** (`conscription`, 0–3): voluntários, recrutamento seletivo, serviço obrigatório, conscrição universal. O teto de efetivo é multiplicado por 0,7 / 1 / 1,2 / 1,4.
- **Tarifa** (`tariff`, 0–2): livre comércio, moderada, protecionista. É o `tariffLevel`, agora mudado como lei.

**Níveis iniciais:**
- política externa: 1 (equilíbrio); 2 para as grandes potências; 0 para Suíça e Bélgica;
- recrutamento: 1; 3 na Prússia; 2 na Rússia, na Áustria e no Império Otomano; 0 na Grã-Bretanha e nos EUA.

#### 3.7.2 Grupos de interesse

Todo Estado tem grupos de oito **tipos**, em qualquer regime:

| Tipo | Exemplo |
|---|---|
| elite rural (`landed`) | latifundiários, boiardos, daimiôs |
| clero (`clergy`) | o clero da religião de Estado |
| militares (`military`) | oficiais, Guarda Nacional |
| capital (`capital`) | comerciantes e banqueiros |
| indústria (`industry`) | industriais |
| profissionais (`intelligentsia`) | bacharéis, imprensa |
| povo do campo (`peasantry`) | lavradores e servos |
| povo urbano (`workers`) | operários |

- **Identidade:** cada grupo tem nome, líder (personagem) e **ideais** (o nível desejado de cada lei e o peso que dá a ela). Os ideais começam pelos do tipo. O nome vem do tipo, da cultura e da religião; as exceções históricas ficam no conteúdo.
- **Influência (0–100, soma 100):** sai da economia real, ano a ano, movendo-se 25% por ano em direção ao alvo [AJUSTÁVEL]:
  - elite rural: população rural (menos onde há indústria) e servidão;
  - clero: fiéis da religião de Estado, intolerância e teocracia;
  - militares: regime, guerra e recrutamento;
  - capital: desenvolvimento, portos e livre comércio;
  - indústria: indústria;
  - profissionais: alfabetização e universidades;
  - povo do campo: população rural iletrada;
  - povo urbano: indústria, a partir de 1840, crescendo com os anos.
  - Vários grupos do mesmo tipo dividem a influência do tipo. Um grupo **em declínio** perde 30% da parte dele por ano para os outros do mesmo tipo.
- **Aprovação (−100..100):** move-se 5% por mês em direção ao alvo, que soma:
  - 35;
  - a distância entre as leis e os ideais: −90 × a média, ponderada pelos pesos, de distância ÷ 3;
  - o orçamento (exército → militares; educação → profissionais e −clero; indústria e infraestrutura → indústria e capital; marinha → capital);
  - impostos altos (−8, exceto militares);
  - guerra (militares +5; povo do campo −8 com recrutamento ≥ 2);
  - estar representado no governo (+10);
  - modificadores temporários de acordos, promessas e repressão;
  - banido: −40.
- **Pressão:** um grupo com aprovação < −30 e influência ≥ 8 empurra movimentos:
  - profissionais → liberal;
  - povo urbano → socialista;
  - clero → clerical;
  - elite rural e militares → reacionário;
  - povo do campo → inquietação nas províncias.
- **Conspiração:** nos regimes sem câmara, militares ou elite rural com aprovação < −50 e influência ≥ 20 conspiram (1% ao mês [AJUSTÁVEL]).
  - **Jogador:** recebe um evento com três escolhas: **ceder** (a lei que mais querem avança um nível, legitimidade −4), **expurgar** (influência −30%, aprovação −30, estabilidade −10, qualidade do exército −10 se forem os militares) ou **ignorar** (40% de golpe: estabilidade −20, legitimidade −15; militares instalam ditadura).
  - **IA:** cede.
- **Transformações:** os gatilhos ficam com o **Diretor** (§ 3.7.8). O motor só registra sinais e os põe no briefing:
  - a influência de um tipo mudou ≥ 8 pontos em 10 anos;
  - a religião de Estado mudou;
  - a servidão acabou;
  - houve uma guerra longa;
  - um grupo foi banido.

#### 3.7.3 Partidos

Só nos Estados com câmara (§ 3.6).
- **Partido:** nome, sigla, família ideológica (as 7 ideologias, que definem a posição no eixo esquerda–direita e a "ideologia dominante"), cor, líder (personagem) e **base**: o peso de cada tipo de grupo (0–1). Tem também **confiança** na Coroa (0–100), banimento e data de fundação.
- **Partidos iniciais:** um por ideologia com cadeiras na primeira legislatura, com nomes históricos onde houver (Saquaremas e Luzias, Tories e Whigs…). A base vem da família.
- **Plataforma:** o ideal da base, ponderado por peso × influência. A mudança de uma lei de *a* para *b* vale, para o partido, a média ponderada de (−peso_lei × |b − ideal|) − (−peso_lei × |a − ideal|).
- **Votos numa eleição:** `Σ_grupos influência × eleitorado(sufrágio, tipo) × parte do grupo que vai ao partido`.
  - A parte de cada partido é proporcional a base × (1 + aprovação/160 se governa).
  - Valem também os fatores de § 3.6: histórico do governo, candidatos oficiais, movimentos com o seu partido e acaso de ±15%.
  - Partido banido não concorre.

  **Eleitorado** [AJUSTÁVEL]:

  | Sufrágio | Elite rural | Clero | Militares | Capital | Indústria | Profissionais | Povo do campo | Povo urbano |
  |---|---|---|---|---|---|---|---|---|
  | 0 (censitário alto) | 1 | 0,6 | 0,4 | 0,9 | 0,6 | 0,35 | 0 | 0 |
  | 1 | 1 | 0,8 | 0,6 | 1 | 0,9 | 0,8 | 0,12 | 0,05 |
  | 2 | 1 | 1 | 0,8 | 1 | 1 | 1 | 0,35 | 0,45 |
  | 3 (universal masculino) | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |

  No nível 2, povo do campo e povo urbano votam também na proporção da alfabetização (o maior dos dois valores).
- **Nascimento:** uma vez por ano. Nasce um partido quando um tipo de grupo:
  - tem influência ≥ 8 e aprovação ≤ −20;
  - não tem partido legal que o represente (base máxima < 0,35);
  - e o Estado tem direito de associação ou imprensa ≥ 1.

  A família vem do tipo: povo urbano → socialista; profissionais → radical ("republicano" numa monarquia); clero → clerical; militares → nacionalista; elite rural → reacionário; capital e indústria → liberal; povo do campo → radical ("agrário"). No máximo 7 partidos legais.
- **Morte:** abaixo de 4% dos votos em duas eleições seguidas, o partido se dissolve.
- **Rachas, fusões e renomeações:** só pelo Diretor ou pela Intervenção.

#### 3.7.4 Quem manda: gabinete ou círculo do poder

- **Com câmara:** governa o gabinete (§ 3.6). Os partidos do gabinete têm exigência e veto.
- **Sem câmara** (absolutismo, ditadura, teocracia): o **círculo do poder** são os grupos de maior influência até somar 50, no máximo 3. A plataforma do círculo é a média deles ponderada pela influência.
- **Exigência:** a mudança de lei de maior valor (> 0,35) para o governo (ou para o grupo mais influente do círculo), com prazo de 36 meses.
  - Cumprida: confiança +15 e aprovação da base +8.
  - Vencida: confiança −18 e base −8; um parceiro de coalizão sai do gabinete.
  - A próxima exigência vem 12 meses depois.
- **Veto:** uma mudança de lei que vale ≤ −1,2 para algum partido do gabinete (ou para o círculo) é vetada, salvo compromisso (§ 3.7.6). A **guerra ofensiva** é vetada quando o ideal de política externa do governo é ≤ 0,5.
- **Força do veto** depende do regime [INVARIANTE]:
  - **Parlamentar, república, confederação:** o veto bloqueia. O jogador precisa trocar o governo (eleição, queda) ou negociar.
  - **Monarquia constitucional:** a pauta vetada abre mesmo assim, e o governante pode **impô-la** no fim (§ 3.7.5): legitimidade −10, confiança −20 de quem votou não.
  - **Absolutismo, ditadura, teocracia:** idem, na corte: legitimidade −6 e humor −20 de quem votou não. Grupos furiosos conspiram (§ 3.7.2).
- **IA:** respeita os vetos de lei nos regimes com câmara. A guerra ofensiva só é proibida pela lei de neutralidade; o veto de guerra apenas reduz pela metade a vontade de declará-la.

#### 3.7.5 Pautas (spec 0.11.0)

Não há capital político nem iniciativas por ano. Leis passam por **pauta** (`systems/bills.ts`, valores em `politics.bills`):
- **O que é:** uma proposta em debate. Pauta de lei: mover uma lei um nível. Pauta livre: efeitos na DSL do Diretor, com a posição de cada grupo (−2 a +2) e até 2 emendas.
- **Onde:** na câmara (os partidos votam pelas cadeiras) ou na corte (os grupos com influência ≥ 5 votam pelo peso; o círculo do poder pesa o dobro; povo do campo e urbano ficam fora).
- **No máximo 2 pautas abertas por Estado** [INVARIANTE]. Prazo: 3 meses (lei), 6 (leis de regime: constituição, sufrágio, servidão, autonomia), 3/6/9 (pauta livre pequena/média/grande). Prorrogar: uma vez, +3 meses, legitimidade −2.
- **Votos mês a mês:** cada votante tem uma inclinação (−100 a 100) que anda 30% por mês até um alvo: a plataforma (valor da mudança × 60) ou as posições (× 35), a disciplina do governo (+45 na pauta do governo, salvo quem começa no veto), compromissos (+50), o humor da base (÷ 4), os movimentos da família (força ÷ 5), as campanhas e um sorteio de ±6. Sim ≥ +15, não ≤ −15, indeciso entre; na votação final, vale o sinal.
- **Campanhas** (uma de cada tipo por pauta): discursos e imprensa (½ mês de receita: +10, +15 nos indecisos); cargos e favores (1 mês de receita: +25 num votante, −5 nos demais); pressão da Coroa (só monarquias e corte; legitimidade −3: +15 no governo); apoiar um movimento (1 mês de receita; +10 nos partidos da família). Os grupos com posição forte fazem campanha sozinhos (±8). O Diretor move votos com `bill.sway`.
- **O fim:** a câmara vota; o governante decide no mês seguinte. Passou: sancionar, ou vetar (legitimidade −4; nos regimes parlamentares, com 60% ou mais, a câmara derruba o veto). Não passou: aceitar (estabilidade −2 se era do governo), ou impor por decreto (na corte: legitimidade −6 e humor −20 de quem votou não; na monarquia constitucional: legitimidade −10 e confiança −20; nos regimes parlamentares, não). Sem decisão, sanciona o que passou e aceita o que caiu.
- **Pautas livres:** vêm do Diretor (`bill.open`, da oposição), do Conselheiro e da Intervenção (`bill_open`). O motor limita os efeitos pelo tamanho (tetos do Diretor × 0,5/1/1,5), recusa guerra, tratados, fronteiras, regime e leis, e um grupo que a pauta enfraquece nunca começa a favor.
- **IA:** abre pautas pela mesma regra, faz campanha quando falta pouco e impõe na corte com o círculo satisfeito.
- **Outras ações** custam algo concreto e têm espera própria: acordo com o mesmo líder (6 meses); banir ou legalizar (12 meses; legalizar custa legitimidade −2); trocar o gabinete (legitimidade −4); dissolver a câmara (legitimidade −3); nomear chefe de governo (legitimidade −2, 12 meses); herdeiro (legitimidade −5, 10 anos); ideologia (legitimidade −4); decidir o regime (legitimidade −5, estabilidade −5); ministro (legitimidade = custo ÷ 5); a guerra vetada decretada (legitimidade −6, humor do círculo −15).

#### 3.7.6 Acordos (audiência interna)

O jogador conversa com o líder de um partido ou de um grupo. O LLM interpreta o líder, e o motor só aceita acordos do cardápio [INVARIANTE P4].
- **O que se pede** (um por acordo):

  | Pedido | Custo |
  |---|---|
  | votar uma lei | max(0,4, −valor) × 22 |
  | retirar o veto a uma lei | max(0,4, −valor) × 22 |
  | retirar o veto à guerra | 20 |
  | entrar no gabinete como parceiro | 18 − confiança/10 |
  | acalmar a base (−10 nos movimentos, +10 de aprovação) | 10 |

- **O que se oferece:**

  | Oferta | Valor |
  |---|---|
  | uma pasta no gabinete | 16 |
  | candidatos oficiais na próxima eleição | 14 (custo do § 3.6) |
  | orçamento voltado à base, por 24 meses | 12 |
  | prometer uma lei em 24 meses | valor × 18, só se valor > 0,3 |
  | sacrificar outro partido ou grupo | 10, ou 15 se for um rival no eixo (o sacrificado perde 25 de confiança ou 20 de aprovação) |
  | subsídio de 3 meses de receita | 10 |

- **Fecha** se as ofertas ≥ custo × (1,35 − confiança/100). Acordo fechado: confiança +6. Recusa: −3.
- **Compromissos** (votar, retirar veto) duram 24 meses.
- **Promessa quebrada:** confiança −25, base −10 e uma notícia ("acusa a Coroa de faltar à palavra").

#### 3.7.7 Banimento e repressão

- **Banir um partido:**
  - legitimidade −4 / −8 / −14 (imprensa 0 / 1 / ≥ 2), estabilidade −5;
  - a base perde 15 de aprovação;
  - o movimento da família ganha +15 de força e +15 de radicalismo;
  - as cadeiras vagam e são redistribuídas entre os demais partidos na proporção dos votos.
- **Banir um grupo:**
  - ele perde o voto e o lugar no círculo do poder; a aprovação vai a −60 e a influência cai 20% por ano;
  - a pressão sobre os movimentos dobra;
  - legitimidade −10.
  - Banir o clero da religião de Estado também custa tolerância −10 e é um gatilho para o Diretor.
- **Reprimir um grupo** (temporário): aprovação −25, movimentos ligados −15, estabilidade −4, legitimidade −3; a influência fica ×0,85 por 3 anos.
- **Legalizar de novo:** legitimidade −2 (e 12 meses de espera entre banir e legalizar).

#### 3.7.8 Diretor e Intervenção

- **Efeitos do Diretor** (DSL, com tetos): `group.transform`, `group.split`, `group.clout`, `group.approval`, `party.found`, `party.rename`, `party.trust`, `party.dissolve`.
  - `group.transform` e `group.split` trocam a identidade de um grupo. Por exemplo: os barões do Vale entram em declínio e surgem os fazendeiros do Oeste paulista, com outros ideais; ou o clero católico dá lugar ao de outra religião.
  - Os sinais de § 3.7.2 entram no briefing como "pressões de transformação". O Diretor decide se e quando.
- **Intervenção (poder total):** operações de editor para leis, grupos (criar, mudar, remover, banir), partidos (criar, mudar, remover, banir), cadeiras, gabinete, eleição imediata, pautas (abrir, mexer votos, encerrar), exigência e compromissos.
  - O cardápio de ids da Intervenção lista os grupos e partidos do Estado mencionado.
  - O LLM consulta o estado político pela ferramenta `politics` da consulta ao mundo.

#### 3.7.9 Agenda do Estado e mesa de política

- **Agenda do Estado:** até 3 leis que o jogador quer alcançar, cada uma com o nível-alvo (`PoliticsState.agenda`, ação `politics.agenda`, sem custo). Ela só orienta: o painel abre por ela, e o Conselheiro a lê. Cada meta mostra o estado do próximo passo (pronto, perde na câmara, vetado, proposta este ano), quem ganha e quem perde com o caminho inteiro, e o tempo mínimo (uma lei por ano).
- **Prévia por simulação [INVARIANTE]:** toda prévia de ganhos e perdas roda a ação de verdade (`applyAction`) numa cópia rasa do mundo, com cópia profunda só do que a política do jogador toca (o Estado, os seus movimentos e personagens, estatísticas, crônica). Ela compara antes e depois: custo, leis, legitimidade, estabilidade, tesouro, humor dos grupos, modificadores, confiança dos partidos, gabinete, movimentos, compromissos, promessas e orçamento, mais os efeitos de cada lei fora da política. O estado real nunca muda (o hash é o mesmo). Eleições não são previstas pela simulação (o sorteio revelaria o resultado): para dissolver, mostra-se o custo e a previsão de cadeiras.
- **Caminhos para um passo de lei:** propor (com o placar); com veto, negociar com quem veta (o acordo de menor sobrepreço que fecha, até 4 ofertas, sacrifícios por último), decretar (fora do regime parlamentar) e trocar o gabinete (monarquia constitucional, até 2 opções). Cada caminho diz o que vem depois: "passa 75–25", ou "o veto some, mas a câmara rejeita". Num regime parlamentar entra a espera pela eleição. O primeiro caminho que resolve é marcado como o mais barato.
- **Decisões pendentes:** formação de gabinete; exigência com prazo (atender, com os caminhos, ou ignorar, com a perda no prazo); promessas que vencem em até 12 meses; grupos furiosos com força ≥ 5.
- **Afiliação:** a simpatia de cada grupo por partido é a mesma divisão que a eleição usa (`groupSympathy`). A composição do voto de cada partido é simpatia × força × parcela que vota. "Simpatizantes sem voto" são grupos com força ≥ 6 que dão ao partido pelo menos metade da simpatia e votam menos de 25%. A previsão de cadeiras por nível de sufrágio roda a eleição sem sorteio para cada nível.
- **Conselheiro:** recebe tudo isso no cardápio (`advisorPoliticsMenu`) e pode sugerir 11 ações políticas (lei, decreto, acordo, conversa, gabinete, eleições, candidatos oficiais, preferido, repressão, banimento, agenda). O motor valida cada uma pela mesma simulação; o jogador confirma.

#### 3.7.10 Política viva (0.17.0)
Regras completas em `docs/specs/0.17.0-politica-viva.md`; aqui, onde cada parte mora no motor.
- **Leis com opções** (`systems/lawbook.ts`, `content/laws.json`): 26 grupos de leis, efeitos por opção (`LAW_FX`), pré-requisitos e travas diplomáticas (`lawLock`, recusadas para jogador, IA e LLM).
- **Partidos** (`systems/parties.ts`): plataforma guardada, ala dura como votante separado, coesão, disciplina, líder, cisões e fusões.
- **Governo** (`systems/government.ts`): programa e eficiência, afinidades, exigências com prazo, desgaste, regras fixas da IA (apoio e proibição de partidos).
- **Rancor** (`systems/grudge.ts`, escadas em `content/politics.json`): rancor por grupo, ameaça com prazo, ação, desarmar, pronunciamento.
- **Eventos internos** (`systems/internal.ts`): moção, chantagem, cisão anunciada, ação de grupo, atentado, escândalo; catálogo em `content/events/politics/`.
- **Agenda** (`systems/govagenda.ts`): pautas com peso, encaixe e balanço. É pura, e só as escolhas do jogador ficam guardadas.
- **Subgrupos** (`systems/subgroups.ts`, regras em `politics.json`): fatias por base genérica, hegemonia como partes, rostos, política do Interior (`interior.groups`).
- **Telas** (`views-politics.ts`): `politicsView(...).live`, `lawOptions`, `choiceAdvice`.

### 3.8 Identidade do Estado: nome e bandeira

- **Nomes:** cada Estado tem um nome curto (`shortName`, para o mapa e as listas) e um nome oficial, que segue o regime. A tabela `flags/flags.json` dá o nome por família de regime (monarquia, república, teocracia). Sem entrada, vale o nome do conteúdo para a família fundadora e "República <prep> <curto>" ou "Reino <prep> <curto>" para a outra. Um nome dado à mão (Diretor `state.rename`, Intervenção `state_identity`) marca `flags.renamed` e não muda mais com o regime.
- **Bandeiras reais:** baixadas do Wikimedia Commons por `scripts/fetch-flags.mjs` (lista em `flags/sources.json`), guardadas como SVG otimizado (cabeçalhos) e PNG de 64 px (listas e mapa), com autor e licença em `flags/CREDITS.md`. Só entram arquivos de domínio público, CC0, CC BY ou CC BY-SA.
- **Qual bandeira [INVARIANTE: pura]:** `flagOf` escolhe, nesta ordem: a bandeira composta dada ao Estado (`flagSpec`), a chave escolhida por evento ou nação (`flagKey`), a variante por regime ou ano (`flags.json`), a bandeira do próprio Estado e, sem nenhuma, uma bandeira composta a partir da cor e do id (sempre a mesma).
- **Bandeiras compostas:** "layout:#c1,#c2[,#c3][:emblema]" (faixas, cruz, cruz nórdica, aspa, cantão, borda, diagonal; estrela, crescente, sol, coroa, águia, cruz, ramos, círculo). É o que o Diretor (`state.flag`) e a Intervenção usam para Estados sem bandeira histórica.

---

### 3.9 Ordens do governo e programas (0.12.0)
Spec em `docs/specs/0.12.0-sessao-de-governo.md`; motor em `systems/orders.ts`.
- **Ordem:** uma lista de até 8 efeitos da DSL, escrita pela Sessão de governo (IA) e confirmada pelo jogador. Não há tipos de ordem: o motor confere, para cada efeito, a política em `EFFECT_ORDERS` (`any`, `own`, `subject-government`, `never`), onde ele cai (dono da província; Estado do grupo, partido, movimento ou personagem; alvo de `as`) e o degrau desse Estado para o jogador (próprio, vassalo, protetorado, protegido, companhia, domínio). Fora do alcance, a ordem inteira é recusada com o motivo.
- **O que nunca é ordem:** guerra, paz, tratados, fronteiras, mortalidade [INVARIANTE], tesouro, prestígio, infâmia, leis diretas e o que só o Diretor faz. Leis mudam por pauta (`bill.open`, também num dependente via `as`).
- **Eficácia:** 0,5 + 0,5 × capacidade do Estado; num dependente, × o fator do degrau [AJUSTÁVEL em `balance.orders.rungEfficacy`]. Escala o número dos efeitos de intensidade; guarnição, gesto, pauta e efeitos sem número valem inteiros.
- **Custo:** peso pedido × `costPerWeight` × a receita do mês (no mínimo 5). No máximo `actionsPerMonth` ações por mês.
- **Reações (geradas pelo motor, iguais na prévia e na aplicação):** agitação e movimento do povo que perde cultura, fé ou terra para colonos; humor do clero da religião de Estado que perde; humor dos grupos enfraquecidos e confiança dos partidos que os representam; satisfação do dependente (peso × fator do degrau, ×2 no governo dele); infâmia e relações com os Estados da cultura ou religião atingida nas ordens duras; legitimidade quando a ordem fere a base da ideologia do governo.
- **Programa:** os efeitos de um mês, repetidos por 6 a 240 meses, com os tetos a `programCapShare`; até `maxPrograms`. Todo mês: confere o alcance (fora dele, termina), cobra (sem dinheiro, pausa) e aplica efeitos e reações. Fica em `State.programs`; a ata do conselho lista cada um.
- **Novos efeitos:** `province.settle` (colonos da cultura e religião do Estado saem das suas províncias de núcleo, até 5% delas por vez, e chegam como colonos), `state.garrison` (tropas do suserano no dependente: soldo × `garrisonUpkeep`, agitação cai, satisfação tende a cair, chance de levante × `garrisonRiseFactor`), `state.satisfaction`.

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

**Frente aliada (0.12.1, spec `docs/specs/0.12.1-frentes-aliadas.md`):** um beligerante entra na frente de um aliado do mesmo lado quando controla terra vizinha da do aliado, ou quando a frota alcança um porto dele (aí leva no máximo `transportCapacity × allySeaLift`, até 35% do exército). O peso dessa frente vale × `allySupportWeight`. A força do lado é a soma das forças de cada Estado (cada um com a sua qualidade, general, suprimento e moral); as baixas se dividem pela parte de cada um; as províncias tomadas ficam com o dono da frente, que também decide a postura.

**Teto por frente (0.12.1):** cada lado comporta `frontPerProvince` mil soldados por província na linha (as dos dois lados), × (1 + `frontRailBonus` × parte das suas províncias da linha na sua rede ferroviária). O que passa do teto vai para as outras frentes do Estado, pelo peso; o resto fica na reserva, sem lutar nem sofrer baixas.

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
