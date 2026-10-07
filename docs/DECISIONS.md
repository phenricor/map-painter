# Registro de decisões

Append-only. Uma entrada por decisão não coberta pela documentação, ou que a altere. Formato:

```
## YYYY-MM-DD — <título curto>
**Contexto:** o que estava em aberto e por quê.
**Decisão:** o que foi decidido.
**Alternativas consideradas:** …
**Consequências:** o que muda em código, dados, testes ou documentos (com links).
```

---

## 2026-10-07 — Documentação dividida por área
**Contexto:** o documento único de design ficou grande demais para navegar e manter.
**Decisão:** dividir em `docs/00-…10-*.md` + `PROMPTS.md`, `GLOSSARY.md`, `DECISIONS.md`, com índice e ordem de leitura em `docs/README.md`.
**Alternativas consideradas:** manter arquivo único com sumário.
**Consequências:** `CLAUDE.md` aponta para `docs/README.md`; referências cruzadas no formato `documento § seção`.
