// DSL vocabulary for the Director system prompt, generated from packages/shared/src/dsl-vocab.ts
// (single source of truth: weights and caps come from there, never hand-copied).
import { EFFECT_ORDERS, DSL_CB_TYPES, DSL_WAR_GOALS, CONDITIONS, EFFECTS, GROUP_TYPES, VALUE_PATHS, TRAITS, THEMES, TREATY_TYPES, REFORM_IDS, GOVERNMENTS, IDEOLOGIES, MOVEMENT_KINDS, MOVEMENT_GOALS, CHARACTER_ROLES, TIERS, TECH_AREAS, ERAS } from '@mp/shared';
import type { ArgKind } from '@mp/shared';

const ARG_PT: Partial<Record<ArgKind, string>> = {
  state: 'Estado',
  province: 'Província',
  provinces: '[Província…]',
  states: '[Estado…]',
  nation: 'Nação',
  religion: 'Religião',
  culture: 'Cultura',
  cultureOrNull: 'Cultura|null',
  government: 'Governo',
  ideology: 'Ideologia',
  reform: 'Reforma',
  number: 'n',
  string: 'texto',
  value: 'Valor',
  treatyType: 'TipoTratado',
  tier: 'Nível',
  movementKind: 'TipoMovimento',
  movement: 'Movimento',
  goal: 'Objetivo',
  character: 'Personagem',
  role: 'Papel',
  trait: 'Traço',
  yearMonth: '"AAAA-MM"',
  era: 'Era',
  cond: 'Cond',
  conds: 'Cond…',
  techArea: 'ÁreaTec',
  colony: 'Colônia',
  externalPower: 'PotênciaExterna',
  addRemove: '"add"|"remove"',
  cbType: 'TipoCB',
  warGoal: 'ObjetivoGuerra',
  eventId: 'idEvento',
  object: '{spec}',
  any: 'valor',
  group: 'Grupo',
  party: 'Partido',
  law: 'Lei',
};

/** optional trailing arguments are marked with "?" (spec 0.5.0: diplo.convokeCongress options) */
const sig = (name: string, args: ArgKind[], optional = 0) => `["${name}"${args.map((a, i) => `, ${ARG_PT[a] ?? a}${i >= args.length - optional ? '?' : ''}`).join('')}]`;

/** Effects with weight and cap, one per line. */
export function effectsVocabulary(): string {
  const lines: string[] = [];
  for (const [name, def] of Object.entries(EFFECTS)) {
    const numeric = def.args.includes('number') && !['diplo.grantCb', 'diplo.treaty', 'event.schedule', 'movement.spawn'].includes(name);
    const weight = numeric ? `peso ${def.weight} por unidade de |n|` : `peso ${def.weight}`;
    const cap = def.cap !== undefined ? `; limite ±${def.cap}` : '';
    const forb = def.directorForbidden ? ' — PROIBIDO ao Diretor' : '';
    lines.push(`- ${sig(name, def.args, def.optional)} — ${def.description}; ${weight}${cap}${forb}`);
  }
  return [
    'Efeitos com prefixo `state.` aplicam-se ao Estado do jogador; para outro Estado use `["as", "RUS", ["state.armySize", 20]]`.',
    'Peso de um efeito numérico = peso × |n| (ex.: ["state.relations", "GBR", 5] pesa 0,2 × 5 = 1). O peso de uma proposta é o da sua escolha mais pesada; a soma das oportunidades não pode passar do orçamento.',
    '`state.treasury` é limitado a 1 ano de receita. `diplo.declareWar` nunca contra o jogador. Qualquer efeito fora desta lista é rejeitado.',
    'Congresso e mediação precisam de substância: `diplo.convokeCongress` só com um tema ligado a uma guerra viva (o id da guerra em {war}, ou uma das partes, ou uma província de uma das partes no tema) ou a um Estado que tomou terras nos últimos dez anos ({subject}); `diplo.mediate` só entre dois Estados em disputa (guerra, exigência ou tratado em revisão). Sem isso, a proposta é rejeitada. Obras (`province.development`, `industry`, `infrastructure`, `literacy`) só em províncias do próprio Estado.',
    ...lines,
  ].join('\n');
}

