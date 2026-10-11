# Autorun 2026-10-11 — 0102a

Runs: 3 · seeds 9200..9202 · até 1914 · resistência 50 · fidelidade 60 · volatilidade 50 · jogador none · 105 s

| Critério | Resultado |
|---|---|
| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | OK |
| A3 sem bola de neve (≤45% das províncias) | OK (máx 10.8%) |
| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | FALHA |
| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | FALHA (média 112.4 ms, máx turno 2467 ms, ano 3736 ms) |
| W-A2 conquistas só em regiões de interesse | OK (0 fora) |
| W-A4 ≥60% das jogadas sem guerra | OK (85% de 319) |
| W-A8 protegidos sofrem ≥50% menos exigências | FALHA (0.96 vs 1.91 por 100 Estados-ano; 20 protegidos no fim) |
| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | OK (nenhum) |
| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | OK (CHN+USA, CHN+USA, —) |
| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | OK (14→80%, 11→79%, 11→82%) |
| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | OK (rifled 1850.5, breech 1867.1, modern 1888.2, steam 1859) |
| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | FALHA (mundo 1,7 bi; CHN 475.7, FRA 38.9, USA 84, BRA 22.6, ARG 6.5; Europa→Novo Mundo 34.7 mi) |


## Médias

Guerras 26.7 (duração média 11.7 meses) · revoluções 35.7 · ondas 6.7 · unificações 15.7 · dissoluções 35 · mudanças de regime 52.7 · congressos 47 (bem-sucedidos 44.7; mediações 18, guerras encerradas por congresso 14) · guerras começadas na Europa 20 · partidos fundados 14.3 e dissolvidos 4 · golpes 1.3 · falências 3 · províncias que trocaram de dono 25.9% · 112.4 ms/turno

## Por execução

| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |
|---|---|---|---|---|---|---|---|---|---|
| autorun-9200 | 32 | 8 | 39 | 17/36 | 42 | RUS 10.8% | 27% | bulgaria:BUL, hungary:HUN, bohemia:BOH | GBR FRA USA OTT PRU PER |
| autorun-9201 | 33 | 6 | 36 | 14/35 | 56 | RUS 10.8% | 27% | germany:DEU, ireland:IRE, hungary:HUN, bohemia:BOH, bulgaria:BUL, italy:ITA | GBR FRA CHN ESP JAP DEU |
| autorun-9202 | 15 | 6 | 32 | 16/34 | 60 | RUS 10.8% | 24% | germany:DEU, bulgaria:BUL | GBR AUS FRA RUS ESP DEU |

## Maior Estado por década (primeira execução)

- 1850: RUS 9.7% · 116 Estados
- 1860: RUS 9.6% · 109 Estados
- 1870: RUS 9.7% · 107 Estados
- 1880: CHN 8.6% · 104 Estados
- 1890: CHN 8.7% · 103 Estados
- 1900: GBR 8.9% · 100 Estados
- 1910: GBR 8.9% · 100 Estados

## Crônica resumida (primeira execução, importância 3)

