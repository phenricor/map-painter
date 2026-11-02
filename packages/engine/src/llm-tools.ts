// Spec 0.10.0 llm-2: one registry of tools the LLM calls on demand, instead of carrying the whole world in the
// prompt. Read tools answer compact JSON about one domain; control tools check a proposal against the engine
// (they never apply anything: the LLM proposes, the engine validates and applies). The loop runs in the client,
// next to the engine (llm-3). A coverage test (llm-tools-0100.test.ts) requires every system to be reachable
// from at least one read tool, so a new system without a tool breaks the build.
import { runningCauses } from './systems/review';
import { reviewView } from './views-review';
import { callCandidates, callWill } from './systems/allies';
import { abroadOf, courtFamily, esteemParts, esteemWord, relationLabel, spouseOf, tieBetween } from './systems/court';
import { testProposal } from './systems/story';
import { checkOrder } from './systems/orders';
import { checkTerm, evaluateDraft, possibleTerms } from './systems/peaceTalks';
import { colonialHoldings, holdingUnrest, ruleOf } from './systems/colonial';
import { gdpGrowth, gdpMoney, gdpPerHeadMoney, stateGdp } from './systems/gdp';
import { CLAUSE_PT, visibleClauses } from './systems/treaties';
import { opinionOf, opinionWeight } from './systems/opinion';
import { rivalledBy, rivalsOf } from './systems/rivals';
import type { GameState, PeaceTerm, PlayerAction, StateId } from '@mp/shared';
import { CONDITIONS, EFFECTS, formatDatePt, sortedIds } from '@mp/shared';
import { Ctx } from './ctx';
import { compileCondition, compileEffects, dslErrorPt, DslError } from './rules/compile';
import { worldIndex } from './director/validate';
import { GOVERNMENT_PT, TREATY_PT } from './rules/describe';
import { interestsOf, isSubregion, regionOf, subregionName, subregionOf, subregionProvinces, subregionsOf } from './systems/regions';
import { prestigeRanking, powerScore } from './systems/rank';
import { computeRanks, RANK_CATS } from './systems/rankings';
import { countBill, projectBill } from './systems/bills';
import { COMMON_NAMES } from './stateNames';
import { programLines } from './systems/orders';
import { ambitionTable, ambitionsOf, bandOf, freeCapacity, rivalAmbitions } from './systems/ambitions';
import { latestTables } from './systems/league';
import { aligned, localGovOf, loyaltyName, regionEfficiency, regionStability } from './systems/localgov';
import { regionsOf } from './systems/relief';
import { dominantIn, regionForces, tradeIncome } from './systems/trade';
import { tradeRegionName } from './systems/areas';
import { applyPowerAction } from './systems/powerops';
import { leagueCountryView, regionView } from './views-power';

const RANK_KEY_PT: Record<string, string> = { poder: 'power', pontuacao: 'score', pib: 'gdp', riqueza: 'wealth', industria: 'industry', populacao: 'population', exercito: 'army', marinha: 'navy', influencia: 'influence', estabilidade: 'stability', liberdade: 'liberty', educacao: 'education' };
const RANK_PT_KEY: Record<string, string> = Object.fromEntries(Object.entries(RANK_KEY_PT).map(([k, v]) => [v, k]));
import { DIPLO_ACTION_PT, diplomacyOptions } from './views';
import { WAR_TOOLS, runWarTool } from './llm-war-tools';

export interface LlmToolDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required: string[] };
  /** read: looks; control: checks a proposal (never applies) */
  kind: 'read' | 'control';
}

/** answers longer than this are cut (with a note), so one tool call never floods the context */
export const TOOL_MAX_CHARS = 6000;

const str = (description: string) => ({ type: 'string', description });

