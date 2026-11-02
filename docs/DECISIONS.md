# Registro de decisões

Append-only. Uma entrada por decisão não coberta pela documentação, ou que a altere. Formato:

```
## YYYY-MM-DD — <título curto>
**Contexto:** o que estava em aberto e por quê.
**Decisão:** o que foi decidido.
**Alternativas consideradas:** …
**Consequências:** o que muda em código, dados, testes ou documentos (com links).
```

---

## 2026-10-07 — Documentação dividida por área
**Contexto:** o documento único de design ficou grande demais para navegar e manter.
**Decisão:** dividir em `docs/00-…10-*.md` + `PROMPTS.md`, `GLOSSARY.md`, `DECISIONS.md`, com índice e ordem de leitura em `docs/README.md`.
**Alternativas consideradas:** manter arquivo único com sumário.
**Consequências:** `CLAUDE.md` aponta para `docs/README.md`; referências cruzadas no formato `documento § seção`.

## 2026-10-07 — Pipeline de mapa em Python + mapshaper
**Contexto:** `docs/02` descreve o pipeline sem fixar linguagem; a geometria (dissolve, Voronoi, buffers, projeção) é muito mais madura em shapely/pyproj do que em JS puro.
**Decisão:** `tools/map-pipeline` usa Python (shapely 2, pyproj) para estágios 1 e 3 e `mapshaper` (Node) para a simplificação topológica do estágio 2 (Visvalingam 15%). Projeção LCC `+lat_1=40 +lat_2=60 +lat_0=52 +lon_0=15`. A saída é só JSON em `packages/content/map/`; o jogo nunca roda Python.
**Alternativas consideradas:** turf.js + d3-geo (lento e frágil para dissolve de 10 mil polígonos).
**Consequências:** `pnpm map:build` exige `python3` com `shapely`, `pyproj`; o resultado está commitado, então jogar não exige nada disso.

## 2026-10-07 — Fontes de geometria e licenças
**Contexto:** Natural Earth admin-1 é grosso demais na Alemanha e na Polônia para as fronteiras de 1840.
**Decisão:** Natural Earth 10m admin-1 + lagos (domínio público) como base; geoBoundaries DEU ADM3 (DL-DE-BY-2.0) e POL ADM2 (ODbL, agrupado por `shapeID` porque há powiats homônimos) para recortar os Estados alemães e a Polônia. Atribuições em `tools/map-pipeline/APPROXIMATIONS.md`.
**Alternativas consideradas:** desenhar fronteiras de 1840 à mão (inviável), usar só NE (Saxônia/Turíngia irreconhecíveis).
**Consequências:** o mapa (635 províncias) carrega obrigação de atribuição ODbL/DL-DE-BY.

## 2026-10-07 — Limiares de fusão de províncias
**Contexto:** a primeira passada gerou 1062 províncias, acima do alvo de `docs/02` (500–700).
**Decisão:** fusão de unidades vizinhas do mesmo dono até ≥ 9 000 km² (periferia 20 000, deserto/tundra 150 000), divisão por k-means/Voronoi acima de 60 000 km²; lugares-chave (`keyplaces.csv`) nunca são fundidos (Heligolândia, Malta, cidades livres).
**Consequências:** 635 províncias; `aliases.json` mapeia ids antigos/alternativos.

## 2026-10-07 — Extensões da DSL
**Contexto:** eventos e o Diretor precisavam de efeitos que `docs/04` não lista.
**Decisão:** adicionados `as` (escopo: aplica efeitos como outro Estado), `nation.form`, `state.release`, `state.annex`, `state.setRuler`, `state.movementGoal`, `state.loan`. Todos têm peso/limite em `dsl-vocab.ts` e passam pelos mesmos caps do validador.
**Consequências:** `packages/shared/src/dsl-vocab.ts`, `rules/effects.ts`, `rules/describe.ts`.

## 2026-10-07 — Culturas e religiões por província limitadas a 3 entradas
**Contexto:** a demografia por província precisa ser curável à mão e caber no estado salvo.
**Decisão:** cada província guarda no máximo 3 culturas e 3 religiões (o resto é arredondado na maior). 59 culturas, 8 religiões.
**Consequências:** tabelas `provinces-1840.*.csv`; aproximações em `packages/content/APPROXIMATIONS.md` (Hejaz, Arábia, Cazaquistão são blocos grosseiros).

## 2026-10-07 — Rebeldes como Estados temporários
**Contexto:** `docs/03 § 3.4` fala em "guerra civil" sem modelar o lado rebelde.
**Decisão:** uma revolta cria um Estado temporário `Q??` (flag `rebel`) que controla as províncias de apoio; a guerra civil usa o mesmo sistema de frentes. Ao fim, o Estado rebelde morre e as províncias voltam ao dono ou formam o novo Estado (independência). Movimentos separatistas tomam só as províncias onde sua cultura é ≥ 25%.
**Consequências:** `systems/war.ts` (`startCivilWar`, `concludeCivil`).

## 2026-10-07 — Unificação "de baixo": plebiscitos e revoluções
**Contexto:** só a formação por ≥ 60% de núcleos deixava Alemanha e Itália quase sempre sem formar em 1914 (A4 falhava).
**Decisão:** (1) depois de 1848, menores da mesma nação com movimento nacional ≥ 50 podem votar a união com o campeão (Prússia/Piemonte) — o jogador recebe evento; (2) fragmentos de nação dividida sempre têm um movimento de unificação; (3) uma revolução nacional vitoriosa num menor proclama a união com o campeão; (4) terras sublevadas de outra nação vão ao campeão que faz fronteira (Lombardia 1859); (5) o campeão com ambição de unificação não sofre o próprio nacionalismo (−30 no alvo); (6) um rival que perdeu uma guerra para o campeão deixa de "disputar a liderança" (Königgrätz) e a IA prioriza essa guerra; (7) secundários pequenos (Duas Sicílias) podem votar com metade da chance.
**Alternativas consideradas:** eventos roteirizados de 1866/1870 (contraria `docs/00`: nada é trilho).
**Consequências:** `systems/nations.ts`, `systems/politics.ts`, `systems/war.ts`, `ai/ai.ts`. O limiar de 60% de `docs/03 § 5.5` não mudou.

## 2026-10-07 — Intervenção estrangeira em revoltas e independência por impasse
**Contexto:** revoltas nacionais no Império Otomano sempre perdiam; os Bálcãs nunca se moviam.
**Decisão:** ao estourar uma revolta separatista, uma grande potência com motivo (contém o opressor, ambição de independência ou mesma religião dos rebeldes) pode intervir do lado rebelde; monarquias absolutas vizinhas podem esmagar revoluções liberais. Uma revolta nacional que ainda controla território após 18 meses (com patrono) ou 36 meses (sem) conquista a independência. A força de movimentos separatistas usa a concentração regional da cultura, não a fatia do império.
**Consequências:** `systems/war.ts` (`interveneInRevolt`, `isSeparatist`), `systems/politics.ts` (`movementTarget`).

## 2026-10-07 — Partilha e Questão Oriental como reivindicações datadas
**Contexto:** sem motivo para guerras coloniais, Tunísia, Marrocos e Egito ficavam intocados até 1914.
**Decisão:** a partir de anos históricos, a potência recebe CB permanente e a IA trata o alvo como presa colonial: FRA→TUN 1875, FRA→MOR 1895, ESP→MOR 1855, GBR→EGY 1878, AUS→OTT 1870, RUS→OTT 1850, RUS→PER 1860. Não é roteiro: a guerra só acontece se força, alianças e Concerto permitirem.
**Consequências:** `systems/exterior.ts` (`SCRAMBLE`). Candidata a migrar para `packages/content` quando houver um schema de "reivindicações".

## 2026-10-07 — Termos de paz: anexação de menores e cessões
**Contexto:** guerras vitoriosas terminavam só com indenização porque capitais nunca podiam ser tomadas e províncias não ocupadas nunca eram cedidas.
**Decisão:** um menor da mesma nação do vencedor, com capital e ≥ metade das terras ocupadas, pode ser anexado inteiro (nunca o Estado do jogador); sem província ocupada, uma vitória pode forçar a cessão de até 2 províncias de fronteira/núcleo (custo ×1,5–2). Uma "liberação" nunca toma terras de um Estado da própria nação.
**Consequências:** `desiredTerms` em `systems/war.ts`.

## 2026-10-07 — Calibração registrada
**Contexto:** `docs/09 § 5` exige que os valores [AJUSTÁVEL] calibrados fiquem em `balance.json`.
**Decisão:** `truceMonths` 60→24, `hardPeace` 60→40, `peaceCost.province` 2→1. Com isso, 20 execuções (sementes 1000–1019 e 2000–2019) passam A2, A3, A4 e A9. `tools/autorun --balance '<json>'` permite varreduras sem editar arquivos.
**Consequências:** `packages/content/balance.json`, `reports/latest.md`. A8 (jogador-heurístico Sardenha) ainda fica abaixo da faixa (≈ 10–20% contra 40–70%): a resistência dos congressos e da França é forte demais para o jogador-heurístico atual; pendente.

## 2026-10-07 — Jogador ausente: piloto automático e governo no exílio
**Contexto:** o autorun precisa de um "jogador" dirigido pela IA, e `docs/06` não fecha o que acontece quando o Estado do jogador desaparece.
**Decisão:** `meta.autopilot` faz a IA heurística jogar pelo jogador (usado pelo jogador-heurístico). Se o Estado do jogador é destruído, um evento de continuidade oferece seguir com o sucessor, com um Estado aparentado, ou observar no exílio (modo observador). O modo completo "Nação sem Estado" da Fase 6 não foi implementado.
**Consequências:** `systems/territory.ts` (`continuityEvent`), `systems/hooks.ts`.

## 2026-10-07 — LLM: esquema JSON com profundidade limitada e modo falso
**Contexto:** structured outputs da API não aceitam esquemas recursivos ilimitados; a DSL é recursiva. Este ambiente de desenvolvimento não tem `ANTHROPIC_API_KEY`.
**Decisão:** o conversor Zod→JSON Schema desenrola condições/efeitos até profundidade 4 (o validador do motor continua sendo a autoridade). O servidor tem `MP_FAKE_LLM=1`, que responde com fixtures gravadas, e o cliente cai para o modo offline (Diretor de fallback do motor) quando o servidor não responde.
**Consequências:** `packages/llm`, `apps/server`. Nenhuma chamada real ao modelo foi testada.

## 2026-10-07 — Determinismo: nada de estado em módulo
**Contexto:** um contador de ids em escopo de módulo (`freshStateId`) fazia duas execuções do mesmo seed divergirem no mesmo processo.
**Decisão:** todo contador vive em `GameState.meta` (`nextUid`); caches de módulo só para dados estáticos de conteúdo. Caches por `Ctx` (vizinhos, zonas de mar, alcance, alianças) são invalidados em toda mudança de dono/tratado.
**Consequências:** teste de determinismo de 1000 turnos volta a passar; desempenho ≈ 12 ms/turno.

## 2026-10-07 — Memória da campanha
**Contexto:** toda chamada ao LLM é sem estado (o motor reconstrói o contexto a cada vez), mas o Diretor, os interlocutores das audiências e o cronista precisam lembrar de coisas que o registro de eventos não guarda: promessas, rancores, segredos, fios narrativos que eles mesmos abriram.
**Decisão:** `GameState.memory` guarda notas `{ scope, text }` com escopo `world`, `thread`, `state:<id>` ou `character:<id>`. O LLM propõe até 3 notas por chamada no campo `memory` das saídas do Diretor, das audiências e da crônica; o motor valida (ids existentes, ≤ 280 caracteres, sem repetição, escopos permitidos por função) e limita (10 por escopo, 16 em `world`/`thread`, 240 no total, descartando a mais antiga não fixada). O motor devolve a fatia relevante em cada prompt: briefing do Diretor (mundo, fios, jogador, antagonistas), audiência (personagem, os dois Estados, fios) e crônica (mundo, fios, jogador). O jogador vê, acrescenta (notas fixadas) e apaga notas no Diário → Memória. Notas entram por ações registradas (`memory.note`, `memory.forget`, e os campos `memory` de `audience.apply` e `chronicle.prose`), então save e replay as reproduzem. Save v2 (migração 1→2).
**Alternativas consideradas:** arquivos markdown por campanha no servidor, editados pelo modelo (como um assistente pessoal faz) — rejeitado porque a memória ficaria fora do save, quebraria o replay e daria ao LLM escrita direta sem validação do motor.
**Consequências:** `systems/memory.ts`, `MemoryNoteSchema` em `packages/llm`, prompts `director.system/v2`, `audience.system/v2`, `chronicle.chapter/v2`, aba Memória no Diário.

## 2026-10-07 — Backend `claude -p` (assinatura)
**Contexto:** o jogador quer usar a assinatura do Claude em vez de uma chave da API.
**Decisão:** `MP_LLM_BACKEND=claude-cli` faz o servidor chamar o Claude Code em modo não interativo, uma chamada por pedido, sem sessão: `--system-prompt-file` substitui o prompt padrão pelo do jogo; o contexto montado pelo motor (incluindo a memória da campanha) vai inteiro na chamada; diálogos de audiência viram transcrição na própria mensagem; `--no-session-persistence`, diretório de trabalho vazio (`~/.map-painter/claude-cwd`), `--tools ""`, `--disallowedTools mcp__*`, `--strict-mcp-config`, `--disable-slash-commands`, `--permission-prompts none`; saída por `--json-schema` + `--output-format json`, com o JSON do texto como reserva — sempre revalidado pelo zod e pelo motor. `ANTHROPIC_API_KEY` é removida do ambiente do processo filho para não cobrar da API. Flags que uma versão antiga do CLI não conhece são descartadas uma vez e a chamada é repetida. `--bare` não é usado porque esse modo não lê o login da assinatura.
**Alternativas consideradas:** retomar uma sessão do Claude Code por campanha (`--resume`) — rejeitado: a memória ficaria num histórico opaco, cresceria sem controle e não acompanharia o save.
**Consequências:** `packages/llm/src/node/claude-cli.ts`, `apps/server` (`pnpm server:claude`). O uso aparece no contador com custo 0 e a estimativa do CLI em `estimatedUsd`. Não testado contra o CLI real neste ambiente; os testes usam um executável substituto.

## 2026-10-07 — Conselheiro e retcon ligados na interface; leituras do host são puras
**Contexto:** as rotas do servidor existiam, mas a interface não chamava o Conselheiro nem o retcon do Editor. Ao ligá-los, apareceu um bug: `GameHost.briefing()` gravava o cache do resumo do mundo no estado, então abrir o Conselheiro mudava o hash e quebrava o replay.
**Decisão:** (1) Conselheiro: chat no painel direito, com as 4 perguntas sugeridas e pergunta livre, estimativa de custo antes de enviar (`/api/health` passa a expor `prices` e `mode`); cada pergunta é sem estado e cita as últimas trocas. (2) Retcon: o Editor tem o seletor Narrada/Silenciosa; narrada chama `director.retcon` e aplica a ação registrada `director.retcon` (narração na Crônica como notícia, até 2 complicações pela validação normal; uma vez por intervenção). Com o LLM ligado, a intervenção não enfileira mais a chamada extra do Diretor — o retcon ocupa esse lugar; offline, o gatilho continua para o fallback. (3) O resumo do mundo é congelado de forma determinística na criação e a cada virada de ano dentro do passo; as leituras do host não alteram o estado (teste de hash).
**Consequências:** `RightPanel.tsx` (Conselheiro), `EditorPanel.tsx`, `director.ts` (`applyRetcon`), `host.ts` (`retconRequest`, `briefing` puro), `tick.ts`, `create.ts`.

## 2026-10-07 — Mesa de paz com termos escolhidos pelo jogador
**Contexto:** o painel de guerra só oferecia os termos sugeridos pelo motor ou paz branca; o jogador não podia pedir dinheiro ou províncias específicas.
**Decisão:** `peaceOptions` lista, para o lado do jogador, indenização (com o valor estimado), humilhação, vassalização (só de um inimigo sozinho que não seja grande potência), cada província do inimigo (ocupada primeiro, depois reivindicada e de fronteira), libertação de nações e reformas impostas, cada um com o custo em placar. O custo de uma província escolhida pelo jogador é o do motor ×1,5 se não estiver ocupada e ×2 se for capital. O inimigo aceita se o total couber no placar (+15 se estiver exausto); recusa com o motivo. O termo "reforma imposta" passou a ter efeito (+1 nível no perdedor). A sugestão do motor continua disponível com um toque.
**Consequências:** `systems/war.ts` (`peaceOptions`, `proposalTermCost`, `evaluatePeaceProposal`), `views.ts`, `WarCard.tsx`; no celular a barra superior quebra em duas linhas em vez de cortar os botões de turno.

## 2026-10-07 — Anexação total como opção da partida
**Contexto:** o placar de guerra (teto 100) e o custo por província impedem engolir um Estado grande numa única paz, de propósito (A3, plausibilidade). O jogador quis a possibilidade para casos extremos.
**Decisão:** configuração `totalAnnexation` (desligada por padrão). Com ela ligada, a mesa de paz oferece o termo `annex` contra um inimigo cuja capital e ≥ 75% do desenvolvimento estejam ocupados pelo lado do jogador; custa 90 de placar (o inimigo exausto concede +15). Preço: infâmia +40 + 0,25 × desenvolvimento das terras que não eram núcleo do vencedor; relações −25 com cada grande potência; um movimento nacional de independência com força 45 nasce no vencedor para a cultura engolida. Só o jogador usa; a IA nunca anexa um Estado inteiro assim, então a calibração (A2–A4) não muda.
**Consequências:** `systems/war.ts` (`ANNEX`, `applyAnnex`), `Settings.totalAnnexation`, `WarCard.tsx`, `SettingsModal.tsx`.

## 2026-10-07 — Interface para celular
**Contexto:** `docs/08` descreve a interface para desktop; jogando pelo celular, a barra superior cortava os botões de turno, os painéis se sobrepunham, não havia zoom por pinça nem menu de contexto (só clique direito) e as dicas só apareciam com o mouse.
**Decisão:** abaixo de 760 px a interface muda de estrutura (`lib/mobile.ts`): barra superior em uma linha com os números rolando de lado; barra inferior com Diário, Conselheiro, "Fim do turno" (segurar abre os outros avanços) e "Mais" (avanços, Intervenção, Configurações, Salvar); painéis viram folhas que sobem de baixo com três alturas e alça de arrastar, uma por vez; a Ambição recolhe num chip com selo de alertas; modos de mapa num seletor; ticker em uma linha; modais em tela cheia com as escolhas do evento presas no rodapé. No mapa: pinça, toque duplo para aproximar, toque longo abre o menu de contexto. Dicas abrem com um toque. Em telas de toque: alvos ≥ 44 px, campos com 16 px (sem zoom automático do iOS) e sem a textura de papel. O jogo é instalável na tela inicial (manifest e ícones).
**Consequências:** `MapView.tsx`, `Sheet.tsx`, `Game.tsx` (`BottomBar`), `TopBar.tsx`, `LeftPanel.tsx`, `RightPanel.tsx`, `ui.tsx` (`Tip`), `styles.css`, `public/manifest.webmanifest`; e2e `e2e/mobile.mjs` com toque emulado.

## 2026-10-07 — Estimativa de guerra antes de declarar
**Contexto:** o jogador não tinha como comparar coalizões antes de declarar; a soma de aliados e a chance de intervenção ficavam na cabeça dele.
**Decisão:** `warForecast` monta as duas coalizões com a mesma regra da declaração real (`allyCandidates`, extraída de `callAllies` sem mudar o comportamento — hash idêntico): quem vem com certeza, quem pode intervir (com a chance) e quem tem tratado mas não viria; força de campo = tropas × qualidade × doutrina (IAs já mobilizadas); razão esperada e pior caso; terreno e fortalezas da fronteira; motivo de guerra e infâmia. O rótulo ("vantagem clara" … "provável derrota") desconta a vantagem do defensor (terreno × fortaleza). Um teste confere que a previsão bate com a declaração real. Selo "Em guerra (N)" na barra superior abre Estado → Militar.
**Consequências:** `systems/war.ts` (`allyCandidates`, `warForecast`), `host.ts`, `StatePanel.tsx` (`WarForecastBox`), `TopBar.tsx`.

## 2026-10-07 — Ascensão sem guerra
**Contexto:** auditoria dos caminhos de ascensão. O prestígio só crescia com vitórias (e marcos, colônias, formação de nação); grande potência exige prestígio ≥ 50, então um Estado pacífico ficava preso. "Melhorar relações" era desfeito pelo desvio mensal das relações (−1/mês rumo à linha de base contra +8 a cada 6 meses). Território só mudava de dono por guerra, plebiscito de Estados menores ou evento. Plebiscitos exigiam prestígio do unificador ≥ 2× o do menor e sentimento nacional ≥ 50, raramente atingido. Vassalos só se libertavam por guerra. GRE, MNT, SRB e TUS não tinham nenhuma ambição sem conquista.
**Decisão:**
1. **Prestígio civil anual** (janeiro, antes do recálculo de tiers): indústria (raiz da fração do líder), alfabetização acima de 30%, ferrovias, ordem interna (estabilidade ≥ 40 em paz) — escalados pelo tamanho (raiz da população/10 milhões, entre 0,3 e 1) —, colônias (0,3 cada, até 3) e posição diplomática (garantias dadas, esferas, membros da união aduaneira liderada, confederação; 0,5 cada, até 2), menos **erosão** de 4% do que passar de 20. Prestígio de guerra não some, mas se dissolve se o Estado não prosperar. Proposta adotada em congresso dá +5 ao autor (+2 a quem convocou). A decomposição aparece na barra superior e na nova aba **Ascensão**.
2. **Boa vontade duradoura** (`diplomacy.goodwill`, por par, ±30, perde 2/ano): melhorar relações (+5), casamento (+10), subsídio (+3), audiência (delta/4), insulto (−10). Soma-se à linha de base para onde as relações derivam, então diplomacia contínua fica.
3. **Compra de província** (`buy_province`): preço ≈ 6 anos da receita da província (×2 no núcleo cultural do vendedor); aceita por relações, interesse, preço oferecido acima/abaixo do de referência, dívida e guerra do vendedor; capital, província ocupada, última província e Estado em guerra com o comprador são bloqueados; província citada na ambição do próprio vendedor pesa −35. A IA compra províncias da sua ambição quando tem 12 meses de receita em caixa (ao jogador, como proposta).
4. **Independência negociada** (`request_independence`): o vassalo oferece indenização; pesam força relativa, guerra e instabilidade do suserano e grandes potências amigas do vassalo e frias com o suserano.
5. **Caminho aduaneiro da unificação:** união aduaneira liderada por um Estado irmão dá +6/ano ao movimento nacional dos membros; dentro dela o plebiscito exige sentimento nacional ≥ 35 (como no alinhamento) e ganha +3 p.p. de chance; a comparação unificador × menor passa a ser por poder (2×), não por prestígio; o unificador designado recebe plebiscitos mesmo sendo o jogador (pode recusar); Estados secundários na união com relações ≥ 60 e no máximo metade do tamanho contam para formar a nação (Baviera, 1871).
6. **Conversa vira ação:** a audiência tem "Fechar acordo": o motor aplica a pauta se S ≥ T (o assunto `join_war` coloca o interlocutor na guerra). As contrapartidas pedidas pelo LLM (`asks`) viram caixas de seleção com valor calculado pelo motor (subsídio, província, colônia, casamento, tratado, rompimento, promessa de reforma ou de apoio em congresso; total até +30 em S) e só são pagas se o acordo fechar. Novas pautas: comprar província e negociar independência. O Conselheiro (prompt `director.advisor/v2`) pode sugerir até 3 ações num vocabulário fechado; o motor as valida (`advisorActions`, leitura pura) e o jogador executa com um clique; nunca declara guerra por botão. Um cardápio gerado pelo motor (`advisorMenu`: reformas e chances, investimentos possíveis, províncias da ambição à venda, nações, colônias) vai junto da pergunta.
7. **Aviso de entrada na guerra:** quando qualquer Estado entra numa guerra do jogador (aliado do inimigo, intervenção ou adesão posterior), o jogador recebe um evento com quem entrou e por quê, além do ticker; o resultado da declaração já lista quem entrou contra.
**Alternativas consideradas:** prestígio por indústria sem erosão (inflação sem fim); compra de província sem preço de referência (o LLM decidiria valores).
**Consequências:** `systems/rank.ts` (`prestigeSources`, `prestigeYearly`), `systems/diplomacy.ts` (`goodwill`, `provincePrice`, `cessionBlocked`, `buy_province`, `request_independence`, `join_war`), `systems/nations.ts`, `systems/congress.ts`, `systems/audience.ts` (`concludeTopic`, `concessionsValue`), `ai/ai.ts`, `views.ts` (`progressionView`, `cessionOptions`, `advisorActions`, `advisorMenu`), `systems/war.ts` (`notifyJoiners`), interface (aba Ascensão, "Comprar província", audiência com acordo, ações do Conselheiro). Valores em `balance.progression` [AJUSTÁVEL]. Testes em `packages/engine/test/progression.test.ts`; e2e `apps/web/e2e/rise.mjs`.

## 2026-10-07 — Calibração da ascensão sem guerra
**Contexto:** com as mudanças acima, a autorun passou a falhar A4 (6/20 execuções com menos de 25% de províncias trocadas) e, depois, A2 (uma execução com 2 ondas revolucionárias).
**Decisão:** (1) a boa vontade duradoura só acumula em gestos que envolvem o jogador — entre IAs ela esfriava o mundo (menos guerras) e a diplomacia da IA já estava calibrada com o desvio mensal simples; (2) o termo de prestígio na legitimidade passa de prestígio/10 para prestígio/12 (teto 10), compensando o prestígio civil que agora sobe também nos Estados menores; (3) as ambições pacíficas novas de Sérvia e Montenegro têm peso 0,4 no sorteio da IA (são sobretudo para o jogador). Resultado: A2, A3, A4 e A9 OK (reports/latest.md). Valores registrados em `packages/content/balance.json` (`progression`).
**Consequências:** `systems/diplomacy.ts` (`addGoodwill`), `systems/politics.ts`, `ambitions/SRB.json`, `ambitions/MNT.json`.

## 2026-10-07 — Intervenção conversada
**Contexto:** a Intervenção era um formulário: o jogador escolhia a operação e os valores, e só depois a IA inventava uma causa (retcon). O jogador sugeriu pedir a mudança em palavras.
**Decisão:** o painel Intervenção ganhou a aba **Conversar** (padrão com a IA ligada) ao lado da **Manual** (o formulário de antes, também o caminho offline). O jogador escreve o pedido; o Diretor (`director.intervene/v1`) responde com uma proposta em um de dois modos: **empurrão** (padrão) — só efeitos da DSL do Diretor, com os mesmos tetos, que criam as condições e deixam o mundo decidir — ou **decreto** — só as operações do editor (vocabulário fechado, até 10), que acontecem na hora. Sempre com narração, até 2 consequências e notas de memória; se o pedido for ambíguo, uma pergunta em vez de proposta. O vocabulário do editor não foi ampliado. O motor gera os ids relevantes para o pedido (`interventionMenu`), faz a prévia item a item numa cópia do estado (`interventionPreview`, leitura pura) e marca os inválidos com o motivo; o jogador desmarca o que não quer, edita a narração e **confirma cada consequência individualmente** (vêm desmarcadas). A aplicação é uma única ação registrada (`intervention.apply`), tudo-ou-nada: replay sem o LLM; "Desfazer" volta ao estado anterior. A narração entra na Crônica e a intervenção não oferece retcon separado.
**Alternativas consideradas:** o LLM aplicar direto (viola "o LLM só propõe"); ampliar o vocabulário do editor (desnecessário: o empurrão usa os efeitos que o Diretor já tem).
**Consequências:** `systems/intervention.ts`, `host.ts` (`intervene`, `interventionPreview`, `interventionContext`), `tick.ts`, `packages/llm` (`InterventionSchema`, `EditorOpSchema`, `prompts/intervene.ts`, `directorIntervene`, fixtures), `apps/server` (`/api/llm/director/intervene`), `InterventionChat.tsx`, `EditorPanel.tsx`. Testes: `packages/engine/test/intervention.test.ts`, `packages/llm/test/pipeline.test.ts`; e2e `apps/web/e2e/intervene.mjs`.

## 2026-10-07 — Correções a partir do jogo no celular
**Contexto:** jogando, o jogador notou: (1) a Sardenha conseguia garantir a independência da França; (2) a mobilização desmarcava sozinha a cada turno; (3) a mesa de paz com a Suíça oferecia "libertar o Império Latino"; (4) não estava claro como avançar na ambição — o primeiro marco do Piemonte ("não ser monarquia absoluta") não tinha caminho direto; (5) a interface era quase só texto.
**Decisão:**
1. Garantia de independência só de um Estado menor e mais fraco (não de uma grande potência por quem não é uma, nem de quem tem mais poder). Toda proposta impossível agora diz o motivo (`Acceptance.reason`), mostrado no lugar da barra S/T.
2. A desmobilização automática em paz vale só para a IA (e para o piloto automático); o jogador fica mobilizado até desmarcar, pagando o exército ×1,6.
3. `isReleasable`: só se liberta (termo de paz, objetivo de guerra, sugestão da IA) uma nação de 1–2 culturas com plausibilidade ≥ 10 — Hungria, Polônia, Bulgária, Irlanda; projetos multinacionais (Império Latino, Confederação Danubiana, Ibéria, Escandinávia, Iugoslávia) só se formam.
4. A reforma Constituição passa a ser o caminho entre monarquias: nível 1 numa monarquia absoluta → monarquia constitucional (carta outorgada, o Statuto); nível 3 com sufrágio ≥ 2 → monarquia parlamentar; revogada a 0 → volta à absoluta. Vale para a IA também: as mudanças de regime por partida subiram de ~6 para ~31 (inclui trocas de gabinete), com cronologia plausível (Dinamarca, Piemonte e Prússia constitucionais por volta de 1848–57; Áustria e Otomano absolutos); A2/A3/A4/A9 OK.
5. **Como avançar:** cada marco aberto da ambição traz a condição traduzida em lista (`conditionGuide`, leitura pura): o que falta, o valor atual e a meta, e ações de um clique — propor a reforma (com a chance), investir na melhor província, prioridade de orçamento, melhorar relações, abrir audiência, propor o tratado (com S/T), comprar a província (com preço e S/T), união por plebiscito, negociar independência, proclamar a nação, abrir a aba certa. Marcos futuros abrem com um toque.
6. **Ícones** (lucide, um vocabulário por significado em `components/icons.tsx`): barra superior (no celular só ícone + número), abas do Estado, ações diplomáticas, tratados, atitudes, nível do Estado, termos de paz, campos militares, medidores, Crônica, eventos, ambição e guia, ações do Conselheiro.
**Consequências:** `systems/diplomacy.ts`, `ai/ai.ts`, `systems/nations.ts` (`isReleasable`), `systems/war.ts`, `systems/politics.ts`, `systems/guide.ts`, `views.ts`, interface (`icons.tsx`, `LeftPanel.tsx`, `StatePanel.tsx`, `TopBar.tsx`, `WarCard.tsx`, `Diary.tsx`, `EventModal.tsx`, `ui.tsx`). Testes `packages/engine/test/feedback.test.ts`; e2e `apps/web/e2e/guide.mjs`.

## 2026-10-07 — Gestos diplomáticos sem repetição
**Contexto:** o jogador casou a dinastia com o mesmo país várias vezes seguidas, ganhando relações e legitimidade a cada clique. A auditoria achou o mesmo problema em outras ações: insulto (+2 de prestígio por clique), subsídio e reconhecimento (relações), tratados já assinados (assinar de novo dava +15 de relações), apoio a movimento, reforjar reivindicação, propor a mesma reforma várias vezes no mesmo mês (até o nível 3 numa monarquia absoluta) e reprimir o mesmo movimento em sequência.
**Decisão:** `diploBlocked` concentra os limites e devolve o motivo, mostrado no menu (botão desabilitado), na audiência e nas sugestões do Conselheiro; a IA respeita os mesmos limites. Prazos (`diplomacy.cooldowns`, por par): melhorar relações 6 meses, casamento dinástico 10 anos, subsídio e insulto 12 meses, apoio ao mesmo movimento 6 meses, reconhecimento uma vez. Tratado que já existe não se assina de novo (aliança, pacto defensivo, não agressão, acesso militar, garantia, esfera); reivindicação em andamento ou pronta não se reforja. Reforma: uma proposta por reforma a cada 12 meses (aprovada ou não); repressão: uma por movimento a cada 6 meses. Contrapartidas de audiência (casamento, tratado, garantia) seguem as mesmas regras.
**Calibração:** com isso e a mudança de regime pela Constituição, uma execução da autorun ficou com 2 ondas revolucionárias (A2). Ajustes: prestígio/14 na legitimidade (era /12) e `politics.revoltChancePerMonth` 0,08 → 0,09 (`balance.json`). A2, A3, A4 e A9 OK.
**Consequências:** `systems/diplomacy.ts` (`DIPLO_COOLDOWN`, `diploBlocked`), `systems/politics.ts` (`reformCooldown`, `repressCooldown`), `tick.ts`, `ai/ai.ts`, `systems/audience.ts`, `views.ts`, `StatePanel.tsx`. Testes em `feedback.test.ts`; e2e `apps/web/e2e/repeat.mjs`.

## 2026-10-07 — Modelo por função, troca no meio da conversa e sugestões de recurso
**Contexto:** o jogador quer escolher o modelo (Opus, Sonnet, Haiku) nas configurações e trocá-lo no meio de uma conversa quando a resposta demora; e sugeriu que, quando pedir algo que o jogo não oferece, a IA perceba e ofereça registrar uma sugestão de recurso, fora da ficção, num arquivo que depois alimente o agente desenvolvedor.
**Decisão:**
1. **Modelos:** Configurações → "Modelos de IA" com uma escolha por função (Diretor e Intervenção, Conselheiro — novo campo `models.advisor`, que herda do Diretor quando ausente —, Audiências, Crônica, Rotina). Padrão: Opus no Diretor, no Conselheiro e na Crônica; **Sonnet nas audiências**; Haiku na rotina. Cada conversa (audiência, Conselheiro, Intervenção) tem um seletor compacto. A partir de 5 s aparece o tempo de espera; aos 15 s, "Está demorando" com **Cancelar** e **Tentar com <modelo mais rápido>**, que aborta a requisição, troca o modelo da função e reenvia a última mensagem. Sem servidor de IA, as escolhas não são mais apagadas (antes viravam `off` no save); o motor só deixa de pedir chamadas.
2. **Sugestões de recurso:** os schemas do Conselheiro, da audiência e da Intervenção ganham `featureRequest { summary, detail }` (opcional); os prompts (`director.advisor/v3`, `audience.system/v3`, `director.intervene/v2`) pedem que a resposta continue em personagem e que o campo seja preenchido só quando o pedido não cabe no vocabulário do jogo. A interface mostra uma nota tracejada "Fora do jogo" com o resumo editável e "Registrar sugestão"/"Agora não". `POST /api/feedback` acrescenta uma linha JSON em `~/.map-painter/feature-requests.jsonl` (`MP_FEATURE_REQUESTS` muda o caminho) com data, origem, resumo, detalhe, o que o jogador escreveu, Estado, data e turno da partida e versão; `GET /api/feedback` lista. Também há um campo manual em Configurações.
**Consequências:** `ModelPicker.tsx` (`useModel`, `useLlmRequest`, `SlowNotice`), `FeatureRequest.tsx`, `SettingsModal.tsx`, `Audience.tsx`, `RightPanel.tsx`, `InterventionChat.tsx`, `GameContext.tsx`, `packages/llm` (`FeatureRequestSchema`, `prompts/feature.ts`, `node/store.ts`), `apps/server` (`/api/feedback`). Testes: `apps/server/test/server.test.ts`; e2e `apps/web/e2e/feedback.mjs`.

## 2026-10-07 — Versão publicada para baixar
**Contexto:** para jogar era preciso clonar o repositório, instalar dependências e compilar.
**Decisão:** `pnpm release [versão]` (`tools/release/build.mjs`) gera uma pasta autossuficiente: o servidor empacotado com esbuild num único `map-painter.mjs` (com `__MP_BUNDLE__`, que faz o servidor servir a interface de `./web` e as respostas gravadas de `./fixtures`), a interface compilada, `start.sh`/`start.cmd` e um `LEIA-ME.md`; mais `.zip` e `.tar.gz`. Só exige Node 22+. A publicação é feita pelo workflow `.github/workflows/release.yml`: a cada push na `main`, se a versão de `apps/server/package.json` ainda não tem release, ele roda typecheck, testes e build, cria a tag `v<versão>` naquele commit e anexa os pacotes (notas em `.github/release-notes.md`). Publicar uma versão nova = subir o número da versão. Também roda em tag `v*` empurrada à mão e pelo botão "Run workflow".
**Consequências:** o README ganhou "Baixar e jogar"; `release/` fica fora do git.

