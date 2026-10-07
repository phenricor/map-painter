# 07 — Conteúdo inicial: Europa, 1º de janeiro de 1840

Dados numéricos iniciais seguem as faixas por tier (§ 5) e são ajustados pelo autorun. Exceções nomeadas em § 5.1. Fontes de verificação histórica: qualquer atlas histórico padrão; registrar aproximações em `packages/content/APPROXIMATIONS.md`.

## 1. Estados

Tier: **GP** = grande potência · **S** = secundária · **M** = menor · **I** = insurgente (não jogável na v1).

### 1.1 Grandes potências

| Id | Estado | Governante (1/1/1840) | Governo | Observações de conteúdo |
|---|---|---|---|---|
| GBR | Reino Unido | Vitória | parlamentar | Colônias: Índia (valor máximo), Canadá, Austrália, Caribe, Cabo, Ceilão, Malta, Jônicas, Heligoland, Gibraltar. Irlanda: cultura não aceita, movimento nacionalista. Cartismo: movimento liberal/socialista. Marinha dominante. |
| FRA | França | Luís Filipe | constitucional | Argélia: litoral francês, interior insurgente (Abd el-Kader). Movimentos: republicano, bonapartista, legitimista. Guizot/Thiers alternam como chefe de governo. |
| AUS | Áustria | Fernando I (Metternich chefe de governo) | absoluta | Culturas: alemã (primária), húngara, tcheca, polonesa, italiana, croata, romena, rutena, eslovaca, eslovena, sérvia. Lombardia-Vêneto. Movimentos nacionalistas fortes. Presidência da Confederação Germânica. |
| PRU | Prússia | Frederico Guilherme III (morte agendada jun/1840 → Frederico Guilherme IV) | absoluta | Renânia, Posen (polonês). Zollverein como `customs_union` existente com a maioria dos Estados alemães. |
| RUS | Rússia | Nicolau I | absoluta | Polônia do Congresso (agitação), Finlândia (autonomia), Cáucaso em guerra (Imamato). Servidão nível 0. Protetora de Valáquia/Moldávia/Sérvia (tratados). |

### 1.2 Secundárias

| Id | Estado | Governante | Governo | Observações |
|---|---|---|---|---|
| OTT | Império Otomano | Abdülmecid I (Reşid Paxá ministro) | absoluta | Flag `tanzimat_started`. Vassalos: EGY (em revolta), SRB, WAL, MOL, TUN (nominal). Culturas: turca, árabe, grega, armênia, búlgara, albanesa, curda, bósnia. Estabilidade baixa. |
| EGY | Egito | Muhammad Ali | absoluta | Vassalo otomano em rebelião; controla Síria, Palestina, Hejaz, Creta. Exército de qualidade acima do tier. Crise Oriental decide. |
| ESP | Espanha | Isabel II (regência; Espartero assume regência em 1840 por evento) | constitucional | Estabilidade −20, carlismo residual, Cuba e Filipinas. |
| SAR | Sardenha-Piemonte | Carlos Alberto | absoluta (→ constitucional por evento, Statuto) | Saboia, Nice, Gênova, ilha da Sardenha. |
| SIC | Duas Sicílias | Fernando II | absoluta | Movimento liberal e separatismo siciliano. |
| NLD | Países Baixos | Guilherme I (abdica out/1840 → Guilherme II) | constitucional | Índias Orientais (valor alto). Luxemburgo em união pessoal (vassalo com `personal_union`). |
| BEL | Bélgica | Leopoldo I | parlamentar | Neutralidade garantida (tratado `neutrality_guarantee` com GBR, FRA, PRU, AUS, RUS). Indústria alta para o tier. |
| SWE | Suécia-Noruega | Carlos XIV João | constitucional | Noruega como vassalo `personal_union` com autonomia alta. |
| DEN | Dinamarca | Cristiano VIII | absoluta | Schleswig (misto) e Holstein (alemão, na Confederação): núcleo de crise. Islândia, Faroé. |
| POR | Portugal | Maria II | constitucional | Angola, Moçambique, Goa, Macau. |
| BAV | Baviera | Luís I | constitucional | Palatinado como exclave. |
| PER | Pérsia | Mohammad Shah | absoluta | Só províncias ocidentais no mapa. |
| GRE | Grécia | Oto | absoluta (→ constitucional 1843 por evento) | Megali Idea como ambição histórica. |

