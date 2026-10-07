# 06 — Crônica, imprensa, Editor e configurações de partida

## 1. Crônica

### 1.1 Log estruturado (sempre, sem LLM)

Toda mudança relevante gera `ChronicleEntry { date, kind, actors, summaryTemplate, data }`. Tipos (`ChronicleKind`): `war.declared`, `war.peace`, `battle`, `revolt`, `regime.change`, `reform`, `treaty`, `congress`, `succession`, `nation.formed`, `nation.released`, `milestone`, `director.offer`, `director.choice`, `editor.intervention`, `economy.crisis`, `colony`, `exterior`, `news`.

O template renderiza uma frase em pt-BR sem LLM ("Em março de 1848, Viena se levanta: Metternich foge para Londres."). O Diário mostra o log em linha do tempo filtrável.

### 1.2 Capítulo anual (LLM, dezembro)

O modelo recebe: log do ano (texto dos templates), resumo do capítulo anterior (≤ 200 palavras), ambição e progresso, lista de personagens em cena. Escreve **400–900 palavras** em tom de livro de história alternativa, com título de capítulo, em pt-BR. Regras no prompt (`PROMPTS.md § 4`): só fatos do log, nenhuma invenção de eventos, pode interpretar motivos e consequências, pode citar pessoas reais em cena, nunca menciona "jogador", "jogo" ou "Diretor".

Pode ser regenerado com instruções ("mais foco na Itália", "tom irônico", "mais curto"). Cada regeneração substitui o `prose` da entrada `chapter` e custa normalmente.

### 1.3 Jornais (modelo de rotina, trimestral, opcional)

3 manchetes de 1 linha, de jornais de 3 Estados diferentes (nomes de época: *The Times*, *Journal des Débats*, *Allgemeine Zeitung*, *Wiener Zeitung*, *Severnaya Pchela*, *Takvim-i Vekayi*…), com viés do Estado (o *Times* e o *Journal des Débats* não veem o mundo igual). Aparecem no ticker e no Diário.

### 1.4 Exportação

"Publicar Crônica" gera `~/.map-painter/chronicles/<partida>.md` e `.html` com: capa (Estado, ambição, período), capítulos anuais, mapa político de cada década como SVG estático embutido, apêndice com marcos atingidos e tratados principais. Sem LLM: os capítulos são a lista de templates do ano.

### 1.5 Retcon

Intervenções do Editor (§ 2) entram na Crônica como eventos do mundo, com a narração de causa gerada pelo Diretor. Nunca como "o jogador usou o editor". O log estruturado guarda `editor.intervention` (visível no Diário com ícone discreto, para quem quiser saber).

## 2. Editor (Intervenção Divina)

O "cheat" como recurso oficial. Painel **Intervenção** com operações:

| Operação | Parâmetros |
|---|---|
| Transferir província | província, novo dono (e opcionalmente controlador) |
| Mudar religião / cultura | Estado (religião oficial) ou província (distribuição) |
| Mudar governo / ideologia dominante | Estado, tipo |
| Trocar governante | Estado, personagem existente ou novo (nome, traços) |
| Criar Estado | nome, cor, províncias, cultura, religião, governo, governante |
| Dissolver Estado | Estado, destino das províncias |
| Tratado | criar/remover |
| Ajustar números | tesouro, dívida, estabilidade, legitimidade, prestígio, infâmia, exército, marinha, tech |
| Personagem | criar, matar, mudar traço/cargo |
| Forçar paz | guerra, termos |
| Forçar evento | id de evento roteirizado |
| Avançar era | área ou global |
| Reforma | Estado, reforma, nível |
| Movimento | criar, ajustar força |

Regras:

