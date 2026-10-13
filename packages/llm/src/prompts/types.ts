// Prompt shape shared by all builders: stable system blocks first, `cache_control` on the last stable block,
// then the dynamic messages (docs/01 § 6.1, PROMPTS.md "Regras gerais").

export interface SystemBlock {
  type: 'text';
  text: string;
  cache_control?: { type: 'ephemeral' };
}
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  /** a prompt-cache breakpoint at the end of this message (the long first message of a tool loop) */
  cache?: boolean;
}
export interface BuiltPrompt {
  fn: string;
  promptVersion: string;
  system: SystemBlock[];
  messages: ChatMessage[];
}

export const EPHEMERAL = { type: 'ephemeral' } as const;

/** Engine Briefing (packages/engine/src/director/briefing.ts). Re-declared to keep the prompt layer type-light. */
export interface BriefingLike {
  stable: string;
  /** 0.17.5: the ids for anchors; cached with the stable part (older clients sent them inside `dynamic`) */
  anchors?: string;
  dynamic: string;
  budget: { opportunities: number; complications: number; deficit?: number };
  resistance: number;
}

export function dateFromBriefing(b: BriefingLike): string {
  const m = /Data: ([^.\n]+)\./.exec(b.dynamic);
  return m ? m[1] : '';
}
