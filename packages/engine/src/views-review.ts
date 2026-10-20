// Spec 0.20.0 bal-6: what the Balanço screen reads — the reviews of the past periods and the one being recorded.
import type { GameState, Review } from '@mp/shared';
import { Ctx } from './ctx';
import { RANK_KEYS } from './views-econ';

/** the reviews kept, newest last: id, period, the sentence */
export function reviewList(s: GameState) {
  return (s.reviews ?? []).map((r) => ({ id: r.id, year: r.year, half: r.half, slim: !!r.slim, verdict: r.verdict }));
}

/** one review (the newest when no id), with the names the screen needs */
export function reviewView(s: GameState, id?: string): (Review & { names: Record<string, string>; rankLabels: Record<string, string>; prev?: string; next?: string; date: string }) | undefined {
  const list = s.reviews ?? [];
  const i = id ? list.findIndex((r) => r.id === id) : list.length - 1;
  const r = list[i];
  if (!r) return undefined;
  const ctx = new Ctx(s);
  const names: Record<string, string> = {};
  for (const k of r.ranks) for (const x of [...k.passed, ...k.passedBy]) names[x] = ctx.stateName(x);
  for (const t of r.top) if (t.key.startsWith('rel:')) names[t.key.slice(4)] = ctx.stateName(t.key.slice(4));
  const MONTH = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const month = r.half === 1 ? 6 : 0;
  return {
    ...r,
    names,
    rankLabels: Object.fromEntries(RANK_KEYS.map((k) => [k.key, k.label])),
    prev: list[i - 1]?.id,
    next: list[i + 1]?.id,
    date: `${MONTH[month]} de ${r.half === 1 ? r.year : r.year + 1}`,
  };
}
