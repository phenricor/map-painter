// Spec 0.30.0 AMB-13 (docs/specs/poder/02-regras.md): the sphere accord — two rivals settle an area by one renouncing
// (with compensation), by a swap of renunciations, or by a partition of the area into two zones. The engine values
// what each side gives and gets, the other side accepts when S ≥ T. Pure valuation; the deal applies at once.
import type { PowerAmbition, StateId } from '@mp/shared';
import type { Ctx } from '../ctx';
import { ambitionById, ambitionTable, ambitionsOf, declareAmbition, endAmbition, rivalAmbitions } from './ambitions';
import { areaName, areaProvinces } from './areas';
import { pushSystemEvent } from './events';

export type AccordForm = 'renounce' | 'swap' | 'partition';

/** AMB-13: what an ambition is worth to its owner (30 × relative utility + 20 × progress) */
export function ambitionValue(ctx: Ctx, a: PowerAmbition): number {
  const row = ambitionTable(ctx, a.owner).find((r) => r.field === a.field && r.area.scale === a.area.scale && r.area.id === a.area.id);
  const u = Math.min(1, Math.max(0.3, (row?.utility ?? 60) / 100));
  return 30 * u + 20 * Math.min(1, a.progress);
}

export interface AccordTerms {
  from: StateId;
  to: StateId;
  form: AccordForm;
  /** the ambition `from` gives up (renounce, swap) or shares (partition) */
  mine?: string;
  /** the ambition `to` gives up (renounce by them, swap) */
  theirs?: string;
  /** money `from` pays to `to` (renounce by them) */
  pay?: number;
}

export interface AccordEval {
  ok: boolean;
  reason?: string;
  S: number;
  T: number;
  parts: { label: string; value: number }[];
}

function sharedRivalPair(ctx: Ctx, from: StateId, to: StateId): [PowerAmbition, PowerAmbition] | undefined {
  for (const a of ambitionsOf(ctx, from)) for (const b of rivalAmbitions(ctx, a)) if (b.owner === to) return [a, b];
  return undefined;
}

/** a land area split into two zones along the axis of greater spread, balancing the provinces' value */
function splitArea(ctx: Ctx, a: PowerAmbition): [string[], string[]] | null {
  if (a.area.scale === 'trade' || a.area.scale === 'sea' || a.area.scale === 'league') return null;
  const ps = areaProvinces(ctx, a.area).filter((p) => ctx.s.provinces[p]);
  if (ps.length < 2) return null;
  const xs = ps.map((p) => ctx.s.provinces[p].centroid);
  const spread = (i: 0 | 1) => Math.max(...xs.map((c) => c[i])) - Math.min(...xs.map((c) => c[i]));
  const axis: 0 | 1 = spread(0) >= spread(1) ? 0 : 1;
  const sorted = ps.slice().sort((p, q) => ctx.s.provinces[p].centroid[axis] - ctx.s.provinces[q].centroid[axis] || (p < q ? -1 : 1));
  const total = sorted.reduce((t, p) => t + ctx.s.provinces[p].development, 0);
  let acc = 0;
  let cut = 1;
  for (let i = 0; i < sorted.length - 1; i++) {
    acc += ctx.s.provinces[sorted[i]].development;
    cut = i + 1;
    if (acc >= total / 2) break;
  }
  return [sorted.slice(0, cut), sorted.slice(cut)];
}

