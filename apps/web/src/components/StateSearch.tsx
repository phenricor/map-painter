// "Buscar Estado" (spec 0.5.0 ui-12): in Mais and in the Diplomacy tab; picking one opens its panel and centres
// the map on it.
import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useGame } from '../game/GameContext';
import { StateFlag } from './Flag';

const fold = (x: string) =>
  x
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

export function StateSearch(props: { autoFocus?: boolean; onPick?: (id: string) => void }) {
  const g = useGame();
  const [q, setQ] = useState('');
  const states = g.views.map.states;
  const hits = useMemo(() => {
    const k = fold(q.trim());
    if (!k) return [];
    const all = Object.keys(states).filter((id) => states[id]?.name);
    const starts = all.filter((id) => fold(states[id].name).startsWith(k));
    const has = all.filter((id) => !starts.includes(id) && fold(states[id].name).includes(k));
    return [...starts, ...has].sort((a, b) => (starts.includes(a) === starts.includes(b) ? states[a].name.localeCompare(states[b].name, 'pt') : starts.includes(a) ? -1 : 1)).slice(0, 8);
  }, [q, states]);
  const pick = (id: string) => {
    setQ('');
    props.onPick?.(id);
    g.setPanel({ kind: 'state', id });
    g.centerOn(id);
  };
  return (
    <div className="state-search">
      <label className="ss-field">
        <Search size="1.1em" aria-hidden />
        <input
          type="search"
          value={q}
          autoFocus={props.autoFocus}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && hits[0] && pick(hits[0])}
          placeholder="Buscar Estado (ex.: Marrocos)"
          aria-label="Buscar Estado"
          enterKeyHint="search"
        />
      </label>
      {q.trim() && (
        <ul className="ss-hits" role="listbox" aria-label="Estados encontrados">
          {hits.map((id) => (
            <li key={id}>
              <button role="option" aria-selected={false} onClick={() => pick(id)}>
                <StateFlag id={id} size={14} /> {states[id].name}
              </button>
            </li>
          ))}
          {!hits.length && <li className="small quiet">Nenhum Estado com esse nome.</li>}
        </ul>
      )}
    </div>
  );
}
