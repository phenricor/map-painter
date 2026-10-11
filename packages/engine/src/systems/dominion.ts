// The formable spirit and the negotiated dominion (spec 0.6.0 blk-9/10): a people inside a state's territory that
// could have a state of its own (a releasable nation of the content: Philippines, Catalonia, Ireland…), and the
// negotiation with its elite or movement that grants it — the new state is born inside the grantor's empire, on the
// rung agreed, paying the tribute agreed. Also the AI's own grants when a people's unrest passes the line of revolt.
import { defaultCommitment } from './commitments';
import type { AutonomyLevel, Government, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { isReleasable, nationCores } from './nations';
import { createStateFromProvinces } from './territory';
import { homeArea, provinceDef, regionDef } from './colonize';
import { regionOf } from './regions';
import { RUNG_PT, regimeFamily, syncBlocs, type Rung } from './blocs';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** the rungs a grant can choose (the company is not granted) */
export const GRANT_RUNGS: Rung[] = ['sphere', 'dominion', 'protected', 'protectorate', 'vassal'];

export interface People {
  nation: string;
  name: string;
  /** the provinces of that people the owner holds */
  provinces: string[];
  /** the strongest movement of that people in the owner's state */
  movement?: { id: string; name: string; strength: number };
  unrest: number;
  /** part of the realm's home (Catalonia for Spain): granting it costs legitimacy */
  heartland: boolean;
  /** months before a refused offer can be made again */
  wait: number;
}

/** the peoples with a possible state inside `owner`'s territory (blk-9) */
export function peoplesIn(ctx: Ctx, owner: StateId): People[] {
  const O = ctx.s.states[owner];
  if (!O) return [];
  const bal = ctx.bal.blocs;
  const home = homeArea(ctx, owner);
  const out: People[] = [];
  for (const n of ctx.content.nations) {
    if (!isReleasable(n) || ctx.exists(n.newStateId)) continue;
    if (n.cultures.includes(O.primaryCulture)) continue;
    const cores = nationCores(ctx, n.id);
    const mine = cores.filter((p) => ctx.s.provinces[p]?.owner === owner && p !== O.capital);
    if (mine.length < Math.min(bal.releaseMinProvinces, cores.length) || !mine.length) continue;
    let movement: People['movement'];
    for (const mid of O.movements) {
      const m = ctx.s.movements[mid];
      if (m && !m.dead && m.culture && n.cultures.includes(m.culture) && (!movement || m.strength > movement.strength)) movement = { id: m.id, name: m.name, strength: Math.round(m.strength) };
    }
    const unrest = Math.round(mine.reduce((t, p) => t + (ctx.s.provinces[p].unrest ?? 0), 0) / mine.length);
    const heartland = mine.some((p) => provinceDef(ctx, p).area === home);
    const refused = Number(ctx.s.worldFlags[`release_refused:${n.id}:${owner}`] ?? -999);
    out.push({ nation: n.id, name: n.name, provinces: mine.sort(), movement, unrest, heartland, wait: Math.max(0, bal.releaseWait - (ctx.turn - refused)) });
  }
  return out.sort((a, b) => (b.movement?.strength ?? 0) + b.unrest - ((a.movement?.strength ?? 0) + a.unrest) || (a.nation < b.nation ? -1 : 1));
}

/** what the people asks for: a dominion when its movement is strong, a protectorate otherwise */
export function peopleAsks(p: People): Rung {
  return (p.movement?.strength ?? 0) >= 30 || p.unrest >= 40 ? 'dominion' : 'protectorate';
}

/** the tribute a rung usually carries, and the most the people will pay */
export function tributeLimit(ctx: Ctx, rung: Rung): { usual: number; limit: number } {
  const usual = rung === 'sphere' ? 0 : (ctx.bal.spheres.tributeByAutonomy[rung as AutonomyLevel] ?? 0.1);
  return { usual, limit: Math.round((usual + ctx.bal.blocs.releaseTributeMargin) * 100) / 100 };
}

/** the chance the people accepts this offer today, with the reasons (blk-10) */
export function releaseOutlook(ctx: Ctx, owner: StateId, nation: string, rung: Rung, tribute: number): { chance: number; reasons: { text: string; good: boolean }[]; asks: Rung; limit: number; blocked: string | null } {
  const p = peoplesIn(ctx, owner).find((x) => x.nation === nation);
  if (!p) return { chance: 0, reasons: [], asks: 'dominion', limit: 0, blocked: 'Esse povo não tem Estado possível no seu território.' };
  if (p.wait > 0) return { chance: 0, reasons: [], asks: peopleAsks(p), limit: 0, blocked: `Recusaram há pouco; nova oferta em ${p.wait} mês(es).` };
  if (!GRANT_RUNGS.includes(rung)) return { chance: 0, reasons: [], asks: peopleAsks(p), limit: 0, blocked: 'Degrau inválido.' };
  // only a great power keeps a sphere (the monthly rule of the spheres)
  if (rung === 'sphere' && ctx.s.states[owner]?.tier !== 'great_power') return { chance: 0, reasons: [], asks: peopleAsks(p), limit: 0, blocked: 'Só uma grande potência mantém uma esfera; escolha outro degrau.' };
  const asks = peopleAsks(p);
  const { limit } = tributeLimit(ctx, rung);
  const reasons: { text: string; good: boolean }[] = [];
  let score = 30;
  if (p.movement) {
    score += p.movement.strength / 2;
    reasons.push({ text: `movimento forte (${p.movement.strength})`, good: p.movement.strength >= 20 });
  }
  if (p.unrest >= 20) {
    score += p.unrest / 4;
    reasons.push({ text: `agitação ${p.unrest}`, good: true });
  }
  const steps = GRANT_RUNGS.indexOf(asks) - GRANT_RUNGS.indexOf(rung);
  if (steps > 0) {
    score += 15;
    reasons.push({ text: `mais do que pedem (${RUNG_PT[asks]})`, good: true });
  } else if (steps < 0) {
    score -= 20 * -steps;
    reasons.push({ text: `pedem ${RUNG_PT[asks]}`, good: false });
  } else reasons.push({ text: `${RUNG_PT[asks]} é o que pedem`, good: true });
  const t = clamp(tribute, 0, 0.5);
  if (t > limit) {
    score -= (t - limit) * 300;
    reasons.push({ text: `tributo acima do que aceitam (${Math.round(limit * 100)}%)`, good: false });
  } else if (t >= limit - 0.02) reasons.push({ text: 'tributo perto do limite', good: false });
  const chance = clamp(1 / (1 + Math.exp(-(score - 45) / 10)), 0.02, 0.97);
  return { chance: Math.round(chance * 100) / 100, reasons, asks, limit, blocked: null };
}

/** what the grant brings and costs, for the screen (the engine applies the same numbers) */
export function releaseStakes(ctx: Ctx, owner: StateId, nation: string, tribute: number): { gains: string[]; losses: string[] } {
  const p = peoplesIn(ctx, owner).find((x) => x.nation === nation);
  if (!p) return { gains: [], losses: [] };
  const bal = ctx.bal.blocs;
  const income = Math.round(p.provinces.reduce((t, pid) => t + (ctx.s.provinces[pid].development ?? 0), 0) * 0.3 * 10) / 10;
  const gains = [`agitação −${bal.releaseUnrest} nas ${p.provinces.length} províncias`, ...(p.movement ? [`${p.movement.name} −${bal.releaseMovement}`] : []), ...(tribute > 0 ? [`tributo de ${Math.round(tribute * 100)}% da renda deles`] : []), 'um súdito no seu império'];
  const losses = [`as ${p.provinces.length} províncias deixam de ser suas (renda direta ≈ −${income}/mês)`, `prestígio −${bal.releasePrestige}`, ...(p.heartland ? [`legitimidade −${bal.releaseHeartlandLegitimacy} (parte do coração do reino)`] : [])];
  return { gains, losses };
}

/** grant the state (when the people accepts, or by the Intervention) */
export function grantDominion(ctx: Ctx, owner: StateId, nation: string, rung: Rung, tribute: number): { ok: boolean; text: string; state?: StateId } {
  const p = peoplesIn(ctx, owner).find((x) => x.nation === nation);
  const def = ctx.content.nations.find((n) => n.id === nation);
  if (!p || !def) return { ok: false, text: 'Esse povo não tem Estado possível no seu território.' };
  const O = ctx.s.states[owner];
  const bal = ctx.bal.blocs;
  const provs = p.provinces.slice().sort((a, b) => ctx.s.provinces[b].population - ctx.s.provinces[a].population || (a < b ? -1 : 1));
  const culture = def.cultures[0] ?? ctx.s.provinces[provs[0]].culture;
  const family = regimeFamily(O.government);
  const government: Government = def.government as Government | undefined ?? (family === 'republic' ? 'republic' : 'constitutional_monarchy');
  const st = createStateFromProvinces(ctx, { id: def.newStateId, name: def.name, adjective: def.adjective, color: def.color, provinces: provs, culture, government, ideology: 'liberal', from: owner, tier: 'minor' });
  if (!st) return { ok: false, text: 'Não foi possível criar o Estado.' };
  // into the grantor's empire, on the rung agreed
  if (rung === 'sphere') {
    st.sphereOf = owner;
    (st.influence ??= {})[owner] = Math.max(st.influence[owner] ?? 0, ctx.bal.spheres.sphereInfluence);
  } else {
    st.overlord = owner;
    st.autonomy = rung as AutonomyLevel;
    st.satisfaction = 70;
    if (!O.vassals.includes(st.id)) O.vassals.push(st.id);
    st.tribute = clamp(tribute, 0, 0.5);
  }
  for (const pid of provs) ctx.s.provinces[pid].unrest = Math.max(0, (ctx.s.provinces[pid].unrest ?? 0) - bal.releaseUnrest);
  if (p.movement) {
    const m = ctx.s.movements[p.movement.id];
    if (m) m.strength = Math.max(0, m.strength - bal.releaseMovement);
  }
  O.prestige = Math.max(0, O.prestige - bal.releasePrestige);
  if (p.heartland) O.legitimacy = Math.max(0, O.legitimacy - bal.releaseHeartlandLegitimacy);
  ctx.setRelation(owner, st.id, 60);
  ctx.invalidate();
  // the empire's record now, so the screens show it this month
  syncBlocs(ctx);
  ctx.chronicle('treaty', [owner, st.id], `${O.name} concede a ${def.name} um Estado próprio, como ${RUNG_PT[rung]} no seu império.`, { nation }, 3);
  // spec 0.7.0 cmp-4: the rung granted is promised
  defaultCommitment(ctx, 'rung', owner, st.id, { rung: RUNG_PT[rung], title: `Domínio negociado, ${ctx.date.year}` });
  return { ok: true, text: `${def.name} nasce como ${RUNG_PT[rung]} de ${O.name}.`, state: st.id };
}

/** the player's offer: the people answers by the chance shown (a refusal waits 12 months) */
export function offerDominion(ctx: Ctx, owner: StateId, nation: string, rung: Rung, tribute: number): { ok: boolean; text: string } {
  const out = releaseOutlook(ctx, owner, nation, rung, tribute);
  if (out.blocked) return { ok: false, text: out.blocked };
  if (ctx.rng(`release/${nation}/${owner}/${ctx.turn}`).chance(out.chance)) return grantDominion(ctx, owner, nation, rung, tribute);
  ctx.s.worldFlags[`release_refused:${nation}:${owner}`] = ctx.turn;
  const name = ctx.content.nations.find((n) => n.id === nation)?.name ?? nation;
  ctx.chronicle('treaty', [owner], `A elite de ${name} recusa a oferta de ${ctx.stateName(owner)}.`, { nation }, 1);
  return { ok: false, text: `Recusaram (a chance era ${Math.round(out.chance * 100)}%). Nova oferta em ${ctx.bal.blocs.releaseWait} meses.` };
}

/** the AI grants when a people's unrest passes the line of revolt and the offer would be taken */
export function aiGrants(ctx: Ctx): void {
  if (ctx.date.month !== 4) return;
  const bal = ctx.bal.blocs;
  for (const id of ctx.liveStates()) {
    if (ctx.isPlayer(id) || ctx.s.states[id].tier === 'insurgent') continue;
    for (const p of peoplesIn(ctx, id)) {
      if (p.wait > 0 || p.unrest < bal.aiReleaseUnrest) continue;
      const rung = peopleAsks(p);
      const tribute = tributeLimit(ctx, rung).usual;
      if (releaseOutlook(ctx, id, p.nation, rung, tribute).chance < 0.5) continue;
      if (!ctx.rng(`ai-release/${id}/${p.nation}/${ctx.date.year}`).chance(bal.aiReleaseChance)) continue;
      offerDominion(ctx, id, p.nation, rung, tribute);
      break;
    }
  }
}
