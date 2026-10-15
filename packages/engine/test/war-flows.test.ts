// Spec 0.5.0 § 1 (war and peace flows): fronts, forecast, the player's demand deadline, yielding later, the rebels'
// table, ultimatums and interventions, losing with consequences, the call to arms, the goal at the peace table,
// white peace and exhaustion, mobilization, postures, and the loser's offer.
import { callAlly } from "../src/systems/allies";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, beforeAll, afterAll } from "vitest";
import type { GameState, PeaceTerm, StateId } from "@mp/shared";
import {
  Ctx,
  GameHost,
  POSTURE_FX,
  addTreaty,
  canHold,
  evaluatePeaceProposal,
  exhaustionTerms,
  landAllocations,
  theaterCapacity,
  theatersByState,
  hashState,
  interestedPowers,
  joinWar,
  offerOptions,
  peaceOptions,
  replay,
  setBalanceOverride,
  sidePower,
  startCivilWar,
  startPlay,
  startWar,
  stepInPlace,
  warAttention,
  warsView,
  playsView,
} from "../src/index";

const run = (s: GameState, n: number) => {
  for (let i = 0; i < n; i++) stepInPlace(s);
};
const host = (player: StateId, seed = `wf-${player}`) => {
  const h = new GameHost();
  h.newGame({ seed, playerState: player });
  return h;
};

afterEach(() => setBalanceOverride({}));

describe("tea-5 troops per theater (spec 0.18.0)", () => {
  it("an order sets a theater's troops; the theaters it does not name keep the minister's share from the reserve", () => {
    const h = host("PRU");
    h.state.settings.autoWar = false;
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "PRU",
      "AUS",
      { kind: "conquer", by: "PRU", target: "AUS" },
      "core",
      true,
    );
    joinWar(ctx, w.id, "RUS", "def");
    const refs = theatersByState(new Ctx(h.state)).get("PRU") ?? [];
    expect(refs.length).toBeGreaterThanOrEqual(1);
    const t = refs[0].t;
    expect(
      h.act({ type: "war.troops", warId: w.id, theater: t.id, troops: 40 }).ok,
    ).toBe(true);
    const a = landAllocations(new Ctx(h.state)).get("PRU")!;
    expect(a.get(`${w.id}/${t.id}`)).toBeCloseTo(
      Math.min(
        h.state.states.PRU.warOrders!.land[`${w.id}/${t.id}`].troops,
        theaterCapacity(new Ctx(h.state), t, "att"),
      ),
      0,
    );
    const used = [...a.values()].reduce((x, y) => x + y, 0);
    expect(used).toBeLessThanOrEqual(h.state.states.PRU.army.size + 0.5);
    // the view shows the same troops
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.war!.theaters.theaters.find((x) => x.id === t.id)!.myTroops).toBe(
      Math.round(a.get(`${w.id}/${t.id}`)!),
    );
    // the commander's posture shows as soon as it is ordered; a blocked "+" says why
    if (t.command.att === "PRU") {
      expect(
        h.act({
          type: "war.troops",
          warId: w.id,
          theater: t.id,
          posture: "support",
        }).ok,
      ).toBe(true);
      const tv = warsView(h.state)
        .find((x) => x.id === w.id)!
        .war!.theaters.theaters.find((x) => x.id === t.id)!;
      expect(tv.posture).toBe("support");
      expect(tv.canAdd).toBe(!tv.addWhy);
    }
    h.act({ type: "war.troops", warId: w.id, theater: t.id, troops: 99999 });
    const full = warsView(h.state)
      .find((x) => x.id === w.id)!
      .war!.theaters.theaters.find((x) => x.id === t.id)!;
    expect(full.canAdd).toBe(false);
    expect(full.addWhy).not.toBe("");
  });

  it("the posture is the commander's: a theater commanded by someone else refuses it", () => {
    const h = host("SAR");
    h.state.settings.autoWar = false;
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "FRA",
      "AUS",
      { kind: "conquer", by: "FRA", target: "AUS" },
      "core",
      true,
    );
    joinWar(ctx, w.id, "SAR", "att");
    const t = w.theaters.find((x) => x.command.att !== "SAR");
    if (!t) return;
    expect(
      h.act({ type: "war.troops", warId: w.id, theater: t.id, posture: "hold" })
        .ok,
    ).toBe(false);
  });
});

