// Deterministic briefing for LLM calls (docs/04 § 5). Stable parts first (cache-friendly).
import { factionsLine } from '../systems/subgroups';
import { grudgeActions } from '../systems/grudge';
import { limitationOf } from '../systems/punitive';
import { unequalAgainst } from '../systems/colonial';
import { CLAUSE_PT, visibleClauses } from '../systems/treaties';
import { OPINION_PT, opinionOf, opinionWeight } from '../systems/opinion';
import { rivalsOf } from '../systems/rivals';
import { interestsOf } from '../systems/regions';
import { openPlays } from '../systems/plays';
import type { Ambition, StateId } from '@mp/shared';
import { formatDatePt, sortedIds } from '@mp/shared';
import type { Ctx } from '../ctx';
import { prestigeRanking } from '../systems/rank';
import { gdpGrowth, gdpMoney, gdpPerHeadMoney } from '../systems/gdp';
import { attitude } from '../systems/diplomacy';
import { GOVERNMENT_PT, IDEOLOGY_PT, TREATY_PT } from '../rules/describe';
import { quarterBudget } from './budget';
import { memoryBlock } from '../systems/memory';
import { cabinetName, cabinetSeats } from '../systems/parliament';
import { governors, lawName, partyLabel, politicsSignals } from '../systems/factions';
import { countBill, projectBill } from '../systems/bills';
import type { Parliament } from '@mp/shared';
import { LAW_IDS } from '@mp/shared';
import { evaluatePath, pathOf } from '../systems/road';
import { LAW_PERMITS } from '../systems/laws';
import { lawLevel, LAW_PT } from '../systems/factions';
import { courtLine } from '../systems/court';
import { pressLine } from '../systems/press';
import { governmentAgenda } from '../systems/govagenda';

/** World summary: rebuilt each January (stable for a year → prompt cache). */
export function worldSummary(ctx: Ctx): string {
  if (ctx.s.director.worldSummary.year === ctx.date.year && ctx.s.director.worldSummary.text) return ctx.s.director.worldSummary.text;
  const ranking = prestigeRanking(ctx);
  const lines: string[] = [];
  lines.push(`Ano de ${ctx.date.year}. Potências por ${ctx.bal.features.power ? 'Poder' : 'prestígio'}: ${ranking.slice(0, 8).map((id) => `${ctx.stateName(id)} [${id}]`).join(', ')}.`);
  for (const id of ranking.filter((x) => ctx.s.states[x].tier === 'great_power')) {
    const st = ctx.s.states[id];
    const ruler = ctx.s.characters[st.ruler];
    const amb = ctx.s.ambitions.ai[id];
    const strong = st.movements.map((m) => ctx.s.movements[m]).filter((m) => m && !m.dead && m.strength > 35).map((m) => `${m.name} [${m.id}] ${Math.round(m.strength)}`);
    lines.push(
      `${st.name} [${id}]: ${GOVERNMENT_PT[st.government]}, ideologia ${IDEOLOGY_PT[st.rulingIdeology]}, governante ${ruler?.name ?? '?'} [${st.ruler}]; estabilidade ${Math.round(st.stability)}, exército ${Math.round(st.army.size)} mil, marinha ${st.navy.ships}${economyFacts(ctx, id)}; opinião pública ${OPINION_PT(opinionOf(ctx, id))} (${Math.round(opinionOf(ctx, id))}, peso ${opinionWeight(ctx, id)}); inclinação: ${amb?.title ?? 'incerta'}${strong.length ? `; movimentos fortes: ${strong.join(', ')}` : ''}.`,
    );
  }
  // spec 0.10.0 riv-6: the declared rivalries, for border incidents and colonial races
  const rv = ranking
    .slice(0, 16)
    .filter((id) => rivalsOf(ctx, id).length)
    .map((id) => `${ctx.stateName(id)} → ${rivalsOf(ctx, id).map((x) => ctx.stateName(x)).join(', ')}`);
  if (rv.length) lines.push(`Rivalidades declaradas: ${rv.join('; ')}.`);
  // spec 0.10.0 tra-5: the secret clauses the Director may know: the player's own and the leaked ones
  const secrets = ctx.s.diplomacy.treaties.flatMap((t) => visibleClauses(t, ctx.player).filter((c) => c.secret).map((c) => `${t.members.map((m) => ctx.stateName(m)).join('–')}: ${CLAUSE_PT[c.kind]}${c.leaked ? ' (vazada)' : ' (secreta, do jogador; não revele)'}`));
  if (secrets.length) lines.push(`Cláusulas secretas conhecidas: ${secrets.join('; ')}.`);
  const wars = sortedIds(ctx.s.wars).map((w) => ctx.s.wars[w]);
  if (wars.length) lines.push(`Guerras: ${wars.map((w) => `${w.name} (${w.attackers.map((x) => ctx.stateName(x)).join('/')} × ${w.defenders.map((x) => ctx.stateName(x)).join('/')}, war score ${w.warScore})`).join('; ')}.`);
  const open = ctx.s.diplomacy.congresses.filter((c) => c.status === 'open');
  if (open.length) lines.push(`Congressos em curso: ${open.map((c) => `${c.city}: ${c.topic}`).join('; ')}.`);
  lines.push(`Concerto da Europa: coesão ${Math.round(ctx.s.diplomacy.concert.cohesion)}${ctx.s.diplomacy.concert.active ? '' : ' (inativo)'}.`);
  const text = lines.join('\n');
  ctx.s.director.worldSummary = { year: ctx.date.year, text };
  return text;
}

