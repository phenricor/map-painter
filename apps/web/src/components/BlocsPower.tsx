// Spec 0.6.0 blk-14 (the blocs screen, as in prototype v2): the player's three slots and alliances, every bloc with
// its strength, cohesion and agenda, the empire's ladder, the peoples with a possible state and the dominion audience,
// running or founding a pact, and who comes to a war. Principle "Mostrar antes de dizer": bars, gauges and chips first.
import { useEffect, useState } from 'react';
import type { BlocKind, PactIdentity } from '@mp/shared';
import type * as E from '@mp/engine';
import { useGame, useView } from '../game/GameContext';
import { Icon } from './icons';
import { StateFlag } from './Flag';
import { Chip, Chips, FlagStack, Gauge, Req, Sec } from './visual';
import { presetAudience } from './Audience';
import { STBar } from './ui';

export type ScreenV = NonNullable<ReturnType<typeof E.blocScreen>>;
type Rung = ScreenV['grantRungs'][number]['id'];

const KIND_ICON: Record<BlocKind, string> = { empire: 'crown', pact: 'alliance', league: 'customs_union' };
const KIND_LABEL: Record<BlocKind, string> = { empire: 'império', pact: 'pacto', league: 'liga' };
const pct = (x: number) => `${Math.round(x * 100)}%`;

// ------------------------------------------------------------------ Seu lugar: the three slots and the alliances
export function Slots({ sc, canEmpire, go }: { sc: ScreenV; canEmpire: boolean; go: (to: 'empire' | 'pact') => void }) {
  const used = (['empire', 'pact', 'league'] as BlocKind[]).filter((k) => sc.slots[k]).length;
  const empty: Record<BlocKind, string> = { empire: canEmpire ? 'nenhum súdito · conceder domínio' : 'nenhum império', pact: 'nenhum pacto · fundar', league: 'nenhuma liga · veja as uniões abaixo' };
  return (
    <>
      <Sec icon="balance">Seus blocos · {used} de 3</Sec>
      <div className="bk-slots">
        {(['empire', 'pact', 'league'] as BlocKind[]).map((k) => {
          const x = sc.slots[k];
          // the empire and the pact open their page; the league is run from this page (the union box below)
          const to = k === 'empire' ? (x?.lead || canEmpire ? 'empire' : null) : k === 'pact' ? 'pact' : null;
          const Tag = to ? 'button' : 'div';
          return (
            <Tag key={k} className={`bk-slot${x ? '' : ' empty'}${to ? ' go' : ''}`} {...(to ? { onClick: () => go(to), 'aria-label': `${x ? `${x.name}: ${x.role}` : empty[k]} — abrir` } : {})}>
              <span className="bk-type">
                <Icon name={KIND_ICON[k]} /> {KIND_LABEL[k]}
              </span>
              {x ? (
                <>
                  <b>{x.name}</b>
                  <span className="small quiet">{x.role}</span>
                  {x.others.length > 0 && <FlagStack ids={x.others} max={4} />}
                  {x.cohesion !== undefined && <span className="small quiet">coesão {x.cohesion}</span>}
                </>
              ) : (
                <span className="small">{empty[k]}</span>
              )}
              {to && <span className="bk-more small">abrir ›</span>}
            </Tag>
          );
        })}
      </div>
      {sc.alliances.length > 0 && (
        <>
          <Sec icon="alliance">Alianças (fora dos blocos)</Sec>
          {sc.alliances.map((a) => (
            <div key={a.id} className="vk-row">
              <StateFlag id={a.id} size={20} />
              <span className="grow small">
                <b>{a.name}</b> · aliança desde {a.since}
              </span>
              <Chip icon="swords">chamam um ao outro</Chip>
            </div>
          ))}
        </>
      )}
      <p className="small quiet">Um império, um pacto e uma liga comercial no máximo. Para entrar noutro pacto, é preciso sair deste. As alianças chamam só os dois lados; a chamada não se propaga.</p>
    </>
  );
}

