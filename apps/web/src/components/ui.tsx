import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { keyPt, n1, signed } from '../lib/format';
import { Icon } from './icons';

/** Hover/focus tooltip rendered in a fixed-position portal so scrolling panels never clip it. */
export function Tip(props: { tip: ReactNode; children: ReactNode; className?: string; place?: 'below' | 'above' }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; below: boolean } | null>(null);
  if (props.tip == null || props.tip === false) return <span className={props.className}>{props.children}</span>;
  const show = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = props.place === 'above' ? false : r.bottom + 180 < window.innerHeight;
    const x = Math.max(170, Math.min(window.innerWidth - 170, r.left + r.width / 2));
    setPos({ x, y: below ? r.bottom + 6 : r.top - 6, below });
  };
  const hide = () => setPos(null);
  // touch: a tap on the number toggles its explanation (no hover on phones); taps on controls inside still act
  const onTouch = (e: React.PointerEvent) => {
    if (e.pointerType !== 'touch') return;
    if ((e.target as Element).closest('button, a, input, select, textarea, label, [role=button]')) return;
    if (pos) hide();
    else {
      show();
      const off = (ev: PointerEvent) => {
        if (ref.current?.contains(ev.target as Node)) return;
        hide();
        document.removeEventListener('pointerdown', off, true);
      };
      document.addEventListener('pointerdown', off, true);
    }
  };
  return (
    <span ref={ref} className={`tip ${props.className ?? ''}`} onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide} onPointerUp={onTouch}>
      {props.children}
      {pos &&
        createPortal(
          <span className={`tip-pop ${pos.below ? 'below' : 'above'}`} role="tooltip" style={{ left: pos.x, top: pos.y }}>
            {props.tip}
          </span>,
          document.body,
        )}
    </span>
  );
}

/** Decomposition of a number: "Impostos +8,5" rows, optional total. */
export function Breakdown(props: { title?: string; rows: Record<string, number> | undefined; total?: number; unit?: string; signedRows?: boolean; multiplier?: boolean }) {
  const entries = Object.entries(props.rows ?? {}).filter(([, v]) => Math.abs(v) >= 0.005);
  return (
    <span className="bd">
      {props.title && <span className="bd-title">{props.title}</span>}
      {entries.length === 0 && <span className="bd-empty">Sem componentes registrados ainda.</span>}
      {entries.map(([k, v]) => (
        <span className="bd-row" key={k}>
          <span>{keyPt(k)}</span>
          <span className={props.multiplier ? '' : v > 0 ? 'pos' : v < 0 ? 'neg' : ''}>{props.multiplier ? (k === 'tropas' ? `${n1(v)} mil` : `×${n1(Math.round(v * 100) / 100)}`) : props.signedRows === false ? n1(v) : signed(v)}</span>
        </span>
      ))}
      {props.total !== undefined && (
        <span className="bd-row bd-total">
          <span>Total</span>
          <span>
            {signed(props.total)}
            {props.unit ?? ''}
          </span>
        </span>
      )}
    </span>
  );
}

/** S/T acceptance bar (docs/05): current S against threshold T. */
export function STBar(props: { S: number; T: number; label?: string; parts?: Record<string, number> }) {
  const max = Math.max(100, props.T + 10, props.S + 10);
  const sPct = Math.max(0, Math.min(100, (props.S / max) * 100));
  const tPct = Math.max(0, Math.min(100, (props.T / max) * 100));
  const ok = props.S >= props.T;
  const bar = (
    <span className={`st ${ok ? 'ok' : ''}`}>
      <span className="st-fill" style={{ width: `${sPct}%` }} />
      <span className="st-t" style={{ left: `${tPct}%` }} />
    </span>
  );
  return (
    <span className="st-wrap">
      {props.parts ? <Tip tip={<Breakdown title="Composição de S" rows={props.parts} />}>{bar}</Tip> : bar}
      <span className="st-num">
        {props.label ? `${props.label}, ` : ''}
        {Math.round(props.S)}/{props.T >= 999 ? '—' : Math.round(props.T)}
      </span>
    </span>
  );
}

/** a bar; `min` and `shown` give the screen reader the real scale when the caller passes a value shifted to start at 0 */
export function Meter(props: { value: number; max?: number; tone?: 'good' | 'bad' | 'gilt' | 'ink'; marker?: number; label?: string; min?: number }) {
  const max = props.max ?? 100;
  const min = props.min ?? 0;
  const w = Math.max(0, Math.min(100, (props.value / max) * 100));
  return (
    <span className={`meter ${props.tone ?? 'ink'}`} aria-label={props.label} role="meter" aria-valuemin={min} aria-valuenow={Math.round(props.value + min)} aria-valuemax={max + min}>
      <span className="meter-fill" style={{ width: `${w}%` }} />
      {props.marker !== undefined && <span className="meter-mark" style={{ left: `${Math.max(0, Math.min(100, (props.marker / max) * 100))}%` }} />}
    </span>
  );
}