/** spec 0.10.0 pib-15/rnk-4: the GDP, its growth, the income per head and the places, for the Director's world facts */
function economyFacts(ctx: Ctx, id: StateId): string {
  const out: string[] = [];
  if (ctx.bal.features.gdp) {
    const gr = gdpGrowth(ctx, id);
    out.push(`PIB ${Math.round(gdpMoney(ctx, id))}${gr !== undefined ? ` (${gr >= 0 ? '+' : ''}${String(gr).replace('.', ',')}% no ano)` : ''}, renda por mil habitantes ${String(Math.round(gdpPerHeadMoney(ctx, id) * 100) / 100).replace('.', ',')}`);
  }
  const r = ctx.bal.features.power ? ctx.s.states[id]?.ranks : undefined;
  if (r) {
    // spec 0.11.0 rnk-5: the trend, from the January lines (ten years back, or the oldest)
    const h = ctx.s.states[id]?.rankHistory ?? [];
    const then = h.find((x) => x.year >= ctx.date.year - 10);
    const trend = then && then.year < ctx.date.year ? ` (em ${then.year}: ${then.power}º em Poder, pontuação ${then.score})` : '';
    out.push(`${r.pos.power}º em Poder, ${r.pos.score}º em pontuação (${r.score})${trend}`);
  }
  // spec 0.10.0 gue-6/col-1: the limits it lives under, its revanchism, the unequal treaties it suffers
  const st = ctx.s.states[id];
  const lim = limitationOf(ctx, id);
  if (lim?.limits) out.push(`limitado por tratado até ${lim.expires?.year ?? '?'} (${[lim.limits.army !== undefined ? `exército ${lim.limits.army} mil` : '', lim.limits.navy !== undefined ? `${lim.limits.navy} navios` : '', lim.limits.reparations ? `reparações ${lim.limits.reparations}% do PIB` : ''].filter(Boolean).join(', ')})`);
  const rev = Object.entries(st?.revanchism ?? {}).filter(([, v]) => v >= 20).sort((a, b) => b[1] - a[1]);
  if (rev.length) out.push(`revanchismo contra ${rev.map(([k, v]) => `${k} ${Math.round(v)}`).join(', ')}`);
  const uneq = unequalAgainst(ctx, id);
  if (uneq.length) out.push(`sofre tratado desigual de ${uneq.map((t) => t.members[0]).join(', ')}`);
  return out.length ? `; ${out.join('; ')}` : '';
}

