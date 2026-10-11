// Spec 0.9.0 pop-10: the view behind the População tab — the people, where the change comes from, poverty with its parts
// and effects, where they go and come from (and why), the rural exodus, who the people are, and the policies.
import type { Continent, GameState, StateId } from '@mp/shared';
import { CONTINENT_PT, formatDatePt } from '@mp/shared';
import { Ctx } from './ctx';
import { attractionParts, defaultPreferList, destinations, emigrationRate, focusRegions, immigrantShare, immigrationPrefer, povertyExcess, povertyTarget, preferList, preferWaitLeft, vitalRates } from './systems/population';
import { regionOf, subregionName, subregionOf, subregionProvinces } from './systems/regions';
import { poorReliefCost } from './systems/economy';
import { lawLevelName, lawMax } from './systems/factions';
import { cultureName, religionName } from './rules/effects';

const r1 = (n: number) => Math.round(n * 10) / 10;
/** per mille, one decimal */
const pm = (n: number) => Math.round(n * 10000) / 10;

type Weighted = Record<string, number>;
function addParts(into: Weighted, parts: Record<string, number>, w: number): void {
  for (const [k, v] of Object.entries(parts)) into[k] = (into[k] ?? 0) + v * w;
}
function scale(o: Weighted, k: number, f: (n: number) => number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(o)) {
    const x = f(v * k);
    if (x !== 0) out[key] = x;
  }
  return out;
}

