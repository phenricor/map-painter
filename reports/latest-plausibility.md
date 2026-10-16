# Autorun 2026-10-16 — plausibility

Runs: 12 · seeds 1000..1011 · até 1910 · resistência 50 · fidelidade 60 · volatilidade 50 · jogador none · 605 s

| Critério | Resultado |
|---|---|
| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | OK |
| A3 sem bola de neve (≤45% das províncias) | OK (máx 11.0%) |
| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | FALHA |
| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | FALHA (média 231.2 ms, máx turno 3072 ms, ano 6677 ms) |
| W-A2 conquistas só em regiões de interesse | FALHA (1 fora) |
| W-A4 ≥60% das jogadas sem guerra | OK (87% de 1096) |
| W-A8 protegidos sofrem ≥50% menos exigências | FALHA (1.00 vs 1.71 por 100 Estados-ano; 20.5 protegidos no fim) |
| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | — (até 1914) (nenhum) |
| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | — (até 1914) (CHN+EGY+PER+USA, CHN+EGY+PER+USA, CHN+PER+USA, USA, CHN+PER+USA, CHN+USA, BRA+CHN+EGY+HYD+USA+VNM, CHN, CHN+USA, CHN, CHN+OTT+USA, PER) |
| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | — (até 1914) (0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%, 0→0%) |
| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | OK (rifled 1851.1, breech 1868.1, modern 1888.6, steam 1859.3) |
| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | — (até 1914) (mundo 1,7 bi; CHN 432.7, FRA 34.5, USA 72.5, BRA 20.9, ARG 4.7; Europa→Novo Mundo 0 mi) |


## Portões de plausibilidade (1840→1910)

| Portão | Medida | Faixa | Resultado |
|---|---|---|---|
| W-P1 Unificação alemã | 12/12 (100%) · ano mediano 1850 (hist. 1871) · 2 formada, 3 dominante, 7 formável | 50%–90% das execuções | FALHA |
| W-P2 Unificação italiana | 0/12 (0%) · ano mediano — (hist. 1861) | 50%–90% das execuções | FALHA |
| W-P3 Grandes potências entre 4 e 7 | 1/12 saem da faixa (8%) · mín 4, máx 8, mediana 6 | ≤ 20% das execuções fora | OK |
| W-P4 Duração das guerras | mediana 6 meses · p90 24 · 1128 guerras encerradas | mediana < 30 meses | OK |
| W-P5 Potências de 1840 anexadas ou destruídas | 0/60 (0%) | ≤ 10% | OK |
| W-P6 Províncias com outro dono no fim | mediana 21% (20%–22%) | 25%–55% | FALHA |

| seed | Alemanha | Itália | potências mín/máx/mediana | guerras mediana/p90 (meses) | potências de 1840 perdidas | outro dono |
|---|---|---|---|---|---|---|
| autorun-1000 | 1856 PRU (dominante) | — | 5/7/7 | 6/31 | — | 20% |
| autorun-1001 | 1845 PRU (formável) | — | 4/7/6 | 6/30 | — | 20% |
| autorun-1002 | 1876 PRU (formável) | — | 5/8/6 | 6/31 | — | 20% |
| autorun-1003 | 1893 DEU (formada) | — | 5/7/6 | 6/31 | — | 21% |
| autorun-1004 | 1850 DEU (formada) | — | 5/7/6 | 6/15 | — | 21% |
| autorun-1005 | 1845 PRU (formável) | — | 5/7/6,5 | 6/27 | — | 21% |
| autorun-1006 | 1858 PRU (dominante) | — | 5/7/6 | 6/19 | — | 21% |
| autorun-1007 | 1843 PRU (formável) | — | 5/7/6 | 6/19 | — | 21% |
| autorun-1008 | 1850 PRU (dominante) | — | 4/7/6 | 6/19 | — | 20% |
| autorun-1009 | 1848 PRU (formável) | — | 5/7/7 | 6/15 | — | 21% |
| autorun-1010 | 1857 PRU (formável) | — | 5/7/6 | 6/24 | — | 22% |
| autorun-1011 | 1845 PRU (formável) | — | 5/7/6 | 6/31 | — | 21% |

## Médias

Guerras 19.5 (duração média 10 meses) · revoluções 32.3 · ondas 7.4 · unificações 14.2 · dissoluções 31.3 · mudanças de regime 61.2 · congressos 39.3 (bem-sucedidos 35.8; mediações 16.8, guerras encerradas por congresso 11.3) · guerras começadas na Europa 9.6 · partidos fundados 21.1 e dissolvidos 175.4 · golpes 0.7 · falências 30.3 · províncias que trocaram de dono 23% · 231.2 ms/turno

## Por execução

| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |
|---|---|---|---|---|---|---|---|---|---|
| autorun-1000 | 16 | 7 | 26 | 17/33 | 54 | RUS 11.0% | 22% | germany:DEU, ireland:IRE | FRA GBR CHN DEU OTT ESP |
| autorun-1001 | 11 | 8 | 37 | 15/31 | 64 | RUS 10.8% | 22% | germany:DEU | FRA GBR AUS CHN JAP DEU |
| autorun-1002 | 12 | 9 | 34 | 15/30 | 64 | RUS 10.8% | 22% | germany:DEU | GBR FRA DEU CHN JAP OTT |
| autorun-1003 | 21 | 10 | 31 | 18/32 | 64 | RUS 10.8% | 24% | hungary:HUN, poland:POL, germany:DEU, ireland:IRE | GBR FRA DEU OTT CHN ESP |
| autorun-1004 | 25 | 6 | 37 | 12/31 | 67 | RUS 10.8% | 24% | germany:DEU, bohemia:BOH, ireland:IRE, hungary:HUN | GBR FRA CHN OTT JAP USA |
| autorun-1005 | 16 | 5 | 27 | 15/33 | 58 | RUS 10.8% | 23% | germany:DEU | GBR FRA CHN AUS JAP OTT |
| autorun-1006 | 15 | 6 | 37 | 16/30 | 57 | RUS 10.8% | 22% | ireland:IRE, germany:DEU, bulgaria:BUL | GBR FRA DEU CHN OTT JAP |
| autorun-1007 | 23 | 8 | 41 | 17/31 | 54 | RUS 10.8% | 24% | hungary:HUN, ireland:IRE, germany:DEU, bulgaria:BUL | GBR DEU CHN FRA RUS OTT |
| autorun-1008 | 26 | 9 | 37 | 12/29 | 68 | RUS 10.8% | 23% | germany:DEU, ireland:IRE | GBR CHN DEU FRA JAP OTT |
| autorun-1009 | 16 | 5 | 28 | 9/30 | 68 | RUS 10.9% | 23% | germany:DEU, bohemia:BOH, ireland:IRE | GBR FRA CHN DEU OTT ESP |
| autorun-1010 | 25 | 8 | 34 | 15/33 | 58 | RUS 10.8% | 24% | germany:DEU, hungary:HUN, bohemia:BOH, ireland:IRE | GBR CHN FRA OTT JAP RUS |
| autorun-1011 | 28 | 8 | 18 | 9/32 | 58 | RUS 10.8% | 23% | germany:DEU | GBR DEU FRA CHN OTT JAP |

## Maior Estado por década (primeira execução)

- 1850: RUS 9.8% · 119 Estados
- 1860: RUS 9.8% · 111 Estados
- 1870: RUS 10.1% · 110 Estados
- 1880: RUS 10.2% · 106 Estados
- 1890: RUS 10.3% · 102 Estados
- 1900: RUS 11.0% · 98 Estados
- 1910: RUS 11.0% · 97 Estados

## Crônica resumida (primeira execução, importância 3)

