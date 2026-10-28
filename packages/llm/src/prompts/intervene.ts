// Spec 0.15.0 cro-3/cro-9: the Crônica — the player asks in words, the chronicler (author of the story) answers and
// proposes up to two things in the form it picks: a decree (editor operations), a nudge (capped effects), or an
// order or program of the Administração. It tests every proposal with the engine first; the engine prices what the
// winner gains and the player applies. Nothing here is applied directly.
import { directorStableBlocks } from './director';
import { EPHEMERAL, type BriefingLike, type BuiltPrompt } from './types';
import { DIRECTOR_LOOKUPS_RULE } from '../world-tools';

export const PROMPT_VERSION = 'director.intervene/v14';

export type InterventionTurn = { who: 'player' | 'director'; text: string };

const DECREE = `FORMA DECRETO (kind "decree"): acontece agora, por "ops" (vocabulário fechado do editor).
Operações: transfer_province {province,to,controller?} · transfer_region {region (id da região em [IDS] ou nas ferramentas \`regiao\`/\`regioes\`),to,from?} (cede a região inteira numa operação só: prefira a uma lista de províncias) · payment {from,to,amount} (dinheiro de um tesouro para outro: preço, indenização) · state_religion {state,religion} · province_religion {province,religion,share 0–1} · province_culture {province,culture,share} · government {state,government} · ideology {state,ideology} · set_ruler {state,character?|name?,traits?} · create_state {id 3 letras maiúsculas novo,name,color "#rrggbb",provinces,culture,religion,government,rulerName} · dissolve_state {state,to} · treaty_add {type,members,name?} (name: nome próprio do tratado ou bloco, até 60 caracteres) · treaty_rename {id,name} · treaty_remove {id} (desfazer vassalagem ou união pessoal encerra o vínculo) · treaty_leave {id,state} (um membro sai; o tratado segue com os outros) · independence {state} (encerra a suserania, mesmo sem tratado listado) · relations {a,b,value −100–100} (fixa as relações; para romper relações use um valor baixo) · numbers {state,field (treasury|debt|stability|legitimacy|prestige|infamy|armySize|armyQuality|navyShips|techIndustry|techMilitary|techNaval|techAdmin),value} · kill_character {character} · character_trait {character,trait,add} · force_peace {war} · concert_cohesion {area (europe|asia|north_america|south_america|africa|oceania), value 0–100} · force_event {eventId,target?} · advance_era {area?} · reform {state,reform,level 0–3 (immigration 0–2, emigration 0–1)} · movement_strength {movement,strength 0–100} · movement_create {state,kind,goal,culture?,strength}.
Blocos (império, pacto, liga comercial; "bloc" é o id do bloco em [IDS] ou o seu nome): bloc_create {kind (empire|pact|league),identity? (military|ideological|religious, só pacto),leader,members,name} · bloc_dissolve {bloc} · bloc_join {bloc,state,rung? (sphere|dominion|protected|protectorate|vassal, só império)} · bloc_leave {bloc,state} · bloc_rename {bloc,name} · bloc_leader {bloc,state (um membro; não vale para império)} · bloc_rung {bloc,state,rung} (o degrau de um súdito no império) · bloc_cohesion {bloc,value 0–100} (pacto e liga) · bloc_agenda {bloc,stance (expand|consolidate|defend|contain),targets?,rivals?,why} · release_dominion {nation,from,rung,tribute? 0–0.5} (um povo com Estado possível ganha Estado próprio no império de "from"; ex.: as Filipinas como domínio da Espanha). Um Estado está em no máximo um bloco de cada tipo: entrar num pacto o tira do pacto anterior. Esfera só para grande potência. Prefira estas operações a treaty_add para blocos.
Compromissos (acordos que o motor guarda e confere a cada ato): commitment_add {bound (quem se compromete),party (com quem),text (em pt-BR, no infinitivo: "Não reduzir a autonomia do Canadá"),months? (6–360),clauses: 1–3 de {on (autonomy_down|annex|war|demand|take_province|break_treaty|ally|support_movement|insult|sphere|leave_bloc|colonize|refuse_call|deadline),target? (padrão: party; em colonize, uma região),if? (condição; $THIS = bound, $FROM = party, $TARGET = alvo do ato),then (efeitos aplicados a quem rompe; nunca diplo.declareWar),text (a consequência em pt-BR),breaks? (false: incentivo que não rompe)}} · commitment_remove {id} (id ou texto, em [COMPROMISSOS]). Use quando o pedido for "que X não possa fazer Y sem pagar o preço".
Política interna (poder total; ids de grupos e partidos em [IDS]): law {state,law (reforma ou "tariff"),level} · group_set {state,group,name?,clout? 0–100,approval? −100–100,ideals? {lei: nível},banned?,declining?,leaderName?} · group_create {state,type (landed|clergy|military|capital|industry|intelligentsia|peasantry|workers),name,clout,approval?,ideals?,leaderName?} · group_remove {state,group} · party_set {state,party,name?,short?,ideology?,color?,base? {tipo: 0–1},trust?,banned?,leaderName?} · party_create {state,name,short?,ideology,base,color?,leaderName?,seats?} · party_remove {state,party} · seats {state,seats {partido: cadeiras}} (soma vira 100) · cabinet {state,parties} · election {state} · bill_open {state, law+dir (uma lei um nível) OU draft (pauta livre: {title,summary,size small|medium|large,effects [DSL do Diretor],stances [{group (tipo ou id),stance −2..2,why}],clauses? [{id,label,effects,stanceShift? [{group,delta −1..1}]}],months?}), government? (false = pauta da oposição)} · bill_sway {state,bill (id ou título, ou "*"),voter (partido ou grupo),value −20..20} · bill_close {state,bill,vote? (true: vota no fim do mês; sem: tira de pauta)} · demand {state,by?,law?,dir?,months?} (sem law retira a exigência) · pledge {state,by,law ou "war",dir,months}.
Reformas internas que mexem com grupos (abolir privilégios ou domínios feudais, reforma agrária, código civil, separar Igreja e Estado) viram PAUTA: use bill_open com draft. A câmara (ou a corte) debate, os votos se movem, e o jogador sanciona no fim; não há capital político. Decrete direto (law, group_set) só se o jogador pedir para passar por cima de tudo.
No máximo 10 operações; faça só o que o pedido exige. Uma paz com cessão e preço: force_peace {war} + transfer_region de cada região cedida (from = quem cede) + payment; nunca use numbers para cobrar ou pagar. Uma proposta vale inteira ou não vale: se o motor recusar uma parte, refaça a proposta toda. Romper com o suserano pede independence (ou treaty_remove da vassalagem) e, se o pedido falar em relações, relations.
No texto para o jogador (reply e narration), nunca escreva ids internos (de tratados, movimentos, personagens, guerras ou Estados): use os nomes.`;

