# Autorun 2026-10-11 — dbgnew

Runs: 3 · seeds 9200..9202 · até 1914 · resistência 50 · fidelidade 60 · volatilidade 50 · jogador none · 166 s

| Critério | Resultado |
|---|---|
| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | OK |
| A3 sem bola de neve (≤45% das províncias) | OK (máx 10.8%) |
| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | FALHA |
| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | FALHA (média 177.1 ms, máx turno 2969 ms, ano 5805 ms) |
| W-A2 conquistas só em regiões de interesse | OK (0 fora) |
| W-A4 ≥60% das jogadas sem guerra | OK (80% de 307) |
| W-A8 protegidos sofrem ≥50% menos exigências | FALHA (0.94 vs 1.68 por 100 Estados-ano; 16 protegidos no fim) |
| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | OK (nenhum) |
| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | OK (CHN+USA, CHN+USA, USA) |
| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | OK (13→77%, 11→76%, 9→83%) |
| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | OK (rifled 1850.8, breech 1867.8, modern 1889.6, steam 1859.6) |
| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | OK (mundo 1,7 bi; CHN 457.6, FRA 36.7, USA 85.3, BRA 22.7, ARG 6.4; Europa→Novo Mundo 29.2 mi) |


## Médias

Guerras 30.3 (duração média 13 meses) · revoluções 36 · ondas 6.7 · unificações 14.3 · dissoluções 34 · mudanças de regime 46.7 · congressos 43 (bem-sucedidos 39; mediações 13, guerras encerradas por congresso 10.7) · guerras começadas na Europa 20.3 · partidos fundados 12.7 e dissolvidos 3.3 · golpes 0.7 · falências 3.3 · províncias que trocaram de dono 27.2% · 177.1 ms/turno

## Por execução

| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |
|---|---|---|---|---|---|---|---|---|---|
| autorun-9200 | 17 | 10 | 34 | 13/34 | 40 | RUS 10.8% | 24% | germany:DEU, hungary:HUN | GBR FRA USA DEU CHN NLD |
| autorun-9201 | 33 | 6 | 39 | 19/34 | 47 | RUS 10.8% | 28% | poland:POL, germany:DEU, bohemia:BOH, ireland:IRE, bulgaria:BUL, hungary:HUN | GBR FRA DEU CHN JAP RUS |
| autorun-9202 | 41 | 4 | 35 | 11/34 | 53 | RUS 10.8% | 30% | germany:DEU, hungary:HUN, bohemia:BOH, catalonia:CAT | GBR FRA DEU CHN USA JAP |

## Maior Estado por década (primeira execução)

- 1850: RUS 9.7% · 119 Estados
- 1860: RUS 9.7% · 111 Estados
- 1870: RUS 9.6% · 110 Estados
- 1880: RUS 9.6% · 104 Estados
- 1890: RUS 9.6% · 102 Estados
- 1900: RUS 9.6% · 98 Estados
- 1910: RUS 9.6% · 97 Estados

## Crônica resumida (primeira execução, importância 3)

