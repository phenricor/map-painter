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
import type * as E from '@mp/engine';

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
  const [prefOpen, setPrefOpen] = useState(false);
  const [purposeOf, setPurposeOf] = useState<string | null>(null);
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
          {/* spec 0.14.0 imi-6..imi-8: the countries it prefers, the regions it settles, its immigration treaties */}
          <p className="ov-eyebrow">
            Preferência de imigração <Info tip={v.policies.preference.text} />
          </p>
          <button className="pop-prefer-row as-button" onClick={() => setPrefOpen(true)}>
            <span className="pop-prefer-text">
              <b>{v.policies.preference.mode === 'open' ? 'Aberta a todos' : 'Lista de países'}</b>
              {v.policies.preference.list.length > 0 && (
                <span className="pop-chips">
                  {v.policies.preference.list.map((c) => (
                    <span key={c.id} className="chip">
                      <StateFlag id={c.id} size={12} /> {c.name}
                    </span>
                  ))}
                </span>
              )}
            </span>
            <span className="chev">›</span>
          </button>
          <p className="ov-eyebrow">
            Regiões-foco: {v.policies.focus.list.length} de {v.policies.focus.max}{' '}
            <Info tip={`Quem chega vai antes para as províncias das regiões-foco (peso ×${v.policies.focus.arrival}), e o país atrai um pouco mais. Cada região custa ${n1(v.policies.focus.costEach)}/mês. Marque no painel de uma província da região.`} />
          </p>
          {v.policies.focus.list.length === 0 ? (
            <p className="small quiet">Nenhuma. Abra uma província sua e toque em "Tornar a região foco de imigração".</p>
          ) : (
            <ul className="plain pop-focus">
              {v.policies.focus.list.map((f) => (
                <li key={f.id}>
                  <b>{f.name}</b>
                  <button className="chip-btn" onClick={() => setPurposeOf(f.id)} title="Propósito da imigração nesta região">
                    {f.purposeName} ›
                  </button>
                  <span className="small quiet">
                    {f.immigrants}% de imigrantes{f.contracted > 0 ? ` · ${pop(f.contracted)} contratados` : ''}
                  </span>
                  {v.isPlayer && (
                    <button className="btn tiny ghost" onClick={() => void g.act({ type: 'immigration.focus', region: f.id, on: false })}>
                      Tirar
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {/* spec 0.15.0 pur-1: where the work waits for hands */}
          {v.policies.shortage.length > 0 && (
            <>
              <p className="ov-eyebrow">
                Falta de braços <Info tip="Onde o trabalho rende muito para pouca gente (minas, indústria, recursos ricos). Uma região-foco de Mão de obra leva os contratados para lá; a falta cai quando eles chegam." />
              </p>
              <ul className="plain pop-shortage">
                {v.policies.shortage.map((x) => (
                  <li key={x.id}>
                    <span>{x.name}</span>
                    <Meter value={x.shortage} max={60} tone="bad" label="Falta de braços" />
                    <span className="num">{x.shortage}%</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {v.policies.technicians && (
            <p className="small">
              Técnicos estrangeiros: {pop(v.policies.technicians.stock)} · pesquisa +{n1(v.policies.technicians.research)}% · indústria +{n1(v.policies.technicians.industry)}%
            </p>
          )}
          {v.policies.remittances > 0 && <p className="small quiet">Remessas dos seus contratados no exterior: {n1(v.policies.remittances)}/mês.</p>}
          <p className="ov-eyebrow">
            Tratados de imigração <Info tip="O país de destino paga um subsídio por mês; os emigrantes do outro país têm passagem para uma região, e os mais pobres partem mais. Proponha na Diplomacia de um país (Ações › Tratado de imigração)." />
          </p>
          {v.policies.treaties.length === 0 ? (
            <p className="small quiet">Nenhum.</p>
          ) : (
            <ul className="plain pop-focus">
              {v.policies.treaties.map((t) => (
                <li key={t.id}>
                  <button className="link" onClick={() => g.setPanel({ kind: 'state', id: t.other })}>
                    <StateFlag id={t.other} size={12} /> {t.otherName}
                  </button>
                  <span className="small">{t.dest ? `→ ${t.region}` : `seus emigrantes → ${t.region}`}</span>
                  <span className="chip">{t.purposeName}</span>
                  <span className="small quiet">{pop(t.arrived)} chegaram</span>
                  <Info tip={`${t.dest ? 'Você paga' : 'Você recebe'} ${n1(t.subsidy)}/mês${t.expires ? ` até ${t.expires}` : ''}.`} />
                </li>
              ))}
            </ul>
          )}
          {purposeOf && <PurposeModal region={v.policies.focus.list.find((f) => f.id === purposeOf)!} options={v.policies.focus.purposes} isPlayer={v.isPlayer} onClose={() => setPurposeOf(null)} />}
          {prefOpen && <PreferenceModal pref={v.policies.preference} isPlayer={v.isPlayer} onClose={() => setPrefOpen(false)} />}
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

type PrefV = NonNullable<ReturnType<E.GameHost['population']>>['policies']['preference'];
type FocusV = NonNullable<ReturnType<E.GameHost['population']>>['policies']['focus'];

/** spec 0.15.0 pur-2: the purpose of a focus region — three options, the effects beside each */
export function PurposeOptions({ options, value, onChange, name }: { options: FocusV['purposes']; value: string; onChange: (id: 'settle' | 'labor' | 'tech') => void; name: string }) {
  return (
    <div className="purpose-opts">
      {options.map((o) => (
        <label key={o.id} className={`purpose-opt ${value === o.id ? 'on' : ''}`}>
          <input type="radio" name={name} checked={value === o.id} onChange={() => onChange(o.id)} />
          <span className="purpose-name">
            <b>{o.name}</b> <span className="small quiet">{o.sub}</span>
          </span>
          <span className="purpose-fx">
            {o.fx.map(([t, c]) => (
              <span key={t} className={c === 'g' ? 'good' : c === 'b' ? 'bad' : ''}>
                {t}
              </span>
            ))}
          </span>
        </label>
      ))}
    </div>
  );
}

function PurposeModal({ region, options, isPlayer, onClose }: { region: FocusV['list'][number]; options: FocusV['purposes']; isPlayer: boolean; onClose: () => void }) {
  const g = useGame();
  const [val, setVal] = useState<'settle' | 'labor' | 'tech'>(region.purpose);
  return (
    <Modal
      title={`Foco: ${region.name}`}
      onClose={onClose}
      footer={
        <footer>
          <button className="btn" onClick={onClose}>
            Fechar
          </button>
          {isPlayer && (
            <button className="btn primary" disabled={val === region.purpose} onClick={() => void g.act({ type: 'immigration.purpose', region: region.id, purpose: val }).then(onClose)}>
              Confirmar
            </button>
          )}
        </footer>
      }
    >
      <p className="small">Propósito da imigração nesta região. Falta de braços aqui: {region.shortage}%.</p>
      <PurposeOptions options={options} value={val} onChange={setVal} name="focus-purpose" />
    </Modal>
  );
}
/** spec 0.14.0 imi-6: the list of preferred countries, edited in a modal (the action in the fixed footer) */
function PreferenceModal({ pref, isPlayer, onClose }: { pref: PrefV; isPlayer: boolean; onClose: () => void }) {
  const g = useGame();
  const [list, setList] = useState<string[]>(pref.list.map((x) => x.id));
  const [pick, setPick] = useState('');
  const name = (id: string) => pref.candidates.find((c) => c.id === id)?.name ?? pref.suggested.find((c) => c.id === id)?.name ?? pref.list.find((c) => c.id === id)?.name ?? id;
  const wait = pref.waitLeft > 0;
  const apply = (prefer: 'open' | 'list') => void g.act({ type: 'immigration.prefer', prefer, ...(prefer === 'list' ? { from: list } : {}) }).then(onClose);
  return (
    <Modal
      title="Preferência de imigração"
      onClose={onClose}
      footer={
        isPlayer ? (
          <>
            <button className="btn ghost" disabled={wait || pref.mode === 'open'} onClick={() => apply('open')}>
              Abrir a todos
            </button>
            <button className="btn primary" data-primary disabled={wait || !list.length} onClick={() => apply('list')}>
              Adotar a lista
            </button>
          </>
        ) : undefined
      }
    >
      <p className="small">{pref.text}</p>
      {wait && <p className="small neg">A preferência mudou há pouco: nova mudança em {pref.waitLeft} meses.</p>}
      <p className="ov-eyebrow">
        Países preferidos: {list.length} de {pref.max}
      </p>
      {list.length === 0 ? (
        <p className="small quiet">Nenhum: a imigração fica aberta a todos.</p>
      ) : (
        <ul className="plain pop-focus">
          {list.map((id) => (
            <li key={id}>
              <StateFlag id={id} size={14} /> <b>{name(id)}</b>
              {isPlayer && (
                <button className="btn tiny ghost" onClick={() => setList(list.filter((x) => x !== id))} aria-label={`Tirar ${name(id)}`}>
                  Tirar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {isPlayer && (
        <div className="field-row">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="País a acrescentar" disabled={list.length >= pref.max}>
            <option value="">acrescentar um país…</option>
            {pref.candidates
              .filter((c) => !list.includes(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </select>
          <button className="btn small" disabled={!pick || list.length >= pref.max} onClick={() => (setList([...list, pick]), setPick(''))}>
            Acrescentar
          </button>
        </div>
      )}
      {pref.suggested.length > 0 && (
        <p className="small">
          Pelos laços (língua, fé, antiga metrópole): {pref.suggested.map((c) => c.name).join(', ')}.{' '}
          {isPlayer && (
            <button className="link small" onClick={() => setList(pref.suggested.map((c) => c.id))}>
              Usar esta
            </button>
          )}
        </p>
      )}
    </Modal>
  );
}
