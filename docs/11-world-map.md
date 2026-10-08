# 11 — Mapa mundial

**Status:** aprovado para implementação (2026-10-08). As decisões em § 2 foram tomadas pelo jogador. Nada aqui altera as fases 0–6 já entregues: o mapa mundial é uma nova leva de fases (W1–W7, § 13).

Este documento estende `00-vision.md` a `10-roadmap.md`. Quando conflitar com eles, vale este documento, que é mais recente. Cada conflito tem uma nota "substitui `xx § y`" para ser resolvido no documento original quando a fase correspondente for entregue.

## 1. Por que

As histórias que motivaram o projeto ("China católica", "Malásia colonizando as ilhas") acontecem fora da Europa. Hoje o resto do mundo é o **Exterior** (`03 § 9`): as colônias são números, não terra, e essas histórias não cabem no jogo. 1840 é um ponto de partida excelente para a Ásia: a Guerra do Ópio está em curso, o Sião se equilibra entre impérios, o Japão está fechado à espera dos navios negros e a Revolta Taiping (1850) é, literalmente, uma China cristã que quase deu certo.

## 2. Decisões tomadas

| # | Decisão |
|---|---|
| D1 | **O celular é o alvo principal.** Desempenho, interface e mapa são medidos e aprovados no celular. |
| D2 | **Guerra naval e ultramarina são necessárias.** A projeção de poder é assimétrica e depende de tecnologia: a França pode desembarcar na Coreia em 1840, a Coreia não pode desembarcar na Europa. |
| D3 | **Países atrasados podem alcançar** (caminho do Japão Meiji). |
| D4 | **Mesma cadência de decisão para todos os Estados.** O custo cai porque cada Estado olha só o seu *horizonte*, nunca porque Estados distantes agem menos. Um sultanato reage a uma ameaça britânica no mesmo turno. |
| D5 | **Proteções contra guerra maluca no estilo Victoria 3**: regiões de interesse, escada de escalada, jogada diplomática, apetite de guerra e contrapeso regional. O Brasil não invade o mundo; os EUA põem a América Central na sua esfera antes de pensar em invadi-la. |
| D6 | **A esfera de influência é um protetorado de verdade.** Ela dissuade agressões estrangeiras e tem um modo de mapa próprio. A potência protetora decide se intervém ou não quando o protegido é atacado. |
| D7 | **Colonização restrita por tecnologia**, com uma **árvore de tecnologia** no estilo Paradox substituindo as eras por convergência (`03 § 7`). |
| D8 | **Ordem**: motor com horizonte → mapa em WebGL → esferas, interesses e jogada diplomática → tecnologia e projeção naval → Ásia → Américas → África e Oceania. Cada passo melhora o jogo atual mesmo que o mundo demore. |
| D9 | **O mundo inteiro entra no mapa nesta versão.** Entre uma fase e outra, as regiões ainda não mapeadas continuam no Exterior abstrato (§ 9.3), para que cada fase entregue um jogo completo. |
| D10 | **Estados `tribal` e terras nativas não são jogáveis.** |
| D11 | **A árvore de tecnologia tem pontos de pesquisa** (§ 8.1). O conteúdo da árvore fica a cargo do implementador, dentro das regras deste documento. |
| D12 | **Projeção Miller cilíndrica** (família Mercator, § 10.1). |
| D13 | **Índia: todos os Estados indianos dependem diretamente do Reino Unido**, com níveis de autonomia diferentes (§ 7.7, § 9.4). |

## 3. O que o protótipo mediu

Os detalhes e o modo de reproduzir estão em `tools/world-prototype/README.md` (branch `world-prototype`). Resumo:

| | Hoje | Europa + Ásia | Mundo |
|---|---|---|---|
| Províncias | 635 | ~1.200 | ~2.300 (tamanho por densidade) a ~3.400 (tamanho europeu) |
| Estados | 52 | ~95 | ~240 (um por país moderno; em 1840 seriam ~150 mais terras nativas) |
| ms/turno médio (CPU de servidor) | 19 | 36 | ~160 |
| Pior turno / pior ano | 93 ms / 0,7 s | 250 ms / 1,4 s | 670–790 ms / 3,8–4,2 s |
| Contornos (gzip) | 332 KB | — | 1,2–1,3 MB |
| Arrastar o mapa, celular simulado (SVG) | 33 ms | 33 ms | 51–64 ms |

