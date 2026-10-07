# 02 — Mapa

## 1. Objetivo

Um mapa de províncias vetorial da Europa e do Oriente Próximo em 1840, com 450–650 províncias **[AJUSTÁVEL]**, gerado por pipeline reproduzível a partir de dados abertos mais uma tabela curada de fronteiras históricas. O mapa é a tela principal do jogo (`08-ui.md`): precisa ser bonito de olhar e rápido de interagir.

## 2. Fontes de dados

| Dado | Fonte | Licença |
|---|---|---|
| Formas base das províncias | Natural Earth 10m *Admin-1 States and Provinces* | domínio público |
| Linha de costa e lagos | Natural Earth 10m *Coastline*, *Lakes* | domínio público |
| Fronteiras de 1840 | `tools/map-pipeline/ownership-1840.csv` (curada à mão) + `overrides.geojson` (polígonos desenhados à mão onde uma unidade moderna cruza fronteira histórica) | próprio |
| Nomes de 1840 | coluna `name_1840` da tabela | próprio |
| Cultura/religião/população por província | `tools/map-pipeline/demographics-1840.csv` (estimativas curadas, fontes históricas citadas em coluna `source`) | próprio |

Não usar nenhum mapa histórico com licença restritiva como fonte de geometria. Usar atlas históricos apenas para conferência visual (§ 7).

## 3. Dados por província

```ts
interface Province {
  id: ProvinceId;            // 'PROV_' + slug do nome de 1840, ex. PROV_LEMBERG
  name: string;              // nome de 1840, com exônimo pt-BR quando consagrado ("Lemberg", "Pressburg", "Constantinopla")
  modernName: string;        // para tooltip
  owner: StateId;            // soberania de jure
  controller: StateId;       // ocupação de facto
  cores: StateId[];          // reivindicações legítimas (inclui nações formáveis via nations.json)
  culture: CultureId;        // majoritária
  cultures: Record<CultureId, number>;   // soma 1
  religion: ReligionId;
  religions: Record<ReligionId, number>; // soma 1
  population: number;        // milhares
  development: number;       // 1–20
  industry: number;          // 0–10
  infrastructure: number;    // 0–5 (3 = ferrovia)
  literacy: number;          // 0–1
  unrest: number;            // 0–100
  terrain: 'plains'|'hills'|'mountains'|'forest'|'marsh'|'desert'|'coast';
  capitalOf?: StateId;
  port: boolean;
  fortLevel: 0|1|2|3;
  seaZone?: SeaZoneId;
  area: number;              // km², calculado
  centroid: [number, number];// coordenadas projetadas, para labels e ícones
}
```

## 4. Pipeline (`tools/map-pipeline`)

Comando único: `pnpm map:build`. Determinístico (mesmas entradas → mesmos arquivos, byte a byte). Etapas:

1. **Download e recorte.** Natural Earth, recortado à caixa `[-25, 27, 62, 72]` (lon/lat) + extensão para Pérsia ocidental até 55°E ao sul de 40°N.
2. **Fusão de pequenos.** Unidades com área < 4.000 km² são fundidas ao vizinho de mesmo Estado de 1840, exceto as listadas em `keep.txt` (cidades livres, ilhas estratégicas: Malta, Heligoland, Gibraltar, Ilhas Jônicas, Creta, Chipre, Córsega, Baleares, Ilhas do Canal).
3. **Divisão de grandes.** Unidades > 60.000 km² (Rússia, Império Otomano, Escandinávia, Pérsia) são divididas por linhas em `splits.geojson` até que nenhuma província exceda 60.000 km². A Rússia europeia deve resultar em 60–90 províncias.
4. **Soberania.** Aplicar `ownership-1840.csv` (admin-1 → Estado) e `overrides.geojson` (substitui a geometria onde necessário: Schleswig/Holstein, Posen, Lombardia-Vêneto, Limburgo/Luxemburgo, Bessarábia, Cracóvia, Síria egípcia, Argélia costeira, Cáucaso).
5. **Demografia.** Aplicar `demographics-1840.csv`; províncias sem linha herdam a média do Estado com aviso de build.
6. **Simplificação e projeção.** mapshaper, Visvalingam 5% preservando topologia; projeção Lambert Conformal Conic, paralelos 40°N e 60°N, centro (15°E, 52°N). ViewBox calculada e gravada em `map.meta.json`.
7. **Derivados.** `adjacency.json` (vizinhança por fronteira terrestre compartilhada + estreitos de `straits.csv`), `sea-zones.json` (zonas marítimas desenhadas em `sea-zones.geojson`: Mar do Norte, Báltico, Canal, Biscaia, Mediterrâneo Ocidental, Tirreno, Adriático, Jônico, Egeu, Mar Negro, Mar de Mármara, Levante, Atlântico Norte), `labels.json` (posição e rotação do rótulo de cada Estado, maior retângulo inscrito na união das suas províncias).
8. **Validação** (falha o build): todo polígono tem dono e capital de Estado existe; todo polígono tem ≥ 1 vizinho ou zona marítima; ids únicos e estáveis entre builds; soma das distribuições de cultura/religião = 1 ± 0,01; nenhum Estado de `07-content-1840 § 1` sem província; área total dentro de ±2% da esperada.

