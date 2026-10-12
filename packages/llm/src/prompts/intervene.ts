// Conversational intervention (PROMPTS.md § 1.5): the player asks in words; the Director proposes either a
// decree (editor operations) or a nudge (capped effects), with narration and up to 2 consequences.
// The engine previews and validates every item; the player confirms. Nothing here is applied directly.
import { directorStableBlocks } from './director';
import type { BriefingLike, BuiltPrompt } from './types';
import { FEATURE_REQUEST_INSTRUCTION } from './feature';

export const PROMPT_VERSION = 'director.intervene/v11';

export type InterventionTurn = { who: 'player' | 'director'; text: string };

const DECREE = `MODO DECRETO: o pedido acontece agora. Use "ops" (vocabulário fechado do editor) e deixe "effects" vazio.
Operações: transfer_province {province,to,controller?} · state_religion {state,religion} · province_religion {province,religion,share 0–1} · province_culture {province,culture,share} · government {state,government} · ideology {state,ideology} · set_ruler {state,character?|name?,traits?} · create_state {id 3 letras maiúsculas novo,name,color "#rrggbb",provinces,culture,religion,government,rulerName} · dissolve_state {state,to} · treaty_add {type,members,name?} (name: nome próprio do tratado ou bloco, até 60 caracteres) · treaty_rename {id,name} · treaty_remove {id} (desfazer vassalagem ou união pessoal encerra o vínculo) · treaty_leave {id,state} (um membro sai; o tratado segue com os outros) · independence {state} (encerra a suserania, mesmo sem tratado listado) · relations {a,b,value −100–100} (fixa as relações; para romper relações use um valor baixo) · numbers {state,field (treasury|debt|stability|legitimacy|prestige|infamy|armySize|armyQuality|navyShips|techIndustry|techMilitary|techNaval|techAdmin),value} · kill_character {character} · character_trait {character,trait,add} · force_peace {war} · concert_cohesion {area (europe|asia|north_america|south_america|africa|oceania), value 0–100} · force_event {eventId,target?} · advance_era {area?} · reform {state,reform,level 0–3 (immigration 0–2, emigration 0–1)} · movement_strength {movement,strength 0–100} · movement_create {state,kind,goal,culture?,strength}.
Blocos (império, pacto, liga comercial; "bloc" é o id do bloco em [IDS] ou o seu nome): bloc_create {kind (empire|pact|league),identity? (military|ideological|religious, só pacto),leader,members,name} · bloc_dissolve {bloc} · bloc_join {bloc,state,rung? (sphere|dominion|protected|protectorate|vassal, só império)} · bloc_leave {bloc,state} · bloc_rename {bloc,name} · bloc_leader {bloc,state (um membro; não vale para império)} · bloc_rung {bloc,state,rung} (o degrau de um súdito no império) · bloc_cohesion {bloc,value 0–100} (pacto e liga) · bloc_agenda {bloc,stance (expand|consolidate|defend|contain),targets?,rivals?,why} · release_dominion {nation,from,rung,tribute? 0–0.5} (um povo com Estado possível ganha Estado próprio no império de "from"; ex.: as Filipinas como domínio da Espanha). Um Estado está em no máximo um bloco de cada tipo: entrar num pacto o tira do pacto anterior. Esfera só para grande potência. Prefira estas operações a treaty_add para blocos.
Compromissos (acordos que o motor guarda e confere a cada ato): commitment_add {bound (quem se compromete),party (com quem),text (em pt-BR, no infinitivo: "Não reduzir a autonomia do Canadá"),months? (6–360),clauses: 1–3 de {on (autonomy_down|annex|war|demand|take_province|break_treaty|ally|support_movement|insult|sphere|leave_bloc|colonize|refuse_call|deadline),target? (padrão: party; em colonize, uma região),if? (condição; $THIS = bound, $FROM = party, $TARGET = alvo do ato),then (efeitos aplicados a quem rompe; nunca diplo.declareWar),text (a consequência em pt-BR),breaks? (false: incentivo que não rompe)}} · commitment_remove {id} (id ou texto, em [COMPROMISSOS]). Use quando o pedido for "que X não possa fazer Y sem pagar o preço".
Política interna (poder total; ids de grupos e partidos em [IDS]): law {state,law (reforma ou "tariff"),level} · group_set {state,group,name?,clout? 0–100,approval? −100–100,ideals? {lei: nível},banned?,declining?,leaderName?} · group_create {state,type (landed|clergy|military|capital|industry|intelligentsia|peasantry|workers),name,clout,approval?,ideals?,leaderName?} · group_remove {state,group} · party_set {state,party,name?,short?,ideology?,color?,base? {tipo: 0–1},trust?,banned?,leaderName?} · party_create {state,name,short?,ideology,base,color?,leaderName?,seats?} · party_remove {state,party} · seats {state,seats {partido: cadeiras}} (soma vira 100) · cabinet {state,parties} · election {state} · bill_open {state, law+dir (uma lei um nível) OU draft (pauta livre: {title,summary,size small|medium|large,effects [DSL do Diretor],stances [{group (tipo ou id),stance −2..2,why}],clauses? [{id,label,effects,stanceShift? [{group,delta −1..1}]}],months?}), government? (false = pauta da oposição)} · bill_sway {state,bill (id ou título, ou "*"),voter (partido ou grupo),value −20..20} · bill_close {state,bill,vote? (true: vota no fim do mês; sem: tira de pauta)} · demand {state,by?,law?,dir?,months?} (sem law retira a exigência) · pledge {state,by,law ou "war",dir,months}.
Reformas internas que mexem com grupos (abolir privilégios ou domínios feudais, reforma agrária, código civil, separar Igreja e Estado) viram PAUTA: use bill_open com draft. A câmara (ou a corte) debate, os votos se movem, e o jogador sanciona no fim; não há capital político. Decrete direto (law, group_set) só se o jogador pedir para passar por cima de tudo.
No máximo 10 operações; faça só o que o pedido exige. Romper com o suserano pede independence (ou treaty_remove da vassalagem) e, se o pedido falar em relações, relations.
No texto para o jogador (reply e narration), nunca escreva ids internos (de tratados, movimentos, personagens, guerras ou Estados): use os nomes.`;

