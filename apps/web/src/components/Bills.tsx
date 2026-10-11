// Spec 0.11.0 ui-pau-1/ui-pau-2: the bills in debate. Each bill is a block (title, months left, the count with what
// changed since last month, a hook); the campaign, the extension and the detail open in modals; a voted bill asks the
// ruler to sanction or veto (or accept or impose) as the month's event. The numbers come from the engine, and every
// campaign shows, before it is run, where the count would settle.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { Badge, Info, Modal, Tip } from './ui';
import { Sec } from './visual';

type PolV = NonNullable<StateV['politics']>;
type BillsV = NonNullable<PolV['bills']>;
type BillV = BillsV['list'][number];
type Kind = 'speeches' | 'patronage' | 'crown';

const pct = (x: number) => `${Math.max(0, x)}%`;

/** the count: yes, undecided, no, with the majority mark */
export function Tally({ c, unit }: { c: { yes: number; no: number; undecided: number }; unit?: string }) {
  return (
    <span className="bill-tally" role="img" aria-label={`${c.yes} sim, ${c.undecided} indecisos, ${c.no} não${unit ? ` (${unit})` : ''}`}>
      <span className="y" style={{ width: pct(c.yes) }} />
      <span className="u" style={{ width: pct(c.undecided) }} />
      <span className="n" style={{ width: pct(c.no) }} />
      <i className="half" />
    </span>
  );
}

function Change({ b }: { b: BillV }) {
  if (!b.change || (!b.change.yes && !b.change.no)) return <span className="small quiet">sem mudança no mês</span>;
  const d = b.change.yes;
  return <span className={`small ${d > 0 ? 'pos' : d < 0 ? 'neg' : 'quiet'}`}>{d > 0 ? `▲ ${d} sim no mês` : d < 0 ? `▼ ${-d} sim no mês` : `não ${b.change.no > 0 ? '+' : '−'}${Math.abs(b.change.no)} no mês`}</span>;
}

export function BillsTab({ v, onLaws }: { v: PolV; onLaws: () => void }) {
  const [detail, setDetail] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<string | null>(null);
  const [decide, setDecide] = useState<string | null>(null);
  const g = useGame();
  const bills = v.bills;
  if (!bills) return null;
  const find = (id: string | null) => bills.list.find((b) => b.id === id);
  return (
    <div className="bills">
      <p className="small">
        <b>
          Pautas em debate: {bills.list.length} de {bills.max}
        </b>{' '}
        <Info tip={`Leis e reformas passam por pauta: ${bills.venue === 'chamber' ? 'os partidos votam pelas cadeiras' : 'os grupos votam na corte pelo peso que têm'}, e os votos mudam mês a mês com o humor, os movimentos e as campanhas. No fim, você sanciona ou veta. Não há capital político.`} />
      </p>
      {bills.list.length === 0 && (
        <div className="bill-empty">
          <p className="small quiet">Nenhuma pauta em debate. Abra uma pelas leis, ou peça uma pauta nova na Sessão de governo ou à Intervenção (abolir um privilégio, uma reforma agrária…).</p>
          <button className="btn small" onClick={onLaws}>
            Ver as leis
          </button>
        </div>
      )}
      {bills.list.map((b) => (
        <div key={b.id} className={`bill-block${b.result ? ' voted' : ''}`}>
          <button className="bill-head" onClick={() => setDetail(b.id)} aria-label={`${b.title}: detalhe`}>
            <span className="bill-title">
              <b>{b.title}</b>
              <span className="small quiet"> · {b.result ? 'votada' : `votação em ${b.monthsLeft} ${b.monthsLeft === 1 ? 'mês' : 'meses'}`}</span>
            </span>
            <span className="chev">›</span>
          </button>
          <Tally c={b.count} unit={b.unit} />
          <span className="bill-line">
            <span className="small">
              <b className="pos">{b.count.yes}</b> sim · <b className="quiet">{b.count.undecided}</b> indecisos · <b className="neg">{b.count.no}</b> não
            </span>
            <Change b={b} />
          </span>
          <span className="bill-hook small">
            {b.result ? <Badge tone="warn">decida</Badge> : <Badge tone={b.count.passes ? 'good' : 'neutral'}>{b.count.passes ? 'passaria hoje' : 'cairia hoje'}</Badge>} {b.hook}
          </span>
          <span className="bill-actions">
            {b.result ? (
              <button className="btn small primary" onClick={() => setDecide(b.id)}>
                {b.result.passed ? 'Sancionar ou vetar' : 'Aceitar ou impor'}
              </button>
            ) : (
              <>
                <button className="btn small primary" onClick={() => setCampaign(b.id)} disabled={!b.campaignOptions.some((o) => !o.blocked)}>
                  Campanha
                </button>
                {b.canExtend && (
                  <Tip tip={`Mais 3 meses de debate; custa ${b.extendCost}. Uma vez só.`}>
                    <button className="btn small" onClick={() => void g.act({ type: 'bill.extend', bill: b.id })}>
                      Prorrogar
                    </button>
                  </Tip>
                )}
              </>
            )}
          </span>
        </div>
      ))}
      {find(detail) && <BillDetail b={find(detail)!} onClose={() => setDetail(null)} />}
      {find(campaign) && <CampaignModal b={find(campaign)!} onClose={() => setCampaign(null)} />}
      {find(decide) && <DecisionModal b={find(decide)!} onClose={() => setDecide(null)} />}
    </div>
  );
}

