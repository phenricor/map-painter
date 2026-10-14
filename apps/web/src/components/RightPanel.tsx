import { PowersPanel } from './Powers';
import { useState } from 'react';
import { useGame } from '../game/GameContext';
import { BackLink } from './BackLink';
import type { CongressV } from '../game/types';
import { ProvincePanel } from './ProvincePanel';
import { StatePanel } from './StatePanel';
import { WarCard } from './WarCard';
import { StoryPanel } from './StoryPanel';
import { Icon } from './icons';
import { Empty, Info } from './ui';
import { StateFlag } from './Flag';
import { Sec } from './visual';
import { Sheet } from './Sheet';
import { useIsMobile } from '../lib/mobile';
import { Forecast, LobbyRow, ProposeBox, Stakes } from './CongressParts';

export function RightPanel() {
  const g = useGame();
  const mobile = useIsMobile();
  const p = g.panel;
  if (!p) return null;
  const title = p.kind === 'province' ? 'Província' : p.kind === 'state' ? 'Estado' : p.kind === 'war' ? 'Guerra' : p.kind === 'congress' ? 'Congresso' : p.kind === 'editor' ? 'Crônica' : 'Rankings';
  const body = (
    <>
      <BackLink />
      {p.kind === 'province' && <ProvincePanel id={p.id} />}
      {p.kind === 'state' && <StatePanel id={p.id} tab={p.tab} target={p.target} law={p.law} />}
      {p.kind === 'war' && <WarPanel id={p.id} tab={p.tab} />}
      {p.kind === 'congress' && <CongressPanel id={p.id} />}
      {p.kind === 'editor' && <StoryPanel />}
      {p.kind === 'powers' && <PowersPanel />}
    </>
  );
  // phones: a bottom sheet; the province panel opens low so the map stays in view
  if (mobile)
    return (
      <Sheet label={title} onClose={() => g.setPanel(null)} className={`kind-${p.kind}`} initial={p.kind === 'province' ? 'peek' : undefined} rememberAs={p.kind}>
        {body}
      </Sheet>
    );
  return (
    <aside className={`right panel kind-${p.kind}`} aria-label={title}>
      <button className="x panel-x" onClick={() => g.setPanel(null)} aria-label="Fechar painel (Esc)" title="Fechar (Esc)">
        ×
      </button>
      <div className="panel-scroll">{body}</div>
    </aside>
  );
}

function WarPanel({ id, tab }: { id: string; tab?: 'theaters' | 'seas' | 'plan' | 'commission' | 'peace' | 'sides' }) {
  const g = useGame();
  const w = g.views.wars.find((x) => x.id === id);
  if (!w)
    return (
      <div className="pad">
        <h2>Guerra encerrada</h2>
        <Empty>Esta guerra já terminou. Veja o desfecho no Diário.</Empty>
      </div>
    );
  return (
    <div className="pad-top">
      <WarCard war={w} interactive initialTab={tab} />
    </div>
  );
}

