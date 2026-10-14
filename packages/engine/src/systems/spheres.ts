// Spheres of influence as protectorates, and dependencies with autonomy levels (docs/11 § 7).
// Great powers gain influence over the states in their horizon and regions of interest; with enough influence and no
// strong rival, a state can enter the sphere. A sphere deters attackers (the protector's power, weighted by its
// credibility, counts on the defending side) and the protector decides, play by play, whether to intervene.
import type { AutonomyLevel, StateId } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import { overseasProvinces } from './colonize';
import type { Ctx } from '../ctx';
import { hasInterestAt } from './regions';
import { pushSystemEvent } from './events';
import { acceptance, executeAction } from './diplomacy';
import { declareWar } from './war';
import { addGrievance } from './grievance';
import { commitmentAct } from './commitments';

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function influenceOf(ctx: Ctx, gp: StateId, target: StateId): number {
  return ctx.s.states[target]?.influence?.[gp] ?? 0;
}

export function credibilityOf(ctx: Ctx, gp: StateId): number {
  return ctx.s.states[gp]?.credibility ?? ctx.bal.spheres.credibilityBase;
}

export function sphereMembers(ctx: Ctx, gp: StateId): StateId[] {
  return ctx.liveStates().filter((x) => ctx.s.states[x].sphereOf === gp);
}

/** provinces a protector answers for: the protected state's home, not its overseas empire */
export function sphereWeight(ctx: Ctx, x: StateId): number {
  return ctx.provincesOf(x).length - overseasProvinces(ctx, x);
}

export function sphereLoad(ctx: Ctx, gp: StateId): number {
  return sphereMembers(ctx, gp).reduce((t, x) => t + sphereWeight(ctx, x), 0);
}

/** why `gp` cannot take `target` into its sphere now, or null */
export function sphereBlock(ctx: Ctx, gp: StateId, target: StateId): string | null {
  const G = ctx.s.states[gp];
  const T = ctx.s.states[target];
  if (!G || !T) return 'Estado inexistente.';
  if (G.tier !== 'great_power') return 'Só uma grande potência tem esfera de influência.';
  if (T.tier === 'great_power') return 'Uma grande potência não entra na esfera de outra.';
  if (T.overlord) return `${T.name} já é dependência de ${ctx.stateName(T.overlord)}.`;
  if (T.sphereOf === gp) return `${T.name} já está na sua esfera.`;
  const b = ctx.bal.spheres;
  const inf = influenceOf(ctx, gp, target);
  if (inf < b.sphereInfluence) return `Influência insuficiente (${Math.round(inf)} de ${b.sphereInfluence}).`;
  for (const [g, v] of Object.entries(T.influence ?? {}).sort()) {
    if (g !== gp && v > b.sphereRival && ctx.exists(g)) return `${ctx.stateName(g)} também tem influência forte (${Math.round(v)}).`;
  }
  return null;
}

/** enter the sphere (the treaty `sphere` is kept for the UI and the old saves) */
export function enterSphere(ctx: Ctx, gp: StateId, target: StateId): void {
  const T = ctx.s.states[target];
  if (!T) return;
  if (T.sphereOf && T.sphereOf !== gp) leaveSphere(ctx, target, 'switch');
  T.sphereOf = gp;
  if (!ctx.hasTreaty(gp, target, 'sphere')) {
    ctx.s.diplomacy.treaties.push({ id: ctx.uid('tr'), type: 'sphere', members: [gp, target], started: { ...ctx.date } });
    ctx.treatiesChanged();
  }
  ctx.addRelation(gp, target, 10);
  ctx.chronicle('treaty', [gp, target], `${T.name} entra na esfera de influência de ${ctx.stateName(gp)}.`, {}, 2);
}

export function leaveSphere(ctx: Ctx, target: StateId, why: 'unhappy' | 'abandoned' | 'switch' | 'war'): void {
  const T = ctx.s.states[target];
  const gp = T?.sphereOf;
  if (!T || !gp) return;
  T.sphereOf = undefined;
  ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((t) => !(t.type === 'sphere' && t.members.includes(gp) && t.members.includes(target)));
  ctx.treatiesChanged();
  if (why === 'unhappy') {
    ctx.addRelation(gp, target, -ctx.bal.bonds.leaveSphereRelations);
    ctx.chronicle('treaty', [gp, target], `${T.name} deixa a esfera de influência de ${ctx.stateName(gp)}.`, {}, 2);
  } else if (why === 'abandoned') ctx.chronicle('treaty', [gp, target], `Abandonado por ${ctx.stateName(gp)}, ${T.name} sai da sua esfera.`, {}, 2);
}

