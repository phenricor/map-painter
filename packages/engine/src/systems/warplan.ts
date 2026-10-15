// The quarterly war plan (spec 0.18.0 § 4): the ministers of War and Navy propose troops per theater, ships per sea
// and the joint operations the plan needs; the player approves, changes it or adopts the Commission's; with no answer
// by the deadline, the ministers' proposal stands. Orders in force live in `state.warOrders`.
import type {
  StateId,
  TheaterPosture,
  War,
  WarOrders,
  WarPlan,
} from "@mp/shared";
import { MONTHS_PT, addMonths, sortedIds } from "@mp/shared";
import type { Ctx } from "../ctx";
import {
  armyMinister,
  expectedFoe,
  landAllocations,
  perThousand,
  startLanding,
  theaterCapacity,
  theatersByState,
  warSide,
  type TheaterRef,
} from "./theaters";
import {
  battleOdds,
  expectedEnemy,
  fleetOrders,
  isCoastal,
  isStraitId,
  navyMinister,
  seaDistance,
  seaName,
  squadronForce,
} from "./seas";
import { reachZones, transportCapacity } from "./naval";
import { subregionOf } from "./regions";

const MONTH_ABBR = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];
const LAST_DAY = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const dec1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const round1 = (n: number) => Math.round(n * 10) / 10;

/** "abr–jun" for the quarter that starts this month */
export function quarterLabel(month: number): string {
  return `${MONTH_ABBR[month - 1]}–${MONTH_ABBR[(month + 1) % 12]}`;
}
/** "30 de abril": the last day of the month of a turn */
export function deadlineLabel(ctx: Ctx, turn: number): string {
  const d = addMonths(ctx.date, turn - ctx.turn);
  return `${LAST_DAY[d.month - 1]} de ${MONTHS_PT[d.month - 1]}`;
}

function ministerName(
  ctx: Ctx,
  me: StateId,
  m: "war" | "navy" | "foreign",
): string {
  const id = ctx.s.states[me]?.cabinet?.ministers[m];
  return (
    (id && ctx.s.characters[id]?.name) ||
    (m === "war"
      ? "O ministro da Guerra"
      : m === "navy"
        ? "O ministro da Marinha"
        : "O ministro do Estado")
  );
}

/** the orders the player's troops and ships follow now (seeded from what they are doing) */
export function seedOrders(ctx: Ctx, me: StateId): WarOrders {
  const st = ctx.s.states[me];
  const land: WarOrders["land"] = {};
  for (const [k, v] of landAllocations(ctx).get(me) ?? new Map())
    land[k] = {
      troops: round1(v),
      ...(st.warOrders?.land?.[k]?.own === false ? { own: false } : {}),
    };
  for (const ref of theatersByState(ctx).get(me) ?? [])
    if (ref.t.command[ref.side] === me)
      land[ref.key] = {
        ...(land[ref.key] ?? { troops: 0 }),
        posture: ref.t.posture[ref.side],
      };
  const sea: WarOrders["sea"] = {};
  for (const [z, o] of Object.entries(fleetOrders(ctx, me))) sea[z] = { ...o };
  return { land, sea };
}

/** min-1/min-2: what the ministers propose now */
export function ministersOrders(
  ctx: Ctx,
  me: StateId,
): { orders: WarOrders; ops: WarPlan["ops"] } {
  const refs = theatersByState(ctx).get(me) ?? [];
  const troops = armyMinister(ctx, me, refs);
  const land: WarOrders["land"] = {};
  for (const r of refs) {
    const v = troops.get(r.key) ?? 0;
    land[r.key] = { troops: v };
    if (r.t.command[r.side] === me)
      land[r.key].posture = plannedPosture(ctx, r, v, me);
    const own = ctx.s.states[me].warOrders?.land?.[r.key]?.own;
    if (own === false) land[r.key].own = false;
  }
  const sea = navyMinister(ctx, me);
  return { orders: { land, sea }, ops: plannedLandings(ctx, me, sea) };
}