1. O custo do motor **cresce com o número de Estados, não com o de províncias**. A IA (`aiMonthly`, 45%) e a deriva de relações (`diplomacyMonthly`, 24%) percorrem pares de Estados todo mês. Duas funções triviais somam 31% do tempo: `sortedIds`, em `ctx.liveStates()`, e `ctx.relation`, que monta a chave do par como texto.
2. O motor roda **no celular**, num Web Worker. Um celular intermediário é de 2 a 4 vezes mais lento que a máquina do teste.
3. O SVG com mais de 2.000 províncias trava no celular.

## 4. Motor: horizonte e orçamento de desempenho

### 4.1 Orçamento (substitui A9 em `00 § 2.1` a partir da fase W1)

| Medida | Meta | Onde se mede |
|---|---|---|
| Turno médio, mundo completo | ≤ 40 ms | `pnpm bench:world` (um processo por vez) |
| Pior turno, mundo completo | ≤ 150 ms | `pnpm bench:world` |
| Pior ano, mundo completo | ≤ 1,5 s | `pnpm bench:world` |
| Pior ano no celular | ≤ 5 s | smoke de UI com CPU 4× mais lenta (Playwright/CDP), ano completo em "Avançar 12 meses" |

As três primeiras linhas valem para **um processo por vez**, porque o celular roda o motor em um único worker. O benchmark usa o mundo sintético de `tools/autorun` até haver mapa mundial real. O autorun em 4 processos paralelos (`--world synthetic`) mede cerca de 40% mais, por disputa de núcleos, e serve só de referência.

### 4.2 Horizonte

`ctx.horizon(id): StateId[]` é calculado uma vez por turno. Estados criados no meio do turno entram no turno seguinte; quem lê ignora Estados que morreram. Inclui:

- vizinhos por terra;
- Estados que ele **alcança** por mar (§ 6.1) e Estados que **o** alcançam;
- Estados com quem tem tratado, guerra, esfera ou reivindicação;
- grandes potências com interesse declarado (§ 5.1) na região de qualquer província sua;
- membros de congressos e jogadas diplomáticas abertas em que está envolvido.

Usos:

- `considerWar`, `diplomaticAction` e as coalizões avaliam **só o horizonte**.
- `diplomacyMonthly` só faz a deriva de relações entre pares *em contato* (um está no horizonte do outro). Pares sem contato não mudam e não são gravados: a relação ausente vale 0, como hoje.
- `opportunitiesMonthly` e `nationsYearly`: os laços aninhados em `liveStates()` passam a usar o horizonte ou um índice por região.

### 4.3 Reações imediatas (entram na W3, junto com a jogada diplomática)

Ultimato, jogada diplomática, proposta de esfera, declaração de guerra e desembarque inimigo disparam `reactNow(target)` **no mesmo turno**, fora do calendário escalonado. O alvo pode buscar o protetor, um aliado ou o Concerto, ceder, ou se mobilizar. **[INVARIANTE]** Nenhum Estado espera a sua vez no calendário para reagir a uma ameaça direta.

### 4.4 Correções independentes do mapa (entram na W1 mesmo sem mundo)

- `liveStates()` guardado em cache por `Ctx` e invalidado em `invalidate()`.
- Relações num índice numérico: `stateIndex: Map<StateId, number>` e uma matriz `Float32Array` serializada como hoje, ou chave numérica `i * N + j`. O formato do save não muda: a conversão acontece no carregamento e no salvamento.
- `warsOf` guardado em cache por turno (hoje reordena todas as guerras a cada chamada).
- `rebuildFronts` usa o índice de províncias por dono em vez de varrer o mapa inteiro por par de beligerantes.

**[INVARIANTE]** O determinismo não muda: a ordem de iteração continua por id ordenado e o horizonte é uma lista ordenada.

## 5. Interesses, escalada e proteções

### 5.1 Regiões estratégicas e interesses

- O mapa ganha cerca de 30 **regiões estratégicas** (`regions.json`). Exemplos: Europa Ocidental, Europa Central, Bálcãs, Levante, Pérsia e Golfo, Ásia Central, Índia, Indochina, Insulíndia, China, Japão e Coreia, Sibéria, América do Norte, Caribe, América Central, Prata, Andes, África Ocidental, África Oriental, África Austral, Magrebe, Pacífico.
- Cada Estado tem interesse automático na **própria região** e nas regiões vizinhas por terra.
- Interesses declarados (ação diplomática, custa prestígio, leva de 6 a 12 meses para valer):

| Nível | Interesses declarados |
|---|---|
| Grande potência | 3 + 1 a cada 25 navios de alcance oceânico (máx. 8) |
| Secundária | 1 |
| Menor | 0 |

