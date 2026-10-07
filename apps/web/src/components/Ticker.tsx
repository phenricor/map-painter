import { useEffect, useRef, useState } from 'react';
import { useGame } from '../game/GameContext';
import type { TickerItem } from '../game/types';
import { MONTHS_PT } from '../lib/format';

function turnLabel(turn: number): string {
  const m = turn % 12;
  const y = 1840 + Math.floor(turn / 12);
  return `${MONTHS_PT[m]} ${y}`;
}

export function Ticker() {
  const g = useGame();
  const [all, setAll] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const items = g.ticker.filter((t) => all || t.importance >= 2 || t.interrupt || t.ref);
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [items.length, expanded]);
  if (!g.ticker.length) return null;
  const open = (t: TickerItem) => {
    const r = t.ref;
    if (!r) return;
    if (r.kind === 'province') g.setPanel({ kind: 'province', id: r.id });
    else if (r.kind === 'state') g.setPanel({ kind: 'state', id: r.id });
    else if (r.kind === 'war') g.setPanel({ kind: 'war', id: r.id });
    else if (r.kind === 'congress') g.setPanel({ kind: 'congress', id: r.id });
    else if (r.kind === 'event') g.openEvent(r.id);
  };
  return (
    <section className={`ticker ${expanded ? 'expanded' : ''}`} aria-label="Acontecimentos recentes" aria-live="polite">
      {items.length === 0 && <p className="ticker-empty quiet">Nada de relevante neste período.</p>}
      <ol ref={listRef} hidden={items.length === 0}>
        {items.map((t, i) => (
          <li key={i} className={`imp${t.importance}${t.interrupt ? ' int' : ''}`}>
            <span className="when">{turnLabel(t.turn)}</span>
            {t.ref ? (
              <button className="link" onClick={() => open(t)}>
                {t.text}
              </button>
            ) : (
              <span>{t.text}</span>
            )}
          </li>
        ))}
      </ol>
      <div className="ticker-ctl">
        <button className="link small" onClick={() => setExpanded((x) => !x)}>
          {expanded ? 'Recolher' : 'Expandir'}
        </button>
        <button className="link small" onClick={() => setAll((x) => !x)}>
          {all ? 'Só o importante' : `Tudo (${g.ticker.length})`}
        </button>
        {!g.advancing && (
          <button className="link small" onClick={g.clearTicker} aria-label="Fechar notícias">
            Fechar
          </button>
        )}
      </div>
    </section>
  );
}
