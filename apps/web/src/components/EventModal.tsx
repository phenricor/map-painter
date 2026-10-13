import { useGame, useView } from '../game/GameContext';
import { FitSeal } from './PoliticsLive';
import { Badge } from './ui';
import { plural } from '../lib/format';
import { Vignette } from './Vignettes';
import { Icon } from './icons';
import { Ring } from './visual';

export function EventModal() {
  const g = useGame();
  const ev = g.views.events.find((e) => e.uid === g.eventOpen);
  // spec 0.17.0 age-3: the agenda seal and the balance beside each choice, before the choice
  const advice = useView((e) => (g.eventOpen ? e.choiceAdvice(g.eventOpen) : Promise.resolve(null)), [g.eventOpen]);
  if (!ev) return null;
  const idx = g.views.events.indexOf(ev);
  const badge = ev.source === 'director' || ev.source === 'fallback' ? (ev.kind === 'complication' ? 'complicação' : ev.kind === 'opportunity' ? 'oportunidade' : null) : null;
  const left = Math.max(0, ev.expiresIn);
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
            {ev.choices.length > 1 && <Ring value={ev.total - left} total={ev.total} label={`Prazo: ${plural(left, 'mês', 'meses')}`} sub={left === 1 ? 'mês' : 'meses'} left />}
            <span className="small quiet">
              {g.views.events.length > 1 ? `${idx + 1} de ${g.views.events.length}` : ''}
              {ev.choices.length > 1 ? '' : `${g.views.events.length > 1 ? ' · ' : ''}decida em ${plural(left, 'mês', 'meses')}`}
            </span>
            {ev.generatedWithoutAi && (
              <span className="vk-chip ev-noai" title={`Evento montado pelo Diretor de reserva, com modelos do motor${ev.noAi ? ` (${ev.noAi})` : ' (sem IA)'}`}>
                gerado sem IA
              </span>
            )}
          </div>
          <h2 id="ev-title">{ev.title}</h2>
          {ev.why && <p className="small quiet ev-why">Por que agora: {ev.why}</p>}
          <div className="ev-text serif">
            {ev.text.split(/\n+/).map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
          {advice?.note && ev.choices.length > 1 && <p className="small quiet">{advice.note}</p>}
          <ul className="choices">
            {ev.choices.map((c) => (
              <li key={c.id}>
                <button className={`choice${c.default && ev.choices.length > 1 ? ' is-default' : ''}`} disabled={!!c.blocked} aria-disabled={!!c.blocked} onClick={() => g.act({ type: 'event.choose', uid: ev.uid, choiceId: c.id })}>
                  <span className="c-label">{c.label}</span>
                  {c.tooltipEffects && <span className="c-fx">{c.tooltipEffects}</span>}
                  {c.blocked && <span className="small neg c-blocked">{c.blocked}</span>}
                  {c.default && ev.choices.length > 1 && !c.blocked && <span className="small c-default">se o prazo vencer, esta é a escolha</span>}
                </button>
                {/* the seals sit outside the button: a tap on them opens their tip, never picks the choice */}
                {advice?.byChoice[c.id] && ev.choices.length > 1 && (
                  <span className="c-advice">
                    <FitSeal fit={advice.byChoice[c.id].fit} />
                    <Badge tone={advice.byChoice[c.id].verdict === 'vantajoso' ? 'good' : advice.byChoice[c.id].verdict === 'desvantajoso' ? 'bad' : 'neutral'}>{advice.byChoice[c.id].verdict}</Badge>
                  </span>
                )}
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