function plannedPosture(
  ctx: Ctx,
  r: TheaterRef,
  troops: number,
  me: StateId,
): TheaterPosture {
  const mine =
    troops * perThousand(ctx, r.w, me, r.t, r.side) + allyForce(r, me);
  const foe = expectedFoe(ctx, r.w, r.t, r.side);
  if (foe <= 0 || mine > foe * 1.3) return "attack";
  return "hold";
}
function allyForce(r: TheaterRef, me: StateId): number {
  const list = r.side === "att" ? (r.t.last?.att ?? []) : (r.t.last?.def ?? []);
  return list.filter((c) => c.id !== me).reduce((a, c) => a + c.force, 0);
}

/** pla-5: a landing joins the plan when a zone with enemy ports can be ours with the planned ships, and the war needs it
 *  (no land contact, or the enemy's capital or the goal is there) */
function plannedLandings(
  ctx: Ctx,
  me: StateId,
  sea: WarOrders["sea"],
): WarPlan["ops"] {
  const ops: WarPlan["ops"] = [];
  const st = ctx.s.states[me];
  const lift = Math.min(
    transportCapacity(ctx, me),
    st.army.size * ctx.bal.war.landingArmyShare,
  );
  if (lift < 5) return ops;
  for (const wid of sortedIds(ctx.s.wars)) {
    const w = ctx.s.wars[wid];
    const side = warSide(w, me);
    if (!side || w.civil || (w.landings ?? []).some((o) => o.by === me))
      continue;
    const foes = new Set(side === "att" ? w.defenders : w.attackers);
    const touching = w.theaters.some(
      (t) =>
        !t.landing &&
        [...(t.last?.att ?? []), ...(t.last?.def ?? [])].some(
          (c) => c.id === me,
        ),
    );
    const goal = w.goals.find((g) => g.by === me);
    let best: { zone: string; port: string; score: number } | undefined;
    for (const [z, o] of Object.entries(sea)) {
      if (isStraitId(ctx, z)) continue;
      const mine = squadronForce(ctx, me, z, o.ships, "battle");
      if (mine < ctx.bal.naval.dominance * expectedEnemy(ctx, me, z)) continue;
      for (const pid of ctx.content.seaZones[z]?.provinces ?? []) {
        const p = ctx.s.provinces[pid];
        if (
          !p ||
          !isCoastal(ctx, pid) ||
          !foes.has(p.owner) ||
          !foes.has(p.controller)
        )
          continue;
        const region = subregionOf(ctx, pid);
        const capital = [...foes].some(
          (f) =>
            ctx.s.states[f]?.capital &&
            subregionOf(ctx, ctx.s.states[f].capital) === region,
        );
        const isGoal = !!goal?.provinces?.some(
          (g) => subregionOf(ctx, g) === region,
        );
        if (touching && !capital && !isGoal) continue;
        const score = (capital ? 30 : 0) + (isGoal ? 20 : 0) + p.development;
        if (
          !best ||
          score > best.score ||
          (score === best.score && pid < best.port)
        )
          best = { zone: z, port: pid, score };
      }
    }
    if (best)
      ops.push({
        warId: w.id,
        side,
        zone: best.zone,
        port: best.port,
        troops: Math.round(lift),
      });
  }
  return ops;
}

