// Views for the war page of spec 0.18.0 (§ 7): Teatros, Mares and Plano — every number the screen shows, from the
// engine's own functions, so the page and the month agree.
import type { StateId, Theater, War, WarSea } from "@mp/shared";
import type { Ctx } from "./ctx";
import {
  landAllocations,
  seaCap,
  theaterCapacity,
  theatersByState,
  underCommand,
  warSide,
} from "./systems/theaters";
import {
  battleOdds,
  fleetOrders,
  isStraitId,
  seaDistance,
  seaName,
  squadronForce,
  zonesOfSea,
} from "./systems/seas";
import { reachZones } from "./systems/naval";
import { deadlineLabel, quarterLabel } from "./systems/warplan";

const dec1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
type Side = "att" | "def";

/** the player and its dependencies: one bloc on the screen ("Sob seu comando") */
function blocOf(ctx: Ctx, me: StateId): Set<StateId> {
  return new Set([
    me,
    ...(ctx.s.states[me]?.vassals ?? []).filter((v) => ctx.exists(v)),
  ]);
}

export function theatersView(ctx: Ctx, w: War, me: StateId) {
  const side = warSide(w, me);
  if (!side) return undefined;
  const foeSide: Side = side === "att" ? "def" : "att";
  const bloc = blocOf(ctx, me);
  const alloc = landAllocations(ctx);
  const st = ctx.s.states[me];
  const refs = theatersByState(ctx).get(me) ?? [];
  const myAlloc = alloc.get(me) ?? new Map<string, number>();
  const usedAll = [...myAlloc.values()].reduce((a, v) => a + v, 0);
  const reserve = Math.max(0, (st?.army.size ?? 0) - usedAll);
  const theaters = w.theaters
    .filter((t) => t.attProvinces.length || t.defProvinces.length)
    .map((t) => {
      const key = `${w.id}/${t.id}`;
      const ref = refs.find((r) => r.key === key);
      const r = t.last;
      const ours = (side === "att" ? r?.att : r?.def) ?? [];
      const theirs = (side === "att" ? r?.def : r?.att) ?? [];
      // this month's troops for the bloc (the allocation, not last month's)
      const blocTroops = [...bloc].reduce(
        (a, x) => a + (alloc.get(x)?.get(key) ?? 0),
        0,
      );
      const myTroops = myAlloc.get(key) ?? 0;
      const usF = ours
        .filter((c) => bloc.has(c.id))
        .reduce((a, c) => a + c.force, 0);
      const allyF = ours
        .filter((c) => !bloc.has(c.id))
        .reduce((a, c) => a + c.force, 0);
      const foeF = theirs.reduce((a, c) => a + c.force, 0);
      const sideF =
        (r?.force[side === "att" ? 0 : 1] ?? usF + allyF) || usF + allyF;
      const enemyF = r?.force[side === "att" ? 1 : 0] ?? foeF;
      const ratio = enemyF > 0 ? sideF / enemyF : sideF > 0 ? 2 : 1;
      const tone = ratio >= 1.3 ? "good" : ratio >= 0.85 ? "warn" : "bad";
      const word =
        ratio >= 1.3
          ? "vantagem"
          : ratio >= 0.85
            ? "equilíbrio"
            : "desvantagem";
      const cmd = t.command[side];
      const iCommand = cmd === me;
      const myC = ours.find((c) => c.id === me);
      const status = (x: StateId, under: boolean) =>
        x === cmd
          ? "lead"
          : ctx.s.states[x]?.overlord === cmd
            ? "forced"
            : under
              ? "given"
              : "own";
      const contingents = ours.map((c) => ({
        id: c.id,
        troops: Math.round(c.troops),
        status: status(c.id, c.under),
      }));
      const meUnder = myC
        ? myC.under
        : underCommand(
            ctx,
            w,
            t,
            side,
            me,
            myTroops,
            ours.find((c) => c.id === cmd)?.troops ?? 0,
          );
      const cap = Math.round(theaterCapacity(ctx, t, side));
      const capLeft = cap - ours.reduce((a, c) => a + c.troops, 0);
      // why "+" is off, in the order the month applies the limits (stateAllocation)
      const lift = ref ? seaCap(ctx, me, ref.how) : 0;
      const blocReserve = [...bloc].reduce(
        (a, x) =>
          a +
          Math.max(
            0,
            (ctx.s.states[x]?.army.size ?? 0) -
              [...(alloc.get(x)?.values() ?? [])].reduce((b, v) => b + v, 0),
          ),
        0,
      );
      const addWhy = !ref
        ? `Suas tropas não alcançam ${t.name}.`
        : reserve < 10
          ? blocReserve - reserve >= 10
            ? `Seu exército inteiro já está nos teatros. Os ${Math.round(blocReserve - reserve)} mil da reserva são das suas dependências: o ministro delas os põe onde elas alcançam.`
            : "Seu exército inteiro já está nos teatros: tire de outro teatro."
          : capLeft < 10
            ? `A linha está cheia: comporta ${cap} mil por lado, somando os aliados.`
            : myTroops + 10 > lift
              ? `Por mar, a frota leva no máximo ${Math.round(lift)} mil para cá.`
              : "";
      // the posture the player ordered shows now; the month applies it (resolveTheater)
      const manual =
        ctx.isPlayer(me) && !ctx.s.settings.autoWar && !ctx.s.meta.observer;
      const ordered =
        iCommand && manual ? st?.warOrders?.land?.[key]?.posture : undefined;
      return {
        id: t.id,
        name: t.name,
        landing: !!t.landing,
        isNew: ctx.turn - t.opened <= 2 && t.opened > w.startTurn,
        closing: (t.idle ?? 0) > 0,
        ratio: Math.round(ratio * 100) / 100,
        ratioText: `${dec1(ratio)}×`,
        tone,
        word,
        force: [Math.round(sideF), Math.round(enemyF)] as [number, number],
        split: {
          us: Math.round(usF),
          ally: Math.round(allyF),
          foe: Math.round(foeF),
        },
        ourFlags: [...ours].sort((a, b) => b.force - a.force).map((c) => c.id),
        foeFlags: [...theirs]
          .sort((a, b) => b.force - a.force)
          .map((c) => c.id),
        blocTroops: Math.round(blocTroops),
        myTroops: Math.round(myTroops),
        reachable: !!ref,
        canAdd: !addWhy,
        addWhy,
        canRemove: myTroops >= 10,
        posture: ordered ?? t.posture[side],
        iCommand,
        commander: cmd,
        myStatus: iCommand
          ? "lead"
          : st?.overlord === cmd
            ? "forced"
            : meUnder
              ? "given"
              : "own",
        unified: r ? r.unified[side === "att" ? 0 : 1] : false,
        cap,
        contingents,
        detail: [
          ...ours.map((c) => ({
            id: c.id,
            troops: Math.round(c.troops),
            quality: c.quality,
            force: c.force,
            side: bloc.has(c.id) ? "us" : "ally",
            status: status(c.id, c.under),
          })),
          ...theirs.map((c) => ({
            id: c.id,
            troops: Math.round(c.troops),
            quality: c.quality,
            force: c.force,
            side: "foe",
            status: "",
          })),
        ],
        winner:
          r?.winner === side ? "us" : r?.winner === foeSide ? "them" : "none",
        occupied: (r?.occupied ?? []).map((p) => ctx.provinceName(p)),
      };
    });
  // the donut: the bloc's men by theater, and the reserve
  const blocArmy = [...bloc].reduce(
    (a, x) => a + (ctx.s.states[x]?.army.size ?? 0),
    0,
  );
  const parts = theaters
    .filter((t) => t.blocTroops > 0)
    .map((t) => ({ id: t.id, name: t.name, troops: t.blocTroops }));
  const blocUsed = parts.reduce((a, p) => a + p.troops, 0);
  // enemies that touch no theater of this war (paz-5: "sem teatro")
  const touching = new Set(
    w.theaters.flatMap((t) =>
      [...(t.last?.att ?? []), ...(t.last?.def ?? [])].map((c) => c.id),
    ),
  );
  const foes = side === "att" ? w.defenders : w.attackers;
  const noTheater = foes.filter((e) => !touching.has(e) && ctx.exists(e));
  const log = (w.theaterLog ?? []).filter((x) => ctx.turn - x.turn <= 3);
  const opened = [...log].reverse().find((x) => x.kind === "open");
  const closed = [...log].reverse().find((x) => x.kind === "close");
  return {
    theaters,
    army: {
      total: Math.round(blocArmy),
      parts,
      reserve: Math.max(0, Math.round(blocArmy - blocUsed)),
      myReserve: Math.round(reserve),
    },
    noTheater,
    alert: {
      opened: opened
        ? {
            id: opened.id,
            name: opened.name,
            turn: opened.turn,
            month: monthOf(ctx, opened.turn),
            troops: Math.round(myAlloc.get(`${w.id}/${opened.id}`) ?? 0),
          }
        : undefined,
      closed: closed
        ? {
            id: closed.id,
            name: closed.name,
            month: monthOf(ctx, closed.turn),
            troops: closed.troops ?? 0,
          }
        : undefined,
    },
  };
}

