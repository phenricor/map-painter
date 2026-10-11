// Ambition compilation (PROMPTS.md § 1.2). Shares the Director stable prefix (same cache).
import { directorStableBlocks } from './director';
import type { BuiltPrompt } from './types';

export const PROMPT_VERSION = 'director.compile/v2';

/** GameHost.compileContext(text) */
export interface CompileContext {
  text: string;
  state: string;
  stateName: string;
  date: string;
  dateShort: { year: number; month: number };
  worldSummary: string;
  anchors: string;
  nations?: { id: string; name: string; formable?: boolean }[];
  model?: string;
  resistance?: number;
}

export function compileInstruction(c: CompileContext): string {
  return `O jogador, governando ${c.stateName} [${c.state}] em ${c.date}, declarou a ambição abaixo. Compile-a.

Ambição: "${c.text}"

Produza: um título curto; \`plausibility\` de 0 a 100 (100 = aconteceu ou quase na história real; 0 = exigiria reescrever séculos); \`themes\`; de 2 a 5 antagonistas (Estados, movimentos ou pessoas do briefing) com \`why\` em 1 frase; de 3 a 7 marcos ordenados, cada um com \`condition\` na gramática de condições, \`requires\` (ids de marcos anteriores), \`hint\` (1 frase: como isso poderia acontecer de forma plausível). O último marco é a condição final da ambição. Os anteriores são etapas de um caminho histórico crível, não uma lista de requisitos.
Inclua também \`path\`: até 8 passos concretos que levam à ambição, com ids do jogo:
- \`{ "kind": "law", "law": <suffrage|press_freedom|association|constitution|serfdom_abolition|religious_tolerance|public_education|labor_laws|regional_autonomy|foreign_policy|conscription|tariff|immigration|emigration>, "level": 0-3 (tariff and immigration 0-2, emigration 0-1), "atMost"?: true }\`;
- \`{ "kind": "group", "group": <landed|clergy|military|capital|industry|intelligentsia|peasantry|workers>, "clout": 1-100 }\`;
- \`{ "kind": "tech", "tech": <id de tecnologia> }\`;
- \`{ "kind": "tie", "anyOf": [ids de Estados], "tie": <alliance|guarantee|sphere> }\`;
- \`{ "kind": "build", "investment": <railway|industry|schools|fortress|port|university|barracks|arsenal|naval_base|police>, "count": 1-30 }\`.
Passos com ids que não existem são descartados pelo jogo.
Se o jogador deu um prazo, use-o em \`deadline\`. Nunca recuse a ambição; se ela é implausível, crie mais marcos intermediários e antagonistas mais fortes.
Se o compilador do jogo devolver um erro de condição, corrija somente a condição apontada.`;
}

export function buildCompilePrompt(c: CompileContext, opts: { feedback?: string[]; instruction?: string } = {}): BuiltPrompt {
  const nations = c.nations?.length ? `\nNações (ids para "formed" e "ownsShare"): ${c.nations.map((n) => `${n.id} (${n.name}${n.formable ? ', formável' : ''})`).join('; ')}` : '';
  const parts = [
    `[IDS DISPONÍVEIS]\n${c.anchors}${nations}`,
    `[TAREFA]\n${compileInstruction(c)}`,
    'Formato de saída deste pedido: a ambição compilada (title, plausibility, themes, deadline?, antagonists[{state|movement|character, why}], milestones[{id em snake_case, title, description, condition, requires, hint}]) — não uma DirectorProposal.',
  ];
  if (opts.instruction) parts.push(`Instrução adicional do jogador: ${opts.instruction}`);
  if (opts.feedback?.length) parts.push(`O compilador do jogo devolveu estes erros na versão anterior; corrija somente o que foi apontado:\n${opts.feedback.map((f) => `- ${f}`).join('\n')}`);
  return {
    fn: 'director.compile',
    promptVersion: PROMPT_VERSION,
    system: directorStableBlocks(c.resistance ?? 50, c.worldSummary),
    messages: [{ role: 'user', content: parts.join('\n\n') }],
  };
}
