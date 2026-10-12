# Autorun 2026-10-12 — g0160

Runs: 3 · seeds 1000..1002 · até 1914 · resistência 50 · fidelidade 60 · volatilidade 50 · jogador none · 137 s

| Critério | Resultado |
|---|---|
| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | OK |
| A3 sem bola de neve (≤45% das províncias) | OK (máx 11.3%) |
| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | FALHA |
| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | FALHA (média 148.7 ms, máx turno 2238 ms, ano 4014 ms) |
| W-A2 conquistas só em regiões de interesse | OK (0 fora) |
| W-A4 ≥60% das jogadas sem guerra | OK (89% de 263) |
| W-A8 protegidos sofrem ≥50% menos exigências | FALHA (1.06 vs 1.42 por 100 Estados-ano; 20.3 protegidos no fim) |
| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | OK (nenhum) |
| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | OK (CHN, CHN+USA, CHN+EGY+USA) |
| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | FALHA (0→0%, 0→0%, 0→0%) |
| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | OK (rifled 1851.1, breech 1866.6, modern 1886.3, steam 1859.3) |
| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | FALHA (mundo 1,8 bi; CHN 434.7, FRA 33.4, USA 77.4, BRA 22.1, ARG 9.2; Europa→Novo Mundo 0 mi) |


## Médias

Guerras 16.7 (duração média 11 meses) · revoluções 38.7 · ondas 8.7 · unificações 15.3 · dissoluções 33.7 · mudanças de regime 53 · congressos 40.7 (bem-sucedidos 40.3; mediações 15, guerras encerradas por congresso 11) · guerras começadas na Europa 10 · partidos fundados 15.3 e dissolvidos 5.7 · golpes 1 · falências 5.7 · províncias que trocaram de dono 24.3% · 148.7 ms/turno

## Por execução

| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |
|---|---|---|---|---|---|---|---|---|---|
| autorun-1000 | 13 | 8 | 43 | 17/33 | 49 | RUS 11.3% | 26% | hungary:HUN, germany:DEU, bohemia:BOH, bulgaria:BUL | FRA GBR DEU CHN RUS NLD |
| autorun-1001 | 19 | 6 | 33 | 13/33 | 52 | RUS 10.8% | 24% | germany:DEU, ireland:IRE | GBR FRA AUS CHN DEU JAP |
| autorun-1002 | 18 | 12 | 40 | 16/35 | 58 | RUS 10.8% | 23% | hungary:HUN | FRA GBR OTT CHN PRU JAP |

## Maior Estado por década (primeira execução)

- 1850: RUS 9.6% · 121 Estados
- 1860: RUS 9.9% · 111 Estados
- 1870: RUS 10.2% · 109 Estados
- 1880: RUS 10.2% · 111 Estados
- 1890: RUS 10.9% · 108 Estados
- 1900: RUS 11.3% · 103 Estados
- 1910: RUS 11.3% · 102 Estados

## Crônica resumida (primeira execução, importância 3)

