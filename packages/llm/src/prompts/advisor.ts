// Advisor (PROMPTS.md § 1.3): same briefing, different instruction, no effects, no budget.
import type { SystemBlock } from './types';
import type { BriefingLike, BuiltPrompt } from './types';
import { FEATURE_REQUEST_INSTRUCTION } from './feature';

export const PROMPT_VERSION = 'director.advisor/v7';

const EPHEMERAL = { type: 'ephemeral' as const };

/** spec 0.10.0 llm-4: the advisor proposes no effects, so it does not carry the Director's DSL grammar (~24k chars) */
export function advisorSystemText(resistance: number): string {
  return `Você é o conselheiro de corte do jogador num jogo de grande estratégia ambientado a partir de 1840. O motor do jogo é a fonte da verdade: você aconselha com base no briefing e no que as ferramentas devolvem, nunca inventa províncias, pessoas, tratados ou números. Escreva em português do Brasil, em tom de corte da época, concreto e sem floreios. Nunca use palavras ou conceitos posteriores à data do briefing. Resistência do mundo: ${resistance}.`;
}

function advisorStableBlocks(resistance: number, worldSummary: string): SystemBlock[] {
  return [
    { type: 'text', text: advisorSystemText(resistance) },
    { type: 'text', text: `[RESUMO DO MUNDO]\n${worldSummary}`, cache_control: EPHEMERAL },
  ];
}

const TOOLS_NOTE = `Ferramentas: consulte o motor quando precisar de um fato que não está no briefing (\`estado\`, \`provincia\`, \`relacoes\`, \`guerras\`, \`economia\`, \`politica\`, \`personagens\`). Antes de sugerir uma ação diplomática, chame \`acoes_possiveis\` com o alvo: sugira só o que vier como possível. Use no máximo 3 consultas.`;

export const ADVISOR_INSTRUCTION = `Responda ao jogador como um conselheiro de corte experiente, em português do Brasil, em até 200 palavras. Explique o que está acontecendo e o que você sugere, com base no briefing. Pode citar pessoas, Estados e tratados do briefing. Não proponha efeitos de evento; não revele os marcos das ambições de outros Estados, apenas inclinações observáveis. Pode usar a palavra "Majestade", "Excelência" ou "Presidente" conforme o governo.

Quando o conselho for algo que o jogador pode fazer agora, inclua até 3 itens em "actions" (o jogador decide com um clique; o motor valida e pode recusar). Use só ids que aparecem no briefing ou em [AÇÕES POSSÍVEIS]. Vocabulário:
- {"kind":"diplo","action":<improve_relations|alliance|defensive_pact|non_aggression|guarantee|military_access|customs_union|dynastic_marriage|sphere|subsidy|recognize|buy_province|request_independence>,"target":<Estado>,"province"?:<id, para buy_province>,"price"?:<número>,"why":…}
- {"kind":"audience","target":<Estado>,"topic":<mesmas ações>,"why":…} — para negociar conversando
- {"kind":"invest","invest":<railway|industry|schools|fortress|port>,"province":<sua província>,"why":…}
- {"kind":"reform","reform":<id>,"direction":1 ou -1,"why":…} — só para Estados sem POLÍTICA INTERNA; com ela, use "law"
- {"kind":"nation","nation":<id>,"why":…} · {"kind":"colony","colony":<id>,"why":…}
- {"kind":"tax"|"tariff","level":<low|medium|high>,"why":…} · {"kind":"budget","focus":<army|navy|education|infrastructure|industry>,"why":…}
- {"kind":"debt","debt":<repay|borrow|extend|commission>,"price"?:<valor, para repay/borrow>,"why":…} — pagar parte da dívida, tomar empréstimo até o teto, alongar o prazo (juros menores, custa prestígio) ou aceitar uma comissão de credores (abate 25%, alfândegas pela metade)
Política interna (quando [AÇÕES POSSÍVEIS] tiver a seção POLÍTICA INTERNA; o jogador é o Estado). Use os ids e os caminhos dessa seção, que já trazem o que cada saída ganha e perde; prefira o caminho marcado [best] e explique o custo. Respeite a agenda do Estado (as metas do jogador) e as exigências com prazo:
Leis passam por PAUTA (não há capital político): a câmara, ou a corte, debate por meses; os votos mudam com o humor dos grupos, os movimentos e as campanhas; no fim o governante sanciona ou veta (ou aceita a derrota ou impõe por decreto, fora dos regimes parlamentares). No máximo 2 pautas em debate.
- {"kind":"law","law":<id>,"direction":1 ou -1,"why":…} — abrir pauta de uma lei (inclui a tarifa)
- {"kind":"bill","draft":{"title","summary","size":"small"|"medium"|"large","effects":[DSL do Diretor],"stances":[{"group":<tipo ou id de grupo>,"stance":−2..2,"why"}],"clauses"?:[{"id","label","effects","stanceShift"?:[{"group","delta":−1..1}]}],"months"?},"why":…} — abrir uma PAUTA NOVA para o que as leis não cobrem (abolir privilégios, reforma agrária, código civil). Os efeitos seguem os tetos do Diretor (×0,5 pequena, ×1 média, ×1,5 grande); proibidos: guerra, tratados, fronteiras, regime e leis. A posição de cada grupo vem de quem ganha e quem perde; uma emenda (ex.: indenização) muda posições.
- {"kind":"campaign","bill":<id ou título da pauta>,"campaign":"speeches"|"patronage"|"crown","party"|"group"?:<id, para patronage>,"why":…} — fazer campanha numa pauta em debate
- {"kind":"movement_support","movement":<id>,"why":…} — o governo apoia (financia) um movimento do próprio país
- {"kind":"deal","party"|"group":<id>,"ask":<pedido>,"offers":[<até 4>],"why":…} — acordo pronto; {"kind":"politics_audience","party"|"group":<id>,"ask"?,"offers"?,"why":…} — abrir a conversa com o líder
- {"kind":"cabinet","parties":[<ids>],"why":…} · {"kind":"dissolve","why":…} · {"kind":"back","party":<id>,"why":…} (candidatos oficiais) · {"kind":"prefer","party":<id>,"why":…}
- {"kind":"repress","group":<id>,"why":…} · {"kind":"ban","party"|"group":<id>,"ban":true ou false,"why":…}
- {"kind":"agenda","law":<id>,"goal":<nível 0–3 (tariff e immigration 0–2, emigration 0–1), ou null para tirar>,"why":…} — pôr uma meta na agenda do Estado
Nunca sugira declarar guerra por "actions"; se a guerra for o conselho, diga no texto.

${FEATURE_REQUEST_INSTRUCTION}`;

export function buildAdvisorPrompt(briefing: BriefingLike, question: string, menu?: string, tools = false): BuiltPrompt {
  return {
    fn: 'director.advisor',
    promptVersion: PROMPT_VERSION,
    system: advisorStableBlocks(briefing.resistance, briefing.stable),
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${briefing.dynamic}\n\n${menu ? `[AÇÕES POSSÍVEIS]\n${menu}\n\n` : ''}[TAREFA]\n${ADVISOR_INSTRUCTION}${tools ? `\n\n${TOOLS_NOTE}` : ''}\nFormato de saída deste pedido: { "text": "…", "actions": [ … ], "featureRequest"? } — não uma DirectorProposal.\n\nPergunta: "${question}"`,
      },
    ],
  };
}
