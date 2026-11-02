// Per-step context: state access helpers, cached indexes, output collection.
import { navalReach } from './systems/naval';
import type {
  DecisionWho,
  ChronicleEntry,
  ChronicleKind,
  GameState,
  LlmRequest,
  Province,
  State,
  StateId,
  Treaty,
  TreatyType,
  War,
} from '@mp/shared';
import { pairKey, sortedIds, formatDatePt } from '@mp/shared';
import { loadContent, type ContentBundle } from '@mp/content';
import { Rng, turnRng } from './rng';
import { balance, type Balance } from './balance';

export interface TickerItem {
  turn: number;
  text: string;
  /** what the UI should open when clicked */
  ref?: { kind: 'province' | 'state' | 'war' | 'event' | 'congress'; id: string };
  /** is it relevant enough to stop "advance until something happens" */
  interrupt?: boolean;
  importance: 1 | 2 | 3;
}

export interface StepOutput {
  ticker: TickerItem[];
  llmRequests: LlmRequest[];
  interrupts: string[];
}

const EMPTY_WARS: War[] = [];
const EMPTY_TREATIES: Treaty[] = [];

export class Ctx {
  readonly content: ContentBundle;
  readonly bal: Balance;
  private ownerIdx?: Map<StateId, string[]>;
  private neighborIdx?: Map<StateId, StateId[]>;
  private popIdx = new Map<StateId, number>();
  private seaIdx = new Map<StateId, Set<string>>();
  private reachIdx = new Map<StateId, Map<StateId, boolean>>();
  private coreIdx?: Map<StateId, Map<StateId, number>>;
  private alliesCache?: { ref: Treaty[]; len: number; m: Map<StateId, StateId[]> };
  private railIdx = new Map<StateId, Set<string>>();
  // docs/11 § 4.4: sorted state ids and the live list are read thousands of times per turn
  private provinceIdsCache?: string[];
  private stateIdsCache?: StateId[];
  private liveCache?: StateId[];
  private warsIdx?: { m: Map<StateId, War[]> };
  private horizonIdx?: Map<StateId, StateId[]>;
  private treatyIdx?: { ref: Treaty[]; len: number; m: Map<StateId, Treaty[]> };
  private keyMemo = new Map<StateId, Map<StateId, string>>();
  readonly out: StepOutput;
  /** spec 0.20.0 bal-2: the running cause frames of the turn (review.ts) */
  rev?: { frames: { key: string; before: Record<string, number>; inner: Record<string, number>; deep?: Record<string, number> }[]; rel: Record<string, number> };
  /** spec 0.20.0 bal-1: who applies the actions now (a minister, the automation); absent: the player */
  actor?: { who: DecisionWho; by?: string; ministry?: string };

  constructor(
    public s: GameState,
    out?: StepOutput,
  ) {
    this.content = loadContent();
    this.bal = balance();
    this.out = out ?? { ticker: [], llmRequests: [], interrupts: [] };
  }

  get turn(): number {
    return this.s.meta.turn;
  }
  get date() {
    return this.s.meta.date;
  }
  get player(): StateId {
    return this.s.meta.playerState;
  }
  isPlayer(id: StateId): boolean {
    return !this.s.meta.observer && this.s.meta.playerState === id;
  }

  rng(system: string): Rng {
    return turnRng(this.s.meta.seed, this.s.meta.turn, system);
  }

  uid(prefix: string): string {
    const n = this.s.meta.nextUid++;
    return `${prefix}_${n.toString(36)}`;
  }

  // ---------------------------------------------------------------- indexes
  /** bumped when a rail network changes (works, a new capital), per state: the month's GDP kept per Ctx checks it; an
   *  occupation (invalidate) weighs on a province through its drag, read fresh each time */
  private railEpochs = new Map<StateId, number>();
  private railEpochAll = 0;
  railEpoch(id: StateId): number {
    return this.railEpochAll + (this.railEpochs.get(id) ?? 0);
  }

