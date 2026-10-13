// Map lookup tools for the audience (docs/05): the interlocutor does not know the map by heart, so instead of
// guessing who holds a land it calls these tools. The facts (`WorldFacts`, built by the engine) travel with the
// request but never enter the prompt; only what the model asks for does. Used by the API backend (tool loop) and
// by the claude -p backend (a stdio MCP server, node/world-mcp.ts).
import type { WorldFacts, WorldFactsState } from '@mp/shared';

export interface ToolDef {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required: string[] };
}

export const WORLD_TOOLS: ToolDef[] = [
  {
    name: 'consultar_estado',
    description:
      'Situação atual de um Estado no mapa: se existe ou deixou de existir, se é independente, de quem é dependência ou protegido, capital, número de províncias, governante, aliados, guerras e algumas províncias. Use antes de afirmar algo sobre a soberania, o território ou as alianças de qualquer país.',
    input_schema: { type: 'object', properties: { estado: { type: 'string', description: 'nome (ex.: "Irlanda") ou código de 3 letras (ex.: "IRL")' } }, required: ['estado'] },
  },
  {
    name: 'consultar_provincia',
    description: 'Quem é dono hoje de uma província ou cidade, se está ocupada por outro, a cultura local, a população e a pobreza (0 a 100). Aceita o nome histórico ou o moderno (ex.: "Dublin", "Lombardia", "Milão").',
    input_schema: { type: 'object', properties: { provincia: { type: 'string', description: 'nome da província ou cidade' } }, required: ['provincia'] },
  },
];

/** 0.17.5: for the Director's calls in the claude -p mode (no engine tools there): the ids of a state's or a
 * culture's provinces, so the prompt need not carry them all */
export const LIST_PROVINCES_TOOL: ToolDef = {
  name: 'listar_provincias',
  description: 'Lista os ids das províncias de um Estado (pelo nome ou código de 3 letras) ou de uma cultura (ex.: "irish", "han"), com nome e dono. Use para dividir, ceder, anexar ou criar Estados.',
  input_schema: { type: 'object', properties: { estado: { type: 'string', description: 'nome ou código do Estado' }, cultura: { type: 'string', description: 'id da cultura' } }, required: [] },
};
export const DIRECTOR_LOOKUP_TOOLS: ToolDef[] = [...WORLD_TOOLS, LIST_PROVINCES_TOOL];

/** Rule added to the Director's prompts (Crônica, Sessão) when these lookups are the tools available. */
export const DIRECTOR_LOOKUPS_RULE = `Ferramentas de consulta ao mapa: o [IDS] e o briefing trazem só o que o pedido cita e os vizinhos. Para o id de um Estado fora da lista, use consultar_estado; de uma província, consultar_provincia; para todas as províncias de um Estado ou de uma cultura, listar_provincias. Consulte só quando precisar de um id que não está no texto; no máximo 4 consultas.`;

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function findState(w: WorldFacts, q: string): WorldFactsState | { gone: string; name: string } | undefined {
  const n = norm(q);
  const byId = w.states.find((s) => s.id.toLowerCase() === n);
  if (byId) return byId;
  const exact = w.states.find((s) => norm(s.name) === n || (s.aka ?? []).some((a) => norm(a) === n));
  if (exact) return exact;
  const part = w.states.filter((s) => norm(s.name).includes(n) || n.includes(norm(s.name)));
  if (part.length) return part.sort((a, b) => b.provinces - a.provinces)[0];
  for (const [id, name] of Object.entries(w.gone)) if (id.toLowerCase() === n || norm(name) === n || norm(name).includes(n)) return { gone: id, name };
  return undefined;
}

/** thousands → "1,2 milhão" / "350 mil" */
function fmtPop(k: number): string {
  return k >= 1000 ? `${String(Math.round(k / 100) / 10).replace('.', ',')} ${k >= 2000 ? 'milhões' : 'milhão'}` : `${Math.round(k)} mil`;
}

function nameOf(w: WorldFacts, id: string): string {
  return w.states.find((s) => s.id === id)?.name ?? w.gone[id] ?? id;
}

