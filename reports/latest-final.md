# Autorun 2026-10-11 — final

Runs: 5 · seeds 9200..9204 · até 1914 · resistência 50 · fidelidade 60 · volatilidade 50 · jogador none · 196 s

| Critério | Resultado |
|---|---|
| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | OK |
| A3 sem bola de neve (≤45% das províncias) | OK (máx 10.9%) |
| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | OK |
| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | FALHA (média 117 ms, máx turno 1700 ms, ano 4560 ms) |
| W-A2 conquistas só em regiões de interesse | OK (0 fora) |
| W-A4 ≥60% das jogadas sem guerra | OK (82% de 493) |
| W-A8 protegidos sofrem ≥50% menos exigências | FALHA (0.89 vs 1.77 por 100 Estados-ano; 18.2 protegidos no fim) |
| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | OK (nenhum) |
| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | OK (—, CHN+USA, —, USA, CHN+USA) |
| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | OK (12→79%, 12→84%, 12→82%, 13→78%, 13→84%) |
| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | FALHA (rifled 1850.8, breech 1867.5, modern 1889.4, steam 1860.5) |
| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | OK (mundo 1,7 bi; CHN 474.1, FRA 40.5, USA 85.8, BRA 22.1, ARG 7; Europa→Novo Mundo 36.7 mi) |


## Médias

Guerras 28.4 (duração média 11.6 meses) · revoluções 40.6 · ondas 6.6 · unificações 14.8 · dissoluções 36.4 · mudanças de regime 55.4 · congressos 50.6 (bem-sucedidos 47.4; mediações 16.8, guerras encerradas por congresso 11.6) · guerras começadas na Europa 17.8 · partidos fundados 13.8 e dissolvidos 2.6 · golpes 1 · falências 6.6 · províncias que trocaram de dono 26.4% · 117 ms/turno

## Por execução

| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |
|---|---|---|---|---|---|---|---|---|---|
| autorun-9200 | 21 | 4 | 36 | 9/35 | 42 | RUS 10.8% | 29% | germany:DEU, bulgaria:BUL, hungary:HUN, bohemia:BOH | GBR FRA USA CHN DEU EIC |
| autorun-9201 | 27 | 7 | 47 | 17/36 | 62 | RUS 10.8% | 26% | poland:POL, ireland:IRE | FRA AUS GBR JAP CHN ESP |
| autorun-9202 | 37 | 7 | 41 | 12/35 | 71 | RUS 10.8% | 28% | germany:DEU, ireland:IRE, bulgaria:BUL, catalonia:CAT | GBR FRA AUS USA RUS DEU |
| autorun-9203 | 24 | 7 | 35 | 18/38 | 50 | RUS 10.9% | 23% | ireland:IRE, hungary:HUN, germany:DEU | GBR FRA AUS USA DEU NLD |
| autorun-9204 | 33 | 8 | 44 | 18/38 | 52 | RUS 10.8% | 26% | bulgaria:BUL, hungary:HUN, germany:DEU, bohemia:BOH | GBR FRA CHN ESP AUS DEU |

## Maior Estado por década (primeira execução)

- 1850: RUS 9.7% · 115 Estados
- 1860: RUS 7.4% · 115 Estados
- 1870: CHN 8.1% · 112 Estados
- 1880: CHN 9.0% · 108 Estados
- 1890: CHN 9.9% · 106 Estados
- 1900: CHN 10.0% · 103 Estados
- 1910: CHN 10.0% · 101 Estados

## Crônica resumida (primeira execução, importância 3)