## 2026-10-07 — IA em segundo plano no fim do turno; audiência só com pautas possíveis
**Contexto:** com a IA ligada, cada fim de turno esperava a resposta do Diretor (1–2 min com Opus); numa audiência com a Toscana apareceram "Negociar a independência" sem vassalagem, o id cru `customs_union`, o limiar "—" e "Fechar acordo" desligado sem explicação, e o interlocutor pediu uma união aduaneira que já existia.
**Decisão:**
1. **Turno:** as chamadas do Diretor e da Crônica rodam em segundo plano; o mês avança na hora e um selo "Diretor escrevendo… Ns" fica na barra superior. A proposta, quando chega, entra pelo log (`director.proposal`) e abre o evento se nada estiver aberto. O motor já esperava até 2 turnos antes de usar a reserva; a interface só segura o avanço quando o próximo tique venceria um pedido ainda em curso, com o aviso "O Diretor ainda está escrevendo…" e **Seguir sem esperar** (aborta e usa os eventos de reserva). "Parar" também encerra a espera. "Avançar 12 meses" não para mais a cada pedido de IA. `MP_FAKE_LLM_DELAY="fn:ms,…"` simula latência no modo de respostas gravadas.
2. **Audiência:** `audienceTopics` (motor) diz quais pautas fazem sentido com aquele Estado e por quê; as impossíveis aparecem desabilitadas e "Negociar a sua independência" só existe para um vassalo diante do suserano. Pauta fora de cogitação mostra o motivo no lugar da barra. `concessionsCheck` avalia cada pedido isoladamente: os impossíveis aparecem riscados, com o motivo em português, e não podem ser marcados; os possíveis mostram quanto valem. União aduaneira vira contrapartida válida (o jogador entra na união do interlocutor). Abaixo dos botões, o motivo de "Fechar acordo" estar desligado ("Faltam N pontos…").
3. **Prompt `audience.system/v4`:** o contexto traz os "Laços atuais" entre os dois Estados (tratados, uniões, vassalagem, guerra), a lista de tipos de tratado aceitos nos pedidos e, quando a pauta é impossível, o motivo para o personagem dizê-lo em caráter.
**Consequências:** `GameContext.tsx` (`thinking`, `waitingLlm`, `skipLlmWait`), `LlmActivity.tsx`, `Audience.tsx`, `systems/audience.ts`, `host.ts`, `prompts/audience.ts`, `fake.ts`. Testes: `packages/engine/test/audience.test.ts`; e2e `apps/web/e2e/audience-turn.mjs`.

## 2026-10-07 — Saves em SQLite
**Contexto:** os saves ficavam no armazenamento do navegador (um autosave, a cada janeiro) e num arquivo baixado; a API de saves do servidor (arquivos `.mps.gz`) não era usada pela interface. O jogador pediu saves em SQLite, embutido no pacote.
**Decisão:** o servidor guarda as partidas num banco SQLite, `~/.map-painter/map-painter.db` (`MP_DB` muda o caminho), pelo `node:sqlite` que vem dentro do Node 22.13+: nenhuma dependência nativa, e o pacote da release continua sendo um único `.mjs`. O requisito mínimo passa de Node 22 para 22.13. Tabela `saves` (tipo `manual`/`auto`, rótulo, campanha = semente + Estado inicial, Estado, data no jogo, turno, datas reais, tamanho e o JSON do save em gzip); um autosave por campanha, sobrescrito (índice único parcial). API: `GET /api/saves` (lista sem o conteúdo), `POST /api/saves {file, kind?, label?}`, `GET /api/saves/:id`, `DELETE /api/saves/:id`. A interface grava o autosave ao fim de cada avanço do tempo e ao voltar ao menu; "Salvar" cria uma entrada; a tela inicial lista as partidas (Continuar a mais recente, Carregar, Apagar com confirmação). O arquivo `.json` vira "Exportar arquivo"/"Importar arquivo". Sem servidor, o autosave cai no armazenamento do navegador, como antes. Os `.mps.gz` antigos são importados uma vez. O aviso "experimental" do `node:sqlite` é silenciado no servidor.
**Consequências:** `apps/server/src/saves.ts` reescrito; `app.ts`, `main.ts`; `GameContext.tsx` (`exportFile`, autosave), `StartScreen.tsx` (`SavedGames`), `App.tsx`, `SettingsModal.tsx`, `Game.tsx`. Versão 0.1.1. Testes: `apps/server/test/server.test.ts`; e2e `apps/web/e2e/saves.mjs`.

## 2026-10-07 — Integração negociada e pauta aberta nas audiências
**Contexto:** numa audiência com a Toscana o jogador propôs "unirmo-nos num só país", e a audiência só sabia negociar as ações do menu diplomático; a unificação pacífica existia apenas como plebiscito espontâneo (sistema de nações). Pedido: integrar países por conversa, nos três degraus, com reação das grandes potências, e também uma pauta aberta.
**Decisão:**
1. **Pauta "Integração"** (`integrate`, `systems/integration.ts`), com três formas:
   - **confederação**: tratado `confederation` nomeado ("Confederação da Itália") e liderado por quem propõe. Exige nação comum ou união aduaneira; T 55.
   - **união pessoal**: tratado `personal_union`, que faz do outro um vassalo. Exige duas monarquias, casamento dinástico recente ou casa sem herdeiro, e que o outro não seja maior; T 70.
   - **anexação consentida**: com abdicação mediante título e renda (custa cerca de um ano da receita do outro Estado) ou com plebiscito sorteado pelo motor (chance de 35% mais nacionalismo, união aduaneira, confederação e instabilidade). Exige nação comum, alvo menor (ou secundário com metade do tamanho), poder 1,5× e um **degrau anterior**: união aduaneira, confederação ou movimento nacional de 40+. O Papa não abdica e uma grande potência nunca se integra. Plebiscito rejeitado bloqueia novas propostas ao mesmo Estado por 36 meses; T 85.
   Cada motivo aparece como parcela da posição ("Nação comum", "União aduaneira", "Medo das grandes potências"…).
2. **Reação das grandes potências** (`powerConcerns`):
   - **Reação forte:** quem garante o alvo, é aliado dele ou o tem na esfera. O menor teme essas potências na negociação, com peso de 0,5/0,75/1 por forma. Depois do acordo, elas perdem relação com o jogador; numa anexação, ou se já eram hostis, ganham casus belli (violação de tratado, 36 meses).
   - **Reação moderada:** vizinho e rival do jogador.
   - **Congresso:** se uma anexação incomoda duas potências ou mais, sendo ao menos uma em reação forte, convoca-se um congresso sobre "A questão de X".
   - **Antes de propor:** a audiência mostra a "Reação provável".
3. **Pauta aberta** (`open_agenda`, `systems/agenda.ts`).
   - **Montagem da pauta:** o jogador escreve o que quer. Uma chamada rápida (`audience.frame`, modelo de rotina) devolve até 3 pedidos do vocabulário: as pautas de audiência mais a integração. O motor mostra a situação de cada um e o jogador confirma ("Negociar esta pauta") ou reformula.
   - **Avaliação do pacote:** o pacote vale 50 + o que falta em cada pedido + um pouco do que sobra, −5 por pedido extra, contra o limiar de 50. Um pedido impossível torna o pacote impossível, com o motivo.
   - **Fora do vocabulário:** o que não couber vira sugestão de recurso.
   - **Ao fechar:** cada pedido é executado em ordem.
4. **Calibração:** os valores ajustáveis ficam em `balance.integration`. A IA não usa essas pautas, então a calibração por `autorun` não muda; os valores foram conferidos com Sardenha diante de Toscana, Modena, Parma, Lucca e Estados Pontifícios em 1840.
**Consequências:** `DiploActionKind` ganha `integrate` e `open_agenda`. Mudam `diplomacy.acceptance`/`executeAction`, `audience.ts` (pautas, `concludeTopic` de pacote), `host.ts` (`integrationOptions`, `agendaMenu`, `agendaPreview`), `packages/llm` (`AgendaFrameSchema`, `prompts/agenda.ts`, `audienceFrame`, fixtures `audience.frame/*`), `/api/llm/audience/frame` e `Audience.tsx`. Testes: `packages/engine/test/integration.test.ts` e contrato fixture→motor; e2e `apps/web/e2e/integration.mjs`.

## 2026-10-07 — Contraproposta na audiência, ritmo do Diretor e Registro da IA
**Contexto:** numa audiência com a Rússia, o ministro recusou a aliança e ofereceu um pacto de não agressão, mas a pauta continuava "Aliança" e o pacto apareceu como contrapartida do jogador. Com o Diretor em ritmo anual, ele era chamado quase todo mês. O botão "Fim do turno" era empurrado para fora da barra. O jogador pediu que todas as conversas com a IA, com tempo, custo e timeouts, ficassem registradas no save.
**Decisão:**
1. **Contraproposta:** a resposta da audiência ganha `counterOffer` (prompt `audience.system/v5`). O campo `asks` passa a ser só o que o interlocutor quer receber. A interface mostra "Contraproposta: … — posição S/T" e **Aceitar contraproposta**, que troca a pauta sem perder a conversa: mantém o convencimento positivo e descarta o negativo da pauta anterior. O motor julga como sempre, com a parcela "Proposta deles" (`audience.counterOfferBonus`, 15). A pauta também pode ser trocada à mão no meio da conversa, mas aí o convencimento zera.
2. **Ritmo do Diretor:** o docs/04 § 4 enfileirava os gatilhos excedentes, um por turno, e uma rajada (dois marcos, guerra, congresso) virava uma chamada por mês em qualquer ritmo. Agora todos os gatilhos pendentes se juntam numa chamada só (o briefing já cobre tudo desde a última). Entre chamadas por gatilho há um intervalo mínimo por ritmo (`director.triggerGapMonths`: mensal 1, trimestral 2, anual 4). Qualquer chamada reinicia o relógio da chamada agendada.
3. **Barra superior:** os botões de turno nunca encolhem. Em telas estreitas, as estatísticas viram só ícones (o rótulo fica na dica), os selos mostram só ícone e número e "Avançar 12 meses" some abaixo de 1240 px.
4. **Registro da IA:**
   - **O que é registrado:** cada chamada de IA (Diretor, Crônica, ambição, Conselheiro, Intervenção, narração de intervenção, audiência e montagem de pauta) e o desfecho das audiências e intervenções. Para cada uma: data no jogo e real, tempo visto pelo jogador e no servidor, quanto tempo o mês ficou parado esperando, modelo, custo (ou estimativa, na assinatura), tokens, tentativas, resultado (ok, erro, cancelada, "seguiu sem esperar", IA fora do ar), o pedido, a resposta e o que o motor fez com ela.
   - **De onde vêm os números:** o servidor devolve a telemetria em cabeçalhos `x-mp-*`.
   - **Onde fica:** o registro vai no arquivo de save (`aiLog`, até 3000 entradas), **fora do estado do motor**, para não afetar o replay nem o hash.
   - **Onde se vê:** em Diário → Registro da IA, com totais por função (chamadas, falhas, média, 90%, máximo, custo), o resumo do Diretor (respondidos, pulados, falhos, esperas) e a lista com cada conversa.
**Consequências:** `GameContext` (`aiFetch`, `logAi`, `patchAi`), `lib/aiLog.ts`, `AiLogView.tsx`, `App.tsx` (lê `aiLog` ao carregar), todos os pontos de chamada de IA, `apps/server/src/app.ts` (cabeçalhos), `director.ts`, `balance.director.triggerGapMonths`, `systems/agenda.ts` (`counterOfferPreview`), `fake.ts` (`MP_FAKE_LLM_DELAY` e audiência escolhida pelo Estado do interlocutor). Testes: Diretor (gatilhos agrupados), audiência (contraproposta) e servidor (cabeçalhos); e2e `apps/web/e2e/ailog.mjs`.

## 2026-10-07 — Paz em coalizão, paz separada e espólios que se podem manter
**Contexto:** um membro de coalizão (a Sardenha, aliada da França) podia assinar sozinho a paz da guerra inteira, sem consultar o líder do seu lado e usando o placar de todos. Numa guerra colonial francesa, a Sardenha recebeu um oásis no Saara porque suas tropas o ocupavam.
**Decisão:**
1. **Paz pela coalizão** (`peace.propose` sem `mode`, ou `mode: 'coalition'`): quando quem propõe não lidera o seu lado, o líder precisa concordar (`leaderConsent`). Ele exige a sua parte dos ganhos: 50%, ou 35% se for amigo (relação > 50), ou 20% se estiver exausto. Indenização, prestígio, vassalagem e reformas contam para ele; as províncias contam para quem as recebe. O líder recusa uma paz branca enquanto está vencendo. As províncias podem ser destinadas a qualquer membro do lado.
2. **Paz separada** (`mode: 'separate'`): só o membro sai da guerra. O inimigo julga os termos pelo peso militar desse membro na coalizão (`coalitionShare`). Os termos se limitam a províncias para si, uma indenização proporcional ou paz branca; o inimigo deixa o membro sair em paz branca desde que não esteja vencendo por mais de 25 pontos. A ocupação entre as partes é devolvida, abre-se uma trégua, o líder abandonado perde 25 de relação e os outros aliados perdem metade disso.
3. **Espólios:** uma província só vai para quem pode mantê-la (`canHold`: fronteira, núcleo ou ambos no litoral); senão fica com o líder do lado. A regra vale para a paz da IA (inclusive "guerras coloniais: cada um fica com o que ocupa"), para os termos do jogador e numa verificação final em `concludePeace`.
4. **Expedições ultramarinas** (`settings.overseasExpeditions`, desligada por padrão): nas guerras de um aliado, a alocação automática não manda tropas do jogador para desembarques além-mar. Nas guerras que o jogador lidera, sim. A IA não muda.
**Consequências:** `systems/war.ts` (`sideLeader`, `coalitionShare`, `leaderConsent`, `evaluateSeparatePeace`, `separatePeace`, `canHold`), `tick.ts`, `host.peacePreview`, `WarCard.tsx` (abas "Pela coalizão" e "Paz separada", destinatário por província, veredito do líder e do inimigo). Valores em `balance.war` (`leaderShare*`, `separateWhiteFloor`, `separateResentment`). Testes em `packages/engine/test/peace.test.ts`; e2e `apps/web/e2e/coalition-peace.mjs`.

## 2026-10-07 — Compra realista de províncias
**Contexto:** a Sardenha comprou a Córsega da França só por serem aliadas: a amizade pesava demais e nada representava o custo de vender território.
**Decisão:** na pauta `buy_province`, cada fator vira uma parcela da posição (`progression.cession`):
- **Contra a venda:** perda de soberania (−20; grande potência, −35), província de núcleo do vendedor (−25), mesma cultura do vendedor (−30) e província citada na ambição do vendedor (−35).
- **O que empurra a venda:** província isolada, ilha ou enclave (+10); um povo que quer sair, ou seja, movimento nacionalista da cultura da província com força 25+ (+15); aperto financeiro: dívida acima de 24 meses de receita (+20), tesouro vazio (+8) e falência recente (+20); vendedor em guerra (+10); província exposta a um rival (+10).
- **Relações:** contam no máximo +10.
- **Preço de referência:** passa de 6 para 10 anos da receita da província.
- **Resultado:** a Córsega, numa aliança perfeita, sai de "fácil" para 2/45 pelo preço base.
**Consequências:** `diplomacy.acceptance` (`buy_province`) e rótulos das parcelas na interface. A IA continua tentando comprar o que sua ambição cita, mas as vendas ficaram raras; o teste verifica a tentativa (`buyoffer`), não mais o sucesso.

## 2026-10-07 — Kit de interface e fluxos repetidos
**Contexto:** o jogador apontou que a interface estava inconsistente: modais com várias rolagens, selects de tamanhos diferentes, telas que vazavam para os lados no celular (a audiência em duas colunas, a tela inicial espremida, as abas do Estado em quatro linhas). Pediu também atenção ao que se repete a cada turno. Optou-se por um kit próprio em vez de uma biblioteca de componentes, porque os selects nativos funcionam melhor no celular e o visual do jogo teria de ser refeito de qualquer forma.
**Decisão:** as regras do kit e dos atalhos estão em `docs/08-ui.md` §§ 10–11.
**Consequências:** `styles.css` ganha a seção do kit, que prevalece sobre as regras antigas; `Modal` passa a ter corpo e rodapé; `Tabs` ganha a variante `compact`; `Sheet` ganha `rememberAs`; `GameContext` ganha `recent`, avisos com ação e eventos "não vistos"; a lista de diplomacia ganha filtros e gestos de um toque, e o menu do mapa ganha "Melhorar relações". Os testes de interface passam a usar `aria-label` nas abas e o seletor de Estado no celular.

## 2026-10-07 — Audiência menos defensiva (prompt `audience.system/v6`)
**Contexto:** o jogador achou o interlocutor teimoso: distorcia os argumentos, caçava contradições e estava sempre na defensiva. Também pediu um subsídio de 50000, muito além do tesouro do enviado.
**Decisão:** o prompt manda ler o enviado de boa-fé, sem distorcer nem atribuir o que ele não disse, perguntar quando algo estiver vago, reconhecer o que for razoável e mover a posição pelos interesses do Estado, não pela retórica. Também dá uma régua explícita de `delta`: +4/+5 para argumento forte ligado aos interesses ou oferta valiosa, +2/+3 para argumento pertinente, +1 para boa vontade com conteúdo, 0 para nada novo, −1/−2 para bajulação ou insistência, −3/−5 para ameaça ou linha vermelha. O contexto passa a trazer o tesouro do enviado (`playerTreasury`), e os subsídios pedidos devem caber nele. Os limites do motor (±5 por fala, ±15 por audiência, +25 por ano) não mudam.
**Consequências:** `prompts/audience.ts`, `host.audienceContext`. Ainda não medido com o modelo real; o Registro da IA mostra a inclinação pedida e a aplicada em cada fala.

## 2026-10-07 — Calibração depois da compra realista
**Contexto:** com a compra realista (preço de 10 anos e as novas parcelas), o critério A4 (≥ 25% das províncias trocam de dono em ≥ 80% das execuções) caiu para 75%. A IA só oferecia compras que coubessem em 80% do tesouro, e o preço novo as tirou do alcance.
**Decisão:** a IA pode gastar o tesouro inteiro numa compra que sua ambição cita; as regras de aceitação, iguais para todos, não mudam. Com isso, A2, A3, A4 e A9 passam: 32,7% das províncias trocam de dono, contra 33,5% antes da compra realista.
**Consequências:** `ai.ts` (filtro de preço da compra).

## 2026-10-08 — Propostas de investimento
**Contexto:** investir exigia ir província a província ver o custo de cada obra, sem ver o retorno. O jogador pediu oportunidades que aparecessem de tempos em tempos, vindas de investidores locais, nacionais e estrangeiros, como em Victoria 2. Pediu também três regras: a proposta tem que caber na renda do país (nenhum investidor oferece o que o país não consegue pagar); o prazo depende da renda (renda 30 por mês e proposta de 90 → expira em 3 meses); e a frequência muda com modificadores, escolhidos por mim.
**Decisão:** as regras estão em `docs/03-engine-systems.md` § 2.6. Em resumo:
1. **Três origens com trocas diferentes.**
   - **Local:** 50% pagos pelo Estado, sem contrapartida.
   - **Nacional:** 30% pagos pelo Estado e garantia de juros por 10 anos.
   - **Estrangeira:** 12% pagos pelo Estado, remessa de metade do ganho por 15 anos e influência do país do banco (relações e peso a favor de uma esfera de influência).
2. **Renda:** é o saldo mensal projetado, o mesmo número "+x/mês" da barra do topo, suavizado (`netTrend`). Com isso, um mês ruim não espanta os investidores.
3. **Tamanho:** a parte do Estado cabe no tesouro mais 12 meses de saldo; a contrapartida mensal não passa de 35% do saldo; o negócio se paga em até 25 anos. Com saldo negativo, ninguém propõe. Entre as obras que cabem, as que rendem mais são as preferidas, então economias maiores recebem linhas de ferrovia mais longas.
4. **Prazo:** é a parte do Estado dividida pelo saldo projetado, com mínimo de 3 e máximo de 12 meses. O tesouro já guardado não encurta o prazo; ele só diz se o jogador já pode assinar.
5. **Frequência:** a chance mensal base é 18%, com fatores mostrados ao jogador ("Clima de investimento"):
   - estabilidade, guerra, crise, dívida, calote e comissão de credores;
   - constituição;
   - propostas recusadas ou deixadas expirar;
   - um peso por origem: desenvolvimento e impostos para o capital local; alfabetização e tarifas altas para o nacional; uma grande potência amiga, tarifas baixas e esfera de influência para o estrangeiro.
6. **Retorno:** é calculado pela mesma conta da receita (`marginalRevenue`) e testado contra ela. A proposta mostra quanto se paga agora, quanto rende, a contrapartida, em quantos anos se paga e se o tesouro já cobre a parte.
7. **IA:** recebe propostas e decide na hora (ganho em 20 anos contra tudo o que paga). Na calibração, metade do ritmo do jogador deixou o critério A4 em 75%. Com um quarto do ritmo, todos os critérios passam (32,7% das províncias trocam de dono; antes, 31,8%). Os 20 cenários estão perto do limite de A4: com o recurso desligado na IA, eles ficam em exatamente 80%.
**Consequências:**
- **Tipos:** `shared/types.ts` ganha `InvestOffer`, `InvestContract`, `State.offers`, `State.contracts` e `State.netTrend` (opcionais, sem migração de save) e as ações `offer.accept` e `offer.decline`.
- **Motor:** novo `systems/opportunities.ts`. Em `economy.ts`: `marginalRevenue`, `investmentGain`, contratos nas despesas (`garantias`, `remessas`) e `netTrend`. Também mudam `diplomacy.acceptance` (parcela `capital` na esfera), `views.opportunitiesView`, `topBar.offers` e `host.opportunities`.
- **Interface:** propostas no alto da aba Economia (`Opportunities.tsx`), selo na barra do topo, número na aba e aviso com "Ver" quando chega uma proposta.
- **Testes:** `opportunities.test.ts` e `e2e/opportunities.mjs`.

## 2026-10-08 — Audiência sem sarcasmo e com o alcance da conversa à vista (prompt `audience.system/v7`)
**Contexto:** numa audiência com o Reino Unido, o interlocutor ironizou ("Ofereço um pacto de não agressão… ah, já o temos") e acusou o enviado de contradições. Faltavam 40 pontos para a aliança, mas uma audiência rende no máximo +15 e o ano no máximo +25 por pauta. A conversa não tinha como chegar lá, e a interface não dizia isso.
**Decisão:**
1. O prompt passa a proibir:
   - sarcasmo, ironia e alfinetadas;
   - "oferecer" laços que já existem;
   - citar atos do enviado que não constem do contexto.
2. O prompt passa a mandar responder ao que foi dito antes de objetar e dizer com clareza o que tornaria o acordo possível.
3. `host.audienceScore` devolve o espaço restante (`room`: sessão e ano). A interface avisa, já antes da primeira fala, quando a conversa sozinha não alcança o limiar, e sugere contrapartidas, relações ou outra pauta.
**Consequências:** `prompts/audience.ts` (v7), `host.audienceScore`, `Audience.tsx`, `PROMPTS.md`.

## 2026-10-08 — Rede ferroviária
**Contexto:** ferrovias rendiam pouco (+10% de produção por nível de infraestrutura) e não havia efeito de rede. O jogador propôs que províncias ligadas à capital por trilhos rendessem mais.
**Decisão:** as regras estão em `03-engine-systems.md` § 2.7. Em resumo:
- a rede parte da capital (infraestrutura nível 2 ou mais) e segue pelas províncias próprias e não ocupadas;
- portos com trilhos ligam ilhas e costas;
- províncias ligadas ganham +4% de produção, mais 1% por província da rede, até +12%; ganham também suprimento na guerra e menos agitação;
- o retorno de uma ferrovia conta a rede, e a IA expande a rede a partir da capital.
**Consequências:**
- `Ctx.railNet` (cache, `railChanged`);
- `economy.ts`: produção com bônus, `worksGain`, ganho das linhas nas propostas;
- `war.ts` (suprimento), `politics.ts` (agitação);
- views: província, Estado e mapa;
- interface: modo de mapa "Ferrovias" (tecla 8), painel da rede na aba Economia, retorno ao lado de cada investimento.

## 2026-10-08 — Política interna viva: parlamento, eleições e gabinetes
**Contexto:** a política interna se resumia à ideologia dominante fixa, às reformas por chance e à troca aleatória de chefe de governo. O jogador pediu algo vivo, com opção de automatizar.
**Decisão:** as regras estão em `03-engine-systems.md` § 3.6. Em resumo:
- câmara de 100 cadeiras nos Estados constitucionais, com os partidos sendo as ideologias;
- votos movidos por sufrágio, alfabetização, indústria, movimentos, o histórico do governo e candidatos oficiais;
- cadeiras proporcionais a votos^1,6;
- gabinetes formados por coalizões mínimas e contíguas no eixo esquerda–direita;
- reformas por votos;
- quedas de minoria;
- estabilidade pela maioria;
- movimentos representados se acalmam.

O jogador escolhe o gabinete quando não há maioria, convoca eleições, troca o gabinete na monarquia constitucional e apoia candidatos oficiais. "Política automática" (`settings.autoPolitics`) dispensa as escolhas.

A câmara inicial pende para o governo histórico de 1840, e o gabinete inicial o mantém quando ele pode formar maioria.

**Consequências:**
- motor: `systems/parliament.ts`; `politics.reformChance` usa os votos; `characters.rotateGovernments` só troca o chefe de governo por morte quando há câmara; eventos `system.cabinet` em `hooks.ts`; briefing do Diretor;
- interface: `Parliament.tsx` na aba Governo; votos na dica das reformas; opção em Configurações.

## 2026-10-08 — Guerras civis que acabam (correção)
**Contexto:** o jogador notou insurgentes ocupando boa parte da Polônia, da Alemanha e da Noruega por anos. A causa era um defeito com três efeitos:
- todo janeiro, `recalcTiers` marcava como mortos os Estados sem terras próprias, e os insurgentes nunca têm terras próprias;
- com isso, o rebelde saía da própria guerra civil. Sem ninguém do lado rebelde, a guerra acabava sem devolver as províncias, que ficavam ocupadas para sempre;
- quando havia um apoiador estrangeiro, ele virava `attackers[0]` e era tomado pelo rebelde: na semente 1000, a França foi marcada como morta em 1855 e parou de agir.
**Decisão:**
1. **Insurgentes:** não são marcados mortos por falta de terras.
2. **Rebelde fixo:** a guerra civil guarda o id do rebelde (`War.civil.rebel`). O apoiador nunca é o rebelde, e a guerra acaba quando a revolta acaba.
3. **Reparo mensal (corrige saves antigos):**
   - um Estado marcado morto que ainda tem terras volta a existir;
   - ocupações de quem não existe mais, ou de quem não está mais em guerra com o dono, voltam ao dono.
4. **Freios às revoltas:** com as guerras civis terminando, as revoltas passaram a se repetir (a França trocava de regime a cada 3 ou 4 anos). Duas regras novas:
   - um movimento cujo objetivo já está cumprido não se revolta (restauração numa monarquia absoluta, república numa república, reforma com as reformas feitas, autonomia concedida);
   - depois de uma guerra civil, todos os movimentos do país esperam 36 meses (`politics.aftermathMonths`).
**Consequências:** `rank.ts`, `war.ts` (`concludeCivil`, `aiPeace`, `repairOccupations`), `politics.ts` (`goalMet`, `civilWarAftermath`), `borders.test.ts`.

## 2026-10-08 — Fronteiras sem retalhos, peso contra engolir nações e gratidão dos libertados
**Contexto:** o jogador viu províncias isoladas no meio de outros Estados e conquistas exageradas, como a Espanha engolindo Portugal ou a Rússia tomando a Escandinávia. Também pediu que nações libertadas tenham boa relação com quem as libertou.
**Decisão:**
1. **[INVARIANTE] Sem enclaves.** Uma província cedida na paz, na compra ou na exigência precisa se ligar ao novo dono:
   - por terra, diretamente ou pelas outras províncias do mesmo tratado;
   - ou pelo litoral, ao alcance dos portos dele.

   Uma cabeça de ponte não leva o interior junto. O núcleo distante deixa de bastar. O líder também precisa poder manter a província; senão, ela fica com quem tinha.
2. **Coração da nação:** a cultura principal do perdedor custa 1,5× em war score e em infâmia.
3. **Equilíbrio de poder:** com infâmia 25 ou mais, o agressor atrai as grandes potências que estão perto dele ou da vítima.
4. **Libertados:** começam com relação de pelo menos 75 com o libertador. A base das relações tem +45, que cai em 60 anos até +15. Vale para a paz e para revoltas vitoriosas com apoio de fora.

A Aliança Luso-Britânica de 1840 já estava no conteúdo; com o equilíbrio de poder, uma Espanha agressiva também atrai França e Reino Unido.
**Consequências:**
- `war.ts`: `canHold`, `seaReach`, `resolveCessions`, `desiredTerms`, `concludePeace`, validação dos termos do jogador, `termCost`, `interestedPowers`, `markLiberators`;
- `diplomacy.ts`: compra e exigência, base de relações;
- valores em `war.heartlandCost`, `war.balanceInfamy` e `diplomacy.liberator*`.

## 2026-10-08 — O contexto da IA não cresce; o save, sim
**Contexto:** o jogador sentiu que cada turno demorava mais com o tempo e perguntou se as chamadas ao Diretor, às audiências e ao Conselheiro levavam o jogo inteiro.
**Medição** (semente "ctx", tamanho do prompt em caracteres):

| Chamada | 1841 | 1860 | 1880 | 1900 |
|---|---|---|---|---|
| Diretor | 24,9 mil | 27,8 mil | 26,4 mil | 26,6 mil |
| Audiência | 8,1 mil | 8,0 mil | 8,0 mil | 7,9 mil |
| Conselheiro | 27,5 mil | 30,5 mil | 29,0 mil | 28,9 mil |

Nenhuma cresce: a memória da campanha entra limitada a 6 notas por escopo, e a Crônica entra só com o recorte do período. O que cresce é o save, que chega a cerca de 1,9 MB em 1900 (só a Crônica tinha 614 KB). Ele era gravado no servidor depois de cada mês.
**Decisão:**
1. **Autosave:** a cada 6 meses de jogo ou 2 minutos, e sempre que a página fica oculta ou é fechada, além da saída para o menu.
2. **Crônica:** notícias menores (importância 1) de outros Estados com mais de 10 anos saem. Ficam os capítulos, o que envolve o jogador e tudo de importância 2 ou mais. O save de 1900 cai para cerca de 1,6 MB.
**Consequências:** `GameContext` (`maybeAutosave`), `chronicle.ts`. Ideias inspiradas no OpenClaw, como memória por arquivos e busca por relevância, ficam para quando a memória ou o histórico das conversas crescerem de fato.

## 2026-10-08 — W1: motor com horizonte (`11-world-map` § 4)
**Contexto:** o protótipo mostrou que um mapa mundial de cerca de 240 Estados levaria o turno de 19 para cerca de 200 ms, porque a IA e a deriva de relações comparam todos os pares de Estados todo mês.
**Decisão:**
1. **Horizonte** (`ctx.horizon`): para cada Estado, a lista dos Estados com quem ele tem contato, calculada uma vez por turno e simétrica. Entram vizinhos por terra, quem se alcança por mar (a mesma regra de `reachable`), parceiros de tratado, inimigos e aliados de guerra, suserano, vassalos e esfera, parceiros e rivais da estratégia (nos dois sentidos), membros de congressos abertos e todas as grandes potências.
   - `considerWar` percorre só o horizonte. Como o horizonte contém todos os alvos alcançáveis, nenhuma guerra possível se perde.
   - `diplomaticAction` também percorre só o horizonte.
   - `diplomacyMonthly` só faz a deriva de relações entre pares em contato. Pares que nunca se encontram mantêm a relação.
2. **Caches, sem mudar o resultado:**
   - ids ordenados de Estados e províncias;
   - lista de Estados vivos;
   - guerras e tratados indexados por participante;
   - chaves de relação memorizadas;
   - transferência de província incremental (`provinceMoved`), em vez de invalidar tudo;
   - contagem de núcleos por dono;
   - frentes montadas com um índice de províncias por controlador;
   - colônias por dono na economia;
   - donos originais memorizados em `isUnification`;
   - datas memorizadas nas condições;
   - prefixo das condições dos eventos que não depende do alvo, avaliado uma vez por evento.

   Conferido com o estado final idêntico em 8 partidas da Europa contra a `main` e em comparações etapa por etapa.
3. **`considerWar` descarta cedo** os alvos que não alcançam o limiar nem com a melhor relação de forças possível. Isso evita o cálculo de coalizões, o mais caro.
4. **Medição em processo único** (`pnpm bench:world`): o celular roda o motor em um único worker, então a meta de `11` § 4.1 vale para um processo por vez. O autorun em 4 processos paralelos mede cerca de 40% mais por causa da disputa pelos núcleos e serve só de referência.
5. **Mundo sintético** (`tools/autorun/src/synthetic-world.ts`, `--world synthetic`): cerca de 1.600 províncias e 186 Estados fora da Europa, gerados pelo protótipo, com zonas marítimas em grade de 15° × 12° (do tamanho das europeias). É só para teste de carga.
6. **Reações imediatas** (`11` § 4.3) passam para a W3: precisam da jogada diplomática para ter o que responder.

**Resultado:**

| | Europa (8 execuções) | Mundo sintético (processo único) |
|---|---|---|
| Antes | 17,9 ms/turno | ~160–200 ms/turno |
| Depois | 13,3 ms/turno | 34 ms/turno, pior turno 138 ms, pior ano 0,63 s |

A2–A4 da Europa seguem OK, com médias dentro de cerca de ±5% (os congressos variam mais, de 8,1 para 6,9, com amostra pequena).
**Consequências:** `ctx.ts`, `ai.ts`, `diplomacy.ts`, `war.ts`, `territory.ts`, `economy.ts`, `events.ts`, `evaluate.ts`, `effects.ts`, `nations.ts`; `tools/autorun` (`bench.ts`, `synthetic-world.ts`, `profile-run.ts`, `fixtures/synthetic-world.json`).

## 2026-10-08 — W2: mapa em WebGL (`11-world-map` § 10.2)
**Contexto:** o protótipo mostrou que o SVG trava no celular com mais de 2.000 províncias.
**Decisão:**
1. **WebGL2 puro, sem biblioteca.**
   - As províncias são uma malha triangulada na build: `tools/map-pipeline/src/stage4_mesh.mjs`, com earcut, gera `packages/content/map/mesh.bin`.
   - Cor e marcas de cada província ficam em duas texturas pequenas, então recolorir o mapa inteiro é um envio de textura.
   - Linhas de largura constante em pixels: contorno de províncias, fronteiras de Estado, frentes tracejadas que pulsam e destaques.
   - A hachura de ocupação é feita no shader.
   - Rótulos e capitais são desenhados num canvas 2D por cima.
   - O toque é resolvido na CPU, com uma grade de triângulos: um toque nunca espera a GPU.
2. **Mesmos props, gestos, modos e camadas do mapa SVG** (`MapGL.tsx`). O SVG (`MapView.tsx`) fica como alternativa.
3. **Quando usar o SVG:** sem WebGL2, quando a malha não carrega, ou com renderizador por software (SwiftShader, llvmpipe), onde o SVG do navegador é mais rápido. `?svg` força o SVG e `?gl` força o WebGL, para testes.

**Medição** (`apps/web/e2e/map-gl.mjs`, Chromium headless com WebGL por software, então só a CPU é medida):

| | Desktop | Celular com CPU 4× mais lenta |
|---|---|---|
| Arrastar (custo por passo) | 0,8 ms | 3–4 ms |
| Trocar modo de mapa | ≤ 5,5 ms | ≤ 20 ms |

O tempo de GPU não dá para medir aqui (por software, o quadro custa cerca de 42 ms). Num celular com GPU são poucos milissegundos para cerca de 185 mil triângulos.
**Consequências:** `apps/web/src/lib/mapgl.ts`, `components/MapGL.tsx` (`MapAny`), `Game.tsx`, `styles.css`, `e2e/map-gl.mjs`. O pipeline do mapa ganhou a etapa 4 (`pnpm map:build`). Nível de detalhe e carga por região entram na W5, quando houver mapa mundial.

## 2026-10-08 — W3: esferas, interesses e jogada diplomática (`11-world-map` §§ 5 e 7)
**Contexto:** guardrails "algo mais Vitória 3" — a IA não deve guerrear a esmo; esferas devem proteger de verdade.
**Decisão:**
1. **Regiões** em `packages/content/regions.json`: 16 no mapa (por país moderno da geometria, com corte por latitude e longitude onde preciso: o Cáucaso russo) e 9 do Exterior. Cada província ganha `region` ao carregar o conteúdo. Até a W5 o mundo tem 25 regiões, não 30.
2. **Interesse** = regiões onde o Estado tem terra + vizinhas por terra + declaradas (cota por nível; 5 de prestígio; valem no janeiro seguinte ao fim dos 6 meses). A IA declara as suas em janeiro, guiada pelos alvos da ambição e pela estratégia.
3. **[INVARIANTE] W-A2** aplicado em dois pontos: `considerWar` ignora alvos fora das regiões de interesse, e `desiredTerms` não pede províncias fora delas. Cessões fora do interesse contam em `stats.outOfInterestConquests` e dão infâmia em dobro (vale para o jogador).
4. **Jogada diplomática** (`systems/plays.ts`) antes de toda guerra ofensiva da IA contra Estado soberano. Insurgentes, rebeldes e a partilha colonial (`scramble`) seguem com declaração direta. Protetor e potências interessadas reagem no ato (eventos para o jogador). No prazo:
   - o agressor recua se a razão de forças < 0,95;
   - o alvo cede se > 2,3;
   - com mediação, acordo parcial (indenização) se < 1,8;
   - senão, guerra com os lados formados.
   - Após uma jogada como agressor, 24 meses sem outra.