- Toda operação é uma ação gravada (`ActionLogEntry.kind = 'editor'`) → replay.
- Toda operação passa pelas **validações de integridade** do motor (nenhuma província sem dono, nenhum Estado sem capital exceto `insurgent`, tratados entre Estados existentes). Operação inválida é recusada com motivo.
- Modo **Narrada** (padrão): dispara gatilho do Diretor com instrução "O mundo mudou assim: [diff legível]. Narre uma causa plausível (1 parágrafo) e proponha as reações do mundo (até 2 complicações, sem orçamento extra de oportunidades)." Modo **Silenciosa**: sem narração, sem reação.
- Autosave antes de cada operação; "desfazer última intervenção" restaura esse autosave.
- Partidas com intervenção não são marcadas, julgadas nem limitadas. Não existe "modo ferro".

## 3. Filosofia de dificuldade

### 3.1 Regras anti-frustração [INVARIANTE]

1. Sem game over antes de 1914. Perder o Estado → evento de continuidade (novo regime, exílio, outro Estado, modo Nação sem Estado).
2. Sem coalizão automática; a resistência do mundo passa por congressos e eventos negociáveis.
3. Sem espiral da morte: estabilidade e exaustão recuperam sozinhas; dívida tem reestruturação; revoltas vencidas reduzem o movimento.
4. Eventos com escolha nunca expiram em < 3 turnos.
5. Toda complicação tem saída; toda oportunidade tem custo.
6. Nenhum sistema exige mais de 3 variáveis para ser decidido bem.
7. O jogador sempre pode perguntar ao Conselheiro ("o que está acontecendo? o que você sugere?") sem efeitos e sem orçamento.
8. Nenhuma guerra dura mais de 72 meses sem evento de paz por exaustão.

### 3.2 O que *é* difícil, por design

- Rivais com ambições opostas que agem com inteligência heurística e linhas vermelhas.
- Dilemas: toda oportunidade custa algo; toda reforma agrada uns e irrita outros.
- Tempo: prazos de ambição, mortalidade de personagens, janelas que fecham (um congresso, uma crise sucessória).
- Consequência: promessas quebradas, pazes duras, infâmia; o mundo lembra.

## 4. Sliders (em "Configurações da Partida", alteráveis a qualquer momento)

| Slider | Faixa | Padrão | Efeito |
|---|---|---|---|
| **Resistência do Mundo** | 0–100 | 50 | Proporção complicações/oportunidades do Diretor (`04-director § 6`); peso de `w.opportunism` das IAs antagonistas contra o jogador (×0.5 a ×1.5). |
| **Fidelidade Histórica** | 0–100 | 60 | Probabilidade de cada IA ter ambição histórica (sorteado no início; mudar depois só afeta IAs que trocarem de ambição); peso dos eventos roteirizados históricos (×0.5 a ×1.5). |
| **Volatilidade** | 0–100 | 50 | Frequência de twists (0–2/ano), mortalidade de governantes (×0.7 a ×1.5), amplitude das crises econômicas, força do contágio revolucionário (+10 a +20). |
| **Ritmo do Diretor** | mensal / trimestral / anual | trimestral | Custo e densidade narrativa. |
| **Modelo de IA** | Opus 5.5 / Sonnet 5.5 / Haiku 4.5 / desligado, por função | Opus 5.5 (Diretor, audiências, crônica) + Haiku 4.5 (rotina) | `01-architecture § 6` |
| **Detalhe econômico** | simples / completo | simples | Simples: investimentos automáticos por prioridade; tarifas escondidas. |
| **Guerra automática** | ligada / desligada | desligada | Ligada: a IA aloca frentes; o jogador só decide paz. |
| **Mostrar ambições das IAs** | ligado / desligado | desligado | Ligado: ícone no mapa e texto no painel do Estado (modo "história aberta"). |
| **Mostrar custo de IA** | ligado / desligado | ligado | Contador na barra superior. |

Presets: **Aventura** (resistência 25, fidelidade 40, volatilidade 60), **Crônica** (50/60/50), **Historiador** (75/85/40), **Caos** (50/10/90).
