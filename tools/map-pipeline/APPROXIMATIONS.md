# Mapa: fontes, licenças e aproximações

## Fontes

| Fonte | Uso | Licença |
|---|---|---|
| Natural Earth 10m admin-1 (states/provinces) e lagos | Base de toda a Europa, Norte da África, Oriente Médio e Rússia europeia | Domínio público |
| geoBoundaries DEU ADM3 | Recorte dos Estados alemães de 1840 | DL-DE-BY-2.0 — © GeoBasis-DE / BKG; atribuição obrigatória |
| geoBoundaries POL ADM2 | Partições da Polônia (Posen, Galícia, Reino do Congresso, Cracóvia) | ODbL — © colaboradores do geoBoundaries / OpenStreetMap; atribuição e compartilhamento pela mesma licença |

`pnpm map:build` baixa as fontes para `tools/map-pipeline/work/` (fora do git) e regenera `packages/content/map/*.json`.

## Como o mapa de 1840 é montado

1. **Dono em 1840** (`ownership-1840.csv` + polígonos grosseiros em `src/ownership.py`): cada unidade administrativa moderna recebe o Estado de 1840 pelo centroide. Onde a fronteira de 1840 corta uma unidade moderna (Schleswig, Posen, Transilvânia, Bessarábia, Nice/Saboia), o polígono grosseiro decide.
2. **Fusão e divisão**: unidades vizinhas do mesmo dono são fundidas até ≥ 9 000 km² (20 000 na periferia; 150 000 em deserto/tundra); acima de 60 000 km² são divididas por k-means + Voronoi. Lugares em `keyplaces.csv` nunca se fundem.
3. **Nomes, terreno e demografia** vêm de `provinces-1840.west.csv` / `.east.csv`, curados à mão.
4. **Projeção** Lambert cônica conforme (`+lat_1=40 +lat_2=60 +lat_0=52 +lon_0=15`), simplificação Visvalingam 15% (mapshaper, topológica), adjacências, zonas de mar e estreitos.

## Aproximações conhecidas

- **Fronteiras de 1840 são reconstruídas a partir de divisões modernas.** Linhas que não seguem nenhuma divisão moderna (Bessarábia/Moldávia, Galícia oriental, partes da fronteira russo-otomana no Cáucaso) são retas aproximadas.
- **Enclaves e exclaves menores** dos Estados alemães (Turíngia, Anhalt, Oldemburgo-Birkenfeld) foram absorvidos pelo vizinho maior quando ficavam abaixo do limiar de fusão, exceto quando são lugares-chave.
- **Heligolândia** e **Malta** são mantidas como províncias por serem lugares-chave; recebem uma área de renderização aumentada para serem clicáveis.
- **Periferia** (Arábia, Hejaz, Cazaquistão, Sahara, norte da Rússia) usa províncias muito grandes, sem pretensão de precisão histórica — são palco, não foco.
- **Zonas de mar** (16) são definidas por pontos-semente escolhidos à mão; cada província costeira pertence à zona do ponto mais próximo — não há polígonos de mar nem batimetria.
- **Lagos** da camada de lagos do Natural Earth são recortados das províncias.
