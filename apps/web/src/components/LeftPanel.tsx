import { useEffect, useState } from 'react';
import { Sheet } from './Sheet';
import { isMobileNow, useIsMobile } from '../lib/mobile';
import { useGame } from '../game/GameContext';
import { AmbitionsSheet } from './Power';

/** The ambitions (spec 0.30.0): phones get a chip with the lead ambition that opens the sheet; desktop, the left panel. */
export function LeftPanel() {
  const g = useGame();
  const mobile = useIsMobile();
  const [open, setOpen] = useState(() => !isMobileNow());
  // the chip shows the most advanced ambition (the one the Director serves)
  const amb = g.views.ambitions.list.slice().sort((a, b) => b.progress - a.progress)[0];
  // desktop: the first turn without an ambition (or the guide) asks for the panel
  useEffect(() => {
    if (!mobile && g.sheet === 'ambition') {
      setOpen(true);
      g.setSheet(null);
    }
  }, [mobile, g.sheet]);
  const content = (
    <>
      <AmbitionsSheet />
      {g.advancing && <p className="quiet small">Avançando o tempo…</p>}
    </>
  );
  if (mobile) {
    if (g.sheet !== 'ambition')
      return (
        <button className="amb-chip" onClick={() => g.setSheet('ambition')} aria-label={amb ? `Ambições: ${amb.title}, ${Math.round(amb.progress * 100)}%` : 'Declarar ambição'}>
          <span className="amb-chip-title">{amb ? amb.title : 'Declarar ambição'}</span>
          {amb && <span className="amb-chip-pct">{Math.round(amb.progress * 100)}%</span>}
        </button>
      );
    return (
      <Sheet label="Ambições" onClose={() => g.setSheet(null)} className="left-sheet">
        {content}
      </Sheet>
    );
  }
  if (!open)
    return (
      <button className="left-tab" onClick={() => setOpen(true)} aria-label="Abrir o painel das ambições">
        <span>Ambições</span>
      </button>
    );
  return (
    <aside className="left panel" aria-label="Ambições">
      <button className="collapse" onClick={() => setOpen(false)} aria-label="Recolher painel" title="Recolher">
        ‹
      </button>
      {content}
    </aside>
  );
}
