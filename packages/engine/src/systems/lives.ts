// Spec 0.16.0 vid-1..vid-3, pet-1, let-1, let-2: the people. Three common lives of the player's country, drawn from its
// real population and told year by year from the numbers of their province; petitions to the government from angry
// groups and restless regions; letters that travel and pull (or push) the next emigrants. The engine decides; the
// chronicler only writes the chapters and the letters.
import type { CommonLife, CultureId, GameDate, LawId, Letter, LifeRole, Petition, PetitionAsk, ReligionId, StateId } from '@mp/shared';
import { LAW_IDS, ageAt } from '@mp/shared';
import type { Ctx } from '../ctx';
import { Rng } from '../rng';
import { hashString } from '../state/hash';
import { addEsteemMod } from './court';
import { idealOf, lawLevel, lawLevelName, lawMax, lawName, unrepressGroup } from './factions';
import { namePool, namePoolKey } from './names';
import { proposeLaw } from './bills';
import { acceptCulture } from './statecraft';
import { regionOf, subregionName, subregionOf } from './regions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const fill = (tpl: string, vars: Record<string, string | number>) => tpl.replace(/\{([A-Z]+)\}/g, (_, k: string) => String(vars[k] ?? ''));
const ROLES: LifeRole[] = ['poor', 'middle', 'outsider'];