export function populationView(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st) return null;
  const b = ctx.bal.population;
  const provs = ctx.provincesOf(id);
  let pop = 0;
  const birth: Weighted = {};
  const death: Weighted = {};
  const emig: Weighted = {};
  const pov: Weighted = {};
  let povAvg = 0;
  let excess = 0;
  let lit = 0;
  let immigrants = 0;
  const cult: Weighted = {};
  const rel: Weighted = {};
  const immByCulture: Weighted = {};
  for (const pid of provs) {
    const p = s.provinces[pid];
    const w = p.population;
    pop += w;
    const v = vitalRates(ctx, pid);
    addParts(birth, v.birth.parts, w);
    addParts(death, v.death.parts, w);
    addParts(emig, emigrationRate(ctx, pid).parts, w);
    addParts(pov, povertyTarget(ctx, pid).parts, w);
    povAvg += (p.poverty ?? 0) * w;
    excess += povertyExcess(ctx, p) * w;
    lit += p.literacy * w;
    addParts(cult, p.cultures, w);
    addParts(rel, p.religions, w);
    for (const [c, sh] of Object.entries(p.immigrant ?? {})) {
      immigrants += sh * w;
      immByCulture[c] = (immByCulture[c] ?? 0) + sh * w;
    }
  }
  const k = pop ? 1 / pop : 0;
  const hist = st.demography ?? [];
  const last = hist.at(-1);
  const net = last ? last.births - last.deaths - last.emig + last.immig : 0;
  const ranked = ctx
    .liveStates()
    .map((x) => ({ x, p: ctx.population(x) }))
    .sort((a, c) => c.p - a.p || (a.x < c.x ? -1 : 1));
  const rank = ranked.findIndex((r) => r.x === id) + 1;

  // where they go and come from: the last ten years
  const sumFlows = (key: 'dest' | 'orig') => {
    const o: Record<string, number> = {};
    for (const r of hist.slice(-10)) for (const [x, v] of r[key]) o[x] = (o[x] ?? 0) + v;
    return Object.entries(o)
      .sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))
      .map(([x, v]) => ({ id: x, name: ctx.stateName(x), amount: Math.round(v) }));
  };
  // why: the pull of the top destinations now, factor by factor
  const dests = destinations(ctx);
  const why = (target: StateId) => {
    const d = dests.filter((x) => x.id === target && (x.id !== id || x.overseas));
    const best = d.map((x) => attractionParts(ctx, id, x.agg, x.overseas ? x.id : undefined)).sort((a, c) => c.value - a.value)[0];
    return best?.parts ?? {};
  };
  const goes = sumFlows('dest').map((x) => ({ ...x, why: why(x.id) }));
  const comes = sumFlows('orig');

  // the rural exodus: where it goes
  const recv = provs.filter((pid) => s.provinces[pid].industry >= b.internalIndustry).sort((a, c) => s.provinces[c].industry * s.provinces[c].development - s.provinces[a].industry * s.provinces[a].development || (a < c ? -1 : 1))[0];

  const p0 = povAvg * k;
  const ex = excess * k;
  const relief = poorReliefCost(ctx, id);
  const shares = (o: Weighted, name: (x: string) => string, color: (x: string) => string | undefined = () => undefined) =>
    Object.entries(o)
      .map(([x, v]) => ({ id: x, name: name(x), share: Math.round(v * k * 1000) / 1000, color: color(x) ?? '#999' }))
      .filter((x) => x.share >= 0.005)
      .sort((a, c) => c.share - a.share || (a.id < c.id ? -1 : 1));
  return {
    id,
    isPlayer: ctx.isPlayer(id),
    population: Math.round(pop),
    rank,
    growth: last && pop > 0 ? r1((net / Math.max(1, pop - net)) * 100) : 0,
    history: hist.slice(-30).map((r) => ({ year: r.year, pop: r.pop, shock: r.shock ?? 0 })),
    change: last ? { year: last.year, births: last.births, deaths: last.deaths, emig: last.emig, immig: last.immig, net, shock: last.shock ?? 0 } : null,
    /** per mille of the population, by part */
    birthParts: scale(birth, k, pm),
    deathParts: scale(death, k, pm),
    emigParts: scale(emig, k, pm),
    poverty: {
      value: Math.round(p0),
      parts: scale(pov, k, r1),
      from: b.povertyEffectFrom,
      /** the effects now, from the excess above `from` */
      effects: [
        { key: 'mortalidade', text: `mortalidade +${String(pm(scale(death, k, (n) => n)['pobreza'] ?? 0)).replace('.', ',')}‰` },
        { key: 'emigração', text: `emigração ${String(pm(scale(emig, k, (n) => n)['pobreza'] ?? 0)).replace('.', ',')}‰` },
        { key: 'agitação', text: `agitação +${String(r1(ex * ctx.bal.population.unrestPerPoverty)).replace('.', ',')}` },
        { key: 'socialismo', text: `socialismo +${String(r1(ex * ctx.bal.population.socialistPerPoverty)).replace('.', ',')}` },
        { key: 'produção', text: `produção −${String(r1(ex * ctx.bal.population.productionPerPoverty * 100)).replace('.', ',')}%` },
      ],
      provinces: provs
        .map((pid) => ({ id: pid, name: ctx.provinceName(pid), poverty: Math.round(s.provinces[pid].poverty ?? 0), population: Math.round(s.provinces[pid].population), parts: povertyTarget(ctx, pid).parts }))
        .sort((a, c) => c.poverty - a.poverty || c.population - a.population || (a.id < c.id ? -1 : 1)),
    },
    goes,
    comes,
    internal: { moved: last?.internal ?? 0, to: recv ? ctx.provinceName(recv) : null },
    people: {
      cultures: shares(cult, (x) => cultureName(ctx, x), (x) => ctx.content.cultures.find((c) => c.id === x)?.color),
      religions: shares(rel, (x) => religionName(ctx, x), (x) => ctx.content.religions.find((c) => c.id === x)?.color),
      immigrants: Math.round(immigrants * k * 1000) / 1000,
      immigrantCultures: shares(immByCulture, (x) => cultureName(ctx, x)),
      literacy: Math.round(lit * k * 100) / 100,
    },
    policies: {
      immigration: { level: st.reforms.immigration ?? 1, name: lawLevelName('immigration', st.reforms.immigration ?? 1), max: lawMax('immigration') },
      emigration: { level: st.reforms.emigration ?? 1, name: lawLevelName('emigration', st.reforms.emigration ?? 1), max: lawMax('emigration') },
      // spec 0.14.0 imi-6..imi-8: the countries the state prefers, its focus regions, its immigration treaties
      preference: preferenceView(ctx, id),
      focus: {
        max: ctx.bal.population.policy.maxFocus,
        costEach: Math.round(Math.max(0, st.income) * ctx.bal.population.policy.focusCost * 10) / 10,
        list: focusRegions(ctx, id).map((r) => {
          const mine = subregionProvinces(ctx, r).filter((pid) => s.provinces[pid]?.owner === id);
          const pop = mine.reduce((t, pid) => t + s.provinces[pid].population, 0);
          const imm = mine.reduce((t, pid) => t + s.provinces[pid].population * immigrantShare(s.provinces[pid]), 0);
          return { id: r, name: subregionName(ctx, r), provinces: mine.length, immigrants: pop > 0 ? Math.round((imm / pop) * 100) : 0 };
        }),
        arrival: ctx.bal.population.policy.focusArrival,
      },
      treaties: s.diplomacy.treaties
        .filter((t) => t.type === 'immigration' && t.immigration && t.members.includes(id))
        .map((t) => ({
          id: t.id,
          dest: t.members[0] === id,
          other: t.members[0] === id ? t.members[1] : t.members[0],
          otherName: ctx.stateName(t.members[0] === id ? t.members[1] : t.members[0]),
          region: subregionName(ctx, t.immigration!.region),
          subsidy: t.immigration!.subsidy,
          arrived: Math.round(t.immigration!.arrived),
          expires: t.expires ? formatDatePt(t.expires) : undefined,
        })),
      relief: {
        on: !!st.poorRelief,
        cost: relief,
        gains: [`pobreza −${b.povertyRelief} nas províncias acima de ${b.povertyReliefFrom}`, `legitimidade +${b.reliefLegitimacy}`],
        losses: [`despesa de ${String(relief).replace('.', ',')}/mês`],
      },
    },
  };
}

