// Spec 0.20.0 bal-7: the chronicler's opening sentence of the Balanço — schema, prompt and the fake backend.
import { describe, expect, it } from 'vitest';
import { FakeBackend, ReviewVerdictSchema, buildReviewPrompt, parseOutput, reviewVerdict } from '../src';
import { FIXTURES, fx } from './helpers';

describe('bal-7 — the review sentence', () => {
  it('the schema accepts its fixture and refuses a long text', () => {
    expect(parseOutput(ReviewVerdictSchema, fx('review.verdict', 'year').response).ok).toBe(true);
    expect(parseOutput(ReviewVerdictSchema, { text: Array(80).fill('palavra').join(' ') }).ok).toBe(false);
  });

  it('the prompt carries only the engine\'s numbers', () => {
    const p = buildReviewPrompt((fx('review.verdict', 'year').request as { payload: never }).payload);
    expect(JSON.stringify(p.messages)).toContain('Tesouro: 610 → 240');
  });

  it('with the fake backend, the sentence answers from the fixture', async () => {
    const be = new FakeBackend(FIXTURES);
    const r = await reviewVerdict(be, fx('review.verdict', 'year').request as never);
    expect(r.value.text).toMatch(/Sardenha/);
  });
});