export function CongressCard({ c }: { c: CongressV }) {
  const g = useGame();
  const open = c.status === 'open';
  const [lobby, setLobby] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const vetoes = c.members.filter((m) => m.vetoes);
  const status = open
    ? `Rodada ${c.round} de ${c.rounds}`
    : c.status === 'awaiting'
      ? 'Decisão adotada, aguardando a resposta'
      : c.status === 'defied'
        ? 'Decisão recusada'
        : c.status === 'succeeded'
          ? 'Concluído com acordo'
          : 'Encerrado sem acordo';
  return (
    <article className="congress">
      <h3>Congresso de {c.city}</h3>
      <p className="serif">{c.topic}</p>
      <p className="small quiet">
        {status} · {c.region ?? c.area} <Info tip={`Concerto (${c.area}): coesão ${c.cohesion}. A decisão sai por maioria ponderada pelo prestígio.`} />
      </p>
      {/* spec 0.10.0 con-7: the player's standing first */}
      <div className={`cg-you ${c.you.status === 'seat' ? 'on' : ''}`}>
        <StateFlag id={g.views.top.player} size={16} />
        <b>{c.you.text}</b>
      </div>
      <Sec>
        Delegações <span className="small quiet">{c.members.length} presentes{c.absent.length ? ` · ${c.absent.length} ausentes` : ''}</span>
      </Sec>
      <ul className="plain cg-dels">
        {c.members.map((m) => (
          <li key={m.id} className={`cg-del${m.player ? ' me' : ''}`}>
            <span className="cg-del-n">
              <StateFlag id={m.id} size={14} />
              <span>{m.name}</span>
            </span>
            <span className="cg-del-m small quiet">
              {m.level !== undefined ? <InterestDots level={m.level} /> : <span />}
              <span className="num">{m.weight}</span>
            </span>
            {m.vetoes ? <span className="small warn">veto</span> : null}
          </li>
        ))}
        {c.absent.map((m) => (
          <li key={m.id} className="cg-del off">
            <span className="cg-del-n">
              <StateFlag id={m.id} size={14} />
              <span>{m.name}</span>
            </span>
            <span className="small quiet">ausente: {m.reason}</span>
          </li>
        ))}
        {c.withdrew.map((m) => (
          <li key={m.id} className="cg-del off">
            <span className="cg-del-n">
              <StateFlag id={m.id} size={14} />
              <span>{m.name}</span>
            </span>
            <span className="small quiet">retirou-se</span>
          </li>
        ))}
      </ul>
      {c.leftOut.length > 0 && <p className="small quiet">Fora, sem interesse em {c.region}: {c.leftOut.join(', ')}.</p>}
      {(c.guaranteed || vetoes.length > 0) && (
        <p className="small">
          {c.guaranteed && (
            <>
              Garantia por 10 anos <Info tip={`O acordo adotado ficará garantido para ${c.parties.join(', ')}: quem o romper enfrenta o concerto.`} />
            </>
          )}
          {c.guaranteed && vetoes.length > 0 && ' · '}
          {vetoes.length > 0 && (
            <>
              Podem vetar: {vetoes.map((m) => m.name).join(', ')} <Info tip={`Grandes potências com relação acima de 60 com ${c.subjectName ?? 'o Estado em questão'} vetam o que o prejudica.`} />
            </>
          )}
        </p>
      )}
      {c.pledge && open && <p className="small warn">{c.pledge.text}</p>}
      {c.ruling && <RulingBox r={c.ruling} />}
      <h4>{c.proposals.length === 1 && c.proposals[0].motion ? 'A pergunta ao congresso' : 'Propostas na mesa: alternativas'}</h4>
      {c.proposals.length === 0 && <Empty>Nenhuma proposta ainda.</Empty>}
      {open && c.proposals.length > 1 && <Standings c={c} />}
      <ul className="proposals">
        {c.proposals.map((p) => (
          <li key={p.id}>
            <p>
              <b>
                {p.by}
                {p.mine ? ' (você)' : ''}:
              </b>{' '}
              {p.description}
            </p>
            <Stakes title="Se aprovada" s={p.ifPass} />
            {p.contest && (
              <p className="small">
                <Icon name="congress" /> {p.contest.who} pode recusar a decisão · chance de acatar hoje {p.contest.accept}%
              </p>
            )}
            {p.ifFail && <Stakes title={p.ifFail.title} s={p.ifFail.stakes} />}
            {open ? (
              <Forecast p={p} />
            ) : (
              <p className="small quiet">
                {p.yes} a favor × {p.no} contra (ponderado)
              </p>
            )}
            {p.withdrawable && (
              <button className="link small" onClick={() => g.act({ type: 'congress.unpropose', congressId: c.id, proposalId: p.id })}>
                Retirar minha proposta
              </button>
            )}
            {p.myVote && <p className="small quiet">Seu voto: {p.myVote === 'yes' ? p.yesLabel.toLowerCase() : p.myVote === 'no' ? p.noLabel.toLowerCase() : 'abstenção'}</p>}
            {open && c.member && (
              <span className="seg">
                {(['yes', 'no', 'abstain'] as const).map((v) => {
                  // spec 0.10.0 con-5: what the vote costs with the powers that have a stake, under the button
                  const cost = v === 'abstain' ? [] : (p.voteCost?.[v] ?? []);
                  return (
                    <button key={v} className={(p.myVote ?? (p.mine ? 'yes' : undefined)) === v ? 'on' : ''} onClick={() => g.act({ type: 'congress.vote', congressId: c.id, proposalId: p.id, vote: v })}>
                      {v === 'yes' ? p.yesLabel : v === 'no' ? p.noLabel : 'Abster-se'}
                      {cost.length > 0 && <small className="cg-cost">{cost.map((x) => `${x.name} ${x.delta > 0 ? '+' : ''}${x.delta}`).join(' · ')}</small>}
                    </button>
                  );
                })}
              </span>
            )}
            {open && c.member && (
              <details className="cg-lobby" open={lobby === p.id} onToggle={(e) => setLobby((e.currentTarget as HTMLDetailsElement).open ? p.id : lobby === p.id ? null : lobby)}>
                <summary className="small">
                  <b>Negociar votos ({p.votes.filter((v) => v.id !== g.views.top.player && v.offers).length})</b>
                </summary>
                <ul className="plain cg-lobby-list">
                  {p.votes
                    .filter((v) => v.id !== g.views.top.player)
                    .map((v) => (
                      <LobbyRow key={v.id} c={c} p={p} v={v} />
                    ))}
                </ul>
              </details>
            )}
          </li>
        ))}
      </ul>
      {c.ifNone && c.proposals.length > 0 && <Stakes title={c.ifNone.title} s={c.ifNone.stakes} />}
      {open && c.member && <ProposeBox c={c} />}
      {open && c.member && !leaving && (
        <button className="btn small ghost" onClick={() => (c.withdrawCost ? setLeaving(true) : void g.act({ type: 'congress.withdraw', congressId: c.id }))}>
          Retirar a delegação
        </button>
      )}
      {open && c.member && leaving && c.withdrawCost && (
        <div className="cg-confirm">
          <b>Retirar a delegação?</b>
          <ul className="plain small">
            <li>
              Prestígio <span className="neg">−{c.withdrawCost.prestige}</span>
            </li>
            {c.withdrawCost.relations.map((r) => (
              <li key={r.name}>
                {r.name}, que contava com o seu voto <span className="neg">{r.delta}</span>
              </li>
            ))}
          </ul>
          <span className="row gap">
            <button className="btn small ghost" onClick={() => setLeaving(false)}>
              Ficar
            </button>
            <button className="btn small" onClick={() => (setLeaving(false), void g.act({ type: 'congress.withdraw', congressId: c.id }))}>
              Retirar
            </button>
          </span>
        </div>
      )}
    </article>
  );
}