function ambitionBlock(ctx: Ctx, a: Ambition | undefined): string {
  if (!a) return 'Sem ambição ativa: modo reconstrução. Proponha oportunidades de recuperação (estabilidade, finanças, alianças, reformas) e poucas complicações; nada que dependa de marcos.';
  const ms = a.milestones.map((m) => `- [${m.achievedOn ? 'x' : ' '}] ${m.id}: ${m.title} — condição ${JSON.stringify(m.condition)}${m.hint ? ` (dica: ${m.hint})` : ''}`).join('\n');
  const ants = a.antagonists.map((x) => `${x.state ?? x.movement ?? x.character}: ${x.why}`).join('; ');
  // spec 0.8.0 amb-4: the road and what is missing
  const road = evaluatePath(ctx, a.owner, pathOf(ctx, a));
  const roadText = road.length ? `\nCaminho (o gabinete e a IA seguem): ${road.map((r) => `[${r.done ? 'x' : ' '}] ${r.label} (${r.now})${r.against && !r.done ? `; contra: ${r.against}` : ''}`).join('; ')}.` : '';
  return `Ambição "${a.title}" (${a.text}). Plausibilidade ${a.plausibility}. Progresso ${Math.round(a.progress * 100)}%${a.deadline ? `, prazo ${formatDatePt(a.deadline)}` : ''}.\nMarcos:\n${ms}\nAntagonistas: ${ants || 'nenhum'}.${roadText}`;
}

/** spec 0.8.0 lei-3: what the player's laws allow and forbid today, from the same table the actions check */
/** spec 0.9.0 pop-9: the player's people in one line — growth, poverty, who leaves and where to, who arrives and from where */
function populationLine(ctx: Ctx, id: StateId): string {
  const h = ctx.s.states[id]?.demography ?? [];
  const r = h.at(-1);
  if (!r) return '';
  const net = r.births - r.deaths - r.emig + r.immig;
  const g = r.pop > net ? (net / (r.pop - net)) * 100 : 0;
  const k = (x: number) => (x >= 1000 ? `${(x / 1000).toFixed(1)} mi` : `${Math.round(x)} mil`);
  const top = (l: [StateId, number][]) => l.slice(0, 3).map(([x, v]) => `${ctx.stateName(x)} ${k(v)}`).join(', ');
  return `População do jogador (${r.year}): ${k(r.pop)}, ${g >= 0 ? '+' : ''}${g.toFixed(1)}%/ano; pobreza média ${r.poverty}/100; emigrantes ${k(r.emig)}${r.dest.length ? ` (para ${top(r.dest)})` : ''}; imigrantes ${k(r.immig)}${r.orig.length ? ` (de ${top(r.orig)})` : ''}${r.shock ? `; ${k(r.shock)} mortos por epidemia ou fome` : ''}. Pobreza alta pede eventos de fome, emigração e greve; você pode usar province.mortality e province.poverty dentro do orçamento de complicações.`;
}

function permissionsBlock(ctx: Ctx, id: StateId): string {
  const lines: string[] = [];
  for (const law of LAW_IDS) for (const l of LAW_PERMITS[law]?.(lawLevel(ctx, id, law)) ?? []) lines.push(`${LAW_PT[law]}: ${l.kind === 'permit' ? 'permite' : 'proíbe'} ${l.text}`);
  return lines.length ? `Leis do jogador, o que permitem e proíbem hoje: ${lines.join('; ')}.` : '';
}

export function recentProposals(ctx: Ctx): string {
  const rec = ctx.s.director.proposals.filter((p) => ctx.turn - p.turn <= 24);
  if (!rec.length) return 'Nenhuma proposta recente.';
  return rec.map((p) => `- ${p.kind} "${p.title}" [${p.anchors.join(', ')}] tema ${p.theme ?? '-'} → escolha: ${p.choice ?? '(pendente)'}`).join('\n');
}