/** deterrence: the protector's power that counts on the protected state's side (docs/11 § 7.3) */
export function protectorShield(ctx: Ctx, target: StateId, attacker: StateId, power: (id: StateId) => number): number {
  const T = ctx.s.states[target];
  const g = T?.sphereOf;
  if (!g || g === attacker || !ctx.exists(g) || ctx.allies(g).includes(attacker)) return 0;
  // full credibility counts the whole protector; a protector nobody believes still counts for something
  return power(g) * ctx.bal.spheres.deterrence * (0.4 + 0.6 * (credibilityOf(ctx, g) / 100));
}

/** a diplomatic mission: treasury for influence (docs/11 § 7.1) */
export function mission(ctx: Ctx, gp: StateId, target: StateId): string {
  const G = ctx.s.states[gp];
  const T = ctx.s.states[target];
  const b = ctx.bal.spheres;
  const cost = Math.max(5, Math.round(G.income * b.missionCost * 10) / 10);
  G.treasury -= cost;
  const inf = (T.influence ??= {});
  inf[gp] = clamp((inf[gp] ?? 0) + b.missionGain, 0, 100);
  ctx.addRelation(gp, target, 3);
  return `Missão diplomática em ${T.name}: influência ${Math.round(inf[gp])} (custou ${cost}).`;
}

// ------------------------------------------------------------------ dependencies (docs/11 § 7.7)
export const AUTONOMY_PT: Record<AutonomyLevel, string> = {
  dominion: 'domínio',
  company: 'companhia',
  protected: 'principado protegido',
  protectorate: 'protetorado',
  vassal: 'vassalo',
};

export function autonomyOf(ctx: Ctx, subject: StateId): AutonomyLevel {
  const st = ctx.s.states[subject];
  if (st?.autonomy) return st.autonomy;
  if (st?.overlord && ctx.hasTreaty(st.overlord, subject, 'personal_union')) return 'dominion';
  return 'protectorate';
}

/** tribute share of the subject's income paid to the overlord */
export function tributeShare(ctx: Ctx, subject: StateId): number {
  const agreed = ctx.s.states[subject]?.tribute;
  return typeof agreed === 'number' ? agreed : ctx.bal.spheres.tributeByAutonomy[autonomyOf(ctx, subject)];
}

const ORDER: AutonomyLevel[] = ['vassal', 'protectorate', 'protected', 'company', 'dominion'];

export function setAutonomy(ctx: Ctx, overlord: StateId, subject: StateId, level: AutonomyLevel): string | null {
  const S = ctx.s.states[subject];
  if (!S || S.overlord !== overlord) return 'Não é uma dependência sua.';
  const cur = autonomyOf(ctx, subject);
  if (cur === level) return 'Já tem esse nível de autonomia.';
  const up = ORDER.indexOf(level) > ORDER.indexOf(cur);
  if (level === 'company' && cur !== 'company') return 'Uma companhia comercial não se cria por decreto.';
  if (cur === 'company' && level !== 'dominion' && level !== 'protectorate') return 'A companhia só pode virar protetorado ou ganhar autogoverno.';
  S.autonomy = level;
  S.satisfaction = clamp((S.satisfaction ?? 60) + (up ? 15 : -20), 0, 100);
  if (!up) {
    // spec 0.7.0 rel-8: the subject remembers each step taken from it
    const g = ctx.bal.grievance;
    const steps = Math.max(1, ORDER.indexOf(cur) - ORDER.indexOf(level));
    ctx.addRelation(overlord, subject, -g.autonomyRelation * steps);
    addGrievance(ctx, subject, overlord, g.autonomyPerStep * steps, `autonomia reduzida em ${ctx.date.year}: de ${AUTONOMY_PT[cur]} a ${AUTONOMY_PT[level]}`, g.autonomyMonths);
    commitmentAct(ctx, overlord, 'autonomy_down', subject);
    // the other dependencies of the same overlord fear they are next
    for (const v of ctx.s.states[overlord].vassals) {
      if (v === subject) continue;
      const V = ctx.s.states[v];
      if (V) V.satisfaction = clamp((V.satisfaction ?? 60) - 6, 0, 100);
    }
  }
  ctx.chronicle('treaty', [overlord, subject], `${S.name} passa a ${AUTONOMY_PT[level]} de ${ctx.stateName(overlord)}.`, { autonomy: level }, 2);
  return null;
}

