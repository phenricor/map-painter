// Spec 0.20.0 bal-6: the Balanço — the review of the year (or half-year) that ended. It opens by itself in January
// (ReviewWatcher) and lives in the Diário › Balanços. Five tabs: Resumo, Decisões, Rankings, Quem decidiu, Números.
// Kit pieces born here (docs/08-ui § 10): the cascade of causes (Causes), the "who decided" bar (WhoBar) and the
// verdict badge (VerdictBadge).
import { useMemo, useState } from 'react';
import type { DecisionWho, ReviewCause, ReviewDecision, ReviewRank, Verdict } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { n0, n1 } from '../lib/format';
import { Icon } from './icons';
import { Info, Modal } from './ui';
import { Sec } from './visual';

type RV = NonNullable<Awaited<ReturnType<ReturnType<typeof useGame>['engine']['review']>>>;
type Who = DecisionWho | 'world';
type Tab = 'summary' | 'decisions' | 'ranks' | 'authors' | 'numbers';

const VERDICT_PT: Record<Verdict, string> = { paid: 'Valeu', costly: 'Saiu caro', yielding: 'Rendendo', early: 'Cedo para dizer', none: 'Sem efeito' };
const AREA_PT: Record<string, string> = { law: 'Leis e política', diplo: 'Diplomacia', war: 'Guerra', eco: 'Economia', army: 'Exército', event: 'Eventos' };
const AREA_ICON: Record<string, string> = { law: 'reform', diplo: 'diplomacy', war: 'swords', eco: 'economy', army: 'army', event: 'milestone' };
const WHO_PT: Record<Who, string> = { player: 'Você', cabinet: 'Gabinete', commission: 'Comissão de Guerra', auto: 'Automático', program: 'Programas', world: 'O mundo' };
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** numbers where a fall is good news */
const DOWN_GOOD = new Set(['debt', 'exhaustion']);

const isMoney = (m: string) => m === 'treasury' || m === 'debt' || m === 'budget';
function sgn(m: string, v: number): string {
  const a = Math.abs(v);
  const t = isMoney(m) || m === 'army' ? n0(a) : n1(a);
  return Math.abs(v) < 0.05 ? '0' : `${v > 0 ? '+' : '−'}${t}`;
}
const tone = (m: string, v: number) => (Math.abs(v) < 0.05 ? 'quiet' : (v > 0) !== DOWN_GOOD.has(m) ? 'pos' : 'neg');
const whoName = (d: { who: Who; by?: string; ministry?: string }) => (d.who === 'cabinet' && d.by ? `${d.by}${d.ministry ? ` · ${d.ministry}` : ''}` : d.who === 'auto' || d.who === 'program' ? (d.by ?? WHO_PT[d.who]) : WHO_PT[d.who]);

export function WhoDot({ who }: { who: Who }) {
  return <i className={`who-dot w-${who}`} aria-hidden />;
}

/** kit: the verdict of a decision */
export function VerdictBadge({ v }: { v: Verdict }) {
  return <span className={`k-badge verdict v-${v}`}>{VERDICT_PT[v]}</span>;
}

/** kit: who decided, as one bar split by author, with the legend (a tap filters) */
export function WhoBar({ counts, onPick }: { counts: Partial<Record<Who, number>>; onPick?: (w: Who) => void }) {
  const tot = Object.values(counts).reduce((a, v) => a + (v ?? 0), 0) || 1;
  const entries = (Object.entries(counts) as [Who, number][]).filter(([, v]) => v > 0);
  return (
    <div className="who-bar">
      <div className="who-share" role="img" aria-label={entries.map(([w, v]) => `${WHO_PT[w]} ${v}`).join(', ')}>
        {entries.map(([w, v]) => (
          <i key={w} className={`w-${w}`} style={{ width: `${(v / tot) * 100}%` }} />
        ))}
      </div>
      <div className="who-legend">
        {entries.map(([w, v]) => (
          <button key={w} type="button" className="who" onClick={() => onPick?.(w)} disabled={!onPick}>
            <WhoDot who={w} />
            {WHO_PT[w]} <b className="num">{v}</b>
          </button>
        ))}
      </div>
    </div>
  );
}