/** com-3: what is wrong with a plan (empty: the engine accepts it) */
export function validatePlan(
  ctx: Ctx,
  me: StateId,
  orders: WarOrders,
  ops: WarPlan["ops"] = [],
): string[] {
  const errs: string[] = [];
  const st = ctx.s.states[me];
  if (!st) return ["Estado inexistente."];
  const refs = new Map(
    (theatersByState(ctx).get(me) ?? []).map((r) => [r.key, r]),
  );
  let troops = 0;
  for (const [k, o] of Object.entries(orders.land ?? {})) {
    const r = refs.get(k);
    if (!r) {
      errs.push(`teatro inexistente ou fora de alcance: ${k}`);
      continue;
    }
    if (!(o.troops >= 0)) errs.push(`tropas inválidas em ${r.t.name}`);
    if (o.troops > theaterCapacity(ctx, r.t, r.side) + 0.5)
      errs.push(
        `${r.t.name} comporta ${Math.round(theaterCapacity(ctx, r.t, r.side))} mil`,
      );
    if (o.posture && r.t.command[r.side] !== me)
      errs.push(
        `a postura em ${r.t.name} é de ${ctx.stateName(r.t.command[r.side])}, que comanda`,
      );
    troops += o.troops;
  }
  const opTroops = ops.reduce((a, o) => a + o.troops, 0);
  if (troops + opTroops > st.army.size + 0.5)
    errs.push(
      `o plano usa ${Math.round(troops + opTroops)} mil e o exército tem ${Math.round(st.army.size)} mil`,
    );
  let ships = 0;
  for (const [z, o] of Object.entries(orders.sea ?? {})) {
    if (seaDistance(ctx, me, z) === undefined)
      errs.push(`${seaName(ctx, z)} está fora do alcance da frota`);
    if (!(o.ships >= 0)) errs.push(`navios inválidos em ${seaName(ctx, z)}`);
    if (o.mission === "bar" && !isStraitId(ctx, z))
      errs.push(`só se barra um estreito, não ${seaName(ctx, z)}`);
    ships += o.ships;
  }
  if (ships > st.navy.ships)
    errs.push(`o plano usa ${ships} navios e a frota tem ${st.navy.ships}`);
  for (const op of ops) {
    const w = ctx.s.wars[op.warId];
    if (!w || warSide(w, me) !== op.side)
      errs.push("operação numa guerra em que você não está");
    else if (!reachZones(ctx, me).has(op.zone))
      errs.push(`${seaName(ctx, op.zone)} está fora do alcance`);
    else if (
      !(ctx.content.seaZones[op.zone]?.provinces ?? []).includes(op.port)
    )
      errs.push(
        `${ctx.provinceName(op.port)} não fica em ${seaName(ctx, op.zone)}`,
      );
  }
  return errs;
}

