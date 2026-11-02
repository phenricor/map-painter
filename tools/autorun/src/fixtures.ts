import type { AmbitionField, AreaRef } from '@mp/shared';

/** Ambition fixtures for the heuristic player (docs/09 § 6; spec 0.30.0: a field over an area). */
export const AMBITION_FIXTURES: Record<string, { field: AmbitionField; area: AreaRef }> = {
  italy1870: { field: 'territorial', area: { scale: 'nation', id: 'italy' } },
};