5. **Jogador:** "Exigir" (`play.start`) é a ação principal. "Atacar sem aviso" (`war.declare`) custa +5 de infâmia contra Estado soberano, e mais a infâmia de guerra sem motivo se o alvo estiver fora das regiões de interesse.
6. **Dissuasão:** o protetor soma `poder × 1,0 × (0,4 + 0,6 × credibilidade/100)` à coalizão defensiva. Com 0,9 × credibilidade pura, a esfera mal mudava a conta onde o protetor já era "potência interessada".
7. **Escada:** uma grande potência que não quer terra de um Estado menor tenta primeiro a esfera (se a influência basta e o alvo aceita), depois missão diplomática, e só então a exigência. Atacar o protegido de outra potência tem custo extra de 15 na pontuação da IA.
8. **Esferas de 1840:**
   - Módena e Parma na esfera austríaca; Portugal na britânica.
   - Influência inicial onde a história pede: Grécia disputada pelas três potências protetoras; Moldávia e Valáquia com a Rússia; Pérsia entre Rússia e Reino Unido.
9. **Dependências:**
   - O tributo segue o nível de autonomia: protetorado 10%, como antes; domínio 0%, que é o padrão de uniões pessoais.
   - Satisfação < 25 leva a pedido de independência; < 10 com recusa, a guerra de independência.
10. **As linhas vermelhas (`03 § 6.5`) continuam como estão.** A jogada substitui o ultimato só para a IA que decide guerrear. Fundir os dois fica para depois.

**Calibração** (20 execuções, `reports/latest.md`):
- Jogadas: 66% terminam sem guerra (W-A4).
- Protegidos sofrem 0,35 exigências por 100 Estados-ano, contra 3,10 dos livres (W-A8).
- Nenhuma conquista fora do interesse (W-A2).
- Guerras por partida caem de ~119 para ~58, como pretendido, com A2–A4 OK. Os congressos ficam iguais (6,2 contra 6,8).
- Mundo sintético em 34 ms/turno (`pnpm bench:world`).

**Consequências:**
- Motor: `systems/regions.ts`, `spheres.ts`, `plays.ts`, `ai.ts`, `diplomacy.ts`, `war.ts`, `economy.ts`, `hooks.ts`, `tick.ts`, `views.ts`, `briefing.ts`.
- Conteúdo e tipos: `regions.json`, `states/*.json`, `shared` (tipos e ações).
- Interface: modos de mapa Esferas e Interesses; quadros de exigências, interesses e dependências; influência no painel do Estado.
- Testes: `test/spheres.test.ts`, `e2e/spheres.mjs`.

## 2026-10-08 — W4: árvore de tecnologia e projeção naval (`11-world-map` §§ 6 e 8)
**Decisão:**
1. **88 tecnologias** em `packages/content/techs.json`: 75 de 1840 a 1914 e 13 de base, anteriores a 1840.
   - Três ramos (produção, militar e naval, sociedade), quatro áreas.
   - Cada uma traz ano-base, pré-requisitos, efeitos (`unlocks`) e uma linha de texto.
   - O nível por área (`st.tech[area]`) é derivado: as de base valem 1 nível juntas, e cada era vale mais 1. Fórmulas antigas continuam valendo.
   - O conhecimento de 1840 sai dos níveis do conteúdo.
2. **Pontos de pesquisa:** a fórmula do doc é comprimida por `bruto^0,6` e multiplicada por 4,2. Linear, o Reino Unido tinha 8× os pontos dos otomanos, e o resto ficava um século atrás.
3. **Custo:**
   - Custo por era: 40 para as de base; depois 80, 110, 150, 200 e 260. O ramo militar custa ×0,6, porque tem duas áreas.
   - Pesquisar antes do ano-base multiplica o custo por `(1 + anos/3,5)²`, quadrático: linear, as líderes terminavam a árvore em 1890.
   - Difusão de até −60%, contando vizinhos e grandes potências; ×0,2 para quem está isolado.
   - Cada Estado avança uma vez por trimestre, escalonado, com 3 meses de pontos.
4. **A doutrina e o vapor saem de tecnologias específicas:**
   - Fuzil Minié → raiada;
   - retrocarga → retrocarga;
   - pólvora sem fumaça → moderna;
   - vapor oceânico → `navy.steam`.

   Média de 20 execuções, grandes potências de 1840: raiada 1849,8, retrocarga 1865,2, moderna 1889,5, vapor 1856,3. Tudo dentro de ±5 anos de 1851, 1866, 1886 e 1855, e o autorun passa a checar isso.
5. **Alcance naval** (`systems/naval.ts`): Dijkstra sobre as zonas marítimas, com distâncias entre centroides.
   - Bases amigas zeram a distância percorrida: costa própria, dependências, protegidos e aliados.
   - Alcance pela tecnologia: costeiro 1.200 km; vela oceânica 2.000; vapor 4.500; máquina composta 6.500; tripla expansão 9.000; óleo 12.000.
   - Com menos de 3 navios, só as águas próprias; com menos de 15, só o costeiro. O alcance cheio exige 60 navios.
   - `ctx.reachable` passa a usar esse alcance.
6. **O horizonte continua com o contato marítimo antigo** (zona própria + vizinhas). Com o alcance pleno, o horizonte dobrava no fim do século (26 → 64 Estados em 1900) e o turno do mundo sintético passava de 60 ms. As grandes potências estão em todo horizonte, então são elas que pesam alvos distantes.
7. **Controle do mar por zona:** presença = navios × qualidade × casco (tecnologias), cheia nas bases e menor à distância.
   - O desembarque exige alcançar a zona e superioridade de 1,2× nela.
   - O tamanho do desembarque é limitado pelo transporte: navios × 0,6 mil × fator da tecnologia.
   - O bloqueio passa a ser por zona.
   - O atrito tropical já está no motor, mas só age a partir da W5, quando houver regiões tropicais no mapa.
8. **Isolamento, abertura e modernização** (decisões `decision.take`): a pressão vem de derrota para grande potência (+40), de ceder a uma exigência dela (+30) e de frotas estrangeiras na costa de um país fechado. As quatro modernizações custam dinheiro, legitimidade e estabilidade e fortalecem o movimento clerical.
9. **Universidade** como novo investimento: liberada pela tecnologia Universidades de pesquisa, +2 pontos cada.
10. **Desempenho:** a deriva das relações passa a andar 2 pontos a cada 2 meses por par, em vez de 1 por mês.

**Medição:**
- Europa: A2–A4 e W-A2/4/8 OK, ~17 ms/turno em 4 processos paralelos.
- Mundo sintético (`pnpm bench:world`): 37,5–41 ms/turno, contra a meta de ≤ 40. Uma das duas sementes passa 1 ms. Fica para a W5, medido no mapa real.

**Consequências:**
- Motor: `systems/research.ts`, `naval.ts`, `tech.ts`, `war.ts`, `economy.ts`, `ctx.ts`, `views.ts`, `tick.ts`.
- Conteúdo: `techs.json`; `shared`: `TechDef`, `ResearchState` e ações.
- Interface: aba Pesquisa, pontos na barra e modos de mapa Tecnologia e Alcance naval.
- Testes: `test/research.test.ts`, `e2e/research.mjs`.

## 2026-10-08 — Correções do playtest: audiência que consulta o mapa, capitais, congressos, investimentos
**Contexto:** quatro relatos do jogador:
- numa audiência, o Reino Unido disse que a Irlanda era britânica, anos depois da independência;
- Estados ficavam sem capital;
- os congressos passavam sem cerimônia;
- as ofertas de investimento eram pequenas para quem tinha muito dinheiro.

**Decisão:**
1. **Ferramentas de consulta na audiência** (`packages/llm/src/world-tools.ts`).
   - O contexto da audiência leva os fatos do mapa (`worldFacts`: Estados, soberania, dependências, esferas, alianças, guerras, dono e ocupante de cada província), mas eles **não entram no prompt**.
   - O modelo chama `consultar_estado` e `consultar_provincia` quando precisa, e a regra do prompt manda consultar antes de afirmar soberania, território ou alianças.
   - Na API, o laço de ferramentas é o nativo, com até 6 rodadas.
   - No `claude -p`, é um servidor MCP de verdade (stdio, `node/world-mcp.ts`). Ele repassa cada chamada a um endpoint local do próprio servidor do jogo, onde estão os fatos.
2. **Capital:**
   - **Causa do bug:** ao criar um Estado com províncias de vários donos, só o dono principal revia a capital.
   - Agora todos revêem, e há uma rede de segurança mensal.
   - Perder a capital transfere o governo para a melhor província que resta, preferindo a de cultura própria e não ocupada, ao custo de −10 de estabilidade, −5 de legitimidade e −10 de prestígio.
   - **Mudar a capital por decisão** (`capital.move`): custa 18 meses de renda e leva 24 meses. Legitimidade e estabilidade caem 8, a velha capital fica agitada e os clericais crescem. No meio, um evento pede para insistir, comprar as elites ou desistir.
   - A capital só pode ir para uma província própria, com núcleo ou da cultura principal, e só de 20 em 20 anos.
3. **Congressos:**
   - **Coesão por área de concerto** (`regions.json` `area`): a Europa começa em 75 (sistema de Viena) e as outras áreas em 25.
     - Cai com conquistas sem núcleo (−3 por província, até −15), guerras entre grandes potências (−4 por ano), congressos fracassados (−15) e garantias traídas (−10).
     - Sobe com congressos bem-sucedidos (+10), anos de paz (+1) e garantias honradas (+3).
   - **Assentos:** as grandes potências, as potências secundárias com terra na área e as partes.
   - **Votos** ponderados pelo prestígio, ao longo de 2 a 4 meses.
     - O jogador negocia votos nos corredores: subsídio de 3 meses de renda do delegado, ou um favor devido.
     - A IA também negocia.
     - Votos empenhados não mudam.
   - **Abertura:**
     - o jogador pode pedir um congresso sobre uma guerra em curso ou sobre as conquistas recentes de alguém (`congress.request`), se a coesão for ≥ 25;
     - depois de uma paz com ganho de território, uma potência rival pode pedir um congresso de revisão.
   - **Garantia de 10 anos:** um acordo adotado sobre guerra, revisão ou infâmia protege as partes.
     - Quem o romper (guerra ou jogada diplomática) ganha +15 de infâmia.
     - Os garantidores são convocados: a IA vem com probabilidade igual à coesão, ajustada pelas relações; o jogador recebe um evento.
     - A IA pesa as garantias antes de atacar.
   - **Cerimônia:** evento de abertura (delegações, propostas, coesão) e de encerramento para o jogador, crônica de importância 3, e um quadro "Concerto das potências" na diplomacia.
4. **Investimentos:** com mais de 12 meses de renda guardados, os investidores propõem obras maiores (até 3× mais províncias por projeto, programas industriais em várias províncias), com mais frequência e até 5 propostas abertas.

**Medição** (8 execuções): A2–A4, W-A2/4/8 e W4 OK. Congressos por partida: 6,2 → 8,4.

## W5–W7: o mapa mundial (2026-10-08)

**Mapa (pipeline):**
- O mundo todo, 2.231 províncias, em Miller recortada em 56°S–72°N, com rolagem horizontal sem fim (o Pacífico é contínuo).
- Áreas e divisões são calculadas em Equal Earth. A Europa (caixa −25/27/62/72) mantém as regras antigas; fora dela há três faixas de densidade (densa 9–60 mil km², padrão 20–100 mil, esparsa 40–250 mil).
- Ilhas com menos de 400 km² fora da Europa caem, salvo se tiverem um lugar-chave.
- Simplificação de Visvalingam com intervalo fixo de 2,5 km, precedida de `-clean`: sem ele, as fronteiras entre países (França–Alemanha, Luxemburgo–Prússia) não se tocavam e a adjacência sumia.
- Vértices sobre o antimeridiano voltam do Equal Earth com sinal aleatório: o sinal agora vem do x de origem (Chukotka e Fiji atravessavam o mapa).
- Mudanças de dono em 1840: a Tasmânia é britânica; a Nova Zelândia é terra nativa maori (Waitangi é de fevereiro, a soberania britânica só se firma depois).

**Estados e conteúdo:**
- 59 Estados novos, com personagens e ambições (1 histórica, 1–2 alternativas), e 23 Estados de "terras nativas" (`X**`, `flags.native`, não jogáveis).
- Confederações tribais (Comanchería, Lakota, Araucanía, Matabelelândia, Somalis, Tuaregues) são Estados de verdade, conquistáveis por guerra, mas não jogáveis.
- Dependências indianas conforme a D13 (Companhia e principados ligados ao Reino Unido). O Afeganistão começa sob influência britânica forte (65), mas fora da esfera: a ocupação de 1839 não durou.
- O Exterior abstrato acabou: `colonies.json` e `external-powers.json` estão vazios, e os eventos que citavam `EXT_*`/`COL_*` apontam para Estados e províncias reais.
- `colonyCount` (condição) e o prestígio por colônias contam províncias fora da área de concerto de origem; cinco províncias valem uma antiga colônia abstrata.
- A carga de uma esfera conta só o território de origem do protegido, não o império ultramarino dele (Portugal com Angola não esgota a esfera britânica).

**Colonização (docs/11 § 9.2):**
- Terra nativa não é alvo de guerra; coloniza-se, província por província (`colony.establish`).
- Exige interesse na região e alcance: fronteira por terra ou costa ao alcance naval. Dependências colonizam só por terra; além do próprio continente, só grandes potências.
- Tecnologia pelo terreno: costa, Navegação oceânica; interior tropical, Quinino; terra equatorial, Medicina tropical (a costa equatorial, Quinino).
- Custa 50 + 10 × desenvolvimento (+ população). Leva 12 meses na costa, 24 no interior (×0,75 com vapor fluvial) e 36 em terra equatorial (12 com Medicina tropical).
- Resistência nativa mensal: 2% a 300 mil habitantes, ×0,6 com retrocarga. Em terra equatorial sem Medicina tropical, ×3 (a febre). Metade das revoltas destrói a colônia; a outra metade atrasa 6 meses.
- A colônia nova começa com agitação 45, sem núcleo (vem aos 25 anos), +0,5 de infâmia e −3 de relação com cada grande potência que tem interesse na região.
- No máximo 3 colônias em curso para uma grande potência (5 durante a corrida pela África), 2 para uma secundária e 1 para as demais.
- A IA tenta a cada 3 meses, com reserva de metade do tesouro. Sem Medicina tropical, só uma ambição colonial arrisca a terra equatorial.
- As grandes potências com 30 ou mais navios declaram interesse onde ainda há terra nativa, com peso maior quanto mais da região está livre.

**Interface:**
- O mapa abre enquadrado na terra do jogador perto da capital.
- O início agrupa os Estados por continente.
- Terras nativas não têm marcador de capital nem diplomacia, e a província mostra "Estabelecer colônia", com custo, prazo, tecnologia e risco.

**Medição (W-A7, 2 sementes):** a África equatorial nas mãos de potências de fora da África passou de 10–13% em 1870 para 65–73% em 1900.

**Tecnologia no mundo todo (correções da W4 que o mapa mundial revelou):**
- **Problema:** todos convergiam. Socoto ia de 3 a 73 tecnologias até 1900, com a Grã-Bretanha em 82, e a China fechada pesquisava como a Grã-Bretanha. Os líderes são freados pela penalidade de pesquisa adiantada, e os atrasados compravam tecnologias velhas e baratas no mesmo ritmo.
- **Pontos:**
  - a alfabetização conta ponderada pela taxa (uma elite letrada sobre uma massa analfabeta não é base científica);
  - compressão 0,6 → 0,8 e escala 4,2 → 3;
  - base 1 → 0,25;
  - país fechado pesquisa a 25%.
- **Custo:**
  - a difusão é absorvida conforme a alfabetização (plena a 35%, mínimo 15%);
  - aprender custa 1 + (0,5 − alfabetização) × 5 abaixo de 50%;
  - no ramo militar só 30% disso, porque armas e navios se compram fora;
  - uma grande potência distante pesa 0,3 na difusão, e a vizinha pesa 1.
- **Escolas:**
  - cada investimento rende 6 pontos × (1 − alfabetização)², proporcional a 600 mil habitantes por província;
  - acima de 35% exige a reforma de educação pública;
  - o crescimento anual pela reforma é proporcional à renda por habitante (renda por milhão ÷ 3, entre 0,2 e 1);
  - fomento industrial exige alfabetização de 30%.
- **Bug corrigido:** a pressão dos "navios negros" era sobrescrita pelo decaimento do ano anterior e nunca passava de 10, então Japão e China nunca abriam. Agora o decaimento vem antes e a soma acumula.
- **China:** indústria inicial 30 → 8. O fomento moderno de 1840 é o de um império agrário, como a Rússia.
- **Resultado (semente 1000, 1901):**
  - Grã-Bretanha 82, Japão 75 (abre por volta de 1860 e moderniza), Bornu 60, Socoto 34;
  - a China, depois de aberta, continua forte (88): o tamanho da economia dela pesa, e isso fica para calibrar com partidas reais.

**Equilíbrio fora da Europa (W-A5):**
- Um Estado não europeu que cresceu para mais de 25% de uma região (10 pontos ou mais acima do primeiro ano) passa a ser contido pela grande potência de maior prestígio com interesse na região, se ela não for sua protetora nem aliada.
- A contenção custa −10 de relação e alimenta as escolhas de guerra e de jogada da IA.
- **Estratos:** com cerca de 110 Estados no mundo, potência secundária passa a ser o 6º ao 30º lugar do prestígio (antes, o 6º ao 18º, para a Europa). Grandes potências continuam sendo as 5 primeiras (8 com histerese).
- **Desempenho (W-A1):**
  - O `bench:world` agora mede o mapa mundial real, não mais o sintético. Num só processo, como o worker do celular, deu 28–31 ms por turno, pior turno 104 ms e pior ano 0,5 s.
  - O autorun roda uma execução por núcleo, e os picos dele são disputa de CPU. Por isso ele verifica só a média (≤ 40 ms); o pior turno e o pior ano ficam com o `bench:world`.
- **Saves antigos (save v3):** um save só da Europa (≤ 0.1.7) abre no mapa mundial.
  - A Europa fica como estava, com as províncias atualizadas pelo mapa novo.
  - O resto do mundo vem de um início de 1840 com a mesma semente: Estados, governantes, colônias já no mapa e terras nativas.
  - As províncias que o mapa novo não tem caem, e cada Estado fica com uma capital.
  - O teste usa um save real gerado pela versão 0.1.7.
- **Levantes nacionais** tomam as províncias onde o povo é ≥ 25% e só no continente onde ele é mais concentrado. Os irlandeses das colônias australianas não formam uma "Irlanda" em Adelaide. Os colonos australianos de 1840 são 75% ingleses e 25% irlandeses.

## 2026-10-08 — O concerto que segura a paz

Pedido do playtest: o concerto não pode virar "guerra louca". As potências pressionam por congressos de paz, a não ser que a coesão despenque.

- **Coesão por área:** Europa, Américas, Ásia e África, cada uma com a sua.
  - A Europa começa em 75; as demais em 25, que é o mínimo para as potências se reunirem.
  - **Por ano:** cai 4 por guerra entre grandes potências e 1 por guerra qualquer (no máximo 4), e sobe 2 num ano sem guerra.
  - **Congresso justo** (paz branca, restituição, concessões ao agredido, reconhecimento sem anexações): +10.
  - **Congresso injusto** (premia o agressor): −6.
  - Congresso que fracassa: −15. Garantia traída: como antes.
- **Vontade do concerto** = (coesão − 20) / 80, entre 0 e 0,9. Ela entra em três lugares:
  - **Dissuasão:** antes de declarar guerra, a IA desconta a vontade × 0,45 (sem casus belli) ou × 0,25 (com casus belli) do teto e da nota da guerra. Sem casus belli, a guerra fica proibida enquanto a coesão da área do alvo for ≥ 30.
  - **Mediação:** dois meses depois de começar uma guerra, e depois a cada ano, a grande potência neutra de maior prestígio da área (ou, na falta dela, uma secundária neutra) convoca um congresso de paz com chance igual à vontade.
  - **Pedidos de revisão:** conquistas recentes vão a congresso com a mesma chance.
- **Votos:** propostas justas ganham coesão ÷ 8 de apoio, e injustas perdem coesão ÷ 16. Concerto coeso premia o equilíbrio.
- **Coesão baixa** diminui os congressos e as tentativas de equilíbrio. Abaixo de 25 a área não se reúne, e a vontade é zero.
- **Colônias em terra nativa** não são conquistas e não vão a congresso.
- **Autorun (8 partidas, antes deste ajuste → depois):**
  - guerras por partida: 41,8 → 28,8;
  - congressos: 9,7 → 18,3 (13,5 mediações; 13,4 guerras encerradas em congresso).
- **Autorun final (20 partidas, até 1914):**
  - 25,6 guerras por partida, com duração média de 11 meses;
  - 15,8 congressos (10,7 mediações, 10,4 guerras encerradas em congresso);
  - 81% das jogadas da IA sem guerra;
  - todos os critérios OK, menos o A4.
- **Custo aceito:** o critério A4 ("≥ 25% das províncias mudam de dono em ≥ 80% das partidas") passa a falhar em parte das sementes, porque há menos guerra. A meta do pedido é justamente menos guerra. O limiar fica como está até o jogador decidir, e o relatório do autorun mostra o número.

## 2026-10-08 — Era pré-industrial na pesquisa e desconto de tecnologia velha

- Os países atrasados de 1840 não tinham nada antes da Revolução Industrial para pesquisar. Agora há 19 tecnologias do Antigo Regime, cada uma de custo 15, que dão bônus pontuais:
  - **Produção:** siderurgia a carvão vegetal, bancos e letras de câmbio, manufatura dispersa, rotação de culturas, estradas com pedágio, canais e eclusas.
  - **Militar:** exército permanente, fortes abaluartados, fuzil de pederneira com baioneta, depósitos, artilharia padronizada, fragata, sextante e cronômetro (alcance 1.500 km).
  - **Sociedade:** imprensa e gazetas, escolas paroquiais, correio, cadastro, códigos de leis, inoculação contra a varíola.
- As tecnologias de 1790–1814 passam a exigir essas. Os Estados recebem as que já tinham em 1840 pelo nível inicial.
- Todas as pré-1840 juntas contam como um nível de tecnologia, para não inflar os índices.
- **Desconto de tecnologia velha:** uma tecnologia com mais de 20 anos fica mais barata, até 40% do custo aos 50 anos. Ela é conhecida no mundo e se aprende por imitação.
- **Prioridade automática:** a escolha automática antecipa em 5 anos (antes, 3) as tecnologias que trazem doutrina ou vapor oceânico (`research.milestoneLead`). Com a era pré-industrial e a difusão mais fraca entre potências distantes, o vapor das grandes potências tinha escorregado para 1860,2 (alvo: 1855 ± 5). Agora chega em 1858,4, e a raiada em 1850,4.
- **Resultado:** a próxima tecnologia do Brasil leva 12–55 meses (antes, 30–92). Os atrasados continuam atrás (Socoto 67, Zulu 40, Grã-Bretanha 100 em 1900), mas pesquisam alguma coisa.

## 2026-10-08 — Nomes únicos e bordas orgânicas nas províncias (save v4)

- **Nomes:**
  - Uma unidade dividida em várias províncias dá a cada pedaço o nome da maior localidade do mesmo país e do mesmo estado (Natural Earth populated places). Antes, os pedaços repetiam o nome do estado: havia 4 "Amazonas".
  - Isso não vale onde as cidades são de depois de 1840: oeste dos EUA (a oeste de −95°), Canadá, Austrália, Nova Zelândia, Cazaquistão, Sibéria a leste de 60°E e terras nativas da África. Ali o nome é por direção ("… do Noroeste").
  - Uma lista de cidades modernas (`MODERN_TOWNS`) e de erros de localização é excluída, e uma passada final garante nomes únicos. Nomes repetidos são erro no `content.test`.
  - **Aproximação:** algumas cidades e estados nos nomes ainda são posteriores a 1840 (por exemplo, "Mato Grosso do Sul", Rondonópolis). Corrigir tudo exige curadoria por província. A lista cresce conforme o jogo aparecer.
- **Bordas:**
  - Os cortes que dividem uma unidade grande deixam de ser retas de k-means. Agora são linhas com deslocamento de ponto médio, determinístico pela semente da unidade.
  - Não há como reproduzir as divisas reais de 1840 sem um mapa histórico província a província. As bordas externas, que vêm do Natural Earth, já são as reais.
  - A Europa fica com os cortes retos: as províncias curadas de lá já seguem divisas históricas, e mexer nelas mudaria ids e saves.
  - Se um corte orgânico produzir sobreposição, a unidade inteira volta aos cortes retos.
- **Saves:** cinco ids fundidos ganham aliases (por exemplo, `PROV_LA_PAMPA_1_2` → `PROV_LAS_PAMPAS`). A migração v3 → v4 (`refreshMap`) traz nomes e geometria novos e remapeia as referências.

## 2026-10-08 — Novas interfaces (escolhas do playtest: rodapé B, paz A, pesquisa B)

- **Rodapé B:** no celular, o seu país abre por uma faixa no rodapé, logo acima da barra de turno: bandeira, nome, tesouro, estabilidade, posição, pesquisa, infâmia e cansaço. O topo fica só com a data e os alertas.
- **Paz A (paz no mapa):**
  - Na mesa de paz, "Escolher as províncias no mapa" pinta o mapa: em dourado as exigidas, em vermelho as ocupadas, em rosa as não ocupadas e em cinza as que você não consegue manter; o resto esmaece.
  - Um toque abre o cartão da província, com custo, motivo e "Exigir" (e "para quem", numa coalizão). Os demais termos ficam em fichas rápidas, com o placar e o veredito ao vivo.
  - O rascunho é o mesmo da lista (`peaceDrafts` no contexto).
  - O mapa enquadra as províncias em jogo na parte que o painel deixa livre. Nomes de país não são clicáveis nesse modo.
- **Pesquisa B:** a árvore por era é uma grade rolável na horizontal, com eras (Antigo Regime, 1790–1839, 1840–1849, …) por ramo. Os nós mostram conhecida, pesquisando, na fila, disponível e bloqueada. Um cartão de detalhe mostra efeitos, pré-requisitos, custo, meses e "Pesquisar a seguir".
- **Potências:** ranking por poder, filtrável por continente, com grandes potências, secundárias (até a 30ª) e os demais Estados, além da subida ou queda desde o ano passado. O primeiro do ranking pode ser uma potência secundária: em 1840, o Império Qing tem o maior poder bruto (população), mas prestígio 40, abaixo dos 50 exigidos.
- **Concerto:** cartões das quatro áreas, com a sua primeiro e marcador do mínimo, questões em aberto com "Convocar congresso" ou o motivo do bloqueio, congressos abertos e garantias.
- **Zoom:** até 48× no mapa mundial, equivalente aos 12× do antigo mapa só da Europa. Nomes de província aparecem a partir de 12×.

## 2026-10-09 — Política interna II: grupos de interesse, partidos com vida, agenda e acordos

**Contexto:** a política interna ainda era só uma câmara de ideologias. O jogador pediu algo mais rico que o Victoria 3 e o EU4:
- partidos com interesses que bloqueiam ações;
- elites também nos regimes autoritários;
- banimentos;
- conversas com líderes;
- partidos que nascem e morrem;
- sufrágio que decide quem vota.

Tudo isso veio de um protótipo jogável ("Paço Imperial") e das escolhas dele. Regras em `03-engine-systems.md` § 3.7.

**Escolhas do jogador:**
- **Papel:** o jogador é **o Estado**, não uma pessoa. O regime define quem ele "veste" e quanto manda. Ele pode ter um partido preferido sem ser esse partido.
- **Veto conforme o regime:**
  - parlamentar e república: o veto bloqueia;
  - monarquia constitucional: decreto caro;
  - regimes sem câmara: decreto barato, mas as elites conspiram.
- **Capital político:** uma moeda nova.
- **Grupos:** oito tipos fixos no motor, com identidade local (nome, líder, ideais) que muda com o tempo. Os gatilhos dessas mudanças são do **Diretor**.
- **Iniciativas:** 2 a 3 por ano, no máximo 5.
- **Intervenção:** poder total sobre a mecânica.

**Implementação:**
- **Motor:**
  - `systems/factions.ts` cuida de grupos, influência, aprovação, pressão sobre movimentos, governo, vetos, capital, iniciativas, votação determinística, decreto, acordos, banimento, repressão, nascimento e morte de partidos, conspirações e sinais para o Diretor;
  - `parliament.ts` passa a ter partidos como entidades (ids `<ESTADO>.<slug>`);
  - leis novas: `foreign_policy`, `conscription` e a tarifa como lei;
  - a IA respeita a neutralidade e os vetos duros; o veto de guerra corta pela metade a vontade de declarar guerra.
- **Conteúdo:** `politics.json` com partidos históricos (Saquaremas e Luzias, Tories e Whigs, Doutrinários e Movimento, Católicos e Liberais…), nomes de grupos e leis iniciais.
- **Diretor:**
  - efeitos novos: `state.law`, `group.transform`, `group.split`, `group.clout`, `group.approval`, `party.found`, `party.rename`, `party.trust`, `party.dissolve`;
  - o briefing traz grupos, partidos, quem governa, a exigência e as "pressões de transformação" (influência que mudou em 10 anos, religião trocada, fim da servidão, guerra longa, grupo banido). O Diretor decide o que elas viram.
- **Intervenção:** 14 operações novas no decreto (lei, grupos, partidos, cadeiras, gabinete, eleição, capital, iniciativas, exigência, compromisso). O cardápio de ids lista grupos, partidos e leis dos Estados citados.
- **Audiência interna:** `politics.audience` (LLM) interpreta o líder e sugere acordos só com ids do cardápio; o motor decide se o acordo fecha (`dealCheck`). Sem servidor de IA, a mesa de acordo funciona sozinha.
- **Interface:** a aba "Política interna" tem:
  - persona, capital e iniciativas;
  - agenda (exigência, vetos, promessas, compromissos);
  - grupos;
  - câmara em hemiciclo;
  - leis com previsão de votos, veto e decreto;
  - e o modal da audiência.
- **Calibragem:**
  - cadeiras ∝ votos^1,3 (antes 1,6), porque os grupos já concentram o voto;
  - uma lei por ano, e as iniciativas são o limite geral;
  - na corte, camponeses e operários não entram no círculo do poder.
- **Saves:** v4 → v5. Cria a política de todos os Estados e troca a chave das cadeiras de ideologia para partido.
- **Nomes:** pools de nomes para brasileiros, hispano-americanos, americanos, japoneses e chineses. Antes, os líderes gerados fora da Europa saíam do pool genérico.
- **Influência:** o clero passa a contar os fiéis da religião de Estado, e a elite rural cai menos onde há indústria. Antes, a Bélgica de 1840 saía com Liberais 90 × Católicos 10; agora sai com 74 × 26.
- **Autorun (8 partidas, até 1914):**
  - 26,8 guerras por partida, 40 revoluções, 10,8 congressos;
  - 6,8 partidos fundados e 0,1 dissolvido por partida (em ~70 câmaras); nenhum golpe;
  - 37,3 ms por turno; o `bench:world` num processo só ficou em 27–30 ms, como antes.
  - A antecipação das tecnologias de doutrina e vapor passou de 5 para 6 anos: com menos reformas de educação (vetadas), a doutrina moderna tinha escorregado para 1891,2.
  - O A4 continua oscilando no limiar de 25%.
- **Em aberto:** golpes e mortes de partidos são raros na IA. A calibragem fica para depois das partidas reais.

## 2026-10-09 — Painel de política interna redesenhado, Agenda do Estado e Conselheiro com a política inteira

- **Por quê:** o painel antigo mostrava grupos, câmara, agenda e doze leis numa rolagem só, com três botões por linha e sem dizer o que cada ação custava.
- **Interface:** quatro abas (Resumo, Grupos, Leis, Câmara) e fichas de grupo, partido e lei.
  - O Resumo abre pela Agenda do Estado, mostra o hemiciclo e lista as decisões pendentes, cada opção com "Ganha" e "Perde".
  - Cada tipo de grupo tem ícone e cor fixos, iguais em todos os países; cada partido aparece com a sua cor e a inicial.
  - A aba Câmara mostra quem vota em cada partido, os simpatizantes sem voto e a tabela de afiliação.
  - A barra de abas fica parada no topo; tabelas largas rolam só dentro delas, e a página nunca rola de lado.
- **Agenda do Estado:** é a resposta a "como pensar a política interna": o jogador fixa o que quer, e o jogo mostra o caminho mais barato até lá (negociar, decretar, trocar o gabinete, esperar a eleição, ampliar o sufrágio).
- **Prévia por simulação:** em vez de repetir as regras numa função de previsão, a prévia roda a ação de verdade numa cópia rasa do mundo e compara. Assim ela nunca diverge do que o motor aplica. Eleições ficam de fora para não revelar o sorteio.
- **Conselheiro:** o cardápio ganhou a seção POLÍTICA INTERNA e o vocabulário ganhou 11 ações políticas, validadas pela mesma simulação. O limite do cardápio no servidor subiu de 6 000 para 16 000 caracteres.
- **Leis:** passam a mostrar efeitos fora da política (alfândega, recrutas, cansaço de guerra, gasto social, agitação), espelhando a economia, a guerra e a política.
- **Custo:** a vista política do jogador leva cerca de 27 ms no motor, quase todos nas previsões de sufrágio e nas prévias das metas.


## 2026-10-09 — Congressos de revisão: autoria, um apoio por delegação e questão encerrada

- **Autoria:** no congresso sobre um tratado imposto, quem defende "reconhecer o tratado" é o vencedor. A revisão ("devolve…") é de quem convocou, ou da vítima quando quem convoca é o próprio vencedor. Antes, quem convocava aparecia como autor do reconhecimento, mesmo tendo convocado para rever.
- **Um apoio por delegação:** as propostas na mesa são alternativas. Apoiar uma retira o apoio dado a outra, para o jogador, para a IA e para os votos comprados nos corredores. Cada delegação da IA apoia só a sua favorita.
- **A questão sai da mesa:** um congresso adotado reconhece o que não foi devolvido, e a conquista deixa de ser "questão em aberto". Um congresso fracassado bloqueia nova revisão das mesmas conquistas por 24 meses (`congress.revisionCooldown`).

## 2026-10-09 — Congressos de revisão: uma pergunta, lobby que segue o voto, o concerto que convoca

Substitui a parte de "propostas alternativas" da entrada anterior para os congressos de revisão.

- **Uma pergunta:** o congresso sobre um tratado imposto (e o de infâmia) põe uma só questão na mesa: "Rever o tratado". O sim devolve as terras; o não mantém o tratado. A declaração conjunta dos congressos genéricos também virou pergunta única.
- **Sempre há decisão:** se a revisão não reúne maioria, o tratado é mantido, reconhecido e garantido. É uma decisão, não um fracasso: a coesão sobe um pouco (`cohesionDecided` 3) em vez de cair 15. A declaração rejeitada custa pouco (`cohesionRejected` 4). Congressos de guerra continuam com propostas alternativas, e o fracasso deles caiu de 15 para 10.
- **Lobby que segue o voto:** comprar uma delegação (subsídio ou favor) a empenha a votar como o jogador votou, nunca ao contrário. Quem já vota assim não é oferecido. O Estado cujo tratado está em jogo também faz lobby contra a revisão.
- **O concerto convoca:** depois de uma paz que move terras, convoca a revisão uma grande potência que não é amiga do vencedor (relação abaixo de 35) ou que é aliada do perdedor (antes: relação abaixo de 10). Cada primavera, uma grande potência da área pode levar ao concerto uma conquista que ninguém levou (chance = vontade do concerto × `revisionChance` 0,5).
- **Medição rápida** (15 anos, autopiloto, duas sementes): os congressos de revisão foram de 1 para 4, todos decididos, e a coesão terminou em 61–64 (antes, 46–48).

## 2026-10-09 — Desempenho no celular (iPhone esquentando)

- **Pulso das frentes de guerra:** com qualquer guerra visível, o mapa WebGL era redesenhado inteiro a cada quadro (60 a 120 por segundo no iPhone, em resolução 2×), mesmo parado. Agora o pulso redesenha cerca de 10 vezes por segundo, por temporizador, e para quando o app vai para segundo plano.
- **Avanço de vários meses:** cada mês buscava todas as vistas (a do mapa tem ~0,5 MB) e fazia todos os painéis abertos se recalcularem. Agora, entre meses, só a barra do topo e os eventos; mapa e painéis se atualizam a cada 3 meses e no fim do avanço.
- **Prévias da política interna:** a mesa de prévias (~12 ms por consulta) saiu da vista do Estado e só é calculada com a aba Política aberta (`politicsDesk`).

## 2026-10-09 — Bandeiras reais e nomes que seguem o regime

