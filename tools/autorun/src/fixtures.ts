import type { Ambition } from '@mp/shared';

const base = { status: 'active' as const, progress: 0, createdOn: { year: 1840, month: 1 as const } };

/** Ambition fixtures for the heuristic player (docs/09 § 6). */
export const AMBITION_FIXTURES: Record<string, Ambition> = {
  italy1870: {
    ...base,
    id: 'fixture.sar.italy1870',
    owner: 'SAR',
    title: 'O Reino da Itália',
    text: 'Unificar a Itália sob a Casa de Saboia até 1870.',
    plausibility: 60,
    deadline: { year: 1870, month: 12 },
    themes: ['unification', 'expansion', 'reform'],
    antagonists: [{ state: 'AUS', why: 'Domina a Lombardia-Vêneto.' }, { state: 'PAP', why: 'O Papa não cederá Roma.' }, { state: 'SIC', why: 'Os Bourbons resistem.' }],
    milestones: [
      { id: 'statuto', title: 'O Statuto', description: 'Uma constituição para o Piemonte.', condition: ['reform', 'SAR', 'constitution', 1], requires: [], hint: '' },
      { id: 'lombardy', title: 'Milão piemontesa', description: 'A Lombardia livre dos austríacos.', condition: ['owns', 'SAR', 'PROV_MILAN'], requires: [], hint: '' },
      { id: 'center', title: 'A Itália central', description: 'Toscana, ducados e Legações.', condition: ['or', ['owns', 'SAR', 'PROV_FLORENCE'], ['owns', 'SAR', 'PROV_BOLOGNA']], requires: [], hint: '' },
      { id: 'south', title: 'O Sul', description: 'Nápoles unida ao Norte.', condition: ['owns', 'SAR', 'PROV_NAPLES'], requires: [], hint: '' },
      { id: 'italy', title: 'Reino da Itália', description: 'A Itália proclamada.', condition: ['or', ['formed', 'italy', 'SAR'], ['ownsShare', 'SAR', 'italy', 0.75]], requires: [], hint: '' },
    ],
  },
};