export function anchorIds(ctx: Ctx, player: StateId): string {
  const st = ctx.s.states[player];
  const mine = ctx.provincesOf(player);
  const neighborProvs = new Set<string>();
  for (const p of mine) for (const n of ctx.adjacency(p)) if (ctx.s.provinces[n]?.owner !== player) neighborProvs.add(n);
  // the player's own people first (leaders first, at most 24), then the great powers' and the neighbours' leaders,
  // then the rest; 40 in all (sorting by id alone cut whole states out alphabetically)
  const LEADERS = ['ruler', 'head_of_government', 'foreign_minister'];
  const near = new Set([...neighborProvs].map((p) => ctx.s.provinces[p]?.owner).filter(Boolean));
  const rankOf = (c: (typeof ctx.s.characters)[string]) => (c.state === player ? (LEADERS.includes(c.role) ? 0 : 1) : ctx.s.states[c.state]?.tier === 'great_power' || near.has(c.state) ? 2 : 3);
  const pool = sortedIds(ctx.s.characters)
    .map((c) => ctx.s.characters[c])
    .filter((c) => !c.died && (c.state === player || LEADERS.includes(c.role)) && ctx.exists(c.state))
    .map((c) => ({ c, r: rankOf(c) }))
    .sort((a, b) => a.r - b.r || (a.c.id < b.c.id ? -1 : a.c.id > b.c.id ? 1 : 0));
  const own = pool.filter((x) => x.r <= 1).slice(0, 24);
  const chars = [...own, ...pool.filter((x) => x.r > 1)].slice(0, 40).map((x) => x.c);
  // 0.17.5: the player's movements and the strong ones nearby or in a great power (not every one in the world)
  const movs = sortedIds(ctx.s.movements)
    .map((m) => ctx.s.movements[m])
    .filter((m) => !m.dead && (m.state === player || (m.strength > 40 && (near.has(m.state) || ctx.s.states[m.state]?.tier === 'great_power'))));
  const treaties = ctx.treatiesOf(player).map((t) => `${t.id} (${TREATY_PT[t.type]}: ${t.members.join(', ')})`);
  // spec 0.5.0 usr-1: a congress needs a live war (or a treaty under revision); the ids let the Director name it
  const wars = sortedIds(ctx.s.wars)
    .map((w) => ctx.s.wars[w])
    .filter((w) => !w.civil)
    .map((w) => `${w.id} (${w.name}: ${w.attackers.join('/')} × ${w.defenders.join('/')})`);
  return [
    `Províncias de ${st.name}: ${mine.map((p) => `${p} (${ctx.provinceName(p)})`).join(', ')}`,
    `Províncias vizinhas: ${[...neighborProvs].sort().map((p) => `${p} (${ctx.provinceName(p)}, ${ctx.s.provinces[p].owner})`).join(', ')}`,
    `Personagens: ${chars.map((c) => `${c.id} (${c.name}, ${c.role}, ${c.state})`).join('; ')}`,
    // no strength here: it moves every month and these ids sit in the cached prefix (the strength is in the situation)
    `Movimentos: ${movs.map((m) => `${m.id} (${m.name}, ${m.state})`).join('; ')}`,
    `Tratados: ${treaties.join('; ') || 'nenhum'}`,
    `Guerras em curso (para diplo.convokeCongress {war} e diplo.mediate): ${wars.join('; ') || 'nenhuma'}`,
  ].join('\n');
}