// ------------------------------------------------------------------ Todos os blocos
export type BlocFilter = BlocKind | 'all';
/** every bloc of the world; a row opens the page of the bloc (spec 0.6.4 blk-15) */
export function AllBlocs({ sc, kind, setKind, open }: { sc: ScreenV; kind: BlocFilter; setKind: (k: BlocFilter) => void; open: (id: string) => void }) {
  const rows = sc.all.filter((b) => kind === 'all' || b.kind === kind);
  return (
    <>
      <div className="bk-allhead">
        <Sec icon="balance">Todos os blocos</Sec>
        <span className="bk-filter" role="group" aria-label="Tipo de bloco">
          {(['all', 'empire', 'pact', 'league'] as const).map((k) => (
            <button key={k} aria-pressed={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'all' ? 'todos' : k === 'empire' ? 'impérios' : k === 'pact' ? 'pactos' : 'ligas'}
            </button>
          ))}
        </span>
      </div>
      {!rows.length && <p className="small quiet">Nenhum bloco desse tipo.</p>}
      {rows.map((b) => (
        <div key={b.id} className={`bk-row${b.mine ? ' me' : ''}`}>
          <StateFlag id={b.leader} size={18} />
          <button className="link bk-name" onClick={() => open(b.id)} aria-label={`${b.name}, liderado por ${b.leaderName} — abrir`}>
            <b>{b.name}</b>
            {b.mine && <span className="bk-tag">você</span>}
            <span className="quiet"> · {b.kindLabel} · {b.leaderName}</span>
            <span className="bk-more small"> ›</span>
          </button>
          <span className="row gap">
            <span className="bk-type">
              <Icon name={KIND_ICON[b.kind]} /> {KIND_LABEL[b.kind]}
            </span>
            <FlagStack ids={b.members} max={3} />
          </span>
          <span className="vk-bar" title={`força ${b.strength}`}>
            <span className={b.mine ? 'gilt' : ''} style={{ width: `${Math.max(2, b.share * 100)}%` }} />
          </span>
          {b.cohesion !== undefined && (
            <span className="bk-coh">
              coesão
              <span className="vk-bar">
                <span className={b.cohesion < 25 ? 'bad' : ''} style={{ width: `${b.cohesion}%` }} />
              </span>
              {b.cohesion}
            </span>
          )}
          {b.agenda && (
            <span className="bk-agenda small" title={b.agenda.why}>
              <Icon name={b.agenda.icon} /> {b.name} · {b.agenda.text}
            </span>
          )}
        </div>
      ))}
      <p className="small quiet">Toque num bloco para ver os membros, a força, a coesão e como se entra. A barra é a força: num império, o poder do soberano com os súditos pelo degrau; num pacto ou liga, o do líder e o dos membros. A linha de baixo é a agenda do ano, que o Diretor decide para os blocos da IA.</p>
      {sc.all
        .filter((b) => b.renamable)
        .map((b) => (
          <RenameBloc key={b.id} id={b.id} name={b.name} />
        ))}
    </>
  );
}

/** the bloc the player leads can carry a name of its own */
export function RenameBloc({ id, name }: { id: string; name: string }) {
  const g = useGame();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(name);
  if (!editing)
    return (
      <p className="small bloc-rename">
        Você lidera <b>{name}</b>.{' '}
        <button className="link small" onClick={() => (setText(name), setEditing(true))}>
          Dar outro nome
        </button>
      </p>
    );
  return (
    <form
      className="bloc-rename row gap"
      onSubmit={(e) => {
        e.preventDefault();
        void g.act({ type: 'bloc.rename', treatyId: id, name: text }).then(() => setEditing(false));
      }}
    >
      <input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} aria-label="Nome do bloco" autoFocus />
      <button className="btn small primary" type="submit" disabled={!text.trim()}>
        Salvar
      </button>
      <button className="link small" type="button" onClick={() => setEditing(false)}>
        Cancelar
      </button>
    </form>
  );
}