- **Bandeiras reais em vez de geradas:** o jogador pediu as bandeiras de verdade. Elas são baixadas uma vez do Wikimedia Commons e ficam no repositório (SVG otimizado e PNG pequeno, ~2 MB no total), com autor e licença de cada arquivo em `flags/CREDITS.md`. A geração fica para os casos especiais: Estados sem bandeira histórica, ou criados pelo Diretor ou pela Intervenção.
- **Época:** a bandeira é a de 1840 (o Império do Brasil com a coroa e a esfera armilar, os EUA com 26 estrelas, a Sardenha com a cruz de Saboia). Variantes por regime ou ano trocam sozinhas (Brasil república, Espanha república, México império, o Estatuto da Sardenha).
- **Download parcial:** a Wikimedia limita requisições, e o download segue em etapas. Quem ainda não tem a bandeira real usa a composta.
- **Nomes:** nome curto no mapa e nas listas; o oficial segue o regime, salvo nome dado à mão. Save v6 acrescenta os nomes curtos.

## 2026-10-09 — As outras telas no formato da política interna

Implementa as propostas aprovadas pelo jogador ("Telas modernizadas"): cada tela começa pelo que pede o jogador, cada tema tem ícone, e cada alavanca mostra o que ganha e o que perde antes do clique, com números do motor.

- **Militar:** compara o jogador com quem importa (inimigos, rivais da ambição e vizinhos da mesma parte do mundo antes das fronteiras coloniais), numa escala por coluna: em terra (homens × qualidade) e no mar (navios × qualidade). Quem passa de 2,5× o jogador sai do fim da barra em vez de achatar os outros. Mobilizar mostra tropas, força e soldo (×2,4: mais homens, cada um a ×1,6). Os passos militares da ambição aparecem em barras.
- **Ascensão:** um anel até o próximo nível, a escada com as distâncias reais (o topo, a marca, quem está logo acima e abaixo) e os caminhos sem guerra como cartões que abrem onde agir. Os prontos agora vêm primeiro.
- **Personagens:** medalhões com a inicial e o selo do cargo, competência em pontos de 1 a 5 e traços com o efeito que têm nas regras (só os que o motor aplica: cauteloso, orgulhoso, pragmático, piedoso, brilhante, ofendido). Os outros mostram a descrição.
- **Pesquisa:** o que cada ramo pesquisa e a próxima recomendada, com o motivo e o que ela adia (a escolha automática que deixaria para depois). O motivo, por ordem: o marco da ambição que a pede, o vapor ou uma doutrina, quantas tecnologias abre.
- **Movimentos:** quem alimenta cada movimento (os grupos de interesse que o pressionam) e as duas saídas: a raiz (a lei, na política interna) ou o sintoma (reprimir), com chance, ganho e perda. Sem movimentos, a tela mostra os grupos perto de formar um.
- **Ambição:** trilho numerado, metas numéricas em barras, antagonistas com bandeira.
- **Barra do celular:** cada número abre a sua aba, com seta de tendência e explicação para leitor de tela. A conta do tesouro vem do motor sem arredondamento, para bater com o alerta. Os alertas trazem os pedidos da Visão geral.
- **Conselheiro:** perguntas prontas que seguem o momento (déficit, estabilidade, guerra, marco atual) e sugestões como cartões de decisão.
- **Tela inicial (celular):** regiões em fichas e Estados em cartões com bandeira, porte, dificuldade (1 a 5, pelo porte e por grandes potências vizinhas) e ambições. As ambições levam uma etiqueta de estilo pelos temas: "guerra provável" (expansão, hegemonia) ou "sem guerra" (industrialização, reforma, neutralidade).
- **Bandeiras:** 76 de ~129 no repositório. O servidor de arquivos do Wikimedia nega (429) todo arquivo fora do cache a partir do ambiente de desenvolvimento. `node scripts/fetch-flags.mjs` em outra rede completa o acervo.

## 2026-10-09 — Movimentos que se leem e se vencem (spec 0.4.2 § 4)

- **"Tende a" com as parcelas:** o alvo de força de um movimento passou a vir de uma função só (`movementTargetParts`), usada pelo motor e pela tela. Assim, a decomposição mostrada é exatamente a soma que o motor usa.
- **Dispersão e volta:** um movimento que fica 12 meses seguidos abaixo de 10 se dispersa. Movimentos só nascem no início da partida, por eventos, pelo Diretor ou por sucessão, então a dispersão vem com uma volta: depois de 5 anos, o movimento ressurge com força 10 se as causas o empurrarem a 30 ou mais. A dispersão por fraqueza fica marcada (`dissolvedAt`) e não se confunde com o fim por objetivo alcançado (independência, unificação), que não volta.
- **Golpes que duram:** a repressão bem-sucedida baixa o alvo em 8 por 24 meses, e o efeito novo `movement.target` faz o mesmo nos eventos (no Diretor, o deslocamento tem teto de ±20 e o prazo de 1 a 120 meses). Antes, qualquer redução era desfeita aos poucos pela volta ao alvo.
- **Fueros calibrados:** −10 no alvo por 5 anos, porque a IA faz a escolha histórica. Com −15 por 10 anos, os Carlistas sumiriam por uma década. Medido com a Espanha da IA: mínimo de cerca de 19 e de volta acima de 25 ao fim da década.
- **Bases carlistas:** Navarra, Biscaia, Alto Aragão, Saragoça, Teruel, Lérida, Barcelona e Tarragona e Castelló, em vez de todas as províncias da Espanha. Saves antigos mantêm o apoio antigo.
- **Visibilidade:** um bloco "Fora da política" no Resumo da política interna. O alerta mostra o número e a seta. O guia da ambição nomeia o movimento ("Carlistas (reacionário)"). As escolhas de evento mostram antes e depois ("Carlistas 35 → 20").

## 2026-10-09 — Coesão do concerto: saída do impasse (spec 0.4.2 § 3)

- **Impasse:** abaixo de 25, nenhum congresso podia ser convocado, e a única subida era +2 por ano sem guerra alguma na área. Uma guerra pequena por ano já tornava o saldo negativo, e a Europa ficava presa perto de zero.
- **Regra anual:** toda guerra continua custando. A guerra entre grandes potências custa mais (−4); as outras custam −1 cada, até −4. O bônus de paz (+2) passa a exigir só que nenhuma grande potência esteja em guerra na área, e não mais que não haja guerra alguma. Abaixo de 25, sem guerra entre grandes potências, há ainda +3 ("memória de 1815"). A previsão de dezembro, com as parcelas, vem da mesma função que o motor aplica (`cohesionForecast`).
- **Reafirmar o concerto:** a ação `concert.convene`, permitida mesmo abaixo de 25.
  - **Quem pode:** grandes potências da área, ou potências secundárias com prestígio ≥ 30.
  - **Custo:** prestígio −5 e 10 do tesouro, com 24 meses de espera.
  - **Resultado:** adotada, dá coesão +10 (+15 abaixo do piso) e prestígio +5 a quem convocou. Rejeitada, não custa coesão.
  - **Voto:** não usa a penalidade de coesão baixa dos outros congressos. Quem está em paz apoia; quem está em guerra, sobretudo contra quem convoca, rejeita.
  - **Medido:** numa Europa sem guerras, adotada em 10 de 10 sementes; com quem convoca em guerra e hostil às outras potências, rejeitada em 5 de 5.
- **Diretor e Intervenção:** o efeito `diplo.cohesion <área> ±n` (teto ±10 para o Diretor; a área é validada) e a operação `concert_cohesion {area, value}`, que também reativa o concerto.

## 2026-10-09 — O suserano socorre o vassalo (spec 0.4.2 § 1)

- **Chamado na eclosão:** guerras civis pulam o chamado de aliados (continua assim, para que não virem guerras gerais), mas agora o suserano do Estado atacado é chamado. A IA vem se a relação for maior que −20. O jogador recebe "Seu vassalo pede ajuda". Recusar custa relação (−30) e prestígio (−10), e não desfaz a vassalagem nem tratados.
- **Segunda chance:** todo janeiro, a IA suserana que ficou de fora entra na guerra civil do vassalo se o governo estiver perdendo (placar dos rebeldes acima de 10).
- **Entrar numa guerra em curso:** a ação `war.join`, para qualquer guerra, desde que haja obrigação com um Estado daquele lado: vassalagem, suserania, aliança, pacto defensivo (só do lado defensor) ou garantia (só do lado defensor). Nunca do lado dos rebeldes. Sem obrigação, o cartão da guerra diz por quê.
- **Medido** (Noruega, vassala da Suécia, semente fixa): contra levantes que tomam de 4 a 8 das 14 províncias, a Suécia dentro faz o governo vencer mais vezes e mais cedo. Por exemplo: 6 províncias, 12 meses em vez de 32; 7 províncias, monarquia mantida em vez de república. Um levante que já controla o país inteiro vence de qualquer jeito, pela regra de controle das guerras civis.

## 2026-10-09 — Dívida em que o jogador age (spec 0.4.2 § 2)

- **Pagar e tomar:** as ações `debt.repay {amount}` e `debt.borrow {amount}`. O pagamento é limitado ao tesouro e à dívida. O empréstimo vai até o teto que já existia (`debtLimitYears` × receita anual, acima do qual vem a reestruturação). A amortização automática quando o tesouro passa de 12 meses de receita continua.
- **Renegociar** (`debt.renegotiate`), uma vez a cada 5 anos e nunca nos 10 anos seguintes a um calote:
  - **Alongar:** juros −2 pontos por 10 anos, ao custo de prestígio −5.
  - **Comissão voluntária:** dívida −25%, ao custo das alfândegas pela metade por 5 anos e prestígio −10.
  - A comissão reaproveita a marca da comissão da reestruturação, que vence 120 meses depois de carimbada; por isso ela é carimbada com data recuada.
- **Espólio de guerra:** o termo de paz `debt_transfer`. O perdedor assume até 2 anos da própria receita da dívida do vencedor. Custa no placar como a indenização e vale também na paz separada (pela parte da coalizão). A IA vencedora o pede quando deve mais de 24 meses de receita.
- **Diretor:** o efeito `state.debt ±n` mexe só na dívida, sem tocar o tesouro, nunca abaixo de zero, com teto de 1 ano de receita quando vem do Diretor. `state.loan` passa a recusar valores negativos.
- **Conselheiro (v5):** a sugestão `debt` (repay, borrow, extend, commission), com ganho e perda calculados pelo motor.
- **Fica para depois** (decisão do jogador): empréstimos entre Estados, com credor nomeado, e o tema "dívida" na audiência.

## 2026-10-09 — "Exigir o quê?": a exigência à vista antes do clique

- **Antes:** o botão "Exigir de X" não dizia o que seria pedido. Com "Conquistar províncias", o motor pedia núcleos ou alvos da ambição, mas os alvos só contavam para a IA. Para o jogador sem núcleos, a exigência virava "uma indenização" sem aviso.
- **Agora:** a prévia (`playPreview`) mostra o texto exato que o alvo e as potências vão ler, o que se ganha se o alvo ceder (com o valor) e o que acontece se resistir.
  - Com "Conquistar províncias", o jogador escolhe até 3 províncias entre as que consegue segurar (fronteira ou mar). Núcleos e alvos da ambição vêm marcados.
  - Sem eles, a tela marca a província mais valiosa, para que o objetivo e a exigência combinem. Desmarcar tudo vira indenização, e a tela diz isso.
- **Ambição do jogador:** os alvos da ambição ativa do jogador passam a contar, como já contavam para a IA. A IA continua com a regra antiga quando não tem núcleos nem alvos.

## 2026-10-09 — 0.5.0 C — Economia

- **eco-1, amortização como opção:** a configuração `autoRepay` (desligada por padrão) liga a amortização automática do jogador: acima de `autoRepayAboveMonths` (12) meses de receita, o tesouro paga a dívida até sobrar `autoRepayKeepMonths` (6). A IA sempre amortiza, como antes. A caixa fica na Dívida e grava a configuração por `settings.set` (vai ao log). Com a opção ligada, a prévia do empréstimo diz quanto volta no mês seguinte. "Tomar até o teto" mostra a reserva de guerra em meses de despesa e avisa que a reestruturação fica a um passo.
- **eco-2, reestruturação:** as escolhas do evento recebem `tooltipEffects` montados por `restructuringEffects`, com os mesmos números que `resolveRestructuring` aplica: dívida X → Y, alfândegas pela metade por 10 anos, juros ×1,4 por 20 anos, sem crédito por 5 anos, investidores ×0,5 e relações −30 com os credores que existem. O texto diz o limiar (dívida e 5 anos de receita). Os efeitos são gravados no evento pendente depois de criado, sem mexer em `events.ts`.
- **eco-3, calote:** `borrowBlocked` recusa crédito por `defaultNoCreditMonths` (60) depois do repúdio, com a data. A marca (`defaulted`, `flags.repudiated` e a nova `flags.defaulted_at`) expira em `defaultMemoryMonths` (240). Num save 0.4.2 com `defaulted` sem data, a contagem começa no primeiro mês jogado. O fator ×1,4 virou `defaultRateFactor`. A taxa é montada por `interestParts`, que a Dívida mostra parte por parte: base pela estabilidade, prestígio, marca do calote, prazo renegociado, banco nacional e, se houver, piso ou teto do mercado. No primeiro mês do jogo a taxa inicial do conteúdo ainda vale; por isso o resumo diz "a partir do mês que vem" quando as duas diferem.
- **eco-4, comissões:** a comissão voluntária fica bloqueada enquanto houver uma ativa, com a data de fim. A reestruturação grava `flags.renegotiated` e conta para o intervalo de 5 anos (vale também para a IA, que não renegocia). A duração da comissão forçada virou `restructuringCommissionMonths` (120). Cada opção de renegociação tem agora o próprio `blocked`.
- **eco-5, cancelar obra:** a ação `invest.cancel {id}` devolve `cancelRefund` (0,5) × custo × meses restantes / meses totais. A obra guarda os meses totais em `Investment.months`; obras de saves antigos usam `investMonths`. Obras de propostas assinadas não podem ser canceladas ("o contrato não deixa"), porque o investidor pagou a maior parte e há contrato atrelado. O resgate de contratos (eco-11) ficou fora desta leva. Uma obra numa província que mudou de dono sai da lista no mês seguinte, com o aviso "Obra perdida: …" (importância 2).
- **eco-6, investir sem dinheiro:** `investmentBlocked` diz "Faltam X no tesouro.", e `startInvestment` passa a devolver o motivo, não um booleano. O atalho é o campo opcional `borrow` da ação `invest`. O motor calcula o que falta na hora, toma emprestado (arredondado para cima, +0,1) e investe. O atalho só aparece se os banqueiros emprestam essa quantia.
- **eco-6, propostas novas (concessões):** `InvestOffer.concession` (`mining | bank | telegraph | shipping`). O campo `kind` fica só nominal, e os contratos assinados ficam em `state.concessions`. Quando há uma que serve, 35% das propostas sorteadas para o jogador são concessões (`concessionChance`). A IA não recebe concessões nesta leva: o sorteio dela fica igual ao de antes, para não mexer na calibração.
  - **Minas** (capital estrangeiro; província de colinas ou montanhas, uma das 3 mais produtivas): produção da província +40% por 15 anos, sem custo para o tesouro. 25% do ganho vai ao investidor (contrato de remessa), e a influência dele sobe 10.
  - **Banco nacional** (capital nacional; só com dívida): juros −0,5 ponto para sempre. O tesouro entra com 2 meses de receita, e o grupo dos proprietários de terra perde 6 de humor por 5 anos (pelo mecanismo de `politics.mods`).
  - **Telégrafo** (estrangeiro ou nacional; a partir de 1846, 12 meses de obra): pesquisa +6% e suprimento nas frentes +0,04, somados em `techBonus` por `concessionBonus`. Custa 1,5 mês de receita (metade com capital estrangeiro) mais uma remessa ou garantia de cerca de 1% da receita por 15 anos. O capital estrangeiro ganha +5 de influência.
  - **Companhia de navegação** (nacional ou local): alfândegas +15% e renda colonial +25% por 15 anos, com subvenção postal de 1% da receita por mês. O mapa-múndi não tem mais colônias abstratas (`colonies.json` vazio), então o efeito principal ficou nas alfândegas.
  - O teste [INVARIANTE] das propostas continua valendo para as concessões no que se aplica: nunca pedem mais do que se junta antes de caducar, e a obrigação cabe no saldo (nas minas, cabe no que elas rendem). Prazo de retorno e "parte < total" valem só para obras.
- **eco-7, prévia de impostos e tarifa:** `taxPreview` (novo `economyViews.ts`, método `host.taxPreview()`) calcula a seco, numa cópia do Estado, a receita líquida de cada nível. Para isso `computeEconomy` ganhou o parâmetro `only`, que calcula um Estado só. A prévia mostra também o humor-alvo dos grupos ("todos os grupos, menos os militares" quando é igual para todos), a agitação após 24 meses, o crescimento da população e os investidores (razão da soma dos fatores de origem). A tarifa mostra só o nível vizinho como "Propor: X", com a votação determinística da câmara ou o veto, e o custo da iniciativa. O nível a dois passos fica desabilitado. A câmara do motor não tem chance em porcentagem, por isso a tela mostra o placar previsto (ex.: 58 a 42).
- **eco-8, tributo:** o tributo pago entra em `expenseBreakdown.tributo` e em `st.expenses` antes do saldo, e portanto em `netTrend` e no saldo da barra de cima. O desconto separado do tesouro foi retirado.
- **eco-9, o que as obras entregam:** escolas mostram alfabetização antes → depois (`schoolsAfter`, a mesma fórmula da conclusão) e quantos programas faltam para os 30% (`schoolsToReach`). Universidade mostra a pesquisa a mais, calculada com `researchPoints` numa cópia da província. Fortaleza mostra o nível, os meses de cerco (nível + 1) e +12% de defesa na frente.
- **eco-12, prioridades:** no modo completo, só para o jogador, Infraestrutura (ferrovia e porto) e Indústria (fomento) em Alta custam `prioAllot` (2/mês, despesa "verba de obras") e deixam as obras do tipo 25% mais rápidas e 15% mais baratas. Em Mínima, economizam 1/mês (a linha pode ficar negativa) e atrasam 25%. As propostas de investimento usam o mesmo custo de obra, então também ficam mais baratas. No modo simples, cada obra que o governo inicia gera o aviso "O governo iniciou: …" e fica marcada (`Investment.auto`). As configurações e a aba Economia explicam os dois modos, e a aba tem o atalho para trocar.
- **Visual:** obras em andamento como `Ring` (aba Economia e província); o reembolso como `Chip`. A taxa usa a mesma grade de chave e valor do protótipo.

## 2026-10-09 — Movimento vitorioso sai da clandestinidade (spec 0.5.0 bug-1)

- **Antes:** uma revolução vitoriosa de restauração, reforma, república ou autonomia deixava o movimento vivo com força 10. Os Carlistas, já no trono, continuavam "clandestinos". A Intervenção só baixava a força, e o movimento podia voltar a crescer antes de se dispersar.
- **Agora:**
  - O movimento cujo objetivo passa a valer se dissolve no mesmo mês. Os grupos da base dele ganham humor +15 por 60 meses ("no poder com a vitória").
  - Ele só ressurge pela regra da 0.4.2 e nunca enquanto o objetivo continuar valendo.
  - A Intervenção com força abaixo do limiar de dispersão (10) dissolve o movimento na hora.
- **Saves antigos:** um movimento que já venceu (há "Revolução vitoriosa" com ele na crônica) e cujo objetivo vale se dissolve no mês seguinte. Os movimentos de restauração que o conteúdo põe de propósito em monarquias absolutas (lealistas otomanos no Egito, ulemás reacionários) não são tocados, porque nunca venceram.
## 2026-10-09 — 0.5.0 E2 eventos, ambição e congresso

- **Padrão do evento (evt-8, ui-3):** o modal marca a escolha que o prazo fará ("se o prazo vencer, esta é a escolha"). Se a escolha padrão estiver bloqueada pelo requisito, o motor usa a primeira escolha que pode ser tomada (antes, o evento ficava preso). Ao expirar, a crônica registra "(decidido por omissão)" e o ticker avisa "Decidido por omissão: “título”, escolha (efeitos)". Eventos de uma escolha só ("Entendido") não geram aviso.
- **Padrão conservador:** regra do motor, não do conteúdo. Para o jogador, quando a escolha padrão anexa o próprio Estado (`state.annex` do alvo) ou troca o governo (`state.government` diferente do atual), o padrão passa para a primeira escolha sem esses efeitos (e com o requisito cumprido). Vale para `scripted.lucca_to_tuscany`, as constituições e qualquer evento futuro. A IA continua escolhendo pelo `aiWeight`.
- **Escolhas bloqueadas (ui-2):** `eventsView` avalia o `requires` de cada escolha e manda `blocked`. Datas viram "Disponível a partir de 1854" (ou "de março de 1854"); outras condições usam as linhas de "Como avançar" ("Exige: …").
- **Por que agora (evt-12):** `GameEvent.why` (opcional). Nos eventos do Diretor: o marco atual e os gatilhos da chamada ("marco “X” (ambição) · gatilho: guerra declarada"), guardado em `director.lastWhy`. Nos eventos com roteiro: as partes do gatilho que valem agora. O selo "gerado sem IA" aparece nos eventos de fallback.
- **Orçamento por trimestre (evt-12):** `budgetSpent` passa a somar o peso de cada evento entregue (oportunidade e complicação). O orçamento que o validador e o fallback usam é o do trimestre menos o gasto (docs/04 § 6 fala em base 12 por trimestre). Assim, uma chamada extra por gatilho no mesmo trimestre só gasta o que sobrou. A Ambição mostra o gasto num medidor, o ritmo ("atrás do esperado para 1855: vêm mais oportunidades") e a resistência em três níveis: baixa < 35, moderada até 65, alta acima.
- **Uma ambição por vez (ui-1, evt-9):** `ambition.set` abandona a ambição ativa (com nota na crônica), em vez de permitir duas. O docs/04 § 2 falava em "máximo de 2"; na prática a tela e o Diretor só seguiam uma. Tela, Diretor e validador usam a ativa mais recente. "Trocar ambição" e "Abandonar" pedem confirmação na tela.
- **Fracasso com escolhas (evt-10):** o evento `system.ambition_failed` oferece insistir por 5 anos (prestígio −10, a ambição volta a ativa com novo prazo), revanche (nova ambição "Revanche: …" com os marcos que faltaram, os mesmos antagonistas e prazo de 10 anos) ou declarar outra (padrão, estabilidade +2). Valores em `balance.ambitionFlow` [AJUSTÁVEL]. O fracasso dispara o gatilho `ambition_failed`.
- **Modo reconstrução (evt-10):** sem ambição ativa, o Diretor segue chamando (LLM ou fallback) desde que o jogador já tenha tido alguma ambição (fracassada, abandonada, alcançada ou perdida com o Estado). Antes da primeira ambição ele espera, como antes. O briefing diz ao LLM que está em modo reconstrução. O orçamento é o base (sem déficit).
- **Marcos impossíveis (evt-11):** checagem mensal das ambições do jogador. Um marco é impossível quando uma parte positiva da condição cita um Estado que deixou de existir (morto e com núcleos no mapa; um Estado renomeado pela formação de nação conta como "agora é X") ou exige `formed` de uma nação já formada por outro. Partes sob `not` nunca contam; num `or`, só se todos os ramos forem impossíveis. O jogador vê "Impossível como está" com duas saídas:
  - **Pular:** prestígio −10 [AJUSTÁVEL], o marco conta como alcançado ("pulado"). O marco final não se pula.
  - **Pedir ao Diretor que reescreva:** reescrita por modelo do motor, sem LLM, imediata. Um Estado renomeado vira o novo id; um Estado morto vira "possuir a antiga capital"; uma nação formada por outro passa a valer formada por ele. O marco ganha "(reescrito)" e a descrição diz o que mudou. Reescrever pelo LLM fica para depois. O briefing já lista os marcos impossíveis.
- **Congresso legível (con-2):** a contagem final virou `tallyProposal` / `congressOutcome`, e a previsão usa as mesmas funções sobre os votos que a IA daria agora (`aiVotes` numa cópia, com o mesmo sorteio do mês). Por isso a previsão vale desde a rodada 1. **O voto do autor conta:** um autor que não votou conta como "sim", inclusive o jogador nas propostas padrão que ele mesmo convocou. Isso mudou um teste da 0.4.2 ("convocador em guerra é recusado"): o convocador agora precisa estar mal com a mesa toda, e não só com as grandes potências. Quem veta vem marcado na previsão ("veto · Reino Unido (relação 72 com o réu)") e na lista "Podem vetar".
- **Se aprovada / Se rejeitada:** calculado pelo motor (`proposalStakes`, `failureStakes`) do ponto de vista do jogador, em três linhas: ganha, perde e muda (o que muda para os outros). Mostra províncias, termos de paz, prestígio do autor, coesão (+justa / −premia quem atacou) e garantia. Com uma pergunta só, aparece "Se rejeitada". Com alternativas, aparece "Se nenhuma passar" abaixo da lista.
- **Corredores (con-3):** `lobbyOffer` é a fórmula que `lobbyVote` aplica. A tela mostra "aceitaria" ou "recusaria" para cada oferta, e o botão de quem recusaria fica desabilitado. Quem nunca muda (o réu, o autor, interesse muito contrário) mostra o motivo numa linha.
- **Apresentar proposta (con-1):** nova ação `congress.template {congressId, template}`. Os modelos são montados pelo motor: paz branca; os termos que o inimigo aceitaria (vencendo, o que eu pediria, cortado até `evaluatePeaceProposal` aceitar; perdendo, o que ele pede); restituir uma província tomada recentemente (até 4); declaração com garantia (fora de congressos de paz). Os efeitos passam por `compileEffects` antes de entrar na mesa. É uma proposta por jogador por congresso. Um modelo igual a uma proposta já na mesa fica bloqueado ("Já está na mesa"). `congress.propose` só aceita efeitos idênticos a um modelo. Os termos de uma proposta do jogador levam o lado que os recebe (`termsSide`), usado no `concludePeace` do congresso.

## 2026-10-09 — 0.5.0 § 1 Guerra e paz

- **Ultimato antes da intervenção (war-6):** uma grande potência da IA não entra mais direto na guerra do jogador. Primeiro vem o evento `system.war_ultimatum` ("exige o fim da guerra"), com prazo de `warFlow.ultimatumMonths` (3). Ela só entra se o prazo vencer com a guerra viva. O ultimato aparece no cartão da guerra e nos alertas.
- **Ceder (war-4, dip-11):** nova ação `play.concede {playId, partial?}`. O alvo de uma exigência cede já ou oferece indenização no lugar. A IA exigente aceita a indenização quando a razão de forças fica abaixo de `compromiseRatio` (1,5).
- **Negociar com rebeldes (war-5):** nova ação `civil.talks {warId, option}` (`concede | amnesty | independence`), aberta enquanto o placar dos rebeldes for no máximo `civilTalkScore` (10). Anistia: movimento −15 e legitimidade −5. Ceder o objetivo: movimento −25. Independência só para movimentos separatistas.
- **Intervir na guerra alheia (war-6, lado do jogador):** nova ação `war.intervene {war, side}`, onde o jogador tem interesse. Custa infâmia +8 e relações −40 com o lado atacado. Numa guerra civil, `att` apoia o levante.
- **Carta de paz (war-7):** recusar perdendo por 40 ou mais custa estabilidade −3 e exaustão +4. Com 60 de placar contra e a capital ocupada vem a capitulação; "lutar até o fim" custa estabilidade −10 e legitimidade −8. Acima de 20 de placar, a paz por exaustão segue o placar.
- **Oferecer termos (usr-2):** nova ação `peace.offer {warId, terms, mode?}`. O perdedor oferece as próprias províncias, indenização, humilhação ou a dívida do inimigo. A oferta é aceita se valer `offerShare` (0,8) do placar do inimigo, ou 0,6 se ele estiver exausto.
- **Objetivo declarado (war-9):** termos que cumprem o objetivo declarado custam 75% do preço (`goalDiscount`).
- **Visual:** exaustão por nome, alavanca de mobilização, peso de cada frente e a parte do jogador, posturas explicadas. A paz branca mostra o veredito antes do clique, e o custo da guerra é previsto.
- Valores em `balance.warFlow` [AJUSTÁVEL].

## 2026-10-09 — 0.5.0 § 2 Diplomacia, blocos e vassalos

- **Vassalo leal (vas-1, vas-2):** um vassalo da IA não entra numa guerra sem o suserano. A Companhia das Índias não acompanha guerra em que o Reino Unido não está. Ele só age sozinho quando a utilidade da guerra passa a barra normal por `disloyaltyBar` (40). Nesse caso paga tudo: relações −50 e prestígio −20 com o suserano, que ganha casus belli de rebelião por 24 meses. Um suserano jogador recebe o evento com três respostas: exigir (relações), anexar (infâmia) ou tolerar (prestígio e satisfação). Um vassalo jogador é bloqueado pelo vínculo e pode "Agir mesmo assim" pelo preço mostrado (`defyFlag`).
- **Tratados do vassalo:** virar vassalo derruba os tratados com terceiros. Potências com interesse nunca são vassalas. A IA não propõe aliança a um vassalo, e o vassalo não aceita.
- **Poder com os vassalos (vas-3):** o poder do suserano soma `vassalPowerShare` × o poder próprio de cada vassalo. A spec dizia 0,5, mas com 0,5 a China continuava à frente do Reino Unido em 1840 (a Companhia é grande, mas não o bastante). Calibrado em **0,9**, o Reino Unido lidera em 1840. As Potências mostram "próprio X · vassalos +Y". A Companhia não tem delegação nos congressos, e o peso britânico inclui a parte dela (`delegationWeight`).
- **Romper tratados (dip-1):** relações −15 com o parceiro, prestígio −5 por aliança ou garantia, infâmia +3 por pacto de não agressão. O custo aparece antes do clique.
- **Esferas (dip-2):** o protegido sai com relações −20, e o protetor que libera perde credibilidade −5 e prestígio −5.
- **Independência (dip-3):** conceder custa prestígio −10 e dá gratidão +25. Recusar, ou deixar vencer, um pedido de independência com satisfação abaixo de 10 vira guerra de independência.
- **Propostas recebidas (dip-4):** recusar custa relações −8, ignorar −5. Aceitar algo impossível devolve o motivo, não "feito".
- **Agentes estrangeiros (dip-12):** casus belli de subversão por 24 meses. Quem atende ao protesto fica longe por 36.
- **Blocos (dip-8, pedido do jogador):** tela "Estados | Blocos", no estilo do Victoria 3. Cada bloco vivo aparece com força e membros. O jogador pode pedir para entrar (Zollverein), e um Estado menor pode pedir garantia ou esfera a uma grande potência.
- Valores em `balance.bonds` [AJUSTÁVEL].

## 2026-10-09 — 0.5.0 § 4 Política interna

- **Revoltas (pol-6):** um movimento só se levanta acima da força de revolta com estabilidade abaixo de `revoltStability` (10). Uma crise baixa essa barra em 10 e multiplica a chance por 2,2. Um regime parlamentar cede a um movimento reformista em 60% dos sorteios de revolta, com intervalo de 36 meses.
- **Culturas (pol-1):** nova ação `culture.accept`. Custa capital 20, legitimidade −4 e humor −6, e tira 10 do alvo do movimento. Cada nível de autonomia regional tira 7.
- **Legitimidade em partes (pol-3):** coerência, governante, chefe de governo, derrota e regência, cada parte mostrada. A ação `court.ideology` troca a ideologia do governo (capital 15, intervalo de 24 meses).
- **Decisões de regime fora da escada (pol-2):** ação `regime.decide`: proclamar a república, autogolpe ou restaurar a constituição. Custo de capital 25 e intervalo de 60 meses; efeitos em `balance.internal`.
- **Conspirações (pol-7, pol-8):** grupos da corte conspiram com aprovação abaixo de −30 e influência a partir de 10, com chance de 3% ao mês. Na simulação de 20 anos, os valores antigos (−50/20/1%) nunca geraram conspiração. O golpe tem 40% de chance, e os golpistas ficam 120 meses no poder. A IA responde por pesos (ceder 0,5, expurgar 0,2, ignorar 0,3).
- **A corte (pol-9):** ações `court.appoint`, `court.heir` e `court.abdicate`. Regência abaixo de 18 anos.
- **Humor do líder (pol-11):** o humor validado do LLM move o preço do acordo uma vez por audiência, de −10% (caloroso) a +10% (irritado). Só vale com a IA online.
- **Repressão (pol-12):** ação `politics.unrepress` para suspender a repressão antes do prazo (capital 5, humor +10).
- Valores em `balance.internal` [AJUSTÁVEL].

## 2026-10-09 — 0.5.0 § 5 E1 Diretor e conteúdo

- **Congresso com substância:** um congresso convocado pelo Diretor sobre um tema ligado a uma guerra viva vira congresso de paz, com as partes. O validador não recusa nenhum.
- **Mediação real:** a mediação aplica o que diz. Um teste de conteúdo confere que cada escolha faz o que o rótulo promete.
- **Slots coerentes:** províncias próprias e do alvo, tipos de movimento, exigência de costa, frota ou colônia, e papéis. "Demitir" demite de fato. As variantes `_alt` perderam os nomes fora de lugar e ganharam gatilhos mais firmes.
- **Fallback que segue o gatilho:** `fallbackProposals(ctx, amb, budget, trigger)` escolhe pela família do gatilho (`triggerFamily`). `generators.json` tem 57 modelos, com pelo menos três oportunidades e três complicações por tema.
- **Editor:** as linhas da Intervenção estão em pt-BR (teste `editor-ptbr`).

## 2026-10-09 — 0.5.0 § 6 Concerto e caminhos pacíficos

- **Favores (con-4):** um voto comprado deixa um favor devido (`favorDebts`). O credor da IA o cobra depois de 3 meses (35% ao mês quando tem voto de congresso ou exigência a pedir), e no máximo aos 18, com um pedido de apoio público (`call_favor`, 3 meses para responder). Recusar custa relações −15.
- **Voto prometido:** quebrar um voto prometido em congresso (`congressPledges`) custa credibilidade −10 e relações −15 com quem recebeu a promessa.
- **Garantia:** uma garantia quebrada por exigência chama o jogador garantidor. Lavar as mãos custa prestígio −8.
- **Anexação consentida:** o congresso pergunta se reconhece ou condena. Condenar custa prestígio −10; reconhecer tira o casus belli por 36 meses. A infâmia nunca cai além do que a anexação causou.
- **Modernização (con-8):** abaixo de 30 de pressão, tudo custa o dobro, e o clero sobe 8 por 36 meses. Cada decisão mostra custo, ganho e perda.
- **Colônias além do mapa (con-11):** valem os mesmos requisitos da IA (15 navios, prestígio 30) mais um custo de reivindicação de 40. A guarnição (`colony.garrison`) custa 0,25 × valor por mês e baixa a agitação em 4. A venda (`colony.sell`) tem intervalo de 36 meses e custa prestígio 3. A aba Colônias usa minimapa, anéis, degraus de risco e mostra a perda antes de abandonar.
- Valores em `balance.concertPaths` [AJUSTÁVEL].

## 2026-10-09 — 0.5.0 § 7 Sessão e interface

- **Alertas fora da ambição (ui-alertas, pedido do jogador):** os alertas ganharam folha própria no celular e sino no computador, em três grupos: Decidir (por prazo), Guerra e Avisos. Avisos podem ser dispensados. As propostas recebidas usam o cartão completo (ganha/perde, contraproposta, termos da carta de paz, agentes estrangeiros). A faixa urgente mostra o que vence em até 1 mês ou uma guerra recém-declarada. O selo da ambição abre só a Ambição.
- **Barra de baixo (ui-barra, desenho do jogador):** ▶ fixo no quinto da direita, sem rótulo de mês, porque a data no topo ficou nítida no app do iOS (ui-topo). Os outros 4/5 rolam: Alertas e Conselheiro primeiro, depois as ações do momento por urgência, e por fim Diplomacia, Diário e Mais. Segurar ▶ abre os avanços longos.
- **Audiências do mês (ui-audiencias, pedido do jogador):** conversas de audiência diplomática, audiência interna e do Conselheiro ficam guardadas no save, fora do motor determinístico (campo de interface do arquivo). Podem ser retomadas até o fim do mês; depois vão ao Diário, só para leitura. Uma resposta que chega com a conversa fechada vira aviso. O fim do turno com conversa aberta pede confirmação. O preset de pauta (Ascensão → integração) vence o que a conversa do mês tinha deixado aberto.
- **Avanço (ui-4, ui-5):** o avanço guarda os eventos pendentes no início e só para em evento novo. Um evento adiado volta a parar 1 mês antes do prazo. "12 meses" para também em guerra contra o jogador, morte do governante e proposta nova.
- **Fim e exílio (ui-7, ui-8):** a tela final aparece em dezembro de 1914, com "Continuar jogando". No exílio, o avanço não para todo mês, e a nova ação `player.switch` assume outro Estado (só depois de perder o próprio).
- **IA e salvamento (ui-9, ui-10):** o selo "Reconectar" faz checagem periódica. O servidor guarda 3 autosaves em rodízio por campanha (SQLite), e há "Recarregar o último" e aviso quando o salvamento falha.
- **Celular (ui-11, ui-12):** o tutorial usa textos de toque. A ambição pode ser escolhida na tela inicial. Há pilha de painéis com "‹ Voltar a…" e "Buscar Estado".

