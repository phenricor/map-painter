// A state's flag (docs/03 § 3.8): a real one from the bundle — the light PNG in lists and on the map, the SVG when
// large — or a composed one ("layout:#c1,#c2[:emblem]") drawn here for states with no historical flag.
import { useGame } from '../game/GameContext';

type FlagRef = { key: string } | { spec: string };

const PNG = import.meta.glob('../../../../packages/content/flags/png/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const SVG = import.meta.glob('../../../../packages/content/flags/svg/*.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const byKey = (m: Record<string, string>) => Object.fromEntries(Object.entries(m).map(([p, u]) => [p.split('/').pop()!.replace(/\.(png|svg)$/, ''), u]));
const PNG_URL = byKey(PNG);
const SVG_URL = byKey(SVG);

export function Flag({ flag, size = 14, label, large, fallback }: { flag?: FlagRef; size?: number; label?: string; large?: boolean; fallback?: string }) {
  const h = size;
  const w = Math.round(size * 1.5);
  if (flag && 'key' in flag) {
    const url = (large || size > 32 ? SVG_URL[flag.key] : PNG_URL[flag.key]) ?? PNG_URL[flag.key] ?? SVG_URL[flag.key];
    if (url)
      return <img className="flag" src={url} alt={label ?? ''} aria-hidden={label ? undefined : true} style={{ height: h, maxWidth: size * 2.2 }} loading="lazy" decoding="async" draggable={false} />;
  }
  const spec = flag && 'spec' in flag ? flag.spec : `plain:${fallback ?? '#888888'}`;
  return <ComposedFlag spec={spec} w={w} h={h} label={label} />;
}

function ComposedFlag({ spec, w, h, label }: { spec: string; w: number; h: number; label?: string }) {
  const [layout, cols = '#888888', emblem] = spec.split(':');
  const c = cols.split(',');
  const c0 = c[0] ?? '#888888';
  const c1 = c[1] ?? '#ffffff';
  const c2 = c[2] ?? c0;
  const body = (() => {
    switch (layout) {
      case 'tri_v':
        return (<><rect width="10" height="30" fill={c0} /><rect x="10" width="10" height="30" fill={c1} /><rect x="20" width="10" height="30" fill={c2} /></>);
      case 'tri_h':
        return (<><rect width="30" height="10" fill={c0} /><rect y="10" width="30" height="10" fill={c1} /><rect y="20" width="30" height="10" fill={c2} /></>);
      case 'bi_h':
        return (<><rect width="30" height="15" fill={c0} /><rect y="15" width="30" height="15" fill={c1} /></>);
      case 'bi_v':
        return (<><rect width="15" height="30" fill={c0} /><rect x="15" width="15" height="30" fill={c1} /></>);
      case 'cross':
        return (<><rect width="30" height="30" fill={c0} /><rect x="12" width="6" height="30" fill={c1} /><rect y="12" width="30" height="6" fill={c1} /></>);
      case 'nordic':
        return (<><rect width="30" height="30" fill={c0} /><rect x="8" width="5" height="30" fill={c1} /><rect y="12.5" width="30" height="5" fill={c1} /></>);
      case 'saltire':
        return (<><rect width="30" height="30" fill={c0} /><path d="M0 0L30 30M30 0L0 30" stroke={c1} strokeWidth="5" /></>);
      case 'canton':
        return (<><rect width="30" height="30" fill={c0} /><rect width="13" height="14" fill={c1} /></>);
      case 'border':
        return (<><rect width="30" height="30" fill={c1} /><rect x="4" y="4" width="22" height="22" fill={c0} /></>);
      case 'diagonal':
        return (<><rect width="30" height="30" fill={c0} /><path d="M0 30L30 0V30Z" fill={c1} /></>);
      default:
        return <rect width="30" height="30" fill={c0} />;
    }
  })();
  const ink = emblem ? (layout === 'tri_v' || layout === 'tri_h' ? c0 : c1) : '';
  return (
    <svg className="flag" width={w} height={h} viewBox="0 0 30 30" preserveAspectRatio="none" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      {body}
      {emblem && (
        <g transform="translate(15 15) scale(1 1)" fill={ink === c1 && (layout === 'tri_v' || layout === 'tri_h') ? c0 : ink} stroke="none">
          {EMBLEM[emblem] ?? null}
        </g>
      )}
    </svg>
  );
}

const EMBLEM: Record<string, JSX.Element> = {
  star: <path d="M0-5.5 1.6-1.7 5.5-1.7 2.4.7 3.5 4.6 0 2.3-3.5 4.6-2.4.7-5.5-1.7-1.6-1.7Z" />,
  crescent: <path d="M1.5-5a5.2 5.2 0 1 0 0 10a4.2 4.2 0 1 1 0-10Z" />,
  sun: <g><circle r="2.6" /><path d="M0-5.5V-3.6M0 5.5V3.6M-5.5 0H-3.6M5.5 0H3.6M-3.9-3.9-2.6-2.6M3.9 3.9 2.6 2.6M-3.9 3.9-2.6 2.6M3.9-3.9 2.6-2.6" strokeWidth="1" stroke="currentColor" /></g>,
  crown: <path d="M-5 3H5L5.5-3 2.5-.5 0-4-2.5-.5-5.5-3Z" />,
  eagle: <path d="M0-4.5 1.2-2.5 5.5-3.5 3-.5 5-.2 1.5 1 1 4.5H-1L-1.5 1-5-.2-3-.5-5.5-3.5-1.2-2.5Z" />,
  cross: <path d="M-1.2-5H1.2V-1.2H5V1.2H1.2V5H-1.2V1.2H-5V-1.2H-1.2Z" />,
  wreath: <path d="M-4.5 2.5A5 5 0 0 1-2-4.2L-1.4-3.4A4 4 0 0 0-3.6 2ZM4.5 2.5A5 5 0 0 0 2-4.2L1.4-3.4A4 4 0 0 1 3.6 2Z" />,
  circle: <circle r="4" />,
};

/** the flag of a state by id, from the map data (every live state is there) */
export function StateFlag({ id, size = 14, color, large }: { id: string; size?: number; color?: string; large?: boolean }) {
  const g = useGame();
  const st = g.views.map.states[id];
  const flag: FlagRef | undefined = st?.flag ?? (color ? { spec: `plain:${color}` } : undefined);
  return <Flag flag={flag} size={size} label={st ? `Bandeira: ${st.short}` : undefined} large={large} />;
}