describe("war-2 forecast", () => {
  it("a congress guarantor of the target shows, with its congress", () => {
    const h = host("PRU");
    h.state.diplomacy.guarantees = [
      {
        id: "g-test",
        congress: "c-test",
        city: "Londres",
        area: "europe",
        parties: ["DEN"],
        bound: ["PRU", "DEN"],
        guarantors: ["GBR"],
        until: h.state.meta.turn + 120,
      },
    ];
    const f = h.warForecast("DEN")!;
    const gbr = f.defender.find((x) => x.id === "GBR");
    expect(gbr?.why).toMatch(/Congresso de Londres/);
    expect(
      f.cost.surprise.parts.some((p) =>
        /garantia do Congresso de Londres/.test(p.label),
      ),
    ).toBe(true);
  });

  it("a power that only comes because the declaration pushes the infamy past balanceInfamy is listed", () => {
    for (const [me, target] of [
      ["PRU", "DEN"],
      ["FRA", "SAR"],
      ["RUS", "OTT"],
      ["AUS", "SAR"],
      ["PRU", "HAN"],
    ] as const) {
      const h = host(me, `wf2-${me}`);
      const ctx = new Ctx(h.state);
      if (!ctx.exists(target)) continue;
      h.state.states[me].infamy = ctx.bal.war.balanceInfamy - 1;
      const f = h.warForecast(target)!;
      const pushed = f.defender.filter((x) =>
        /sua infâmia passaria/.test(x.why),
      );
      if (!pushed.length) continue;
      // and the engine agrees: with the infamy after the declaration it is an interested power, before it is not
      const before = interestedPowers(ctx, me, target);
      h.state.states[me].infamy =
        ctx.bal.war.balanceInfamy -
        1 +
        f.cost.surprise.parts
          .filter((p) => !p.label.startsWith("rompe a garantia"))
          .reduce((t, p) => t + p.value, 0);
      const after = interestedPowers(new Ctx(h.state), me, target);
      for (const x of pushed) {
        expect(before).not.toContain(x.id);
        expect(after).toContain(x.id);
      }
      return;
    }
    throw new Error(
      "no scenario where the declaration itself draws a power in",
    );
  });

  it('the infamy shown for "Atacar sem aviso" is the infamy charged', () => {
    for (const [me, target] of [
      ["PRU", "DEN"],
      ["ESP", "POR"],
      ["FRA", "SAR"],
    ] as const) {
      const h = host(me, `wf3-${me}`);
      h.state.states[me].infamy = 0;
      const f = h.warForecast(target)!;
      expect(f.cost.surprise.total).toBe(
        f.cost.surprise.parts.reduce((t, p) => t + p.value, 0),
      );
      const r = h.act({
        type: "war.declare",
        target,
        goal: { kind: "conquer", by: me, target },
      });
      if (!r.ok) continue;
      expect(Math.round(h.state.states[me].infamy)).toBe(
        Math.min(100, f.cost.surprise.total),
      );
      expect(f.cost.prestige).toBe(f.cb.has ? 0 : 5);
    }
  });
});

/** a demand by the player whose odds sit between the two thresholds, with no protector to mediate */
function playerDemand(player: StateId, target: StateId) {
  const h = host(player, `wf-play-${player}`);
  const r = h.act({
    type: "play.start",
    target,
    goal: { kind: "humiliate", by: player, target },
  });
  expect(r.ok).toBe(true);
  const play = h.state.diplomacy.plays!.find(
    (p) => p.by === player && p.target === target,
  )!;
  expect(play.status).toBe("open");
  play.protector = undefined;
  const ratio = sidePower(new Ctx(h.state), play).ratio;
  setBalanceOverride({
    features: { crises: false },
    plays: { backDownRatio: ratio / 3, yieldRatio: ratio * 3 },
  });
  play.deadlineTurn = h.state.meta.turn;
  return { h, play };
}

