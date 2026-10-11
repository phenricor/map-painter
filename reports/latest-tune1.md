# Autorun 2026-10-11 — tune1

Runs: 3 · seeds 9200..9202 · até 1914 · resistência 50 · fidelidade 60 · volatilidade 50 · jogador none · 97 s

| Critério | Resultado |
|---|---|
| A2 dinamismo (≥6 guerras, ≥3 ondas, ≥1 unificação/dissolução, ≥2 mudanças de regime em TODAS) | OK |
| A3 sem bola de neve (≤45% das províncias) | OK (máx 10.8%) |
| A4 sem estagnação (mapa muda; ≥25% trocam de dono em ≥80%) | OK |
| A9/W-A1 desempenho (média ≤40 ms; pior turno e ano em bench:world) | FALHA (média 104 ms, máx turno 1668 ms, ano 2903 ms) |
| W-A2 conquistas só em regiões de interesse | OK (0 fora) |
| W-A4 ≥60% das jogadas sem guerra | OK (87% de 278) |
| W-A8 protegidos sofrem ≥50% menos exigências | FALHA (0.86 vs 1.65 por 100 Estados-ano; 18 protegidos no fim) |
| W-A5 nenhum Estado não europeu engole >25% de uma região (+10 pontos desde 1840) sem grande potência que o contenha | OK (nenhum) |
| W-A6 um não europeu na era das potências até 1900 em ≥50%, nunca fechado | OK (CHN+USA, CHN+USA, USA) |
| W-A7 África equatorial <20% colonizada em 1870 e >50% em 1900 em ≥80% | OK (11→80%, 12→78%, 12→84%) |
| W4 doutrina e vapor nas datas (±5 anos: raiada 1851, retrocarga 1866, moderna 1886, vapor 1855) | FALHA (rifled 1850.9, breech 1867.9, modern 1888.8, steam 1860.2) |
| 0.9.0 população em 1914 (mundo 1,8 bi ±10%; China, França, EUA ±15%; Brasil ±20%; Argentina ±25%) | OK (mundo 1,7 bi; CHN 462, FRA 39.6, USA 86.1, BRA 23.2, ARG 6; Europa→Novo Mundo 34.3 mi) |


## Médias

Guerras 25.7 (duração média 11.9 meses) · revoluções 36.3 · ondas 7.7 · unificações 14.7 · dissoluções 33.7 · mudanças de regime 49.7 · congressos 44.3 (bem-sucedidos 40.7; mediações 15, guerras encerradas por congresso 12.7) · guerras começadas na Europa 17.7 · partidos fundados 11.7 e dissolvidos 1.7 · golpes 1.7 · falências 3.3 · províncias que trocaram de dono 26.1% · 104 ms/turno

## Por execução

| seed | guerras | ondas | revoluções | unif./dissol. | regimes | maior Estado | trocaram | nações formadas | top prestígio |
|---|---|---|---|---|---|---|---|---|---|
| autorun-9200 | 28 | 9 | 32 | 11/34 | 39 | RUS 10.8% | 27% | germany:DEU, bulgaria:BUL, hungary:HUN | GBR FRA CHN USA DEU EIC |
| autorun-9201 | 20 | 5 | 37 | 16/31 | 49 | RUS 10.8% | 26% | poland:POL, hungary:HUN, germany:DEU, bulgaria:BUL | FRA GBR CHN ESP AUS RUS |
| autorun-9202 | 29 | 9 | 40 | 17/36 | 61 | RUS 10.8% | 25% | germany:DEU, hungary:HUN, catalonia:CAT, bulgaria:BUL | GBR FRA AUS USA RUS ESP |

## Maior Estado por década (primeira execução)