- **[INVARIANTE]** A IA só considera guerra, esfera, colonização ou reivindicação em regiões de interesse. O jogador pode agir fora delas, com custo: infâmia em dobro e sem apoio do Concerto.

### 5.2 Escada de escalada

`influência → esfera → protetorado → anexação`. Para cada objetivo (garantir um porto, conter um rival, absorver uma nação), a IA escolhe **o degrau mais barato que o cumpre** e só sobe quando o anterior falhou. Guerra de conquista contra um Estado na esfera de outra grande potência é sempre o último degrau.

### 5.3 Jogada diplomática (antes de toda guerra ofensiva entre Estados soberanos)

1. **Exigência**: o agressor declara o objetivo (província, esfera, porto, reforma, indenização) e um prazo de 3 meses.
2. **Apoio**: Estados com interesse na região escolhem um lado. O protetor da vítima (§ 7) **decide aqui**.
3. **Desfecho**: o alvo cede (paz sem guerra, com o objetivo aplicado), o agressor recua (perde prestígio) ou há acordo parcial. Só se ninguém ceder vem a guerra, com os lados já formados.

A maioria das jogadas deve terminar sem tiros. O autorun mede isso (§ 12). Guerras civis, revoltas e expedições punitivas contra Estados sem tratado com ninguém não passam por jogada. A jogada substitui o "ultimato" atual das linhas vermelhas (`03 § 6.5`) e conversa com os congressos: uma jogada que envolve várias grandes potências pode virar congresso.

### 5.4 Apetite de guerra

- Uma guerra ofensiva por vez para a IA (grandes potências: duas, se uma for colonial).
- Pausa de 24 meses após uma paz como agressor.
- A exaustão e a infâmia por região reduzem o apetite. A infâmia é contada por região estratégica e decai mais rápido longe da Europa, mas pesa nas relações com as grandes potências interessadas naquela região.

### 5.5 Contrapeso regional

Quando um Estado passa de 35% das províncias de uma região (ou de 50% das províncias com dono, onde há terras nativas), as grandes potências com interesse nela ganham motivo de contenção e tendem a garantir, pôr na esfera ou apoiar os vizinhos. É o Reino Unido contra os EUA na América Latina, e a Rússia contra o Reino Unido na Ásia Central.

## 6. Projeção de poder

### 6.1 Alcance naval (substitui `ctx.reachable`)

`A` alcança `B` quando é vizinho por terra **ou** quando existe rota marítima de uma zona costeira de `A` até uma zona costeira de `B` cujo custo cabe no alcance de `A`:

- **custo da rota** = soma da distância das zonas; cada zona com base amiga no caminho zera o acumulado;
- **base amiga** = porto próprio, colônia, porto de concessão, aliado com acesso militar, ou Estado na própria esfera;
- **alcance** = função da tecnologia naval (§ 8): costeiro com vela, oceânico com vela, e com vapor e estações de carvão mais adiante;
- **capacidade de transporte** = navios × tecnologia. Limita o tamanho de um desembarque.

O alcance é calculado por Estado uma vez por ano, em janeiro, e quando uma base muda de dono. É o que alimenta o horizonte (§ 4.2).

### 6.2 Controle do mar

Cada zona marítima tem **controle** por Estado, proporcional à força naval presente (navios × qualidade × tecnologia). Para desembarcar é preciso que o inimigo não tenha superioridade na zona de destino nem nas zonas da rota sem base. O bloqueio passa a ser por zona. As batalhas navais continuam abstratas: resolução mensal por zona contestada, no mesmo estilo das frentes.

### 6.3 Guerra ultramarina

- **Frente expedicionária**: um desembarque cria uma frente na província costeira de destino. O suprimento cai com a distância até a base mais próxima.
- **Atrito tropical** pesado para tropas de fora da região, até a tecnologia *Quinino* (§ 8). Na África e na Insulíndia, depois também a *Medicina tropical*.
- **Diferença de doutrina** (linha, raiada, retrocarga, moderna) entra como multiplicador de combate. O defensor em casa mantém o bônus de terreno e de moral.
- **Objetivos limitados por padrão** quando uma grande potência ataca um Estado não ocidental: tratado desigual, porto de concessão, indenização, abertura comercial, protetorado. Anexação total só depois de protetorado ou com o placar alto e a capital ocupada, como já existe na mesa de paz.

## 7. Esferas de influência como protetorado

Substitui o que existe hoje (`sphereOf` + tratado `sphere`, que só afeta investimentos e integração).

### 7.1 Influência