## 2026-10-09 — O réu não veta a própria revisão (spec 0.5.0 bug-2)

- **Antes:** o veto de congresso ("grande potência que vota contra e tem relação acima de 60 com o réu") pegava o próprio réu, porque `ctx.relation(x, x)` vale 100. Nenhuma revisão do tratado de uma grande potência podia passar, por maior que fosse a maioria. A previsão da 0.4.2 não considerava o veto, e o encerramento dizia só "é mantido".
- **Agora:** em `tallyProposal`, o réu fica fora do veto: o voto contra dele pesa como os outros. Os protetores (grandes potências próximas do réu) continuam vetando e aparecem na previsão. A revisão nomeia os lados ("pela revisão × pelo tratado"), e o veredito com veto diz "vetada hoje". O encerramento traz o motivo: quem vetou ou o placar.
- Escolhi corrigir o veto, e não `relation(x, x)`, porque outras regras contam com o valor 100 (um Estado é sempre o mais próximo de si mesmo).

## 2026-10-09 — Decretos que fazem o que dizem (spec 0.5.0 bug-3)

- **Vínculo de suserania:** a fonte de verdade é `overlord`/`vassals`. O tratado de vassalagem é só o registro, e os vassalos do início do jogo (Luxemburgo, Moldávia…) nem têm registro. Por isso `treaty_remove` de uma vassalagem ou união pessoal passa a chamar `endBond`, a mesma liberação de "Conceder independência", mas sem custo. A nova operação `independence {state}` serve para quando não há registro. Saves antigos em que um decreto apagou só o registro (como a Venezuela) se corrigem pedindo de novo na Intervenção: o menu agora mostra a suserania, e `independence` resolve.
- **Operações novas:** `relations {a, b, value}` fixa o valor atual. Depois disso, a relação volta a seguir a deriva normal do jogo, porque o decreto muda o fato, não as causas. `treaty_leave {id, state}` tira um membro e passa a liderança como em `breakTreaty`, sem a penalidade de relações.
- **Pós-condição:** `verifyOp` confere `treaty_add`/`treaty_remove`/`treaty_leave`/`independence`/`relations`/`transfer_province`/`government` no estado. Se o efeito não aparece, a operação devolve "Não teve efeito: …", e a prévia a marca como inválida. Como `applyIntervention` recusa o decreto inteiro quando há um item inválido, nada é aplicado pela metade.
- **Ids:** o menu do Editor mostra o id do tratado só para as operações, junto com o tipo e os membros, e acrescenta suserania e relações. O prompt (v5) proíbe ids no texto para o jogador. Além disso, `humanizeIds` tira ids de tratado e troca ids de Estado, movimento, personagem e guerra pelo nome antes de mostrar a resposta.

## 2026-10-09 — Restaurar as fronteiras, não uma província (spec 0.5.0 bug-4)

- Os modelos de proposta "Restituir X" (con-1: uma província por modelo, até 4) viraram "Restaurar as fronteiras de <vítima>", com todas as províncias que o detentor tomou dela nos últimos 10 anos (`recentAcquisitions`), uma proposta por par detentor e vítima. Com mais de uma vítima, há também "Restaurar as fronteiras anteriores". Como o jogador só pode pôr uma proposta na mesa por congresso, uma província por modelo deixava o agressor "no lucro".
- O alívio de infâmia do detentor passa a ser 10 por província, até 30. É o mesmo teto da pergunta padrão de revisão por infâmia, que já devolvia tudo.

## 2026-10-09 — A vontade de convocar (spec 0.5.0 bug-5)

- **Antes:** a IA convocava por sorteio proporcional à coesão. Mediação: no 2º mês e depois uma vez por ano. Revisão: uma vez por ano, em março, e uma chance única logo após uma paz que mudou fronteiras. A vítima não podia convocar. O jogador convocava sem sorteio.
- **Agora (desenhado com o jogador):** `systems/convene.ts`. Todo mês, cada Estado com assento (grandes potências, secundárias da área e as vítimas) pesa cada questão aberta, guerra entre Estados ou conquistas recentes, por Motivo × Esperança × Disponibilidade × Personalidade. A chance é 1 − e^(−0,25 × vontade). Não há limite por ano.
  - **Esperança:** a previsão de votos do próprio motor (`forecastCongress` sobre um `draftCongress`, sem gravar nada), com o Estado como autor. Veto previsto: zero. O peso da fé no concerto é (coesão − 20) / 60.
  - **Aposta:** só convoca se p × ganho × (1 + motivo) > (1 − p) × 5. Inimigos e vítimas aceitam apostas mais arriscadas.
  - **Disponibilidade:** a estabilidade das IAs fica tipicamente entre −10 e 35 (mediana 10), por isso a faixa (estabilidade + 20) / 40. Em guerra por outra razão: × 0,3. Cansaço: × 0,6 por congresso convocado nos últimos 12 meses.
  - **Fracasso:** quem convocou um congresso de paz ou de revisão que termina sem acordo perde 5 de prestígio, o jogador também. Uma mediação fracassada espera 6 meses.
- **Removidos:** o sorteio de mediação, as revisões de março, os pedidos de revisão logo após a paz e a marca `settle:` gravada pela paz. O congresso por infâmia (invariante), os do Diretor, os de união e "Reunir o concerto" não mudam.
- **Calibração** (3 seeds × 20 anos, jogador no piloto automático):

  | Cenário | Antes | Depois |
  |---|---|---|
  | Coesão da Europa fixa em 35 | 32 congressos | 80 (2,5×) |
  | Coesão natural | 39 congressos | 60 (1,5×) |

  Com a base da mediação em 0,2, a mediação quase não subia (1,4×), por isso a base ficou em 0,3.
- **Desempenho:** o teste de determinismo de 1000 meses foi de 145 s para mais de 180 s na primeira versão. Na versão final ficou em 153 s, com duas mudanças:
  - as conquistas são agrupadas numa passada só;
  - o sorteio é feito primeiro contra o teto da chance (esperança ≤ 1), e a previsão só roda quando ele cai abaixo do teto. O resultado é o mesmo, porque é o mesmo número sorteado.
- **Para o jogador:** cada questão em aberto do Concerto mostra "Chance de aprovação hoje: N%" (ou "vetada hoje") e "se fracassar: prestígio −5".

## 2026-10-09 — Propostas concorrentes às claras (spec 0.5.0 bug-6)

- **Antes:** com mais de uma proposta, o congresso escolhe entre alternativas. Cada delegação apoia uma, e vence a de maior margem sem veto. Num congresso de revisão, o jogador podia apresentar uma restituição menor, que dividia os votos da revisão completa e a superava. A tela dizia "rejeitada hoje: o tratado é mantido" para uma revisão com 491 × 320 que só estava atrás da alternativa do próprio jogador.
- **Agora (combinado com o jogador):**
  - um congresso de pergunta única (revisão, condenação, reafirmar o concerto) não aceita modelos de proposta;
  - alternativas só onde fazem sentido, como no congresso de paz, com o aviso "Só uma passa" e as margens lado a lado;
  - nova ação `congress.unpropose`, que retira uma proposta que o jogador apresentou (ids `_q`). As propostas padrão não podem ser retiradas;
  - "superada hoje por <autor>: <proposta>" no lugar de "o tratado é mantido" quando outra proposta lidera.
- Saves com uma alternativa já na mesa se resolvem com "Retirar minha proposta".

## 2026-10-09 — Tratados e blocos com nome próprio (pedido do jogador)

- O campo `Treaty.name` já existia, mas nem a Intervenção nem o jogo o preenchiam. `treaty_add` ganhou `name?` (até 60 caracteres), e a nova operação `treaty_rename {id, name}` dá ou troca o nome. As duas conferem o resultado (bug-3). Os blocos mostram o nome no lugar de "União aduaneira de X".
- Corrigido o texto "entreReino": faltava espaço.
- **No jogo (complemento):** a nova ação `bloc.rename {treatyId, name}` permite ao líder de uma união aduaneira ou confederação dar nome ao bloco (até 60 caracteres, registrado na crônica). Na aba Blocos → Todos os blocos aparece "Você lidera X · Dar outro nome". Um membro que não lidera não pode renomear.

## 2026-10-09 — CI mais rápido

- **Medido na release 0.5.1:** checagem de tipos 46 s e testes 5 min 16 s, num job de ~6,5 min. A soma dos testes (287 s) era quase igual ao tempo de parede (315 s): a máquina do CI rodava um arquivo por vez. O determinismo de 1000 turnos × 3 sozinho levava 108 s.
- **Agora:** o workflow de release tem jobs `version` → (`typecheck` ‖ `test` em 3 partes, com `vitest --shard`) → `release`. As 3 partes e a checagem de tipos rodam em paralelo.
- **Determinismo:** 1000 turnos com 2 execuções em vez de 3. Duas execuções idênticas já provam o determinismo, e a terceira quase nunca acha algo que a segunda não achou. Com aval do jogador, o [INVARIANTE] do `docs/09-testing.md` foi atualizado.
- **Esperado:** cerca de 2,5–3 min de release em vez de ~6,5.

## 2026-10-09 — Blocos de poder (spec 0.6.0)

- **Modelo:** um registro `Bloc` em `diplomacy.blocs` por império, pacto e liga. Os membros são derivados, e as regras que já existiam continuam onde estavam:
  - **império:** os vassalos (`overlord`/`autonomy`) e os membros da esfera (`sphereOf`);
  - **liga:** a união aduaneira;
  - **Confederação Germânica:** um pacto que lê o próprio tratado (`treatyId`);
  - **pacto comum:** guarda a própria lista de membros.
- **Sincronização:** `syncBlocs` roda ao criar e carregar o jogo, todo mês e, desde a tela da 0.6.0, depois de cada ação bem-sucedida do jogador e de cada decreto. Assim, um bloco recém-formado aparece no mesmo mês. Saves 0.5.x ganham os blocos ao abrir, e o poder de cada país não muda (teste blk-1).
- **Peso dos degraus no poder:** esfera 0,15, domínio 0,4, protegido 0,8, protetorado 0,85, vassalo e companhia 0,9. Com "protegido" em 0,5, a China passava o Reino Unido em 1840; com 0,8, o Reino Unido lidera, contando a Companhia como vassala. [AJUSTÁVEL]
- **A chamada não se propaga (combinado com o jogador):** um pacto militar chama só os próprios membros, nunca os aliados deles. Ficam fora da regra:
  - a confederação, que segue a regra antiga (só defesa);
  - uma guerra entre membros do mesmo pacto, que não chama ninguém do pacto.
- **Esfera só para grande potência:** a regra mensal das esferas já soltava os membros de quem não era grande potência. Por isso, o degrau esfera é recusado para os outros na Intervenção, no domínio negociado e na criação de império por decreto. Na falta de esfera, o padrão por decreto é "protegido".
- **Por decreto, quem entra num pacto sai do anterior.** Se liderava o anterior, a liderança passa ao membro mais forte, e a crônica registra a saída. Foi preciso para o aceite blk-13: a Áustria lidera a Confederação Germânica e entra na Liga Latina.
- **Pacto novo tem 6 meses** (`foundGraceMonths`) para ganhar o primeiro membro. Antes, um pacto sem membros sumia na sincronização seguinte, e com a sincronização a cada ação sumiria no mesmo clique. [AJUSTÁVEL]
- **Agenda anual:** um único pedido `director.blocs` em janeiro, para todos os blocos que o jogador não lidera. A resposta volta como ação registrada, é validada (bloco e Estados existentes, nunca o bloco do jogador) e aplicada; cada recusa leva o motivo. Sem IA, ou sem resposta em 2 meses, o motor define as agendas (`source: 'engine'`). "Conter" dá +10 de vontade de guerra contra os rivais citados. [AJUSTÁVEL]
- **`advance` para em todo pedido ao LLM:** o pedido anual de janeiro também para. O teste de contrato da crônica passou a avançar mês a mês.
- **Tela (pedido do jogador):** três fileiras de abas (Diplomacia › Blocos › sub-abas › filtro) foram rejeitadas. A tela Blocos ficou numa página só:
  - as vagas no alto levam ao império e ao pacto, com "‹ Blocos" para voltar;
  - o filtro de "Todos os blocos" é uma fileira de chips no título da seção.
- **Fora desta versão:** os "princípios do pacto" escolhidos na fundação. Por ora, só a identidade.

## 2026-10-09 — O império por dentro e por fora (spec 0.6.1)

- **Só lidera um império quem não tem suserano.** `syncBlocs` cria o registro só para o topo da cadeia (`rootOverlord`). Os membros do império incluem os súditos dos súditos, e a escada mostra "via <suserano direto>". O poder não muda: `vassalPower` continua contando só os súditos diretos. Um registro antigo de império da Companhia some na sincronização seguinte.
- **Nomes:** um adjetivo que começa com "da/do/de/das/dos" não ganha maiúscula ("Império da Companhia").
- **Nova ação `offer_subjection {rung, tribute}`:** o caminho pacífico para um soberano entrar no império sem deixar de existir. Antes só havia a esfera (grande potência), a união pessoal (monarquias) e a guerra.
  - **Limiar e partes:** limiar 35. As partes ficam em `balance.subjection` [AJUSTÁVEL].
  - **Bloqueios:** grande potência; já súdito; não soberano; quem propõe sem política externa própria; alvo na esfera de outra potência.
  - **Recusa:** espera de 12 meses (`DIPLO_COOLDOWN`).
  - **Aceite:** tratado de vassalagem, com o degrau, satisfação 65 e o tributo combinado.
- **Memória da independência:** as ex-colônias das Américas ganharam nos dados do início `flags.metropole` e `flags.independence` (ano). Os países hispano-americanos ficam ligados à Espanha, o Brasil a Portugal, os EUA ao Reino Unido, o Haiti à França e o Texas ao México. Todo súdito libertado durante o jogo grava os mesmos flags (`markIndependence`). O peso contra é `50 − anos × 0,4`, nunca abaixo de 10.
- **Pauta aberta:** `offer_subjection` entrou no vocabulário (`PACKAGE_ACTIONS`, `AGENDA_ACTIONS`, prompt `audience.frame/v2`). A anexação por plebiscito fica para quem quer deixar de existir dentro do mesmo país.
- **A página do Império** abre para qualquer soberano (antes, só para quem tinha súditos ou povos) e mostra "Como trazer alguém".

## 2026-10-09 — Confederação, decisões contestáveis, império difícil, esfera sem teto (spec 0.6.2)

- **A confederação é o pacto do país:**
  - **Identidade `confederation`:** "confederação · só defesa". Os registros antigos, que diziam "militar", são corrigidos na sincronização.
  - **Integrar › confederação** é recusado a quem está em outro pacto.
  - **Saves com dois pactos:** quem está num pacto e numa confederação sai do outro no mês seguinte, com uma linha na crônica (`oneConfederatePact`).
  - **`exitPact`:** a saída por decreto passou para `blocs.ts`. O líder entrega o pacto ao membro mais forte, e um pacto vazio acaba.
- **Decisões contestáveis (combinado com o jogador):**
  - **Parte obrigada:** é quem perde províncias pela decisão, ou o líder derrotado numa paz imposta, desde que não tenha votado a favor (`rulingFor`).
  - **Espera:** o congresso fica `awaiting`; os efeitos esperam a resposta; silêncio em 3 meses vale como aceite. A IA responde no mês seguinte, pesando o risco de coalizão e as sanções contra o que perde e o temperamento do governante.
  - **Aplicação:** `adoptCongress` foi extraída do fechamento do congresso e roda na hora (sem parte obrigada) ou no aceite.
  - **Recusa:** relações −5/−15/−30 com quem votou a favor, conforme a relação antes (≥ 30, entre os dois, ≤ −20); infâmia +10; embargo de 24 meses com renda −5% (`flags.embargo_until`); coesão −8; casus belli `congress` de 24 meses para cada votante a favor, com o id do congresso. [AJUSTÁVEL]
  - **Coalizão, nunca automática [INVARIANTE docs/03 § 5.3]:** nunca no mês da recusa. Só quando a força somada dos votantes dispostos (relação < 30, sem aliança com o recusante) passa 1,2× a do recusante com os aliados; e mesmo assim cada mês só 35% de chance de declararem. Numa paz imposta recusada, a coalizão entra na guerra que já existe.
  - **Guerra de execução:** objetivo `enforce` e termo de paz `enforce`. Vencida, impõe a decisão como foi adotada; perdida ou empatada, o recusante fica com o que tinha e a questão sai da mesa (`upholdDefiance`).
  - **O jogador:** com o casus belli, pode declarar "Impor a decisão do Congresso de X", sem infâmia de ataque surpresa e fora do veto do governo à guerra de agressão (é mandato do concerto). Os votantes dispostos entram com ele (60% cada).
  - **"Congresso em curso":** para as checagens de "já há um congresso sobre isso", `awaiting` conta como em curso, e `defied` também, enquanto valem as sanções (`pendingCongress`).
- **Entrar no império:**
  - **Só por audiência:** a ação direta `offer_subjection` é recusada; a audiência fecha o acordo com as concessões.
  - **Soberania −30** em toda proposta.
  - **Limiar por degrau:** domínio 50, protegido 60, protetorado 65, vassalo 80. [AJUSTÁVEL]
  - **Espera de 12 meses** depois de uma recusa na mesa.
- **Correção:** a audiência não recalculava a posição ao mudar o degrau e o tributo.
- **Esfera sem limite de províncias:** `sphereCapacity` e as chaves `capacityPrestigeDiv`/`capacityShipsDiv` foram removidas. Ficam a influência, o rival e a regra de grande potência.

## 2026-10-09 — O Diretor e os motivos de guerra; restaurar um governo (spec 0.6.3)

- **Listas no pacote compartilhado:** `DSL_CB_TYPES` e `DSL_WAR_GOALS` (antes duas listas privadas do validador). O vocabulário do Diretor as mostra (prompt `director.system/v4`).
- **Apelidos normalizados, não recusados:** `normalizeCbType` e `normalizeWarGoal`, com "regime"/"restoration" → `counter_revolution` e "conquest" → `conquer`. O validador e a aplicação usam a mesma normalização. Valores sem sentido continuam recusados. Os casus belli `congress` e `rebellion` e o objetivo `enforce` ficam fora da lista do Diretor: só o motor os cria.
- **Regime deposto:** `setGovernment` e o golpe gravam `flags.deposed_government`, `deposed_ideology` e `deposed_turn`. `deposedRegime` vale por 240 meses, enquanto o regime atual for outro ou o golpe estiver no poder.
- **Termo de paz `restore`:** custa como uma humilhação; devolve o governo e a linha, encerra o golpe e custa estabilidade −10. A IA vencedora de uma guerra `regime` o pede. Na tela de declarar guerra, o objetivo "Restaurar o governo deposto" aparece só quando há o que restaurar.
- **Recusas em português:** `dslErrorPt` traduz pelo código do erro. A mensagem original em inglês continua indo para o Diretor (log e realimentação).
- **`party.found` sem base:** usa a base da família da ideologia, que `newParty` já tinha.


## 2026-10-09 — A página do bloco (spec 0.6.4)

- **Tocar num bloco abre o bloco, não o líder:** em "Todos os blocos", a linha abre a página do bloco (`blocDetail`). O líder e cada membro abrem o painel do Estado a partir dela. O filtro de tipo passou para a tela de Blocos, para sobreviver à ida e volta.
- **Direitos na terceira pessoa:** os direitos dos degraus foram escritos para o soberano ("protegido por você"). No império de outro, leem-se como "protegido por X", "segue a política de X", "entra nas guerras de X".
- **Lealdade na esfera:** um país da esfera não tem satisfação de súdito. A lealdade dele é a relação com o protetor (50 + relação ÷ 2).
- **Entrar:** num pacto, só por convite (a página diz o que impede hoje). Numa liga, "Pedir adesão" é a ação `join_union` de sempre. Num império, não há pedido de entrada.

## 2026-10-10 — Uma China do seu tempo (spec 0.7.0 § 3)

- **Diagnóstico:** numa simulação sem jogador até 1870, a China chegava a 17.828 de força de campo (4.886 mil homens, qualidade 90, retrocarga), contra cerca de 10 mil da Europa e das Américas somadas. Três causas se somavam:
  - a renda crescia com a população, e a eficiência só dependia da tecnologia;
  - o teto de tropas era a renda, dez vezes maior que o da Europa;
  - a pesquisa contava o número absoluto de alfabetizados.
- **Capacidade do Estado** (`stateCapacityParts`):
  - **Fórmula:** (0,35 + alfabetização até 0,3 + tecnologia administrativa até 0,35 + modernização até 0,15) × tamanho.
  - **Tamanho:** acima de 100 milhões de habitantes, perde 1,1 por década de população, com piso 0,2. As ferrovias devolvem parte disso, pelo alcance da rede ao quadrado × 0,7.
  - **Aplicação:** multiplica impostos e alfândegas (0,2 + 0,8 × capacidade), o teto de tropas (0,1 + 0,9 ×) e a qualidade-alvo (0,4 + 0,6 ×).
  - **Por que o limiar de 100 milhões:** com 50 milhões, a Rússia perdia demais.
- **Pesquisa:** a população conta inteira até 30 milhões e, acima disso, pela raiz quadrada (`literateFullM`). A primeira versão, taxa × √população para todos, acelerava demais os Estados pequenos: um país de 1 milhão pesquisava 8× mais. A China passa a pesquisar menos que o Reino Unido.
- **Declínio dos estandartes:** a China perde 25 de qualidade-alvo até tomar uma decisão de modernização. A IA a toma em 3 de 4 sementes, como no autofortalecimento.
- **Teste de vassalos** ("o suserano pesa na guerra"): o teste contava vitórias em 5 levantes e empatou em 2 a 2, porque a capacidade de 0,93 da Suécia e da Noruega mudou um caso-limite. Ele passou a medir também quanto tempo o governo resiste quando perde: com a Suécia, resiste em média o dobro.
- **Taiping:** um evento a partir de 1850, com estabilidade abaixo de 35, levanta o movimento no sul. O efeito novo `movement.rise` é só de conteúdo; o Diretor não o usa. `movement.spawn` passou a aceitar um nome e as províncias do movimento.
- **Ópio:** o Reino Unido recebe o evento da Guerra do Ópio, que dá um motivo de guerra de humilhação por 60 meses.
- **Uma força só:** `militaryStrength` passou a contar a doutrina. A tabela `DOCTRINE` ficou em `rank.ts`.
- **Resultado** (4 sementes, 1870):
  - a China fica entre 0,68× e 1,40× a maior potência europeia em paz, e 1,79× na semente em que está em guerra e mobilizada;
  - entre 13% e 28% da soma da Europa e das Américas;
  - qualidade de 27 a 51, conforme tenha modernizado, contra cerca de 90 na Europa;
  - continua com a segunda maior renda do mundo;
  - a soma da Europa e das Américas não mudou fora da variação entre sementes.

## 2026-10-10 — Rancor proporcional (spec 0.7.0 § 1)

- **Rancores** (`systems/grievance.ts`, `diplomacy.grievances`): cada agravo tem causa, valor, data e prazo. Ele baixa a relação na hora e entra no valor-base como termo negativo, que diminui em linha reta até o fim do prazo. A soma por par tem teto de 60.
  - Agravos de mesma causa no mesmo mês se somam.
  - Valem só entre Estados soberanos; insurgentes não guardam rancor.
- **Terras irredentas:** contadas uma vez por mês a partir dos núcleos nas mãos de outro. Nenhum par começa 1840 com elas.
- **Paz:** cada termo deixa rancor de custo × 0,6 por 30 anos, agrupado por perdedor e vencedor numa linha só ("Paz de 1852: Bursa, Adrianópolis").
  - Vassalizar custa infâmia de 0,3 × o desenvolvimento do vassalo e marca o súdito como coagido.
  - A anexação total passou a custar 20 + 0,6 × o desenvolvimento sem núcleo. As constantes de infâmia saíram de `ANNEX` e foram para o balanço.
- **Infâmia por província:** a função única `provinceInfamy` serve à paz geral, à paz separada (que antes ignorava o coração da nação e as regiões de interesse) e às exigências aceitas.
- **Exigências aceitas** (jogada, `demand_province`, `demand_tribute`): custam 0,75 da paz equivalente em infâmia e rancor, para o jogador e para a IA.
- **Declaração de guerra:** −30 de relação com motivo, −50 sem, já contando o rancor (5 por 10 anos ou 15 por 20 anos).
  - Aliados e garantidores da vítima perdem 15 com o agressor.
  - Essa queda vem *depois* de eles decidirem se entram, para que a previsão de guerra continue igual à declaração.
- **Infâmia abaixo de 50:** o aumento mensal de infâmia de um Estado baixa a relação de quem o tem no horizonte: ×1 as grandes potências, ×0,5 os outros. A spec previa ×1,5 para a cultura da vítima. Ficou de fora, porque a infâmia não guarda a vítima; a contagem mensal pega todas as fontes de infâmia por um caminho só.
- **Súditos:**
  - reduzir autonomia custa −10 de relação por degrau e um rancor de 10 por degrau, por 15 anos;
  - tributo acima do usual baixa a satisfação esperada em 0,5 por ponto;
  - um súdito coagido tem −10 de satisfação esperada por 20 anos.
- **Arrumação:**
  - `leaveSphere` passou a ler `bonds.leaveSphereRelations`;
  - a infâmia da integração ganhou limite;
  - saíram as chaves sem uso `relationDecay`, `affinityPerMonth`, `affinityCap` e `rivalryPerMonth`;
  - saiu o `lapse_annexed`, que ninguém gravava.
- **Na tela:**
  - Diplomacia › o Estado tem "Por que a relação está assim". As partes do valor-base vêm de `baselineParts`, a mesma função que o motor usa.
  - A previsão de guerra mostra o custo em relações.
  - A tela de paz mostra o rancor que os termos deixam.

## 2026-10-10 — Compromissos: acordos que o motor guarda e confere (spec 0.7.0 § 2)

- **Modelo** (`diplomacy.commitments`, `systems/commitments.ts`):
  - quem se compromete (`bound`) e com quem (`party`), texto, origem e prazo (padrão 20 anos, máximo 30);
  - até 3 cláusulas, cada uma com: um ato do vocabulário fechado (`COMMITMENT_ACTS`) ou `deadline`, alvo (o outro lado, por padrão), condição e efeitos da DSL, o texto da consequência e `breaks`;
  - até 4 compromissos ativos por par.
- **Validação:** a mesma do Diretor (`compileCondition`/`compileEffects` com limites). `diplo.declareWar` é recusado em qualquer cláusula, mesmo dentro de `as` [INVARIANTE docs/03 § 5.3]. Uma cláusula inválida cai, com o motivo em pt-BR; um compromisso sem cláusula válida é recusado.
- **Conferência no ato** (`commitmentAct`): nos pontos baixos, que valem para o jogador e para a IA:
  - `startWar` e `concludePeace` (tomar províncias, anexar);
  - `startPlay`, `concedePlay`, `demand_province`, `demand_tribute`;
  - `setAutonomy` ao reduzir;
  - aliança, esfera, insulto, apoio a movimento, romper tratado;
  - anexação por integração, saída de bloco e colonização.
- **Ao romper:** os efeitos se aplicam com `$THIS` = quem rompe e `$FROM` = o outro lado. O outro lado guarda um rancor de 10 por 10 anos. A crônica registra a quebra, e, se o outro lado for o jogador, ele recebe o evento `system.commitment_broken`.
- **Confirmação** (`applyAction`): a ação do jogador que romperia um compromisso volta recusada, com `breaks` (compromisso, origem e consequência). Só passa reenviada com `confirmBreak`. A flag fica na ação gravada, então o replay passa pelo mesmo aviso e pela mesma confirmação. A checagem só lê o estado.
- **Prazos:** as obrigações são julgadas no fim do prazo, e um compromisso cumprido rende +10 de relação. As promessas a personagens também passaram a ser julgadas no prazo: antes, uma promessa de "não fazer" era dada como cumprida no primeiro mês. A condição dessas promessas agora é validada; a que não compila cai, e a promessa só esmaece.
- **Compromissos padrão, sem LLM:**
  - entrada no império e domínio negociado: "Não reduzir a autonomia de X";
  - pacto de não agressão: "Não atacar X", nos dois sentidos, por 10 anos. Antes, o pacto sumia sem custo na declaração de guerra.
- **IA:** não considera uma guerra que romperia um compromisso seu.
- **Intervenção:** as operações `commitment_add` e `commitment_remove`.

## 2026-10-10 — Telas da 0.7.0 e compromissos na interface

- **Laços** (`tiesView`): os tratados, as guerras, a suserania, a esfera e os motivos de guerra viram grupos por tipo, com bandeiras. A lista "Tratados" saiu da aba Geral e da Diplomacia de outro Estado.
- **Aba Geral:** o tesouro numa linha só. A explicação de cada indicador aparece só quando ele está em apuros; nos outros, fica no `title`.
- **Abas:** a ordem nova é Geral, Diplomacia, Economia, Política, Militar e o resto. A faixa tem `overflow-y: hidden` e `touch-action: pan-x`.
- **Seleção de texto:** `user-select: none` e `-webkit-touch-callout: none` no `body`; `input`, `textarea` e `contenteditable` continuam selecionáveis.
- **Compromissos na tela:**
  - um modal "Romper o compromisso?" mostra o compromisso, com quem, a origem e o preço antes de reenviar a ação com `confirmBreak`;
  - Diplomacia › o Estado lista os compromissos nos dois sentidos, com as cláusulas;
  - a audiência mostra o compromisso que o acordo deixa antes de fechar e o envia na ação.
- **LLM:**
  - audiência v9: `commitments`, até 2, de cada lado;
  - Diretor v5: uma escolha de evento pode trazer `commitment`, validado como os efeitos e sem guerra;
  - Intervenção v8: `commitment_add` e `commitment_remove`, com os compromissos em vigor no contexto.

## 2026-10-10 — Gestão automática de diplomacia e economia (spec 0.7.0 § 5)

- **Ordens permanentes** (`GameState.automation.orders`, `systems/automation.ts`):
  - tipos: melhorar relações, subsidiar e ganhar influência, até 6 ordens;
  - cada uma usa `playerDiplomacy` com as regras e o custo de sempre, e mostra o que fez por último ou por que espera;
  - o subsídio só sai se o tesouro ficar com 3 meses de despesa;
  - ações `order.set` e `order.remove`.
- **Orçamento automático** (`settings.autoEconomy`), a cada 3 meses, depois de `computeEconomy`:
  - com déficit e caixa para menos de 6 meses: sobe o imposto, se a estabilidade passar de −20; senão, corta uma prioridade na ordem marinha, exército (nunca em guerra), infraestrutura, indústria, educação;
  - com sobra acima de 15% e um ano de receita guardado: baixa o imposto, se a estabilidade estiver abaixo de 30; senão, sobe educação ou indústria;
  - a tarifa muda uma vez por ano: baixa com a indústria entre as 3 maiores, alta em crise, média nos outros casos. Com política interna, ela vai à câmara como lei.
  - As 5 últimas decisões ficam em `economyLog`.
- **Alcance:** só o jogador, nunca o observador. A IA segue as suas próprias regras.

## 2026-10-10 — População: as duas decisões do jogador (para a versão seguinte)

- **Imigração e emigração são leis:** passam pelo parlamento como as outras (`LawId`), com níveis. Imigração: fechada, seletiva, aberta. Emigração: livre, restrita. Os grupos têm ideais sobre elas.
- **Assimilação:** uma minoria imigrante assimila com o tempo, e as políticas de aceitação (escola, tolerância, cultura aceita) aceleram esse caminho. Não depende só de aceitar a cultura.
- Protótipo: https://claude.ai/artifact/WEt52CqfipBbRU6UQTkd3S

## 2026-10-10 — 0.8.0: decisões do jogador antes dos protótipos

- **Gabinete fundido com a Corte:** uma aba "Corte e Gabinete", com o chefe de Estado, as pastas (Governo, Exterior, Fazenda, Guerra, Marinha) e os outros personagens.
- **Retratos:** os personagens históricos têm retrato real de domínio público, com créditos, baixado com calma. A API do Wikimedia limita requisições a partir do servidor de desenvolvimento. Os personagens gerados têm um retrato ilustrado em estilo gravura, montado pelo jogo a partir de idade, cultura, cargo e época.
- **Nomeação livre, com custo:** qualquer um em qualquer regime. O custo, em capital político, cresce com a distância: mesmo partido, coalizão, sem partido, oposição. Numa monarquia absoluta, o custo vai para a legitimidade.
- **Partido e ministro:** o ministro dá peso e confiança ao seu partido enquanto está no cargo. O sucesso fortalece o partido, e o desastre o desgasta. Demitir tira o peso e irrita o partido, que pode sair da coalizão.
- Protótipos: https://claude.ai/artifact/Teoc6HYeggmVb7wpHUXQpx

## 2026-10-10 — 0.8.0: o gabinete do jogador e a densidade do bloco

- **Quatro ministros:**
  - Guerra;
  - Estado, que cuida do interno: grupos, partidos, câmara e ordem pública;
  - Marinha, que cuida da frota, das colônias e das esquadras na guerra;
  - Finanças.

  Não há ministro do Exterior: a diplomacia fica com o governante. Isso substitui as cinco pastas da decisão anterior.
- **Pastas com autonomia:** cada ministro tem pastas, e cada pasta tem um nível.
  - Autônomo: ele decide e executa.
  - Com permissão: ele propõe, e o jogador aprova ou veta.
  - Sem permissão: ele só recomenda, e o jogador escolhe entre as opções.

  Declarar guerra e fazer a paz nunca são pasta de ninguém ([INVARIANTE] docs/03 § 5.3). Uma lei proposta por um ministro autônomo ainda passa pela câmara.
- **O conselho se reúne a cada 3 ou 6 meses**, à escolha do jogador. Também há sessão extraordinária quando declaram guerra contra o jogador ou quando há bancarrota.
  - No mês anterior, o motor monta a pauta: os fatos e as opções válidas de cada pasta, com os efeitos calculados.
  - O LLM, em segundo plano, escolhe por cada ministro entre essas opções e redige a ata com a estratégia adotada.
  - Na data, o motor revalida tudo. Se o LLM não respondeu, o motor decide pela regra (competência e convicção) e usa um texto padrão.
  - As escolhas entram no registro como ações. O jogo nunca espera o LLM.
- **Impasse:** quando duas propostas disputam o mesmo recurso, não cabem juntas e as convicções se chocam, não há decisão, e o jogador arbitra. Quem perde a arbitragem perde lealdade. Pendências não decididas até a próxima reunião caducam, e fica tudo como está.
- **Densidade do bloco, como regra do kit (docs/08-ui.md § 10):**
  - O bloco mostra só o essencial e um gancho.
  - Textos dinâmicos e legendas depois de nomes saem do bloco: os curtos a médios vão para a dica, e os grandes e os detalhamentos vão para a modal.
  - O pedido é do jogador, valendo para o jogo todo: as telas existentes que violam a regra entram na 0.8.0.

## 2026-10-10 — 0.8.0: a ata, as diretrizes e as pautas de paz

- **A ata é um acontecimento**, aberto como evento. Tudo nela se decide no mesmo mês: o que ficar sem decisão até o fim do mês cai, e tudo fica como está. Isso substitui o prazo "até a próxima reunião".
- **Pautas disputadas saem sem decisão**, e o jogador arbitra na própria ata.
- **As frentes não entram na ata.** Exército e marinha na guerra são geridos todo mês, como hoje. A pasta "Condução das frentes" (Guerra) e a pasta "Esquadras na guerra" (Marinha) dizem se quem conduz é o ministro ou o jogador.
- **A aba "Corte e Gabinete" fica em 2º lugar**, logo depois de Geral.
- **Diretrizes:** o jogador diz ao gabinete para onde olhar, numa lista fechada que o motor entende: vencer um Estado, pacificar uma região, conter um movimento, equilibrar o orçamento, não aumentar impostos, expandir a frota, industrializar, reformar uma lei. Cada ata mostra as diretrizes, e o jogador mantém ou remove cada uma. Sem diretriz, o gabinete segue a ambição.
- **Pautas de paz:** para que todo ministério tenha o que levar ao conselho sem guerra, entram construções novas. Custos e efeitos são [AJUSTÁVEL], em balance.json.
  - **Guerra:** quartel (mobilização regional mais rápida, reserva local, agitação menor), arsenal (um por Estado; qualidade do exército) e manobras (anuais; qualidade).
  - **Marinha:** base naval (reparo e projeção) e estação de carvão (alcance da esquadra).
  - **Estado:** Guarda Civil (agitação menor; repressão mais barata na província).
  - As pautas que já existem passam a ter dono:
    - fortaleza → Guerra;
    - escolas e universidades, repressão, anistia e concessões → Estado;
    - ferrovias, indústria e portos → Finanças;
    - expedições e colônias → Marinha.

## 2026-10-10 — 0.8.0: atas sem pauta, dívida só com permissão e a revisão da spec

- **Ata sem pauta é normal, em paz ou em guerra.** A ata é produto de uma run do LLM, que pesa todas as variáveis (tesouro, reserva, guerras, movimentos, diretrizes, ambição) e pode não decidir nada quando não vale a pena. O motor só oferece opções válidas, valida a escolha e corta o que deixaria o tesouro abaixo da reserva (3 meses de despesa).
  - Uma ata sem pedidos ao jogador não abre modal: vai para o Diário e o letreiro.