### 1.3 Menores (todos jogáveis)

**Alemanha:** SAX Saxônia · HAN Hanôver (Ernesto Augusto) · WUR Württemberg · BAD Baden · HEK Hesse-Kassel · HED Hesse-Darmstadt · NAS Nassau · MEC Mecklemburgo-Schwerin · OLD Oldemburgo · BRU Brunswick · SWE_WEIMAR → SWR Saxe-Weimar · THU "Estados Turíngios" (agregado) · ANH Anhalt · FRK Frankfurt · HAM Hamburgo · BRE Bremen · LUB Lübeck · LUX Luxemburgo (vassalo NLD). Holstein modelado dentro de DEN com flag `holstein_confederation`. Hohenzollern dentro de WUR com flag (anexação prussiana 1850 por evento).

**Itália:** PAP Estados Pontifícios (Gregório XVI, teocracia) · TUS Toscana (Leopoldo II) · PAR Parma · MOD Modena · LUC Lucca (anexação à Toscana 1847 por evento).

**Suíça:** SWI (governo `confederation`; evento Sonderbund 1847).

**Bálcãs e Leste:** SRB Sérvia (vassalo OTT, Mihailo Obrenović) · WAL Valáquia · MOL Moldávia (vassalos OTT, proteção RUS por tratado) · MNT Montenegro (Petar II, independente de facto) · KRA Cracóvia (cidade livre, protetorado AUS/PRU/RUS; evento 1846).

**Norte da África:** MOR Marrocos (independente) · TUN Tunísia (vassalo nominal OTT) · Trípoli como província otomana.

**Insurgentes (tier I):** CAU Imamato do Cáucaso (Shamil) · ALG tribos argelinas (Abd el-Kader).

### 1.4 Tratados multilaterais iniciais

- **Confederação Germânica** (`confederation`): todos os Estados alemães + AUS + PRU + DEN (por Holstein) + NLD (por Luxemburgo). Efeitos: pacto defensivo, intervenção contra revoluções, pré-requisito do caminho "unificação de cima".
- **Zollverein** (`customs_union` liderada por PRU): PRU, BAV, WUR, SAX, HED, HEK, THU, BAD, NAS, FRK. Fora: HAN, OLD, MEC, cidades hanseáticas, AUS.
- **Neutralidade belga** (`neutrality_guarantee`).
- **Proteção russa** sobre WAL, MOL, SRB (`guarantee`).
- **Quádrupla Aliança ibérica** (GBR, FRA, ESP, POR), 1834, como `defensive_pact` em expiração (1846).
- **Concerto da Europa**: `concert.members = [GBR, FRA, AUS, PRU, RUS]`, `cohesion = 55`.

## 2. Culturas, religiões, nações

### 2.1 Grupos culturais (`cultures.json`)

| Grupo | Culturas |
|---|---|
| germânico | alemão (norte/sul como subtipos só para texto), holandês, flamengo, dinamarquês, sueco, norueguês, islandês, inglês, escocês, galês (céltico, mas aceito pelo inglês) |
| latino | francês, occitano, bretão (céltico), italiano norte, italiano sul, espanhol, catalão, basco, galego, português, romeno, valão |
| eslavo | russo, ucraniano/ruteno, bielorrusso, polonês, tcheco, eslovaco, sérvio, croata, esloveno, búlgaro, bósnio, macedônio |
| outros | húngaro, grego, turco, árabe, armênio, curdo, albanês, irlandês, finlandês, estoniano, letão, lituano, georgiano, tártaro, judaico (minoritária distribuída; importante para eventos de emancipação), cigano (minoritária) |

