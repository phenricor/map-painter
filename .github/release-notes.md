Versão baixável: não precisa clonar o repositório, nem pnpm, nem `node_modules`.

## Como rodar
1. Instale o [Node.js 22.13 ou mais novo](https://nodejs.org).
2. Baixe `map-painter-v….zip` (ou `.tar.gz`) em "Assets" abaixo e descompacte.
3. macOS/Linux: `./start.sh` · Windows: dois cliques em `start.cmd`.
4. Abra http://localhost:8787 (no celular, o endereço do computador na rede local).

## IA (opcional)
- API da Anthropic: `ANTHROPIC_API_KEY=sk-ant-... ./start.sh`
- Assinatura do Claude (Claude Code logado): `MP_LLM_BACKEND=claude-cli ./start.sh`
- Respostas gravadas, sem custo: `MP_FAKE_LLM=1 ./start.sh`
- Sem nada: o jogo inteiro funciona offline.

No Windows, defina a variável antes com `set NOME=valor` e rode `start.cmd`.

## Novidades da 0.30.0: as estruturas de poder
Saves de versões anteriores não abrem nesta versão: comece um jogo novo.

- **Ambições por campo e área:** territorial, influência, comercial, colonial, naval ou subir de liga, sempre sobre uma área do mapa. Escolha a sua na tela inicial ou na tabela anual; sem escolha, o conselho propõe uma depois do primeiro ano. Um termômetro mostra o progresso medido pelo motor e os rivais na mesma área. Várias ao mesmo tempo, com custo crescente acima da capacidade. Fracassar dói: estabilidade, prestígio, pontos de liga e, às vezes, o gabinete.
- **Rivalidades nascem das ambições:** ninguém declara rival. Quem disputa a mesma área no mesmo campo vira rival. Um **acordo de esferas** (renúncia, troca ou partilha em zonas) encerra a rivalidade sem fracasso.
- **O campeonato das potências:** liga mundial, ligas regionais por continente e as demais. Pontuação anual com cortes de promoção e de permanência. Para subir à mundial é preciso uma prova de mérito: vitória com peso, tratado entre iguais ou domínio do continente.
- **Governos locais:** cada região tem um governo eleito, nomeado ou de notáveis, alinhado ou não ao governo central. A eficiência dele pesa na arrecadação, nas ordens, no recrutamento e na escola. Ações: trocar o governador, acordo com notáveis, concessão, visita oficial, estado de sítio.
- **Classes e cestas:** nove classes por província, com o consumo básico, cotidiano e de luxo. Cesta não atendida vira agitação e, onde a classe vota, pressão na legitimidade. Obras públicas e socorro do pão por região.
- **Comércio em 25 regiões:** participação pela produção, frota, portos, tratados e controle do mar; renda comercial no orçamento. Alavancas: linha subsidiada, prêmio de exportação, companhia com carta régia, empréstimo, guerra tarifária.
- **Congressos com a liga:** votam os membros da liga do congresso, com peso pela pontuação; o veto só protege a própria ambição; rivalidades fortes entre grandes potências levam a congressos com partilha ou neutralização na mesa.
- **Telas novas:** Ambições (com detalhe e acordo de esferas), Campeonato em Potências e na Ascensão, a Região (governo local, sociedade e ações) e a Região comercial pelo painel da província, e as lentes "Governo local" e "Comércio" no mapa.
- **Ministros e IA:** as pastas de esferas, socorro e governo local começam no automático; o Conselheiro sugere qualquer dessas ações, e as IAs leem ambições, campeonato, governos locais e comércio por ferramentas.

## Novidades da 0.20.3: o jogo chega mais rápido
- **Cerca de 3× menos dados ao abrir:** o servidor agora comprime o que manda (o jogo, o mapa e os saves): de ~20 MB para ~6 MB. Faz diferença no celular longe de casa, pelo Tailscale.
- **"Carregando o jogo…" desde o primeiro instante**, em vez de tela branca enquanto baixa.
- **Diagnóstico:** abra `/diag` (ex.: `http://SEU-IP:8787/diag`) no aparelho para ver quanto tempo cada arquivo leva para chegar.

## Novidades da 0.20.2: o jogo abre no celular
- **Sem página em branco:** no celular, quando o Google Fonts não respondia (por exemplo, pela rede do Tailscale), a página ficava branca. Agora o jogo abre mesmo sem as fontes, com as de reserva.
- **Erros na tela:** se algo impedir o jogo de abrir, ou uma tela falhar, aparece a mensagem com "Recarregar" e "Abrir o menu", em vez de uma página vazia.

## Novidades da 0.20.1: a Crônica testa o que entrega
- **Menos propostas recusadas:** o cronista testava a proposta no motor e o jogo ainda a recusava ao chegar. O teste agora usa as mesmas regras da entrega: confere também as consequências, os agravantes do preço e os tetos de efeito do Diretor.
- **Decretos com agravante:** um decreto que vinha com um preço mais duro era sempre recusado. Agora vale.

## Novidades da 0.20.0: o balanço do ano
- **Um balanço em janeiro:** abre sozinho e mostra o que foi decidido no ano, quem decidiu (você, um ministro do gabinete, a Comissão de Guerra, a gestão automática ou um programa), o que cada decisão custou e rendeu e um veredito: valeu, saiu caro, rendendo, cedo para dizer ou sem efeito.
- **Por que cada número mudou:** tesouro, estabilidade, legitimidade, prestígio, dívida e relações, com as causas em barras ("Estabilidade 58 → 51: lei X −4, cansaço da guerra −3, cólera −2…") e o que veio de fora, sem decisão sua.
- **Rankings comparados:** Poder, Pontuação e as dez categorias de janeiro a janeiro, com a causa que mais pesou e quem você passou ou quem passou você.
- **Anual ou semestral:** nas Configurações, e dá para não abrir sozinho. Os balanços antigos ficam no Diário › Balanços. O Conselheiro e a Crônica consultam o balanço para responder "o que deu errado em 1855?", e o cronista escreve a frase de abertura quando a IA está ligada.
- **Rankings mais claros:** as posições atualizam uma vez por ano, em janeiro, e a tela agora diz isso. O detalhe de "Seu lugar no mundo" mostra a evolução de cada categoria, com a mudança desde o primeiro ano registrado.
- **Saíram** o Jornal de Ano-Novo, as vidas comuns, os Anais e as cartas de emigrantes, junto com os efeitos do jornal no jogo. O balanço ocupa o lugar deles. As petições continuam, no Diário › Petições. Saves antigos abrem normalmente.

## Novidades da 0.19.6: onde investir
- **Todas as obras do país numa tela:** em Economia › Investimentos, "Onde investir" mostra as cinco obras que se pagam mais rápido. "Ver todas as obras" abre a lista inteira de ferrovias, indústrias, portos, minas, escolas e as demais em todas as províncias, sem ir uma a uma.
- **Ordenada por ganho:** melhor retorno (o que se paga mais rápido), maior ganho por mês ou mais barata, com filtro por tipo de obra. Cada linha tem o botão de investir e, quando falta dinheiro, o atalho do empréstimo. "Ver no mapa" mostra onde ficam as melhores.

## Novidades da 0.19.5: mapa leve de perto
- **O mapa desenha só o que está na tela.** Com zoom alto (16× ou mais), sobretudo no modo província, o mapa ficava lento porque desenhava o mundo inteiro a cada quadro. Agora desenha só o trecho visível: no teste, cada quadro ficou cerca de 4,7 vezes mais rápido de perto e duas vezes mais rápido na visão inicial.
- **Linhas d'água mais leves:** as linhas da costa ficaram iguais, com bem menos trabalho para a placa de vídeo.

## Novidades da 0.19.4: o mapa de 1840
- **O mapa virou uma folha de atlas da época:** papel, aquarela clara por país com faixa mais forte junto à fronteira, fronteiras em traço e ponto, linhas d'água na costa, paralelos e meridianos, nomes de mares, letras de gravura, escala em milhas geográficas e moldura. Os contornos são os mesmos. No tema escuro, a folha só escurece.
- **Controles que não tomam a tela:** a camada do mapa virou um ícone que abre a lista; o zoom virou uma lupa que se abre e fecha sozinha; a crise virou um botão vermelho no canto, sem cobrir os outros avisos.
- **Modo província:** ligado, aparecem os nomes das províncias e o toque escolhe a província. Desligado, ficam só os países e o toque abre o país.

## Novidades da 0.19.3: generais
- **Generais de verdade:** o exército forma generais novos a cada ano, mais em guerra e com o Estado-maior geral, e vitórias dão experiência. Antes só existiam os generais históricos de 1840, que morriam sem substitutos.
- **Um general por teatro:** cada teatro mostra quem comanda os seus homens, com a competência e o efeito na força (sem general, −5%; militar 6, +15%). Toque para escolher outro ou deixar com o ministro da Guerra.
- **A força explicada:** cada teatro diz quanto falta para avançar atacando. "Por quê" abre a conta inteira dos dois lados: homens, qualidade, general, suprimento, moral, terreno, fortalezas e postura.

## Novidades da 0.19.2: paz geral com termos
- **A paz geral deixa de ser sempre branca.** O ministro monta os termos pelo que o lado inimigo cede no total (o líder assina por todos), começando pelo líder inimigo, que tem o objetivo da guerra. Antes, cada inimigo só recebia os termos que aceitaria sozinho, e quem não cedia nada sozinho ficava com paz branca.
- **Termos de cada inimigo na própria paz geral:** cada inimigo abre os termos dele, com marcar, desmarcar e "Adicionar termo", sem sair da proposta geral. A dica mostra quanto o lado cede no total.

## Novidades da 0.19.1: rota por aliados e liderança da guerra
- **Tropas por terra através dos aliados:** um teatro passa a ser alcançável pelo território que o seu lado controla (o país de um aliado é estrada), até 25 províncias. Antes, sem fronteira própria nem porto amigo na região, como no Tibete sem litoral, não havia como mandar ninguém.
- **O motivo à vista:** quando o "+" não funciona, a linha embaixo diz por quê, inclusive quando o teatro está fora de alcance. A Comissão de Guerra recebe quais teatros você alcança e, quando erra, a recusa vem com o nome do teatro e o motivo, não com um código.
- **Líder da guerra:** a aba Lados marca quem lidera cada lado, e é ele quem faz a paz geral. Quem lidera pode passar a liderança a um aliado. Uma dependência atacada passa a liderança ao suserano assim que ele entra na guerra; numa guerra que a dependência começou, a liderança fica com ela.

## Novidades da 0.19.0: IA que trabalha enquanto você sai, lupa do processo, nova tela inicial e paz mais firme
- **A Crônica não depende mais de você esperar.** O pedido vira uma tarefa no servidor, com a mensagem marcada como pendente. Pode sair da tela ou do app: quando a resposta chega, um aviso ("O cronista respondeu · Abrir") leva de volta à sessão. Se falhar, há "Tentar de novo".
- **Lupa do processo da IA:** em cada resposta da Crônica, da Comissão de Guerra e do Registro da IA. Mostra o pensamento, cada ferramenta chamada com a resposta, o tamanho e o tempo de cada etapa, e destaca a mais lenta.
- **Tela inicial nova:** "Novo jogo" e "Carregar jogo". Abrir o app volta direto ao último jogo. Nas configurações, "Carregar outro jogo" e "Menu inicial". Sair do app salva o que mudou, mesmo sem virar o mês.
- **Paz do cronista corrigida:** ceder regiões inteiras (Alasca, Sibéria Oriental) agora funciona, com uma operação por região, e o pagamento passa de um tesouro ao outro. Uma compra a preço justo não gera infâmia. Uma proposta que o motor recusa em parte sai inteira, com o aviso à vista.
- **Trégua de verdade:** quem assinou a paz com você não volta à guerra por chamado de aliado, coalizão de congresso ou jogada diplomática. Romper a trégua custa infâmia +20, estabilidade −10, prestígio −10 e relação −30.
- **Paz geral pelo lado:** o líder inimigo assina pelo lado inteiro, pesando o que todos cedem juntos. Quem recusaria sozinho entra a contragosto.
- **Tropas nos teatros:** o "+" e o "−" partem do que está em cada teatro, e não zeram mais quando o plano antigo passava do exército.
- **Crises:** antes de responder, cada saída mostra o que muda (províncias, tesouro, prestígio, trégua, rancor) e se o outro lado aceitaria hoje.

## Novidades da 0.18.4: comando dos teatros
- **A tática muda na hora:** ao escolher Atacar, Segurar ou Apoiar num teatro que você comanda, a escolha aparece já marcada, sem esperar o mês virar.
- **O "+" diz por que não dá:** quando não se pode pôr mais tropas num teatro, uma linha explica o motivo: seu exército inteiro já está nos teatros e a reserva é das dependências, a linha está cheia ou a frota não leva mais gente por mar.
- **Suas mudanças valem no plano:** se você mexe nas tropas e não aprova o plano trimestral, no fim do prazo vale o plano com as suas mudanças, não a proposta antiga dos ministros.
- **O prazo do plano está certo:** o plano do trimestre chega no primeiro mês do trimestre, com esse mês para decidir. Antes ele chegava um mês depois, com um prazo que já tinha passado.

## Novidades da 0.18.3: decisões de congresso recusáveis
- **Nenhuma decisão é imposta sem consentimento:** a paz branca ou com termos de um congresso precisa do aceite dos dois líderes da guerra. O primeiro consultado é quem mais perde; se ele acata, a pergunta passa ao outro. Revisões e restituições esperam quem perde as terras.
- **Recusar** traz sanções, dá casus belli a quem votou e permite uma coalizão, se as potências decidirem formá-la.
- **Consulta aos aliados:** antes de decidir, quem é obrigado sabe quais aliados entrariam na guerra. Para a IA, só esses contam na força que dissuade a coalizão.
- **Coesão:** a recusa derruba a coesão do concerto, e a guerra para impor a decisão derruba mais.

## Novidades da 0.18.2: congressos de revisão sem vingança
- **Tratado assinado vale:** quem perdeu a guerra, e os aliados dele, não convocam a revisão da paz que assinaram. As exceções são uma paz dura ou um vencedor com infâmia alta. Uma revisão que não passa custa prestígio e relação com o vencedor.
- **Voto por interesse:** os aliados do vencedor votam contra e os da vítima a favor. Rivais pesam, e quem também tomou terras teme o precedente. Os neutros só apoiam quando o vencedor cresceu demais ou a vítima perdeu muito.
- **Justiça de verdade:** uma revisão só conta como "justa" quando a anexação foi de outro povo, fora das regiões de interesse do vencedor ou com infâmia alta. Terra da cultura do vencedor não é revista.
- Na tela do concerto, quem não pode convocar vê o motivo.

## Novidades da 0.18.1: paz geral
- **Paz geral:** quem lidera o lado pode fechar a guerra com todos os inimigos numa proposta só.
  - Na aba Paz, a linha "Todos · paz geral" mostra cada inimigo com os termos dele e se aceita ou recusa. Cada um julga só o que lhe é pedido.
  - Se todos aceitam, a guerra acaba com uma assinatura; basta um recusar para ninguém assinar.
  - A paz separada com um inimigo continua disponível.

## Novidades da 0.18.0: guerra por teatros e mares, plano trimestral e paz com cada inimigo
- **Teatros:** a guerra se divide em teatros, um por região da linha de contato, no lugar das frentes por par.
  - Cada teatro tem um comando por lado, posturas (atacar, segurar, apoiar) e ±10 mil homens por toque.
  - Você pode pedir o comando ou entregar as suas tropas a quem comanda.
- **Mares:** as esquadras ficam por zona e por estreito.
  - Força = navios × qualidade × tecnologia.
  - Domínio com 1,5 vez a força do outro lado.
  - Há batalhas navais, bloqueio por porto e desembarques que abrem teatros.
- **Plano trimestral:** os ministros da Guerra e da Marinha propõem tropas por teatro e navios por mar, com previsão de 6 meses. Sem resposta até o prazo, o plano vale sozinho.
- **Comissão de Guerra (IA):** você conversa com os ministros, que consultam o motor e fecham uma proposta. O motor confere a proposta antes de você adotá-la como plano.
- **Paz com cada inimigo:**
  - Cada inimigo tem uma vontade de lutar e um "cede até N" próprios.
  - Os termos custam em proporção ao tamanho de quem perde.
  - Aliados fazem pedidos, e inimigos cansados mandam ofertas.
  - Quem não tem contato com você sai com paz branca.
  - A audiência com o enviado abre pelo rodapé.
- **Página da guerra nova:** Teatros · Mares · Plano · Comissão · Paz · Lados, com rodapé fixo (prazo do plano, ou o veredito da paz).
- **Mapa:**
  - **Lente Guerra** (tecla `w`): os lados pintados, as costas pelo domínio do mar e os teatros com nome.
  - **Ocupação:** as listras ficam na cor de quem ocupa; pretas só para rebeldes.
- **Dependências:**
  - **Vassalos no Poder do suserano:** vassalos, protetorados, principados e companhias somam exército, marinha, PIB, indústria e população ao suserano. Domínios (como o Canadá) não somam.
  - **Dever de proteção:** uma dependência ocupada pelo inimigo perde satisfação durante a guerra. Se acabar com metade ocupada ou com uma província perdida, ela guarda a mágoa por 10 anos, e a independência entra na conversa. Defendida, fica grata por 5 anos.
- **Ranking de potências:** uma lista só em ordem, com coroa e faixa nas grandes potências. Ao tocar num país, abre o detalhe de onde vem o Poder.

## Novidades da 0.17.5: contexto enxuto para a IA
- **Menos texto por chamada:** a Crônica manda metade do que mandava fora do cache (no pedido "paz com Pequim", de 35 para 19 mil caracteres); o Diretor, um terço a menos; a Sessão, um quinto a menos.
  - As listas de ids que quase não mudam (suas províncias, personagens, tratados) ficam na parte que a IA guarda em cache.
  - O menu da Crônica traz só os Estados citados, as grandes potências e os vizinhos; "Reino" ou "Estados" sozinhos não puxam mais países sem relação.
- **Consultas ao mapa no modo assinatura:** a Crônica e a Sessão perguntam ao servidor o id de um Estado ou de uma província quando precisam, em vez de receber o mapa inteiro no texto.
- **Tempo de cada chamada** registrado em `~/.map-painter/usage.jsonl` (campo `ms`).

## Novidades da 0.17.4: IA da assinatura mais rápida
- **Modo assinatura (`claude -p`):** as chamadas não pensam mais quando a função ou o modelo não pede (o Haiku pensava sempre), não recebem esforço onde o modelo não aceita, têm teto de saída e menos novas tentativas. Uma chamada pequena ao Haiku caiu de 10 para 4 segundos; as grandes, como a Crônica, ganham mais.

## Novidades da 0.17.3: revisão geral
- **Mais rápido:** cada mês do motor custa ~11% menos.
- **Calibragem:** o clero estatal e a intelligentsia tradicional no topo tiram 2% da pesquisa (eram 5%). Com isso, o vapor e as doutrinas militares voltam às datas históricas.
- **Regras que agora valem de verdade:**
  - neutralidade e isolamento impedem entrar na guerra de outro (aliança, intervenção, chamado às armas, pedido diplomático); na neutralidade, ainda dá para defender quem nos garante;
  - uma pauta derrotada só tira da mesa a exigência que ia no mesmo sentido; a espera mostrada para propor de novo é a real ("derrotada; de novo em N meses");
  - exigências, acordos e concessões ignoram opções de lei cujo requisito não foi cumprido; "Conceder" só aparece quando a pauta pode abrir;
  - a repressão automática do estado de exceção só acontece quando pode dar certo (antes somava rancor todo mês);
  - o risco de golpe do subgrupo hegemônico vale também para as conspirações da corte;
  - uma revolução vitoriosa nunca rebaixa uma lei (o sufrágio universal não cai mais);
  - favorecer um subgrupo sem dinheiro no Tesouro não acontece naquele ano, em vez de virar dívida.
- **Correções:**
  - "tarifa de NaN%" no isolamento;
  - "orçamento alto em education" na chantagem;
  - o prazo da ameaça mostra os meses certos;
  - comprar ou receber província por acordo (Cronista, diplomacia, audiência) não abre mais congresso de revisão do tratado.
- **IA mais barata e mais certeira:**
  - a audiência interna usa o modelo das audiências;
  - jornais, vidas e cenas usam o modelo de rotina;
  - o Conselheiro e a Intervenção reaproveitam o cache a cada passo;
  - a ata do gabinete pedida antes de "Avançar 12 meses" é esperada, não jogada fora;
  - o Diretor vê primeiro os seus personagens e a agenda do governo; o gabinete vê o rancor dos grupos.
- **Acessibilidade e toque:**
  - texto discreto e selos legíveis nos dois temas;
  - ⓘ, "?" e "ver mais" com área de toque maior; nenhum texto abaixo de 11 px;
  - medidores lidos pelo leitor de tela com a escala real;
  - contorno de foco na busca; Poder e Pesquisa na barra respondem ao Enter.
- **Decisões mais seguras:**
  - apagar sessão, banir, reprimir, encerrar programa e tirar da agenda pedem um segundo toque;
  - para nomear o líder de um grupo ministro, você escolhe a pasta, vê o custo e confirma;
  - o custo de Prorrogar, de um ministro da oposição e as condições da anexação ficam à vista, não só na dica;
  - tocar no selo de uma escolha de evento abre a explicação, sem escolher a opção.
- **Consistência:**
  - sinal de menos e meses escritos de um jeito só;
  - "minoria" e "cisão" escritos, não só em cor;
  - uma entrada só para negociar com o líder de um grupo;
  - opções de lei indisponíveis ficam desativadas.

## Novidades da 0.17.2: grupos legíveis e correções
- **Grupos:** cada bloco mostra o peso do grupo no país, e a lista ordena por tensão ou por peso. O nome do grupo é o do subgrupo que manda ("Oficiais de carreira" em vez de "Samurais"); sem ninguém acima de 50%, aparece o tipo e "dividido".
- **Subgrupos que pesam:** todo tipo de subgrupo traz um benefício e um custo quando hegemônico (cientistas: pesquisa +10% e gasto social +1%; banqueiros: crédito +15% e chance de pânico +10%…). Cada subgrupo mostra "Se ♛": o que muda no humor do grupo com as suas leis, na agenda e na escada se ele chegar ao topo.
- **Exigir província:** dá para exigir uma região inteira de uma vez e ver as províncias no mapa.
- **Pauta recusada:** a lei só volta em 16 meses, e a exigência do partido por ela sai da mesa.
- **Atas do gabinete:** uma proposta que você recusa não volta por 12 meses.
- **Correção:** "nível 2.2" nos desejos dos grupos agora mostra o nome da opção.

## Novidades da 0.17.1: revisão da Política viva
- **Telas como no protótipo aprovado.** Abas Governo · Partidos · Grupos · Pautas · Leis.
  - **Governo:** gabinete (desgaste e maioria), programa com os passos que faltam, exigências do partido com "Fazer", agenda e confiança de cada partido na Coroa. O Regime fica numa sanfona.
  - **Partidos:** a câmara e uma linha por partido, com coesão, postura de guerra, países e cadeiras. Dentro: cisão no ar, líder, alas, plataforma (■ hoje · ▢ querem), guerra e países, o que mudou, Negociar e Preferir/Deixar de apoiar.
  - **Grupos:** rosto do líder, ameaça ou "calmo", subgrupos, aprovação e rancor. Dentro: líder com influência, lealdade e temperamento, subgrupos com o que dão quando hegemônicos, a ameaça, por que estão com rancor, a escada e como desarmar. Nomear o líder ministro direto do cartão.
  - **Leis:** subabas Poder · Economia · Sociedade, uma linha por lei com a opção de hoje, "⛓ trava N", o selo e quem é a favor e contra.
- **Opções de lei com efeitos de verdade.** Cada opção mostra os efeitos do motor, o que trava e destrava e o humor de cada grupo (+2, −1…), com encaixe na agenda e balanço.
- **Acordo:** a vontade contra o necessário, quanto falta e a oferta mais barata que fecha, com "+ oferecer".
- **Subgrupos vivos.** A composição segue o país: indústria, alfabetização, ferrovias e tecnologia mudam quem pesa (ferro e carvão, cientistas, oficiais de carreira, pequenos proprietários). Subgrupos com rancor perdem espaço. Hegemonias trocam de mão ao longo da partida.

## Novidades da 0.17.0: Política viva
Spec em `docs/specs/0.17.0-politica-viva.md`. Tudo é regra genérica, em dados; nenhum país é especial.
- **Leis com opções.** As 14 leis viram 26 grupos de leis com opções nomeadas, em três pilares (Poder, Economia e Sociedade). Cada opção tem efeitos, pré-requisitos e quem a quer.
  - **Qualquer opção pode ser pedida:** "opções ›" abre todas, com efeitos, apoio, encaixe na agenda e balanço. O salto custa mais oposição e meses de debate.
  - **As leis travam a diplomacia:** isolamento, religião de Estado e outras opções travam ações. Elas aparecem em "Travadas por lei", com "Ver a lei". A trava vale para você, para as IAs e para o LLM.
- **Partidos vivos.** Cada partido tem plataforma própria, líder (com lealdade e temperamento), ala dura, coesão e disciplina.
  - **Mudam com o tempo:** cisões, fusões e trocas de líder acontecem, e o seu próprio partido pode dizer não.
  - **Na Câmara:** a coesão aparece com a marca da cisão; "Por dentro" mostra a plataforma e o que mudou.
- **Governo que pesa.** O partido líder tem programa, e o alinhamento a ele dá ±5% de eficiência.
  - **Linha militar e econômica:** o programa também define a linha militar (mobilização, cansaço de guerra) e a econômica.
  - **Afinidades:** o partido tem afinidades com outros países, que podem bloquear uma guerra ou uma aliança.
  - **Exigências com prazo:** o parceiro de gabinete cobra, e pode ameaçar sair.
  - **Nova aba Governo:** traz o programa e a agenda do governo.
- **Agenda e encaixe.** O governo tem uma agenda de pautas com peso. Grupos, partidos, leis e escolhas de evento mostram o selo "agenda ✓/✕" e um balanço (vantajoso, neutro ou desvantajoso). Na agenda, dá para fixar ou tirar pautas.
- **Rancor e retaliação.** Cada grupo tem rancor, com as queixas datadas, e uma escada própria de retaliação: greve, insubordinação, revolta, até o pronunciamento militar.
  - **Ameaças:** cada degrau começa como ameaça com prazo, nos Alertas.
  - **Saídas:** conceder, comprar, reprimir ou negociar, cada uma com o efeito mostrado antes.
- **Acordos sem IA.** Com um partido ou grupo, o acordo se monta num cardápio fixo: aceita quando a soma das partes passa do limiar, sem sorteio. Promessas quebradas custam credibilidade.
- **Eventos internos.** Moção de desconfiança (com a votação prevista por partido e ala), chantagem do parceiro, cisão anunciada, greves e motins, atentado e escândalo de ministro. Há também 50 eventos novos de política interna.
- **Subgrupos e rostos.** Os grupos se dividem em subgrupos (religiões, culturas, posse da terra, oficiais, setores, imprensa).
  - **Hegemonia:** quem passa de 50% é hegemônico (♛) e traz um benefício e um custo.
  - **Rostos:** cada grupo tem um líder com retrato.
  - **Interior:** na ficha do ministro do Interior, dá para favorecer um subgrupo, a um custo anual.
- **As IAs jogam a mesma política.** Plataformas, cisões e subgrupos valem para elas também. Com leis restritivas, a IA proíbe partidos e troca o partido apoiado depois de anos de desgaste. A aba Política de um país estrangeiro mostra tudo isso para leitura.
- **Diretor e audiências:** recebem o rancor, as ameaças, a coesão e os subgrupos, e podem criar e mexer em subgrupos.
- **Correções:** três somas que dependiam da ordem das chaves do save podiam fazer a partida divergir depois de carregada; agora não dependem mais.

## Novidades da 0.16.0: Imersão
Spec em `docs/specs/0.16.0-imersao.md`. O motor decide tudo (quem casa, o que vira notícia, o que acontece a cada pessoa); o cronista só escreve. Sem IA, saem textos-modelo.
- **Corte.** Nova aba no painel do seu país: o governante, a estima pública e, nas monarquias, a família.
  - **Estima pública:** um número de 0 a 100 que anda um ponto por mês rumo à soma das partes: o governo, o cansaço de guerra, a família, a falta de herdeiro direto, a pobreza, as epidemias e a fome, a idade e a saúde, e marcas que se apagam (agenda, escândalos, jornais, nascimentos, lutos, guerras ganhas ou perdidas). Estima alta dá legitimidade; baixa tira e fortalece republicanos (ou restauradores). Ela também pesa na aprovação dos grupos e nas eleições de uma república.
  - **Família:** cônjuge, filhos, irmãos, pais e o herdeiro, com as casas históricas onde se conhecem (Espanha, França, Rússia, Prússia, Áustria, Reino Unido e outras) e geradas nas demais grandes e médias potências. A sucessão segue a regra da casa.
  - **Laços:** um parente casado em outra casa reinante soma relação com aquele país.
  - **Casamentos:** quem está em idade de casar recebe pretendentes, com os efeitos de cada escolha.
  - **Agenda pública:** uma ação por trimestre (viagem a uma região, hospitais, retiro, baile, revista às tropas, esmolas). Durante a viagem, as audiências ficam fechadas.
  - **Escândalos:** abafar, negar ou admitir, cada um com seu preço e o risco de vazar depois.
- **Jornal.** Uma edição de Ano-Novo, com notificação nos Alertas, sobre o ano que passou.
  - **Três jornais:** o do governo, o da oposição e o radical, tirados dos partidos e movimentos do país. A censura e a lei de imprensa decidem quem circula; um jornal apreendido sai só com a manchete.
  - **Fatos:** o motor escolhe os fatos do ano pelo tamanho da mudança; cada jornal conta do seu jeito. "Fatos do motor nesta edição" mostra a lista.
  - **Efeito:** por 12 meses, a imprensa mexe na opinião, na inclinação dos grupos pelos partidos, nos votos da câmara e na estima.
- **Vidas comuns.** Três pessoas do seu país (uma pobre, uma do meio, uma de fora), cada uma com um capítulo em janeiro: alistamento, emigração, fábrica, casamento, filhos, doença, desemprego. Quando uma vida termina, outra da mesma província toma o lugar.
- **Petições e cartas.** Grupos insatisfeitos, regiões inquietas e a alta da pobreza mandam petições, que aparecem nos Alertas: atender, receber em audiência, mandar à câmara ou arquivar (o prazo vencido conta como arquivar). Cartas de emigrantes ao país de origem puxam mais (ou menos) gente na mesma rota.
- **Cenas ilustradas.** Nos grandes momentos (guerra, paz, queda do regime, coroação, bodas, luto, unificação, primeiro trem, epidemia), uma gravura com um texto curto. Dá para desligar nas Configurações.
- **Diário:** abre em Jornal, Cartas e Vidas, antes dos Anais.
- **Correções da Crônica:** o "novo" só aparece quando o cronista respondeu algo que você ainda não leu; o "Desde a última conversa" só vem quando você escreve de novo num mês seguinte; "Apagar" agora apaga de fato; e uma sessão sem mensagem não fica guardada.

## Novidades da 0.15.0: Crônica, aliados e imigração com propósito
Specs em `docs/specs/0.15.0-cronica.md`, `docs/specs/0.15.0-anexacao-e-chamado.md` e `docs/specs/0.15.0-imigracao-com-proposito.md`.
- **Crônica.** A Intervenção virou a Crônica, no lugar de Administração na barra de baixo. É uma conversa com o cronista, autor da história: peça uma cena, um rumo ou um capricho, sobre o seu país ou qualquer outro.
  - **Forma da proposta:** o cronista escolhe sozinho entre decreto, empurrão, ordem ou programa da Administração. Não há mais a escolha Empurrão/Decreto.
  - **Testado no motor:** ele testa cada proposta antes de propor. O que o motor recusa ele refaz, ou deixa de fora e diz por quê.
  - **Ação e reação:** quem ganha paga, e o motor calcula o preço sozinho. Terra tomada custa a infâmia de uma conquista e deixa revanchismo em quem perdeu. As potências com interesse no continente esfriam com quem ganhou e, se o ganho for grande, formam uma coalizão com motivo de guerra. Dinheiro, exército ou tecnologia caídos do céu custam estabilidade, e mudar regime ou leis por decreto custa legitimidade. O preço não se desmarca.
  - **Cartão:** mostra as bandeiras, os números de antes → depois e o preço, com os botões Aplicar, Ajustar e Recusar. Em Ajustar, você desmarca itens e o preço é recalculado.
  - **Sessões:** ficam guardadas no save da campanha, fora do estado do jogo. Ao voltar a uma, ela abre com "Desde a última conversa": o que foi aplicado, os números que mudaram e os programas em curso. Uma sessão nova sugere três pedidos tirados do momento.
  - **O que saiu:** a Sessão de governo, a aba Manual e a sugestão de melhorias ao jogo. A Administração (ministros, atas, programas) continua no painel do país.
  - **Anais:** o capítulo anual do Diário agora se chama Anais.
- **Chamado aos aliados.** Aliados, pactos defensivos, garantias, confederações e pactos de bloco não entram mais sozinhos na guerra: precisam ser chamados.
  - **Quando chamar:** na declaração de guerra (marque quem chamar) ou depois, na aba Lados da guerra. A barra mostra o item **Aliados** quando há quem chamar.
  - **Vontade:** cada aliado pesa o chamado por partes, e a previsão mostrada é a decisão. As partes são a obrigação do tratado, a relação, o inimigo, as chances, o alcance, o medo de um vizinho muito mais forte, o cansaço de guerras recentes, os favores, o povo belicoso ou pacifista, quanto vale manter a aliança e uma promessa.
  - **Recusa:** numa guerra defensiva, recusar desfaz a aliança e custa prestígio. Numa ofensiva, só esfria a relação. Quem recusou só pode ser chamado de novo depois de 12 meses.
  - **Promessa:** numa audiência, dá para negociar uma promessa de entrar na guerra contra um país. Ela empurra a vontade, e recusar depois rompe a promessa.
  - **A IA:** chama todos que viriam quando é atacada. Quando ataca, só chama se não for claramente mais forte. Na medição até 1880, as guerras ficaram menores (média de participantes por guerra de 7,5 para 5,6).
- **Anexação numa crise.** Um país só aceita ser anexado inteiro se tiver cultura próxima de quem exige e estiver ameaçado por um terceiro (uma guerra, ou um vizinho hostil bem mais forte). A força de quem exige nunca basta. A tela da exigência mostra as duas condições.
- **Imigração com propósito.** Cada região-foco e cada tratado de imigração ganham um propósito:
  - **Povoamento:** famílias que ficam.
  - **Mão de obra:** contratados que vão para onde há **falta de braços** (minas, indústria, recursos ricos com pouca gente). Parte volta para casa ao fim de contratos de 5 anos; eles têm menos filhos e mais tensão, e mandam remessas para o país de origem.
  - **Técnicos:** poucos e caros, aumentam a pesquisa e a produtividade.

  A falta de braços aparece no painel da província e em População › Políticas. Ao propor um tratado, a resposta do outro país muda com o propósito: Técnicos é difícil de conseguir.
- **Correção:** a ata do conselho agora explica "ficou para depois" com o tesouro, a reserva e o que sobra.

## Novidades da 0.14.0: Regiões e continentes
Spec em `docs/specs/0.14.0-regioes-e-continentes.md`.
- **Regiões.** As províncias se agrupam em 394 regiões dentro dos países: Andaluzia, Norte da Espanha, Sul do Brasil, Nordeste, Terras Negras, Transbaikália… O painel da província mostra a região e o continente. A nova lente **Regiões** (tecla G) pinta cada uma de uma cor.
- **Paz por região.** Na mesa de paz, peça uma região inteira: entram todas as províncias dela que o inimigo tem (as que você não consegue manter ficam de fora, com o motivo). Província por província continua valendo.
- **Ordens por região.** Na Sessão de governo, a IA pode agir sobre uma região inteira ("acalmar o Sul"), província por província, até 12.
- **Continentes como regiões de interesse.** Europa, Ásia, América do Norte, América do Sul, África e Oceania substituem as 37 regiões antigas: interesse, congressos, concertos (agora 6) e colonização. Uma guerra na Ásia chama ao congresso quem tem terra ou interesse alto na Ásia. Na medição até 1880, os congressos de paz quase dobraram na média.
- **Preferência de imigração por países.** Em vez de "europeia ou não", cada país escolhe até 5 países de origem preferidos (ou deixa a imigração aberta). O padrão vem dos laços de língua, fé e antiga metrópole: o Brasil começa com Portugal, França, Espanha, Duas Sicílias e México. Muda-se em População › Políticas.
- **Focos por região.** O foco de imigração agora é uma região inteira (até 2): todas as províncias dela recebem primeiro quem chega.
- **Tratado de imigração.** Na Diplomacia de um país (Ações › Tratado de imigração), escolha a região de destino. Você paga um subsídio por mês; os emigrantes dele vêm para a região, e os mais pobres partem mais. A IA também propõe tratados, inclusive a você. A aba População lista os tratados e quantos chegaram por eles.
- **Saves antigos** abrem com os interesses, o regime colonial e os concertos convertidos para continentes, e os focos convertidos para as suas regiões.

## Novidades da 0.13.0: Imigração com política
Spec em `docs/specs/0.13.0-imigracao-com-politica.md`.
- **Preferência de imigração.** Cada país prefere imigrantes europeus, do mesmo povo ou nenhum (aberta). O Brasil, a Argentina, os Estados Unidos e os demais países das Américas de povo europeu começam com a europeia, como no branqueamento e nas leis de exclusão. Um país atrai mais os preferidos e muito menos os outros. Muda-se em População › Políticas, uma vez a cada dois anos.
- **Focos de imigração.** Até 3 províncias suas recebem antes quem chega, como o Sul do Brasil. O país com foco atrai um pouco mais, e cada foco custa 1% da receita por mês ("imigração subsidiada"). Marca-se no painel da província ou na aba População.
- **Chegadas espalhadas.** Os imigrantes de cada origem se dividem entre 5 províncias, e nenhuma recebe mais que 2,5% da sua população por ano; o resto segue para as outras.
- **Tensão.** Com mais de 35% de imigrantes, a agitação da província sobe. Onde os imigrantes são maioria, eles assimilam mais devagar, e o painel de notícias avisa quando uma província sua chega lá.
- **Emigração mais realista.** Cartas de quem já foi e passagens baratas fazem as regiões alfabetizadas emigrarem mais, e a pobreza expulsa mais cedo. Numa partida de teste até 1880, 65% dos imigrantes nas Américas eram europeus (antes, 13%), e nenhuma província americana passou de 32% de imigrantes.

## Novidades da 0.12.3: A IA enxerga as províncias
- **"China" é o Império Qing.** A Intervenção, a Sessão e as ferramentas da IA reconhecem os nomes comuns dos países (China, Inglaterra, Turquia, Coreia, Holanda…), não só o nome oficial.
- **As províncias chegam à IA.** O pedido à Intervenção leva primeiro os países citados e as províncias deles; antes, a lista era cortada antes de chegar a elas.
- **Nova ferramenta `provincias`.** A IA pode listar todas as províncias de um país, por cultura ou região, para dividir um império, redigir uma paz ou criar países novos.

## Novidades da 0.12.2: Ordens mais robustas
- **Menos "efeito malformado".** O motor corrige os deslizes comuns da IA numa ordem da Sessão antes de conferir: um efeito de província ou de grupo escrito dentro de `as`, uma lista de efeitos aninhada, número escrito como texto, efeito escrito como objeto.
- **A recusa diz por quê.** Quando uma ordem ainda é recusada, a mensagem aponta qual efeito falhou ("no 2º efeito (agitação em …)") e o motivo.
- **A Sessão sabe usar `as`.** O prompt explica quando um efeito vale para o dependente e quando já diz o alvo.

## Novidades da 0.12.1: Frentes aliadas
Spec em `docs/specs/0.12.1-frentes-aliadas.md`.
- **Aliados lutam juntos.** Um país em guerra entra na frente de um aliado: por terra, quando tem fronteira com ele; por mar, quando a frota alcança um porto dele. Antes, o Japão aliado da Coreia contra a China não lutava em lugar nenhum, porque não tinha fronteira com a China nem frota para desembarcar. Agora atravessa para a Coreia e luta na frente dela.
- **Quem está em cada frente.** A frente mostra os aliados e quantos mil cada um mandou; a dica da força separa as tropas do dono da frente e as dos aliados. As baixas se dividem pela parte de cada um.
- **Você decide quanto manda.** Na frente de um aliado, o controle de peso vale como nas suas; a postura é do aliado que comanda a frente. Por mar, vai o que a frota carrega; se você não lidera o lado, a opção "Expedições além-mar" vale também aqui.
- **Uma frente comporta um limite.** Cada lado cabe até 50 mil soldados por província na linha (mais com ferrovias). Um império com um exército enorme e uma frente curta não põe mais tudo nela: o excesso vai para as outras frentes ou fica na reserva, sem lutar nem sofrer baixas.

## Novidades da 0.12.0: A Sessão de governo
Spec em `docs/specs/0.12.0-sessao-de-governo.md`.
- **O Conselheiro vira Administração.** O botão da barra de baixo (e do canto, no computador) abre a aba Administração, com o botão **Sessão** no topo. O painel lateral do Conselheiro saiu.
- **A Sessão de governo.** Uma conversa com o governo, em tela cheia no celular: o chefe de governo preside e responde a pasta do assunto. Cada resposta traz até 3 cartões: **conselho** (uma ação do jogo, como o Conselheiro fazia), **ação** (uma ordem que acontece agora) ou **programa** (uma ordem repetida todo mês, de 6 meses a 20 anos).
- **Ordens livres, com limites.** Converter um povo, assentar colonos, mandar tropas a um vassalo, trocar o governo dele, estimular uma lei num dependente: a IA escreve a ordem com os efeitos do jogo, e o motor confere onde cada efeito cai e quem manda lá. Vassalo e protetorado aceitam quase tudo; principado protegido e companhia, só províncias e tropas; domínio, só pautas. Guerra, fronteiras e mortes nunca são ordens.
- **Antes do clique, a prévia.** Cada ordem mostra o que muda, o custo, quanto do pedido o Estado consegue (pela capacidade e pelo degrau do dependente) e quem reage: agitação, movimentos, o clero, a satisfação do dependente, infâmia e relações, legitimidade.
- **Programas em curso.** Até 3, na aba Administração, com meses restantes, custo por mês, o acumulado ("cultura turca em Alexandria: 2% → 9%"), Pausar, Retomar e Encerrar. Sem dinheiro, o programa pausa; se o alvo sai do seu alcance, termina. A ata do conselho presta contas deles.
- **Novos efeitos.** Colonos (gente da sua cultura sai das suas províncias e chega como colona, sem criar população), guarnição num dependente (custa o soldo, acalma as províncias, reduz a chance de levante e pesa na satisfação) e gestos ao dependente.
- **A IA espera mais.** O Diretor, a crônica, a ata e a Sessão têm 180 s por chamada (eram 60 s), o que tirava muitos eventos do Diretor.
- **"Gerado sem IA" diz por quê.** O evento de reserva diz se o Diretor não respondeu a tempo, se a proposta foi recusada, se o servidor caiu, se você seguiu sem esperar ou se a IA está desligada; o "Por que agora" diz o mesmo.

## Novidades da 0.11.0: Pautas debatidas e o fim do capital político
Spec em `docs/specs/0.11.0-pautas-e-fim-do-capital.md` (e `docs/specs/0.10.2-ata-tecnologia-e-pib.md`).
- **Leis passam por pauta.** Propor uma lei abre uma pauta na câmara (ou na corte, nas monarquias absolutas): o debate dura de 3 a 9 meses, e os votos mudam mês a mês com o humor dos grupos, os movimentos e as campanhas. No fim, você sanciona ou veta; se cair, aceita ou impõe por decreto (fora dos regimes parlamentares). No máximo duas pautas ao mesmo tempo. Nova subaba **Política › Pautas**, com o placar, o que mudou no mês, quem vota como e por quê.
- **Campanha.** Discursos e imprensa oficial, cargos e favores para um partido, pressão da Coroa, ou apoiar um movimento. Cada uma mostra antes para onde o placar vai. Os grupos fazem campanha sozinhos.
- **Pautas novas pela IA.** Peça à Intervenção ou ao Conselheiro o que as leis não cobrem ("abolir os daimiôs", "reforma agrária"): a IA escreve a pauta com os efeitos e a posição de cada grupo, e o motor confere os limites. Emendas (como indenizar os proprietários) mudam votos. O Diretor também traz pautas da oposição.
- **Sem capital político.** As iniciativas por ano e o capital acabaram. Cada ação custa algo concreto (legitimidade, estabilidade, humor, confiança) e tem espera própria. Saves antigos carregam normalmente.
- **Apoiar um movimento.** Novo botão em Movimentos: o governo financia um movimento do país (força e tendência sobem, radicalismo cai), com o efeito na legitimidade e nos grupos opostos; também conta como campanha nas pautas que ele quer.
- **A ata inteira.** Toda ata do conselho tem uma linha para cada ministro, com o parecer de quem não tem pauta. O que a reserva do tesouro cortou aparece em "Ficou para depois", com "Aprovar mesmo assim".
- **Tecnologia que se entende.** Tocar numa tecnologia mostra o que ela muda no seu país hoje (PIB, receita, exército, frota, estabilidade, teto de indústria, custo das obras…) e por que importa agora. "A seguir" mostra o maior ganho de cada ramo.
- **Tecnologias do PIB corrigidas.** Os ganhos de produtividade da agricultura, da extração e da indústria agora vêm de tecnologias que existem na árvore.
- **Mapa de cultura e religião com minorias.** A cultura em foco aparece também onde é minoria, em cor mais clara; a dica diz a parcela, e a legenda lista as culturas da província tocada.
- **Rankings com histórico para a IA.** O Conselheiro, a audiência e a Intervenção consultam os rankings ano a ano; o Diretor vê a tendência de dez anos.
- **Sem ids internos no texto.** O Conselheiro e a caixa "Fora do jogo" não mostram mais ids de movimento (como "JAP.liberal_55_1067").

## Novidades da 0.10.1: Recursos, mapas que respondem e IA que não cai
Spec em `docs/specs/0.10.1-recursos-mapas-e-ia.md`.
- **A IA não morre quando você troca de app.** Antes, mudar de app no celular cortava a conversa ("A conversa falhou") e a resposta se perdia. Agora o servidor guarda a resposta, e o jogo a busca quando você volta ("Retomando a resposta da IA…"). Isso também não acende mais "A IA caiu".
- **Mapas que respondem ao toque.** Em Cultura e Religião, tocar numa província destaca todas as que têm a mesma cultura (ou religião). Em Diplomacia, Interesses, Rivalidades e Alcance naval, o mapa mostra as relações, os interesses, os rivais e o alcance do país tocado. A legenda diz de quem é o mapa.
- **Tecnologia relativa.** O mapa de tecnologia vai do mais atrasado ao mais avançado do momento, com o líder na cor forte. A dica diz quanto cada país vale perto do líder.
- **PIB que se compara.** Nova subaba **Economia › PIB**: crescimento em 1 ano, em 10 anos e desde o começo; gráfico contra rivais, vizinhos de ranking, grandes potências ou qualquer país, em escala que mostra o ritmo como inclinação.
- **Recursos com ícones e de onde vêm.** Cada bem tem ícone. Tocar num bem do mercado mostra as suas províncias que o produzem, os maiores produtores e exportadores, o preço e o que fazer quando falta. A província mostra o que produz.
- **Abrir minas.** Nova obra em províncias com minério (carvão, ferro, salitre; borracha a partir de 1880): até 3 níveis, +20% de extração cada, com o botão no painel da província e na lista do bem.

## Novidades da 0.10.0: Diplomacia e mundo
Spec em `docs/specs/0.10.0-diplomacia-e-mundo.md`.
- **Diplomacia com vínculo.** Só se faz diplomacia séria com quem tem interesse em comum, vizinhança ou laços; a distância pesa menos com o telégrafo e o vapor. Casamentos dinásticos, isolamento que fecha a porta, acesso militar e união aduaneira só com geografia. A lista de ações mostra o que é possível e por quê.
- **Rivais declarados.** Até três para uma grande potência (dois para uma secundária, um para as demais), de poder comparável. Vencer um rival vale mais prestígio; o inimigo do meu inimigo aproxima. A IA declara os seus.
- **Crises antes da guerra.** Uma exigência abre uma escada (exigência, ultimato, mobilização, guerra), com apoiadores, balança de forças, compromisso e o preço de recuar. A crise oriental, os incidentes de fronteira, as sucessões e as disputas coloniais entram na mesma escada.
- **Opinião pública e imprensa.** Um eixo de pacifista a belicista move o cansaço, as crises e os gabinetes; campanha de imprensa e censura; com alfabetização alta, a imprensa sensacionalista pede vingança e pode abrir uma crise.
- **Tratados com prazo e cláusulas**, inclusive secretas, que podem vazar.
- **PIB, setores e mercados.** Agricultura, extração, indústria e serviços; a receita vem do PIB; bens com preço mundial, escassez, comércio, fundo de investimento privado, Leis do Trigo, estações de carvão e o ópio. A tela do PIB mostra os setores, o mercado de cada bem e o fundo.
- **Rankings.** Dez categorias, o Poder (que decide quem é grande potência) e a Pontuação; "Seu lugar" no resumo do país e a evolução contra dois rivais.
- **Ásia e colônias.** Tratados desiguais (portos de tratado, extraterritorialidade, teto de tarifa, indenização), nação mais favorecida e revisão. As posses coloniais ganham regime (indireto ou direto), extração (branda, normal ou dura), revolta e escândalo humanitário.
- **Guerra e paz punitivas.** Devastar o território ocupado (com saque, infâmia e justificativa), reconstruir até o pico mais barato; termos de paz que limitam exército, marinha, fronteira e cobram reparações por 10 a 20 anos; rearmamento em segredo e revanchismo.
- **Audiência de paz.** A minuta do tratado se negocia com o enviado inimigo: ele monta a minuta com as ferramentas do motor, a conversa move a disposição em até 5 pontos de placar, e quem decide é o motor. Sem IA, a mesma minuta funciona.
- **Gabinete.** Quinto ministério (Exterior) e pastas novas: relações, rivais, crises, congressos, imprensa, comércio, indústria, carvão, devastação, limitações e colônias. Diretrizes novas: evitar a guerra, não ceder, livre-comércio, proteger a indústria, abrir mercados.
- **IA mais rápida.** O laço de ferramentas roda no navegador, os prompts ficaram enxutos e o registro da IA mede tempo e tokens por função.
- **Conteúdo novo:** a Guerra do Ópio como crise, Suez, o levante de 1857, o relatório sobre a extração colonial, a Guerra Civil americana e a fome do algodão.
- **Equilíbrio** (autorun final, 5 sementes, contra a 0.9.2): guerras +18%, alianças em 1914 −1%, população de 1914 −3%, renda do mundo −9%, congressos +6%; 82% das crises terminam sem guerra. A partida ficou mais lenta por turno (PIB por província e mercados todo mês). O relatório está na spec, § 9.5.4, e os desvios aceitos em `docs/DECISIONS.md`.

## Novidades da 0.9.2
- **O caminho da ambição no painel da ambição.** "Para chegar lá" (as leis, as obras, as tecnologias e as alianças que a ambição pede, com o número de hoje e o botão para a tela que resolve) aparecia só na aba Ascensão. Agora abre o painel da ambição, acima dos marcos.
- **"Como avançar" legível.** Condições como "o Japão sair do isolamento" apareciam como "Não: flag". Agora dizem o que é preciso e, no caso do sakoku, trazem o botão "Abrir o país" com o custo.

## Novidades da 0.9.1
- **Modais por cima de tudo.** No celular, a ficha do ministro e outras janelas abertas de dentro do painel do país ficavam por baixo da faixa do país e da barra de baixo: sem o cabeçalho (e o botão de fechar) e sem as últimas linhas. Agora cobrem a tela inteira e rolam até o fim.
- **Bandeira do Japão.** O Japão mostra o disco vermelho em campo branco, em vez da bandeira composta.

## Novidades da 0.9.0: População
Spec em `docs/specs/0.9.0-populacao.md`.
- **A população segue a história.** Antes, todo país crescia por uma regra fixa e o mundo chegava a 1914 com 2,3 bilhões, a China com 785 milhões e os EUA com 35. Agora:
  - nascimentos e mortes, com partes à vista: a escola e a indústria baixam a natalidade; o desenvolvimento e as quatro tecnologias de saúde baixam a mortalidade; guerra, ocupação e pobreza a sobem;
  - a terra tem limite: onde já vive gente demais para o desenvolvimento, a pobreza sobe e a população para;
  - nas sementes de teste, o mundo chega a 1914 com 1,8 bilhão, a China com ~480 milhões, a França com 40, os EUA com 86, o Brasil com 23 e a Argentina com 9.
- **Pobreza (0 a 100, por província).** Sobe com o campo sem terra, impostos altos, guerra, ocupação e dívida pesada; desce com indústria, ferrovia, leis trabalhistas e socorro aos pobres. Acima de 40, mata mais, expulsa gente, agita a província, fortalece os socialistas e rende menos.
- **Emigração e imigração.** Todo ano, os pobres, os agitados e as minorias perseguidas partem para os destinos que mais atraem: salário, terra livre, clima, língua, fé, laços de império, distância (que encolhe com o vapor) e a lei de imigração de lá. Uns 35 milhões de europeus cruzam para as Américas e a Oceania até 1914.
  - Quem chega fica como parcela da sua cultura e assimila com o tempo (mais rápido com escola, tolerância e cultura aceita). As minorias históricas não mudam.
  - Dentro do país, o campo pobre vai para as cidades industriais (êxodo rural).
- **Leis novas:** Imigração (fechada, seletiva, aberta) e Emigração (restrita, livre), com níveis, votos e ideais dos grupos. A emigração restrita segura braços e recrutas, mas a pobreza que fica vira agitação.
- **Socorro aos pobres:** um programa com custo mensal mostrado antes do clique; tira 8 da pobreza onde ela passa de 30 e dá legitimidade. O ministro de Estado pode propô-lo no conselho.
- **Choques de época:** a cólera (1848, 1854, 1866, 1892), a Grande Fome irlandesa, a devastação do Yangtzé depois dos Taiping, as revoltas muçulmanas na China, a Grande Fome do Norte (1876) e as corridas do ouro da Califórnia e de Vitória.
- **A aba População** (depois de Militar): população, crescimento e posição no mundo, gráfico de 30 anos com os choques, de onde vem a mudança, pobreza com as partes e a lista por província, para onde vão e de onde vêm (com o porquê), quem é o povo e as políticas. A província mostra a sua pobreza e as minorias imigrantes.
- **Diretor e audiência:** o Diretor vê o crescimento, a pobreza e os fluxos do jogador; a consulta do mapa da audiência mostra população e pobreza, e quantos emigrantes seus um país recebeu.
- **Equilíbrio:** produção e recrutas por habitante foram recalibrados. Contra a 0.8.2: receita mundial +4%, exércitos das 5 maiores −3%, agitação igual, partida 5% mais lenta.
- Saves da 0.8.x abrem com as leis novas e a pobreza no alvo; o histórico demográfico começa no primeiro janeiro.

## Novidades da 0.8.2
- **Dicas legíveis no tema escuro.** A dica (ⓘ) tinha fundo claro no tema escuro, com o verde e o vermelho de ganhos e perdas quase invisíveis. Agora ela usa o papel do tema, com borda, e as cores certas para cada tema (contraste medido: 6:1 e 4:1).
- **Prioridades do orçamento:** a dica mostra cada ganho (▲) e cada perda (▼) numa linha.

## Novidades da 0.8.1
- **Nenhuma tela rola de lado.** No celular, o Gabinete, a ficha do ministro e outras telas rolavam de lado, ou mostravam uma barra horizontal que não movia nada. Agora só rolam de lado a faixa de abas, as fileiras de chips e as tabelas largas. Um teste percorre 49 telas a 390 px (abas, subabas, sanfonas abertas, modais, província, Estado estrangeiro e guerra).
- **Audiência e Diplomacia no topo.** No painel de outro Estado, "Audiência" e "Ações diplomáticas" ficam no cabeçalho, e não mais no fim da rolagem. Na província de outro país, "Ver o Estado" e "Diplomacia" também.
- **Um nome por pessoa.** Um ministro gerado podia nascer com o nome de alguém vivo e parecer o mesmo homem em duas pastas. Agora isso não acontece, e um save antigo com nomes repetidos é corrigido ao carregar.

## Novidades da 0.8.0
Spec em `docs/specs/0.8.0-gabinete-e-kit.md`.
- **Corte e Gabinete.** A aba de personagens virou "Corte e Gabinete" e está em 2º lugar.
  - Quatro ministros: Guerra, Estado, Marinha e Finanças. Cada um tem retrato, partido, competência, lealdade e convicção. Troque um ministro pela ficha; quem sai leva a confiança do partido junto.
  - Cada pasta tem autonomia: o ministro decide, pede permissão ou só recomenda. As pastas comandam a gestão automática que já existia (frentes, orçamento, política).
  - O conselho de ministros se reúne a cada 3 ou 6 meses. A ata chega como acontecimento do mês: o que foi feito, o que pede permissão, o que é recomendado e as disputas para você arbitrar. O que ficar sem decisão até o fim do mês cai.
  - Com IA, a ata é escrita pelo LLM, que pesa tesouro, reserva, guerras e diretrizes e pode não decidir nada quando não vale a pena. Sem IA, os ministros decidem pela competência e pela convicção. O motor confere cada decisão.
  - Os ministros não endividam o Estado: só gastam acima da reserva (3 meses de despesa) se você ligar "O gabinete pode endividar o Estado".
  - Diretrizes: diga ao gabinete para onde olhar (vencer um Estado, pacificar uma província, conter um movimento, equilibrar o orçamento, expandir a frota, industrializar, reformar uma lei). Sem diretriz, ele segue a ambição.
  - Nenhum ministro declara guerra nem assina a paz.
- **Obras de paz.** Quartel (menos agitação, mais recrutas), arsenal (qualidade do exército), base naval (qualidade da frota e transporte), Guarda Civil (menos agitação, repressão mais barata) e as manobras anuais do exército, em Militar.
- **Leis explicadas.** Em Política › Leis, tocar numa lei abre todos os níveis: o que cada um ganha e perde em relação ao de hoje, quem vota e a câmara (no sufrágio), o humor dos grupos e a votação. Tudo sai das regras do motor.
- **Ambição com caminho.** A Ascensão mostra "Para chegar lá": cada passo (leis, grupos, tecnologias, alianças, obras) com o número de hoje e o botão para a tela que resolve. As 8 grandes potências de 1840 têm caminho escrito; as outras ambições derivam o seu. A IA segue o caminho só na escolha de qual lei e qual tecnologia, sem mudar o ritmo.
- **Retratos.** Ministros e chefes de Estado ganham retratos em gravura, escolhidos por cultura, sexo e cargo.
- **Telas mais leves (o kit).** O bloco mostra o essencial; o texto vai para o ⓘ e o detalhe para a modal.
  - A guerra virou uma página com Resumo · Frentes · Paz · Lados; as frentes em sanfona e "Propor" e "Paz branca" fixos no rodapé. Em Militar, cada guerra é uma linha.
  - Subabas em Economia (Orçamento · Dívida · Investimentos), na Diplomacia de um Estado (Relação · Ações · Guerra) e na Província (Resumo · Investir).
  - Em Política, o que pede decisão vem primeiro; na Câmara, as ações vêm sob o hemiciclo e os partidos em sanfona; os movimentos em sanfona.
- **Equilíbrio.** Autorun de 30 anos, 3 sementes, 0.8.0 contra 0.7.0: força das 5 maiores potências +2,4%, guerras −2%, reformas da IA +2%, agitação média +0,4, dívida média das grandes potências −1%, exércitos +8%. Conspirações e vetos da IA continuam acontecendo como antes: o caminho da ambição só reordena as leis que a IA já buscaria naquele ano, e o quartel rende metade do recrutamento previsto.
- Saves da 0.7.0 carregam e ganham o gabinete na carga.

## Novidades da 0.7.0
Spec em `docs/specs/0.7.0-equilibrio-e-compromissos.md`.
- **Uma China do seu tempo.** Cada Estado tem agora uma *capacidade*, que mede o quanto ele alcança do seu povo e da sua economia. Ela depende da alfabetização, da administração, da modernização e do tamanho, e as ferrovias compensam o tamanho. A capacidade pesa nos impostos, no recrutamento e na qualidade do exército. A China começa com os estandartes em declínio, enfrenta o Taiping a partir de 1850, e o Reino Unido tem a questão do ópio. Em 1870, a força chinesa fica perto da de uma grande potência europeia, e não mais acima da Europa e das Américas juntas. A capacidade aparece em Economia.
- **Rancor proporcional.** As relações agora lembram o que foi tomado, na proporção do que foi.
  - Cada termo de paz, exigência aceita, vassalagem imposta ou autonomia reduzida deixa um rancor, que dura anos.
  - Terras irredentas pesam enquanto durarem.
  - Declarar guerra sem motivo custa mais, e os aliados da vítima reagem.
  - A infâmia pesa nas relações mesmo abaixo de 50.
  - Em Diplomacia › o Estado, "Por que a relação está assim" mostra as partes. A previsão de guerra e a tela de paz mostram o rancor que fica.
- **Compromissos que valem.** Acordos de audiência, eventos e Intervenção viram regras que o jogo confere a cada ato.
  - Exemplo: "Não reduzir a autonomia do Canadá". Se você o fizer depois, paga o preço combinado, e o outro lado guarda rancor.
  - Antes de uma ação que rompe um compromisso, aparece o aviso com o preço, e é preciso confirmar.
  - A IA também é cobrada quando quebra a palavra.
  - Sem IA, entrar no império, receber um domínio e assinar um pacto de não agressão já criam os seus compromissos.
- **Ordens permanentes e orçamento automático.** Em Diplomacia › o Estado, você dá ordens que o governo cumpre sozinho: melhorar relações até uma meta, subsidiar ou ganhar influência. Em Economia, "Governo cuida do orçamento e do comércio" ajusta imposto, prioridades e tarifa, mostrando o porquê.
- **Telas.**
  - A aba Geral ficou mais enxuta: o tesouro cabe numa linha, e os tratados viraram "Laços", agrupados por tipo, com bandeiras.
  - Abas na ordem Geral, Diplomacia, Economia, Política, Militar.
  - A faixa de abas não rola mais para baixo.
  - O toque longo não seleciona mais texto.

## Novidades da 0.6.4
Spec em `docs/specs/0.6.4-pagina-do-bloco.md`.
- **A página do bloco.** Em Diplomacia › Blocos › Todos os blocos, tocar num bloco abre a página dele:
  - a força, a posição entre os blocos e de onde ela vem;
  - a coesão com as suas partes e a agenda com o porquê;
  - os membros com força e lealdade (num império, agrupados por degrau, com os direitos de cada um);
  - o que o bloco faz e as guerras dos membros;
  - como você entra: "Gerir" no seu próprio bloco, o convite num pacto, "Pedir adesão" numa liga.
- Tocar no líder ou num membro abre o painel do Estado.

## Novidades da 0.6.3
Spec em `docs/specs/0.6.3-diretor-e-guerra.md`.
- **Restaurar um governo deposto.** Depois de um golpe ou de uma revolução, você pode ir à guerra para restaurar o governo derrubado ("Restaurar o governo deposto" ao declarar guerra; o motivo é a contra-revolução). Vencendo, a paz traz de volta a forma de governo e a linha deposta, e quem deu o golpe perde o poder. A IA também faz isso.
- **O Diretor conhece os motivos de guerra.** Ele vê a lista de casus belli e de objetivos de guerra e não precisa mais adivinhar; um nome trocado (como "regime" no lugar de contra-revolução) é corrigido em vez de derrubar a proposta.
- **Recusas em português.** Um item recusado na Intervenção diz o motivo em português, sem códigos.
- **Partido sem base.** Um partido proposto sem dizer quem o apoia nasce com a base usual da sua ideologia.
- **O modo da Intervenção à vista.** A proposta diz se foi pedida como empurrão ou decreto, e trocar o modo depois oferece pedir de novo no modo novo.

## Novidades da 0.6.2
Spec em `docs/specs/0.6.2-congressos-contestaveis.md`.
- **Decisões de congresso contestáveis.** Uma decisão que tira algo de um país (devolver províncias numa revisão, os termos de uma paz imposta) espera a resposta dele por 3 meses; sem resposta, vale como acatada.
  - **Acatar:** a decisão se aplica como antes.
  - **Recusar:** sanções na hora (relações piores com quem votou a favor, mais com quem já era hostil; infâmia +10; embargo de 24 meses, com renda −5%), e quem votou a favor ganha um casus belli para impor a decisão.
  - **Coalizão:** só se forma se as potências decidirem e se a força somada delas passar a de quem recusou. Nunca vem automática, nem no mês da recusa. Se você votou a favor, é convidado ou pode declarar "Impor a decisão do Congresso de X".
  - **A guerra de execução:** vencida, a decisão é imposta; perdida, quem recusou fica com o que tinha.
  - **No congresso:** a tela avisa quem pode recusar e a chance de acatar, e depois mostra a resposta, as sanções e a coalizão.
- **Confederação é pacto.** A confederação ocupa a vaga de pacto: quem está em outro pacto não forma uma (o motivo aparece em Integrar). Ela aparece como "confederação · só defesa". Quem tinha ficado em dois pactos sai de um no mês seguinte.
- **Entrar no império ficou difícil.** Só em audiência ("Pedir audiência" na caixa de Diplomacia) e, quase sempre, com contrapartidas. Toda proposta pesa −30 de perda de soberania, e o limiar sobe com o degrau: domínio 50, protegido 60, protetorado 65, vassalo 80.
- **Correção:** na audiência "Entrar no seu império", a posição agora acompanha o degrau e o tributo.
- **Esfera sem limite de províncias.** Uma grande potência põe na esfera quem tiver influência suficiente, qualquer que seja o tamanho.

## Novidades da 0.6.1
Spec em `docs/specs/0.6.1-imperio.md`.
- **Propor entrada no império.** Em Diplomacia › o Estado, e na audiência ("Entrar no seu império"), você propõe a um país soberano entrar no seu império sem deixar de existir. Você escolhe o degrau (domínio, principado protegido, protetorado ou vassalo) e o tributo, e vê como está a resposta hoje com os motivos:
  - **a favor:** um vizinho perigoso, a sua força, relações, um tesouro em crise, cultura e religião em comum;
  - **contra:** o orgulho dele, um degrau pesado, tributo acima do usual, grandes potências que se incomodariam e a independência de vocês. As ex-colônias das Américas lembram de quem se tornaram independentes e há quantos anos.

  Recusada, nova proposta só em 12 meses. Na pauta aberta, "fazer parte do meu império" vira essa proposta, e não mais a anexação por plebiscito, que fica para a unificação nacional.
- **Como trazer alguém.** A página do Império lista os caminhos: propor entrada, domínio negociado, guerra, união pessoal e esfera. Os que não valem para você aparecem riscados, com o motivo. A página agora abre para qualquer país soberano.
- **Correção:** o súdito de um súdito pertence ao império do topo. A Companhia das Índias não tem mais um "Império Da Companhia" próprio: o vassalo dela aparece no Império Britânico, com "via Companhia das Índias". Nos nomes, "da Companhia" fica em minúscula.

## Novidades da 0.6.0
Blocos de poder, com spec e critérios de aceite em `docs/specs/0.6.0-blocos-de-poder.md`.
- **Três tipos de bloco, um de cada.** Cada país pode estar em um **império**, um **pacto** e uma **liga comercial**. As alianças continuam à parte. "Império" é só o nome do tipo: os EUA também podem ter o seu. As esferas de influência viraram o degrau mais leve do império, e as uniões aduaneiras viraram as ligas comerciais.
- **A escada do império.** Cada súdito ocupa um degrau: esfera, domínio, principado protegido, protetorado ou vassalo (a companhia comercial segue como um tipo de colônia). Cada degrau mostra o que muda (política externa, tributo, guerras) e quanto pesa no seu poder. Um domínio chamado para a sua guerra pode recusar se estiver insatisfeito.
- **Pactos com identidade.** Um pacto é **militar** (todos vêm às guerras de todos), **ideológico** (exige o mesmo regime e dá legitimidade) ou **religioso** (exige a mesma religião e dá estabilidade). Grandes potências e países entre os 12 de maior prestígio podem fundar um, com nome e convites; cada convidado mostra a chance de aceitar. A coesão do pacto aparece em partes, e abaixo de 25 os membros começam a sair. **A chamada não se propaga:** se a Espanha é aliada da França e está num pacto com a Áustria, a França não vem para as guerras da Áustria.
- **Quem vem para a guerra.** Antes de declarar guerra, você vê quem vem e por quê, e quem fica de fora com o motivo.
- **Domínio negociado.** Povos do seu território com Estado possível (Filipinas, Cuba, Catalunha, Irlanda, Canadá…) aparecem com movimento e agitação. Numa audiência com a elite local, você escolhe o degrau e o tributo e vê a chance de aceitarem e o que ganha e perde. O novo Estado nasce dentro do seu império.
- **A IA joga com os blocos.** A cada janeiro, o Diretor define a agenda de cada bloco da IA (expandir, consolidar, defender ou conter um rival) e pode fundar ou desfazer pactos. O motor confere cada decisão e aplica como modificadores. Sem IA, o próprio motor define as agendas. Os blocos que você lidera ficam com você.
- **Tudo na Intervenção.** Peça em palavras: "faça um pacto militar chamado Liga Latina entre Espanha, Sardenha e Áustria" ou "dê domínio às Filipinas". A Intervenção cria, desfaz, renomeia, muda líder, degrau, coesão e agenda de qualquer bloco.
- **Tela Blocos nova.** Uma página só, sem sub-abas: suas três vagas no alto, depois todos os blocos do mundo com filtro, força, coesão e agenda. Tocar no império ou no pacto abre a página deles.

## Novidades da 0.5.2
- **Congressos sem pegadinha.** Um congresso de revisão decide uma pergunta só: não dá mais para pôr ao lado dela uma proposta que divida os votos. Onde há alternativas (congresso de paz), o painel avisa que só uma passa e mostra quem está na frente e por quanto. Uma proposta sua pode ser retirada ("Retirar minha proposta"), e a tela não diz mais "o tratado é mantido" quando a revisão só está atrás de outra proposta.
- **A IA convoca congressos por interesse.** Cada país pesa a relação com o alvo (um inimigo vale um congresso para enfraquecê-lo; um amigo, quase nunca), a chance de aprovação (a mesma previsão de votos que você vê; com veto à vista, ninguém convoca), a estabilidade interna (um país em crise olha para dentro) e o temperamento do governante. A vítima de uma conquista agora pode pedir a revisão, e potências secundárias também convocam. Quem convoca e fracassa perde prestígio, você também; cada questão em aberto do Concerto mostra a chance de aprovação e o custo antes de convocar.
- **Restaurar as fronteiras.** No congresso, a proposta de restituição devolve de uma vez tudo o que o agressor tomou de cada vítima nos últimos 10 anos ("Restaurar as fronteiras de…", ou "…anteriores" com todas as vítimas), em vez de uma província por proposta.

## Novidades da 0.5.1
- **Decretos confiáveis.** Desfazer uma vassalagem pela Intervenção agora liberta o vassalo de fato; antes, o registro sumia e o Estado continuava "vassalo de". Novos decretos: independência (inclusive dos vassalos do início do jogo), relações entre dois Estados e saída de um Estado de uma união aduaneira sem desfazê-la. Cada decreto confere o próprio resultado: se não surtir efeito, é recusado com o motivo, em vez de passar pela metade. O Editor também deixou de mostrar códigos internos como "tr_a7".

## Novidades da 0.5.0
Revisão de todos os fluxos do jogo, com spec e critérios de aceite em `docs/specs/0.5.0-revisao-dos-fluxos.md` e protótipos em `docs/specs/0.5.0-prototipos.html`. Princípio geral: mostrar antes de dizer, com anéis, medidores, chips e minimapas no lugar de parágrafos.
- **Barra de baixo nova.** O ▶ fica sempre no mesmo lugar, à direita: toque para avançar um mês, segure para os avanços longos. O resto da barra rola com o que o momento pede: Alertas, Conselheiro, Guerra com placar, Mobilizar, Congresso, Audiências, Pesquisa, Orçamento, Diplomacia, Diário e Mais. No app do iPhone, a data no topo ficou nítida.
- **Alertas fora da ambição.** Os alertas ganharam folha própria (sino no computador), em três grupos: Decidir (por prazo), Guerra e Avisos. Uma faixa no alto mostra o que vence no mês. As cartas de outras cortes mostram o que você ganha e perde, e as cartas de paz trazem os termos.
- **Audiências que continuam.** Audiências diplomáticas, audiências internas e o Conselheiro ficam abertos até o fim do mês: dá para sair e voltar, até recarregando o jogo. Depois, a conversa vai para o Diário. Uma resposta que chega com a conversa fechada vira aviso.
- **Guerra e paz.** Uma grande potência manda ultimato antes de entrar na sua guerra. Dá para ceder a uma exigência ou oferecer indenização, oferecer termos quando se está perdendo, negociar com rebeldes (anistia, concessão ou independência) e intervir na guerra de outros. A exaustão, a mobilização, o peso de cada frente e o custo previsto aparecem antes do clique.
- **Vassalos leais e blocos.** Um vassalo não vai mais à guerra sem o suserano. Se for, paga caro, e o suserano decide o que fazer. O poder do Reino Unido passa a contar a Companhia das Índias. Na nova tela **Blocos** você vê cada bloco com força e membros e pode pedir para entrar. Romper tratados, sair de esferas e conceder independência mostram o custo antes.
- **Economia com escolhas.** Novas concessões: minas, banco nacional, telégrafo e companhia de navegação. Agora dá para investir tomando emprestado o que falta e cancelar obras. A prévia de impostos e tarifas mostra o efeito antes, a taxa de juros aparece parte por parte, e o calote tem prazo.
- **Política interna.** Reconhecer culturas, decisões de regime fora da constituição, conspirações na corte com aviso, herdeiro, abdicação e regência, legitimidade em partes e repressão que pode ser suspensa.
- **Eventos, ambição e congresso.** O evento marca o que acontece se o prazo vencer e diz por que aconteceu agora. Escolhas bloqueadas dizem o motivo. Uma ambição fracassada oferece três saídas, e um marco impossível pode ser pulado ou reescrito. No congresso, você vê o que muda se a proposta passar ou cair, a previsão de votos desde a primeira rodada, e pode apresentar propostas prontas.
- **Concerto e caminhos pacíficos.** Votos comprados viram favores que serão cobrados. União por plebiscito com as condições à vista. Modernização com custo, ganho e perda. Aba Colônias com minimapa, guarnição e venda.
- **Sessão.** Adiar um evento não trava mais o avanço, e "12 meses" para no que importa. Em 1914 vem a tela final, com "Continuar jogando". No exílio dá para assumir outro Estado. A IA reconecta pelo botão "Reconectar". São 3 salvamentos automáticos em rodízio, com "Recarregar o último" e aviso se o salvamento falhar. No celular, o tutorial é de toque e a ambição é escolhida na tela inicial. Há "‹ Voltar a…" e "Buscar Estado".
- **Correção:** um movimento que vence a revolução (como os Carlistas no trono) deixa a clandestinidade no mesmo mês. Saves antigos são corrigidos no mês seguinte.
- **Correção:** a revisão do tratado de uma grande potência podia ganhar nos votos e mesmo assim terminar com o tratado mantido, porque o próprio réu contava como veto. Agora só vetam as potências próximas do réu, a previsão mostra quem veta, e o encerramento diz o motivo.

## Novidades da 0.4.2
Correções pedidas pelo jogador, com spec e critérios de aceite em `docs/specs/0.4.2-vassalos-divida-coesao-movimentos.md`.
- **Socorrer o vassalo.** Quando rebeldes se levantam num vassalo, o suserano é chamado: a IA vem por conta própria, e você recebe o pedido de ajuda. Recusar custa relação e prestígio, sem desfazer a vassalagem. Agora dá para **entrar numa guerra em curso** ao lado de quem você tem vassalagem, aliança, pacto defensivo ou garantia; sem obrigação, o cartão da guerra diz por quê. Um alerta avisa quando um vassalo seu enfrenta rebeldes.
- **Dívida de verdade.** Na Economia, pague parte ou toda a dívida, tome empréstimo até o teto e renegocie com os banqueiros (alongar o prazo com juros menores, ou aceitar uma comissão de credores que abate 25%), cada opção com ganho e perda antes do clique. Na paz, o termo **"Assumir dívida"** faz o derrotado assumir parte da sua dívida (a IA endividada também exige isso). O Diretor e o Conselheiro passam a mexer na dívida.
- **A coesão do concerto volta a subir.** Sem guerra entre grandes potências, a coesão baixa se recupera todo ano, e **"Reunir o concerto"** funciona mesmo com a coesão no chão: se aprovado, a coesão sobe; se rejeitado, não cai. A caixa do concerto mostra quanto vai mudar em dezembro e por quê. O Diretor e a Intervenção podem ajustar a coesão.
- **Movimentos com número e rumo (os Carlistas).** A política interna ganha o bloco "Fora da política", e a aba Movimentos mostra a força, para onde ela tende e por quê (reformas liberais, grupos furiosos, concessões, repressões), além dos limiares de revolta. Repressões e concessões têm efeito que dura; um movimento fraco por um ano se dispersa, e só volta anos depois se as causas persistirem. Os Carlistas ficam nas suas bases (Navarra, País Basco, Aragão e Catalunha), e as escolhas de evento mostram antes e depois ("Carlistas 35 → 20").
- **"Exigir o quê?"** Antes de exigir, você vê o texto da exigência, escolhe até 3 províncias que consegue segurar e sabe o que ganha se o alvo ceder. Os alvos da sua ambição passam a contar.

## Novidades da 0.4.1
Todas as telas no formato da política interna: ícones, o que pede você primeiro, e ganho e perda antes de cada clique.
- **Militar.** Você contra inimigos, rivais da ambição e vizinhos, em terra e no mar, na mesma escala. Os passos militares da ambição aparecem em barras. Mobilizar mostra tropas, força e soldo antes do clique.
- **Ascensão.** Um anel até o próximo nível, a escada das potências com as distâncias reais, e os caminhos sem guerra como cartões que abrem onde agir.
- **Personagens.** A corte em organograma, medalhões com o selo do cargo, competência em pontos e traços com o efeito real nas regras.
- **Pesquisa.** O que cada ramo pesquisa e a próxima recomendada, com o motivo, o que destrava e o que adia.
- **Movimentos.** Quem alimenta cada movimento e as duas saídas: resolver na raiz (a lei) ou reprimir, com a chance e o custo. Sem movimentos, a tela mostra quem está perto de formar um.
- **Ambição** em trilho numerado, com as metas em barras e os antagonistas com bandeira.
- **Barra do celular.** Cada número abre a sua aba, com seta de tendência. Os alertas trazem o que pede atenção, com gravidade e o que fazer.
- **Conselheiro.** Perguntas prontas que mudam com o momento (déficit, estabilidade, guerra, marco atual) e sugestões em cartões de decisão.
- **Tela inicial no celular.** Regiões em fichas, Estados em cartões com bandeira, porte, dificuldade e ambições. Cada ambição traz uma etiqueta de estilo ("sem guerra", "guerra provável").

## Novidades da 0.4.0
- **Bandeiras reais.** Os Estados mostram a bandeira de 1840 (o Império do Brasil com a coroa, os EUA com 26 estrelas, a Sardenha com a cruz de Saboia), que muda com o regime (o Brasil república ganha "Ordem e Progresso"). Quem não tem bandeira histórica, ou é criado na partida, ganha uma bandeira composta. Créditos em `packages/content/flags/CREDITS.md`; o acervo ainda está sendo completado.
- **Nomes que seguem o regime.** Nome curto no mapa e nas listas ("Brasil"); o nome oficial muda com o regime (Império do Brasil → Estados Unidos do Brasil).
- **Visão geral nova.** Quem governa, tudo o que pede atenção (de todas as abas) e a saúde do Estado com o porquê. As abas mostram o nome e um contador.
- **Diplomacia nova.** Abre por oportunidades e ameaças, e cada país mostra o que aceitaria hoje.
- **Economia nova.** De onde vem e para onde vai o dinheiro, e o que cada nível do orçamento ganha e perde (soldo, crescimento, humor dos grupos).
- **Congressos de revisão com uma pergunta só:** "Rever o tratado?". Você escolhe rever ou respeitar; sempre sai uma decisão (se a revisão não passa, o tratado é mantido e garantido, e o concerto se fortalece). Votos comprados seguem o seu voto, as potências convocam congressos por conta própria, e terras devolvidas por decisão do congresso não viram "conquista" a rever.
- **Desempenho no celular.** O pulso das frentes de guerra deixou de redesenhar o mapa a cada quadro, e os avanços de vários meses atualizam mapa e painéis a cada 3 meses: menos aquecimento e bateria.

## Novidades da 0.3.2
- **Congressos de revisão corrigidos.** Quem convoca para rever uma conquista passa a ser o autor da proposta de devolução; o vencedor é quem defende reconhecer o tratado. Antes, quem convocava aparecia como autor da proposta oposta.
- **Um apoio por delegação.** As propostas de um congresso são alternativas: apoiar uma retira o apoio à outra, para você, para a IA e para os votos negociados nos corredores.
- **A questão sai da mesa.** Depois de um congresso adotado, a conquista é reconhecida e deixa de aparecer como questão em aberto; depois de um fracasso, nova revisão só em 24 meses.

## Novidades da 0.3.1
- **Painel de política interna redesenhado.** Quatro abas (Resumo, Grupos, Leis, Câmara) e fichas de grupo, partido e lei, em vez de tudo numa rolagem só.
- **Agenda do Estado.** Marque até 3 leis que você quer alcançar; o painel mostra quem ajuda, quem trava e o caminho mais barato até cada uma: negociar (com uma oferta que fecha), decretar ou trocar o gabinete.
- **Ganha e perde em cada decisão.** Toda opção mostra o que você ganha e o que perde, calculado pelo motor, que testa a ação numa cópia do jogo.
- **Ícones e cores.** Cada tipo de grupo tem ícone e cor; cada partido tem sua cor e inicial.
- **Afiliação.** Veja com quem cada grupo simpatiza, quem vota em cada partido, os simpatizantes que não podem votar e quantas cadeiras cada partido teria com mais sufrágio.
- **Conselheiro na política interna.** Ele lê tudo isso e sugere leis, decretos, acordos, conversas com líderes, gabinetes, eleições, repressão, banimento e metas da agenda, cada sugestão com o que ganha e o que perde.
- **Congresso da Questão Oriental** traz as propostas certas sobre a Síria, e a "Declaração conjunta" agora dá prestígio a quem a mediou.

## Novidades da 0.3.0
- **Política interna viva.** Grupos de interesse em todo país (elite rural, clero, militares, capital, indústria, profissionais, povo do campo, operários) com nomes locais, influência vinda da economia e humor vindo das leis.
- **Partidos com vida própria.** Os partidos históricos estão lá (Saquaremas e Luzias, Tories e Whigs…), o sufrágio decide quem vota, partidos nascem de grupos sem voz e somem sem eleitores. Você pode banir partidos e grupos, a um custo.
- **Agenda do governo.** Quem governa exige leis e veta outras, inclusive guerras. O veto pesa conforme o regime: no parlamentarismo ele bloqueia, na monarquia constitucional você decreta pagando caro, no absolutismo o decreto é barato mas as elites conspiram.
- **Capital político e iniciativas.** São de 2 a 5 por ano. Leis novas: política externa (a neutralidade proíbe guerras), recrutamento e tarifa.
- **Audiência com líderes de partido e de grupo.** A IA interpreta o líder e propõe acordos; o motor decide se fecham, e promessas quebradas custam caro.
- **O Diretor transforma as elites com o tempo.** A Intervenção ganha controle total sobre leis, grupos, partidos, cadeiras, gabinete e eleições.
- **Paz no mapa.** Toque nas províncias para exigi-las, com o placar e a resposta do inimigo ao vivo.
- **Interface:**
  - no celular, o seu país abre por uma faixa no rodapé;
  - ranking de potências por continente;
  - pesquisa em árvore por era;
  - concerto com a coesão de cada continente;
  - zoom maior, e os nomes das províncias aparecem a partir de 12×.
- **Congressos seguram a paz.** A coesão cai com guerras e sobe com paz e congressos justos; potências neutras mediam as guerras.
- **Era pré-industrial na pesquisa**, para que os países atrasados tenham o que pesquisar.
- **Mapa.** Os nomes de província não se repetem mais, e as fronteiras internas fora da Europa ficaram menos retas.
- **Saves antigos** abrem na versão nova.

## O que tem
- O mundo inteiro: 101 Estados jogáveis, colonização de terras nativas, ambições com guia "Como avançar", ascensão pacífica (indústria, reformas, união aduaneira, compra de províncias, independência negociada, congressos).
- Diretor Narrativo, audiências que fecham acordos (inclusive integração entre Estados e pauta livre), Conselheiro com ações de um clique, Intervenção por conversa ou formulário.
- Modelo de IA por função (Configurações ou dentro da conversa), com opção de trocar por um mais rápido quando demora.
- Saves em SQLite (`~/.map-painter/map-painter.db`), autosave por partida e lista de partidas na tela inicial.
- Rede ferroviária (províncias ligadas à capital rendem mais, abastecem a frente e se acalmam; modo de mapa "Ferrovias") e política interna com grupos de interesse, partidos, câmara em hemiciclo, eleições, coalizões e leis por voto (ou "Política automática").
- Fronteiras sem retalhos (só se toma o que se alcança por terra ou pelo litoral), conquistadores infames atraem as grandes potências, nações libertadas ficam amigas do libertador; guerras civis sempre terminam.
- Propostas de investimento: capital local, nacional e estrangeiro oferece ferrovias, fábricas e portos do tamanho do seu bolso, com retorno, contrapartida e prazo à vista (aba Economia).
- Paz pela coalizão (com aval do líder) e paz separada; espólios só para quem pode mantê-los.
- Interface revista: componentes consistentes, celular em tela cheia, atalhos para gestos repetidos.
- Registro da IA no Diário (tempo, custo e texto de cada chamada, guardado no save).
- Sugestões de recurso "fora do jogo" gravadas em `~/.map-painter/feature-requests.jsonl`.
