import { useGame } from '../game/GameContext';
import { plural } from '../lib/format';
import { Vignette } from './Vignettes';
import { Icon } from './icons';

export function EventModal() {
  const g = useGame();
  const ev = g.views.events.find((e) => e.uid === g.eventOpen);
  if (!ev) return null;
  const idx = g.views.events.indexOf(ev);
  const badge = ev.source === 'director' || ev.source === 'fallback' ? (ev.kind === 'complication' ? 'complicação' : ev.kind === 'opportunity' ? 'oportunidade' : null) : null;
  return (
    <div className="modal-back event-back">
      <div className="modal event" role="dialog" aria-modal="true" aria-labelledby="ev-title">
        <div className="ev-art">
          <Vignette image={ev.image} />
        </div>
        <div className="ev-body">
          <div className="ev-meta">
            {badge && (
              <span className={`seal ${ev.kind}`}>
                <Icon name={ev.kind} /> {badge}
              </span>
            )}
            {!badge && <Icon name={ev.kind} className="ev-kind" />}
            <span className="small quiet">
              {g.views.events.length > 1 ? `${idx + 1} de ${g.views.events.length} · ` : ''}decida em {plural(Math.max(0, ev.expiresIn), 'mês', 'meses')}
            </span>
          </div>
          <h2 id="ev-title">{ev.title}</h2>
          <div className="ev-text serif">
            {ev.text.split(/\n+/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          <ul className="choices">
            {ev.choices.map((c) => (
              <li key={c.id}>
                <button className="choice" onClick={() => g.act({ type: 'event.choose', uid: ev.uid, choiceId: c.id })}>
                  <span className="c-label">{c.label}</span>
                  {c.tooltipEffects && <span className="c-fx">{c.tooltipEffects}</span>}
                </button>
              </li>
            ))}
          </ul>
          <button className="btn small ghost" onClick={() => g.postponeEvent(ev.uid)}>
            Decidir depois <kbd>Esc</kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