Cada grande potência tem **influência** de 0 a 100 sobre cada Estado no seu horizonte (só em regiões de interesse). A influência sobe com comércio, investimento, subsídios, apoio em jogadas e congressos, missões, casamentos e presença naval na zona. Decai sem manutenção. Duas potências podem disputar o mesmo Estado.

**Capacidade de esfera** de cada potência: soma do tamanho dos protegidos ≤ prestígio/10 + navios oceânicos/10 **[AJUSTÁVEL]**. Isso limita quantos Estados cabem numa esfera.

### 7.2 Entrar na esfera

Com influência ≥ 60 e sem outra potência acima de 40, a potência propõe esfera (ação diplomática, audiência ou jogada diplomática). O protegido aceita se a proteção vale mais do que perde: ameaça vizinha, relações, governo e a ambição dele.

### 7.3 Efeitos

**Para o protegido:**
- **Dissuasão.** Qualquer Estado que avalie guerra ou jogada contra o protegido soma a força do protetor ao lado defensor, ponderada pela credibilidade do protetor (§ 7.4). Na prática, Estados fracos param de ser alvo fácil.
- Não pode se aliar a rivais do protetor nem declarar guerra ofensiva sem o aval dele.
- Investimento e empréstimos do protetor com preferência; tarifa preferencial.
- Pode sair da esfera: o que ganha força com nacionalismo, influência rival ou protetor fraco. Sair dispara jogada diplomática do protetor ou ruptura de relações.

**Para o protetor:**
- Prestígio, renda comercial, acesso militar e base naval no protegido.
- O protegido apoia o protetor em congressos.

### 7.4 Ataque ao protegido: o protetor decide

Uma jogada ou guerra contra um protegido abre uma decisão para o protetor. Para o jogador, é um evento com escolha; para a IA, um cálculo de utilidade.

| Escolha | Efeito |
|---|---|
| **Intervir** | Entra como defensor principal. Credibilidade +10. |
| **Mediar** | Convoca congresso ou mediação. O agressor recebe uma oferta de acordo parcial. |
| **Apoio material** | Subsídio e armas ao protegido, sem entrar na guerra. Credibilidade +0. |
| **Abandonar** | Credibilidade −25 e prestígio −15. O protegido sai da esfera, e os outros protegidos dessa potência ficam mais propensos a sair. |

A **credibilidade** (0–100 por potência) é o que torna a dissuasão real: uma potência que abandona protegidos protege pouco no futuro.

### 7.5 Protetorado

É o degrau seguinte, sobretudo colonial, e um dos níveis de dependência (§ 7.7). O protetor controla as relações exteriores, o protegido mantém o governo interno, e dá para integrar (`integration.ts`) depois de 10 anos de estabilidade. No mapa, aparece como vassalo com hachura.

### 7.6 Modo de mapa "Esferas"

- Cor da potência protetora em tom claro.
- Disputa de influência em listras.
- Protetorados em hachura.
- Ao tocar num Estado: influência das potências (barras), credibilidade do protetor e tratados.

### 7.7 Dependências e níveis de autonomia

Uma **dependência** é um Estado subordinado a um suserano (`overlord`) com um **nível de autonomia**. Serve para a Índia (§ 9.4) e para os casos parecidos do período: Egito sob os otomanos, Tunísia e Marrocos sob a França, Bukhara e Khiva sob a Rússia (1868–1873), Canadá e Austrália como domínios.

| Nível | Governo interno | Política externa e guerra | Exército | Para o suserano | Exemplos |
|---|---|---|---|---|---|
| **Domínio** | próprio, com parlamento | do suserano; participa das guerras por decisão própria | próprio | prestígio, comércio | Canadá (1867), Austrália (1901) |
| **Companhia** | delegado a uma companhia comercial | expande sozinha, só dentro das regiões de interesse do suserano; não declara guerra a Estados soberanos fora delas sem aval | próprio (sipaios) | dividendos (parte da renda) e prestígio | Companhia das Índias Orientais |
| **Principado protegido** | próprio (o príncipe), sob um **residente** do suserano | do suserano | pequeno, mais tropas subsidiárias pagas ao suserano | tributo | Hyderabad, Mysore, Travancore, Oudh |
| **Protetorado** | próprio | do suserano | próprio, limitado | tributo e bases | Tunísia (1881), Egito de fato (1882) |

