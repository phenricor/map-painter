// pnpm llm:record <fn> <name> [options]
// Performs a LIVE call (needs ANTHROPIC_API_KEY) and writes packages/llm/fixtures/<fn>/<name>.json
// with { request, response, model, recordedAt, note, usage }. Tests only ever read fixtures (docs/09 § 3).
//
// fns: director.propose | director.compile | director.advisor | director.retcon | audience | chronicle.chapter
// options:
//   --state SAR              player state for the generated request (default SAR)
//   --request file.json      use this request body instead of generating one from a fresh game
//   --text "…"               ambition text (director.compile)
//   --ambition <content id>  declare a content ambition before briefing (director.propose/advisor/retcon)
//   --target FRA --topic alliance --message "…"   (audience)
//   --question "…"           (director.advisor)
//   --diff "…"               (director.retcon)
//   --months 12              advance the game before building the request
//   --model claude-opus-5-5
//   --expect valid|schema|<engine code>
import { readFileSync } from 'node:fs';
import { Ctx, GameHost } from '@mp/engine';
import type { Ambition, DiploActionKind } from '@mp/shared';
import { AnthropicBackend, LlmCallError, audienceReply, chronicleChapter, directorAdvisor, directorCompile, directorPropose, directorRetcon, draftToAmbition, LLM_FNS } from '../src';
import { appendUsage, writeFixture } from '../src/node/store';
import type { UsageRecord } from '../src/pricing';

function args(argv: string[]) {
  const pos: string[] = [];
  const opt: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    if (a.startsWith('--')) opt[a.slice(2)] = argv[++i] ?? '';
    else pos.push(a);
  }
  return { pos, opt };
}

/** Same mapping as apps/web/src/lib/content.ts ambitionFromContent. */
function contentAmbition(h: GameHost, id: string): Ambition | null {
  const def = new Ctx(h.state).content.ambitions.find((a) => a.id === id);
  if (!def) return null;
  return {
    id: def.id,
    owner: h.state.meta.playerState,
    text: def.text,
    title: def.title,
    plausibility: def.historical ? 70 : 40,
    milestones: def.milestones.map((m) => ({ id: m.id, title: m.title, description: m.description, condition: m.condition as never, requires: m.requires, hint: m.hint })),
    antagonists: def.antagonists.map((s) => ({ state: s, why: '' })),
    themes: def.themes as Ambition['themes'],
    status: 'active',
    progress: 0,
    createdOn: { ...h.state.meta.date },
  };
}

async function main() {
  const { pos, opt } = args(process.argv.slice(2));
  const [fn, name] = pos;
  if (!fn || !name || !(LLM_FNS as string[]).includes(fn)) {
    console.error(`uso: pnpm llm:record <fn> <nome> [opções]\nfns: ${LLM_FNS.join(', ')}`);
    process.exit(2);
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    console.error('ANTHROPIC_API_KEY não definida: a gravação exige uma chamada real.');
    process.exit(1);
  }
  const usage: UsageRecord[] = [];
  const be = new AnthropicBackend({ apiKey, onUsage: (u) => (usage.push(u), appendUsage({ ...u, game: 'llm:record' })) });

  const h = new GameHost();
  h.newGame({ seed: opt.seed ?? 'record', playerState: opt.state ?? 'SAR' });
  h.act({ type: 'llm.available', on: true });
  if (opt.ambition) {
    const amb = contentAmbition(h, opt.ambition);
    if (!amb) throw new Error(`ambição ${opt.ambition} não existe no conteúdo`);
    h.act({ type: 'ambition.set', ambition: amb });
  }
  if (opt.months) h.advance(Number(opt.months));
  const model = opt.model;
  const fileReq = opt.request ? JSON.parse(readFileSync(opt.request, 'utf8')) : undefined;

  let request: unknown;
  let response: unknown;
  let usedModel = '';
  try {
    switch (fn) {
      case 'director.propose': {
        request = fileReq ?? { id: `rec_${name}`, fn, turn: h.state.meta.turn, payload: { briefing: h.briefing(), trigger: 'agenda', model: model ?? h.state.settings.models.director } };
        const r = await directorPropose(be, request as never);
        response = r.value;
        usedModel = r.model;
        break;
      }
      case 'director.compile': {
        request = fileReq ?? { context: { ...h.compileContext(opt.text ?? 'Quero unir a Itália até 1870.'), ...(model ? { model } : {}) } };
        const r = await directorCompile(be, (request as { context: never }).context);
        const v = h.validateAmbition(draftToAmbition(r.value, (request as { context: never }).context));
        if (!v.ok) console.warn('aviso: o motor não compila a ambição gravada:', v.errors);
        response = r.value;
        usedModel = r.model;
        break;
      }
      case 'audience': {
        const target = opt.target ?? 'FRA';
        const topic = (opt.topic ?? 'alliance') as DiploActionKind;
        const ch = opt.character ?? h.state.states[target]?.ruler;
        request = fileReq ?? { context: { ...h.audienceContext(target, topic, ch), ...(model ? { model } : {}) }, history: [], message: opt.message ?? 'Majestade, venho propor uma aliança.' };
        const r = await audienceReply(be, request as never);
        response = r.value;
        usedModel = r.model;
        break;
      }
      case 'chronicle.chapter': {
        if (!fileReq) h.advance(Math.max(0, 12 - h.state.meta.turn));
        const year = h.state.meta.date.year - 1;
        const amb = h.state.ambitions.player.find((a) => a.status === 'active');
        request = fileReq ?? {
          id: `rec_${name}`,
          fn,
          turn: h.state.meta.turn,
          payload: { year, log: h.state.chronicle.filter((e) => e.date.year === year && e.kind !== 'chapter' && e.importance >= 1).map((e) => e.text), previous: '', state: h.state.states[h.state.meta.playerState].name, ambition: amb?.title ?? '', progress: amb?.progress ?? 0, model: model ?? 'claude-opus-5-5' },
        };
        const r = await chronicleChapter(be, request as never);
        response = r.value;
        usedModel = r.model;
        break;
      }
      case 'director.advisor': {
        request = fileReq ?? { briefing: h.briefing(), question: opt.question ?? 'O que devo temer neste ano?', ...(model ? { model } : {}) };
        const r = await directorAdvisor(be, request as never);
        response = r.value;
        usedModel = r.model;
        break;
      }
      case 'director.retcon': {
        request = fileReq ?? { id: `rec_${name}`, fn, turn: h.state.meta.turn, payload: { diff: opt.diff ?? 'a Saboia passou da Sardenha-Piemonte para a França', briefing: h.briefing(), model: model ?? 'claude-opus-5-5' } };
        const r = await directorRetcon(be, request as never);
        response = { narration: r.value.narration, complications: r.value.proposal.complications };
        usedModel = r.model;
        break;
      }
    }
  } catch (e) {
    console.error(e instanceof LlmCallError ? `falha (${e.code}): ${e.message}` : e);
    process.exit(1);
  }
  const path = writeFixture(fn, name, { request, response, model: usedModel, recordedAt: new Date().toISOString(), note: 'recorded live with pnpm llm:record', expect: opt.expect ?? 'valid', usage } as never);
  const cost = usage.reduce((t, u) => t + u.usd, 0);
  console.log(`gravado: ${path} (${usage.length} chamada(s), US$ ${cost.toFixed(4)}, cache lido: ${usage.reduce((t, u) => t + u.cache_read_input_tokens, 0)} tokens)`);
}

void main();