export function deltaSince(ctx: Ctx, sinceTurn: number, player: StateId): string {
  const entries = ctx.s.chronicle.filter((e) => e.turn >= sinceTurn && (e.importance >= 2 || e.actors.includes(player)));
  const st = ctx.s.states[player];
  const rel = ctx
    .liveStates()
    .filter((x) => x !== player && ctx.s.states[x].tier !== 'insurgent')
    .map((x) => ({ x, r: ctx.relation(player, x) }))
    .sort((a, b) => Math.abs(b.r) - Math.abs(a.r))
    .slice(0, 10)
    .map(({ x, r }) => `${ctx.stateName(x)} [${x}] ${Math.round(r)} (${attitude(ctx, x, player).attitude})`);
  return [
    `Situação de ${st.name}: tesouro ${Math.round(st.treasury)}, receita ${st.income.toFixed(1)}/mês, dívida ${Math.round(st.debt)}, estabilidade ${Math.round(st.stability)}, legitimidade ${Math.round(st.legitimacy)}, prestígio ${Math.round(st.prestige)}, infâmia ${Math.round(st.infamy)}, exército ${Math.round(st.army.size)} mil.${parliamentLine(ctx, st.parliament)}`,
    ...politicsLines(ctx, player),
    ...powersPoliticsLines(ctx, player),
    // spec 0.16.0 ia-2: the court and the press of the year
    ...[courtLine(ctx, player), pressLine(ctx, player)].filter(Boolean),
    `Relações principais: ${rel.join('; ')}.`,
    ...spheresLines(ctx, player),
    `Acontecimentos desde a última chamada:\n${recentEntries(entries, player).map((e) => `- ${formatDatePt(e.date)}: ${e.text}`).join('\n') || '- nada relevante'}`,
  ].join('\n');
}

/** 0.17.5: at most 24 entries, the player's own first (the last 16), then the world's most important; in date order */
function recentEntries<T extends { turn: number; importance: number; actors: string[] }>(entries: T[], player: StateId): T[] {
  if (entries.length <= 24) return entries;
  const mine = entries.filter((e) => e.actors.includes(player)).slice(-16);
  const rest = entries
    .filter((e) => !e.actors.includes(player))
    .map((e, i) => ({ e, i }))
    .sort((a, b) => b.e.importance - a.e.importance || b.i - a.i)
    .slice(0, 24 - mine.length)
    .map((x) => x.e);
  const keep = new Set<T>([...mine, ...rest]);
  return entries.filter((e) => keep.has(e));
}

/** spec 0.17.0 ai-3: one line per great power — its cabinet's cohesion and the groups in action */
export function powersPoliticsLines(ctx: Ctx, player: StateId): string[] {
  const out: string[] = [];
  for (const id of ctx.liveStates()) {
    const st = ctx.s.states[id];
    if (id === player || st.tier !== 'great_power' || !st.politics) continue;
    const lead = st.parliament?.cabinet[0] ? st.politics.parties.find((p) => p.id === st.parliament!.cabinet[0]) : undefined;
    const acts = grudgeActions(ctx, id).map((a) => a.name);
    const bits = [lead ? `gabinete ${lead.short} com coesão ${Math.round(lead.cohesion ?? 0)}` : 'sem câmara', ...acts];
    out.push(`${st.name}: ${bits.join(', ')}`);
  }
  return out.length ? [`Política interna das grandes potências: ${out.join('; ')}.`] : [];
}

