import { CrisisFab } from './Crisis';
import { useEffect, useMemo, useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import type { LensV } from '../game/types';
import type { Geometry } from '../lib/geometry';
import { MAP_MODES, type MapFocus } from '../game/types';
import { MapAny } from './MapGL';
import { FOCUS_MODES, STATE_FOCUS_MODES } from './MapView';
import { TopBar } from './TopBar';
import { LeftPanel } from './LeftPanel';
import { RightPanel } from './RightPanel';
import { EventModal } from './EventModal';
import { Ticker } from './Ticker';
import { Diary } from './Diary';
import { SettingsModal } from './SettingsModal';
import { Audience } from './Audience';
import { Tutorial } from './Tutorial';
import { PeaceMapDock, usePeaceMap } from './PeaceMap';
import { content } from '../lib/content';
import { useIsMobile } from '../lib/mobile';
import { AlertsSheet, UrgentStrip } from './AlertsSheet';
import { BottomBar, MoreSheet } from './BottomBar';
import { AudiencesSheet, EndTurnConfirm } from './Audiences';
import { BreakConfirm, EndScreen, ExitConfirm, LostState } from './Session';
import { InternalAudience } from './InternalAudience';
import { MinutesWatcher } from './MinutesModal';
import { resetReviewWatch, ReviewWatcher } from './Review';
import { BillVoteWatcher } from './Bills';
import { SceneOverlay } from './Immersion';

export function Game({ geo }: { geo: Geometry }) {
  const g = useGame();
  const mobile = useIsMobile();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  useKeyboard(() => setMenu(null), !!menu);
  const pm = usePeaceMap();
  useMemo(resetReviewWatch, []);
  // the war ended (or the peace table vanished) while it was open on the map
  useEffect(() => {
    if (g.peaceMap && !pm) g.setPeaceMap(null);
  }, [g.peaceMap, !pm]);

  // 0.19.4: the province mode (names on, taps pick provinces); off, a tap opens the country (remembered per browser)
  const [provinceMode, setProvinceMode] = useState(() => {
    try {
      return localStorage.getItem('mp.provinceMode') === '1';
    } catch {
      return false;
    }
  });
  const toggleProvinceMode = (on: boolean) => {
    setProvinceMode(on);
    try {
      localStorage.setItem('mp.provinceMode', on ? '1' : '0');
    } catch {
      /* private mode */
    }
  };
  const onProvince = (id: string) => {
    setMenu(null);
    if (pm) return pm.setFocus(id);
    if (g.editorPickRef.current) return g.editorPickRef.current(id);
    const owner = g.views.map.owner[id];
    if (!provinceMode && owner && g.views.map.states[owner]) return g.setPanel({ kind: 'state', id: owner }, { root: true });
    g.setPanel({ kind: 'province', id }, { root: true });
  };
  const onContext = (id: string, x: number, y: number) => {
    if (pm) return pm.setFocus(id);
    const owner = g.views.map.owner[id];
    if (!owner || owner === g.views.top.player) {
      setMenu(null);
      return g.setPanel({ kind: 'province', id }, { root: true });
    }
    setMenu({ id, x, y });
  };
  const sel = pm ? pm.focus : g.panel?.kind === 'province' ? g.panel.id : null;
  // spec 0.10.1 map-1: the map is seen from the province or state open in the panel (its capital for a state)
  const focusProv = g.panel?.kind === 'province' ? g.panel.id : g.panel?.kind === 'state' ? (g.views.map.states[g.panel.id]?.capital ?? null) : null;
  const focusState = g.panel?.kind === 'province' ? g.views.map.owner[g.panel.id] : g.panel?.kind === 'state' ? g.panel.id : null;
  const stateMode = STATE_FOCUS_MODES.includes(g.mode);
  const [focusData, setFocusData] = useState<MapFocus | null>(null);
  useEffect(() => {
    if (pm || !stateMode || !focusState) return setFocusData(null);
    let live = true;
    void g.engine.mapFocus(focusState).then((v) => live && setFocusData(v ?? null));
    return () => {
      live = false;
    };
  }, [focusState, stateMode, g.rev, !!pm]);
  // spec 0.10.2 map-5: the culture (religion) picked in the legend, for the province it was picked on
  const [focusKey, setFocusKey] = useState<{ province: string; mode: string; key: string } | null>(null);
  const key = focusKey && focusKey.province === focusProv && focusKey.mode === g.mode ? focusKey.key : null;
  const focus = useMemo(
    () => (pm || !FOCUS_MODES.includes(g.mode) || !focusProv ? undefined : { province: focusProv, state: focusData && focusData.id === focusState ? focusData : null, key }),
    [pm, g.mode, focusProv, focusState, focusData, key],
  );
  // spec 0.30.0: the local-government and trade lenses are fetched only while shown
  const lens = useView<LensV | null>((e) => (g.mode === 'localgov' ? e.localGovLens() : g.mode === 'trade' ? e.tradeLens() : Promise.resolve(null)), [g.mode]);
  const mapData = useMemo(() => (lens && (g.mode === 'localgov' || g.mode === 'trade') ? { ...g.views.map, lens } : g.views.map), [g.views.map, lens, g.mode]);
  const menuOwner = menu ? g.views.map.owner[menu.id] : '';
  return (
    <div className={`game ${g.dark ? 'is-dark' : ''} ${mobile ? 'is-mobile' : ''}`}>
      <TopBar />
      <main className="stage" onPointerDown={() => menu && setMenu(null)}>
        <MapAny
          geo={geo}
          data={mapData}
          mode={g.mode}
          dark={g.dark}
          selected={sel}
          highlight={pm ? pm.highlight : g.panel?.kind === 'editor' ? g.editorSelection : g.mapFocus?.highlight}
          fillOverride={pm?.fill}
          focusIds={
            pm
              ? { ...pm.focusIds, key: `${pm.focusIds.key}:${mobile ? 'm' : 'd'}`, pad: mobile ? { bottom: Math.round(window.innerHeight * 0.46) } : { right: 400 } }
              : g.mapFocus
                ? { ...g.mapFocus, pad: mobile ? { bottom: Math.round(window.innerHeight * 0.5) } : { right: 400 } }
                : undefined
          }
          provincesOnly={!!pm}
          provinceMode={!!pm || provinceMode}
          onProvinceMode={pm ? undefined : toggleProvinceMode}
          selectedState={!pm && g.panel?.kind === 'state' ? g.panel.id : null}
          fabs={pm ? undefined : <CrisisFab />}
          focus={focus}
          onFocusKey={(k) => focusProv && setFocusKey({ province: focusProv, mode: g.mode, key: k })}
          onProvince={onProvince}
          onState={(id) => {
            setMenu(null);
            if (pm) return;
            g.setPanel({ kind: 'state', id }, { root: true });
          }}
          onContext={onContext}
          onMode={g.setMode}
        />
        {menu && (
          <div className="ctx-menu" style={{ left: menu.x, top: menu.y }} role="menu" onPointerDown={(e) => e.stopPropagation()}>
            <p className="ctx-title">
              {content().province.get(menu.id)?.name}, {g.views.map.states[menuOwner]?.name}
            </p>
            <button
              role="menuitem"
              onClick={() => {
                g.openAudience(menuOwner);
                setMenu(null);
              }}
            >
              Audiência
            </button>
            <button
              role="menuitem"
              onClick={() => {
                g.setPanel({ kind: 'state', id: menuOwner });
                setMenu(null);
              }}
            >
              Ver Estado
            </button>
            {menuOwner !== g.views.top.player && (
              <>
                <button
                  role="menuitem"
                  onClick={() => {
                    void g.act({ type: 'diplo', action: 'improve_relations', target: menuOwner });
                    setMenu(null);
                  }}
                >
                  Melhorar relações
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    g.setPanel({ kind: 'state', id: g.views.top.player, tab: 'diplomacy', target: menuOwner });
                    setMenu(null);
                  }}
                >
                  Diplomacia (tratados, compra, guerra)…
                </button>
              </>
            )}
          </div>
        )}
        <UrgentStrip />
        <LeftPanel />
        {pm ? <PeaceMapDock war={pm.war} T={pm.T} focus={pm.focus} setFocus={pm.setFocus} /> : <RightPanel />}
        <AlertsSheet />
        <AudiencesSheet />
        {mobile && <MoreSheet />}
        <Ticker />
        {mobile ? <BottomBar /> : <CornerDock />}
        <LostState />
        <Toasts />
      </main>
      {g.overlay === 'diary' && <Diary />}
      {g.overlay === 'settings' && <SettingsModal />}
      {g.audience && <Audience target={g.audience} />}
      {g.internal && <InternalAudience key={`${g.internal.with.party ?? ''}:${g.internal.with.group ?? ''}`} with={g.internal.with} initial={g.internal.initial} onClose={() => g.openInternal(null)} />}
      <EventModal />
      <SceneOverlay />
      <MinutesWatcher after={<ReviewWatcher />} />
      <BillVoteWatcher />
      <EndTurnConfirm />
      <ExitConfirm />
      <BreakConfirm />
      {g.endOpen && <EndScreen />}
      <Tutorial />
    </div>
  );
}

