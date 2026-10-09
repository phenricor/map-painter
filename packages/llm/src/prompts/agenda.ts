// Open audience agenda (docs/DECISIONS.md "Pauta aberta"): frames what the player wants, in his own words, as up
// to three asks from the game's vocabulary. The engine then judges the package; nothing here is granted.
import type { BuiltPrompt } from './types';
import type { AudienceContext } from './audience';
import { FEATURE_REQUEST_INSTRUCTION } from './feature';

export const PROMPT_VERSION = 'audience.frame/v2';

const RULES = `Você é o secretário de uma chancelaria europeia do século XIX. O seu soberano disse, com as próprias palavras, o que quer propor a outro Estado numa audiência. Sua tarefa é traduzir isso numa pauta formal com até 3 pedidos do vocabulário abaixo — nada fora dele.

Vocabulário de pedidos (\`asks\`):
- { action: "alliance" | "defensive_pact" | "non_aggression" | "military_access" | "customs_union" | "dynastic_marriage" | "guarantee" | "join_war" | "request_independence" }
- { action: "buy_province", province: "<id listado no contexto>", price?: número }
- { action: "integrate", level: "confederation" | "personal_union" | "annex", terms?: "title" | "plebiscite" } — unir os dois Estados: confederação (cada um mantém o governante; defesa e política externa em comum), união pessoal (a mesma coroa) ou anexação consentida (o soberano abdica em troca de título e renda, "title", ou aceita um plebiscito, "plebiscite").
- { action: "offer_subjection", rung: "dominion" | "protected" | "protectorate" | "vassal", tribute?: 0–0.5 } — o outro Estado entra no império do seu soberano como súdito, sem deixar de existir: domínio (governo próprio e política externa própria), principado protegido, protetorado ou vassalo (sem política própria). tribute é a fração da renda deles paga ao seu soberano.

Regras:
- Escolha o que o soberano pediu, não o que você acha melhor. "Unir-nos num só país" é integrate/annex; "uma liga, uma federação" é integrate/confederation; "a mesma coroa" é integrate/personal_union; "fazer parte do meu império", "ser nosso domínio/protetorado/vassalo", "entrar no Império X" é offer_subjection (sem degrau dito, use "dominion"). A anexação (annex) é só para quem quer deixar de existir dentro do mesmo país.
- Consulte a lista "Situação de cada pedido": prefira pedidos possíveis; se o pedido central for impossível, mantenha-o mesmo assim (o motor dirá o porquê) e não o troque por outro.
- \`summary\`: uma frase em português do Brasil descrevendo a pauta como um diplomata a anunciaria.
- Se a fala for vaga demais para escolher, devolva \`asks\` vazio e faça uma pergunta curta em \`question\`.
- Se ele pedir algo que o vocabulário não cobre, traduza a parte que couber e use \`featureRequest\` para o resto.

${FEATURE_REQUEST_INSTRUCTION}`;

export function buildAgendaFramePrompt(input: { context: AudienceContext; message: string; menu: string }): BuiltPrompt {
  const c = input.context;
  const provs = c.provinces?.length ? `Províncias de ${c.targetName}: ${c.provinces.map((p) => `${p.id} (${p.name})`).join(', ')}` : '';
  const ties = c.ties?.length ? c.ties.join('; ') : 'nenhum';
  return {
    fn: 'audience.frame',
    promptVersion: PROMPT_VERSION,
    system: [{ type: 'text', text: RULES }],
    messages: [
      {
        role: 'user',
        content: `Data: ${c.date}. Seu soberano: ${c.playerName} [${c.player}]. Outro Estado: ${c.targetName} [${c.target}]. Relação: ${c.relations} (${c.attitude}). Laços atuais: ${ties}.
${provs}
Situação de cada pedido (calculada pelo motor):
${input.menu || '(sem dados)'}

O que o soberano disse: ${input.message}`,
      },
    ],
  };
}