export const LLM_TOOLS: LlmToolDef[] = [
  {
    name: 'estado',
    kind: 'read',
    description:
      'Situação de um Estado: governo, governante, capital, categoria, tamanho, tesouro e receita, exército e marinha, estabilidade, legitimidade, prestígio e infâmia. Use `partes` para pedir só o que precisa: "governo", "economia", "militar", "politica", "populacao", "diplomacia", "colonias".',
    input_schema: { type: 'object', properties: { estado: str('nome ou código de 3 letras'), partes: { type: 'array', items: { type: 'string' } } }, required: ['estado'] },
  },
  {
    name: 'provincia',
    kind: 'read',
    description: 'Dono, ocupante, cultura, religião, população, pobreza, desenvolvimento, indústria e infraestrutura de uma província. Aceita o nome histórico ou o moderno.',
    input_schema: { type: 'object', properties: { provincia: str('nome da província ou cidade, ou id') }, required: ['provincia'] },
  },
  {
    name: 'relacoes',
    kind: 'read',
    description: 'As relações de um Estado: os melhores e piores vizinhos com o número, os tratados (com prazo), vassalos, suserano, esfera, os continentes de interesse, os rivais declarados e quem o declarou rival.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código') }, required: ['estado'] },
  },
  {
    name: 'guerras',
    kind: 'read',
    description: 'As guerras em curso (de um Estado, se dado): lados, líderes, objetivo, placar, cansaço e duração.',
    input_schema: { type: 'object', properties: { estado: str('opcional: só as guerras deste Estado') }, required: [] },
  },
  {
    name: 'vontade_de_entrar',
    kind: 'read',
    description: 'Se um parceiro de tratado entraria numa guerra, chamado por quem chama, contra um inimigo: a soma das partes (obrigação, relação, inimigo, chances, alcance, medo, cansaço, favores, povo, romper, promessa) contra o limiar. Use antes de negociar uma promessa de entrar na guerra (compromisso refuse_call).',
    input_schema: { type: 'object', properties: { aliado: str('quem seria chamado'), quem_chama: str('quem chama'), inimigo: str('contra quem'), defensiva: { type: 'boolean', description: 'true se quem chama foi atacado (padrão true)' } }, required: ['aliado', 'quem_chama', 'inimigo'] },
  },
  {
    name: 'corte_do_pais',
    kind: 'read',
    description: 'A corte de um Estado: o governante e a estima pública (com as partes), a família (cônjuge, filhos, irmãos, quem é herdeiro), os parentes casados em outras cortes e os laços entre casas.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código de 3 letras') }, required: ['estado'] },
  },
  {
    name: 'congressos',
    kind: 'read',
    description: 'Congressos abertos: cidade, tema, área, membros com peso do voto, propostas e rodada.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'jogadas',
    kind: 'read',
    description: 'Exigências em curso (jogadas e crises): quem exige o quê de quem, prazo, apoiadores e situação.',
    input_schema: { type: 'object', properties: {}, required: [] },
  },
  {
    name: 'economia',
    kind: 'read',
    description: 'Economia de um Estado: receita e despesa por linha, tesouro, dívida e juros, impostos e tarifa, indústria total, obras em andamento, PIB (total, por habitante, crescimento do ano, setores), comércio (exportações, importações, escassez) e o fundo privado.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código') }, required: ['estado'] },
  },
  {
    name: 'politica',
    kind: 'read',
    description: 'Política interna de um Estado: ideologia no poder, leis (reformas e níveis), grupos de interesse, partidos e cadeiras, movimentos (com id e força), as pautas em debate (placar, para onde tende, votação em quantos meses) e os programas de governo em curso. Leis passam por pauta; não há capital político.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código') }, required: ['estado'] },
  },
  {
    name: 'personagens',
    kind: 'read',
    description: 'Personagens vivos de um Estado (ou um personagem por nome): cargo, idade, traços, ideologia e competências.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código'), nome: str('opcional: parte do nome') }, required: [] },
  },
  {
    name: 'gabinete',
    kind: 'read',
    description: 'O gabinete de um Estado: ministros, pastas com a autonomia, diretrizes e o último conselho.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código') }, required: ['estado'] },
  },
  {
    name: 'provincias',
    kind: 'read',
    description:
      'Todas as províncias de um Estado (id, nome, cultura, região, população em mil), com a contagem por cultura e por região (Andaluzia, Sul do Brasil…). Filtre com `cultura` ou `regiao`; com muitas, peça a `pagina` seguinte. Use para dividir um Estado, redigir uma paz com províncias, criar um Estado novo.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código'), cultura: str('id da cultura, ex.: "manchu", "han"'), regiao: str('id da região, ex.: "bra_south"'), pagina: { type: 'number' } }, required: ['estado'] },
  },
  {
    name: 'regiao',
    kind: 'read',
    description:
      'Uma região (ex.: "bra_south", o Sul do Brasil) ou um continente (europe, asia, north_america, south_america, africa, oceania): quem tem províncias ali; no continente, também quem tem interesse nele (é quem vai aos congressos de lá).',
    input_schema: { type: 'object', properties: { regiao: str('id da região ou do continente') }, required: ['regiao'] },
  },
  {
    name: 'regioes',
    kind: 'read',
    description:
      'As regiões do mapa (grupos de províncias dentro de um país: Andaluzia, Sul do Brasil, Sibéria Oriental), com o continente e quem tem as províncias. Filtre por `continente` ou pelo `estado` que tem terra nelas. Uma região serve de escopo numa paz ou num efeito ("region:<id>").',
    input_schema: { type: 'object', properties: { continente: str('europe, asia, north_america, south_america, africa ou oceania'), estado: str('nome ou código') }, required: [] },
  },
  {
    name: 'potencias',
    kind: 'read',
    description: 'O ranking de poder: posição, liga (mundial = grande potência, regional = secundária, demais = menor) e pontos, dos primeiros colocados.',
    input_schema: { type: 'object', properties: { quantos: { type: 'number', description: 'quantos (padrão 15)' } }, required: [] },
  },
  // spec 0.30.0 §9: the power structures, readable and testable by every AI (Director, Advisor, ministers)
  {
    name: 'ambicoes',
    kind: 'read',
    description:
      'As ambições de um Estado (spec 0.30.0): campo (territorial, influência, comercial, colonial, naval, ascensão), área, progresso medido pelo motor, faixa (avança, em risco, perdendo) e as ambições rivais na mesma área. Com tabela=true, também as ambições disponíveis ao Estado (utilidade, alcance, quem já está lá) e a capacidade livre.',
    input_schema: { type: 'object', properties: { estado: str('nome ou código'), tabela: { type: 'boolean' } }, required: ['estado'] },
  },
  {
    name: 'campeonato',
    kind: 'read',
    description:
      'O campeonato das potências (spec 0.30.0): a liga mundial e as regionais de cada continente, com pontuação, corte de promoção e de permanência. Com estado: a liga dele, pontuação por dimensão (economia, comércio, força, influência, ambições, estabilidade), cortes e a prova de mérito.',
    input_schema: { type: 'object', properties: { estado: str('opcional: um Estado'), liga: str('opcional: "mundial" ou um continente (europe, asia…)') }, required: [] },
  },
  {
    name: 'governo_local',
    kind: 'read',
    description:
      'Os governos locais de um Estado (spec 0.30.0): por região, a lealdade (partido ou grupo), o modo (eleito, nomeado, notáveis), se está alinhado com o governo central, a eficiência e a estabilidade regional. Com regiao: o detalhe (classes, cestas de consumo, métricas, programas, custos).',
    input_schema: { type: 'object', properties: { estado: str('nome ou código'), regiao: str('opcional: id da região') }, required: ['estado'] },
  },
  {
    name: 'comercio',
    kind: 'read',
    description:
      'O comércio (spec 0.30.0): sem argumentos, as 25 regiões comerciais com volume e quem domina; com regiao, as participações e a força de cada parte; com estado, a renda comercial, as regiões onde tem participação e as alavancas ativas (subsídio, prêmio, companhia, empréstimo, guerra tarifária).',
    input_schema: { type: 'object', properties: { regiao: str('opcional: id da região comercial'), estado: str('opcional: nome ou código') }, required: [] },
  },
  {
    name: 'testar_acao_poder',
    kind: 'control',
    description:
      'Testa uma ação das estruturas de poder do jogador sem aplicar (spec 0.30.0 P-3): ambition.declare {field, area:{scale,id}, variant?}, ambition.abandon {id}, spheres.propose {target, form: renounce|swap|partition, mine?, theirs?, pay?}, region.works|region.relief {region, on}, localgov.replace {region, loyalty}, localgov.deal|localgov.visit {region}, localgov.concession {region, revoke?}, localgov.siege {region, on}, trade.subsidy|trade.bounty {region, on}, trade.charter {region}, trade.loan {to, amount}, trade.tariffWar {target, on}. Devolve se o motor aceita e o texto.',
    input_schema: { type: 'object', properties: { acao: { type: 'object', description: 'a ação, com "type"' } }, required: ['acao'] },
  },
  {
    name: 'rankings',
    kind: 'read',
    description:
      'Os rankings de janeiro (spec 0.10.0 rnk-1): uma categoria (poder, pontuacao, pib, riqueza, industria, populacao, exercito, marinha, influencia, estabilidade, liberdade, educacao) com posição, valor, nota 0–100 e variação do ano; com um Estado, as suas posições em todas. Com historico=true (spec 0.11.0 rnk-5): a série ano a ano desde "desde" — de um Estado, a posição no poder, a pontuação, as notas de cada categoria e o PIB; sem Estado, a nota (ou posição) dos primeiros na categoria pedida, ano a ano.',
    input_schema: {
      type: 'object',
      properties: {
        categoria: str('padrão: poder'),
        estado: str('opcional: as posições deste Estado'),
        quantos: { type: 'number', description: 'quantos (padrão 10)' },
        historico: { type: 'boolean', description: 'a série ano a ano em vez do retrato de janeiro' },
        desde: { type: 'number', description: 'com historico: o primeiro ano (padrão: 20 anos atrás)' },
      },
      required: [],
    },
  },
  {
    name: 'balanco_do_ano',
    kind: 'read',
    description:
      'O balanço de um ano do jogador (spec 0.20.0): os números do topo de janeiro a janeiro, as causas de cada um, as decisões do ano com quem decidiu (o jogador, um ministro, a Comissão de Guerra, a gestão automática, um programa), os efeitos e o veredito (valeu, saiu caro, rendendo, cedo para dizer, sem efeito), o que veio de fora e os rankings. Use para responder "o que deu errado em 1855?" ou "por que a estabilidade caiu?". Sem ano: o último balanço; com ano="atual": o ano em curso, até agora.',
    input_schema: { type: 'object', properties: { ano: str('ano (ex.: 1855), "1855-2" para um semestre, ou "atual"; padrão: o último') }, required: [] },
  },
  {
    name: 'historia',
    kind: 'read',
    description: 'A crônica recente: fatos importantes desde um ano, opcionalmente de um Estado.',
    input_schema: { type: 'object', properties: { desde: { type: 'number', description: 'ano inicial' }, estado: str('opcional') }, required: [] },
  },
  {
    name: 'vocabulario',
    kind: 'read',
    description: 'O vocabulário do DSL do motor: "condicoes" ou "efeitos", com os argumentos de cada um. Peça antes de escrever uma condição ou efeito que você não conhece.',
    input_schema: { type: 'object', properties: { categoria: { type: 'string', enum: ['condicoes', 'efeitos'] }, filtro: str('opcional: prefixo, ex.: "state." ou "diplo."') }, required: ['categoria'] },
  },
  {
    name: 'acoes_possiveis',
    kind: 'control',
    description: 'As ações diplomáticas do jogador com um Estado, agora: possíveis (com aceitação S contra o limiar T) e impossíveis (com o motivo).',
    input_schema: { type: 'object', properties: { alvo: str('nome ou código do Estado') }, required: ['alvo'] },
  },
  {
    name: 'validar_condicao',
    kind: 'control',
    description: 'Confere uma condição do DSL contra o motor e devolve "ok" ou o erro, para corrigir antes de responder.',
    input_schema: { type: 'object', properties: { condicao: { description: 'condição em lista, ex.: ["and", ["owns", "GBR", "PROV_LONDON"], ["atWar", "FRA"]]' } }, required: ['condicao'] },
  },
  {
    name: 'validar_efeitos',
    kind: 'control',
    description: 'Confere uma lista de efeitos do DSL contra o motor e devolve "ok" com o peso total, ou o erro.',
    input_schema: { type: 'object', properties: { efeitos: { type: 'array', description: 'lista de efeitos, cada um em lista: ["nome.do.efeito", arg1, arg2]' } }, required: ['efeitos'] },
  },
  // spec 0.15.0 cro-4: the Crônica tests a proposal before proposing it
  {
    name: 'testar_proposta',
    kind: 'control',
    description:
      'Testa uma proposta da Crônica no motor, sem aplicar nada, com as mesmas regras de quando o jogador a recebe. Passe em "proposta" o objeto EXATO que vai pôr em "proposals" (kind, ops, effects, order, consequences, harsher): o motor diz, item por item, o que aceita e o que recusa (e por quê), os números de antes → depois de cada Estado tocado e o PREÇO que cobra de quem ganha; para order/program confere a ordem da Administração (custo, eficácia). Teste SEMPRE o objeto final, inclusive consequências e agravantes, e proponha só o que for aceito.',
    input_schema: {
      type: 'object',
      properties: {
        proposta: { type: 'object', description: 'a proposta como vai em "proposals": { kind, title, ops?, effects?, order?, narration, consequences?, harsher? }' },
        forma: { type: 'string', enum: ['decreto', 'empurrao', 'ordem', 'programa'], description: 'forma antiga, sem "proposta"' },
        operacoes: { type: 'array', description: 'forma antiga, decreto: operações do editor' },
        efeitos: { type: 'array', description: 'forma antiga, empurrão: efeitos do DSL' },
        ordem: { type: 'object', description: 'forma antiga, ordem ou programa: { title, effects, months? (programa), ministry? }' },
      },
      required: [],
    },
  },
  // spec 0.10.0 gue-7: the peace audience. The draft travels in the arguments (the client fills it in); the tools
  // answer what the draft would become, and the engine signs only what it accepts.
  {
    name: 'termos_possiveis',
    kind: 'control',
    description: 'Os termos de paz válidos agora nesta guerra, com o custo de cada um no placar. As províncias que o jogador marcou vêm primeiro.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra') }, required: ['guerra'] },
  },
  {
    name: 'propor_termo',
    kind: 'control',
    description: 'Põe um termo na minuta. Devolve a minuta nova e a avaliação, ou o motivo pelo qual o motor recusa o termo (e a minuta fica como estava).',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra'), termo: { type: 'object', description: 'um termo como termos_possiveis os devolve, ex.: {"kind":"province","province":"PROV_X"} ou {"kind":"indemnity"}' } }, required: ['guerra', 'termo'] },
  },
  {
    name: 'retirar_termo',
    kind: 'control',
    description: 'Tira um termo da minuta e devolve a minuta nova com a avaliação.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra'), termo: { type: 'object', description: 'o termo a tirar, como está na minuta' } }, required: ['guerra', 'termo'] },
  },
  {
    name: 'avaliar_minuta',
    kind: 'control',
    description: 'O custo total da minuta, o placar disponível, a margem e a resposta que o motor daria hoje (aceita ou recusa, com o motivo) e o revanchismo que ela deixaria.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra') }, required: ['guerra'] },
  },
];