// ------------------------------------------------------------------------------------------------ vid-1 who
function weightedPick<T>(rng: Rng, items: T[], w: (x: T) => number): T | undefined {
  const ws = items.map((x) => Math.max(0, w(x)));
  const tot = ws.reduce((t, v) => t + v, 0);
  if (tot <= 0) return items.length ? items[0] : undefined;
  let r = rng.next() * tot;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** the home country: cored provinces on the capital's continent (not the colonies) */
const homeProvinces = (ctx: Ctx, id: StateId): string[] => {
  const all = ctx.provincesOf(id);
  const cont = regionOf(ctx, ctx.s.states[id].capital);
  const core = all.filter((p) => ctx.s.provinces[p].cores.includes(id) && regionOf(ctx, p) === cont);
  return core.length ? core : all;
};

function femaleName(ctx: Ctx, culture: string, rng: Rng): string {
  const key = namePoolKey(culture);
  const pool = ctx.content.lives.femaleNames[key] ?? ctx.content.lives.femaleNames.default ?? ['Maria'];
  return rng.pick(pool);
}

function personName(ctx: Ctx, culture: string, sex: 'm' | 'f', rng: Rng): string {
  const pool = namePool(culture);
  const first = sex === 'f' ? femaleName(ctx, culture, rng) : rng.pick(pool.first);
  // a commoner's surname: the common ones of the language (the pool's are statesmen's)
  const common = ctx.content.lives.surnames?.[namePoolKey(culture)];
  const plain = pool.last.filter((l) => !/^(von|van|de|d'|du|del|di)\b/i.test(l));
  return `${first} ${rng.pick(common?.length ? common : plain.length ? plain : pool.last)}`;
}

const urbanOf = (ctx: Ctx, pid: string): boolean => {
  const p = ctx.s.provinces[pid];
  return p.industry >= 3 || p.development >= 9 || !!p.capitalOf;
};

function jobFor(ctx: Ctx, role: LifeRole, pid: string, sex: 'm' | 'f', rng: Rng): { job: string; jobPt: string; dress: string } {
  const set = ctx.content.lives.jobs[role] ?? ctx.content.lives.jobs.poor;
  const p = ctx.s.provinces[pid];
  const list = (set?.[urbanOf(ctx, pid) ? 'urban' : 'rural'] ?? []).filter((j) => !j.port || p.port);
  const j = list.length ? rng.pick(list) : { id: 'worker', m: 'trabalhador', f: 'trabalhadora', dress: 'civil' };
  return { job: j.id, jobPt: sex === 'f' ? j.f : j.m, dress: j.dress };
}

/** vid-1: a new life in a role, from the country's real people */
export function makeLife(ctx: Ctx, id: StateId, role: LifeRole, rng: Rng, near?: string): CommonLife | undefined {
  const st = ctx.s.states[id];
  const provs = homeProvinces(ctx, id);
  if (!provs.length) return undefined;
  const P = (pid: string) => ctx.s.provinces[pid];
  let pid: string | undefined = near && ctx.s.provinces[near]?.owner === id ? near : undefined;
  let culture: CultureId = st.primaryCulture;
  let religion: ReligionId = st.stateReligion;
  let from: StateId | undefined;
  let minority = false;
  let migrantFrom: string | undefined;
  if (!pid) {
    if (role === 'poor') pid = weightedPick(rng, provs, (x) => P(x).population * (5 + (P(x).poverty ?? 30)));
    else if (role === 'middle') pid = weightedPick(rng, provs, (x) => P(x).population * P(x).development);
    else {
      const imm = provs.filter((x) => Object.values(P(x).immigrant ?? {}).some((v) => v > 0.02));
      // a minority whose names we know (an unknown tongue would get European names)
      const minor = provs.filter((x) => P(x).culture !== st.primaryCulture && !st.acceptedCultures.includes(P(x).culture) && namePoolKey(P(x).culture) !== 'default');
      pid = imm.length ? weightedPick(rng, imm, (x) => P(x).population * Object.values(P(x).immigrant ?? {}).reduce((t, v) => t + v, 0)) : minor.length ? weightedPick(rng, minor, (x) => P(x).population) : weightedPick(rng, provs, (x) => P(x).population);
    }
  }
  if (!pid) return undefined;
  const p = P(pid);
  if (role === 'outsider') {
    const imm = Object.entries(p.immigrant ?? {}).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
    if (imm && imm[1] > 0.02) {
      culture = imm[0];
      from = ctx.liveStates().find((s) => ctx.s.states[s].primaryCulture === culture && s !== id);
      religion = from ? ctx.s.states[from].stateReligion : p.religion;
    } else if (p.culture !== st.primaryCulture && namePoolKey(p.culture) !== 'default') {
      culture = p.culture;
      religion = p.religion;
      minority = true;
    } else {
      // no immigrants nor a minority we can name: one who came from another region of the country
      const others = provs.filter((x) => subregionOf(ctx, x) !== subregionOf(ctx, pid!));
      migrantFrom = others.length ? subregionName(ctx, subregionOf(ctx, rng.pick(others))) : undefined;
      culture = st.primaryCulture;
      religion = st.stateReligion;
    }
  } else {
    culture = p.culture;
    religion = p.religion;
  }
  const sex: 'm' | 'f' = rng.chance(0.5) ? 'm' : 'f';
  const age = role === 'middle' ? Math.round(rng.range(18, 30)) : role === 'poor' ? Math.round(rng.range(20, 40)) : Math.round(rng.range(25, 45));
  const born: GameDate = { year: ctx.date.year - age, month: (1 + rng.int(12)) as GameDate['month'] };
  const job = jobFor(ctx, role, pid, sex, rng);
  // three people, three first names
  const taken = new Set((ctx.s.lives ?? []).filter((x) => !x.ended && x.home === id).map((x) => x.name.split(' ')[0]));
  let name = personName(ctx, culture, sex, rng);
  for (let k = 0; k < 6 && taken.has(name.split(' ')[0]); k++) name = personName(ctx, culture, sex, rng);
  const life: CommonLife = {
    id: `life_${hashString(`${ctx.s.meta.seed}/${id}/${role}/${ctx.turn}/${name}`).slice(0, 8)}`,
    role,
    name,
    sex,
    born,
    province: pid,
    home: id,
    state: id,
    culture,
    religion,
    ...job,
    status: 'alive',
    wealth: role === 'poor' ? -1 : role === 'middle' ? 1 : 0,
    literate: role === 'middle' || p.literacy > rng.next(),
    married: age > 24 && rng.chance(0.6),
    children: 0,
    from,
    events: [],
  };
  if (life.married) life.children = rng.int(Math.max(1, Math.round((age - 20) / 4)));
  const E = ctx.content.lives.events;
  const startKey = role === 'outsider' ? (from ? 'start_outsider' : minority ? 'start_minority' : migrantFrom ? 'start_migrant' : 'start_poor') : `start_${role}`;
  life.events.push({ year: ctx.date.year, key: startKey, text: fill(E[startKey] ?? '{NAME}.', vars(ctx, life, migrantFrom ? { ORIGIN: migrantFrom } : {})) });
  return life;
}

function vars(ctx: Ctx, l: CommonLife, extra: Record<string, string | number> = {}): Record<string, string | number> {
  return {
    NAME: l.name.split(' ')[0],
    JOB: l.jobPt,
    PROVINCE: ctx.provinceName(l.province),
    REGION: subregionName(ctx, subregionOf(ctx, l.province)),
    ORIGIN: l.from ? ctx.stateName(l.from) : 'longe',
    STATE: ctx.stateName(l.home),
    AGE: ageAt(l.born, ctx.date),
    ...extra,
  };
}

/** vid-1: the player's three lives, one per role (seeded at the start, refilled after an ending) */
export function seedLives(ctx: Ctx): void {
  const id = ctx.player;
  if (!id || !ctx.exists(id) || ctx.s.meta.autopilot) return;
  const list = (ctx.s.lives ??= []);
  const rng = new Rng(`${ctx.s.meta.seed}/lives/${id}/${ctx.turn}`);
  for (const role of ROLES) {
    if (list.some((l) => l.home === id && l.role === role && !l.ended)) continue;
    const l = makeLife(ctx, id, role, rng);
    if (l) list.push(l);
  }
}

// ------------------------------------------------------------------------------------------------ vid-2 a year
function lifeYear(ctx: Ctx, l: CommonLife, rng: Rng): void {
  const b = ctx.bal.lives;
  const E = ctx.content.lives.events;
  const add = (key: string, extra: Record<string, string | number> = {}) => l.events.push({ year: ctx.date.year - 1, key, text: fill(E[key] ?? key, vars(ctx, l, extra)) });
  const before = l.events.length;
  const age = ageAt(l.born, ctx.date);
  // abroad: one more chapter, then the story goes home
  if (l.status === 'abroad') {
    add('abroad', { DEST: ctx.stateName(l.state) });
    l.ended = ctx.turn;
    l.status = 'gone';
    return;
  }
  const p = ctx.s.provinces[l.province];
  if (!p || p.owner !== l.home) {
    // the province changed hands: the person stays a subject of the new owner; the story ends here
    l.ended = ctx.turn;
    l.status = 'gone';
    return;
  }
  const st = ctx.s.states[l.home];
  const hist = st.demography ?? [];
  const row = hist.at(-1);
  const shock = row?.shock && row.pop ? row.shock / row.pop : 0;
  // death: of age, or of an epidemic
  const q = 0.005 * Math.pow(2, (age - 30) / 9);
  if (rng.chance(Math.min(0.9, q))) {
    add('old_death');
    l.status = 'dead';
    l.ended = ctx.turn;
    return;
  }
  if (shock > 0.002 && rng.chance(b.epidemicDeath * Math.min(3, shock * 300))) {
    add('epidemic_death');
    l.status = 'dead';
    l.ended = ctx.turn;
    return;
  }
  // war
  const war = ctx.warsOf(l.home)[0];
  if (l.status === 'conscripted') {
    if (!war) {
      add('back');
      l.status = 'alive';
    } else if (rng.chance(b.killed)) {
      add('killed');
      l.status = 'dead';
      l.ended = ctx.turn;
      return;
    } else if (rng.chance(b.wounded)) {
      add('wounded');
      l.status = 'alive';
    }
  } else if (war && l.sex === 'm' && age >= 18 && age <= 40 && rng.chance(b.conscript * ((st.reforms.conscription ?? 1) >= 2 ? 1.4 : 1))) {
    add('conscripted', { WAR: war.name.toLowerCase() });
    l.status = 'conscripted';
  }
  if (l.status === 'alive') {
    const pov = p.poverty ?? 30;
    // emigration: the poor of a poor province leave for the main destination of the year
    const dest = row?.dest?.[0]?.[0];
    if (dest && dest !== l.home && pov >= b.emigratePoverty && (row?.emig ?? 0) > 0 && rng.chance(b.emigrate * (l.role === 'poor' ? 1.6 : 1))) {
      add('emigrated', { DEST: ctx.stateName(dest) });
      l.status = 'abroad';
      l.state = dest;
      return;
    }
    if (pov >= b.poorerPoverty && rng.chance(b.poorer)) {
      add('poorer');
      l.wealth = clamp(l.wealth - 1, -2, 2);
    } else if (pov <= b.richerPoverty && rng.chance(b.richer)) {
      add('richer');
      l.wealth = clamp(l.wealth + 1, -2, 2);
    }
    if (l.role === 'poor' && !urbanOf(ctx, l.province) && ctx.industryTotal(l.home) >= 5 && rng.chance(b.factory)) {
      const sub = subregionOf(ctx, l.province);
      const town = ctx
        .provincesOf(l.home)
        .filter((x) => subregionOf(ctx, x) === sub && ctx.s.provinces[x].industry >= 2)
        .sort((a, c) => ctx.s.provinces[c].industry - ctx.s.provinces[a].industry || (a < c ? -1 : 1))[0];
      if (town) {
        l.province = town;
        l.job = 'worker';
        l.jobPt = l.sex === 'f' ? 'operária' : 'operário';
        add('factory');
      }
    }
    if (!l.literate && p.literacy >= 0.3 && rng.chance(b.literate)) {
      l.literate = true;
      add('literate');
    }
    if (!l.married && age >= 18 && age <= 35 && rng.chance(b.marry)) {
      l.married = true;
      add('married');
    } else if (l.married && age <= 42 && rng.chance(b.child)) {
      l.children++;
      add('child');
    }
    if (shock > 0.001 && rng.chance(b.sick)) add('sick');
    if (ctx.s.worldFlags.crisis_active !== undefined && (l.job === 'worker' || l.job === 'clerk') && rng.chance(b.jobless)) {
      add('jobless');
      l.wealth = clamp(l.wealth - 1, -2, 2);
    }
  }
  if (l.events.length === before) add('quiet');
}

/** vid-3: someone of the same province takes the role — a child when there is one, else a neighbour */
function successor(ctx: Ctx, prev: CommonLife, rng: Rng): CommonLife | undefined {
  const near = ctx.s.provinces[prev.province]?.owner === prev.home ? prev.province : undefined;
  const l = makeLife(ctx, prev.home, prev.role, rng, near);
  if (!l) return undefined;
  const child = prev.children > 0;
  if (child) {
    const last = prev.name.split(' ').slice(1).join(' ');
    l.name = `${l.name.split(' ')[0]} ${last}`;
    l.culture = prev.culture;
    l.born = { year: Math.max(prev.born.year + 18, ctx.date.year - 30), month: l.born.month };
  }
  l.successorOf = prev.id;
  const E = ctx.content.lives.events;
  const key = child ? 'successor_child' : 'successor_neighbour';
  l.events.unshift({ year: ctx.date.year, key, text: fill(E[key] ?? '', { NAME: l.name.split(' ')[0], PREV: prev.name.split(' ')[0], REL: l.sex === 'f' ? 'filha' : 'filho', NEIGH: l.sex === 'f' ? 'vizinha' : 'vizinho' }) });
  return l;
}

export function livesYearly(ctx: Ctx): void {
  const id = ctx.player;
  const list = ctx.s.lives;
  if (!list || !id) return;
  const rng = ctx.rng('lives');
  for (const l of list.filter((x) => x.home === id && !x.ended)) lifeYear(ctx, l, rng);
  // the ended give way to the next of their province
  for (const l of list.filter((x) => x.home === id && x.ended === ctx.turn)) {
    const n = successor(ctx, l, rng);
    if (n) list.push(n);
  }
  // the save keeps the lives of the last decades
  const live = list.filter((l) => !l.ended);
  const ended = list.filter((l) => l.ended).slice(-12);
  ctx.s.lives = [...ended, ...live];
  // the chronicler writes the year's chapters and letters
  // spec 0.16.0 texts on the routine model (the chapter of the year keeps the chronicle's)
  const llm = ctx.s.settings.models.routine !== 'off' && ctx.s.worldFlags.llm_available !== undefined;
  const year = ctx.date.year - 1;
  const year1 = ctx.s.lives.filter((l) => l.home === id && l.events.some((e) => e.year === year));
  if (llm && year1.length) {
    ctx.out.llmRequests.push({
      id: `lives_${year}_${hashString(year1.map((l) => l.id).join('|')).slice(0, 8)}`,
      fn: 'lives.chapter',
      turn: ctx.turn,
      payload: {
        year,
        state: ctx.stateName(id),
        lives: year1.map((l) => ({
          id: l.id,
          name: l.name,
          sex: l.sex,
          age: ageAt(l.born, ctx.date),
          job: l.jobPt,
          province: ctx.provinceName(l.province),
          abroad: l.state !== l.home ? ctx.stateName(l.state) : undefined,
          events: l.events.filter((e) => e.year === year).map((e) => e.text),
          earlier: l.events.filter((e) => e.year < year).slice(-4).map((e) => `${e.year}: ${e.text}`),
          numbers: lifeNumbers(ctx, l),
        })),
        model: ctx.s.settings.models.routine,
      },
    });
  }
}

/** vid-2: the numbers behind a life (the screen and the chronicler see the same) */
export function lifeNumbers(ctx: Ctx, l: CommonLife): { text: string; value: string }[] {
  const p = ctx.s.provinces[l.province];
  if (!p) return [];
  const out = [
    { text: 'Pobreza da província', value: String(Math.round(p.poverty ?? 0)) },
    { text: 'Alfabetização', value: `${Math.round(p.literacy * 100)}%` },
  ];
  const war = ctx.warsOf(l.home)[0];
  if (war) out.unshift({ text: war.name, value: 'em guerra' });
  if (p.industry >= 2) out.push({ text: 'Indústria', value: String(Math.round(p.industry * 10) / 10) });
  return out;
}

/** vid-2 / let-2: the chronicler's text arrives (a logged action) */
export function setLivesText(ctx: Ctx, year: number, entries: { life: string; text: string; letter?: string }[]): string | null {
  for (const e of entries ?? []) {
    const l = ctx.s.lives?.find((x) => x.id === e.life);
    if (!l) continue;
    l.chapters = [...(l.chapters ?? []).filter((c) => c.year !== year), { year, text: String(e.text ?? '').slice(0, 900) }].slice(-10);
    if (e.letter) l.letters = [...(l.letters ?? []).filter((c) => c.year !== year), { year, to: 'família', text: String(e.letter).slice(0, 500) }].slice(-6);
  }
  return null;
}

// ------------------------------------------------------------------------------------------------ pet-1 petitions
const regionProvinces = (ctx: Ctx, id: StateId, region: string) => ctx.provincesOf(id).filter((p) => subregionOf(ctx, p) === region);

function newPetition(ctx: Ctx, id: StateId, rng: Rng): Petition | undefined {
  const b = ctx.bal.petitions;
  const st = ctx.s.states[id];
  const P = st.politics;
  const T = ctx.content.lives.petitions;
  const recent = new Set((ctx.s.petitions ?? []).filter((x) => ctx.turn - x.turn < 24).map((x) => x.from.id));
  const out: Petition[] = [];
  const base = (from: Petition['from'], ask: PetitionAsk, title: string, why: Petition['why'], sig: number): Petition => ({
    id: ctx.uid('pet'),
    turn: ctx.turn,
    until: ctx.turn + b.months,
    from,
    group: from.kind === 'group' ? from.id : undefined,
    region: 'region' in ask ? ask.region : undefined,
    ask,
    title,
    signatures: Math.max(50, Math.round(sig / 10) * 10),
    why,
    status: 'open',
  });
  // angry groups ask for their law, or for the end of a repression
  for (const g of (P?.groups ?? []).filter((x) => !x.banned && x.approval <= b.approval && !recent.has(x.id))) {
    if (g.repressedUntil && g.repressedUntil > ctx.turn) {
      out.push(base({ kind: 'group', id: g.id, name: g.name }, { kind: 'unrepress', group: g.id }, fill(T.unrepress ?? '', { GROUP: g.name }), [{ text: `Aprovação de ${g.name.toLowerCase()}`, num: String(Math.round(g.approval)) }], g.clout * 120));
      continue;
    }
    let best: { law: LawId; dir: 1 | -1; gap: number } | undefined;
    for (const law of LAW_IDS) {
      const ideal = idealOf(g, law);
      const lvl = lawLevel(ctx, id, law);
      const gap = ideal - lvl;
      if (gap !== 0 && (!best || Math.abs(gap) > Math.abs(best.gap))) best = { law, dir: gap > 0 ? 1 : -1, gap };
    }
    if (best && lawLevel(ctx, id, best.law) + best.dir >= 0 && lawLevel(ctx, id, best.law) + best.dir <= lawMax(best.law)) {
      const to = lawLevel(ctx, id, best.law) + best.dir;
      out.push(base({ kind: 'group', id: g.id, name: g.name }, { kind: 'law', law: best.law, dir: best.dir }, fill(T.law ?? '', { GROUP: g.name, LAW: `${lawName(best.law).toLowerCase()}: ${lawLevelName(best.law, to)}` }), [{ text: `Aprovação de ${g.name.toLowerCase()}`, num: String(Math.round(g.approval)) }], g.clout * 150));
    }
  }
  // restless regions: relief, troops at a threatened border, or the recognition of their people
  const regions = new Map<string, string[]>();
  for (const pid of homeProvinces(ctx, id)) {
    const r = subregionOf(ctx, pid);
    regions.set(r, [...(regions.get(r) ?? []), pid]);
  }
  for (const [r, provs] of [...regions.entries()].sort((a, c) => (a[0] < c[0] ? -1 : 1))) {
    if (recent.has(r)) continue;
    const pop = provs.reduce((t, x) => t + ctx.s.provinces[x].population, 0) || 1;
    const unrest = provs.reduce((t, x) => t + ctx.s.provinces[x].unrest * ctx.s.provinces[x].population, 0) / pop;
    const pov = provs.reduce((t, x) => t + (ctx.s.provinces[x].poverty ?? 0) * ctx.s.provinces[x].population, 0) / pop;
    if (unrest < b.unrest) continue;
    const name = subregionName(ctx, r);
    const culture = provs.map((x) => ctx.s.provinces[x].culture).find((c) => c !== st.primaryCulture && !st.acceptedCultures.includes(c));
    const why = [
      { text: `Agitação em ${name}`, num: String(Math.round(unrest)) },
      { text: 'Pobreza', num: String(Math.round(pov)) },
    ];
    if (culture) out.push(base({ kind: 'region', id: r, name }, { kind: 'culture', culture, region: r }, fill(T.culture ?? '', { CULTURE: cultureLabel(ctx, culture), REGION: name }), why, pop * 2));
    else if (ctx.atWar(id) && provs.some((x) => ctx.adjacency(x).some((n) => ctx.s.provinces[n] && ctx.atWarWith(id, ctx.s.provinces[n].owner)))) out.push(base({ kind: 'region', id: r, name }, { kind: 'troops', region: r }, fill(T.troops ?? '', { REGION: name }), why, pop * 2));
    else out.push(base({ kind: 'region', id: r, name }, { kind: 'relief', region: r }, fill(T.relief ?? '', { REGION: name }), why, pop * 3));
  }
  // a year of rising poverty: the poorest region asks for relief
  const hist = st.demography ?? [];
  if (!out.length && hist.length >= 2 && hist.at(-1)!.poverty - hist.at(-2)!.poverty >= b.povertyRise) {
    const worst = [...regions.entries()]
      .map(([r, provs]) => ({ r, provs, pov: provs.reduce((t, x) => t + (ctx.s.provinces[x].poverty ?? 0), 0) / provs.length }))
      .filter((x) => !recent.has(x.r))
      .sort((x, y) => y.pov - x.pov || (x.r < y.r ? -1 : 1))[0];
    if (worst) {
      const name = subregionName(ctx, worst.r);
      out.push(base({ kind: 'region', id: worst.r, name }, { kind: 'relief', region: worst.r }, fill(T.relief ?? '', { REGION: name }), [{ text: 'Pobreza no país', num: `${hist.at(-2)!.poverty} → ${hist.at(-1)!.poverty}` }, { text: `Pobreza em ${name}`, num: String(Math.round(worst.pov)) }], worst.provs.reduce((t, x) => t + ctx.s.provinces[x].population, 0) * 3));
    }
  }
  if (!out.length) return undefined;
  return rng.pick(out);
}

const cultureLabel = (ctx: Ctx, c: string) => (ctx.content.cultures.find((x) => x.id === c)?.name ?? c).toLowerCase();

export function petitionsMonthly(ctx: Ctx): void {
  const id = ctx.player;
  if (!id || !ctx.exists(id) || ctx.s.meta.autopilot) return;
  const b = ctx.bal.petitions;
  const list = (ctx.s.petitions ??= []);
  // the unanswered lapse: counted as filed
  for (const pt of list.filter((x) => x.status === 'open' && x.until <= ctx.turn)) {
    fileEffects(ctx, id, pt);
    pt.status = 'expired';
    pt.answered = ctx.turn;
  }
  const open = list.filter((x) => x.status === 'open').length;
  const rng = ctx.rng('petitions');
  if (open < b.open && ctx.turn >= 6 && rng.chance(b.chance)) {
    const pt = newPetition(ctx, id, rng);
    if (pt) {
      list.push(pt);
      ctx.ticker(`Petição: ${pt.title}.`, undefined, 2, false);
    }
  }
  ctx.s.petitions = list.filter((x) => x.status === 'open' || ctx.turn - (x.answered ?? x.turn) < 36).slice(-30);
}

/** pet-1: what each answer does, for the screen (the engine applies exactly this) */
export function petitionOptions(ctx: Ctx, id: StateId, pt: Petition): { answer: 'grant' | 'receive' | 'chamber' | 'file'; label: string; effects: { text: string; good: boolean }[]; blocked?: string }[] {
  const b = ctx.bal.petitions;
  const st = ctx.s.states[id];
  const cost = grantCost(ctx, id);
  const grant: { text: string; good: boolean }[] = [];
  let grantBlocked: string | undefined;
  const a = pt.ask;
  if (a.kind === 'relief') grant.push({ text: `tesouro −${cost}`, good: false }, { text: `pobreza −${b.grantPoverty} na região`, good: true }, { text: `agitação −${b.grantUnrest}`, good: true });
  else if (a.kind === 'troops') grant.push({ text: `tesouro −${cost}`, good: false }, { text: `agitação −${b.grantUnrest} na região`, good: true });
  else if (a.kind === 'unrepress') grant.push({ text: 'fim da repressão', good: true });
  else if (a.kind === 'culture') grant.push({ text: 'aceitar a cultura', good: true }, { text: 'custo de legitimidade', good: false });
  else if (a.kind === 'law') grantBlocked = st.parliament ? 'Uma lei só muda por pauta: leve à Câmara.' : undefined;
  if (pt.group) grant.push({ text: `aprovação +${b.grantApproval}`, good: true });
  grant.push({ text: `estima +${b.grantEsteem}`, good: true });
  const out: ReturnType<typeof petitionOptions> = [];
  if (a.kind === 'law' && !grantBlocked) out.push({ answer: 'grant', label: 'Atender por decreto', effects: [{ text: 'abre a pauta como do governo', good: true }, ...grant] });
  else if (a.kind !== 'law') out.push({ answer: 'grant', label: 'Atender', effects: grant, blocked: grantBlocked });
  if (pt.group) out.push({ answer: 'receive', label: 'Receber uma comissão', effects: [{ text: 'abre uma audiência interna', good: true }, { text: `aprovação +${b.receiveApproval} já`, good: true }] });
  if (a.kind === 'law') out.push({ answer: 'chamber', label: 'Levar à Câmara como pauta', effects: [{ text: 'vota em alguns meses', good: true }] });
  out.push({ answer: 'file', label: 'Arquivar', effects: [...(pt.group ? [{ text: `aprovação −${b.fileApproval}`, good: false }] : []), ...(pt.region ? [{ text: `agitação +${b.fileUnrest}`, good: false }] : []), { text: `estima −${b.fileEsteem}`, good: false }] });
  return out;
}

const grantCost = (ctx: Ctx, id: StateId) => Math.max(10, Math.round(ctx.bal.petitions.grantCostMonths * Math.max(0, ctx.s.states[id].income)));

export function answerPetition(ctx: Ctx, id: StateId, petitionId: string, answer: 'grant' | 'receive' | 'chamber' | 'file'): string | null {
  const b = ctx.bal.petitions;
  const pt = ctx.s.petitions?.find((x) => x.id === petitionId);
  if (!pt || pt.status !== 'open') return 'Petição não encontrada ou já respondida.';
  const opt = petitionOptions(ctx, id, pt).find((o) => o.answer === answer);
  if (!opt) return 'Essa resposta não cabe a esta petição.';
  if (opt.blocked) return opt.blocked;
  const st = ctx.s.states[id];
  const mods = (gid: string, v: number, why: string) => {
    if (st.politics) (st.politics.mods ??= []).push({ group: gid, value: v, until: ctx.turn + 12, why });
  };
  const a = pt.ask;
  if (answer === 'grant') {
    if (a.kind === 'relief' || a.kind === 'troops') {
      const cost = grantCost(ctx, id);
      if (st.treasury < cost) return 'Tesouro insuficiente.';
      st.treasury -= cost;
      for (const p of regionProvinces(ctx, id, a.region)) {
        const pr = ctx.s.provinces[p];
        pr.unrest = clamp(pr.unrest - b.grantUnrest, 0, 100);
        if (a.kind === 'relief' && pr.poverty !== undefined) pr.poverty = clamp(pr.poverty - b.grantPoverty, 0, 100);
      }
    } else if (a.kind === 'unrepress') {
      const r = unrepressGroup(ctx, id, a.group);
      if (!r.ok) return r.text;
    } else if (a.kind === 'culture') {
      const r = acceptCulture(ctx, id, a.culture);
      if (!r.ok) return r.text;
    } else if (a.kind === 'law') {
      const r = proposeLaw(ctx, id, a.law, a.dir);
      if (!r.ok) return r.text;
    }
    if (pt.group) mods(pt.group, b.grantApproval, 'petição atendida');
    addEsteemMod(ctx, id, `petition:${pt.id}`, 'Petição atendida', b.grantEsteem, 12);
  } else if (answer === 'receive') {
    if (pt.group) mods(pt.group, b.receiveApproval, 'comissão recebida');
  } else if (answer === 'chamber') {
    if (a.kind !== 'law') return 'Só um pedido de lei vai à Câmara.';
    const r = proposeLaw(ctx, id, a.law, a.dir);
    if (!r.ok) return r.text;
  } else fileEffects(ctx, id, pt);
  pt.status = answer === 'grant' ? 'granted' : answer === 'receive' ? 'received' : answer === 'chamber' ? 'chamber' : 'filed';
  pt.answered = ctx.turn;
  ctx.chronicle('revolt', [id], `${ctx.stateName(id)}: ${pt.title.toLowerCase()} — ${opt.label.toLowerCase()}.`, { petition: pt.id, answer }, 1);
  return null;
}

function fileEffects(ctx: Ctx, id: StateId, pt: Petition): void {
  const b = ctx.bal.petitions;
  const st = ctx.s.states[id];
  if (pt.group && st.politics) (st.politics.mods ??= []).push({ group: pt.group, value: -b.fileApproval, until: ctx.turn + 12, why: 'petição arquivada' });
  if (pt.region) for (const p of regionProvinces(ctx, id, pt.region)) ctx.s.provinces[p].unrest = clamp(ctx.s.provinces[p].unrest + b.fileUnrest, 0, 100);
  addEsteemMod(ctx, id, `petition:${pt.id}`, 'Petição arquivada', -b.fileEsteem, 12);
}

// ------------------------------------------------------------------------------------------------ let-1 chain migration
/** let-1: in January, each main flow of last year writes home: good letters pull more from that origin, bad ones fewer */
export function lettersYearly(ctx: Ctx): void {
  const b = ctx.bal.letters;
  const chain: Record<string, number> = {};
  const mail: Letter[] = [];
  const me = ctx.player;
  const pov = (s: StateId) => ctx.s.states[s]?.demography?.at(-1)?.poverty;
  for (const dest of ctx.liveStates()) {
    const row = ctx.s.states[dest].demography?.at(-1);
    if (!row?.orig?.length) continue;
    const pd = pov(dest);
    if (pd === undefined) continue;
    for (const [src, n] of row.orig.slice(0, 3)) {
      const ps = pov(src);
      if (ps === undefined || n < 1) continue;
      const tone: 1 | -1 | 0 = pd < ps - b.povertyGap ? 1 : pd > ps ? -1 : 0;
      if (!tone) continue;
      chain[`${dest}|${src}`] = 1 + tone * b.pull;
      if (dest === me || src === me) mail.push({ id: `let_${dest}_${src}_${ctx.date.year}`, year: ctx.date.year - 1, kind: 'emigrant', from: ctx.stateName(dest), to: ctx.stateName(src), tone, flow: { dest, src } });
    }
  }
  ctx.s.chain = chain;
  const old = (ctx.s.letters ?? []).filter((l) => l.year >= ctx.date.year - 5);
  ctx.s.letters = [...old, ...mail.slice(0, 2)].slice(-12);
}

export function chainFactor(ctx: Ctx, dest: StateId, src: StateId): number {
  return ctx.s.chain?.[`${dest}|${src}`] ?? 1;
}

// ------------------------------------------------------------------------------------------------ monthly
export function livesMonthly(ctx: Ctx): void {
  if (!ctx.s.lives) seedLives(ctx);
  if (ctx.date.month === 1 && ctx.turn >= 12) {
    livesYearly(ctx);
    seedLives(ctx);
    lettersYearly(ctx);
  }
  petitionsMonthly(ctx);
}

export const ROLE_PT: Record<LifeRole, string> = { poor: 'pobre', middle: 'do meio', outsider: 'de fora' };
