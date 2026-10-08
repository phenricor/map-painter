# Protótipo do mapa mundial (medição de peso)

Ferramentas descartáveis para responder a uma pergunta: **quanto pesa** levar o mapa da Europa para o mundo todo. Nada aqui é jogável nem entra no jogo. Os donos das províncias são os **países modernos** (um Estado sintético por país), sem fronteiras de 1840, sem cultura, sem conteúdo.

## Como rodar (da raiz do repositório)

```
pip install shapely pyproj numpy
pnpm map:build   # ou só: python3 tools/map-pipeline/src/download.py   (baixa o Natural Earth)
python3 tools/world-prototype/provinces.py europe uniform     # linha de base do método
python3 tools/world-prototype/provinces.py asia tiered
python3 tools/world-prototype/provinces.py world tiered
python3 tools/world-prototype/provinces.py world uniform
tools/world-prototype/run-bench.sh 74                          # motor: 74 anos, 2 seeds, 4 processos por vez
node --cpu-prof --cpu-prof-dir=tools/world-prototype/work/prof/world-tiered --import tsx tools/world-prototype/bench.ts world-tiered 20
python3 tools/world-prototype/profile-summary.py tools/world-prototype/work/prof/world-tiered
node tools/world-prototype/geometry-size.mjs europe-uniform asia-tiered world-tiered world-uniform
node tools/world-prototype/render-bench.mjs real-europe asia-tiered world-tiered world-uniform
node tools/world-prototype/preview.mjs world-tiered
```

Tudo o que é gerado fica em `work/`, que o git ignora.

## Perfis de divisão

- **uniform**: as regras atuais da Europa em todo lugar. Funde abaixo de 9.000 km² (20.000 na periferia) e divide acima de 60.000 km² (150.000 em desertos e estepes).
- **tiered**: tamanho por densidade.
  - **dense** (Europa, Índia, China própria, Japão, Coreia, Java, Vietnã, Filipinas, leste dos EUA): 9.000–60.000 km².
  - **default**: 20.000–100.000 km².
  - **sparse** (Sibéria, estepes, desertos, Amazônia, norte do Canadá, interior da Austrália, África central): 40.000–250.000 km².

Para validar o método, a caixa da Europa rodada com o perfil `uniform` dá **683** províncias, contra **635** no mapa real (+8%).

## Resultados (2026-10-08, máquina de 4 núcleos)

### Províncias

| Cenário | Províncias no total | Fora da Europa | Estados (países) | Fronteiras terrestres |
|---|---|---|---|---|
| Mapa real atual | 635 | — | 52 | — |
| Europa + Ásia (tiered) | 1.193 | 558 | 95 | +1.303 |
| Mundo (tiered) | 2.277 | 1.642 | 238 | +3.815 |
| Mundo (uniform) | 3.389 | 2.754 | 238 | +6.865 |

No perfil tiered, fora da Europa a divisão fica assim: Ásia 558, Américas 529, África 413, Sibéria 82, Oceania 60.

### Motor (74 anos, observador, LLM desligado, média de 2 seeds)

| Cenário | ms/turno médio | p95 | pior turno | pior ano | save (gzip) |
|---|---|---|---|---|---|
| Europa atual | 19 | 42 | 93 | 0,67 s | 259 KB |
| Europa + Ásia | 36 | 76 | 250 | 1,36 s | 305 KB |
| Mundo (tiered) | 158 | 227 | 667 | 3,75 s | 474 KB |
| Mundo (uniform) | 166 | 245 | 789 | 4,19 s | 509 KB |
| **Meta A9** | — | — | **< 150** | **< 3 s** | — |

O custo acompanha o **número de Estados**, não o de províncias. O mundo `uniform` tem 50% mais províncias que o `tiered` e custa só cerca de 5% mais, porque os dois têm os mesmos 238 Estados.

Perfil de CPU, mundo tiered, 20 anos (proporção do tempo dentro de `stepInPlace`):

| Sistema | Europa atual | Mundo |
|---|---|---|
| `aiMonthly` (IA: `considerWar`, `diplomaticAction`, coalizões) | 29% | **45%** |
| `diplomacyMonthly` (deriva de relações de todos os pares) | 11% | **24%** |
| `warsMonthly` | 12% | 7% |
| `opportunitiesMonthly` | 8% | 7% |

Pontos quentes de *self time* no mundo:
- `sortedIds`: 17%. `ctx.liveStates()` reordena e filtra todos os Estados a cada chamada.
- `ctx.relation`: 14%. A chave do par é montada como string a cada consulta, num dicionário de cerca de 28 mil pares.
- `considerWar`: 10%.
- `baseline`: 6%.

São laços O(Estados²) por mês.

### Geometria e render

O tamanho dos contornos foi medido com simplificação de intervalo fixo, calibrada para reproduzir o mapa real: 62,6 mil vértices no protótipo contra 62,8 mil no real.

| Cenário | Vértices | Contornos | gzip |
|---|---|---|---|
| Europa (real) | 62.760 | 845 KB | 332 KB |
| Mundo (tiered) | 255.487 | 3,7 MB | 1,2 MB |
| Mundo (uniform) | 270.024 | 3,9 MB | 1,3 MB |

Render SVG no Chromium headless (sem GPU), com um `<path>` por província. Mediana em ms, incluindo o quadro forçado. O piso é cerca de 33 ms, que são dois quadros a 60 Hz.

| Cenário | Desktop: 1º quadro / recolorir / pan | Celular (CPU 4× mais lenta): 1º quadro / recolorir / pan |
|---|---|---|
| Europa (real) | 22 / 33 / 33 | 73 / 33 / 33 |
| Mundo (tiered) | 50 / 31 / 33 | 235 / 67 / 51 |
| Mundo (uniform) | 63 / 36 / 33 | 303 / 100 / 64 |

## O que isso não mede

- **IA sintética simples.** As IAs sintéticas têm uma ambição genérica de expansão, e há pouco contato entre continentes: as fronteiras terrestres com a Europa não foram ligadas, e as zonas marítimas são grosseiras. O jogo de verdade, com mais guerras ultramarinas, tende a ser **mais pesado**, sobretudo em `warsMonthly`/`rebuildFronts`.
- **Estados demais.** Um Estado por país moderno dá 186 Estados fora da Europa. Em 1840 seriam menos Estados "plenos", talvez 100 a 150, mas com muitas terras sem Estado que o motor ainda não sabe modelar.
- **Render simplificado.** O teste não inclui rótulos, fronteiras, ícones nem a camada de interação da interface real.
- **LLM.** O custo e o tamanho do briefing do Diretor não foram medidos.