/**
 * Every engine system and the read tool that exposes it (llm-2 coverage). `null` marks a system with nothing a
 * narrator or a negotiator reads (pure bookkeeping, the editor, the screens' helpers), with the reason.
 */
export const TOOL_COVERAGE: Record<string, string | null> = {
  agenda: 'politica',
  allies: 'vontade_de_entrar',
  court: 'corte_do_pais',
  petitions: null, // the player's petitions (answered in the Alerts)
  scenes: null, // the illustrated scenes (UI)
  story: 'testar_proposta',
  ambitions: 'ambicoes',
  accords: 'testar_acao_poder',
  areas: 'comercio',
  classes: 'governo_local',
  localgov: 'governo_local',
  relief: 'governo_local',
  trade: 'comercio',
  league: 'campeonato',
  powerops: 'testar_acao_poder',
  'congress-power': 'congressos',
  audience: 'personagens',
  automation: 'gabinete',
  'bloc-editor': null, // the player's editor of a bloc's terms (UI)
  blocs: 'relacoes',
  cabinet: 'gabinete',
  capital: 'estado',
  characters: 'personagens',
  chronicle: 'historia',
  colonize: 'estado',
  commitments: 'relacoes',
  concessions: 'economia',
  'congress-floor': 'congressos',
  congress: 'congressos',
  convene: 'congressos',
  council: 'gabinete',
  debt: 'economia',
  desk: null, // the player's politics desk (UI)
  diplomacy: 'relacoes',
  dominion: 'relacoes',
  economy: 'economia',
  editor: null, // the intervention's editor ops (validated by previewIntervention)
  events: 'historia',
  exterior: 'estado',
  factions: 'politica',
  favors: 'relacoes',
  grievance: 'relacoes',
  guide: null, // the player's guide to an ambition (UI)
  hooks: null, // event choice hooks (internal)
  identity: 'provincia',
  integration: 'relacoes',
  intervention: null, // the Intervention itself (its own menu)
  laws: 'politica',
  lawbook: 'politica',
  parties: 'politica',
  grudge: 'politica',
  internal: 'politica',
  govagenda: 'politica',
  subgroups: 'politica',
  government: 'politica',
  loyalty: 'relacoes',
  mediation: 'congressos',
  memory: 'historia',
  names: null, // state names by regime (internal)
  nations: 'estado',
  naval: 'estado',
  opportunities: 'economia',
  parliament: 'politica',
  plays: 'jogadas',
  politics: 'politica',
  population: 'provincia',
  rank: 'potencias',
  rankings: 'rankings',
  review: 'balanco_do_ano',
  bills: 'politica',
  orders: 'politica',
  punitive: 'guerras',
  colonial: 'relacoes',
  rivals: 'relacoes',
  crises: 'jogadas',
  treaties: 'relacoes',
  gdp: 'economia',
  markets: 'economia',
  fund: 'economia',
  opinion: 'politica',
  links: 'relacoes',
  regions: 'regiao',
  research: 'estado',
  rulings: 'congressos',
  spheres: 'relacoes',
  statecraft: 'personagens',
  tech: 'estado',
  territory: 'provincia',
  war: 'guerras',
  // spec 0.18.0 com-2: theaters, seas, the war plan and peace per enemy answer through the War Commission's own
  // tools (llm-war-tools.ts: teatros, mares, guerra_situacao, testar_plano), offered with the war's context
  theaters: null,
  seas: null,
  warplan: null,
  peace: null,
  peaceTalks: 'guerras',
};

