// Spec 0.30.0 CON-1..CON-7 (docs/specs/poder/02-regras.md): congresses read the championship and the ambitions — the
// level (world or regional), who sits, who votes and with what weight, the vital veto, the new decisions (partition,
// imposed renunciation, neutralization), the rivalry crisis as a motive to convoke, and the cost of not enforcing.
import type { AreaRef, Congress, CongressProposal, EffectExpr, PowerAmbition, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { activeAmbitions, ambitionsOf, endAmbition, failAmbition, pairIntensity, rivalAmbitions } from './ambitions';
import { areaContinent, areaName, areaProvinces, areasOverlap } from './areas';
import { signAccord } from './accords';
import { leagueScore } from './league';
import { regionOf } from './regions';

const isWorld = (ctx: Ctx, id: StateId) => ctx.s.states[id]?.tier === 'great_power';
const capitalContinent = (ctx: Ctx, id: StateId) => {
  const cap = ctx.s.states[id]?.capital;
  return cap ? regionOf(ctx, cap) : 'other';
};

/** the ambitions of a state that bear on a congress: on its sphere, or anywhere in its region */
export function ambitionsAt(ctx: Ctx, id: StateId, c: Pick<Congress, 'region' | 'sphere'>): PowerAmbition[] {
  if (!ctx.s.power) return [];
  return ambitionsOf(ctx, id).filter((a) => (c.sphere ? areasOverlap(ctx, a.area, c.sphere) : !!c.region && areaContinent(ctx, a.area) === c.region));
}

/** CON-1: world when a party is in the world league, or a world member has an ambition in the disputed region */
export function congressLevel(ctx: Ctx, c: Pick<Congress, 'region' | 'sphere' | 'parties' | 'subject' | 'members'>): 'world' | 'regional' {
  if (c.sphere) return 'world';
  const parties = [...(c.parties ?? []), ...(c.subject ? [c.subject] : [])];
  if (parties.some((p) => isWorld(ctx, p))) return 'world';
  return worldInRegion(ctx, c.region ?? '') ? 'world' : 'regional';
}
const worldRegionMemo = new WeakMap<Ctx, Map<string, boolean>>();
/** some world member has an ambition in the region (once per Ctx and region) */
function worldInRegion(ctx: Ctx, region: string): boolean {
  let m = worldRegionMemo.get(ctx);
  if (!m) worldRegionMemo.set(ctx, (m = new Map()));
  const hit = m.get(region);
  if (hit !== undefined) return hit;
  const v = ctx.liveStates().some((id) => isWorld(ctx, id) && ambitionsAt(ctx, id, { region }).length > 0);
  m.set(region, v);
  return v;
}

/** CON-2: may a state claim a seat (besides the parties) in a congress about `region`? */
export function seatByLeague(ctx: Ctx, x: StateId, region: string): boolean {
  const st = ctx.s.states[x];
  if (!st || st.overlord || st.flags.rebel || st.tier === 'insurgent') return false;
  if (isWorld(ctx, x)) return ambitionsAt(ctx, x, { region }).length > 0;
  return st.tier === 'secondary' && capitalContinent(ctx, x) === region && congressLevel(ctx, { region, members: [] }) === 'regional';
}

/** CON-3: who votes, and with what weight: the league score × 1.25 with an ambition in the region; others only speak */
export function voteWeight(ctx: Ctx, c: Congress, m: StateId): number {
  const st = ctx.s.states[m];
  if (!st) return 0;
  const level = congressLevel(ctx, c);
  const votes = level === 'world' ? isWorld(ctx, m) : isWorld(ctx, m) || (st.tier === 'secondary' && capitalContinent(ctx, m) === c.region);
  if (!votes) return 0;
  const k = ctx.bal.power.congress;
  return Math.max(1, leagueScore(ctx, m).score) * (ambitionsAt(ctx, m, c).length ? k.ambitionWeight : 1);
}

/** the area an ambition decision of a proposal is about */
function decisionArea(e: EffectExpr): AreaRef | undefined {
  if (e[0] === 'ambition.partition' || e[0] === 'ambition.neutralize') return { scale: String(e[1]) as AreaRef['scale'], id: String(e[2]) };
  return undefined;
}

/** CON-4: a world member vetoes only what harms its ambition there: land of its ambition's area taken from it, the
 *  area partitioned or neutralized. The judged party never vetoes. */
export function vitalVeto(ctx: Ctx, c: Congress, p: CongressProposal, m: StateId): boolean {
  if (!isWorld(ctx, m) || m === c.subject || !ctx.s.power) return false;
  const mine = ambitionsOf(ctx, m);
  if (!mine.length) return false;
  for (const e of p.effects) {
    const area = decisionArea(e);
    if (area && mine.some((a) => areasOverlap(ctx, a.area, area))) return true;
    if (e[0] === 'province.transfer') {
      const pid = String(e[1]);
      if (ctx.s.provinces[pid]?.owner === m && String(e[2]) !== m && mine.some((a) => areaProvinces(ctx, a.area).includes(pid))) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- CON-5: the new decisions
/** neutralization: every ambition on the area ends neutralized (neither failure nor success); the area closes */
export function neutralizeArea(ctx: Ctx, area: AreaRef, why: string): void {
  const k = ctx.bal.power.congress;
  for (const a of activeAmbitions(ctx)) if (areasOverlap(ctx, a.area, area)) endAmbition(ctx, a.id, 'neutralized', 0, why);
  ctx.s.power.neutralized.push({ area: { ...area }, until: ctx.turn + 12 * k.neutralYears });
}

/** partition: the two strongest rival ambitions on the area share it in zones; the others end renounced */
export function partitionArea(ctx: Ctx, area: AreaRef, why: string): void {
  const on = activeAmbitions(ctx)
    .filter((a) => areasOverlap(ctx, a.area, area))
    .sort((a, b) => b.progress - a.progress || (a.id < b.id ? -1 : 1));
  const first = on[0];
  const second = first ? on.find((b) => b.owner !== first.owner && rivalAmbitions(ctx, first).some((r) => r.id === b.id)) : undefined;
  if (!first || !second) return;
  const text = signAccord(ctx, { from: first.owner, to: second.owner, form: 'partition', mine: first.id, theirs: second.id });
  if (!text) return;
  for (const a of on) if (a.id !== first.id && a.id !== second.id && a.status === 'active') endAmbition(ctx, a.id, 'renounced', 0, why);
}

/** imposed renunciation: the judged party's ambition on the area fails (AMB-10c) */
export function imposeRenunciation(ctx: Ctx, who: StateId, area: AreaRef, why: string): void {
  for (const a of ambitionsOf(ctx, who)) if (areasOverlap(ctx, a.area, area)) failAmbition(ctx, a.id, why);
}

/** CON-5: the proposals a rivalry congress puts on the table (status quo is voting them down) */
export function sphereProposals(ctx: Ctx, c: Congress): Omit<CongressProposal, 'id' | 'votes'>[] {
  const area = c.sphere;
  if (!area) return [];
  const name = areaName(ctx, area);
  const on = activeAmbitions(ctx).filter((a) => areasOverlap(ctx, a.area, area));
  const owners = [...new Set(on.map((a) => a.owner))].sort();
  const out: Omit<CongressProposal, 'id' | 'votes'>[] = [];
  const land = area.scale !== 'trade' && area.scale !== 'sea' && area.scale !== 'league';
  if (land && owners.length >= 2) out.push({ by: c.convokedBy, description: `Partilhar ${name} em zonas entre ${owners.map((o) => ctx.stateName(o)).join(' e ')}`, effects: [['ambition.partition', area.scale, area.id]], just: true });
  out.push({ by: c.convokedBy, description: `Neutralizar ${name}: nenhuma potência o ambiciona por 20 anos`, effects: [['ambition.neutralize', area.scale, area.id]], just: true });
  if (c.subject) out.push({ by: owners.find((o) => o !== c.subject) ?? c.convokedBy, description: `${ctx.stateName(c.subject)} renuncia à sua ambição sobre ${name}`, effects: [['ambition.renounce', c.subject, area.scale, area.id]] });
  return out;
}

// ---------------------------------------------------------------- CON-6: the rivalry crisis
/** yearly: a rivalry of intensity ≥ the threshold between two world members on an area is a motive to convoke */
export function rivalryCrises(ctx: Ctx): { by: StateId; subject: StateId; area: AreaRef; intensity: number }[] {
  const k = ctx.bal.power.congress;
  const out: { by: StateId; subject: StateId; area: AreaRef; intensity: number }[] = [];
  const seen = new Set<string>();
  for (const a of activeAmbitions(ctx)) {
    if (!isWorld(ctx, a.owner)) continue;
    for (const b of rivalAmbitions(ctx, a)) {
      if (!isWorld(ctx, b.owner)) continue;
      const key = [a.owner, b.owner].sort().join('|') + `|${a.area.scale}:${a.area.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const i = pairIntensity(ctx, a, b);
      if (i < k.crisisRivalry) continue;
      // the one ahead calls the powers; the one behind is asked to give way
      const [lead, lag] = a.progress >= b.progress ? [a, b] : [b, a];
      out.push({ by: lead.owner, subject: lag.owner, area: lag.area, intensity: i });
    }
  }
  return out.sort((x, y) => y.intensity - x.intensity || (x.by < y.by ? -1 : 1));
}

// ---------------------------------------------------------------- CON-7: the cost of not enforcing
/** a refused ruling nobody enforced within the deadline: the world members that voted it lose league score */
export function omissionPenalty(ctx: Ctx, c: Congress): void {
  const k = ctx.bal.power.congress;
  const r = c.ruling;
  if (!r) return;
  for (const m of r.yes) {
    if (!isWorld(ctx, m)) continue;
    const S = (ctx.s.power.standing[m] ??= { below: 0, domainYears: 0, penalties: [], achieved: [], failures: [] });
    S.penalties.push({ pts: k.omissionPts, until: ctx.turn + 12 * k.omissionYears, why: `omissão no Congresso de ${c.city}` });
  }
}