/** Stacked composition bar (cultures, religions). */
export function ShareBar(props: { items: { id: string; name: string; share: number; color: string }[] }) {
  return (
    <div className="share">
      <div className="share-bar">
        {props.items.map((i) => (
          <span key={i.id} style={{ width: `${i.share * 100}%`, background: i.color }} title={`${i.name} ${Math.round(i.share * 100)}%`} />
        ))}
      </div>
      <div className="share-legend">
        {props.items.slice(0, 4).map((i) => (
          <span key={i.id}>
            <b style={{ background: i.color }} />
            {i.name} {Math.round(i.share * 100)}%
          </span>
        ))}
      </div>
    </div>
  );
}

export function Swatch({ color, size = 12 }: { color: string; size?: number }) {
  return <span className="swatch" style={{ background: color, width: size, height: size }} aria-hidden />;
}

/**
 * Modal shell (kit): fixed header, one scrolling body, optional footer pinned at the bottom. On phones it fills the
 * screen. Focus trap-lite; Esc is handled by the global key handler.
 */
export function Modal(props: { title?: string; onClose: () => void; children: ReactNode; className?: string; wide?: boolean; labelledBy?: string; footer?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const prev = document.activeElement as HTMLElement | null;
    el?.querySelector<HTMLElement>('button, [href], input, select, textarea')?.focus({ preventScroll: true });
    return () => prev?.focus?.({ preventScroll: true });
  }, []);
  // rendered at the game's root (keeping its theme and phone classes): inside a sheet (z-index 30) the modal sat under
  // the country strip and the bottom bar (z-index 40), and on a phone its last rows could not be scrolled into view
  const host = (typeof document !== 'undefined' && (document.querySelector('.game') ?? document.body)) || null;
  const node = (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div ref={ref} className={`modal ${props.wide ? 'wide' : ''} ${props.className ?? ''}`} role="dialog" aria-modal="true" aria-label={props.title}>
        {props.title && (
          <header className="modal-head">
            <h2>{props.title}</h2>
            <button className="x" onClick={props.onClose} aria-label="Fechar">
              ×
            </button>
          </header>
        )}
        <div className="modal-body">{props.children}</div>
        {props.footer && <footer className="modal-foot">{props.footer}</footer>}
      </div>
    </div>
  );
  return host ? createPortal(node, host) : node;
}

/**
 * Tabs (kit). One row that scrolls sideways when it does not fit. `compact` shows icons only (the label is the
 * tooltip and is announced) with the current tab's name beside them — for panels with many tabs.
 */
export function Tabs<T extends string>(props: { tabs: { id: T; label: string; disabled?: boolean; icon?: string; badge?: number; short?: string }[]; value: T; onChange: (t: T) => void; compact?: boolean; stacked?: boolean }) {
  const cur = props.tabs.find((t) => t.id === props.value);
  return (
    <div className={`tabs-wrap ${props.compact ? 'compact' : ''}${props.stacked ? ' stacked' : ''}`}>
      <div className="tabs" role="tablist">
        {props.tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={props.value === t.id}
            aria-label={props.compact ? `${t.label}${t.badge ? ` (${t.badge})` : ''}` : undefined}
            title={props.compact ? t.label : undefined}
            className={props.value === t.id ? 'on' : ''}
            disabled={t.disabled}
            onClick={() => props.onChange(t.id)}
          >
            {t.icon && <Icon name={t.icon} />}
            {props.stacked ? <span className="tab-label">{t.short ?? t.label}</span> : (!props.compact || !t.icon) && t.label}
            {!!t.badge && <span className="tab-badge" aria-hidden>{t.badge}</span>}
          </button>
        ))}
      </div>
      {props.compact && !props.stacked && cur && <span className="tabs-current">{cur.label}</span>}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

// ------------------------------------------------------------------------------------------------ kit 0.8.0
// docs/08-ui.md § 10: the block shows the essentials and a hook; short text goes to the tip, long text and details
// to a modal; nothing important below a list that grows (sub-tabs, accordions, sticky actions, capped lists).

/** ⓘ: a button that shows a tip (short to medium text) */
export function Info(props: { tip: ReactNode; label?: string }) {
  return (
    <Tip tip={props.tip} className="k-info-wrap">
      {/* a span, not a button: the tip opens on tap (Tip ignores taps on real controls) */}
      <span className="k-info" role="img" tabIndex={0} aria-label={props.label ?? 'Mais informações'}>
        i
      </span>
    </Tip>
  );
}

/** a hard-to-undo action in two taps: the first shows what it costs and asks again (kit 0.17.3) */
export function ConfirmButton(props: { label: ReactNode; confirm: string; warn?: ReactNode; onConfirm: () => void; className?: string; disabled?: boolean; ariaLabel?: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button type="button" className={props.className ?? 'btn small'} disabled={props.disabled} aria-label={props.ariaLabel} onClick={() => setAsk(true)}>
        {props.label}
      </button>
    );
  return (
    <span className="k-confirm" role="group" aria-label={props.confirm}>
      {props.warn && <span className="small">{props.warn}</span>}
      <button
        type="button"
        className="btn small danger"
        autoFocus
        onClick={() => {
          setAsk(false);
          props.onConfirm();
        }}
      >
        {props.confirm}
      </button>
      <button type="button" className="btn small ghost" onClick={() => setAsk(false)}>
        Cancelar
      </button>
    </span>
  );
}