- **Mudar o nível** é decisão do suserano. Reduzir a autonomia (anexar um principado "por lapso" ou por má administração, a Coroa assumir a Companhia) aumenta a agitação e o risco de revolta em **todas** as dependências da mesma região. Aumentar a autonomia (conceder domínio) reduz a agitação e o controle.
- **Satisfação** (0–100) de cada dependência: cai com tributo alto, anexações vizinhas, reformas impostas e cultura ou religião desrespeitadas; sobe com autonomia, prosperidade e prestígio do suserano. Com satisfação baixa, a dependência pode buscar outro protetor, recusar tributo ou se rebelar, junto com as vizinhas insatisfeitas.
- Na IA, a dependência age com a mesma cadência de todo mundo (D4), mas suas ações ficam dentro do que o nível permite.
- No modo de mapa "Esferas", as dependências aparecem na cor do suserano em tons por nível de autonomia: quanto mais autônoma, mais clara.

## 8. Árvore de tecnologia (substitui `03 § 7`)

### 8.1 Forma

- **Três ramos**:
  - Produção (indústria, ferrovias, química, eletricidade);
  - Militar e naval (doutrinas, artilharia, vapor, encouraçados);
  - Sociedade e Estado (administração, educação, medicina, imprensa, colonização).
- **De 60 a 80 tecnologias** entre 1840 e 1914, distribuídas nas cinco eras atuais. Cada tecnologia tem **ano-base**, pré-requisitos, custo e efeitos concretos: libera investimento, doutrina, decisão, reforma, alcance naval ou colonização.
- **Pontos de pesquisa**: um único número por Estado, mostrado na barra do Estado, que se divide igualmente entre os três ramos. Cada ramo pesquisa uma tecnologia de cada vez.

  `pontos/mês = população alfabetizada (milhões) × 0,5 + indústria total × 0,3 + universidades (investimento novo) × 2 + prioridade de educação (0/1/2) × 10% + bônus de governo (reformas de imprensa e educação)` **[AJUSTÁVEL]**

  Alavancas do jogador: prioridade de educação, investimentos em universidades e escolas, e reformas. O Diretor pode conceder pontos ou concluir uma tecnologia como efeito de evento (cientista estrangeiro, missão ao exterior, espionagem industrial). A IA usa as mesmas regras.
- **Custo** = base × (1 + max(0, ano-base − ano atual)/10), para quem tenta pular à frente da época, × **desconto de difusão** = 1 − 0,6 × (fração de Estados no horizonte que já conhecem a tecnologia, ponderada pelo contato). Quem está atrasado e em contato pesquisa barato. É a vantagem do atraso, que já existe hoje como `catchup`, só que agora explícita.
- **Interface** (P6, sem planilha): o jogador escolhe a próxima tecnologia de cada ramo ou deixa em **automático** (padrão), em que a IA escolhe pelas prioridades. Uma tela por ramo, com cartões e o que cada tecnologia libera em uma linha.

### 8.2 Tecnologias que travam a expansão (exemplos; lista completa no conteúdo da fase W4)

| Tecnologia | Ano-base | Libera |
|---|---|---|
| Navegação oceânica a vela | — (início) | alcance oceânico limitado; feitorias costeiras |
| Navio a vapor fluvial | 1840 | subir rios (interior da China, Níger, Congo) |
| Quinino | 1850 | colonizar o interior tropical; reduz o atrito tropical em 60% |
| Navio a vapor oceânico + estações de carvão | 1855 | alcance pela rede de bases; transporte ×2 |
| Telégrafo submarino | 1866 | reação a ameaças coloniais sem atraso; influência à distância +50% |
| Fuzil de retrocarga | 1865 | doutrina `breech` |
| Medicina tropical | 1880 | colonizar a África equatorial; atrito tropical quase nulo |
| Metralhadora | 1885 | grande vantagem contra exércitos de doutrina inferior |
| Encouraçado / dreadnought | 1860 / 1906 | controle do mar |

**Migração:** `st.tech[area]` continua existindo como *nível derivado* (1 + tecnologias concluídas no ramo / tecnologias por era), para que fórmulas que dependem dele (indústria máxima, doutrina, qualidade) não precisem ser reescritas de uma vez.

### 8.3 Isolamento, abertura e modernização (Japão, China, Coreia, Sião, Otomanos)

- **Isolamento** (decisão de Estado; Japão e Coreia começam nele): difusão ×0,2, estabilidade +10, comércio e influência estrangeira mínimos.
- **Abertura**: por decisão ou imposta por tratado desigual. Difusão normal.
- **Choque externo** (navios negros, derrota para potência estrangeira, tratado desigual): +pressão por modernização. Libera a decisão **Modernização**:
  - missões ao exterior;
  - conselheiros estrangeiros;
  - compra de navios e fuzis, que dá qualidade imediata e cria dívida e influência do vendedor;
  - arsenais.

  O custo político é real: o movimento conservador cresce, há risco de guerra civil (Boshin, Taiping) e a legitimidade cai até os resultados aparecerem.
