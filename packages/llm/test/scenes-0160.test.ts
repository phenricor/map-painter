// Spec 0.16.0 ia-1: the scenes — schema, prompt and the fake backend.
import { describe, expect, it } from 'vitest';
import { FakeBackend, SceneSchema, parseOutput, sceneText } from '../src';
import { FIXTURES, fx } from './helpers';

describe('ia-1 — scenes', () => {
  it('the schema accepts its fixture and refuses what breaks it', () => {
    expect(parseOutput(SceneSchema, fx('scene.text', 'war').response).ok).toBe(true);
    expect(parseOutput(SceneSchema, { title: 'x' }).ok).toBe(false);
  });

  it('with the fake backend, the scene answers from the fixture', async () => {
    const be = new FakeBackend(FIXTURES);
    const sc = await sceneText(be, fx('scene.text', 'war').request as never);
    expect(sc.value.title).toBeTruthy();
  });
});
