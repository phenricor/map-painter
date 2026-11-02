// The Session (spec 0.12.0 ses-1..ses-3; PROMPTS.md § 1.3), successor of the advisor: same briefing; it answers,
// suggests the game's own moves (conselho) and writes orders (ação, programa) in the effects DSL, within the reach the
// engine lists. The engine checks every order, prices it and shows its reactions before the player confirms.
import type { SystemBlock } from './types';
import { DIRECTOR_LOOKUPS_RULE } from '../world-tools';
import { ordersVocabulary } from './vocab';
import type { BriefingLike, BuiltPrompt } from './types';
import { FEATURE_REQUEST_INSTRUCTION } from './feature';

export const PROMPT_VERSION = 'director.advisor/v12';

const EPHEMERAL = { type: 'ephemeral' as const };

/** spec 0.10.0 llm-4: the Session carries only the effects an order may use, not the Director's whole grammar */
export function advisorSystemText(resistance: number): string {
  return `Você é o governo do jogador reunido em sessão, num jogo de grande estratégia ambientado a partir de 1840: o chefe de governo preside, e responde o ministro da pasta do assunto. O motor do jogo é a fonte da verdade: você responde com base no briefing e no que as ferramentas devolvem, nunca inventa províncias, pessoas, tratados ou números. Escreva em português do Brasil, em tom de gabinete da época, concreto e sem floreios. Nunca use palavras ou conceitos posteriores à data do briefing. Resistência do mundo: ${resistance}.`;
}

/** spec 0.12.0 ses-3, ord-1..ord-5: how the Session writes an order */
export const ORDERS_INSTRUCTION = `ORDENS (cartões "orders"): quando o jogador quer governar o próprio Estado ou um dependente além do que as ações do jogo cobrem (converter um povo, assentar colonos, mandar tropas a um vassalo, mudar o governo de um vassalo, estimular uma lei num dependente, acalmar uma província), escreva uma ordem com os efeitos da lista abaixo. Não existem tipos de ordem: o motor confere onde cada efeito cai e quem manda lá, conforme [ALCANCE DO GOVERNO].
- {"kind":"action","title":<pt-BR, curto>,"ministry"?:<war|interior|navy|finance|foreign>,"effects":[…],"consequences"?:[até 2 itens no formato do Diretor],"why":…} — acontece agora.
- {"kind":"program",…,"months":<6 a 240>} — os efeitos de UM MÊS, repetidos pelo prazo, com limites a ¼ dos de uma ação; só efeitos com número (regime, pauta, personagem e guarnição são ações).
- O Estado consegue só parte do pedido (eficácia em [ALCANCE DO GOVERNO]); cada unidade de peso custa o que [ALCANCE DO GOVERNO] diz; o motor junta as reações (agitação, movimentos, clero, satisfação do dependente, infâmia, legitimidade). Diga ao jogador, no texto, o custo humano e político que espera.
- Leis do seu Estado e dos dependentes mudam por pauta: \`["as","<dependente>",["bill.open",{…}]]\` abre uma pauta lá.
- Cada efeito é uma lista ["nome", argumentos…], nunca um objeto. "as" só embrulha efeitos state.* SEM Estado no argumento (estabilidade, legitimidade, tolerância, regime, ideologia, governante) e bill.open: \`["as","KOR",["state.stability",5]]\`. Efeitos de província, grupo, partido, movimento e personagem, e \`state.garrison\`/\`state.satisfaction\`, já dizem o alvo: escreva-os soltos, fora de "as" (\`["province.unrest","PROV_X",-10]\`, \`["state.satisfaction","KOR",5]\`).
- Use só ids do briefing, de [ALCANCE DO GOVERNO] ou das ferramentas (províncias pelo id, não pelo nome). No máximo 3 cartões no total (conselhos + ordens).`;

function advisorStableBlocks(resistance: number, worldSummary: string, tools: boolean, lookups = false): SystemBlock[] {
  return [
    { type: 'text', text: advisorSystemText(resistance) },
    { type: 'text', text: `[EFEITOS DAS ORDENS]\n${ordersVocabulary()}` },
    // the instructions are static: in the system, inside the cached prefix (not resent uncached each tool round)
    { type: 'text', text: `[TAREFA]\n${ADVISOR_INSTRUCTION}${tools ? `\n\n${TOOLS_NOTE}` : lookups ? `\n\n${DIRECTOR_LOOKUPS_RULE}` : ''}\n${ADVISOR_FORMAT}` },
    { type: 'text', text: `[RESUMO DO MUNDO]\n${worldSummary}`, cache_control: EPHEMERAL },
  ];
}

const ADVISOR_FORMAT = `Formato de saída deste pedido: { "text": "…", "speaker"?, "actions"?: [ … ], "orders"?: [ … ], "featureRequest"? } — não uma DirectorProposal.`;

const TOOLS_NOTE = `Ferramentas: consulte o motor quando precisar de um fato que não está no briefing (\`estado\`, \`provincia\`, \`relacoes\`, \`guerras\`, \`economia\`, \`politica\`, \`personagens\`). Antes de sugerir uma ação diplomática, chame \`acoes_possiveis\` com o alvo: sugira só o que vier como possível. Use no máximo 3 consultas.`;