describe("war-3 the deadline of the player’s demand", () => {
  // the single deadline of 0.9.2, kept behind the crises switch (spec 0.10.0 § 9.1); the ladder: crises-0100.test.ts
  beforeAll(() => setBalanceOverride({ features: { crises: false } }));
  afterAll(() => setBalanceOverride({}));
  it("at the deadline the player is asked; no war starts without a choice", () => {
    const { h, play } = playerDemand("ESP", "POR");
    run(h.state, 1);
    expect(
      h.state.pendingEvents.some(
        (p) =>
          p.event.id === "system.play_deadline" &&
          p.event.anchors[0] === play.id,
      ),
    ).toBe(true);
    expect(play.status).toBe("open");
    expect(new Ctx(h.state).atWarWith("ESP", "POR")).toBe(false);
    const v = playsView(h.state).find((p) => p.id === play.id)!;
    expect(v.thresholds.yieldRatio).toBeGreaterThan(v.thresholds.backDownRatio);
    expect(v.awaiting).toBe(true);
  });

  it("left to expire: no war, prestige falls, the chronicle says it was decided by omission", () => {
    const { h, play } = playerDemand("ESP", "POR");
    const prestige = h.state.states.ESP.prestige;
    run(h.state, 5);
    expect(play.status).toBe("backed_down");
    expect(new Ctx(h.state).atWarWith("ESP", "POR")).toBe(false);
    expect(h.state.states.ESP.prestige).toBeLessThan(prestige);
    expect(
      h.state.chronicle.some((e) => e.text.includes("decidido por omissão")),
    ).toBe(true);
  });

  it('a veto that came up during the deadline makes "Ir à guerra" fail with the reason', () => {
    const { h, play } = playerDemand("ESP", "POR");
    run(h.state, 1);
    const pe = h.state.pendingEvents.find(
      (p) => p.event.id === "system.play_deadline",
    )!;
    h.state.states.ESP.reforms.foreign_policy = 0;
    if (!h.state.states.ESP.politics) return;
    const r = h.act({ type: "event.choose", uid: pe.uid, choiceId: "war" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/neutralidade/);
    expect(play.status).toBe("open");
    // "Recuar" still works, and it is an answer, not an omission
    expect(
      h.act({ type: "event.choose", uid: pe.uid, choiceId: "back" }).ok,
    ).toBe(true);
    expect(play.status).toBe("backed_down");
    expect(
      h.state.chronicle.some((e) => e.text.includes("decidido por omissão")),
    ).toBe(false);
  });

  it('"Ir à guerra" chosen: the war starts with the sides formed', () => {
    const { h, play } = playerDemand("ESP", "POR");
    run(h.state, 1);
    const pe = h.state.pendingEvents.find(
      (p) => p.event.id === "system.play_deadline",
    )!;
    expect(
      h.act({ type: "event.choose", uid: pe.uid, choiceId: "war" }).ok,
    ).toBe(true);
    expect(play.status).toBe("war");
    expect(new Ctx(h.state).atWarWith("ESP", "POR")).toBe(true);
  });
});

describe("war-4 / dip-11 the target can yield later", () => {
  function demandOnPlayer() {
    const h = host("POR", "wf-yield");
    const ctx = new Ctx(h.state);
    const play = startPlay(ctx, "ESP", "POR", {
      kind: "humiliate",
      by: "ESP",
      target: "POR",
    })!;
    expect(play).toBeTruthy();
    if (play.status !== "open") throw new Error("target yielded at once");
    // resist first
    const pe = h.state.pendingEvents.find(
      (p) => p.event.id === "system.play_demand",
    )!;
    h.act({ type: "event.choose", uid: pe.uid, choiceId: "resist" });
    return { h, play };
  }

  it('after resisting, "Ceder agora" ends the demand yielding, with no war', () => {
    const { h, play } = demandOnPlayer();
    const v = playsView(h.state).find((p) => p.id === play.id)!;
    expect(v.iAmTarget).toBe(true);
    expect(v.resisted).toBe(true);
    expect(v.concede!.losses.join(" ")).toMatch(/prestígio/);
    expect(h.act({ type: "play.concede", playId: play.id }).ok).toBe(true);
    expect(play.status).toBe("conceded");
    expect(new Ctx(h.state).atWarWith("ESP", "POR")).toBe(false);
  });

  it('"Oferecer indenização" below the threshold settles it with the payment; above, it is refused with the reason', () => {
    const { h, play } = demandOnPlayer();
    h.state.states.POR.treasury = 500;
    const ratio = sidePower(new Ctx(h.state), play).ratio;
    setBalanceOverride({ warFlow: { compromiseRatio: ratio / 2 } });
    let v = playsView(h.state).find((p) => p.id === play.id)!;
    expect(v.compromise!.ok).toBe(false);
    expect(v.compromise!.reason).toMatch(/só aceita um meio-termo/);
    const no = h.act({ type: "play.concede", playId: play.id, partial: true });
    expect(no.ok).toBe(false);
    expect(play.status).toBe("open");
    setBalanceOverride({ warFlow: { compromiseRatio: ratio * 2 } });
    v = playsView(h.state).find((p) => p.id === play.id)!;
    expect(v.compromise!.ok).toBe(true);
    const before = h.state.states.POR.treasury;
    expect(
      h.act({ type: "play.concede", playId: play.id, partial: true }).ok,
    ).toBe(true);
    expect(play.status).toBe("compromise");
    expect(h.state.states.POR.treasury).toBeLessThan(before);
  });
});

describe("war-5 civil war with its own table", () => {
  function civil(
    player: StateId,
    movement: Partial<import("@mp/shared").Movement>,
  ) {
    const h = host(player, `wf-civil-${player}-${movement.goal}`);
    const ctx = new Ctx(h.state);
    const id = `${player}.test_${movement.goal}`;
    const provs = ctx
      .provincesOf(player)
      .filter((p) => p !== h.state.states[player].capital)
      .slice(0, 3);
    h.state.movements[id] = {
      id,
      state: player,
      name: "Rebeldes de teste",
      kind: "liberal",
      goal: "reform",
      strength: 60,
      radicalism: 50,
      supportProvinces: provs,
      ...movement,
    } as never;
    h.state.states[player].movements.push(id);
    const w = startCivilWar(ctx, player, id)!;
    expect(w).toBeTruthy();
    return { h, w, id };
  }

  it('a liberal movement: "Conceder" applies the law it asks, ends the war and puts the movement in truce', () => {
    const { h, w, id } = civil("AUS", { kind: "liberal", goal: "reform" });
    w.warScore = 0;
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.flow.civilTalks?.concede.blocked).toBeNull();
    expect(v.flow.civilTalks?.rules.join(" ")).toMatch(/30 meses/);
    const r = h.act({ type: "civil.talks", warId: w.id, option: "concede" });
    expect(r.ok).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
    const st = h.state.states.AUS;
    expect(st.reforms.constitution ?? 0).toBeGreaterThanOrEqual(2);
    expect(st.reforms.press_freedom ?? 0).toBeGreaterThanOrEqual(2);
    expect(h.state.movements[id].cooldown ?? 0).toBeGreaterThan(0);
  });

  it('separatists: "Reconhecer a independência" creates the state with the movement’s provinces', () => {
    const h0 = host("AUS", "wf-sep-probe");
    const ctx0 = new Ctx(h0.state);
    const prim = h0.state.states.AUS.primaryCulture;
    const pid = ctx0
      .provincesOf("AUS")
      .find(
        (p) =>
          p !== h0.state.states.AUS.capital &&
          Object.entries(h0.state.provinces[p].cultures).some(
            ([c, x]) => c !== prim && x >= 0.5,
          ),
      )!;
    const culture = Object.entries(h0.state.provinces[pid].cultures).find(
      ([c, x]) => c !== prim && x >= 0.5,
    )![0];
    const support = ctx0
      .provincesOf("AUS")
      .filter(
        (p) =>
          p !== h0.state.states.AUS.capital &&
          (h0.state.provinces[p].cultures[culture] ?? 0) >= 0.5,
      )
      .slice(0, 4);
    const { h, w } = civil("AUS", {
      kind: "separatist",
      goal: "independence",
      culture,
      supportProvinces: support,
    });
    w.warScore = 0;
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.flow.civilTalks?.independence.blocked).toBeNull();
    expect(v.flow.civilTalks?.concede.blocked).toMatch(/independência/);
    const r = h.act({
      type: "civil.talks",
      warId: w.id,
      option: "independence",
    });
    expect(r.ok).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
    const owners = new Set(support.map((p) => h.state.provinces[p].owner));
    expect(owners.has("AUS")).toBe(false);
    for (const o of owners) expect(new Ctx(h.state).exists(o)).toBe(true);
  });

  it("with the rebels winning beyond the limit, the table is closed with the reason", () => {
    const { h, w } = civil("AUS", { kind: "liberal", goal: "reform" });
    w.warScore = 30;
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.flow.civilTalks?.blocked).toMatch(/só negociam/);
    const r = h.act({ type: "civil.talks", warId: w.id, option: "amnesty" });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/só negociam/);
    // the independence button is only for separatists
    expect(v.flow.civilTalks?.independence.blocked).toMatch(/separatistas/);
  });

  it("amnesty ends the war: movement −15, legitimacy −5", () => {
    const { h, w, id } = civil("AUS", { kind: "liberal", goal: "reform" });
    w.warScore = 0;
    const leg = h.state.states.AUS.legitimacy;
    const str = h.state.movements[id].strength;
    expect(
      h.act({ type: "civil.talks", warId: w.id, option: "amnesty" }).ok,
    ).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
    expect(h.state.states.AUS.legitimacy).toBeCloseTo(Math.max(0, leg - 5), 5);
    expect(h.state.movements[id].strength).toBeLessThanOrEqual(
      str - 15 + 0.001,
    );
  });
});

