// Proposals received and foreign agents, as alert rows (spec 0.5.0 dip-4 / ui-6, dip-12): what accepting brings and
// costs, what refusing and ignoring cost, "Conversar" (the audience opens on the subject), a counter-offer for a
// purchase, one more tap before giving up land or sovereignty; and the power that funds agitators inside the country,
// with the casus belli and the protest.
import { useEffect, useState, type JSX } from 'react';
import { useGame, useView } from '../game/GameContext';
import type * as E from '@mp/engine';
import type { IncomingV } from '../game/types';
import { plural } from '../lib/format';
import { setAudienceIntent } from '../lib/audienceIntent';
import { Icon } from './icons';
import { diploIcon } from './Blocs';
import { PeaceLetterAlert } from './WarFlows';

/** Every incoming proposal and foreign-agent notice, ready for the alerts list. */
export function useIncomingAlerts(): JSX.Element[] {
  const g = useGame();
  const agents = useView((e) => e.agents(), []);
  return [...g.views.incoming.map((m) => (m.peace ? <PeaceLetterAlert key={`m${m.id}`} m={m} /> : <IncomingCard key={`m${m.id}`} m={m} />)), ...(agents ?? []).map((a) => <AgentsCard key={`ag${a.id}`} a={a} />)];
}

function GainsLosses({ title, gains, losses }: { title?: string; gains: string[]; losses: string[] }) {
  return (
    <>
      {title && <b className="gl-title">{title}:</b>}
      {gains.length > 0 && (
        <span className="gl-line">
          <span className="g">ganha</span>
          <span>{gains.join(' · ')}</span>
        </span>
      )}
      {losses.length > 0 && (
        <span className="gl-line">
          <span className="l">perde</span>
          <span>{losses.join(' · ')}</span>
        </span>
      )}
    </>
  );
}