- 1840: Prússia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Reino Unido exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Império Qing abre os portos depois do tratado com Reino Unido.
- 1840: Tratado desigual: Império Qing concede a Reino Unido portos de tratado em Cantão, Hong Kong, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Qing aceita um tratado desigual a Reino Unido.
- 1840: Egito convoca um congresso em Cairo: "O tratado imposto por Império Otomano". Delegações de Império Austríaco, Reino Unido, Império Otomano, Reino da Prússia.
- 1840: As potências reunidas em Cairo garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1840: O Congresso de Cairo não revê o tratado. O tratado de Império Otomano é mantido: as potências o reconhecem e o garantem. 146 pela revisão × 182 pelo tratado.
- 1840: Ranavalona I morre sem herdeiro direto; crise sucessória em Madagascar: Jorge Kristensen assume, contestado.
- 1840: Império Russo vence a guerra russo-caucasiano de 1840; Imamato do Cáucaso cede Adigueia (Circássia ocidental), Chechênia.
- 1840: Conde Herman Wedel Jarlsberg morre sem herdeiro direto; crise sucessória em Noruega: Erik Gripenstedt assume, contestado.
- 1840: França vence a guerra francês-argelino de 1840; Emirado de Abd el-Kader cede Ouled Naïl, Tébessa, Tlemcen, Ziban.
- 1840: Reino Unido convoca um congresso em Londres: "O tratado imposto por França". Delegações de França, Reino Unido, Reino da Prússia, Império Russo.
- 1840: O Congresso de Londres adota: Rever o tratado: França devolve Ouled Naïl, Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida. França tem 3 meses para acatar ou recusar.
- 1841: Companhia das Índias Orientais exige de Nepal reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1841: Sem guerra: Nepal indenização de 6 e desculpas públicas a Companhia das Índias Orientais.
- 1841: Toscana: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: França devolve Ouled Naïl, Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Confederação Argentina exige de Araucanía a cessão de Pampas, Neuquén, com prazo de 3 meses.
- 1841: Sem guerra: Araucanía cede Pampas, Neuquén a Confederação Argentina.
- 1841: Reino da Prússia convoca um congresso em Berlim: "O tratado imposto por Império Russo". Delegações de Império Austríaco, França, Reino da Prússia, Império Russo.
- 1841: Peru exige de Bolívia a cessão de La Paz, com prazo de 3 meses.
- 1841: Império Sikh exige de Sinde a cessão de Sukkur, com prazo de 3 meses.
- 1841: Sem guerra: Sinde cede Sukkur a Império Sikh.
- 1841: Reino Unido convoca um congresso em Londres: "O tratado imposto por Império Sikh". Delegações de França, Reino Unido, Império Sikh, Sinde.
- 1841: Reino Unido convoca um congresso em Londres: "O tratado imposto por Confederação Argentina". Delegações de Confederação Argentina, Reino Unido, Araucanía.
- 1841: As potências reunidas em Berlim garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: O Congresso de Berlim não revê o tratado. O tratado de Império Russo é mantido: as potências o reconhecem e o garantem. 69 pela revisão × 161 pelo tratado.
- 1841: O Congresso de Londres adota: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida. Império Sikh tem 3 meses para acatar ou recusar.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Kharak Singh morre sem herdeiro direto; crise sucessória em Império Sikh: Carlos Brandt assume, contestado.
- 1841: Sardenha-Piemonte exige de Estados Pontifícios a cessão de Roma, com prazo de 3 meses.
- 1841: Sem guerra: Estados Pontifícios cede Roma a Sardenha-Piemonte.
- 1841: Peru mobiliza o exército contra Bolívia.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Confederação Argentina devolve Pampas, Neuquén, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Reino das Duas Sicílias convoca um congresso em Nápoles: "O tratado imposto por Sardenha-Piemonte". Delegações de Império Austríaco, França, Reino Unido, Estados Pontifícios, Reino da Prússia, Império Russo, Sardenha-Piemonte, Reino das Duas Sicílias.
- 1841: Mir Nur Muhammad Talpur morre sem herdeiro direto; crise sucessória em Sinde: Leopoldo Arslan assume, contestado.
- 1841: Peru declara guerra a Bolívia.
- 1841: Império Russo exige de Império Otomano a cessão de Constantinopla, Adrianópolis, Varna, com prazo de 3 meses.
- 1841: O Congresso de Nápoles adota: Rever o tratado: Sardenha-Piemonte devolve Roma, e a nova fronteira fica garantida. Sardenha-Piemonte tem 3 meses para acatar ou recusar.
- 1841: Rajendra Bikram Shah morre sem herdeiro direto; crise sucessória em Nepal: Alexandre Novak assume, contestado.
- 1842: Sardenha-Piemonte: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1842: O Congresso de Nápoles chega a um acordo: Rever o tratado: Sardenha-Piemonte devolve Roma, e a nova fronteira fica garantida.
- 1842: As potências reunidas em Nápoles garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1842: Minh Mạng morre sem herdeiro direto; crise sucessória em Đại Nam: Leopoldo Ardeleanu assume, contestado.
- 1842: Revolta em Império Russo: nacionalistas poloneses tomam Augustów (Białystok e Suwałki), Kalisz, Kielce e outras províncias.
- 1842: Reino Unido intervém em apoio à revolta em Império Russo.
- 1842: Revolta em Reino da Prússia: nacionalistas alemães tomam Aachen, Berlim, Breslau e outras províncias.
- 1843: Companhia das Índias Orientais exige de Afeganistão uma indenização de 23, com prazo de 3 meses.
- 1843: Sem guerra: Afeganistão indenização de 23 a Companhia das Índias Orientais.
- 1843: Império Russo concede a Finlândia um Estado próprio, como domínio no seu império.
- 1843: Revolução vitoriosa em Reino da Prússia: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1844: França: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1844: Japão: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Revolta em Reino Unido: revogação da união (irlanda) tomam Ulster, Connacht, Cork e outras províncias.
- 1844: Revolta em Império Otomano: nacionalistas gregos tomam Constantinopla, Chipre, Dardanelos (Biga) e outras províncias.
- 1844: Império Russo intervém em apoio à revolta em Império Otomano.
- 1844: Daoguang morre sem herdeiro direto; crise sucessória em Império Qing: Kangxi Zhang assume, contestado.
- 1844: Gaspard-Théodore de la Fontaine morre sem herdeiro direto; crise sucessória em Luxemburgo: Johann von Moltke assume, contestado.
- 1845: Companhia das Índias Orientais exige de Império Sikh uma indenização de 66, com prazo de 3 meses.
- 1845: Sem guerra: Império Sikh indenização de 66 a Companhia das Índias Orientais.
- 1845: As províncias sublevadas de Império Otomano votam a união com Grécia.
- 1845: Revolução vitoriosa em Império Otomano: nacionalistas gregos impõem sua vontade e Grécia se torna independente. A notícia corre as fronteiras.
- 1845: Guilherme, Príncipe de Orange morre sem herdeiro direto; crise sucessória em Países Baixos: Abraham van Hall assume, contestado.
- 1845: Mzilikazi morre sem herdeiro direto; crise sucessória em Matabelelândia: Jorge Arslan assume, contestado.
- 1846: Revolta em Império Austríaco: nacionalistas italianos (lombardia-vêneto) tomam Mântua, Milão, Trento e outras províncias.
- 1846: Império Russo concede a Polônia um Estado próprio, como domínio no seu império.
- 1847: Anhalt: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Mysore: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Império Russo exige de Império do Japão reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1847: Revolta em Anhalt: nacionalistas (alemão) tomam Anhalt.
- 1847: Companhia das Índias Orientais exige de Nepal reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1847: Sem guerra: Nepal indenização de 6 e desculpas públicas a Companhia das Índias Orientais.
- 1847: Revolta em Reino da França: legitimistas tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1847: Mihail Sturdza morre sem herdeiro direto; crise sucessória em Moldávia: Alexandru Brătianu assume, contestado.
- 1847: Muhammad Ali Shah morre sem herdeiro direto; crise sucessória em Oudh: Constantino Lindqvist assume, contestado.
- 1847: Os revolucionários de Anhalt proclamam a união com Reino da Prússia.
- 1847: Anhalt deixa de existir; suas terras passam a Reino da Prússia.
- 1847: Muhammad Ali Paxá morre sem herdeiro direto; crise sucessória em Egito: Tawfiq al-Halabi assume, contestado.
- 1847: Cidade Livre de Cracóvia deixa de existir; suas terras passam a Império Austríaco.
- 1847: Império Austríaco anexa Cidade Livre de Cracóvia.
- 1847: Paz branca encerra a guerra peruano-boliviano de 1841.
- 1847: Reino da França: o regime muda de monarquia parlamentar para monarquia absoluta (restauração).
- 1847: Revolução vitoriosa em Reino da França: legitimistas impõem sua vontade. A notícia corre as fronteiras.
- 1848: Império Qing: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: Hanôver: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: Pânico financeiro: bancos quebram de Londres a Viena e a crise de 1848 se espalha pelas cidades industriais.
- 1848: Revolta em Hesse-Kassel: nacionalistas (alemão) tomam Kassel.
- 1848: Württemberg deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Saxônia deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Hesse-Darmstadt deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Hesse-Kassel deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Estados Turíngios deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Baden deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Nassau deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Cidade Livre de Frankfurt deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Reino da Prússia proclama Alemanha; Württemberg, Saxônia, Hesse-Darmstadt, Hesse-Kassel, Estados Turíngios, Baden, Nassau, Cidade Livre de Frankfurt integram o novo Estado.
- 1848: Império Russo exige de Pérsia reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1848: Lucca deixa de existir; suas terras passam a Grão-Ducado da Toscana.
- 1848: Grão-Ducado da Toscana anexa Lucca.
- 1848: Reino das Duas Sicílias exige de Estados Pontifícios a cessão de Roma, Marcas, Úmbria, com prazo de 3 meses.
- 1848: Xá Shuja morre sem herdeiro direto; crise sucessória em Afeganistão: Leopoldo Vasquez assume, contestado.
- 1848: Revolta em Saxe-Weimar-Eisenach: nacionalistas alemães tomam Weimar.
- 1849: Império Alemão: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1849: Revolta em Baviera: nacionalistas alemães tomam Alto Palatinado, Baixa Baviera, Munique e outras províncias.
- 1849: Revolução vitoriosa em Saxe-Weimar-Eisenach: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1849: Revolta em Dinamarca: nacionalistas alemães de schleswig-holstein tomam Holstein, Schleswig.
- 1849: Revolta em Cidade Livre de Hamburgo: nacionalistas (alemão) tomam Hamburgo.
- 1849: Revolta em Cidade Livre de Bremen: nacionalistas (alemão) tomam Bremen.
- 1849: Companhia das Índias Orientais exige de Afeganistão uma indenização de 22, com prazo de 3 meses.
- 1849: Sem guerra: Afeganistão indenização de 22 a Companhia das Índias Orientais.
- 1849: Omar Ali Saifuddin II morre sem herdeiro direto; crise sucessória em Sultanato de Brunei: Carlos Ardeleanu assume, contestado.
- 1849: Revolução vitoriosa em Baviera: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1849: Os revolucionários de Cidade Livre de Hamburgo proclamam a união com Reino de Hanôver.
- 1849: Cidade Livre de Hamburgo deixa de existir; suas terras passam a Reino de Hanôver.
- 1849: Revolta em Cidade Livre de Lübeck: nacionalistas (alemão) tomam Lübeck.
- 1849: Os revolucionários de Cidade Livre de Bremen proclamam a união com Reino de Hanôver.