describe("war-6 ultimatum and intervention", () => {
  /** PRU attacks DEN; GBR has a stake in DEN and comes surely if it comes at all */
  function setup(seed: string) {
    const h = host("PRU", seed);
    const G = h.state.states.GBR;
    G.strategy = {
      expand: 0,
      industrialize: 0,
      reform: 0,
      align: ["DEN"],
      contain: [],
      riskTolerance: 2,
      ...(G.strategy
        ? {
            expand: G.strategy.expand,
            industrialize: G.strategy.industrialize,
            reform: G.strategy.reform,
          }
        : {}),
    };
    G.strategy.align = ["DEN"];
    G.strategy.riskTolerance = 2;
    const ctx = new Ctx(h.state);
    ctx.setRelation("GBR", "DEN", 50);
    ctx.setRelation("GBR", "PRU", 0);
    h.state.diplomacy.treaties = h.state.diplomacy.treaties.filter(
      (t) =>
        !(
          t.members.includes("GBR") &&
          (t.members.includes("PRU") || t.type === "alliance")
        ),
    );
    const r = h.act({
      type: "war.declare",
      target: "DEN",
      goal: { kind: "conquer", by: "PRU", target: "DEN" },
    });
    expect(r.ok).toBe(true);
    const w = Object.values(h.state.wars).find(
      (x) => x.attackers.includes("PRU") && x.defenders.includes("DEN"),
    )!;
    return { h, w };
  }

  it("a war of the player that draws a great power: the ultimatum comes first; it does not join before the deadline, and joins at it", () => {
    const { h, w } = setup("wf-ult");
    expect(w.ultimatums?.some((u) => u.by === "GBR")).toBe(true);
    expect(w.defenders).not.toContain("GBR");
    expect(
      h.state.pendingEvents.some((p) => p.event.id === "system.war_ultimatum"),
    ).toBe(true);
    expect(
      warAttention(new Ctx(h.state), "PRU").some((a) =>
        a.key.startsWith("ultimatum:"),
      ),
    ).toBe(true);
    run(h.state, 2);
    expect(h.state.wars[w.id]?.defenders ?? []).not.toContain("GBR");
    run(h.state, 2);
    if (h.state.wars[w.id])
      expect(h.state.wars[w.id].defenders).toContain("GBR");
  });

  it("peace within the deadline keeps the power out", () => {
    const { h, w } = setup("wf-ult-peace");
    w.warScore = 0;
    expect(
      h.act({
        type: "peace.propose",
        warId: w.id,
        terms: [{ kind: "white_peace" }],
      }).ok,
    ).toBe(true);
    run(h.state, 4);
    expect(new Ctx(h.state).atWarWith("GBR", "PRU")).toBe(false);
  });

  it('"Intervir" puts the player on the chosen side with the infamy charged; with no interest it is refused with the reason', () => {
    const h = host("FRA", "wf-int");
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "AUS",
      "SAR",
      { kind: "conquer", by: "AUS", target: "SAR" },
      "core",
      true,
    );
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    const opt = v.flow.intervene!.find((o) => o.side === "def");
    expect(opt).toBeTruthy();
    const infamy = h.state.states.FRA.infamy;
    const r = h.act({ type: "war.intervene", war: w.id, side: "def" });
    if (opt!.blocked) {
      expect(r.ok).toBe(false);
      return;
    }
    expect(r.ok).toBe(true);
    expect(h.state.wars[w.id].defenders).toContain("FRA");
    expect(h.state.states.FRA.infamy).toBeCloseTo(Math.min(100, infamy + 8), 5);
    expect(new Ctx(h.state).relation("FRA", "AUS")).toBeLessThan(0);
    // far away, no interest: refused, with the reason
    for (const far of ["POR", "SWE", "GRE", "NAP", "BAV"]) {
      const h2 = host(far, `wf-far-${far}`);
      const c2 = new Ctx(h2.state);
      if (!c2.exists(far)) continue;
      for (const [a, d] of [
        ["RUS", "PER"],
        ["GBR", "CHI"],
        ["RUS", "OTT"],
        ["USA", "MEX"],
      ] as const) {
        if (!c2.exists(a) || !c2.exists(d)) continue;
        const w2 = startWar(
          c2,
          a,
          d,
          { kind: "conquer", by: a, target: d },
          "core",
          true,
        );
        const o2 = warsView(h2.state)
          .find((x) => x.id === w2.id)
          ?.flow.intervene?.find((o) => /Sem interesse/.test(o.blocked ?? ""));
        if (!o2) continue;
        const r2 = h2.act({ type: "war.intervene", war: w2.id, side: o2.side });
        expect(r2.ok).toBe(false);
        expect(r2.text).toMatch(/Sem interesse/);
        return;
      }
    }
  });

  it('"Apoiar a revolta" enters someone else’s civil war on the rebels’ side', () => {
    const h = host("RUS", "wf-backrevolt");
    const ctx = new Ctx(h.state);
    const id = "OTT.test_rising";
    const provs = ctx
      .provincesOf("OTT")
      .filter((p) => p !== h.state.states.OTT.capital)
      .slice(0, 3);
    h.state.movements[id] = {
      id,
      state: "OTT",
      name: "Rebeldes",
      kind: "liberal",
      goal: "reform",
      strength: 60,
      radicalism: 50,
      supportProvinces: provs,
    } as never;
    h.state.states.OTT.movements.push(id);
    const w = startCivilWar(ctx, "OTT", id)!;
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    const o = v.flow.intervene!.find((x) => x.side === "att")!;
    expect(o.leaderName).toBe("a revolta");
    if (o.blocked) return;
    expect(h.act({ type: "war.intervene", war: w.id, side: "att" }).ok).toBe(
      true,
    );
    expect(h.state.wars[w.id].attackers).toContain("RUS");
  });
});

