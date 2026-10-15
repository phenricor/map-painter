import { useEffect, useMemo, useRef, useState } from "react";
import type { PeaceTerm, SeaMission, TheaterPosture } from "@mp/shared";
import { useGame } from "../game/GameContext";
import type { WarV } from "../game/types";
import { n0 } from "../lib/format";
import { Accordion, Info, Modal, StickyFooter, SubTabs } from "./ui";
import { Icon } from "./icons";
import { Donut, FlagStack } from "./visual";
import { StateFlag } from "./Flag";
import { ConductBox } from "./Punitive";
import { PeaceTalks } from "./PeaceTalks";
import { CallAllies } from "./AlliesCall";
import {
  CivilTalksBox,
  ExhaustionBox,
  InterveneBox,
  MobilizeLever,
  UltimatumBanner,
} from "./WarFlows";
import { isAbort, useLlmRequest, useModel } from "./ModelPicker";

type WarTab = "theaters" | "seas" | "plan" | "commission" | "peace" | "sides";
type Page = NonNullable<WarV["war"]>;
type TheaterV = Page["theaters"]["theaters"][number];
type SeaV = Page["seas"]["near"][number];
type PeaceItemV = Page["peace"]["terms"][string]["items"][number];

const dec1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
const PALETTE = [
  "var(--wp-me)",
  "var(--gilt)",
  "var(--good)",
  "var(--wp-ally)",
  "var(--ink-2)",
  "var(--warn)",
];
const POSTURES: { id: TheaterPosture; label: string }[] = [
  { id: "attack", label: "Atacar" },
  { id: "hold", label: "Segurar" },
  { id: "support", label: "Apoiar" },
];
const STATUS_PT: Record<string, [string, "ok" | "no"]> = {
  lead: ["comanda", "ok"],
  given: ["entregou o comando", "ok"],
  own: ["por conta própria", "no"],
  forced: ["dependência", "ok"],
};

/**
 * spec 0.18.0 ui-1: a war is a page with fixed sub-tabs — Teatros · Mares · Plano · Comissão · Paz · Lados — the score
 * and exhaustion in the header's ⓘ, and a sticky footer: the plan's deadline in the war tabs, the verdict in Paz.
 * Someone else's war (or a civil war) shows its theaters as lines and its sides.
 */
export function WarCard({
  war,
  interactive,
  initialTab,
}: {
  war: WarV;
  interactive: boolean;
  initialTab?: WarTab;
}) {
  const page = war.war;
  const mine = !!war.playerSide && interactive;
  const first = (): WarTab =>
    initialTab ??
    (mine && page && (war.flow.ultimatums.length || page.peace.offers.length)
      ? "peace"
      : page
        ? "theaters"
        : "sides");
  const [tab, setTab] = useState<WarTab>(first);
  useEffect(() => setTab(first()), [war.id, initialTab]);
  const score = Math.round(war.myScore);
  const tabs: { id: WarTab; label: string; count?: number; dot?: boolean }[] =
    page && mine
      ? [
          {
            id: "theaters",
            label: "Teatros",
            count: page.theaters.theaters.length || undefined,
            dot: !!page.theaters.alert.opened,
          },
          { id: "seas", label: "Mares" },
          { id: "plan", label: "Plano", dot: page.plan.pending },
          { id: "commission", label: "Comissão" },
          {
            id: "peace",
            label: "Paz",
            dot: war.flow.ultimatums.length > 0 || page.peace.offers.length > 0,
          },
          { id: "sides", label: "Lados" },
        ]
      : [
          {
            id: "theaters",
            label: "Teatros",
            count: war.lines.length || undefined,
          },
          { id: "sides", label: "Lados" },
        ];
  return (
    <article className="war-card wp">
      <header>
        <h3>{war.name}</h3>
        <p className="small quiet">
          Placar {signed(score)} · {war.months}{" "}
          {war.months === 1 ? "mês" : "meses"}
          {war.civil ? " · guerra civil" : ""}{" "}
          <Info
            label="Placar e exaustão"
            tip={
              <span>
                Placar de guerra do {war.playerSide ? "seu lado" : "atacante"}:{" "}
                {signed(score)}, desde {war.started}. Exaustão:{" "}
                {war.flow.exhaustionList
                  .map((x) => `${x.name} ${x.value}`)
                  .join(", ") || "nenhuma"}
                ; com {war.flow.exhaustionLimit}, um lado aceita a paz.
              </span>
            }
          />
        </p>
        <p className="sides">
          <FlagStack ids={war.attackers.map((a) => a.id)} />
          <span className="vs">contra</span>
          <FlagStack ids={war.defenders.map((a) => a.id)} />
        </p>
      </header>
      <SubTabs tabs={tabs} value={tab} onChange={setTab} />
      {page && mine ? (
        <>
          {tab === "theaters" && <TheatersTab war={war} page={page} />}
          {tab === "seas" && <SeasTab page={page} />}
          {tab === "plan" && <PlanTab war={war} page={page} />}
          {tab === "commission" && <CommissionTab war={war} />}
          {tab === "peace" && <PeaceTab war={war} page={page} />}
          {tab === "sides" && <SidesTab war={war} mine />}
          {tab !== "peace" && tab !== "sides" && (
            <PlanFooter page={page} onDiscuss={() => setTab("commission")} />
          )}
        </>
      ) : (
        <>
          {tab === "theaters" && <LinesTab war={war} />}
          {tab === "sides" && <SidesTab war={war} mine={mine} />}
        </>
      )}
    </article>
  );
}

// ------------------------------------------------------------------ someone else's war, or a civil war
function LinesTab({ war }: { war: WarV }) {
  const g = useGame();
  const name = (id: string) => g.views.map.states[id]?.name ?? id;
  const mine = !!war.playerSide;
  return (
    <div className="wp-list">
      {war.join && (
        <div className="war-join">
          {war.join.blocked ? (
            <span className="small quiet">
              Entrar nesta guerra: {war.join.blocked}
            </span>
          ) : (
            <>
              <button
                className="btn small primary"
                data-primary
                onClick={() =>
                  void g.act({
                    type: "war.join",
                    war: war.id,
                    side: war.join!.side,
                  })
                }
              >
                <Icon name="war" /> Entrar na guerra ao lado de{" "}
                {war.join.leaderName}
              </button>
              <Info
                tip={`Por ${war.join.why}. Suas tropas entram nos teatros; a paz segue as regras da guerra.`}
              />
            </>
          )}
        </div>
      )}
      {!war.playerSide && <InterveneBox war={war} />}
      {mine && <UltimatumBanner flow={war.flow} />}
      {mine && <ExhaustionBox flow={war.flow} />}
      {mine && <MobilizeLever flow={war.flow} />}
      {mine && <CivilTalksBox war={war} />}
      {war.lines.map((l) => {
        const [a, d] = l.force;
        const tot = a + d || 1;
        return (
          <div key={l.id} className="wp-block">
            <div className="row between wrap">
              <h4>{l.name}</h4>
              <span className="small quiet">
                comandam {name(l.command.att)} e {name(l.command.def)}
              </span>
            </div>
            <div className="wp-side">
              <span>
                <FlagStack ids={war.attackers.map((x) => x.id)} max={2} />{" "}
                <b className="num">{n0(a)}</b>
              </span>
              <span className="vs">força</span>
              <span className="r">
                <b className="num">{n0(d)}</b>{" "}
                <FlagStack ids={war.defenders.map((x) => x.id)} max={2} />
              </span>
            </div>
            <div className="wp-bar" aria-hidden="true">
              <i className="us" style={{ width: `${(a / tot) * 100}%` }} />
              <i className="them" style={{ width: `${(d / tot) * 100}%` }} />
            </div>
          </div>
        );
      })}
      {war.lines.length === 0 && (
        <p className="quiet small">Sem linha de contato ativa.</p>
      )}
    </div>
  );
}

