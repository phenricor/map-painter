import { useState } from 'react';
import { storageGet, storageSet } from '../game/GameContext';

const CARDS: { title: string; text: string }[] = [
  { title: 'Sua ambição é o roteiro', text: 'No painel à esquerda, declare o que seu Estado quer ser. Os marcos mostram o próximo passo, e o mundo reage a ele com oportunidades e complicações.' },
  { title: 'Um turno é um mês', text: 'Fim do turno (Espaço) avança um mês. Avançar até algo acontecer (Enter) corre o tempo e para quando algo exige você.' },
  { title: 'Eventos pedem decisões', text: 'Cada escolha mostra seus efeitos exatos. Esc adia a decisão; o prazo fica nos Alertas.' },
  { title: 'Diplomacia é conversa', text: 'Clique com o botão direito num país vizinho para pedir audiência ou abrir as ações diplomáticas. A barra mostra a posição deles contra o limiar de aceite.' },
  { title: 'O Conselheiro explica', text: 'Na dúvida, pergunte ao Conselheiro (ícone no canto). Ele não muda nada no mundo, só explica o que está acontecendo.' },
];

export function Tutorial() {
  const [i, setI] = useState(() => (storageGet('mp.tutorialDone') ? -1 : 0));
  if (i < 0) return null;
  const done = () => {
    storageSet('mp.tutorialDone', '1');
    setI(-1);
  };
  const c = CARDS[i];
  return (
    <div className="tutorial" role="dialog" aria-label="Primeiros passos">
      <div className="tut-steps" aria-hidden>
        {CARDS.map((_, k) => (
          <i key={k} className={k === i ? 'on' : k < i ? 'past' : ''} />
        ))}
      </div>
      <h3>{c.title}</h3>
      <p>{c.text}</p>
      <div className="row between">
        <button className="link small" onClick={done}>
          Pular
        </button>
        <span className="row gap">
          {i > 0 && (
            <button className="btn small ghost" onClick={() => setI(i - 1)}>
              Voltar
            </button>
          )}
          <button className="btn small primary" onClick={() => (i === CARDS.length - 1 ? done() : setI(i + 1))}>
            {i === CARDS.length - 1 ? 'Começar' : 'Próximo'}
          </button>
        </span>
      </div>
    </div>
  );
}