### 2.2 Religiões (`religions.json`)

católica · protestante (subtipos luterana/reformada/anglicana só para texto) · ortodoxa · islâmica sunita · islâmica xiita · judaica · armênia apostólica · outras (druzos, alauítas, iazidis, agregadas).

### 2.3 Nações formáveis (`nations.json`)

Cada nação: `id`, nome, culturas, províncias com `core`, Estados que podem formá-la, condições extras, plausibilidade base.

Alemanha (variantes Pequena/Grande) · Itália · Polônia · Romênia · Iugoslávia/Ilíria · Escandinávia · Hungria (independente) · Boêmia · Irlanda · Grécia ampliada · Bulgária · Albânia · Arábia · Curdistão · Armênia · Ucrânia · Finlândia · Países Bálticos · Catalunha · Bretanha (baixa) · Israel (muito baixa; existe para ambições) · Países Baixos unidos · Ibéria · "Império Latino", "Confederação Danubiana", "Estados Unidos da Europa" (construções exóticas via ambição; condições em congresso).

## 3. Personagens

### 3.1 Iniciais (mínimo)

Governantes e herdeiros de todos os Estados; chefes de governo e ministros de GPs e secundárias: Metternich, Guizot, Thiers, Palmerston, Nesselrode, Aberdeen, Reşid Paxá, Espartero, Kolowrat, Radetzky, Soult, Wellington, Peel, Ibrahim Paxá, Hardenberg (não; morto), Bülow, Bunsen. Cada um com `persona` de 3–4 frases, traços, competências, ideologia.

### 3.2 Em espera (`characters/waiting.json`)

| Personagem | Entrada (±5 anos) | Condição | Papel |
|---|---|---|---|
| Bismarck | 1847 (deputado) / 1862 (ministro) | PRU existe | minister/agitator conservador |
| Cavour | 1850 | SAR existe | minister liberal |
| Garibaldi | 1848 | movimento italiano ≥ 30 | general/agitator |
| Mazzini | 1840 (ativo) | — | agitator republicano |
| Kossuth | 1847 | movimento húngaro ≥ 30 | agitator nacionalista |
| Luís Napoleão | 1840 (pretendente exilado) | FRA existe | pretender |
| Marx, Engels | 1848 | — | agitator socialista (sem Estado fixo) |
| Francisco José | 1848 (herdeiro) | AUS existe | heir |
| Vítor Emanuel | 1849 | SAR existe | heir |
| Abdülaziz, Alexandre II, Guilherme I da Prússia, Cristiano IX | herdeiros históricos | — | heir |
| Moltke | 1857 | PRU existe | general |
| Gorchakov | 1856 | RUS existe | foreign minister |
| Disraeli, Gladstone | 1852 / 1859 | GBR existe | head of government alternantes |
| Leopoldo II da Bélgica | 1865 | BEL existe | ruler |
| Herzl | 1895 | — | agitator |
| Lenin | 1900 | — | agitator |
| Abdul Hamid II | 1876 | OTT existe | ruler |
| Midhat Paxá | 1872 | OTT existe | minister reformista |

Se a condição falhar (Estado não existe, regime mudou), o Diretor pode reposicionar o personagem via proposta `character`, com a persona adaptada.

## 4. Ambições das IAs (`ambitions/`)

Cobertura obrigatória: GPs e secundárias com ≥ 1 histórica + ≥ 2 alternativas; menores com ≥ 1 histórica + ≥ 1 alternativa.

### 4.1 Formato

