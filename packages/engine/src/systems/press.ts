// Spec 0.16.0 jor-1..jor-6: the press. Each state with a press law has up to three newspapers (the government's, the
// opposition's and the radical one), drawn from its parties, groups and movements. In January the engine picks the
// facts of the year, gives each paper a stance on them, and applies what the papers do for a year: public opinion on
// the war, groups leaning toward the paper's party, a part "Imprensa" in the deputies' vote, the ruler's esteem. The
// player's edition is kept for the Diary; the chronicler only writes its text.
import type { GroupType, Ideology, LawId, PressEdition, PressFact, PressImpact, PressLine, PressPaper, PressPaperEdition, PressState, PressText, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { Rng } from '../rng';
import { hashString } from '../state/hash';
import { addEsteemMod, isMonarchy } from './court';
import { changeValue, governors, lawLevel, partyFamily } from './factions';
import { moveOpinion } from './opinion';
import { AXIS } from './parliament';
import { hasTech } from './research';
import { openBills } from './bills';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const r1 = (v: number) => Math.round(v * 10) / 10;
const HAWK: Ideology[] = ['reactionary', 'conservative', 'nationalist', 'clerical'];

export function pressOf(ctx: Ctx, id: StateId): PressState {
  const st = ctx.s.states[id];
  st.press ??= { papers: [] };
  return st.press;
}

/** the press law, 0 (censura) .. 3 */
const pressLevel = (ctx: Ctx, id: StateId): number => lawLevel(ctx, id, 'press_freedom');

// ------------------------------------------------------------------------------------------------ jor-1 the papers
interface Voice {
  by: string;
  kind: PressPaper['kind'];
  family?: Ideology;
}

/** who speaks for each line now */
function lineVoices(ctx: Ctx, id: StateId): Partial<Record<PressLine, Voice>> {
  const st = ctx.s.states[id];
  const P = st.politics;
  if (!P) return {};
  const out: Partial<Record<PressLine, Voice>> = {};
  const gov = governors(ctx, id);
  const used = new Set<string>();
  if (gov.kind === 'cabinet' && gov.parties.length) {
    const p = gov.parties[0];
    out.gov = { by: p.id, kind: 'party', family: p.ideology };
    used.add(p.id);
    const seats = st.parliament?.seats ?? {};
    const opp = P.parties.filter((x) => !x.banned && !gov.parties.some((g) => g.id === x.id)).sort((a, b) => (seats[b.id] ?? 0) - (seats[a.id] ?? 0) || (a.id < b.id ? -1 : 1))[0];
    if (opp) {
      out.opp = { by: opp.id, kind: 'party', family: opp.ideology };
      used.add(opp.id);
    }
    const ends = P.parties.filter((x) => !used.has(x.id) && (x.ideology === AXIS[0] || x.ideology === 'radical' || x.ideology === 'socialist')).sort((a, b) => Math.abs(AXIS.indexOf(b.ideology) - 3) - Math.abs(AXIS.indexOf(a.ideology) - 3) || (a.id < b.id ? -1 : 1))[0];
    if (ends) out.radical = { by: ends.id, kind: 'party', family: ends.ideology };
  } else if (gov.kind === 'court' && gov.groups.length) {
    out.gov = { by: gov.groups[0].id, kind: 'group' };
    used.add(gov.groups[0].id);
    const opp = P.groups.filter((g) => !g.banned && !gov.groups.some((x) => x.id === g.id) && g.clout >= ctx.bal.press.oppositionClout).sort((a, b) => a.approval - b.approval || (a.id < b.id ? -1 : 1))[0];
    if (opp) {
      out.opp = { by: opp.id, kind: 'group', family: GROUP_FAMILY[opp.type] };
      used.add(opp.id);
    }
  }
  if (!out.radical) {
    const mv = st.movements
      .map((m) => ctx.s.movements[m])
      .filter((m) => m && !m.dead && m.strength >= 15)
      .sort((a, b) => b.strength - a.strength || (a.id < b.id ? -1 : 1))[0];
    if (mv) out.radical = { by: mv.id, kind: 'movement', family: MOVEMENT_FAMILY[mv.kind] ?? 'radical' };
  }
  return out;
}

const GROUP_FAMILY: Record<GroupType, Ideology> = { landed: 'conservative', clergy: 'clerical', military: 'nationalist', capital: 'liberal', industry: 'liberal', intelligentsia: 'liberal', peasantry: 'radical', workers: 'socialist' };
const MOVEMENT_FAMILY: Record<string, Ideology> = { liberal: 'liberal', socialist: 'socialist', nationalist: 'nationalist', reactionary: 'reactionary', clerical: 'clerical', separatist: 'nationalist' };

/** jor-1: keep each voice's paper (its name stays with it), drop the papers nobody speaks for, found the missing */
export function refreshPapers(ctx: Ctx, id: StateId): PressPaper[] {
  const press = pressOf(ctx, id);
  if (!ctx.s.states[id].politics) return (press.papers = []);
  const voices = lineVoices(ctx, id);
  const keep: PressPaper[] = [];
  for (const line of ['gov', 'opp', 'radical'] as PressLine[]) {
    const v = voices[line];
    if (!v) continue;
    const old = press.papers.find((p) => p.by === v.by);
    if (old) {
      old.line = line;
      keep.push(old);
      continue;
    }
    keep.push(foundPaper(ctx, id, line, v));
  }
  press.papers = keep;
  return keep;
}

function foundPaper(ctx: Ctx, id: StateId, line: PressLine, v: Voice): PressPaper {
  const st = ctx.s.states[id];
  const c = ctx.content.press;
  const rng = new Rng(`${ctx.s.meta.seed}/paper/${id}/${v.by}`);
  const key = v.kind === 'movement' ? 'movement' : v.kind === 'group' && line === 'gov' ? 'gov' : (v.family ?? 'liberal');
  const names = c.names[key] ?? c.names.gov ?? ['O Jornal'];
  const mottos = c.mottos[key] ?? c.mottos.gov ?? ['—'];
  const capital = ctx.provinceName(st.capital);
  const name = rng.pick(names).replace('{CAPITAL}', capital).replace('{STATE}', st.shortName ?? st.name);
  let motto = rng.pick(mottos);
  if (!isMonarchy(ctx, id) && /Rei/.test(motto)) motto = 'Ordem e Constituição';
  return { id: `${id}.paper.${v.by}`, line, name, motto, by: v.by, kind: v.kind, family: v.family, founded: ctx.turn };
}

/** jor-2: how far a paper reaches, and why */
export function reachOf(ctx: Ctx, id: StateId, p: PressPaper): { reach: number; seized: boolean; why: string } {
  const b = ctx.bal.press;
  const st = ctx.s.states[id];
  const lvl = pressLevel(ctx, id);
  const lit = ctx.avgLiteracy(id);
  const lawPt = ['censura', 'censura branda', 'imprensa vigiada', 'imprensa livre'][clamp(lvl, 0, 3)];
  const why = `alfabetização ${Math.round(lit * 100)}% · ${lawPt}${st.censorship ? ' · censura em vigor' : ''}`;
  if (p.line !== 'gov' && lvl === 0) return { reach: 0, seized: false, why: `${why} · só o jornal do governo circula` };
  if (p.line === 'radical' && (lvl === 1 || st.censorship)) return { reach: 0, seized: true, why: `${why} · o radical é apreendido` };
  const base = b.reachBase[p.line] ?? 0.3;
  const reach = clamp(base * (b.reachLit + lit) * (b.pressByLevel[clamp(lvl, 0, 3)] ?? 1) * (st.censorship && p.line !== 'gov' ? 0.5 : 1), 0, b.reachMax);
  return { reach: Math.round(reach * 100) / 100, seized: false, why };
}

function copiesOf(ctx: Ctx, id: StateId, reach: number): number {
  const cap = ctx.s.provinces[ctx.s.states[id].capital];
  const readers = (cap?.population ?? 100) * 1000 * Math.max(0.03, cap?.literacy ?? 0.1);
  return Math.max(0, Math.round((readers * reach * 0.08) / 100) * 100);
}

// ------------------------------------------------------------------------------------------------ jor-3 the facts
const groupsOfLaw = (ctx: Ctx, id: StateId, law: LawId, dir: 1 | -1): GroupType[] => {
  const P = ctx.s.states[id].politics;
  if (!P) return [];
  const out = new Set<GroupType>();
  const lvl = lawLevel(ctx, id, law);
  for (const g of P.groups) {
    const ideal = g.ideals?.[law];
    if (ideal === undefined) continue;
    if (Math.sign(ideal - (lvl - dir)) === dir) out.add(g.type);
  }
  return [...out];
};

/** jor-3: the facts of the year that just ended for state `id`, biggest first */
export function yearFacts(ctx: Ctx, id: StateId): PressFact[] {
  const year = ctx.date.year - 1;
  const st = ctx.s.states[id];
  const out: PressFact[] = [];
  const add = (f: Omit<PressFact, 'id'>) => out.push({ ...f, id: `f${out.length + 1}`, m: Math.round(clamp(f.m, 0, 1) * 100) / 100 });
  const foreign: PressFact[] = [];
  for (const e of ctx.s.chronicle) {
    if (e.date.year !== year) continue;
    const mine = e.actors.includes(id);
    const d = (e.data ?? {}) as Record<string, unknown>;
    if (!mine) {
      // the world's news is what the great powers do (a regime falling in a princely state is not)
      const great = e.actors.some((a) => ctx.s.states[a]?.tier === 'great_power');
      if (great && e.importance >= 3 && ['war.declared', 'war.peace', 'regime.change', 'nation.formed'].includes(e.kind)) foreign.push({ id: '', kind: 'world', text: e.text, m: 0.4, foreign: true });
      continue;
    }
    switch (e.kind) {
      case 'war.declared':
        // a war begun weighs more than a power joining one already under way
        add({ kind: 'war', text: e.text, m: e.importance >= 3 ? 0.85 : 0.5, war: true, gov: true, groups: ['military', 'peasantry'], ref: d.war ? { kind: 'war', id: String(d.war) } : undefined });
        break;
      case 'war.peace': {
        const won = Array.isArray(d.winners) && (d.winners as string[]).includes(id);
        const lost = Array.isArray(d.losers) && (d.losers as string[]).includes(id);
        add({ kind: 'peace', text: e.text, m: 0.85, war: true, good: won ? 1 : lost ? -1 : 0, crown: won ? 1 : lost ? -1 : 0, groups: ['military'] });
        break;
      }
      case 'reform':
        if (d.enacted && d.law && d.dir) add({ kind: 'law', text: e.text, m: 0.55, gov: true, law: d.law as LawId, dir: d.dir as 1 | -1, groups: groupsOfLaw(ctx, id, d.law as LawId, d.dir as 1 | -1) });
        else if (d.law && d.level !== undefined) add({ kind: 'law', text: e.text, m: 0.45, gov: true, law: d.law as LawId });
        break;
      case 'revolt':
        if (e.importance >= 2) add({ kind: 'revolt', text: e.text, m: 0.6, good: -1, groups: ['peasantry', 'workers'] });
        break;
      case 'regime.change':
        // the regime falls; a new cabinet or a new line at court is news of the government, not of the crown
        if (d.to) add({ kind: 'regime', text: e.text, m: 0.95, crown: -1 });
        else if (d.cabinet) add({ kind: 'regime', text: e.text, m: 0.45, gov: true });
        else if (d.ideology) add({ kind: 'regime', text: e.text, m: 0.35, gov: true });
        break;
      case 'treaty':
        if (e.importance >= 2) add({ kind: 'treaty', text: e.text, m: 0.35, gov: true });
        break;
      case 'succession':
        add({ kind: 'court', text: e.text, m: 0.7, crown: 0 });
        break;
      case 'court':
        if (d.scandal) add({ kind: 'scandal', text: e.text, m: 0.7, crown: -1, ref: { kind: 'state', id } });
        else if (d.birth) add({ kind: 'court', text: e.text, m: d.heir ? 0.7 : 0.35, crown: 1 });
        else if (d.wedding) add({ kind: 'court', text: e.text, m: 0.45, crown: 0.5 });
        else if (d.death) add({ kind: 'court', text: e.text, m: 0.45, crown: 0 });
        break;
      case 'nation.formed':
      case 'nation.released':
        add({ kind: 'territory', text: e.text, m: 0.8, good: e.actors[0] === id ? 1 : -1 });
        break;
      case 'economy.crisis':
        add({ kind: 'poverty', text: e.text, m: 0.6, good: -1, groups: ['capital', 'workers'] });
        break;
      default:
        break;
    }
  }
  // the numbers of the year: poverty, epidemics and famine, migration
  const hist = st.demography ?? [];
  const now = hist.at(-1);
  const prev = hist.at(-2);
  if (now && prev) {
    const dp = now.poverty - prev.poverty;
    if (Math.abs(dp) >= 2) add({ kind: 'poverty', text: dp > 0 ? `A pobreza sobe no país` : 'A pobreza recua no país', m: Math.abs(dp) / 8, num: `pobreza ${prev.poverty} → ${now.poverty}`, good: dp > 0 ? -1 : 1, groups: ['peasantry', 'workers'] });
    if ((now.shock ?? 0) >= 1) add({ kind: 'shock', text: 'Epidemias e fome cobram vidas', m: ((now.shock ?? 0) / Math.max(1, now.pop)) * 150, num: `${now.shock} mil mortos`, good: -1, groups: ['peasantry', 'workers'] });
    if (now.immig >= 3) add({ kind: 'migration', text: `Chegam ${now.immig} mil imigrantes`, m: now.immig / 60, num: `+${now.immig} mil`, groups: ['landed', 'industry'] });
    if (now.emig >= 5) add({ kind: 'migration', text: `Partem ${now.emig} mil emigrantes`, m: now.emig / 80, num: `−${now.emig} mil`, good: -1, groups: ['peasantry'] });
  }
  out.sort((a, b) => b.m - a.m || (a.id < b.id ? -1 : 1));
  const facts = out.slice(0, ctx.bal.press.factsMax - Math.min(2, foreign.length));
  for (const f of foreign.slice(0, 2)) facts.push({ ...f, id: `f${facts.length + 1}x` });
  return facts.map((f, i) => ({ ...f, id: `f${i + 1}` }));
}

// ------------------------------------------------------------------------------------------------ stances
/** −1..1: favourable (>0) or hostile (<0) to the government on this fact */
export function stanceOn(ctx: Ctx, id: StateId, p: PressPaper, f: PressFact): number {
  if (f.foreign) return 0;
  const hawk = p.family ? HAWK.includes(p.family) : p.line === 'gov';
  if (p.line === 'gov') {
    if (f.gov) return 0.8;
    if (f.good !== undefined) return f.good > 0 ? 0.8 : f.good < 0 ? -0.2 : 0.3;
    return 0.3;
  }
  const radical = p.line === 'radical';
  if (f.kind === 'war') return hawk ? 0.4 : radical ? -1 : -0.6;
  if (f.kind === 'peace') return (f.good ?? 0) > 0 ? (radical ? -0.2 : 0.2) : -1;
  if (f.kind === 'law' && f.law) {
    // the paper's party judges the change by its base (the law moved the other way is an attack on it)
    const party = ctx.s.states[id].politics?.parties.find((x) => x.id === p.by);
    if (party && f.dir) {
      const lvl = lawLevel(ctx, id, f.law);
      const v = changeValue(ctx, id, party, f.law, lvl - f.dir, lvl);
      return clamp(v / 10, -1, 1);
    }
    return radical ? -0.4 : -0.3;
  }
  if (f.kind === 'scandal') return -1;
  if (f.good !== undefined) return f.good > 0 ? (radical ? -0.2 : 0.1) : -0.9;
  if (f.gov) return radical ? -0.7 : -0.5;
  return 0;
}

// ------------------------------------------------------------------------------------------------ jor-4 impact
function applyEdition(ctx: Ctx, id: StateId, facts: PressFact[], p: PressPaper, reach: number, seized: boolean): PressImpact[] {
  const b = ctx.bal.press;
  const st = ctx.s.states[id];
  const press = pressOf(ctx, id);
  const until = ctx.turn + b.months;
  const out: PressImpact[] = [];
  const groupName = (t: GroupType) => st.politics?.groups.find((g) => g.type === t)?.name ?? t;
  const partyShort = (pid: string) => st.politics?.parties.find((x) => x.id === pid)?.short ?? st.politics?.parties.find((x) => x.id === pid)?.name ?? pid;
  if (seized) {
    const urban = ctx
      .provincesOf(id)
      .slice()
      .sort((a, c) => ctx.s.provinces[c].development - ctx.s.provinces[a].development || (a < c ? -1 : 1))
      .slice(0, 3);
    for (const pid of urban) ctx.s.provinces[pid].unrest = clamp(ctx.s.provinces[pid].unrest + b.seizeUnrest, 0, 100);
    out.push({ kind: 'seizure', text: 'A apreensão', note: 'nas cidades, o povo nota', value: b.seizeUnrest });
    const g = st.politics?.groups.find((x) => x.id === p.by) ?? st.politics?.groups.find((x) => x.type === 'intelligentsia');
    if (g && st.politics) {
      (st.politics.mods ??= []).push({ group: g.id, value: -b.seizeApproval, until, why: `apreensão de ${p.name}` });
      out.push({ kind: 'seizure', text: g.name, note: 'aprovação do governo', value: -b.seizeApproval });
    }
    return out;
  }
  if (reach <= 0) return out;
  // public opinion on the war
  const hawk = p.family ? HAWK.includes(p.family) : true;
  let op = 0;
  for (const f of facts) if (f.war) op += (p.line === 'gov' ? 1 : hawk ? 0.5 : -1) * f.m;
  op = clamp(op * b.opinionK * reach, -b.impactMax.opinion, b.impactMax.opinion);
  if (Math.abs(op) >= 0.5) {
    moveOpinion(ctx, id, op, `${p.name}`);
    out.push({ kind: 'opinion', text: 'Opinião pública', note: op > 0 ? 'a guerra é justa' : 'a guerra cansa', value: r1(op) });
  }
  // groups lean toward the paper's party
  const party = p.kind === 'party' ? p.by : undefined;
  if (party) {
    const lean = new Map<GroupType, number>();
    for (const f of facts) {
      const s = stanceOn(ctx, id, p, f);
      // the paper wins over the groups a fact touches when it speaks for them (attacks a bad fact, defends a good one)
      const pull = p.line === 'gov' ? Math.max(0, s) : Math.max(0, -s);
      if (pull <= 0) continue;
      for (const t of f.groups ?? []) lean.set(t, (lean.get(t) ?? 0) + b.leanK * f.m * pull * reach);
    }
    for (const [t, v0] of [...lean.entries()].sort((a, c) => (a[0] < c[0] ? -1 : 1))) {
      const v = clamp(v0, 0, b.leanMax);
      if (v < 0.01) continue;
      press.leanMods = [...(press.leanMods ?? []).filter((m) => m.until > ctx.turn && !(m.party === party && m.type === t)), { party, type: t, value: r1(v * 100) / 100, until }];
      out.push({ kind: 'lean', text: `${groupName(t)} → ${partyShort(party)}`, note: 'inclinação dos grupos, por 1 ano', value: Math.round(v * 100) });
    }
  }
  // the vote: the bills in debate on a law the paper's party takes a side on
  if (party) {
    const pty = st.politics?.parties.find((x) => x.id === party);
    for (const bill of openBills(ctx, id)) {
      if (!bill.law || !bill.dir || bill.result || !pty) continue;
      const from = lawLevel(ctx, id, bill.law);
      const v = changeValue(ctx, id, pty, bill.law, from, from + bill.dir);
      if (Math.abs(v) < 1) continue;
      const value = r1(Math.sign(v) * b.voteK * reach);
      press.voteMods = [...(press.voteMods ?? []).filter((m) => m.until > ctx.turn && !(m.paper === p.id && m.law === bill.law)), { law: bill.law, dir: bill.dir, party, value, until, paper: p.id }];
      out.push({ kind: 'vote', text: bill.title, note: `${partyShort(party)} e vizinhos inclinam ${value > 0 ? 'a favor' : 'contra'}`, value });
    }
  }
  // the ruler's esteem
  let tone = 0;
  for (const f of facts) if (f.crown) tone += f.crown * f.m * (p.line === 'gov' ? 1 : f.crown < 0 ? 1 : 0.3);
  if (p.line === 'radical' && isMonarchy(ctx, id)) tone -= 0.5;
  const est = clamp(tone * b.esteemK * reach * 2, -b.impactMax.esteem, b.impactMax.esteem);
  if (Math.abs(est) >= 0.5) {
    addEsteemMod(ctx, id, `press:${p.id}`, `${p.name}`, est, b.months);
    out.push({ kind: 'esteem', text: 'Estima do governante', value: r1(est) });
  }
  return out;
}

/** jor-4: the part a party's paper adds to a group's sympathy (votes) */
export function pressLean(ctx: Ctx, id: StateId, party: string, type: GroupType): number {
  const mods = ctx.s.states[id]?.press?.leanMods;
  if (!mods?.length) return 0;
  let v = 0;
  for (const m of mods) if (m.until > ctx.turn && m.party === party && m.type === type) v += m.value;
  return v;
}

/** jor-4: the part "Imprensa" in a voter's lean on a law bill — full for the paper's party, half for its neighbours */
export function pressVote(ctx: Ctx, id: StateId, law: LawId, dir: 1 | -1, voterParty?: string): number {
  const mods = ctx.s.states[id]?.press?.voteMods;
  if (!mods?.length || !voterParty) return 0;
  let v = 0;
  const fam = partyFamily(ctx, voterParty);
  for (const m of mods) {
    if (m.until <= ctx.turn || m.law !== law) continue;
    const sign = m.dir === dir ? 1 : -1;
    if (m.party === voterParty) v += m.value * sign;
    else {
      const pf = partyFamily(ctx, m.party);
      if (fam && pf && Math.abs(AXIS.indexOf(fam) - AXIS.indexOf(pf)) <= 1) v += (m.value * sign) / 2;
    }
  }
  return r1(v);
}

// ------------------------------------------------------------------------------------------------ jor-6 voices, ads, prices
function voicesFor(ctx: Ctx, id: StateId, p: PressPaper, rng: Rng): PressPaperEdition['voices'] {
  const st = ctx.s.states[id];
  const groups = (st.politics?.groups ?? []).filter((g) => !g.banned);
  if (!groups.length) return [];
  const sorted = groups.slice().sort((a, b) => a.approval - b.approval || (a.id < b.id ? -1 : 1));
  // the government's paper quotes the content, the others the angry
  const pick = p.line === 'gov' ? [sorted.at(-1)!, sorted[Math.floor(sorted.length / 2)]] : [sorted[0], sorted[1] ?? sorted[0]];
  const home = ctx.provincesOf(id).filter((x) => ctx.s.provinces[x].cores.includes(id));
  const provs = home.length ? home : ctx.provincesOf(id);
  return [...new Set(pick)].map((g) => {
    const tpl = ctx.content.press.voices[g.type] ?? 'Um leitor de {PROVINCE}';
    const pid = provs.length ? rng.pick(provs) : st.capital;
    return { group: g.id, who: tpl.replace('{PROVINCE}', ctx.provinceName(pid)).replace('{CAPITAL}', ctx.provinceName(st.capital)), approval: Math.round(g.approval) };
  });
}

function adsFor(ctx: Ctx, id: StateId, rng: Rng): string[] {
  const st = ctx.s.states[id];
  const ok = (r?: string): boolean => {
    if (!r) return true;
    if (r === 'port') return ctx.provincesOf(id).some((p) => ctx.s.provinces[p].port);
    if (r === 'immigration') return (st.immigrationPolicy?.focus?.length ?? 0) > 0;
    if (r === 'literacy') return ctx.avgLiteracy(id) >= 0.25;
    if (r === 'railway') return hasTech(ctx, id, 'early_railways');
    if (r === 'telegraph') return hasTech(ctx, id, 'electric_telegraph');
    if (r === 'industry') return ctx.industryTotal(id) >= 5;
    return true;
  };
  const pool = ctx.content.press.ads.filter((a) => ok(a.requires));
  const out: string[] = [];
  while (out.length < 2 && pool.length) {
    const a = rng.pick(pool);
    out.push(a.id);
    pool.splice(pool.indexOf(a), 1);
  }
  return out;
}

function yearPrices(ctx: Ctx): PressEdition['prices'] {
  const h = ctx.s.markets?.history ?? [];
  if (h.length < 2) return [];
  const a = h.at(-2)!.prices;
  const b = h.at(-1)!.prices;
  return Object.keys(b)
    .filter((k) => a[k])
    .map((k) => ({ good: k, change: r1(((b[k] - a[k]) / a[k]) * 100), series: h.slice(-6).map((x) => r1(x.prices[k] ?? 0)) }))
    .sort((x, y) => Math.abs(y.change) - Math.abs(x.change) || (x.good < y.good ? -1 : 1))
    .slice(0, 3);
}

// ------------------------------------------------------------------------------------------------ January
export function pressMonthly(ctx: Ctx): void {
  if (ctx.date.month !== 1 || ctx.turn < 12) return;
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (st.flags.rebel || !st.politics) continue;
    const press = pressOf(ctx, id);
    press.leanMods = (press.leanMods ?? []).filter((m) => m.until > ctx.turn);
    press.voteMods = (press.voteMods ?? []).filter((m) => m.until > ctx.turn);
    const papers = refreshPapers(ctx, id);
    if (!papers.length) continue;
    const player = ctx.isPlayer(id);
    // the AI's papers act on the biggest facts only (the same rules, less bookkeeping)
    const facts = yearFacts(ctx, id);
    const rng = new Rng(`${ctx.s.meta.seed}/edition/${id}/${ctx.date.year}`);
    const eds: PressPaperEdition[] = [];
    for (const p of papers) {
      const { reach, seized, why } = reachOf(ctx, id, p);
      const stances = Object.fromEntries(facts.map((f) => [f.id, r1(stanceOn(ctx, id, p, f))]));
      const impact = applyEdition(ctx, id, facts, p, reach, seized);
      if (player) eds.push({ paper: p.id, reach, copies: seized ? 0 : copiesOf(ctx, id, reach), why, seized: seized || undefined, stances, impact, voices: voicesFor(ctx, id, p, rng), ads: adsFor(ctx, id, rng) });
    }
    if (!player) continue;
    const ed: PressEdition = { year: ctx.date.year - 1, turn: ctx.turn, facts, papers: eds, prices: yearPrices(ctx) };
    press.editions = [...(press.editions ?? []), ed].slice(-ctx.bal.press.editionsKeep);
    // older editions keep only the headlines' facts
    for (const old of press.editions.slice(0, -5)) for (const pe of old.papers) pe.voices = [];
    // spec 0.16.0 texts on the routine model (the chapter of the year keeps the chronicle's)
    const llm = ctx.s.settings.models.routine !== 'off' && ctx.s.worldFlags.llm_available !== undefined;
    if (llm) {
      ctx.out.llmRequests.push({
        id: `press_${ed.year}_${hashString(facts.map((f) => f.text).join('|')).slice(0, 8)}`,
        fn: 'press.edition',
        turn: ctx.turn,
        payload: editionPayload(ctx, id, ed),
      });
    } else {
      ed.text = fallbackText(ctx, id, ed);
      ctx.ticker(`Saiu a edição de Ano-Novo: o ano de ${ed.year} nos jornais.`, { kind: 'state', id }, 2, false);
    }
  }
}