/** docs/03 § 3.7: groups, parties, who governs and the pressures for transformation (the Director decides what they become) */
export function politicsLines(ctx: Ctx, id: StateId): string[] {
  const P = ctx.s.states[id]?.politics;
  if (!P) return [];
  const gov = governors(ctx, id);
  const out = [
    `Grupos de interesse (id, tipo, influência, aprovação): ${P.groups.map((g) => `${g.id} "${g.name}" ${g.type} ${Math.round(g.clout)} ${Math.round(g.approval)}${g.banned ? ' BANIDO' : ''}${g.declining ? ' em declínio' : ''}`).join('; ')}.`,
  ];
  if (P.parties.length) out.push(`Partidos (id, nome, família, cadeiras, confiança na Coroa): ${P.parties.map((p) => `${p.id} "${p.name}" ${p.ideology} ${ctx.s.states[id].parliament?.seats[p.id] ?? 0} ${Math.round(p.trust)}${p.banned ? ' BANIDO' : ''}`).join('; ')}.`);
  out.push(gov.kind === 'cabinet' ? `Governa: ${gov.parties.map((p) => p.short).join(' + ') || 'gabinete em formação'}.` : `Círculo do poder: ${gov.groups.map((g) => g.name).join(', ')}.`);
  // the player's preference among the parties (spec 0.5.0 pol-4): the Director may weigh it
  const pref = P.preferred ? P.parties.find((p) => p.id === P.preferred) : undefined;
  if (pref) out.push(`Partido preferido do jogador: ${pref.id} "${pref.name}" (confiança ${Math.round(pref.trust)}); é a escolha padrão quando o gabinete cai.`);
  // spec 0.17.0 age-1: the government's agenda, as the engine computes it (the fit of groups and parties is measured on it)
  const agenda = governmentAgenda(ctx, id);
  if (agenda.length) out.push(`Agenda do governo: ${agenda.map((a) => a.text).join('; ')}.`.slice(0, 220));
  if (P.demand) out.push(`Exigência do governo: ${lawName(P.demand.law)} ${P.demand.dir > 0 ? 'avançar' : 'recuar'} (prazo em ${P.demand.until - ctx.turn} meses).`);
  // spec 0.11.0: the bills in debate (ids for bill.sway), with the count and where it tends to settle
  for (const b of P.bills ?? []) {
    const c = countBill(ctx, id, b);
    out.push(`Pauta em debate ${b.id} "${b.title}" (${b.government ? 'do governo' : 'da oposição'}): ${c.yes} sim, ${c.undecided} indecisos, ${c.no} não; tende a ${projectBill(ctx, id, b).yesFinal}% de sim; ${b.result ? `votada, ${b.result.passed ? 'aprovada' : 'rejeitada'}` : `votação em ${Math.max(0, b.ends - ctx.turn)} meses`}.`);
  }
  // spec 0.17.0 ia-1: the grudge lines, the open threats and the parties' cohesion
  const angry = P.groups.filter((g) => !g.banned && (g.grudge ?? 0) >= 30);
  if (angry.length)
    out.push(`Rancor dos grupos (id rancor: últimas queixas): ${angry.map((g) => `${g.id} ${Math.round(g.grudge ?? 0)}: ${(g.grievances ?? []).slice(-2).map((x) => x.text).join(', ') || '—'}`).join('; ')}.`);
  const threats = P.groups.filter((g) => !g.banned && g.ladder);
  if (threats.length) out.push(`Ameaças abertas: ${threats.map((g) => `${g.name} ${g.ladder!.phase === 'threat' ? `ameaçam o degrau ${g.ladder!.step} em ${Math.max(0, g.ladder!.until - ctx.turn)} meses` : `em ação no degrau ${g.ladder!.step}`}`).join('; ')}.`);
  const parties = P.parties.filter((p) => !p.banned && p.cohesion !== undefined);
  if (parties.length) out.push(`Coesão dos partidos: ${parties.map((p) => `${p.short} ${Math.round(p.cohesion!)}${(p.cohesion ?? 100) < 25 ? ' (à beira da cisão)' : ''}`).join('; ')}.`);
  // spec 0.17.0 sub-3: the subgroups, their shares and the hegemony (faction.create/shift/rename act on these ids)
  const fl = factionsLine(ctx, id);
  if (fl.length) out.push(`Subgrupos (id, fatia, ♛ hegemônico): ${fl.join('; ')}.`);
  if (P.leaveThreat) out.push(`${P.parties.find((p) => p.id === P.leaveThreat!.party)?.short ?? P.leaveThreat.party} ameaçam deixar o gabinete em ${Math.max(0, P.leaveThreat.until - ctx.turn)} meses.`);
  const sig = politicsSignals(ctx, id);
  if (sig.length) out.push(`Pressões de transformação dos grupos (você decide se e quando viram group.transform/group.split ou um partido novo): ${sig.join('; ')}.`);
  return out;
}

