import { useState } from 'react';
import { storageGet, storageSet } from '../game/GameContext';
import { useIsMobile } from '../lib/mobile';

const CARDS: { title: string; text: string }[] = [
  { title: 'Sua ambição é o roteiro', text: 'No painel à esquerda, declare o que seu Estado quer ser. Os marcos mostram o próximo passo, e o mundo reage a ele com oportunidades e complicações.' },
  { title: 'Um turno é um mês', text: 'Fim do turno (Espaço) avança um mês. Avançar até algo acontecer (Enter) corre o tempo e para quando algo exige você.' },
  { title: 'Eventos pedem decisões', text: 'Cada escolha mostra seus efeitos exatos. Esc adia a decisão; o prazo fica nos Alertas.' },
  { title: 'Diplomacia é conversa', text: 'Clique com o botão direito num país vizinho para pedir audiência ou abrir as ações diplomáticas. A barra mostra a posição deles contra o limiar de aceite.' },
  { title: 'A Sessão de governo', text: 'Na dúvida, abra Administração (ícone no canto) e toque em Sessão. O governo explica, aconselha e propõe ordens; nada acontece sem o seu clique.' },
];

/** phones: the same five cards in touch words (spec 0.5.0 ui-11): no keyboard, no mouse */
const TOUCH: { title: string; text: string }[] = [
  { title: 'Sua ambição é o roteiro', text: 'Toque no selo da ambição, no alto do mapa, para declarar o que seu Estado quer ser. Os marcos mostram o próximo passo, e o mundo reage com oportunidades e complicações.' },
  { title: 'Eventos pedem decisões', text: 'Cada escolha mostra seus efeitos exatos. “Decidir depois” guarda o evento nos Alertas, o sino da barra de baixo, até perto do prazo.' },
  { title: 'O tempo', text: 'Toque em ▶, no canto direito da barra, para avançar um mês. Segure para avançar até algo acontecer ou um ano inteiro. A barra rola para os lados com o que importa agora.' },
  { title: 'Diplomacia é conversa', text: 'Toque longo num país para pedir audiência ou abrir as ações diplomáticas. A conversa fica aberta até o fim do mês; a barra mostra a posição deles contra o limiar de aceite.' },
  { title: 'A Sessão de governo', text: 'Na dúvida, toque em Administração, na barra de baixo, e depois em Sessão. O governo explica, aconselha e propõe ordens; nada acontece sem o seu clique.' },
];

export function Tutorial() {
  const [i, setI] = useState(() => (storageGet('mp.tutorialDone') ? -1 : 0));
  const mobile = useIsMobile();
  if (i < 0) return null;
  const CARDS_NOW = mobile ? TOUCH : CARDS;
  const done = () => {
    storageSet('mp.tutorialDone', '1');
    setI(-1);
  };
  const c = CARDS_NOW[i];
  return (
    <div className="tutorial" role="dialog" aria-label="Primeiros passos">
      <div className="tut-steps" aria-hidden>
        {CARDS_NOW.map((_, k) => (
          <i key={k} className={k === i ? 'on' : k < i ? 'past' : ''} />
        ))}
      </div>
      <span className="tut-n small quiet">
        {i + 1} de {CARDS_NOW.length}
      </span>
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
          <button className="btn small primary" onClick={() => (i === CARDS_NOW.length - 1 ? done() : setI(i + 1))}>
            {i === CARDS_NOW.length - 1 ? 'Começar' : 'Próximo'}
          </button>
        </span>
      </div>
    </div>
  );
}