```json
{
  "id": "PRU.historical.german_unification",
  "state": "PRU", "historical": true, "weight": 1,
  "title": "Unificação alemã sob a Prússia",
  "milestones": [
    { "id": "zollverein_dominance", "condition": ["and", ["treaty","PRU","BAV","customs_union"], ["treaty","PRU","SAX","customs_union"]] },
    { "id": "exclude_austria", "condition": ["or", ["not", ["treaty","PRU","AUS","confederation"]], ["atWarWith","PRU","AUS"]] },
    { "id": "north_german_hegemony", "condition": ["ownsShare","PRU","north_germany",0.7] },
    { "id": "form_germany", "condition": ["formed","germany","PRU"] }
  ],
  "strategy": { "expand": 0.6, "industrialize": 0.8, "reform": 0.3, "align": ["RUS"], "contain": ["AUS","FRA"], "riskTolerance": 0.5 },
  "redLines": [{ "description": "Nenhuma potência estrangeira na Renânia", "condition": ["not", ["controls", "FRA", "PROV_COLOGNE"]] }],
  "antagonists": ["AUS","FRA"]
}
```

### 4.2 Lista (resumo; o conteúdo deve detalhar marcos)

| Estado | Histórica | Alternativas |
|---|---|---|
| PRU | Unificação alemã | Hegemonia báltica · Monarquia constitucional modelo (reforma antes de expansão) |
| AUS | Preservar o império e a primazia na Confederação | Monarquia federal danubiana · Grande Alemanha sob Viena |
| FRA | Primazia continental e prestígio (Argélia, Itália) | Império latino mediterrâneo · República exportadora de revolução · Entente permanente com GBR |
| RUS | Constantinopla e os Estreitos | Reforma e ferrovias · Pan-eslavismo balcânico |
| GBR | Equilíbrio continental e império mercantil | Esplêndido isolamento total · Liga liberal (apoiar constitucionais) |
| OTT | Sobreviver e reformar (Tanzimat) | Califado pan-islâmico · Recuperação do Egito · Constituição e indústria |
| EGY | Império árabe independente | Modernização sob suserania |
| ESP | Modernização e estabilidade | Recuperação ibérica (Portugal) · Império caribenho |
| SAR | Itália | Reino alpino neutro |
| SIC | Sobreviver | Reino do Sul modernizado |
| NLD | Império das Índias | Países Baixos unidos |
| BEL | Indústria e neutralidade | Congo e colônias |
| SWE | Neutralidade armada | Escandinavismo |
| DEN | Manter Schleswig-Holstein | Escandinavismo |
| POR | Império africano | União ibérica (baixa) |
| BAV | Terceira Alemanha (liderar os médios) | Autonomia católica sul-alemã |
| GRE | Megali Idea | Estado modelo balcânico |
| SRB | Grande Sérvia | Iugoslávia |
| PAP | Primazia espiritual, resistir à Itália | Reconciliação com a modernidade |
| PER | Recuperar o Cáucaso (baixa) | Modernização |
| MOR | Independência frente à Europa | — |
| SWI | Neutralidade e unidade | — |
| Menores alemães | Sobreviver na Confederação | Alinhar com AUS / com PRU |

## 5. Calibração inicial por tier (`balance.json`, [AJUSTÁVEL])

| | GP | Secundária | Menor |
|---|---|---|---|
| Tesouro inicial (meses de receita) | 6 | 4 | 3 |
| Exército (mil) | 250–600 | 60–200 | 5–40 |
| Qualidade | 50–70 | 40–60 | 30–50 |
| Marinha (navios) | 40–200 | 5–40 | 0–5 |
| Prestígio | 60–100 | 20–50 | 0–20 |
| Estabilidade | 20–50 | 0–40 | −10–40 |
| Literacy média | 0.3–0.6 | 0.15–0.4 | 0.1–0.5 |
| Indústria total | 15–40 | 3–12 | 0–4 |

### 5.1 Exceções nomeadas

GBR: literacy 0.6, marinha 200 qualidade 90, indústria 40. RUS: exército 800 mil qualidade 40, literacy 0.1, indústria 8. AUS: estabilidade 10. FRA: indústria 25. PRU: literacy 0.6, qualidade 65. ESP: estabilidade −20. OTT: estabilidade −10, qualidade 35, literacy 0.08. EGY: qualidade 55. BEL: indústria 10. SAR: qualidade 50.
