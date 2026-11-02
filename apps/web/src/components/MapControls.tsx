// The map's floating controls (docs/08-ui § 10, "Controles do mapa"), shared by the WebGL and the SVG map: the layer
// (an icon that opens the list), the province mode, the zoom (a magnifier that opens into +, level, −, fit and closes
// by itself), the scale in geographic miles, and a slot at the top right for what floats there (the crisis).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Anchor, ChartColumn, Church, Coins, Compass, Crosshair, Flag, Flame, FlaskConical, Grid2x2, Handshake, Landmark, Map as MapIcon, Orbit, Pickaxe, Ship, Star, Swords, TrainFront, Users, ZoomIn } from 'lucide-react';
import type { MapMode } from '../game/types';
import { MAP_MODES } from '../game/types';
import { Fab, FabMenu } from './ui';

export const MODE_ICON: Record<MapMode, LucideIcon> = {
  political: Flag,
  culture: Users,
  religion: Church,
  development: ChartColumn,
  unrest: Flame,
  diplomatic: Handshake,
  ambition: Star,
  rail: TrainFront,
  spheres: Orbit,
  interests: Compass,
  tech: FlaskConical,
  reach: Anchor,
  rivals: Crosshair,
  gdp: Coins,
  resources: Pickaxe,
  regions: MapIcon,
  war: Swords,
  localgov: Landmark,
  trade: Ship,
};

interface Props {
  mode: MapMode;
  onMode: (m: MapMode) => void;
  /** absent: no province mode here (the peace table always picks provinces) */
  provinceMode?: boolean;
  onProvinceMode?: (on: boolean) => void;
  zoom: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
  scale?: { miles: number; px: number };
  legend?: ReactNode;
  /** floats at the top right (the crisis) */
  right?: ReactNode;
  /** desktop: the key of each layer in the list */
  keys?: boolean;
}

export function MapControls(p: Props) {
  const [layers, setLayers] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const zoomT = useRef(0);
  const flashT = useRef(0);
  const ModeIcon = MODE_ICON[p.mode] ?? Flag;
  const modeName = MAP_MODES.find((m) => m.id === p.mode)?.label ?? '';
  // the zoom closes by itself 4 s after the last touch
  const arm = () => {
    clearTimeout(zoomT.current);
    zoomT.current = window.setTimeout(() => setZoomOpen(false), 4000);
  };
  useEffect(() => () => (clearTimeout(zoomT.current), clearTimeout(flashT.current)), []);
  // a tap anywhere else closes the zoom
  useEffect(() => {
    if (!zoomOpen) return;
    const out = (e: PointerEvent) => !(e.target instanceof Element && e.target.closest('.map-zoom-fab')) && setZoomOpen(false);
    document.addEventListener('pointerdown', out, true);
    return () => document.removeEventListener('pointerdown', out, true);
  }, [zoomOpen]);
  const say = (t: string) => {
    setFlash(t);
    clearTimeout(flashT.current);
    flashT.current = window.setTimeout(() => setFlash(null), 1800);
  };
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <>
      <div className="map-fabs map-fabs-left" onPointerDown={stop} onClick={stop}>
        <div className="map-fab-row">
          <Fab label={`Camada do mapa: ${modeName}`} expanded={layers} onClick={() => setLayers((x) => !x)}>
            <ModeIcon aria-hidden />
          </Fab>
          {flash && <span className="fab-flash">{flash}</span>}
        </div>
        {p.onProvinceMode && (
          <Fab
            label={p.provinceMode ? 'Modo província: ligado' : 'Modo província: desligado'}
            pressed={!!p.provinceMode}
            onClick={() => {
              p.onProvinceMode!(!p.provinceMode);
              say(p.provinceMode ? 'Modo país: o toque abre o país' : 'Modo província: o toque escolhe a província');
            }}
          >
            <Grid2x2 aria-hidden />
          </Fab>
        )}
        {layers && (
          <FabMenu title="Camada do mapa" onClose={() => setLayers(false)} side="right" className="layer-menu">
            <div className="layer-grid">
              {MAP_MODES.map((m) => {
                const I = MODE_ICON[m.id] ?? Flag;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`layer-item ${m.id === p.mode ? 'on' : ''}`}
                    aria-pressed={m.id === p.mode}
                    onClick={() => {
                      p.onMode(m.id);
                      setLayers(false);
                      say(m.label);
                    }}
                  >
                    <I aria-hidden />
                    <span>{m.label}</span>
                    {p.keys && <kbd>{m.key}</kbd>}
                  </button>
                );
              })}
            </div>
          </FabMenu>
        )}
        {p.legend}
      </div>
      {p.right && (
        <div className="map-fabs map-fabs-right" onPointerDown={stop} onClick={stop}>
          {p.right}
        </div>
      )}
      <div className="map-zoom-fab" onPointerDown={stop} onClick={stop}>
        {p.scale && (
          <div className="map-scale" aria-label={`Escala: ${p.scale.miles} milhas geográficas`}>
            <span className="nums">
              <span>0</span>
              <span>{p.scale.miles}</span>
            </span>
            <span className="bar" style={{ width: p.scale.px }}>
              <i />
              <i />
              <i />
              <i />
            </span>
            <span>milhas geográficas, 15 ao grau</span>
          </div>
        )}
        {zoomOpen ? (
          <div className="zoom-pill" role="group" aria-label="Zoom">
            <button type="button" aria-label="Aproximar" onClick={() => (p.onZoom(1.5), arm())}>
              +
            </button>
            <span className="z">{p.zoom.toLocaleString('pt-BR')}×</span>
            <button type="button" aria-label="Afastar" onClick={() => (p.onZoom(1 / 1.5), arm())}>
              −
            </button>
            <button type="button" aria-label="Enquadrar o mapa" title="Enquadrar o mapa" onClick={() => (p.onFit(), arm())}>
              ⌂
            </button>
          </div>
        ) : (
          <Fab
            label="Zoom"
            expanded={false}
            onClick={() => {
              setZoomOpen(true);
              arm();
            }}
          >
            <ZoomIn aria-hidden />
          </Fab>
        )}
      </div>
    </>
  );
}