/** spec 0.9.0 pop-10: a province's poverty and its immigrant minorities, for its Resumo */
export function provincePopulation(s: GameState, pid: string) {
  const ctx = new Ctx(s);
  const p = s.provinces[pid];
  if (!p) return null;
  const t = povertyTarget(ctx, pid);
  return {
    poverty: Math.round(p.poverty ?? 0),
    target: Math.round(t.value),
    parts: Object.fromEntries(Object.entries(t.parts).map(([k, v]) => [k, r1(v)])),
    immigrants: Object.entries(p.immigrant ?? {})
      .filter(([, sh]) => sh >= 0.005)
      .sort((a, c) => c[1] - a[1] || (a[0] < c[0] ? -1 : 1))
      .map(([c, sh]) => ({ id: c, name: cultureName(ctx, c), share: Math.round(sh * 1000) / 1000 })),
    // spec 0.13.0 imi-2/imi-4: the share of immigrants, the tension it brings, and the focus
    immigrantShare: Math.round(immigrantShare(p) * 100),
    tension:
      immigrantShare(p) > ctx.bal.population.policy.tensionFrom
        ? { unrest: Math.round((immigrantShare(p) - ctx.bal.population.policy.tensionFrom) * ctx.bal.population.policy.tensionUnrest), enclave: immigrantShare(p) > 0.5 }
        : null,
    // spec 0.14.0 geo-1/imi-7: its region and continent, and whether the region is a focus of immigration
    region: { id: subregionOf(ctx, pid), name: subregionName(ctx, subregionOf(ctx, pid)), continent: CONTINENT_PT[regionOf(ctx, pid) as Continent] ?? regionOf(ctx, pid) },
    focus: focusRegions(ctx, p.owner).includes(subregionOf(ctx, pid)),
    canFocus:
      p.owner !== s.meta.playerState
        ? 'Só regiões onde você tem terra.'
        : focusRegions(ctx, p.owner).includes(subregionOf(ctx, pid)) || focusRegions(ctx, p.owner).length < ctx.bal.population.policy.maxFocus
          ? null
          : `No máximo ${ctx.bal.population.policy.maxFocus} regiões-foco.`,
    mine: p.owner === s.meta.playerState,
  };
}

/** spec 0.14.0 imi-6: the preference as the tab shows it — the list, the suggestion from the ties, the countries to pick */
function preferenceView(ctx: Ctx, id: StateId) {
  const b = ctx.bal.population.policy;
  const list = preferList(ctx, id);
  const fmt = (n: number) => String(n).replace('.', ',');
  return {
    mode: immigrationPrefer(ctx, id),
    list: list.map((x) => ({ id: x, name: ctx.stateName(x) })),
    chosen: !!ctx.s.states[id]?.immigrationPolicy?.prefer,
    suggested: defaultPreferList(ctx, id).map((x) => ({ id: x, name: ctx.stateName(x) })),
    max: b.preferMax,
    waitLeft: preferWaitLeft(ctx, id),
    text: list.length
      ? `Os países da lista atraem ×${fmt(b.preferBonus)}; os demais, ×${fmt(b.preferOthers)}. Um tratado de imigração conta como preferido e atrai ×${fmt(b.treatyPull)} a mais.`
      : 'Todos os imigrantes são bem-vindos, de onde vierem.',
    candidates: ctx
      .liveStates()
      .filter((x) => x !== id && ctx.s.states[x].flags.native === undefined && ctx.s.states[x].tier !== 'insurgent' && !ctx.s.states[x].flags.rebel)
      .map((x) => ({ id: x, name: ctx.stateName(x) }))
      .sort((a, c) => a.name.localeCompare(c.name, 'pt-BR')),
  };
}