/** a badge: a number or a short state, with its tone; the tip says why */
export function Badge(props: { children: ReactNode; tone?: 'neutral' | 'warn' | 'bad' | 'good'; tip?: ReactNode }) {
  const b = <span className={`k-badge ${props.tone ?? 'neutral'}`}>{props.children}</span>;
  return props.tip ? <Tip tip={props.tip}>{b}</Tip> : b;
}

/** a block the whole of which opens a modal with the details (the › hook) */
export function Peek(props: { children: ReactNode; title: string; detail: () => ReactNode; className?: string; footer?: ReactNode; wide?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`k-peek ${props.className ?? ''}`} onClick={() => setOpen(true)}>
        <span className="k-peek-body">{props.children}</span>
        <span className="k-chev" aria-hidden>
          ›
        </span>
      </button>
      {open && (
        <Modal title={props.title} onClose={() => setOpen(false)} footer={props.footer} wide={props.wide}>
          {props.detail()}
        </Modal>
      )}
    </>
  );
}

/** sub-tabs: a segmented control that stays at the top of the scroll */
export function SubTabs<T extends string>(props: { tabs: { id: T; label: string; count?: number; dot?: boolean; tip?: string }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div className="k-subtabs" role="tablist">
      {props.tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={props.value === t.id} className={props.value === t.id ? 'on' : ''} title={t.tip} onClick={() => props.onChange(t.id)}>
          {t.label}
          {t.count !== undefined && <span className="k-count">{t.count}</span>}
          {t.dot && <i className="k-dot" aria-label="algo a fazer" />}
        </button>
      ))}
    </div>
  );
}

/** an accordion item: one line closed, the details open */
export function Accordion(props: { summary: ReactNode; children: ReactNode; open?: boolean; className?: string }) {
  return (
    <details className={`k-acc ${props.className ?? ''}`} open={props.open}>
      <summary>{props.summary}</summary>
      <div className="k-acc-body">{props.children}</div>
    </details>
  );
}

/** the main action of a section, pinned at the bottom of the scroll */
export function StickyFooter({ children }: { children: ReactNode }) {
  return <div className="k-sticky-foot">{children}</div>;
}

/** a list that grows: the first `n`, and "ver todos (M)" opens the rest in a modal */
export function Capped<T>(props: { items: T[]; n: number; render: (x: T, i: number) => ReactNode; title: string }) {
  const [open, setOpen] = useState(false);
  const shown = props.items.slice(0, props.n);
  return (
    <>
      {shown.map(props.render)}
      {props.items.length > props.n && (
        <button type="button" className="k-more" onClick={() => setOpen(true)}>
          ver todos ({props.items.length})
        </button>
      )}
      {open && (
        <Modal title={props.title} onClose={() => setOpen(false)}>
          {props.items.map(props.render)}
        </Modal>
      )}
    </>
  );
}

/**
 * Fab (kit, 0.19.4): a round floating button over the map — icon only, solid paper, the name as its label and tooltip.
 * `pressed` makes it a toggle (ink when on); `badge` puts a count in the corner; `tone="war"` for what is urgent.
 */
export function Fab(props: { label: string; children: ReactNode; onClick: () => void; pressed?: boolean; expanded?: boolean; badge?: number; tone?: 'war'; pulse?: boolean; className?: string }) {
  return (
    <button
      type="button"
      className={`fab ${props.tone === 'war' ? 'war' : ''} ${props.pulse ? 'pulse' : ''} ${props.className ?? ''}`}
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.pressed}
      aria-expanded={props.expanded}
      aria-haspopup={props.expanded !== undefined ? 'true' : undefined}
      onClick={(e) => {
        e.stopPropagation();
        props.onClick();
      }}
    >
      {props.children}
      {props.badge ? <span className="fab-badge">{props.badge}</span> : null}
    </button>
  );
}

/**
 * FabMenu (kit, 0.19.4): the panel a Fab opens, anchored beside it; closes on a tap outside or Escape. `side` is
 * where it opens from the button.
 */
export function FabMenu(props: { title?: string; onClose: () => void; children: ReactNode; side?: 'right' | 'left' | 'below'; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const out = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current && !ref.current.contains(t) && !(t instanceof Element && t.closest('.fab'))) props.onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && props.onClose();
    document.addEventListener('pointerdown', out, true);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', out, true);
      document.removeEventListener('keydown', esc);
    };
  }, [props.onClose]);
  return (
    <div ref={ref} className={`fab-menu at-${props.side ?? 'below'} ${props.className ?? ''}`} role="dialog" aria-label={props.title} onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
      {props.title && <h3 className="fab-menu-h">{props.title}</h3>}
      {props.children}
    </div>
  );
}
