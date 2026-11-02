// Engine-generated effect tooltips (docs/08 § 3): "Estabilidade +5 · Relações com Áustria −10".
import type { Ctx } from '../ctx';
import { bind, type Bindings } from './evaluate';
import { reformName } from './effects';
import type { LawId } from '@mp/shared';
import { CONTINENT_PT } from '@mp/shared';
import { groupById, lawName, partyById } from '../systems/factions';
import { congressPlan, mediationOutcome } from '../systems/mediation';

const sign = (n: number) => (n > 0 ? `+${fmt(n)}` : `−${fmt(Math.abs(n))}`);
function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(Math.abs(n) < 1 ? 2 : 1).replace('.', ',');
}

const GOV: Record<string, string> = {
  absolute_monarchy: 'monarquia absoluta',
  constitutional_monarchy: 'monarquia constitucional',
  parliamentary_monarchy: 'monarquia parlamentar',
  republic: 'república',
  dictatorship: 'ditadura',
  theocracy: 'teocracia',
  confederation: 'confederação',
};
export const GOVERNMENT_PT = GOV;
export const IDEOLOGY_PT: Record<string, string> = {
  reactionary: 'reacionária',
  conservative: 'conservadora',
  liberal: 'liberal',
  radical: 'radical',
  socialist: 'socialista',
  nationalist: 'nacionalista',
  clerical: 'clerical',
};
export const TREATY_PT: Record<string, string> = {
  alliance: 'aliança',
  defensive_pact: 'pacto defensivo',
  guarantee: 'garantia',
  non_aggression: 'não agressão',
  truce: 'trégua',
  vassalage: 'vassalagem',
  sphere: 'esfera de influência',
  customs_union: 'união aduaneira',
  personal_union: 'união pessoal',
  military_access: 'acesso militar',
  confederation: 'confederação',
  neutrality_guarantee: 'garantia de neutralidade',
  limitation: 'limitação',
  unequal: 'tratado desigual',
  immigration: 'tratado de imigração',
};

const CONCERT_AREA_PT: Record<string, string> = { ...CONTINENT_PT, americas: 'Américas' };
export const TECH_AREA_PT: Record<string, string> = { industry: 'indústria', military: 'militar', naval: 'naval', admin: 'administração' };
export const MOVEMENT_KIND_PT: Record<string, string> = { liberal: 'liberal', nationalist: 'nacionalista', separatist: 'separatista', socialist: 'socialista', reactionary: 'reacionário', clerical: 'clerical', pan_national: 'pan-nacional' };

const GROUP_PT_PL: Record<string, string> = { landed: 'grandes proprietários', clergy: 'clérigos', military: 'militares', capital: 'comerciantes e banqueiros', industry: 'industriais', intelligentsia: 'intelectuais', peasantry: 'camponeses', workers: 'operários' };