- 1840: Prússia: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1840: Reino Unido exige de Império Qing reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1840: Império Qing abre os portos depois do tratado com Reino Unido.
- 1840: Tratado desigual: Império Qing concede a Reino Unido portos de tratado em Cantão, Hong Kong, extraterritorialidade, teto de tarifa, indenização em 5 anos.
- 1840: Sem guerra: Império Qing aceita um tratado desigual a Reino Unido.
- 1840: Egito convoca um congresso em Cairo: "O tratado imposto por Império Otomano". Delegações de Império Austríaco, Reino Unido, Império Otomano, Reino da Prússia.
- 1840: As potências reunidas em Cairo garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1840: O Congresso de Cairo não revê o tratado. O tratado de Império Otomano é mantido: as potências o reconhecem e o garantem. 146 pela revisão × 182 pelo tratado.
- 1840: Ranavalona I morre sem herdeiro direto; crise sucessória em Madagascar: Frederico de Valmont assume, contestado.
- 1840: Império Russo vence a guerra russo-caucasiano de 1840; Imamato do Cáucaso cede Adigueia (Circássia ocidental), Chechênia.
- 1840: Conde Herman Wedel Jarlsberg morre sem herdeiro direto; crise sucessória em Noruega: Gustaf Lagerheim assume, contestado.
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
- 1841: Minh Mạng morre sem herdeiro direto; crise sucessória em Đại Nam: Constantino Arslan assume, contestado.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Império Sikh devolve Sukkur, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Sardenha-Piemonte exige de Estados Pontifícios a cessão de Roma, com prazo de 3 meses.
- 1841: Sem guerra: Estados Pontifícios cede Roma a Sardenha-Piemonte.
- 1841: Peru mobiliza o exército contra Bolívia.
- 1841: O Congresso de Londres chega a um acordo: Rever o tratado: Confederação Argentina devolve Pampas, Neuquén, e a nova fronteira fica garantida.
- 1841: As potências reunidas em Londres garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1841: Reino das Duas Sicílias convoca um congresso em Nápoles: "O tratado imposto por Sardenha-Piemonte". Delegações de Império Austríaco, França, Reino Unido, Estados Pontifícios, Reino da Prússia, Império Russo, Sardenha-Piemonte, Reino das Duas Sicílias.
- 1841: Peru declara guerra a Bolívia.
- 1841: Império Russo exige de Império Otomano a cessão de Constantinopla, Adrianópolis, Varna, com prazo de 3 meses.
- 1841: O Congresso de Nápoles adota: Rever o tratado: Sardenha-Piemonte devolve Roma, e a nova fronteira fica garantida. Sardenha-Piemonte tem 3 meses para acatar ou recusar.
- 1841: Rajendra Bikram Shah morre sem herdeiro direto; crise sucessória em Nepal: Carlos Novak assume, contestado.
- 1842: Sardenha-Piemonte: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1842: O Congresso de Nápoles chega a um acordo: Rever o tratado: Sardenha-Piemonte devolve Roma, e a nova fronteira fica garantida.
- 1842: As potências reunidas em Nápoles garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1842: Acordo mediado: Império Otomano cede Varna a Império Russo.
- 1842: França convoca um congresso em Paris: "O tratado imposto por Império Russo". Delegações de Império Austríaco, França, Reino Unido, Império Otomano, Reino da Prússia, Império Russo.
- 1842: Mzilikazi morre sem herdeiro direto; crise sucessória em Matabelelândia: Constantino Vasquez assume, contestado.
- 1842: Revolta em Império Russo: nacionalistas poloneses tomam Augustów (Białystok e Suwałki), Kalisz, Kielce e outras províncias.
- 1842: Mihail Sturdza morre sem herdeiro direto; crise sucessória em Moldávia: Nicolae Știrbei assume, contestado.
- 1842: O Congresso de Paris adota: Rever o tratado: Império Russo devolve Varna, e a nova fronteira fica garantida. Império Russo tem 3 meses para acatar ou recusar.
- 1842: O Congresso de Paris chega a um acordo: Rever o tratado: Império Russo devolve Varna, e a nova fronteira fica garantida.
- 1842: As potências reunidas em Paris garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1843: Companhia das Índias Orientais exige de Afeganistão uma indenização de 22, com prazo de 3 meses.
- 1843: Sem guerra: Afeganistão indenização de 22 a Companhia das Índias Orientais.
- 1843: Revolta em Reino Unido: revogação da união (irlanda) tomam Ulster, Connacht, Cork e outras províncias.
- 1843: Império Russo concede a Finlândia um Estado próprio, como domínio no seu império.
- 1843: Reino da Sardenha exige de Reino das Duas Sicílias a cessão de Nápoles, Palermo, com prazo de 3 meses.
- 1843: Mir Nur Muhammad Talpur morre sem herdeiro direto; crise sucessória em Sinde: Alexandre Vasquez assume, contestado.
- 1844: França: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1844: Japão: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Leopoldo I morre sem herdeiro direto; crise sucessória em Bélgica: François Favre assume, contestado.
- 1844: Daoguang morre sem herdeiro direto; crise sucessória em Império Qing: Wenxiang Shen assume, contestado.
- 1844: Muhammad Ali Shah morre sem herdeiro direto; crise sucessória em Oudh: Leopoldo Arslan assume, contestado.
- 1844: Revolta em Império Otomano: nacionalistas gregos tomam Constantinopla, Chipre, Dardanelos (Biga) e outras províncias.
- 1845: Companhia das Índias Orientais exige de Império Sikh uma indenização de 74, com prazo de 3 meses.
- 1845: Sem guerra: Império Sikh indenização de 74 a Companhia das Índias Orientais.
- 1845: Reino da Prússia: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1846: Revolta em Império Austríaco: nacionalistas italianos (lombardia-vêneto) tomam Mântua, Milão, Trento e outras províncias.
- 1846: Reino da França intervém em apoio à revolta em Império Austríaco.
- 1846: Império Russo concede a Polônia um Estado próprio, como domínio no seu império.
- 1847: Anhalt: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Mysore: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Companhia das Índias Orientais exige de Nepal reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1847: Sem guerra: Nepal indenização de 5 e desculpas públicas a Companhia das Índias Orientais.
- 1847: Revolta em Cidade Livre de Frankfurt: nacionalistas alemães tomam Frankfurt.
- 1847: As províncias sublevadas de Império Austríaco votam a união com Reino da Sardenha.
- 1847: Revolução vitoriosa em Império Austríaco: nacionalistas italianos (lombardia-vêneto) impõem sua vontade e Reino da Sardenha se torna independente. A notícia corre as fronteiras.
- 1847: Reino das Duas Sicílias convoca um congresso em Nápoles: "O tratado imposto por Reino da Sardenha". Delegações de Império Austríaco, Reino da França, Reino Unido, Reino da Prússia, Império Russo, Reino da Sardenha, Reino das Duas Sicílias.
- 1847: Paz branca encerra a guerra peruano-boliviano de 1841.
- 1847: Lucca deixa de existir; suas terras passam a Grão-Ducado da Toscana.
- 1847: Grão-Ducado da Toscana anexa Lucca.
- 1847: Revolução vitoriosa em Cidade Livre de Frankfurt: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1848: Império Qing: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: Hanôver: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: O Congresso de Nápoles adota: Rever o tratado: Reino da Sardenha devolve Fiume, Tirol, Mântua, Milão, Trento, Trieste, Veneza, Verona, e a nova fronteira fica garantida. Reino da Sardenha tem 3 meses para acatar ou recusar.
- 1848: Pânico financeiro: bancos quebram de Londres a Viena e a crise de 1848 se espalha pelas cidades industriais.
- 1848: Império Russo exige de Joseon reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1848: O Congresso de Nápoles chega a um acordo: Rever o tratado: Reino da Sardenha devolve Fiume, Tirol, Mântua, Milão, Trento, Trieste, Veneza, Verona, e a nova fronteira fica garantida.
- 1848: As potências reunidas em Nápoles garantem o acordo por 10 anos: quem o romper terá o concerto contra si.
- 1848: Revolta em Saxônia: nacionalistas alemães tomam Dresden, Leipzig.
- 1848: Cidade Livre de Cracóvia deixa de existir; suas terras passam a Império Austríaco.
- 1848: Império Austríaco anexa Cidade Livre de Cracóvia.
- 1848: Reino das Duas Sicílias exige de Estados Pontifícios a cessão de Roma, Marcas, Úmbria, com prazo de 3 meses.
- 1848: Revolta em Reino da França: legitimistas tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1848: Revolta em Hesse-Darmstadt: nacionalistas (alemão) tomam Alto Hesse, Darmstadt, Mainz.
- 1848: Revolta em Hesse-Kassel: nacionalistas (alemão) tomam Kassel.
- 1848: Revolta em Nassau: nacionalistas (alemão) tomam Nassau.
- 1848: Revolta em Anhalt: nacionalistas (alemão) tomam Anhalt.
- 1848: Tharrawaddy morre sem herdeiro direto; crise sucessória em Birmânia: Carlos Kristensen assume, contestado.
- 1848: Hesse-Kassel: o regime muda de monarquia absoluta para monarquia constitucional (Barricadas na capital: a primavera dos povos começa aqui).
- 1848: Os revolucionários de Saxônia proclamam a união com Império Austríaco.
- 1848: Saxônia deixa de existir; suas terras passam a Império Austríaco.
- 1848: Revolta em Reino da Prússia: nacionalistas alemães tomam Aachen, Berlim, Breslau e outras províncias.
- 1848: Rama III morre sem herdeiro direto; crise sucessória em Sião: Frederico Arslan assume, contestado.
- 1848: Reino da França: o regime muda de monarquia parlamentar para monarquia absoluta (restauração).
- 1848: Revolução vitoriosa em Reino da França: legitimistas impõem sua vontade. A notícia corre as fronteiras.
- 1848: Revolta em Dinamarca: nacionalistas alemães de schleswig-holstein tomam Holstein, Schleswig.
- 1848: Revolta em Württemberg: nacionalistas alemães tomam Alta Suábia, Hohenzollern, Estugarda.
- 1848: Os revolucionários de Hesse-Darmstadt proclamam a união com Baviera.
- 1848: Hesse-Darmstadt deixa de existir; suas terras passam a Baviera.
- 1848: Os revolucionários de Hesse-Kassel proclamam a união com Baviera.
- 1848: Hesse-Kassel deixa de existir; suas terras passam a Baviera.
- 1848: Os revolucionários de Nassau proclamam a união com Baviera.
- 1848: Nassau deixa de existir; suas terras passam a Baviera.
- 1848: Revolta em Baviera: nacionalistas alemães tomam Alto Palatinado, Baixa Baviera, Munique e outras províncias.
- 1849: Revolução vitoriosa em Anhalt: nacionalistas (alemão) impõem sua vontade. A notícia corre as fronteiras.
- 1849: Maria Luísa morre sem herdeiro direto; crise sucessória em Parma: Urbano Lanza assume, contestado.
- 1849: Revolução vitoriosa em Reino da Prússia: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