const norm = (s: string) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function findState(s: GameState, q: unknown): StateId | undefined {
  const raw = String(q ?? '').trim();
  if (!raw) return undefined;
  if (s.states[raw.toUpperCase()]) return raw.toUpperCase();
  const n = norm(raw);
  const ids = sortedIds(s.states);
  // spec 0.12.3 nom-1: the names the player uses ("China" for the Qing empire)
  const common = (id: StateId) => (COMMON_NAMES[id] ?? []).map(norm);
  return (
    ids.find((id) => norm(s.states[id].name) === n || norm(s.states[id].shortName ?? '') === n) ??
    ids.find((id) => !s.states[id].dead && common(id).includes(n)) ??
    ids.find((id) => !s.states[id].dead && (norm(s.states[id].name).includes(n) || norm(s.states[id].shortName ?? '').includes(n)))
  );
}

function findProvince(s: GameState, q: unknown): string | undefined {
  const raw = String(q ?? '').trim();
  if (!raw) return undefined;
  if (s.provinces[raw]) return raw;
  const n = norm(raw);
  const ids = sortedIds(s.provinces);
  return ids.find((id) => norm(s.provinces[id].name) === n || norm(s.provinces[id].modernName ?? '') === n) ?? ids.find((id) => norm(s.provinces[id].name).includes(n) || norm(s.provinces[id].modernName ?? '').includes(n));
}

const r0 = (x: number) => Math.round(x);
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

function notFound(what: string, q: unknown) {
  return { erro: `${what} não encontrado: "${String(q ?? '')}"` };
}

function stateCore(ctx: Ctx, id: StateId) {
  const st = ctx.s.states[id];
  return {
    id,
    nome: st.name,
    existe: ctx.exists(id),
    categoria: st.tier,
    governo: GOVERNMENT_PT[st.government] ?? st.government,
    governante: ctx.s.characters[st.ruler]?.name,
    capital: ctx.s.provinces[st.capital]?.name,
    provincias: ctx.provincesOf(id).length,
    populacao_mil: r0(ctx.population(id)),
    suserano: st.overlord,
    esfera_de: st.sphereOf,
  };
}

function stateParts(ctx: Ctx, id: StateId, parts: string[]) {
  const st = ctx.s.states[id];
  const out: Record<string, unknown> = stateCore(ctx, id);
  const want = (p: string) => !parts.length || parts.includes(p);
  if (want('governo')) out.governo_detalhe = { estabilidade: r0(st.stability), legitimidade: r0(st.legitimacy), prestigio: r0(st.prestige), infamia: r0(st.infamy), cansaco: r0(st.warExhaustion), ideologia: st.rulingIdeology };
  if (want('economia')) out.economia = { receita: r1(st.income), despesa: r1(st.expenses), tesouro: r0(st.treasury), divida: r0(st.debt), industria: r0(ctx.industryTotal(id)) };
  if (want('militar')) out.militar = { exercito_mil: r0(st.army.size), qualidade: r0(st.army.quality), doutrina: st.army.doctrine, mobilizado: !!st.army.mobilized, navios: st.navy.ships, vapor: !!st.navy.steam, tecnologia: st.tech };
  if (want('populacao')) out.populacao = { mil: r0(ctx.population(id)), alfabetizacao: r1(ctx.avgLiteracy(id) * 100), desenvolvimento: r1(ctx.avgDevelopment(id)) };
  if (want('diplomacia')) out.aliados = ctx.allies(id);
  if (want('colonias')) out.colonias = sortedIds(ctx.s.exterior.colonies).filter((c) => ctx.s.exterior.colonies[c].owner === id).map((c) => ctx.s.exterior.colonies[c].name);
  if (want('politica')) out.movimentos = st.movements.length;
  if (want('governo')) out.ambicoes = ambitionsOf(ctx, id).map((x) => `${x.title} ${Math.round(x.progress * 100)}%`);
  return out;
}

/** Runs one tool against the state. Never mutates. Returns a compact string (JSON or an error line). */
export function runLlmTool(s: GameState, name: string, args: Record<string, unknown> = {}): string {
  const ctx = new Ctx(s);
  let out: unknown;
  try {
    out = run(ctx, name, args ?? {});
  } catch (e) {
    out = { erro: (e as Error).message };
  }
  const text = typeof out === 'string' ? out : JSON.stringify(out);
  return text.length > TOOL_MAX_CHARS ? `${text.slice(0, TOOL_MAX_CHARS)}… [cortado: peça algo mais específico]` : text;
}

