// Investment offers (docs/03 § 2.6): proposals from local, national and foreign capital, the contracts signed,
// and the investment climate that makes them more or less frequent. Lives at the top of State → Economy.
import { useGame, useView } from '../game/GameContext';
import { n0, n1, nm } from '../lib/format';
import { Empty, Tip } from './ui';
import { Icon } from './icons';
import { GainLoss } from './EconomyParts';
import type { OpportunitiesV as OppV } from '../game/types';
type OfferV = OppV['offers'][number];

const KIND_ICON: Record<string, string> = { railway: 'railway', industry: 'industry', port: 'port', schools: 'school' };
const CONCESSION_ICON: Record<string, string> = { mining: 'industry', bank: 'treasury', telegraph: 'research', shipping: 'port' };

/** A concession (spec 0.5.0 eco-6): what you would not build by yourself, with its own effect and political price. */
function ConcessionCard({ o }: { o: OfferV }) {
  const g = useGame();
  const raise = o.monthsToRaise;
  return (
    <li className={`offer ${o.origin} concession`}>
      <div className="offer-head">
        <Icon name={CONCESSION_ICON[o.concession!] ?? 'economy'} />
        <b className="offer-name">{o.name}</b>
        <span className="chip">{o.originName}</span>
      </div>
      <p className="small quiet offer-by">
        {o.investor}
        {o.investorStateName ? ` (${o.investorStateName})` : ''} · {o.provinceNames[0]} · {o.expiresIn <= 0 ? 'último mês' : `caduca em ${months(o.expiresIn)}`}
      </p>
      {o.effects && <GainLoss gains={o.effects.gains} losses={o.effects.losses} />}
      {o.concession === 'mining' && <p className="small quiet">Você não abre minas assim sozinho: falta o capital e a técnica de fora.</p>}
      <div className="offer-act">
        <span className="small quiet">{o.blocked ? o.blocked : o.share <= 0 || raise === 0 ? 'O tesouro já cobre a sua parte.' : raise !== null ? `No saldo atual, você junta em ${months(raise)}.` : ''}</span>
        <span className="row gap">
          <button className="btn small" onClick={() => g.act({ type: 'offer.decline', id: o.id })}>
            Recusar
          </button>
          <button className="btn small primary" disabled={!!o.blocked} onClick={() => g.act({ type: 'offer.accept', id: o.id })}>
            Assinar
          </button>
        </span>
      </div>
    </li>
  );
}

function months(n: number): string {
  return n === 1 ? '1 mês' : `${n} meses`;
}
function years(m: number): string {
  const y = m / 12;
  return y === 1 ? '1 ano' : `${n0(y)} anos`;
}

function OfferCard({ o }: { o: OfferV }) {
  const g = useGame();
  const ob = o.obligation;
  const raise = o.monthsToRaise;
  return (
    <li className={`offer ${o.origin}`}>
      <div className="offer-head">
        <Icon name={KIND_ICON[o.kind] ?? 'economy'} />
        <b className="offer-name">{o.name}</b>
        <span className={`chip ${o.expiresIn <= 1 ? 'warn' : ''}`} title="Depois disso, a proposta caduca">
          {o.expiresIn <= 0 ? 'último mês' : `expira em ${months(o.expiresIn)}`}
        </span>
      </div>
      <p className="small quiet offer-by">
        {o.investor} · {o.originName}
        {o.investorStateName ? ` (${o.investorStateName})` : ''}
        {o.provinces.length > 1 ? ` · ${o.provinceNames.join(', ')}` : ''}
      </p>
      <dl className="offer-terms">
        <div>
          <dt>Você paga</dt>
          <dd>
            <b>{n0(o.share)}</b> <span className="quiet">de {n0(o.total)}</span>
          </dd>
        </div>
        <div>
          <dt>Rende</dt>
          <dd className={o.gainNow > 0 ? 'pos' : ''}>+{nm(o.gainNow)}/mês</dd>
        </div>
        <div>
          <dt>Obra</dt>
          <dd>{months(o.months)}</dd>
        </div>
        <div>
          <dt>Paga-se em</dt>
          <dd>{o.paybackYears === null ? 'mais de 50 anos' : `${n1(o.paybackYears)} anos`}</dd>
        </div>
      </dl>
      <p className="small offer-ob">
        {!ob && 'Sem contrapartidas: o capital é da terra e não cobra nada depois.'}
        {ob?.kind === 'guarantee' && (
          <>
            Garantia de juros: <b>{nm(ob.perMonth)}/mês</b> por {years(ob.months)} depois da obra. No período, sobra {nm(o.netDuring)}/mês.
          </>
        )}
        {ob?.kind === 'remit' && (
          <>
            Remessa de lucros ao exterior: <b>{nm(ob.perMonth)}/mês</b> por {years(ob.months)} depois da obra. No período, sobra {nm(o.netDuring)}/mês. Aproxima você de {o.investorStateName} e pesa a favor de uma esfera de influência dele.
          </>
        )}
        {o.kind === 'railway' && ' Ferrovias também melhoram o suprimento na guerra, dão prestígio e ajudam a província a se desenvolver.'}
      </p>
      <div className="offer-act">
        <span className="small quiet">{o.blocked ? o.blocked : raise === 0 ? 'O tesouro já cobre a sua parte.' : raise !== null ? `No saldo atual, você junta em ${months(raise)}.` : ''}</span>
        <span className="row gap">
          <button className="btn small" onClick={() => g.act({ type: 'offer.decline', id: o.id })}>
            Recusar
          </button>
          <button className="btn small primary" disabled={!!o.blocked} onClick={() => g.act({ type: 'offer.accept', id: o.id })}>
            Assinar
          </button>
        </span>
      </div>
    </li>
  );
}