describe("war-7 losing has consequences", () => {
  it("refusing a letter while losing by 45 costs stability and exhaustion", () => {
    const h = host("DEN", "wf-refuse");
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "PRU",
      "DEN",
      { kind: "conquer", by: "PRU", target: "DEN" },
      "core",
      true,
    );
    w.warScore = 45;
    h.state.diplomacy.incoming.push({
      id: "msg-test",
      from: "PRU",
      to: "DEN",
      action: "propose_peace",
      turn: h.state.meta.turn,
      expiresTurn: h.state.meta.turn + 3,
      text: "x",
      params: { war: w.id, terms: [{ kind: "indemnity" }], winner: "att" },
    });
    const st = h.state.states.DEN;
    const [stab, ex] = [st.stability, st.warExhaustion];
    const r = h.act({
      type: "diplo.reply",
      messageId: "msg-test",
      accept: false,
    });
    expect(r.ok).toBe(true);
    expect(st.stability).toBeCloseTo(stab - 3, 5);
    expect(st.warExhaustion).toBeCloseTo(Math.min(100, ex + 4), 5);
  });

  it("capital occupied and losing by 60: the capitulation event; left to expire, the peace is signed", () => {
    const h = host("DEN", "wf-capitulate");
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "PRU",
      "DEN",
      { kind: "conquer", by: "PRU", target: "DEN" },
      "core",
      true,
    );
    // 13 months old: no peace congress of the neutrals falls on these months (they mediate at 2, 12, 24…)
    w.startTurn = h.state.meta.turn - 13;
    h.state.states.DEN.army.size = 1;
    for (const p of ctx.provincesOf("DEN"))
      h.state.provinces[p].controller = "PRU";
    let seen = false;
    for (let i = 0; i < 8 && h.state.wars[w.id]; i++) {
      // no mediation congress on this war: the capitulation is what is under test (seeds shift with each version)
      h.state.diplomacy.congresses = h.state.diplomacy.congresses.filter(
        (c) => c.warId !== w.id,
      );
      run(h.state, 1);
      if (
        h.state.pendingEvents.some((p) => p.event.id === "system.capitulation")
      )
        seen = true;
    }
    expect(seen).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
    // spec 0.18.0: Denmark's bloc signed with Prussia (the peace names the enemy that capitulated)
    const peace = h.state.chronicle
      .filter(
        (e) =>
          e.kind === "war.peace" && (e.data as { war?: string }).war === w.id,
      )
      .at(-1)!;
    expect((peace.data as { enemy?: string }).enemy).toBe("DEN");
  });

  it("a 72-month war with a score of 35 ends with terms, not a white peace", () => {
    const h = host("FRA", "wf-72");
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "AUS",
      "SAR",
      { kind: "conquer", by: "AUS", target: "SAR" },
      "core",
      true,
    );
    for (const p of ctx
      .provincesOf("SAR")
      .filter((x) => x !== h.state.states.SAR.capital)
      .slice(0, 2))
      h.state.provinces[p].controller = "AUS";
    w.warScore = 35;
    const t = exhaustionTerms(ctx, w);
    expect(t.winner).toBe("att");
    expect(t.terms.some((x) => x.kind !== "white_peace")).toBe(true);
    w.warScore = 15;
    expect(exhaustionTerms(ctx, w).winner).toBe("none");
  });
});

