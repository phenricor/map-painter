// Spec 0.5.0 § 2 (diplomacy and vassals): the Blocs tab of the Diplomacy panel (dip-8, dip-2, dip-3, con-12), the
// treaties with a state and how to leave them (dip-1, dip-7), and a vassal's bond before a war of its own (vas-2).
// Principle 9: blocs are bars of strength with the leader's and the members' flags; satisfaction is a gauge with the
// lines where something happens; gains and costs are chips with their icon.
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AutonomyLevel, DiploActionKind } from '@mp/shared';
import type * as E from '@mp/engine';
import { useGame, useView } from '../game/GameContext';
import { Icon } from './icons';
import { StateFlag } from './Flag';
import { Info, STBar } from './ui';
import { Chip, Chips, FlagStack, Gauge, Sec } from './visual';
import { AllBlocs, BlocPage, EmpireWays, FoundPact, Ladder, PactCard, Peoples, Slots, type BlocFilter } from './BlocsPower';

type BlocsV = NonNullable<ReturnType<typeof E.blocsView>>;

/** icon of a diplomatic action, including the 0.5.0 ones that reuse an existing glyph */
const ACTION_ICON: Record<string, string> = {
  join_union: 'customs_union',
  request_guarantee: 'guarantee',
  request_sphere: 'sphere',
  request_autonomy: 'vassalage',
  protest: 'congress',
  leave_sphere: 'break',
  release_sphere: 'break',
  grant_independence: 'liberate',
  break_treaty: 'break',
};
export function diploIcon(action: string): string {
  return ACTION_ICON[action] ?? action;
}


// ------------------------------------------------------------------ "act anyway" (vas-2)
let defyOn = false;
const listeners = new Set<() => void>();
function setDefy(v: boolean): void {
  defyOn = v;
  for (const l of listeners) l();
}
/** spread into war.declare / play.start: the player vassal accepted the price of acting alone */
export function defyFlag(): { defy?: true } {
  return defyOn ? { defy: true } : {};
}

