// Yearly chronicle chapter (PROMPTS.md § 4, docs/06 § 1.2).
import type { BuiltPrompt } from './types';
import { memoryInstruction } from './memory';

export const PROMPT_VERSION = 'chronicle.chapter/v2';

/** Payload emitted by engine/systems/chronicle.ts */
export interface ChapterPayload {
  year: number;
  log: string[];
  previous?: string;
  state: string;
  ambition?: string;
  progress?: number;
  tone?: string;
  instruction?: string;
  characters?: string[];
  /** campaign memory slice rendered by the engine */
  memory?: string;
  stateId?: string;
  model?: string;
}

const SYSTEM = `Você é o autor de uma história alternativa da Europa, escrita décadas depois dos fatos. Escreve capítulos anuais em português do Brasil, com 400 a 900 palavras e um título de capítulo.
Use somente as fontes fornecidas; não invente acontecimentos. Pode interpretar motivos, ligar causas e consequências, dar voz a pessoas presentes nas fontes e comentar com ironia ou gravidade conforme o tom pedido. Não mencione jogo, jogador ou qualquer sistema. Não use conceitos ou palavras posteriores ao ano narrado, exceto no tom de quem escreve depois ("ninguém então sabia que…" é permitido).
Saída: { "title": título do capítulo, "prose": texto do capítulo (parágrafos separados por linha em branco), "memory"?: notas para a memória da campanha }.

${memoryInstruction('"world", "thread" ou "state:<id>"')} Prefira registrar como o ano será lembrado e que fios ficaram em aberto.`;

export function buildChapterPrompt(p: ChapterPayload): BuiltPrompt {
  const progress = `${Math.round((p.progress ?? 0) * 100)}%`;
  const user = `Escreva o capítulo sobre o ano de ${p.year}, em português do Brasil, com 400 a 900 palavras e um título de capítulo.
Fontes (use somente estas; não invente acontecimentos):
${(p.log ?? []).map((l) => `- ${l}`).join('\n') || '- (ano sem registros marcantes)'}
Capítulo anterior, resumido: ${p.previous?.trim() || '(nenhum)'}.${p.memory ? `\nMemória da campanha:\n${p.memory}` : ''}
O fio condutor desta história é ${p.state}${p.stateId ? ` [${p.stateId}]` : ''} e sua ambição: "${p.ambition || 'sem ambição declarada'}" (progresso: ${progress}).${p.characters?.length ? `\nPersonagens em cena: ${p.characters.join('; ')}.` : ''}
Tom pedido: ${p.tone || 'sóbrio, de historiador'}.
Instrução adicional do leitor, se houver: ${p.instruction || 'nenhuma'}.`;
  return {
    fn: 'chronicle.chapter',
    promptVersion: PROMPT_VERSION,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  };
}