/** kit: the cascade of causes of a change — a bar from the middle per cause, coloured by who caused it */
export function Causes({ metric, causes, onOpen }: { metric: string; causes: ReviewCause[]; onOpen?: (decision: number) => void }) {
  const max = Math.max(1e-9, ...causes.map((c) => Math.abs(c.value)));
  return (
    <div className="causes">
      {causes.map((c) => {
        const open = c.decision !== undefined && onOpen;
        const body = (
          <>
            <span className="c-lab">
              <span>{c.label}</span>
              <span className="who">
                <WhoDot who={c.who} />
                {WHO_PT[c.who]}
              </span>
            </span>
            <span className="c-bar" aria-hidden>
              <em />
              <i className={`w-${c.who}`} style={{ [c.value < 0 ? 'right' : 'left']: '50%', width: `${(Math.abs(c.value) / max) * 50}%` }} />
            </span>
            <span className={`num ${tone(metric, c.value)}`}>{sgn(metric, c.value)}</span>
          </>
        );
        return open ? (
          <button key={c.key} type="button" className="c-row" onClick={() => onOpen!(c.decision!)}>
            {body}
          </button>
        ) : (
          <div key={c.key} className="c-row">
            {body}
          </div>
        );
      })}
    </div>
  );
}

function Fx({ fx, names, max = 99 }: { fx: Record<string, number>; names: Record<string, string>; max?: number }) {
  const list = Object.entries(fx)
    .filter(([, v]) => Math.abs(v) >= 0.05)
    .sort((a, b) => Math.abs(b[1]) * (isMoney(b[0]) ? 0.05 : 1) - Math.abs(a[1]) * (isMoney(a[0]) ? 0.05 : 1));
  return (
    <span className="rv-chips">
      {list.slice(0, max).map(([m, v]) => (
        <span key={m} className={tone(m, v)}>
          {names[m] ?? m} {sgn(m, v)}
        </span>
      ))}
      {list.length > max && <span>+{list.length - max}</span>}
    </span>
  );
}

const monthOf = (rv: RV, turn: number) => MONTHS[(((turn - rv.from - 1 + (rv.half === 2 ? 6 : 0)) % 12) + 12) % 12];