- 1850: RUS 9.7% · 116 Estados
- 1860: RUS 9.7% · 112 Estados
- 1870: RUS 9.9% · 107 Estados
- 1880: CHN 9.4% · 103 Estados
- 1890: CHN 10.4% · 102 Estados
- 1900: CHN 10.4% · 100 Estados
- 1910: CHN 10.4% · 98 Estados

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
- 1840: Conde Herman Wedel Jarlsberg morre sem herdeiro direto; crise sucessória em Noruega: Louis Gripenstedt assume, contestado.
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
- 1841: Maria Luísa morre sem herdeiro direto; crise sucessória em Parma: Urbano Minghetti assume, contestado.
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
- 1842: Kharak Singh morre sem herdeiro direto; crise sucessória em Império Sikh: Leopoldo Ardeleanu assume, contestado.
- 1842: Mihail Sturdza morre sem herdeiro direto; crise sucessória em Moldávia: Dimitrie Rosetti assume, contestado.
- 1842: Revolta em Reino da Prússia: nacionalistas alemães tomam Aachen, Berlim, Breslau e outras províncias.
- 1842: Revolta em Império Russo: nacionalistas poloneses tomam Augustów (Białystok e Suwałki), Kalisz, Kielce e outras províncias.
- 1843: Companhia das Índias Orientais exige de Afeganistão uma indenização de 22, com prazo de 3 meses.
- 1843: Sem guerra: Afeganistão indenização de 22 a Companhia das Índias Orientais.
- 1843: Império Russo concede a Finlândia um Estado próprio, como domínio no seu império.
- 1843: Revolução vitoriosa em Reino da Prússia: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1843: Reino da Sardenha exige de Reino das Duas Sicílias a cessão de Nápoles, Palermo, com prazo de 3 meses.
- 1844: Revolta em França: republicanos tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1844: França: o regime muda de monarquia constitucional para monarquia parlamentar (governo parlamentar).
- 1844: Japão: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1844: Reino da França: o regime muda de monarquia parlamentar para república (revolução).
- 1844: Revolução vitoriosa em República Francesa: republicanos impõem sua vontade. A notícia corre as fronteiras.
- 1844: Revolta em Reino Unido: revogação da união (irlanda) tomam Ulster, Connacht, Cork e outras províncias.
- 1844: Império Qing intervém em apoio à revolta em Reino Unido.
- 1844: Rama III morre sem herdeiro direto; crise sucessória em Sião: Teodoro Vasquez assume, contestado.
- 1844: Daoguang morre sem herdeiro direto; crise sucessória em Império Qing: Kangxi Wen assume, contestado.
- 1845: Companhia das Índias Orientais exige de Império Sikh uma indenização de 72, com prazo de 3 meses.
- 1845: Sem guerra: Império Sikh indenização de 72 a Companhia das Índias Orientais.
- 1846: Revolta em Império Austríaco: nacionalistas italianos (lombardia-vêneto) tomam Mântua, Milão, Trento e outras províncias.
- 1846: República Francesa intervém em apoio à revolta em Império Austríaco.
- 1846: Império Russo concede a Polônia um Estado próprio, como domínio no seu império.
- 1846: Revolta em Cidade Livre de Frankfurt: nacionalistas alemães tomam Frankfurt.
- 1846: Revolução vitoriosa em Cidade Livre de Frankfurt: nacionalistas alemães impõem sua vontade. A notícia corre as fronteiras.
- 1847: Companhia das Índias Orientais exige de Nepal reparações e um pedido público de desculpas, com prazo de 3 meses.
- 1847: Sem guerra: Nepal indenização de 4 e desculpas públicas a Companhia das Índias Orientais.
- 1847: Anhalt: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Mysore: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1847: Revolta em Anhalt: nacionalistas (alemão) tomam Anhalt.
- 1847: Revolta em Hesse-Kassel: nacionalistas (alemão) tomam Kassel.
- 1847: Muhammad Ali Shah morre sem herdeiro direto; crise sucessória em Oudh: Alexandre Kristensen assume, contestado.
- 1847: Lucca deixa de existir; suas terras passam a Grão-Ducado da Toscana.
- 1847: Grão-Ducado da Toscana anexa Lucca.
- 1847: As províncias sublevadas de Império Austríaco votam a união com Reino da Sardenha.
- 1847: Revolução vitoriosa em Império Austríaco: nacionalistas italianos (lombardia-vêneto) impõem sua vontade e Reino da Sardenha se torna independente. A notícia corre as fronteiras.
- 1847: Cidade Livre de Cracóvia deixa de existir; suas terras passam a Império Austríaco.
- 1847: Império Austríaco anexa Cidade Livre de Cracóvia.
- 1847: Reino das Duas Sicílias convoca um congresso em Nápoles: "O tratado imposto por Reino da Sardenha". Delegações de Império Austríaco, República Francesa, Reino Unido, Reino da Prússia, Império Russo, Reino da Sardenha, Reino das Duas Sicílias.
- 1847: Paz branca encerra a guerra peruano-boliviano de 1841.
- 1848: O Congresso de Nápoles adota: Rever o tratado: Reino da Sardenha devolve Fiume, Tirol, Mântua, Milão, Trento, Trieste, Veneza, Verona, e a nova fronteira fica garantida. Reino da Sardenha tem 3 meses para acatar ou recusar.
- 1848: Pânico financeiro: bancos quebram de Londres a Viena e a crise de 1848 se espalha pelas cidades industriais.
- 1848: Revolta em República Francesa: legitimistas tomam Argel, Alta Auvergne, Alta Champanhe e outras províncias.
- 1848: Minh Mạng morre sem herdeiro direto; crise sucessória em Đại Nam: Frederico Vasquez assume, contestado.
- 1848: Reino da Sardenha recusa a decisão do Congresso de Nápoles. Vêm as sanções, e Império Austríaco, Reino da Prússia, Império Russo, Reino das Duas Sicílias ganham o direito de impô-la pela força.
- 1848: Os revolucionários de Anhalt proclamam a união com Reino da Prússia.
- 1848: Anhalt deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Os revolucionários de Hesse-Kassel proclamam a união com Reino da Prússia.
- 1848: Hesse-Kassel deixa de existir; suas terras passam a Reino da Prússia.
- 1848: Revolta em Hanôver: liberais constitucionais tomam Hanôver, Osnabrück.
- 1848: Revolta em Saxônia: nacionalistas alemães tomam Dresden, Leipzig.
- 1848: Reino das Duas Sicílias exige de Estados Pontifícios a cessão de Roma, Marcas, Úmbria, com prazo de 3 meses.
- 1848: Hari Rao Holkar morre sem herdeiro direto; crise sucessória em Indore: Jorge Arslan assume, contestado.
- 1848: Império Qing: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: Hanôver: o regime muda de monarquia absoluta para monarquia constitucional (carta constitucional).
- 1848: República Francesa: o regime muda de república para monarquia absoluta (restauração).
- 1848: Revolução vitoriosa em Reino da França: legitimistas impõem sua vontade. A notícia corre as fronteiras.
- 1848: Revolta em Nassau: nacionalistas (alemão) tomam Nassau.
- 1848: Império Russo (com Grécia, Finlândia, Polônia) declara guerra a Reino da Sardenha (com Reino da França, Grão-Ducado da Toscana, Estados Pontifícios).
- 1848: Uma coalizão (Império Russo, Império Austríaco, Reino da Prússia, Reino das Duas Sicílias) toma as armas para impor a decisão do Congresso de Nápoles a Reino da Sardenha.
- 1848: Revolução vitoriosa em Reino de Hanôver: liberais constitucionais impõem sua vontade. A notícia corre as fronteiras.
- 1848: Revolta em Hesse-Darmstadt: nacionalistas (alemão) tomam Alto Hesse, Darmstadt, Mainz.
- 1848: Revolta em Portugal: miguelistas tomam Alentejo, Algarve, Azores e outras províncias.
- 1848: Revolta em Estados Turíngios: nacionalistas alemães tomam Turíngia.
- 1848: Os revolucionários de Saxônia proclamam a união com Baviera.
- 1848: Saxônia deixa de existir; suas terras passam a Baviera.
- 1848: Revolta em Dinamarca: nacionalistas alemães de schleswig-holstein tomam Holstein, Schleswig.
- 1848: A coalizão não impõe a decisão do Congresso de Nápoles: Reino da Sardenha mantém o que tinha.
- 1848: Paz branca encerra a guerra russo-sardo de 1848.
- 1848: Tokugawa Ieyoshi morre sem herdeiro direto; crise sucessória em Império do Japão: Kaoru Iwakura assume, contestado.
- 1849: Os revolucionários de Nassau proclamam a união com Reino da Prússia.