function run(ctx: Ctx, name: string, a: Record<string, unknown>): unknown {
  const s = ctx.s;
  switch (name) {
    case 'estado': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      if (!ctx.exists(id)) return { id, nome: s.states[id].name, existe: false };
      return stateParts(ctx, id, Array.isArray(a.partes) ? a.partes.map(String) : []);
    }
    case 'provincia': {
      const pid = findProvince(s, a.provincia);
      if (!pid) return notFound('Província', a.provincia);
      const p = s.provinces[pid];
      return {
        id: pid,
        nome: p.name,
        moderno: p.modernName,
        dono: p.owner,
        ocupante: p.controller !== p.owner ? p.controller : undefined,
        cultura: p.culture,
        religiao: p.religion,
        populacao_mil: r0(p.population),
        pobreza: r0(p.poverty ?? 0),
        desenvolvimento: p.development,
        industria: p.industry,
        infraestrutura: p.infrastructure,
        agitacao: r0(p.unrest),
        nucleos: p.cores,
        porto: p.port,
      };
    }
    case 'relacoes': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const others = ctx.liveStates().filter((x) => x !== id);
      const scored = others.map((x) => [x, r0(ctx.relation(id, x))] as const).sort((p, q) => q[1] - p[1] || (p[0] < q[0] ? -1 : 1));
      const st = s.states[id];
      return {
        id,
        melhores: scored.slice(0, 8).map(([x, v]) => `${x} ${v}`),
        piores: scored.slice(-8).reverse().map(([x, v]) => `${x} ${v}`),
        tratados: ctx.treatiesOf(id).map((t) => ({ tipo: TREATY_PT[t.type] ?? t.type, com: t.members.filter((m) => m !== id), ate: t.expires ? formatDatePt(t.expires) : undefined, clausulas: visibleClauses(t, ctx.player).map((c) => `${CLAUSE_PT[c.kind]}${c.against ? ` (${c.against})` : ''}${c.secret ? ' [secreta]' : ''}`) })),
        // spec 0.10.0 col-3..col-5: its colonial holdings (regime, extraction, unrest, revolt)
        colonias: [...colonialHoldings(ctx, id).entries()].map(([r, ps]) => {
          const rule = ruleOf(ctx, id, r);
          return { regiao: r, provincias: ps.length, regime: rule.regime, extracao: rule.extraction, agitacao: r0(holdingUnrest(ctx, ps)), revolta: rule.revolt !== undefined || undefined };
        }),
        suserano: st.overlord,
        vassalos: st.vassals,
        esfera_de: st.sphereOf,
        interesses: [...interestsOf(ctx, id)],
        rivais: rivalsOf(ctx, id),
        rivalizado_por: rivalledBy(ctx, id),
      };
    }
    case 'corte_do_pais': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const st = s.states[id];
      const ruler = s.characters[st.ruler];
      const c = st.court;
      const ep = esteemParts(ctx, id);
      return {
        governante: ruler ? `${ruler.name} (${ruler.born ? ctx.date.year - ruler.born.year : '?'} anos)` : '?',
        estima: c ? `${Math.round(c.esteem)} (${esteemWord(c.esteem)}); alvo ${Math.round(ep.target)}` : 'sem registro',
        partes: ep.parts.map((p) => `${p.text} ${p.value > 0 ? '+' : ''}${p.value}`),
        consorte: spouseOf(ctx, st.ruler)?.name ?? null,
        herdeiro: st.heir ? s.characters[st.heir]?.name ?? null : null,
        familia: courtFamily(ctx, id).map((x) => `${x.name} — ${relationLabel(ctx, id, x).toLowerCase()}`),
        em_outras_cortes: abroadOf(ctx, id).map((x) => `${x.name} em ${ctx.stateName(x.state)}`),
        lacos: ctx.liveStates().filter((x) => x !== id && tieBetween(ctx, id, x)).map((x) => `${ctx.stateName(x)} (${tieBetween(ctx, id, x)!.name})`),
      };
    }
    case 'vontade_de_entrar': {
      const ally = findState(s, a.aliado);
      const caller = findState(s, a.quem_chama);
      const enemy = findState(s, a.inimigo);
      if (!ally) return notFound('Estado', a.aliado);
      if (!caller) return notFound('Estado', a.quem_chama);
      if (!enemy) return notFound('Estado', a.inimigo);
      const side = a.defensiva === false ? 'att' : 'def';
      const cand = callCandidates(ctx, caller, enemy, side).find((c) => c.id === ally);
      const w = callWill(ctx, ally, caller, enemy, side, cand?.treaty ?? 'alliance', { mine: [caller], theirs: [enemy] });
      return {
        tratado: cand ? cand.why : 'nenhum tratado que obrigue (a conta supõe uma aliança)',
        soma: w.S,
        limiar: w.T,
        entraria: w.joins,
        recusar_desfaz_o_tratado: w.breaks,
        partes: Object.fromEntries(Object.entries(w.parts).map(([k, v]) => [k, `${v > 0 ? '+' : ''}${v} (${w.notes[k]})`])),
      };
    }
    case 'guerras': {
      const id = a.estado ? findState(s, a.estado) : undefined;
      const wars = Object.values(s.wars ?? {}).filter((w) => !id || w.attackers.includes(id) || w.defenders.includes(id));
      return wars.map((w) => ({
        id: w.id,
        nome: w.name,
        atacantes: w.attackers,
        defensores: w.defenders,
        desde: w.started ? formatDatePt(w.started) : undefined,
        placar: r0(w.warScore ?? 0),
        // spec 0.10.0 gue-6: who lays waste to what, and the loot
        devastadas: w.devastated && Object.keys(w.devastated).length ? Object.fromEntries(Object.entries(w.devastated).map(([k, v]) => [k, v.map((p) => s.provinces[p]?.name ?? p)])) : undefined,
        saque: w.loot,
      }));
    }
    case 'congressos':
      return (s.diplomacy.congresses ?? [])
        .filter((c) => c.status === 'open' || c.status === 'awaiting')
        .map((c) => ({ id: c.id, cidade: c.city, tema: c.topic, membros: c.members, rodada: c.round, propostas: (c.proposals ?? []).map((p) => ({ por: p.by, texto: p.description })) }));
    case 'jogadas':
      return (s.diplomacy.plays ?? []).map((p) => ({ id: p.id, quem: p.by, alvo: p.target, exige: p.demand, objetivo: p.goal?.kind, prazo_turno: p.deadlineTurn, degrau: p.step, tensao: p.tension, peso: p.weight, lado_exigente: p.att, lado_alvo: p.def, situacao: p.status }));
    case 'economia': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const st = s.states[id];
      return {
        id,
        receita: st.incomeBreakdown,
        despesa: st.expenseBreakdown,
        tesouro: r0(st.treasury),
        divida: r0(st.debt),
        juros: r1(st.interestRate * 100),
        imposto: st.taxLevel,
        tarifa: st.tariffLevel,
        industria: r0(ctx.industryTotal(id)),
        obras: st.investments.map((i) => `${i.kind} em ${s.provinces[i.province]?.name ?? i.province}${i.private ? ' (privada)' : ''}`),
        ...(ctx.bal.features.gdp
          ? (() => {
              const g = stateGdp(ctx, id);
              return {
                pib_ano: r0(gdpMoney(ctx, id)),
                pib_por_mil_habitantes: r1(gdpPerHeadMoney(ctx, id)),
                crescimento_pct: gdpGrowth(ctx, id),
                setores_pct: Object.fromEntries(Object.entries(g.sectors).map(([k, v]) => [k, r0((v / Math.max(1e-9, g.total)) * 100)])),
                comercio: st.economy?.trade ? { exportacoes: r1(st.economy.trade.exports), importacoes: r1(st.economy.trade.imports), escassez: st.economy.trade.scarce } : undefined,
                fundo_privado: st.economy?.fund !== undefined ? r0(st.economy.fund) : undefined,
                construido_no_ano: st.economy?.built,
              };
            })()
          : {}),
      };
    }
    case 'politica': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const st = s.states[id];
      const pol = st.politics;
      return {
        id,
        ideologia: st.rulingIdeology,
        leis: st.reforms,
        grupos: pol ? Object.values(pol.groups ?? {}).map((g) => ({ id: g.id, tipo: g.type, peso: r0(g.clout ?? 0), aprovacao: r0(g.approval ?? 0) })) : undefined,
        partidos: pol ? Object.values(pol.parties ?? {}).map((p) => ({ id: p.id, nome: p.name, cadeiras: st.parliament?.seats?.[p.id] })) : undefined,
        movimentos: st.movements.filter((m) => s.movements?.[m] && !s.movements[m].dead).map((m) => ({ id: m, nome: s.movements[m].name, tipo: s.movements[m].kind, forca: r0(s.movements[m].strength) })),
        // spec 0.11.0: the bills in debate, with the count and where it tends to settle
        pautas: pol?.bills?.map((b) => {
          const c = countBill(ctx, id, b);
          return { id: b.id, titulo: b.title, lei: b.law, votacao_em_meses: Math.max(0, b.ends - s.meta.turn), sim: c.yes, indecisos: c.undecided, nao: c.no, tende_a: projectBill(ctx, id, b).yesFinal, votada: b.result ? `${b.result.passed ? 'aprovada' : 'rejeitada'} ${b.result.yes}–${b.result.no}` : undefined };
        }),
        // spec 0.12.0 ses-4: the government's programs in course
        programas: st.programs?.length ? programLines(ctx, id).map((x) => x.text) : undefined,
        local_de_votacao: st.parliament ? 'câmara' : 'corte',
        opiniao_publica: r0(opinionOf(ctx, id)),
        peso_da_opiniao: opinionWeight(ctx, id),
      };
    }
    case 'personagens': {
      const id = a.estado ? findState(s, a.estado) : undefined;
      const n = a.nome ? norm(String(a.nome)) : '';
      return sortedIds(s.characters)
        .map((cid) => s.characters[cid])
        .filter((c) => !c.died && (!id || c.state === id) && (!n || norm(c.name).includes(n)))
        .slice(0, 25)
        .map((c) => ({ id: c.id, nome: c.name, estado: c.state, cargo: c.role, titulo: c.title, tracos: c.traits, ideologia: c.ideology, competencia: c.competence }));
    }
    case 'gabinete': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const cab = s.states[id].cabinet;
      if (!cab) return { id, gabinete: 'sem gabinete' };
      return { id, ministros: cab.ministers, pastas: cab.portfolios, diretrizes: cab.directives };
    }
    case 'provincias': {
      // spec 0.12.3 nom-2: a state's provinces, to divide it, write a peace or create a state
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const all = ctx.provincesOf(id);
      const byCulture: Record<string, number> = {};
      const byRegion: Record<string, number> = {};
      for (const pid of all) {
        byCulture[s.provinces[pid].culture] = (byCulture[s.provinces[pid].culture] ?? 0) + 1;
        const r = subregionOf(ctx, pid);
        byRegion[r] = (byRegion[r] ?? 0) + 1;
      }
      const cult = a.cultura ? String(a.cultura) : '';
      const reg = a.regiao ? String(a.regiao) : '';
      const list = all.filter((pid) => (!cult || s.provinces[pid].culture === cult) && (!reg || subregionOf(ctx, pid) === reg));
      const per = 90;
      const page = Math.max(1, Math.floor(Number(a.pagina) || 1));
      const rows = list.slice((page - 1) * per, page * per).map((pid) => {
        const p = s.provinces[pid];
        return `${pid} ${p.name} · ${p.culture} · ${subregionOf(ctx, pid)} · ${r0(p.population)}${p.controller !== p.owner ? ` · ocupada por ${p.controller}` : ''}`;
      });
      return { id, nome: s.states[id].name, total: all.length, filtradas: list.length, pagina: page, paginas: Math.max(1, Math.ceil(list.length / per)), por_cultura: byCulture, por_regiao: byRegion, provincias: rows };
    }
    case 'regiao': {
      const rid = String(a.regiao ?? '');
      const holders: Record<string, number> = {};
      if (isSubregion(ctx, rid)) {
        const provs = subregionProvinces(ctx, rid);
        for (const pid of provs) holders[s.provinces[pid].owner] = (holders[s.provinces[pid].owner] ?? 0) + 1;
        return { regiao: rid, nome: subregionName(ctx, rid), continente: regionOf(ctx, provs[0]), donos: holders, provincias: provs.map((pid) => `${pid} ${s.provinces[pid].name} (${s.provinces[pid].owner})`) };
      }
      for (const pid of sortedIds(s.provinces)) {
        const p = s.provinces[pid];
        if (regionOf(ctx, pid) === rid) holders[p.owner] = (holders[p.owner] ?? 0) + 1;
      }
      if (!Object.keys(holders).length) return { erro: `Nem região nem continente: "${rid}". Veja a ferramenta regioes.` };
      const interested = ctx.liveStates().filter((x) => interestsOf(ctx, x).has(rid));
      return { continente: rid, donos: holders, interessados: interested };
    }
    case 'regioes': {
      const cont = a.continente ? String(a.continente) : '';
      const st = a.estado ? findState(s, a.estado) : undefined;
      if (a.estado && !st) return { erro: `Estado não encontrado: "${String(a.estado)}".` };
      const rows = (st ? subregionsOf(ctx, st).map((r) => r.id) : ctx.content.subregions.map((r) => r.id))
        .map((rid) => ctx.content.subregions.find((r) => r.id === rid)!)
        .filter((r) => r && (!cont || r.continent === cont))
        .map((r) => {
          const owners: Record<string, number> = {};
          for (const pid of subregionProvinces(ctx, r.id)) owners[s.provinces[pid].owner] = (owners[s.provinces[pid].owner] ?? 0) + 1;
          return `${r.id} ${r.name} · ${r.continent} · ${Object.entries(owners).map(([o, n]) => `${o} ${n}`).join(', ')}`;
        });
      return { total: rows.length, regioes: rows.slice(0, 160), ...(rows.length > 160 ? { nota: 'Lista cortada: filtre por continente ou estado.' } : {}) };
    }
    case 'ambicoes': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      const BAND: Record<string, string> = { advancing: 'avança', risk: 'em risco', lost: 'perdendo' };
      const out: Record<string, unknown> = {
        ativas: ambitionsOf(ctx, id).map((x) => ({ id: x.id, titulo: x.title, campo: x.field, area: `${x.area.scale}:${x.area.id}`, variante: x.variant, progresso: r2(x.progress), faixa: BAND[bandOf(ctx, x)], rivais: rivalAmbitions(ctx, x).map((r) => ({ estado: r.owner, progresso: r2(r.progress) })) })),
        capacidade_livre: freeCapacity(ctx, id),
      };
      if (a.tabela) out.disponiveis = ambitionTable(ctx, id).filter((r) => r.reach).slice(0, 12).map((r) => ({ campo: r.field, area: `${r.area.scale}:${r.area.id}`, nome: r.name, utilidade: r0(r.utility), ocupantes: r.occupants, motivo: r.why }));
      return out;
    }
    case 'campeonato': {
      const id = a.estado ? findState(s, a.estado) : undefined;
      if (a.estado && !id) return notFound('Estado', a.estado);
      if (id) return leagueCountryView(s, id);
      const want = String(a.liga ?? '').toLowerCase();
      return latestTables(ctx)
        .filter((t) => !want || (want === 'mundial' ? t.kind === 'world' : t.continent === want))
        .map((t) => ({ liga: t.kind === 'world' ? 'mundial' : t.continent, corte_promocao: t.up, corte_permanencia: t.keep, tabela: t.rows.slice(0, 12).map((r, i) => ({ pos: i + 1, estado: r.id, pontos: r0(r.score) })) }));
    }
    case 'governo_local': {
      const id = findState(s, a.estado);
      if (!id) return notFound('Estado', a.estado);
      if (a.regiao) return regionView(s, String(a.regiao), id) ?? { erro: 'Região sem províncias deste Estado.' };
      return regionsOf(ctx, id).map((rg) => {
        const lg = localGovOf(ctx, id, rg);
        return { regiao: rg, nome: subregionName(ctx, rg), lealdade: lg ? loyaltyName(ctx, id, lg.loyalty) : undefined, modo: lg?.mode, alinhado: lg ? aligned(ctx, lg) : undefined, eficiencia: r2(regionEfficiency(ctx, id, rg)), estabilidade: r0(regionStability(ctx, id, rg)) };
      });
    }
    case 'comercio': {
      if (a.regiao) {
        const rid = String(a.regiao);
        if (!s.power.trade.shares[rid]) return { erro: `Região comercial desconhecida: "${rid}". Chame comercio sem argumentos para a lista.` };
        const f = regionForces(ctx, rid);
        return { regiao: rid, nome: tradeRegionName(ctx, rid), volume: r1(s.power.trade.volume[rid] ?? 0), domina: dominantIn(ctx, rid), participacoes: Object.entries(s.power.trade.shares[rid]).sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => ({ estado: k, parte: r2(v), forca: f.get(k) })) };
      }
      if (a.estado) {
        const id = findState(s, a.estado);
        if (!id) return notFound('Estado', a.estado);
        const T = s.power.trade;
        return { renda_comercial: r1(tradeIncome(ctx, id)), regioes: Object.keys(T.shares).filter((r) => (T.shares[r][id] ?? 0) > 0.01).map((r) => ({ regiao: r, parte: r2(T.shares[r][id]) })), alavancas: T.levers.filter((l) => l.by === id), guerras_tarifarias: T.tariffWars.filter((w) => w.a === id || w.b === id) };
      }
      return ctx.content.tradeRegions.map((r) => ({ regiao: r.id, nome: r.name, volume: r1(s.power.trade.volume[r.id] ?? 0), domina: dominantIn(ctx, r.id) }));
    }
    case 'testar_acao_poder': {
      const act = (a.acao ?? {}) as PlayerAction;
      if (!act || typeof act.type !== 'string') return { aceita: false, motivo: 'ação sem "type"' };
      const copy = new Ctx(structuredClone(s));
      const r = applyPowerAction(copy, copy.player, act);
      return r ? { aceita: r.ok, texto: r.text } : { aceita: false, motivo: `não é uma ação das estruturas de poder: ${act.type}` };
    }
    case 'potencias': {
      const n = Math.max(1, Math.min(40, Number(a.quantos) || 15));
      return prestigeRanking(ctx)
        .slice(0, n)
        .map((id, i) => ({ pos: i + 1, id, nome: s.states[id].name, categoria: s.states[id].tier, poder: r0(powerScore(ctx, id)) }));
    }
    case 'rankings': {
      const PT = RANK_KEY_PT;
      const raw = String(a.categoria ?? 'poder').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const cat = PT[raw] ?? raw;
      if (a.historico) return rankHistoryTool(s, cat, a);
      const w = computeRanks(ctx);
      const rk = (id: StateId) => s.states[id].ranks ?? w.ranks.get(id);
      const pos = (id: StateId) => rk(id)?.pos[cat] ?? 999;
      if (a.estado) {
        const id = findState(s, a.estado);
        if (!id) return notFound('Estado', a.estado);
        const r = rk(id);
        if (!r) return { id, rankings: 'sem posição' };
        return { id, ano: r.year, poder: r.pos.power, pontuacao: { valor: r.score, pos: r.pos.score }, categorias: Object.fromEntries(Object.entries(PT).filter(([, v]) => v !== 'power' && v !== 'score').map(([k, v]) => [k, { pos: r.pos[v], nota: r.note[v], variacao: r.prevPos?.[v] !== undefined ? r.prevPos[v] - r.pos[v] : undefined }])) };
      }
      if (cat !== 'power' && cat !== 'score' && !(RANK_CATS as string[]).includes(cat)) return { erro: `categoria desconhecida: ${a.categoria}` };
      const n = Math.max(1, Math.min(40, Number(a.quantos) || 10));
      return w.ids
        .filter((id) => rk(id))
        .sort((x, y) => pos(x) - pos(y) || (x < y ? -1 : 1))
        .slice(0, n)
        .map((id) => {
          const r = rk(id)!;
          const v = cat === 'power' ? r.power : cat === 'score' ? r.score : r.value[cat];
          return { pos: pos(id), id, nome: s.states[id].name, categoria: s.states[id].tier, valor: v, nota: cat === 'power' || cat === 'score' ? undefined : r.note[cat], variacao: r.prevPos?.[cat] !== undefined ? r.prevPos[cat] - pos(id) : undefined };
        });
    }
    case 'balanco_do_ano':
      return reviewTool(s, a.ano === undefined ? undefined : String(a.ano));
    case 'historia': {
      const from = Number(a.desde) || s.meta.date.year - 10;
      const id = a.estado ? findState(s, a.estado) : undefined;
      return s.chronicle
        .filter((e) => e.date.year >= from && e.importance >= 2 && (!id || e.actors.includes(id)))
        .slice(-40)
        .map((e) => `${formatDatePt(e.date)}: ${e.text}`);
    }
    case 'vocabulario': {
      const table = a.categoria === 'efeitos' ? EFFECTS : CONDITIONS;
      const f = String(a.filtro ?? '');
      return Object.entries(table)
        .filter(([k]) => !f || k.startsWith(f))
        .map(([k, v]) => `${k}(${v.args.join(', ')}): ${v.description}`);
    }
    case 'acoes_possiveis': {
      const id = findState(s, a.alvo);
      if (!id) return notFound('Estado', a.alvo);
      return diplomacyOptions(s, id).map((o) => ({ acao: o.action, nome: o.label ?? DIPLO_ACTION_PT[o.action] ?? o.action, S: o.S, T: o.T, impossivel: o.reason }));
    }
    case 'validar_condicao': {
      try {
        compileCondition(a.condicao, worldIndex(ctx), { forbidRandom: true });
        return 'ok';
      } catch (e) {
        return { erro: e instanceof DslError ? dslErrorPt(e.message, e.code) : (e as Error).message };
      }
    }
    case 'validar_efeitos': {
      try {
        // the Director's rules, as every proposal is checked: forbidden effects and the caps
        const w = compileEffects(Array.isArray(a.efeitos) ? a.efeitos : [], worldIndex(ctx), { director: true, enforceCaps: true, allowPlaceholders: true });
        return { ok: true, peso: w };
      } catch (e) {
        return { erro: e instanceof DslError ? dslErrorPt(e.message, e.code) : (e as Error).message };
      }
    }
    case 'testar_proposta': {
      // the proposal as it goes in the reply (the client tests the same object on delivery), or the older form
      const p = (a.proposta && typeof a.proposta === 'object' ? a.proposta : {}) as Record<string, unknown>;
      const list = (x: unknown) => (Array.isArray(x) ? x : []);
      const KIND: Record<string, string> = { decree: 'decreto', nudge: 'empurrao', order: 'ordem', program: 'programa' };
      const forma = a.proposta ? (KIND[String(p.kind)] ?? String(p.kind ?? '')) : String(a.forma ?? '');
      if (forma === 'ordem' || forma === 'programa') {
        const o = ((a.proposta ? p.order : a.ordem) ?? {}) as Record<string, unknown>;
        const r = checkOrder(ctx, ctx.player, { kind: forma === 'programa' ? 'program' : 'action', title: String(o.title ?? 'Ordem'), effects: Array.isArray(o.effects) ? o.effects : [], ...(o.months ? { months: Number(o.months) } : {}), ...(o.ministry ? { ministry: o.ministry as never } : {}) });
        return r.ok ? { aceita: true, texto: r.text, efeitos: r.effects.length, custo: (r as { cost?: number }).cost } : { aceita: false, motivo: r.text };
      }
      if (forma !== 'decreto' && forma !== 'empurrao') return { aceita: false, motivo: `forma desconhecida: ${forma || '(vazia)'}; use kind decree, nudge, order ou program` };
      const t = a.proposta
        ? testProposal(s, { mode: forma === 'decreto' ? 'decree' : 'nudge', request: String(p.title ?? ''), narration: '', ops: list(p.ops) as never, effects: list(p.effects), harsher: list(p.harsher), consequences: list(p.consequences) })
        : testProposal(s, { mode: forma === 'decreto' ? 'decree' : 'nudge', request: '', narration: '', ops: list(a.operacoes) as never, effects: list(a.efeitos), consequences: [] });
      return {
        aceita: t.ok,
        recusados: t.items.filter((x) => x.invalid).map((x) => `${x.kind} ${x.index}: ${x.invalid}`),
        aceitos: t.items.filter((x) => !x.invalid).map((x) => x.label).slice(0, 10),
        numeros: t.diffs.slice(0, 8).map((d) => `${d.id}${d.gone ? ' desaparece' : `: ${d.rows.map((r) => `${r.label} ${r.before}→${r.after}`).join(', ')}`}`),
        preco: t.price.map((p) => p.text),
      };
    }
    case 'termos_possiveis':
    case 'propor_termo':
    case 'retirar_termo':
    case 'avaliar_minuta':
      return peaceTool(ctx, name, a);
    // spec 0.18.0 com-2: the War Commission
    case 'guerra_situacao':
    case 'teatros':
    case 'mares':
    case 'comandantes':
    case 'inimigo':
    case 'provincias_guerra':
    case 'testar_plano':
      return runWarTool(ctx, name, a);
    default:
      return { erro: `tool desconhecida: ${name}` };
  }
}