- 1840: Reino Unido exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Império Qing abre os portos depois do tratado com Reino Unido.
- 1840: Tratado desigual: Império Qing concede a Reino Unido portos de tratado em Cantão, Hong Kong, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Qing aceita um tratado desigual a Reino Unido.
- 1840: Egito convoca um congresso em Cairo: "O tratado imposto por Império Otomano". Delegações de Império Austríaco, Reino Unido, Império Otomano, Prússia.
- 1840: As potências reunidas em Cairo garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1840: O Congresso de Cairo não revê o tratado. O tratado de Império Otomano é mantido: as potências o reconhecem e o garantem. 146 pela revisão × 182 pelo tratado.
- 1840: Prússia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Império Russo vence a guerra russo-caucasiano de 1840; Imamato do Cáucaso cede Adigueia (Circássia ocidental), Chechênia.
- 1840: França vence a guerra francês-argelino de 1840; Emirado de Abd el-Kader cede Ouled Naïl, Tébessa, Tlemcen, Ziban.
- 1840: Revolta em Império Otomano: nacionalistas gregos tomam Constantinopla, Chipre, Dardanelos (Biga) e outras províncias.
- 1840: Império Russo intervém em apoio à revolta em Império Otomano.
- 1840: Reino Unido convoca um congresso em Londres: "O tratado imposto por França". Delegações de França, Reino Unido, Reino da Prússia.
- 1840: Conde Herman Wedel Jarlsberg morre sem herdeiro direto; crise sucessória em Noruega: Gustaf Boström assume, contestado.
- 1840: O Congresso de Londres adota: Rever o tratado: França devolve Ouled Naïl, Tébessa, Tlemcen, Ziban, e a nova fronteira fica garantida. França tem 3 meses para acatar ou recusar.
- 1841: Companhia das Índias Orientais exige de Nepal reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1841: Sem guerra: Nepal indenização de 6 e desculpas públicas a Companhia das Índias Orientais.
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
- 1841: Toscana: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1841: As potências reunidas em Berlim garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: O Congresso de Berlim não revê o tratado. O tratado de Império Russo é mantido: as potências o reconhecem e o garantem. 69 pela revisão × 161 pelo tratado.
- 1841: O Congresso de Londres adota: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida. Império Sikh tem 3 meses para acatar ou recusar.
- 1841: As províncias sublevadas de Império Otomano votam a união com Grécia.
- 1841: Revolução vitoriosa em Império Otomano: nacionalistas gregos impõem sua vontade e Grécia se torna independente. A notícia corre as fronteiras.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Maria Luísa morre sem herdeiro direto; crise sucessória em Parma: Urbano d'Azeglio assume, contestado.
- 1841: Império Russo exige de Canato de Kokand que Canato de Kokand aceite a proteção de Império Russo, como protetorado, com prazo de 3 meses.
- 1841: Sem guerra: Canato de Kokand aceita ser protetorado a Império Russo.
- 1841: Sardenha-Piemonte exige de Estados Pontifícios a cessão de Roma, com prazo de 3 meses.
- 1841: Sem guerra: Estados Pontifícios cede Roma a Sardenha-Piemonte.
- 1841: Peru mobiliza o exército contra Bolívia.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Confederação Argentina devolve Pampas, Neuquén, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Reino das Duas Sicílias convoca um congresso em Nápoles: "O tratado imposto por Sardenha-Piemonte". Delegações de Império Austríaco, França, Reino Unido, Estados Pontifícios, Reino da Prússia, Império Russo, Sardenha-Piemonte, Reino das Duas Sicílias.
- 1841: Peru declara guerra a Bolívia.
- 1841: O Congresso de Nápoles adota: Rever o tratado: Sardenha-Piemonte devolve Roma, e a nova fronteira fica garantida. Sardenha-Piemonte tem 3 meses para acatar ou recusar.
- 1842: O Congresso de Nápoles chega a um acordo: Rever o tratado: Sardenha-Piemonte devolve Roma, e a nova fronteira fica garantida.
- 1842: As potências reunidas em Nápoles garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1842: Sardenha-Piemonte: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1842: Revolta em Império Russo: nacionalistas poloneses tomam Augustów (Białystok e Suwałki), Kalisz, Kielce e outras províncias.
- 1842: Mihail Sturdza morre sem herdeiro direto; crise sucessória em Moldávia: Ion Golescu assume, contestado.
- 1842: Revolta em Reino da Prússia: nacionalistas alemães tomam Aachen, Berlim, Breslau e outras províncias.
- 1843: Companhia das Índias Orientais exige de Afeganistão uma indenização de 22, com prazo de 3 meses.
- 1843: Sem guerra: Afeganistão indenização de 22 a Companhia das Índias Orientais.
- 1843: Império Russo concede a Finlândia um Estado próprio, como domínio no seu império.
- 1843: Revolta em França: republicanos tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1843: Revolução vitoriosa em Reino da Prússia: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1843: Reino da Sardenha exige de Reino das Duas Sicílias a cessão de Nápoles, Palermo, com prazo de 3 meses.
- 1843: França: o regime muda de monarquia constitucional para república (revolução).
- 1843: Revolução vitoriosa em República Francesa: republicanos impõem sua vontade. A notícia corre as fronteiras.
- 1843: Muhammad Ali Shah morre sem herdeiro direto; crise sucessória em Oudh: Leopoldo de Valmont assume, contestado.
- 1844: Japão: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Revolta em Reino Unido: revogação da união (irlanda) tomam Ulster, Connacht, Cork e outras províncias.
- 1844: Rama III morre sem herdeiro direto; crise sucessória em Sião: Jorge Arslan assume, contestado.
- 1844: Daoguang morre sem herdeiro direto; crise sucessória em Império Qing: Kangxi Wen assume, contestado.
- 1844: Leopoldo I morre sem herdeiro direto; crise sucessória em Bélgica: Gustave Rouher assume, contestado.
- 1845: Companhia das Índias Orientais exige de Império Sikh uma indenização de 72, com prazo de 3 meses.
- 1845: Sem guerra: Império Sikh indenização de 72 a Companhia das Índias Orientais.
- 1846: Revolta em Império Austríaco: nacionalistas italianos (lombardia-vêneto) tomam Mântua, Milão, Trento e outras províncias.
- 1846: Império Russo concede a Polônia um Estado próprio, como domínio no seu império.
- 1846: Kharak Singh morre sem herdeiro direto; crise sucessória em Império Sikh: Jorge de Valmont assume, contestado.
- 1846: Ranavalona I morre sem herdeiro direto; crise sucessória em Madagascar: Alexandre Brandt assume, contestado.
- 1847: Companhia das Índias Orientais exige de Nepal reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1847: Sem guerra: Nepal indenização de 4 e desculpas públicas a Companhia das Índias Orientais.
- 1847: Anhalt: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Mysore: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Revolta em Anhalt: nacionalistas (alemão) tomam Anhalt.
- 1847: Cidade Livre de Cracóvia deixa de existir; suas terras passam a Império Austríaco.
- 1847: Império Austríaco anexa Cidade Livre de Cracóvia.
- 1847: Paz branca encerra a guerra peruano-boliviano de 1841.
- 1847: Revolta em República Francesa: bonapartistas tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1847: Lucca deixa de existir; suas terras passam a Grão-Ducado da Toscana.
- 1847: Grão-Ducado da Toscana anexa Lucca.
- 1847: Hanôver: o regime muda de monarquia absoluta para monarquia constitucional (Barricadas na capital: a primavera dos povos começa aqui).
- 1848: Pânico financeiro: bancos quebram de Londres a Viena e a crise de 1848 se espalha pelas cidades industriais.
- 1848: Os revolucionários de Anhalt proclamam a união com Reino da Prússia.
- 1848: Anhalt deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Reino das Duas Sicílias exige de Estados Pontifícios a cessão de Roma, Marcas, Úmbria, com prazo de 3 meses.
- 1848: República Francesa: o regime muda de república para monarquia absoluta (restauração).
- 1848: Revolução vitoriosa em Reino da França: bonapartistas impõem sua vontade. A notícia corre as fronteiras.
- 1848: Revolta em Cidade Livre de Frankfurt: nacionalistas alemães tomam Frankfurt.
- 1848: Minh Mạng morre sem herdeiro direto; crise sucessória em Đại Nam: Leopoldo Lindqvist assume, contestado.
- 1848: Império Qing: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: Revolta em Baden: nacionalistas alemães tomam Friburgo, Karlsruhe.
- 1848: Revolta em Saxe-Weimar-Eisenach: nacionalistas alemães tomam Weimar.
- 1848: Revolta em Dinamarca: nacionalistas alemães de schleswig-holstein tomam Holstein, Schleswig.
- 1848: Império Russo (com Grécia, Finlândia, Polônia) declara guerra a Imamato do Cáucaso.
- 1848: Império Russo rompe a garantia do Congresso de Berlim. Reino da França acodem a Imamato do Cáucaso.
- 1848: Revolta em Baviera: nacionalistas alemães tomam Alto Palatinado, Baixa Baviera, Munique e outras províncias.
- 1848: Revolta em Nassau: nacionalistas (alemão) tomam Nassau.
- 1848: Revolução vitoriosa em Cidade Livre de Frankfurt: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1848: Os revolucionários de Baden proclamam a união com Reino da Prússia.
- 1848: Baden deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Revolta em Hesse-Darmstadt: nacionalistas (alemão) tomam Alto Hesse, Darmstadt, Mainz.
- 1849: Os revolucionários de Saxe-Weimar-Eisenach proclamam a união com Reino da Prússia.
- 1849: Saxe-Weimar-Eisenach deixa de existir; suas terras passam a Reino da Prússia.
- 1849: Revolta em Hesse-Kassel: nacionalistas (alemão) tomam Kassel.
- 1849: Revolução vitoriosa em Baviera: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1849: Os revolucionários de Nassau proclamam a união com Reino da Prússia.
- 1849: Nassau deixa de existir; suas terras passam a Reino da Prússia.
- 1849: Revolta em Reino da Prússia: nacionalistas poloneses de posen tomam Posen.
- 1849: Companhia das Índias Orientais exige de Afeganistão uma indenização de 21, com prazo de 3 meses.
- 1849: Sem guerra: Afeganistão indenização de 21 a Companhia das Índias Orientais.
- 1849: Os revolucionários de Hesse-Darmstadt proclamam a união com Baviera.
- 1849: Hesse-Darmstadt deixa de existir; suas terras passam a Baviera.
- 1849: Reino da Prússia: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1849: Revolta em Saxônia: nacionalistas alemães tomam Dresden, Leipzig.
- 1849: Os revolucionários de Hesse-Kassel proclamam a união com Reino da Prússia.
- 1849: Hesse-Kassel deixa de existir; suas terras passam a Reino da Prússia.
- 1849: Revolta em Oldemburgo: nacionalistas (alemão) tomam Birkenfeld, Oldemburgo.