function useKeyboard(closeMenu: () => void, menuOpen: boolean) {
  const g = useGame();
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if (e.key === 'Escape') {
        if (menuOpen) return closeMenu();
        if (g.eventOpen) return g.postponeEvent(g.eventOpen);
        if (g.audience) return g.openAudience(null); // Esc leaves the audience open until the end of the month
        if (g.overlay) return g.setOverlay(null);
        if (g.panel) return g.setPanel(null);
        if (g.sheet) return g.setSheet(null);
        return;
      }
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
      const modalOpen = !!(g.eventOpen || g.overlay || g.audience || g.internal || g.confirmAdvance || g.endOpen || g.pendingBreak);
      if (e.key === ' ' || e.code === 'Space') {
        if (t.tagName === 'BUTTON') return; // let buttons handle space natively
        e.preventDefault();
        if (!modalOpen && !g.advancing) void g.advance('turn');
        return;
      }
      if (e.key === 'Enter') {
        if (t.tagName === 'BUTTON' || t.tagName === 'A' || t.tagName === 'SUMMARY') return;
        e.preventDefault();
        if (!modalOpen && !g.advancing) void g.advance('until');
        return;
      }
      const m = MAP_MODES.find((x) => x.key === e.key);
      if (m && !modalOpen) g.setMode(m.id);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [g, closeMenu, menuOpen]);
}