export function describeEffect(e: unknown, ctx: Ctx, scope: string, b: Bindings): string {
  if (!Array.isArray(e)) return '';
  const [name, ...raw] = e as [string, ...unknown[]];
  if (name === 'as') {
    const other = bind(raw[0], b) as string;
    const inner = raw.slice(1).map((x) => describeEffect(x, ctx, other, { ...b, $THIS: other })).filter(Boolean);
    return inner.length ? `${ctx.stateName(other)}: ${inner.join(', ')}` : '';
  }
  const a = raw.map((x) => bind(x, b));
  const n = (i: number) => Number(a[i]);
  const pn = (i: number) => ctx.provinceName(ctx.resolveProvince(String(a[i])));
  const pns = (i: number) => {
    const ids = (Array.isArray(a[i]) ? a[i] : [a[i]]) as unknown[];
    return ids.length > 3 ? `${ids.length} províncias` : ids.map((x) => ctx.provinceName(ctx.resolveProvince(String(x)))).join(', ');
  };
  const pct = (x: number) => `${String(Math.round(x * 1000) / 10).replace('.', ',')}%`;
  const mv = (i: number) => ctx.s.movements[String(a[i])]?.name ?? 'Movimento';
  const ch = (i: number) => ctx.s.characters[String(a[i])]?.name ?? String(a[i]);
  switch (name) {
    case 'state.stability':
      return `Estabilidade ${sign(n(0))}`;
    case 'state.legitimacy':
      return `Legitimidade ${sign(n(0))}`;
    case 'state.prestige':
      return `Prestígio ${sign(n(0))}`;
    case 'state.treasury':
      return `Tesouro ${sign(n(0))}`;
    case 'state.loan':
      return `Empréstimo de ${fmt(n(0))} (dívida)`;
    case 'state.debt':
      return `Dívida ${sign(n(0))}`;
    case 'state.infamy':
      return `Infâmia ${sign(n(0))}`;
    case 'state.warExhaustion':
      return `Exaustão de guerra ${sign(n(0))}`;
    case 'state.opinion':
      return `Opinião pública ${n(0) >= 0 ? 'mais belicosa' : 'mais pacífica'} (${sign(n(0))})`;
    case 'state.relations':
      return `Relações com ${ctx.stateName(String(a[0]))} ${sign(n(1))}`;
    case 'state.setFlag':
      return '';
    case 'state.clearFlag':
      return '';
    case 'state.reform':
      return `${reformName(a[0] as never)} ${n(1) > 0 ? '+1 nível' : '−1 nível'}`;
    case 'state.government':
      return `Governo: ${GOV[String(a[0])] ?? a[0]}`;
    case 'state.religion':
      return `Religião oficial: ${ctx.content.religions.find((r) => r.id === a[0])?.name ?? a[0]}`;
    case 'state.rulingIdeology':
      return `Ideologia dominante: ${IDEOLOGY_PT[String(a[0])] ?? a[0]}`;
    case 'state.tech':
      return `Tecnologia (${TECH_AREA_PT[String(a[0])] ?? a[0]}) ${sign(n(1))}`;
    case 'state.armyQuality':
      return `Qualidade do exército ${sign(n(0))}`;
    case 'state.armySize':
      return `Exército ${sign(n(0))} mil`;
    case 'state.navy':
      return `Navios ${sign(n(0))}`;
    case 'state.tolerance':
      return `Tolerância ${sign(n(0))}`;
    case 'state.setRuler':
      return `${ch(0)} passa a governar`;
    case 'province.unrest':
      return `Agitação em ${pn(0)} ${sign(n(1))}`;
    case 'province.convert':
      return `${pn(0)}: +${Math.round(n(2) * 100)}% ${ctx.content.religions.find((r) => r.id === a[1])?.name.toLowerCase() ?? a[1]}`;
    case 'province.culture':
      return `${pn(0)}: +${Math.round(n(2) * 100)}% cultura ${ctx.content.cultures.find((r) => r.id === a[1])?.name.toLowerCase() ?? a[1]}`;
    case 'province.development':
      return `Desenvolvimento em ${pn(0)} ${sign(n(1))}`;
    case 'province.mortality':
      return `Morrem ${pct(n(1))} da população em ${pns(0)}`;
    case 'state.mortality':
      return `Morrem ${pct(n(0))} da população`;
    case 'province.poverty':
      return `Pobreza em ${pns(0)} ${sign(n(1))}`;
    case 'province.attract':
      return `${pns(0)} atraem imigrantes ×${n(1)} por ${n(2)} anos`;
    case 'province.industry':
      return `Indústria em ${pn(0)} ${sign(n(1))}`;
    case 'province.infrastructure':
      return `Infraestrutura em ${pn(0)} ${sign(n(1))}`;
    case 'province.literacy':
      return `Alfabetização em ${pn(0)} ${sign(Math.round(n(1) * 100))}%`;
    case 'province.addCore':
      return `${ctx.stateName(String(a[1]))} reivindica ${pn(0)}`;
    case 'province.removeCore':
      return `${ctx.stateName(String(a[1]))} renuncia a ${pn(0)}`;
    case 'province.transfer':
      return `${pn(0)} passa a ${ctx.stateName(String(a[1]))}`;
    case 'state.law':
      return `${lawName(String(a[0]) as LawId)} ${n(1) > 0 ? 'avança' : 'recua'} um nível`;
    case 'group.transform': {
      const spec = (a[1] ?? {}) as { name?: string; declining?: boolean };
      const g = groupById(ctx, String(a[0]));
      return spec.name ? `${g?.name ?? a[0]} viram ${spec.name}` : `${g?.name ?? a[0]} mudam de rumo${spec.declining ? ' e entram em declínio' : ''}`;
    }
    case 'faction.create': {
      const spec = (a[1] ?? {}) as { name?: string; share?: number };
      return `Nasce entre ${(groupById(ctx, String(a[0]))?.name ?? String(a[0])).toLowerCase()} um subgrupo: ${spec.name ?? 'sem nome'} (${Math.round(Math.min(0.15, spec.share ?? 0.1) * 100)}%)`;
    }
    case 'faction.shift':
      return `Subgrupo ${String(a[0]).split(':').pop()}: fatia ${Number(a[1]) >= 0 ? '+' : ''}${Number(a[1])} pontos`;
    case 'faction.rename':
      return `Subgrupo ${String(a[0]).split(':').pop()} passa a se chamar ${String(a[1])}`;
    case 'group.split': {
      const spec = (a[1] ?? {}) as { name?: string; share?: number };
      return `Surgem ${spec.name ?? 'novos grupos'} (${Math.round((spec.share ?? 0.3) * 100)}% da influência de ${groupById(ctx, String(a[0]))?.name ?? a[0]})`;
    }
    case 'group.clout':
      return `Influência de ${groupById(ctx, String(a[0]))?.name ?? a[0]} ${sign(n(1))}`;
    case 'group.approval':
      return `Aprovação de ${groupById(ctx, String(a[0]))?.name ?? a[0]} ${sign(n(1))}`;
    case 'party.found':
      return `Nasce o ${String((a[1] as { name?: string })?.name ?? 'novo partido')}`;
    case 'party.rename':
      return `${partyById(ctx, String(a[0]))?.name ?? a[0]} passa a se chamar ${String(a[1])}`;
    case 'party.trust':
      return `Confiança de ${partyById(ctx, String(a[0]))?.short ?? a[0]} na Coroa ${sign(n(1))}`;
    case 'state.flag':
      return `${ctx.stateName(String(a[0]))} adota uma bandeira nova`;
    case 'state.rename':
      return `${ctx.stateName(String(a[0]))} passa a se chamar ${String(a[1])}`;
    case 'party.dissolve':
      return `${partyById(ctx, String(a[0]))?.name ?? a[0]} se dissolve`;
    case 'movement.strength': {
      // before and after, with today's numbers ("Carlistas 35 → 20")
      const m = ctx.s.movements[String(a[0])];
      if (!m || m.dead) return `${mv(0)} ${sign(n(1))}`;
      const to = Math.max(0, Math.min(100, m.strength + n(1)));
      return `${m.name} ${Math.round(m.strength)} → ${Math.round(to)}`;
    }
    case 'movement.target': {
      const months = n(2);
      const span = months >= 24 && months % 12 === 0 ? `${months / 12} anos` : `${months} meses`;
      return `${mv(0)}: tende a ${sign(n(1))} por ${span}`;
    }
    case 'movement.radicalism':
      return `Radicalismo de ${mv(0)} ${sign(n(1))}`;
    case 'movement.spawn':
      return `Surge um movimento em ${ctx.stateName(String(a[0]))}`;
    case 'character.spawn':
      return `${(a[0] as { name?: string })?.name ?? 'Novo personagem'} entra em cena`;
    case 'character.trait':
      return `${ch(0)}: ${a[1] === 'add' ? '+' : '−'}${ctx.content.traits.find((t) => t.id === a[2])?.name ?? a[2]}`;
    case 'character.role': {
      const c = ctx.s.characters[String(a[0])];
      const st = c ? ctx.s.states[c.state] : undefined;
      if (a[1] === 'none' && st && (st.headOfGovernment === c!.id || st.foreignMinister === c!.id)) return `${ch(0)} deixa o cargo; um substituto é nomeado`;
      return `${ch(0)} muda de cargo`;
    }
    case 'character.kill':
      return `Morte de ${ch(0)}`;
    case 'character.opinion':
      return `Opinião de ${ch(0)} ${sign(n(2))}`;
    case 'diplo.grantCb':
      return `${ctx.stateName(String(a[0]))} ganha casus belli contra ${ctx.stateName(String(a[1]))}`;
    case 'diplo.treaty':
      return `Tratado: ${TREATY_PT[String(a[2])] ?? a[2]} entre ${ctx.stateName(String(a[0]))} e ${ctx.stateName(String(a[1]))}`;
    case 'diplo.breakTreaty':
      return `Rompe ${TREATY_PT[String(a[2])] ?? a[2]} entre ${ctx.stateName(String(a[0]))} e ${ctx.stateName(String(a[1]))}`;
    case 'diplo.convokeCrisis':
      return `Convoca congresso: ${a[1]}`;
    case 'diplo.convokeCongress': {
      // spec 0.5.0 usr-1: say what the congress will be about, with whom
      const o = (a[2] ?? {}) as { war?: string; subject?: string };
      const members = Array.isArray(a[1]) ? (a[1] as unknown[]).map((m) => String(bind(m, b))) : [];
      const plan = congressPlan(ctx, String(a[0]), members, scope, { war: o.war, subject: o.subject ? String(bind(o.subject, b)) : undefined });
      if (!('kind' in plan)) return `Convoca congresso: ${a[0]}`;
      const who = plan.parties.map((p) => ctx.stateName(p)).join(', ');
      return plan.kind === 'war' ? `Congresso de paz (${ctx.s.wars[plan.warId!]?.name.toLowerCase() ?? a[0]}) com ${who}` : `Congresso de revisão do tratado imposto por ${ctx.stateName(plan.subject!)}`;
    }
    case 'diplo.mediate': {
      const out = mediationOutcome(ctx, String(a[0]), String(a[1]));
      return out ? `Mediação entre ${ctx.stateName(String(a[0]))} e ${ctx.stateName(String(a[1]))}: ${out}` : `Mediação entre ${ctx.stateName(String(a[0]))} e ${ctx.stateName(String(a[1]))}`;
    }
    case 'colony.release':
      return `Perde a colônia de ${pn(0)}`;
    case 'diplo.cohesion':
      return `Coesão do concerto (${CONCERT_AREA_PT[String(a[0])] ?? a[0]}) ${sign(n(1))}`;
    case 'diplo.declareWar':
      return `GUERRA: ${ctx.stateName(String(a[0]))} contra ${ctx.stateName(String(a[1]))}`;
    case 'exterior.colonyValue':
      return `Valor de ${ctx.s.exterior.colonies[String(a[0])]?.name ?? a[0]} ${sign(n(1))}`;
    case 'exterior.power':
      return `${ctx.s.exterior.powers[String(a[0])]?.name ?? a[0]}: atitude ${sign(n(2))}`;
    case 'localgov.relation':
      return `Governo local de ${pn(0)}: centro ${sign(n(1))}, povo ${sign(n(2))}`;
    case 'localgov.siege':
      return `Estado de sítio na região de ${pn(0)}`;
    case 'trade.factor':
      return `Força comercial de ${ctx.stateName(String(a[0]))} em ${ctx.content.tradeRegions.find((r) => r.id === String(a[1]))?.name ?? a[1]} ${sign(n(2))} por ${n(3)} meses`;
    case 'trade.tariffWar':
      return `Guerra tarifária: ${ctx.stateName(String(a[0]))} contra ${ctx.stateName(String(a[1]))}`;
    case 'ambition.partition':
      return `Partilha da área em zonas entre os rivais`;
    case 'ambition.neutralize':
      return `A área fica neutralizada por 20 anos`;
    case 'ambition.renounce':
      return `${ctx.stateName(String(a[0]))} renuncia à ambição sobre a área`;
    case 'ambition.declare':
      return `${ctx.stateName(String(a[0]))} declara uma ambição`;
    case 'event.schedule':
      return 'Desdobramentos nos próximos meses';
    case 'politics.grudge':
      return `Rancor dos ${GROUP_PT_PL[String(a[0])] ?? a[0]} ${sign(n(1))}`;
    case 'politics.approval':
      return `Aprovação dos ${GROUP_PT_PL[String(a[0])] ?? a[0]} ${sign(n(1))}`;
    case 'politics.cohesion':
      return `Coesão ${String(a[0]) === 'lead' ? 'do partido do governo' : 'dos partidos'} ${sign(n(1))}`;
    case 'politics.trust':
      return `Confiança ${String(a[0]) === 'lead' ? 'do partido do governo' : 'dos partidos'} ${sign(n(1))}`;
    case 'politics.loyalty':
      return `Lealdade do líder do governo ${sign(n(1))}`;
    case 'chronicle.note':
      return '';
    case 'province.settle':
      return `${n(2)} mil colonos de ${ctx.stateName(String(a[0]))} se instalam em ${pn(1)}`;
    case 'state.garrison':
      return Number(a[1]) >= 0 ? `Guarnição de ${a[1]} mil em ${ctx.stateName(String(a[0]))}` : `Retirada de ${-Number(a[1])} mil de ${ctx.stateName(String(a[0]))}`;
    case 'state.satisfaction':
      return `Satisfação de ${ctx.stateName(String(a[0]))} ${Number(a[1]) >= 0 ? '+' : '−'}${Math.abs(Number(a[1]))}`;
    case 'bill.open':
      return `Pauta em debate: ${String((a[0] as { title?: string })?.title ?? 'nova pauta')}`;
    case 'bill.sway':
      return `Votos se movem na pauta (${Number(a[2]) > 0 ? 'a favor' : 'contra'})`;
    case 'nation.form':
      return `Proclamação de ${ctx.content.nations.find((x) => x.id === a[0])?.name ?? a[0]}`;
    case 'state.release':
      return `Independência de ${ctx.content.nations.find((x) => x.id === a[0])?.name ?? a[0]}`;
    case 'state.annex':
      return `${ctx.stateName(String(a[1]))} anexa ${ctx.stateName(String(a[0]))}`;
    case 'state.movementGoal':
      return `${mv(0)} muda de objetivo`;
    default:
      return name;
  }
}

export function describeEffects(effects: unknown[], ctx: Ctx, scope: string, b: Bindings): string {
  const parts = effects.map((e) => describeEffect(e, ctx, scope, b)).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Sem efeitos imediatos';
}
