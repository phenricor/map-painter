# map-painter

Grand strategy pessoal (Europa, 1840–1914) com Diretor Narrativo por LLM.

- **Fonte de verdade:** `docs/DESIGN.md`. Leia as Seções 0, 1 e 2 antes de qualquer código. Implemente pelas fases da Seção 18, na ordem.
- Regras marcadas **[INVARIANTE]** nunca são violadas. Valores **[AJUSTÁVEL]** são calibrados por `tools/autorun` e registrados em `packages/content/balance.json`.
- Decisões não cobertas pelo design vão em `docs/DECISIONS.md`.
- O motor (`packages/engine`) é puro e determinístico: sem `Math.random`, `Date.now` ou I/O. O LLM só propõe; o motor valida e aplica.
- Texto visível ao jogador em pt-BR; código, dados e prompts internos em inglês.
