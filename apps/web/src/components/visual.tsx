// The visual vocabulary (docs/specs/0.5.0 § 0, principle 9 "mostrar antes de dizer"): eight small pieces that always
// mean the same thing on every screen, so state and numbers are read as shapes before they are read as sentences.
// Ring = time left; Gauge = where a value sits against the line where something happens; Pips = risk in four steps;
// Chip = a cost or a duration with its fixed icon; Req = have / need; MiniMap = where; Spark = where it is heading;
// FlagStack = who takes part.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { loadGeometry, type Geometry } from '../lib/geometry';
import { Icon } from './icons';
import { StateFlag } from './Flag';

type Tone = 'ink' | 'good' | 'bad' | 'gilt' | 'warn';

/** Time ring: `value` of `total` (months done, or months left when `left`). */
export function Ring({ value, total, label, sub, left }: { value: number; total: number; label?: string; sub?: string; left?: boolean }) {
  const p = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
  const shown = left ? total - value : value;
  return (
    <span className="vk-ring" role="img" aria-label={label ?? `${value} de ${total}`}>
      <svg viewBox="0 0 36 36" aria-hidden="true">
        <circle cx="18" cy="18" r="15" />
        <circle className="arc" cx="18" cy="18" r="15" pathLength={100} strokeDasharray={`${Math.round(p * 100)} 100`} />
      </svg>
      <b>
        {Math.round(shown)}
        <small>{sub ?? `de ${total}`}</small>
      </b>
    </span>
  );
}

export interface GaugeMark {
  at: number;
  label?: string;
  tone?: Tone;
  /** put the label to the right of the mark (for marks near the left edge) */
  start?: boolean;
}

/** A value on a bar with the lines where something happens (revolt at 60, peace at 70…). */
export function Gauge({ value, max = 100, min = 0, label, shown, tone = 'ink', marks = [], trend }: { value: number; max?: number; min?: number; label?: ReactNode; shown?: ReactNode; tone?: Tone; marks?: GaugeMark[]; trend?: 'up' | 'down' | 'flat' }) {
  const pct = (v: number) => Math.max(0, Math.min(100, ((v - min) / (max - min || 1)) * 100));
  const arrow = trend === 'up' ? ' ▲' : trend === 'down' ? ' ▼' : '';
  return (
    <span className="vk-gauge">
      {(label !== undefined || shown !== undefined) && (
        <span className="vk-gauge-top">
          <span>{label}</span>
          <b className={tone === 'bad' ? 'neg' : tone === 'good' ? 'pos' : ''}>
            {shown ?? Math.round(value)}
            {arrow}
          </b>
        </span>
      )}
      <span className={`vk-bar ${marks.some((m) => m.label) ? 'has-labels' : ''}`} role="meter" aria-valuenow={Math.round(value)} aria-valuemin={min} aria-valuemax={max}>
        <span className={tone} style={{ width: `${pct(value)}%` }} />
        {marks.map((m, i) => (
          <i key={i} className={`${m.tone ?? 'bad'} ${m.start ? 'start' : ''}`} style={{ left: `${pct(m.at)}%` }} data-l={m.label} />
        ))}
      </span>
    </span>
  );
}

/** Risk in four steps, always with the word beside it. */
export function Pips({ level, of = 4, label, tone }: { level: number; of?: number; label?: string; tone?: 'low' | 'mid' | 'high' }) {
  const t = tone ?? (level <= 1 ? 'low' : level === 2 ? 'mid' : 'high');
  return (
    <span className="vk-pips-wrap" aria-label={label ? `${label}: ${level} de ${of}` : `${level} de ${of}`}>
      <span className={`vk-pips ${t}`} aria-hidden="true">
        {Array.from({ length: of }, (_, i) => (
          <i key={i} className={i < level ? 'on' : ''} />
        ))}
      </span>
      {label && <span className="small">{label}</span>}
    </span>
  );
}

/** A cost, gain or duration with its fixed icon (treasury → coins, time → calendar, prestige → crown…). */
export function Chip({ icon, children, tone, title }: { icon?: string; children: ReactNode; tone?: 'good' | 'bad'; title?: string }) {
  return (
    <span className={`vk-chip ${tone ?? ''}`} title={title}>
      {icon && <Icon name={icon} />}
      {children}
    </span>
  );
}

export function Chips({ children }: { children: ReactNode }) {
  return <span className="vk-chips">{children}</span>;
}

