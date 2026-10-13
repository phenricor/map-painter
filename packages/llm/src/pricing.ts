// Prices per million tokens (docs/01 § 6). Cache read = 10% of input where not given; cache write = 1.25× input.

export interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

const price = (input: number, output: number, cacheRead?: number): Price => ({ input, output, cacheRead: cacheRead ?? input * 0.1, cacheWrite: input * 1.25 });

export const PRICES: Record<string, Price> = {
  'claude-opus-5-5': price(4, 20, 0.2),
  'claude-sonnet-5-5': price(2, 10),
  'claude-haiku-4-5': price(1, 5),
};

export const MODELS = Object.keys(PRICES);
export const DEFAULT_MODEL = 'claude-opus-5-5';

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens: number;
  cache_creation_input_tokens: number;
}

export function priceOf(model: string): Price {
  if (PRICES[model]) return PRICES[model];
  if (model.includes('haiku')) return PRICES['claude-haiku-4-5'];
  if (model.includes('sonnet')) return PRICES['claude-sonnet-5-5'];
  return PRICES['claude-opus-5-5'];
}

/** Estimated cost in USD. `input_tokens` from the API excludes cached tokens, so the four buckets are additive. */
export function costUsd(model: string, u: TokenUsage): number {
  if (model === 'fake') return 0;
  const p = priceOf(model);
  const usd = (u.input_tokens * p.input + u.output_tokens * p.output + u.cache_read_input_tokens * p.cacheRead + u.cache_creation_input_tokens * p.cacheWrite) / 1e6;
  return Math.round(usd * 1e6) / 1e6;
}

export interface UsageRecord extends TokenUsage {
  ts: string;
  fn: string;
  model: string;
  usd: number;
  /** subscription backends bill nothing per call; the CLI's own estimate, for reference */
  estimatedUsd?: number;
  backend?: 'anthropic' | 'fake' | 'claude-cli';
  /** 0.17.5: wall time of the request, in ms (the CLI's: process start to answer) */
  ms?: number;
  game?: string;
  turn?: number;
}