- O Diretor (`04`) ganha material para propostas aqui.

## 9. Colonização e terras nativas

### 9.1 Quem é dono do quê em 1840

- **Estados plenos**: impérios e reinos com governo central (Qing, Tokugawa, Joseon, Sião, Birmânia, Vietnã, Império Sikh, Afeganistão, Bukhara, Khiva, Kokand, Etiópia, Sokoto, Ashanti, Daomé, Zulu, Merina, Omã-Zanzibar, EUA, México, Brasil, Confederação Argentina, Peru, Bolívia, Chile, Gran Colombia sucessoras, Haiti…).
- **Estados de tier `tribal`**: grandes confederações sem Estado burocrático (Comanche, Lakota, Mapuche, Tuaregue, clãs somalis, Ndebele). Simplificados: sem economia detalhada nem parlamento; guerra, tratados e esfera, sim. Não jogáveis na primeira versão.
- **Terras nativas**: províncias com população nativa e sem Estado. O dono técnico é o pseudo-Estado `NAT_<região>`, um por região estratégica, que nunca ataca, não faz diplomacia e resiste à ocupação. **[INVARIANTE]** Toda província tem dono; as terras nativas só são "de ninguém" para efeito de colonização.

### 9.2 Colonizar

- **Ação "Estabelecer colônia"** numa terra nativa vizinha a província própria ou alcançável por mar (§ 6.1), em região de interesse:
  - exige a tecnologia do terreno (costa: vela; interior tropical: Quinino; equatorial: Medicina tropical; rios: vapor fluvial);
  - custa tesouro e leva de 12 a 36 meses;
  - **resistência nativa**: chance de revolta proporcional à população nativa, menor com tecnologia e guarnição.
- Gera infâmia pequena, contada só na região e só para as potências com interesse nela.
- Colônias novas começam com desenvolvimento baixo, agitação alta e núcleo só depois de 25 anos.
- **Choque de reivindicações** entre colonizadores na mesma região → jogada diplomática ou congresso (Berlim 1884, Fashoda 1898 como eventos-semente).

### 9.3 Transição do Exterior

Todas as regiões entram no mapa nesta versão (D9). Enquanto uma região ainda não tiver entrado, ela continua no Exterior abstrato (`03 § 9`). Quando entra (fases W5–W7), as colônias abstratas daquela região viram províncias do dono, e as potências externas daquela região viram Estados. Os saves antigos migram: a colônia abstrata vira a província de maior valor da região correspondente.

### 9.4 Índia em 1840

Três modelos possíveis:

| | A. Companhia como vassalo do Reino Unido | B. Províncias direto do Reino Unido | C. Mosaico de principados |
|---|---|---|---|
| Como fica | A Companhia (`EIC`) é um Estado vassalo do Reino Unido, com exército de sipaios, renda e IA próprios. Bengala, Madras, Bombaim e o Doab são dela. | O Reino Unido é dono de toda a Índia britânica; os principados são províncias com agitação. | Cerca de 20 Estados: a Companhia, Hyderabad, Mysore, Travancore, Oudh, Gwalior, Indore, Baroda, Rajputana (agregado), Sindh, o Império Sikh, Nepal… |
| História | Fiel: a Companhia conquista sozinha (Sindh 1843, Punjab 1849, Oudh 1856) e a Coroa assume depois de 1857. | Simplifica demais: perde a política dos principados e a anexação por "lapso". | Fiel, desde que haja um poder britânico central (sem ele, a Índia vira um tabuleiro aberto a qualquer potência). |
| Revolta de 1857 | Natural: sipaios e príncipes contra a Companhia; o desfecho decide entre a Coroa assumir, a Companhia sobreviver ou Estados indianos independentes. | Vira mais uma revolta separatista dentro do Reino Unido. | Natural: coalizão de príncipes descontentes. |
| Jogando como Reino Unido | A Índia age sozinha; o jogador influencia por decisões e pode integrá-la depois de 1857. Sem microgestão. | Controle total; muito território para administrar. | Muita diplomacia regional. |
| Equilíbrio | Bom: a Companhia conta como vassalo e não infla o Reino Unido no critério A3. | Ruim: o Reino Unido ganha cerca de 100 províncias de uma vez, e o contrapeso regional (§ 5.5) não tem a quem proteger dentro da Índia. | Bom. |
| Desempenho e conteúdo | +1 Estado; conteúdo moderado. | Nenhum Estado a mais; pouco conteúdo. | +20 Estados (o horizonte segura o custo); muito conteúdo. |