/** spec 0.10.0 con-1: interest in the region, one to four dots (pouco, médio, alto, crítico) */
function InterestDots({ level }: { level: number }) {
  const names = ['nenhum', 'pouco', 'médio', 'alto', 'crítico'];
  return (
    <span className="cg-dots" title={`interesse ${names[level] ?? ''}`} aria-label={`interesse ${names[level] ?? ''}`}>
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  );
}

/** spec 0.5.0 bug-6: with alternatives on the table, only one passes — the widest margin without a veto; who leads now */
function Standings({ c }: { c: CongressV }) {
  const rows = c.proposals
    .map((p) => ({ p, margin: p.forecast ? p.forecast.yes - p.forecast.no : 0, veto: !!p.forecast?.vetoBy.length }))
    .sort((a, b) => Number(a.veto) - Number(b.veto) || b.margin - a.margin);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.margin)));
  return (
    <div className="cg-standings">
      <p className="small">
        <b>Só uma passa:</b> a de maior margem (a favor menos contra) sem veto. Cada delegação apoia no máximo uma, então propostas parecidas dividem os votos.
      </p>
      <ol className="plain">
        {rows.map(({ p, margin, veto }) => (
          <li key={p.id} className={p.forecast?.passes ? 'lead' : ''}>
            <span className="cg-st-name" title={p.description}>
              {p.forecast?.passes ? '▶ ' : ''}
              {p.by}
              {p.mine ? ' (você)' : ''}: <span className="quiet">{p.description}</span>
            </span>
            <span className="cg-st-bar" aria-hidden>
              <span className={margin >= 0 && !veto ? 'pos' : 'neg'} style={{ width: `${(Math.abs(margin) / max) * 100}%` }} />
            </span>
            <span className="num small">{veto ? 'veto' : `${margin > 0 ? '+' : margin < 0 ? '−' : ''}${Math.abs(margin)}`}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function CongressPanel({ id }: { id: string }) {
  const g = useGame();
  const c = g.views.congresses.find((x) => x.id === id);
  if (!c) return <Empty>Congresso não encontrado.</Empty>;
  return <CongressCard c={c} />;
}

/** spec 0.6.2 cgr-4: an adopted ruling waiting for its answer, or refused, and what followed */
function RulingBox({ r }: { r: NonNullable<CongressV['ruling']> }) {
  if (!r.decided)
    return (
      <p className="small warn ruling-box">
        <Icon name="calendar" /> Aguardando a resposta de {r.obligated} ({r.monthsLeft} {r.monthsLeft === 1 ? 'mês' : 'meses'}). Sem resposta no prazo, vale como acatada.
        {r.mine && ' A decisão está nos seus Alertas.'}
      </p>
    );
  if (r.decided === 'accepted') return <p className="small ruling-box">{r.obligated} acatou a decisão.</p>;
  return (
    <div className="small ruling-box vk-box">
      <b>{r.obligated} recusou a decisão.</b>
      <span>
        Sanções por mais {r.sanctionsLeft} meses: relações piores com {r.enforcers.join(', ') || 'os votantes'}, infâmia +{r.infamy}, embargo −{r.embargo}% da renda.
      </span>
      <span>{r.war ? `Coalizão em guerra para impô-la: ${r.war}.` : r.enforcers.length ? `${r.enforcers.join(', ')} podem impô-la pela guerra.` : 'Ninguém tem como impô-la.'}</span>
    </div>
  );
}

