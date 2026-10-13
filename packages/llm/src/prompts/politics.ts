// Internal audience (docs/03 § 3.7.6): the LLM plays a party or interest-group leader talking to the State. It may
// suggest a deal, but only with ids from the engine's menu; the engine decides whether it closes (P4).
import { EPHEMERAL, type BuiltPrompt, type ChatMessage } from './types';

export const PROMPT_VERSION = 'politics.audience/v2';

/** GameHost.politicsAudienceContext(with) */
export interface PoliticsAudienceContext {
  date: string;
  year: number;
  stateName: string;
  government: string;
  mode: 'hard' | 'decree' | 'court';
  who: { id: string; kind: 'party' | 'group'; name: string; leader?: string; trust: number };
  kind: 'party' | 'group';
  family?: string;
  seats?: number;
  clout?: number;
  approval?: number;
  base: string[];
  inPower: boolean;
  governs: string[];
  wants: string[];
  hates: string[];
  promisesOwed: string[];
  /** spec 0.17.0 ia-2 */
  grudge?: number;
  grievances?: string[];
  threat?: string;
  cohesion?: number;
  /** the name the player sees, when not the group's own (the hegemonic subgroup's, or the type's when divided) */
  title?: string;
  /** the leader's loyalty to the Crown and temper (0 pragmatic .. 100 dogmatic), 0..100 */
  leaderTemper?: { loyalty: number; temper: number };
  character?: { id: string; name: string; traits: string[]; persona: string; memory: string[] };
  menu: { asks: { id: string; label: string; points: number }[]; offers: { id: string; label: string; points: number }[]; factor: number };
  model?: string;
}
export interface PoliticsTurn {
  who: 'me' | 'them';
  text: string;
}

const MODE_PT = {
  hard: 'regime parlamentar: o Estado governa pelo gabinete e não decreta contra ele',
  decree: 'monarquia constitucional: a Coroa nomeia o gabinete e pode decretar contra ele, a um preço alto',
  court: 'regime sem câmara: o soberano decide, mas depende das elites que o cercam',
};

const RULES = `Você dá voz a líderes políticos do século XIX: chefes de partido, de facções da corte, de grupos de interesse (fazendeiros, clero, oficiais, banqueiros, industriais, bacharéis, camponeses, operários). Quem fala com você é o Estado: o soberano, a Coroa ou o chefe do governo.
Responda em caráter, em português do Brasil com registro da época, em até 120 palavras. Seja uma pessoa: defenda a sua base, lembre o que lhe devem, tenha orgulho, medo e humor conforme a persona. Leia o interlocutor de boa-fé; sem sarcasmo.
Você pode sugerir um acordo, mas só com ids do CARDÁPIO: "ask" é o que o Estado lhe pede (um id da lista PEDIDOS) e "offers" é o que você quer em troca (até 4 ids da lista OFERTAS). Nunca invente itens nem prometa o que não está no cardápio. O motor decide: o acordo fecha se a soma dos pontos das ofertas for pelo menos pontos do pedido × fator. Sugira acordos que fechem e façam sentido para a sua base; se o Estado pedir algo que a sua base odeia, cobre caro ou recuse.
Saída: JSON { "reply", "mood" (warm|cordial|neutral|cold|irritated), "deal"?: { "ask", "offers" } }. Use "deal" só quando houver um acordo concreto a propor.`;

export function buildPoliticsAudiencePrompt(input: { context: PoliticsAudienceContext; history: PoliticsTurn[]; message: string; mood?: string }): BuiltPrompt {
  const c = input.context;
  const ch = c.character;
  const who = c.kind === 'party' ? `líder do ${c.who.name}${c.seats !== undefined ? ` (${c.seats} de 100 cadeiras)` : ''}` : `voz de ${c.title ? `${c.title} (${c.who.name})` : c.who.name} (influência ${c.clout}, aprovação ${c.approval})`;
  const persona = ch ? `Você interpreta ${ch.name}, ${who}, em ${c.stateName}, ${c.date}. Traços: ${ch.traits.join(', ') || '—'}. ${ch.persona}` : `Você interpreta o ${who}, em ${c.stateName}, ${c.date}.`;
  const facts = [
    `Regime: ${MODE_PT[c.mode]}.`,
    `Quem governa: ${c.governs.join(' + ') || '—'}${c.inPower ? ' (você está no poder)' : ' (você está fora do poder)'}.`,
    c.base.length ? `Sua base: ${c.base.join('; ')}.` : '',
    `Confiança no Estado: ${c.who.trust}/100.`,
    c.wants.length ? `O que a sua gente mais quer: ${c.wants.join('; ')}.` : '',
    c.hates.length ? `O que ela mais teme: ${c.hates.join('; ')}.` : '',
    c.promisesOwed.length ? `Promessas que o Estado lhe deve: ${c.promisesOwed.join('; ')}.` : '',
    c.grudge !== undefined ? `Rancor contra o governo: ${c.grudge}/100.` : '',
    c.grievances?.length ? `Queixas datadas (cite-as quando fizer sentido): ${c.grievances.join('; ')}.` : '',
    c.threat ? `Situação: ${c.threat}.` : '',
    c.leaderTemper ? `Você: lealdade à Coroa ${c.leaderTemper.loyalty}/100; temperamento ${c.leaderTemper.temper}/100 (${c.leaderTemper.temper > 60 ? 'dogmático e esquentado' : c.leaderTemper.temper < 40 ? 'pragmático' : 'moderado'}).` : '',
    c.cohesion !== undefined ? `Coesão do seu partido: ${c.cohesion}/100${c.cohesion < 40 ? ' (a ala dura ameaça sair)' : ''}.` : '',
    ch?.memory.length ? `O que você lembra deste Estado: ${ch.memory.join(' | ')}.` : '',
  ].filter(Boolean);
  const menu = [
    'CARDÁPIO',
    'PEDIDOS (o que o Estado pode lhe pedir; pontos que custam a você):',
    ...c.menu.asks.map((a) => `- ${a.id}: ${a.label} [${a.points}]`),
    'OFERTAS (o que você pode exigir em troca; pontos que valem para você):',
    ...c.menu.offers.map((o) => `- ${o.id}: ${o.label} [${o.points}]`),
    `Fator (desconfiança): ×${c.menu.factor}.`,
  ];
  const messages: ChatMessage[] = [];
  for (const t of input.history.slice(-8)) messages.push({ role: t.who === 'me' ? 'user' : 'assistant', content: t.text });
  messages.push({ role: 'user', content: `${input.mood ? `[seu humor até aqui: ${input.mood}]\n` : ''}${input.message}` });
  return {
    fn: 'politics.audience',
    promptVersion: PROMPT_VERSION,
    system: [
      { type: 'text', text: RULES },
      { type: 'text', text: [persona, ...facts].join('\n'), cache_control: EPHEMERAL },
      { type: 'text', text: menu.join('\n') },
    ],
    messages,
  };
}
