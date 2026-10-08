# Benchmark do mundo sintético 2026-10-08

Um processo por vez (como o worker do celular), 1840→1914. Meta (docs/11 § 4.1): média ≤ 40 ms, pior turno ≤ 150 ms, pior ano ≤ 1500 ms. **OK**

| seed | ms/turno | pior turno | pior ano | guerras |
|---|---|---|---|---|
| autorun-1000 | 34.2 | 126 | 614 | 98 |
| autorun-1001 | 32.3 | 61 | 509 | 73 |
