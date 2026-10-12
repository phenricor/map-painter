// Spec 0.16.0 ia-1: the yearly papers, the lives and the scenes — schemas, prompts and the fake backend.
import { describe, expect, it } from 'vitest';
import { EditionSchema, FakeBackend, LivesChapterSchema, SceneSchema, buildEditionPrompt, buildLivesPrompt, livesChapter, parseOutput, pressEdition, sceneText } from '../src';
import { FIXTURES, fx } from './helpers';

describe('ia-1 — press, lives and scenes', () => {
  it('the schemas accept their fixtures and refuse what breaks them', () => {
    expect(parseOutput(EditionSchema, fx('press.edition', 'fra-1841').response).ok).toBe(true);
    expect(parseOutput(LivesChapterSchema, fx('lives.chapter', 'bra-1841').response).ok).toBe(true);
    expect(parseOutput(SceneSchema, fx('scene.text', 'war').response).ok).toBe(true);
    expect(parseOutput(EditionSchema, { papers: [] }).ok).toBe(false);
    expect(parseOutput(SceneSchema, { title: 'x' }).ok).toBe(false);
  });

  it('the edition prompt carries every paper, every fact and each paper\'s stance; the lives prompt their events', () => {
    const req = fx('press.edition', 'fra-1841').request as { payload: Parameters<typeof buildEditionPrompt>[0] };
    const p = buildEditionPrompt(req.payload);
    const text = p.messages.map((m) => m.content).join('\n');
    for (const pp of req.payload.papers) expect(text).toContain(pp.id);
    for (const f of req.payload.facts) expect(text).toContain(f.text);
    expect(text).toMatch(/APREENDIDO/);
    const lr = fx('lives.chapter', 'bra-1841').request as { payload: Parameters<typeof buildLivesPrompt>[0] };
    expect(buildLivesPrompt(lr.payload).messages[0].content).toContain('Nasce mais um filho');
  });

  it('with the fake backend, the three functions answer from the fixtures', async () => {
    const be = new FakeBackend(FIXTURES);
    const ed = await pressEdition(be, fx('press.edition', 'fra-1841').request as never);
    expect(ed.value.papers.length).toBe(3);
    const lv = await livesChapter(be, fx('lives.chapter', 'bra-1841').request as never);
    expect(lv.value.lives[0].text.length).toBeGreaterThan(20);
    const sc = await sceneText(be, fx('scene.text', 'war').request as never);
    expect(sc.value.title).toBeTruthy();
  });
});
