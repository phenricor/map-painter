# Backlog

Ideias aceitas mas não agendadas (`10-roadmap.md` § 4). Ao implementar um item, mova-o para `DECISIONS.md` com a data e remova-o daqui.

## Do roadmap (fora da v1)

Cenário 1815 (Congresso de Viena) · cenário 1870 · mapa do mundo inteiro · mods de ambições compartilháveis · modo "dois Diretores" (um a favor, um contra) · narração em áudio da Crônica · galeria de "histórias" exportadas.

## Congressos que decidem algo

*Registrado em 2026-10-08, a pedido do jogador: "Sou constantemente convidado para mediar, mas não acontece nada".*

**Hoje:**
- O evento "convidado a mediar entre X e Y" (`generators.json`, `gen.neutral_mediation`) não abre conferência nenhuma. Aceitar dá +8 de prestígio, +5 de relações com um lado e −5 com o outro, e custa 20 do tesouro.
- Os congressos abertos por eventos (`congress.convoke`, tipo `generic`) só votam "Declaração conjunta" ou "Adiar a questão", e nenhuma das duas muda o mapa ou os tratados.
- O jogador só vota. Como grande potência, é chamado a todos os congressos, inclusive os de guerras alheias.

**Proposta:**
1. **Mediação de verdade:** o convite abre uma conferência entre os dois lados na capital do jogador, com propostas concretas:
   - pacto de não agressão entre eles;
   - cessão de uma província em disputa, por um preço;
   - garantia das potências;
   - adiar a questão.

   Sucesso: prestígio e relações com os dois lados. Fracasso: os dois culpam o mediador.
2. **Congressos genéricos com efeito real:** neutralidade garantida, reconhecimento de um Estado, pacto entre os membros.
3. **O jogador propõe:** um menu de propostas válidas (devolver províncias, garantir um Estado, impor uma paz), cada uma com a previsão de votos por membro e o motivo, como na audiência.
4. **Menos interrupções:** um congresso em que o jogador não tem nada em jogo vira só um aviso, com voto automático pelo interesse do Estado se ele não votar.

**Onde mexer:** `systems/congress.ts` (`defaultProposals`, `aiVote`, `playerPropose`), `rules/effects.ts` (`congress.convoke`), `generators.json` (`gen.neutral_mediation`) e `RightPanel.tsx` (painel do congresso).
