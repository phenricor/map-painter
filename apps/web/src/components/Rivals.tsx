// Diplomacia › Rivais (spec 0.30.0 AMB-9): rivalry is no longer declared — it is born of ambitions in the same field on
// the same area. Your rivals with the intensity and the ambitions in dispute, and the rivals of your rivals (potential
// friends). Each row: flag, name, relation and power compared; the rest in the tip. An accord ends a rivalry.
import { useState } from 'react';
import { useView } from '../game/GameContext';
import { StateFlag } from './Flag';
import { AccordModal } from './Power';
import { Badge, Empty, Info } from './ui';
import { Sec } from './visual';

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0');
const times = (x: number) => `×${String(x).replace('.', ',')}`;

export function Rivals({ onOpen }: { onOpen: (id: string) => void }) {
  const v = useView((e) => e.rivalsView(), []);
  const [accord, setAccord] = useState<string | null>(null);
  if (!v) return null;
  return (
    <div className="rivals">
      <p className="small quiet">
        Rivalidade nasce de ambições no mesmo campo sobre a mesma área.{' '}
        <Info tip="Contra um rival, uma vitória vale mais prestígio e uma exigência gera menos infâmia; as relações pioram com a intensidade. Quem rivaliza com os mesmos países que você aceita tratados com mais facilidade. Um acordo de esferas encerra a rivalidade sem fracasso." />
      </p>
      <Sec icon="insult">Seus rivais</Sec>
      {v.mine.length ? (
        <ul className="rivals-list">
          {v.mine.map((r) => (
            <li key={r.id}>
              <button className="link rivals-name" onClick={() => onOpen(r.id)}>
                <StateFlag id={r.id} /> {r.name}
              </button>
              <Badge tone={r.intensity >= 50 ? 'bad' : r.intensity >= 25 ? 'warn' : 'neutral'}>{r.intensity}</Badge>
              <span className={`num ${r.relation < 0 ? 'neg' : ''}`}>{signed(r.relation)}</span>
              <span className="num quiet">{times(r.power)}</span>
              <Info tip={`Disputa: ${r.over.join(', ')}.`} />
              <button className="btn tiny ghost" onClick={() => setAccord(r.id)}>
                Acordo
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty>Nenhum rival: ninguém disputa as áreas das suas ambições.</Empty>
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
              <Info tip={`Também rivaliza com ${r.against.join(' e ')}: aceita tratados com você com mais facilidade.`} />
            </li>
          ))}
        </ul>
      ) : (
        <Empty>{v.mine.length ? 'Ninguém mais rivaliza com os seus rivais.' : 'Sem rivais, ninguém está do mesmo lado.'}</Empty>
      )}
      {accord && <AccordModal target={accord} onClose={() => setAccord(null)} />}
    </div>
  );
}