/** The tool definitions an LLM function gets (all of them by default), in the shape the API wants. */
export function llmToolDefs(names?: string[]): Omit<LlmToolDef, 'kind'>[] {
  return [...LLM_TOOLS, ...WAR_TOOLS].filter((t) => !names || names.includes(t.name)).map(({ kind: _kind, ...d }) => d);
}

/** gue-7: the peace audience's control tools. `minuta` (the draft), `marcadas` (the provinces the player marked) and
 *  `inclinacao` (the disposition so far) are filled in by the client, never trusted from the model. */
function peaceTool(ctx: Ctx, name: string, a: Record<string, unknown>): unknown {
  const s = ctx.s;
  const me = s.meta.playerState;
  const w = s.wars[String(a.guerra ?? '')] ?? Object.values(s.wars).find((x) => x.attackers.includes(me) || x.defenders.includes(me));
  if (!w || (!w.attackers.includes(me) && !w.defenders.includes(me))) return { erro: 'guerra inexistente ou sem o jogador' };
  const draft = (Array.isArray(a.minuta) ? a.minuta : []) as PeaceTerm[];
  const shift = Number(a.inclinacao ?? 0);
  const norm = (t: unknown): PeaceTerm | null => {
    if (!t || typeof t !== 'object' || typeof (t as { kind?: unknown }).kind !== 'string') return null;
    const x = { ...(t as Record<string, unknown>) } as PeaceTerm;
    if (x.kind === 'province' && !x.to) x.to = me;
    return x;
  };
  const verdict = (d: PeaceTerm[]) => {
    const v = evaluateDraft(ctx, w, me, d, shift);
    return { custo: v.cost, placar: v.budget, margem: v.margin, aceita: v.accept, motivo: v.reason, lider: v.leader, revanchismo: v.revanchism };
  };
  if (name === 'termos_possiveis') return possibleTerms(ctx, w, me, Array.isArray(a.marcadas) ? (a.marcadas as string[]) : []).map((t) => ({ termo: t.term, rotulo: t.label, custo: t.cost, nota: t.note }));
  if (name === 'avaliar_minuta') return verdict(draft);
  const t = norm(a.termo);
  if (!t) return { erro: 'termo inválido: use um objeto como termos_possiveis devolve' };
  if (name === 'retirar_termo') {
    const k = JSON.stringify(t);
    const next = draft.filter((x) => JSON.stringify(norm(x)) !== k);
    return { minuta: next, avaliacao: verdict(next) };
  }
  const why = checkTerm(ctx, w, me, draft, t);
  if (why) return { recusado: why, minuta: draft, avaliacao: verdict(draft) };
  const next = [...draft, t];
  return { minuta: next, avaliacao: verdict(next) };
}

