// Content integrity: schemas (on load) + every DSL reference resolves (docs/04 § 7, docs/07).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadContent } from '@mp/content';
import { compileCondition, compileEffects, type WorldIndex } from '../src/rules/compile';
import { AMBITION_FIELDS, type AreaRef } from '@mp/shared';
import { Ctx, areaProvinces, createInitialState } from '../src/index';

function keyplaceIds(): string[] {
  const csv = readFileSync(join(__dirname, '../../../tools/map-pipeline/keyplaces.csv'), 'utf8');
  return csv.trim().split('\n').slice(1).map((l) => l.split(',')[0]);
}

export function contentIndex(): WorldIndex {
  const c = loadContent();
  const provinces = new Set(c.provinces.length ? c.provinces.map((p) => p.id) : keyplaceIds());
  for (const k of keyplaceIds()) if (!provinces.has(k) && !c.aliases[k] && c.provinces.length) throw new Error(`key place ${k} missing from map`);
  return {
    states: new Set(c.states.map((s) => s.id)),
    provinces,
    provinceAliases: c.provinces.length ? c.aliases : Object.fromEntries(keyplaceIds().map((k) => [k, k])),
    characters: new Set([...c.characters.map((x) => x.id), ...c.waiting.map((x) => x.id)]),
    movements: new Set(c.states.flatMap((s) => s.movements.map((m) => m.id))),
    nations: new Set(c.nations.map((n) => n.id)),
    cultures: new Set(c.cultures.map((x) => x.id)),
    religions: new Set(c.religions.map((x) => x.id)),
    colonies: new Set(c.colonies.map((x) => x.id)),
    externalPowers: new Set(c.externalPowers.map((x) => x.id)),
    events: new Set(c.events.map((e) => e.id)),
  };
}

