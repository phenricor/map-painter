// Economy tab pieces of spec 0.5.0 § 3: the debt with where its rate comes from and the automatic amortization as an
// option (eco-1, eco-3, eco-4), taxes and tariff with gains and losses before the click (eco-7), works in progress as
// rings with "Cancelar" (eco-5), the priority mode in one line (eco-12) and the signed concessions (eco-6).
import { useState } from 'react';
import type { PlayerAction } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { INVEST_PT, n0, n1 } from '../lib/format';
import { Icon } from './icons';
import { Empty, Info } from './ui';
import { Chip, Ring } from './visual';

export function GainLoss({ title, gains, losses }: { title?: string; gains: string[]; losses: string[] }) {
  return (
    <span className="gl-pair small">
      {title && <b className="gl-title">{title}:</b>}
      {gains.length > 0 && (
        <span className="gl-line">
          <span className="g">ganha</span>
          <span>{gains.join(' · ')}</span>
        </span>
      )}
      {losses.length > 0 && (
        <span className="gl-line">
          <span className="l">perde</span>
          <span>{losses.join(' · ')}</span>
        </span>
      )}
    </span>
  );
}

const dec = (x: number) => String(Math.round(x * 10) / 10).replace('.', ',');
const signedPts = (x: number) => (x > 0 ? `+${dec(x)}` : x < 0 ? `−${dec(-x)}` : '0');

/** Debt (spec 0.4.2 § 2, 0.5.0 eco-1/3/4): pay, borrow, renegotiate — each with gain and loss first; where the rate
 *  comes from; the automatic amortization as the player's option; blocked options say why and until when. */
