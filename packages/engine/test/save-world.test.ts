// A Europe-only save (0.1.7, save v2) opens on the world map (docs/11 § 9.3): Europe as it was, the rest of the world
// from 1840, the game keeps running with integrity.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Ctx, deserialize, integrityCheck, stepInPlace } from '../src/index';

describe('save migration to the world map', () => {
  it('a 0.1.7 save (Britain, 1846) migrates and plays on', () => {
    const file = JSON.parse(gunzipSync(readFileSync(join(__dirname, 'fixtures', 'save-0.1.7-europe.json.gz'))).toString('utf8'));
    expect(file.state.meta.version).toBe(2);
    const before = file.state.states.GBR.treasury;
    const s = deserialize(file);
    expect(s.meta.version).toBe(4);
    expect(s.meta.date.year).toBe(1846);
    // Europe kept as it was; the rest of the world arrived
    expect(s.states.GBR.treasury).toBe(before);
    for (const id of ['USA', 'JAP', 'CHN', 'EIC', 'XAU']) expect(s.states[id], id).toBeDefined();
    expect(s.states.EIC.overlord).toBe('GBR');
    expect(s.states.GBR.vassals).toContain('EIC');
    expect(Object.keys(s.exterior.colonies)).toHaveLength(0);
    expect(Object.keys(s.provinces).length).toBeGreaterThan(2000);
    const ctx = new Ctx(s);
    for (const id of ctx.liveStates()) if (s.states[id].tier !== 'insurgent') expect(s.provinces[s.states[id].capital]?.owner, id).toBe(id);
    for (let i = 0; i < 24; i++) stepInPlace(s);
    expect(integrityCheck(new Ctx(s))).toEqual([]);
  });
});
