// Spec 0.16.0 cor-1, pet-1, cen-1: what the screens of the court, the petitions and the scenes read. Pure views over the
// state (the screens never compute rules).
import type { CharacterRole, GameState, StateId } from '@mp/shared';
import { ageAt } from '@mp/shared';
import { Ctx } from './ctx';
import {
  abroadOf,
  agendaBlock,
  agendaCost,
  courtFamily,
  directHeir,
  eligible,
  esteemParts,
  esteemWord,
  hushCost,
  isMonarchy,
  modNow,
  relationLabel,
  spouseOf,
  suitorsFor,
  tieBetween,
} from './systems/court';
import { petitionOptions } from './systems/petitions';
import { subregionsOf } from './systems/regions';

const person = (ctx: Ctx, id: StateId, c: { id: string; name: string; culture: string; sex?: 'm' | 'f'; born: { year: number; month: number }; role: CharacterRole; health?: number }) => ({
  id: c.id,
  name: c.name,
  culture: c.culture,
  sex: c.sex ?? 'm',
  role: c.role,
  age: ageAt(c.born as never, ctx.date),
});

/** cor-1: the Corte tab */
export function royalView(s: GameState, id: StateId) {
  const ctx = new Ctx(s);
  const st = s.states[id];
  if (!st) return null;
  const b = ctx.bal.court;
  const ruler = s.characters[st.ruler];
  const court = st.court;
  const ep = esteemParts(ctx, id);
  const esteem = court?.esteem ?? ep.target;
  const log = court?.log ?? [];
  const monarchy = isMonarchy(ctx, id);
  const heir = st.heir ? s.characters[st.heir] : undefined;
  const sp = spouseOf(ctx, st.ruler);
  const family = courtFamily(ctx, id).map((c) => ({ ...person(ctx, id, c), rel: relationLabel(ctx, id, c), heir: c.id === st.heir, house: c.house && c.house !== id ? ctx.stateName(c.house) : undefined }));
  const abroad = abroadOf(ctx, id).map((c) => ({ ...person(ctx, id, c), at: c.state, atName: ctx.stateName(c.state) }));
  const ties = ctx
    .liveStates()
    .filter((x) => x !== id)
    .map((x) => ({ x, c: tieBetween(ctx, id, x) }))
    .filter((t) => t.c)
    .map((t) => ({ state: t.x, name: ctx.stateName(t.x), through: t.c!.name, value: b.tieRelation }));
  // what the court is living now: a pregnancy-like moment is not modelled; an open scandal, a match, a recent birth or death
  const moments: { title: string; text: string; tone: 'good' | 'bad' | 'neutral' }[] = [];
  for (const sc of court?.scandals ?? []) if (!sc.choice && ctx.turn - sc.turn < 3) moments.push({ title: 'Escândalo na corte', text: 'Uma resposta espera nos Alertas.', tone: 'bad' });
  if (court?.match) {
    const o = s.characters[court.match.ours];
    const t = s.characters[court.match.theirs];
    if (o && t) moments.push({ title: `Casamento em negociação: ${o.name} e ${t.name}`, text: `Negocie com ${ctx.stateName(court.match.house)} numa audiência ou numa proposta de casamento dinástico.`, tone: 'neutral' });
  }
  for (const m of court?.mods ?? []) if (m.key.startsWith('birth:') && ctx.turn - m.turn < 6) moments.push({ title: m.text, text: 'A corte celebra; a estima sobe.', tone: 'good' });
  for (const m of court?.mods ?? []) if (m.key.startsWith('mourning:') && ctx.turn - m.turn < 6) moments.push({ title: m.text, text: 'A corte está de luto.', tone: 'neutral' });
  if (monarchy && !directHeir(ctx, id) && ruler && ageAt(ruler.born, ctx.date) >= 25) moments.push({ title: 'Sem herdeiro direto', text: `A sucessão está em ${heir ? heir.name : 'ninguém'}; o país espera um filho do soberano.`, tone: 'bad' });
  // the public agenda
  const regions = subregionsOf(ctx, id).filter((r) => r.mine > 0).map((r) => ({ id: r.id, name: r.name }));
  const agenda = ctx.content.court.agenda.map((a) => ({
    id: a.id,
    name: a.name,
    months: a.months,
    cost: agendaCost(ctx, id, a.id),
    blocked: agendaBlock(ctx, id, a.id),
    needsRegion: !!a.needsRegion,
    effects: [
      { text: `estima ${a.esteem > 0 ? '+' : ''}${a.esteem}`, good: a.esteem > 0 },
      ...(a.unrest ? [{ text: `agitação ${a.unrest} na região`, good: true }] : []),
      ...(a.poverty ? [{ text: `pobreza ${a.poverty} no país`, good: true }] : []),
      ...(a.health ? [{ text: 'saúde do governante +', good: true }] : []),
      ...(a.risk ? [{ text: `risco de contágio ${Math.round(a.risk * 100)}%`, good: false }] : []),
      ...(a.away ? [{ text: 'fora da corte: sem audiências', good: false }] : []),
      ...Object.entries(a.groupApproval ?? {}).map(([t, v]) => ({ text: `${(st.politics?.groups.find((g) => g.type === t)?.name ?? t).toLowerCase()} +${v}`, good: true })),
    ],
  }));
  // marriages: who can marry, with the suitors and their effects
  const marriages = monarchy
    ? eligible(ctx, id, b.marriageAge - 2)
        .slice(0, 4)
        .map((c) => ({ person: { ...person(ctx, id, c), rel: c.id === st.ruler ? 'Soberano' : relationLabel(ctx, id, c) }, suitors: suitorsFor(ctx, id, c.id).map((x) => ({ ...x, houseName: x.house === 'noble' ? 'nobreza do país' : ctx.stateName(x.house), culture: x.house === 'noble' ? st.primaryCulture : s.characters[x.id]?.culture ?? st.primaryCulture, sex: x.house === 'noble' ? (c.sex === 'f' ? 'm' : 'f') : (s.characters[x.id]?.sex ?? 'm') })) }))
    : [];
  return {
    id,
    monarchy,
    republic: st.government === 'republic',
    ruler: ruler ? { ...person(ctx, id, ruler), title: ruler.title ?? (monarchy ? 'Soberano' : 'Chefe de Estado'), health: ruler.health, traits: ruler.traits.map((x) => ctx.content.traits.find((y) => y.id === x)?.name ?? x) } : null,
    consort: sp ? { ...person(ctx, id, sp), house: sp.house && sp.house !== id ? ctx.stateName(sp.house) : undefined } : null,
    heir: heir && !heir.died ? { ...person(ctx, id, heir), direct: directHeir(ctx, id) } : null,
    esteem: {
      value: Math.round(esteem),
      word: esteemWord(esteem),
      before: log.length >= 7 ? Math.round(log[log.length - 7]) : undefined,
      target: Math.round(ep.target),
      parts: ep.parts,
      high: b.esteemHigh,
      low: b.esteemLow,
      effects: [
        { text: `${b.esteemHigh} ou mais: legitimidade +${b.legitHigh} no alvo`, active: esteem >= b.esteemHigh },
        { text: `${b.esteemLow} ou menos: legitimidade −${b.legitLow} no alvo, e ${monarchy ? 'republicanos' : 'restauradores'} ganham força`, active: esteem <= b.esteemLow },
        { text: `grupos no poder: aprovação ${esteem >= 50 ? '+' : ''}${Math.round((esteem - 50) / b.groupDiv)}`, active: true },
        ...(st.government === 'republic' ? [{ text: `partido do presidente: votos ×${(1 + b.electionK * (esteem - 50)).toFixed(2)}`, active: true }] : []),
      ],
      mods: (court?.mods ?? []).map((m) => ({ text: m.text, value: Math.round(modNow(ctx, m) * 10) / 10, months: Math.max(0, m.until - ctx.turn) })),
    },
    moments,
    family,
    abroad,
    ties,
    agenda,
    agendaNext: court?.agendaTurn !== undefined ? Math.max(0, b.agendaMonths - (ctx.turn - court.agendaTurn)) : 0,
    away: court?.away && court.away > ctx.turn ? court.away - ctx.turn : 0,
    regions,
    marriages,
    hush: hushCost(ctx, id),
  };
}

