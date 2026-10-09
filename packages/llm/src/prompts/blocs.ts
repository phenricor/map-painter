// The yearly agenda of the AI blocs (spec 0.6.0 blk-12): one call each January. The Director reads every bloc the
// player does not lead and says, for each, a stance, whom to court and whom to treat as the enemy; it may also found
// or dissolve a pact. The engine validates every line and applies it as modifiers until the next agenda.
import type { BuiltPrompt } from './types';

export const PROMPT_VERSION = 'director.blocs/v1';

export interface BlocsPayload {
  /** the engine's bloc briefing (engine/systems/blocs.ts blocBriefing) */
  briefing: string;
  model?: string;
}

const SYSTEM = `Você é o Diretor de uma grande estratégia histórica (1840–1914). Uma vez por ano você decide a agenda dos blocos de poder que o jogador não lidera: impérios (um soberano e seus súditos), pactos entre soberanos (militares, ideológicos ou religiosos) e ligas comerciais.
Para cada bloco, escolha:
- "stance": "expand" (buscar membros ou esfera), "consolidate" (recompor a coesão), "defend" (fechar fileiras diante de guerra ou ameaça) ou "contain" (voltar-se contra rivais);
- "targets": até 4 ids de Estados a convidar ou atrair (só com "expand");
- "rivals": até 3 ids de Estados a tratar como inimigos (só com "contain");
- "why": uma frase em português do Brasil, no tom de um diplomata da época, sem mencionar jogo, jogador ou sistema.
Pode ainda propor até 2 pactos novos ("found": líder, identidade, até 6 convidados, nome da época) e dissolver até 2 pactos da IA que perderam a razão de ser ("dissolve").
Use somente os ids que aparecem no briefing (entre colchetes para Estados; o id do bloco no início de cada linha). Nunca proponha agenda para um bloco marcado como DO JOGADOR. Seja plausível para a época: ninguém convida o próprio rival; um bloco em guerra raramente expande.
Saída: { "agendas": [{ "bloc", "stance", "targets", "rivals", "why" }], "found"?: [{ "leader", "identity", "invites", "name" }], "dissolve"?: [{ "bloc", "why" }] }.`;

export function buildBlocsPrompt(p: BlocsPayload): BuiltPrompt {
  return {
    fn: 'director.blocs',
    promptVersion: PROMPT_VERSION,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `Blocos neste ano:\n${p.briefing}\n\nDecida a agenda de cada bloco da IA.` }],
  };
}