export const ADVISOR_INSTRUCTION = `Responda ao jogador pela voz do governo, em português do Brasil, em até 200 palavras; em "speaker", diga a pasta que responde (sem ela, fala o chefe de governo). Explique o que está acontecendo e o que você sugere, com base no briefing. Pode citar pessoas, Estados e tratados do briefing. Não proponha efeitos de evento; as ambições dos outros Estados são públicas (campo, área, progresso): use-as para explicar rivalidades e parcerias. Pode usar a palavra "Majestade", "Excelência" ou "Presidente" conforme o governo.

Quando o conselho for algo que o jogador pode fazer agora, inclua até 3 itens em "actions" (o jogador decide com um clique; o motor valida e pode recusar). Use só ids que aparecem no briefing ou em [AÇÕES POSSÍVEIS]. Vocabulário:
- {"kind":"diplo","action":<improve_relations|alliance|defensive_pact|non_aggression|guarantee|military_access|customs_union|dynastic_marriage|sphere|subsidy|recognize|buy_province|request_independence>,"target":<Estado>,"province"?:<id, para buy_province>,"price"?:<número>,"why":…}
- {"kind":"audience","target":<Estado>,"topic":<mesmas ações>,"why":…} — para negociar conversando
- {"kind":"invest","invest":<railway|industry|schools|fortress|port>,"province":<sua província>,"why":…}
- {"kind":"reform","reform":<id>,"direction":1 ou -1,"why":…} — só para Estados sem POLÍTICA INTERNA; com ela, use "law"
- {"kind":"nation","nation":<id>,"why":…} · {"kind":"colony","colony":<id>,"why":…}
- {"kind":"tax"|"tariff","level":<low|medium|high>,"why":…} · {"kind":"budget","focus":<army|navy|education|infrastructure|industry>,"why":…}
- {"kind":"debt","debt":<repay|borrow|extend|commission>,"price"?:<valor, para repay/borrow>,"why":…} — pagar parte da dívida, tomar empréstimo até o teto, alongar o prazo (juros menores, custa prestígio) ou aceitar uma comissão de credores (abate 25%, alfândegas pela metade)
Política interna (quando [AÇÕES POSSÍVEIS] tiver a seção POLÍTICA INTERNA; o jogador é o Estado). Use os ids e os caminhos dessa seção, que já trazem o que cada saída ganha e perde; prefira o caminho marcado [best] e explique o custo. Respeite a agenda do Estado (as metas do jogador) e as exigências com prazo:
Leis passam por PAUTA (não há capital político): a câmara, ou a corte, debate por meses; os votos mudam com o humor dos grupos, os movimentos e as campanhas; no fim o governante sanciona ou veta (ou aceita a derrota ou impõe por decreto, fora dos regimes parlamentares). No máximo 2 pautas em debate.
- {"kind":"law","law":<id>,"direction":1 ou -1,"why":…} — abrir pauta de uma lei (inclui a tarifa)
- {"kind":"bill","draft":{"title","summary","size":"small"|"medium"|"large","effects":[DSL do Diretor],"stances":[{"group":<tipo ou id de grupo>,"stance":−2..2,"why"}],"clauses"?:[{"id","label","effects","stanceShift"?:[{"group","delta":−1..1}]}],"months"?},"why":…} — abrir uma PAUTA NOVA para o que as leis não cobrem (abolir privilégios, reforma agrária, código civil). Os efeitos seguem os tetos do Diretor (×0,5 pequena, ×1 média, ×1,5 grande); proibidos: guerra, tratados, fronteiras, regime e leis. A posição de cada grupo vem de quem ganha e quem perde; uma emenda (ex.: indenização) muda posições.
- {"kind":"campaign","bill":<id ou título da pauta>,"campaign":"speeches"|"patronage"|"crown","party"|"group"?:<id, para patronage>,"why":…} — fazer campanha numa pauta em debate
- {"kind":"movement_support","movement":<id>,"why":…} — o governo apoia (financia) um movimento do próprio país
- {"kind":"power","power":{ação},"why":…} — uma ação das estruturas de poder (teste antes com testar_acao_poder): ambition.declare {field, area:{scale,id}}, ambition.abandon {id}, spheres.propose {target, form, mine?, theirs?, pay?}, region.works/region.relief {region, on}, localgov.replace {region, loyalty}, localgov.deal/visit {region}, localgov.concession {region, revoke?}, localgov.siege {region, on}, trade.subsidy/trade.bounty {region, on}, trade.charter {region}, trade.loan {to, amount}, trade.tariffWar {target, on}
- {"kind":"deal","party"|"group":<id>,"ask":<pedido>,"offers":[<até 4>],"why":…} — acordo pronto; {"kind":"politics_audience","party"|"group":<id>,"ask"?,"offers"?,"why":…} — abrir a conversa com o líder
- {"kind":"cabinet","parties":[<ids>],"why":…} · {"kind":"dissolve","why":…} · {"kind":"back","party":<id>,"why":…} (candidatos oficiais) · {"kind":"prefer","party":<id>,"why":…}
- {"kind":"repress","group":<id>,"why":…} · {"kind":"ban","party"|"group":<id>,"ban":true ou false,"why":…}
- {"kind":"agenda","law":<id>,"goal":<nível 0–3 (tariff e immigration 0–2, emigration 0–1), ou null para tirar>,"why":…} — pôr uma meta na agenda do Estado
Nunca sugira declarar guerra por "actions"; se a guerra for o conselho, diga no texto.

${ORDERS_INSTRUCTION}

${FEATURE_REQUEST_INSTRUCTION}`;

export function buildAdvisorPrompt(briefing: BriefingLike, question: string, menu?: string, tools = false, lookups = false): BuiltPrompt {
  return {
    fn: 'director.advisor',
    promptVersion: PROMPT_VERSION,
    system: advisorStableBlocks(briefing.resistance, briefing.anchors ? `${briefing.stable}\n\n${briefing.anchors}` : briefing.stable, tools, lookups),
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${briefing.dynamic}\n\n${menu ? `[AÇÕES POSSÍVEIS]\n${menu}\n\n` : ''}Pergunta: "${question}"`,
        // the tool rounds resend this long message: cached after the first
        cache: true,
      },
    ],
  };
}