function Climate({ c }: { c: NonNullable<OppV['climate']> }) {
  const pct = Math.round(c.chance * 100);
  return (
    <details className="climate">
      <summary>
        <Icon name="gauge" />
        <span>
          Clima de investimento:{' '}
          {c.blocked ? <span className="neg">{c.blocked}</span> : c.everyMonths ? <>uma proposta a cada ~{months(c.everyMonths)} ({pct}% ao mês)</> : 'nenhuma proposta à vista'}
        </span>
      </summary>
      <p className="small quiet">
        Os investidores olham o saldo mensal projetado ({nm(c.netTrend)}/mês) e só propõem o que você consegue pagar antes de a proposta expirar: o prazo é a sua parte dividida por esse saldo, de 3 a 12 meses.
      </p>
      {c.factors.length > 0 && (
        <ul className="plain small">
          {c.factors.map((f) => (
            <li key={f.label}>
              <span className={f.factor >= 1 ? 'pos' : 'neg'}>×{n1(f.factor)}</span> {f.label}
            </li>
          ))}
        </ul>
      )}
      <ul className="plain small">
        {(['local', 'national', 'foreign'] as const).map((k) => (
          <li key={k}>
            <b>{{ local: 'Capital local', national: 'Capital nacional', foreign: 'Capital estrangeiro' }[k]}</b> ×{n1(c.origins[k].factor)}
            {c.origins[k].why.length ? `: ${c.origins[k].why.join(', ')}` : ''}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function Opportunities() {
  const v = useView((e) => e.opportunities(), []);
  if (!v) return null;
  return (
    <section className="opps">
      <h4>
        <Icon name="opportunity" /> Propostas de investimento
      </h4>
      {v.offers.length === 0 ? <Empty>Nenhuma proposta aberta. Elas chegam de tempos em tempos.</Empty> : <ul className="offers">{v.offers.map((o) => (o.concession ? <ConcessionCard key={o.id} o={o} /> : <OfferCard key={o.id} o={o} />))}</ul>}
      {v.climate && <Climate c={v.climate} />}
      {v.contracts.length > 0 && (
        <>
          <h4>Contratos</h4>
          <ul className="plain small contracts">
            {v.contracts.map((c) => (
              <li key={c.id}>
                <Tip tip={<span className="bd">{c.kind === 'guarantee' ? 'Garantia de juros aos banqueiros nacionais.' : 'Parte do lucro remetida ao exterior.'} Entra nas despesas do mês.</span>}>
                  <span>
                    <b>{c.name}</b> — {c.investor}: {c.kind === 'guarantee' ? 'garantia' : 'remessa'} de {nm(c.perMonth)}/mês,{' '}
                    {c.startsIn > 0 ? `começa em ${months(c.startsIn)}` : `faltam ${months(c.monthsLeft)}`}
                    {c.suspended ? ' (suspensa pela guerra)' : ''}
                  </span>
                </Tip>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