/** pla-1: the forecast for six months under a plan — rough, from today's ratios */
export function planForecast(
  ctx: Ctx,
  me: StateId,
  orders: WarOrders,
  ops: WarPlan["ops"] = [],
): WarPlan["forecast"] {
  const st = ctx.s.states[me];
  const refs = theatersByState(ctx).get(me) ?? [];
  let delta = 0;
  let mineLoss = 0;
  let theirLoss = 0;
  let risk = "";
  let riskOdds = 1;
  for (const r of refs) {
    const v = orders.land[r.key]?.troops ?? 0;
    const mine = v * perThousand(ctx, r.w, me, r.t, r.side) + allyForce(r, me);
    const foe = expectedFoe(ctx, r.w, r.t, r.side);
    const ratio = foe > 0 ? mine / foe : mine > 0 ? 2 : 1;
    const post = orders.land[r.key]?.posture ?? r.t.posture[r.side];
    if (post === "attack")
      delta += Math.max(-6, Math.min(6, (ratio - 1.12) * 10));
    else if (ratio < 0.9) delta -= Math.min(6, (0.9 - ratio) * 10);
    const fight = post === "attack" || ratio < 0.9;
    if (fight) {
      mineLoss +=
        v *
        (ratio >= 1.12
          ? ctx.bal.war.casualtyWinner
          : ctx.bal.war.casualtyLoser) *
        6;
      const foeT = foe / Math.max(0.05, perThousand(ctx, r.w, me, r.t, r.side));
      theirLoss +=
        foeT *
        (ratio >= 1.12
          ? ctx.bal.war.casualtyLoser
          : ctx.bal.war.casualtyWinner) *
        6;
    }
    const odds = Math.min(0.95, Math.max(0.05, 0.5 + (ratio - 1) * 0.8));
    if (ratio < 0.9 && odds < riskOdds) {
      riskOdds = odds;
      risk = `a linha de ${r.t.name} ceder (${dec1(ratio)}×)`;
    }
  }
  let shipsMine = 0;
  let shipsTheirs = 0;
  for (const [z, o] of Object.entries(orders.sea)) {
    const e = expectedEnemy(ctx, me, z);
    if (e <= 0 || o.mission !== "battle") continue;
    const f = squadronForce(ctx, me, z, o.ships, "battle");
    const odds = battleOdds(ctx, f, e);
    shipsMine +=
      o.ships *
      (odds * ctx.bal.naval.navalLossWinner +
        (1 - odds) * ctx.bal.naval.navalLossLoser);
    const theirShips =
      e / Math.max(0.1, squadronForce(ctx, me, z, 1, "battle"));
    shipsTheirs +=
      theirShips *
      (odds * ctx.bal.naval.navalLossLoser +
        (1 - odds) * ctx.bal.naval.navalLossWinner);
    delta += (odds - 0.5) * 6;
    if (1 - odds > 1 - riskOdds || !risk) {
      if (odds < riskOdds) {
        riskOdds = odds;
        risk = `perder a batalha em ${seaName(ctx, z)} (${Math.round((1 - odds) * 100)}%)`;
      }
    }
  }
  if (ops.length) delta += 4 * ops.length;
  const w = ctx.warsOf(me)[0];
  const score = w ? (warSide(w, me) === "att" ? w.warScore : -w.warScore) : 0;
  const cost =
    Math.round(
      ((st.expenseBreakdown?.exercito ?? 0) +
        (st.expenseBreakdown?.marinha ?? 0)) *
        10,
    ) / 10;
  return {
    score: [score, Math.round(Math.max(-100, Math.min(100, score + delta)))],
    risk: risk || "nenhum teatro em desvantagem",
    casualties: [Math.round(mineLoss), Math.round(theirLoss)],
    ships: [Math.round(shipsMine), Math.round(shipsTheirs)],
    cost: -cost,
  };
}

