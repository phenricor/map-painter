// Spec 0.16.0 jor-5, vid-2, cen-2: the yearly newspapers, the year of the common lives, and the illustrated scenes.
// The engine has decided everything (the facts, each paper's stance, what happened to each life); the model only writes.
import type { BuiltPrompt } from './types';

export const PROMPT_VERSION_PRESS = 'press.edition/v1';
export const PROMPT_VERSION_LIVES = 'lives.chapter/v1';
export const PROMPT_VERSION_SCENE = 'scene.text/v1';

export interface EditionPayload {
  year: number;
  state: string;
  stateId?: string;
  capital?: string;
  papers: { id: string; name?: string; line?: string; family?: string; motto?: string; seized?: boolean; voices?: string[]; ads?: { title: string; body: string }[] }[];
  facts: { id: string; kind: string; text: string; num?: string; foreign?: boolean; stances: Record<string, number> }[];
  prices?: { good: string; change: number }[];
  model?: string;
}

const PRESS_SYSTEM = `Você escreve jornais de época (século XIX) em português do Brasil, para um jogo de estratégia. Cada jornal tem uma linha: "gov" é o jornal do governo, "opp" o da oposição, "radical" o mais exaltado. Uma edição de Ano-Novo resume o ano que passou.
Regras:
- Use somente os fatos fornecidos; não invente acontecimentos, números ou nomes que não estejam neles. Pode comentar, ironizar, elogiar ou atacar conforme a linha e a postura (stance: positivo = favorável ao governo; negativo = hostil).
- Cada jornal conta os mesmos fatos do seu jeito. Escreva para todos os jornais listados; um jornal apreendido (seized) sai só com a manchete e a linha fina de quem foi calado.
- Manchete curta, em caixa normal; linha fina de uma frase. Seções: "O ano no Povo", "Da Corte", "Do Exterior" (só as que tiverem fatos). Até 3 notícias por seção, 1 a 3 frases cada. Em cada notícia, "fact" é o id do fato usado.
- Vozes: uma frase curta para cada "quem fala" fornecido, no tom de quem fala. Anúncios: reescreva os fornecidos com sabor de época.
- Linguagem de época, sem anacronismos. Não mencione jogo, jogador ou sistema.
Saída: { "papers": [ { "id", "head", "deck", "sections": [ { "name", "items": [ { "h", "body", "fact"? } ] } ], "voices": [ { "who", "q" } ], "ads": [ { "title", "body" } ] } ] }.`;

export function buildEditionPrompt(p: EditionPayload): BuiltPrompt {
  const papers = p.papers.map((x) => `- ${x.id}: "${x.name}" (linha ${x.line}${x.family ? `, ${x.family}` : ''}${x.seized ? ', APREENDIDO' : ''}) — lema "${x.motto}". Quem fala: ${(x.voices ?? []).join('; ') || 'ninguém'}. Anúncios: ${(x.ads ?? []).map((a) => `${a.title}: ${a.body}`).join(' | ') || 'nenhum'}.`).join('\n');
  const facts = p.facts.map((f) => `- ${f.id} [${f.kind}${f.foreign ? ', exterior' : ''}] ${f.text}${f.num ? ` (${f.num})` : ''} — posturas: ${Object.entries(f.stances).map(([k, v]) => `${k} ${v}`).join(', ')}`).join('\n');
  const user = `Edição de Ano-Novo sobre ${p.year}, em ${p.state}${p.stateId ? ` [${p.stateId}]` : ''}, capital ${p.capital ?? '?'}.
Jornais:
${papers}
Fatos do ano (use só estes):
${facts || '- (ano sem fatos marcantes: escreva sobre a calma e o preço das coisas)'}
${p.prices?.length ? `Preços do ano: ${p.prices.map((x) => `${x.good} ${x.change > 0 ? '+' : ''}${x.change}%`).join(', ')}.` : ''}`;
  return {
    fn: 'press.edition',
    promptVersion: PROMPT_VERSION_PRESS,
    system: [{ type: 'text', text: PRESS_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: user }],
  };
}

export interface LivesPayload {
  year: number;
  state: string;
  lives: { id: string; name: string; sex: string; age: number; job: string; province: string; abroad?: string; events: string[]; earlier: string[]; numbers: { text: string; value: string }[] }[];
  model?: string;
}

const LIVES_SYSTEM = `Você escreve, em português do Brasil, o ano de pessoas comuns do século XIX num país de um jogo de estratégia. O que aconteceu a cada uma já foi decidido: conte isso, sem inventar acontecimentos maiores, mortes ou viagens que não estejam na lista.
Para cada pessoa: um parágrafo de 60 a 120 palavras, concreto e sensível (trabalho, casa, preços, medo, esperança), com o lugar e a ocupação. Se fizer sentido, uma carta curta (até 60 palavras) que ela escreve a alguém da família, na voz dela, com a ortografia simples de quem sabe pouco as letras (se não souber ler, alguém escreve por ela).
Não mencione jogo, jogador ou sistema. Sem anacronismos.
Saída: { "lives": [ { "id", "text", "letter"? } ] }.`;

export function buildLivesPrompt(p: LivesPayload): BuiltPrompt {
  const body = p.lives
    .map((l) => `- ${l.id}: ${l.name} (${l.sex === 'f' ? 'mulher' : 'homem'}, ${l.age} anos), ${l.job} em ${l.province}${l.abroad ? `, agora em ${l.abroad}` : ''}.
  Neste ano: ${l.events.join(' ')}
  Antes: ${l.earlier.join(' ') || '—'}
  Números da província: ${l.numbers.map((n) => `${n.text} ${n.value}`).join('; ')}`)
    .join('\n');
  return {
    fn: 'lives.chapter',
    promptVersion: PROMPT_VERSION_LIVES,
    system: [{ type: 'text', text: LIVES_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `O ano de ${p.year} em ${p.state}.\n${body}` }],
  };
}

export interface ScenePayload {
  kind: string;
  where: string;
  date: string;
  state: string;
  facts: string[];
  model?: string;
}

const SCENE_SYSTEM = `Você escreve, em português do Brasil, a legenda de uma gravura de época para um momento marcante de um jogo de estratégia do século XIX. Uma cena: o lugar, as pessoas, o gesto, o clima; 60 a 120 palavras, presente ou passado próximo, sem inventar fatos além dos fornecidos. Termine com uma frase curta que fique. Não mencione jogo, jogador ou sistema.
Saída: { "title", "text" }.`;

export function buildScenePrompt(p: ScenePayload): BuiltPrompt {
  return {
    fn: 'scene.text',
    promptVersion: PROMPT_VERSION_SCENE,
    system: [{ type: 'text', text: SCENE_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `Momento (${p.kind}) em ${p.state}: ${p.where}, ${p.date}.\nFatos: ${p.facts.join(' · ')}` }],
  };
}
