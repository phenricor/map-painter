# map-painter

Grand strategy pessoal na Europa de 1840–1914, no espírito de Victoria II e EU4, com foco em história e diplomacia. Um Diretor Narrativo opcional, movido a LLM, propõe oportunidades e complicações, dá voz a governantes em audiências, aconselha e escreve a crônica — mas **só propõe**: o motor determinístico valida e aplica tudo. O design completo está em [`docs/`](docs/README.md).

## Baixar e jogar (sem clonar o repositório)

1. Instale o [Node.js 22.13 ou mais novo](https://nodejs.org) (os saves usam o SQLite embutido no Node).
2. Baixe o `.zip` (ou `.tar.gz`) da versão mais recente em [Releases](https://github.com/phenricor/map-painter/releases/latest) e descompacte.
3. Rode `./start.sh` (macOS/Linux) ou dê dois cliques em `start.cmd` (Windows) e abra http://localhost:8787.

Para ligar a IA, defina antes `ANTHROPIC_API_KEY=sk-ant-...` (API) ou `MP_LLM_BACKEND=claude-cli` (assinatura do Claude Code). O `LEIA-ME.md` dentro do pacote tem os detalhes. O pacote é o servidor num arquivo só (`map-painter.mjs`) mais a interface compilada; não precisa de `pnpm` nem de `node_modules`.

## Requisitos (para desenvolver)

- Node 22.13+ e pnpm 10 (`corepack enable`)
- Opcional: uma chave da API da Anthropic **ou** o Claude Code logado na sua assinatura, para as funções de IA
- Opcional (só para regenerar o mapa): Python 3.11+ com `shapely`, `pyproj` e `numpy`

## Instalação a partir do código

```sh
git clone https://github.com/phenricor/map-painter.git
cd map-painter
corepack enable          # ativa o pnpm na versão do projeto (packageManager no package.json)
pnpm install
pnpm build               # compila a interface em apps/web/dist
```

O mapa já vem gerado em `packages/content/map/`; o Python só é necessário para regerá-lo (`pnpm map:build`).

## Rodar

```sh
pnpm server                                 # offline, sem IA — abre em http://localhost:8787
ANTHROPIC_API_KEY=sk-ant-... pnpm server    # com o Diretor, audiências, Conselheiro e Crônica em prosa
```

A porta muda com `PORT=…`. Depois de atualizar o código (`git pull`), rode `pnpm install && pnpm build` de novo.

| Modo | Comando | Observação |
|---|---|---|
| API da Anthropic | `ANTHROPIC_API_KEY=… pnpm server` | custo estimado mostrado antes de cada chamada e somado na barra superior |
| Assinatura do Claude | `pnpm server:claude` | cada chamada é um `claude -p` sem sessão; detalhes em [`apps/server/README.md`](apps/server/README.md) |
| Respostas gravadas | `MP_FAKE_LLM=1 pnpm server` | testa a interface das funções de IA sem gastar nada |
| Offline | `pnpm server` sem chave | o jogo inteiro funciona com eventos roteirizados e o Diretor de reserva do motor |

Desenvolvimento com recarga: `pnpm dev` (Vite em :5173 com proxy de `/api` para :8787).

O mapa é desenhado em WebGL quando há GPU; sem ela (ou com `?svg` no endereço) o jogo usa o mapa em SVG. `?gl` força o WebGL.

**Saves:** ficam num banco SQLite em `~/.map-painter/map-painter.db` (o `node:sqlite` embutido no Node; nada a instalar). O jogo grava um autosave por campanha a cada avanço do tempo e ao voltar ao menu; "Salvar" cria uma entrada nova. A tela inicial lista as partidas salvas para continuar, carregar ou apagar. "Exportar arquivo" (Configurações ou menu) baixa a partida em `.json`, que "Importar arquivo" abre em qualquer computador. `MP_DB` muda o caminho do banco; saves antigos em `~/.map-painter/saves/*.mps.gz` são importados na primeira abertura. O registro de custo da IA também fica em `~/.map-painter/`.

No celular, abra o endereço do servidor na rede local e use "Adicionar à tela inicial": a interface muda para folhas, barra inferior e gestos (pinça, toque duplo, toque longo).

## Como jogar

1. **Escolha um Estado** (52 jogáveis) e **uma ambição** — histórica, alternativa ou escrita por você em texto livre (o Diretor a transforma em marcos verificáveis).
2. **Siga os marcos.** Cada marco aberto mostra **"Como avançar"**: o que falta, onde você está e botões que já fazem a ação (propor reforma, investir, melhorar relações, abrir audiência, comprar província…).
3. **Avance o tempo** com Fim do turno (1 mês), "Avançar até algo acontecer" ou 12 meses. Eventos com escolha param o relógio.
4. **Cresça com ou sem guerra.** A aba **Ascensão** mostra seu poder, o prestígio anual e os caminhos pacíficos: indústria, escolas e ferrovias, reformas, união aduaneira e plebiscitos, compra de províncias, independência negociada, congressos e colônias.
5. **Ferrovias e parlamento.** Ligue as províncias à capital por trilhos (modo de mapa "Ferrovias"): a rede aumenta a produção, o suprimento na guerra e a ordem. Num Estado constitucional, a câmara eleita decide as reformas e quem governa; você escolhe o gabinete quando não há maioria, convoca eleições ou deixa tudo no automático.
6. **Assine propostas de investimento.** De tempos em tempos, capitalistas locais, banqueiros do seu país ou bancos estrangeiros propõem ferrovias, fábricas e portos e pagam a maior parte. Na aba **Economia**, cada proposta mostra quanto você paga, quanto rende, em quantos anos se paga, a contrapartida e o prazo. O prazo é o tempo que o seu saldo mensal leva para juntar a sua parte. Estabilidade, paz, dívida baixa e instituições trazem mais propostas.
7. **Diplomacia** pelo menu (cada proposta mostra a posição do outro lado contra o limiar de aceite; a lista filtra por Recentes, Vizinhos, Aliados e Em guerra, com "melhorar relações" e audiência em um toque; o botão direito no mapa, ou toque longo, abre o mesmo menu) ou em **audiência**, uma conversa com o governante que pode terminar num tratado e em contrapartidas. Na audiência também dá para propor **integração** (confederação, união pessoal ou anexação consentida, com abdicação ou plebiscito; as grandes potências reagem) ou abrir uma **pauta livre**: você diz o que quer, o secretário monta a pauta e você confere antes de negociar.
8. **Guerra:** antes de declarar, veja a estimativa das duas coalizões (aliados certos e prováveis). Durante, distribua tropas e posturas pelas frentes; na **mesa de paz**, escolha os termos (províncias, indenização, vassalagem, libertação, reformas). Se você não lidera o seu lado, a paz pela coalizão precisa do aval do líder; a **paz separada** tira só você da guerra, dentro do seu peso na coalizão. Províncias só ficam com quem consegue mantê-las (fronteira, núcleo ou litoral).
9. **Conselheiro:** pergunte qualquer coisa; ele responde com base no estado do mundo e sugere ações de um clique, sempre validadas pelo motor.
10. **Modelo de IA:** escolha por função em Configurações (padrão: Opus no Diretor, Sonnet nas audiências) ou no seletor dentro de cada conversa; se a resposta demorar, o jogo oferece cancelar ou tentar com um modelo mais rápido.
11. **Intervenção:** mude o mundo pedindo em palavras (empurrão, que prepara as condições, ou decreto, que faz acontecer) ou à mão pelo formulário. Tudo entra na Crônica e pode ser desfeito.
12. **Diário:** Crônica anual em prosa, linha do tempo, a memória da campanha (o que a IA lembra entre chamadas) e o **Registro da IA**: cada chamada com tempo, custo, resultado e o texto da conversa, guardado no save.

## Sugestões de recurso

Quando você pede numa conversa (Conselheiro, audiência, Intervenção) algo que o jogo não oferece, a resposta continua em personagem e aparece uma nota **Fora do jogo** oferecendo registrar a sugestão. Também dá para escrever uma em Configurações → Sugerir um recurso. As sugestões ficam em `~/.map-painter/feature-requests.jsonl`, uma por linha (data, origem, resumo, detalhe, o que você escreveu, Estado e data da partida), prontas para virar tarefa de desenvolvimento — inclusive para um agente de código ler.

## Estrutura

| Pasta | O que é |
|---|---|
| `packages/shared` | Tipos, vocabulário da DSL, schemas de conteúdo |
| `packages/content` | Dados: 52 Estados, 221 personagens, 83 eventos, 132 ambições, nações, mapa (635 províncias), `balance.json` |
| `packages/engine` | Motor puro e determinístico (economia, política, diplomacia, guerra por frentes, congressos, nações, eventos, IA, Diretor de reserva, memória da campanha, save/replay) |
| `packages/llm` | Prompts, schemas e clientes do LLM (API, `claude -p`, respostas gravadas); fixtures |
| `apps/web` | Interface (Vite + React); o motor roda num Web Worker |
| `apps/server` | Servidor local (Hono): proxy do LLM, custo, saves |
| `tools/map-pipeline` | Gera o mapa a partir de Natural Earth + geoBoundaries |
| `tools/autorun` | Simulações em lote para calibração e critérios de aceite |

## Publicar uma versão

Suba o número em `apps/server/package.json` e leve para a `main`: o workflow `.github/workflows/release.yml` roda typecheck e testes, gera o pacote, cria a tag `v<versão>` e publica a release com o `.zip` e o `.tar.gz` (notas em `.github/release-notes.md`). Para gerar o pacote localmente:

```sh
pnpm build && pnpm release 0.12.1    # release/map-painter-v0.12.1/ (+ .zip e .tar.gz)
```

## Testes e calibração

```sh
pnpm test             # vitest: determinismo, replay, cenários, DSL, Diretor, audiências, intervenção, LLM, servidor
pnpm typecheck
pnpm lint             # inclui a regra de pureza do motor
pnpm autorun -- --runs 20 --until 1914   # relatório em reports/latest.md
pnpm autorun -- --runs 10 --player heuristic:SAR:italy1870
```

Testes de interface (Playwright, com o servidor rodando em modo de respostas gravadas): `node apps/web/e2e/<cenário>.mjs`, com `BASE_URL` apontando para o servidor.

Estado da calibração: [`reports/latest.md`](reports/latest.md). Decisões fora da documentação: [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Limitações conhecidas

- As funções de IA foram testadas só com respostas gravadas à mão; falta uma partida com o modelo de verdade para regravar as fixtures (`pnpm llm:record`).
- O critério A8 (unificação italiana pelo jogador heurístico em 40–70% das execuções) ainda fica abaixo da meta.
- A fase 6 do roteiro ("Nação sem Estado", jogar no exílio) não foi implementada: perder o Estado vira modo observador.

## Dados e licenças

Geometria derivada de Natural Earth (domínio público) e geoBoundaries (DEU: DL-DE-BY-2.0; POL: ODbL). Veja [`tools/map-pipeline/APPROXIMATIONS.md`](tools/map-pipeline/APPROXIMATIONS.md).
