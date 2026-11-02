# Estruturas de poder: regras constituintes (0.30.0)

Este documento é a lei das estruturas de poder na 0.30.0. Ele deriva da visão aprovada (`01-visao.md`) e a torna operável.

- Números marcados **[A]** são ajustáveis: ficam em `balance.ts`, seção `power`, e são calibrados pelo autorun.
- Regras marcadas **[I]** são invariantes e têm teste.
- Onde uma regra muda uma decisão da visão, isso está anotado com **(muda a visão: …)**.

Princípios que valem para tudo:
- **P-1 [I]** O motor é puro e determinístico. Todo sorteio usa `ctx.rng` com uma chave estável.
- **P-2 [I]** Efeitos (Diretor, Crônica, Intervenção) tocam **insumos**, nunca **resultados**. Progresso de ambição, participação comercial, pontuação de liga, estabilidade nacional e rivalidade são sempre calculados.
- **P-3 [I]** Jogador e IA usam as mesmas ações, com o mesmo custo e a mesma validação.
- **P-4** Toda alavanca tem uma pasta operadora. Por padrão (`auto`), o ministro opera sozinho. O jogador pode decidir no lugar, vetar no mês do anúncio ou dar uma diretriz.
- **P-5** Toda métrica operável tem uma alavanca rápida e uma lenta, uma forma de piorar por decisão própria, uma prévia e um "por que mudou". Escolaridade e infraestrutura são exceções estruturais.

---

## PRV: Província

**PRV-1 Classes.** Cada província guarda a fração da população em 9 classes, que somam 1:

| Estamento | Classes |
|---|---|
| Elite | `aristocracy` (aristocracia e proprietários), `clergy` (alto clero), `bourgeoisie` (grande burguesia) |
| Médio | `professionals` (profissionais e intelectuais), `officials` (funcionários e oficiais), `petty` (pequena burguesia) |
| Baixo | `peasants` (camponeses), `workers` (operários), `bonded` (cativos: servos e escravos) |

**PRV-2 Composição inicial (1840).** É derivada do que a província já tem:
- **Elite:** 2,5% + 1,5% × indústria/10 [A].
- **Médio:** 4% + 10% × escolaridade + 4% × indústria/10 [A].
- **Operários:** 3% × indústria [A], com teto de 40%.
- **Cativos:**
  - existem onde a lei `slavery` permite escravidão, ou onde a servidão não foi abolida (`serfdom_abolition` = 0);
  - ocupam até 35% do campo [A], respeitando a fração do conteúdo quando ela existir.
- **Camponeses:** o restante.

**PRV-3 Mudança anual (janeiro).** As frações andam até um alvo recalculado pela regra PRV-2 com os números do ano, à razão de 15% por ano [A]. Assim, a indústria cria operários e a escola cria camadas médias.
- **Abolição** (a lei muda para proibir): 60% dos cativos viram camponeses no mesmo ano [A], e os demais nos dois anos seguintes.

**PRV-4 Cesta.** Cada classe tem três níveis de consumo:
- **Básico:** grãos e têxteis.
- **Cotidiano:** manufaturas, carvão e coloniais.
- **Luxo:** manufaturas e coloniais em quantidade.

O que cada estamento exige:

| Estamento | Exige | Nota |
|---|---|---|
| Baixo | básico | o cotidiano conta pela metade para os operários e não conta para cativos e camponeses |
| Médio | básico + cotidiano | |
| Elite | os três níveis | |

**PRV-5 Satisfação.** Satisfação de um nível = disponibilidade dos bens do nível no país (de `markets`, 0..1) × poder de compra da classe.
- Poder de compra da classe: `1 − miséria/100` para o estamento Baixo, `1` para os outros.
- Satisfação da classe = média ponderada dos níveis exigidos: básico 0,6, cotidiano 0,3, luxo 0,1 [A].
- Cesta não atendida gera **força** e **voz** (regra ADM-6).