export function DebtBox() {
  const g = useGame();
  const d = useView((e) => e.debt(), []);
  const [busy, setBusy] = useState(false);
  if (!d) return null;
  const run = (a: PlayerAction, quiet = false) => {
    setBusy(true);
    void g.act(a, { quiet }).finally(() => setBusy(false));
  };
  return (
    <section className="debt-box eco-debt">
      <h4>
        <Icon name="debt" /> Dívida
      </h4>
      <div className="three">
        <span className="big-stat">
          <span className="v">{n1(d.debt)}</span>
          <span className="k">dívida</span>
        </span>
        <span className="big-stat">
          <span className="v">{String(d.rate).replace('.', ',')}%</span>
          <span className="k">juros ao ano{d.rateCut ? ' (renegociados)' : ''}</span>
        </span>
        <span className="big-stat">
          <span className="v">{n1(d.monthly)}</span>
          <span className="k">juros/mês</span>
        </span>
      </div>
      <details className="eco-rate">
        <summary className="small">
          {Math.abs(d.rateTotal - d.rate) >= 0.05 ? `De onde vem a taxa: ${dec(d.rateTotal)}% a partir do mês que vem` : `De onde vem a taxa de ${dec(d.rateTotal)}%`}
        </summary>
        <div className="eco-kv">
          {d.rateParts.map((p, i) => (
            <span key={p.label} className="eco-kv-row">
              <span>{p.label}</span>
              <span className={`num ${i === 0 ? '' : p.value < 0 ? 'pos' : p.value > 0 ? 'neg' : ''}`}>{i === 0 ? `${dec(p.value)}%` : signedPts(p.value)}</span>
            </span>
          ))}
          <span className="eco-kv-row tot">
            <span>taxa</span>
            <span className="num">{dec(d.rateTotal)}%</span>
          </span>
        </div>
      </details>
      <p className="small quiet">
        Os banqueiros de Londres e Paris emprestam até {n0(d.limit)} ({d.room > 0 ? `faltam ${n0(d.room)}` : 'no teto'}). Acima disso, vem a reestruturação.
      </p>
      {d.debt > 0 && (
        <ul className="debt-opts">
          {d.repay.map((o) => (
            <li key={o.label}>
              <button className="btn small" disabled={busy || !!o.blocked} onClick={() => run({ type: 'debt.repay', amount: o.amount })}>
                {o.label}
                {o.amount > 0 ? ` (${n1(o.amount)})` : ''}
              </button>
              {o.blocked ? <span className="small quiet">{o.blocked}</span> : <GainLoss gains={o.gains} losses={o.losses} />}
            </li>
          ))}
        </ul>
      )}
      <ul className="debt-opts">
        {d.borrow.map((o) => (
          <li key={o.label}>
            <button className="btn small ghost" disabled={busy} onClick={() => run({ type: 'debt.borrow', amount: o.amount })}>
              {o.label}
            </button>
            <GainLoss gains={o.gains} losses={o.losses} />
          </li>
        ))}
        {d.borrowBlocked && (
          <li>
            <button className="btn small ghost" disabled>
              Tomar empréstimo
            </button>
            <span className="small neg">{d.borrowBlocked}</span>
          </li>
        )}
      </ul>
      <label className="small eco-check">
        <input type="checkbox" checked={d.autoRepay} disabled={busy} onChange={(e) => run({ type: 'settings.set', settings: { autoRepay: e.target.checked } }, true)} /> Amortizar sozinho quando o tesouro passar de {d.autoRepayAbove} meses de receita
      </label>
      {d.debt > 0 && (
        <>
          <p className="small">
            <b>Renegociar com os banqueiros</b>
            <span className="quiet"> · uma vez a cada 5 anos</span>
          </p>
          <ul className="debt-opts">
            {d.renegotiate.options.map((o) => (
              <li key={o.id}>
                <button className="btn small ghost" disabled={busy || !!o.blocked} onClick={() => run({ type: 'debt.renegotiate', option: o.id })}>
                  {o.label}
                </button>
                {o.blocked ? <span className="small neg">{o.blocked}</span> : <GainLoss gains={o.gains} losses={o.losses} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** Taxes and tariff (spec 0.5.0 eco-7): each level with what it gains and loses; the tariff goes to the chamber,
 *  one level at a time. */
export function TaxTariff() {
  const g = useGame();
  const v = useView((e) => e.taxPreview(), []);
  if (!v) return null;
  // the alternative worth showing: one step up (or down, at the top)
  const alt = <T extends { current: boolean; blocked?: string }>(list: T[]) => {
    const cur = list.findIndex((x) => x.current);
    return list[cur < 2 ? cur + 1 : 1];
  };
  const taxAlt = alt(v.tax);
  const tarAlt = alt(v.tariff);
  return (
    <>
      <h4>Impostos e tarifa</h4>
      <ul className="prios eco-tax">
        <li className="prio-row eco-lever">
          <span className="prio-name">
            <Icon name="treasury" /> Impostos
          </span>
          <span className="seg" role="radiogroup" aria-label="Impostos">
            {v.tax.map((t) => (
              <button key={t.level} role="radio" aria-checked={t.current} className={t.current ? 'on' : ''} onClick={() => !t.current && g.act({ type: 'tax.set', level: t.level })}>
                {t.label}
              </button>
            ))}
          </span>
          {taxAlt && !taxAlt.current && <GainLoss title={taxAlt.label} gains={taxAlt.gains} losses={taxAlt.losses} />}
        </li>
        <li className="prio-row eco-lever">
          <span className="prio-name">
            <Icon name="customs_union" /> Tarifa
          </span>
          <span className="seg" role="radiogroup" aria-label="Tarifa">
            {v.tariff.map((t) => (
              <button
                key={t.level}
                role="radio"
                aria-checked={t.current}
                className={t.current ? 'on' : ''}
                disabled={!t.current && !!t.blocked}
                title={t.blocked}
                onClick={() => !t.current && g.act({ type: 'tariff.set', level: t.level })}
              >
                {t.label}
              </button>
            ))}
          </span>
          {tarAlt && !tarAlt.current && <GainLoss title={tarAlt.label.replace(/^Abrir pauta: /, '').replace(/^./, (c) => c.toUpperCase())} gains={tarAlt.gains} losses={tarAlt.losses} />}
          {tarAlt && 'chamber' in tarAlt && tarAlt.chamber && <span className="small quiet">{tarAlt.chamber}</span>}
        </li>
      </ul>
    </>
  );
}

/** Works in progress (spec 0.5.0 eco-5): a ring for the time, and "Cancelar" with what comes back and what is lost. */
export function WorksInProgress({ items }: { items: StateV['investments'] }) {
  const g = useGame();
  const [open, setOpen] = useState<string | null>(null);
  if (!items.length) return <Empty>Nenhuma. Assine uma proposta acima ou clique numa província sua para investir.</Empty>;
  return (
    <ul className="eco-works">
      {items.map((i) => (
        <li key={i.id}>
          <Ring value={i.total - i.monthsLeft} total={i.total} label={`${i.total - i.monthsLeft} de ${i.total} meses`} />
          <span className="eco-work-body">
            <span className="small">
              <b>{(INVEST_PT[i.kind] ?? i.kind).replace(/^./, (c) => c.toUpperCase())}</b> em{' '}
              <button className="link" onClick={() => g.setPanel({ kind: 'province', id: i.province })}>
                {i.provinceName}
              </button>{' '}
              <span className="quiet">
                · {i.total - i.monthsLeft} de {i.total} meses{i.auto ? ' · iniciada pelo governo' : ''}
                {i.offer ? ' · contrato' : ''}
              </span>
            </span>
            {open === i.id ? (
              <>
                <GainLoss gains={i.cancel.gains} losses={i.cancel.losses} />
                <span className="row gap">
                  <button className="btn small" onClick={() => void g.act({ type: 'invest.cancel', id: i.id }).then(() => setOpen(null))}>
                    Cancelar a obra
                  </button>
                  <button className="btn small ghost" onClick={() => setOpen(null)}>
                    Manter
                  </button>
                </span>
              </>
            ) : i.cancel.blocked ? (
              <span className="small quiet">{i.cancel.blocked}</span>
            ) : (
              <span className="row gap wrap">
                <button className="btn small ghost" onClick={() => setOpen(i.id)}>
                  Cancelar
                </button>
                <Chip icon="treasury" tone="good" title="O que volta ao tesouro">
                  +{dec(i.cancel.refund)} de volta
                </Chip>
              </span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The economy mode in one line, with the switch (spec 0.5.0 eco-12). */
export function EconomyModeNote() {
  const g = useGame();
  const s = useView((e) => e.settings(), []);
  if (!s) return null;
  const full = s.economyDetail === 'full';
  return (
    <p className="small quiet eco-mode">
      {full ? 'Modo completo: você escolhe cada obra; Infraestrutura e Indústria em Alta viram verba (obras do tipo mais rápidas e baratas).' : 'Modo simples: o governo inicia obras com o tesouro pelas prioridades, e avisa a cada uma.'}{' '}
      <button className="link small" onClick={() => g.act({ type: 'settings.set', settings: { economyDetail: full ? 'simple' : 'full' } })}>
        Trocar para {full ? 'simples' : 'completo'}
      </button>
    </p>
  );
}

const CONCESSION_ICON: Record<string, string> = { mining: 'industry', bank: 'treasury', telegraph: 'research', shipping: 'port' };

/** Signed concessions (spec 0.5.0 eco-6). */
export function ConcessionsList({ items }: { items: StateV['concessions'] }) {
  if (!items.length) return null;
  return (
    <>
      <h4>Concessões</h4>
      <ul className="plain small eco-conc">
        {items.map((c) => (
          <li key={c.id}>
            <Icon name={CONCESSION_ICON[c.kind] ?? 'economy'} /> <b>{c.name}</b> — {c.investor}
            {c.startsIn > 0 ? ` · em obras, ${c.startsIn} meses` : c.yearsLeft === null ? ' · permanente' : ` · faltam ${c.yearsLeft} anos`}
          </li>
        ))}
      </ul>
    </>
  );
}

type WorkV = import('../game/types').ProvinceV['investments'][number];

/** The works of one of the player's provinces (spec 0.5.0 eco-5/6/9): what each delivers, what is missing in the
 *  treasury with the loan shortcut, and works in progress as rings with "Cancelar". */
export function ProvinceWorks({ province, items }: { province: string; items: WorkV[] }) {
  const g = useGame();
  const [open, setOpen] = useState<string | null>(null);
  const name = (k: string) => (INVEST_PT[k] ?? k).replace(/^./, (c) => c.toUpperCase());
  const doing = items.filter((i) => i.work);
  const can = items.filter((i) => !i.work && i.inProgress === undefined);
  return (
    <>
      <ul className="debt-opts eco-pworks">
        {can.map((i) => {
          const money = !!i.missing && /^Faltam/.test(i.blocked ?? '');
          const what =
            i.gain !== undefined
              ? i.gain > 0
                ? `+${dec(i.gain)}/mês${i.cost > 0 ? ` · se paga em ${dec(i.cost / i.gain / 12)} anos` : ''}`
                : 'não rende nada agora'
              : i.effect;
          return (
            <li key={i.kind} className={i.blocked && !money ? 'eco-off' : ''}>
              <span className="small">
                <Icon name={i.kind === 'schools' ? 'school' : i.kind} /> <b>{name(i.kind)}</b>
                {i.gain !== undefined && what && !(i.blocked && !money) ? ` · ${what}` : ''}
                {i.months ? <span className="quiet"> · {i.months} meses</span> : null}
                {i.gain === undefined && what ? (
                  <>
                    {' '}
                    <Info tip={what} label={`O que faz: ${name(i.kind)}`} />
                  </>
                ) : null}
              </span>
              {i.blocked && !money ? (
                <span className="small quiet">{i.blocked}</span>
              ) : (
                <>
                  <button className="btn small" data-primary disabled={!!i.blocked} onClick={() => g.act({ type: 'invest', kind: i.kind, province })}>
                    Investir {n0(i.cost)}
                  </button>
                  {money && <span className="small neg">{i.blocked}</span>}
                  {money && i.borrow !== undefined && (
                    <button className="link small" onClick={() => g.act({ type: 'invest', kind: i.kind, province, borrow: true })}>
                      Tomar {n0(i.borrow)} emprestado e investir
                    </button>
                  )}
                  {i.kind === 'railway' && !i.blocked && <span className="small quiet">Ferrovias contam a rede: ligar províncias à capital aumenta a produção de todas elas.</span>}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {doing.length > 0 && (
        <>
          <h4>Obras em andamento</h4>
          <ul className="eco-works">
            {doing.map((i) => {
              const w = i.work!;
              const done = w.total - w.monthsLeft;
              return (
                <li key={w.id}>
                  <Ring value={done} total={w.total} label={`${done} de ${w.total} meses`} />
                  <span className="eco-work-body">
                    <span className="small">
                      <b>{name(i.kind)}</b> <span className="quiet">· {done} de {w.total} meses</span>
                    </span>
                    {w.cancel.blocked ? (
                      <span className="small quiet">{w.cancel.blocked}</span>
                    ) : open === w.id ? (
                      <>
                        <GainLoss gains={w.cancel.gains} losses={w.cancel.losses} />
                        <span className="row gap">
                          <button className="btn small" onClick={() => void g.act({ type: 'invest.cancel', id: w.id }).then(() => setOpen(null))}>
                            Cancelar a obra
                          </button>
                          <button className="btn small ghost" onClick={() => setOpen(null)}>
                            Manter
                          </button>
                        </span>
                      </>
                    ) : (
                      <span className="row gap wrap">
                        <button className="btn small ghost" onClick={() => setOpen(w.id)}>
                          Cancelar
                        </button>
                        <GainLoss gains={w.cancel.gains} losses={w.cancel.losses} />
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