export function IncomingCard({ m }: { m: IncomingV }) {
  const g = useGame();
  const [confirm, setConfirm] = useState(false);
  const [asking, setAsking] = useState(false);
  const [price, setPrice] = useState(m.counter ? Math.round(m.counter.price * 1.2) : 0);
  useEffect(() => {
    setConfirm(false);
    setAsking(false);
  }, [m.id]);
  const reply = (accept: boolean, counter?: number) => void g.act({ type: 'diplo.reply', messageId: m.id, accept, ...(counter !== undefined ? { price: counter } : {}) });
  const talk = () => {
    if (m.talkTopic) setAudienceIntent(m.from, m.talkTopic);
    g.openAudience(m.from);
  };
  const peace = m.action === 'propose_peace';
  return (
    <li className="alert msg incoming">
      <div className="alert-row">
        <span className={`ov-ico ${peace ? '' : 'gilt'}`}>
          <Icon name={peace ? 'peace' : diploIcon(m.action)} />
        </span>
        <span>
          <b>{m.text}</b>
          <span className="small">{m.expiresIn > 0 ? `Responda em ${plural(m.expiresIn, 'mês', 'meses')}.` : 'Responda este mês.'}</span>
        </span>
      </div>
      {(m.gains.length > 0 || m.losses.length > 0) && (
        <span className="gl-pair small">
          <GainsLosses title="Aceitar" gains={m.gains} losses={m.losses} />
          <b className="gl-title">Recusar:</b>
          <span className="gl-line">
            <span className="l">perde</span>
            <span>
              {m.refuse.join(' · ')} (sem resposta: {m.ignore[0]?.split(' ').pop()})
            </span>
          </span>
        </span>
      )}
      {m.favor && (
        // a favour called in (spec 0.5.0 con-4): what paying and refusing cost, before the click
        <span className="gl-pair small">
          {m.favor.acceptLoss && (
            <span className="gl-line">
              <span className="l">pagar</span>
              <span>{m.favor.acceptLoss}</span>
            </span>
          )}
          <span className="gl-line">
            <span className="l">recusar</span>
            <span>{m.favor.refuseLoss.join(' · ')}</span>
          </span>
        </span>
      )}
      {m.refuseWarning && <span className="small neg">{m.refuseWarning}</span>}
      {confirm && m.confirm ? (
        <div className="vk-box warn incoming-confirm">
          <b className="serif">{m.confirm}</b>
          <span className="row gap">
            <button className="btn small primary" onClick={() => reply(true)}>
              Confirmar
            </button>
            <button className="link small" onClick={() => setConfirm(false)}>
              Voltar
            </button>
          </span>
        </div>
      ) : asking && m.counter ? (
        <div className="vk-box incoming-confirm">
          <label className="small row gap">
            Pedir{' '}
            <input type="number" min={m.counter.price + 1} step={5} value={price} onChange={(e) => setPrice(Math.max(0, Math.round(Number(e.target.value) || 0)))} style={{ width: '6em' }} aria-label="Preço pedido" />
            <span className="quiet">
              oferecem {m.counter.price} · valor de referência {m.counter.base}
            </span>
          </label>
          <span className="row gap">
            <button className="btn small primary" onClick={() => reply(true, price)}>
              Pedir {price}
            </button>
            <button className="link small" onClick={() => setAsking(false)}>
              Voltar
            </button>
          </span>
        </div>
      ) : (
        <div className="row gap wrap incoming-acts">
          <button className="btn small primary" onClick={() => (m.confirm ? setConfirm(true) : reply(true))}>
            {m.confirm ? 'Aceitar…' : (m.favor?.accept ?? 'Aceitar')}
          </button>
          {peace && m.war ? (
            <button className="btn small" onClick={() => g.setPanel({ kind: 'war', id: m.war! })}>
              <Icon name="peace" /> Abrir na mesa de paz
            </button>
          ) : m.counter ? (
            <button className="btn small" onClick={() => setAsking(true)}>
              <Icon name="treasury" /> Pedir mais
            </button>
          ) : (
            <button className="btn small" onClick={talk}>
              <Icon name="audience" /> Conversar
            </button>
          )}
          <button className="btn small ghost" onClick={() => reply(false)}>
            Recusar
          </button>
        </div>
      )}
    </li>
  );
}

type AgentV = ReturnType<typeof E.agentsView>[number];

function AgentsCard({ a }: { a: AgentV }) {
  const g = useGame();
  const me = g.views.top.player;
  const capital = g.views.map.states[a.by]?.short ?? a.byName;
  return (
    <li className="alert war agents">
      <div className="alert-row">
        <span className="ov-ico bad">
          <Icon name="people" />
        </span>
        <span>
          <b>
            Agentes de {a.byName} financiam {a.movementName}
          </b>
          <span className="small">
            Força do movimento {a.from} → {a.to} {a.months === 0 ? 'neste mês' : `há ${plural(a.months, 'mês', 'meses')}`}. Relações com {a.byName} −15.
          </span>
        </span>
      </div>
      {a.cbUntil && (
        <span className="small agents-cb">
          <span className="tag war">casus belli: subversão · até {a.cbUntil}</span>
        </span>
      )}
      <div className="row gap wrap agents-acts">
        {a.protest ? (
          <span className="small quiet">{a.protest === 'stopped' ? `${a.byName} prometeu parar.` : `${a.byName} ignorou o protesto.`}</span>
        ) : (
          <button className="btn small" disabled={!!a.blocked} title={a.blocked ?? (a.S !== undefined ? `${a.position}, ${a.S}/${a.T}` : undefined)} onClick={() => void g.act({ type: 'diplo', action: 'protest', target: a.by })}>
            <Icon name="congress" /> Protestar em {capital}
            {a.position && <span className="quiet"> · {a.position}</span>}
          </button>
        )}
        <button className="link small" onClick={() => g.setPanel({ kind: 'state', id: me, tab: 'movements' })}>
          Ver o movimento
        </button>
      </div>
    </li>
  );
}