**Decisão (D13): todos os Estados indianos dependem diretamente do Reino Unido, cada um com seu nível de autonomia (§ 7.7).**

- **Companhia das Índias Orientais** (`EIC`), nível *companhia*: dona de Bengala, Madras, Bombaim e do Doab. Exército de sipaios próprio; expande sozinha dentro da região "Índia" (Sindh 1843, Punjab 1849, Oudh 1856 como possibilidades, não datas).
- **Principados**, nível *principado protegido*, cada um dependente direto do Reino Unido: Hyderabad, Mysore, Travancore, Oudh, Gwalior, Indore, Baroda e Rajputana (agregado).
- **Anexação "por lapso"**: quando um príncipe morre sem herdeiro direto, o Reino Unido (ou a IA britânica) pode reduzir o principado a território da Companhia, à custa de satisfação em todas as dependências indianas.
- **Revolta de 1857**: cadeia de eventos condicionada à satisfação dos sipaios e dos príncipes, não uma data. Desfechos possíveis: a Coroa assume a Companhia (a Companhia vira administração direta), a Companhia sobrevive reformada, ou Estados indianos se tornam independentes.
- **Ficam independentes em 1840**, como na história: o Império Sikh, Sindh, Nepal e o Afeganistão. Podem virar dependências por guerra ou tratado.

Para o jogador britânico: a Índia se move sozinha, sem microgestão. Ele age por decisões (nível de autonomia, tributo, anexação, reformas) e pela satisfação das dependências.

## 10. Mapa e interface no celular

### 10.1 Projeção

Comparação para um mapa de jogo no celular:

| | Mercator | Miller | Robinson / Natural Earth | Equal Earth |
|---|---|---|---|---|
| Formato | retângulo | retângulo | oval | oval |
| Rolagem infinita na horizontal (o Pacífico contínuo) | sim | sim | não | não |
| Formas locais | exatas | quase | razoáveis | distorcidas nas bordas |
| Áreas em latitude alta | muito infladas (Sibéria, Canadá, Escandinávia ~2–4×) | infladas (~1,5–2,5×) | pouco | exatas |
| Familiaridade | máxima (mapas da web) | alta (EU4, Victoria 2) | alta (atlas) | baixa |

**Escolha (D12): Miller cilíndrica**, recortada em ~72°N e ~56°S. Tem a cara de Mercator (o retângulo familiar dos jogos da Paradox e dos mapas da web) e permite **rolar na horizontal sem fim**, de modo que a rota EUA–Japão atravessa o Pacífico na tela. Ao mesmo tempo, infla menos que o Mercator a Rússia, a Escandinávia e o Canadá, que já são grandes no jogo. Províncias pequenas em regiões densas (Java, Índia, Caribe) ficam pequenas em qualquer projeção; isso se resolve com nível de detalhe e zoom. A Europa muda de aparência em relação ao mapa cônico de hoje; a W2 confere o checklist histórico de `02 § 7` na nova projeção.

### 10.2 Render e interface

- **Render em WebGL**: polígonos triangulados na build (earcut). A cor vem de um buffer por província, então recolorir custa uma escrita de buffer. Fronteiras em linhas pré-calculadas; rótulos em Canvas 2D por cima. A biblioteca (WebGL puro, regl ou PixiJS) é decidida num *spike* no começo da W2 e registrada em `DECISIONS.md`.
- **Nível de detalhe**: ao afastar o zoom, desenhar Estados fundidos (geometria pré-fundida na build); ao aproximar, províncias. A geometria detalhada é carregada **por região** e sob demanda.
- **Novos modos de mapa**: Esferas (§ 7.6), Interesses, Tecnologia (nível relativo), Alcance naval (o que o jogador alcança e de onde vem a ameaça).
- **Metas** (celular simulado, CPU 4× mais lenta, Playwright): arrastar e dar zoom a ≥ 50 qps; trocar o modo de mapa ≤ 50 ms; primeira pintura ≤ 300 ms.

## 11. Diretor e LLM

- O briefing (`04 § 5`) passa a ter **foco regional**: resumo detalhado das regiões de interesse do jogador e da região da ambição; o resto do mundo em uma linha por grande potência. O teto de 2.500 tokens do resumo do mundo continua valendo.
- Novos temas de proposta: `modernization`, `colonial`, `sphere`, `isolation`.
- A meta de custo A10 é revista quando houver partida mundial gravada, com o mesmo método do autorun com `--llm recorded`.