describe("war-8 call to arms", () => {
  it("the refusal says the alliance ends, and the event warns the deadline counts as a refusal", () => {
    const h = host("SAR", "wf-call");
    const ctx = new Ctx(h.state);
    addTreaty(ctx, "alliance", ["SAR", "TUS"]);
    const w = startWar(
      ctx,
      "AUS",
      "TUS",
      { kind: "conquer", by: "AUS", target: "TUS" },
      "core",
      false,
    );
    // spec 0.15.0 ali-2: the call is explicit (the AI calls the player only if the player would come)
    if (
      !h.state.pendingEvents.some((p) => p.event.id === "system.call_to_arms")
    )
      expect(callAlly(ctx, w, "TUS", "SAR").ok).toBe(true);
    const pe = h.state.pendingEvents.find(
      (p) => p.event.id === "system.call_to_arms",
    )!;
    expect(pe).toBeTruthy();
    const decline = pe.event.choices.find((c) => c.id === "decline")!;
    expect(decline.label).toMatch(/a aliança se desfaz/);
    expect(pe.event.text).toMatch(/guerra defensiva/);
    expect(pe.event.text).toMatch(/conta como recusa/);
    expect(decline.tooltipEffects).toMatch(
      /se o prazo vencer, conta como recusa/,
    );
  });
});

describe("war-9 the goal weighs at the peace table", () => {
  it('a "Conquistar" goal of two provinces: both are pre-marked at a reduced cost, and the engine charges the same', () => {
    const h = host("PRU", "wf-goal");
    const ctx = new Ctx(h.state);
    const two = ctx
      .provincesOf("AUS")
      .filter((p) => p !== h.state.states.AUS.capital && canHold(ctx, p, "PRU"))
      .slice(0, 2);
    expect(two.length).toBe(2);
    const w = startWar(
      ctx,
      "PRU",
      "AUS",
      { kind: "conquer", by: "PRU", target: "AUS", provinces: two },
      "core",
      true,
    );
    w.warScore = 100;
    const o = peaceOptions(new Ctx(h.state), w, "PRU")!;
    expect(
      o.goal?.terms.map((t) => (t as { province: string }).province).sort(),
    ).toEqual([...two].sort());
    let sum = 0;
    for (const pid of two) {
      const p = o.provinces.find((x) => x.id === pid)!;
      expect(p.goal).toBe(true);
      expect(p.cost).toBe(Math.round(p.base! * 0.75));
      expect(p.cost).toBeLessThan(p.base!);
      sum += p.cost;
    }
    const r = evaluatePeaceProposal(
      new Ctx(h.state),
      w,
      "PRU",
      two.map(
        (pid) => ({ kind: "province", province: pid, to: "PRU" }) as PeaceTerm,
      ),
    );
    expect(r.cost).toBe(sum);
  });
});