- 1840: Império Austríaco exige de Império Otomano reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Reino Unido exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Tratado desigual: Império Otomano concede a Império Austríaco portos de tratado em Esmirna (Aidin), Bursa, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Otomano aceita um tratado desigual a Império Austríaco.
- 1840: Império Qing abre os portos depois do tratado com Reino Unido.
- 1840: Tratado desigual: Império Qing concede a Reino Unido portos de tratado em Cantão, Hong Kong, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Qing aceita um tratado desigual a Reino Unido.
- 1840: Países Baixos exige de Sultanatos Malaios reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Sem guerra: Sultanatos Malaios indenização de 6 e desculpas públicas a Países Baixos.
- 1840: Egito: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Gwalior: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Hyderabad: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Joseon: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Império Russo vence a guerra russo-caucasiano de 1840; Imamato do Cáucaso cede Adigueia (Circássia ocidental), Chechênia.
- 1840: Califado de Socoto exige de Bornu reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Sem guerra: Bornu indenização de 6 e desculpas públicas a Califado de Socoto.
- 1840: França vence a guerra francês-argelino de 1840; Emirado de Abd el-Kader cede Ouled Naïl, Tébessa, Tlemcen, Ziban.
- 1840: Reino Unido convoca um congresso em Londres: "O tratado imposto por França". Delegações de França, Reino Unido, Império Otomano, Portugal, Império Russo.
- 1841: Império Austríaco exige de Pérsia reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1841: Sem guerra: Pérsia indenização de 58 e desculpas públicas a Império Austríaco.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: França devolve Ouled Naïl, Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Revolta em Império Otomano: nacionalistas gregos tomam Constantinopla, Dardanelos (Biga), Adrianópolis e outras províncias.
- 1841: Conde Herman Wedel Jarlsberg morre sem herdeiro direto; crise sucessória em Noruega: Gustaf Gripenstedt assume, contestado.
- 1841: Companhia das Índias Orientais exige de Império Sikh a cessão de Punjab, com prazo de 3 meses.
- 1841: Sem guerra: Império Sikh cede Punjab a Companhia das Índias Orientais.
- 1841: Império Sikh exige de Sinde a cessão de Sukkur, com prazo de 3 meses.
- 1841: Sem guerra: Sinde cede Sukkur a Império Sikh.
- 1841: Império Russo convoca um congresso em São Petersburgo: "O tratado imposto por Companhia das Índias Orientais". Delegações de Império Qing, Espanha, França, Reino Unido, Japão, Países Baixos, Império Otomano, Pérsia, Império Russo, Sião, Império Sikh, Đại Nam.
- 1841: Egito convoca um congresso em Cairo: "O tratado imposto por Império Otomano". Delegações de Império Austríaco, Império Qing, Espanha, França, Reino Unido, Japão, Países Baixos, Império Otomano, Pérsia, Prússia, Império Russo, Sião, Império Sikh, Đại Nam.
- 1841: Reino Unido convoca um congresso em Londres: "O tratado imposto por Império Sikh". Delegações de Império Qing, Espanha, França, Reino Unido, Japão, Países Baixos, Império Otomano, Pérsia, Império Russo, Sião, Império Sikh, Sinde, Đại Nam.
- 1841: Axânti: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Império Qing: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Grécia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: Toscana: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: O Congresso de Cairo adota: Rever o tratado: Império Otomano devolve Acre e Nablus, Alepo, Beirute (Monte Líbano), Creta, Damasco (Hauran), Jerusalém, e a nova fronteira fica garantida. Império Otomano tem 3 meses para acatar ou recusar.
- 1841: O Congresso de Cairo chega a um acordo: Rever o tratado: Império Otomano devolve Acre e Nablus, Alepo, Beirute (Monte Líbano), Creta, Damasco (Hauran), Jerusalém, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Cairo garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: O Congresso de Londres adota: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida. Império Sikh tem 3 meses para acatar ou recusar.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: As potências reunidas em São Petersburgo garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: O Congresso de São Petersburgo não revê o tratado. O tratado de Companhia das Índias Orientais é mantido: as potências o reconhecem e o garantem. 203 pela revisão × 265 pelo tratado.
- 1841: Revolta em Império Russo: nacionalistas poloneses tomam Augustów (Białystok e Suwałki), Kalisz, Kielce e outras províncias.
- 1841: Reino Unido intervém em apoio à revolta em Império Russo.
- 1842: Tharrawaddy morre sem herdeiro direto; crise sucessória em Birmânia: Jorge Novak assume, contestado.
- 1842: Império Austríaco exige de Japão reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1842: França exige de Reino de Joseon reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1842: Japão abre os portos depois do tratado com Império Austríaco.
- 1842: Tratado desigual: Japão concede a Império Austríaco portos de tratado em Quioto, Nagasáqui, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1842: Sem guerra: Japão aceita um tratado desigual a Império Austríaco.
- 1842: Reino de Joseon abre os portos depois do tratado com França.
- 1842: Tratado desigual: Reino de Joseon concede a França portos de tratado em Gangwon, North Chungcheong, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1842: Sem guerra: Reino de Joseon aceita um tratado desigual a França.
- 1842: Lucca: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1842: Sardenha-Piemonte: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1843: Império Russo concede a Polônia um Estado próprio, como domínio no seu império.
- 1843: Reino Unido convoca um congresso em Londres: "O tratado imposto por Império Russo". Delegações de Império Austríaco, Baviera, Bélgica, Dinamarca, Espanha, França, Reino Unido, Países Baixos, Portugal, Prússia, Império Russo, Reino da Sardenha, Saxônia, Reino das Duas Sicílias, Suécia, Confederação Suíça.
- 1843: O Congresso de Londres adota: Rever o tratado: Império Russo devolve Adigueia (Circássia ocidental), Chechênia, e a nova fronteira fica garantida. Império Russo tem 3 meses para acatar ou recusar.
- 1843: O Congresso de Londres chega a um acordo: Rever o tratado: Império Russo devolve Adigueia (Circássia ocidental), Chechênia, e a nova fronteira fica garantida.
- 1843: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1843: Império Otomano exige de Iêmen reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1843: Sem guerra: Iêmen indenização de 2 e desculpas públicas a Império Otomano.
- 1844: França exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1844: Tratado desigual: Império Qing concede a França portos de tratado em Cantão, Hong Kong, extraterritorialidade, teto de tarifa.
- 1844: Sem guerra: Império Qing aceita um tratado desigual a França.
- 1844: Venezuela exige de Nova Granada a cessão de Norte de Santander, com prazo de 3 meses.
- 1844: Império Russo concede a Finlândia um Estado próprio, como domínio no seu império.
- 1844: Prússia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Império Russo: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Đại Nam: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Companhia das Índias Orientais exige de Sinde a cessão de Haiderabade do Sinde, com prazo de 3 meses.
- 1844: Venezuela mobiliza o exército contra Nova Granada.
- 1844: Acordo mediado: Nova Granada indenização de 4 a Venezuela.
- 1844: Sem guerra: Sinde cede Haiderabade do Sinde a Companhia das Índias Orientais.
- 1844: Império Qing convoca um congresso em Pequim: "O tratado imposto por Companhia das Índias Orientais". Delegações de Afeganistão, Império Qing, Espanha, França, Reino Unido, Japão, Países Baixos, Império Otomano, Pérsia, Império Russo, Império Sikh, Sinde, Đại Nam.
- 1844: O Congresso de Pequim adota: Rever o tratado: Companhia das Índias Orientais devolve Haiderabade do Sinde, e a nova fronteira fica garantida. Companhia das Índias Orientais tem 3 meses para acatar ou recusar.
- 1845: O Congresso de Pequim chega a um acordo: Rever o tratado: Companhia das Índias Orientais devolve Haiderabade do Sinde, e a nova fronteira fica garantida.
- 1845: As potências reunidas em Pequim garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1845: Pânico financeiro: bancos quebram de Londres a Viena e a crise de 1845 se espalha pelas cidades industriais.
- 1845: Revolta em Reino da Prússia: liberais constitucionais tomam Aachen, Berlim, Breslau e outras províncias.
- 1845: Revolta em Império Austríaco: nacionalistas húngaros tomam Agram, Arad, Debrecen e outras províncias.
- 1845: França intervém em apoio à revolta em Império Austríaco.
- 1845: Revolta em Cidade Livre de Frankfurt: nacionalistas alemães tomam Frankfurt.
- 1845: Reino das Duas Sicílias: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1845: Revolução vitoriosa em Reino da Prússia: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1845: Revolta em Anhalt: nacionalistas (alemão) tomam Anhalt.
- 1845: Revolta em Hesse-Kassel: liberais constitucionais tomam Kassel.
- 1845: Países Baixos exige de Sultanatos Malaios reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1845: Sem guerra: Sultanatos Malaios desculpas públicas a Países Baixos.
- 1845: Califado de Socoto exige de Bornu reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1845: Sem guerra: Bornu indenização de 7 e desculpas públicas a Califado de Socoto.
- 1845: Revolução vitoriosa em Cidade Livre de Frankfurt: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1845: Revolta em Oldemburgo: liberais constitucionais tomam Birkenfeld, Oldemburgo.
- 1845: Revolta em Hanôver: liberais constitucionais tomam Hanôver, Osnabrück.
- 1845: Revolta em Nassau: nacionalistas (alemão) tomam Nassau.
- 1846: Revolta em Reino Unido: revogação da união (irlanda) tomam Ulster, Connacht, Cork e outras províncias.
- 1846: Revolta em Hesse-Darmstadt: nacionalistas (alemão) tomam Alto Hesse, Darmstadt, Mainz.
- 1846: Os revolucionários de Anhalt proclamam a união com Reino da Prússia.
- 1846: Anhalt deixa de existir; suas terras passam a Reino da Prússia.
- 1846: Hesse-Kassel: o regime muda de monarquia absoluta para monarquia constitucional (revolução).
- 1846: Revolução vitoriosa em Hesse-Kassel: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1846: Oldemburgo: o regime muda de monarquia absoluta para monarquia constitucional (revolução).
- 1846: Revolução vitoriosa em Oldemburgo: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1846: Hanôver: o regime muda de monarquia absoluta para monarquia constitucional (revolução).
- 1846: Revolução vitoriosa em Reino de Hanôver: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1846: Os revolucionários de Nassau proclamam a união com Reino da Prússia.
- 1846: Nassau deixa de existir; suas terras passam a Reino da Prússia.
- 1846: Revolta em Württemberg: nacionalistas alemães tomam Alta Suábia, Hohenzollern, Estugarda.
- 1846: Os revolucionários de Hesse-Darmstadt proclamam a união com Reino da Prússia.
- 1846: Hesse-Darmstadt deixa de existir; suas terras passam a Reino da Prússia.
- 1846: Revolta em Dinamarca: eiderdinamarqueses (nacional-liberais) tomam Copenhague, Ilhas Faroé, Fiônia e outras províncias.
- 1846: Revolta em Mecklemburgo-Schwerin: liberais constitucionais tomam Mecklemburgo.
- 1846: Revolução vitoriosa em Império Austríaco: nacionalistas húngaros impõem sua vontade e Hungria se torna independente. A notícia corre as fronteiras.
- 1846: Revolta em Cidade Livre de Cracóvia: patriotas poloneses tomam Cracóvia.
- 1846: Revolta em Saxônia: nacionalistas alemães tomam Dresden, Leipzig.
- 1846: Revolta em França: legitimistas tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1846: Revolta em Saxe-Weimar-Eisenach: nacionalistas alemães tomam Weimar.
- 1846: Os revolucionários de Württemberg proclamam a união com Império Austríaco.
- 1846: Württemberg deixa de existir; suas terras passam a Império Austríaco.