/** the Balanço of a period; `id` absent: the newest */
export function ReviewModal({ id, onClose }: { id?: string; onClose: () => void }) {
  const [cur, setCur] = useState(id);
  const rv = useView((e) => e.review(cur), [cur]);
  const [tab, setTab] = useState<Tab>('summary');
  const [open, setOpen] = useState<number | null>(null);
  const [rank, setRank] = useState<string | null>(null);
  const [metric, setMetric] = useState('stability');
  const [area, setArea] = useState('all');
  const [who, setWho] = useState<string | null>(null);
  if (!rv) return null;
  const title = rv.half ? `Balanço do ${rv.half}º semestre de ${rv.year}` : `Balanço de ${rv.year}`;
  const go = (t: Tab) => setTab(t);
  const decision = open !== null ? rv.decisions.find((d) => d.id === open) : undefined;
  const r = rank ? rv.ranks.find((x) => x.key === rank) : undefined;
  const TABS: [Tab, string][] = rv.slim
    ? [['summary', 'Resumo']]
    : [
        ['summary', 'Resumo'],
        ['decisions', `Decisões (${rv.decisions.filter((d) => !d.old).length})`],
        ['ranks', 'Rankings'],
        ['authors', 'Quem decidiu'],
        ['numbers', 'Números'],
      ];
  return (
    <Modal title={title} onClose={onClose} wide className="rv-modal">
      <div className="row between rv-nav">
        {rv.prev ? (
          <button type="button" className="link small" onClick={() => (setCur(rv.prev), setTab('summary'))}>
            ‹ anterior
          </button>
        ) : (
          <span />
        )}
        <span className="small quiet">{rv.date}</span>
        {rv.next ? (
          <button type="button" className="link small" onClick={() => (setCur(rv.next), setTab('summary'))}>
            seguinte ›
          </button>
        ) : (
          <span />
        )}
      </div>
      {TABS.length > 1 && (
        <div className="seg seg-filter rv-tabs" role="tablist" aria-label="Partes do balanço">
          {TABS.map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => go(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      {tab === 'summary' && <Summary rv={rv} onOpen={setOpen} onTab={go} onMetric={(m) => (setMetric(m), go('numbers'))} onWho={(w) => (setWho(w), setArea('all'), go('decisions'))} />}
      {tab === 'decisions' && <Decisions rv={rv} area={area} setArea={setArea} who={who} setWho={setWho} onOpen={setOpen} />}
      {tab === 'ranks' && <Ranks rv={rv} onRank={setRank} />}
      {tab === 'authors' && <Authors rv={rv} onWho={(w) => (setWho(w), setArea('all'), go('decisions'))} />}
      {tab === 'numbers' && <Numbers rv={rv} metric={metric} setMetric={setMetric} onOpen={setOpen} />}
      {decision && <DecisionDetail rv={rv} d={decision} onClose={() => setOpen(null)} />}
      {r && <RankDetail rv={rv} r={r} onClose={() => setRank(null)} onOpen={setOpen} />}
    </Modal>
  );
}

function Summary({ rv, onOpen, onTab, onMetric, onWho }: { rv: RV; onOpen: (d: number) => void; onTab: (t: Tab) => void; onMetric: (m: string) => void; onWho: (w: string) => void }) {
  const best = rv.decisions.find((d) => d.id === rv.best);
  const worst = rv.decisions.find((d) => d.id === rv.worst);
  const counts: Partial<Record<Who, number>> = {};
  for (const d of rv.decisions) if (!d.old) counts[d.who] = (counts[d.who] ?? 0) + 1;
  const up = rv.ranks.filter((x) => x.from !== undefined && x.to < x.from);
  const down = rv.ranks.filter((x) => x.from !== undefined && x.to > x.from);
  const cab = rv.decisions.filter((d) => !d.old && d.who === 'cabinet');
  return (
    <div className="rv-body">
      {rv.verdict && (
        <p className="rv-verdict">
          {rv.verdict}
          {rv.verdictLlm && <span className="small quiet"> — o cronista</span>}
        </p>
      )}
      <div className="rv-kpis">
        {rv.top.map((t) => (
          <button key={t.key} type="button" className="rv-kpi" disabled={!rv.numbers[t.key]} onClick={() => onMetric(t.key)}>
            <span className="k">{t.key.startsWith('rel:') ? `Relação: ${rv.names[t.key.slice(4)] ?? t.key.slice(4)}` : t.label}</span>
            <span className="v num">{isMoney(t.key) ? n0(t.to) : n1(t.to)}</span>
            <span className={`d num ${tone(t.key, t.to - t.from)}`}>{sgn(t.key, t.to - t.from)} no período</span>
          </button>
        ))}
      </div>
      {!rv.slim && (
        <p className="small quiet">
          Suas decisões e as do governo explicam {Math.round(rv.explained * 100)}% das mudanças.{rv.world.length ? ` O resto veio de fora: ${rv.world.slice(0, 3).map((w) => w.label.toLowerCase()).join(', ')}.` : ''}
        </p>
      )}
      {!rv.slim && (up.length || down.length) ? (
        <button type="button" className="link small" onClick={() => onTab('ranks')}>
          Rankings: subiu em {up.length} e caiu em {down.length}
          {down.length ? ` (${down.slice(0, 2).map((x) => rv.rankLabels[x.key] ?? x.key).join(', ')})` : ''} ›
        </button>
      ) : null}
      {(best || worst) && (
        <>
          <Sec>Destaques</Sec>
          <div className="rv-best">
            {best && (
              <button type="button" onClick={() => onOpen(best.id)}>
                <span className="lab pos">Acerto do período</span>
                <b>{best.title}</b>
                <Fx fx={best.fx} names={rv.metrics} max={3} />
              </button>
            )}
            {worst && (
              <button type="button" onClick={() => onOpen(worst.id)}>
                <span className="lab neg">Saiu mais caro</span>
                <b>{worst.title}</b>
                <Fx fx={worst.fx} names={rv.metrics} max={3} />
              </button>
            )}
          </div>
        </>
      )}
      {!rv.slim && Object.keys(counts).length > 0 && (
        <>
          <Sec>Quem decidiu</Sec>
          <div className="vk-box">
            <WhoBar counts={counts} onPick={(w) => onWho(w)} />
            {cab.length > 0 && (
              <p className="small quiet">
                O gabinete tomou {cab.length} {cab.length === 1 ? 'decisão' : 'decisões'} sem perguntar.{' '}
                <button type="button" className="link small" onClick={() => onTab('authors')}>
                  Ver por ministro
                </button>
              </p>
            )}
          </div>
        </>
      )}
      {rv.world.length > 0 && (
        <>
          <Sec>Veio de fora</Sec>
          <ul className="rv-world">
            {rv.world.map((w) => (
              <li key={w.label}>
                <b>{w.label}</b>
                <Fx fx={w.fx} names={rv.metrics} />
              </li>
            ))}
          </ul>
        </>
      )}
      {rv.hooks.length > 0 && (
        <>
          <Sec>Para o próximo período</Sec>
          <ul className="rv-hooks">
            {rv.hooks.map((h) => (
              <li key={h}>
                <Icon name="tip" /> <span>{h}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function Decisions({ rv, area, setArea, who, setWho, onOpen }: { rv: RV; area: string; setArea: (a: string) => void; who: string | null; setWho: (w: string | null) => void; onOpen: (d: number) => void }) {
  const mine = rv.decisions.filter((d) => !d.old);
  const old = rv.decisions.filter((d) => d.old);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const d of mine) c[d.area] = (c[d.area] ?? 0) + 1;
    return c;
  }, [rv]);
  const whos = [...new Set(mine.map((d) => d.who))];
  const shown = (list: ReviewDecision[]) => list.filter((d) => (area === 'all' || d.area === area) && (!who || d.who === who));
  return (
    <div className="rv-body">
      <div className="seg seg-filter" role="tablist" aria-label="Área">
        {['all', ...Object.keys(AREA_PT).filter((k) => counts[k])].map((k) => (
          <button key={k} type="button" role="tab" aria-selected={area === k} className={area === k ? 'on' : ''} onClick={() => setArea(k)}>
            {k === 'all' ? 'Todas' : AREA_PT[k]}
            <span className="n"> {k === 'all' ? mine.length : counts[k]}</span>
          </button>
        ))}
      </div>
      {whos.length > 1 && (
        <div className="rv-whof">
          {whos.map((w) => (
            <button key={w} type="button" className={`who ${who === w ? 'on' : ''}`} aria-pressed={who === w} onClick={() => setWho(who === w ? null : w)}>
              <WhoDot who={w} />
              {WHO_PT[w]}
            </button>
          ))}
        </div>
      )}
      <DecisionRows rv={rv} list={shown(mine)} onOpen={onOpen} />
      {shown(old).length > 0 && (
        <>
          <Sec>Decisões antigas que ainda pesaram</Sec>
          <DecisionRows rv={rv} list={shown(old)} onOpen={onOpen} />
        </>
      )}
      {!shown(mine).length && !shown(old).length && <p className="small quiet">Nenhuma decisão com esse filtro.</p>}
    </div>
  );
}

function DecisionRows({ rv, list, onOpen }: { rv: RV; list: ReviewDecision[]; onOpen: (d: number) => void }) {
  return (
    <div className="rv-rows">
      {list.map((d) => (
        <button key={d.id} type="button" className="rv-row" onClick={() => onOpen(d.id)}>
          <span className="rv-ic" aria-hidden>
            <Icon name={AREA_ICON[d.area] ?? 'dot'} />
          </span>
          <span className="rv-mid">
            <b>{d.title}</b>
            <span className="rv-meta small">
              <span className="who">
                <WhoDot who={d.who} />
                {whoName(d)}
              </span>
              <span className="quiet">{d.old ? 'antes' : monthOf(rv, d.turn)}</span>
            </span>
            <Fx fx={d.fx} names={rv.metrics} max={4} />
          </span>
          <VerdictBadge v={d.verdict} />
        </button>
      ))}
    </div>
  );
}

function DecisionDetail({ rv, d, onClose }: { rv: RV; d: ReviewDecision; onClose: () => void }) {
  const g = useGame();
  const prevKeys = Object.keys(d.preview ?? {}).filter((k) => k !== 'gain');
  return (
    <Modal title={d.title} onClose={onClose} className="rv-detail">
      <p className="row wrap rv-head">
        <span className="who">
          <WhoDot who={d.who} />
          {whoName(d)}
        </span>
        <VerdictBadge v={d.verdict} />
        <Info label="Por que esse veredito" tip={d.why} />
        <span className="small quiet">
          {AREA_PT[d.area]} · {d.old ? 'decisão de antes deste período' : monthOf(rv, d.turn)}
        </span>
      </p>
      {d.who === 'cabinet' && (
        <p className="small quiet">
          Decidido pela pasta, sem consulta.{' '}
          <button type="button" className="link small" onClick={() => (g.setPanel({ kind: 'state', id: rv.state, tab: 'characters' }), onClose())}>
            Ajustar autonomia
          </button>
        </p>
      )}
      {prevKeys.length > 0 && (
        <>
          <Sec>Esperado e resultado</Sec>
          <div className="rv-cmp">
            <span />
            <span className="h">Prévia</span>
            <span className="h">Resultado</span>
            {prevKeys.map((k) => (
              <span key={k} className="contents">
                <span>{rv.metrics[k] ?? k}</span>
                <span className="num quiet">{sgn(k, d.preview![k])}</span>
                <span className={`num ${tone(k, d.fx[k] ?? 0)}`}>{sgn(k, d.fx[k] ?? 0)}</span>
              </span>
            ))}
          </div>
          {d.preview?.gain ? <p className="small quiet">A obra pronta rende {n1(d.preview.gain)} por mês.</p> : null}
        </>
      )}
      <Sec>Efeitos no período</Sec>
      {Object.keys(d.fx).length ? <Fx fx={d.fx} names={rv.metrics} /> : <p className="small quiet">Nenhum número mudou.</p>}
      {d.curve && d.curve.points.length > 1 && (
        <>
          <Sec>{rv.metrics[d.curve.metric] ?? d.curve.metric}, mês a mês</Sec>
          <Spark points={d.curve.points} label={`${rv.metrics[d.curve.metric] ?? d.curve.metric}, acumulado no período`} />
        </>
      )}
    </Modal>
  );
}

/** kit: a cumulative effect month by month, with the zero line */
export function Spark({ points, label }: { points: number[]; label: string }) {
  const lo = Math.min(0, ...points);
  const hi = Math.max(0, ...points);
  const x = (i: number) => 4 + (i / Math.max(1, points.length - 1)) * 292;
  const y = (v: number) => 6 + (1 - (v - lo) / (hi - lo || 1)) * 58;
  return (
    <figure className="rv-spark">
      <svg viewBox="0 0 300 70" preserveAspectRatio="none" role="img" aria-label={label}>
        <line x1="4" x2="296" y1={y(0)} y2={y(0)} className="zero" vectorEffect="non-scaling-stroke" />
        <polyline points={points.map((v, i) => `${x(i)},${y(v)}`).join(' ')} vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="small quiet">{label}</figcaption>
    </figure>
  );
}

function Ranks({ rv, onRank }: { rv: RV; onRank: (k: string) => void }) {
  const row = (r: ReviewRank) => {
    const d = r.from !== undefined ? r.from - r.to : 0;
    const top = r.causes[0];
    return (
      <button key={r.key} type="button" className={`rv-rank ${r.key === 'power' || r.key === 'score' ? 'big' : ''}`} onClick={() => onRank(r.key)}>
        <b>{rv.rankLabels[r.key] ?? r.key}</b>
        <span className="pos num">
          {r.from !== undefined ? `${r.from}º → ` : ''}
          <strong>{r.to}º</strong>
        </span>
        <span className={`small num ${d > 0 ? 'pos' : d < 0 ? 'neg' : 'quiet'}`}>{d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : '—'}</span>
        <span className="cause small quiet">
          {top ? (
            <span className="who">
              <WhoDot who={top.who} />
              {top.label} {sgn('note', top.value)}
            </span>
          ) : r.passed.length || r.passedBy.length ? (
            `${r.passed.length ? `passou ${r.passed.length}` : ''}${r.passed.length && r.passedBy.length ? ', ' : ''}${r.passedBy.length ? `${r.passedBy.length} passaram` : ''}`
          ) : (
            'Sem mudança'
          )}
        </span>
      </button>
    );
  };
  const up = rv.ranks.filter((x) => x.from !== undefined && x.to < x.from).length;
  const down = rv.ranks.filter((x) => x.from !== undefined && x.to > x.from).length;
  return (
    <div className="rv-body">
      <p className="small quiet">
        As posições de janeiro a janeiro e a causa que mais pesou. Subiu em {up}, caiu em {down}.{' '}
        <Info label="Como as posições mudam" tip="Cada ranking é medido uma vez por ano, em janeiro. A posição depende também dos outros: uma nota parada cai no ranking se os vizinhos sobem. Toque numa categoria para ver todas as causas e quem você passou." />
      </p>
      <div className="rv-ranks">{rv.ranks.slice(0, 2).map(row)}</div>
      <Sec>As dez categorias</Sec>
      <div className="rv-ranks">{rv.ranks.slice(2).map(row)}</div>
    </div>
  );
}

function RankDetail({ rv, r, onClose, onOpen }: { rv: RV; r: ReviewRank; onClose: () => void; onOpen: (d: number) => void }) {
  const label = rv.rankLabels[r.key] ?? r.key;
  const dn = r.noteFrom !== undefined ? r.noteTo - r.noteFrom : undefined;
  return (
    <Modal title={`${label}: ${r.from !== undefined ? `${r.from}º → ` : ''}${r.to}º`} onClose={onClose} className="rv-detail">
      <p className="row between">
        <b className="num rv-note">
          {r.key === 'score' ? 'Pontuação' : r.key === 'power' ? 'Poder' : 'Nota'} {r.noteFrom !== undefined ? `${n1(r.noteFrom)} → ` : ''}
          {n1(r.noteTo)}
        </b>
        {dn !== undefined && <span className={`num ${tone('note', dn)}`}>{sgn('note', dn)}</span>}
      </p>
      {r.causes.length ? (
        <>
          <Sec>O que mexeu na nota</Sec>
          <Causes metric="note" causes={r.causes} onOpen={(d) => (onOpen(d), onClose())} />
        </>
      ) : (
        <p className="small quiet">A nota desta categoria muda com a economia e o mundo; nenhuma decisão do período pesou nela de forma separável.</p>
      )}
      <Sec>No ranking</Sec>
      <div className="rv-passed">
        <div>
          <span className="h pos">Você passou</span>
          {r.passed.length ? r.passed.map((x) => <span key={x}>{rv.names[x] ?? x}</span>) : <span className="quiet">ninguém</span>}
        </div>
        <div>
          <span className="h neg">Passaram você</span>
          {r.passedBy.length ? r.passedBy.map((x) => <span key={x}>{rv.names[x] ?? x}</span>) : <span className="quiet">ninguém</span>}
        </div>
      </div>
      <p className="small quiet">A posição depende também dos outros: uma nota parada cai no ranking se os vizinhos sobem.</p>
    </Modal>
  );
}

function Authors({ rv, onWho }: { rv: RV; onWho: (w: string) => void }) {
  const order: Who[] = ['cabinet', 'commission', 'auto', 'program', 'player'];
  const list = [...rv.authors].sort((a, b) => order.indexOf(a.who) - order.indexOf(b.who));
  if (!list.length) return <p className="small quiet">Nenhuma decisão neste período.</p>;
  return (
    <div className="rv-body">
      <p className="small quiet">O que cada um decidiu e o saldo do período. O gabinete decide sozinho nas pastas em que tem autonomia; a gestão automática, onde você ligou.</p>
      <div className="rv-authors">
        {list.map((a) => (
          <div key={`${a.who}|${a.by ?? ''}|${a.ministry ?? ''}`} className="rv-author">
            <WhoDot who={a.who} />
            <span className="rv-mid">
              <b>{a.who === 'cabinet' ? (a.by ?? 'Gabinete') : a.who === 'player' ? 'Você' : (a.by ?? WHO_PT[a.who])}</b>
              <span className="small quiet">
                {a.who === 'cabinet' && a.ministry ? `${a.ministry} · ` : ''}
                {a.decisions.length} {a.decisions.length === 1 ? 'decisão' : 'decisões'}
              </span>
              <Fx fx={a.fx} names={rv.metrics} max={4} />
              <button type="button" className="link small" onClick={() => onWho(a.who)}>
                Ver decisões
              </button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Numbers({ rv, metric, setMetric, onOpen }: { rv: RV; metric: string; setMetric: (m: string) => void; onOpen: (d: number) => void }) {
  const keys = Object.keys(rv.numbers).filter((k) => k !== 'budget' && rv.numbers[k].length);
  const m = keys.includes(metric) ? metric : keys[0];
  if (!m) return <p className="small quiet">Nada mudou neste período.</p>;
  const top = rv.top.find((t) => t.key === m);
  const sum = rv.numbers[m].reduce((a, c) => a + c.value, 0);
  return (
    <div className="rv-body">
      <div className="seg seg-filter" role="tablist" aria-label="Número">
        {keys.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={m === k} className={m === k ? 'on' : ''} onClick={() => setMetric(k)}>
            {rv.metrics[k] ?? k}
          </button>
        ))}
      </div>
      <div className="vk-box">
        <p className="row between">
          <b className="num rv-note">{top ? `${isMoney(m) ? n0(top.from) : n1(top.from)} → ${isMoney(m) ? n0(top.to) : n1(top.to)}` : (rv.metrics[m] ?? m)}</b>
          <span className={`num ${tone(m, sum)}`}>{sgn(m, sum)} no período</span>
        </p>
        <Causes metric={m} causes={rv.numbers[m].slice(0, 12)} onOpen={onOpen} />
        {rv.numbers[m].length > 12 && <p className="small quiet">e mais {rv.numbers[m].length - 12} causas pequenas.</p>}
      </div>
      {m === 'treasury' && rv.numbers.budget?.length ? (
        <details className="rv-budget">
          <summary className="small">As linhas do orçamento no período</summary>
          <Causes metric="budget" causes={rv.numbers.budget} />
        </details>
      ) : null}
      <p className="small quiet">Cada barra é uma causa somada no período, com a cor de quem decidiu. Toque numa causa para abrir a decisão.</p>
    </div>
  );
}

/** the reviews already seen in this page (the watcher mounts again whenever the council's minutes close) */
const seenReviews = new Set<string>();
let baseline: string | null | undefined;
/** a game opened (a new one, or a save): what it already has is not news */
export function resetReviewWatch(): void {
  seenReviews.clear();
  baseline = undefined;
}

/** January (and July, half-yearly): the new review opens by itself, unless turned off in the settings */
export function ReviewWatcher() {
  const g = useGame();
  const list = useView((e) => e.reviews(), []);
  const s = useView((e) => e.settings(), []);
  const [, bump] = useState(0);
  const last = list?.[list.length - 1];
  // the reviews that already existed when the game opened are not news
  if (list && baseline === undefined) baseline = last?.id ?? null;
  if (!last || last.id === baseline || seenReviews.has(last.id) || s?.reviewOpen === false || g.eventOpen || g.overlay) return null;
  return <ReviewModal id={last.id} onClose={() => (seenReviews.add(last.id), bump((x) => x + 1))} />;
}

/** Diário › Balanços: the kept reviews, newest first */
export function ReviewsPage() {
  const list = useView((e) => e.reviews(), []);
  const [open, setOpen] = useState<string | null>(null);
  if (!list) return <p className="quiet">Carregando…</p>;
  if (!list.length) return <p className="small quiet">O primeiro balanço sai em janeiro, sobre o ano que passou.</p>;
  return (
    <div className="rv-list">
      {[...list].reverse().map((r) => (
        <button key={r.id} type="button" className="rv-row" onClick={() => setOpen(r.id)}>
          <span className="rv-ic" aria-hidden>
            <Icon name="calendar" />
          </span>
          <span className="rv-mid">
            <b>{r.half ? `${r.half}º semestre de ${r.year}` : r.year}</b>
            {r.verdict && <span className="small quiet">{r.verdict}</span>}
          </span>
          <span className="small quiet">›</span>
        </button>
      ))}
      {open && <ReviewModal id={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
