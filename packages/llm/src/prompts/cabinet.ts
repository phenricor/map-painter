// The council of ministers (spec 0.8.0 gab-8): once every 3 or 6 months the ruler's cabinet meets. The engine lists
// what each portfolio could do now (ordinary actions with their cost and the engine's value); the model weighs all of
// it — treasury, reserve, wars, movements, the ministers' convictions, the ruler's directives or ambition — and says
// what each minister brings to the table, or nothing. An empty minutes is normal. The engine validates every line.
import type { BuiltPrompt } from './types';

export const PROMPT_VERSION = 'cabinet.minutes/v1';

export interface CabinetPayload {
  /** the engine's council briefing (engine/systems/council.ts councilBriefing) */
  briefing: string;
  model?: string;
}

const SYSTEM = `Você redige a ata do conselho de ministros de um Estado do século XIX (1840–1914), num jogo de grande estratégia. O governante é o jogador.
O motor lista as opções de cada pasta (id, custo, efeitos, valor de 0 a 100 para o Estado). Pesando tudo — tesouro, reserva, dívida, guerras, movimentos, a competência e a convicção de cada ministro, as diretrizes do governante (ou, sem elas, a ambição) —, decida o que cada ministro leva ao conselho.
Regras:
- Escolha no máximo UMA opção por pasta, e só ids que aparecem na lista. Não invente ações.
- Não decidir é normal e muitas vezes o certo: se uma opção não vale o custo, se o tesouro está curto, se obras demais juntas deixariam o Estado em aperto, deixe a pasta sem decisão. Uma ata vazia é aceitável.
- Sem dívida permitida pelo governante, a soma dos custos nunca passa do que o gabinete pode gastar acima da reserva; o motor corta o excesso pela ordem de prioridade que você der.
- "priority": 1 é a mais importante. "text": uma frase curta em português do Brasil, no tom do ministro e da época, sem mencionar jogo, jogador ou sistema.
- "disputes": ids de opções que um ministro quer e que as Finanças recusariam por dinheiro, quando os dois têm convicções opostas e o caso merece a arbitragem do governante (no máximo 1). Só se houver mesmo um choque.
- "strategy": até 2 frases sobre a linha adotada pelo gabinete neste conselho.
- Nunca guerra nem paz: isso é sempre do governante.
Saída: { "strategy": string, "decisions": [{ "option": id, "priority": 1-9, "text": string }], "disputes"?: [id] }.`;

export function buildCabinetPrompt(p: CabinetPayload): BuiltPrompt {
  return {
    fn: 'cabinet.minutes',
    promptVersion: PROMPT_VERSION,
    system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `${p.briefing}\n\nRedija as decisões do conselho.` }],
  };
}