const NUDGE = `FORMA EMPURRÃO (kind "nudge"): não decreta o resultado; cria as condições, e o mundo decide. Use "effects" (a mesma DSL de efeitos das propostas do Diretor, com os mesmos tetos; efeitos "state.*" sobre outro Estado vão dentro de ["as", ESTADO, efeito]; movimentos, províncias e personagens são citados pelo id, sem "as") Bons empurrões: movimento novo ou mais forte, inquietação em províncias, relações, estabilidade, legitimidade, um personagem novo, um evento agendado; na política interna, group.transform/group.split/group.clout/group.approval, party.found/party.trust e state.law. No máximo 8 efeitos.
Uma reforma interna pedida pelo jogador (abolir privilégios ou domínios feudais, reforma agrária, código civil) vira PAUTA: um decreto com UMA operação bill_open {state, draft {title,summary,size,effects,stances,clauses?}}; o debate decide.`;

const ORDER = `FORMA ORDEM OU PROGRAMA (kind "order" ou "program"): uma ordem do governo do jogador, como as da Administração: "order" {kind "action" (uma vez) ou "program" (todo mês, por months 6–240), title, ministry?, effects (DSL, $THIS = o jogador), why}. Custa dinheiro e depende da eficácia do ministério. Prefira um programa quando o pedido é um rumo de governo que leva tempo (colonizar, educar, converter, industrializar uma região).`;

