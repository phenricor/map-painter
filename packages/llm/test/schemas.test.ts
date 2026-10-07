// Contract tests on fixtures only (docs/09 § 3): the zod schemas accept valid outputs and reject malformed ones.
import { describe, expect, it } from 'vitest';
import { AdvisorSchema, AmbitionDraftSchema, AudienceReplySchema, ChapterSchema, DirectorProposalSchema, RetconSchema, SCHEMAS, parseJsonOutput, parseOutput, toOutputSchema } from '../src';
import { FIXTURES, byFn, fx } from './helpers';

describe('fixtures', () => {
  it('are present and marked as placeholders', () => {
    expect(byFn('director.propose').filter((f) => f.expect === 'valid').length).toBeGreaterThanOrEqual(2);
    expect(byFn('director.compile').length).toBeGreaterThanOrEqual(3);
    expect(byFn('audience').length).toBeGreaterThanOrEqual(4);
    expect(byFn('chronicle.chapter').length).toBeGreaterThanOrEqual(1);
    for (const f of FIXTURES) {
      expect(f.request, f.name).toBeTruthy();
      expect(f.recordedAt, f.name).toBeTruthy();
      expect(f.note, f.name).toMatch(/pnpm llm:record|recorded/);
    }
  });
});

describe('DirectorProposal schema', () => {
  const props = byFn('director.propose');
  it('accepts every fixture that is not expected to fail the schema (including engine-rejected ones)', () => {
    for (const f of props.filter((x) => x.expect !== 'schema')) {
      const r = parseOutput(DirectorProposalSchema, f.response);
      expect(r.ok, `${f.name}: ${r.ok ? '' : r.reason}`).toBe(true);
    }
  });
  it('rejects every schema fixture: empty, truncated, extra field, bad enum, 500 words, 5 choices, expiresInTurns 1', () => {
    const names = props.filter((x) => x.expect === 'schema').map((f) => f.name);
    expect(names).toEqual(expect.arrayContaining(['schema-empty', 'schema-truncated', 'schema-extra-field', 'schema-bad-enum', 'schema-500-words', 'schema-5-choices', 'schema-expires-1']));
    for (const f of props.filter((x) => x.expect === 'schema')) {
      const r = typeof f.response === 'string' ? parseJsonOutput(DirectorProposalSchema, f.response) : parseOutput(DirectorProposalSchema, f.response);
      expect(r.ok, f.name).toBe(false);
    }
  });
  it('rejects long titles and labels', () => {
    const base = structuredClone(fx('director.propose', 'sar-italy-valid').response) as { opportunities: { title: string; choices: { label: string }[] }[] };
    base.opportunities[0].title = 'x'.repeat(81);
    expect(parseOutput(DirectorProposalSchema, base).ok).toBe(false);
    base.opportunities[0].title = 'ok';
    base.opportunities[0].choices[0].label = 'y'.repeat(61);
    expect(parseOutput(DirectorProposalSchema, base).ok).toBe(false);
  });
});

describe('AmbitionDraft schema', () => {
  it('accepts the three compile fixtures', () => {
    for (const f of byFn('director.compile')) expect(parseOutput(AmbitionDraftSchema, f.response).ok, f.name).toBe(true);
  });
  it('plausibility is lower for the exotic ambition', () => {
    const p = (n: string) => (fx('director.compile', n).response as { plausibility: number }).plausibility;
    expect(p('lux-naval-colonial')).toBeLessThan(p('ott-tanzimat'));
    expect(p('ott-tanzimat')).toBeLessThan(p('sar-italy'));
  });
  it('rejects < 3 milestones, two antagonist ids, and requires on later milestones', () => {
    const base = fx('director.compile', 'sar-italy').response as { milestones: { requires: string[] }[]; antagonists: Record<string, string>[] };
    const two = { ...base, milestones: base.milestones.slice(0, 2) };
    expect(parseOutput(AmbitionDraftSchema, two).ok).toBe(false);
    const ant = structuredClone(base);
    ant.antagonists[0] = { state: 'AUS', movement: 'SAR.liberals', why: 'x' };
    expect(parseOutput(AmbitionDraftSchema, ant).ok).toBe(false);
    const fwd = structuredClone(base);
    fwd.milestones[0].requires = ['italy'];
    expect(parseOutput(AmbitionDraftSchema, fwd).ok).toBe(false);
  });
});

describe('AudienceReply schema', () => {
  it('accepts valid replies (including the one the engine will clamp)', () => {
    for (const f of byFn('audience').filter((x) => x.expect !== 'schema')) expect(parseOutput(AudienceReplySchema, f.response).ok, f.name).toBe(true);
  });
  it('rejects delta: 9', () => {
    const r = parseOutput(AudienceReplySchema, fx('audience', 'schema-delta-9').response);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/delta/);
  });
  it('rejects unknown mood, non-integer delta, unknown counterproposal kind and extra fields', () => {
    const base = fx('audience', 'concrete-offer-plus3').response as Record<string, unknown>;
    expect(parseOutput(AudienceReplySchema, { ...base, mood: 'furious' }).ok).toBe(false);
    expect(parseOutput(AudienceReplySchema, { ...base, delta: 2.5 }).ok).toBe(false);
    expect(parseOutput(AudienceReplySchema, { ...base, asks: [{ kind: 'gold_bars', amount: 3 }] }).ok).toBe(false);
    expect(parseOutput(AudienceReplySchema, { ...base, accepted: true }).ok).toBe(false);
  });
});

describe('chapter / advisor / retcon schemas', () => {
  it('accept their fixtures', () => {
    expect(parseOutput(ChapterSchema, fx('chronicle.chapter', 'sar-1840').response).ok).toBe(true);
    expect(parseOutput(AdvisorSchema, fx('director.advisor', 'sar-austria').response).ok).toBe(true);
    expect(parseOutput(RetconSchema, fx('director.retcon', 'sar-savoy-transfer').response).ok).toBe(true);
  });
  it('chapter needs a title', () => {
    expect(parseOutput(ChapterSchema, { prose: 'abc' }).ok).toBe(false);
  });
});

describe('JSON Schema conversion (structured outputs)', () => {
  it('every schema converts to a strict JSON schema (objects closed, no unsupported keywords left)', () => {
    const walk = (n: unknown, path: string): void => {
      if (!n || typeof n !== 'object') return;
      const o = n as Record<string, unknown>;
      if (o.type === 'object') expect(o.additionalProperties, path).toBe(false);
      for (const k of ['maxLength', 'minLength', 'minimum', 'maximum', 'maxItems', 'pattern', '$schema', 'oneOf', 'const']) expect(o[k], `${path}.${k}`).toBeUndefined();
      for (const [k, v] of Object.entries(o)) walk(v, `${path}.${k}`);
    };
    for (const [fn, s] of Object.entries(SCHEMAS)) walk(toOutputSchema(s as never), fn);
  });
  it('keeps enums (mood, theme) and moves bounds into descriptions', () => {
    const j = JSON.stringify(toOutputSchema(AudienceReplySchema));
    expect(j).toContain('"enum":["warm","cordial","neutral","cold","irritated","offended"]');
    expect(j).toContain('minimum: -5, maximum: 5');
  });
});