/** docs/11 § 11: the player's sphere, interests and the demands that involve it */
function spheresLines(ctx: Ctx, player: StateId): string[] {
  const st = ctx.s.states[player];
  const out: string[] = [];
  const members = ctx.liveStates().filter((x) => ctx.s.states[x].sphereOf === player);
  const pos = [
    st.sphereOf ? `na esfera de ${ctx.stateName(st.sphereOf)} [${st.sphereOf}]` : '',
    members.length ? `esfera própria: ${members.map((x) => `${ctx.stateName(x)} [${x}]`).join(', ')}` : '',
    `continentes de interesse: ${[...interestsOf(ctx, player)].sort().join(', ')}`,
  ].filter(Boolean);
  out.push(`Posição: ${pos.join('; ')}.`);
  const plays = openPlays(ctx).filter((p) => p.by === player || p.target === player || p.att.includes(player) || p.def.includes(player) || p.protector?.id === player);
  if (plays.length) out.push(`Exigências em curso: ${plays.map((p) => `${ctx.stateName(p.by)} → ${ctx.stateName(p.target)}: ${p.demand} (prazo em ${p.deadlineTurn - ctx.turn} meses)`).join('; ')}.`);
  return out;
}

export interface Briefing {
  stable: string;
  /** the ids for anchors (provinces, people, movements, treaties, wars): cached with the stable part */
  anchors: string;
  dynamic: string;
  budget: { opportunities: number; complications: number; deficit: number };
  resistance: number;
}

/** Campaign memory for the Director: the world, open threads, the player and the ambition's antagonists. */
function campaignMemory(ctx: Ctx, amb: Ambition | undefined): string {
  const scopes = ['world', 'thread', `state:${ctx.player}`, ...(amb?.antagonists ?? []).flatMap((a) => [a.state ? `state:${a.state}` : '', a.character ? `character:${a.character}` : '']).filter(Boolean)];
  const block = memoryBlock(ctx, scopes, 8);
  return `Memória da campanha (notas guardadas em chamadas anteriores; é a sua única memória):\n${block || '(vazia)'}`;
}

export function buildBriefing(ctx: Ctx, sinceTurn: number): Briefing {
  const player = ctx.player;
  const amb = ctx.s.ambitions.player.filter((a) => a.status === 'active').at(-1);
  const budget = quarterBudget(ctx, amb);
  const impossible = amb?.milestones.filter((m) => m.impossible && !m.achievedOn) ?? [];
  return {
    stable: worldSummary(ctx),
    // 0.17.5: the ids change little from call to call: they go in the cached prefix, not in the dynamic part
    anchors: `Ids disponíveis para âncoras:\n${anchorIds(ctx, player)}`,
    dynamic: [
      `Data: ${formatDatePt(ctx.date)}. Estado do jogador: ${ctx.stateName(player)} [${player}].`,
      ambitionBlock(ctx, amb),
      permissionsBlock(ctx, player),
      populationLine(ctx, player),
      campaignMemory(ctx, amb),
      `Propostas dos últimos 24 meses:\n${recentProposals(ctx)}`,
      deltaSince(ctx, sinceTurn, player),
      impossible.length ? `Marcos impossíveis como estão (o jogador pode pular ou pedir reescrita): ${impossible.map((m) => `${m.id} — ${m.impossible}`).join('; ')}.` : '',
      `Orçamento de oportunidades restante no trimestre: ${budget.opportunities} (de ${budget.full.opportunities}). Orçamento de complicações: ${budget.complications} (de ${budget.full.complications}). Resistência do mundo: ${ctx.s.settings.resistance}/100.`,
    ]
      .filter(Boolean)
      .join('\n\n'),
    budget: { opportunities: budget.opportunities, complications: budget.complications, deficit: budget.deficit },
    resistance: ctx.s.settings.resistance,
  };
}

function parliamentLine(ctx: Ctx, p: Parliament | undefined): string {
  if (!p) return '';
  return ` Câmara: ${Object.keys(p.seats).filter((x) => p.seats[x]).map((x) => `${partyLabel(ctx, x)} ${p.seats[x]}`).join(', ')}; gabinete ${cabinetName(ctx, p.cabinet) || 'em formação'} (${cabinetSeats(p)} cadeiras).`;
}