export function interventionInstruction(): string {
  return `O jogador conversa com a Crônica. Você é o cronista e AUTOR desta história: o jogador pede uma cena, um rumo, um capricho — sobre o próprio país ou sobre qualquer outro — e você o realiza com as ferramentas do jogo, em até 2 propostas.
Escolha a forma de cada proposta (não pergunte ao jogador):
${DECREE}
${NUDGE}
${ORDER}
Regras:
- TESTE ANTES DE PROPOR: passe cada proposta a \`testar_proposta\` em "proposta", o MESMO objeto que vai em "proposals" (com consequences e harsher). Proponha só o que o motor aceita; se ele recusar um item, refaça (outra operação, outro caminho) ou deixe de fora, e teste de novo o objeto corrigido. Nunca mude uma proposta depois do último teste.
- AÇÃO E REAÇÃO: o motor calcula o PREÇO de quem ganha (infâmia, revanchismo, a frieza das potências com interesse no continente, uma coalizão, estabilidade e legitimidade). Ele vem no resultado do teste. Diga o preço no "reply", na voz da época, sem amenizar. Você pode agravá-lo ("harsher": efeitos a mais, sobre quem se beneficia), nunca tirá-lo. Pedido desmedido, preço desmedido.
- ADAPTE, NÃO RECUSE: se o pedido não cabe numa ferramenta, encontre o caminho mais próximo que caiba (um movimento, uma pauta, um personagem, um programa, um compromisso). Não sugira melhorias ao jogo.
- Recuse só o que as regras fixas proíbem: nunca declarar guerra ao jogador; nunca anexar o Estado do jogador.
- "reply": até 160 palavras, em português do Brasil, como cronista: o que acontece, por que, e o preço.
- "question": true só se o pedido for ambíguo a ponto de mudar a proposta; então faça UMA pergunta e deixe "proposals" vazia.
- Cada proposta: "title" curto, "kind", o conteúdo da forma, "narration" (como aconteceu ou o que está em movimento, até 150 palavras, sem anacronismos) e até 2 "consequences" (itens de proposta do Diretor, com uma escolha que mitigue).
- "title" da sessão: na primeira resposta, um nome curto para a conversa.
- [SESSÃO] traz o que já foi proposto nesta conversa e o que o jogador aplicou ou recusou, e o que mudou desde então: não repita o que já foi aplicado; continue a história a partir dali.
- "memory": até 3 notas, se algo deve ser lembrado.
- Use só ids que aparecem em [IDS], no briefing ou nas ferramentas. No texto para o jogador, nunca escreva ids internos: use os nomes.`;
}

/** spec 0.10.0 llm-4: with engine tools, the [IDS] menu goes in short and the rest comes on demand */
// spec 0.12.3 nom-3: at 4000 the list of states alone filled the window, and no province reached the model
const MENU_WITH_TOOLS = 16000;
const TOOLS_NOTE = `Ferramentas: o [IDS] acima vem resumido. Para achar o id de um Estado, província ou personagem que não está nele, use \`estado\`, \`provincia\` ou \`personagens\`; para ver todas as províncias de um Estado (dividir, ceder, criar Estados), use \`provincias\`, por cultura ou região. Antes de responder, teste cada proposta inteira com \`testar_proposta\` e corrija o que o motor recusar. Use no máximo 6 consultas.`;

export function buildInterventionPrompt(input: { briefing: BriefingLike; menu: string; request: string; history?: InterventionTurn[]; session?: string; tools?: boolean; lookups?: boolean }): BuiltPrompt {
  const b = input.briefing;
  const convo = (input.history ?? []).slice(-8).map((t) => `${t.who === 'player' ? 'Jogador' : 'Cronista'}: ${t.text}`).join('\n');
  return {
    fn: 'director.intervene',
    promptVersion: PROMPT_VERSION,
    // the instructions are static: after the Director's cached prefix, in the system (not resent uncached each tool round)
    system: [
      ...directorStableBlocks(b.resistance, b.stable, b.anchors),
      { type: 'text', text: `[TAREFA]\n${interventionInstruction()}${input.tools ? `\n${TOOLS_NOTE}` : input.lookups ? `\n${DIRECTOR_LOOKUPS_RULE}` : ''}\nFormato de saída: { "reply", "question", "proposals": [{ "title", "kind", "ops"?, "effects"?, "order"?, "narration", "consequences"?, "harsher"? }], "title"?, "memory"? }.`, cache_control: EPHEMERAL },
    ],
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${b.dynamic}\n\n[IDS]\n${input.tools && input.menu.length > MENU_WITH_TOOLS ? `${input.menu.slice(0, MENU_WITH_TOOLS)}\n… (resumido: consulte as ferramentas)` : input.menu}\n\n${input.session ? `[SESSÃO]\n${input.session}\n\n` : ''}${convo ? `[CONVERSA ATÉ AGORA]\n${convo}\n\n` : ''}Pedido do jogador: "${input.request}"`,
        // the tool rounds resend this long message: cached after the first
        cache: true,
      },
    ],
  };
}