describe("war-10 white peace and exhaustion", () => {
  it("the white peace verdict shown before sending is the real answer", () => {
    const h = host("SAR", "wf-white");
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "SAR",
      "AUS",
      { kind: "conquer", by: "SAR", target: "AUS" },
      "core",
      true,
    );
    // spec 0.18.0: Austria ahead (Sardinia's land held) refuses; tired, it accepts — the screen says it first
    const sarProv = ctx
      .provincesOf("SAR")
      .filter((p) => !h.state.provinces[p].capitalOf)
      .slice(0, 3);
    for (const p of sarProv) h.state.provinces[p].controller = "AUS";
    for (const will of [100, 0]) {
      (w.will ??= {}).AUS = will;
      delete w.peaceWait;
      const v = warsView(h.state).find((x) => x.id === w.id)!;
      const pre = v.flow.whitePeace!.enemy;
      const r = h.act({
        type: "peace.propose",
        warId: w.id,
        terms: [{ kind: "white_peace" }],
      });
      expect(r.ok).toBe(pre.accept);
      if (!r.ok) expect(r.text).toBe(pre.reason);
    }
  });

  it("war.ts uses one exhaustion threshold (aiPeaceExhaustion)", () => {
    const src = readFileSync(
      new URL("../src/systems/war.ts", import.meta.url),
      "utf8",
    );
    const bad = src
      .split("\n")
      .filter(
        (l) =>
          /(Ex|exhaustion\[[^\]]+\][^;]*?|otherEx|aEx|dEx)\s*[<>]=?\s*\d/.test(
            l,
          ) && !/aiPeaceExhaustion/.test(l),
      );
    expect(bad).toEqual([]);
  });

  it("exhaustion by name with the line of 70, and the countdown to the exhaustion peace", () => {
    const h = host("SAR", "wf-exh");
    const w = startWar(
      new Ctx(h.state),
      "SAR",
      "AUS",
      { kind: "conquer", by: "SAR", target: "AUS" },
      "core",
      true,
    );
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.flow.exhaustionList[0].name).toBe(
      h.state.states[w.leaders[0]].name,
    );
    expect(v.flow.exhaustionLimit).toBe(70);
    expect(v.flow.exhaustionPeaceIn).toBe(72);
  });
});

describe("war-11 mobilize at the right time", () => {
  it("in a war without mobilization the lever is on the war card and works", () => {
    const h = host("SAR", "wf-mob");
    const w = startWar(
      new Ctx(h.state),
      "SAR",
      "AUS",
      { kind: "conquer", by: "SAR", target: "AUS" },
      "core",
      false,
    );
    const v = warsView(h.state).find((x) => x.id === w.id)!;
    expect(v.flow.mobilize?.mobilized).toBe(false);
    expect(v.flow.mobilize?.enemyMobilized).toContain(h.state.states.AUS.name);
    expect(v.flow.mobilize?.losses.join(" ")).toMatch(
      /desmobiliza sozinho na paz/,
    );
    expect(v.flow.mobilize?.losses.join(" ")).toMatch(/0,3/);
    expect(h.act({ type: "war.mobilize", mobilize: true }).ok).toBe(true);
    expect(h.state.states.SAR.army.mobilized).toBe(true);
  });
});

describe("war-12 postures explained", () => {
  it("three descriptions, and a stalled theater alerts", () => {
    expect(Object.keys(POSTURE_FX).sort()).toEqual([
      "attack",
      "hold",
      "support",
    ]);
    const h = host("SAR", "wf-stall");
    const w = startWar(
      new Ctx(h.state),
      "SAR",
      "AUS",
      { kind: "conquer", by: "SAR", target: "AUS" },
      "core",
      true,
    );
    const t = w.theaters[0];
    expect(t).toBeTruthy();
    t.posture = { att: "hold", def: "hold" };
    t.last = {
      att: [
        {
          id: "SAR",
          troops: 10,
          force: 10,
          quality: 50,
          under: true,
          posture: "hold",
        },
      ],
      def: [
        {
          id: "AUS",
          troops: 10,
          force: 10,
          quality: 50,
          under: true,
          posture: "hold",
        },
      ],
      force: [10, 10],
      breakdown: [{}, {}],
      unified: [true, true],
      cap: [100, 100],
      noise: 1,
      winner: "none",
      occupied: [],
      casualties: [0, 0],
    };
    expect(
      warAttention(new Ctx(h.state), "SAR").some(
        (a) => a.key === `stalled:${w.id}`,
      ),
    ).toBe(true);
  });
});