**PRV-6 Métricas guardadas** (já existem no motor): infraestrutura, produção (valor adicionado), miséria (`poverty`) e escolaridade (`literacy`).
- **Qualidade de vida** é calculada: `100 × satisfação média ponderada pela população − miséria`, limitada a 0..100.
- Cada métrica alimenta um ganho:

| Métrica | Alimenta |
|---|---|
| Infraestrutura | participação comercial, mobilização, arrecadação |
| Produção | receita, comércio, liga |
| Miséria | emigração e agitação (para baixo) |
| Escolaridade | pesquisa, burocracia, demanda por voz (ADM-7) |
| Qualidade de vida | crescimento populacional e atração de imigrantes |

**PRV-7 Status de etnia e religião.** Para cada país, cada cultura tem um status:
- **dominante:** a cultura principal;
- **aceita:** as culturas aceitas;
- **tolerada:** o padrão para as demais, enquanto `citizenship` ≥ 1;
- **discriminada:** quando `citizenship` = 0, ou quando há um evento ou uma lei de perseguição.

A religião do Estado é dominante e as outras seguem a lei de tolerância religiosa. Efeito do status:

| Status | Peso da voz | Confiança no recrutamento | Tensão |
|---|---|---|---|
| dominante | 1 | 1,0 | 0 |
| aceita | 1 | 1,0 | 0 |
| tolerada | 0,5 | 0,7 | baixa |
| discriminada | 0 | 0,4 | alta |

A tensão entra na agitação da província [A].

**PRV-8 Tributação por classe.** A base tributável da província perde a parte isenta da elite. Isenção da elite: `0,5 × fração da elite × (1 − nível de taxation/3)` [A]. É uma alavanca política: taxar a elite custa aprovação dos proprietários.

**PRV-9 Mão de obra.** O potencial atual é multiplicado pela confiança média ponderada das culturas (PRV-7) e pela fração de camponeses mais operários, relativa a 0,7 [A].

**PRV-10 Obras públicas** (alavanca rápida, pasta `interior.relief`):
- **Custo:** 1,2 × população em milhões × salário, por mês [A], por região.
- **Efeitos enquanto durarem:** miséria −0,4 por mês até −12 [A], produção da região +1% e agitação −2 [A].
- **Encerrar** depois de 6 meses ou mais [A]: agitação +12 na região por 6 meses [A]. Este é o custo dos Ateliers Nationaux de 1848.

**PRV-11 Socorro e subsídio de alimentos** (alavanca rápida, pasta `interior.relief`):
- **Custo:** 0,8 × população em milhões × salário, por mês [A], por região.
- **Efeito:** a satisfação do nível básico vale no mínimo 0,85 na região [A], mesmo com escassez.
- **Cortar durante uma escassez:** agitação +8 [A].
- Substitui o `poorRelief` nacional, que passa a valer como "socorro em todas as regiões".

---

## ADM: Administração

**ADM-1 Governo local.** Cada região subnacional que um país possui tem um governo local:
- **lealdade** (partido, ou facção em regime de corte);
- **modo** (`appointed`, `elected` ou `notables`);
- **relação com o centro** (−100..100);
- **relação com a população** (−100..100);
- **data da próxima troca**.

Uma região dividida entre países tem um governo local para cada dono.

**ADM-2 Modo**, pela lei `bureaucracy`:

| `bureaucracy` | Modo |
|---|---|
| 0 | notáveis |
| 1 | nomeado |
| 2 ou mais, com sufrágio ≥ 1 | eleito |
| 2 ou mais, com sufrágio 0 | nomeado |

Uma colônia é sempre nomeada.

**ADM-3 Quem ocupa o governo local:**
- **Eleito:** o partido mais forte na região, medido pela popularidade (ADM-7).
- **Nomeado:** quem o centro escolhe (a pasta `interior.localgov`). O padrão é o partido ou grupo do governo.
- **Notáveis:** o grupo de elite com mais peso na região (proprietários, clero ou burguesia), ou o partido que esse grupo apoia.

**ADM-4 Troca:**
- eleito: a cada 4 anos [A];
- nomeado: quando o centro quer (demitir custa relação com a população −10 [A]);
- notáveis: a cada 10 anos [A], ou por acordo.

