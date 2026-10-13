// Spec 0.16.0 cen-1..cen-3: the illustrated scenes. At a great moment of the player (a war, a peace, a revolution, a
// crowning, a wedding or a funeral at court, a unification, the first railway, an epidemic) the month gets one scene: an
// engraving by theme and a short text. The engine picks the moment and writes the fallback; the chronicler may rewrite it.
import type { Scene } from '@mp/shared';
import { MONTHS_PT } from '@mp/shared';
import type { Ctx } from '../ctx';
import { hashString } from '../state/hash';
import { hasTech } from './research';

const WEIGHT: Record<Scene['kind'], number> = { revolution: 7, unification: 7, war: 6, peace: 6, coronation: 5, funeral: 4, wedding: 3, epidemic: 3, railway: 2 };
const THEME: Record<Scene['kind'], string> = { war: 'embark', peace: 'peace_signing', revolution: 'revolution', coronation: 'coronation', wedding: 'wedding', funeral: 'funeral', unification: 'crowd', railway: 'railway', epidemic: 'epidemic' };
const TITLE: Record<Scene['kind'], string> = {
  war: 'A guerra começa',
  peace: 'A paz é assinada',
  revolution: 'O regime cai',
  coronation: 'Um novo soberano',
  wedding: 'Bodas na casa reinante',
  funeral: 'Luto na corte',
  unification: 'Uma nação se forma',
  railway: 'O primeiro trem',
  epidemic: 'A epidemia',
};
const FALLBACK: Record<Scene['kind'], string> = {
  war: 'Desde a madrugada as ruas estavam tomadas. Mulheres procuravam um rosto entre as fileiras, e os meninos corriam ao lado dos tambores. Ninguém sabia quantos voltariam.',
  peace: 'Os plenipotenciários assinaram em silêncio. Lá fora, os sinos começaram a tocar antes que a tinta secasse.',
  revolution: 'Barricadas fecharam as ruas da capital. Ao fim do dia, o velho governo já não governava, e o novo ainda não sabia como.',
  coronation: 'A coroa pesava mais do que parecia. Na nave cheia, cada um media o novo soberano pelo que esperava dele.',
  wedding: 'Arcos de flores, salvas de canhão e uma multidão à porta da igreja: a cidade celebrou como se o casamento fosse de todos.',
  funeral: 'O cortejo atravessou a cidade em passo lento. Nas janelas, panos negros; nas ruas, um silêncio raro.',
  unification: 'Bandeiras novas em mastros antigos. Gente que ontem se chamava por outros nomes gritava agora o mesmo.',
  railway: 'A locomotiva soltou um silvo que fez fugir os cavalos. Na plataforma, os notáveis seguravam os chapéus contra o vento e a fuligem.',
  epidemic: 'Caiaram as casas e queimaram as roupas dos mortos. Nas igrejas, as missas pelos doentes já não cabiam nos bancos.',
};

