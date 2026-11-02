// pt-BR formatting helpers and label dictionaries for the UI.

const nf0 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 0 });

export function n0(v: number | undefined | null): string {
  return v == null || Number.isNaN(v) ? '—' : nf0.format(v);
}
export function n1(v: number | undefined | null): string {
  return v == null || Number.isNaN(v) ? '—' : nf1.format(v);
}
const nf2 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
/** Money per month: two decimals below 1 (small states earn cents), one above. */
export function nm(v: number | undefined | null): string {
  return v == null || Number.isNaN(v) ? '—' : Math.abs(v) < 1 ? nf2.format(v) : nf1.format(v);
}
export function signed(v: number, digits = 1): string {
  const s = digits === 0 ? nf0.format(Math.abs(v)) : nf1.format(Math.abs(Math.round(v * 10) / 10));
  if (Math.abs(v) < 0.05) return '0';
  return (v > 0 ? '+' : '−') + s;
}
export function pct(v: number): string {
  return `${Math.round(v * 100)}%`;
}
/** population in thousands → "1,55 mi" / "450 mil" */
export function pop(thousands: number): string {
  if (thousands >= 1000) return `${nf1.format(thousands / 1000)} mi`;
  return `${nf0.format(thousands)} mil`;
}
export function ordinal(n: number): string {
  return `${n}º`;
}

export const MONTHS_PT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