/** spec 0.12.0 dsl-1: the effects an order of the government may use, with the reach of each, generated from the DSL */
export function ordersVocabulary(): string {
  const reach: Record<string, string> = { own: 'só no seu Estado', 'subject-government': 'só no governo de um vassalo ou protetorado (via "as"); custo de lealdade dobrado' };
  const lines: string[] = [];
  for (const [name, def] of Object.entries(EFFECTS)) {
    const policy = EFFECT_ORDERS[name];
    if (!policy || policy === 'never' || name === 'as') continue;
    const numeric = def.args.includes('number');
    const cap = def.cap !== undefined ? `; limite ±${def.cap} (programa: ±${def.cap / 4} por mês)` : '';
    lines.push(`- ${sig(name, def.args, def.optional)} — ${def.description}; peso ${def.weight}${numeric ? ' por unidade de |n|' : ''}${cap}${reach[policy] ? ` — ${reach[policy]}` : ''}`);
  }
  return [
    'Efeitos `state.*` sem Estado no argumento valem para o seu Estado; para um dependente use `["as", "<id>", ["state.stability", 5]]` (também `["as", "<id>", ["bill.open", {…}]]` para abrir uma pauta lá).',
    'Qualquer efeito fora desta lista é recusado: guerra, paz, tratados, fronteiras, mortalidade, tesouro, prestígio, infâmia, leis diretas.',
    'Uma região inteira (Andaluzia, Sul do Brasil…) vale no lugar de uma província: `["province.unrest", "region:bra_south", -5]` age em cada província sua (ou do dependente) da região, até 12. Os ids das regiões vêm da ferramenta `regioes`.',
    ...lines,
  ].join('\n');
}

/** Condition grammar (docs/04 § 7.1). */
export function conditionGrammar(): string {
  const lines = Object.entries(CONDITIONS).map(([op, def]) => `- ${sig(op, def.args)} — ${def.description}`);
  return [
    'Condições são S-expressions em JSON. Valor := número | texto | ["get", caminho].',
    `Caminhos de "get": state.<id>.{${VALUE_PATHS.state.join(', ')}}; province.<id>.{${VALUE_PATHS.province.join(', ')}}; diplomacy.relations.<A>:<B>; world.{${VALUE_PATHS.world.join(', ')}}.`,
    '`random` é proibido em marcos de ambição.',
    ...lines,
    '',
    'Enumerações:',
    `- Governo: ${GOVERNMENTS.join(', ')}`,
    `- Ideologia: ${IDEOLOGIES.join(', ')}`,
    `- Reforma: ${REFORM_IDS.join(', ')} (níveis 0–3; immigration 0–2: fechada, seletiva, aberta; emigration 0–1: restrita, livre); Lei: as reformas e "tariff" (0–2)`,
    `- TipoGrupo: ${GROUP_TYPES.join(', ')}. Grupo = id "<ESTADO>.<tipo>" (ou "<ESTADO>.<tipo>_<n>"); Partido = id "<ESTADO>.<slug>" (veja o briefing)`,
    `- TipoTratado: ${TREATY_TYPES.join(', ')}`,
    `- Nível: ${TIERS.join(', ')}`,
    `- TipoMovimento: ${MOVEMENT_KINDS.join(', ')}; Objetivo: ${MOVEMENT_GOALS.join(', ')}`,
    `- Papel: ${CHARACTER_ROLES.join(', ')}`,
    `- Traço: ${TRAITS.join(', ')}`,
    `- ÁreaTec: ${TECH_AREAS.join(', ')}; Era: ${ERAS.map((e) => `${e.id} (${e.year})`).join(', ')}`,
    `- Tema: ${THEMES.join(', ')}`,
    `- TipoCB (casus belli de diplo.grantCb): ${DSL_CB_TYPES.join(', ')}. Restaurar um governo deposto é counter_revolution; não confunda com ObjetivoGuerra.`,
    `- ObjetivoGuerra (de diplo.declareWar): ${DSL_WAR_GOALS.join(', ')}. Tomar terras é conquer; restaurar um governo deposto é regime.`,
  ].join('\n');
}
