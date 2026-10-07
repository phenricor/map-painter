// Pre-send cost estimates for LLM calls the player triggers (docs/08 § 7).
import type { useGame } from '../game/GameContext';

/** Rough pre-send estimate (docs/08 § 7): briefing + system prompt in, a short answer out. */
export function advisorEstimate(chars: number, llm: ReturnType<typeof useGame>['llm'], model: string, outTokens = 1500, extraChars = 24000): string {
  if (llm.mode === 'claude-cli') return 'pela sua assinatura';
  if (llm.mode === 'fake') return 'resposta gravada, sem custo';
  const p = llm.prices?.[model] ?? Object.values(llm.prices ?? {})[0];
  if (!p) return '';
  const inTok = (chars + extraChars) / 3.5;
  const usd = (inTok * p.input + outTokens * p.output) / 1e6;
  return `≈ US$ ${usd.toFixed(usd < 0.1 ? 3 : 2)}`;
}
