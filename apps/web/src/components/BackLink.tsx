// "‹ Voltar a…" at the head of a panel opened from another panel or from the Ambition (spec 0.5.0 ui-12).
import { ChevronLeft } from 'lucide-react';
import { useGame, type BackEntry } from '../game/GameContext';
import { content } from '../lib/content';

function backLabel(e: BackEntry, names: (id: string) => string | undefined, war: (id: string) => string | undefined, congress: (id: string) => string | undefined): string {
  switch (e.kind) {
    case 'ambition':
      return 'Voltar à Ambição';
    case 'state':
      return `Voltar a ${names(e.id) ?? 'o Estado'}`;
    case 'province':
      return `Voltar a ${content().province.get(e.id)?.name ?? 'a província'}`;
    case 'war':
      return `Voltar à ${war(e.id) ?? 'guerra'}`;
    case 'congress':
      return `Voltar ao Congresso${congress(e.id) ? ` de ${congress(e.id)}` : ''}`;
    case 'advisor':
      return 'Voltar ao Conselheiro';
    case 'powers':
      return 'Voltar aos Rankings';
    case 'editor':
      return 'Voltar à Intervenção';
  }
  return 'Voltar';
}

export function BackLink() {
  const g = useGame();
  const last = g.back[g.back.length - 1];
  if (!last) return null;
  const label = backLabel(
    last,
    (id) => g.views.map.states[id]?.name,
    (id) => g.views.wars.find((w) => w.id === id)?.name,
    (id) => g.views.congresses.find((c) => c.id === id)?.city,
  );
  return (
    <button className="link small back-link" onClick={g.goBack}>
      <ChevronLeft size="1.1em" aria-hidden /> {label}
    </button>
  );
}
