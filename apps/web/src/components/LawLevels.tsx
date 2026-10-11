// Spec 0.8.0 lei-2: every level of a law, read from the engine's rules — what each one gains and loses against the
// level in force, who votes and the chamber (suffrage), the groups' mood and today's vote one step away.
import { useView } from "../game/GameContext";
import type { LawDetailV } from "../game/types";
import type { LawId } from "@mp/shared";
import { Accordion, Badge, Modal } from "./ui";

type Level = LawDetailV["levels"][number];
const MARK: Record<Level["lines"][number]["kind"], string> = {
  gain: "+",
  loss: "−",
  permit: "✓",
  forbid: "✕",
  info: "·",
};

function Seats({
  seats,
  parties,
}: {
  seats: Record<string, number>;
  parties: LawDetailV["parties"];
}) {
  const rows = Object.entries(seats)
    .filter(([, n]) => n > 0)
    .sort((a, b) => b[1] - a[1]);
  return (
    <div className="ld-seats">
      <span className="ld-bar" aria-hidden>
        {rows.map(([id, n]) => (
          <i
            key={id}
            style={{
              width: `${n}%`,
              background: parties[id]?.color ?? "var(--rule)",
            }}
          />
        ))}
      </span>
      <span className="small">
        {rows
          .map(
            ([id, n]) =>
              `${parties[id]?.short ?? parties[id]?.name ?? id} ${n}`,
          )
          .join(" · ")}
      </span>
    </div>
  );
}

function LevelBody({
  l,
  parties,
}: {
  l: Level;
  parties: LawDetailV["parties"];
}) {
  return (
    <div className="ld-body">
      <ul className="ld-lines">
        {l.lines.map((x, i) => (
          <li key={i} className={`ld-${x.kind}`}>
            <b aria-hidden>{MARK[x.kind]}</b> {x.text}
          </li>
        ))}
      </ul>
      {l.electorate && (
        <>
          <span className="eyebrow">Quem vota</span>
          <span className="small">
            {l.electorate
              .filter((e) => e.share > 0)
              .map((e) => `${e.label} ${Math.round(e.share * 100)}%`)
              .join(" · ") || "ninguém: não há eleições"}
          </span>
        </>
      )}
      {l.seats && (
        <>
          <span className="eyebrow">Câmara se a eleição fosse hoje</span>
          <Seats seats={l.seats} parties={parties} />
        </>
      )}
      {l.groups.length > 0 && (
        <>
          <span className="eyebrow">Grupos, comparado com hoje</span>
          <span className="small">
            {l.groups.map((g, i) => (
              <span key={g.id}>
                {i ? " · " : ""}
                {g.name}{" "}
                <span className={g.delta > 0 ? "pos" : "neg"}>
                  {g.delta > 0 ? `+${g.delta}` : `−${-g.delta}`}
                </span>
              </span>
            ))}
          </span>
        </>
      )}
      {l.vote && (
        <>
          <span className="eyebrow">Votação hoje</span>
          <span className={`small ${l.vote.passes ? "pos" : "neg"}`}>
            {l.vote.passes ? "passa" : "perde"} {l.vote.yes}–{l.vote.no}
          </span>
        </>
      )}
    </div>
  );
}

/** the modal with every level of a law; `onPropose` opens the proposal flow for a level one step away */
export function LawLevelsModal({
  law,
  onClose,
  onPropose,
}: {
  law: LawId;
  onClose: () => void;
  onPropose?: (dir: 1 | -1) => void;
}) {
  const d = useView((e) => e.lawDetail(law), [law]);
  const cur = d?.levels.find((l) => l.current)?.level ?? 0;
  return (
    <Modal
      title={d ? `${d.name}: os níveis` : "Lei"}
      onClose={onClose}
      className="law-levels"
    >
      {!d && <p className="quiet">Carregando…</p>}
      {d?.levels.map((l) => (
        <Accordion
          key={l.level}
          open={l.current || l.steps === 1}
          summary={
            <span className="ld-sum">
              <b>{l.name}</b>
              {l.current && <Badge tone="good">em vigor</Badge>}
              {!l.current && (
                <span className="small quiet">
                  {l.steps === 1 ? "1 votação" : `${l.steps} votações`}
                </span>
              )}
              {l.path && (
                <Badge tip="Um passo do caminho da sua ambição.">ambição</Badge>
              )}
            </span>
          }
        >
          <LevelBody l={l} parties={d.parties} />
          {onPropose && l.steps === 1 && (
            <button
              className="btn small primary"
              data-primary
              onClick={() => onPropose(l.level > cur ? 1 : -1)}
            >
              Abrir pauta: {l.name}
            </button>
          )}
        </Accordion>
      ))}
    </Modal>
  );
}