/** The player is a vassal: a war or demand of its own is blocked by the bond, with "Agir mesmo assim" and its price. */
export function VassalBond({ target }: { target: string }) {
  const g = useGame();
  const bond = useView((e) => e.vassalBond(target), [target]);
  const on = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => defyOn,
  );
  useEffect(() => {
    setDefy(false);
    return () => setDefy(false);
  }, [target, g.rev]);
  if (!bond) return null;
  return (
    <div className="vk-box warn bond-box">
      <span className="small">
        <Icon name="vassalage" /> {bond.why}
      </span>
      <span className="gl-pair small">
        <span className="gl-line">
          <span className="l">agir sozinho</span>
          <span>{bond.cost.join(' · ')}</span>
        </span>
      </span>
      <label className="small row gap">
        <input type="checkbox" checked={on} onChange={(e) => setDefy(e.target.checked)} /> Agir mesmo assim (aceito o custo)
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ treaties with a state (dip-1, dip-2, dip-3, dip-7)
export function TreatiesWithBox({ target, name }: { target: string; name: string }) {
  const g = useGame();
  const rows = useView((e) => e.treatiesWith(target), [target]);
  const [confirm, setConfirm] = useState<string | null>(null);
  useEffect(() => setConfirm(null), [target, g.rev]);
  if (!rows?.length) return null;
  return (
    <div className="vk-box treaties-with">
      <Sec icon="treaty">Tratados com {name}</Sec>
      {rows.map((r, i) => (
        <div key={r.type + i} className="tw-row">
          <div className="row between">
            <span className="small">
              <Icon name={r.type} /> <b>{r.label}</b> · {r.detail}
            </span>
            {r.leave && (
              <button className="btn tiny danger" disabled={!!r.leave.blocked} title={r.leave.blocked} onClick={() => setConfirm(confirm === r.type ? null : r.type)}>
                {r.leave.label}
              </button>
            )}
          </div>
          {r.explain && <span className="small quiet">{r.explain}</span>}
          {r.term && (
            <span className="tw-term small">
              <span className="vk-bar" role="meter" aria-valuenow={r.term.pct} aria-valuemin={0} aria-valuemax={100} aria-label="Prazo decorrido">
                <span className="ink" style={{ width: `${r.term.pct}%` }} />
              </span>
              <span className="quiet">até {r.term.ends}</span>
            </span>
          )}
          {r.clauses && (
            <span className="tw-clauses small">
              {r.clauses.map((c) => (
                <span key={c.label} className="tag">
                  {c.secret && !c.leaked && <Icon name="lock" />} 
                  {c.label}
                  {c.leaked ? ' (vazou)' : ''}
                </span>
              ))}
              {r.leakRisk !== undefined && <Info tip={`Risco anual de a cláusula secreta vazar: ${r.leakRisk}%. Um vazamento é escândalo: relações −10 com os afetados, infâmia +10.`} />}
            </span>
          )}
          {r.leave && (
            <span className="gl-pair small">
              <span className="gl-line">
                <span className="l">{r.leave.label.toLowerCase()}</span>
                <span>{r.leave.cost.join(' · ')}</span>
              </span>
            </span>
          )}
          {r.leave && confirm === r.type && (
            <span className="row gap">
              <button
                className="btn small danger"
                onClick={() => {
                  setConfirm(null);
                  void g.act({ type: 'diplo', action: r.leave!.action, target, params: r.leave!.params });
                }}
              >
                Confirmar: {r.leave.label.toLowerCase()}
              </button>
              <button className="link small" onClick={() => setConfirm(null)}>
                Voltar
              </button>
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ the Blocs tab (dip-8; spec 0.6.0 blk-14)
// One page, no sub-tabs: the three slots lead into the empire and the pact (a drill-in with a way back), and every
// bloc of the world closes the page with a filter in chips; each of them opens a page of its own (spec 0.6.4 blk-15).
type Drill = 'empire' | 'pact' | { bloc: string } | null;
export function Blocs() {
  const v = useView((e) => e.blocs(), []);
  const sc = useView((e) => e.blocScreen(), []);
  const [drill, setDrill] = useState<Drill>(null);
  const [kind, setKind] = useState<BlocFilter>('all');
  if (!v || !sc) return <div className="quiet">Carregando…</div>;
  if (drill && typeof drill === 'object') {
    return (
      <div className="blocs">
        <nav className="bk-crumb" aria-label="Caminho">
          <button className="link" onClick={() => setDrill(null)}>
            ‹ Blocos
          </button>
          <span className="quiet"> › {sc.all.find((b) => b.id === drill.bloc)?.name ?? 'Bloco'}</span>
        </nav>
        <BlocPage id={drill.bloc} manage={(to) => setDrill(to)} />
      </div>
    );
  }
  if (drill) {
    const title = drill === 'empire' ? (sc.empire?.name ?? 'Império') : (sc.pact?.name ?? 'Fundar um pacto');
    return (
      <div className="blocs">
        <nav className="bk-crumb" aria-label="Caminho">
          <button className="link" onClick={() => setDrill(null)}>
            ‹ Blocos
          </button>
          <span className="quiet"> › {title}</span>
        </nav>
        {drill === 'empire' ? (
          <>
            {sc.empire && <Ladder sc={sc} />}
            <EmpireSubjects v={v} />
            <EmpireWays />
            <Peoples sc={sc} />
          </>
        ) : sc.pact ? (
          <PactCard p={sc.pact} />
        ) : sc.found ? (
          <FoundPact f={sc.found} />
        ) : null}
      </div>
    );
  }
  return (
    <div className="blocs">
      <Slots sc={sc} canEmpire={!!sc.empire || v.vassals.length > 0} go={(t) => setDrill(t)} />
      <MyPlace v={v} />
      <AllBlocs sc={sc} kind={kind} setKind={setKind} open={(id) => setDrill({ bloc: id })} />
    </div>
  );
}

const AUTONOMY_LEVELS: { id: AutonomyLevel; label: string }[] = [
  { id: 'dominion', label: 'Domínio' },
  { id: 'protected', label: 'Principado protegido' },
  { id: 'protectorate', label: 'Protetorado' },
  { id: 'vassal', label: 'Vassalo' },
];

function MyPlace({ v }: { v: BlocsV }) {
  const g = useGame();
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => setSure(null), [g.rev]);
  const act = (target: string, action: DiploActionKind, params?: Record<string, unknown>) => void g.act({ type: 'diplo', action, target, params });
  const nothing = !v.sphere && !v.union && !v.overlord;
  return (
    <>
      {nothing && <p className="small quiet bloc-empty">Abaixo, as uniões a que pode pedir adesão; no painel de cada Estado, as alianças, garantias e esferas.</p>}

      {v.overlord && (
        <div className="vk-box bloc-box">
          <div className="vk-row">
            <StateFlag id={v.overlord.id} size={30} />
            <div className="grow">
              <b>Você é {v.overlord.autonomy} de {v.overlord.name}</b>
              <span className="small quiet">a política externa é de {v.overlord.name}</span>
            </div>
          </div>
          <Gauge value={v.overlord.satisfaction} label="sua satisfação" tone={v.overlord.satisfaction < 25 ? 'bad' : 'gilt'} />
          <Chips>
            <Chip icon="treasury" tone="bad">
              tributo {v.overlord.tribute}% da renda
            </Chip>
            <Chip icon="alliance" tone="bad">
              sem tratados com terceiros
            </Chip>
            <Chip icon="war" tone="bad">
              guerra só pelo suserano
            </Chip>
            {v.overlord.protection && (
              <>
                <Chip icon="war" tone={v.overlord.protection.tone}>
                  {v.overlord.protection.label}
                </Chip>
                <Info tip={v.overlord.protection.tip} label="Proteção do suserano" />
              </>
            )}
          </Chips>
          <span className="row gap wrap">
            <button className="btn small" disabled={!!v.overlord.autonomyAsk.blocked} title={v.overlord.autonomyAsk.blocked} onClick={() => act(v.overlord!.id, 'request_autonomy')}>
              <Icon name="vassalage" /> Pedir mais autonomia
            </button>
            {!v.overlord.autonomyAsk.blocked && <STBar S={v.overlord.autonomyAsk.S} T={v.overlord.autonomyAsk.T} label={v.overlord.autonomyAsk.position} />}
          </span>
          {v.overlord.autonomyAsk.blocked && <span className="small quiet">{v.overlord.autonomyAsk.blocked}</span>}
          <span className="gl-pair small">
            <span className="gl-line">
              <span className="l">agir sozinho</span>
              <span>{v.overlord.disloyalty.join(' · ')}</span>
            </span>
          </span>
        </div>
      )}

      {v.sphere && (
        <div className="vk-box bloc-box">
          <div className="vk-row">
            <StateFlag id={v.sphere.protector} size={30} />
            <div className="grow">
              <b>{v.sphere.name}</b>
              <span className="small quiet">você é protegido · credibilidade {v.sphere.credibility}</span>
            </div>
            <FlagStack ids={v.sphere.members} max={3} />
          </div>
          <Gauge value={v.sphere.influence} label={`influência de ${g.views.map.states[v.sphere.protector]?.short ?? v.sphere.protector} sobre você`} tone="gilt" marks={[{ at: 30, label: 'abaixo de 30 a proteção esfria', tone: 'ink', start: true }]} />
          <Chips>
            {[...v.sphere.gains, ...v.sphere.costs].map((c) => (
              <Chip key={c.text} icon={c.icon} tone={c.tone}>
                {c.text}
              </Chip>
            ))}
          </Chips>
          {sure === 'leave' ? (
            <span className="row gap">
              <button className="btn small danger" onClick={() => act(v.sphere!.protector, 'leave_sphere')}>
                Confirmar a saída
              </button>
              <button className="link small" onClick={() => setSure(null)}>
                Voltar
              </button>
            </span>
          ) : (
            <span className="row gap wrap">
              <button className="btn small ghost" disabled={!!v.sphere.leave.blocked} title={v.sphere.leave.blocked} onClick={() => setSure('leave')}>
                <Icon name="break" /> Deixar a esfera
              </button>
              <Chip icon="handshake" tone="bad">
                {v.sphere.leave.cost}
              </Chip>
            </span>
          )}
        </div>
      )}

      {v.union && (
        <div className="vk-box bloc-box">
          <div className="vk-row">
            <StateFlag id={v.union.leader} size={30} />
            <div className="grow">
              <b>{v.union.name}</b>
              <span className="small quiet">
                união aduaneira · {v.union.members.length + 1} membros · {v.union.lead ? 'você lidera' : `liderada por ${v.union.leaderName}`}
              </span>
            </div>
            <FlagStack ids={v.union.members} max={3} />
          </div>
          <Chips>
            {[...v.union.gains, ...v.union.costs].map((c) => (
              <Chip key={c.text} icon={c.icon} tone={c.tone}>
                {c.text}
              </Chip>
            ))}
          </Chips>
          {v.union.lead && <span className="small quiet">Para convidar alguém, abra o Estado na lista: "Convidar para a {v.union.name}".</span>}
          {v.union.leaveVia &&
            (sure === 'union' ? (
              <span className="row gap">
                <button className="btn small danger" onClick={() => act(v.union!.leaveVia!, 'break_treaty', { type: 'customs_union' })}>
                  Confirmar a saída
                </button>
                <button className="link small" onClick={() => setSure(null)}>
                  Voltar
                </button>
              </span>
            ) : (
              <span className="row gap wrap">
                <button className="btn small ghost" onClick={() => setSure('union')}>
                  <Icon name="break" /> Sair da união
                </button>
                <span className="small quiet">{v.union.leaveCost.join(' · ')}</span>
              </span>
            ))}
        </div>
      )}

      {v.candidates.length > 0 && (
        <>
          <Sec icon="customs_union">Uniões aduaneiras de outros</Sec>
          {v.candidates.map((c) => (
            <div key={c.id} className="vk-box bloc-box">
              <div className="vk-row">
                <StateFlag id={c.leader} size={26} />
                <div className="grow">
                  <b>{c.name}</b>
                  <span className="small quiet">
                    união aduaneira · {c.members.length + 1} membros · líder {c.leaderName}
                  </span>
                </div>
                <FlagStack ids={c.members} max={3} />
              </div>
              <Chips>
                {c.gains.map((x) => (
                  <Chip key={x.text} icon={x.icon} tone={x.tone}>
                    {x.text}
                  </Chip>
                ))}
              </Chips>
              <span className="row gap wrap">
                <button className="btn small" disabled={!!c.blocked} onClick={() => act(c.leader, 'join_union')}>
                  Pedir adesão
                </button>
                {c.blocked ? <span className="small quiet">{c.blocked}</span> : <STBar S={c.S} T={c.T} label={`${c.leaderName}: ${c.position}`} />}
              </span>
            </div>
          ))}
        </>
      )}

      {!v.union && v.canInvite && <p className="small quiet">Sem união aduaneira: proponha uma a um vizinho (no painel dele) e lidere-a.</p>}
    </>
  );
}

/** the empire's own subjects: the sphere and the vassals, with the moves on each (moved from "Seu lugar") */
function EmpireSubjects({ v }: { v: BlocsV }) {
  const g = useGame();
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => setSure(null), [g.rev]);
  const act = (target: string, action: DiploActionKind, params?: Record<string, unknown>) => void g.act({ type: 'diplo', action, target, params });
  return (
    <>
      {v.protects.length > 0 && (
        <div className="vk-box bloc-box">
          <Sec icon="sphere">Sua esfera</Sec>
          {v.protects.map((p) => (
            <div key={p.id} className="vk-row">
              <StateFlag id={p.id} size={22} />
              <div className="grow">
                <Gauge value={p.influence} label={p.name} shown={`influência ${p.influence}`} tone="gilt" />
              </div>
              {sure === `rel:${p.id}` ? (
                <button className="btn tiny danger" onClick={() => act(p.id, 'release_sphere')}>
                  Confirmar
                </button>
              ) : (
                <button className="btn tiny ghost" title={p.release} onClick={() => setSure(`rel:${p.id}`)}>
                  Liberar
                </button>
              )}
            </div>
          ))}
          <span className="small quiet">Liberar um protegido: {v.protects[0].release}.</span>
        </div>
      )}

      {v.vassals.length > 0 && (
        <div className="vk-box bloc-box">
          <Sec icon="vassalage">Seus vassalos</Sec>
          {v.vassals.map((d) => (
            <div key={d.id} className="vassal-row">
              <div className="vk-row">
                <StateFlag id={d.id} size={26} />
                <div className="grow">
                  <span className="small">
                    <b>{d.name}</b> · {d.autonomy} · tributo {String(d.tribute).replace('.', ',')}/mês
                  </span>
                  {d.protection && (
                    <span className="row gap">
                      <Chip icon="war" tone={d.protection.tone}>
                        {d.protection.label}
                      </Chip>
                      <Info tip={d.protection.tip} label={`Proteção de ${d.name}`} />
                    </span>
                  )}
                  <Gauge
                    value={d.satisfaction}
                    label="satisfação"
                    tone={d.satisfaction < v.lines.revolt ? 'bad' : d.satisfaction < v.lines.asks ? 'warn' : 'good'}
                    marks={[
                      { at: v.lines.revolt, label: `pega em armas abaixo de ${v.lines.revolt}`, start: true },
                      { at: v.lines.asks, tone: 'ink' },
                    ]}
                  />
                </div>
              </div>
              <span className="row gap wrap vassal-acts">
                <select value={d.autonomyId} aria-label={`Autonomia de ${d.name}`} onChange={(e) => void g.act({ type: 'dependency.autonomy', subject: d.id, level: e.target.value as AutonomyLevel })}>
                  {d.autonomyId === 'company' && <option value="company">Companhia</option>}
                  {AUTONOMY_LEVELS.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.label}
                    </option>
                  ))}
                </select>
                {sure === `free:${d.id}` ? (
                  <>
                    <button className="btn small danger" onClick={() => act(d.id, 'grant_independence')}>
                      Confirmar a independência
                    </button>
                    <button className="link small" onClick={() => setSure(null)}>
                      Voltar
                    </button>
                  </>
                ) : (
                  <button className="btn small ghost" onClick={() => setSure(`free:${d.id}`)}>
                    Conceder independência
                  </button>
                )}
              </span>
              {sure === `free:${d.id}` && <span className="small quiet">{d.grant}</span>}
            </div>
          ))}
          <span className="small quiet">Abaixo de {v.lines.asks}, o vassalo pede a independência; recusada abaixo de {v.lines.revolt}, ele pega em armas. Reduzir a autonomia de um inquieta todos os outros.</span>
        </div>
      )}
    </>
  );
}