**ADM-5 Alinhamento.** O governo local está alinhado quando a lealdade dele está entre as do governo:
- partidos do gabinete, num regime parlamentar;
- grupos do círculo do poder, num regime de corte.

**Eficiência** do governo local =
- 0,55 de base;
- \+ 0,25 se alinhado;
- \+ 0,15 × (relação com o centro)/100;
- \+ 0,05 × (relação com a população)/100;
- \+ 0,1 se nomeado, − 0,1 se notáveis;
- limitada a 0,3..1 [A].

A eficiência multiplica, na região:
- a arrecadação;
- o cumprimento das ordens da Administração;
- o recrutamento;
- o crescimento da escolaridade (aplicação das leis).

A **capacidade do Estado** passa a ser a capacidade atual × a eficiência média ponderada pela população.

**ADM-6 Força e voz:**
- **Força** da classe = (1 − satisfação) × fração da classe. Pesa sempre na agitação: 30 × força total [A].
- **Voz** da classe = força × peso eleitoral do grupo da classe pela lei de sufrágio (`electorateShare`) × peso do status (PRV-7). Pesa na **legitimidade**: −20 × voz total [A].
- Num regime fechado, o camponês insatisfeito agita, mas não muda o governo.

**ADM-7 Popularidade regional.** Popularidade de um partido numa região = Σ sobre as classes de (fração da classe × peso eleitoral × simpatia do grupo da classe pelo partido). Usa as funções que já existem (`electorateShare`, `groupSympathy`).

A escolaridade eleva o peso eleitoral pretendido. Quando a escolaridade passa de 50% e o sufrágio é 0, os profissionais e intelectuais exigem voz: aprovação −1 por ano [A]. É a pressão de 1848.

**ADM-8 Relação com a população**, a cada mês, anda 5% [A] em direção a um alvo:
- \+ 30 se a lealdade do governo local é a mais popular da região;
- \+ 20 × (satisfação média − 0,6);
- \+ 15 se eleito, − 15 se nomeado de outra cultura;
- \+ os modificadores ativos (concessão, visita, estado de sítio).

**ADM-9 Relação com o centro**, a cada mês, anda 5% [A] em direção a um alvo:
- \+ 40 se alinhado, − 30 se não [A];
- \+ os modificadores ativos (acordo com notáveis).

**ADM-10 Estabilidade regional:** `60 − 1,2 × agitação média da região + relação com a população/5 + (alinhado ? 8 : −8)`, limitada a −100..100 [A].

**ADM-11 Agitação da província.** A fórmula atual continua, com três trocas:
- a tensão de cultura e religião usa o status (PRV-7) no lugar de "aceita ou não";
- entra a força das classes (ADM-6);
- entra −(relação com a população)/10 [A].

**ADM-12 Estabilidade nacional.** No detalhamento atual:
- o item "agitação" passa a se chamar "regiões" e vale a estabilidade regional média ponderada pela população × 0,4 − 24 [A];
- entra o item "ambições": a soma dos danos por fracasso ainda ativos (AMB-11).

A invariante de recuperação de +2 por mês, quando a estabilidade é negativa e o país está em paz, continua [I].

**ADM-13 Ações** (pasta `interior.localgov`):

| Ação | Efeito | Custo |
|---|---|---|
| **trocar governador** (nomeado) | escolhe a lealdade | relação com a população −10 |
| **acordo com notáveis** | relação com o centro +30 por 5 anos [A] | 15 × salário × população em milhões; a região não aplica reformas nesse período (escolaridade sem crescimento) |
| **concessão local** | relação com a população +15, permanente | relação com o centro −10. Revogar: relação com a população −25 e agitação +10 por 6 meses |
| **visita oficial** | relação com a população +6 por 6 meses | 20 × salário; no máximo uma por região a cada 2 anos [A] |
| **estado de sítio** | agitação da região −30 de imediato | relação com a população −30; rancor dos grupos da região (+15 grudge nos de voz baixa). Precisa de tropas: a pasta `war.army` tem de ter efetivo no país. Dura 12 meses e é renovável |