  invalidate(): void {
    this.ownerIdx = undefined;
    this.neighborIdx = undefined;
    this.popIdx.clear();
    this.seaIdx.clear();
    this.reachIdx.clear();
    this.coreIdx = undefined;
    this.alliesCache = undefined;
    this.railIdx.clear();
    this.stateIdsCache = undefined;
    this.liveCache = undefined;
    this.warsIdx = undefined;
    this.treatyIdx = undefined;
    // the horizon is computed once per turn on purpose (docs/11 § 4.2): readers filter out states that died since
  }
  /**
   * Incremental bookkeeping for one province changing owner (transferProvince): keeps the owner index sorted and drops
   * only the caches that depend on the two owners, instead of a full invalidate (peace treaties move many provinces).
   */
  provinceMoved(pid: string, from: StateId, to: StateId): void {
    if (this.ownerIdx) {
      // copy on write: callers may be iterating the arrays provincesOf returned
      const a = (this.ownerIdx.get(from) ?? []).filter((x) => x !== pid);
      this.ownerIdx.set(from, a);
      const b = (this.ownerIdx.get(to) ?? []).slice();
      let lo = 0;
      let hi = b.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (b[mid] < pid) lo = mid + 1;
        else hi = mid;
      }
      b.splice(lo, 0, pid);
      this.ownerIdx.set(to, b);
      if (!a.length || b.length === 1) this.liveCache = undefined;
    } else this.liveCache = undefined;
    this.neighborIdx = undefined;
    this.popIdx.delete(from);
    this.popIdx.delete(to);
    this.seaIdx.delete(from);
    this.seaIdx.delete(to);
    this.reachIdx.clear();
    this.coreIdx = undefined;
    this.railIdx.delete(from);
    this.railIdx.delete(to);
  }

  /** call after adding or removing cores */
  coresChanged(): void {
    this.coreIdx = undefined;
  }

  /** call after adding a state to `s.states` (creation, rebels, renaming) */
  statesAdded(): void {
    this.stateIdsCache = undefined;
    this.liveCache = undefined;
  }
  /** call after a railway is finished or a province changes hands mid-step */
  railChanged(id?: StateId): void {
    if (id) this.railEpochs.set(id, (this.railEpochs.get(id) ?? 0) + 1);
    else this.railEpochAll++;
    if (id) this.railIdx.delete(id);
    else this.railIdx.clear();
  }

  /**
   * Rail network of a state (docs/03 § 2.7): its provinces with railways (infrastructure ≥ `railways.level`) joined to
   * the capital by rails through its own, uncontested provinces. Ports with rails link islands and coasts to a network
   * that already reaches the sea. `boost` previews provinces with one more level of infrastructure (not cached).
   */
  railNet(id: StateId, boost?: ReadonlySet<string>): Set<string> {
    if (!boost) {
      const c = this.railIdx.get(id);
      if (c) return c;
    }
    const level = this.bal.railways.level;
    const st = this.s.states[id];
    const net = new Set<string>();
    const ok = (pid: string) => {
      const p = this.s.provinces[pid];
      return !!p && p.owner === id && p.controller === id && Math.min(5, p.infrastructure + (boost?.has(pid) ? 1 : 0)) >= level;
    };
    if (st && ok(st.capital)) {
      const queue = [st.capital];
      net.add(st.capital);
      const flood = () => {
        while (queue.length) {
          const cur = queue.shift()!;
          for (const n of this.adjacency(cur)) if (!net.has(n) && ok(n)) {
            net.add(n);
            queue.push(n);
          }
        }
      };
      flood();
      // by sea: once the network reaches a port, every port with rails joins it (and its hinterland)
      if ([...net].some((pid) => this.s.provinces[pid].port)) {
        for (const pid of this.provincesOf(id)) if (!net.has(pid) && this.s.provinces[pid].port && ok(pid)) {
          net.add(pid);
          queue.push(pid);
        }
        flood();
      }
    }
    if (!boost) this.railIdx.set(id, net);
    return net;
  }
  /** call after mutating treaty members in place */
  treatiesChanged(): void {
    this.alliesCache = undefined;
    this.treatyIdx = undefined;
  }

  private buildOwnerIdx(): Map<StateId, string[]> {
    const m = new Map<StateId, string[]>();
    for (const pid of this.provinceIds()) {
      const o = this.s.provinces[pid].owner;
      let arr = m.get(o);
      if (!arr) m.set(o, (arr = []));
      arr.push(pid);
    }
    return m;
  }

  provincesOf(id: StateId): string[] {
    if (!this.ownerIdx) this.ownerIdx = this.buildOwnerIdx();
    return this.ownerIdx.get(id) ?? [];
  }

  exists(id: StateId): boolean {
    const st = this.s.states[id];
    return !!st && !st.dead && this.provincesOf(id).length > 0;
  }

  /** every province id, sorted (the set of provinces never changes during a game) */
  provinceIds(): string[] {
    if (!this.provinceIdsCache) this.provinceIdsCache = sortedIds(this.s.provinces);
    return this.provinceIdsCache;
  }

  /** every state id, sorted (cached; see statesAdded) */
  stateIds(): StateId[] {
    if (!this.stateIdsCache) this.stateIdsCache = sortedIds(this.s.states);
    return this.stateIdsCache;
  }

  liveStates(): StateId[] {
    // states die only when they lose their last province (owner index rebuilt by invalidate) or in code paths that
    // call invalidate; the list is cached until then and returned as a copy
    if (!this.liveCache) this.liveCache = this.stateIds().filter((id) => this.exists(id));
    return this.liveCache.slice();
  }

  population(id: StateId): number {
    let v = this.popIdx.get(id);
    if (v === undefined) {
      v = 0;
      for (const pid of this.provincesOf(id)) v += this.s.provinces[pid].population;
      this.popIdx.set(id, v);
    }
    return v;
  }

  industryTotal(id: StateId): number {
    let t = 0;
    for (const pid of this.provincesOf(id)) t += this.s.provinces[pid].industry;
    return t;
  }

  avgLiteracy(id: StateId): number {
    let w = 0;
    let t = 0;
    for (const pid of this.provincesOf(id)) {
      const p = this.s.provinces[pid];
      w += p.population;
      t += p.population * p.literacy;
    }
    return w > 0 ? t / w : 0;
  }

  avgDevelopment(id: StateId): number {
    let w = 0;
    let t = 0;
    for (const pid of this.provincesOf(id)) {
      const p = this.s.provinces[pid];
      w += p.population;
      t += p.population * p.development;
    }
    return w > 0 ? t / w : 0;
  }

  adjacency(pid: string): string[] {
    return this.content.adjacency[pid] ?? [];
  }

  /** states sharing a land border (owner-based) */
  neighbors(id: StateId): StateId[] {
    if (!this.neighborIdx) {
      const m = new Map<StateId, Set<StateId>>();
      for (const pid of this.provinceIds()) {
        const o = this.s.provinces[pid].owner;
        for (const n of this.adjacency(pid)) {
          const o2 = this.s.provinces[n]?.owner;
          if (o2 && o2 !== o) {
            if (!m.has(o)) m.set(o, new Set());
            m.get(o)!.add(o2);
          }
        }
      }
      this.neighborIdx = new Map([...m.entries()].map(([k, v]) => [k, [...v].sort()]));
    }
    return this.neighborIdx.get(id) ?? [];
  }

  /** neighbours by land or sharing a sea zone (for naval powers) */
  seaZonesOf(a: StateId): Set<string> {
    let z = this.seaIdx.get(a);
    if (!z) {
      z = new Set();
      for (const p of this.provincesOf(a)) {
        const sz = this.s.provinces[p].seaZone;
        if (sz) z.add(sz);
      }
      this.seaIdx.set(a, z);
    }
    return z;
  }

  reachable(a: StateId, b: StateId): boolean {
    let m = this.reachIdx.get(a);
    if (!m) this.reachIdx.set(a, (m = new Map()));
    const hit = m.get(b);
    if (hit !== undefined) return hit;
    const r = this.computeReachable(a, b);
    m.set(b, r);
    return r;
  }

  /** number of provinces owned by `owner` on which `claimant` has a core (built once per turn; cores change rarely) */
  coreCount(claimant: StateId, owner: StateId): number {
    if (!this.coreIdx) {
      const m = new Map<StateId, Map<StateId, number>>();
      for (const pid of this.provinceIds()) {
        const p = this.s.provinces[pid];
        for (const c of p.cores) {
          if (c === p.owner) continue;
          let byOwner = m.get(c);
          if (!byOwner) m.set(c, (byOwner = new Map()));
          byOwner.set(p.owner, (byOwner.get(p.owner) ?? 0) + 1);
        }
      }
      this.coreIdx = m;
    }
    return this.coreIdx.get(claimant)?.get(owner) ?? 0;
  }

  /** by land, or by sea within the fleet's reach from its bases (docs/11 § 6.1) */
  private computeReachable(a: StateId, b: StateId): boolean {
    if (this.neighbors(a).includes(b)) return true;
    return navalReach(this, a, b);
  }

  /**
   * Horizon of a state (docs/11 § 4.2): the states it is in contact with and the only ones its AI weighs each month.
   * Symmetric: land neighbours, states that reach each other by sea (same rule as `reachable`), treaty partners and
   * enemies, overlord/vassals/sphere, strategy partners and rivals (either way), co-members of open congresses, and every
   * great power (they are present everywhere until naval reach exists, docs/11 § 6). Sorted; built once per turn
   * (states created later in the turn join it next turn; readers skip states that died).
   */
  horizon(id: StateId): StateId[] {
    if (!this.horizonIdx) this.horizonIdx = this.buildHorizon();
    return this.horizonIdx.get(id) ?? [];
  }

  private buildHorizon(): Map<StateId, StateId[]> {
    const ids = this.stateIds().filter((x) => {
      const st = this.s.states[x];
      return !st.dead && (this.provincesOf(x).length > 0 || st.flags.rebel !== undefined);
    });
    const sets = new Map<StateId, Set<StateId>>(ids.map((x) => [x, new Set<StateId>()]));
    const link = (a: StateId, b: StateId) => {
      if (a === b) return;
      const sa = sets.get(a);
      const sb = sets.get(b);
      if (!sa || !sb) return;
      sa.add(b);
      sb.add(a);
    };
    // land and sea
    const byZone = new Map<string, StateId[]>();
    for (const x of ids) {
      for (const n of this.neighbors(x)) link(x, n);
      for (const z of this.seaZonesOf(x)) {
        let arr = byZone.get(z);
        if (!arr) byZone.set(z, (arr = []));
        arr.push(x);
      }
    }
    // sea contact: own coasts and the zones next to them. Naval reach (docs/11 § 6.1) goes farther and makes war
    // possible (`reachable`), but only great powers — in every horizon — weigh far targets each month; counting the
    // full reach of every fleet doubled the horizon late in the century (W4 measurement)
    for (const x of ids) {
      const zones = new Set<string>();
      for (const z of this.seaZonesOf(x)) {
        zones.add(z);
        for (const n of this.content.seaZones[z]?.neighbors ?? []) zones.add(n);
      }
      for (const z of zones) for (const y of byZone.get(z) ?? []) link(x, y);
    }
    // treaties, wars, subordination, rival ambitions (spec 0.30.0: the same field on the same area), congresses
    const amb = (this.s.power?.ambitions ?? []).filter((a) => a.status === 'active');
    const byArea = new Map<string, StateId[]>();
    for (const a of amb) {
      const k = `${a.field}|${a.area.scale}:${a.area.id}`;
      if (!byArea.has(k)) byArea.set(k, []);
      byArea.get(k)!.push(a.owner);
    }
    for (const owners of byArea.values()) for (let i = 0; i < owners.length; i++) for (let j = i + 1; j < owners.length; j++) link(owners[i], owners[j]);
    for (const t of this.s.diplomacy.treaties) for (let i = 0; i < t.members.length; i++) for (let j = i + 1; j < t.members.length; j++) link(t.members[i], t.members[j]);
    for (const wid in this.s.wars) {
      const w = this.s.wars[wid];
      const all = [...w.attackers, ...w.defenders];
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) link(all[i], all[j]);
    }
    for (const c of this.s.diplomacy.congresses) if (c.status === 'open') for (let i = 0; i < c.members.length; i++) for (let j = i + 1; j < c.members.length; j++) link(c.members[i], c.members[j]);
    const gps = ids.filter((x) => this.s.states[x].tier === 'great_power');
    for (const x of ids) {
      const st = this.s.states[x];
      if (st.overlord) link(x, st.overlord);
      for (const v of st.vassals) link(x, v);
      if (st.sphereOf) link(x, st.sphereOf);
      for (const g of gps) link(x, g);
    }
    return new Map([...sets.entries()].map(([k, v]) => [k, [...v].sort()]));
  }

  // ---------------------------------------------------------------- diplomacy helpers
  /** memoised pair keys: the same string objects keep their cached hash in the relations dictionary */
  private pairKeyOf(a: StateId, b: StateId): string {
    let m = this.keyMemo.get(a);
    if (!m) this.keyMemo.set(a, (m = new Map()));
    let k = m.get(b);
    if (k === undefined) m.set(b, (k = pairKey(a, b)));
    return k;
  }
  relation(a: StateId, b: StateId): number {
    if (a === b) return 100;
    return this.s.diplomacy.relations[this.pairKeyOf(a, b)] ?? 0;
  }
  setRelation(a: StateId, b: StateId, v: number): void {
    if (a === b) return;
    const k = this.pairKeyOf(a, b);
    const next = Math.max(-100, Math.min(100, Math.round(v * 10) / 10));
    // spec 0.20.0 bal-2: the player's relations, as running sums the cause frames can read cheaply
    if (this.rev && (a === this.s.meta.playerState || b === this.s.meta.playerState)) {
      const o = a === this.s.meta.playerState ? b : a;
      this.rev.rel[o] = (this.rev.rel[o] ?? 0) + next - (this.s.diplomacy.relations[k] ?? 0);
    }
    this.s.diplomacy.relations[k] = next;
  }
  addRelation(a: StateId, b: StateId, d: number): void {
    this.setRelation(a, b, this.relation(a, b) + d);
  }

  /** treaties by member (same invalidation as the allies cache: array identity/length, or treatiesChanged) */
  private treatyIndex(): Map<StateId, Treaty[]> {
    const ts = this.s.diplomacy.treaties;
    if (!this.treatyIdx || this.treatyIdx.ref !== ts || this.treatyIdx.len !== ts.length) {
      const m = new Map<StateId, Treaty[]>();
      for (const t of ts) for (const x of new Set(t.members)) {
        let arr = m.get(x);
        if (!arr) m.set(x, (arr = []));
        arr.push(t);
      }
      this.treatyIdx = { ref: ts, len: ts.length, m };
    }
    return this.treatyIdx.m;
  }
  treatiesOf(a: StateId): Treaty[] {
    return (this.treatyIndex().get(a) ?? EMPTY_TREATIES).slice();
  }
  hasTreaty(a: StateId, b: StateId, type: TreatyType): boolean {
    for (const t of this.treatyIndex().get(a) ?? EMPTY_TREATIES) if (t.type === type && t.members.includes(b)) return true;
    return false;
  }
  allies(a: StateId): StateId[] {
    const ts = this.s.diplomacy.treaties;
    if (!this.alliesCache || this.alliesCache.ref !== ts || this.alliesCache.len !== ts.length) this.alliesCache = { ref: ts, len: ts.length, m: new Map() };
    let r = this.alliesCache.m.get(a);
    if (!r) {
      r = this.computeAllies(a);
      this.alliesCache.m.set(a, r);
    }
    return r.slice();
  }
  private computeAllies(a: StateId): StateId[] {
    const out = new Set<StateId>();
    for (const t of this.treatiesOf(a)) {
      if (t.type === 'alliance' || t.type === 'defensive_pact') for (const m of t.members) if (m !== a) out.add(m);
    }
    return [...out].sort();
  }

  /** call after a war is created, removed or its sides change (every mutation site in war.ts/territory.ts does) */
  warsChanged(): void {
    this.warsIdx = undefined;
  }

  warsOf(a: StateId): War[] {
    if (!this.warsIdx) {
      const m = new Map<StateId, War[]>();
      for (const id of sortedIds(this.s.wars)) {
        const w = this.s.wars[id];
        for (const x of new Set([...w.attackers, ...w.defenders])) {
          let arr = m.get(x);
          if (!arr) m.set(x, (arr = []));
          arr.push(w);
        }
      }
      this.warsIdx = { m };
    }
    return this.warsIdx.m.get(a) ?? EMPTY_WARS;
  }

  atWar(a: StateId): boolean {
    return this.warsOf(a).length > 0;
  }
  atWarWith(a: StateId, b: StateId): boolean {
    return this.warsOf(a).some((w) => (w.attackers.includes(a) && w.defenders.includes(b)) || (w.defenders.includes(a) && w.attackers.includes(b)));
  }

  state(id: StateId): State {
    return this.s.states[id];
  }
  province(id: string): Province {
    return this.s.provinces[id];
  }

  stateName(id: StateId): string {
    return this.s.states[id]?.name ?? id;
  }
  provinceName(id: string): string {
    return this.s.provinces[id]?.name ?? id;
  }

  resolveProvince(id: string): string {
    return this.content.aliases[id] ?? id;
  }

  // ---------------------------------------------------------------- output
  chronicle(kind: ChronicleKind, actors: string[], text: string, data: Record<string, unknown> = {}, importance: 1 | 2 | 3 = 2, fallback = false): void {
    const entry: ChronicleEntry = {
      date: { ...this.date },
      turn: this.turn,
      kind,
      actors,
      summaryTemplate: kind,
      data,
      text,
      importance,
    };
    if (fallback) entry.fallback = true;
    this.s.chronicle.push(entry);
    const involvesPlayer = actors.includes(this.player);
    this.ticker(`${text}`, undefined, importance, involvesPlayer && importance >= 2);
  }

  ticker(text: string, ref?: TickerItem['ref'], importance: 1 | 2 | 3 = 1, interrupt = false): void {
    this.out.ticker.push({ turn: this.turn, text, ref, importance, interrupt });
    if (interrupt) this.out.interrupts.push(text);
  }

  dateText(): string {
    return formatDatePt(this.date);
  }
}
