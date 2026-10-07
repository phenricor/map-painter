// Advisor (PROMPTS.md § 1.3): same briefing, different instruction, no effects, no budget.
import { directorStableBlocks } from './director';
import type { BriefingLike, BuiltPrompt } from './types';

export const PROMPT_VERSION = 'director.advisor/v1';

export const ADVISOR_INSTRUCTION = `Responda ao jogador como um conselheiro de corte experiente, em português do Brasil, em até 200 palavras. Explique o que está acontecendo e o que você sugere, com base no briefing. Pode citar pessoas, Estados e tratados do briefing. Não proponha efeitos; não revele os marcos das ambições de outros Estados, apenas inclinações observáveis. Pode usar a palavra "Majestade", "Excelência" ou "Presidente" conforme o governo.`;

export function buildAdvisorPrompt(briefing: BriefingLike, question: string): BuiltPrompt {
  return {
    fn: 'director.advisor',
    promptVersion: PROMPT_VERSION,
    system: directorStableBlocks(briefing.resistance, briefing.stable),
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${briefing.dynamic}\n\n[TAREFA]\n${ADVISOR_INSTRUCTION}\nFormato de saída deste pedido: { "text": "…" } — não uma DirectorProposal.\n\nPergunta: "${question}"`,
      },
    ],
  };
}