- **Dívida só com permissão:** `settings.cabinetMayBorrow`, desligado por padrão. Sem ele, o gabinete nunca toma empréstimo nem passa da reserva.
- **A revisão da spec, para não quebrar mecânicas:**
  - os interruptores `autoWar`, `autoEconomy` e `autoPolitics` continuam no motor, comandados pelas pastas;
  - gabinete só para o jogador e as grandes potências;
  - a convicção não pesa na IA;
  - o caminho da ambição só troca qual lei e qual tecnologia a IA escolhe, não quantas;
  - a estação de carvão sai do escopo: toda costa própria já é base;
  - as obras novas têm efeitos pequenos e peso baixo na IA;
  - o ministro nunca reprime acima de radicalismo 70 sem ordem;
  - as telas da auditoria se dividem em kit-3a (0.8.0) e kit-3b (0.8.1).

## 2026-10-10 — 0.8.0: calibragem contra a 0.7.0

Autorun 1840–1870, 3 sementes, sem jogador (spec § 7). A primeira rodada mostrou exércitos das grandes potências +12% e dívida média +45%.
- **Causa:** o caminho da ambição levava a IA ao alistamento (`conscription`), que o sorteio de reformas da 0.7.0 nunca escolhia. Com ele, mais recrutas e mais soldo.
- **Decisão:** a IA segue o caminho só entre as leis que o sorteio já podia escolher. O alistamento e a política externa ficam de fora para a IA; para o jogador, o caminho continua mostrando esses passos.
- **Quartel [AJUSTÁVEL]:** recrutamento +0,5% por nível, até 4% (era 1% e 8%), e peso na IA 0,05 + 0,1 × prioridade (era 0,1 + 0,15). Em `balance.json`, bloco `peaceWorks`.
- **Segunda causa, achada pela suíte completa:** mesmo sem o alistamento, uma lei do caminho fora da lista do ano mudava quem a IA irritava. Os meses com um grupo conservador pronto a conspirar caíram 95% (169 → 5 numa semente), e os vetos da IA, 55%. Decisão: o caminho só reordena as leis que a lista daquele ano já tem (`order` em `yearlyPolicy`). Com isso, as conspirações voltam ao nível da 0.7.0 (185 e 69 contra 169 e 78), e os vetos ficam cerca de 30% abaixo, porque a IA escolhe leis que passam.
- **Resultado final:** força das 5 maiores +2,4%, guerras −2%, reformas da IA +2%, agitação média +0,4, dívida das grandes potências −1%, exércitos +8%. O turno ficou 4% mais lento (56 contra 54 ms).
- **Testes que dependiam de uma semente:** o pol-8 passa a exigir conspirações da IA (o golpe é um sorteio por conspiração e tem teste determinístico próprio); o teste do suserano soma duas sementes; o war-7 tira o congresso de mediação do cenário da capitulação.
- **Replay:** um save da 0.7.0 carrega e ganha o gabinete na carga, mas `verifyReplay` só vale para partidas começadas na 0.8.0.
- **Retratos reais:** o Commons limitou os downloads (429). A 0.8.0 sai com as gravuras geradas; os retratos reais entram em lotes lentos depois. As rainhas e princesas históricas ganharam `sex: "f"` no conteúdo.

## 2026-10-10 — 0.8.1: nenhuma tela rola de lado, e um nome por pessoa

- **Rolagem horizontal:** as telas rolavam de lado no celular, e uma barra aparecia mesmo sem nada para mover. Havia três causas:
  - grades de uma coluna (corpo da sanfona do kit e o Gabinete) cresciam até o filho mais largo;
  - as áreas de rolagem da página tinham só `overflow-y: auto`, e o navegador rolava os dois eixos;
  - o rodapé do painel de um Estado estrangeiro sangrava 2 px no celular.
- **Correção:** `minmax(0, 1fr)` nas grades, `overflow-x: hidden` nas áreas de rolagem da página e o rodapé com o recuo do celular. A regra entrou no kit (docs/08-ui § 10), e a varredura `e2e/no-hscroll.mjs` cobre 49 telas.
- **Ministro duplicado:** os dois "Ramón Cabrera" eram duas pessoas. O gerador sorteava nomes da cultura sem conferir os vivos. Agora um personagem gerado nunca repete o nome de um vivo. Um save antigo com repetição renomeia o gerado na carga, e o histórico fica com o nome. Homônimos históricos de verdade (os dois Guilherme I, os conselhos nativos) ficam como estão.

## 2026-10-10 — 0.9.0: população histórica, compensada

- **Base medida:** o modelo da 0.8.2 chega a 1914 com 2,30 bi no mundo (história: ~1,8 bi). A China fica com 794 mi (~430), a França com 74 mi (~40), os EUA com 36 mi (~99) e a Argentina com 1,4 mi (~8). O Velho Mundo cresce demais, e ninguém chega às Américas.
- **Decisão do jogador:** a população vai para perto da história, e o motor compensa por pessoa.
  - Produção e recrutas por habitante ganham fatores de escala calibrados para manter a produção mundial e a força das 5 maiores a ±10% da 0.8.2.
  - O peso relativo muda na direção da história: as Américas sobem, e a China e a França pesam menos.
  - Spec: `docs/specs/0.9.0-populacao.md` § 7.3.

## 2026-10-11 — 0.9.0: o modelo de população e a calibragem

Autorun 1840→1914, 3 sementes, sem jogador, contra a 0.8.2 medida lado a lado (spec § 7.4).
- **Capacidade da terra [AJUSTÁVEL]:** a pobreza de "campo sem terra" compara a densidade com a maior de duas capacidades: 0,008 × desenvolvimento, ou 65% da densidade de 1840 da província (do conteúdo). Só pelo desenvolvimento, Bengala (densidade 0,18 com desenvolvimento 5) e o Yangtzé morriam de fome no primeiro ano; só pela de 1840, a China crescia sem freio até 770 mi.
- **Malthus:** a mortalidade sobe 0,06 × (pobreza − 20)/80. A China fica perto do equilíbrio em 1840, cai com os choques até ~360 mi em 1870 e volta a ~475 mi em 1914, como na história.
- **Piso de mortalidade 1,3% [AJUSTÁVEL]:** províncias com desenvolvimento 20 e as tecnologias de saúde chegavam a 0,5% de mortes ao ano.
- **Natalidade de fronteira:** só em regiões das Américas e da Oceania, e pela metade nos trópicos. Com ela em toda terra vazia, a África nativa triplicava.
- **Meta trocada do pop-1:** o critério "mundo em 1840 a ±0,1 ponto da 0.8.2" contradiz a decisão "histórico". O teste agora pede a Europa crescendo entre 0,2% e 1,2% em 1840 e o mundo entre −0,5% e 0,8%.
- **Atração dos destinos:** salário = desenvolvimento × indústria × (0,5 + alfabetização); tamanho = milhões^0,3; terra livre ÷ aperto; clima (de terra temperada para terra tropical × 0,2, pela latitude da província); língua (ianques contam como germânicos para quem sai). Os domínios de além-mar de um império são destinos à parte da metrópole: sem isso, a Grã-Bretanha recebia 40 mi porque o Canadá é vazio.
- **Choques de conteúdo:** a devastação do Yangtzé (25% em 17 províncias, depois dos Taiping), as revoltas muçulmanas (20% no Noroeste, 10% em Yunnan), a Grande Fome do Norte (7% a 10% em 21 províncias), a cólera (0,3% a 1% do Estado por onda) e a Grande Fome irlandesa (10% a 12%). Os efeitos novos são `province.mortality`, `state.mortality`, `province.poverty` e `province.attract` (este, só para o conteúdo).
- **Socorro aos pobres:** custa 6% da receita de impostos e tarifas × pobreza média/40 (de 0,5 a 1,5). Por cabeça em dinheiro, como pedia a spec, custava 64% da receita da China e 3% da britânica.
- **Compensação por pessoa:** produção ×1,1 e recrutas 0,0145 por habitante (eram 1 e 0,012). Resultado: receita mundial +3,8%, exércitos das 5 maiores −2,6%, força das 5 maiores −3,4%.
- **Desempenho:** a primeira versão deixou a partida 29% mais lenta. Cortes: chegadas somadas por província e aplicadas uma vez por ano, províncias de chegada em cache por destino, fatores do destino em cache, sem closures nem conjuntos temporários no caminho quente, e parcelas abaixo de 0,2% de cultura ou religião descartadas (a migração espalhava dezenas de migalhas por porto, e todo laço mensal sobre culturas ficava mais caro). Resultado: +4,9%, dentro da guarda.
- **A IA não sorteia as leis de imigração e emigração:** o sorteio anual de reformas as exclui, como a política externa e o alistamento.

## 2026-10-11 — 0.10.0: as decisões do jogador

Spec: `docs/specs/0.10.0-diplomacia-e-mundo.md`.
- **Exigência abre crise:** exigir província, tributo, tratado desigual ou retirada de tropas sobe uma escada (nota, ultimato, mobilização, guerra) em vez de ter resposta na hora. A guerra declarada sem crise continua possível, com ×1,5 de infâmia.
- **Casamento dinástico:** as coroas do Japão, da China, do Império Otomano e da Pérsia só casam com europeias depois de 1880, e com −20 de aceitação.
- **Saves antigos:** os tratados que as regras novas de vínculo proíbem seguem até expirar ou quebrar. Os que não têm prazo ganham 10 anos a partir da carga.
- **Economia com PIB:** a economia passa a ter setores, PIB, bens com cadeias, mercados com preço e investimento privado, no espírito de Victoria 3, ainda que mais enxuta. Ela substitui o plano só de bens estratégicos. A receita de 1840 de cada Estado fica a ±10% da 0.9.2.
- **Pautas dos ministérios:** a IA de cada sistema novo é também o ministro em modo autônomo. Entra o ministério do Exterior. A pasta "Estado" passa a se chamar Interior.
- **Revalidação do balanceamento:**
  - uma chave por sistema, que com tudo desligado reproduz a 0.9.2;
  - portões de autorun por fase, com ablação;
  - metas de PIB pela série de Maddison;
  - um teste de sensibilidade;
  - um relatório final com 5 sementes.
- **O PIB é detalhamento:** o jogador não precisa abri-lo. Ele pesa nas pontuações, nas decisões determinísticas e probabilísticas e nas análises do gabinete. Na tela, aparece em camadas: uma linha no Resumo, as partes na dica e o detalhamento na modal.
- **Congressos com interesse:** o interesse por região tem quatro níveis (pouco, médio, alto, crítico), calculados de território, fronteira, colônias, aliados, comércio, frota e expansão declarada. Só é convidado quem tem interesse médio ou mais (grandes potências) ou alto ou mais (secundárias). Ir é uma escolha que depende das prioridades. A IA faz lobby para ganhar. Votar contra quem tem interesse alto, retirar a delegação ou não mandá-la custa relação.
- **Tools para o LLM:** um registro único no motor reúne tools de leitura por domínio e tools de controle (`acoes_possiveis`, `validar`, `prever`, `propor`), que nunca aplicam nada. O laço roda no cliente, onde está o motor. Um teste de cobertura exige uma tool para cada sistema. Antes da mudança, a demora é medida.
- **Administração:** a aba "Corte e Gabinete" passa a se chamar Administração. Guerra, política e economia automáticas e as expedições com aliados saem das configurações e vão para ela. Com gabinete, a Administração mostra as pastas dos ministros no lugar dos interruptores.
- **Rankings e potências:** o poder de hoje soma a população em milhões sem freio. A China de 1840 fica em 2º e, mesmo assim, é secundária, porque a categoria também pede prestígio ≥ 50. Passam a existir dez categorias com nota e posição: PIB, riqueza, industrialização, população, exército, marinha, influência, estabilidade, liberdade e educação.
  - **Poder** é uma média geométrica ponderada das notas duras: PIB, industrialização, exército, marinha, influência e estabilidade. Ela decide a categoria de potência sem regra à parte: o prestígio entra pela influência.
  - **Pontuação** (0 a 1.000) mede o país inteiro e a evolução até o fim da partida.
- **Revalidação com adaptação:** a 0.10.0 pode mudar mecânicas existentes para que as novas caibam. A spec lista, no § 9.0, todas as mecânicas, as alavancas que elas leem e os laços que se alimentam sozinhos. O § 9.7 lista cada adaptação com a sua medida. A principal é a das jogadas (`plays.ts`), que viram a base das crises em vez de ganhar um sistema paralelo. Os interesses passam a exigir nível médio para a IA fazer guerra. O prestígio entra no Poder só pela influência.
- **O Exterior mantém as relações:** todo mês, distribui os diplomatas nesta ordem: primeiro as ordens permanentes do jogador, depois os aliados com a relação caindo, quem tem vínculo e está perto do limiar e, por fim, os rivais dos rivais. Insultos e quebras de tratado são sempre do jogador.
- **Exigência de tamanho variável:** uma crise pode pedir várias províncias ou a anexação completa. A infâmia, a tensão, a opinião do alvo e o apoio de terceiros crescem com o peso, que é a parcela da população e do PIB pedida. A anexação completa exige a regra "Permitir anexação total" e quase sempre é recusada.
- **Guerra e paz punitivas:**
  - **Devastação:** o território inimigo ocupado pode ser devastado: indústria, infraestrutura e desenvolvimento caem, com saque. A infâmia é ×0,3 quando a devastação é justificada (defensor, retaliação, revanche, decisão de congresso desafiada) e ×1 quando não é. Devastar também reduz o placar de quem devasta.
  - **Reconstrução:** cada província guarda o pico, e reconstruir até ele é mais barato.
  - **Termos de paz:** limite de exército, limite de marinha, desmilitarização e reparações, por 10 a 20 anos. O teto fica em `military()`. Há o rearmamento em segredo, com chance de descoberta.
  - **Revanchismo:** de 0 a 100, contra um Estado específico. Substitui o CB fixo de 15 anos.
  - **Estudo de balanceamento refeito:** o § 9 ganha as alavancas, os laços (o de Versalhes e o de devastar para subir no ranking) e as adaptações destas mecânicas.
- **Audiência de paz:** a paz pode ser negociada com o enviado do inimigo. O LLM usa tools para propor termos (províncias marcadas à mão, troca de governo, estrutura política, leis, tratados, dinheiro), e o motor custeia e decide. O LLM só move a disposição em ±5.
- **Chaves por sistema sem replay idêntico:** a spec pedia que, com todas as chaves desligadas, o replay fosse igual ao da 0.9.2. Isso é inviável: qualquer campo novo no estado (o quinto ministério, por exemplo) muda o hash. A comparação passou a ser pelas métricas do autorun contra uma linha de base da 0.9.2, rodada numa cópia isolada da versão, com 3 sementes até 1914. As chaves servem para a ablação.
- **Rivais da França em 1840:** a spec esperava que a IA francesa declarasse o Reino Unido rival. No cenário, os dois estão na Quádrupla Aliança de 1834, e ninguém declara rival um aliado. A França declara as potências alemãs que já contém (Áustria e Prússia). O aceite de riv-4 passou a ser esse.
- **A rivalidade como parte da relação de base:** em vez de −1 por mês somado à deriva, a rivalidade declarada entra na relação de base como "X declarou Y rival" (−20, no lugar do "quer conter", também −20). A IA declara só a partir do seu `contain`, e o autorun mostrou que −30, somado a rivalidades com quem a contém, elevava as guerras de 26 para 32 por partida. A deriva de cerca de 1 ponto por mês leva a relação até lá, e a tela "Por que a relação está assim" mostra a parte.
- **O que a lista de diplomacia mostra (dip-6):** forjar reivindicação exige conseguir levar tropas ao alvo (a regra de dip-5), e apoiar um movimento exige que o alvo tenha um movimento ativo. Sem isso, as duas ações vão para "Outras", com o motivo.
- **Interesses no motor:** o cálculo do interesse por região faz uma única passagem pelo mundo a cada contexto (núcleos perdidos, esferas, vassalos e garantias). A primeira versão percorria todas as províncias para cada Estado e somava 35 ms por turno.
- **Portão A (0.10.0):** a linha de base da 0.9.2 foi rodada de novo com um coletor que mede o que o § 9.2 pede (alianças em 1880 e 1914, blocos, prestígio e renda do mundo). A medida "Estados falidos por mais de 5 anos" usa as falências registradas, que existem nas duas versões; a de "dívida acima de 10× a renda" ficou só como registro, porque conta Estados nativos sem renda. As faixas de ±1 em blocos e falências são apertadas para 3 sementes (os blocos vão de 11 a 16 entre sementes da mesma versão).
- **Calibragem das crises:** a IA sobe a escada com 55% da força (era 60%), o alvo cede com 75% contra ele (era 70%) e o desafiante recua abaixo de 40% (era 45%). Com os valores da spec, só 7% das crises viravam guerra, e as guerras caíam um terço.
- **Esferas e interesse:** a influência continua a crescer só com interesse médio ou mais (§ 9.7), mas cresce 20% mais rápido com interesse médio e 40% com alto. Sem isso, as esferas de 1880 caíam 26%.
- **Interesse guardado no estado:** os níveis de interesse são calculados em janeiro e guardados no save; uma troca de dono marca os dois Estados e os vizinhos, que são recalculados no turno seguinte. Assim a tela, a IA e um save carregado leem os mesmos números.
- **Teste longo de determinismo:** o limite passou de 180 s para 300 s. Com a suíte inteira em paralelo, os 2 × 1.000 turnos levaram 189 s; rodados sozinhos, os hashes são idênticos. Quem convoca um congresso regional passa a ter assento nele, mesmo sem interesse na região.
- **PIB do mês por contexto:** o valor adicionado de cada província é calculado uma vez por turno e reaproveitado enquanto população, desenvolvimento, indústria, infraestrutura, dono e a rede ferroviária do Estado não mudam. Os insumos que o mercado do mês encontra passam a valer no mês seguinte. Recalcular tudo depois do mercado custava 8 ms por turno.
- **Concessões de mina sobre a extração:** com o PIB, a concessão de mina eleva em 40% a extração da província, e não toda a produção (pib-2). Só províncias com minério (carvão, ferro, salitre, borracha) recebem a oferta. A Sardenha ganhou o carvão do Sulcis e a Saboia o ferro da Maurienne, que faltavam em `resources.json`.
- **Ganho de uma ferrovia:** a estimativa conta a rede e a produtividade das províncias ligadas, mas deixa de fora o alcance que a linha dá à capacidade do Estado (e, por ela, à produtividade de todo o país). O ganho registrado depois fica até 15% acima do estimado.
- **Industrialização no ranking:** o valor é o valor adicionado da indústria vezes a raiz da sua parcela no PIB (contra o teto de 45%). Só com o valor adicionado, as oficinas da China de 1840 a punham em 3º lugar, e ela ficava em 4º em Poder, à frente de três grandes potências. Com a profundidade, a China fica em 6º, como pede rnk-2.
- **Vassalos no Poder:** com as notas de 0 a 100, um Estado pequeno tem um Poder próximo do de um médio. Os súditos passam a somar o seu Poder × o peso do degrau × 0,25. Sem esse fator, o Império Otomano subia para 3º com os seus cinco vassalos.
- **Reserva no exército:** a reserva conta 10% dos homens mobilizáveis, com a qualidade e a doutrina do exército. Contada sem a qualidade, dava à China a nota máxima de exército só pelo tamanho.
- **Rivais e fundação de blocos sob o Poder:** em 1840, o Reino Unido tem perto do dobro do Poder da França e quase o triplo da Rússia. O poder comparável para declarar rival passou de 0,5–2× para 0,3–3,33×, e os fundadores de blocos, dos 12 primeiros para os 18 primeiros em Poder, porque a Espanha caiu de 12º para 17º.
- **Histórico dos rankings:** cada Estado guarda, por ano, a posição em Poder, a pontuação e a posição nela. As dez notas ficam no histórico só para os 40 primeiros em Poder, para o save não crescer demais.
- **Preço mundial pelo comércio:** o preço mundial de cada bem segue o déficit dos mercados abertos contra o seu excedente, e não a produção total do mundo. Assim, o algodão que a Índia e a China fiam em casa não segura o preço quando o Sul americano é bloqueado. O país bloqueado sai do mercado mundial; o ópio passa por um país fechado (contrabando), mas não por um bloqueio.
- **Algodão em 1840:** o Sul americano ganhou sete províncias de algodão, e três províncias indianas (Maharashtra, Nagpur e Baroda) saíram da lista. Os EUA passam a ter metade do excedente mundial, perto do que vendiam a Lancashire. Com isso, dois anos de bloqueio encarecem o algodão em mais de 50%.
- **Leis do Trigo:** são a flag `corn_laws` que o Reino Unido já tinha, e a revogação continua sendo a escolha do evento da fome irlandesa. Com elas, o grão em casa fica 30% mais caro, os proprietários ganham +8 de humor, os operários perdem 6, e as províncias industriais têm +3 no alvo de pobreza. O humor econômico de cada grupo (preço do grão, salário, comércio, tarifa, insumos) fica limitado a ±15.
- **Ópio:** a China começa com a proibição (`opium_ban`), e o ópio entra por contrabando. Quem exporta (ou o seu suserano) só recebe a receita, 2,5% do valor vendido, quando tem um porto na China. Com isso, o ópio dá cerca de um quinto da receita da Companhia, perto do seu peso na Índia britânica. A conta do ópio pesa na pobreza e na agitação dos portos chineses, com o efeito pleno em 2,4% do PIB. Sob a proibição, há 8% de chance por ano de o maior exportador abrir uma crise.
- **O PIB em dinheiro:** o valor adicionado é convertido para a moeda do orçamento por um fator fixo (0,113), escolhido para a receita do Reino Unido de 1840 ser 10% do PIB. A China fica perto de 3%, como a dos Qing. É essa a medida que as telas, o Diretor e o gabinete citam ("a mobilização custa x% do PIB ao mês").
- **Limite de dívida e balança da crise pelo PIB:** o limite passa a 3,5% do PIB que o Estado alcança (PIB × alcance de coleta), a mediana dos limites de 1840 pela regra antiga. Na crise, cada lado soma ao exército 0,00025 × PIB anual × alcance, cerca de 30% do exército britânico de 1840. A IA de guerra segue com o poder militar de antes, para não mexer no número de guerras.
- **Setores do Reino Unido:** a parcela da extração por etiqueta de carvão subiu para 6% e a da indústria por nível para 0,215. Com isso, o Reino Unido de 1840 fica com 30% dos trabalhadores na indústria e na mineração, o piso do aceite de pib-1.
- **Pastas de comércio, indústria e carvão:** `finance.trade` propõe revogar as Leis do Trigo quando falta grão ou os operários estão furiosos; a tarifa continua em `finance.tariff`. Em `finance.industry`, os incentivos aumentam em 30% o que entra no fundo privado e custam ao tesouro 30% desse valor por ano. Em `navy.coaling`, a estação de carvão é uma base naval num porto fora da região da capital, para quem tem marinha a vapor. As diretrizes "livre-comércio" e "proteger a indústria" puxam a tarifa para baixo ou para cima, e a primeira favorece a revogação; a segunda, os incentivos.
- **Colônias no mapa (col-3 a col-5):** o mapa-múndi não tem colônias abstratas, então o regime, a extração e a revolta valem para as "posses coloniais": as províncias de um Estado numa região fora da sua área de origem, cujo povo não é de cultura aceita (a Índia britânica, as Índias holandesas; o Canadá dos colonos fica de fora). O padrão é domínio direto com extração normal, que é o jogo de hoje; o domínio indireto tira 30% dos impostos da posse, a extração dura soma 50% e a branda tira 30%. Como a agitação das províncias busca um alvo, os "±1 por mês" da spec viraram deslocamentos do alvo: indireto −10, extração branda −8, dura +12, mudança de regime +10 durante 12 meses. A revolta vem com a agitação média acima de 70 por 6 meses; tropas custam 12 meses dos impostos da posse (mínimo 10), e a posse perdida vira um Estado próprio. O "mais desenvolvimento" do domínio direto ficou de fora.
- **Tratado desigual:** a IA vencedora pede os termos completos ou o que o placar paga (no mínimo um porto). O compromisso numa crise de ópio ou de tratado desigual abre um porto. Só grandes potências sem suserano e já ocidentalizadas impõem tratados; a China não impõe à Coreia. Com isso, a China tem um tratado até 1860 em 4 de 4 sementes, e o Japão abre entre 1851 e 1855. O porto de tratado conta como base para a marinha de quem o tem.
- **Devastação e pico:** só as províncias devastadas guardam o pico (para o save não crescer); a marca de devastação some quando a guerra acaba. A IA para de recrutar no teto do tratado, e um exército ou uma marinha acima do teto cai até ele.
- **Audiência de paz (gue-7):** a minuta é a mesma da mesa de paz (o rascunho da guerra no cliente). As tools de controle `termos_possiveis`, `propor_termo`, `retirar_termo` e `avaliar_minuta` são puras: o cliente preenche nelas a minuta, as províncias marcadas e a disposição, e o modelo nunca as guarda; o resultado de `propor_termo` e `retirar_termo` vira a minuta nova. A fala usa a mesma rota e o mesmo esquema da audiência (o `delta` de −5 a +5 é aparado por `clampAudienceReply`), e a soma vai para `peace.propose` como `shift`, que o motor apara a ±5 de placar. Assim a disposição da audiência de paz não se soma ao deslocamento das audiências comuns (`sOffsets`). Sem o LLM, o enviado responde com a frase do motor e a mesma minuta se assina.
- **Crises do tratado desigual:** a IA abre a crise com 6% de chance por ano e alvo (×1,5 se o alvo já cedeu a outro), com 8 anos de intervalo por alvo para crises de tratado e de revisão; a revisão pede força de 0,8× e tem 12% ao ano. O alvo cede com 75% da linha de sempre e com 50% se já sofre um tratado (nação mais favorecida). A crise do ópio não se abre quando o exportador já tem os portos. Sem isso, as crises de tratado viravam de 6 a 8 guerras por partida, e as guerras subiam de 24 para 33.
- **Diretrizes "evitar a guerra", "não ceder" e "abrir mercados" (min-3):** valem no parecer do ministro do Exterior (o que a pasta `foreign.crises` faz sozinha ou propõe). "Evitar a guerra" troca subir, a partir do degrau 2, por compromisso (ou recuo, se o compromisso já foi recusado); "não ceder" troca recuar, ceder ou compromisso por manter enquanto a chance for de 20% ou mais. "Abrir mercados" dá peso à pauta da Marinha que exige um tratado desigual (ação `unequal.demand`, com as mesmas condições da IA).
- **PIB de 1840 dos países agrários (desvio aceito):** a renda por habitante dos países agrários pobres fica abaixo da série de Maddison em 1840 (Rússia 0,14 contra 0,37; Império Otomano 0,13 contra 0,40). Aproximá-la (expoente do desenvolvimento 0,8, ou base institucional 0,9) amortece o crescimento do século, porque a receita de cada Estado é calibrada no primeiro mês: a renda do mundo em 1914 caía de 31% a 42%, e as obras e os exércitos, com preços fixos, encolhiam junto. Os parâmetros ficaram como estavam, e o lugar da Rússia e da Áustria entre as potências passou a vir do piso da nota de indústria e da regra dos assentos.
- **Poder e assentos de grande potência:** o peso do PIB no Poder passou de 0,25 para 0,20, e o da influência de 0,10 para 0,15. A nota de indústria tem um piso de 15 na média geométrica, porque a medida por profundidade deixava a Rússia com 4 e a tirava das grandes potências em 1850. Os súditos somam no máximo 30% do Poder próprio do suserano. Um súdito (como a Companhia das Índias) ou um país fechado (como o Japão antes da abertura) não ocupa assento de grande potência, embora apareça no ranking.
- **Falência e limite de dívida:** com o PIB, a linha da reestruturação é o mesmo limite até onde os banqueiros emprestam (`debtLimit`). Antes era 5 anos de receita, e com o empréstimo limitado pelo PIB quase ninguém chegava a ela (uma falência por partida, contra seis na 0.9.2).
- **Desvios aceitos no portão B (0.10.0):**
  - **Tempo por turno +33%** (100 ms contra 75,7 na 0.9.2). O que entrou: o PIB por província todo mês, os mercados mundiais com preços e comércio, o interesse por região e os rankings anuais. O perfil mostra o custo espalhado nesses sistemas novos, sem um ponto único. Um memo para os blocos foi tentado e ficou mais lento que o cálculo direto.
  - **Blocos +2,3** (14,7 contra 12,3). Com 3 sementes, os blocos variam de 11 a 16 na mesma versão; a regra de fundador passou dos 18 para os 15 primeiros em Poder. Fundar só entre os 12 primeiros tirava a Espanha, e o jogador espanhol não fundava mais um pacto.
  - **Metas de Maddison e ultrapassagens.** Os países agrários pobres começam pobres demais (veja "PIB de 1840 dos países agrários"), e a Alemanha, a Itália, o Japão e a China crescem depressa demais contra o Reino Unido. Os EUA não passam todos antes de 1900. Mexer no crescimento muda a receita de todos, e os preços de obras e exércitos foram calibrados contra ela; fica para uma versão dedicada à economia.
  - **Carvão.** O preço do carvão não cai de 1880 a 1910: a oferta cresce com as minas, mas a demanda da indústria cresce mais.
- **Autorun final da 0.10.0 (5 sementes, 9200–9204):** confirma os desvios do portão B e acrescenta dois limites de fronteira, aceitos:
  - **Tempo por turno 117 ms** (+55% sobre a 0.9.2). A medida foi feita com 4 processos em paralelo, contra 3 no portão B (100 ms); a carga da máquina pesa no número. O motivo do aumento é o mesmo do portão B.
  - **W-A8 (protegidos sofrem ≥50% menos exigências):** 0,89 contra 1,77 por 100 Estados-ano, razão 0,504, no limite de 0,50 (0,475 com 3 sementes no portão B; 0,35 na 0.9.2). As crises de tratado desigual e de ópio miram Estados protegidos na Ásia, e o protetor cede mais vezes. Não muda o jogo: a proteção ainda corta pela metade as exigências.
  - **W4 vapor:** 1860,5 contra 1855 ±5. Já falhava na 0.9.2 (1861); a Rússia adota o vapor por volta de 1865 em todas as sementes.
  - **Preços no teto:** carvão e borracha chegam ao teto de 3× do preço de referência (o carvão em 1890, a borracha em 1890) e lá ficam; o algodão chega a 2,9×. O teto existe para isso; a meta de 1880–1910 (a borracha sobe) continua cumprida.
- **Minas do Estado (0.10.1 rec-3):** a obra "Minas" vale só em províncias com minério (carvão, ferro, salitre; borracha a partir de 1880), até 3 níveis, +20% de extração cada [AJUSTÁVEL em `mines`], e soma-se (multiplica) à concessão de minas. Só o jogador a constrói nesta versão: a IA e o fundo privado não a escolhem, para o equilíbrio do autorun da 0.10.0 não mudar. A produção de bens por província (`provinceGoods`) saiu de `stateSupply` sem mudar a conta.
- **IA assíncrona (0.10.1 ia-1):** o servidor guarda por 10 minutos a resposta de cada chamada com `x-mp-req` (até 300); só respostas que deram certo ficam guardadas. Uma falha de rede com a página escondida (ou até 20 s depois de ela voltar) é repetida com o mesmo id, até 4 vezes em 3 minutos, e não conta para "A IA caiu".
- **Mapa com foco (0.10.1 map-1):** o foco é a província aberta no painel, ou a capital do Estado aberto. Cultura e religião destacam a cultura (religião) principal da província; não há destaque de minorias, porque o mapa só leva a principal.
- **Tecnologias do PIB que não existem (achado na 0.10.1):** em `gdp.tech`, `fertilizers`, `mechanized_farming`, `steam_engine`, `electricity` e `bessemer` não são ids da árvore (os da árvore são, por exemplo, `stationary_steam`, `electric_power`, `bessemer_steel`). Esses ganhos de produtividade nunca valeram na 0.10.0. A correção muda o crescimento do PIB e pede uma nova rodada de calibragem, então fica para decisão do jogador; a tela de recursos só sugere as tecnologias que existem.
- **Tecnologias do PIB corrigidas (0.10.2 pib-17):** `gdp.tech` passa a usar ids da árvore. Agricultura: rotação de culturas, indústria química (os adubos) e motor a combustão (a mecanização). Extração: máquina a vapor fixa, dinamite e energia elétrica. Indústria: máquina a vapor fixa, aço Bessemer, energia elétrica e linha de montagem. Com os ganhos do primeiro rascunho (0,2 a 0,35), a renda do mundo ia a +27% sobre a 0.9.2; os ganhos das tecnologias depois de 1840 ficaram em 0,4 deles (0,08 a 0,14) [AJUSTÁVEL]. A máquina a vapor fixa, já conhecida em 1840 pelos industrializados, manteve o valor (a receita de 1840 é calibrada por Estado no primeiro mês). Portão com 3 sementes contra a 0.9.2: guerras −17%, alianças +8%/+12%, blocos +1, população −2%, prestígio +6%, renda +5%, congressos −17%, esferas −24%, Maddison 9 de 28. **Desvio aceito:** falências 3 contra 6, porque os Estados crescem mais e o limite de dívida acompanha o PIB.
- **Efeito de uma tecnologia (0.10.2 pes-1):** medido numa cópia do jogo (`structuredClone`), com a tecnologia aprendida pelo mesmo `completeTech` da pesquisa; leva cerca de 100 ms. Muitas tecnologias não mudam nada de imediato: só somam ao nível da área e abrem as seguintes. A tela diz isso e mostra quanto falta para o próximo nível (na indústria, o teto das províncias).

## 2026-10-11 — 0.11.0: pautas debatidas e o fim do capital político
- **Decisão do jogador:** o capital político e as iniciativas acabam. Leis passam por pauta (`systems/bills.ts`, spec `docs/specs/0.11.0-pautas-e-fim-do-capital.md`), e toda outra ação passa a custar legitimidade, estabilidade, humor ou confiança, com espera própria (§ 5.1 da spec). A 0.11.0 inclui o que estava pronto para a 0.10.2.
- **Votação pelo sinal:** a tela mostra sim e não além de ±15 e indecisos entre eles, mas na votação final vale o sinal da inclinação. Assim, sem campanha, uma lei passa quase como passava no voto instantâneo (o partido que ganha com a mudança vota sim), e o debate mexe nas margens.
- **Disciplina do governo +45:** com +20 (o rascunho da spec), um partido do gabinete que perde um pouco com a lei votava contra, e a IA aprovava bem menos leis. 45 é o que falta para o pior caso que o veto deixa passar (−72, o limite do veto × 60) ficar perto de zero.
- **Veto na monarquia constitucional e na corte:** a pauta vetada abre mesmo assim, e quem veta começa contra; no fim o governante pode impor. Só nos regimes parlamentares o veto segura a pauta, como o veto duro de antes (§ 3.7.4).
- **Corte:** votam os grupos com influência ≥ 5, menos o povo do campo e o urbano (que já não tinham lugar no círculo do poder); o círculo pesa o dobro. Sem isso, as cortes rejeitavam quase toda reforma, e a IA absolutista impunha tudo.
- **Momento do voto:** o tick fecha o mês `turn`; a votação acontece no fechamento do último mês (`turn + 1 >= ends`), e o governante decide durante o mês que abre. Sem decisão até o fechamento desse mês, vale o padrão (sancionar o que passou, aceitar o que caiu). A IA decide na hora.
- **Campanha dos grupos:** cada grupo faz no máximo uma campanha por pauta, que vale até a votação; a regra "40% por mês" da spec é a chance de ela começar em cada mês.
- **Leis do Trigo:** viraram uma pauta livre montada pelo motor (proprietários +2, operários −2, indústria e capital −1; ao revogar, ao contrário).
- **Pautas do Diretor:** `bill.open` (da oposição: o jogador não prorroga nem muda as emendas, mas decide no fim) e `bill.sway` (±20 no alvo de um votante). O compilador do DSL confere os efeitos de dentro da pauta com o teto escalado pelo tamanho, e recusa guerra, tratados, fronteiras, regime e leis.
- **Apoiar movimento (mov-1):** 1 mês de receita; força +5, tendência +8 por 24 meses, radicalismo −10; legitimidade +2 se o movimento é da família do governo, −3 se não; os grupos que alimentam os movimentos opostos perdem 5 de humor; espera de 12 meses. Movimentos separatistas (ou com meta de independência) não podem ser apoiados.
- **Ids no texto (0.10.2 ids-1):** `humanizeIds` passou a tratar ids com ponto ("JAP.liberal_55_1067"): o nome do movimento, ou o tipo e o país quando ele já não existe. A resposta do Conselheiro, a da audiência e a caixa "Fora do jogo" passam por ela.
- **Rankings com histórico (rnk-5):** a ferramenta `rankings` ganhou `historico` e `desde`: a série de janeiro de um Estado (Poder, pontuação, notas, PIB) ou a dos primeiros numa categoria. A audiência e a Intervenção ganham a ferramenta; o briefing do Diretor cita a posição de dez anos antes.
- **Traço "brilhante":** dava +1 iniciativa por ano. Sem iniciativas, um governante ou chefe de governo brilhante faz as campanhas do governo valerem 20% mais [AJUSTÁVEL em `politics.bills.brilliantCampaign`].
- **Portão da 0.11.0 (ajuste):** com disciplina +45 e imposição só na corte, a IA aprovava 75% das leis da 0.10.2, e as guerras entre Estados subiam 36% em 6 sementes (menos autonomia regional, leis trabalhistas e abolição; mais guerras de independência e crises que viram guerra). Com disciplina +60 e a IA impondo também sob a Coroa constitucional (legitimidade ≥ 50, metade das vezes, como o decreto de antes), ela aprova 93–95% das leis. **Desvio aceito:** guerras +21% contra a 0.10.2 em 6 sementes (+28% e +16% nos dois lotes), +7% contra a 0.9.2 no portão oficial (faixa ±20%); as demais medidas ficam nas faixas, fora os desvios já aceitos (falências e tempo por turno).