/** spec 0.11.0 rnk-5: the rankings year by year (the January lines every state keeps, and the GDP series) */
function rankHistoryTool(s: GameState, cat: string, a: Record<string, unknown>) {
  const from = Number(a.desde) || s.meta.date.year - 20;
  const PT_OF = Object.fromEntries(RANK_CATS.map((c) => [c, RANK_PT_KEY[c]]));
  const noteIx = (c: string) => (RANK_CATS as string[]).indexOf(c);
  if (a.estado) {
    const id = findState(s, a.estado);
    if (!id) return notFound('Estado', a.estado);
    const st = s.states[id];
    const gdp = new Map((st.economy?.history ?? []).map((h) => [h.year, h]));
    const lines = (st.rankHistory ?? []).filter((h) => h.year >= from);
    if (!lines.length) return { id, nome: st.name, historico: 'sem anos registrados desde ' + from };
    return {
      id,
      nome: st.name,
      anos: lines.map((h) => ({
        ano: h.year,
        poder: h.power,
        pontuacao: { valor: h.score, pos: h.scorePos },
        ...(h.notes ? { notas: Object.fromEntries(RANK_CATS.map((c, i) => [PT_OF[c], h.notes![i]])) } : {}),
        ...(gdp.get(h.year) ? { pib: Math.round(gdp.get(h.year)!.gdp), pibPorHabitante: Math.round(gdp.get(h.year)!.perHead * 100) / 100 } : {}),
      })),
    };
  }
  if (cat !== 'power' && cat !== 'score' && noteIx(cat) < 0) return { erro: `categoria desconhecida: ${a.categoria}` };
  const n = Math.max(1, Math.min(20, Number(a.quantos) || 8));
  const live = Object.values(s.states).filter((st) => !st.dead && st.rankHistory?.length);
  const last = (st: (typeof live)[number]) => st.rankHistory![st.rankHistory!.length - 1];
  const top = live.sort((x, y) => last(x).power - last(y).power || (x.id < y.id ? -1 : 1)).slice(0, n);
  const pick = (h: NonNullable<(typeof live)[number]['rankHistory']>[number]) => (cat === 'power' ? h.power : cat === 'score' ? h.score : h.notes?.[noteIx(cat)]);
  return {
    categoria: cat === 'power' ? 'poder (posição)' : cat === 'score' ? 'pontuação' : `${PT_OF[cat]} (nota 0–100)`,
    estados: top.map((st) => ({ id: st.id, nome: st.name, serie: st.rankHistory!.filter((h) => h.year >= from && pick(h) !== undefined).map((h) => [h.year, pick(h)]) })),
  };
}