describe('content 1840', () => {
  const c = loadContent();
  const idx = contentIndex();

  it('has the states of docs/07 § 1', () => {
    const required = 'GBR FRA AUS PRU RUS OTT EGY ESP SAR SIC NLD BEL SWE NOR DEN POR BAV PER GRE SAX HAN WUR BAD HEK HED NAS MEC OLD BRU SWR THU ANH FRK HAM BRE LUB LUX PAP TUS PAR MOD LUC SWI SRB WAL MOL MNT KRA MOR TUN CAU ALG'.split(' ');
    for (const id of required) expect(idx.states.has(id), id).toBe(true);
  });

  it('states reference valid characters, cultures, religions, overlords', () => {
    const chars = new Map(c.characters.map((x) => [x.id, x]));
    for (const s of c.states) {
      for (const role of ['ruler', 'heir', 'headOfGovernment', 'foreignMinister'] as const) {
        const id = s[role];
        if (!id) continue;
        expect(chars.has(id), `${s.id}.${role} ${id}`).toBe(true);
        expect(chars.get(id)!.state, `${id} belongs to ${s.id}`).toBe(s.id);
      }
      expect(idx.cultures.has(s.primaryCulture), `${s.id} culture ${s.primaryCulture}`).toBe(true);
      s.acceptedCultures.forEach((x) => expect(idx.cultures.has(x), `${s.id} accepted ${x}`).toBe(true));
      expect(idx.religions.has(s.stateReligion), `${s.id} religion`).toBe(true);
      if (s.overlord) expect(idx.states.has(s.overlord)).toBe(true);
      for (const m of s.movements) {
        if (m.culture) expect(idx.cultures.has(m.culture), `${m.id} culture ${m.culture}`).toBe(true);
        if (m.leader) expect(chars.has(m.leader) || idx.characters.has(m.leader), `${m.id} leader`).toBe(true);
        if (m.nation) expect(idx.nations.has(m.nation), `${m.id} nation ${m.nation}`).toBe(true);
        m.supportProvinces?.forEach((p) => expect(idx.provinces.has(p) || !!idx.provinceAliases?.[p], `${m.id} province ${p}`).toBe(true));
      }
      s.colonies.forEach((col) => expect(idx.colonies.has(col), `${s.id} colony ${col}`).toBe(true));
    }
  });

  it('characters use valid cultures, religions and traits', () => {
    for (const ch of [...c.characters, ...c.waiting]) {
      expect(idx.cultures.has(ch.culture), `${ch.id} culture ${ch.culture}`).toBe(true);
      expect(idx.religions.has(ch.religion), `${ch.id} religion ${ch.religion}`).toBe(true);
      expect(idx.states.has(ch.state), `${ch.id} state ${ch.state}`).toBe(true);
    }
    for (const w of c.waiting) if (w.condition) compileCondition(w.condition, idx, { allowPlaceholders: true });
  });

  it('ambitions name a valid field and an area the engine resolves (spec 0.30.0)', () => {
    const ctx = new Ctx(createInitialState({ seed: 'amb-areas', playerState: 'PRU' }));
    for (const a of c.ambitions) {
      expect(idx.states.has(a.state), a.id).toBe(true);
      expect(AMBITION_FIELDS, a.id).toContain(a.field);
      for (const x of [{ area: a.area }, ...a.also]) {
        const ar = x.area as AreaRef;
        if (ar.scale === 'league' || ar.scale === 'trade' || ar.scale === 'sea') continue;
        expect(areaProvinces(ctx, ar).length, `${a.id}: ${ar.scale}:${ar.id}`).toBeGreaterThan(0);
      }
    }
    for (const s of c.states.filter((x) => x.tier !== 'insurgent')) {
      const mine = c.ambitions.filter((a) => a.state === s.id);
      const hist = mine.filter((a) => a.historical).length;
      const alt = mine.filter((a) => !a.historical).length;
      expect(hist, `${s.id} historical ambitions`).toBeGreaterThanOrEqual(1);
      if (s.tier === 'great_power' || s.tier === 'secondary') expect(alt, `${s.id} alternatives`).toBeGreaterThanOrEqual(2);
      else expect(alt, `${s.id} alternatives`).toBeGreaterThanOrEqual(1);
    }
  });

  it('scripted events compile, have defaults and respect choice invariants', () => {
    expect(c.events.length).toBeGreaterThanOrEqual(30);
    for (const ev of c.events) {
      try {
        compileCondition(ev.trigger, idx, { allowPlaceholders: true });
        for (const ch of ev.choices) {
          compileEffects(ch.effects, idx, { allowPlaceholders: true });
          if (ch.requires) compileCondition(ch.requires, idx, { allowPlaceholders: true });
        }
      } catch (e) {
        throw new Error(`${ev.id}: ${(e as Error).message}`);
      }
      if (ev.choices.length > 1) {
        expect(ev.choices.filter((x) => x.default).length, `${ev.id} default choice`).toBe(1);
        expect(ev.expiresInTurns, `${ev.id} expiry`).toBeGreaterThanOrEqual(3);
      }
      if (ev.target !== '$ANY') expect(idx.states.has(ev.target), `${ev.id} target`).toBe(true);
    }
  });

  it('treaties reference existing states', () => {
    for (const t of c.treaties) t.members.forEach((m) => expect(idx.states.has(m), `${t.id} ${m}`).toBe(true));
  });

  it('nations reference valid cultures', () => {
    for (const n of c.nations) n.cultures.forEach((x) => expect(idx.cultures.has(x), `${n.id} ${x}`).toBe(true));
  });

  it('no two provinces of a country share a name (docs/DECISIONS "Nomes únicos")', () => {
    const c = loadContent();
    const seen = new Map<string, string>();
    for (const p of c.provinces) {
      const k = `${p.country ?? p.owner}|${p.name}`;
      expect(seen.get(k), `${p.name} (${p.id}) repeats ${seen.get(k)}`).toBeUndefined();
      seen.set(k, p.id);
    }
  });
});
