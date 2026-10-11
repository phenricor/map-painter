// Spec 0.9.0 pop-10: the População tab — the people and their trend, where the change comes from, poverty, where they go
// and come from, who they are, and the policies (the two laws and poor relief). Kit: sub-tabs, the essential in the
// block, the parts in the ⓘ, the long lists in a modal.
import { useState } from 'react';
import type { LawId } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { StateV } from '../game/types';
import { n1, pop } from '../lib/format';
import { Accordion, Badge, Empty, Info, Meter, Modal, ShareBar, SubTabs } from './ui';
import { Icon } from './icons';
import { StateFlag } from './Flag';
import { GainLoss } from './EconomyParts';
import { LawLevelsModal } from './LawLevels';

type Sub = 'summary' | 'migration' | 'people' | 'policies';
const pm = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${String(Math.abs(n)).replace('.', ',')}‰`;
const pct = (x: number) => `${String(Math.round(x * 1000) / 10).replace('.', ',')}%`;

/** the parts of a number; `bad`: a positive part is bad news (deaths, poverty, emigration); `plain`: no colors (factors) */
function Parts({ rows, unit, bad, plain }: { rows: Record<string, number>; unit: (n: number) => string; bad?: boolean; plain?: boolean }) {
  const list = Object.entries(rows);
  if (!list.length) return <span className="bd">Nada pesa agora.</span>;
  return (
    <span className="bd">
      {list.map(([k, v]) => (
        <span key={k} className="bd-row">
          <span>{k}</span>
          <b className={plain ? undefined : (v < 0) !== !!bad ? 'neg' : 'pos'}>{unit(v)}</b>
        </span>
      ))}
    </span>
  );
}

/** the 30-year line, with the shocks marked */
function Trend({ history }: { history: { year: number; pop: number; shock: number }[] }) {
  if (history.length < 2) return <p className="small quiet">O gráfico começa no primeiro janeiro.</p>;
  const W = 300;
  const H = 56;
  const min = Math.min(...history.map((h) => h.pop));
  const max = Math.max(...history.map((h) => h.pop));
  const x = (i: number) => (i / (history.length - 1)) * W;
  const y = (v: number) => H - 4 - ((v - min) / Math.max(1, max - min)) * (H - 8);
  const pts = history.map((h, i) => `${x(i).toFixed(1)},${y(h.pop).toFixed(1)}`).join(' ');
  return (
    <figure className="pop-trend">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`População de ${history[0].year} a ${history.at(-1)!.year}`}>
        <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        {history.map((h, i) => (h.shock > 0 ? <circle key={h.year} cx={x(i)} cy={y(h.pop)} r="3" className="pop-shock" /> : null))}
      </svg>
      <figcaption className="small quiet">
        {history[0].year}–{history.at(-1)!.year}
        {history.some((h) => h.shock > 0) ? ' · ● epidemia ou fome' : ''}
      </figcaption>
    </figure>
  );
}

export function PopulationTab({ s }: { s: StateV }) {
  const g = useGame();
  const v = useView((e) => e.population(s.id), [s.id]);
  const [sub, setSub] = useState<Sub>('summary');
  const [poorList, setPoorList] = useState(false);
  const [law, setLaw] = useState<LawId | null>(null);
  const [all, setAll] = useState<'goes' | 'comes' | null>(null);
  if (!v) return <p className="quiet">Carregando…</p>;
  const c = v.change;
  const flows = c ? [
    { k: 'Nascimentos', n: c.births, sign: 1, tip: <Parts rows={v.birthParts} unit={pm} /> },
    { k: 'Mortes', n: c.deaths, sign: -1, tip: <Parts rows={v.deathParts} unit={pm} bad />, note: c.shock ? `${pop(c.shock)} de epidemia ou fome` : undefined },
    { k: 'Emigração', n: c.emig, sign: -1, tip: <Parts rows={v.emigParts} unit={pm} bad /> },
    { k: 'Imigração', n: c.immig, sign: 1 },
  ] : [];
  const top = Math.max(1, ...flows.map((f) => f.n));
  const P = v.poverty;
  const Flows = ({ list, kind }: { list: typeof v.goes | typeof v.comes; kind: 'goes' | 'comes' }) =>
    list.length === 0 ? (
      <Empty>{kind === 'goes' ? 'Ninguém emigrou nos últimos dez anos.' : 'Ninguém chegou nos últimos dez anos.'}</Empty>
    ) : (
      <>
        <ul className="pop-flows">
          {list.slice(0, 3).map((x) => (
            <li key={x.id}>
              <StateFlag id={x.id} size={14} />
              <span className="pop-flow-name">{x.name}</span>
              <b className="num">{pop(x.amount)}</b>
              {'why' in x && <Info tip={<Parts rows={(x as (typeof v.goes)[number]).why} unit={(n) => `×${String(n).replace('.', ',')}`} plain />} label={`Por que ${x.name}`} />}
            </li>
          ))}
        </ul>
        {list.length > 3 && (
          <button className="link small" onClick={() => setAll(kind)}>
            ver todos ({list.length})
          </button>
        )}
      </>
    );
  return (
    <div className="pop-tab">
      <div className="pop-kpi">
        <span>
          <Icon name="people" />
          <b>{pop(v.population)}</b>
          <span className="k">{v.rank}º do mundo</span>
        </span>
        <span>
          <b className={!c ? undefined : v.growth >= 0 ? 'pos' : 'neg'}>{c ? `${v.growth > 0 ? '+' : ''}${String(v.growth).replace('.', ',')}%` : '—'}</b>
          <span className="k">ao ano</span>
        </span>
        <span>
          <b>{P.value}</b>
          <span className="k">pobreza</span>
        </span>
      </div>
      <SubTabs
        tabs={[
          { id: 'summary', label: 'Resumo' },
          { id: 'migration', label: 'Migração', count: v.goes.length + v.comes.length || undefined },
          { id: 'people', label: 'Povo' },
          { id: 'policies', label: 'Políticas' },
        ]}
        value={sub}
        onChange={setSub}
      />
      {sub === 'summary' && (
        <>
          <Trend history={v.history} />
          <p className="ov-eyebrow">
            De onde vem a mudança{c ? ` (${c.year})` : ''} <Info tip="O último ano: quem nasceu, morreu, saiu e chegou. O ⓘ de cada linha abre as partes, por mil habitantes." />
          </p>
          {!c && <Empty>O primeiro registro sai em janeiro.</Empty>}
          {c && (
            <ul className="pop-change">
              {flows.map((f) => (
                <li key={f.k}>
                  <span className="pop-change-k">
                    {f.k} {f.tip && <Info tip={f.tip} label={f.k} />}
                  </span>
                  <span className={`pop-bar ${f.sign > 0 ? 'up' : 'down'}`}>
                    <span style={{ width: `${(f.n / top) * 100}%` }} />
                  </span>
                  <b className="num">
                    {f.sign > 0 ? '+' : '−'}
                    {pop(f.n)}
                  </b>
                </li>
              ))}
              <li className="pop-net">
                <span className="pop-change-k">Saldo</span>
                <span />
                <b className={`num ${c.net >= 0 ? 'pos' : 'neg'}`}>
                  {c.net >= 0 ? '+' : '−'}
                  {pop(Math.abs(c.net))}
                </b>
              </li>
            </ul>
          )}
          <p className="ov-eyebrow">
            Pobreza{' '}
            <Info
              tip={
                <span className="bd">
                  <Parts rows={P.parts} unit={(n) => `${n > 0 ? '+' : '−'}${String(Math.abs(n)).replace('.', ',')}`} bad />
                  <span className="small">A pobreza anda devagar até a soma das partes. Acima de {P.from}, mata, expulsa, agita e rende menos.</span>
                </span>
              }
              label="Partes da pobreza"
            />
          </p>
          <button className="pop-poverty" onClick={() => setPoorList(true)}>
            <Meter value={P.value} tone={P.value >= P.from ? 'bad' : 'gilt'} marker={50} label="Pobreza" />
            <b className="num">{P.value}</b>
            <span className="chev">›</span>
          </button>
          {P.value > P.from && (
            <p className="pop-chips">
              {P.effects.map((e) => (
                <Badge key={e.key} tone="warn">
                  {e.text}
                </Badge>
              ))}
            </p>
          )}
        </>
      )}
      {sub === 'migration' && (
        <>
          <p className="ov-eyebrow">
            Para onde vão <Info tip="Os dez últimos anos. O ⓘ mostra por que o destino atrai: salário, terra, clima, língua, fé, laços, distância e a lei de imigração de lá." />
          </p>
          <Flows list={v.goes} kind="goes" />
          <p className="ov-eyebrow">De onde vêm</p>
          <Flows list={v.comes} kind="comes" />
          <p className="ov-eyebrow">Dentro do país</p>
          <p className="small">{v.internal.moved > 0 ? `${pop(v.internal.moved)} deixaram o campo pobre no último ano${v.internal.to ? `, sobretudo para ${v.internal.to}` : ''}.` : 'Sem êxodo rural no último ano.'}</p>
        </>
      )}
      {sub === 'people' && (
        <>
          <p className="ov-eyebrow">
            Quem é o povo{' '}
            <Info
              tip={
                <span className="bd">
                  <span className="bd-row">
                    <span>alfabetização</span>
                    <b>{pct(v.people.literacy)}</b>
                  </span>
                  <span className="bd-row">
                    <span>imigrantes ainda não assimilados</span>
                    <b>{pct(v.people.immigrants)}</b>
                  </span>
                  {v.people.religions.slice(0, 4).map((r) => (
                    <span key={r.id} className="bd-row">
                      <span>{r.name}</span>
                      <b>{pct(r.share)}</b>
                    </span>
                  ))}
                </span>
              }
              label="Religião, imigrantes e alfabetização"
            />
          </p>
          <ShareBar items={v.people.cultures} />
          <p className="ov-eyebrow">Religião</p>
          <ShareBar items={v.people.religions} />
          {v.people.immigrantCultures.length > 0 && (
            <Accordion summary={<span>Imigrantes: {pct(v.people.immigrants)} do povo</span>}>
              <ul className="pop-flows">
                {v.people.immigrantCultures.slice(0, 8).map((x) => (
                  <li key={x.id}>
                    <span className="pop-flow-name">{x.name}</span>
                    <b className="num">{pct(x.share)}</b>
                  </li>
                ))}
              </ul>
            </Accordion>
          )}
        </>
      )}
      {sub === 'policies' && (
        <>
          <p className="ov-eyebrow">Socorro aos pobres</p>
          <div className="pop-relief">
            {v.isPlayer ? (
              <button className={`btn${v.policies.relief.on ? '' : ' primary'}`} data-primary onClick={() => g.act({ type: 'poorRelief.set', on: !v.policies.relief.on })}>
                <Icon name="people" /> {v.policies.relief.on ? 'Encerrar o socorro' : 'Criar o socorro aos pobres'}
              </button>
            ) : (
              <b>{v.policies.relief.on ? 'Em vigor' : 'Não há'}</b>
            )}
            <span className="small quiet">{n1(v.policies.relief.cost)}/mês</span>
            <GainLoss gains={v.policies.relief.on ? v.policies.relief.losses.map((x) => x.replace('despesa de', 'economiza')) : v.policies.relief.gains} losses={v.policies.relief.on ? v.policies.relief.gains : v.policies.relief.losses} />
          </div>
          {/* spec 0.13.0 imi-1/imi-2: whom the country prefers among immigrants, and where it settles them */}
          <p className="ov-eyebrow">
            Preferência de imigração <Info tip="Quem a política de imigração prefere. Os países de colonização europeia das Américas e da Oceania começam com a europeia." />
          </p>
          <ul className="plain pop-prefer">
            {v.policies.preference.options.map((o) => {
              const on = o.id === v.policies.preference.value;
              return (
                <li key={o.id} className={`pop-prefer-row${on ? ' on' : ''}`}>
                  <span className="pop-prefer-text">
                    <b>{o.name}</b>
                    <span className="small quiet">{o.text}</span>
                  </span>
                  {on ? (
                    <Badge tone="good">em vigor</Badge>
                  ) : v.isPlayer ? (
                    <button className="btn tiny" disabled={v.policies.preference.waitLeft > 0} title={v.policies.preference.waitLeft > 0 ? `Espere ${v.policies.preference.waitLeft} meses` : undefined} onClick={() => void g.act({ type: 'immigration.prefer', prefer: o.id })}>
                      Adotar
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {v.isPlayer && v.policies.preference.waitLeft > 0 && <p className="small quiet">A preferência mudou há pouco: nova mudança em {v.policies.preference.waitLeft} meses.</p>}
          <p className="ov-eyebrow">
            Focos de imigração: {v.policies.focus.list.length} de {v.policies.focus.max}{' '}
            <Info tip={`Quem chega ao país vai antes para os focos (peso ×${v.policies.focus.arrival}), e o país atrai um pouco mais (passagens e lotes). Cada foco custa ${n1(v.policies.focus.costEach)}/mês. Marque no painel da província.`} />
          </p>
          {v.policies.focus.list.length === 0 ? (
            <p className="small quiet">Nenhum foco. Abra uma província sua e toque em "Tornar foco de imigração".</p>
          ) : (
            <ul className="plain pop-focus">
              {v.policies.focus.list.map((f) => (
                <li key={f.id}>
                  <button className="link" onClick={() => g.setPanel({ kind: 'province', id: f.id })}>
                    {f.name}
                  </button>
                  <span className="small quiet">{f.immigrants}% de imigrantes</span>
                  {v.isPlayer && (
                    <button className="btn tiny ghost" onClick={() => void g.act({ type: 'immigration.focus', province: f.id, on: false })}>
                      Tirar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="ov-eyebrow">Leis</p>
          {(['immigration', 'emigration'] as const).map((k) => {
            const l = v.policies[k];
            const row = (
              <>
                <span className="pop-law-name">{k === 'immigration' ? 'Imigração' : 'Emigração'}</span>
                <b>{l.name}</b>
                {v.isPlayer && <span className="chev">›</span>}
              </>
            );
            return v.isPlayer ? (
              <button key={k} className={`pop-law law-${k}`} onClick={() => setLaw(k)}>
                {row}
              </button>
            ) : (
              <div key={k} className={`pop-law law-${k}`}>
                {row}
              </div>
            );
          })}
        </>
      )}
      {poorList && (
        <Modal title="Pobreza por província" onClose={() => setPoorList(false)}>
          <ul className="pop-poor-list">
            {P.provinces.map((p) => (
              <li key={p.id}>
                <span className="pop-flow-name">{p.name}</span>
                <Meter value={p.poverty} tone={p.poverty >= P.from ? 'bad' : 'gilt'} marker={50} label={p.name} />
                <b className="num">{p.poverty}</b>
                <Info tip={<Parts rows={p.parts} unit={(n) => `${n > 0 ? '+' : '−'}${String(Math.round(Math.abs(n) * 10) / 10).replace('.', ',')}`} bad />} label={`Partes: ${p.name}`} />
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {all && (
        <Modal title={all === 'goes' ? 'Para onde vão' : 'De onde vêm'} onClose={() => setAll(null)}>
          <ul className="pop-flows">
            {(all === 'goes' ? v.goes : v.comes).map((x) => (
              <li key={x.id}>
                <StateFlag id={x.id} size={14} />
                <span className="pop-flow-name">{x.name}</span>
                <b className="num">{pop(x.amount)}</b>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {law && (
        <LawLevelsModal
          law={law}
          onClose={() => setLaw(null)}
          onPropose={() => {
            setLaw(null);
            g.setPanel({ kind: 'state', id: s.id, tab: 'government' });
          }}
        />
      )}
    </div>
  );
}