/** keys coming from engine breakdowns (ASCII) → readable pt-BR */
const KEY_PT: Record<string, string> = {
  impostos: 'Impostos',
  tarifas: 'Tarifas',
  comercio: 'Comércio exterior',
  juros_emprestimos: 'Juros de empréstimos',
  programas_regionais: 'Obras e socorro regionais',
  juros_recebidos: 'Juros recebidos',
  obras: 'Obras',
  alavancas: 'Subsídios e prêmios',
  ambicoes_extra: 'Ambições acima da capacidade',
  regioes: 'Regiões',
  ambicoes: 'Ambições fracassadas',
  'voz dos insatisfeitos': 'Voz dos insatisfeitos',
  colonias: 'Colônias',
  tributos: 'Tributos',
  opio: 'Ópio',
  exercito: 'Exército',
  marinha: 'Marinha',
  administracao: 'Administração',
  juros: 'Juros da dívida',
  social: 'Gastos sociais',
  garantias: 'Garantias de juros',
  remessas: 'Remessas ao exterior',
  capital: 'Capital investido',
  educacao: 'Educação',
  infraestrutura: 'Infraestrutura',
  industria: 'Indústria',
  relacoes: 'Relações',
  ameaca: 'Ameaça',
  interesse: 'Interesse',
  tracos: 'Traços do governante',
  favores: 'Favores',
  audiencia: 'Audiências',
  tropas: 'Tropas',
  qualidade: 'Qualidade',
  general: 'General',
  suprimento: 'Suprimento',
  moral: 'Moral',
  terreno: 'Terreno',
  fortaleza: 'Fortaleza',
  postura: 'Postura',
  legitimidade: 'Legitimidade',
  guerra: 'Guerra',
  reforma: 'Reforma recente',
  preco: 'Preço oferecido',
  contrapartidas: 'Contrapartidas',
  uniao_aduaneira: 'União aduaneira',
  nacao_comum: 'Nação comum',
  ameaca_comum: 'Ameaça comum',
  casamento: 'Casamento dinástico',
  sem_herdeiro: 'Sem herdeiro',
  compensacao: 'Compensação ao soberano',
  plebiscito: 'Plebiscito',
  confederacao: 'Já confederados',
  instabilidade: 'Instabilidade',
  potencias: 'Medo das grandes potências',
  pacote: 'Pacote',
  contraproposta: 'Proposta deles',
  soberania: 'Perda de soberania',
  nucleo: 'Província de núcleo',
  coracao: 'Mesma cultura do vendedor',
  ambicao: 'Na ambição do vendedor',
  isolada: 'Isolada (ilha ou enclave)',
  agitacao: 'Povo que quer sair',
  financas: 'Aperto financeiro',
  vendedor_em_guerra: 'Vendedor em guerra',
  distancia: 'Distância',
  casas_distantes: 'Casas reinantes distantes',
  rival_comum: 'Rival comum',
  exposta: 'Exposta a um rival',
  vizinho_perigoso: 'Vizinho perigoso',
  sua_forca: 'A sua força',
  crise_financeira: 'Tesouro em crise',
  mesma_cultura: 'Mesma cultura',
  mesma_religiao: 'Mesma religião',
  orgulho: 'Orgulho',
  degrau: 'Degrau pedido',
  tributo: 'Tributo',
  independencia: 'Independência de vocês',
};
export function keyPt(k: string): string {
  if (KEY_PT[k]) return KEY_PT[k];
  const s = k.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export const TIER_PT: Record<string, string> = {
  great_power: 'Grandes potências',
  secondary: 'Potências secundárias',
  minor: 'Estados menores',
  insurgent: 'Insurgentes',
};
export const TIER_PT_ONE: Record<string, string> = {
  great_power: 'grande potência',
  secondary: 'potência secundária',
  minor: 'Estado menor',
  insurgent: 'insurgente',
};

export const GOVERNMENT_PT: Record<string, string> = {
  absolute_monarchy: 'monarquia absoluta',
  constitutional_monarchy: 'monarquia constitucional',
  parliamentary_monarchy: 'monarquia parlamentar',
  republic: 'república',
  dictatorship: 'ditadura',
  theocracy: 'teocracia',
  confederation: 'confederação',
};
export const IDEOLOGY_PT: Record<string, string> = {
  reactionary: 'reacionária',
  conservative: 'conservadora',
  liberal: 'liberal',
  radical: 'radical',
  socialist: 'socialista',
  nationalist: 'nacionalista',
  clerical: 'clerical',
};
export const TERRAIN_PT: Record<string, string> = {
  plains: 'planícies',
  hills: 'colinas',
  mountains: 'montanhas',
  forest: 'floresta',
  marsh: 'pântano',
  desert: 'deserto',
  coast: 'litoral',
};
export const INVEST_PT: Record<string, string> = {
  railway: 'Ferrovia',
  industry: 'Indústria',
  schools: 'Escolas',
  university: 'Universidade',
  fortress: 'Fortaleza',
  port: 'Porto',
  barracks: 'Quartel',
  arsenal: 'Arsenal',
  naval_base: 'Base naval',
  police: 'Guarda Civil',
  mine: 'Minas',
};
export const POSTURE_PT: Record<string, string> = {
  attack: 'Atacar',
  hold: 'Manter',
  siege: 'Sitiar',
  raid: 'Incursões',
};
export const LEVEL_PT: Record<string, string> = { low: 'Baixo', medium: 'Médio', high: 'Alto' };
export const BUDGET_PT: Record<string, string> = {
  army: 'Exército',
  navy: 'Marinha',
  education: 'Educação',
  infrastructure: 'Infraestrutura',
  industry: 'Indústria',
};
export const ROLE_PT: Record<string, string> = {
  ruler: 'Governante',
  heir: 'Herdeiro',
  head_of_government: 'Chefe de governo',
  foreign_minister: 'Ministro do Exterior',
  minister: 'Ministro',
  general: 'General',
  admiral: 'Almirante',
  diplomat: 'Diplomata',
  pretender: 'Pretendente',
  agitator: 'Agitador',
  cleric: 'Clérigo',
  industrialist: 'Industrial',
};
export const MOVEMENT_KIND_PT: Record<string, string> = {
  liberal: 'liberal',
  nationalist: 'nacionalista',
  socialist: 'socialista',
  reactionary: 'reacionário',
  clerical: 'clerical',
  separatist: 'separatista',
  pan_national: 'pan-nacional',
};
export const MOVEMENT_GOAL_PT: Record<string, string> = {
  reform: 'reformas',
  independence: 'independência',
  unification: 'unificação',
  restoration: 'restauração',
  republic: 'república',
  autonomy: 'autonomia',
};
export const DOCTRINE_PT: Record<string, string> = {
  linear: 'linear',
  rifled: 'fuzil raiado',
  breech: 'retrocarga',
  modern: 'moderna',
};
export const CHRONICLE_KIND_ICON: Record<string, string> = {
  'war.declared': 'war',
  'war.peace': 'peace',
  battle: 'war',
  revolt: 'revolt',
  'regime.change': 'government',
  reform: 'reform',
  treaty: 'treaty',
  congress: 'congress',
  succession: 'crown',
  'nation.formed': 'nation',
  'nation.released': 'flag',
  milestone: 'milestone',
  'director.offer': 'opportunity',
  'director.choice': 'target',
  'editor.intervention': 'editor',
  'economy.crisis': 'economy_crisis',
  colony: 'colonies',
  exterior: 'globe',
  news: 'news',
};
export const CHRONICLE_KIND_PT: Record<string, string> = {
  'war.declared': 'Guerra',
  'war.peace': 'Paz',
  battle: 'Batalha',
  revolt: 'Revolta',
  'regime.change': 'Regime',
  reform: 'Reforma',
  treaty: 'Tratado',
  congress: 'Congresso',
  succession: 'Sucessão',
  'nation.formed': 'Nação formada',
  'nation.released': 'Nação libertada',
  milestone: 'Ambição',
  'director.offer': 'Oportunidade',
  'director.choice': 'Decisão',
  'editor.intervention': 'Intervenção',
  'economy.crisis': 'Crise',
  colony: 'Colônia',
  exterior: 'Exterior',
  news: 'Notícia',
};
export const ATTITUDE_TONE: Record<string, 'good' | 'bad' | 'neutral'> = {
  amigável: 'good',
  protetor: 'good',
  hostil: 'bad',
  ameaçado: 'bad',
  dominador: 'bad',
};
export function toneOf(att?: string): 'good' | 'bad' | 'neutral' {
  if (!att) return 'neutral';
  return ATTITUDE_TONE[att] ?? 'neutral';
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}
/** "1 mês", "5 meses": the one way months are written */
export function months(n: number): string {
  return plural(n, 'mês', 'meses');
}
