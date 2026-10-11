// Spec 0.10.0 tra-1/tra-2/tra-4: the "Prazo e cláusulas" step of a treaty proposal — the term (5, 10 or 20 years) and
// the extra clauses (neutrality, support against a rival, partition of a third state, a subsidy), each optionally
// secret, with the answer recomputed at each choice.
import type { DiploActionKind } from '@mp/shared';
import { useView } from '../game/GameContext';
import { STBar } from './ui';

export interface TermsClause {
  kind: 'neutrality' | 'support' | 'partition' | 'subsidy';
  against?: string;
  amount?: number;
  secret?: boolean;
}
export interface Terms {
  years: number;
  clauses: TermsClause[];
}
export const TERM_ACTIONS = ['alliance', 'defensive_pact', 'guarantee', 'non_aggression', 'military_access'];
const KINDS: { kind: TermsClause['kind']; label: string; tip: string }[] = [
  { kind: 'neutrality', label: 'Neutralidade', tip: 'o outro não entra numa guerra contra você' },
  { kind: 'support', label: 'Apoio contra um rival', tip: 'o outro apoia você numa crise contra o rival nomeado' },
  { kind: 'partition', label: 'Partilha', tip: 'numa guerra vencida juntos, as terras do terceiro se dividem' },
  { kind: 'subsidy', label: 'Subsídio', tip: 'você paga ao outro todo mês' },
];

export function TreatyTerms({ target, action, value, onChange }: { target: string; action: DiploActionKind; value: Terms; onChange: (t: Terms) => void }) {
  const params = { years: value.years, clauses: value.clauses };
  const acc = useView((e) => e.audienceScore(target, action, params), [target, action, JSON.stringify(params)]);
  const states = useView((e) => e.diplomacy(), []);
  const has = (k: TermsClause['kind']) => value.clauses.find((c) => c.kind === k);
  const set = (k: TermsClause['kind'], patch: Partial<TermsClause> | null) => {
    const rest = value.clauses.filter((c) => c.kind !== k);
    onChange({ ...value, clauses: patch === null ? rest : [...rest, { ...(has(k) ?? { kind: k }), ...patch }] });
  };
  return (
    <div className="treaty-terms o-extra">
      <div className="seg" role="radiogroup" aria-label="Prazo">
        {[5, 10, 20].map((y) => (
          <button key={y} role="radio" aria-checked={value.years === y} className={value.years === y ? 'on' : ''} onClick={() => onChange({ ...value, years: y })}>
            {y} anos
          </button>
        ))}
      </div>
      {KINDS.map((k) => {
        const c = has(k.kind);
        return (
          <div key={k.kind} className="tt-clause">
            <label className="check small" title={k.tip}>
              <input type="checkbox" checked={!!c} onChange={(e) => set(k.kind, e.target.checked ? {} : null)} /> {k.label}
            </label>
            {c && (k.kind === 'support' || k.kind === 'partition') && (
              <select value={c.against ?? ''} onChange={(e) => set(k.kind, { against: e.target.value || undefined })} aria-label={k.kind === 'support' ? 'Rival' : 'Terceiro'}>
                <option value="">{k.kind === 'support' ? 'contra…' : 'de quem…'}</option>
                {(states ?? []).filter((x) => x.id !== target).map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            )}
            {c && k.kind === 'subsidy' && <input type="number" min={1} step={1} value={c.amount ?? 1} onChange={(e) => set('subsidy', { amount: Math.max(1, Math.round(Number(e.target.value) || 1)) })} aria-label="Valor por mês" style={{ width: '5em' }} />}
            {c && (
              <label className="check small">
                <input type="checkbox" checked={!!c.secret} onChange={(e) => set(k.kind, { secret: e.target.checked })} /> secreta
              </label>
            )}
          </div>
        );
      })}
      {acc && <STBar S={acc.S} T={acc.T} parts={acc.parts} label={acc.impossible ? 'impossível' : undefined} />}
    </div>
  );
}
