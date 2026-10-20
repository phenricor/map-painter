// Spec 0.16.0 pet-1: petitions to the government from angry groups, restless regions and a year of rising poverty.
// The engine decides the ask and what each answer does; the answers are the player's.
import type { LawId, Petition, PetitionAsk, StateId } from '@mp/shared';
import { LAW_IDS } from '@mp/shared';
import type { Ctx } from '../ctx';
import type { Rng } from '../rng';
import { addEsteemMod } from './court';
import { idealOf, lawLevel, lawLevelName, lawMax, lawName, unrepressGroup } from './factions';
import { proposeLaw } from './bills';
import { acceptCulture } from './statecraft';
import { regionOf, subregionName, subregionOf } from './regions';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const fill = (tpl: string, vars: Record<string, string | number>) => tpl.replace(/\{([A-Z]+)\}/g, (_, k: string) => String(vars[k] ?? ''));

/** the home country: cored provinces on the capital's continent (not the colonies) */
const homeProvinces = (ctx: Ctx, id: StateId): string[] => {
  const all = ctx.provincesOf(id);
  const cont = regionOf(ctx, ctx.s.states[id].capital);
  const core = all.filter((p) => ctx.s.provinces[p].cores.includes(id) && regionOf(ctx, p) === cont);
  return core.length ? core : all;
};

const regionProvinces = (ctx: Ctx, id: StateId, region: string) => ctx.provincesOf(id).filter((p) => subregionOf(ctx, p) === region);

function newPetition(ctx: Ctx, id: StateId, rng: Rng): Petition | undefined {
  const b = ctx.bal.petitions;
  const st = ctx.s.states[id];
  const P = st.politics;
  const T = ctx.content.petitions;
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
