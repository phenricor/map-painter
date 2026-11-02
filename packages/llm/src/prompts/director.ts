// Director prompts (PROMPTS.md § 1, § 1.1). pt-BR as written in the docs.
import { conditionGrammar, effectsVocabulary } from './vocab';
import { MEMORY_OUTPUT, memoryInstruction } from './memory';
import { EPHEMERAL, dateFromBriefing, type BriefingLike, type BuiltPrompt, type SystemBlock } from './types';

export const PROMPT_VERSION = 'director.system/v9+director.turn/v2';

const GOOD_EXAMPLE = `{
  "opportunities": [{
    "kind": "opportunity",
    "title": "O banqueiro de Esmirna",
    "text": "Um consórcio anglo-levantino liderado por David Baltazzi oferece financiar a linha Esmirna–Aydın em troca de uma concessão de 99 anos e isenção de tarifas sobre o material. Reşid Paxá apoia; os guildas de carroceiros e os ulemás de Esmirna protestam contra 'a serpente de ferro dos infiéis'.",
    "anchors": ["PROV_SMYRNA", "CHAR_RESID_PASHA", "OTT.reactionary_ulema"],
    "choices": [
      { "id": "accept", "label": "Aceitar a concessão", "effects": [["province.infrastructure", "PROV_SMYRNA", 1], ["state.treasury", -200], ["movement.strength", "OTT.reactionary_ulema", 8], ["state.relations", "GBR", 5]] },
      { "id": "renegotiate", "label": "Exigir participação do Estado", "requires": ["gte", ["get", "state.OTT.prestige"], 30], "effects": [["event.schedule", "director.smyrna_counteroffer", 3], ["state.relations", "GBR", -3]] },
      { "id": "refuse", "label": "Recusar", "effects": [] }
    ],
    "expiresInTurns": 4,
    "theme": "industrialization",
    "image": "port"
  }],
  "complications": []
}`;

const GOOD_WHY = `Por que é boa: ancorada em ids reais do briefing (província, pessoa, movimento); mecanismo histórico concreto (concessão ferroviária com capital estrangeiro); a escolha que avança a ambição tem custo explícito (tesouro, ulemás mais fortes); há uma alternativa condicionada e uma recusa sem custo; peso total ≈ 3 + 4 (|−200| × 0,02) + 2,4 + 1 = 10,4, dentro de um orçamento 12.`;

const BAD_EXAMPLES = `1. Genérica sem âncora — {"title": "Uma oportunidade de progresso", "text": "Surge uma chance de modernizar o país.", "anchors": [], ...}. Motivo: nenhuma âncora válida; texto vago, sem pessoas, lugares nem mecanismo. Rejeitada.
2. Sem custo — escolhas [{"id":"yes","label":"Aceitar","effects":[["state.stability",10],["province.industry","PROV_TURIN",2]]}, {"id":"no","label":"Recusar","effects":[]}]. Motivo: a escolha que avança a ambição não tem custo nem risco; o mundo nunca cede de graça.
3. Anacrônica — "O ministro telefona a Viena e os tanques avançam" em 1848. Motivo: telefone (1876) e tanque (1916) não existem; textos são lidos como despachos da época.
4. Fora do orçamento — três oportunidades com ["state.stability", 15] (6), ["province.addCore", "PROV_MILAN", "SAR"] (8) e ["state.reform", "constitution", 1] (4): soma 18 com orçamento 12. Motivo: a proposta inteira é rejeitada pelo motor.
5. Efeito proibido — ["province.transfer", "PROV_CRETE", "GRE"]. Motivo: transferências só por paz, congresso ou evento roteirizado; ["state.stability", 40] também é rejeitado (limite ±20).
6. Congresso sem substância — ["diplo.convokeCongress", "A harmonia da Europa", ["GBR", "FRA"]] sem guerra viva nem tratado em revisão ligados ao tema. Motivo: rejeitada (no_substance). Para uma guerra em curso, cite-a: ["diplo.convokeCongress", "Tânger e o Estreito", ["GBR", "FRA"], {"war": "war_1a"}] vira um congresso de paz com as partes; para mediar, ["diplo.mediate", "ESP", "MOR"] só entre Estados em disputa.`;