const NUDGE = `MODO EMPURRÃO (padrão): não decrete o resultado; crie as condições para que ele possa acontecer, e o mundo decide. Use "effects" (a mesma DSL de efeitos das propostas do Diretor, com os mesmos tetos; efeitos "state.*" sobre outro Estado vão dentro de ["as", ESTADO, efeito]; movimentos, províncias e personagens são citados pelo id, sem "as") e deixe "ops" vazio. Bons empurrões: movimento novo ou mais forte, inquietação em províncias, relações, estabilidade, legitimidade, um personagem novo, um evento agendado; na política interna, group.transform/group.split/group.clout/group.approval, party.found/party.trust e state.law. No máximo 8 efeitos.
Exceção: uma reforma interna pedida pelo jogador (abolir privilégios ou domínios feudais, reforma agrária, código civil) vira PAUTA mesmo neste modo: use "ops" com UMA operação bill_open {state, draft {title,summary,size,effects,stances,clauses?}}; o debate decide.`;

export function interventionInstruction(mode: 'decree' | 'nudge'): string {
  return `O jogador usa a Intervenção: pede, em palavras, uma mudança no mundo. Você é o Diretor Narrativo e traduz o pedido em uma proposta que o motor vai validar e mostrar ao jogador antes de aplicar.
${mode === 'decree' ? DECREE : NUDGE}
Sempre:
- "reply": em português do Brasil, até 120 palavras, diga o que a proposta faz (ou por que algo não cabe). Fale com o jogador como um cronista prestativo.
- Se o pedido for ambíguo a ponto de mudar a proposta (qual província, qual Estado, quão forte), faça UMA pergunta em "reply", com "question": true e as listas vazias.
- "narration": como isso aconteceu (decreto) ou o que está em movimento (empurrão), em tom de crônica da época, até 120 palavras; sem anacronismos.
- "consequences": até 2 reações plausíveis do mundo, no formato de item da DirectorProposal (kind "complication" ou "opportunity", título, texto, âncoras, 2–4 escolhas com efeitos; uma escolha que mitigue). O jogador confirma cada uma.
- "memory": até 3 notas para a memória da campanha, se algo deve ser lembrado.
- Use só ids que aparecem em [IDS] ou no briefing. Nunca declare guerra ao jogador.
- Se o pedido exigir algo que nem o decreto nem o empurrão conseguem expressar, diga isso em "reply" e:
${FEATURE_REQUEST_INSTRUCTION}`;
}

/** spec 0.10.0 llm-4: with engine tools, the [IDS] menu goes in short and the rest comes on demand */
// spec 0.12.3 nom-3: at 4000 the list of states alone filled the window, and no province reached the model
const MENU_WITH_TOOLS = 16000;
const TOOLS_NOTE = `Ferramentas: o [IDS] acima vem resumido. Para achar o id de um Estado, província ou personagem que não está nele, use \`estado\`, \`provincia\` ou \`personagens\`; para ver todas as províncias de um Estado (dividir, ceder, criar Estados), use \`provincias\`, por cultura ou região. Antes de responder, confira os efeitos com \`validar_efeitos\` e corrija o que o motor recusar. Use no máximo 4 consultas.`;

export function buildInterventionPrompt(input: { briefing: BriefingLike; menu: string; mode: 'decree' | 'nudge'; request: string; history?: InterventionTurn[]; tools?: boolean }): BuiltPrompt {
  const b = input.briefing;
  const convo = (input.history ?? []).slice(-6).map((t) => `${t.who === 'player' ? 'Jogador' : 'Diretor'}: ${t.text}`).join('\n');
  return {
    fn: 'director.intervene',
    promptVersion: PROMPT_VERSION,
    system: directorStableBlocks(b.resistance, b.stable),
    messages: [
      {
        role: 'user',
        content: `[BRIEFING]\n${b.dynamic}\n\n[IDS]\n${input.tools && input.menu.length > MENU_WITH_TOOLS ? `${input.menu.slice(0, MENU_WITH_TOOLS)}\n… (resumido: consulte as ferramentas)` : input.menu}\n\n[TAREFA]\n${interventionInstruction(input.mode)}${input.tools ? `\n${TOOLS_NOTE}` : ''}\nFormato de saída: { "reply", "question", "ops", "effects", "narration", "consequences", "memory"?, "featureRequest"? }.\n\n${convo ? `[CONVERSA ATÉ AGORA]\n${convo}\n\n` : ''}Pedido do jogador: "${input.request}"`,
      },
    ],
  };
}
