// Spec 0.20.0 bal-7: the opening sentence of the Balanço. The engine has measured the year; the model only says it.
import type { BuiltPrompt } from './types';

export const PROMPT_VERSION = 'review.verdict/v1';

export interface ReviewPayload {
  state: string;
  period: string;
  numbers: string[];
  best?: string;
  worst?: string;
  ranks: string[];
  world: string[];
  model?: string;
}

const REVIEW_SYSTEM = `Você é o cronista de um país num jogo de estratégia do século XIX. Escreva, em português do Brasil, a frase de abertura do balanço do período: o que ele foi para o país, em até 50 palavras, uma ou duas frases, no tom de um cronista da época. Use só os números e fatos fornecidos, sem inventar outros; cite o acerto e o que saiu caro quando houver. Não mencione jogo, jogador ou sistema.
Saída: { "text" }.`;

export function buildReviewPrompt(p: ReviewPayload): BuiltPrompt {
  const lines = [`${p.state}, ${p.period}.`, `Números: ${p.numbers.join('; ')}.`];
  if (p.best) lines.push(`Acerto: ${p.best}.`);
  if (p.worst) lines.push(`Saiu caro: ${p.worst}.`);
  if (p.ranks.length) lines.push(`Rankings: ${p.ranks.join('; ')}.`);
  if (p.world.length) lines.push(`De fora: ${p.world.join('; ')}.`);
  return {
    fn: 'review.verdict',
    promptVersion: PROMPT_VERSION,
    system: [{ type: 'text', text: REVIEW_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: lines.join('\n') }],
  };
}