**ADM-14 Mudar o modo** é mudar a lei `bureaucracy` pelo parlamento, ou por decreto onde houver. Não é ação direta.

---

## COM: Comércio

**COM-1 Regiões comerciais.** São 25 regiões, definidas no conteúdo (`trade-regions.json`) como grupos das 64 zonas marítimas.
- Uma província costeira pertence à região da sua zona marítima.
- Uma província do interior pertence à região do porto alcançável mais próximo: pela rede ferroviária do dono, quando existe; senão, pela vizinhança, com até 6 saltos [A].
- A associação é recalculada em janeiro. Uma ferrovia nova pode mudar a região comercial de uma província.

**COM-2 Volume da região** (trimestral) = Σ, sobre as províncias da região, do valor adicionado × abertura do dono.
- Abertura pela tarifa: livre 0,35, moderada 0,28, protegida 0,2, fechada 0,03 [A].
- A abertura cai pela metade sob bloqueio.

**COM-3 Força de cada país numa região**, somada sobre todos os países que podem competir nela:

| Fator | Peso |
|---|---|
| **produção competitiva** | 6 × (indústria total do país / maior indústria do mundo) × (1 + tecnologia industrial relativa) |
| **presença** | 10 × fração do valor adicionado da região que está em províncias do país |
| **frota mercante e portos** | 4 × (navios do país / maior frota) + 1 por porto desenvolvido do país na região |
| **tratados** | 3 por união aduaneira ou nação mais favorecida com donos de províncias da região (até 6); 2 por porto de tratado na região |
| **controle do mar** | 3 se tem a maior marinha presente nas zonas da região |
| **alavancas** | subsídio +3, prêmio de exportação +1,5, companhia com carta régia +2 crescendo até +6 em 5 anos, empréstimo a dono na região +2 por 1.000 até +6, estação de carvão na região +1,5 |
| **tarifas dos donos da região contra estrangeiros** | × (1 − 0,25 × nível médio de tarifa ponderado pelo valor adicionado) |
| **guerra tarifária** com um dono da região | −50% da força nas províncias dele |

Participação = força / Σ forças. Só competem países com força ≥ 0,5 [A]; os demais somam-se em "outros".

**COM-4 Renda comercial** = participação × volume × margem.
- A margem é 6% em 1840 e cai até 4% em 1900 (frete, telégrafo) [A].
- Entra no orçamento como "comércio", ao lado das tarifas que já existem.

**COM-5 Domínio.** Participação ≥ 50% [A] dá três coisas:
- **preço preferencial:** +5% na renda comercial da região;
- **influência:** +10 de aceitação diplomática com os donos da região;
- **pontuação:** conta para a ambição Comercial.

**COM-6 Alavancas** (pasta `finance.trade`):

| Alavanca | Custo | Efeito e risco |
|---|---|---|
| **subsidiar linha** para uma região | 0,6 × salário × 10, por mês [A] | +3 de força. No máximo 1 por região |
| **prêmio de exportação** | 0,4 × salário × 10, por mês | +1,5 de força. A cada ano, 25% [A] de chance de o dominante retaliar com uma guerra tarifária |
| **empréstimo** a um país | sai do tesouro | Juros pela tarifa de risco do devedor. Dá força na região dele e +10 de influência. **Calote:** chance anual = 5% × (dívida/receita do devedor)/12 [A]. No calote, o credor perde o principal, ganha um CB "cobrança" e uma pauta "controle financeiro" |
| **companhia com carta régia** para uma região | capital 15 × salário × 10 | Força crescente. **Falência:** chance anual de 8% [A], menor com estabilidade alta. Na falência, o capital vira dívida do Estado e a companhia some. **Revolta** colonial, se a região é colonial, aumenta a agitação ali |
| **estação de carvão** | a obra que já existe (pasta `navy.coaling`) | +1,5 de força na região da obra |