## 12. Critérios novos

**Automáticos** (autorun, mundo completo, 20 seeds, sem jogador):

| ID | Critério |
|---|---|
| W-A1 | Desempenho dentro de § 4.1. |
| W-A2 | Nenhum Estado conquista províncias fora das suas regiões de interesse, salvo herança, integração ou congresso. |
| W-A3 | Guerras intercontinentais ofensivas só de Estados com alcance naval até o alvo. |
| W-A4 | ≥ 60% das jogadas diplomáticas terminam sem guerra. |
| W-A5 | Nenhum Estado não europeu termina 1914 com mais de 25% das províncias da sua região sem ter grande potência como protetor ou rival ativo, para não ter um Brasil que engole a América do Sul sem resistência. |
| W-A6 | Em ≥ 50% das execuções, ao menos um Estado não europeu chega à era tecnológica das grandes potências até 1900 (o caminho do Japão existe). Em nenhuma isso acontece sem abertura. |
| W-A7 | Em ≥ 80% das execuções, a África equatorial tem < 20% das províncias colonizadas antes de 1870 e > 50% depois de 1900 (a tecnologia trava e depois libera). |
| W-A8 | Estados na esfera de uma grande potência sofrem ≥ 50% menos guerras ofensivas contra si do que Estados equivalentes fora de esfera. |

**Playtests roteirizados:**

| ID | Roteiro | Aceitação |
|---|---|---|
| W-B1 | **"Sião independente."** Sobreviver entre o Reino Unido e a França até 1900 sem perder a capital. | Possível com esferas, concessões e modernização; difícil sem elas. |
| W-B2 | **"Meiji."** Japão, ambição "potência industrial até 1900". | Abertura, choque, modernização e guerra civil aparecem como caminho; o Diretor oferece oportunidades ancoradas nisso. |
| W-B3 | **"Taiping vitorioso."** Jogar como o movimento ou a dinastia. | A China cristã é alcançável e as potências reagem (esfera, intervenção, apoio). |
| W-B4 | **"Mapa de esferas."** Jogar 30 anos como Reino Unido. | O modo Esferas conta a história do Grande Jogo sem abrir nenhuma tela de números. |
| W-B5 | **"Celular."** Uma sessão de 20 anos no celular. | Sem travamentos perceptíveis no mapa; "Avançar 12 meses" ≤ 5 s. |

## 13. Fases

Cada fase termina com `pnpm test` verde, autorun dentro das metas aplicáveis e os critérios de "pronto quando" verificados.

| Fase | Conteúdo | Pronto quando |
|---|---|---|
| **W1 — Motor com horizonte** (só a Europa) | § 4: horizonte, reações imediatas, caches, relações indexadas; benchmark sintético portado para `tools/autorun` | A2–A4 iguais aos de hoje dentro de ±10%; o mundo sintético do protótipo dentro de § 4.1; determinismo verde |
| **W2 — Mapa em WebGL** (só a Europa) | § 10: render, nível de detalhe, carga por região, todos os modos de mapa atuais, gestos atuais | Paridade de funções com o SVG; metas de § 10 no celular simulado; smoke de UI verde |
| **W3 — Esferas, interesses e jogada diplomática** | §§ 5 e 7 na Europa + Exterior; modo Esferas e Interesses | W-A4 e W-A8 na Europa; o Concerto e os congressos continuam funcionando; B4 refeito |
| **W4 — Tecnologia e projeção naval** | §§ 6 e 8: árvore, alcance, controle do mar, frentes expedicionárias, isolamento e modernização | Autorun da Europa dentro das metas; a doutrina e o vapor chegam nas datas plausíveis (±5 anos para as grandes potências) |
| **W5 — Ásia** | Pipeline mundial; região da Ásia com Estados e conteúdo de 1840; terras nativas; colonização; Exterior da Ásia migrado | W-A1 a W-A6 com a Ásia; W-B1, W-B2, W-B3 |
| **W6 — Américas** | Idem para as Américas (EUA, México, Texas, Brasil, Prata, Andes, Caribe, confederações nativas) | W-A1 a W-A5 com as Américas |
| **W7 — África e Oceania** | Idem; Partilha da África emergente | W-A7; W-B4 e W-B5 com o mundo completo |

## 14. Questões em aberto

Nenhuma no momento. As próximas virão do rascunho da árvore de tecnologia (W4) e do conteúdo de cada região (W5–W7).