describe("usr-2 the peace table: demand or offer", () => {
  function losing(score: number) {
    const h = host("AUS", `wf-offer-${score}`);
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "PRU",
      "AUS",
      { kind: "conquer", by: "PRU", target: "AUS" },
      "core",
      true,
    );
    w.warScore = score;
    w.exhaustion.PRU = 0;
    return { h, w };
  }

  it("losing by 35: an indemnity and a province worth at least 28 are accepted, and the cession happens", () => {
    const { h, w } = losing(35);
    const o = offerOptions(new Ctx(h.state), w, "AUS")!;
    expect(o.need).toBe(28);
    const terms: PeaceTerm[] = [{ kind: "indemnity" }];
    let value = o.indemnity!.value;
    const given: string[] = [];
    for (const p of o.provinces.filter((x) => x.holdable)) {
      if (value >= 28) break;
      terms.push({ kind: "province", province: p.id, to: p.to });
      value += p.value;
      given.push(p.id);
    }
    expect(value).toBeGreaterThanOrEqual(28);
    const r = h.act({ type: "peace.offer", warId: w.id, terms });
    expect(r.ok).toBe(true);
    expect(h.state.wars[w.id]).toBeUndefined();
    for (const pid of given)
      expect(h.state.provinces[pid].owner).not.toBe("AUS");
  });

  it("below the threshold: refused, with the reason and how much is missing", () => {
    const { h, w } = losing(35);
    const r = h.act({
      type: "peace.offer",
      warId: w.id,
      terms: [{ kind: "indemnity" }],
    });
    expect(r.ok).toBe(false);
    expect(r.text).toMatch(/falta 18/);
  });

  it('"Perguntar" fills the table, and sending it unchanged is accepted; the capital is never offered', () => {
    const { h, w } = losing(35);
    const o = offerOptions(new Ctx(h.state), w, "AUS")!;
    expect(o.ask.terms.length).toBeGreaterThan(0);
    expect(o.provinces.some((p) => p.id === h.state.states.AUS.capital)).toBe(
      false,
    );
    const cap = h.act({
      type: "peace.offer",
      warId: w.id,
      terms: [
        { kind: "province", province: h.state.states.AUS.capital, to: "PRU" },
      ],
    });
    expect(cap.ok).toBe(false);
    expect(
      h.act({ type: "peace.offer", warId: w.id, terms: o.ask.terms }).ok,
    ).toBe(true);
  });

  it("an AI losing by 40 sends a letter with terms within four months", () => {
    const h = host("PRU", "wf-ailetter");
    const ctx = new Ctx(h.state);
    const w = startWar(
      ctx,
      "PRU",
      "DEN",
      { kind: "conquer", by: "PRU", target: "DEN" },
      "core",
      true,
    );
    w.startTurn = h.state.meta.turn - 12;
    h.state.states.DEN.army.size = 1;
    for (const p of ctx.provincesOf("DEN"))
      h.state.provinces[p].controller = "PRU";
    let letter;
    for (let i = 0; i < 4 && !letter; i++) {
      run(h.state, 1);
      letter = h.state.diplomacy.incoming.find(
        (m) => m.action === "propose_peace" && m.params?.war === w.id,
      );
    }
    expect(letter).toBeTruthy();
    expect(letter!.from).toBe("DEN");
    expect(
      (letter!.params!.terms as PeaceTerm[]).some(
        (t) => t.kind !== "white_peace",
      ),
    ).toBe(true);
    // accepting makes the player the winner
    expect(
      h.act({ type: "diplo.reply", messageId: letter!.id, accept: true }).ok,
    ).toBe(true);
    const peace = h.state.chronicle
      .filter(
        (e) =>
          e.kind === "war.peace" && (e.data as { war?: string }).war === w.id,
      )
      .at(-1)!;
    expect((peace.data as { enemy?: string }).enemy).toBe("DEN");
    expect(h.state.wars[w.id]?.defenders ?? []).not.toContain("DEN");
  });
});

describe("replay", () => {
  it("the new actions are logged and replay to the same hash", () => {
    const h = host("PRU", "wf-replay");
    h.act({
      type: "war.declare",
      target: "DEN",
      goal: { kind: "conquer", by: "PRU", target: "DEN" },
    });
    const w = Object.values(h.state.wars).find((x) =>
      x.attackers.includes("PRU"),
    );
    if (w) {
      const t = w.theaters.find((x) => x.command.att === "PRU");
      if (t)
        h.act({
          type: "war.troops",
          warId: w.id,
          theater: t.id,
          posture: "hold",
          delta: 10,
        });
      h.act({
        type: "peace.offer",
        warId: w.id,
        terms: [{ kind: "indemnity" }],
      });
    }
    h.advance(3);
    for (const wid of Object.keys(h.state.wars))
      h.act({ type: "war.intervene", war: wid, side: "def" });
    h.advance(2);
    expect(hashState(replay(h.state))).toBe(hashState(h.state));
  });
});
