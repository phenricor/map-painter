// View types derived from the engine (type-only imports: nothing from the engine is bundled here).
import type * as E from '@mp/engine';

export type TopBarView = E.TopBarView;
export type MapData = E.MapData;
export type MapFocus = E.MapFocus;
export type ProvinceV = NonNullable<ReturnType<typeof E.provinceView>>;
export type StateV = NonNullable<ReturnType<typeof E.stateView>>;
export type EventV = ReturnType<typeof E.eventsView>[number];
export type IncomingV = ReturnType<typeof E.incomingView>[number];
export type AmbitionsV = ReturnType<typeof E.ambitionsView>;
export type WarV = ReturnType<typeof E.warsView>[number];
export type CongressV = ReturnType<typeof E.congressesView>[number];
export type DiploRowV = ReturnType<typeof E.diplomacyOverview>[number];
export type DiploOptionV = ReturnType<typeof E.diplomacyOptions>[number];
export type PlayV = ReturnType<typeof E.playsView>[number];
export type ResearchV = NonNullable<ReturnType<typeof E.researchView>>;
export type ChronicleV = ReturnType<typeof E.chronicleView>[number];
export type ColoniesV = ReturnType<typeof E.coloniesView>;
export type OpportunitiesV = ReturnType<typeof E.opportunitiesView>;
export type PlayableV = ReturnType<typeof E.playableStates>[number];
export type AdvanceResult = E.AdvanceResult;
export type TickerItem = E.TickerItem;
export type ActionResult = E.ActionResult;

export type MapMode = 'political' | 'culture' | 'religion' | 'development' | 'unrest' | 'diplomatic' | 'ambition' | 'rail' | 'spheres' | 'interests' | 'tech' | 'reach' | 'rivals' | 'gdp' | 'resources' | 'regions' | 'war' | 'localgov' | 'trade';
/** spec 0.30.0: the lenses fetched on demand (local government, trade) */
export type LensV = ReturnType<typeof E.localGovLens> | ReturnType<typeof E.tradeLens>;
export const MAP_MODES: { id: MapMode; label: string; key: string }[] = [
  { id: 'political', label: 'Político', key: '1' },
  { id: 'culture', label: 'Cultura', key: '2' },
  { id: 'religion', label: 'Religião', key: '3' },
  { id: 'development', label: 'Desenvolvimento', key: '4' },
  { id: 'unrest', label: 'Agitação', key: '5' },
  { id: 'diplomatic', label: 'Diplomático', key: '6' },
  { id: 'ambition', label: 'Ambição', key: '7' },
  { id: 'rail', label: 'Ferrovias', key: '8' },
  { id: 'spheres', label: 'Esferas', key: '9' },
  { id: 'interests', label: 'Interesses', key: '0' },
  { id: 'tech', label: 'Tecnologia', key: '-' },
  { id: 'reach', label: 'Alcance naval', key: '=' },
  { id: 'rivals', label: 'Rivalidades', key: 'r' },
  { id: 'gdp', label: 'PIB por habitante', key: 'p' },
  { id: 'resources', label: 'Recursos', key: 'k' },
  { id: 'regions', label: 'Regiões', key: 'g' },
  { id: 'war', label: 'Guerra', key: 'w' },
  { id: 'localgov', label: 'Governo local', key: 'l' },
  { id: 'trade', label: 'Comércio', key: 'c' },
];

export type StateTab = 'overview' | 'court' | 'rise' | 'research' | 'government' | 'movements' | 'economy' | 'military' | 'population' | 'diplomacy' | 'characters' | 'colonies' | 'nations';

export type Panel =
  | { kind: 'province'; id: string }
  | { kind: 'state'; id: string; tab?: StateTab; target?: string; law?: string }
  | { kind: 'war'; id: string; tab?: 'theaters' | 'seas' | 'plan' | 'commission' | 'peace' | 'sides' }
  | { kind: 'congress'; id: string }
  | { kind: 'editor' }
  | { kind: 'powers' }
  | null;

export type Overlay = 'diary' | 'settings' | null;
// spec 0.8.0
export type CabinetV = E.CabinetV;
export type MinutesV = E.MinutesV;
export type PersonV = E.PersonV;
export type LawDetailV = NonNullable<ReturnType<typeof E.lawDetailView>>;