/** what the chronicler gets: the papers, the facts with each paper's stance, the voices and the ads */
export function editionPayload(ctx: Ctx, id: StateId, ed: PressEdition): Record<string, unknown> {
  const st = ctx.s.states[id];
  const papers = pressOf(ctx, id).papers;
  return {
    year: ed.year,
    state: st.name,
    stateId: id,
    capital: ctx.provinceName(st.capital),
    papers: ed.papers.map((pe) => {
      const p = papers.find((x) => x.id === pe.paper);
      return { id: pe.paper, name: p?.name, line: p?.line, family: p?.family, motto: p?.motto, seized: !!pe.seized, voices: pe.voices.map((v) => v.who), ads: pe.ads.map((a) => ctx.content.press.ads.find((x) => x.id === a)).filter(Boolean) };
    }),
    facts: ed.facts.map((f) => ({ id: f.id, kind: f.kind, text: f.text, num: f.num, foreign: !!f.foreign, stances: Object.fromEntries(ed.papers.map((pe) => [pe.paper, pe.stances[f.id]])) })),
    prices: ed.prices,
    model: ctx.s.settings.models.routine,
  };
}

/** a headline from the engine's sentence: without the state's name in front, cut at a word */
function headline(text: string): string {
  let h = text.replace(/\.$/, '');
  const colon = h.indexOf(': ');
  if (colon > 0 && colon < 40) h = h.slice(colon + 2);
  h = h.charAt(0).toUpperCase() + h.slice(1);
  if (h.length <= 80) return h;
  const cut = h.slice(0, 80);
  return `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

const SECTION: Record<string, string> = { world: 'Do Exterior', court: 'Da Corte', scandal: 'Da Corte', regime: 'Da Corte' };

/** jor-5: the edition in the engine's words, when the chronicler does not write it */
export function fallbackText(ctx: Ctx, id: StateId, ed: PressEdition): PressText {
  const papers = pressOf(ctx, id).papers;
  const out: PressText = { papers: {}, fallback: true };
  for (const pe of ed.papers) {
    const p = papers.find((x) => x.id === pe.paper);
    if (!p || pe.seized) {
      if (p) out.papers[pe.paper] = { head: `${ed.year}: o ano que não se pôde contar`, deck: 'Apreendido antes de circular.', sections: [], voices: [], ads: [] };
      continue;
    }
    const facts = ed.facts.slice().sort((a, b) => Math.abs(pe.stances[b.id] ?? 0) * b.m - Math.abs(pe.stances[a.id] ?? 0) * a.m || (a.id < b.id ? -1 : 1));
    const top = facts[0];
    const verdict = (s: number) => (s > 0.4 ? 'Acerto do governo.' : s < -0.4 ? 'Quem responde por isso?' : '');
    const sections = new Map<string, { h: string; body: string; fact?: string }[]>();
    for (const f of facts.slice(0, 6)) {
      const name = SECTION[f.kind] ?? (f.foreign ? 'Do Exterior' : 'O ano no país');
      const list = sections.get(name) ?? [];
      list.push({ h: headline(f.text), body: `${f.text}${f.num ? ` (${f.num})` : ''} ${verdict(pe.stances[f.id] ?? 0)}`.trim(), fact: f.id });
      sections.set(name, list);
    }
    const ads = pe.ads.map((a) => ctx.content.press.ads.find((x) => x.id === a)).filter((a): a is NonNullable<typeof a> => !!a).map((a) => ({ title: a.title, body: a.body.replace('{REGION}', ctx.stateName(id)) }));
    out.papers[pe.paper] = {
      head: top ? headline(top.text) : `${ed.year}, um ano sem sobressaltos`,
      deck: p.line === 'gov' ? 'O governo fez o que lhe cabia.' : p.line === 'opp' ? 'O país pede contas ao governo.' : 'O povo paga a conta, mais uma vez.',
      sections: [...sections.entries()].map(([name, items]) => ({ name, items })),
      voices: pe.voices.map((v) => ({ who: v.who, q: v.approval >= 20 ? 'O governo sabe o que faz.' : v.approval <= -20 ? 'Ninguém nos ouve lá em cima.' : 'Vamos ver no que dá.' })),
      ads,
    };
  }
  return out;
}

/** jor-5: the chronicler's text arrives (a logged action) */
export function setEditionText(ctx: Ctx, id: StateId, year: number, text: PressText): string | null {
  const ed = ctx.s.states[id]?.press?.editions?.find((e) => e.year === year);
  if (!ed) return 'Edição não encontrada.';
  const papers = pressOf(ctx, id).papers.map((p) => p.id);
  const clean: PressText = { papers: {} };
  for (const [pid, t] of Object.entries(text?.papers ?? {})) {
    if (!papers.includes(pid) && !ed.papers.some((pe) => pe.paper === pid)) continue;
    clean.papers[pid] = {
      head: String(t.head ?? '').slice(0, 120),
      deck: String(t.deck ?? '').slice(0, 300),
      sections: (t.sections ?? []).slice(0, 4).map((s) => ({ name: String(s.name ?? '').slice(0, 40), items: (s.items ?? []).slice(0, 4).map((i) => ({ h: String(i.h ?? '').slice(0, 100), body: String(i.body ?? '').slice(0, 700), fact: i.fact ? String(i.fact) : undefined })) })),
      voices: (t.voices ?? []).slice(0, 3).map((v) => ({ who: String(v.who ?? '').slice(0, 80), q: String(v.q ?? '').slice(0, 200) })),
      ads: (t.ads ?? []).slice(0, 3).map((a) => ({ title: String(a.title ?? '').slice(0, 40), body: String(a.body ?? '').slice(0, 160) })),
    };
  }
  // a paper the chronicler skipped keeps the engine's words
  const fb = fallbackText(ctx, id, ed);
  for (const pe of ed.papers) if (!clean.papers[pe.paper]) clean.papers[pe.paper] = fb.papers[pe.paper];
  ed.text = clean;
  ctx.ticker(`Saiu a edição de Ano-Novo: o ano de ${year} nos jornais.`, { kind: 'state', id }, 2, false);
  return null;
}

export const PRESS_LINE_PT: Record<PressLine, string> = { gov: 'governista', opp: 'oposição', radical: 'radical' };

/** for the Director and the tools: the headlines of the last edition */
export function pressLine(ctx: Ctx, id: StateId): string {
  const ed = ctx.s.states[id]?.press?.editions?.at(-1);
  if (!ed) return '';
  return `Jornais de ${ed.year}: ${ed.facts.slice(0, 3).map((f) => f.text).join(' · ')}`;
}