// ------------------------------------------------------------------ Império: the ladder and the peoples
export function Ladder({ sc }: { sc: ScreenV }) {
  const e = sc.empire!;
  return (
    <>
      <Sec icon="crown">{e.name}</Sec>
      <div className="bk-ladder">
        {e.ladder.map((r) => (
          <div key={r.rung} className={`bk-rung${r.subjects.length ? ' has' : ''}`}>
            <h5>
              {r.label} <span className="small quiet">peso {r.weight}% no seu poder</span>
            </h5>
            <Chips>
              {r.rights.map((x) => (
                <Chip key={x}>{x}</Chip>
              ))}
            </Chips>
            <span className="who">
              {r.subjects.length ? (
                r.subjects.map((x) => (
                  <span key={x.id} className="bk-subj">
                    <StateFlag id={x.id} size={14} /> {x.name}
                    {x.via && <span className="sat">via {x.via}</span>}
                    {x.satisfaction !== undefined && <span className="sat">satisfação {x.satisfaction}</span>}
                  </span>
                ))
              ) : (
                <span className="quiet">ninguém</span>
              )}
            </span>
          </div>
        ))}
      </div>
      {e.id && <RenameBloc id={e.id} name={e.name} />}
    </>
  );
}

export function Peoples({ sc }: { sc: ScreenV }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!sc.peoples.length)
    return (
      <>
        <Sec icon="nation">Povos com Estado possível</Sec>
        <p className="small quiet">Nenhum povo do seu território tem Estado possível hoje.</p>
      </>
    );
  return (
    <>
      <Sec icon="nation">Povos com Estado possível</Sec>
      {sc.peoples.map((p) => (
        <div key={p.nation} className="bk-form">
          <span className="bk-pfl" aria-hidden>
            <Icon name="nation" />
          </span>
          <span className="small">
            <b>{p.name}</b> · {p.provinces.length} província{p.provinces.length === 1 ? '' : 's'}
            {p.heartland && <> · coração do reino</>}
            <span className="quiet"> · pedem {p.asksLabel}</span>
          </span>
          <button className="btn small" disabled={p.wait > 0} title={p.wait > 0 ? `Recusaram há pouco; nova oferta em ${p.wait === 1 ? '1 mês' : `${p.wait} meses`}.` : undefined} onClick={() => setOpen(open === p.nation ? null : p.nation)}>
            {p.wait > 0 ? `em ${p.wait} m` : 'Negociar'}
          </button>
          {p.movement && <Gauge value={p.movement.strength} label={p.movement.name} tone={p.movement.strength >= 30 ? 'warn' : 'ink'} />}
          <Gauge value={p.unrest} label="agitação" tone={p.unrest >= 40 ? 'bad' : 'ink'} />
          {open === p.nation && <DominionAudience sc={sc} people={p} />}
        </div>
      ))}
    </>
  );
}