**COM-7 Tarifa e guerra tarifária.**
- A tarifa nacional é a lei `tariff`, que já existe (pasta `finance.tariff`).
- **Guerra tarifária** contra um país (`trade.tariffWar`):
  - relação −20;
  - força recíproca −50% nas regiões um do outro;
  - termina por acordo, ou depois de 3 anos com nova escolha [A].
  - A IA retalia quando perde mais de 10% da sua renda comercial.

**COM-8 Eventos fixos:**

| Evento | Efeito |
|---|---|
| **Canal de Suez** (quando o Egito ou o seu suserano tem tecnologia de engenharia, e não antes de 1865) | as regiões do Índico e da China ganham força +2 para países europeus com marinha |
| **Telégrafo submarino** (1866) | margem −0,5 ponto percentual |
| **Navio frigorífico** (1877) | volume do Rio da Prata +30% |
| **Canal do Panamá** (1914, quando os EUA têm a tecnologia) | Caribe e Pacífico Leste somam força |

---

## AMB: Ambição

**AMB-1 Forma.** Ambição = dono + campo + região + variante (`gain` ou `keep`) + pretexto opcional (`dynastic`, `religious`, `ideological` ou `ethnic`).
- Não tem prazo.
- Guarda: quando começou, o progresso dos últimos anos e o estado (`active`, `achieved`, `failed`, `abandoned`, `renounced`, `neutralized`).

**AMB-2 Escalas de região:**
- região subnacional;
- área de nação (núcleos de uma nação formável);
- área histórica nomeada (no conteúdo);
- mar (uma região comercial vista pelas zonas marítimas);
- região comercial;
- continente;
- liga (só para Ascensão).

**AMB-3 Campos e medidas** (progresso = medida / meta, com teto 1,2):

| Campo | Escalas | Medida | Meta [A] |
|---|---|---|---|
| Territorial `gain` | subnacional, nação, área nomeada | fração das províncias da área que o país controla | 0,8 |
| Territorial `keep` | idem | fração mantida das que possuía ao declarar | 1,0 (falha abaixo de 0,6) |
| Influência | subnacional, área, continente | fração dos países da área, ponderada pelo poder, em aliança, garantia, esfera ou dependência do dono | 0,5 |
| Comercial | região comercial | participação | 0,5 |
| Colonial | continente, área nomeada | províncias coloniais do dono na área / (as do dono + as sem Estado + as de outros na área) | 0,5 |
| Naval | mar | força naval do dono nas zonas / maior força de outro país nessas zonas | 1,0 (supremacia) |
| Ascensão | liga | pontuação de liga / corte de promoção da liga acima | 1,0 (e sobe de fato) |

**AMB-4 Termômetro.** Rivais = outros países com o mesmo campo numa região que se sobrepõe.
- Todos aparecem na mesma escala.
- As faixas são: *avançando*, *em risco* (algum rival ≥ 0,9 ou progresso parado há 2 anos) e *perdida* (AMB-10).

**AMB-5 Sucesso.** Progresso ≥ 1 em dois janeiros seguidos (Ascensão: subir de liga):
- a ambição é *cumprida*;
- dá um bônus permanente do campo (AMB-6), +1 em "ambições cumpridas" na liga (vale por 40 anos [A]) e prestígio +10;
- uma Territorial cumprida vira automaticamente `keep` gratuita sobre a mesma área por 20 anos [A].

**AMB-6 Bônus de sucesso** [A]:

| Campo | Bônus |
|---|---|
| Territorial | núcleos nas províncias da área depois de 10 anos |
| Influência | +15 de aceitação com os países da área |
| Comercial | +10% de renda comercial na região enquanto domina |
| Colonial | +20% de renda colonial na área |
| Naval | +2 de força comercial nas regiões do mar, e bloqueio mais eficaz |
| Ascensão | prestígio +20 |

**AMB-7 Capacidade e custo:**
- **Capacidade gratuita:** liga mundial 2, regional 1, demais 1.
- **Acima dela,** cada ambição adicional custa:

| Ambição adicional | Por mês | Estabilidade por ano |
|---|---|---|
| a 1ª além da capacidade | 0,5 × salário × 10 | −1 |
| a 2ª | ×2 | −2 |
| a 3ª | ×4 | −4 |

