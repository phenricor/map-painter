// Spec 0.8.0 gab-12: the Corte e Gabinete tab — the head of state, the council (next meeting, cadence, leave to
// borrow, the minutes), the directives and the four ministers; each card opens the minister's file (portfolios and
// their autonomy, what he did, the candidates to replace him). The rest of the court below, in an accordion.
import { useState, type ReactNode } from 'react';
import type { Autonomy, DirectiveKind, Ministry, PortfolioId } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { CabinetV, StateV } from '../game/types';
import { Accordion, Badge, Info, Meter, Modal, Peek, Tip } from './ui';
import { months } from '../lib/format';
import { Portrait, REAL_CREDITS } from './Portrait';
import { Sec } from './visual';
import { MinutesModal } from './MinutesModal';
import { ProgramsSection } from './GovSession';

type MinisterV = CabinetV['ministers'][number];
const AUTONOMY: { id: Autonomy; label: string }[] = [
  { id: 'auto', label: 'Autônoma' },
  { id: 'ask', label: 'Com permissão' },
  { id: 'advise', label: 'Sem permissão' },
];
const DOT: Record<Autonomy, string> = { auto: 'd0', ask: 'd1', advise: 'd2' };

function PartyDot({ party }: { party?: { short: string; color: string; name: string } }) {
  if (!party) return <span className="small quiet">sem partido</span>;
  return (
    <span className="cab-party small">
      <i style={{ background: party.color }} aria-hidden />
      {party.short || party.name}
    </span>
  );
}

function Dots({ m }: { m: MinisterV }) {
  return (
    <Tip
      tip={
        <span className="bd">
          {m.portfolios.map((p) => (
            <span key={p.id} className="bd-row">
              <span>{p.label}</span>
              <span>{p.autonomyLabel.toLowerCase()}</span>
            </span>
          ))}
          {m.ministry === 'war' && (
            <span className="bd-row">
              <span>Declarar guerra, fazer a paz</span>
              <span>sempre suas</span>
            </span>
          )}
        </span>
      }
    >
      <span className="cab-dots" aria-label="Autonomia das pastas">
        {m.portfolios.map((p) => (
          <i key={p.id} className={`cab-d ${DOT[p.autonomy]}`} />
        ))}
        <span className="small quiet">pastas</span>
      </span>
    </Tip>
  );
}

