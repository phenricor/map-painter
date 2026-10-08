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

## O que tem
- 52 Estados jogáveis, ambições com guia "Como avançar", ascensão pacífica (indústria, reformas, união aduaneira, compra de províncias, independência negociada, congressos).
- Diretor Narrativo, audiências que fecham acordos (inclusive integração entre Estados e pauta livre), Conselheiro com ações de um clique, Intervenção por conversa ou formulário.
- Modelo de IA por função (Configurações ou dentro da conversa), com opção de trocar por um mais rápido quando demora.
- Saves em SQLite (`~/.map-painter/map-painter.db`), autosave por partida e lista de partidas na tela inicial.
- Rede ferroviária (províncias ligadas à capital rendem mais, abastecem a frente e se acalmam; modo de mapa "Ferrovias") e parlamento com eleições, coalizões e reformas por voto (ou "Política automática").
- Fronteiras sem retalhos (só se toma o que se alcança por terra ou pelo litoral), conquistadores infames atraem as grandes potências, nações libertadas ficam amigas do libertador; guerras civis sempre terminam.
- Propostas de investimento: capital local, nacional e estrangeiro oferece ferrovias, fábricas e portos do tamanho do seu bolso, com retorno, contrapartida e prazo à vista (aba Economia).
- Paz pela coalizão (com aval do líder) e paz separada; espólios só para quem pode mantê-los.
- Interface revista: componentes consistentes, celular em tela cheia, atalhos para gestos repetidos.
- Registro da IA no Diário (tempo, custo e texto de cada chamada, guardado no save).
- Sugestões de recurso "fora do jogo" gravadas em `~/.map-painter/feature-requests.jsonl`.