- **Fora do alcance da liga,** a ambição não usa capacidade gratuita e custa em dobro. Alcance: a mundial alcança tudo; a regional, o próprio continente; as demais, o próprio continente e só regiões vizinhas. (muda a visão: nada é proibido, só mais caro)

**AMB-8 Declarar e abandonar.**
- O jogador declara a partir da tabela (AMB-12) e pode ter várias ambições ao mesmo tempo.
- **Abandonar** custa prestígio −5 e bloqueia o campo naquela região por 5 anos [A].
- A **revisão anual** (janeiro) é feita pelo Conselho de ministros: abandona ambições sem esperança e declara uma da tabela quando há capacidade gratuita.

**AMB-9 Rivalidade.**
- **Intensidade** entre A e B = 100 × min(progresso de A, progresso de B) × amortecimento.
- **Amortecimento** ×0,5 para cada condição: relação > 50, mesma família de cultura, sem fronteira [A].
- **Efeitos por mês:** relação −intensidade/40; aceitação diplomática −intensidade/4 para pedidos entre os dois.
- **Na IA,** a rivalidade entra como motivo de guerra e de convocação de congresso (CON-6).
- **Rivais de um país** são aqueles com intensidade ≥ 20 [A]. Isso substitui a rivalidade declarada (`rivals.ts`): os efeitos atuais de rival (vitória vale mais, exigência custa menos infâmia, rivais comuns se aproximam) passam a usar esta lista.

**AMB-10 Fracasso.** Uma ambição fracassa:
- **(a) posição perdida:** um rival cumpriu a ambição e o dono está abaixo de 0,5 por 3 janeiros seguidos [A];
- **(b) Territorial `keep`:** abaixo de 0,6;
- **(c) renúncia imposta** por paz ou congresso.

**AMB-11 Dano do fracasso:**

| Dano | Valor |
|---|---|
| Estabilidade | −8, que se recupera em 5 anos (item "ambições" na estabilidade) |
| Pontuação de liga | −1 por 10 anos |
| Prestígio | −15 (o rival ganha +5) |
| Bloqueio | o campo fica bloqueado naquela região por 10 anos [A] |

- **Esticado** (acima da capacidade), o dano é multiplicado por (1 + ambições acima da capacidade).
- **Crise de governo:** o fracasso pode derrubar o governo. Num regime parlamentar, o gabinete cai se a estabilidade fica abaixo de 20. Num regime de corte, o chefe de governo é trocado. Isso usa as funções que já existem.
- **Revanche:** uma Territorial perdida para alguém põe a área com prioridade alta na tabela daquele país por 30 anos [A].

**AMB-12 Tabela de onde ambicionar** (anual, igual para todos). Para cada campo e região alcançável, a utilidade é:

| Campo | Utilidade |
|---|---|
| Territorial | províncias com núcleo ou cultura do país, vizinhança, fraqueza dos donos, revanche |
| Influência | países menores na área, cultura ou religião em comum, ausência de outra potência dominante |
| Comercial | volume da região × (força do país / maior força) |
| Colonial | terras sem Estado no continente × marinha × tecnologia de medicina tropical |
| Naval | costa no mar × frota relativa × comércio próprio que passa ali |
| Ascensão | quanto falta para o corte de promoção |

- A tabela desconta o custo de capacidade e a força de quem já ocupa a região.
- Mostra as 14 melhores e as 3 primeiras de cada campo.

**AMB-13 Acordo de esferas** (pasta `foreign.spheres`), proposto a um rival, em três formas:
- **renúncia compensada:** um lado larga a ambição e recebe dinheiro, uma província ou um tratado;
- **troca:** cada lado larga uma ambição, com o par escolhido;
- **partilha:** a área é dividida em duas zonas, pela linha leste-oeste ou norte-sul dos centroides, a que mais equilibra o valor. Cada lado fica com uma ambição sobre a sua zona e a rivalidade naquela área acaba.

**Aceitação:** S = 50 + valor do que ganha − valor do que perde (valor de uma ambição = 30 × utilidade relativa + 20 × progresso) + relação/4. Limiar T = 50 [A].