- 1840: Reino Unido exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Império Qing abre os portos depois do tratado com Reino Unido.
- 1840: Tratado desigual: Império Qing concede a Reino Unido portos de tratado em Cantão, Hong Kong, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Qing aceita um tratado desigual a Reino Unido.
- 1840: Reino Unido exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Tratado desigual: Império Qing concede a Reino Unido portos de tratado em Mukden, Nanquim, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Qing aceita um tratado desigual a Reino Unido.
- 1840: Países Baixos convoca um congresso em Amsterdã: "O tratado imposto por Império Otomano". Delegações de Império Austríaco, Império Qing, Espanha, Reino Unido, Países Baixos, Império Otomano, Pérsia, Prússia, Império Russo.
- 1840: Países Baixos exige de Sultanatos Malaios reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Sem guerra: Sultanatos Malaios indenização de 6 e desculpas públicas a Países Baixos.
- 1840: Egito: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Gwalior: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Hyderabad: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Joseon: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: O Congresso de Amsterdã chega a um acordo: Rever o tratado: Império Otomano devolve Acre e Nablus, Alepo, Beirute (Monte Líbano), Creta, Damasco (Hauran), Jerusalém, e a nova fronteira fica garantida.
- 1840: As potências reunidas em Amsterdã garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1840: Império Russo e Imamato do Cáucaso fazem a paz na guerra russo-caucasiano de 1840: Imamato do Cáucaso cede Adigueia (Circássia ocidental), Chechênia.
- 1840: Califado de Socoto exige de Bornu reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Sem guerra: Bornu indenização de 8 e desculpas públicas a Califado de Socoto.
- 1840: França e Emirado de Abd el-Kader fazem a paz na guerra francês-argelino de 1840: Emirado de Abd el-Kader cede Tébessa, Tlemcen, Ziban.
- 1840: Reino Unido convoca um congresso em Londres: "O tratado imposto por França". Delegações de França, Reino Unido, Império Otomano, Portugal, Império Russo.
- 1841: França exige de Japão reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1841: Japão abre os portos depois do tratado com França.
- 1841: Tratado desigual: Japão concede a França portos de tratado em Quioto, Nagasáqui, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1841: Sem guerra: Japão aceita um tratado desigual a França.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: França devolve Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Companhia das Índias Orientais exige de Império Sikh a cessão de Punjab, com prazo de 3 meses.
- 1841: Sem guerra: Império Sikh cede Punjab a Companhia das Índias Orientais.
- 1841: Império Sikh exige de Sinde a cessão de Sukkur, com prazo de 3 meses.
- 1841: Sem guerra: Sinde cede Sukkur a Império Sikh.
- 1841: Reino Unido convoca um congresso em Londres: "O tratado imposto por Império Sikh". Delegações de Império Qing, Espanha, França, Reino Unido, Japão, Países Baixos, Império Otomano, Pérsia, Império Russo, Sião, Império Sikh, Sinde, Đại Nam.
- 1841: Axânti: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Império Qing: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Grécia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Toscana: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Conde Herman Wedel Jarlsberg morre sem herdeiro direto; crise sucessória em Noruega: Carl Boström assume, contestado.
- 1841: O Congresso de Londres adota: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida. Império Sikh tem 3 meses para acatar ou recusar.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1842: Império Austríaco exige de Sião reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1842: França exige de Império Otomano reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1842: Tratado desigual: Sião concede a Império Austríaco portos de tratado em Chachoengsao, Krabi, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1842: Sem guerra: Sião aceita um tratado desigual a Império Austríaco.
- 1842: Tratado desigual: Império Otomano concede a França portos de tratado em Esmirna (Aidin), Adrianópolis, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1842: Sem guerra: Império Otomano aceita um tratado desigual a França.
- 1842: Revolta em Reino Unido: revogação da união (irlanda) tomam Ulster, Connacht, Cork e outras províncias.
- 1842: Lucca: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1842: Sardenha-Piemonte: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1842: Império Russo declara guerra a Imamato do Cáucaso.
- 1843: Xá Shuja morre sem herdeiro direto; crise sucessória em Afeganistão: Leopoldo Lindqvist assume, contestado.
- 1843: Imamato do Cáucaso deixa de existir; suas terras passam a Império Russo.
- 1843: Império Russo e Imamato do Cáucaso fazem a paz na guerra russo-caucasiano de 1842: Imamato do Cáucaso cede Daguestão.
- 1843: Império Russo concede a Polônia um Estado próprio, como domínio no seu império.
- 1843: Revolta em Império Russo: nacionalistas poloneses tomam Brest-Litovsk (Polésia), Grodno, Kovno e outras províncias.
- 1843: França intervém em apoio à revolta em Império Russo.
- 1843: Muhammad Ali Shah morre sem herdeiro direto; crise sucessória em Oudh: Jorge de Valmont assume, contestado.
- 1843: Império Otomano exige de Iêmen reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1843: Sem guerra: Iêmen indenização de 2 e desculpas públicas a Império Otomano.
- 1844: Império Austríaco exige de Pérsia reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1844: França declara guerra a Emirado de Abd el-Kader.
- 1844: França rompe a garantia do Congresso de Londres. Império Otomano acodem a Emirado de Abd el-Kader.
- 1844: Império Russo concede a Finlândia um Estado próprio, como domínio no seu império.
- 1844: Prússia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Império Russo: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Đại Nam: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Companhia das Índias Orientais exige de Sinde a cessão de Haiderabade do Sinde, com prazo de 3 meses.
- 1844: Sem guerra: Sinde cede Haiderabade do Sinde a Companhia das Índias Orientais.
- 1844: Império Qing convoca um congresso em Pequim: "O tratado imposto por Companhia das Índias Orientais". Delegações de Afeganistão, Império Qing, Espanha, Reino Unido, Japão, Países Baixos, Império Otomano, Pérsia, Império Russo, Império Sikh, Sinde, Đại Nam.
- 1844: O Congresso de Pequim adota: Rever o tratado: Companhia das Índias Orientais devolve Haiderabade do Sinde, Punjab, e a nova fronteira fica garantida. Companhia das Índias Orientais tem 3 meses para acatar ou recusar.
- 1844: França e Emirado de Abd el-Kader fazem a paz na guerra francês-argelino de 1844: Emirado de Abd el-Kader cede Ouled Naïl, Tébessa, Tlemcen, Ziban.
- 1845: O Congresso de Pequim chega a um acordo: Rever o tratado: Companhia das Índias Orientais devolve Haiderabade do Sinde, Punjab, e a nova fronteira fica garantida.
- 1845: As potências reunidas em Pequim garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1845: Reino Unido convoca um congresso em Londres: "O tratado imposto por França". Delegações de França, Reino Unido, Império Otomano, Portugal, Califado de Socoto.
- 1845: Pânico financeiro: bancos quebram de Londres a Viena e a crise de 1845 se espalha pelas cidades industriais.
- 1845: Revolta em França: republicanos tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1845: O Congresso de Londres adota: Rever o tratado: França devolve Ouled Naïl, Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida. França tem 3 meses para acatar ou recusar.
- 1845: O Congresso de Londres chega a um acordo: Rever o tratado: França devolve Ouled Naïl, Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida.
- 1845: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1845: Reino das Duas Sicílias: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1845: França: o regime muda de monarquia constitucional para república (revolução).
- 1845: Revolução vitoriosa em República Francesa: republicanos impõem sua vontade. A notícia corre as fronteiras.
- 1845: Revolta em Anhalt: nacionalistas (alemão) tomam Anhalt.
- 1845: Revolta em Cidade Livre de Frankfurt: nacionalistas alemães tomam Frankfurt.
- 1845: Revolta em Nassau: nacionalistas (alemão) tomam Nassau.
- 1846: Revolta em Império Austríaco: nacionalistas italianos (lombardia-vêneto) tomam Mântua, Milão, Trento e outras províncias.
- 1846: Os revolucionários de Anhalt proclamam a união com Reino da Prússia.
- 1846: Anhalt deixa de existir; suas terras passam a Reino da Prússia.
- 1846: Revolta em Dinamarca: nacionalistas alemães de schleswig-holstein tomam Holstein, Schleswig.
- 1846: Revolução vitoriosa em Cidade Livre de Frankfurt: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1846: Os revolucionários de Nassau proclamam a união com Reino da Prússia.
- 1846: Nassau deixa de existir; suas terras passam a Reino da Prússia.
- 1846: Venezuela exige de Nova Granada a cessão de Norte de Santander, com prazo de 3 meses.
- 1846: Hanôver: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1846: Revolta em Noruega: patriotas noruegueses tomam Bergen, Buskerud, Cristiânia e outras províncias.
- 1846: Acordo mediado: Nova Granada indenização de 4 a Venezuela.
- 1846: Revolta em Württemberg: nacionalistas alemães tomam Alta Suábia, Hohenzollern, Estugarda.
- 1846: Revolta em Hesse-Darmstadt: nacionalistas (alemão) tomam Alto Hesse, Darmstadt, Mainz.
- 1846: Kharak Singh morre sem herdeiro direto; crise sucessória em Império Sikh: Frederico Vasquez assume, contestado.
- 1846: Ranavalona I morre sem herdeiro direto; crise sucessória em Madagascar: Constantino Brandt assume, contestado.
- 1846: Revolução vitoriosa em Noruega: patriotas noruegueses impõem sua vontade e República Norueguês se torna independente. A notícia corre as fronteiras.
- 1846: Revolta em Reino de Hanôver: liberais constitucionais tomam Hanôver, Osnabrück.
- 1846: Revolta em Hesse-Kassel: liberais constitucionais tomam Kassel.
- 1846: Revolta em Estados Turíngios: nacionalistas alemães tomam Turíngia.
- 1847: Reino Unido exige de Reino de Joseon reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1847: Reino de Joseon abre os portos depois do tratado com Reino Unido.
- 1847: Tratado desigual: Reino de Joseon concede a Reino Unido portos de tratado em Gangwon, North Gyeongsang, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1847: Sem guerra: Reino de Joseon aceita um tratado desigual a Reino Unido.
- 1847: Os revolucionários de Württemberg proclamam a união com Império Austríaco.
- 1847: Württemberg deixa de existir; suas terras passam a Império Austríaco.
- 1847: Portugal: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1847: Cidade Livre de Cracóvia deixa de existir; suas terras passam a Império Austríaco.
- 1847: Império Austríaco anexa Cidade Livre de Cracóvia.
- 1847: México exige de República do Texas a cessão de Austin, Texas Setentrional, Texas Oriental, com prazo de 3 meses.
- 1847: Os revolucionários de Hesse-Darmstadt proclamam a união com Reino da Prússia.
- 1847: Hesse-Darmstadt deixa de existir; suas terras passam a Reino da Prússia.
- 1847: Revolução vitoriosa em Reino de Hanôver: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1847: Hesse-Kassel: o regime muda de monarquia absoluta para monarquia constitucional (revolução).
- 1847: Revolução vitoriosa em Hesse-Kassel: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1847: Os revolucionários de Estados Turíngios proclamam a união com Reino da Prússia.
