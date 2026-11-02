// Static content (1840 scenario) used on the main thread: names, colors, ambition definitions.
import { loadContent } from '@mp/content';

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