export function runWorldTool(w: WorldFacts | undefined, name: string, input: Record<string, unknown>): string {
  if (!w) return 'Sem dados do mapa nesta conversa.';
  if (name === 'consultar_estado') {
    const q = String(input.estado ?? '');
    const s = findState(w, q);
    if (!s) {
      // a land name rather than a state: answer with the owner of the matching provinces
      const owners = provinceMatches(w, q).map((p) => p[3]);
      if (owners.length) return `Não há Estado chamado "${q}" em ${w.date}. Terras com esse nome pertencem a: ${[...new Set(owners)].map((o) => nameOf(w, o)).join(', ')}.`;
      return `Não há Estado chamado "${q}" em ${w.date}.`;
    }
    if ('gone' in s) return `${s.name} [${s.gone}] não existe mais como Estado em ${w.date}.`;
    const lines = [
      `${s.name} [${s.id}], em ${w.date}: ${s.tier === 'great_power' ? 'grande potência' : s.tier === 'secondary' ? 'potência secundária' : 'Estado menor'}, ${s.government}${s.ruler ? `, governado por ${s.ruler}` : ''}.`,
      s.overlord ? `Não é soberano: é ${s.autonomy ?? 'dependência'} de ${nameOf(w, s.overlord)}.` : 'É independente (soberano).',
      s.sphereOf ? `Está na esfera de influência de ${nameOf(w, s.sphereOf)}.` : '',
      s.formedNation ? `Formou a nação "${s.formedNation}".` : '',
      `Capital: ${s.capital ?? 'nenhuma (perdida)'}. Províncias: ${s.provinces}.${s.population ? ` População: ${fmtPop(s.population)}.` : ''}`,
      s.fromPlayer ? `Recebeu cerca de ${fmtPop(s.fromPlayer)} emigrantes do Estado do jogador nos últimos 20 anos.` : '',
      s.allies.length ? `Aliados: ${s.allies.map((x) => nameOf(w, x)).join(', ')}.` : 'Sem aliados.',
      s.atWarWith.length ? `Em guerra com: ${s.atWarWith.map((x) => nameOf(w, x)).join(', ')}.` : 'Em paz.',
    ];
    const provs = w.provinces.filter((p) => p[3] === s.id).slice(0, 12).map((p) => p[1]);
    if (provs.length) lines.push(`Algumas províncias: ${provs.join(', ')}${s.provinces > provs.length ? '…' : ''}.`);
    const occupied = w.provinces.filter((p) => p[3] === s.id && p[4]).map((p) => `${p[1]} (ocupada por ${nameOf(w, p[4])})`);
    if (occupied.length) lines.push(`Ocupadas pelo inimigo: ${occupied.slice(0, 8).join(', ')}.`);
    return lines.filter(Boolean).join('\n');
  }
  if (name === 'consultar_provincia') {
    const q = String(input.provincia ?? '');
    const m = provinceMatches(w, q).slice(0, 5);
    if (!m.length) return `Nenhuma província com o nome "${q}" no mapa.`;
    return m.map((p) => `${p[1]} [${p[0]}] (${p[2]}): pertence a ${nameOf(w, p[3])} [${p[3]}]${p[4] ? `, ocupada por ${nameOf(w, p[4])}` : ''}; cultura ${p[5]}${p[6] !== undefined ? `; população ${fmtPop(p[6])}` : ''}${p[7] !== undefined ? `; pobreza ${p[7]}/100` : ''}.`).join('\n');
  }
  if (name === 'listar_provincias') {
    const est = String(input.estado ?? '').trim();
    const cul = norm(String(input.cultura ?? ''));
    let rows: WorldFacts['provinces'] = [];
    let what = '';
    if (est) {
      const st = findState(w, est);
      if (!st || 'gone' in st) return `Não há Estado "${est}" em ${w.date}.`;
      rows = w.provinces.filter((p) => p[3] === st.id);
      what = `${st.name} [${st.id}]`;
    } else if (cul) {
      rows = w.provinces.filter((p) => norm(p[5]) === cul);
      what = `cultura ${cul}`;
    } else return 'Informe "estado" ou "cultura".';
    if (!rows.length) return `Nenhuma província de ${what}.`;
    const shown = rows.slice(0, 120).map((p) => `${p[0]} (${p[1]}${est ? '' : `, ${p[3]}`})`);
    return `${rows.length} províncias de ${what}: ${shown.join('; ')}${rows.length > shown.length ? `; e mais ${rows.length - shown.length}` : ''}.`;
  }
  return `Ferramenta desconhecida: ${name}.`;
}

function provinceMatches(w: WorldFacts, q: string): WorldFacts['provinces'] {
  const n = norm(q);
  if (!n) return [];
  const exact = w.provinces.filter((p) => norm(p[1]) === n);
  if (exact.length) return exact;
  return w.provinces.filter((p) => norm(p[1]).includes(n) || norm(p[2]).includes(n));
}

/** Rule added to the audience prompt when the tools are available. */
export const WORLD_TOOLS_RULE = `Você NÃO conhece de cor o mapa de hoje: fronteiras, independências e alianças mudaram desde 1840. Antes de afirmar quem domina uma terra, se um país é independente, de quem é dependente ou com quem está aliado ou em guerra, consulte as ferramentas consultar_estado e consultar_provincia. Confie no que elas dizem acima da sua memória histórica.`;
