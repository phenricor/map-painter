// Spec 0.16.0 cen-2: the illustrated scenes. The engine has decided the moment and its facts; the model only writes.
import type { BuiltPrompt } from './types';

export const PROMPT_VERSION = 'scene.text/v1';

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
    promptVersion: PROMPT_VERSION,
    system: [{ type: 'text', text: SCENE_SYSTEM, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: `Momento (${p.kind}) em ${p.state}: ${p.where}, ${p.date}.\nFatos: ${p.facts.join(' · ')}` }],
  };
}
