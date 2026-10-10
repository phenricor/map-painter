# map-painter

Grand strategy pessoal (Europa, 1840–1914) com Diretor Narrativo por LLM.

- **Fonte de verdade:** `docs/README.md` (índice e ordem de leitura). Leia `docs/00-vision.md` inteiro antes de qualquer código. Implemente pelas fases de `docs/10-roadmap.md`, na ordem.
- Regras marcadas **[INVARIANTE]** nunca são violadas e têm teste em `docs/09-testing.md`. Valores **[AJUSTÁVEL]** são calibrados por `tools/autorun` e registrados em `packages/content/balance.json`.
- Decisões não cobertas pela documentação vão em `docs/DECISIONS.md` (append-only).
- O motor (`packages/engine`) é puro e determinístico: sem `Math.random`, `Date`, I/O. O LLM só propõe; o motor valida e aplica.
- Texto visível ao jogador em pt-BR; código, dados e prompts internos em inglês.
- Interface: use só o kit de `docs/08-ui.md` § 10. O bloco mostra o essencial e um gancho; texto curto ou médio vai para a dica, texto grande e detalhamento vão para a modal.