/** pau-4: the campaigns open to the government, each with where the count would settle after it */
function CampaignModal({ b, onClose }: { b: BillV; onClose: () => void }) {
  const g = useGame();
  const [kind, setKind] = useState<Kind>((b.campaignOptions.find((o) => !o.blocked)?.kind as Kind) ?? 'speeches');
  const pat = b.campaignOptions.find((o) => o.kind === 'patronage');
  const undecided = (pat?.targets ?? []).slice().sort((x, y) => Math.abs(x.lean) - Math.abs(y.lean));
  const [target, setTarget] = useState<string>(undecided[0]?.id ?? '');
  const prev = useView((e) => e.campaignPreview(b.id, kind, kind === 'patronage' ? target : undefined), [b.id, kind, target]);
  const opt = b.campaignOptions.find((o) => o.kind === kind);
  const run = async () => {
    const r = await g.act({ type: 'bill.campaign', bill: b.id, kind, target: kind === 'patronage' ? target : undefined });
    if (r.ok) onClose();
  };
  return (
    <Modal
      title={`Campanha: ${b.title}`}
      onClose={onClose}
      footer={
        <button className="btn primary" disabled={!!opt?.blocked || (kind === 'patronage' && !target)} onClick={() => void run()}>
          Fazer campanha
        </button>
      }
    >
      <p className="small quiet">Uma campanha de cada tipo por pauta. Ela muda para onde os votos andam até a votação; o efeito aparece mês a mês.</p>
      <div className="bill-camps" role="radiogroup" aria-label="Tipo de campanha">
        {b.campaignOptions.map((o) => (
          <label key={o.kind} className={`check bill-camp${o.blocked ? ' off' : ''}`}>
            <input type="radio" name="camp" checked={kind === o.kind} disabled={!!o.blocked} onChange={() => setKind(o.kind as Kind)} />
            <span>
              <b>{o.label}</b> <span className="small quiet">· {o.cost}</span>
              {o.blocked && <span className="small neg"> · {o.blocked}</span>}
            </span>
          </label>
        ))}
      </div>
      {kind === 'patronage' && (
        <label className="field">
          <span>Para quem</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            {undecided.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} (inclinação {t.lean > 0 ? '+' : ''}
                {t.lean})
              </option>
            ))}
          </select>
        </label>
      )}
      {prev && (
        <div className="bill-prev">
          <Sec>O que muda</Sec>
          <p className="small">
            Tende a {prev.passesAfter ? 'passar' : 'cair'}: <b>{prev.before}%</b> → <b className={prev.after > prev.before ? 'pos' : ''}>{prev.after}%</b> de sim
          </p>
          {prev.losses.length > 0 && <p className="small neg">Perde: {prev.losses.join(' · ')}</p>}
          {!prev.ok && <p className="small neg">{prev.text}</p>}
        </div>
      )}
    </Modal>
  );
}