/** pla-1: the ministers' lines, with the numbers for the ⓘ */
function planLines(ctx: Ctx, me: StateId, orders: WarOrders): WarPlan["lines"] {
  const refs = theatersByState(ctx).get(me) ?? [];
  const now = landAllocations(ctx).get(me) ?? new Map<string, number>();
  const rows = refs.map((r) => {
    const v = orders.land[r.key]?.troops ?? 0;
    const k = perThousand(ctx, r.w, me, r.t, r.side);
    const mine = v * k + allyForce(r, me);
    const foe = expectedFoe(ctx, r.w, r.t, r.side);
    const foeIds = (r.side === "att" ? r.t.last?.def : r.t.last?.att) ?? [];
    const top = [...foeIds].sort((a, b) => b.force - a.force)[0]?.id;
    return {
      r,
      v,
      d: v - (now.get(r.key) ?? 0),
      mine,
      foe,
      ratio: foe > 0 ? mine / foe : 0,
      top,
    };
  });
  const up = [...rows].sort((a, b) => b.d - a.d)[0];
  const hold = rows.find(
    (x) =>
      x !== up &&
      (orders.land[x.r.key]?.posture ?? x.r.t.posture[x.r.side]) === "hold",
  );
  const warName = ministerName(ctx, me, "war");
  let war: string;
  if (!rows.length)
    war = "Não há teatro ao nosso alcance: o exército fica em reserva.";
  else if (up && up.d >= 5)
    war = `Em ${up.r.t.name}, com mais ${Math.round(up.d)} mil chegamos a ${dec1(up.ratio)} vez a força ${up.top ? `de ${ctx.stateName(up.top)}` : "do inimigo"}${hold ? `; em ${hold.r.t.name}, segurar basta` : ""}.`;
  else
    war = `Mantemos as tropas onde estão${hold ? `; em ${hold.r.t.name}, segurar basta` : ""}.`;
  const warInfo = rows
    .map(
      (x) =>
        `${x.r.t.name}: ${Math.round(x.v)} mil, força ${Math.round(x.mine)} contra ${Math.round(x.foe)} (${dec1(x.ratio)}×)`,
    )
    .join("; ");
  const seas = Object.entries(orders.sea).map(([z, o]) => {
    const f = squadronForce(ctx, me, z, o.ships, o.mission);
    const e = expectedEnemy(ctx, me, z);
    return { z, o, f, e, odds: battleOdds(ctx, f, e) };
  });
  const battle = seas
    .filter((x) => x.o.mission === "battle" && x.e > 0)
    .sort((a, b) => b.o.ships - a.o.ships)[0];
  const navy = !seas.length
    ? "A frota fica no porto: não há mar em disputa ao nosso alcance."
    : battle
      ? `Com ${battle.o.ships} navios, a batalha em ${seaName(ctx, battle.z)} fica ${battle.odds >= 0.5 ? "a nosso favor" : "contra nós"} (${Math.round(battle.odds * 100)}%).`
      : "Nenhuma batalha que valha o risco: guardamos a costa e as rotas.";
  const navyInfo = seas
    .map(
      (x) =>
        `${seaName(ctx, x.z)}: ${x.o.ships} navios, força ${Math.round(x.f)} contra ${Math.round(x.e)}`,
    )
    .join("; ");
  return {
    war: `${warName}, Guerra: ${war}`,
    warInfo,
    navy: `${ministerName(ctx, me, "navy")}, Marinha: ${navy}`,
    navyInfo,
  };
}

function makePlan(
  ctx: Ctx,
  me: StateId,
  orders: WarOrders,
  ops: WarPlan["ops"],
  by: WarPlan["by"],
  deadline: number,
): WarPlan {
  return {
    from: ctx.turn,
    until: ctx.turn + 2,
    deadline,
    status: "proposed",
    by,
    orders,
    ops,
    lines: planLines(ctx, me, orders),
    forecast: planForecast(ctx, me, orders, ops),
  };
}

/** pla-3/pla-5: the plan in force — orders, and its landings started (or waiting for their sea) */
function applyPlan(ctx: Ctx, me: StateId, p: WarPlan): void {
  const st = ctx.s.states[me];
  st.warOrders = structuredClone(p.orders);
  for (const op of p.ops) {
    const w = ctx.s.wars[op.warId];
    if (!w || (w.landings ?? []).some((o) => o.by === me)) continue;
    startLanding(ctx, w, {
      side: op.side,
      by: me,
      zone: op.zone,
      port: op.port,
      troops: op.troops,
      until: p.until,
    });
  }
}

