// Spec 0.18.0 com-2: the War Commission's tools. Read tools answer only about the player, its allies and its enemies
// (never a third state's provinces); `testar_plano` checks a plan and gives the engine's forecast without applying it.
import type { StateId, TheaterPosture, War, WarOrders, WarPlan } from '@mp/shared';
import type { Ctx } from './ctx';
import type { LlmToolDef } from './llm-tools';
import { theatersView, seasView } from './views-theaters';
import { peaceView } from './views-peace';
import { planForecast, validatePlan } from './systems/warplan';
import { sideOf } from './systems/war';
import { willOf, willWord } from './systems/peace';
import { subregionName, subregionOf } from './systems/regions';

const str = (description: string) => ({ type: 'string', description });

export const WAR_TOOLS: LlmToolDef[] = [
  {
    name: 'guerra_situacao',
    kind: 'read',
    description: 'A guerra da Comissão: lados, líderes, meses, placar, objetivo, a vontade de lutar de cada inimigo e o que cada um cede hoje.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra') }, required: ['guerra'] },
  },
  {
    name: 'teatros',
    kind: 'read',
    description: 'Cada teatro (id, nome): contingentes dos dois lados (homens, qualidade, força), quem comanda, posturas, o limite da linha e as tropas do jogador ali.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra') }, required: ['guerra'] },
  },
  {
    name: 'mares',
    kind: 'read',
    description: 'Cada zona de mar ou estreito (id, nome): esquadras dos dois lados (navios, qualidade, força), domínio, missões, chance de batalha e os navios do jogador.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra') }, required: ['guerra'] },
  },
  {
    name: 'comandantes',
    kind: 'read',
    description: 'Os generais de cada Estado da guerra e a competência militar deles (0–10).',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra') }, required: ['guerra'] },
  },
  {
    name: 'inimigo',
    kind: 'read',
    description: 'Estimativas de um Estado inimigo: exército e frota arredondados, qualidade, vontade de lutar, portos bloqueados.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra'), estado: str('Estado inimigo') }, required: ['guerra', 'estado'] },
  },
  {
    name: 'provincias_guerra',
    kind: 'read',
    description: 'Províncias de um Estado da guerra (só do jogador, aliados e inimigos), por região: dono, quem controla, forte, porto, ferrovia.',
    input_schema: { type: 'object', properties: { guerra: str('id da guerra'), estado: str('Estado'), regiao: str('opcional: id da região') }, required: ['guerra', 'estado'] },
  },
  {
    name: 'testar_plano',
    kind: 'control',
    description: 'Confere um plano (tropas por teatro, navios por zona, desembarques) e devolve os erros e a previsão de 6 meses do motor. Não aplica nada.',
    input_schema: {
      type: 'object',
      properties: {
        guerra: str('id da guerra'),
        terra: { type: 'array', items: { type: 'object', properties: { teatro: str('id do teatro'), tropas: { type: 'number' }, postura: { type: 'string', enum: ['attack', 'hold', 'support'] } }, required: ['teatro', 'tropas'] } },
        mar: { type: 'array', items: { type: 'object', properties: { zona: str('id da zona ou estreito'), navios: { type: 'number' }, missao: { type: 'string', enum: ['battle', 'block', 'escort', 'coast', 'bar'] } }, required: ['zona', 'navios'] } },
        desembarques: { type: 'array', items: { type: 'object', properties: { zona: str('zona'), porto: str('id da província do porto'), tropas: { type: 'number' } }, required: ['zona', 'porto', 'tropas'] } },
      },
      required: ['guerra'],
    },
  },
];

const POSTURES: TheaterPosture[] = ['attack', 'hold', 'support'];

/** a plan from the Commission's words (the same shape as testar_plano and propose_plan) into the engine's orders,
 *  keeping the player's orders for other wars */
export function commissionOrders(ctx: Ctx, w: War, me: StateId, p: { terra?: { teatro: string; tropas: number; postura?: string }[]; mar?: { zona: string; navios: number; missao?: string }[]; desembarques?: { zona: string; porto: string; tropas: number }[] }): { orders: WarOrders; ops: WarPlan['ops'] } {
  const cur = ctx.s.states[me]?.warOrders ?? { land: {}, sea: {} };
  const land: WarOrders['land'] = Object.fromEntries(Object.entries(cur.land).filter(([k]) => !k.startsWith(`${w.id}/`)));
  for (const t of p.terra ?? []) {
    const key = `${w.id}/${t.teatro}`;
    land[key] = { troops: Math.max(0, Number(t.tropas) || 0), ...(POSTURES.includes(t.postura as TheaterPosture) ? { posture: t.postura as TheaterPosture } : {}) };
  }
  const sea: WarOrders['sea'] = {};
  for (const z of p.mar ?? []) if ((Number(z.navios) || 0) > 0) sea[z.zona] = { ships: Math.round(Number(z.navios)), mission: (['battle', 'block', 'escort', 'coast', 'bar'].includes(String(z.missao)) ? z.missao : 'coast') as WarOrders['sea'][string]['mission'] };
  const side = sideOf(w, me) ?? 'att';
  const ops = (p.desembarques ?? []).map((o) => ({ warId: w.id, side, zone: o.zona, port: o.porto, troops: Math.max(0, Number(o.tropas) || 0) }));
  return { orders: { land, sea }, ops };
}