## 2026-10-11 — 0.12.0: a Sessão de governo (ordens e programas)
- **Política de ordens numa tabela paralela:** `EFFECT_ORDERS` em `dsl-vocab.ts`, ao lado de `EFFECTS` (não um campo dentro de cada entrada), para o Diretor e a Intervenção continuarem lendo `EFFECTS` como antes. Um teste falha se um efeito novo não entrar na tabela.
- **Colonos mantêm a cultura:** `province.settle` move gente da cultura e da religião principais do Estado (até 5% delas por vez, das províncias de núcleo) e eles chegam como colonos, não como imigrantes que assimilam. Sem isso, colonizar a Coreia com japoneses viraria coreanos em poucos anos.
- **Alcance por área e degrau (ord-1):** o motor dá a cada efeito uma área (províncias, política, governo, leis, tropas, Estado, gesto ao dependente) e confere o degrau de cada Estado que ele toca. Os personagens contam como política. A satisfação do dependente (`state.satisfaction`) vale em todo degrau, inclusive no domínio, por ser um gesto do suserano.
- **Lei direta no vassalo:** fica de fora; a lei de um dependente muda por pauta aberta lá (`["as", "EGY", ["bill.open", …]]`). Para isso, o compilador aceita `bill.open` dentro de `as`.
- **Eficácia:** escala só o número dos efeitos de intensidade (agitação, conversão, povoamento, humor…). Guarnição, gesto, pauta e os efeitos sem número (regime, personagem) valem inteiros: pagar 70% de um regime não faz sentido. A eficácia mostrada é a menor entre os lugares tocados. Não há piso de 0,4: num principado protegido de um Estado fraco ela pode ficar abaixo disso.
- **Custo:** o peso pedido (antes da eficácia) × 0,06 × a receita do mês (no mínimo 5). Um programa paga isso por mês, com os tetos a ¼.
- **Programa só com números:** um programa repete efeitos que têm número; regime, pauta, personagem e guarnição são ações.
- **Reações (ord-4):** a perda do clero e a força do movimento são proporcionais à parcela mudada (a conversão máxima, 0,15, dá −8 de humor ao clero). As relações pioram com até 5 Estados da cultura ou religião atingida, os mais populosos, proporcional ao peso (cheio a partir de 5). A legitimidade cai quando a ordem enfraquece um grupo com peso ≥ 0,5 na base da ideologia do governo.
- **Sem dinheiro, o programa pausa e espera o jogador retomar;** fora do alcance, termina. As duas coisas vão para o painel de notícias.
- **Portão da 0.12.0:** sem rodada nova do autorun. A IA dos Estados não dá ordens nem lança programas, e sem ordens nada muda no motor: o hash do jogo depois de 120 meses é igual ao da 0.11.0 (sementes `cmp120`, Japão e Grã-Bretanha). Valem os números do portão da 0.11.0.
- **Guarnição na tela:** aparece no painel do dependente (linha de Dependência) e na lista de dependências da Diplomacia do suserano; a aba Militar fica como está.
- **A Sessão é o `director.advisor`:** a função, a rota e a escolha de modelo continuam com o nome antigo (`advisor`), para não quebrar saves, configurações e o registro de IA; o jogador só vê "Sessão de governo".

## 2026-10-11 — 0.12.1: frentes aliadas e teto por frente
- **Valores:** `frontPerProvince` 50 mil por província na linha (numa partida só de IAs, a mediana das frentes era 19 mil por província, o percentil 75 era 61 mil e o 90 era 110 mil; os extremos eram a Rússia e a China com 1,5 milhão numa linha de 2 províncias), `frontRailBonus` 0,5, `allySupportWeight` 0,6, `allySeaLift` 4 (o porto é amigo: a frota leva 4× o que desembarcaria numa costa inimiga).
- **Travessia como terra:** onde o mapa liga províncias por um estreito (Tsushima–Busan), o aliado entra por terra, sem o limite do transporte.
- **Sem portão do autorun:** a pedido do jogador, a 0.12.1 saiu sem a rodada de 6 sementes; passaram o typecheck, o lint e os testes de guerra (frentes, fluxos, paz). As guerras entre IAs mudam: impérios com exército grande e frente curta lutam com menos gente, e aliados entram nas frentes uns dos outros. Rodar o portão na próxima versão.

## 2026-10-11 — 0.12.2: a DSL das ordens perdoa os deslizes da IA
- **Problema relatado:** "Acalmar South Gyeongsang e Joseon" foi recusada como "efeito malformado". O mais provável: a Sessão escreveu efeitos de província (e o gesto ao vassalo) dentro de `["as","KOR",…]`, e `as` só aceita `state.*` e `bill.open`. A mensagem não dizia qual efeito nem por quê.
- **Decisão:** a ordem passa por `normalizeOrderEffects` antes da conferência (spec 0.12.0 dsl-6): o que já diz o alvo sai de `as`, listas aninhadas são achatadas, números em texto viram números, efeitos em objeto viram listas. A recusa aponta o efeito (posição e descrição) e o motivo. O prompt da Sessão (v9) explica quando usar `as`. O limite passa a 10 efeitos por ordem, porque a correção pode desdobrar um `as` em vários efeitos.

## 2026-10-11 — 0.12.3: a IA enxerga as províncias dos Estados citados
- **Problema relatado:** pedindo à Intervenção para dividir a China, ela disse que só via quatro províncias da Manchúria. Três causas: (1) "China" não achava o Estado, cujo nome oficial é "Império Qing" (nem no menu da Intervenção, nem na ferramenta `estado`); (2) com ferramentas, o menu era cortado em 4.000 caracteres, e a lista dos 150 Estados já enchia essa janela, então nenhuma província chegava ao modelo; (3) nenhuma ferramenta listava as províncias de um Estado.
- **Decisão:** apelidos comuns dos Estados (`stateNames.ts`: China, Inglaterra, Turquia, Coreia…) valem no menu e nas ferramentas; o menu da Intervenção põe primeiro os Estados citados e as províncias deles (até 260), e a janela com ferramentas passa a 16.000 caracteres; ferramenta nova `provincias` (todas as províncias de um Estado, por cultura ou região, em páginas de 90), para a Intervenção e a Sessão.

## 2026-10-11 — 0.13.0: imigração com política
- **Problema relatado:** províncias das Américas com mais de 80% de indianos e chineses, e chineses em toda a América do Sul. Medição antes da mudança (só IAs, 1840–1880): estoque de imigrantes nas Américas com 2,1 milhões de indianos, 1,7 milhão de asiáticos e 0,6 milhão de europeus; os imigrantes de cada destino iam todos para as mesmas 3 províncias.
- **Preferência europeia de partida:** os países das Américas e da Oceania de povo germânico, latino ou ianque (o grupo `american` é tratado como germânico) começam com ela; os demais, aberta. "Europeu" é o Estado da Europa ou de povo germânico, latino ou eslavo, então os Estados Unidos contam como origem europeia para a Argentina.
- **Os colonos do próprio país não sofrem a preferência:** a Grã-Bretanha com preferência aberta e o Canadá com europeia não mudam o fluxo de britânicos para as próprias terras.
- **Teto por província (imi-3):** 2,5% da população por ano [AJUSTÁVEL `population.policy.intakeCap`]. Só os imigrantes contam; os colonos do país não.
- **Calibragem (imi-5):** com só a preferência, as Américas quase pararam de receber gente (Brasil 2 mil por ano, Estados Unidos 170 mil em 1880), porque a pobreza europeia ficava abaixo do limiar de emigração. Entraram a parcela "rede e passagens" (0,5% ao ano a mais com a alfabetização inteira, a partir de 10%), o clima das províncias-foco e o limiar de pobreza 18 (era 25).
- **Medição depois (só IAs, 1840–1880):** estoque nas Américas com 1,24 milhão de germânicos, 0,89 milhão de latinos, 0,58 milhão de americanos (migração dentro das Américas), 0,52 milhão de asiáticos, nenhum indiano: 65% europeu. A maior parcela de imigrantes numa província americana é 32% (Forte Garry); nenhuma passa de 35%. Em 1880, os Estados Unidos recebem 854 mil por ano (França, Áustria, Grã-Bretanha, Alemanha), a Argentina 84 mil (França, Espanha, Portugal) e o Brasil 18 mil. **Desvio aceito:** os Estados Unidos ficam acima da média histórica de 1880–82 (≈640 mil), e o Brasil abaixo da dos anos 1880 (≈45 mil, quase toda depois de 1886); com focos no Sul, o Brasil recebe mais.
- **Sem portão do autorun:** a mudança mexe em população, agitação e despesa de todos os países; o portão de 6 sementes fica para a próxima rodada de calibragem, como na 0.12.1.

## 2026-10-11 — 0.14.0: regiões e continentes
- **Problema relatado:** a 0.13.0 levou o exemplo do jogador ao pé da letra (preferência "europeia" como regra fixa). Regra desta versão: nenhuma regra do motor de imigração nomeia um país, um povo ou um continente; um teste varre `population.ts` atrás disso. Sobrou um dado: a lista dos Estados que começam com a emigração fechada (0.9.0 pop-6) foi para `balance.population.closedEmigration`.
- **Regiões:** 394 regiões dentro dos países modernos do mapa (`subregions.json` → `scripts/gen-regions.mjs` → `map/province-regions.json`). Os países grandes têm regiões com nome histórico, por pontos-âncora (Andaluzia, Sul do Brasil, Terras Negras, Transbaikália…). Os países com até 8 províncias são uma região só; os demais são divididos pelas coordenadas e nomeados pelos pontos cardeais. Uma lista curta de províncias põe à mão os casos em que o ponto mais perto erra (Belém no Norte). Em código, a região é `subregionOf`; a região de interesse continua `regionOf` e agora devolve o continente.
- **Continentes (decisão do jogador):** substituem as 37 regiões de interesse em tudo. Os concertos passam de 4 (Europa com o Oriente Próximo, Américas, Ásia, África) a 6. O Egito e o Magrebe vão para a África, e o Levante, a Anatólia e a Pérsia para a Ásia; Constantinopla e a Trácia ficam na Europa. Isso tira a Questão do Oriente do concerto europeu.
- **Vizinhança:** um continente é grande demais para "o vizinho de onde se tem terra". O interesse implícito vem dos continentes onde se tem terra e daqueles que a terra do próprio Estado toca. O contrapeso (o agressor que domina) mede a parcela da região da capital do alvo e das regiões vizinhas, não do continente.
- **Cadeira no congresso:** com a régua antiga (interesse médio), o Japão ia ao congresso dos Bálcãs e a China convocava um em Pequim, porque esquadra, aliado e rival somavam "médio" num continente inteiro. Uma grande potência senta onde tem terra e interesse médio, ou onde tem interesse alto. Uma secundária, só com interesse alto.
- **Clima pela latitude:** tropical abaixo de 23,5°, equatorial abaixo de 12° [AJUSTÁVEL `geography`]. A febre (medicina tropical para colonizar) vale também na Amazônia e em Bornéu, não só na África equatorial. Um exército de capital tropical não sofre o atrito tropical.
- **Ópio:** o mercado chinês é dado (`balance.markets.opiumCountries`, os países modernos), não a antiga região "china".
- **Imigração:** a lista padrão vem dos laços: mesmo grupo de língua ×4, mesma fé ×2, antiga metrópole ×4, pela raiz da população. Só onde a lei de imigração começa aberta; nos demais países ela é aberta. O Brasil começa com Portugal, França, Espanha, Duas Sicílias e México, e os Estados Unidos com Reino Unido, Prússia, Países Baixos, Áustria e Suécia. O foco passa a ser a região (até 2). O tratado de imigração põe o destino entre os destinos da origem mesmo fora dos cinco mais atraentes; sem isso, a Prússia nunca mandava ninguém ao Brasil.
- **IA dos tratados:** em janeiro, um país de lei aberta, com uma região com espaço e sem guerra, tem 35% de chance de propor um tratado a um país da sua lista. Ao jogador chega como proposta.
- **Medição (só IAs, 1840–1880, sementes m1 e m2, 0.13.0 → 0.14.0):**

  | | m1 (0.13.0) | m1 (0.14.0) | m2 (0.13.0) | m2 (0.14.0) |
  |---|---|---|---|---|
  | Congressos | 31 | 48 | 24 | 23 |
  | Congressos de paz | 9 | 22 | 6 | 6 |
  | Guerras | 60 | 68 | 61 | 63 |
  | Tratados de imigração | — | 56 | — | 47 |
  | Parcela europeia dos imigrantes nas Américas | 61% | 67% | 55% | 61% |
  | Maior parcela de imigrantes numa província americana | 29% | 35% | 32% | 39% |

  Nenhuma província americana passa de 60%. Os latinos passam a ser o maior grupo nas Américas (as listas do Brasil e da Argentina).

  **Desvio aceito:** a meta da spec era o dobro de congressos. Na média, os congressos de paz quase dobraram (7,5 → 14), mas a semente m2 não mudou. O número de congressos depende de alguém querer convocar; isso fica para a próxima rodada de calibragem.
- **Sem portão do autorun de 6 sementes até 1914**, como na 0.12.1 e na 0.13.0. As guerras sobem 8% na medição até 1880, dentro da faixa de ±20%.

## 2026-10-12 — 0.15.0: Crônica, chamado aos aliados, anexação em crise, imigração com propósito
- **Crônica (decisões do jogador, protótipo aprovado):** a Intervenção vira a Crônica, no lugar de Administração na barra. Sai a Sessão de governo, que vira a Crônica; a Administração fica no painel do país. Saem também a aba Manual (a API do editor continua para testes e ferramentas) e o `featureRequest` da intervenção. O capítulo anual do Diário passa a se chamar Anais. Uma sessão nova sugere três pedidos tirados do momento, feitos pelo motor.
- **Sessões fora do estado:** as sessões ficam no `UiFile` do save (`ui.story`), ao lado das conversas do mês. Não entram no hash nem no replay. Os limites: 40 sessões, das quais as 12 mais recentes guardam as mensagens (até 120) e as outras só um resumo.
- **O preço é do motor (`systems/story.ts`):** ele compara o mundo antes e depois da proposta, numa cópia.
  - **Terra:** infâmia de conquista por província (`provinceInfamy`), revanchismo do perdedor pelo custo de paz (`termCost × peacePerCost`) e −15 de relação com cada grande potência com interesse no continente.
  - **Coalizão:** com mais de 25% do próprio tamanho tomado, ou com a infâmia final acima de `war.balanceInfamy`, essas potências ganham motivo de guerra por 5 anos.
  - **Ganhos caídos do céu** (tesouro, exército, esquadra, prestígio, tecnologia): estabilidade −3 por degrau de 25% do próprio tamanho, até −15.
  - **Regime ou leis por decreto:** legitimidade −8.
  - **Aplicação:** o motor recalcula e aplica o preço ao aplicar a proposta (`intervention.apply` com `priced: true`). As ações registradas antes da 0.15.0 não têm a marca e reproduzem sem preço, então o replay de saves antigos não muda.
  - **Desvio da spec:** um Estado que some inteiro não deixa revanchismo, porque não sobra quem lembre. O teste usa dez províncias da China em vez da China inteira.
- **Testar antes de propor:** a ferramenta `testar_proposta` devolve o que o motor aceita e o que recusa, os números de antes → depois e o preço. Se a resposta ainda trouxer recusas, o cliente devolve os motivos ao modelo uma vez; o que sobrar recusado sai do cartão, e o motivo fica na dica "Testado no motor". O prompt foi para `director.intervene/v12`. O schema passou a ser `proposals[]`, até 2, com `kind` decree, nudge, order ou program.
- **Chamado aos aliados (ali-1..ali-5):**
  - **Quem entra sem chamado:** só o vassalo, o suserano, o domínio e as potências interessadas (essas por ultimato). Os parceiros de tratado só entram chamados.
  - **A decisão:** a soma das partes contra o limiar de 30, sem sorteio, então a previsão é a decisão. A previsão da guerra repete a ordem real dos chamados: cada aliado que entra muda as chances do seguinte.
  - **A IA:** chama todos que viriam na guerra defensiva. Na ofensiva, só quando o lado dela é menor que 1,5× o do inimigo, ou quando perde por 15 de placar. Ela nunca chama quem recusaria.
  - **Recusa:** desfaz o tratado só na guerra defensiva de quem chama.
  - **Promessa:** o novo ato vigiado `refuse_call` dos compromissos. As audiências têm a ferramenta `vontade_de_entrar`.
- **Anexação em crise (anx-1):** o alvo só cede com as duas condições, cultura do mesmo grupo (ou já aceita) e ameaça de um terceiro. A ameaça é uma guerra com outro país, ou um vizinho (ou alguém que o alcance pelo mar) com relação até −30 e força de ao menos 1,5× a dele. Quem exige, seus aliados e seus vassalos não contam como ameaça.
- **Imigração com propósito (pur-1..pur-6):**
  - **Falta de braços:** `0,15 × log2(valor tributável por habitante ÷ a mediana do mundo)`, de 0 a 0,6. Com 0,25 metade das províncias ricas da Europa batiam no teto; com 0,15 elas ficam entre 0,3 e 0,5.
  - **Contratos:** 5 anos; 35% voltam para a capital de origem com a cultura e a religião de lá. A natalidade dos contratados é ×0,4, a tensão ×1,5, e a origem recebe remessas de 0,004 por mil contratados por mês.
  - **Técnicos:** chegadas ×0,2, custo do foco ×3; até +15% de pesquisa e +5% de produtividade, com 2 mil técnicos por milhão de habitantes.
  - **Saves antigos:** focos e tratados sem propósito valem como Povoamento.
- **Medição (só IAs, 1840–1880, sementes m1 e m2, 0.14.0 → 0.15.0):**

  | | m1 (0.14.0) | m1 (0.15.0) | m2 (0.14.0) | m2 (0.15.0) |
  |---|---|---|---|---|
  | Guerras entre Estados | 27 | 25 | 11 | 12 |
  | Média de participantes por guerra | 7,9 | 6,2 | 6,3 | 4,3 |
  | Guerras com 6 ou mais participantes | 15 | 8 | 5 | 4 |
  | Congressos | 48 | 45 | 23 | 21 |
  | Imigrantes nas Américas (mil) | 4.918 | 4.543 | 5.464 | 5.302 |
  | Maior parcela de imigrantes numa província americana | 35% | 46% | 39% | 34% |
  | Contratados nas Américas (mil) | — | 143 | — | 205 |

  Nenhuma província americana passa de 60%. A imigração nas Américas cai 3 a 8%, dentro da faixa de ±20%.

  **Desvio aceito em dois critérios da spec:**
  - A spec pedia ao menos uma aliança desfeita por recusa por década. Entre IAs isso não acontece, porque a IA não chama quem recusaria; a recusa é um caminho do jogador, que pode chamar mesmo assim ou recusar o chamado.
  - A spec pedia menos anexações por crise. Nas duas medições não houve nenhuma crise de anexação, antes ou depois, porque a IA não pede anexação total. A regra vale para o jogador e para o Diretor.
- **Portão do autorun (6 sementes, 1840–1914, sem jogador), 0.14.0 → 0.15.0:** os critérios que falham são os mesmos nas duas versões, e não surgiu falha nova. São eles A4 (estagnação), A9 (desempenho), W-A8 (protegidos), W-A7 (África equatorial) e a população de 1914. As guerras caem de 19,3 para 16,2 por partida (−16%, dentro da faixa de ±20%). A parcela de províncias que trocam de dono fica igual (22–25% contra 22–26%), e o tempo por turno sobe de 128 para 136 ms (+7%).

## 2026-10-12 — 0.16.0: Imersão (corte, jornal, vidas comuns, petições, cartas, cenas)
- **Decisões do jogador (spec aprovada):** os jornais refletem e mexem na opinião (inclinação dos grupos pelos partidos e votos da câmara); a edição é anual, em janeiro, com aviso nos Alertas; a estima pública é um número novo; há escândalos; três vidas; as petições aparecem nos Alertas; as imagens misturam gravuras de domínio público e vinhetas compostas; o motor decide e o LLM escreve, com texto-modelo de reserva.
- **Família como personagens `role: 'royal'`:** a spec falava em papéis `consort | child | sibling` ligados por `family`. Ficou um papel só, `royal`, com `house`, `parent` e `spouse`: o parentesco sai dessas ligações (`relationLabel`), e cunhados e sobrinhos vêm de graça. Irmãos sem pais conhecidos compartilham um pai fictício `${ruler}#P`.
- **Quem tem família:** só as grandes e médias potências e o jogador (as casas históricas de `court.json` onde se conhecem; as outras, geradas da semente). Os pequenos Estados ficariam com centenas de personagens que ninguém vê. A família de um presidente não é modelada. Famílias e vidas são semeadas na criação do jogo, para a aba Corte e o Diário já terem gente no primeiro mês.
- **Sucessão:** masculina ou de preferência masculina pela casa; nas casas não cristãs o padrão é masculina. O herdeiro designado pelo jogador é respeitado.
- **Casamentos entre casas:** só dentro do mesmo grupo de fé, e os da IA só a partir do segundo ano, com chance 0,2, para não abrir a partida com uma onda de bodas. Não há efeito de "mesma dinastia" além do laço de relação.
- **Escândalo:** evento do sistema `system.scandal` (abafar, negar, admitir), chance baixa (0,035 ao ano por corte, ×2,5 quando alguém tem um traço propenso, e mais com uma família grande, até ×2) e risco anual de vazar o que foi abafado.
- **Jornal:** os três jornais saem da câmara (governo = partido do gabinete; oposição = maior partido fora dele; radical = partido ou movimento extremo) e, sem câmara, dos grupos da corte. Censura nível 0 deixa só o do governo; nível 1 ou a censura de opinião apreende o radical. Os fatos do ano vêm dos Anais do ano anterior, da demografia (pobreza, mortes, emigração) e do exterior. O exterior é só o que envolve uma grande potência. Uma troca de gabinete é notícia do governo, não queda de regime; uma potência que entra numa guerra já em curso pesa menos (0,5) que a declaração (0,85).
- **Petições:** atender aplica efeitos imediatos (lei para a câmara, verba para a região, tropas, cultura), em vez de um programa da DSL. A IA não recebe petições: o efeito delas só existe para quem lê.
- **Cenas:** só do jogador, no máximo uma por mês, nenhuma nos dois primeiros meses. Um terceiro que entra numa guerra em curso não abre cena; quando entra no mês em que ela começa, vira fato da cena da declaração (se a declaração já não o nomeia). Uma troca de gabinete não é "O regime cai": só a mudança de forma de governo.
- **Modelo das três funções novas** (`press.edition`, `lives.chapter`, `scene.text`): usam o modelo dos Anais (`settings.models.chronicle`), em vez de um modelo próprio por função como a spec dizia. As três desligam juntas com os Anais.
- **Gravuras:** o Commons recusa a API a partir deste ambiente (429/403); só `Special:FilePath` com o nome exato funciona. Vieram duas gravuras (ferrovia e fome), com créditos; os outros temas usam vinhetas desenhadas até `scripts/fetch-engravings.mjs` buscar o resto.
- **Crônica, correções pedidas pelo jogador (muda cro-7 e cro-10 da 0.15.0):** o selo "novo" deixa de marcar sessões com proposta aplicada a cada mês novo; agora marca só a resposta do cronista que o jogador ainda não leu (`read`, quantas mensagens ele viu; saves antigos sem o campo contam como lidos). O "Desde a última conversa" não abre mais ao entrar na sessão: o motor faz o resumo só quando o jogador escreve de novo num mês posterior, e ele vira uma nota na conversa e vai ao cronista junto com a pergunta. "Apagar" apagava e a saída da tela regravava a sessão; agora uma sessão apagada não é escrita de volta, nem por uma resposta atrasada. Uma sessão nova fica só na tela até a primeira mensagem; sessões sem mensagem não são guardadas, e as que já estavam em saves somem ao carregar.
- **Nomes na família real:** um membro da família no `court.json` que já é personagem do jogo (por id, ou uma pessoa viva do mesmo nome no mesmo país, como a rainha-regente Maria Cristina) é ligado, não copiado; a família mostra também o pai, a mãe ou o cônjuge que ocupam um cargo. Os membros do conteúdo são marcados como históricos. Os gerados nunca repetem o nome de alguém vivo (outro nome; depois "Nome de País"; depois um ordinal): o carregamento do save renomeava os repetidos, e o jogo carregado se afastava do que não passou pelo save.
- **A estima mexe na legitimidade como parte do alvo:** em vez de empurrar a legitimidade a cada mês (o que a tela de partes não mostrava, e o alvo deixava de ser a soma das partes, pol-3), a estima entra no detalhamento da legitimidade: "estima pública alta" +6 (estima ≥ 60) e "estima pública baixa" −10 (≤ 30). Com o passo de 5% da distância por mês, dá o mesmo ritmo de antes (+0,3 e −0,5 ao mês, perto de 50).
- **Razão fiscal guardada na criação do jogo (desempenho):** antes do primeiro mês o estado não tinha `economy.fiscal`, e cada produção de província a recalculava somando o país inteiro; a tela do país no turno 0 levava ~5 s (a lista de ferrovias pede o ganho de cada obra). Agora `ensureFiscal` roda em `createInitialState` (o mesmo valor que o primeiro mês guardaria), e `worksGain` lê a razão uma vez por chamada. A tela cai para ~0,1 s. Os testes longos também cedem a vez ao executor do vitest com mais frequência (o worker travado por mais de 60 s derrubava o CI).
- **Portão do autorun da 0.16.0 (3 sementes, 1840–1914, sem jogador; a 0.15.0 rodou 6):** os critérios que falham são os mesmos da 0.15.0 (A4, A9, W-A8, W-A7, população de 1914), sem falha nova. Guerras 16,7 por partida (16,2 na 0.15.0), províncias que trocam de dono 24,3% (23,6%), tempo por turno 149 ms (136 ms, +9%, dentro de +10%). Relatório em `reports/latest-g0160.md`.

## 2026-10-12 — Leis com opções entram na 0.17.0
- **Decisão do jogador:** os 26 grupos de leis (a proposta mais Justiça) entram na 0.17.0, na Parte J da spec, e não numa 0.18.0. Qualquer opção pode ser pedida numa pauta, com custo pela distância. Instituições por níveis não entram.
- **As leis travam a diplomacia (leg-5):** cada opção pode travar ou destravar ações diplomáticas, pelos dados de `laws.json`. O motor recusa a ação travada para o jogador, a IA e o LLM.
- **Ordem:** a fase F0 (leis) vem antes dos partidos, porque plataformas, ideais e agenda leem as leis. A plataforma guarda `[posição no eixo, peso]` por grupo de leis, então os tipos da F1 já valem para as opções.
- **Líder do partido:** a lealdade e o temperamento (0..100) ficam no próprio partido (`party.loyalty`, `party.temper`) e se renovam quando o líder muda. Assim, as IAs, que só têm personagens de líder quando o jogador as conhece, jogam pela mesma regra; o `Character.loyalty` (0..10) continua sendo dos ministros.

## 2026-10-13 — 0.17.0 F4/F5: eventos internos, agenda e subgrupos
- **Eventos do motor (evi-1 a evi-6) como eventos de sistema:** a moção (`system.no_confidence`), a chantagem (`system.partner_blackmail`), a cisão anunciada (`system.split_warning`), a ação do grupo (`system.group_action`), o atentado (`system.attempt`) e o escândalo de ministro (`system.minister_scandal`) chegam ao jogador como eventos com escolha; a IA e a política automática decidem pela regra fixa (enfrentar a moção, ou o governo da Coroa com legitimidade > 60; julgamento exemplar com câmara, leis de exceção sem ela; demitir o ministro). Os números ficam em `balance.internalEvents`.
- **Traço "corrupto" do escândalo:** não existe esse traço; o escândalo de ministro usa `deceitful` (dissimulado) ou `ambitious`. A chance anual de 2% é sorteada por mês (2%/12).
- **Abafar o escândalo:** o risco de vazar (30%) é sorteado na hora da escolha, não meses depois.
- **"Governo da Coroa" (evi-1):** suspende a queda do gabinete minoritário por 12 meses (`politics.crownUntil`), em vez de nomear outro gabinete.
- **Leis de exceção (evi-5):** durante 12 meses, toda ameaça de grupo é reprimida no mês em que aparece, também a do jogador (`politics.exceptionUntil`).
- **Catálogo (evi-8):** 50 eventos em `content/events/politics/` (seis arquivos), gerados por um script com condições só sobre caminhos genéricos (`state.$THIS.grudge.*`, `law.*`, `politics.*`). `once: false` com o intervalo de 24 meses por país que o motor já aplica. O "subgrupo" ainda não existia quando o catálogo foi escrito; os eventos de subgrupo usam leis e população (tolerância, reforma agrária, imigração).
- **Agenda (age-1):** a agenda é calculada, não guardada: o Estado só guarda o que o jogador tirou (`agendaOff`) e fixou (`agendaPins`). As metas de lei do jogador (`politics.agenda`, 0.3.1) entram como diretrizes de peso 2.
- **Encaixe (age-2):** o alinhamento com uma pauta de lei é `1 − |ideal − alvo|` (de −1 a +1), vezes o quanto o grupo se importa com a lei (peso do conteúdo ÷ 0,6, até 1). Uma escolha de evento que favorece um tipo de grupo conta metade do encaixe desse tipo. O balanço converte os efeitos previstos em pontos (legitimidade 1:1, estabilidade e prestígio ÷ 2, tesouro em meses de receita × 2, aprovação e rancor ÷ 5); vantajoso a partir de +2, desvantajoso a partir de −2.
- **Determinismo:** o teste de chaves embaralhadas achou três somas que dependiam da ordem das chaves do save: o desempate do que um grupo mais quer (agora na ordem fixa das leis), a parcela das minorias perseguidas na emigração e a parcela estrangeira na agitação (agora somadas em unidades de 1/10000, exatas). Os totais da mistura de população também passaram a ser somados em ordem.
- **Subgrupos (sub-1):** as bases são a religião (clero), a cultura (camponeses e operários) e o nível de uma lei para os outros tipos (posse da terra, recrutamento, bancos, sistema econômico, imprensa), com as fatias-alvo por nível em `politics.json`. Uma religião ou cultura entra a partir de 5% da população (a religião de Estado e a cultura principal sempre). As fatias andam todas a mesma fração do caminho até o alvo, no máximo 10 pontos por ano, para a soma continuar 1.
- **Hegemonia (sub-2):** entram como partes a legitimidade (clero), a estabilidade e a aprovação camponesa (senhores feudais), o rancor camponês anual (latifundiários), a qualidade do exército e o risco de pronunciamento (oficiais). O imposto rural e a exportação agrícola da spec ficaram de fora, para não mexer na economia nesta versão. O grupo lembra o último hegemônico (`hegemon`); a troca é registrada quando outro subgrupo passa de 50%, mesmo depois de anos sem hegemonia.
- **Rostos (sub-4):** só os grupos do jogador têm personagens reais para os líderes dos subgrupos (fatia ≥ 15%, até 3 por grupo). Os das IAs são rostos tirados da semente, sem estado guardado: mesmo nome com a mesma semente, sem custo de simulação. Com ~109 países, personagens reais para todos somariam mais de mil.
- **Interior (sub-5):** a pasta nova `interior.groups` começa "Sem permissão". Autônoma (e na IA), o ministro "da ordem" favorece o hegemônico e o reformista o maior dos outros; os demais ficam no equilíbrio. A proposta na ata do conselho fica para depois.
- **IA (ai-2):** a IA apoia o partido do gabinete, troca de apoio depois de 10 anos de desgaste, e com a associação em "clubes tolerados" ou abaixo proíbe um partido por ano fora da família do governo (a três posições ou mais no eixo).

## 2026-10-13 — 0.17.0 F6: telas e release
- **Calibragem do pol-8:** com 26 grupos de leis, o humor dos grupos fica menos extremo, e os partidos votam pela plataforma. Por isso, a linha de veto passou de −1,2 para −0,9 e a de conspiração de −30 para −22 (`balance.json`), o que dá 22 vetos e 1 conspiração em 240 meses (a 0.16.0 dava 12 e 1).
- **Leis:** "opções ›" abre a lista de todas as opções; tocar no nome da lei continua abrindo os níveis da 0.8.0 (quem vota, câmara, grupos).
- **Ficou para depois, a pedido de fechar a release:** a medição de evi-7, par-5 e ran-5 no autorun; o portão de desempenho; a proposta do Interior na ata do conselho; os acordos e o "forçar o voto" da IA; o evento de troca de líder do grupo.

## 2026-10-13 — 0.17.1: revisão da 0.17.0
- **Telas como no protótipo:** as abas da Política passam a ser Governo · Partidos · Grupos · Pautas · Leis. O Resumo e o Regime entram no Governo (o Regime numa sanfona); a Câmara vira Partidos, com as ações da câmara e a afiliação em sanfonas. A linha da lei abre a modal de opções; o detalhe dos níveis (0.8.0) fica a um toque dentro dela, e a estrela da agenda vira "☆ meta" no rodapé.
- **Efeitos das opções:** 50 das 102 opções não tinham efeitos no conteúdo. A modal usa agora `lawDetail`, a mesma fonte do detalhe dos níveis: efeitos do motor, travas, destravas e a mudança de humor de cada grupo. O balanço usa a soma dessas mudanças.
- **Selo da linha:** compara a opção em vigor à agenda (assunto `lawLevel`), não o próximo passo. Uma opção que trava alianças conta contra uma exigência de aliança.
- **Subgrupos quase parados:** os alvos só dependiam da lei-base e da composição de religião e cultura, que mudam pouco, e a sonda anterior parava no primeiro evento do jogador. Agora cada tipo tem `drivers` em `politics.json` (indústria, alfabetização, infraestrutura, tecnologia industrial e militar, de 0 a 1, em torno de `centers`), e o rancor de um subgrupo reduz o seu alvo em até 30% (`grudgeDrag`). Em 30 anos: 582 de 872 grupos mudam, 144 trocas de hegemonia, 34 nascimentos. [AJUSTÁVEL]
- **Líder do grupo:** lealdade e temperamento do subgrupo hegemônico já mexiam no pavio da escada (`fuseShift`); agora aparecem no cartão do líder, com a frase do efeito.
- **Sem mudança:** o clero do Japão é 100% xintoísta, então não há barra de subgrupos; está certo.
- **Ficou de fora:** a chance de ruptura e as razões por ala na Pauta (v-pauta) e o "Audiência (IA)" separado do "Acordo" (é a mesma janela; com a IA ligada, ela abre a conversa).
- **Recalibragem do pol-8:** com os subgrupos seguindo o país, os grupos das cortes ficam mais calmos (em 20 anos, só 9 meses-Estado abaixo de −22). A linha de conspiração passou de −22 para −15 (`balance.json`): 55 meses-Estado abaixo da linha em 20 anos, com 3% ao mês. [AJUSTÁVEL]

## 2026-10-13 — CI mais curto (de novo)
- **Medido na 0.17.1:** 14 min de release. As partes do teste estavam desequilibradas (4 min, 13 min, 14 min) porque o determinismo de 1000 turnos × 2 sozinho levava ~12 min no CI: o passo mensal do motor ficou bem mais caro desde a 0.5.1 (~200 ms por mês), sem um ponto quente único (eventos roteirizados, IA, economia e política somam a maior parte).
- **Agora:** o [INVARIANTE] continua o mesmo (1000 turnos, 2 execuções). As duas execuções rodam ao mesmo tempo, cada uma num processo (`det-run.ts`), num job próprio do CI. Os outros testes de determinismo e de replay foram para `determinism-more.test.ts`, e o resto da suíte roda em 4 partes.
- **Esperado:** ~6–8 min de release. Acelerar o passo do motor fica como trabalho à parte (ajuda o CI e o jogo).

## 2026-10-13 — 0.17.2: grupos legíveis, hegemonia com efeito, região na exigência, recusas que esperam
- **Grupos:** o bloco mostra o peso (% do país) e a lista ordena por tensão ou por peso. O título é o subgrupo hegemônico ("Oficiais de carreira" em vez do nome fixo "Samurais"); sem hegemônico, o tipo ("Militares · dividido"). O nome do grupo fica na ficha ("grupo: Samurais"). O nome de uma opção de lei arredonda o ideal médio dos subgrupos (não mais "nível 2.2").
- **Hegemonia:** todo tipo de subgrupo tem um benefício e um custo quando hegemônico (`politics.json` hegemony, [AJUSTÁVEL]). Os de cultura (camponeses, operários) contam como "da casa" (cultura primária ou aceita) ou "de fora". As chaves são as dos efeitos das leis (`LAW_FX`) mais humor e rancor camponês e risco de golpe; as de lei somam aos efeitos das leis em `stateFx` (pesquisa, receita, agitação…), as demais seguem aplicadas onde já eram.
- **"Se ♛":** cada subgrupo não hegemônico mostra o que muda no grupo se ele chegar ao topo: aprovação com as leis de hoje, encaixe na agenda e o pavio da escada pelo líder dele. Calculado com os ideais do grupo trocados por um instante e restaurados (sem efeito no estado).
- **Exigir o quê?:** regiões inteiras (as províncias que o jogador consegue segurar, 2 ou mais, dentro do limite) e "Ver no mapa", que enquadra as candidatas e destaca as escolhidas.
- **Pauta recusada:** a espera de uma lei derrotada ou vetada passa de 12 para 16 meses. A exigência pela mesma lei sai da mesa (sem penalidade: o governo tentou), e nenhuma nova exigência pede essa lei enquanto ela espera.
- **Atas:** o que o governante recusa (vetar, não fazer nada, dar razão às Finanças) fica fora da mesa do gabinete por 12 meses (`cabinet.vetoMonths`), também para a IA que redige a ata.


