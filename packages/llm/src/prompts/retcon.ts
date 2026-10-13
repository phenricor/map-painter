// Editor retcon (PROMPTS.md § 1.4).
import { directorStableBlocks } from './director';
import type { BriefingLike, BuiltPrompt } from './types';

export const PROMPT_VERSION = 'director.retcon/v1';

export function retconInstruction(diff: string, R: number): string {
  return `O mundo mudou da seguinte forma, sem causa registrada: ${diff}.
Em um parágrafo (≤ 120 palavras), narre uma causa plausível para a época, como uma entrada de crônica. Em seguida, proponha até 2 complicações que sejam reações naturais do mundo a essa mudança, dentro do orçamento ${R}. Nenhuma oportunidade.`;
}

export function buildRetconPrompt(payload: { diff: string; briefing: BriefingLike }): BuiltPrompt {
  const b = payload.briefing;
  return {
    fn: 'director.retcon',
    promptVersion: PROMPT_VERSION,
    system: directorStableBlocks(b.resistance, b.stable, b.anchors),
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${b.dynamic}\n\n[TAREFA]\n${retconInstruction(payload.diff, b.budget.complications)}\nFormato de saída deste pedido: { "narration": "…", "complications": [itens de complicação no formato da DirectorProposal] }.`,
      },
    ],
  };
}