// ------------------------------------------------------------------ protection (spec 0.18.0 dep-1..dep-3)
/** the share of a state's provinces held by an enemy at war with it */
export function occupiedShareOf(ctx: Ctx, t: StateId): number {
  const provs = ctx.provincesOf(t);
  if (!provs.length) return 0;
  let n = 0;
  for (const p of provs) {
    const c = ctx.s.provinces[p].controller;
    if (c && c !== t && ctx.atWarWith(c, t)) n++;
  }
  return n / provs.length;
}

/**
 * dep-1..dep-3: what the overlord's defence (or its failure) does to a dependency's satisfaction target this month.
 * While at war the occupied share weighs; when the war ends, its worst occupation and the provinces lost become a
 * memory: abandoned (a long weight and a grievance) or defended (a shorter lift). A war against the overlord itself
 * does not count.
 */
export function protectionTarget(ctx: Ctx, t: StateId): number {
  const T = ctx.s.states[t];
  const o = T.overlord;
  if (!o) return 0;
  const b = ctx.bal.spheres.protection;
  const F = T.flags;
  let target = 0;
  const atWar = ctx.atWar(t) && !ctx.atWarWith(t, o);
  if (atWar) {
    const occ = occupiedShareOf(ctx, t);
    target -= b.occupied * occ;
    if (F.protWarStart === undefined) {
      F.protWarStart = ctx.turn;
      F.protWarProvs = ctx.provincesOf(t).length;
      F.protWarOcc = 0;
    }
    F.protWarOcc = Math.max(Number(F.protWarOcc) || 0, Math.round(occ * 100) / 100);
  } else if (F.protWarStart !== undefined) {
    const worst = Number(F.protWarOcc) || 0;
    const lost = Math.max(0, (Number(F.protWarProvs) || 0) - ctx.provincesOf(t).length);
    const months = ctx.turn - Number(F.protWarStart);
    delete F.protWarStart;
    delete F.protWarProvs;
    delete F.protWarOcc;
    if (worst >= b.abandonedLine || lost > 0) {
      F.abandoned = ctx.turn;
      delete F.defended;
      const why = lost > 0 ? `perdeu ${lost} província${lost > 1 ? 's' : ''}` : `teve ${Math.round(worst * 100)}% do território ocupado`;
      addGrievance(ctx, t, o, b.grievance, `sem defesa do suserano na guerra de ${ctx.date.year} (${why})`, b.memoryMonths);
      ctx.chronicle('treaty', [t, o], `Em ${T.name}, ninguém esquece que ${ctx.stateName(o)} não veio em defesa: o país ${why}.`, { protection: 'abandoned' }, 2);
      if (ctx.isPlayer(o) && !ctx.s.meta.observer)
        pushSystemEvent(ctx, o, {
          id: `system.abandoned.${t}.${ctx.turn}`,
          kind: 'news',
          title: `${T.name} se sentiu abandonada`,
          text: `Na guerra que terminou, ${T.name} ${why} e as nossas tropas não chegaram a tempo. Lá se fala em seguir sem nós: a satisfação vai cair por anos, e a independência entra na conversa.`,
          image: 'palace',
          choices: [{ id: 'ok', label: 'Entendido', effects: [], default: true }],
          anchors: [t],
          expiresInTurns: 3,
        });
    } else if (worst < b.defendedLine && months >= b.defendedMinMonths) F.defended = ctx.turn;
  }
  const fade = (since: unknown, months: number) => (typeof since === 'number' ? Math.max(0, 1 - (ctx.turn - since) / months) : 0);
  const a = fade(F.abandoned, b.memoryMonths);
  if (a > 0) target -= b.memory * a;
  else if (F.abandoned !== undefined) delete F.abandoned;
  const d = fade(F.defended, b.defendedMonths);
  if (d > 0) target += b.defended * d;
  else if (F.defended !== undefined) delete F.defended;
  return target;
}

