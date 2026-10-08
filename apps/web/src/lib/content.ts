// Static content (1840 scenario) used on the main thread: names, colors, ambition definitions.
import { loadContent } from '@mp/content';
import type { Ambition } from '@mp/shared';

type Bundle = ReturnType<typeof loadContent>;

export interface UiContent {
  bundle: Bundle;
  culture: Map<string, { name: string; color: string }>;
  religion: Map<string, { name: string; color: string }>;
  province: Map<string, { name: string; modernName: string; area: number; population: number; port: boolean }>;
  seaZone: Map<string, string>;
}

let cache: UiContent | undefined;

export function content(): UiContent {
  if (cache) return cache;
  const bundle = loadContent();
  cache = {
    bundle,
    culture: new Map(bundle.cultures.map((c) => [c.id, { name: c.name, color: c.color }])),
    religion: new Map(bundle.religions.map((r) => [r.id, { name: r.name, color: r.color }])),
    province: new Map(bundle.provinces.map((p) => [p.id, { name: p.name, modernName: p.modernName, area: p.area, population: p.population, port: p.port }])),
    seaZone: new Map(bundle.provinces.filter((p) => p.seaZone).map((p) => [p.id, p.seaZone as string])),
  };
  return cache;
}

/** Builds an Ambition object from a ready-made content definition (docs/04 § 2). */
export function ambitionFromContent(id: string, owner: string, date: { year: number; month: number }): Ambition | null {
  const def = content().bundle.ambitions.find((a) => a.id === id);
  if (!def) return null;
  return {
    id: def.id,
    owner,
    text: def.text,
    title: def.title,
    plausibility: def.historical ? 70 : 40,
    milestones: def.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, condition: m.condition as Ambition['milestones'][number]['condition'], requires: m.requires, hint: m.hint })),
    antagonists: def.antagonists.map((s) => ({ state: s, why: '' })),
    themes: def.themes as Ambition['themes'],
    status: 'active',
    progress: 0,
    createdOn: { year: date.year, month: date.month as Ambition['createdOn']['month'] },
    historical: def.historical,
    strategy: { ...def.strategy } as Ambition['strategy'],
    redLines: def.redLines.map((r) => ({ description: r.description, condition: r.condition as never, against: r.against })),
  };
}
