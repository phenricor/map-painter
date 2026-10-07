// The world outside the map (docs/03 § 9): colonies as assets, scramble, external powers.
import { sortedIds } from '@mp/shared';
import type { StateId } from '@mp/shared';
import { grantCb } from './diplomacy';
import type { Ctx } from '../ctx';

/** The scramble for North Africa and the Eastern question (docs/07 § 1.3): from these years the great power
 * holds a standing claim and its AI treats the target as colonial prey. Historical windows, not scripts:
 * whether the war happens depends on strength, alliances and the Concert. */
const SCRAMBLE: { from: StateId; to: StateId; year: number }[] = [
  { from: 'FRA', to: 'TUN', year: 1875 },
  { from: 'FRA', to: 'MOR', year: 1895 },
  { from: 'GBR', to: 'EGY', year: 1878 },
  { from: 'ESP', to: 'MOR', year: 1855 },
  { from: 'AUS', to: 'OTT', year: 1870 },
  { from: 'RUS', to: 'OTT', year: 1850 },
  { from: 'RUS', to: 'PER', year: 1860 },
];

function scrambleYearly(ctx: Ctx): void {
  for (const sc of SCRAMBLE) {
    if (ctx.date.year < sc.year || !ctx.exists(sc.from) || !ctx.exists(sc.to) || ctx.isPlayer(sc.from)) continue;
    const key = `scramble:${sc.from}:${sc.to}`;
    if (ctx.s.worldFlags[key] === undefined) ctx.s.worldFlags[key] = ctx.turn;
    grantCb(ctx, sc.from, sc.to, 'core', 24);
  }
}

export function exteriorYearly(ctx: Ctx): void {
  scrambleYearly(ctx);
  const rng = ctx.rng('exterior');
  const ext = ctx.s.exterior;
  // colony unrest and value drift
  for (const cid of sortedIds(ext.colonies)) {
    const c = ext.colonies[cid];
    if (!c.owner) continue;
    if (!ctx.exists(c.owner)) {
      c.owner = null;
      continue;
    }
    c.unrest = Math.max(0, Math.min(100, c.unrest + rng.range(-4, 5)));
    if (ctx.date.year > 1860) c.value = Math.round((c.value * (1 + rng.range(0, 0.03))) * 100) / 100;
    if (c.unrest > 80 && rng.chance(0.2)) {
      ctx.chronicle('colony', [c.owner], `Revolta em ${c.name} contra ${ctx.stateName(c.owner)}.`, { colony: cid }, 2);
      c.value *= 0.8;
      c.unrest = 40;
    }
  }
  // scramble for Africa (docs/03 § 9) from 1875 ± 5
  if (ctx.s.worldFlags.scramble_year === undefined) ctx.s.worldFlags.scramble_year = 1875 + Math.round(rng.range(-5, 5));
  if (ctx.date.year >= (ctx.s.worldFlags.scramble_year as number)) {
    if (!ext.scramble) {
      ext.scramble = true;
      ctx.s.worldFlags.scramble_for_africa = ctx.date.year;
      ctx.chronicle('colony', [], 'Começa a corrida pela África: as potências disputam o interior do continente.', {}, 3);
    }
    const free = sortedIds(ext.colonies).filter((cid) => !ext.colonies[cid].owner && (ext.colonies[cid].claimableFrom ?? 0) <= ctx.date.year);
    const claimants = ctx
      .liveStates()
      .filter((id) => {
        const st = ctx.s.states[id];
        return st.navy.ships >= 15 && st.prestige >= 30 && (st.tier === 'great_power' || st.tier === 'secondary') && !ctx.atWar(id);
      })
      .sort((a, b) => ctx.s.states[b].prestige - ctx.s.states[a].prestige || (a < b ? -1 : 1));
    for (const id of claimants) {
      if (!free.length) break;
      if (ctx.isPlayer(id)) continue; // the player claims through the Colonies panel
      const st = ctx.s.states[id];
      const colonial = ctx.s.ambitions.ai[id]?.themes.includes('colonial') ? 0.6 : 0.3;
      if (!rng.chance(colonial)) continue;
      const cid = free.splice(rng.int(free.length), 1)[0];
      claimColony(ctx, id, cid);
      void st;
    }
  }
  // external powers grow; emigration feeds the Americas
  for (const pid of sortedIds(ext.powers)) {
    const p = ext.powers[pid];
    const growth = pid === 'EXT_USA' ? 0.025 : pid === 'EXT_JAPAN' && ctx.date.year > 1868 ? 0.03 : pid === 'EXT_CHINA' ? -0.005 : 0.012;
    p.power = Math.round(p.power * (1 + growth) * 100) / 100;
  }
}

export function claimColony(ctx: Ctx, stateId: string, cid: string): boolean {
  const c = ctx.s.exterior.colonies[cid];
  const st = ctx.s.states[stateId];
  if (!c || c.owner || !st) return false;
  c.owner = stateId;
  c.unrest = 30;
  if (!st.colonies.includes(cid)) st.colonies.push(cid);
  st.prestige += 4;
  // rival claims sour relations
  for (const other of ctx.liveStates()) {
    if (other === stateId) continue;
    const ost = ctx.s.states[other];
    if (ost.colonies.some((x) => ctx.s.exterior.colonies[x]?.region === c.region) && ost.tier === 'great_power') ctx.addRelation(stateId, other, -5);
  }
  ctx.chronicle('colony', [stateId], `${st.name} reivindica ${c.name}.`, { colony: cid }, 2);
  return true;
}
