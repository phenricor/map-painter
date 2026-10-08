# Benchmark do mundo sintético 2026-10-08

Um processo por vez (como o worker do celular), 1840→1914. Meta (docs/11 § 4.1): média ≤ 40 ms, pior turno ≤ 150 ms, pior ano ≤ 1500 ms. **FALHA**

| seed | ms/turno | pior turno | pior ano | guerras |
|---|---|---|---|---|
| autorun-1000 | 41.1 | 129 | 717 | 101 |
| autorun-1001 | 37.5 | 66 | 577 | 76 |