/** dep-4: the protection line beside a dependency (a short label for the block, the rule for the tip) */
export function protectionNote(ctx: Ctx, t: StateId): { label: string; tip: string; tone: 'good' | 'bad' } | undefined {
  const T = ctx.s.states[t];
  const o = T?.overlord;
  if (!o) return undefined;
  const b = ctx.bal.spheres.protection;
  const end = (since: number, months: number) => {
    const d = since + months - ctx.turn;
    return ctx.date.year + Math.floor((ctx.date.month - 1 + d) / 12);
  };
  if (ctx.atWar(t) && !ctx.atWarWith(t, o)) {
    const occ = occupiedShareOf(ctx, t);
    if (occ > 0)
      return {
        label: `ocupação ${Math.round(occ * 100)}%`,
        tone: 'bad',
        tip: `O inimigo ocupa ${Math.round(occ * 100)}% de ${T.name}: a satisfação busca ${Math.round(b.occupied * occ)} a menos enquanto durar. Se a guerra acabar com ${Math.round(b.abandonedLine * 100)}% ou mais ocupado em algum momento, ou com uma província perdida, ${T.name} guarda a mágoa por ${Math.round(b.memoryMonths / 12)} anos.`,
      };
  }
  if (typeof T.flags.abandoned === 'number') {
    const left = Math.round(b.memory * Math.max(0, 1 - (ctx.turn - T.flags.abandoned) / b.memoryMonths));
    return { label: 'sem defesa', tone: 'bad', tip: `Na última guerra ${ctx.stateName(o)} não defendeu ${T.name}. A satisfação busca ${left} a menos, e a mágoa some até ${end(T.flags.abandoned, b.memoryMonths)}.` };
  }
  if (typeof T.flags.defended === 'number') {
    const left = Math.round(b.defended * Math.max(0, 1 - (ctx.turn - T.flags.defended) / b.defendedMonths));
    return { label: 'proteção cumprida', tone: 'good', tip: `Na última guerra ${T.name} passou sem perder terreno. A satisfação busca ${left} a mais, até ${end(T.flags.defended, b.defendedMonths)}.` };
  }
  return undefined;
}

// ------------------------------------------------------------------ monthly
/**
 * 0.17.6: a sphere treaty and the protected state's sphereOf say the same thing. Older saves could hold a record
 * without the bond (a Cronista or audience treaty): the bond is made when it is legal, else the record goes; a bond
 * without its record gets one back.
 */
export function reconcileSpheres(ctx: Ctx): void {
  let changed = false;
  for (const t of [...ctx.s.diplomacy.treaties]) {
    if (t.type !== 'sphere' || t.members.length !== 2) continue;
    const [g, x] = t.members;
    const G = ctx.s.states[g];
    const X = ctx.s.states[x];
    if (X?.sphereOf === g) continue;
    const legal = G && X && ctx.exists(g) && ctx.exists(x) && G.tier === 'great_power' && X.tier !== 'great_power' && !X.overlord && !X.sphereOf;
    if (legal) X.sphereOf = g;
    else ctx.s.diplomacy.treaties = ctx.s.diplomacy.treaties.filter((y) => y !== t);
    changed = true;
  }
  for (const x of ctx.liveStates()) {
    const X = ctx.s.states[x];
    const g = X.sphereOf;
    if (!g || ctx.hasTreaty(g, x, 'sphere')) continue;
    // a protector gone or no longer a great power leaves no sphere behind
    if (!ctx.exists(g) || ctx.s.states[g].tier !== 'great_power') X.sphereOf = undefined;
    else ctx.s.diplomacy.treaties.push({ id: ctx.uid('tr'), type: 'sphere', members: [g, x], started: { ...ctx.date } });
    changed = true;
  }
  if (changed) ctx.treatiesChanged();
}