/** AMB-13: the other side's valuation of the accord */
export function evaluateAccord(ctx: Ctx, t: AccordTerms): AccordEval {
  const T = ctx.bal.power.ambition.accordThreshold;
  const parts: { label: string; value: number }[] = [{ label: 'base', value: 50 }];
  const fail = (reason: string): AccordEval => ({ ok: false, reason, S: 0, T, parts });
  if (!ctx.exists(t.to) || t.to === t.from) return fail('Parte inválida.');
  const pair = sharedRivalPair(ctx, t.from, t.to);
  if (!pair) return fail('Não há rivalidade de ambições entre os dois.');
  const mine = t.mine ? ambitionById(ctx, t.mine) : pair[0];
  const theirs = t.theirs ? ambitionById(ctx, t.theirs) : pair[1];
  if (!mine || mine.owner !== t.from || mine.status !== 'active') return fail('Ambição sua inválida.');
  if (t.form !== 'renounce' && (!theirs || theirs.owner !== t.to || theirs.status !== 'active')) return fail('Ambição deles inválida.');
  const rel = ctx.relation(t.from, t.to) / 4;
  parts.push({ label: 'relações', value: Math.round(rel) });
  if (t.form === 'renounce') {
    // `from` gives up its ambition: `to` gains its rival's place, and the payment
    const gain = ambitionValue(ctx, mine) * 0.5;
    parts.push({ label: `você larga ${mine.title}`, value: Math.round(gain) });
    if (t.pay) parts.push({ label: 'pagamento', value: Math.round(Math.min(20, t.pay / 50)) });
  } else if (t.form === 'swap') {
    parts.push({ label: `você larga ${mine.title}`, value: Math.round(ambitionValue(ctx, mine) * 0.6) });
    parts.push({ label: `eles largam ${theirs!.title}`, value: -Math.round(ambitionValue(ctx, theirs!)) });
  } else {
    const split = splitArea(ctx, mine);
    if (!split) return fail('A partilha só vale para áreas de terra; no mar, prefira renúncia ou troca.');
    parts.push({ label: `metade de ${areaName(ctx, mine.area)}`, value: -Math.round(ambitionValue(ctx, theirs!) * 0.4) });
    parts.push({ label: 'fim da rivalidade', value: 15 });
  }
  const S = Math.round(parts.reduce((x, p) => x + p.value, 0));
  return { ok: S >= T, S, T, parts };
}

/** AMB-13: sign the accord (both sides' renunciations end without failure; partitions create two zones) */
export function signAccord(ctx: Ctx, t: AccordTerms): string {
  const k = ctx.bal.power.ambition;
  const pair = sharedRivalPair(ctx, t.from, t.to)!;
  const mine = (t.mine ? ambitionById(ctx, t.mine) : pair[0])!;
  const theirs = t.theirs ? ambitionById(ctx, t.theirs) : pair[1];
  const why = `acordo de esferas com ${ctx.stateName(t.from === mine.owner ? t.to : t.from)}`;
  if (t.form === 'renounce') {
    endAmbition(ctx, mine.id, 'renounced', k.accordBlockYears, why);
    if (t.pay) {
      ctx.s.states[t.from].treasury -= t.pay;
      ctx.s.states[t.to].treasury += t.pay;
    }
  } else if (t.form === 'swap') {
    endAmbition(ctx, mine.id, 'renounced', k.accordBlockYears, why);
    if (theirs) endAmbition(ctx, theirs.id, 'renounced', k.accordBlockYears, why);
  } else if (theirs) {
    const [a, b] = splitArea(ctx, mine)!;
    const P = ctx.s.power;
    const base = `${mine.area.scale}:${mine.area.id}`;
    const name = areaName(ctx, mine.area);
    const za = `zone.${P.ambSeq + 1}.a`;
    const zb = `zone.${P.ambSeq + 1}.b`;
    P.customAreas[za] = { id: za, name: `${name} (zona de ${ctx.stateName(t.from)})`, provinces: a };
    P.customAreas[zb] = { id: zb, name: `${name} (zona de ${ctx.stateName(t.to)})`, provinces: b };
    endAmbition(ctx, mine.id, 'renounced', k.accordBlockYears, why);
    endAmbition(ctx, theirs.id, 'renounced', k.accordBlockYears, why);
    declareAmbition(ctx, t.from, mine.field, { scale: 'area', id: za }, mine.variant, { quiet: true });
    declareAmbition(ctx, t.to, theirs.field, { scale: 'area', id: zb }, theirs.variant, { quiet: true });
    void base;
  }
  ctx.addRelation(t.from, t.to, k.accordRelation);
  const text = t.form === 'partition' ? `${ctx.stateName(t.from)} e ${ctx.stateName(t.to)} partilham ${areaName(ctx, mine.area)} em zonas.` : t.form === 'swap' ? `${ctx.stateName(t.from)} e ${ctx.stateName(t.to)} trocam renúncias: ${mine.title} e ${theirs?.title}.` : `${ctx.stateName(t.from)} renuncia a ${mine.title} em favor de ${ctx.stateName(t.to)}.`;
  ctx.chronicle('treaty', [t.from, t.to], `Acordo de esferas: ${text}`, { accord: t.form }, 3);
  return text;
}