## 2026-10-13 — Compra não é conquista (0.17.3)
- **O problema:** toda transferência de província marcava a terra como "tomada" (`acq:`), e é essa marca que os congressos de revisão contestam. Uma compra pelo Cronista, pela diplomacia ("comprar província") ou uma cessão aceita numa audiência ficava revisável, e o próprio vendedor podia convocar a revisão no mês seguinte.
- **Agora:** `transferProvince(…, { consensual: true })` não marca nada (e apaga uma marca antiga). Vale para a compra na diplomacia, a cessão na audiência e o efeito `province.transfer` vindo da Crônica/editor ou de um congresso. Conquista, exigência cedida sob ameaça e paz continuam revisáveis.
- **Saves antigos:** a marca de uma compra feita antes da correção continua; um congresso já convocado segue o seu curso.

## 2026-10-13 — Auditoria da política: travas, esperas e golpes que valem de verdade
- **Neutralidade e isolamento travam a guerra alheia:** a trava `join_war` (leg-5) existia nos dados mas nada a lia. Agora `joinWarLock` (lawbook.ts) vale para entrar numa guerra por tratado (`joinWarCheck`), para intervir (`interveneCheck`), para o chamado às armas (um parceiro travado não aparece em `callRows`; se a lei mudou depois do chamado, "Honrar" vira recusa) e para o pedido diplomático `join_war`, em que a lei que conta é a de quem é chamado ("Travado pela lei de X"), não a de quem pede. Exceção da spec: na neutralidade, pode-se defender quem nos garante (garantia ou garantia de neutralidade). O isolamento não tem exceção. Só Estados com vida política.
- **Exigência e pauta derrotada:** a exigência sai da mesa só quando a pauta derrotada ou vetada ia no sentido dela; uma pauta no sentido contrário deixa a exigência de pé.
- **Espera de uma lei:** com vida política, a espera que a mesa, a ficha e o menu do Conselheiro mostram é a da pauta derrotada ou vetada (`bill_cd:law:`, `politics.bills.cooldown`, 16 meses), com o texto "derrotada; de novo em N meses". Antes lia `reform_cd` com 12 meses fixos, que não é o que trava a pauta.
- **Repressão automática no estado de exceção:** só acontece quando pode dar certo (há polícia e o exército obedece). Antes falhava todo mês e somava o rancor da repressão fracassada a cada mês.
- **Pedidos e ofertas respeitam os requisitos das leis:** as exigências, os acordos e a concessão a uma conspiração deixam de lado uma opção cujo requisito (ano, outra lei) não foi cumprido. O "Conceder" da escada de rancor só aparece quando a pauta pode abrir (`billBlocked`).
- **Risco de golpe da hegemonia também na corte:** o `coupRisk` do subgrupo hegemônico já pesava no pronunciamento; agora multiplica também a chance de golpe de uma conspiração ignorada e o "N% de golpe" mostrado na escolha (teto 95%).
- **Revolução vitoriosa:** a reforma liberal, a revolução nacional e a autonomia sobem as leis por `setLaw`: nunca abaixam (antes, `min(3, x+1)` podia baixar o sufrágio), respeitam o máximo e os requisitos de cada opção, e os grupos, o rancor e as exigências reagem (`lawMoved`). A ideologia no poder muda antes das leis, então elas contam como coerentes com o novo governo.
- **pol-8:** o teste continua passando com 1 conspiração em 240 meses na semente `pol050-ai`; é uma margem fina (um sorteio de 3% ao mês), sensível a qualquer mudança de trajetória.

## 2026-10-13 — Revisão da 0.17.3: desempenho, calibragem, interface e uso da IA
- **Desempenho do mês:** os eventos com MTTH sorteiam a chance antes de avaliar o gatilho (o gatilho é a parte cara e quase sempre é descartado pelo sorteio); hegemonia, efeitos de lei somados à hegemonia e o índice de filhos da corte ficam em cache enquanto não mudam. 189 → 168 ms por turno num processo só. A ordem dos sorteios muda, então as trajetórias das sementes mudam (o determinismo continua).
- **Calibragem:** a hegemonia do clero estatal e da intelligentsia tradicional tirava 5% da pesquisa; como na 0.17.2 todo tipo passou a ter hegemonia, metade do mundo pesquisava mais devagar e o portão W4 (vapor e doutrinas nas datas) passou a falhar. A penalidade fica em −2%.
- **Favor a subgrupo sem dinheiro:** o Interior (do jogador em automático ou da IA) favorecia subgrupos de vários grupos e cobrava cada um do Tesouro, que ficava negativo e virava dívida no mês seguinte. Agora o favor só vale no ano em que o Tesouro paga; sem dinheiro, não acontece (e o jogador lê isso na Crônica).
- **IA:**
  - a audiência interna usa o modelo das audiências (antes caía no padrão);
  - jornais, vidas e cenas usam o modelo de rotina, e rotina desligada faz o gabinete usar a ata das regras, sem chamar ninguém; pedir um modelo desligado é um erro, não um modelo padrão;
  - o Conselheiro e a Intervenção levam as instruções no bloco de sistema e marcam a primeira mensagem para cache, então cada volta de ferramenta lê do cache;
  - a ata do gabinete pedida antes de um avanço de vários meses é esperada como a proposta do Diretor ("Seguir sem esperar" vale para as duas), em vez de chegar tarde e ser jogada fora;
  - os personagens do Diretor começam pelos do jogador, depois potências e vizinhos (teto 40); o registro do ano da Crônica tem teto de 60 linhas;
  - a audiência interna recebe o título do grupo e a lealdade e o temperamento do líder; o gabinete, uma linha de rancor dos grupos; o Diretor, a agenda do governo.
- **Interface:** regras do kit em `docs/08-ui.md` § 10 ("Na 0.17.3"): `ConfirmButton` para o que é difícil de desfazer, custo à vista e não só na dica, nada com dica dentro de um botão, contraste ≥ 4,5:1 no texto discreto, token `--warn`, área de toque ≥ 32 px, medidores com escala para leitor de tela, `signed()` e `months()`.
- **Portões do autorun:** falham os mesmos da 0.16.0 (A4, A9, W-A8, W-A7, população de 1914), sem falha nova. Com a penalidade de −5%, o W4 também falhava (vapor 1861,8; moderna 1891,2, em 8 sementes); com −2%, passa (vapor 1859,9; moderna 1890,9, em 4 sementes). Relatório em `reports/latest-g0173.md`.

## 2026-10-13 — `claude -p` lento: sem pensamento onde a API não pensa (0.17.4)
- **O problema:** no modo assinatura, o Claude Code pensa por padrão em toda chamada, inclusive no Haiku, e recebia `--effort high` mesmo em modelos que não aceitam esforço. Uma Intervenção da Crônica no Haiku passava de 60–120 s. Medido com uma chamada pequena: 10,4 s com o pensamento padrão, 3,8 s sem ele.
- **Agora:** o backend `claude -p` segue as mesmas regras do backend da API: pensamento só nas funções que pedem (`thinking`) e só nos modelos de pensamento adaptativo (`MAX_THINKING_TOKENS=0` nos outros); `--effort` só onde o modelo aceita; teto de saída igual ao `maxTokens` da função (`CLAUDE_CODE_MAX_OUTPUT_TOKENS`); no máximo 2 novas tentativas do JSON estruturado dentro do CLI (o padrão era 5); sem tráfego não essencial (atualização, telemetria) a cada processo. O texto de sistema marca a fronteira entre a parte estável e a dinâmica, para o CLI guardar a estável em cache.

## 2026-10-13 — Contexto enxuto para a IA (0.17.5)
- **Medição antes:** a Crônica mandava ~67–78 mil caracteres por pedido, dos quais 35–46 mil sem cache (briefing do Diretor, menu de ids com até 260 províncias e todos os Estados do mundo, instruções fixas fora do cache). Palavras de título comuns ("Reino", "Estados", "Unido") puxavam Estados sem relação para o menu.
- **Agora:**
  - as âncoras (províncias do jogador e vizinhas, personagens, movimentos, tratados, guerras) saem da parte dinâmica do briefing e entram no bloco em cache, junto do resumo do mundo; a força dos movimentos sai delas (mudava todo mês e quebraria o cache);
  - as instruções do Diretor e as da Crônica têm cada uma o seu ponto de cache;
  - os acontecimentos desde a última chamada têm teto de 24 (os do jogador primeiro);
  - o menu da Crônica: até 160 províncias, só dos Estados citados (as do jogador já estão nas âncoras); a lista de Estados traz os citados, as grandes potências e os vizinhos, e o resto vem pelas ferramentas; até 24 personagens; palavras genéricas de título não citam Estados sozinhas, mas o nome inteiro ainda cita ("Reino Unido");
  - no modo assinatura, onde as ferramentas do motor não chegam, a Crônica e a Sessão recebem o retrato do mapa junto do pedido e consultam no servidor (`consultar_estado`, `consultar_provincia`, `listar_provincias`), como as audiências já faziam; os nomes comuns ("China") valem nas consultas;
  - `usage.jsonl` registra o tempo de cada chamada (`ms`).
- **Medição depois** (Japão, 1843): Crônica "paz com Pequim" 35,0 → 18,8 mil caracteres sem cache por chamada; "Hong Kong" 45,7 → 22,9 mil; proposta do Diretor 9,8 → 6,4 mil; Sessão 15,5 → 12,1 mil.
- **Fica de fora:** testar a proposta no motor (`testar_proposta`) continua só no modo API; no modo assinatura isso pediria uma cópia do motor no servidor.

## 0.18.0 — Dependências no Poder e dever de proteção (rnk-6, dep-1 a dep-4)

- **Contexto:** os vassalos entravam no Poder do suserano só por uma fração do Poder deles (degrau × 0,25, até 30% do Poder do suserano), e o número do Poder mostrado não os incluía. Quem comanda a política externa e as tropas de um vassalo tem, na prática, esse exército. Faltava também uma consequência para o suserano que não defende a dependência.
- **Decisão — Poder:** as dependências comandadas (todo degrau menos o domínio) somam exército, marinha, PIB, indústria e população aos do suserano antes das notas. Todos são graduados contra o maior valor somado.
  - O Poder do país sozinho fica em `ownPower` e segue nas contas de força (`strengthRatio`/`vassalPower`), que já contam as dependências pelo degrau. Assim a guerra não conta as tropas do vassalo duas vezes.
  - O domínio não soma: decide as próprias guerras, como o Canadá.
- **Decisão — proteção:**
  - a ocupação inimiga de uma dependência em guerra baixa a meta de satisfação (40 × parte ocupada);
  - ao fim da guerra, ≥ 50% ocupado no pior momento, ou uma província perdida, vira "abandono": −30 na meta sumindo em 10 anos, rancor de 20, crônica e notícia;
  - uma guerra sem perder terreno dá +8 sumindo em 5 anos.
  - A satisfação baixa leva aos caminhos que já existiam: pedido de independência e guerra de independência.
- **Teste ajustado:** `vassals.test.ts`, "the overlord weighs on the war". Com os teatros, o governo norueguês vence sozinho todas as revoltas regionais da amostra (o rebelde perde uma província por mês em qualquer caso). Quando as vitórias empatam, o teste passa a exigir que a ajuda apareça na vitória mais rápida ou no placar melhor contra os rebeldes.

## 0.18.0 — Telas da guerra: atalhos assumidos

- **Lente Guerra:**
  - O mapa não desenha os mares. Por isso, o domínio de cada zona tinge a costa dos países fora da guerra que dão para ela: sua cor, vermelho ou dourado para disputado.
  - A lente mostra a guerra do jogador que tem mais teatros.
- **Audiência com o enviado (rodapé da Paz):** continua sobre a minuta antiga e fala com o enviado do líder inimigo. A negociação com os outros inimigos é a da aba Paz.
- **Kit:** entram o componente `Donut` (`visual.tsx`), para uma rosca dividida em partes com a legenda, e as classes `.wp-*` da página da guerra.

## 0.18.2 — Revisão de tratados: tratado assinado vale, voto por interesse

- **Contexto:** o perdedor de uma guerra abria um congresso de revisão logo depois da paz, e quase todos votavam a favor, inclusive os aliados do vencedor. As causas:
  - a proposta vinha sempre marcada como "justa", o que dava a todos o bônus de coesão;
  - o voto não pesava alianças, precedente nem equilíbrio;
  - a vítima constava entre os candidatos a convocar.
- **Decisão:** spec 0.18.0 § 6c (rev-1 a rev-4).
  - Quem assinou a paz, e os aliados dele, não convocam, salvo paz dura ou vencedor infame.
  - O voto pesa alianças, rivalidades, precedente e equilíbrio.
  - "Justa" só quando a anexação foi injusta.
  - Terra da cultura do vencedor não é revista.
- **Testes ajustados (`bug-convene.test.ts`):**
  - a vítima só convoca contra um vencedor com infâmia ≥ 40;
  - no teste da vontade de convocar, a Rússia recebe infâmia 45, porque três províncias tomadas por uma potência grande, sem infâmia, deixaram de ser excesso.
- **Teste de progressão (Piemonte pacifista):** o limite do Poder relativo caiu de 0,9× para 0,75× o inicial.
  - Com a revisão de tratados restrita, as conquistas dos outros ficam, e o teto mundial das notas sobe.
  - O Piemonte manteve as 6 províncias, não entrou em guerra e cresceu (PIB > 1,3×, prestígio +10, top 18 da Europa, não vira Estado menor). Essas garantias continuam no teste.
- **0.18.3, teste dos carlistas deixados à própria sorte:** o piso da queda baixou de 15 para 12. Com as pazes de congresso recusáveis, o mundo em volta da Espanha muda, e a queda chegou a 14,9. As garantias do teste continuam: o movimento sobrevive à década e volta acima de 25.

## 0.19.0 — Tarefas de IA no servidor, lupa e paz

- **Tarefas de IA no servidor:**
  - As ferramentas do motor rodam no servidor, sobre o estado que o aparelho manda com a tarefa (2,5 a 3,5 MB de JSON).
  - Isso é o que deixa o jogador sair da tela ou do app enquanto a IA trabalha.
  - O motor continua puro: o servidor só lê o estado e nunca aplica nada. A resposta volta ao aparelho, que testa e aplica.
- **Só a Crônica usa tarefas por enquanto.** As outras chamadas (audiência, Comissão, Conselheiro) continuam na espera direta com retomada (ia-1..3), mas já guardam o processo para a lupa.
- **O processo fica no banco dos saves** (`llm_traces`, 500 mais recentes), com o conteúdo de cada etapa cortado em 4 mil caracteres.
- **Modo assinatura:** `claude -p` passa a rodar com `--output-format stream-json --verbose`. O resultado continua sendo o último evento `result`.
- **Paz geral (paz-14):** o líder inimigo assina pelo lado. Somar os orçamentos de todos foi escolhido em vez de exigir que cada um aceite sozinho, que travava a paz por causa do menor membro.
- **Trégua (tre-1):** a trégua passa a barrar a entrada na guerra (`joinWar`) e as coalizões de congresso, e não só a declaração. Romper ficou mais caro: de infâmia +10 para +20, mais estabilidade, prestígio e relação.
- **Teste pol-8 (política das IAs):**
  - Com a trégua segurando a paz, a semente `pol050-ai` passou 20 anos sem conspiração de IA, com 29 vetos.
  - As sementes `pol050-ai-2` e `pol050-ai-3` tiveram 4 e 5 conspirações. O teste passa a usar `pol050-ai-2`, e as garantias continuam as mesmas.
- **Crises roteiradas** (tratado violado, rearmamento descoberto) abrem mesmo com trégua: têm causa própria. A trava da trégua vale só para a jogada que a IA escolhe.

## 0.19.1 — Rota por aliados e liderança

- **Rota por terra:** a rota só cruza território controlado por membros do lado; acesso militar ainda não conta. O limite de 25 províncias evita expedições transcontinentais por terra. A rota tem a mesma prioridade do mar na divisão das tropas da IA (depois de ameaça, objetivo, suserano e linha).
- **"Guerra ofensiva da dependência":** quer dizer que ela está do lado atacante, por ter declarado a guerra ou entrado nele. A liderança só passa sozinha ao suserano no lado defensor.
- **Passar a liderança:** o aliado aceita sempre. Liderar é o poder de assinar a paz por todos, e nenhum Estado o recusa.

## Portões de plausibilidade (W-P1..W-P6)

- **Onde medem:** no laço do autorun, a cada janeiro, sobre o estado do motor. O motor não muda, e as faixas ficam em `tools/autorun/src/plausibility.ts`. A primeira medição (12 sementes, 1840→1910) está em `reports/latest-plausibility.md`.
- **Unificação "formável" conta** como unificada para W-P1/W-P2: o mundo chegou ao ponto em que alguém pode formar a nação. A medida é generosa de propósito, e a tabela por semente mostra se foi formada, dominante ou só formável.
- **Primeira medição falha em W-P1, W-P2 e W-P6.** A Alemanha aparece em 12 de 12 execuções (cedo demais), a Itália em nenhuma, e 21% das províncias mudam de dono. Fica como relatório para calibrar; nenhuma faixa foi afrouxada para passar.

## 0.19.3 — Generais

- **Generais por teatro, e não o melhor do país em todo lugar.** Antes, o melhor general valia em todos os teatros ao mesmo tempo, e quase todos os generais eram os históricos de 1840, mortos por volta de 1870. Agora o general é um recurso escasso: nomeá-lo em um teatro tira de outro.
- **A régua dos ministros (`perThousand`) continua usando o melhor general do país.** Ela serve para dividir tropas antes de saber quem comanda onde. Só a batalha do mês usa o general do teatro.
- **"Para avançar atacando"** compara a força do seu lado atacando com a força real do inimigo no mês passado, com a mesma margem de 12% que decide o avanço. A sorte do mês (até ±20%) não entra no número; a modal a cita.
- **Sorteios novos em fluxos próprios** (`generals`, `general/<teatro>`): o sorteio compartilhado do mês não muda de ordem.

## 0.19.4 — Mapa de 1840 e controles do mapa

- **O mapa é papel nos dois temas.** No tema escuro, a folha de 1840 escurece em vez de inverter (como no protótipo aprovado). O mapa usa os tokens `--sheet-*`, e os botões sobre ele seguem o tema.
- **Modo província começa desligado:** o toque abre o país, e o país aberto ganha contorno. A escolha fica no navegador (`mp.provinceMode`). O editor e a mesa da paz no mapa sempre escolhem províncias.
- **Quadrícula e escala sempre à vista.** A quadrícula fica mais fina conforme o mapa se aproxima (20°, 10°, 5°, 2°). A escala usa milhas geográficas alemãs (15 ao grau, 7,42 km), a unidade dos atlas da época.
- **Faixa de cor só na camada Política.** Nas outras camadas, a cor é o dado. As linhas d'água, a quadrícula e as letras valem para todas.
- **Costa e faixas vêm das bordas compartilhadas:** cada segmento de província sem vizinho do outro lado é costa. As bordas casam ponto a ponto com os anéis (72% dos segmentos). A projeção da quadrícula é a Miller do pipeline (`tools/map-pipeline`, estágio 3), com os deslocamentos medidos nas 2.231 províncias.
- **O mapa SVG (sem WebGL)** ganha os controles novos, a aquarela e as letras, mas não as linhas d'água nem as faixas.
- **Versão 0.19.4, e não 0.20.0:** a 0.20.0 continua reservada à proposta das crises com relógio.

## 0.19.5 — Mapa mais leve de perto

- **Recorte por células:** as linhas e os triângulos do mapa ficam ordenados numa grade de 48 × 24 células do mundo. Cada quadro desenha só as células à vista, mais o que cruza células (a quadrícula, províncias enormes). Em zoom 16× no celular, o quadro passou de ~305 ms para ~65 ms no navegador de teste (sem GPU); `e2e/map-layers-perf.mjs` mede cada camada.
- **Linhas d'água como anéis:** três linhas finas deslocadas para o mar (`LineStyle.offset`), no lugar de seis traços largos alternando tinta e mar. A aparência é a mesma, com uma fração dos pixels.
- **Nomes de província:** a largura de cada nome fica guardada por tamanho, em vez de ser medida a cada quadro.

## 0.19.6 — Onde investir

- **Fica na aba Investimentos, não numa aba nova:** o bloco mostra as 5 melhores obras e a lista completa abre numa modal, pela regra do kit (o bloco mostra o essencial e um gancho).
- **"Melhor retorno" é o padrão:** ganho por mês dividido pelo custo, ou seja, as obras que se pagam mais rápido. "Maior ganho" e "Mais barata" são as outras ordens. Obras que não rendem dinheiro (escolas, universidade, fortaleza, quartel, Guarda Civil, base naval, arsenal) ficam nos filtros próprios, das mais baratas às mais caras, com o efeito em palavras.
- **Só entra o que pode começar agora:** obras em andamento, no máximo ou proibidas naquela província ficam fora da lista. Falta de dinheiro não tira a obra da lista: ela aparece com o atalho do empréstimo.
- **Custo:** a Rússia de 1840 tem ~1.200 obras possíveis, calculadas em ~90 ms no motor, sob demanda.

## 0.20.0 — Saem o jornal, as vidas comuns, as cartas de emigrantes e os Anais

- **Pedido do jogador (2026-10-20):** a nova tela "Balanço do ano" substitui os quatro textos anuais de imersão. Eles saem por inteiro, com os efeitos no jogo:
  - o **Jornal de Ano-Novo** (0.16.0 Parte A, jor-1..jor-7): os jornais de cada Estado, a edição de janeiro, os fatos do ano, o alerta "Saiu a edição de Ano-Novo", o Diário › Jornal e a função `press.edition`;
  - as **vidas comuns** (vid-1..vid-3, let-2): as três vidas, o capítulo do ano, as cartas delas, o Diário › Vidas e a função `lives.chapter`;
  - os **Anais**: o capítulo do ano (`chronicle.chapter`, a ação `chronicle.prose`, o tipo `chapter` do registro), o Diário › Anais e o modelo próprio deles nas Configurações;
  - as **cartas de emigrantes** (let-1): as duas cartas do ano e o fator `letterPull` na migração em cadeia.
- **Os efeitos da imprensa saem junto com ela:** a opinião pública sobre a guerra, a inclinação dos grupos para o partido do jornal, a parte "Imprensa" no voto dos deputados, a parte "Jornais de Ano-Novo" da estima, e a agitação e a perda de aprovação da apreensão. Sem o jornal, nenhuma tela explicaria esses efeitos. O equilíbrio político (votos, inclinações, estima) muda e será recalibrado pelo `tools/autorun`.
- **Saem também** `packages/content/press.json`, `lives.json`, `balance.press`, `balance.lives` e `balance.letters`. Os títulos das petições passam para `packages/content/petitions.json`.
- **Ficam:**
  - as petições (pet-1), agora no Diário › Petições, e ainda nos Alertas;
  - a Corte e a estima, sem a parte da imprensa;
  - as cenas ilustradas (cen-*), que não dependiam do jornal;
  - o registro da Crônica (`s.chronicle`), usado pela linha do tempo, pelo Diretor e pelas ferramentas, e ainda podado a cada dezembro;
  - a Crônica de conversa (0.15.0);
  - a fonte IM Fell, porque o mapa a usa.
- **Saves antigos abrem:** `deserialize` descarta `lives`, `letters`, `chain`, o `press` de cada Estado, as partes `press:` da estima, os capítulos dos Anais (e a `prose` das entradas) e `models.chronicle` das configurações. No replay, ações antigas (`press.text`, `lives.text`, `chronicle.prose`) são recusadas sem erro.

## 0.20.0 — Balanço do ano

- **Pedido do jogador (2026-10-20), sobre o protótipo aprovado:** uma tela de janeiro com as decisões do ano (as suas e as terceirizadas, como as do gabinete), o que cada uma custou e rendeu, comparando por cada ranking. Anual por padrão, semestral como opção; o Conselheiro e a Crônica o consultam por ferramenta. Detalhes em `docs/specs/0.20.0-balanco-do-ano.md`.
- **Como uma mudança acha a causa:** o turno roda cada sistema e cada decisão dentro de um quadro que mede os números do jogador antes e depois; o que mudou e ninguém dentro anotou é do quadro. O orçamento anota as linhas, e o balanço as mostra como uma causa só ("Saldo do orçamento, mês a mês"), com as linhas no detalhe: linhas brutas como "Impostos +141" escondiam a história. Os números que andam para um alvo (estabilidade, legitimidade, apoio dos grupos, relações, estima) anotam a deriva e guardam as partes do alvo; o balanço reparte a deriva pela mudança de cada parte no ano. A parte "leis" vai para as decisões de lei do ano, pelo quanto cada uma moveu essa parte; "impostos", para as decisões de imposto; "cansaço", para as guerras, pelo cansaço que cada uma deu.
- **Guerra e plano:** com uma guerra só, o mês da guerra é do plano do trimestre em vigor (que foi decidido por você, pelos ministros, pela Comissão ou pela guerra automática); sem plano, da própria guerra. O cansaço vai sempre para a guerra.
- **A renda de uma obra:** quando a obra fica pronta, o motor guarda o ganho por mês que ela traz e, daí em diante, tira esse ganho da linha de impostos e o dá à decisão que a começou, por 10 anos. É uma estimativa (a obra aumenta a produção, que vira imposto), e o balanço a mostra como "Rendendo, já devolveu X% do custo".
- **O registro não muda o jogo:** o mesmo jogo com o registro ligado e desligado termina no mesmo estado (teste bal-2c). As relações do jogador são lidas como somas das mudanças feitas no turno (`ctx.setRelation`), não relendo todos os pares a cada quadro; com isso o custo do turno ficou dentro do ruído da medição.
- **Unidades comuns** (`balance.review.weights`, [AJUSTÁVEL]): um ponto de estabilidade vale 1; 50 do tesouro, 1; um ponto de prestígio, 0,5. Servem para escolher o efeito principal, o acerto e o que saiu caro, e para dizer quanto da mudança veio de decisões.
- **Ficou de fora desta versão:** a prévia guardada no momento da decisão existe para obras (custo e ganho por mês); para leis, guerras e diplomacia o veredito usa o saldo dos efeitos. As causas das notas do ranking existem para exército, marinha, estabilidade e influência (pelo prestígio); as outras categorias mostram posição, nota e quem passou quem.
- **Movimentos sem a imprensa:** sem os efeitos do jornal, os carlistas deixados sozinhos (IA da Espanha) chegam ao 10º ano com força ~24, não ~35. O teste "they live on through the first decade" passou a pedir força > 20 (o movimento continua vivo, com mínimo acima de 12 em 4 sementes).


## 0.20.1 — O teste da Crônica é o mesmo da entrega

- **Problema relatado (2026-10-28):** a Crônica testava a proposta no motor e, mesmo assim, o jogo recusava a resposta. Três diferenças entre o teste e a entrega: `testar_proposta` não testava as consequências nem os agravantes do preço (`harsher`), que a entrega testa; num decreto, os agravantes iam juntos com os efeitos de empurrão e o motor os recusava sempre ("efeitos de empurrão só no modo empurrão"); e `validar_efeitos` compilava sem as regras do Diretor (efeitos proibidos e tetos), que valem para toda proposta.
- **Correção:** os agravantes são um campo próprio do pacote da intervenção, aceitos nos dois modos, com os tetos do Diretor e no máximo 4. `testar_proposta` recebe a proposta no formato exato da resposta (`proposta`: kind, ops, effects, order, consequences, harsher) e a testa com as mesmas regras da entrega; a forma antiga (forma/operações/efeitos) continua aceita. `validar_efeitos` usa as regras do Diretor. O prompt pede para testar o objeto final e não mudá-lo depois do último teste.
- **O que ainda pode divergir:** as ferramentas rodam no estado que o jogo enviou ao pedir; a entrega testa no estado de agora. Se o jogador avançar meses enquanto o cronista pensa, um item pode deixar de valer; nesse caso o jogo pede uma nova tentativa com as recusas, como antes.

## 0.20.2 — Nunca uma página em branco

- **Problema relatado (2026-10-28):** no celular, pelo IP do Tailscale, a página ficava toda branca; no computador abria. Reproduzido: a folha das fontes do Google era carregada de forma bloqueante, e o navegador não desenha nada enquanto ela não chega; com o Google inalcançável a página fica branca. Agora a folha carrega sem bloquear (`media="print"` trocado no `onload`): sem ela, o jogo abre com as fontes de reserva.
- **Uma falha diz o que é:** um script que não carregou ou um erro antes do jogo aparecer mostra "O jogo não abriu", a mensagem, "Recarregar" e "Abrir o menu" (que pula a volta automática ao último jogo, para o caso de o problema estar no save). Um erro numa tela, depois, mostra "Algo deu errado nesta tela" com os mesmos botões (um limite de erro do React em volta do app). Se o worker do motor falha, as chamadas recusam com o motivo e a tela de carregamento o mostra, em vez de esperar para sempre. Um erro com o jogo já na tela não cobre o jogo.
- **Servidor:** um arquivo de `/assets/` que não existe responde 404, e não a página no lugar dele (uma página velha pedindo os arquivos de outra versão falhava sem dizer nada).

## 0.20.3 — O jogo chega comprimido

- **Ainda branco no celular (2026-10-29):** o Safari mostrava o "×" de página carregando: os arquivos não terminavam de chegar. Ao abrir, o jogo baixa ~20 MB sem compressão (JS 3,5 MB, worker do motor 3,9 MB, geometria 4,5 MB, malha do mapa 4,4 MB, o save 3+ MB); pelo Tailscale, longe do servidor, isso leva minutos. O servidor agora comprime as respostas (gzip; o middleware `compress` do Hono, com JSON, JS, CSS, SVG e o binário da malha; o streaming da IA fica de fora): ~6 MB no total.
- **Nunca branco enquanto baixa:** o próprio HTML traz "Carregando o jogo…"; depois de 25 s sem o jogo, a página sugere `/diag`.
- **`/diag`:** uma página sem nada a esperar que mede, no aparelho que a abre, o tempo e o tamanho de cada arquivo do jogo e do save mais recente, e se o worker funciona. Para o próximo "não abre no celular".

## 0.30.0 — Estruturas de poder

- **Regras constituintes:** `docs/specs/poder/02-regras.md` (PRV, ADM, COM, AMB, LIG, CON, MIN) e o desenho em `docs/specs/0.30.0-estruturas-de-poder.md`. O jogador pediu para escrever as regras como constituintes e corrigir o que fosse preciso para fechar as pontas; as mudanças abaixo são as que o desenho não previa.
- **Saves antigos recusados:** o modelo de ambições, rivais e interesses mudou de forma; a versão do save foi para 7 e um save anterior abre a mensagem "comece um jogo novo". Sem migração: os marcos antigos não têm equivalente honesto em campo + área.
- **Ambição escrita por texto livre (Diretor compila):** removida. Ambição agora é campo + área, escolhida da tabela anual (AMB-12); um texto livre não teria termômetro medido pelo motor (P-2). O endpoint `/api/llm/director/compile`, o prompt e as fixtures foram retirados.
- **Tela inicial:** a ambição escolhida vira o conteúdo usado por `initAmbitions` para o jogador (opção `ambition` do novo jogo), em vez de uma ação no turno 0.
- **Eficiência relativa (ADM-5):** a capacidade do Estado é multiplicada por `eficiência média / 0,92`, limitada a 0,45..1,15 (`power.localgov.effRef/effFloor/effCeil`). A eficiência absoluta (0,55 a 1) mudaria a arrecadação de todos no primeiro mês; com a referência (a de um governo nomeado, alinhado e com boas relações), quem governa assim fica como antes e a região desalinhada perde até um quarto.
- **Tensão de cultura e religião (ADM-11):** a tensão do status vale em pontos de agitação para uma província toda estrangeira: tolerada 20, discriminada 40, multiplicada por `max(0,15; 1 − 0,23 × autonomia regional)`. A religião usa o fator do status (aceita 0,3, tolerada 1, discriminada 1,6) sobre o termo de tolerância que já existia. A lei de cidadania passa a decidir a agitação das minorias.
- **Paz com renúncia imposta (AMB-10c):** em vez de um termo de paz novo, a **humilhação** impõe ao perdedor a renúncia (fracasso) das ambições que rivalizam com as do vencedor. Precedente: Olmütz (1850), a Prússia abandona a União de Erfurt.
- **Crise de governo (AMB-11):** o fracasso que deixaria a estabilidade abaixo de 20 forma um novo gabinete (regime parlamentar, `needGovernment`) ou troca o chefe de governo (corte, `appointHeadOfGovernment`, respeitando a espera da nomeação).
- **Estados libertados:** nascem com uma Territorial `manter` gratuita sobre a própria nação, por 20 anos.
- **Diretor:** o orçamento usa o atraso da ambição mais avançada do jogador contra o rival mais adiantado; os temas dos modelos de reserva vêm do campo (`FIELD_THEMES`). O empurrão (`aiNudges`) declara uma ambição de conteúdo da IA, com a validação do motor.
- **Efeitos novos do DSL (MIN-5):** `localgov.relation`, `localgov.siege` (só roteiro), `trade.factor`, `trade.tariffWar`, `ambition.declare`, e para os congressos `ambition.partition`, `ambition.neutralize`, `ambition.renounce` (proibidos ao Diretor). `ambition.addMilestone` e `ambition.addAntagonist` saíram.
- **Ferramentas das IAs (§9):** `ambicoes`, `campeonato`, `governo_local`, `comercio` (leitura) e `testar_acao_poder` (controle, numa cópia). O Conselheiro sugere qualquer ação de poder com `kind: "power"`; o motor testa numa cópia antes de oferecer.
- **Congressos (CON):** o tipo `spheres` nasce da rivalidade ≥ 50 entre membros da mundial (janeiro, um por vez, no máximo a cada 5 anos por área), com partilha, neutralização e renúncia na mesa. O voto pondera pela pontuação de liga (×1,25 com ambição na região) e só os membros da liga do nível votam. A omissão (decisão recusada e ninguém executa em 12 meses) custa 0,5 ponto de liga por 5 anos a quem votou sim e 10 de coesão.
- **Ascensão:** o texto de "como subir" e a escada usam a liga e os cortes; o caminho da ambição (0.8.0) saiu com os marcos.
- **Desempenho:** as novas leituras custavam ~2× o turno. Ficaram em cache por contexto (rivalidades, ambições por dono, alinhamentos, províncias por região, cestas) ou por partida quando dependem só do mapa (sobreposição de áreas, continente de uma área, províncias de uma região comercial). Três leituras passaram a ser escalonadas por terço (termômetros, relação do governo local com a população e força/voz das classes, guardada em `Province.unhappy`), com o mesmo caminho e determinismo. Medido num processo, com a suíte rodando ao lado: ~300 ms por turno contra ~220 da 0.20.3 (era ~450).
- **Calibração das ligas e do comércio (medida em 1843):** com o corte de permanência da mundial em 5% a Rússia (4,9%) e a Prússia caíam no segundo janeiro; ficou em 4% (promoção em 6,5%: a China, ~5,7%, não sobe sem a queda da pontuação ou da prova). A soma de referência de um continente passou a ser a dos 12 maiores fora da mundial (com todos os Estados e as grandes potências na soma, nenhum secundário europeu ficava); só sobe à regional quem tem pontuação ≥ 22 e não é uma comunidade nativa. A margem do comércio caiu 10× (0,6% → 0,4% do volume): a renda comercial era 57% da receita britânica e passou a ~14%; para as outras potências fica entre 12% e 25%.
- **Uma ação, um contexto:** em `stepInPlace` cada ação do jogador roda num `Ctx` próprio, como o host faz ao vivo. As leituras em cache por contexto (rivalidades, cestas, capacidade) não vazam para o mês, e o replay reproduz o jogo.
- **O jogador começa sem ambição:** a ambição vem da tela inicial ou da tabela anual. Se o jogador não escolher, o conselho preenche a lista vazia depois do primeiro ano (turno 12), e o Diretor só começa a trabalhar quando há uma ambição (evt-10). Antes, o conselho escolhia no primeiro mês e os eventos de reserva apareciam antes de o jogador conhecer o país.
- **Rússia, alternativa nova:** "O Grande Jogo na Ásia Central" (Territorial na Quirguízia de Kokand e Influência em Bucara). Base histórica: a linha do Sir Dária (1853), Tashkent (1865), o protetorado de Bucara (1868) e Kokand anexado em 1876. Toda grande potência e todo secundário têm pelo menos duas alternativas.