/** monthly, after the wars: the quarterly proposal, the first plan of a new war, the deadline */
export function planTick(ctx: Ctx): void {
  const me = ctx.player;
  const st = ctx.s.states[me];
  if (!st || ctx.s.meta.observer) return;
  if (
    !ctx.atWar(me) ||
    !ctx.warsOf(me).some((w) => !w.civil || warSide(w, me))
  ) {
    delete st.warPlan;
    return;
  }
  const auto = ctx.s.settings.autoWar;
  const p = st.warPlan;
  // pla-2: no answer by the deadline — the ministers' proposal stands
  if (p && p.status === "proposed" && ctx.turn >= p.deadline) {
    p.status = "approved";
    // pla-4: the player's changes since the proposal stand, as with "Aprovar plano"
    if (!auto && p.edited && st.warOrders)
      p.orders = structuredClone(st.warOrders);
    if (!auto) applyPlan(ctx, me, p);
    ctx.chronicle(
      "news",
      [me],
      p.edited
        ? `Sem resposta até ${deadlineLabel(ctx, p.deadline)}, vale o plano de guerra com as suas mudanças.`
        : `Sem resposta até ${deadlineLabel(ctx, p.deadline)}, vale o plano de guerra dos ministros.`,
      { plan: p.from },
      1,
    );
  }
  // the player reads this tick's result in the next month: the quarter's plan comes as that quarter opens, with that
  // month to answer ("Plano abr–jun: decida até 30 de abril")
  const next = addMonths(ctx.date, 1).month;
  const quarter = (next - 1) % 3 === 0;
  const fresh = !p || p.until < ctx.turn - 3;
  if (!quarter && !fresh) return;
  if (p && p.from >= ctx.turn) return;
  const { orders, ops } = ministersOrders(ctx, me);
  const plan = makePlan(ctx, me, orders, ops, "ministers", ctx.turn + 1);
  if (!fresh) {
    plan.from = ctx.turn + 1;
    plan.until = ctx.turn + 3;
  }
  st.warPlan = plan;
  if (auto) {
    plan.status = "approved";
    return;
  }
  // a new war: the ministers act at once; the player has the month to change it
  if (fresh) applyPlan(ctx, me, plan);
  ctx.ticker(
    `Plano de guerra para ${quarterLabel(fresh ? ctx.date.month : next)}: decida até ${deadlineLabel(ctx, plan.deadline)}.`,
    undefined,
    2,
  );
}

/** pla-2: "Aprovar plano" */
export function approvePlan(
  ctx: Ctx,
  me: StateId,
): { ok: boolean; text: string } {
  const st = ctx.s.states[me];
  const p = st?.warPlan;
  if (!p) return { ok: false, text: "Não há plano de guerra." };
  // the manual changes made since the proposal are part of what is approved (pla-4)
  if (st.warOrders) p.orders = structuredClone(st.warOrders);
  p.status = "approved";
  applyPlan(ctx, me, p);
  return {
    ok: true,
    text: `Plano aprovado: os ministros executam até ${MONTHS_PT[addMonths(ctx.date, p.until - ctx.turn).month - 1]}.`,
  };
}

/** com-3: "Adotar como plano" — the Commission's proposal, checked by the engine */
export function adoptPlan(
  ctx: Ctx,
  me: StateId,
  orders: WarOrders,
  ops: WarPlan["ops"] = [],
): { ok: boolean; text: string } {
  const errs = validatePlan(ctx, me, orders, ops);
  if (errs.length)
    return { ok: false, text: `O motor recusa o plano: ${errs.join("; ")}.` };
  const st = ctx.s.states[me];
  const plan = makePlan(
    ctx,
    me,
    structuredClone(orders),
    ops,
    "commission",
    st.warPlan?.deadline ?? ctx.turn + 1,
  );
  plan.from = st.warPlan?.from ?? ctx.turn;
  plan.until = st.warPlan?.until ?? ctx.turn + 2;
  st.warPlan = plan;
  if (ctx.s.settings.autoWar) {
    ctx.s.settings.autoWar = false;
  }
  plan.status = "approved";
  applyPlan(ctx, me, plan);
  return { ok: true, text: "Plano da Comissão adotado." };
}

/** the player touches the orders while the ministers run the war alone: they become its orders from now on */
export function takeOrders(ctx: Ctx, me: StateId): WarOrders {
  const st = ctx.s.states[me];
  if (!st.warOrders || ctx.s.settings.autoWar)
    st.warOrders = seedOrders(ctx, me);
  if (st.warPlan?.status === "proposed") st.warPlan.edited = true;
  return st.warOrders;
}

/** a war that just ended leaves no orders behind */
export function pruneOrders(ctx: Ctx, me: StateId, w: War): void {
  const st = ctx.s.states[me];
  if (!st?.warOrders) return;
  for (const k of Object.keys(st.warOrders.land))
    if (k.startsWith(`${w.id}/`)) delete st.warOrders.land[k];
}
