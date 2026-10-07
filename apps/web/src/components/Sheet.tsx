// Bottom sheet for phones: panels slide up from the bottom bar with three heights (peek, half, full) and a
// drag handle, so the map stays visible above them.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { storageGet, storageSet } from '../game/GameContext';

export type Snap = 'peek' | 'half' | 'full';
const SNAP_VH: Record<Snap, number> = { peek: 0.3, half: 0.56, full: 0.9 };

export function Sheet(props: { label: string; onClose: () => void; children: ReactNode; className?: string; initial?: Snap; rememberAs?: string }) {
  // each kind of panel reopens at the height the player left it (a state's panel read at full height stays full)
  const key = `mp.sheet.${props.rememberAs ?? props.label}`;
  const remembered = (): Snap | undefined => {
    const v = storageGet(key);
    return v === 'peek' || v === 'half' || v === 'full' ? v : undefined;
  };
  const [snap, setSnapRaw] = useState<Snap>(() => props.initial ?? remembered() ?? 'half');
  const setSnap = (x: Snap | ((s: Snap) => Snap)) =>
    setSnapRaw((cur) => {
      const n = typeof x === 'function' ? x(cur) : x;
      if (n !== 'peek') storageSet(key, n);
      return n;
    });
  const [dragH, setDragH] = useState<number | null>(null);
  const start = useRef<{ y: number; h: number } | null>(null);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    setSnapRaw(props.initial ?? remembered() ?? 'half');
  }, [props.initial, props.rememberAs]);
  const avail = () => (ref.current?.parentElement?.clientHeight ?? window.innerHeight) || window.innerHeight;
  const onDown = (e: React.PointerEvent) => {
    start.current = { y: e.clientY, h: ref.current?.getBoundingClientRect().height ?? 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const s = start.current;
    if (!s) return;
    setDragH(Math.max(60, Math.min(avail() * 0.95, s.h + (s.y - e.clientY))));
  };
  const onUp = (e: React.PointerEvent) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    const h = dragH ?? s.h;
    setDragH(null);
    const moved = Math.abs(e.clientY - s.y);
    if (moved < 6) {
      // a tap on the handle cycles half → full → peek
      setSnap((x) => (x === 'half' ? 'full' : x === 'full' ? 'peek' : 'half'));
      return;
    }
    const frac = h / avail();
    if (frac < 0.16) return props.onClose();
    const best = (Object.keys(SNAP_VH) as Snap[]).reduce((a, b) => (Math.abs(SNAP_VH[b] - frac) < Math.abs(SNAP_VH[a] - frac) ? b : a));
    setSnap(best);
  };
  return (
    <aside ref={ref} className={`sheet snap-${snap} ${props.className ?? ''}`} aria-label={props.label} style={dragH !== null ? { height: dragH, transition: 'none' } : undefined}>
      <div className="sheet-handle" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} role="button" tabIndex={0} aria-label="Arrastar para redimensionar; tocar para alternar a altura" onKeyDown={(e) => e.key === 'Enter' && setSnap((x) => (x === 'half' ? 'full' : 'half'))}>
        <span />
      </div>
      <button className="x sheet-x" onClick={props.onClose} aria-label="Fechar">
        ×
      </button>
      <div className="sheet-body">{props.children}</div>
    </aside>
  );
}