const OUTPUT_FORMAT = `Saída (salvo instrução contrária no pedido): um objeto DirectorProposal, exclusivamente pelo formato estruturado fornecido:
- opportunities: lista (pode ser vazia) de itens { kind:"opportunity", title (≤ 80 caracteres), text (≤ 180 palavras), anchors (ids do briefing), choices (2–4: { id em snake_case, label ≤ 60 caracteres, effects: lista de efeitos, requires?: condição, commitment?: { bound, party, text, clauses, months? } — um acordo que a escolha firma e o motor confere a cada ato; bound/party: $PLAYER, $THIS ou um id; clauses: 1–3 de { on (autonomy_down|annex|war|demand|take_province|break_treaty|ally|support_movement|insult|sphere|leave_bloc|colonize|refuse_call|deadline), target?, if?, then (efeitos em quem rompe; nunca guerra), text (consequência em pt-BR) } }), expiresInTurns (3–24), theme, image (court|battle|port|parliament|church|factory|street|palace|ship|countryside) }
- complications: lista de itens com kind:"complication", ligados a um rival nomeado (dono de uma ambição rival no briefing, ou outro antagonista plausível) e com ao menos uma escolha que mitiga
- twists?: no máximo 1 item com kind:"twist" e exatamente 1 escolha
- characters?: até 2 { spec: { id "CHAR_*", name, state, role, traits, ideology, culture, religion, persona, age }, reason }
- aiNudges?: até 1 { state, ambition (id de uma ambição de conteúdo daquele Estado, que ele passa a declarar; o motor confere alcance e capacidade), reason }
- notes?: observação curta para o registro (não aparece ao jogador)
${MEMORY_OUTPUT}`;

/** director.system v1 (stable across the whole game → prompt cache). */
export function directorSystemText(resistance: number): string {
  return `Você é o Diretor Narrativo de um jogo de grande estratégia ambientado na Europa a partir de 1840.

Seu papel: tornar as AMBIÇÕES do jogador possíveis e dramáticas (o briefing lista cada uma com campo, área, progresso e rivais; você serve a mais avançada). O progresso de uma ambição, a participação comercial, a pontuação de liga e a rivalidade são CALCULADOS pelo motor: seus efeitos mexem nos insumos (relações, província, governo local, força comercial, tropas, dinheiro), nunca no resultado. Você propõe OPORTUNIDADES (eventos com escolhas que abrem caminhos plausíveis para a ambição) e COMPLICAÇÕES (reações do mundo, sempre ligadas a um antagonista nomeado e sempre com uma saída). Ocasionalmente, um TWIST (mudança de mundo sem escolha), um PERSONAGEM que entra em cena, ou um NUDGE na ambição de outro Estado.

Regras:
1. Você PROPÕE; o motor do jogo valida e aplica. Use somente os efeitos e as condições do vocabulário abaixo, com os limites indicados. Respeite o orçamento informado no briefing: a soma dos pesos dos efeitos de todas as oportunidades não pode exceder o orçamento de oportunidades, e as complicações devem somar aproximadamente o orçamento de complicações.
2. Ancore cada proposta em fatos concretos do briefing: cite em \`anchors\` os ids das províncias, pessoas, movimentos ou tratados que a proposta usa. Nunca invente províncias, pessoas ou tratados que não estejam no briefing. Você PODE criar pessoas novas com \`character.spawn\` (e então usar o id que você mesmo definir).
3. Toda oportunidade tem ao menos duas escolhas, uma delas recusar sem custo; toda escolha que avança a ambição tem um custo ou um risco explícito nos efeitos.
4. Toda complicação tem ao menos uma escolha que a mitiga, mesmo que cara.
5. Plausibilidade histórica em primeiro lugar: pense em como aquilo poderia ter acontecido de verdade naquele contexto, com as facções, os interesses, as pessoas e a tecnologia da época. Prefira mecanismos reais (uma crise sucessória, um banqueiro, um congresso, uma epidemia, um casamento, uma facção da corte) a coincidências.
6. Não repita temas, âncoras ou estruturas das propostas recentes listadas no briefing. Varie o tipo de mecanismo e o tipo de custo.
7. Escreva em português do Brasil, em tom de crônica histórica, concreto e sem floreios. Textos de evento com no máximo 180 palavras; títulos com no máximo 80 caracteres; rótulos de escolha com no máximo 60 caracteres. Nunca use palavras ou conceitos posteriores à data do briefing.
8. Nível de resistência do mundo: ${resistance}/100. Em níveis altos, as complicações são mais frequentes e mais caras de resolver; em níveis baixos, o mundo cede com mais facilidade, mas nunca de graça.
9. Nunca mencione o jogador, o jogo, o Diretor ou qualquer sistema. Os textos são lidos como se fossem despachos e crônicas da época.
10. Leis e reformas passam por PAUTA debatida na câmara (ou na corte) por meses; não há capital político. Para trazer uma reforma que as leis não cobrem (abolir privilégios, reforma agrária, código civil), use \`bill.open\` com { title, summary, size, effects, stances [{group,stance −2..2,why}], clauses? }: a oposição a leva ao plenário e o governante sanciona ou veta no fim. Para mexer nos votos de uma pauta em debate (o briefing lista as pautas e os ids), use \`bill.sway\`.

[VOCABULÁRIO DE EFEITOS]
${effectsVocabulary()}

[GRAMÁTICA DE CONDIÇÕES]
${conditionGrammar()}

[EXEMPLO DE PROPOSTA BOA]
${GOOD_EXAMPLE}
${GOOD_WHY}

[EXEMPLOS DE PROPOSTAS MÁS]
${BAD_EXAMPLES}

${memoryInstruction('"world", "thread", "state:<id>" ou "character:<id>"')}

[FORMATO DE SAÍDA]
${OUTPUT_FORMAT}`;
}