function monthOf(ctx: Ctx, turn: number): string {
  const MONTHS = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];
  const back = ctx.turn - turn;
  let m = ctx.date.month - 1 - back;
  let y = ctx.date.year;
  while (m < 0) {
    m += 12;
    y--;
  }
  return `${MONTHS[m]} de ${y}`;
}

const MISSION_PT: Record<string, string> = {
  battle: "Buscar batalha",
  block: "Bloquear",
  escort: "Escoltar",
  coast: "Defender a costa",
  bar: "Barrar",
};

export function seasView(ctx: Ctx, w: War, me: StateId) {
  const side = warSide(w, me);
  if (!side) return undefined;
  const bloc = blocOf(ctx, me);
  const st = ctx.s.states[me];
  const orders = fleetOrders(ctx, me);
  const reach = reachZones(ctx, me);
  const home = new Set<string>(
    [...bloc].flatMap((x) => [...ctx.seaZonesOf(x)]),
  );
  const byZone = new Map((w.seas ?? []).map((z) => [z.zone, z]));
  const near = new Set<string>();
  for (const z of byZone.keys())
    if (seaDistance(ctx, me, z) !== undefined) near.add(z);
  for (const z of home) if (reach.has(z)) near.add(z);
  for (const z of Object.keys(orders)) near.add(z);
  const far = [...byZone.keys()].filter(
    (z) =>
      !near.has(z) &&
      byZone.get(z)!.squadrons.some((q) => q.side === side) &&
      byZone.get(z)!.squadrons.some((q) => q.side !== side),
  );
  const row = (id: string, mine: boolean) => {
    const z: WarSea | undefined = byZone.get(id);
    const ours = (z?.squadrons ?? []).filter((q) => q.side === side);
    const theirs = (z?.squadrons ?? []).filter((q) => q.side !== side);
    const usF = ours
      .filter((q) => bloc.has(q.id))
      .reduce((a, q) => a + q.force, 0);
    const allyF = ours
      .filter((q) => !bloc.has(q.id))
      .reduce((a, q) => a + q.force, 0);
    const sideF = z ? z.force[side === "att" ? 0 : 1] : usF + allyF;
    const foeF = z ? z.force[side === "att" ? 1 : 0] : 0;
    const dom = z?.dominance;
    const word =
      dom === side
        ? usF >= allyF
          ? "seu"
          : "de aliado"
        : dom
          ? "inimigo"
          : "disputado";
    const tone =
      dom === side ? (usF >= allyF ? "good" : "ally") : dom ? "bad" : "warn";
    const strait = isStraitId(ctx, id);
    const ownCoast = zonesOfSea(ctx, id).some((x) => home.has(x));
    const enemyPorts = z?.blockaded.length
      ? z.blockaded.map((p) => ctx.provinceName(p))
      : [];
    const effect =
      dom === side
        ? strait
          ? "passagem fechada para o inimigo"
          : enemyPorts.length
            ? `${enemyPorts.slice(0, 2).join(" e ")} ${enemyPorts.length > 1 ? "bloqueadas" : "bloqueada"}; desembarque possível`
            : ownCoast
              ? "costa protegida"
              : "rota aberta; desembarque possível"
        : dom
          ? ownCoast
            ? "podem bloquear e desembarcar na sua costa"
            : strait
              ? "passagem fechada para você"
              : "rota fechada para você"
          : "ninguém bloqueia nem desembarca";
    const myShips = orders[id]?.ships ?? 0;
    const mission = orders[id]?.mission;
    const odds =
      mission === "battle" && foeF > 0
        ? Math.round(battleOdds(ctx, sideF, foeF) * 100)
        : undefined;
    const ships = (list: typeof ours) => list.reduce((a, q) => a + q.ships, 0);
    const avgQ = (list: typeof ours) => {
      const n = ships(list);
      return n
        ? Math.round(list.reduce((a, q) => a + q.quality * q.ships, 0) / n)
        : 0;
    };
    const lead =
      [...ours].sort((a, b) => b.force - a.force)[0]?.id ??
      (myShips ? me : undefined);
    return {
      id,
      name: seaName(ctx, id),
      strait,
      word,
      tone,
      force: [Math.round(sideF), Math.round(foeF)] as [number, number],
      split: {
        us: Math.round(usF),
        ally: Math.round(allyF),
        foe: Math.round(foeF),
      },
      ships: [ships(ours), ships(theirs)] as [number, number],
      quality: [avgQ(ours), avgQ(theirs)] as [number, number],
      ourFlags: [...ours].sort((a, b) => b.force - a.force).map((q) => q.id),
      foeFlags: [...theirs].sort((a, b) => b.force - a.force).map((q) => q.id),
      myShips,
      mission,
      missions: strait
        ? ["bar", "battle"]
        : ["battle", "block", "escort", "coast"],
      effect,
      odds,
      battle: z?.battle
        ? {
            won: z.battle.winner === side,
            lost: z.battle.lost[side === "att" ? 0 : 1],
            sunk: z.battle.lost[side === "att" ? 1 : 0],
          }
        : undefined,
      commander: lead,
      reachable: mine,
      perShip: Math.round(squadronForce(ctx, me, id, 1, "battle") * 100) / 100,
      detail: [...ours, ...theirs].map((q) => ({
        id: q.id,
        ships: q.ships,
        quality: q.quality,
        force: q.force,
        side: q.side === side ? (bloc.has(q.id) ? "us" : "ally") : "foe",
        mission: MISSION_PT[q.mission],
      })),
    };
  };
  const nearRows = [...near]
    .sort(
      (a, b) =>
        Number(zonesOfSea(ctx, b).some((x) => home.has(x))) -
          Number(zonesOfSea(ctx, a).some((x) => home.has(x))) ||
        (reach.get(a) ?? 0) - (reach.get(b) ?? 0) ||
        (a < b ? -1 : 1),
    )
    .map((z) => row(z, true));
  const farRows = far.sort().map((z) => row(z, false));
  const total = st?.navy.ships ?? 0;
  const used = Object.values(orders).reduce((a, o) => a + o.ships, 0);
  return {
    near: nearRows,
    far: farRows,
    fleet: {
      total,
      quality: Math.round(st?.navy.quality ?? 0),
      parts: Object.entries(orders)
        .filter(([, o]) => o.ships > 0)
        .map(([z, o]) => ({ id: z, name: seaName(ctx, z), ships: o.ships })),
      port: Math.max(0, total - used),
    },
    missionPt: MISSION_PT,
  };
}

