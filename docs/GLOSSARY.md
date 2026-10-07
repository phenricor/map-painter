# Glossário

| Termo | Definição |
|---|---|
| **Ambição** | Objetivo contrafactual do jogador (ou de uma IA), em texto livre, compilado em marcos verificáveis pelo motor. |
| **Marco** | Etapa de uma ambição com condição na DSL, avaliada todo turno. |
| **Diretor (Narrativo)** | Componente híbrido (motor + LLM) que gera oportunidades e complicações a serviço da ambição. |
| **Oportunidade** | Evento com escolhas, proposto pelo Diretor, que abre um caminho plausível para a ambição. Sempre com custo ou risco. |
| **Complicação** | Evento com escolhas, proposto pelo Diretor, que ameaça a ambição; sempre ligado a um antagonista e sempre com saída. |
| **Twist** | Mudança de mundo sem escolha, narrada; no máximo 1 por ano. |
| **Nudge** | Ajuste que o Diretor propõe à ambição de uma IA (não às suas decisões mensais). |
| **Âncora** | Id de entidade do estado do jogo citado por uma proposta, para garantir que ela é concreta. |
| **Orçamento** | Soma de pesos de efeitos que o Diretor pode gastar por chamada, separada em oportunidades e complicações. |
| **Resistência do Mundo** | Slider (0–100) que regula o quanto o mundo empurra de volta contra a ambição. |
| **Fidelidade Histórica** | Slider (0–100) que regula a probabilidade de as IAs terem ambições históricas e o peso dos eventos históricos. |
| **Volatilidade** | Slider (0–100) que regula twists, mortalidade, crises e contágio. |
| **Briefing** | Conjunto de textos e dados que o motor monta para uma chamada ao LLM. |
| **Proposta** | Saída estruturada do LLM, validada pelo motor antes de virar evento ou ajuste. |
| **DSL** | Linguagem de condições e efeitos em JSON, com vocabulário fechado, compilada e avaliada pelo motor. |
| **Evento roteirizado** | Evento de conteúdo com condições (não datas fixas), independente do LLM. |
| **Gerador paramétrico** | Template de evento usado como fallback quando o LLM não está disponível. |
| **Audiência** | Conversa em texto livre com um personagem de outro Estado sobre uma pauta diplomática. |
| **Pauta** | Ação diplomática em negociação numa audiência, com score `S` e limiar `T`. |
| **Banda de delta** | Limite de quanto uma audiência pode mover `S` (±15 por audiência, +25 por ano). |
| **Congresso** | Evento diplomático multilateral, em rodadas, que resolve crises por negociação e tratado. |
| **Concerto (da Europa)** | Conjunto das grandes potências com `cohesion`; convoca congressos. |
| **Linha vermelha** | Condição derivada da ambição de uma grande potência que, se cruzada, gera ultimato e CB. |
| **Frente** | Segmento de fronteira entre beligerantes onde a guerra é resolvida mensalmente. |
| **War score** | Medida −100..100 de quem está vencendo uma guerra; custo dos termos de paz. |
| **Infâmia** | Medida 0–100 de agressão sem justificativa; decai; acima de 75 convoca congresso. |
| **Movimento** | Facção política (liberal, nacionalista, socialista…) com força e objetivo, dentro de um Estado. |
| **Contágio** | Bônus de força a movimentos iguais em Estados vizinhos após uma revolução vitoriosa. |
| **Nação (formável)** | Entidade de `nations.json` com cores e condições de formação (Alemanha, Itália, Polônia…). |
| **Core** | Reivindicação legítima de um Estado ou nação sobre uma província. |
| **Exterior** | O mundo fora do mapa, abstraído em colônias e potências externas. |
| **Nação sem Estado** | Modo em que o jogador controla um movimento nacional em vez de um Estado. |
| **Intervenção (Editor)** | Edição direta do estado pelo jogador, gravada no log e narrada pelo Diretor como evento do mundo. |
| **Retcon** | Narração de causa plausível para uma intervenção, gerada pelo Diretor. |
| **Crônica** | Log estruturado + capítulos anuais em prosa gerados pelo LLM; exportável. |
| **Conselheiro** | Modo do Diretor que explica e sugere sem efeitos nem orçamento. |
| **Fixture** | Par request/resposta real do LLM gravado em arquivo, usado em testes sem rede. |
| **Autorun** | Simulação em lote sem jogador (ou com jogador-heurístico) para calibração e critérios A. |
| **Jogador-heurístico** | Agente determinístico que joga seguindo uma ambição, usado em testes de plausibilidade. |
| **Tier** | Classe de um Estado: grande potência, secundária, menor, insurgente. |
| **Era** | Patamar tecnológico global com data base, para o qual os Estados convergem por difusão. |