/** spec 0.20.0 bal-7: a review, short — what the Advisor and the Chronicle read */
function reviewTool(s: GameState, ano?: string) {
  if (ano === 'atual') {
    const top = ['treasury', 'stability', 'legitimacy', 'prestige', 'debt'];
    return { periodo: 'em curso', causas: Object.fromEntries(top.map((m) => [m, runningCauses(s, m).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 6).map((c) => `${c.label} (${c.who}): ${c.value}`)])) };
  }
  const rv = reviewView(s, ano);
  if (!rv) return { erro: 'Ainda não há balanço: o primeiro sai em janeiro.' };
  const label = (m: string) => rv.metrics[m] ?? m;
  const fx = (f: Record<string, number>) => Object.entries(f).map(([m, v]) => `${label(m)} ${v > 0 ? '+' : ''}${v}`).join(', ');
  return {
    ano: rv.id,
    frase: rv.verdict,
    numeros: rv.top.map((t) => `${t.label}: ${t.from} → ${t.to}`),
    causas: Object.fromEntries(Object.entries(rv.numbers).filter(([m]) => m !== 'budget').map(([m, cs]) => [label(m), cs.slice(0, 6).map((c) => `${c.label} (${c.who}): ${c.value}`)])),
    decisoes: rv.decisions.slice(0, 30).map((d) => ({ titulo: d.title, quem: d.who === 'cabinet' ? `${d.by ?? 'ministro'} (${d.ministry ?? 'gabinete'})` : d.who, efeitos: fx(d.fx), veredito: d.verdict, porque: d.why, antiga: d.old || undefined })),
    de_fora: rv.world.map((w) => `${w.label}: ${fx(w.fx)}`),
    rankings: rv.ranks.filter((r) => r.from !== undefined && r.from !== r.to).map((r) => `${rv.rankLabels[r.key] ?? r.key}: ${r.from}º → ${r.to}º`),
    explicado: `${Math.round(rv.explained * 100)}% das mudanças vieram de decisões`,
  };
}
