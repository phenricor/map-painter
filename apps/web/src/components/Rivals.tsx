// Diplomacia › Rivais (spec 0.10.0 riv-5): your declared rivals, the rivals of your rivals (potential friends) and who
// has declared you. Declaring is at the top; each row shows the flag, the name, the relation and the power compared,
// with the rest in the tip.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { StateFlag } from './Flag';
import { Icon } from './icons';
import { Empty, Info } from './ui';
import { Sec } from './visual';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const times = (x: number) => `×${String(x).replace('.', ',')}`;

export function Rivals({ onOpen }: { onOpen: (id: string) => void }) {
  const g = useGame();
  const v = useView((e) => e.rivalsView(), []);
  const [picking, setPicking] = useState(false);
  const [choice, setChoice] = useState('');
  const cands = useView((e) => (picking ? e.rivalCandidates() : Promise.resolve(null)), [picking]);
  if (!v) return null;
  if (!v.enabled) return <Empty>As rivalidades estão desligadas nesta partida.</Empty>;
  const full = v.mine.length >= v.slots;
  const declare = async () => {
    if (!choice) return;
    await g.act({ type: 'rival.declare', target: choice });
    setPicking(false);
    setChoice('');
  };
  return (
    <div className="rivals">
      <div className="rivals-head">
        <span className="small">
          {v.mine.length} de {v.slots} {v.slots === 1 ? 'rival' : 'rivais'}{' '}
          <Info tip="Rivais são opcionais. Contra um rival, uma vitória vale +50% de prestígio e uma exigência gera menos infâmia; as relações com ele pioram aos poucos. Quem rivaliza com os mesmos Estados que você aceita tratados com mais facilidade (+15)." />
        </span>
        {!picking ? (
          <button className="btn small" disabled={full} title={full ? 'Limite de rivais atingido: remova um antes.' : undefined} onClick={() => setPicking(true)}>
            <Icon name="insult" /> Declarar rival
          </button>
        ) : (
          <span className="rivals-pick">
            <select value={choice} onChange={(e) => setChoice(e.target.value)} aria-label="Escolher rival">
              <option value="">{cands ? (cands.length ? 'escolha…' : 'ninguém disponível') : '…'}</option>
              {(cands ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({times(c.power)})
                </option>
              ))}
            </select>
            <button className="btn small" data-primary disabled={!choice} onClick={() => void declare()}>
              Declarar
            </button>
            <button className="btn small ghost" onClick={() => setPicking(false)}>
              Cancelar
            </button>
          </span>
        )}
      </div>

      <Sec icon="insult">Seus rivais</Sec>
      {v.mine.length ? (
        <ul className="rivals-list">
          {v.mine.map((r) => (
            <li key={r.id}>
              <button className="link rivals-name" onClick={() => onOpen(r.id)}>
                <StateFlag id={r.id} /> {r.name}
              </button>
              <span className={`num ${r.relation < 0 ? 'neg' : ''}`}>{signed(r.relation)}</span>
              <span className="num quiet">{times(r.power)}</span>
              <Info
                tip={[
                  r.theyToo ? `${r.name} também declarou você rival.` : `${r.name} não declarou você rival.`,
                  r.comparable ? 'Poder comparável: rende prestígio todo mês.' : 'Poder desigual: não rende prestígio mensal.',
                ].join(' ')}
              />
              <button className="btn tiny ghost" disabled={!!r.removeBlock} title={r.removeBlock ?? `Custa ${v.removePrestige} de prestígio.`} onClick={() => void g.act({ type: 'rival.remove', target: r.id })}>
                Remover
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nenhum rival declarado.</Empty>
      )}

      <Sec icon="handshake">Rivais dos seus rivais</Sec>
      {v.ofRivals.length ? (
        <ul className="rivals-list">
          {v.ofRivals.map((r) => (
            <li key={r.id}>
              <button className="link rivals-name" onClick={() => onOpen(r.id)}>
                <StateFlag id={r.id} /> {r.name}
              </button>
              <span className={`num ${r.relation < 0 ? 'neg' : ''}`}>{signed(r.relation)}</span>
              <span className="num quiet">{times(r.power)}</span>
              <Info tip={`Também rivaliza com ${r.against.join(' e ')}: +15 na aceitação de tratados com você.`} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{v.mine.length ? 'Ninguém mais rivaliza com os seus rivais.' : 'Declare um rival para ver quem está do mesmo lado.'}</Empty>
      )}

      {v.by.length > 0 && (
        <>
          <Sec icon="war">Declararam você rival</Sec>
          <ul className="rivals-list">
            {v.by.map((r) => (
              <li key={r.id}>
                <button className="link rivals-name" onClick={() => onOpen(r.id)}>
                  <StateFlag id={r.id} /> {r.name}
                </button>
                <span className={`num ${r.relation < 0 ? 'neg' : ''}`}>{signed(r.relation)}</span>
                <span className="num quiet">{times(r.power)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
