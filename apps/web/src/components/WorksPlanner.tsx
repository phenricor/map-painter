// 0.19.6 "Onde investir": every work the player can start in its provinces, in one list — the best returns first,
// or by gain a month or cost; filtered by kind; "Investir" (or the loan) on the row. The Investimentos tab shows the
// five best and opens the full list in a modal (docs/08-ui § 10: the block shows the essential and a hook).
import { useMemo, useState } from 'react';
import type { InvestmentKind } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { INVEST_PT, n0 } from '../lib/format';
import { Icon } from './icons';
import { Info, Modal } from './ui';

type Planner = NonNullable<Awaited<ReturnType<ReturnType<typeof useGame>['engine']['worksPlanner']>>>;
type Row = Planner['rows'][number];
type Sort = 'return' | 'gain' | 'cost';
type Filter = 'paying' | InvestmentKind;

const dec = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');
const KIND_ORDER: InvestmentKind[] = ['railway', 'industry', 'port', 'mine', 'schools', 'university', 'fortress', 'barracks', 'police', 'naval_base', 'arsenal'];
const PAYING = new Set<InvestmentKind>(['railway', 'industry', 'port', 'mine']);
const icon = (k: string) => (k === 'schools' ? 'school' : k);

/** money first: what it returns per unit spent; ties by gain */
const byReturn = (a: Row, b: Row) => (b.gain ?? 0) / Math.max(1, b.cost) - (a.gain ?? 0) / Math.max(1, a.cost) || (b.gain ?? 0) - (a.gain ?? 0);

function sortRows(rows: Row[], sort: Sort): Row[] {
  const r = [...rows];
  if (sort === 'cost') return r.sort((a, b) => a.cost - b.cost || a.name.localeCompare(b.name));
  if (sort === 'gain') return r.sort((a, b) => (b.gain ?? -1) - (a.gain ?? -1) || a.cost - b.cost);
  return r.sort((a, b) => (a.gain === undefined && b.gain === undefined ? a.cost - b.cost : byReturn(a, b)));
}

/** one work on one province: what it is, what it gives, and the button */
function WorkRow({ r, onInvest, onOpen }: { r: Row; onInvest: (r: Row, borrow: boolean) => void; onOpen?: () => void }) {
  const g = useGame();
  const name = INVEST_PT[r.kind] ?? r.kind;
  const what = r.gain !== undefined ? (r.gain > 0 ? `+${dec(r.gain)}/mês${r.paybackYears !== null ? ` · se paga em ${dec(r.paybackYears)} anos` : ''}` : 'não rende nada agora') : r.effect;
  return (
    <div className="wk-row">
      <span className="wk-ic" aria-hidden>
        <Icon name={icon(r.kind)} />
      </span>
      <span className="wk-main">
        <button type="button" className="link wk-prov" onClick={() => (g.setPanel({ kind: 'province', id: r.province }), onOpen?.())}>
          {r.name}
        </button>
        {r.region && <span className="small quiet"> · {r.region}</span>}
        <span className="wk-what small">
          <b>{name}</b> · {r.gain !== undefined ? <span className={r.gain > 0 ? 'pos' : 'quiet'}>{what}</span> : <span className="quiet">{what}</span>} · {r.months} meses
        </span>
      </span>
      <span className="wk-act">
        <button type="button" className="btn small" data-primary disabled={!!r.missing} onClick={() => onInvest(r, false)}>
          Investir {n0(r.cost)}
        </button>
        {r.missing !== undefined &&
          (r.borrow !== undefined ? (
            <button type="button" className="link small" onClick={() => onInvest(r, true)}>
              Faltam {n0(r.missing)}: tomar emprestado
            </button>
          ) : (
            <span className="small neg">Faltam {n0(r.missing)}</span>
          ))}
      </span>
    </div>
  );
}

function useInvest() {
  const g = useGame();
  return (r: Row, borrow: boolean) => void g.act({ type: 'invest', kind: r.kind, province: r.province, borrow: borrow || undefined });
}