**Ao assinar:**
- as ambições largadas encerram como *renunciadas*, sem fracasso;
- relação +20;
- ambas ficam bloqueadas por 20 anos.

**AMB-14 Ambições iniciais (1840).** Vêm de `ambitions-1840.json`, convertido das 257 ambições antigas. A Fidelidade Histórica escolhe a histórica ou uma alternativa, como antes. Elementos internos das ambições antigas (reforma, indústria) ficam fora.

**AMB-15 Disposição.** Os pesos `expand`, `industrialize`, `reform` e `riskTolerance` do conteúdo passam a ser a **disposição** do país (`disposition`). `align` e `contain` passam a ser calculados:
- **contain** = os rivais (AMB-9);
- **align** = os países com rivais em comum ou com ambições compatíveis (a mesma região com campos que não conflitam, por exemplo Comercial e Influência de países diferentes).

**AMB-16 Interesses.** Os interesses regionais declarados deixam de existir como declaração. Os interesses de um país passam a ser as regiões das suas ambições ativas (todas as regiões subnacionais tocadas), mais as que ele possui. Quem usava os interesses (assento, esferas, colonização) passa a ler isso.

---

## LIG: Liga

**LIG-1 Ligas:**
- **mundial:** `great_power`;
- **regional** (`secondary`), uma por continente;
- **demais** (`minor`).

O continente de um país é o da capital (`areaOfState`).

**LIG-2 Pontuação** (janeiro): média geométrica de seis notas, com piso 15 em cada uma [A]:
- economia (PIB e indústria);
- comércio (renda comercial);
- força militar (exército e marinha);
- influência;
- ambições cumpridas (as que valem: 15 × n, até 100);
- estabilidade.

Pesos [A]: economia 0,25, comércio 0,12, militar 0,25, influência 0,15, ambições 0,08, estabilidade 0,15.
- **Participação** = pontuação do país / soma das pontuações dos 30 maiores (relativa, ver LIG-3).
- **Penalidades** (fracassos, omissão no Concerto) subtraem pontos [A].

**LIG-3 Cortes** (fração da soma) [A]:

| Liga | Promoção | Permanência |
|---|---|---|
| mundial | 6,5% | 5,0% |
| regional | 8% da soma do continente | 5% da soma do continente |

- Quem fica abaixo da permanência por 2 janeiros seguidos cai [I].
- Com estabilidade abaixo de 0, a permanência sobe 1 ponto [A].

**LIG-4 Prova de mérito** (só para entrar na mundial; vale por 10 anos [A]):
- **(1) vitória com mérito:** numa guerra contra um membro da mundial que termina com a vitória do lado do candidato, o candidato precisa ter sido:
  - líder ou dono de pelo menos 40% [A] do mérito do seu lado (tropas em contato com o inimigo, mês a mês);
  - e o membro derrotado precisa ter engajado pelo menos 30% [A] do próprio exército;
- **(2) tratado entre iguais:** aliança ou pacto defensivo com um membro da mundial, sendo a força militar do candidato pelo menos 0,5 da do parceiro;
- **(3) domínio do continente:** ser o 1º da liga regional e acima do corte de promoção da mundial por 5 janeiros seguidos [A].

**LIG-5 Promoção:** passou do corte e tem prova → sobe em janeiro. Na regional, basta o corte.

**LIG-6 O que cada liga dá:**
- capacidade de ambições (AMB-7);
- alcance (AMB-7);
- assento e voto nos congressos (CON);
- proteção mais barata para as demais: garantia e neutralidade com +10 de aceitação [A].

**LIG-7 Campeonato.** A tabela de cada liga fica guardada a cada janeiro, com posição, pontuação, variação e zona. Aparece no Balanço do ano e na tela Potências.

**LIG-8 Ligas iniciais:** em 1840, as do conteúdo. A mundial são as cinco da Pentarquia; o Império Otomano é regional na Europa.

---

## CON: Congressos