Estreitos (`straits.csv`): Dover, Øresund, Grande Belt, Bósforo, Dardanelos, Messina, Gibraltar, Kerch, Bonifácio. (Otranto **não** é estreito.)

## 5. Render

- SVG com um `<path>` por província, agrupado por Estado (`<g data-state>`); fill por modo de mapa via CSS custom properties; fronteiras de Estado como segunda camada de `<path>` grossa, calculada na build (`borders.json`).
- Zoom/pan por transform no `<g>` raiz, com inércia; limites de zoom 1×–12×.
- Rótulos de Estado em `<text>` com `textLength` ajustado, visíveis conforme zoom (grandes potências sempre; menores a partir de 2.5×).
- Camadas opcionais: ocupação (hachura), guerra (fronteira piscante), ícones de ambição das IAs, capitais, portos, fortalezas, ferrovias (linhas entre centroides de províncias com infra ≥ 3).
- Desempenho alvo: 60 fps em pan/zoom com 650 províncias em laptop comum; recolorir mapa inteiro < 50 ms. Se não atingir, trocar para Canvas 2D com hit-test por mapa de cores (decisão registrada em `DECISIONS.md`).

### 5.1 Modos de mapa

| Modo | Cor | Uso |
|---|---|---|
| Político (padrão) | cor do Estado; vassalos em tom mais claro do suserano | tudo |
| Cultura | cor por grupo cultural, saturação pela fração majoritária | planejar nações, entender agitação |
| Religião | cor por religião, idem | ambições religiosas |
| Desenvolvimento | sequencial (dev + indústria) | economia |
| Agitação | sequencial (unrest) com movimentos dominantes em ícone | política |
| Diplomático | divergente (relações com o jogador), aliados/rivais com contorno | diplomacia |
| Ambição | cinza, com alvos dos marcos destacados e antagonistas em vermelho | foco narrativo |

## 6. Interação

- Hover: tooltip de 1 linha (nome, dono, cultura/religião majoritária). Nunca mais que isso.
- Clique em província: painel lateral de província (`08-ui § 2`).
- Clique em rótulo ou capital: painel do Estado.
- Clique direito em província de outro Estado: menu rápido (Audiência, Reivindicar, Ver relações).
- Teclado: `1–7` modos de mapa, `Espaço` fim do turno, `Enter` avançar até algo acontecer, `Esc` fechar painel.

## 7. Checklist histórico (`tools/map-pipeline/CHECKLIST.md`)

A Fase 1 só está pronta quando cada item abaixo confere visualmente com um atlas histórico de 1840 (e os itens com data quando forem relevantes para eventos):

1. Schleswig e Holstein sob a coroa dinamarquesa (Holstein também na Confederação Germânica).
2. Posen, Prússia Ocidental e Oriental prussianas; Danzig prussiana.
3. Renânia e Vestfália prussianas; Hohenzollern-Sigmaringen e Hechingen ainda independentes (anexação 1850 por evento).
4. Lombardia-Vêneto austríaco; Trentino e Trieste austríacos; Dalmácia austríaca.
5. Saboia e Nice sardas; Gênova sarda; Sardenha (ilha) sarda.
6. Bélgica independente com Limburgo e Luxemburgo divididos conforme 1839 (Luxemburgo oriental em união pessoal com os Países Baixos e na Confederação).
7. Cracóvia cidade livre (até 1846).
8. Polônia do Congresso dentro da Rússia, com fronteira distinta de Posen e Galícia.
9. Galícia e Bucovina austríacas.
10. Bessarábia russa; Moldávia e Valáquia vassalas otomanas sob proteção russa.
11. Finlândia russa (autônoma); Åland russa.
12. Noruega em união pessoal com a Suécia.
13. Grécia na fronteira de 1832 (linha Arta–Volos), sem Tessália; Ilhas Jônicas britânicas; Creta sob o Egito.
14. Sérvia autônoma dentro das fronteiras de 1833; Montenegro independente de facto, pequeno.
15. Síria, Palestina, Hejaz e Creta sob administração egípcia no início de 1840.
16. Argélia: apenas Argel, Orã, Constantina e litoral franceses; interior em revolta.
17. Tunísia vassala nominal otomana; Trípoli província otomana direta; Marrocos independente.
18. Hanôver separado da Grã-Bretanha (1837); Heligoland britânica; Malta e Gibraltar britânicos.
19. Islândia e Ilhas Faroé dinamarquesas.
20. Alsácia e Lorena francesas.
21. Neuchâtel em união pessoal com a Prússia e cantão suíço.
22. Geórgia, Armênia oriental e Azerbaijão do norte russos (fronteira do Aras com a Pérsia); Circássia e Daguestão em guerra (Imamato).
23. Fronteira otomano-persa aproximada (Erzurum 1847 por evento).
24. Transilvânia como Grão-Principado austríaco; Hungria com Croácia-Eslavônia e Voivodina.
25. Estados Pontifícios com as Legações (Bolonha, Ferrara, Romanha) e Benevento/Pontecorvo como enclaves.

Aceitar imprecisão em: interior da Anatólia, Mesopotâmia, Pérsia, Saara. Registrar o que foi aproximado em `tools/map-pipeline/APPROXIMATIONS.md`.