/** ui-pau-1: who votes how and why, the campaigns, the amendments, the count month by month, what passes */
export function BillDetail({ b, onClose }: { b: BillV; onClose: () => void }) {
  const g = useGame();
  const voters = b.voters.slice().sort((x, y) => y.lean - x.lean);
  const part = (parts: Record<string, number>) =>
    Object.entries(parts)
      .map(([k, n]) => `${k} ${n > 0 ? '+' : '−'}${Math.abs(n)}`)
      .join(' · ');
  return (
    <Modal title={b.title} onClose={onClose}>
      <p className="small">
        Pauta {b.origin}, {b.venue === 'chamber' ? 'na câmara' : 'na corte'}. {b.result ? `Votada: ${b.result.yes} a ${b.result.no}.` : `Votação em ${b.monthsLeft} ${b.monthsLeft === 1 ? 'mês' : 'meses'}${b.extended ? ' (prorrogada)' : ''}; tende a ${b.settle.passes ? 'passar' : 'cair'} (${b.settle.yesFinal}% de sim).`}
      </p>
      {b.summary && <p className="small quiet">{b.summary}</p>}
      <Tally c={b.count} unit={b.unit} />
      <Sec>Votos</Sec>
      <ul className="bill-voters">
        {voters.map((x) => (
          <li key={x.id}>
            <span className="bill-voter">
              {x.color && <i className="dot" style={{ background: x.color }} />}
              <b>{x.name}</b>
              <span className="small quiet">
                {' '}
                · {x.weight} {b.unit}
                {x.inGov ? ' · governo' : ''}
              </span>
            </span>
            <span className={`pill ${x.vote === 'yes' ? 'pos' : x.vote === 'no' ? 'neg' : ''}`}>{x.vote === 'yes' ? 'sim' : x.vote === 'no' ? 'não' : 'indeciso'}</span>
            <Tip tip={<span className="bd">Inclinação {x.lean} (−100 a 100), anda para {x.target}: {part(x.parts) || 'nada empurra'}.</span>}>
              <span className="num small">
                {x.lean > 0 ? '+' : ''}
                {x.lean} → {x.target}
              </span>
            </Tip>
          </li>
        ))}
      </ul>
      {b.campaigns.length > 0 && (
        <>
          <Sec>Campanhas</Sec>
          <ul className="bill-camps-list small">
            {b.campaigns.map((c, i) => (
              <li key={i} className={c.mine ? 'gilt' : ''}>
                {c.label}
              </li>
            ))}
          </ul>
        </>
      )}
      {b.clauses.length > 0 && (
        <>
          <Sec>Emendas</Sec>
          {b.clauses.map((c) => (
            <label key={c.id} className="check bill-clause">
              <input type="checkbox" checked={c.on} disabled={!b.government || !!b.result} onChange={(e) => void g.act({ type: 'bill.clause', bill: b.id, clause: c.id, on: e.target.checked })} />
              <span>
                <b>{c.label}</b>
                <span className="small quiet">
                  {' '}
                  · {c.effects}
                  {c.shifts.length ? ` · ${c.shifts.join(', ')}` : ''}
                </span>
              </span>
            </label>
          ))}
        </>
      )}
      <Sec>Se passar</Sec>
      {b.kind === 'law' ? <p className="small">{b.title}.</p> : <ul className="small">{b.effects.map((e, i) => <li key={i}>{e}</li>)}</ul>}
      {b.stances.length > 0 && (
        <ul className="small bill-stances">
          {b.stances.map((x, i) => (
            <li key={i}>
              <b>{x.group}</b> <span className={x.stance > 0 ? 'pos' : x.stance < 0 ? 'neg' : 'quiet'}>{x.stance > 0 ? `a favor (+${x.stance})` : x.stance < 0 ? `contra (${String(x.stance).replace('-', '−')})` : 'neutro'}</span>
              {x.why ? <span className="quiet">: {x.why}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {b.tally.length > 1 && (
        <>
          <Sec>Placar mês a mês</Sec>
          <div className="bill-history">
            {b.tally.map((t, i) => (
              <span key={i} className="bill-hrow">
                <span className="small quiet num">{i === 0 ? 'abertura' : `mês ${i}`}</span>
                <Tally c={t} />
                <span className="small num">{t.yes}</span>
              </span>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}

/** ui-pau-2: the vote is in; the ruler decides */
export function DecisionModal({ b, onClose }: { b: BillV; onClose: () => void }) {
  const g = useGame();
  if (!b.result) return null;
  const go = async (choice: 'sanction' | 'veto' | 'accept' | 'impose') => {
    const r = await g.act({ type: 'bill.decide', bill: b.id, choice });
    if (r.ok) onClose();
  };
  return (
    <Modal title={b.result.passed ? 'A pauta passou' : 'A pauta caiu'} onClose={onClose} className="bill-decision">
      <span className="tag">ACONTECIMENTO · VOTAÇÃO</span>
      <h3>{b.title}</h3>
      <p className="small">
        {b.venue === 'chamber' ? 'A câmara' : 'A corte'} votou <b>{b.result.yes}</b> a <b>{b.result.no}</b>. Decida até o fim do mês; sem decisão, {b.result.passed ? 'ela vira lei' : 'ela cai'}.
      </p>
      <Tally c={{ yes: b.result.yes, no: b.result.no, undecided: 0 }} />
      <div className="bill-dec-opts">
        {b.decisions.map((o) => (
          <div key={o.choice} className="opt">
            <button className={`btn small ${o.choice === 'sanction' || o.choice === 'accept' ? 'primary' : 'danger'}`} disabled={!!o.blocked} onClick={() => void go(o.choice)}>
              {o.label}
            </button>
            {o.blocked && <span className="small neg">{o.blocked}</span>}
            <div className="gl-list">
              {o.gains.length > 0 && (
                <div className="gl">
                  <span className="g">Ganha</span>
                  <span>{o.gains.join(' · ')}</span>
                </div>
              )}
              {o.losses.length > 0 && (
                <div className="gl">
                  <span className="l">Perde</span>
                  <span>{o.losses.join(' · ')}</span>
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** ui-pau-2: a voted bill shows once as the month's event, after the event cards (like the council's minutes) */
export function BillVoteWatcher() {
  const g = useGame();
  const pol = useView((e) => e.politics(), [g.views.top.turn]);
  const [seen, setSeen] = useState<string[]>([]);
  const b = pol?.bills?.list.find((x) => x.result && !seen.includes(x.id));
  if (!b || g.eventOpen || g.overlay) return null;
  return <DecisionModal b={b} onClose={() => setSeen((s) => [...s, b.id])} />;
}