/** the Investimentos tab: the five best returns now, and the hook to the whole list */
export function WorksTop() {
  const v = useView((e) => e.worksPlanner(), []);
  const [open, setOpen] = useState(false);
  const invest = useInvest();
  const top = useMemo(() => (v ? sortRows(v.rows.filter((r) => PAYING.has(r.kind) && (r.gain ?? 0) > 0), 'return').slice(0, 5) : []), [v]);
  if (!v) return null;
  return (
    <div className="vk-box wk-top">
      <h4>
        Onde investir{' '}
        <Info
          label="Sobre onde investir"
          tip="As obras que rendem dinheiro em todas as suas províncias, das que se pagam mais rápido para as mais lentas. O ganho é o que a obra pronta acrescenta ao tesouro por mês; ferrovias contam a rede (ligar províncias à capital aumenta a produção de todas)."
        />
      </h4>
      {top.length ? top.map((r) => <WorkRow key={`${r.province}:${r.kind}`} r={r} onInvest={invest} />) : <p className="small quiet">Nenhuma obra que renda dinheiro pode começar agora.</p>}
      <button type="button" className="btn small" onClick={() => setOpen(true)}>
        Ver todas as obras ({v.rows.length})
      </button>
      {open && <WorksModal onClose={() => setOpen(false)} />}
    </div>
  );
}

/** the whole list: sort, filter by kind, invest on the row; "Ver no mapa" lights the provinces shown first */
export function WorksModal({ onClose }: { onClose: () => void }) {
  const g = useGame();
  const v = useView((e) => e.worksPlanner(), []);
  const invest = useInvest();
  const [sort, setSort] = useState<Sort>('return');
  const [filter, setFilter] = useState<Filter>('paying');
  const [limit, setLimit] = useState(30);
  const counts = useMemo(() => {
    const c: Partial<Record<Filter, number>> = {};
    for (const r of v?.rows ?? []) {
      c[r.kind] = (c[r.kind] ?? 0) + 1;
      if (PAYING.has(r.kind)) c.paying = (c.paying ?? 0) + 1;
    }
    return c;
  }, [v]);
  const shown = useMemo(() => {
    if (!v) return [];
    const rows = v.rows.filter((r) => (filter === 'paying' ? PAYING.has(r.kind) : r.kind === filter));
    return sortRows(rows, PAYING.has(filter as InvestmentKind) || filter === 'paying' ? sort : sort === 'gain' ? 'cost' : sort);
  }, [v, sort, filter]);
  const paying = filter === 'paying' || PAYING.has(filter as InvestmentKind);
  return (
    <Modal title="Onde investir" onClose={onClose} wide className="wk-modal">
      {!v ? (
        <p className="small quiet">Calculando…</p>
      ) : (
        <>
          <p className="small">
            Tesouro <b className="num">{n0(v.treasury)}</b> · obras em andamento <b className="num">{v.inProgress}</b>
          </p>
          <div className="seg seg-filter" role="tablist" aria-label="Filtrar obras">
            {(['paying', ...KIND_ORDER] as Filter[])
              .filter((f) => f === 'paying' || counts[f])
              .map((f) => (
                <button key={f} type="button" role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => (setFilter(f), setLimit(30))}>
                  {f === 'paying' ? 'Que rendem' : INVEST_PT[f]}
                  <span className="n"> {counts[f] ?? 0}</span>
                </button>
              ))}
          </div>
          <div className="row between wrap wk-tools">
            {paying ? (
              <span className="seg" role="radiogroup" aria-label="Ordenar por">
                {(
                  [
                    ['return', 'Melhor retorno'],
                    ['gain', 'Maior ganho'],
                    ['cost', 'Mais barata'],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} type="button" role="radio" aria-checked={sort === k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>
                    {l}
                  </button>
                ))}
              </span>
            ) : (
              <span className="small quiet">Das mais baratas às mais caras.</span>
            )}
            <button
              type="button"
              className="link small"
              onClick={() => {
                const ids = [...new Set(shown.slice(0, 12).map((r) => r.province))];
                g.showOnMap(ids, ids);
                onClose();
              }}
            >
              Ver no mapa
            </button>
          </div>
          {shown.length ? shown.slice(0, limit).map((r) => <WorkRow key={`${r.province}:${r.kind}`} r={r} onInvest={invest} onOpen={onClose} />) : <p className="small quiet">Nenhuma obra desse tipo pode começar agora.</p>}
          {shown.length > limit && (
            <button type="button" className="k-more" onClick={() => setLimit((x) => x + 30)}>
              mostrar mais ({shown.length - limit})
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