type PolicyRow = NonNullable<MinisterV['groups']>[number];
/** spec 0.17.0 sub-5: the Interior's policy for the subgroups — one row per contested group, a vertical list to choose */
function GroupsPolicy({ rows, editable }: { rows: PolicyRow[]; editable: boolean }) {
  const g = useGame();
  const [open, setOpen] = useState<PolicyRow | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const total = rows.reduce((t, r) => t + (r.factions.find((f) => f.favored)?.cost ?? 0), 0);
  return (
    <>
      <Sec>
        Política para os grupos <Info tip="Favorecer um subgrupo custa de 0,5 a 1 mês de receita por ano: a fatia dele sobe +4 por ano, a aprovação +10, e os rivais ganham rancor (+3; +6 com outra religião ou cultura). Equilíbrio não custa nada." />
      </Sec>
      {total > 0 && <span className="small quiet">custo do ano: {total}</span>}
      {rows.map((r) => (
        <button
          key={r.id}
          className="cab-pasta cab-gp"
          onClick={() => {
            setOpen(r);
            setPick(r.factions.find((f) => f.favored)?.id ?? null);
          }}
        >
          <span className="cab-gp-txt">
            <b>{r.name}</b>
            <span className="pl-fbar" aria-hidden>
              {r.factions.map((f, i) => (
                <span key={f.id} className={`f${i % 4}${f.hegemon ? ' heg' : ''}`} style={{ width: `${f.share}%` }} />
              ))}
              <i />
            </span>
            <span className="small quiet">
              {r.hegemon ? `♛ ${r.hegemon}` : 'nenhum hegemônico'}
              {r.shifting ? ' ⚠' : ''}
            </span>
          </span>
          <span className="small">{r.favored ? `favorece ${r.favored}` : 'equilíbrio'} ›</span>
        </button>
      ))}
      {open && (
        <Modal
          title={open.name}
          onClose={() => setOpen(null)}
          footer={
            editable ? (
              <button
                className="btn primary"
                onClick={() => {
                  void g.act({ type: 'interior.favor', group: open.id, faction: pick });
                  setOpen(null);
                }}
              >
                Confirmar
              </button>
            ) : undefined
          }
        >
          <ul className="pl-options">
            <li>
              <button className={`pl-opt${pick === null ? ' on' : ''}`} disabled={!editable} onClick={() => setPick(null)}>
                <b>Equilíbrio</b>
                <span className="small quiet">sem custo; as fatias andam só pela demografia e pelas leis</span>
              </button>
            </li>
            {open.factions.map((f) => (
              <li key={f.id}>
                <button className={`pl-opt${pick === f.id ? ' on' : ''}`} disabled={!editable} onClick={() => setPick(f.id)}>
                  <span className="pl-opt-h">
                    <b>
                      {f.hegemon ? '♛ ' : ''}
                      {f.name}
                    </b>
                    <span className="num">{f.share}%</span>
                    {f.trend ? <span className={`num ${f.trend > 0 ? 'pos' : 'neg'}`}>{f.trend > 0 ? '↑' : '↓'}{Math.abs(f.trend)}</span> : null}
                  </span>
                  <span className="small quiet">
                    líder: {f.leader}
                    {f.wants.length ? ` · querem ${f.wants.join(', ')}` : ''}
                  </span>
                  <span className="small">favorecer: fatia +4/ano, aprovação +10, rivais com rancor · {f.cost} por ano</span>
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
    </>
  );
}

function MinisterFile({ m, editable }: { m: MinisterV; editable: boolean }) {
  const g = useGame();
  if (!m.person) return null;
  const taken = new Set<string>();
  return (
    <div className="cab-file">
      <div className="cab-file-head">
        <Portrait person={m.person} size={84} />
        <div>
          <b className="cab-name big">{m.person.name}</b>
          <div className="k-row" style={{ justifyContent: 'flex-start' }}>
            <span className="k-chip">{m.label}</span>
            <PartyDot party={m.party} />
          </div>
          <div className="small quiet">
            {m.person.age} anos · {m.conviction}
          </div>
        </div>
      </div>
      <div className="cab-meters">
        <span className="small quiet">{m.skillName}</span>
        <Meter value={m.skill} max={5} tone={m.skill <= 2 ? 'bad' : 'gilt'} label={`Competência ${m.skill} de 5`} />
        <b className="num">{m.skill}/5</b>
        <span className="small quiet">lealdade</span>
        <Meter value={m.loyalty} max={10} tone={m.loyalty < 3 ? 'bad' : 'ink'} label={`Lealdade ${m.loyalty} de 10`} />
        <b className="num">{m.loyalty}</b>
      </div>
      <Sec>
        Pastas <Info tip="Autônoma: ele decide e executa, e você lê na ata. Com permissão: ele propõe e você aprova ou veta. Sem permissão: ele só recomenda, e você escolhe." />
      </Sec>
      {m.portfolios.map((p) => (
        <div key={p.id} className="cab-pasta">
          <span>{p.label}</span>
          {editable ? (
            <span className="seg small">
              {AUTONOMY.map((a) => (
                <button key={a.id} className={p.autonomy === a.id ? 'on' : ''} onClick={() => void g.act({ type: 'cabinet.portfolio', portfolio: p.id as PortfolioId, autonomy: a.id }, { quiet: true })}>
                  {a.label}
                </button>
              ))}
            </span>
          ) : (
            <span className="small quiet">{p.autonomyLabel}</span>
          )}
        </div>
      ))}
      {m.ministry === 'war' && (
        <div className="cab-pasta">
          <span>Declarar guerra, fazer a paz</span>
          <span className="k-chip">🔒 sempre suas</span>
        </div>
      )}
      {m.groups && m.groups.length > 0 && <GroupsPolicy rows={m.groups} editable={editable} />}
      {m.record.length > 0 && (
        <>
          <Sec>O que fez</Sec>
          <ul className="cab-record small">
            {m.record.map((r, i) => (
              <li key={i} className={r.error ? 'neg' : ''}>
                {r.text}
                {r.monthsAgo > 0 && <span className="quiet"> · há {months(r.monthsAgo)}</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {editable && m.candidates.length > 0 && (
        <>
          <Sec>Trocar</Sec>
          {m.candidates.map((c) => (
            <div key={c.person.id} className="cab-cand">
              <Portrait person={c.person} size={40} taken={taken} />
              <span className="small">
                <Tip tip={c.conviction}>
                  <b>{c.person.name}</b>
                </Tip>{' '}
                · {m.skillName} {c.skill}/5
                <br />
                <PartyDot party={c.party} />
                {c.cost.tier === 'opposition' && <span className="neg"> · da oposição: o gabinete perde {c.cost.trustLoss} de confiança</span>}
                {c.blocked && <span className="neg"> · {c.blocked}</span>}
              </span>
              <button className="btn small" disabled={!!c.blocked} onClick={() => void g.act({ type: 'cabinet.appoint', ministry: m.ministry as Ministry, character: c.person.id })}>
                {`${c.cost.legitimacy} de legitimidade`}
              </button>
            </div>
          ))}
          <p className="small quiet">Trocar demite o atual: o partido dele perde confiança.</p>
        </>
      )}
    </div>
  );
}

function MinisterCard({ m, editable, taken }: { m: MinisterV; editable: boolean; taken: Set<string> }) {
  if (!m.person) return null;
  return (
    <Peek title={`Ministro: ${m.label}`} detail={() => <MinisterFile m={m} editable={editable} />} className="cab-card">
      <Portrait person={m.person} size={56} taken={taken} />
      <span className="cab-card-body">
        <span className="cab-who">
          <b className="cab-name">{m.person.name}</b>
          <span className="k-chip">{m.label}</span>
          {m.lastError && (
            <Badge tone="bad" tip={`Errou: ${m.lastError}`}>
              !
            </Badge>
          )}
        </span>
        <PartyDot party={m.party} />
        <span className="cab-meters inline">
          <span className="small quiet">{m.skillName}</span>
          <Meter value={m.skill} max={5} tone={m.skill <= 2 ? 'bad' : 'gilt'} label={`Competência ${m.skill} de 5`} />
          <b className="num small">{m.skill}</b>
          <span className="small quiet">lealdade</span>
          <Meter value={m.loyalty} max={10} tone={m.loyalty < 3 ? 'bad' : 'ink'} label={`Lealdade ${m.loyalty} de 10`} />
          <b className="num small">{m.loyalty}</b>
        </span>
        {m.groups && m.groups.length > 0 && (
          <span className="small quiet">grupos: {m.groups.filter((r) => r.favored).map((r) => `favorece ${r.favored!.toLowerCase()}`).join(', ') || 'equilíbrio'}</span>
        )}
        <Dots m={m} />
      </span>
    </Peek>
  );
}

function DirectivesBody({ c }: { c: CabinetV }) {
  const g = useGame();
  const menu = c.directiveMenu!;
  const [kind, setKind] = useState<DirectiveKind | ''>('');
  const [target, setTarget] = useState('');
  const [level, setLevel] = useState(0);
  const k = menu.kinds.find((x) => x.kind === kind);
  const targets: { id: string; name: string }[] = k?.needs === 'state' ? menu.states : k?.needs === 'province' ? menu.provinces.map((p) => ({ id: p.id, name: `${p.name} (agitação ${p.unrest})` })) : k?.needs === 'movement' ? menu.movements : k?.needs === 'law' ? menu.laws.map((l) => ({ id: l.id, name: l.name })) : [];
  const law = k?.needs === 'law' ? menu.laws.find((l) => l.id === target) : undefined;
  const add = async () => {
    if (!kind) return;
    const r = await g.act({ type: 'cabinet.directive.add', kind, ...(target ? { target } : {}), ...(k?.needs === 'law' ? { level } : {}) });
    if (r.ok) {
      setKind('');
      setTarget('');
    }
  };
  return (
    <>
      <p className="small quiet">O gabinete escolhe as pautas pelas suas diretrizes. Sem diretriz, segue a ambição. No máximo {menu.max}.</p>
      {c.directives.map((d) => (
        <div key={d.id} className="k-row cab-dir">
          <span>{d.text}</span>
          <button className="btn small" onClick={() => void g.act({ type: 'cabinet.directive.remove', id: d.id })}>
            Remover
          </button>
        </div>
      ))}
      {c.directives.length < menu.max && (
        <div className="cab-dir-add">
          <label className="field">
            <span>Nova diretriz</span>
            <select value={kind} onChange={(e) => (setKind(e.target.value as DirectiveKind), setTarget(''))}>
              <option value="">Escolha…</option>
              {menu.kinds.map((x) => (
                <option key={x.kind} value={x.kind}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
          {k?.needs && (
            <label className="field">
              <span>{k.needs === 'state' ? 'Estado' : k.needs === 'province' ? 'Província' : k.needs === 'movement' ? 'Movimento' : 'Lei'}</span>
              <select value={target} onChange={(e) => setTarget(e.target.value)}>
                <option value="">Escolha…</option>
                {targets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {law && (
            <label className="field">
              <span>Nível</span>
              <select value={level} onChange={(e) => setLevel(Number(e.target.value))}>
                {law.levels.map((n, k) => (
                  <option key={k} value={k + law.min}>
                    {n}
                    {k + law.min === law.current ? ' (hoje)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <button className="btn primary" disabled={!kind || (!!k?.needs && !target)} onClick={() => void add()}>
            Dar a diretriz
          </button>
        </div>
      )}
    </>
  );
}

function CouncilRow({ c }: { c: CabinetV }) {
  const g = useGame();
  const [open, setOpen] = useState(false);
  const pending = c.minutes?.status === 'open' ? c.minutes.items.filter((i) => i.mode !== 'done' && i.mode !== 'deferred' && !i.decided).length : 0;
  return (
    <>
      <div className="cab-council">
        <div className="k-row">
          <b>Conselho de ministros</b>
          <span className="seg small">
            {([3, 6] as const).map((n) => (
              <button key={n} className={c.council.every === n ? 'on' : ''} onClick={() => void g.act({ type: 'settings.set', settings: { councilEvery: n } }, { quiet: true })}>
                a cada {n} meses
              </button>
            ))}
          </span>
        </div>
        <div className="k-row">
          <span className="small quiet">{c.council.monthsLeft <= 0 ? 'reúne-se este mês' : `próxima reunião em ${c.council.monthsLeft} ${c.council.monthsLeft === 1 ? 'mês' : 'meses'}`}</span>
          {c.minutes && (
            <button className="btn small" onClick={() => setOpen(true)}>
              Ata{pending ? <Badge tone="bad">{pending}</Badge> : null}
            </button>
          )}
        </div>
      </div>
      <Peek title="Diretrizes do gabinete" detail={() => (c.directiveMenu ? <DirectivesBody c={c} /> : null)} className="cab-dirs-row">
        <b>Diretrizes</b>
        <Badge>{c.directives.length}</Badge>
        {!c.directives.length && <span className="small quiet">o gabinete segue a ambição</span>}
      </Peek>
      {open && c.minutes && <MinutesModal minutes={c.minutes} directives={c.directives} onClose={() => setOpen(false)} />}
    </>
  );
}

/** spec 0.10.0 adm-1: the ruler's automation, out of the settings: each switch is now a minister's portfolio */
const AUTO_ROWS: { p: PortfolioId; label: string; tip: string }[] = [
  { p: 'war.fronts', label: 'Condução das frentes', tip: 'Autônoma: o ministro da Guerra aloca as frentes todo mês (antes, "guerra automática"). Declarar guerra e fazer a paz são sempre seus.' },
  { p: 'interior.elections', label: 'Eleições e coalizão', tip: 'Autônoma: depois de eleições e quedas de gabinete, o governo se forma sozinho (antes, "política interna automática").' },
  { p: 'finance.budget', label: 'Orçamento e impostos', tip: 'Autônoma: o ministro de Finanças equilibra o orçamento no conselho (antes, "governo cuida do orçamento").' },
  { p: 'foreign.relations', label: 'Manter as relações', tip: 'Autônoma: o ministro do Exterior cuida todo mês dos aliados e garantidos cuja relação cai, depois das suas ordens permanentes.' },
];
const AUTONOMY_LABEL: Record<Autonomy, string> = { auto: 'Autônoma', ask: 'Com permissão', advise: 'Sem permissão' };

function AutomationSection({ c }: { c: CabinetV }) {
  const g = useGame();
  const st = useView((e) => e.settings(), [g.rev]);
  const minister = (p: PortfolioId) => c.ministers.find((m) => m.portfolios.some((x) => x.id === p));
  return (
    <>
      <Sec>Automação e regras do governo</Sec>
      <div className="adm-rows">
        {AUTO_ROWS.map(({ p, label, tip }) => {
          const m = minister(p);
          const cur = m?.portfolios.find((x) => x.id === p)?.autonomy as Autonomy | undefined;
          return (
            <label key={p} className="field-row adm-row">
              <span>
                {label} <Info tip={tip} />
                {m && <span className="small quiet"> · {m.label}</span>}
              </span>
              <select value={cur ?? 'ask'} onChange={(e) => void g.act({ type: 'cabinet.portfolio', portfolio: p, autonomy: e.target.value as Autonomy }, { quiet: true })}>
                {(['auto', 'ask', 'advise'] as const).map((a) => (
                  <option key={a} value={a}>
                    {AUTONOMY_LABEL[a]}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <label className="check small">
          <input type="checkbox" checked={!!st?.overseasExpeditions} onChange={(e) => void g.act({ type: 'settings.set', settings: { overseasExpeditions: e.target.checked } }, { quiet: true })} />
          Expedições ultramarinas com aliados <Info tip="Guerra: nas guerras de um aliado, suas tropas podem desembarcar além-mar (até 35% do exército); nas suas guerras, sempre podem." />
        </label>
        <label className="check small">
          <input type="checkbox" checked={!!st?.autoRepay} onChange={(e) => void g.act({ type: 'settings.set', settings: { autoRepay: e.target.checked } }, { quiet: true })} />
          Amortizar a dívida sozinho <Info tip="Finanças: paga parte da dívida quando o tesouro passa da reserva." />
        </label>
        <label className="check small">
          <input type="checkbox" checked={c.council.mayBorrow} onChange={(e) => void g.act({ type: 'settings.set', settings: { cabinetMayBorrow: e.target.checked } }, { quiet: true })} />
          O gabinete pode endividar o Estado <Info tip={`Desligado, os ministros nunca tomam empréstimo nem gastam abaixo da reserva (3 meses de despesa). Hoje podem gastar até ${c.council.spendable}.`} />
        </label>
      </div>
    </>
  );
}

/** spec 0.12.0 ses-1: the tab's main action — the government in session */
function SessionButton() {
  const g = useGame();
  return (
    <div className="session-entry">
      <button className="btn primary" onClick={() => g.setPanel({ kind: 'editor' })}>
        Crônica
      </button>
      <span className="small quiet">Peça ao cronista um rumo de governo: ele propõe ordens e programas, testados no motor.</span>
    </div>
  );
}

export function CabinetTab({ s, court }: { s: StateV; court: ReactNode }) {
  const c = useView((e) => e.cabinet(s.id), [s.id]);
  const taken = new Set<string>();
  const credits = Object.keys(REAL_CREDITS).length;
  return (
    <div className="cabinet">
      {c?.isPlayer && <SessionButton />}
      {c?.headOfState && (
        <>
          <Sec>Chefe de Estado</Sec>
          <div className="cab-head">
            <Portrait person={c.headOfState.person} size={56} taken={taken} />
            <span className="cab-card-body">
              <span className="cab-who">
                <b className="cab-name">{c.headOfState.person.name}</b>
                <span className="k-chip">{c.headOfState.role}</span>
              </span>
              <PartyDot party={c.headOfState.party} />
            </span>
            <Info tip={`${c.headOfState.person.age} anos${c.headOfState.person.title ? ` · ${c.headOfState.person.title}` : ''}${c.headOfState.person.traits.length ? ` · ${c.headOfState.person.traits.join(', ')}` : ''}`} />
          </div>
        </>
      )}
      {c && (
        <>
          <Sec>Gabinete</Sec>
          {c.isPlayer && <CouncilRow c={c} />}
          {c.ministers.map((m) => (
            <MinisterCard key={m.ministry} m={m} editable={c.isPlayer} taken={taken} />
          ))}
          {c.isPlayer && <AutomationSection c={c} />}
        </>
      )}
      {c?.isPlayer && <ProgramsSection />}
      <Accordion summary={<b>Corte</b>} open={!c}>
        {court}
      </Accordion>
      {credits > 0 && (
        <p className="small quiet cab-credits">
          Retratos reais: Wikimedia Commons, domínio público <Info tip={Object.values(REAL_CREDITS).map((x) => x.file.replace(/_/g, ' ').replace(/\.\w+$/, '')).join('; ')} />
        </p>
      )}
    </div>
  );
}