function SidesTab({ war, mine }: { war: WarV; mine: boolean }) {
  const g = useGame();
  return (
    <>
      {mine && <CallAllies war={war} />}
      <div className="war-sides">
        {[
          { label: "Atacantes", list: war.attackers },
          { label: "Defensores", list: war.defenders },
        ].map((side) => (
          <div key={side.label}>
            <span className="eyebrow">{side.label}</span>
            <ul className="plain">
              {side.list.map((x) => (
                <li key={x.id}>
                  <button
                    className="link"
                    onClick={() => g.setPanel({ kind: "state", id: x.id })}
                  >
                    <FlagStack ids={[x.id]} /> {x.name}
                    {war.exhaustion[x.id] !== undefined && (
                      <span className="small quiet">
                        {" "}
                        · exaustão {war.exhaustion[x.id]}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Teatros (ui-2)
function TheatersTab({ war, page }: { war: WarV; page: Page }) {
  const g = useGame();
  const T = page.theaters;
  const name = (id: string) => g.views.map.states[id]?.name ?? id;
  const color = (id: string) =>
    PALETTE[
      Math.max(
        0,
        T.army.parts.findIndex((p) => p.id === id),
      ) % PALETTE.length
    ];
  const parts = [
    ...T.army.parts.map((p, i) => ({
      key: p.id,
      label: p.name,
      value: p.troops,
      color: PALETTE[i % PALETTE.length],
    })),
    {
      key: "reserve",
      label: "Reserva",
      value: T.army.reserve,
      color: "var(--paper-3)",
    },
  ];
  const goto = (id: string) =>
    document
      .getElementById(`wp-th-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  return (
    <div className="wp-list">
      <UltimatumBanner flow={war.flow} />
      {T.alert.opened && (
        <div className="wp-alert evt">
          <span className="ico" aria-hidden="true">
            +
          </span>
          <div>
            <h4>Abriu um teatro: {T.alert.opened.name}</h4>
            <p className="small">
              {T.alert.opened.month[0].toUpperCase() +
                T.alert.opened.month.slice(1)}
              .
              {T.alert.opened.troops
                ? ` ${n0(T.alert.opened.troops)} mil seus ali.`
                : ""}{" "}
              <Info
                label="Por que o teatro abriu"
                tip="Um teatro abre com um desembarque, um país novo na guerra ou um avanço para outra região. Fecha quando um lado sai da linha e fica dois meses sem contato."
              />
            </p>
            <div className="row gap wrap">
              <button
                className="btn small"
                onClick={() => goto(T.alert.opened!.id)}
              >
                Ver teatro
              </button>
            </div>
          </div>
        </div>
      )}
      {T.alert.closed && (
        <p className="small quiet">
          Fechou em {T.alert.closed.month}: {T.alert.closed.name}{" "}
          <Info
            label="Por que o teatro fechou"
            tip={`Um lado saiu da linha (ocupação, paz separada ou retirada) e ficou sem contato.${T.alert.closed.troops ? ` Os ${n0(T.alert.closed.troops)} mil que estavam lá voltaram à reserva.` : ""}`}
          />
        </p>
      )}
      <span className="eyebrow">
        Sob seu comando{" "}
        <Info
          label="Sobre o seu comando"
          tip="Seu exército e o das suas dependências, que lutam sob o seu comando por obrigação. Tropas de aliados que entregaram o comando contam só no teatro onde estão. Mudanças chegam em 1 a 2 meses."
        />
      </span>
      <Donut
        parts={parts}
        center={n0(T.army.total)}
        unit="mil homens"
        label="Distribuição das tropas sob seu comando"
      />
      <span className="eyebrow">
        Teatros{" "}
        <Info
          label="Sobre os teatros"
          tip="Teatro: linha de contato entre os dois lados numa região. Força = homens × qualidade × tecnologia, com terreno, fortalezas, suprimento e o comandante. Para pôr tropas, tire da reserva ou de outro teatro."
        />
      </span>
      {T.theaters.map((t) => (
        <TheaterBlock
          key={t.id}
          war={war}
          t={t}
          color={color(t.id)}
          name={name}
        />
      ))}
      {T.theaters.length === 0 && (
        <p className="small quiet">
          Nenhuma linha de contato ainda: os exércitos se procuram.
        </p>
      )}
      {T.noTheater.length > 0 && (
        <Accordion
          summary={
            <span>
              <b>Sem teatro</b> · {T.noTheater.length}{" "}
              {T.noTheater.length === 1 ? "inimigo" : "inimigos"}{" "}
              <FlagStack ids={T.noTheater} max={3} />
            </span>
          }
        >
          <p className="small">
            {T.noTheater.map(name).join(", ")}. Sem fronteira nem mar dominado
            perto de você: saem da guerra com paz branca se ninguém tiver
            contato.
          </p>
        </Accordion>
      )}
    </div>
  );
}

function TheaterBlock({
  war,
  t,
  color,
  name,
}: {
  war: WarV;
  t: TheaterV;
  color: string;
  name: (id: string) => string;
}) {
  const g = useGame();
  const [out, setOut] = useState("");
  const tot = t.split.us + t.split.ally + t.split.foe || 1;
  const set = (a: { delta?: number; posture?: TheaterPosture }) =>
    void g.act(
      { type: "war.troops", warId: war.id, theater: t.id, ...a },
      { quiet: true },
    );
  const command = async (op: "ask" | "give" | "keep") => {
    const r = await g.act(
      { type: "war.command", warId: war.id, theater: t.id, op },
      { quiet: true },
    );
    setOut(r.text ?? "");
  };
  const detail = (
    <span className="wp-tip">
      <b>Seu lado</b>
      <ul>
        {t.detail
          .filter((d) => d.side !== "foe")
          .map((d) => (
            <li key={d.id}>
              {name(d.id)}: {n0(d.troops)} mil, qualidade{" "}
              {Math.round(d.quality)}, força {n0(d.force)}
            </li>
          ))}
      </ul>
      <b>Inimigos</b>
      <ul>
        {t.detail
          .filter((d) => d.side === "foe")
          .map((d) => (
            <li key={d.id}>
              {name(d.id)}: {n0(d.troops)} mil, qualidade{" "}
              {Math.round(d.quality)}, força {n0(d.force)}
            </li>
          ))}
      </ul>
      {t.unified
        ? "Comando unificado: +10% de força."
        : "Sem comando unificado."}{" "}
      A linha comporta {n0(t.cap)} mil por lado.
    </span>
  );
  return (
    <div className="wp-block" id={`wp-th-${t.id}`}>
      <div className="row between wrap">
        <h4>
          <span style={{ color }} aria-hidden="true">
            ●
          </span>{" "}
          {t.landing ? "⚓ " : ""}
          {t.name}
          {t.isNew && <span className="k-badge warn">novo</span>}
          {t.closing && <span className="k-badge">fechando</span>}
        </h4>
        <span className={`k-badge ${t.tone}`}>
          {t.word} {t.ratioText}
        </span>
      </div>
      <div className="wp-side">
        <span>
          <FlagStack ids={t.ourFlags} max={2} />{" "}
          <b className="num">{n0(t.force[0])}</b>
        </span>
        <span className="vs">força</span>
        <span className="r">
          <b className="num">{n0(t.force[1])}</b>{" "}
          <FlagStack ids={t.foeFlags} max={2} />
        </span>
      </div>
      <div className="wp-bar" aria-hidden="true">
        <i className="us" style={{ width: `${(t.split.us / tot) * 100}%` }} />
        <i
          className="ally"
          style={{ width: `${(t.split.ally / tot) * 100}%` }}
        />
        <i
          className="them"
          style={{ width: `${(t.split.foe / tot) * 100}%` }}
        />
      </div>
      <div className="row between wrap">
        <span className="small">
          Seus homens <Info label={`Forças em ${t.name}`} tip={detail} />
        </span>
        <span
          className="wp-step"
          role="group"
          aria-label={`Tropas em ${t.name}`}
        >
          <button
            aria-label="Tirar 10 mil"
            disabled={!t.canRemove}
            onClick={() => set({ delta: -10 })}
          >
            −
          </button>
          <b className="num">{n0(t.myTroops)} mil</b>
          <button
            aria-label="Pôr 10 mil"
            disabled={!t.canAdd}
            onClick={() => set({ delta: 10 })}
            title={t.addWhy || undefined}
          >
            +
          </button>
        </span>
      </div>
      {t.addWhy && t.reachable && <p className="small quiet">{t.addWhy}</p>}
      <div className="seg" role="group" aria-label={`Postura em ${t.name}`}>
        {POSTURES.map((p) => (
          <button
            key={p.id}
            className={t.posture === p.id ? "on" : ""}
            aria-pressed={t.posture === p.id}
            disabled={!t.iCommand}
            onClick={() => set({ posture: p.id })}
          >
            {p.label}
          </button>
        ))}
      </div>
      <Accordion
        summary={
          <span className="row between grow">
            <span>
              {t.iCommand ? (
                "Você comanda"
              ) : (
                <>
                  Comanda: <StateFlag id={t.commander} size={12} />{" "}
                  {name(t.commander)}
                </>
              )}
            </span>
            <span className="small quiet">
              {t.contingents.length}{" "}
              {t.contingents.length === 1 ? "contingente" : "contingentes"}
            </span>
          </span>
        }
      >
        {t.contingents.map((c) => (
          <div key={c.id} className="wp-contingent">
            <span>
              <StateFlag id={c.id} size={12} /> {name(c.id)}{" "}
              <span className={`wp-tag ${STATUS_PT[c.status]?.[1] ?? ""}`}>
                {STATUS_PT[c.status]?.[0] ?? ""}
              </span>
            </span>
            <span className="num">{n0(c.troops)} mil</span>
          </div>
        ))}
        {!t.iCommand && (
          <div className="row gap wrap wp-acts">
            <button className="btn small" onClick={() => void command("ask")}>
              Pedir o comando
            </button>
            {t.myStatus === "own" && (
              <button
                className="btn small"
                onClick={() => void command("give")}
              >
                Entregar suas tropas a {name(t.commander)}
              </button>
            )}
            {t.myStatus === "given" && (
              <button
                className="btn small ghost"
                onClick={() => void command("keep")}
              >
                Retomar o comando das suas tropas
              </button>
            )}
          </div>
        )}
        {out && <p className="small quiet">{out}</p>}
      </Accordion>
    </div>
  );
}

// ------------------------------------------------------------------ Mares (ui-3)
function SeasTab({ page }: { page: Page }) {
  const S = page.seas;
  const color = (id: string) =>
    PALETTE[
      Math.max(
        0,
        S.fleet.parts.findIndex((p) => p.id === id),
      ) % PALETTE.length
    ];
  const parts = [
    ...S.fleet.parts.map((p, i) => ({
      key: p.id,
      label: p.name,
      value: p.ships,
      color: PALETTE[i % PALETTE.length],
    })),
    {
      key: "port",
      label: "Porto",
      value: S.fleet.port,
      color: "var(--paper-3)",
    },
  ];
  return (
    <div className="wp-list">
      <span className="eyebrow">
        Frota sob seu comando{" "}
        <Info
          label="Sobre a frota"
          tip={`Sua frota: ${S.fleet.total} navios, qualidade ${S.fleet.quality}. Força = navios × qualidade × tecnologia naval; longe das bases e sem carvão, a força cai. Domínio: 1,5 vez a força do outro lado.`}
        />
      </span>
      <Donut
        parts={parts}
        center={String(S.fleet.total)}
        unit="navios"
        label="Distribuição dos navios"
      />
      <span className="eyebrow">
        Perto de você{" "}
        <Info
          label="Como o ministro da Marinha prioriza"
          tip="Primeiro os mares da sua costa ameaçados; depois os que o plano precisa (bloqueio, desembarque); os pedidos de aliados; por último os distantes, só com navios de sobra e carvão no caminho."
        />
      </span>
      {S.near.map((z) => (
        <SeaBlock
          key={z.id}
          z={z}
          color={color(z.id)}
          port={S.fleet.port}
          missionPt={S.missionPt}
        />
      ))}
      {S.near.length === 0 && (
        <p className="small quiet">Nenhum mar ao seu alcance nesta guerra.</p>
      )}
      {S.far.length > 0 && (
        <Accordion
          summary={
            <span>
              <b>Longe da guerra</b> · {S.far.length}{" "}
              {S.far.length === 1 ? "mar" : "mares"}
            </span>
          }
        >
          {S.far.map((z) => (
            <SeaBlock
              key={z.id}
              z={z}
              color=""
              port={0}
              missionPt={S.missionPt}
              readOnly
            />
          ))}
        </Accordion>
      )}
    </div>
  );
}

function SeaBlock({
  z,
  color,
  port,
  missionPt,
  readOnly,
}: {
  z: SeaV;
  color: string;
  port: number;
  missionPt: Record<string, string>;
  readOnly?: boolean;
}) {
  const g = useGame();
  const name = (id: string) => g.views.map.states[id]?.name ?? id;
  const tot = z.split.us + z.split.ally + z.split.foe || 1;
  const set = (a: { delta?: number; mission?: SeaMission }) =>
    void g.act({ type: "war.ships", zone: z.id, ...a }, { quiet: true });
  const detail = (
    <span className="wp-tip">
      <b>{z.name}</b>
      <ul>
        {z.detail.map((d) => (
          <li key={d.id + d.side}>
            {name(d.id)}: {d.ships} navios, qualidade {Math.round(d.quality)},
            força {n0(d.force)}
            {d.mission ? ` (${d.mission.toLowerCase()})` : ""}
          </li>
        ))}
      </ul>
      {z.commander ? `Comanda: ${name(z.commander)}.` : ""} Cada navio seu vale{" "}
      {dec1(z.perShip)} de força aqui.
      {z.battle
        ? ` Última batalha: ${z.battle.won ? "vitória" : "derrota"}, ${z.battle.lost} navios nossos e ${z.battle.sunk} deles.`
        : ""}
    </span>
  );
  return (
    <div className="wp-block">
      <div className="row between wrap">
        <h4>
          {z.myShips > 0 && color && (
            <span style={{ color }} aria-hidden="true">
              ●{" "}
            </span>
          )}
          {z.strait ? "⇄ " : ""}
          {z.name}
        </h4>
        <span className={`k-badge ${z.tone}`}>{z.word}</span>
      </div>
      <div className="wp-side">
        <span>
          {z.ourFlags.length ? (
            <FlagStack ids={z.ourFlags} max={2} />
          ) : (
            <span className="quiet small">ninguém</span>
          )}{" "}
          <b className="num">{n0(z.force[0])}</b>
        </span>
        <span className="vs">força</span>
        <span className="r">
          <b className="num">{n0(z.force[1])}</b>{" "}
          <FlagStack ids={z.foeFlags} max={2} />
        </span>
      </div>
      <div className="wp-bar" aria-hidden="true">
        <i className="us" style={{ width: `${(z.split.us / tot) * 100}%` }} />
        <i
          className="ally"
          style={{ width: `${(z.split.ally / tot) * 100}%` }}
        />
        <i
          className="them"
          style={{ width: `${(z.split.foe / tot) * 100}%` }}
        />
      </div>
      <div className="wp-side small quiet">
        <span>
          {z.ships[0] ? `${z.ships[0]} navios · q ${z.quality[0]}` : ""}
        </span>
        <span />
        <span className="r">
          {z.ships[1] ? `${z.ships[1]} navios · q ${z.quality[1]}` : ""}
        </span>
      </div>
      <p className="small">
        {z.effect}
        {z.odds !== undefined && (
          <>
            {" "}
            · <b>batalha: {z.odds}% de vitória</b>
          </>
        )}
      </p>
      {!readOnly && (
        <>
          <div className="row between wrap">
            <span className="small">
              Seus navios <Info label={`Detalhe de ${z.name}`} tip={detail} />
            </span>
            <span
              className="wp-step"
              role="group"
              aria-label={`Navios em ${z.name}`}
            >
              <button
                aria-label="Tirar 2 navios"
                disabled={z.myShips <= 0}
                onClick={() => set({ delta: -2 })}
              >
                −
              </button>
              <b className="num">{z.myShips}</b>
              <button
                aria-label="Pôr 2 navios"
                disabled={port < 2}
                onClick={() => set({ delta: 2 })}
              >
                +
              </button>
            </span>
          </div>
          {z.myShips > 0 && (
            <div
              className="seg"
              role="group"
              aria-label={`Missão em ${z.name}`}
            >
              {z.missions.map((m) => (
                <button
                  key={m}
                  className={z.mission === m ? "on" : ""}
                  aria-pressed={z.mission === m}
                  onClick={() => set({ mission: m as SeaMission })}
                >
                  {missionPt[m]}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Plano (ui-4, pla-1..pla-6)
function Minister({
  name,
  role,
  line,
  info,
}: {
  name?: string;
  role: string;
  line: string;
  info?: string;
}) {
  const who = name ?? role;
  return (
    <div className="wp-minister">
      <span className="wp-portrait" aria-hidden="true">
        {who[0]}
      </span>
      <p className="small">
        {line}{" "}
        {info && (
          <Info label={`Os números do ministro da ${role}`} tip={info} />
        )}
      </p>
    </div>
  );
}

function PlanTab({ war, page }: { war: WarV; page: Page }) {
  const P = page.plan;
  const diff = (now: number, plan: number) => {
    const d = Math.round(plan - now);
    return d ? (
      <span className={d > 0 ? "pos" : "neg"}> {signed(d)}</span>
    ) : null;
  };
  const f = P.forecast;
  return (
    <div className="wp-list">
      {P.pending && (
        <div className="wp-alert">
          <span className="ico" aria-hidden="true">
            !
          </span>
          <div>
            <h4>Plano de guerra para {P.quarter}</h4>
            <p className="small">
              Decida até {P.deadline}. Sem resposta, vale a proposta dos
              ministros.
            </p>
          </div>
        </div>
      )}
      {!P.pending && P.status === "approved" && (
        <p className="small quiet">
          Plano{" "}
          {P.by === "commission"
            ? "da Comissão"
            : P.by === "player"
              ? "seu"
              : "dos ministros"}{" "}
          em vigor para {P.quarter}.
        </p>
      )}
      <span className="eyebrow">Objetivo de paz</span>
      <p className="small">{P.objective}</p>
      <span className="eyebrow">Terra</span>
      <div className="hscroll">
        <table className="wp-plan">
          <thead>
            <tr>
              <th>Teatro</th>
              <th>Agora</th>
              <th>Plano</th>
              <th>Postura</th>
            </tr>
          </thead>
          <tbody>
            {P.land.map((l) => (
              <tr key={l.id}>
                <td>{l.name}</td>
                <td className="n">{n0(l.now)} mil</td>
                <td className="n">
                  {n0(l.plan)}
                  {diff(l.now, l.plan)}
                </td>
                <td>{l.posture}</td>
              </tr>
            ))}
            <tr>
              <td>Reserva</td>
              <td className="n">{n0(P.reserve.now)} mil</td>
              <td className="n">
                {n0(P.reserve.plan)}
                {diff(P.reserve.now, P.reserve.plan)}
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      {P.lines && (
        <Minister
          name={P.ministers.war?.name}
          role="Guerra"
          line={P.lines.war}
          info={P.lines.warInfo}
        />
      )}
      <span className="eyebrow">Mar</span>
      {P.sea.length > 0 ? (
        <div className="hscroll">
          <table className="wp-plan">
            <thead>
              <tr>
                <th>Mar</th>
                <th>Agora</th>
                <th>Plano</th>
                <th>Missão</th>
              </tr>
            </thead>
            <tbody>
              {P.sea.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td className="n">{s.now}</td>
                  <td className="n">
                    {s.plan}
                    {diff(s.now, s.plan)}
                  </td>
                  <td>{s.mission.toLowerCase()}</td>
                </tr>
              ))}
              <tr>
                <td>Porto</td>
                <td className="n">{P.port.now}</td>
                <td className="n">
                  {P.port.plan}
                  {diff(P.port.now, P.port.plan)}
                </td>
                <td />
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <p className="small quiet">
          A frota fica no porto: {P.port.now} navios.
        </p>
      )}
      {P.lines && (
        <Minister
          name={P.ministers.navy?.name}
          role="Marinha"
          line={P.lines.navy}
          info={P.lines.navyInfo}
        />
      )}
      {P.ops.length > 0 && (
        <>
          <span className="eyebrow">
            Operação conjunta{" "}
            <Info
              label="Quando há operação conjunta"
              tip="Só aparece quando o plano precisa das duas pastas: desembarque, ou bloqueio com tropas em terra. Começa quando o mar do porto for nosso."
            />
          </span>
          {P.ops.map((o) => (
            <div key={o.port} className="wp-block">
              <div className="row between wrap">
                <h4>Desembarque em {o.port}</h4>
                <span className={`k-badge ${o.started ? "good" : "warn"}`}>
                  {o.started ? "em curso" : "depende do mar"}
                </span>
              </div>
              <div className="wp-kv">
                <span>Começa se</span>
                <span>{o.zone} for nosso</span>
                <span>Tropas da reserva</span>
                <span className="num">{n0(o.troops)} mil</span>
              </div>
            </div>
          ))}
        </>
      )}
      {f && (
        <>
          <span className="eyebrow">
            Previsão · 6 meses{" "}
            <Info
              label="Detalhe da previsão"
              tip={`Baixas: ~${n0(f.casualties[0])} mil nossas, ~${n0(f.casualties[1])} mil deles. Navios: ~${f.ships[0]} nossos, ~${f.ships[1]} deles. Custo: ${signed(Math.round(f.cost))} por mês.`}
            />
          </span>
          <div className="wp-kv">
            <span>Placar</span>
            <span className="num">
              {signed(Math.round(f.score[0]))} →{" "}
              {signed(Math.round(f.score[1]))}
            </span>
            <span>Maior risco</span>
            <span>{f.risk}</span>
          </div>
        </>
      )}
      <MobilizeLever flow={war.flow} />
      <ExhaustionBox flow={war.flow} />
      <CivilTalksBox war={war} />
      {!war.civil && (
        <Accordion summary={<b>Conduta</b>}>
          <ConductBox warId={war.id} />
        </Accordion>
      )}
    </div>
  );
}

function PlanFooter({
  page,
  onDiscuss,
}: {
  page: Page;
  onDiscuss: () => void;
}) {
  const g = useGame();
  const P = page.plan;
  return (
    <StickyFooter>
      <span className="small wp-foot-txt">
        {P.pending
          ? `Plano ${P.quarter}: decida até ${P.deadline}`
          : P.status === "approved"
            ? `Plano ${P.quarter} aprovado`
            : "Sem plano neste trimestre"}
      </span>
      <button className="btn small" onClick={onDiscuss}>
        Discutir na Comissão
      </button>
      <button
        className="btn small primary"
        data-primary
        disabled={!P.pending}
        onClick={() => void g.act({ type: "war.plan", op: "approve" })}
      >
        Aprovar plano
      </button>
    </StickyFooter>
  );
}

// ------------------------------------------------------------------ Comissão (com-1..com-4)
interface Proposal {
  summary: string[];
  terra: { teatro: string; tropas: number; postura?: string }[];
  mar: { zona: string; navios: number; missao: string }[];
  desembarques?: { zona: string; porto: string; tropas: number }[];
}
interface Msg {
  who: "me" | "war" | "navy" | "foreign";
  text: string;
  tools?: string[];
  proposal?: Proposal;
  checked?: { errors: string[]; adopted?: boolean };
}
const SPEAKER_PT: Record<string, string> = {
  war: "Guerra",
  navy: "Marinha",
  foreign: "Estado",
};
const TOOL_PT: Record<string, string> = {
  guerra_situacao: "guerra",
  teatros: "teatros",
  mares: "mares",
  comandantes: "comandantes",
  inimigo: "inimigo",
  provincias_guerra: "províncias",
  testar_plano: "testar plano",
};
const QUESTIONS = [
  "Qual é o melhor plano para o trimestre?",
  "Onde estamos mais fracos?",
  "Vale buscar batalha no mar?",
];

function CommissionTab({ war }: { war: WarV }) {
  const g = useGame();
  const P = war.war!.plan;
  const model = useModel("advisor");
  const req = useLlmRequest();
  const [chat, setChat] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(
    () => endRef.current?.scrollIntoView({ block: "end" }),
    [chat.length, busy],
  );
  const minister = (who: Msg["who"]) =>
    who === "navy"
      ? P.ministers.navy?.name
      : who === "foreign"
        ? P.ministers.foreign?.name
        : P.ministers.war?.name;
  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    setBusy(true);
    setText("");
    const signal = req.start();
    const history = chat
      .slice(-6)
      .map((m) => ({ who: m.who === "me" ? "me" : "minister", text: m.text }));
    setChat((c) => [...c, { who: "me", text: q }]);
    try {
      const context = await g.engine.warCommissionContext(war.id);
      const { data: j } = await g.aiFetch<{
        text: string;
        speaker: "war" | "navy" | "foreign";
        tools?: string[];
        proposal?: Proposal;
      }>({
        fn: "war.commission",
        url: "/api/llm/war/commission",
        body: { context, question: q, history, model },
        signal,
        prompt: q,
        tools: Object.keys(TOOL_PT),
        toolArgs: (_name, input) => ({ ...input, guerra: war.id }),
      });
      // com-3: the engine checks the proposal before the player can adopt it
      const checked = j.proposal
        ? {
            errors: (await g.engine.commissionPreview(war.id, j.proposal))
              .errors,
          }
        : undefined;
      const said = await g.engine.humanizeIds(String(j.text ?? ""));
      setChat((c) => [
        ...c,
        {
          who: j.speaker ?? "war",
          text: said,
          tools: j.tools,
          proposal: j.proposal,
          checked,
        },
      ]);
    } catch (e) {
      setChat((c) => c.slice(0, -1));
      setText(q);
      if (!isAbort(e))
        g.toast(`A Comissão não respondeu: ${(e as Error).message}`, "bad");
    } finally {
      req.done();
      setBusy(false);
    }
  };
  const adopt = async (i: number, p: Proposal) => {
    const v = await g.engine.commissionPreview(war.id, p);
    if (!v.orders || v.errors.length) {
      setChat((c) =>
        c.map((m, k) =>
          k === i ? { ...m, checked: { errors: v.errors } } : m,
        ),
      );
      return;
    }
    const r = await g.act({
      type: "war.plan",
      op: "adopt",
      orders: v.orders,
      ops: v.ops,
    });
    if (r.ok)
      setChat((c) =>
        c.map((m, k) =>
          k === i ? { ...m, checked: { errors: [], adopted: true } } : m,
        ),
      );
  };
  if (!g.llm.online)
    return (
      <div className="wp-list">
        <p className="small">
          A Comissão de Guerra precisa da IA, que não está ligada. O plano dos
          ministros e as ordens nos Teatros e Mares continuam funcionando.{" "}
          <Info
            label="Sobre a Comissão"
            tip="Conversa com os ministros da Guerra e da Marinha. Eles consultam o motor e fecham uma proposta, que o motor confere antes de você adotar."
          />
        </p>
      </div>
    );
  return (
    <div className="wp-list">
      <span className="eyebrow">
        Comissão de Guerra{" "}
        <Info
          label="Sobre a Comissão"
          tip="Conversa com os ministros da Guerra e da Marinha. Eles consultam o motor (guerra, teatros, mares, comandantes, o inimigo com estimativas, províncias suas, aliadas e inimigas) e fecham uma proposta, que o motor confere antes de você adotar."
        />
      </span>
      <div className="wp-chat">
        {chat.length === 0 && (
          <p className="small quiet">
            Pergunte aos ministros sobre a guerra ou peça um plano. A proposta
            deles substitui a da aba Plano se você adotar.
          </p>
        )}
        {chat.map((m, i) => (
          <div key={i} className={`wp-msg ${m.who === "me" ? "me" : ""}`}>
            <span
              className={`wp-portrait ${m.who === "me" ? "me" : ""}`}
              aria-hidden="true"
            >
              {m.who === "me" ? "V" : (minister(m.who) ?? SPEAKER_PT[m.who])[0]}
            </span>
            <div className="body">
              <div className="name">
                {m.who === "me"
                  ? "Você"
                  : `${minister(m.who) ?? "Ministro"} · ${SPEAKER_PT[m.who]}`}
              </div>
              {m.text}
              {m.tools && m.tools.length > 0 && (
                <div className="wp-tools">
                  {m.tools.map((t) => (
                    <span key={t} className="wp-tool">
                      {TOOL_PT[t] ?? t}
                    </span>
                  ))}
                </div>
              )}
              {m.proposal && (
                <div className="wp-proposal">
                  <div className="row between wrap">
                    <h4>Proposta da Comissão</h4>
                    <span
                      className={`k-badge ${m.checked?.errors.length ? "bad" : "good"}`}
                    >
                      {m.checked?.errors.length
                        ? "recusada pelo motor"
                        : "conferida pelo motor"}
                    </span>
                  </div>
                  <ul>
                    {m.proposal.summary.map((s, k) => (
                      <li key={k}>{s}</li>
                    ))}
                  </ul>
                  {m.checked?.errors.length ? (
                    <p className="small neg">{m.checked.errors.join("; ")}.</p>
                  ) : null}
                  <div className="row gap wrap">
                    <button
                      className="btn small primary"
                      disabled={
                        !!m.checked?.errors.length || m.checked?.adopted
                      }
                      onClick={() => void adopt(i, m.proposal!)}
                    >
                      Adotar como plano
                    </button>
                    {m.checked?.adopted && (
                      <span className="small quiet">
                        Adotada: substitui a proposta da aba Plano.
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="small quiet">A Comissão consulta os mapas…</p>}
        <div ref={endRef} />
      </div>
      <ul className="plain advisor-qs hscroll">
        {QUESTIONS.map((q) => (
          <li key={q}>
            <button
              className="qchip"
              disabled={busy}
              onClick={() => void ask(q)}
            >
              {q}
            </button>
          </li>
        ))}
      </ul>
      <div className="wp-input">
        <input
          aria-label="Perguntar à Comissão"
          placeholder="Pergunte ou proponha à Comissão…"
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void ask(text)}
        />
        <button
          className="btn small"
          disabled={busy || !text.trim()}
          onClick={() => void ask(text)}
        >
          Enviar
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ Paz (ui-5, paz-5..paz-10)
function PeaceTab({ war, page }: { war: WarV; page: Page }) {
  const g = useGame();
  const V = page.peace;
  const name = (id: string) => g.views.map.states[id]?.name ?? id;
  const choices = V.enemies.filter((e) => V.terms[e.id]);
  // spec 0.18.0 paz-13: the side leader may sign one general peace with every enemy bloc
  const ALL = "*";
  const heads = [...V.enemies, ...V.noContact];
  const general = V.leader && heads.length > 1;
  const [sel, setSel] = useState<string>(() =>
    general
      ? ALL
      : (choices.find((e) => e.isLeader)?.id ??
        choices[0]?.id ??
        V.enemyLeader),
  );
  useEffect(() => {
    if (sel !== ALL && !V.terms[sel] && choices[0])
      setSel(general ? ALL : choices[0].id);
  }, [war.id, choices.length]);
  const E = V.enemies.find((e) => e.id === sel);
  const T = V.terms[sel];
  // the picked terms per enemy: the minister's suggestion first (paz-9)
  const [picked, setPicked] = useState<Record<string, Record<string, boolean>>>(
    {},
  );
  const [asks, setAsks] = useState<Record<string, boolean>>({});
  const [adding, setAdding] = useState(false);
  const [talks, setTalks] = useState(false);
  const [sent, setSent] = useState("");
  const onFor = (id: string, it: PeaceItemV) =>
    picked[id]?.[it.key] ?? !!it.suggested;
  const on = (it: PeaceItemV) => onFor(sel, it);
  const toggle = (it: PeaceItemV) => {
    setSent("");
    setPicked((p) => ({
      ...p,
      [sel]: { ...(p[sel] ?? {}), [it.key]: !on(it) },
    }));
  };
  const shownFor = (id: string) =>
    V.terms[id]
      ? V.terms[id].items.filter(
          (it) =>
            it.group === "goal" ||
            it.suggested ||
            picked[id]?.[it.key] !== undefined,
        )
      : [];
  const shown = useMemo(() => shownFor(sel), [T, sel, picked]);
  const chosenFor = (id: string) => shownFor(id).filter((it) => onFor(id, it));
  const chosen = shown.filter(on);
  const askList = T?.asks ?? [];
  const askOn = (a: { ally: string }) => !!asks[a.ally];
  const askPrice = (id: string) =>
    V.leader && id === V.enemyLeader
      ? (V.terms[id]?.asks ?? []).filter(askOn).reduce((a, x) => a + x.price, 0)
      : 0;
  const priceFor = (id: string) =>
    chosenFor(id).reduce(
      (a, it) => a + (it.group === "give" ? -it.price : it.price),
      0,
    ) + askPrice(id);
  const cedesFor = (id: string) => heads.find((e) => e.id === id)?.cedes ?? 0;
  const price = priceFor(sel);
  const cedes = E?.cedes ?? 0;
  const ok = price <= cedes;
  const pos = (v: number) => Math.max(0, Math.min(100, ((v + 20) / 120) * 100));
  const dealOf = (id: string) => {
    const c = chosenFor(id);
    const terms = c
      .filter((x) => x.group !== "give")
      .map((x) => x.term as PeaceTerm);
    const give = c
      .filter((x) => x.group === "give")
      .map((x) => x.term as PeaceTerm);
    return {
      terms:
        terms.length || give.length
          ? terms
          : [{ kind: "white_peace" } as PeaceTerm],
      give,
    };
  };
  const send = async () => {
    if (sel === ALL) {
      const r = await g.act({
        type: "peace.general",
        warId: war.id,
        deals: heads.map((e) => ({ enemy: e.id, ...dealOf(e.id) })),
        asks: (V.terms[V.enemyLeader]?.asks ?? [])
          .filter(askOn)
          .map((a) => a.ally),
      });
      setSent(r.text ?? "");
      return;
    }
    if (!E) return;
    const r = await g.act({
      type: "peace.propose",
      warId: war.id,
      enemy: E.id,
      ...dealOf(E.id),
      asks: askList.filter(askOn).map((a) => a.ally),
    });
    setSent(r.text ?? "");
  };
  const refusing = heads.filter((e) => priceFor(e.id) > cedesFor(e.id));
  const reply = async (id: string, accept: boolean) => {
    const r = await g.act({ type: "diplo.reply", messageId: id, accept });
    setSent(r.text ?? "");
  };
  const verdict =
    sent ||
    (sel === ALL
      ? refusing.length
        ? `Recusariam hoje: ${refusing.map((e) => `${name(e.id)} (pede ${priceFor(e.id)}, cede ${e.cedes})`).join(", ")}.`
        : "Todos aceitariam hoje: a guerra acaba."
      : E
        ? ok
          ? `${name(E.id)} aceitaria hoje.`
          : cedes >= 0
            ? `${name(E.id)} recusaria hoje: você pede ${price}, cede até ${cedes}.${V.hasPlan && E.fut > cedes ? ` Com o plano, cede até ${E.fut} em ${V.futWhen}.` : ""}`
            : `${name(E.id)} recusaria hoje: quer receber ${-cedes}, você dá ${Math.max(0, -price)}.`
        : "");
  const groups: [string, PeaceItemV["group"][]][] = [
    ["Seu objetivo", ["goal"]],
    ["Ocupadas pelo seu lado", ["occupied"]],
    ["Perto dos teatros", ["near"]],
    ["Dinheiro e prestígio", ["money"]],
    ["Limites e tratados", ["treaty"]],
    ["Você cede", ["give"]],
  ];
  const termRow = (it: PeaceItemV) => (
    <label key={it.key} className="wp-term">
      <input type="checkbox" checked={on(it)} onChange={() => toggle(it)} />
      <span>
        {it.label}
        {it.detail && <span className="d">{it.detail}</span>}
      </span>
      <span className={`c num ${it.group === "give" ? "give" : ""}`}>
        {it.group === "give" ? `−${it.price}` : it.price}
      </span>
    </label>
  );
  return (
    <div className="wp-list">
      <UltimatumBanner flow={war.flow} />
      {V.offers.map((o) => (
        <div key={o.id} className="wp-alert evt">
          <span className="ico" aria-hidden="true">
            ✉
          </span>
          <div>
            <h4>
              {o.offer
                ? `${name(o.enemy)} oferece a paz`
                : `${name(o.enemy)} propõe a paz`}
            </h4>
            <p className="small">
              Vale por {o.expiresIn} {o.expiresIn === 1 ? "mês" : "meses"}.{" "}
              <Info label={`A proposta de ${name(o.enemy)}`} tip={o.text} />
            </p>
            <div className="row gap wrap">
              <button
                className="btn small"
                onClick={() => void reply(o.id, true)}
              >
                Aceitar
              </button>
              <button
                className="btn small ghost"
                onClick={() => void reply(o.id, false)}
              >
                Recusar
              </button>
            </div>
          </div>
        </div>
      ))}
      <span className="eyebrow">
        Com quem negociar{" "}
        <Info
          label="Como cada inimigo decide"
          tip="Cada inimigo decide por si. Quanto ele aceita ceder vem do placar contra ele e da vontade de lutar, que cai com perdas, bloqueio, ocupação e crise. Quem não tem contato com você sai da guerra com paz branca em 3 meses."
        />
      </span>
      <div role="radiogroup" aria-label="Inimigo">
        {general && (
          <button
            role="radio"
            aria-checked={sel === ALL}
            className="wp-foe"
            onClick={() => (setSel(ALL), setSent(""))}
          >
            <span>
              <FlagStack ids={heads.map((e) => e.id)} max={3} />{" "}
              <b>Todos · paz geral</b>
              <br />
              <span className="will">
                um tratado com cada inimigo; a guerra acaba se todos aceitarem
              </span>
            </span>
            <span className="small num">
              {refusing.length ? (
                <>
                  recusam <b>{refusing.length}</b>
                </>
              ) : (
                <b>aceitam</b>
              )}
            </span>
          </button>
        )}
        {V.enemies.map((e) => (
          <button
            key={e.id}
            role="radio"
            aria-checked={e.id === sel}
            className="wp-foe"
            disabled={!V.terms[e.id]}
            onClick={() => (setSel(e.id), setSent(""))}
          >
            <span>
              <StateFlag id={e.id} size={13} /> {name(e.id)}
              {e.bloc.length > 1 && (
                <span className="small quiet"> +{e.bloc.length - 1}</span>
              )}
              <br />
              <span className="will">
                vontade {e.will} · {e.word}
                {!V.terms[e.id] ? " · só o líder negocia" : ""}
              </span>
            </span>
            <span className="small num">
              {e.cedes >= 0 ? (
                <>
                  cede até <b>{e.cedes}</b>
                </>
              ) : (
                <>
                  quer <b>{-e.cedes}</b>
                </>
              )}
            </span>
          </button>
        ))}
        {V.noContact.length > 0 && (
          <div className="wp-foe static">
            <span>
              <FlagStack ids={V.noContact.map((e) => e.id)} max={3} />{" "}
              <b>{V.noContact.length} sem teatro</b>
              <br />
              <span className="will">
                sem contato · saem em até{" "}
                {Math.max(...V.noContact.map((e) => e.leavesIn ?? 0))} meses
              </span>
            </span>
            <span />
          </div>
        )}
      </div>
      {sel === ALL && (
        <>
          <span className="eyebrow">
            Paz geral{" "}
            <Info
              label="Como a paz geral é assinada"
              tip="Cada inimigo julga só os termos dele, contra o que ele cede hoje. A paz sai quando todos aceitam, e a guerra acaba com uma assinatura. Quem não tem termos assina a paz branca. Toque num inimigo para montar os termos dele."
            />
          </span>
          {heads.map((e) => {
            const p = priceFor(e.id);
            const n = chosenFor(e.id).length;
            const fits = p <= e.cedes;
            return (
              <button
                key={e.id}
                className="wp-pick"
                disabled={!V.terms[e.id]}
                onClick={() => (setSel(e.id), setSent(""))}
              >
                <span>
                  <StateFlag id={e.id} size={12} /> {name(e.id)}
                  <span className="d">
                    {n
                      ? `${n} ${n === 1 ? "termo" : "termos"} · pede ${p}`
                      : "paz branca"}{" "}
                    ·{" "}
                    {e.cedes >= 0 ? `cede até ${e.cedes}` : `quer ${-e.cedes}`}
                  </span>
                </span>
                <span className={`k-badge ${fits ? "good" : "bad"}`}>
                  {fits ? "aceita" : "recusa"}
                </span>
              </button>
            );
          })}
        </>
      )}
      {E && T && (
        <>
          <span className="eyebrow">
            Termos para {name(E.id)}{" "}
            <Info
              label="Como os termos são avaliados"
              tip="Cada termo tem um preço, em proporção ao tamanho de quem perde. O inimigo aceita se o total couber no que ele cede hoje. Terra não ocupada custa 1,5×; capital, 2×. O que você cede desconta."
            />
          </span>
          <div className="wp-meter" aria-hidden="true">
            <i
              className={`fill ${ok ? "" : "over"}`}
              style={{
                left: `${Math.min(pos(0), pos(price))}%`,
                width: `${Math.abs(pos(price) - pos(0))}%`,
              }}
            />
            <i className="mark" style={{ left: `${pos(cedes)}%` }} />
            {V.hasPlan && (
              <i className="mark fut" style={{ left: `${pos(E.fut)}%` }} />
            )}
          </div>
          <div className="row between small quiet">
            <span>
              Você pede <b className="num">{price}</b>
            </span>
            <span>
              ▮ hoje {signed(cedes)}
              {V.hasPlan && (
                <>
                  {" "}
                  · <span className="gilt">▮</span> {E.fut} em {V.futWhen}
                </>
              )}
            </span>
          </div>
          {shown.length === 0 && (
            <p className="small quiet">
              Sem termos: paz branca, cada um com o que tinha.
            </p>
          )}
          {shown.some((x) => x.group !== "give") && (
            <p className="wp-subh">Você pede</p>
          )}
          {shown.filter((x) => x.group !== "give").map(termRow)}
          {shown.some((x) => x.group === "give") && (
            <p className="wp-subh">Você cede</p>
          )}
          {shown.filter((x) => x.group === "give").map(termRow)}
          <div className="row gap wrap">
            <button className="btn small" onClick={() => setAdding(true)}>
              Adicionar termo
            </button>
          </div>
          <span className="eyebrow">
            Seu lado{" "}
            <Info
              label="Como a coalizão assina"
              tip={
                V.leader
                  ? "Como líder, você assina pelas suas dependências e pelos aliados que lutam sob seu comando. Pedidos de aliados entram no preço; deixar um de fora custa relação, e o aliado pode fazer paz separada."
                  : "Você não lidera o lado: a sua paz é separada, só com o líder inimigo, e só você e as suas dependências saem da guerra."
              }
            />
          </span>
          {V.deps.map((d) => (
            <div key={d} className="wp-contingent">
              <span>
                <StateFlag id={d} size={12} /> {name(d)}{" "}
                <span className="wp-tag ok">dependência · assina com você</span>
              </span>
              <span />
            </div>
          ))}
          {V.leader &&
            askList.map((a) => (
              <label key={a.ally} className="wp-term">
                <input
                  type="checkbox"
                  checked={askOn(a)}
                  onChange={() => (
                    setAsks((x) => ({ ...x, [a.ally]: !x[a.ally] })),
                    setSent("")
                  )}
                />
                <span>
                  <StateFlag id={a.ally} size={12} /> {name(a.ally)} pede{" "}
                  {a.label}
                </span>
                <span className="c num">{a.price}</span>
              </label>
            ))}
          {V.deps.length === 0 && askList.length === 0 && (
            <p className="small quiet">
              Ninguém do seu lado pede nada nesta paz.
            </p>
          )}
          <Minister
            name={V.minister}
            role="Estado"
            line={`${V.minister}, Estado: ${T.line}`}
            info={T.info}
          />
        </>
      )}
      <StickyFooter>
        <span
          className={`small wp-foot-txt ${sent ? "" : (sel === ALL ? !refusing.length : ok) ? "pos" : "neg"}`}
        >
          {verdict}
        </span>
        <button className="btn small" onClick={() => setTalks(true)}>
          Falar com o enviado
        </button>
        <button
          className="btn small primary"
          data-primary
          disabled={!E && sel !== ALL}
          onClick={() => void send()}
        >
          {sel === ALL
            ? "Propor paz geral"
            : E
              ? `Enviar a ${name(E.id)}`
              : "Enviar"}
        </button>
      </StickyFooter>
      {adding && T && E && (
        <Modal
          title={`Adicionar termo para ${name(E.id)}`}
          onClose={() => setAdding(false)}
        >
          {groups.map(([label, gs]) => {
            const list = T.items.filter((it) => gs.includes(it.group));
            if (!list.length) return null;
            return (
              <div key={label}>
                <p className="wp-subh">{label}</p>
                {list.map((it) => (
                  <button
                    key={it.key}
                    className="wp-pick"
                    disabled={on(it) && shown.includes(it)}
                    onClick={() => {
                      setPicked((p) => ({
                        ...p,
                        [sel]: { ...(p[sel] ?? {}), [it.key]: true },
                      }));
                      setSent("");
                      setAdding(false);
                    }}
                  >
                    <span>
                      {it.label}
                      {it.detail && <span className="d">{it.detail}</span>}
                    </span>
                    <b className="num">
                      {it.group === "give" ? `−${it.price}` : it.price}
                    </b>
                  </button>
                ))}
              </div>
            );
          })}
        </Modal>
      )}
      {talks && (
        <Modal
          title={`Audiência com o enviado de ${name(V.enemyLeader)}`}
          onClose={() => setTalks(false)}
          wide
        >
          <PeaceTalks war={war} />
        </Modal>
      )}
    </div>
  );
}
