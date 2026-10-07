import { useGame } from '../game/GameContext';
import type { CongressV } from '../game/types';
import { ProvincePanel } from './ProvincePanel';
import { StatePanel } from './StatePanel';
import { WarCard } from './WarCard';
import { EditorPanel } from './EditorPanel';
import { Empty } from './ui';

export function RightPanel() {
  const g = useGame();
  const p = g.panel;
  if (!p) return null;
  const title = p.kind === 'province' ? 'Província' : p.kind === 'state' ? 'Estado' : p.kind === 'war' ? 'Guerra' : p.kind === 'congress' ? 'Congresso' : p.kind === 'editor' ? 'Intervenção' : 'Conselheiro';
  return (
    <aside className={`right panel kind-${p.kind}`} aria-label={title}>
      <button className="x panel-x" onClick={() => g.setPanel(null)} aria-label="Fechar painel (Esc)" title="Fechar (Esc)">
        ×
      </button>
      <div className="panel-scroll">
        {p.kind === 'province' && <ProvincePanel id={p.id} />}
        {p.kind === 'state' && <StatePanel id={p.id} tab={p.tab} target={p.target} />}
        {p.kind === 'war' && <WarPanel id={p.id} />}
        {p.kind === 'congress' && <CongressPanel id={p.id} />}
        {p.kind === 'editor' && <EditorPanel />}
        {p.kind === 'advisor' && <AdvisorPanel />}
      </div>
    </aside>
  );
}

function WarPanel({ id }: { id: string }) {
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
      <WarCard war={w} interactive />
    </div>
  );
}

export function CongressCard({ c }: { c: CongressV }) {
  const g = useGame();
  const open = c.status === 'open';
  return (
    <article className="congress">
      <h3>Congresso de {c.city}</h3>
      <p className="serif">{c.topic}</p>
      <p className="small quiet">
        {open ? `Rodada ${c.round} de ${c.rounds}` : c.status === 'succeeded' ? 'Concluído com acordo' : 'Encerrado sem acordo'}
        {c.member ? ' — você tem assento' : ' — você não tem assento'}
      </p>
      <p className="small">Delegações: {c.members.map((m) => m.name).join(', ')}</p>
      <h4>Propostas na mesa</h4>
      {c.proposals.length === 0 && <Empty>Nenhuma proposta ainda.</Empty>}
      <ul className="proposals">
        {c.proposals.map((p) => {
          const yes = p.votes.filter((v) => v.vote === 'yes').length;
          const no = p.votes.filter((v) => v.vote === 'no').length;
          return (
            <li key={p.id}>
              <p>
                <b>{p.by}:</b> {p.description}
              </p>
              <p className="small quiet">
                {yes} a favor, {no} contra{p.myVote ? `; seu voto: ${p.myVote === 'yes' ? 'sim' : p.myVote === 'no' ? 'não' : 'abstenção'}` : ''}
              </p>
              {open && c.member && (
                <span className="seg">
                  {(['yes', 'no', 'abstain'] as const).map((v) => (
                    <button key={v} className={p.myVote === v ? 'on' : ''} onClick={() => g.act({ type: 'congress.vote', congressId: c.id, proposalId: p.id, vote: v })}>
                      {v === 'yes' ? 'Apoiar' : v === 'no' ? 'Rejeitar' : 'Abster-se'}
                    </button>
                  ))}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {open && c.member && (
        <button className="btn small ghost" onClick={() => g.act({ type: 'congress.withdraw', congressId: c.id })}>
          Retirar a delegação
        </button>
      )}
    </article>
  );
}

function CongressPanel({ id }: { id: string }) {
  const g = useGame();
  const c = g.views.congresses.find((x) => x.id === id);
  if (!c) return <Empty>Congresso não encontrado.</Empty>;
  return <CongressCard c={c} />;
}

function AdvisorPanel() {
  const g = useGame();
  const qs = ['O que está acontecendo?', 'Como avanço no próximo marco?', 'Quem são meus aliados naturais?', 'Por que meus vizinhos estão hostis?'];
  return (
    <div className="advisor">
      <h2>Conselheiro</h2>
      <p className="serif">O Conselheiro é o Diretor Narrativo falando em modo explicação: lê o estado do mundo e responde sem alterar nada.</p>
      <ul className="plain">
        {qs.map((q) => (
          <li key={q}>
            <button className="btn small ghost" disabled>
              {q}
            </button>
          </li>
        ))}
      </ul>
      <p className="note">
        {g.llm.online
          ? 'O servidor de IA está ativo, mas a conversa com o Conselheiro ainda não foi ligada nesta versão da interface.'
          : 'O Conselheiro precisa do servidor de IA, que não respondeu. Enquanto isso, o painel de Ambição mostra a dica do marco atual.'}
      </p>
    </div>
  );
}
