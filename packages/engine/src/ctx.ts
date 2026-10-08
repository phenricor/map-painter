// Per-step context: state access helpers, cached indexes, output collection.
import type {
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

export class Ctx {
  readonly content: ContentBundle;
  readonly bal: Balance;
  private ownerIdx?: Map<StateId, string[]>;
  private neighborIdx?: Map<StateId, StateId[]>;
  private popIdx = new Map<StateId, number>();
  private seaIdx = new Map<StateId, Set<string>>();
  private reachIdx = new Map<string, boolean>();
  private alliesCache?: { ref: Treaty[]; len: number; m: Map<StateId, StateId[]> };
  private railIdx = new Map<StateId, Set<string>>();
  readonly out: StepOutput;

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
  invalidate(): void {
    this.ownerIdx = undefined;
    this.neighborIdx = undefined;
    this.popIdx.clear();
    this.seaIdx.clear();
    this.reachIdx.clear();
    this.alliesCache = undefined;
    this.railIdx.clear();
  }
  /** call after a railway is finished or a province changes hands mid-step */
  railChanged(id?: StateId): void {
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
  }

  private buildOwnerIdx(): Map<StateId, string[]> {
    const m = new Map<StateId, string[]>();
    for (const pid of sortedIds(this.s.provinces)) {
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

  liveStates(): StateId[] {
    return sortedIds(this.s.states).filter((id) => this.exists(id));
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
      for (const pid of sortedIds(this.s.provinces)) {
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
    const key = `${a}>${b}`;
    const hit = this.reachIdx.get(key);
    if (hit !== undefined) return hit;
    const r = this.computeReachable(a, b);
    this.reachIdx.set(key, r);
    return r;
  }

  private computeReachable(a: StateId, b: StateId): boolean {
    if (this.neighbors(a).includes(b)) return true;
    const za = this.seaZonesOf(a);
    if (za.size === 0) return false;
    for (const z of this.seaZonesOf(b)) {
      if (za.has(z)) return true;
      for (const n of this.content.seaZones[z]?.neighbors ?? []) if (za.has(n)) return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- diplomacy helpers
  relation(a: StateId, b: StateId): number {
    if (a === b) return 100;
    return this.s.diplomacy.relations[pairKey(a, b)] ?? 0;
  }
  setRelation(a: StateId, b: StateId, v: number): void {
    if (a === b) return;
    this.s.diplomacy.relations[pairKey(a, b)] = Math.max(-100, Math.min(100, Math.round(v * 10) / 10));
  }
  addRelation(a: StateId, b: StateId, d: number): void {
    this.setRelation(a, b, this.relation(a, b) + d);
  }

  treatiesOf(a: StateId): Treaty[] {
    return this.s.diplomacy.treaties.filter((t) => t.members.includes(a));
  }
  hasTreaty(a: StateId, b: StateId, type: TreatyType): boolean {
    return this.s.diplomacy.treaties.some((t) => t.type === type && t.members.includes(a) && t.members.includes(b));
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

  warsOf(a: StateId): War[] {
    return sortedIds(this.s.wars)
      .map((id) => this.s.wars[id])
      .filter((w) => w.attackers.includes(a) || w.defenders.includes(a));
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