**CON-1 Nível:**
- **mundial** se uma parte é membro da mundial, ou se algum membro da mundial tem ambição na região disputada;
- **regional** nos demais casos, no continente da região.

**CON-2 Assento:**
- as partes (um vassalo pelo suserano);
- no mundial, os membros da mundial com ambição na região;
- no regional, a liga regional do continente e os membros da mundial com ambição na região.

**CON-3 Voto:**
- só votam os membros da liga do nível (no regional, também os membros da mundial sentados);
- as partes que não são da liga têm voz: propõem, negociam nos corredores e aceitam ou recusam o resultado;
- **peso** = pontuação de liga × (1,25 se tem ambição na região) [A].

**CON-4 Veto vital:** um membro da mundial veta só a proposta que prejudica a sua ambição naquela região, isto é, que lhe toma províncias da área, partilha ou neutraliza a área, ou lhe impõe renúncia. O julgado nunca veta [I]. Substitui o veto por amizade e as linhas vermelhas.

**CON-5 Decisões novas:**
- **partilha:** acordo de esferas multilateral, entre as ambições presentes na área;
- **renúncia imposta:** a ambição do julgado sobre a área fracassa (AMB-10c);
- **neutralização:** todas as ambições na área encerram como *neutralizadas* (sem fracasso e sem sucesso), e a área fica fechada a ambições por 20 anos [A].

Os tipos atuais continuam.

**CON-6 Convocação.** A vontade de convocar continua. Ganha um motivo novo: rivalidade com intensidade ≥ 50 [A] numa área entre membros da mundial, que gera um congresso sobre a área com partilha e neutralização na mesa. A invariante da infâmia continua [I].

**CON-7 Execução:**
- uma decisão adotada vincula;
- se a parte obrigada recusa e ninguém executa em 12 meses [A], cada membro da mundial que votou sim perde 0,5 de pontuação por 5 anos [A], e a coesão do continente cai 10.

---

## MIN: Ministérios e IA

**MIN-1 Pastas novas:** `foreign.spheres`, `interior.relief`, `interior.localgov`. Começam em `auto`. As existentes continuam.

**MIN-2 Decisão do ministro** (sem LLM), a cada conselho. As opções das pastas novas entram no menu do conselho com o valor do motor:
- **obras e socorro:** onde a miséria e a agitação são maiores;
- **governo local:** trocar quem está desalinhado, acordo em região de notáveis desalinhada, visita onde a relação com a população é mais baixa, sítio só com agitação ≥ 70;
- **comércio:** subsídio onde a ambição Comercial ou a renda pede, empréstimo quando há folga de caixa;
- **esferas:** propor acordo quando um rival domina e a ambição está em risco.

Em todas, o ministro respeita as diretrizes e evita dívida quando o interruptor manda.

**MIN-3 Jogador:**
- decide no lugar do ministro (a decisão aparece como "você");
- veta a decisão anunciada (no mês dela);
- dá diretrizes por pasta.

**MIN-4 Países da IA:** o "ministro" é a heurística, com as mesmas opções e o mesmo valor.

**MIN-5 LLM:**
- **leituras novas:** `ambicoes`, `campeonato`, `governo_local`, `regiao_comercial`, `cestas`;
- **prévia:** `testar_acao`;
- **efeitos novos**, com teto: `province.metric`, `province.works`, `province.relief`, `localgov.party`, `localgov.relation`, `localgov.siege`, `trade.factor` (temporário), `trade.tariffWar`, `trade.default`, `trade.charter.crisis`, `spheres.offer`, `ambition.offer`, `congress.convene`;
- **saem:** `ambition.addMilestone`, `ambition.addAntagonist` e a compilação de ambição em DSL.

---

## O que sai

- Ambições em DSL (marcos, caminho, compilação, marcos impossíveis, ambição livre).
- Rivalidade declarada.
- Interesses declarados.
- Linhas vermelhas.
- `strategy` guardado.
- Ranking de prestígio como critério de liga.
- Veto por amizade.
- Assento por interesse.
- Peso de voto por prestígio.

Saves de versões anteriores não abrem (aviso claro).
