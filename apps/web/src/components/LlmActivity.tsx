// Background AI work (Director, Chronicle): a small chip while it runs, and a notice with a way out when
// the month cannot advance without the Director's answer (the engine would otherwise drop it).
import { useEffect, useState } from 'react';
import { useGame } from '../game/GameContext';
import { Icon } from './icons';
import { modelLabel, useModel } from './ModelPicker';
import { Tip } from './ui';

const FN_PT: Record<string, string> = { 'director.propose': 'Diretor escrevendo', 'director.blocs': 'Diretor pensando os blocos', 'chronicle.chapter': 'Anais sendo escritos', 'press.edition': 'Jornais sendo impressos', 'lives.chapter': 'Vidas sendo contadas', 'scene.text': 'Cena sendo escrita' };

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

export function LlmActivity() {
  const g = useGame();
  const now = useNow(g.thinking.length > 0);
  if (!g.thinking.length) return null;
  const dir = g.thinking.find((t) => t.fn === 'director.propose');
  const main = dir ?? g.thinking[0];
  const secs = Math.max(0, Math.floor((now - main.since) / 1000));
  return (
    <>
      <Tip
        tip={
          <span className="bd">
            A IA trabalha em segundo plano: você pode seguir jogando. As propostas do Diretor chegam como eventos assim que ficam prontas; se ainda não tiverem chegado dois meses depois, o jogo espera por elas ou segue com os eventos de reserva.
          </span>
        }
      >
        <span className="chip llm-busy" role="status">
          <Icon name="ai" /> <span className="chip-t">{FN_PT[main.fn] ?? 'IA trabalhando'}… </span>{secs}s
        </span>
      </Tip>
      {g.waitingLlm && dir && <WaitNotice secs={secs} />}
    </>
  );
}

function WaitNotice({ secs }: { secs: number }) {
  const g = useGame();
  const model = useModel('director');
  return (
    <div className="llm-wait" role="alert">
      <p>
        <Icon name="ai" /> O Diretor ainda está escrevendo os acontecimentos deste mês ({modelLabel(model)}, {secs}s).
      </p>
      <div className="row gap">
        <button className="btn small" onClick={g.skipLlmWait}>
          Seguir sem esperar
        </button>
        <span className="small quiet">Os eventos de reserva entram no lugar. Um modelo mais rápido para o Diretor fica em Configurações.</span>
      </div>
    </div>
  );
}
