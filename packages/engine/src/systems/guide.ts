// "Como avançar": turns a milestone condition (DSL) into a checklist the player can act on — what is required,
// where they stand now, and one-click actions that move them toward it. Pure: reads only.
import type { DiploActionKind, Government, InvestmentKind, PlayerAction, ReformId, StateId } from '@mp/shared';
import { sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { bind, evaluate, resolveValue, type Bindings } from '../rules/evaluate';
import { GOVERNMENT_PT, TREATY_PT } from '../rules/describe';
import { reformName } from '../rules/effects';
import { acceptance, cessionBlocked, provincePrice } from './diplomacy';
import { reformChance } from './politics';
import { investmentAllowed, investmentCost, investmentName } from './economy';
import { canFormNation, nationCores, nationDef } from './nations';
import { prestigeRanking } from './rank';
import { positionLabel } from './audience';

export type GuideTab = 'overview' | 'rise' | 'government' | 'movements' | 'economy' | 'military' | 'diplomacy' | 'characters' | 'colonies' | 'nations';
export interface GuideAction {
  label: string;
  action?: PlayerAction;
  open?: { kind: 'state'; id: StateId; tab?: GuideTab; target?: StateId } | { kind: 'audience'; target: StateId };
  odds?: string;
}
export interface GuideLine {
  text: string;
  ok: boolean;
  /** "agora: 5 · meta: 7" */
  progress?: string;
  /** numeric goals: where it stands and the target, for a bar */
  have?: number;
  need?: number;
  icon: string;
  actions: GuideAction[];
  /** "or": any child is enough */
  any?: GuideLine[];
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const MOVEMENT_KIND_PT: Record<string, string> = { liberal: 'liberal', nationalist: 'nacionalista', separatist: 'separatista', socialist: 'socialista', reactionary: 'reacionário', clerical: 'clerical', pan_national: 'pan-nacional' };

export function conditionGuide(ctx: Ctx, cond: unknown, owner: StateId): GuideLine[] {
  const b: Bindings = { $THIS: owner, $PLAYER: ctx.player };
  return lines(ctx, cond, b, false);
}

/** the state marks the content's conditions use, in words (on: the mark is there; off: it is gone) */
const FLAG_PT: Record<string, { on: string; off: string }> = {
  isolated: { on: 'fechado ao mundo (sakoku)', off: 'deixa o isolamento (sakoku): abrir os portos por acordo ou por um evento' },
  corn_laws: { on: 'mantém as Corn Laws', off: 'revoga as Corn Laws' },
};

function lines(ctx: Ctx, c: unknown, b: Bindings, neg: boolean): GuideLine[] {
  if (!Array.isArray(c) || typeof c[0] !== 'string') return [];
  const [op, ...a] = c as [string, ...unknown[]];
  if (op === 'and' && !neg) return a.flatMap((x) => lines(ctx, x, b, false));
  if (op === 'or' && !neg) {
    const any = a.flatMap((x) => lines(ctx, x, b, false));
    return [{ text: 'Basta uma destas', ok: evaluate(c, ctx, b), icon: 'branch', actions: [], any }];
  }
  if (op === 'not') return lines(ctx, a[0], b, !neg);
  return [leaf(ctx, c as unknown[], b, neg)];
}

function sName(ctx: Ctx, id: string): string {
  return ctx.s.states[id]?.name ?? id;
}

function reformAction(ctx: Ctx, me: StateId, r: ReformId, dir: 1 | -1): GuideAction {
  const ch = Math.round(reformChance(ctx, me, r, dir) * 100);
  return { label: `${dir > 0 ? 'Propor' : 'Revogar'}: ${reformName(r)}`, action: { type: 'reform.propose', reform: r, direction: dir }, odds: `${ch}% de aprovação` };
}

function bestInvest(ctx: Ctx, me: StateId, kind: InvestmentKind, onlyProvince?: string): GuideAction | undefined {
  const cands = (onlyProvince ? [onlyProvince] : ctx.provincesOf(me))
    .filter((p) => !investmentAllowed(ctx, me, kind, p))
    .sort((x, y) => ctx.s.provinces[y].population * ctx.s.provinces[y].development - ctx.s.provinces[x].population * ctx.s.provinces[x].development || (x < y ? -1 : 1));
  const p = cands[0];
  if (!p) return undefined;
  const cost = investmentCost(ctx, me, kind, p);
  const name = investmentName(kind).replace(/^./, (c) => c.toUpperCase());
  return { label: `${name} em ${ctx.s.provinces[p].name} (${cost})`, action: { type: 'invest', kind, province: p }, odds: cost > ctx.s.states[me].treasury ? 'tesouro insuficiente' : undefined };
}

function budgetAction(ctx: Ctx, me: StateId, focus: 'army' | 'navy' | 'education' | 'infrastructure' | 'industry', label: string): GuideAction {
  const pr = { ...ctx.s.states[me].budgetPriorities, [focus]: 2 };
  return { label, action: { type: 'budget.set', priorities: pr } };
}

function diploAction(ctx: Ctx, me: StateId, to: StateId, action: DiploActionKind, label: string, params: Record<string, unknown> = {}): GuideAction {
  if (['improve_relations', 'subsidy'].includes(action)) return { label, action: { type: 'diplo', action, target: to, params } };
  const acc = acceptance(ctx, me, to, action, params);
  return { label, action: { type: 'diplo', action, target: to, params }, odds: acc.impossible ? acc.reason ?? 'inegociável' : `${acc.S}/${acc.T} (${positionLabel(acc.S, acc.T)})` };
}

/** A capital cannot be bought; a kin minor can still vote to join (plebiscite) or be won by arms. */
function unionHint(ctx: Ctx, me: StateId, owner: StateId): GuideAction | undefined {
  const O = ctx.s.states[owner];
  const M = ctx.s.states[me];
  if (!O || !M || O.tier === 'great_power') return undefined;
  const kin = ctx.content.nations.some((n) => n.formable && n.cultures.includes(O.primaryCulture) && (n.formableBy.includes(me) || n.cultures.includes(M.primaryCulture)));
  return kin ? { label: `União de ${O.name} por plebiscito (relações, união aduaneira)`, open: { kind: 'state', id: me, tab: 'rise' } } : undefined;
}

const PATH_PT: Record<string, string> = {
  treasury: 'Tesouro',
  debt: 'Dívida',
  stability: 'Estabilidade',
  legitimacy: 'Legitimidade',
  prestige: 'Prestígio',
  infamy: 'Infâmia',
  'army.size': 'Exército (mil)',
  'army.quality': 'Qualidade do exército',
  'navy.ships': 'Navios',
  'navy.quality': 'Qualidade naval',
  industryTotal: 'Indústria',
  population: 'População',
  provinceCount: 'Províncias',
  infrastructure: 'Infraestrutura',
  industry: 'Indústria',
  literacy: 'Alfabetização',
  development: 'Desenvolvimento',
  fortLevel: 'Fortaleza',
};

function valueLabel(ctx: Ctx, v: unknown, b: Bindings): string {
  if (Array.isArray(v) && v[0] === 'get') {
    const parts = String(v[1]).split('.');
    if (parts[0] === 'state') return `${PATH_PT[parts.slice(2).join('.')] ?? parts.slice(2).join('.')} de ${sName(ctx, bind(parts[1], b) as string)}`;
    if (parts[0] === 'province') return `${PATH_PT[parts[2]] ?? parts[2]} de ${ctx.s.provinces[ctx.resolveProvince(parts[1])]?.name ?? parts[1]}`;
    return String(v[1]);
  }
  return String(resolveValue(v, ctx, b));
}

function leaf(ctx: Ctx, c: unknown[], b: Bindings, neg: boolean): GuideLine {
  const [op, ...a] = c as [string, ...unknown[]];
  const me = ctx.player;
  const ok = evaluate(neg ? ['not', c] : c, ctx, b);
  const st = (x: unknown) => bind(x, b) as StateId;
  const line = (text: string, icon: string, actions: GuideAction[] = [], progress?: string): GuideLine => ({ text, ok, icon, actions: ok ? [] : actions, progress });
  switch (op) {
    case 'government': {
      const s = st(a[0]);
      const g = a[1] as Government;
      const cur = ctx.s.states[s]?.government;
      const acts: GuideAction[] = [];
      if (s === me && neg && g === 'absolute_monarchy') acts.push(reformAction(ctx, me, 'constitution', 1));
      if (s === me && !neg && g === 'constitutional_monarchy' && cur === 'absolute_monarchy') acts.push(reformAction(ctx, me, 'constitution', 1));
      if (s === me && !neg && g === 'parliamentary_monarchy') {
        if ((ctx.s.states[me].reforms.suffrage ?? 0) < 2) acts.push(reformAction(ctx, me, 'suffrage', 1));
        if ((ctx.s.states[me].reforms.constitution ?? 0) < 3) acts.push(reformAction(ctx, me, 'constitution', 1));
      }
      const how = s === me && (neg ? g === 'absolute_monarchy' : g === 'constitutional_monarchy') ? ' A Constituição nível 1 transforma a monarquia absoluta em constitucional.' : s === me && g === 'parliamentary_monarchy' ? ' Constituição nível 3 e sufrágio 2 tornam a monarquia parlamentar.' : '';
      return line(`${neg ? 'Deixar de ser' : 'Ser'} ${GOVERNMENT_PT[g] ?? g}${s !== me ? ` (${sName(ctx, s)})` : ''}.${how}`, 'government', acts, `agora: ${GOVERNMENT_PT[cur ?? ''] ?? cur}`);
    }
    case 'reform': {
      const s = st(a[0]);
      const r = a[1] as ReformId;
      const n = Number(a[2]);
      const cur = ctx.s.states[s]?.reforms[r] ?? 0;
      return line(`${reformName(r)} no nível ${n}${s !== me ? ` (${sName(ctx, s)})` : ''}`, 'reform', s === me && cur < n ? [reformAction(ctx, me, r, 1)] : [], `agora: ${cur}/${n}`);
    }
    case 'industryTotal': {
      const s = st(a[0]);
      const n = Number(a[1]);
      const acts = s === me ? [bestInvest(ctx, me, 'industry'), bestInvest(ctx, me, 'railway'), budgetAction(ctx, me, 'industry', 'Prioridade máxima à indústria')].filter((x): x is GuideAction => !!x) : [];
      return line(`Indústria${s !== me ? ` de ${sName(ctx, s)}` : ''} ≥ ${n}`, 'industry', acts, `agora: ${Math.round(ctx.industryTotal(s) * 10) / 10}/${n}`);
    }
    case 'avgLiteracy': {
      const s = st(a[0]);
      const n = Number(a[1]);
      const acts = s === me ? [bestInvest(ctx, me, 'schools'), (ctx.s.states[me].reforms.public_education ?? 0) < 3 ? reformAction(ctx, me, 'public_education', 1) : undefined, budgetAction(ctx, me, 'education', 'Prioridade máxima à educação')].filter((x): x is GuideAction => !!x) : [];
      return line(`Alfabetização${s !== me ? ` de ${sName(ctx, s)}` : ''} ≥ ${pct(n)}`, 'school', acts, `agora: ${pct(ctx.avgLiteracy(s))}/${pct(n)}`);
    }
    case 'relations': {
      const [x, y] = [st(a[0]), st(a[1])];
      const n = Number(a[2]);
      const other = x === me ? y : y === me ? x : undefined;
      const acts: GuideAction[] = other ? [diploAction(ctx, me, other, 'improve_relations', `Melhorar relações com ${sName(ctx, other)}`), { label: `Audiência com ${sName(ctx, other)}`, open: { kind: 'audience', target: other } }] : [];
      return line(`Relações ${sName(ctx, x)}–${sName(ctx, y)} ${neg ? '<' : '≥'} ${n}`, 'handshake', neg ? [] : acts, `agora: ${Math.round(ctx.relation(x, y))}`);
    }
    case 'treaty': {
      const [x, y] = [st(a[0]), st(a[1])];
      const t = a[2] as string;
      const other = x === me ? y : y === me ? x : undefined;
      const kind = (['alliance', 'defensive_pact', 'non_aggression', 'military_access', 'customs_union', 'guarantee'] as string[]).includes(t) ? (t as DiploActionKind) : undefined;
      const acts: GuideAction[] = other && kind && !neg ? [diploAction(ctx, me, other, kind, `Propor ${TREATY_PT[t] ?? t} a ${sName(ctx, other)}`), { label: `Negociar em audiência`, open: { kind: 'audience', target: other } }] : [];
      return line(`${neg ? 'Sem' : ''} ${TREATY_PT[t] ?? t} entre ${sName(ctx, x)} e ${sName(ctx, y)}`.trim(), 'treaty', acts);
    }
    case 'owns':
    case 'controls': {
      const s = st(a[0]);
      const pid = ctx.resolveProvince(a[1] as string);
      const p = ctx.s.provinces[pid];
      if (!p) return line(`Província ${a[1]}`, 'province');
      const owner = p.owner;
      const acts: GuideAction[] = [];
      if (s === me && !neg && owner !== me && ctx.exists(owner)) {
        if (!cessionBlocked(ctx, me, owner, pid)) {
          const price = provincePrice(ctx, pid);
          acts.push(diploAction(ctx, me, owner, 'buy_province', `Comprar ${p.name} por ${price}`, { province: pid, price }));
        } else {
          const u = unionHint(ctx, me, owner);
          if (u) acts.push(u);
        }
        acts.push({ label: `Diplomacia com ${sName(ctx, owner)} (compra, audiência, guerra)`, open: { kind: 'state', id: me, tab: 'diplomacy', target: owner } });
      }
      const verb = op === 'controls' ? 'Controlar' : 'Possuir';
      return line(`${neg ? `${s === me ? '' : `${sName(ctx, s)} sem`} ` : `${s === me ? '' : `${sName(ctx, s)}: `}`}${neg ? (s === me ? `Não ${verb.toLowerCase()}` : '') : verb} ${p.name}`.replace(/\s+/g, ' ').trim(), 'province', acts, `dono: ${sName(ctx, owner)}`);
    }
    case 'ownsAll': {
      const s = st(a[0]);
      const ps = (a[1] as string[]).map((x) => ctx.resolveProvince(x));
      const have = ps.filter((p) => ctx.s.provinces[p]?.owner === s);
      const missing = ps.filter((p) => !have.includes(p));
      const acts: GuideAction[] = [];
      if (s === me && !neg)
        for (const pid of missing.slice(0, 3)) {
          const owner = ctx.s.provinces[pid]?.owner;
          const u = owner && cessionBlocked(ctx, me, owner, pid) ? unionHint(ctx, me, owner) : undefined;
          if (u && !acts.some((x) => x.label === u.label)) acts.push(u);
          if (owner && ctx.exists(owner) && !cessionBlocked(ctx, me, owner, pid)) acts.push(diploAction(ctx, me, owner, 'buy_province', `Comprar ${ctx.s.provinces[pid].name} (${sName(ctx, owner)}) por ${provincePrice(ctx, pid)}`, { province: pid, price: provincePrice(ctx, pid) }));
        }
      const owners = [...new Set(missing.map((p) => ctx.s.provinces[p]?.owner).filter(Boolean))].sort();
      for (const o of owners.slice(0, 2)) if (s === me && o !== me) acts.push({ label: `Diplomacia com ${sName(ctx, o)}`, open: { kind: 'state', id: me, tab: 'diplomacy', target: o } });
      return line(`${s === me ? 'Possuir' : `${sName(ctx, s)} possuir`} ${ps.map((p) => ctx.s.provinces[p]?.name ?? p).join(', ')}`, 'province', acts, `${have.length}/${ps.length}${missing.length ? ` · faltam: ${missing.map((p) => ctx.s.provinces[p]?.name).join(', ')}` : ''}`);
    }
    case 'ownsShare': {
      const s = st(a[0]);
      const nat = String(a[1]);
      const f = Number(a[2]);
      const cores = nationCores(ctx, nat);
      const share = cores.length ? cores.filter((p) => ctx.s.provinces[p].owner === s).length / cores.length : 0;
      return line(`${neg ? 'Menos de' : 'Ao menos'} ${pct(f)} das terras de ${nationDef(ctx, nat)?.name ?? nat}${s !== me ? ` (${sName(ctx, s)})` : ''}`, 'map', s === me ? [{ label: 'Ver Ascensão (plebiscitos, união aduaneira)', open: { kind: 'state', id: me, tab: 'rise' } }] : [], `agora: ${pct(share)}`);
    }
    case 'formed': {
      const nat = String(a[0]);
      const s = st(a[1]);
      const name = nationDef(ctx, nat)?.name ?? nat;
      const acts: GuideAction[] = [];
      let progress: string | undefined;
      if (s === me) {
        const r = canFormNation(ctx, me, nat);
        progress = `${pct(r.share)} de 60%`;
        if (r.ok) acts.push({ label: `Proclamar ${name}`, action: { type: 'nation.form', nation: nat } });
        acts.push({ label: 'Ver Ascensão (como reunir as terras)', open: { kind: 'state', id: me, tab: 'rise' } });
      }
      return line(`${neg ? 'Ninguém formar' : 'Formar'} ${name}${s !== me ? ` (${sName(ctx, s)})` : ''}`, 'crown', acts, progress);
    }
    case 'independent': {
      const s = st(a[0]);
      const ov = ctx.s.states[s]?.overlord;
      const acts: GuideAction[] = s === me && ov && !neg ? [diploAction(ctx, me, ov, 'request_independence', `Negociar a independência com ${sName(ctx, ov)}`, { price: Math.round(Math.max(10, ctx.s.states[ov].income * 12)) })] : [];
      return line(`${sName(ctx, s)} ${neg ? 'sob suserania' : 'independente'}`, 'flag', acts, ov ? `suserano: ${sName(ctx, ov)}` : undefined);
    }
    case 'vassalOf':
      return line(`${sName(ctx, st(a[0]))} ${neg ? 'fora da' : 'na'} vassalagem de ${sName(ctx, st(a[1]))}`, 'chain');
    case 'stability': {
      const s = st(a[0]);
      const n = Number(a[1]);
      return line(`Estabilidade${s !== me ? ` de ${sName(ctx, s)}` : ''} ${neg ? '<' : '≥'} ${n}`, 'balance', s === me && !neg ? [{ label: 'Ver governo (reformas que atendem os movimentos)', open: { kind: 'state', id: me, tab: 'government' } }] : [], `agora: ${Math.round(ctx.s.states[s]?.stability ?? 0)}`);
    }
    case 'atPeace':
      return line(`${sName(ctx, st(a[0]))} ${neg ? 'em guerra' : 'em paz'}`, 'dove', st(a[0]) === me && !neg ? [{ label: 'Ver guerras (propor paz)', open: { kind: 'state', id: me, tab: 'military' } }] : []);
    case 'atWar':
      return line(`${sName(ctx, st(a[0]))} ${neg ? 'em paz' : 'em guerra'}`, 'swords');
    case 'dateAfter': {
      const [y, m] = String(a[0]).split('-').map(Number);
      return line(`${neg ? 'Antes de' : 'A partir de'} ${String(m).padStart(2, '0')}/${y}`, 'calendar', [], neg ? undefined : ok ? undefined : 'só esperar');
    }
    case 'dateBefore': {
      const [y, m] = String(a[0]).split('-').map(Number);
      return line(`Antes de ${String(m).padStart(2, '0')}/${y}`, 'calendar');
    }
    case 'prestigeRank': {
      const s = st(a[0]);
      const n = Number(a[1]);
      const r = prestigeRanking(ctx).indexOf(s) + 1;
      return line(`${sName(ctx, s)} entre os ${n} primeiros em poder`, 'star', s === me ? [{ label: 'Ver Ascensão (o que soma poder)', open: { kind: 'state', id: me, tab: 'rise' } }] : [], `agora: ${r}º`);
    }
    case 'colonyCount': {
      const s = st(a[0]);
      const n = Number(a[1]);
      const have = sortedIds(ctx.s.exterior.colonies).filter((c) => ctx.s.exterior.colonies[c].owner === s).length;
      return line(`${n} colônia(s)`, 'ship', s === me ? [{ label: 'Ver colônias', open: { kind: 'state', id: me, tab: 'colonies' } }, budgetAction(ctx, me, 'navy', 'Prioridade máxima à marinha')] : [], `agora: ${have}/${n}`);
    }
    case 'movementStrength': {
      const s = st(a[0]);
      const kind = String(a[1]);
      const n = Number(a[2]);
      let best = 0;
      let name = '';
      for (const mid of ctx.s.states[s]?.movements ?? []) {
        const m = ctx.s.movements[mid];
        if (m && !m.dead && m.kind === kind && m.strength >= best) {
          best = m.strength;
          name = m.name;
        }
      }
      // name the movement the player knows ("Carlistas (reacionário)"), not the raw kind
      const who = name ? `${name} (${MOVEMENT_KIND_PT[kind] ?? kind})` : `Movimento ${MOVEMENT_KIND_PT[kind] ?? kind}`;
      return line(`${who} em ${sName(ctx, s)} ${neg ? 'abaixo de' : 'com força ≥'} ${n}`, 'people', s === me ? [{ label: 'Ver movimentos', open: { kind: 'state', id: me, tab: 'movements' } }] : [], `agora: ${Math.round(best)}`);
    }
    case 'tier':
      return line(`${sName(ctx, st(a[0]))}: ${a[1] === 'great_power' ? 'grande potência' : a[1] === 'secondary' ? 'potência secundária' : String(a[1])}`, 'star', st(a[0]) === me ? [{ label: 'Ver Ascensão', open: { kind: 'state', id: me, tab: 'rise' } }] : []);
    case 'gte':
    case 'gt':
    case 'lte':
    case 'lt': {
      const label = valueLabel(ctx, a[0], b);
      const cur = resolveValue(a[0], ctx, b);
      const target = resolveValue(a[1], ctx, b);
      const sign = { gte: '≥', gt: '>', lte: '≤', lt: '<' }[op];
      const path = Array.isArray(a[0]) && a[0][0] === 'get' ? String(a[0][1]) : '';
      const parts = path.split('.');
      const acts: GuideAction[] = [];
      const mine = parts[0] === 'state' && bind(parts[1], b) === me;
      if (mine && !neg) {
        const f = parts.slice(2).join('.');
        if (f === 'navy.ships' || f === 'navy.quality') acts.push(budgetAction(ctx, me, 'navy', 'Prioridade máxima à marinha'));
        if (f === 'army.size' || f === 'army.quality') acts.push(budgetAction(ctx, me, 'army', 'Prioridade máxima ao exército'));
        if (f === 'prestige') acts.push({ label: 'Ver Ascensão (de onde vem o prestígio)', open: { kind: 'state', id: me, tab: 'rise' } });
      }
      if (parts[0] === 'province' && !neg) {
        const pid = ctx.resolveProvince(parts[1]);
        if (ctx.s.provinces[pid]?.owner === me) {
          const kind: InvestmentKind | undefined = parts[2] === 'infrastructure' ? 'railway' : parts[2] === 'industry' ? 'industry' : parts[2] === 'literacy' ? 'schools' : parts[2] === 'development' ? 'port' : parts[2] === 'fortLevel' ? 'fortress' : undefined;
          const inv = kind ? bestInvest(ctx, me, kind, pid) : undefined;
          if (inv) acts.push(inv);
        }
      }
      const fmt = (v: number | string) => (typeof v === 'number' ? String(Math.round(v * 10) / 10) : String(v));
      const l = line(`${label} ${neg ? '(não) ' : ''}${sign} ${typeof target === 'number' ? fmt(target) : valueLabel(ctx, a[1], b)}`, 'gauge', acts, `agora: ${fmt(cur)}`);
      // a bar only makes sense for "reach at least N" from below zero-or-more
      if (!neg && (op === 'gte' || op === 'gt') && typeof cur === 'number' && typeof target === 'number' && target > 0 && cur >= 0) {
        l.have = Math.round(cur * 10) / 10;
        l.need = Math.round(target * 10) / 10;
      }
      return l;
    }
    case 'exists':
      return line(`${sName(ctx, st(a[0]))} ${neg ? 'deixar de existir' : 'existir'}`, 'flag');
    case 'flag':
    case 'flagEq': {
      // a state's mark, in words: "Japão deixa o isolamento (sakoku)"; an unknown mark keeps its id, quoted
      const who = sName(ctx, st(a[0]));
      const known = FLAG_PT[String(a[1])];
      const text = known ? (neg ? known.off : known.on) : `${who}: marca "${String(a[1])}" ${neg ? 'ausente' : 'presente'}`;
      // opening the country is a decision of the player's own (con-8): one click from the guide
      const acts: GuideAction[] = neg && a[1] === 'isolated' && st(a[0]) === me ? [{ label: 'Abrir o país (estabilidade −10, legitimidade −5)', action: { type: 'decision.take', decision: 'open_country' } }] : [];
      return line(known ? `${who} ${text}` : text, 'flag', acts);
    }
    case 'rulingIdeology':
      return line(`Ideologia no poder ${neg ? 'diferente de' : ''} ${a[1]}`.replace(/\s+/g, ' '), 'government');
    default:
      return line(`${neg ? 'Não: ' : ''}${op}`, 'dot');
  }
}