/** pet-1: petitions, open first */
export function petitionsView(s: GameState) {
  const ctx = new Ctx(s);
  const id = s.meta.playerState;
  const pts = (s.petitions ?? []).slice().sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || b.turn - a.turn);
  const STATUS: Record<string, string> = { open: 'pede resposta', granted: 'atendida', received: 'comissão recebida', chamber: 'levada à Câmara', filed: 'arquivada', expired: 'venceu sem resposta' };
  return pts.map((p) => ({
    ...p,
    statusPt: STATUS[p.status] ?? p.status,
    monthsLeft: Math.max(0, p.until - ctx.turn),
    options: p.status === 'open' ? petitionOptions(ctx, id, p) : [],
  }));
}

/** cen-1: the scene of a turn (the month just played) */
export function scenesView(s: GameState) {
  return (s.scenes ?? []).slice().reverse();
}

/** the alerts these screens add: the open petitions */
export function immersionAlerts(s: GameState) {
  const ctx = new Ctx(s);
  const out: { kind: 'petition'; id: string; title: string; sub: string; months?: number }[] = [];
  for (const p of s.petitions ?? []) if (p.status === 'open') out.push({ kind: 'petition', id: p.id, title: p.title, sub: `${p.signatures.toLocaleString('pt-BR')} assinaturas · ${Math.max(0, p.until - ctx.turn)} ${p.until - ctx.turn === 1 ? 'mês' : 'meses'}`, months: Math.max(0, p.until - ctx.turn) });
  return out;
}