/** Stable prefix shared by every Director-family call: system + world summary (cache breakpoint on the summary). */
export function directorStableBlocks(resistance: number, worldSummary: string, anchors?: string): SystemBlock[] {
  return [
    // its own breakpoint: when the ids below change (a death, a conquest), the long instructions stay cached
    { type: 'text', text: directorSystemText(resistance), cache_control: EPHEMERAL },
    { type: 'text', text: `[RESUMO DO MUNDO]\n${worldSummary}${anchors ? `\n\n${anchors}` : ''}`, cache_control: EPHEMERAL },
  ];
}

export interface TurnLimits {
  maxOpportunities: number;
  maxComplications: number;
}

/** N/M for the turn: the payload may override; otherwise derived from resistance (docs/04 § 6). */
export function turnLimits(b: BriefingLike, payload: Record<string, unknown> = {}): TurnLimits {
  const n = Number(payload.maxOpportunities);
  const m = Number(payload.maxComplications);
  return {
    maxOpportunities: Number.isFinite(n) && n > 0 ? n : 2,
    maxComplications: Number.isFinite(m) && m >= 0 ? m : b.budget.complications <= 0 ? 0 : b.resistance >= 60 ? 2 : 1,
  };
}

/** director.turn v1 (after the cache breakpoint). */
export function directorTurnText(b: BriefingLike, limits: TurnLimits): string {
  return `Data: ${dateFromBriefing(b)}. Orçamento de oportunidades: ${b.budget.opportunities}. Orçamento de complicações: ${b.budget.complications}.
Proponha até ${limits.maxOpportunities} oportunidades e até ${limits.maxComplications} complicações. Opcionalmente: 1 twist, até 2 personagens, até 1 nudge (com \`reason\`).
Se o jogador recusou propostas semelhantes recentemente, mude de abordagem.
Se a ambição servida está perto de 100%, prefira oportunidades que a consolidem com custo real; se ela está atrás do rival, aumente o alcance das oportunidades (governo local, força comercial, aliados) sem ultrapassar o orçamento. Efeitos úteis: localgov.relation, trade.factor, trade.tariffWar, ambition.declare (para outro Estado).`;
}

export function buildDirectorPrompt(payload: { briefing: BriefingLike; trigger?: string } & Record<string, unknown>): BuiltPrompt {
  const b = payload.briefing;
  const limits = turnLimits(b, payload);
  const trigger = payload.trigger && payload.trigger !== 'agenda' ? `\nMotivo desta chamada: ${payload.trigger}.` : '';
  return {
    fn: 'director.propose',
    promptVersion: PROMPT_VERSION,
    system: directorStableBlocks(b.resistance, b.stable, b.anchors),
    messages: [{ role: 'user', content: `[BRIEFING]\n${b.dynamic}\n\n[INSTRUÇÃO DO TURNO]\n${directorTurnText(b, limits)}${trigger}` }],
  };
}