const POSTURE_PT: Record<string, string> = {
  attack: "atacar",
  hold: "segurar",
  support: "apoiar",
};

export function planView(ctx: Ctx, w: War, me: StateId) {
  const st = ctx.s.states[me];
  const p = st?.warPlan;
  const side = warSide(w, me);
  if (!side) return undefined;
  const now = landAllocations(ctx).get(me) ?? new Map<string, number>();
  const fleetNow = fleetOrders(ctx, me);
  const theaters = w.theaters.filter(
    (t) => t.attProvinces.length || t.defProvinces.length,
  );
  const land = theaters.map((t: Theater) => {
    const key = `${w.id}/${t.id}`;
    const o = p?.orders.land[key];
    return {
      id: t.id,
      name: t.name,
      now: Math.round(now.get(key) ?? 0),
      plan: Math.round(o?.troops ?? now.get(key) ?? 0),
      posture: POSTURE_PT[o?.posture ?? t.posture[side]] ?? "",
      commands: t.command[side] === me,
    };
  });
  const army = st?.army.size ?? 0;
  const nowUsed = [...now.values()].reduce((a, v) => a + v, 0);
  const planUsed = p
    ? Object.values(p.orders.land).reduce((a, o) => a + o.troops, 0)
    : nowUsed;
  const zones = new Set([
    ...Object.keys(fleetNow),
    ...Object.keys(p?.orders.sea ?? {}),
  ]);
  const sea = [...zones]
    .sort()
    .map((z) => ({
      id: z,
      name: seaName(ctx, z),
      now: fleetNow[z]?.ships ?? 0,
      plan: p?.orders.sea[z]?.ships ?? 0,
      mission:
        MISSION_PT[(p?.orders.sea[z] ?? fleetNow[z])?.mission ?? ""] ?? "",
    }));
  const ships = st?.navy.ships ?? 0;
  const goal = w.goals.find((g) =>
    (side === "att" ? w.attackers : w.defenders).includes(g.by),
  );
  return {
    status: p?.status ?? null,
    by: p?.by,
    quarter: p
      ? quarterLabel(
          ((ctx.date.month - 1 - (ctx.turn - p.from) + 120) % 12) + 1,
        )
      : quarterLabel(ctx.date.month),
    deadline: p ? deadlineLabel(ctx, p.deadline) : "",
    pending: p?.status === "proposed",
    auto: ctx.s.settings.autoWar,
    objective: goal
      ? goalText(ctx, w, goal)
      : "Sem objetivo declarado: a paz que o placar permitir.",
    land,
    reserve: {
      now: Math.max(0, Math.round(army - nowUsed)),
      plan: Math.max(0, Math.round(army - planUsed)),
    },
    sea,
    port: {
      now: Math.max(
        0,
        ships - Object.values(fleetNow).reduce((a, o) => a + o.ships, 0),
      ),
      plan: Math.max(
        0,
        ships -
          Object.values(p?.orders.sea ?? {}).reduce((a, o) => a + o.ships, 0),
      ),
    },
    lines: p?.lines,
    ops: (p?.ops ?? []).map((o) => ({
      port: ctx.provinceName(o.port),
      zone: seaName(ctx, o.zone),
      troops: o.troops,
      started: (ctx.s.wars[o.warId]?.landings ?? []).some(
        (l) => l.port === o.port && !l.waiting,
      ),
    })),
    forecast: p?.forecast,
    ministers: {
      war: ministerOf(ctx, me, "war"),
      navy: ministerOf(ctx, me, "navy"),
      foreign: ministerOf(ctx, me, "foreign"),
    },
  };
}