/** AMB-13: a proposal — to an AI it is judged at once; to the player it arrives as an event to accept or refuse */
export function proposeAccord(ctx: Ctx, t: AccordTerms): { ok: boolean; text: string } {
  const ev = evaluateAccord(ctx, t);
  if (ev.reason) return { ok: false, text: ev.reason };
  if (ctx.isPlayer(t.to) && !ctx.s.meta.observer) {
    const key = `accord:${t.from}:${t.form}:${t.mine ?? ''}:${t.theirs ?? ''}:${t.pay ?? 0}`;
    ctx.s.worldFlags[key] = ctx.turn;
    pushSystemEvent(ctx, t.to, {
      id: 'system.accord_offer',
      kind: 'news',
      title: `Proposta de ${ctx.stateName(t.from)}: acordo de esferas`,
      text: `${ctx.stateName(t.from)} propõe ${t.form === 'partition' ? 'partilhar a área disputada em duas zonas' : t.form === 'swap' ? 'uma troca de renúncias' : 'renunciar à sua ambição'}${t.pay ? ` e pagar ${t.pay}` : ''}. A rivalidade acabaria e as relações melhorariam.`,
      image: 'palace',
      anchors: [key],
      why: 'um rival propõe dividir o que vocês disputam.',
      choices: [
        { id: 'accept', label: 'Aceitar o acordo', effects: [], fx: 'fim da rivalidade · relações +20' },
        { id: 'refuse', label: 'Recusar', effects: [], default: true, fx: 'a disputa continua' },
      ],
      expiresInTurns: 3,
    });
    return { ok: true, text: 'Proposta enviada.' };
  }
  if (!ev.ok) return { ok: false, text: `${ctx.stateName(t.to)} recusa (${ev.S} de ${ev.T}).` };
  return { ok: true, text: signAccord(ctx, t) };
}

/** the player's answer to an AI's accord offer (event hook) */
export function answerAccord(ctx: Ctx, key: string, choice: string): void {
  if (choice !== 'accept' || ctx.s.worldFlags[key] === undefined) return;
  delete ctx.s.worldFlags[key];
  const [, from, form, mine, theirs, pay] = key.split(':');
  const t: AccordTerms = { from, to: ctx.player, form: form as AccordForm, mine: mine || undefined, theirs: theirs || undefined, pay: Number(pay) || undefined };
  if (evaluateAccord(ctx, t).reason) return;
  signAccord(ctx, t);
}

/** MIN-2: an AI with an ambition at risk against a dominant rival proposes an accord (yearly) */
export function aiAccordsYearly(ctx: Ctx): void {
  for (const id of ctx.liveStates()) {
    if (ctx.isPlayer(id) && !ctx.s.meta.autopilot) continue;
    for (const a of ambitionsOf(ctx, id)) {
      const rivals = rivalAmbitions(ctx, a).filter((r) => r.progress > a.progress + 0.3);
      const r = rivals[0];
      if (!r || a.lostYears < 1) continue;
      const forms: AccordForm[] = ['partition', 'swap', 'renounce'];
      for (const form of forms) {
        const other = form === 'swap' ? ambitionsOf(ctx, r.owner).find((x) => rivalAmbitions(ctx, x).some((y) => y.owner === id && y.id !== a.id)) : r;
        const t: AccordTerms = { from: id, to: r.owner, form, mine: a.id, theirs: other?.id };
        const ev = evaluateAccord(ctx, t);
        if (ev.reason) continue;
        if (ctx.isPlayer(r.owner) || ev.ok) {
          proposeAccord(ctx, t);
          break;
        }
      }
    }
  }
}
