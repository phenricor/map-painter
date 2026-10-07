// Advisor (PROMPTS.md § 1.3): same briefing, different instruction, no effects, no budget.
import { directorStableBlocks } from './director';
import type { BriefingLike, BuiltPrompt } from './types';
import { FEATURE_REQUEST_INSTRUCTION } from './feature';

export const PROMPT_VERSION = 'director.advisor/v3';

export const ADVISOR_INSTRUCTION = `Responda ao jogador como um conselheiro de corte experiente, em português do Brasil, em até 200 palavras. Explique o que está acontecendo e o que você sugere, com base no briefing. Pode citar pessoas, Estados e tratados do briefing. Não proponha efeitos de evento; não revele os marcos das ambições de outros Estados, apenas inclinações observáveis. Pode usar a palavra "Majestade", "Excelência" ou "Presidente" conforme o governo.

Quando o conselho for algo que o jogador pode fazer agora, inclua até 3 itens em "actions" (o jogador decide com um clique; o motor valida e pode recusar). Use só ids que aparecem no briefing ou em [AÇÕES POSSÍVEIS]. Vocabulário:
- {"kind":"diplo","action":<improve_relations|alliance|defensive_pact|non_aggression|guarantee|military_access|customs_union|dynastic_marriage|sphere|subsidy|recognize|buy_province|request_independence>,"target":<Estado>,"province"?:<id, para buy_province>,"price"?:<número>,"why":…}
- {"kind":"audience","target":<Estado>,"topic":<mesmas ações>,"why":…} — para negociar conversando
- {"kind":"invest","invest":<railway|industry|schools|fortress|port>,"province":<sua província>,"why":…}
- {"kind":"reform","reform":<id>,"direction":1 ou -1,"why":…}
- {"kind":"nation","nation":<id>,"why":…} · {"kind":"colony","colony":<id>,"why":…}
- {"kind":"tax"|"tariff","level":<low|medium|high>,"why":…} · {"kind":"budget","focus":<army|navy|education|infrastructure|industry>,"why":…}
Nunca sugira declarar guerra por "actions"; se a guerra for o conselho, diga no texto.

${FEATURE_REQUEST_INSTRUCTION}`;

export function buildAdvisorPrompt(briefing: BriefingLike, question: string, menu?: string): BuiltPrompt {
  return {
    fn: 'director.advisor',
    promptVersion: PROMPT_VERSION,
    system: directorStableBlocks(briefing.resistance, briefing.stable),
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${briefing.dynamic}\n\n${menu ? `[AÇÕES POSSÍVEIS]\n${menu}\n\n` : ''}[TAREFA]\n${ADVISOR_INSTRUCTION}\nFormato de saída deste pedido: { "text": "…", "actions": [ … ], "featureRequest"? } — não uma DirectorProposal.\n\nPergunta: "${question}"`,
      },
    ],
  };
}