function DominionAudience({ sc, people }: { sc: ScreenV; people: ScreenV['peoples'][number] }) {
  const g = useGame();
  const first = sc.grantRungs.find((r) => r.id === people.asks) ?? sc.grantRungs[0];
  const [rung, setRung] = useState<Rung>(first.id);
  const r = sc.grantRungs.find((x) => x.id === rung) ?? first;
  const [tribute, setTribute] = useState(r.usual);
  useEffect(() => setTribute(r.usual), [r.usual]);
  const o = useView((e) => e.releaseOffer(people.nation, rung, tribute / 100), [people.nation, rung, tribute]);
  return (
    <div className="bk-audience vk-box">
      <b>Audiência com a elite de {people.name}</b>
      <span className="small quiet">{people.name} nasceria como Estado próprio, no seu império.</span>
      <span className="bk-step">
        <b>1</b> Degrau
      </span>
      <div className="bk-seg" role="radiogroup" aria-label="Degrau">
        {sc.grantRungs.map((x) => (
          <button key={x.id} role="radio" aria-checked={rung === x.id} className={rung === x.id ? 'on' : ''} onClick={() => setRung(x.id)}>
            {x.label}
          </button>
        ))}
      </div>
      <span className="bk-step">
        <b>2</b> Tributo
      </span>
      <label className="row gap small">
        <input type="range" min={0} max={50} step={1} value={tribute} onChange={(e) => setTribute(Number(e.target.value))} aria-label="Tributo" />
        <span className="num">{tribute}% da renda</span>
        <span className="quiet">aceitam até {r.limit}%</span>
      </label>
      <span className="bk-step">
        <b>3</b> Resposta
      </span>
      {o?.blocked ? (
        <span className="small neg">{o.blocked}</span>
      ) : o ? (
        <>
          <Gauge value={Math.round(o.chance * 100)} label="chance de aceitarem hoje" shown={pct(o.chance)} tone={o.chance >= 0.6 ? 'good' : o.chance < 0.3 ? 'bad' : 'warn'} />
          <Chips>
            {o.reasons.map((x) => (
              <Chip key={x.text} tone={x.good ? 'good' : 'bad'}>
                {x.text}
              </Chip>
            ))}
          </Chips>
          <span className="gl-pair small">
            <span className="gl-line">
              <span className="g">ganha</span>
              <span>{o.gains.join(' · ')}</span>
            </span>
            <span className="gl-line">
              <span className="l">perde</span>
              <span>{o.losses.join(' · ')}</span>
            </span>
          </span>
          <button className="btn small primary" onClick={() => void g.act({ type: 'empire.release', nation: people.nation, rung, tribute: tribute / 100 })}>
            Propor {r.label} a {people.name}
          </button>
          <span className="small quiet">Se recusarem, nova oferta só em 12 meses.</span>
        </>
      ) : (
        <span className="small quiet">Calculando…</span>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ Pacto: running it, or founding one
export function PactCard({ p }: { p: NonNullable<ScreenV['pact']> }) {
  const g = useGame();
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => setSure(null), [g.rev]);
  return (
    <div className="vk-box bloc-box">
      <div className="vk-row">
        <StateFlag id={p.leader} size={30} />
        <div className="grow">
          <b>{p.name}</b>
          <span className="small quiet">
            {p.kindLabel} · {p.members.length} {p.members.length === 1 ? 'membro' : 'membros'} · {p.lead ? 'você lidera' : `liderado por ${p.leaderName}`}
          </span>
        </div>
      </div>
      <Gauge value={p.cohesion} label="coesão" tone={p.cohesion < p.leaveLine ? 'bad' : p.cohesion < 50 ? 'warn' : 'good'} trend={p.target > p.cohesion + 1 ? 'up' : p.target < p.cohesion - 1 ? 'down' : 'flat'} marks={[{ at: p.leaveLine, label: `abaixo de ${p.leaveLine}, membros saem`, start: true }]} />
      <span className="gl-pair small">
        {p.parts.map((x) => (
          <span key={x.text} className="gl-line">
            <span className={x.value >= 0 ? 'g' : 'l'}>
              {x.value >= 0 ? '+' : ''}
              {x.value}
            </span>
            <span>{x.text === 'base' ? 'base' : x.text}</span>
          </span>
        ))}
      </span>
      <Chips>
        {p.gains.map((x) => (
          <Chip key={x} tone="good">
            {x}
          </Chip>
        ))}
        {p.losses.map((x) => (
          <Chip key={x} tone="bad">
            {x}
          </Chip>
        ))}
      </Chips>
      {p.agenda && (
        <span className="bk-agenda small" title={p.agenda.why}>
          <Icon name={p.agenda.icon} /> agenda: {p.agenda.text}
        </span>
      )}
      <Sec icon="people">Membros</Sec>
      {p.members.map((m) => (
        <div key={m.id} className="vk-row">
          <StateFlag id={m.id} size={20} />
          <div className="grow">{m.loyalty === undefined ? <span className="small"><b>{m.name}</b> · líder</span> : <Gauge value={m.loyalty} label={m.name} shown={`lealdade ${m.loyalty}`} tone={m.loyalty < 40 ? 'bad' : 'ink'} />}</div>
          {p.lead && !m.leader && !p.confederation && (
            <button className="btn tiny ghost" title={p.costs.expel} onClick={() => void g.act({ type: 'bloc.expel', bloc: p.id, target: m.id })}>
              Expulsar
            </button>
          )}
        </div>
      ))}
      {p.invites.length > 0 && (
        <>
          <Sec icon="handshake">Convidar</Sec>
          {p.invites.map((x) => (
            <div key={x.id} className="vk-row">
              <StateFlag id={x.id} size={20} />
              <span className="grow small">
                <b>{x.name}</b> {x.blocked ? <span className="quiet">· {x.blocked}</span> : <span className="quiet">· {x.reasons.map((r) => r.text).join(' · ')}</span>}
              </span>
              {!x.blocked && <span className="num small">{pct(x.chance)}</span>}
              <button className="btn tiny" disabled={!!x.blocked} onClick={() => void g.act({ type: 'bloc.invite', bloc: p.id, target: x.id })}>
                Convidar
              </button>
            </div>
          ))}
        </>
      )}
      {p.lead && <RenameBloc id={p.id} name={p.name} />}
      {!p.confederation &&
        (sure ? (
          <span className="row gap">
            <button className="btn small danger" onClick={() => void g.act(p.lead ? { type: 'bloc.dissolve', bloc: p.id } : { type: 'bloc.leave', bloc: p.id })}>
              {p.lead ? 'Confirmar a dissolução' : 'Confirmar a saída'}
            </button>
            <button className="link small" onClick={() => setSure(null)}>
              Voltar
            </button>
          </span>
        ) : (
          <span className="row gap wrap">
            <button className="btn small ghost" onClick={() => setSure('x')}>
              <Icon name="break" /> {p.lead ? 'Dissolver o pacto' : 'Sair do pacto'}
            </button>
            <span className="small quiet">{p.lead ? p.costs.dissolve : p.costs.leave}</span>
          </span>
        ))}
    </div>
  );
}

export function FoundPact({ f }: { f: NonNullable<ScreenV['found']> }) {
  const g = useGame();
  const [identity, setIdentity] = useState<PactIdentity>('military');
  const id = f.identities.find((x) => x.id === identity)!;
  const [name, setName] = useState('');
  const [invites, setInvites] = useState<string[]>([]);
  useEffect(() => setInvites([]), [identity]);
  const toggle = (x: string) => setInvites((l) => (l.includes(x) ? l.filter((y) => y !== x) : [...l, x]));
  return (
    <>
      <Sec icon="alliance">Fundar um pacto</Sec>
      <span className="bk-step">
        <b>1</b> Requisitos
      </span>
      {f.requirements.map((r) => (
        <Req key={r.text} icon={r.icon} label={r.text} have={r.value} ok={r.ok} />
      ))}
      {f.blocked && <p className="small neg">{f.blocked}</p>}
      <span className="bk-step">
        <b>2</b> Identidade
      </span>
      <div className="bk-ids" role="radiogroup" aria-label="Identidade do pacto">
        {f.identities.map((x) => (
          <button key={x.id} role="radio" aria-checked={identity === x.id} className={`bk-id${identity === x.id ? ' on' : ''}`} onClick={() => setIdentity(x.id)}>
            <span className="ico">
              <Icon name={x.icon} />
            </span>
            <b>{x.label.charAt(0).toUpperCase() + x.label.slice(1)}</b>
            <Chips>
              {x.gains.map((t) => (
                <Chip key={t} tone="good">
                  {t}
                </Chip>
              ))}
              {x.losses.map((t) => (
                <Chip key={t} tone="bad">
                  {t}
                </Chip>
              ))}
            </Chips>
            {x.needs && <span className="bk-fit">exige: {x.needs}</span>}
          </button>
        ))}
      </div>
      <span className="bk-step">
        <b>3</b> Nome
      </span>
      <input value={name} maxLength={60} placeholder={id.names[0] ?? 'Nome do pacto'} onChange={(e) => setName(e.target.value)} aria-label="Nome do pacto" />
      <span className="row gap wrap">
        {id.names.map((n) => (
          <button key={n} className="btn tiny ghost" onClick={() => setName(n)}>
            {n}
          </button>
        ))}
      </span>
      <span className="bk-step">
        <b>4</b> Convites
      </span>
      {id.invites.length ? (
        id.invites.map((x) => (
          <label key={x.id} className={`vk-row bk-inv${x.blocked ? ' off' : ''}`}>
            <input type="checkbox" disabled={!!x.blocked} checked={invites.includes(x.id)} onChange={() => toggle(x.id)} />
            <StateFlag id={x.id} size={18} />
            <span className="grow small">
              <b>{x.name}</b> <span className="quiet">· {x.blocked ?? x.reasons.map((r) => r.text).join(' · ')}</span>
            </span>
            {!x.blocked && <span className="num small">{pct(x.chance)}</span>}
          </label>
        ))
      ) : (
        <p className="small quiet">Ninguém com relações acima de 20 para convidar agora.</p>
      )}
      <button className="btn small primary" disabled={!!f.blocked} onClick={() => void g.act({ type: 'bloc.found', identity, name: name.trim() || id.names[0] || '', invites })}>
        Fundar {name.trim() || id.names[0] || 'o pacto'}
      </button>
      <span className="small quiet">Cada convidado responde pela chance mostrada. Um pacto sem membros em 6 meses se desfaz.</span>
    </>
  );
}

// ------------------------------------------------------------------ Declarar guerra: who comes
export function WarCalls({ target }: { target: string }) {
  const rows = useView((e) => e.warCalls(target), [target]);
  if (!rows?.length) return null;
  const label = { yes: 'vem', maybe: 'talvez', no: 'fica' } as const;
  return (
    <div className="bk-call">
      <h5>
        <Icon name="swords" /> Quem vem para a guerra
      </h5>
      <ul>
        {rows.map((r) => (
          <li key={r.id}>
            <StateFlag id={r.id} size={16} />
            <span>
              {r.name} <span className="why">· {r.why}</span>
            </span>
            <span className={r.comes === 'no' ? 'no' : 'yes'}>{label[r.comes]}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ------------------------------------------------------------------ spec 0.6.1: entering the empire, and the ways in
/** Diplomacia › o Estado: "Propor entrada no império" — degrau, tributo, a posição de hoje com os motivos */
export function SubjectionOffer({ target }: { target: string }) {
  const g = useGame();
  const [rung, setRung] = useState('dominion');
  const [tribute, setTribute] = useState<number | null>(null);
  const base = useView((e) => e.subjectionOffer(target, rung, tribute === null ? NaN : tribute / 100), [target, rung, tribute]);
  if (!base) return null;
  const usual = base.rungs.find((r) => r.id === rung)?.usual ?? 10;
  const shown = tribute ?? usual;
  return (
    <div className="bk-subjection vk-box">
      <b>
        <Icon name="vassalage" /> Propor entrada no império
      </b>
      {base.blocked ? (
        <span className="small quiet">{base.blocked}</span>
      ) : (
        <>
          <span className="small quiet">{base.name} entra no seu império sem deixar de existir.</span>
          <div className="bk-seg" role="radiogroup" aria-label="Degrau">
            {base.rungs.map((r) => (
              <button key={r.id} role="radio" aria-checked={rung === r.id} className={rung === r.id ? 'on' : ''} onClick={() => (setRung(r.id), setTribute(null))}>
                {r.label}
              </button>
            ))}
          </div>
          <label className="row gap small">
            <input type="range" min={0} max={50} value={shown} onChange={(e) => setTribute(Number(e.target.value))} aria-label="Tributo" />
            <span className="num">tributo {shown}%</span>
            <span className="quiet">usual {usual}%</span>
          </label>
          <Gauge value={Math.max(0, Math.min(100, Math.round((base.S / Math.max(1, base.T)) * 50)))} label={`hoje: ${base.position}`} shown={`${base.S} / ${base.T}`} tone={base.S >= base.T ? 'good' : base.S >= base.T * 0.7 ? 'warn' : 'bad'} marks={[{ at: 50, label: 'aceitam', tone: 'ink' }]} />
          <Chips>
            {base.reasons.map((x) => (
              <Chip key={x.text} tone={x.good ? 'good' : 'bad'}>
                {x.text} {x.value > 0 ? '+' : ''}
                {x.value}
              </Chip>
            ))}
          </Chips>
          <span className="gl-pair small">
            <span className="gl-line">
              <span className="g">ganha</span>
              <span>{base.gains.join(' · ')}</span>
            </span>
            <span className="gl-line">
              <span className="l">perde</span>
              <span>{base.losses.join(' · ')}</span>
            </span>
          </span>
          <button
            className="btn small primary"
            onClick={() => {
              presetAudience(target, { topic: 'offer_subjection', rung: rung as 'dominion', tribute: shown });
              g.openAudience(target);
            }}
          >
            <Icon name="audience" /> Pedir audiência
          </button>
          <span className="small quiet">Só se negocia em audiência: lá eles pedem contrapartidas (subsídio, tratados, casamento…), e a conversa pesa. Recusada, nova proposta só em 12 meses.</span>
        </>
      )}
    </div>
  );
}

/** Página do Império: os caminhos para trazer alguém, com o que vale para você */
export function EmpireWays() {
  const ways = useView((e) => e.empireWays(), []);
  if (!ways?.length) return null;
  return (
    <>
      <Sec icon="handshake">Como trazer alguém</Sec>
      <ul className="bk-ways">
        {ways.map((w) => (
          <li key={w.id} className={w.blocked ? 'off' : ''}>
            <Icon name={w.icon} />
            <span>
              <b>{w.title}</b>
              {w.blocked && <span className="neg small"> · {w.blocked}</span>}
              <span className="small quiet"> {w.how}</span>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// ------------------------------------------------------------------ spec 0.6.4 blk-15: the page of one bloc
type DetailV = NonNullable<ReturnType<typeof E.blocDetail>>;

export function BlocPage({ id, manage }: { id: string; manage: (to: 'empire' | 'pact') => void }) {
  const g = useGame();
  const d = useView((e) => e.blocDetail(id), [id]) as DetailV | null | undefined;
  if (d === undefined) return <div className="quiet">Carregando…</div>;
  if (!d) return <p className="small quiet">Este bloco não existe mais.</p>;
  const state = (x: string) => g.setPanel({ kind: 'state', id: x });
  return (
    <div className="bk-page">
      <div className="vk-box bloc-box">
        <div className="vk-row">
          <StateFlag id={d.leader} size={30} />
          <div className="grow">
            <b>
              {d.name}
              {d.mine && <span className="bk-tag">você</span>}
            </b>
            <span className="small quiet">
              <Icon name={d.icon} /> {d.kindLabel} · liderado por{' '}
              <button className="link small" onClick={() => state(d.leader)}>
                {d.leaderName}
              </button>{' '}
              · desde {d.founded}
            </span>
          </div>
        </div>
        <Gauge value={d.strength.share * 100} label={`força · ${d.strength.rank}º de ${d.strength.of} blocos`} shown={d.strength.value} tone={d.mine ? 'gilt' : 'ink'} />
        <span className="gl-pair small">
          {d.strength.parts.map((x) => (
            <span key={x.text} className="gl-line">
              <span className="g">{x.value}</span>
              <span>{x.text}</span>
            </span>
          ))}
        </span>
        {d.cohesion && (
          <>
            <Gauge value={d.cohesion.value} label="coesão" tone={d.cohesion.value < d.cohesion.leaveLine ? 'bad' : d.cohesion.value < 50 ? 'warn' : 'good'} trend={d.cohesion.target > d.cohesion.value + 1 ? 'up' : d.cohesion.target < d.cohesion.value - 1 ? 'down' : 'flat'} marks={[{ at: d.cohesion.leaveLine, label: `abaixo de ${d.cohesion.leaveLine}, membros saem`, start: true }]} />
            <span className="gl-pair small">
              {d.cohesion.parts.map((x) => (
                <span key={x.text} className="gl-line">
                  <span className={x.value >= 0 ? 'g' : 'l'}>
                    {x.value >= 0 ? '+' : ''}
                    {x.value}
                  </span>
                  <span>{x.text}</span>
                </span>
              ))}
            </span>
          </>
        )}
        {d.agenda && (
          <span className="bk-agenda small">
            <Icon name={d.agenda.icon} /> agenda: {d.agenda.text} · {d.agenda.why} ({d.agenda.until} {d.agenda.until === 1 ? 'mês' : 'meses'})
          </span>
        )}
      </div>

      <Sec icon="people">Membros</Sec>
      {d.groups.map((grp) => (
        <div key={grp.label || grp.members[0]?.id} className="bk-group">
          {grp.label && (
            <span className="small">
              <b>{grp.label}</b>
              {grp.rights.length > 0 && <span className="quiet"> · {grp.rights.join(' · ')}</span>}
            </span>
          )}
          {grp.members.map((m) => (
            <button key={m.id} className={`bk-member${m.me ? ' me' : ''}`} onClick={() => state(m.id)} aria-label={`${m.name}, ${m.role} — abrir`}>
              <StateFlag id={m.id} size={20} />
              <span className="grow small">
                <b>{m.name}</b>
                {m.me && <span className="bk-tag">você</span>}
                <span className="quiet"> · {m.role} · força {m.power}</span>
              </span>
              {m.loyalty !== undefined && (
                <span className="bk-coh" title="lealdade ao líder">
                  lealdade
                  <span className="vk-bar">
                    <span className={m.loyalty < 40 ? 'bad' : ''} style={{ width: `${m.loyalty}%` }} />
                  </span>
                  {m.loyalty}
                </span>
              )}
            </button>
          ))}
        </div>
      ))}

      <Sec icon="balance">O que o bloco faz</Sec>
      <Chips>
        {d.gains.map((x) => (
          <Chip key={x} tone="good">
            {x}
          </Chip>
        ))}
        {d.losses.map((x) => (
          <Chip key={x} tone="bad">
            {x}
          </Chip>
        ))}
      </Chips>

      {d.wars.length > 0 && (
        <>
          <Sec icon="war">Guerras dos membros</Sec>
          {d.wars.map((w) => (
            <p key={w.id} className="small">
              <b>{w.name}</b>
              {w.mine && <span className="bk-tag">você</span>}
              <span className="quiet">
                {' '}
                · {w.attackers.join(', ')} contra {w.defenders.join(', ')}
              </span>
            </p>
          ))}
        </>
      )}

      <Sec icon="handshake">Você e o bloco</Sec>
      <div className="vk-box bk-you">
        <span className="small">{d.you.text}</span>
        {d.you.manage && (
          <button className="btn small" onClick={() => manage(d.you.manage!)}>
            Gerir
          </button>
        )}
        {d.you.join && (
          <span className="row gap wrap">
            <button className="btn small" disabled={!!d.you.join.blocked} title={d.you.join.blocked} onClick={() => void g.act({ type: 'diplo', action: 'join_union', target: d.you.join!.target })}>
              <Icon name="customs_union" /> Pedir adesão · {d.you.join.gain}
            </button>
            {!d.you.join.blocked && <STBar S={d.you.join.S} T={d.you.join.T} label={d.you.join.position} />}
          </span>
        )}
        {d.you.join?.blocked && <span className="small quiet">{d.you.join.blocked}</span>}
      </div>
    </div>
  );
}