function ministerOf(ctx: Ctx, me: StateId, m: "war" | "navy" | "foreign") {
  const id = ctx.s.states[me]?.cabinet?.ministers[m];
  const c = id ? ctx.s.characters[id] : undefined;
  return c ? { id: c.id, name: c.name } : undefined;
}

function goalText(ctx: Ctx, w: War, g: War["goals"][number]): string {
  switch (g.kind) {
    case "conquer":
      return g.provinces?.length
        ? `Conquistar ${g.provinces
            .map((p) => ctx.provinceName(p))
            .slice(0, 3)
            .join(", ")}${g.provinces.length > 3 ? " e outras" : ""}.`
        : `Conquistar terras de ${ctx.stateName(g.target)}.`;
    case "humiliate":
      return `Humilhar ${ctx.stateName(g.target)}.`;
    case "vassalize":
      return `Fazer de ${ctx.stateName(g.target)} um vassalo.`;
    case "liberate":
      return `Libertar ${g.nation ?? "uma nação"} de ${ctx.stateName(g.target)}.`;
    default:
      return `Vencer ${ctx.stateName(g.target)}.`;
  }
}

/** map: the contact lines of every war (the red seam between the two sides) */
export function contactLines(ctx: Ctx): { a: string; b: string }[] {
  const out: { a: string; b: string }[] = [];
  for (const wid of Object.keys(ctx.s.wars).sort()) {
    for (const t of ctx.s.wars[wid].theaters ?? []) {
      const def = new Set(t.defProvinces);
      for (const a of t.attProvinces)
        for (const b of ctx.adjacency(a)) if (def.has(b)) out.push({ a, b });
    }
  }
  return out;
}