const ICONS: Record<string, JSX.Element> = {
  diary: <path d="M5 4h10a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h10M9 8h5M9 11h5" />,
  advisor: <path d="M4 5h16v10H10l-4 4v-4H4zM8 9h8M8 12h5" />,
  editor: <path d="M12 3l2.2 5.2L20 9l-4.4 3.6L17 18l-5-3-5 3 1.4-5.4L4 9l5.8-.8z" />,
  settings: <path d="M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4M4 12h6M14 12h6M10 10v4" />,
  save: <path d="M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6" />,
  powers: <path d="M4 18h16M5 18l-1-9 5 4 3-7 3 7 5-4-1 9" />,
};

function CornerDock() {
  const g = useGame();
  const adminOn = g.panel?.kind === 'state' && g.panel.id === g.views.top.player && g.panel.tab === 'characters';
  const items: { id: string; label: string; on: boolean; run: () => void }[] = [
    { id: 'diary', label: 'Diário', on: g.overlay === 'diary', run: () => g.setOverlay(g.overlay === 'diary' ? null : 'diary') },
    // spec 0.15.0 cro-1: the Crônica; the Administração stays in the country panel
    { id: 'editor', label: 'Crônica', on: g.panel?.kind === 'editor', run: () => g.setPanel(g.panel?.kind === 'editor' ? null : { kind: 'editor' }) },
    { id: 'advisor', label: 'Administração', on: adminOn, run: () => g.setPanel(adminOn ? null : { kind: 'state', id: g.views.top.player, tab: 'characters' }) },
    { id: 'powers', label: 'Rankings', on: g.panel?.kind === 'powers', run: () => g.setPanel(g.panel?.kind === 'powers' ? null : { kind: 'powers' }) },
    { id: 'settings', label: 'Configurações', on: g.overlay === 'settings', run: () => g.setOverlay(g.overlay === 'settings' ? null : 'settings') },
    { id: 'save', label: 'Salvar', on: false, run: () => void g.save() },
  ];
  return (
    <nav className="dock" aria-label="Ferramentas">
      {items.map((i) => (
        <button key={i.id} className={i.on ? 'on' : ''} onClick={i.run} title={i.label} aria-label={i.label} aria-pressed={i.on}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" aria-hidden>
            {ICONS[i.id]}
          </svg>
        </button>
      ))}
    </nav>
  );
}

function Toasts() {
  const g = useGame();
  return (
    <div className="toasts" aria-live="polite">
      {/* spec 0.19.0 ses-2: an AI answer that arrived elsewhere, outside the alerts, until opened or dismissed */}
      {g.readyNotices.map((n) => (
        <p key={n.id} className="toast ready">
          <span>
            {n.text}: <b>{n.title}</b>
          </span>
          <button className="btn tiny primary toast-act" onClick={n.open}>
            Abrir
          </button>
          <button className="btn tiny ghost toast-act" aria-label="Dispensar o aviso" onClick={() => g.dismissReady(n.id)}>
            ×
          </button>
        </p>
      ))}
      {g.toasts.map((t) => (
        <p key={t.id} className={`toast ${t.tone}`}>
          {t.text}
          {t.action && (
            <button className="btn tiny toast-act" onClick={t.action.run}>
              {t.action.label}
            </button>
          )}
        </p>
      ))}
    </div>
  );
}