/** cen-1: the month's great moment for the player, if any (one at most) */
export function scenesMonthly(ctx: Ctx): void {
  const id = ctx.player;
  if (!id || !ctx.exists(id) || ctx.s.meta.autopilot || ctx.s.settings.scenes === false) return;
  const st = ctx.s.states[id];
  // the start of the game is not a moment: what is already there (a railway, a war in course) is marked as seen
  if (ctx.turn < 2) {
    if (hasTech(ctx, id, 'early_railways')) st.flags.scene_rail = ctx.turn;
    st.flags.scene_shock = st.shockDeaths ?? 0;
    return;
  }
  const cands: { kind: Scene['kind']; facts: string[] }[] = [];
  const joins: { text: string; who: string }[] = [];
  for (const e of ctx.s.chronicle) {
    if (e.turn !== ctx.turn || !e.actors.includes(id)) continue;
    const d = (e.data ?? {}) as Record<string, unknown>;
    // a war begins for the player: its own declaration, one against it, or the player joining; a third party joining
    // a war already under way is not the moment
    if (e.kind === 'war.declared' && (e.importance >= 3 || e.actors[0] === id)) cands.push({ kind: 'war', facts: [e.text] });
    else if (e.kind === 'war.declared') joins.push({ text: e.text, who: e.actors[0] });
    else if (e.kind === 'war.peace') cands.push({ kind: 'peace', facts: [e.text] });
    // the regime itself falls (a new cabinet or a new line at court is not a revolution)
    else if (e.kind === 'regime.change' && d.to) cands.push({ kind: 'revolution', facts: [e.text] });
    else if (e.kind === 'succession' && d.next && e.actors[0] === id) cands.push({ kind: 'coronation', facts: [e.text] });
    else if (e.kind === 'court' && d.wedding) cands.push({ kind: 'wedding', facts: [e.text] });
    else if (e.kind === 'court' && d.death) cands.push({ kind: 'funeral', facts: [e.text] });
    else if (e.kind === 'nation.formed') cands.push({ kind: 'unification', facts: [e.text] });
  }
  // the first railway, and a month of mass deaths
  if (!st.flags.scene_rail && hasTech(ctx, id, 'early_railways')) {
    st.flags.scene_rail = ctx.turn;
    cands.push({ kind: 'railway', facts: ['Inaugura-se a primeira estrada de ferro'] });
  }
  const shock = st.shockDeaths ?? 0;
  const seen = typeof st.flags.scene_shock === 'number' ? (st.flags.scene_shock as number) : 0;
  if (shock < seen) st.flags.scene_shock = 0;
  if (shock - seen >= ctx.bal.scenes.deaths) {
    st.flags.scene_shock = shock;
    cands.push({ kind: 'epidemic', facts: [`${Math.round(shock)} mil mortos no ano`] });
  }
  if (!cands.length) return;
  cands.sort((a, b) => WEIGHT[b.kind] - WEIGHT[a.kind]);
  // the facts of the same kind go together (a war declared and the allies that came in)
  const same = cands.filter((c) => c.kind === cands[0].kind).flatMap((c) => c.facts);
  // a power the declaration already names is not said twice
  const more = cands[0].kind === 'war' ? joins.filter((j) => !same.some((f) => f.includes(ctx.stateName(j.who)))).map((j) => j.text) : [];
  const pick = { kind: cands[0].kind, facts: [...new Set([...same, ...more])].slice(0, 3) };
  const where = ctx.provinceName(st.capital);
  const date = `${MONTHS_PT[ctx.date.month - 1]} de ${ctx.date.year}`;
  const sc: Scene = { id: `scene_${ctx.turn}_${hashString(pick.facts.join('|')).slice(0, 6)}`, turn: ctx.turn, kind: pick.kind, theme: THEME[pick.kind], title: TITLE[pick.kind], where, date, facts: pick.facts, text: FALLBACK[pick.kind], fallback: true };
  ctx.s.scenes = [...(ctx.s.scenes ?? []), sc].slice(-12);
  // spec 0.16.0 texts on the routine model (the chapter of the year keeps the chronicle's)
  const llm = ctx.s.settings.models.routine !== 'off' && ctx.s.worldFlags.llm_available !== undefined;
  if (llm) ctx.out.llmRequests.push({ id: sc.id, fn: 'scene.text', turn: ctx.turn, payload: { kind: pick.kind, where, date, state: st.name, facts: pick.facts, model: ctx.s.settings.models.routine } });
}

/** cen-2: the chronicler's text arrives (a logged action) */
export function setSceneText(ctx: Ctx, id: string, title: string, text: string): string | null {
  const sc = ctx.s.scenes?.find((x) => x.id === id);
  if (!sc) return 'Cena não encontrada.';
  if (text?.trim()) {
    sc.text = String(text).slice(0, 900);
    sc.fallback = false;
  }
  if (title?.trim()) sc.title = String(title).slice(0, 90);
  return null;
}

export const sceneOf = (ctx: Ctx, turn: number): Scene | undefined => ctx.s.scenes?.find((x) => x.turn === turn);