/** A requirement: what you have next to what you need, ticked or crossed. */
export function Req({ icon, label, have, need, ok }: { icon?: string; label: ReactNode; have?: ReactNode; need?: ReactNode; ok: boolean }) {
  return (
    <span className="vk-req">
      {icon ? <Icon name={icon} /> : <span />}
      <span>{label}</span>
      <span className="num">
        {have}
        {need !== undefined && <> / {need}</>}
      </span>
      <span className={ok ? 'ok' : 'no'} aria-label={ok ? 'cumprido' : 'falta'}>
        <Icon name={ok ? 'done' : 'no'} />
      </span>
    </span>
  );
}

/** Where it is heading: a tiny line over the last values. */
export function Spark({ values, tone = 'ink', label }: { values: number[]; tone?: Tone; label?: string }) {
  if (values.length < 2) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 54},${16 - ((v - lo) / (hi - lo || 1)) * 14}`).join(' ');
  return (
    <svg className={`vk-spark ${tone}`} viewBox="0 0 54 18" role="img" aria-label={label}>
      <polyline points={pts} />
    </svg>
  );
}

/** Who takes part: overlapping flags, then "+N". */
export function FlagStack({ ids, max = 4, size = 13 }: { ids: string[]; max?: number; size?: number }) {
  const shown = ids.slice(0, max);
  return (
    <span className="vk-flags">
      {shown.map((id) => (
        <StateFlag key={id} id={id} size={size} />
      ))}
      {ids.length > max && <em>+{ids.length - max}</em>}
    </span>
  );
}

export interface MiniMark {
  id: string;
  kind: 'col' | 'tgt' | 'blk' | 'me';
  label?: string;
}

/**
 * Where: the provinces around `focus`, drawn from the map geometry, with marks and an optional reach circle (in map
 * units, centred on a province). `fill` colours a province (owner colours, for instance); unmarked land is paper.
 */
export function MiniMap({ focus, fill, marks = [], reach, label, pad = 0.35 }: { focus: string[]; fill?: (id: string) => string | undefined; marks?: MiniMark[]; reach?: { center: string; radius: number }[]; label: string; pad?: number }) {
  const [geo, setGeo] = useState<Geometry | null>(null);
  useEffect(() => {
    let live = true;
    loadGeometry()
      .then((g) => live && setGeo(g))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  const view = useMemo(() => {
    if (!geo) return null;
    const pts = [...focus, ...marks.map((m) => m.id), ...(reach ?? []).map((r) => r.center)].map((id) => geo.centroids[id]).filter(Boolean);
    if (!pts.length) return null;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [x, y] of pts) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    for (const r of reach ?? []) {
      const c = geo.centroids[r.center];
      if (!c) continue;
      x0 = Math.min(x0, c[0] - r.radius);
      x1 = Math.max(x1, c[0] + r.radius);
      y0 = Math.min(y0, c[1] - r.radius);
      y1 = Math.max(y1, c[1] + r.radius);
    }
    let w = Math.max(40, x1 - x0);
    let h = Math.max(30, y1 - y0);
    // a wide frame reads better on a phone
    if (w / h < 1.6) w = h * 1.6;
    else h = Math.max(h, w / 2.4);
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    w *= 1 + pad;
    h *= 1 + pad;
    const box = [cx - w / 2, cy - h / 2, w, h] as const;
    const inside = geo.ids.filter((id) => {
      const c = geo.centroids[id];
      return c && c[0] > box[0] - w * 0.3 && c[0] < box[0] + w * 1.3 && c[1] > box[1] - h * 0.3 && c[1] < box[1] + h * 1.3;
    });
    return { box, inside };
  }, [geo, focus.join(','), marks.map((m) => m.id).join(','), JSON.stringify(reach)]);
  if (!geo || !view) return <div className="vk-map vk-map-empty" aria-label={label} />;
  const [bx, by, bw, bh] = view.box;
  const unit = bw / 320;
  return (
    <svg className="vk-map" viewBox={`${bx} ${by} ${bw} ${bh}`} role="img" aria-label={label} preserveAspectRatio="xMidYMid slice">
      <rect className="sea" x={bx} y={by} width={bw} height={bh} />
      {view.inside.map((id) => (
        <path key={id} d={geo.paths[id]} className="land" style={fill?.(id) ? { fill: fill(id) } : undefined} strokeWidth={unit * 0.6} />
      ))}
      {(reach ?? []).map((r, i) => {
        const c = geo.centroids[r.center];
        return c ? <circle key={i} className="reach" cx={c[0]} cy={c[1]} r={r.radius} strokeWidth={unit * 1.4} strokeDasharray={`${unit * 5} ${unit * 4}`} /> : null;
      })}
      {marks.map((m) => {
        const c = geo.centroids[m.id];
        if (!c) return null;
        return (
          <g key={m.id + m.kind}>
            {m.kind === 'tgt' ? (
              <circle className="tgt" cx={c[0]} cy={c[1]} r={unit * 9} strokeWidth={unit * 1.5} strokeDasharray={`${unit * 3} ${unit * 2}`} />
            ) : (
              <circle className={m.kind} cx={c[0]} cy={c[1]} r={unit * 4} strokeWidth={unit * 1.5} />
            )}
            {m.label && (
              <text className="lbl" x={c[0] + unit * 11} y={c[1] + unit * 4} fontSize={unit * 10} strokeWidth={unit * 3}>
                {m.label}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** A small uppercase section label with an icon. */
export function Sec({ icon, children }: { icon?: string; children: ReactNode }) {
  return (
    <p className="vk-sec">
      {icon && <Icon name={icon} />}
      {children}
    </p>
  );
}

/** Several series over the years (spec 0.10.0: the GDP since 1840, the evolution of the ranks); `invert` puts 1 on top
 *  (places), the first series is drawn thicker (the player) */
export function Lines(props: { series: { id: string; name: string; color: string; points: { year: number; v: number }[]; note?: string }[]; invert?: boolean; label: string; fmt?: (v: number) => string; log?: boolean }) {
  const all = props.series.flatMap((s) => s.points);
  if (all.length < 2) return <p className="small quiet">Ainda sem anos registrados.</p>;
  const y0 = Math.min(...all.map((p) => p.year));
  const y1 = Math.max(...all.map((p) => p.year));
  const lo = Math.min(...all.map((p) => p.v));
  const hi = Math.max(...all.map((p) => p.v));
  // spec 0.10.1 pib-16: on a log scale, growth reads as the slope
  const tr = (v: number) => (props.log ? Math.log10(Math.max(1e-9, v)) : v);
  const x = (y: number) => ((y - y0) / Math.max(1, y1 - y0)) * 300;
  const y = (v: number) => {
    const t = (tr(v) - tr(lo)) / (tr(hi) - tr(lo) || 1);
    return 4 + (props.invert ? t : 1 - t) * 72;
  };
  const fmt = props.fmt ?? ((v: number) => String(Math.round(v)));
  return (
    <figure className="vk-lines">
      <svg viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label={props.label}>
        {props.series.map((s, i) => (
          <polyline key={s.id} points={s.points.map((p) => `${x(p.year)},${y(p.v)}`).join(' ')} style={{ stroke: s.color }} strokeWidth={i === 0 ? 2.4 : 1.4} strokeDasharray={i === 0 ? undefined : '4 3'} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      <figcaption className="vk-lines-axis small quiet">
        <span>{y0}</span>
        <span>
          {props.invert ? `${fmt(lo)}º no alto` : `${fmt(lo)} – ${fmt(hi)}`}
        </span>
        <span>{y1}</span>
      </figcaption>
      <div className="vk-lines-legend small">
        {props.series.map((s) => (
          <span key={s.id}>
            <i style={{ background: s.color }} />
            {s.name}
            {s.note && <span className="quiet"> {s.note}</span>}
          </span>
        ))}
      </div>
    </figure>
  );
}

/** spec 0.18.0 ui-2/ui-3: a ring split in parts (theaters and the reserve; seas and the port), the total in the middle
 *  and the legend beside it */
export function Donut({ parts, center, unit, label }: { parts: { key: string; label: string; value: number; color: string }[]; center: string; unit: string; label: string }) {
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  const R = 46;
  const C = 2 * Math.PI * R;
  let off = 0;
  return (
    <div className="vk-donut">
      <svg viewBox="0 0 120 120" role="img" aria-label={label}>
        <circle cx="60" cy="60" r={R} className="track" />
        {parts.map((p) => {
          const len = (Math.max(0, p.value) / total) * C;
          const el = <circle key={p.key} cx="60" cy="60" r={R} fill="none" stroke={p.color} strokeWidth="18" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 60 60)" />;
          off += len;
          return el;
        })}
        <text className="c1" x="60" y="62" textAnchor="middle">
          {center}
        </text>
        <text className="c2" x="60" y="77" textAnchor="middle">
          {unit}
        </text>
      </svg>
      <div className="vk-legend">
        {parts.map((p) => (
          <div key={p.key}>
            <i style={{ background: p.color }} />
            <span>{p.label}</span>
            <b className="num">{Math.round(p.value)}</b>
          </div>
        ))}
      </div>
    </div>
  );
}