export function spheresMonthly(ctx: Ctx): void {
  const b = ctx.bal.spheres;
  reconcileSpheres(ctx);
  const live = ctx.liveStates();
  const gps = live.filter((g) => ctx.s.states[g].tier === 'great_power' && !ctx.s.states[g].flags.rebel);
  const contactOf = new Map(gps.map((g) => [g, new Set(ctx.horizon(g))]));
  // influence: gain from relations, treaties, trade and navy; decay toward zero
  for (const t of live) {
    const T = ctx.s.states[t];
    if (T.tier === 'great_power' || T.tier === 'insurgent' || T.flags.rebel) {
      if (T.influence) delete T.influence;
      continue;
    }
    const inf = (T.influence ??= {});
    for (const g of sortedIds(inf)) if (!gps.includes(g)) delete inf[g];
    const myZones = ctx.seaZonesOf(t);
    for (const g of gps) {
      const contact = contactOf.get(g)!.has(t);
      let gain = 0;
      if (contact && hasInterestAt(ctx, g, t, 'medium') && !ctx.atWarWith(g, t)) {
        // spec 0.10.0 § 9.7: only a medium stake or more grows influence, and a higher stake grows it faster
        const stake = hasInterestAt(ctx, g, t, 'high') ? b.highStakeGain : b.mediumStakeGain;
        gain += (Math.max(0, ctx.relation(g, t)) / 50) * b.influenceFromRelations * stake;
        if (ctx.hasTreaty(g, t, 'alliance') || ctx.hasTreaty(g, t, 'guarantee') || ctx.hasTreaty(g, t, 'defensive_pact') || ctx.hasTreaty(g, t, 'customs_union')) gain += b.influenceFromTreaty;
        gain += (T.contracts ?? []).filter((c) => c.investorState === g).length * b.influenceFromContract;
        const G = ctx.s.states[g];
        if (G.navy.ships >= 20 && [...ctx.seaZonesOf(g)].some((z) => myZones.has(z))) gain += b.influenceFromNavy;
        if (T.sphereOf === g) gain += 0.3;
      }
      const v = (inf[g] ?? 0) * (1 - b.influenceDecay) + gain;
      if (v < 0.5) delete inf[g];
      else inf[g] = Math.round(clamp(v, 0, 100) * 10) / 10;
    }
    // exposure counters for W-A8 (minors and secondaries, in or out of a sphere)
    const stats = ctx.s.stats;
    if (T.sphereOf) stats.monthsProtected = (stats.monthsProtected ?? 0) + 1;
    else if (!T.overlord) stats.monthsFree = (stats.monthsFree ?? 0) + 1;
  }
  // dependencies: satisfaction drifts toward a target set by autonomy, culture, prosperity and the overlord's conduct
  for (const t of live) {
    const T = ctx.s.states[t];
    if (!T.overlord || !ctx.exists(T.overlord)) continue;
    const O = ctx.s.states[T.overlord];
    const level = autonomyOf(ctx, t);
    let target = b.satisfactionBase[level];
    if (O.primaryCulture === T.primaryCulture) target += 10;
    if (O.stateReligion === T.stateReligion) target += 5;
    target += clamp(T.stability / 5, -10, 10);
    target += clamp(ctx.relation(t, T.overlord) / 10, -10, 10);
    // spec 0.7.0 rel-8: a tribute above the usual weighs; a subject made by force does not forget it
    const g = ctx.bal.grievance;
    const usual = ctx.bal.spheres.tributeByAutonomy[level] ?? 0;
    if (typeof T.tribute === 'number' && T.tribute > usual) target -= (T.tribute - usual) * 100 * g.tributeSatisfaction;
    const coerced = T.flags.coerced as number | undefined;
    if (coerced !== undefined && ctx.turn - coerced < g.coercedMonths) target -= g.coercedSatisfaction;
    // spec 0.12.0 dsl-3: a foreign garrison weighs on the dependency's pride, and calms its provinces
    if (T.garrison && T.garrison.by !== T.overlord) T.garrison = undefined;
    if (T.garrison) {
      const ob = ctx.bal.orders;
      target -= Math.min(ob.garrisonSatisfactionMax, T.garrison.size * ob.garrisonSatisfactionPerK);
      const calm = Math.min(ob.garrisonUnrestMax, T.garrison.size * ob.garrisonUnrestPerK);
      for (const pid of ctx.provincesOf(t)) {
        const p = ctx.s.provinces[pid];
        p.unrest = Math.max(0, Math.round((p.unrest - calm) * 10) / 10);
      }
    }
    target += protectionTarget(ctx, t);
    const cur = T.satisfaction ?? target;
    T.satisfaction = Math.round(clamp(cur + Math.sign(target - cur) * Math.min(1, Math.abs(target - cur)), 0, 100) * 10) / 10;
  }
  if (ctx.date.month !== 1) return;
  // yearly: credibility drifts back; unhappy protected states may leave
  for (const g of gps) {
    const G = ctx.s.states[g];
    const c = credibilityOf(ctx, g);
    G.credibility = Math.round((c + Math.sign(b.credibilityBase - c) * Math.min(2, Math.abs(b.credibilityBase - c))) * 10) / 10;
  }
  const rng = ctx.rng('spheres');
  for (const t of live) {
    const T = ctx.s.states[t];
    const g = T.sphereOf;
    if (!g) continue;
    if (!ctx.exists(g) || ctx.s.states[g].tier !== 'great_power') {
      leaveSphere(ctx, t, 'abandoned');
      continue;
    }
    const mine = influenceOf(ctx, g, t);
    const rival = Math.max(0, ...Object.entries(T.influence ?? {}).filter(([x]) => x !== g).map(([, v]) => v));
    const unhappy = mine < 30 || rival > mine + 20 || credibilityOf(ctx, g) < 30;
    if (unhappy && !ctx.isPlayer(t) && rng.chance(b.leaveChance)) {
      leaveSphere(ctx, t, 'unhappy');
      if (ctx.isPlayer(g) && !ctx.s.meta.observer)
        pushSystemEvent(ctx, g, {
          id: `system.sphere_left.${t}`,
          kind: 'news',
          title: `${T.name} deixa a nossa esfera`,
          text: `Sem influência bastante em ${T.name}${rival > mine + 20 ? ', e com outra potência mais presente,' : ''} o governo de lá se desliga da nossa proteção.`,
          image: 'palace',
          choices: [{ id: 'ok', label: 'Entendido', effects: [], default: true }],
          anchors: [t],
          expiresInTurns: 3,
        });
    }
  }
  // unhappy dependencies ask for independence; very unhappy ones rise
  for (const t of live) {
    const T = ctx.s.states[t];
    if (!T.overlord || ctx.isPlayer(t)) continue;
    const s = T.satisfaction ?? 60;
    if (s >= 25) continue;
    // spec 0.12.0 dsl-3: a garrison halves the will to rise
    if (!rng.chance((s < 15 ? 0.35 : 0.15) * (T.garrison ? ctx.bal.orders.garrisonRiseFactor : 1))) continue;
    T.flags.dependency_unrest = ctx.turn;
    const o = T.overlord;
    if (ctx.atWar(t) || ctx.atWar(o)) continue;
    // first a negotiated independence; refused, the most unhappy rise (docs/11 § 7.7)
    if (ctx.isPlayer(o) && !ctx.s.meta.observer) {
      // refused (or unanswered) below the line, the request becomes a war of independence (spec 0.5.0 dip-3)
      const risk = s < ctx.bal.bonds.independenceWarSatisfaction ? ` Com satisfação ${Math.round(s)}, uma recusa leva à guerra de independência.` : '';
      if (!ctx.s.diplomacy.incoming.some((m) => m.from === t))
        ctx.s.diplomacy.incoming.push({ id: ctx.uid('msg'), from: t, to: o, action: 'request_independence', turn: ctx.turn, expiresTurn: ctx.turn + 3, text: `${T.name}, insatisfeito com a sua condição de ${AUTONOMY_PT[autonomyOf(ctx, t)]}, pede a independência.${risk}`, params: {} });
      continue;
    }
    const acc = acceptance(ctx, t, o, 'request_independence');
    if (acc.S >= acc.T) executeAction(ctx, t, o, 'request_independence');
    else if (s < 10) declareWar(ctx, t, o, { kind: 'independence', by: t, target: o });
  }
}