export function runWarTool(ctx: Ctx, name: string, a: Record<string, unknown>): unknown {
  const s = ctx.s;
  const me = s.meta.playerState;
  const w = s.wars[String(a.guerra ?? '')] ?? Object.values(s.wars).find((x) => sideOf(x, me));
  if (!w || !sideOf(w, me)) return { erro: 'guerra inexistente ou sem o jogador' };
  const side = sideOf(w, me)!;
  const friends = new Set(side === 'att' ? w.attackers : w.defenders);
  const foes = new Set(side === 'att' ? w.defenders : w.attackers);
  const allowed = (x: StateId) => friends.has(x) || foes.has(x);
  switch (name) {
    case 'guerra_situacao': {
      const p = peaceView(ctx, w, me);
      return {
        id: w.id,
        nome: w.name,
        meses: ctx.turn - w.startTurn,
        lado: side === 'att' ? 'atacante' : 'defensor',
        aliados: [...friends],
        inimigos: [...foes],
        placar: side === 'att' ? w.warScore : -w.warScore,
        objetivo: w.goals.filter((g) => friends.has(g.by)).map((g) => ({ tipo: g.kind, alvo: g.target, provincias: g.provinces })),
        inimigos_paz: p?.enemies.map((e) => ({ id: e.id, vontade: e.will, palavra: e.word, cede_ate: e.cedes, placar_contra: e.score })),
      };
    }
    case 'teatros': {
      const v = theatersView(ctx, w, me);
      return v?.theaters.map((t) => ({ id: t.id, nome: t.name, forca: { nos: t.force[0], inimigo: t.force[1] }, razao: t.ratio, comanda: t.commander, eu_comando: t.iCommand, postura: t.posture, minhas_tropas: t.myTroops, limite: t.cap, contingentes: t.detail.map((d) => ({ estado: d.id, lado: d.side, homens: d.troops, qualidade: d.quality, forca: d.force })) }));
    }
    case 'mares': {
      const v = seasView(ctx, w, me);
      return v ? { frota: v.fleet, zonas: v.near.map((z) => ({ id: z.id, nome: z.name, estreito: z.strait, dominio: z.word, forca: { nos: z.force[0], inimigo: z.force[1] }, navios: { nos: z.ships[0], inimigo: z.ships[1] }, qualidade: { nos: z.quality[0], inimigo: z.quality[1] }, meus_navios: z.myShips, missao: z.mission, chance_batalha: z.odds, forca_por_navio: z.perShip })) } : undefined;
    }
    case 'comandantes':
      return [...friends, ...foes].map((x) => ({
        estado: x,
        generais: (s.states[x]?.army.generals ?? [])
          .map((g) => s.characters[g])
          .filter((c) => c && !c.died)
          .map((c) => ({ nome: c.name, militar: c.competence.mil })),
      }));
    case 'inimigo': {
      const x = String(a.estado ?? '');
      if (!foes.has(x)) return { erro: `${x} não é inimigo nesta guerra` };
      const X = s.states[x];
      const round = (n: number, step: number) => Math.round(n / step) * step;
      return { estado: x, exercito_mil: round(X.army.size, 10), qualidade_exercito: round(X.army.quality, 5), navios: round(X.navy.ships, 5), qualidade_frota: round(X.navy.quality, 5), mobilizado: X.army.mobilized, vontade: willOf(w, x), palavra: willWord(willOf(w, x)) };
    }
    case 'provincias_guerra': {
      const x = String(a.estado ?? '');
      if (!allowed(x)) return { erro: 'só províncias do jogador, de aliados e de inimigos' };
      const net = ctx.railNet(x);
      const list = ctx.provincesOf(x).filter((p) => !a.regiao || subregionOf(ctx, p) === a.regiao);
      return list.slice(0, 60).map((p) => {
        const P = s.provinces[p];
        return { id: p, nome: P.name, regiao: subregionName(ctx, subregionOf(ctx, p)), controla: P.controller, forte: P.fortLevel || undefined, porto: P.port || undefined, ferrovia: net.has(p) || undefined };
      });
    }
    case 'testar_plano': {
      const { orders, ops } = commissionOrders(ctx, w, me, a as never);
      const erros = validatePlan(ctx, me, orders, ops);
      return { erros, previsao: erros.length ? undefined : planForecast(ctx, me, orders, ops) };
    }
    default:
      return { erro: `tool desconhecida: ${name}` };
  }
}
