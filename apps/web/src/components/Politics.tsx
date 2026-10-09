// Internal politics (docs/03 § 3.7): who you embody, political capital and initiatives, the agenda (demand, vetoes,
// promises), the interest groups, the chamber as a hemicycle and the laws — with the vote forecast, the veto and the
// decree right on each law. Deals are struck in the internal audience (InternalAudience.tsx).
import { useState } from 'react';
import { createPortal } from 'react-dom';
import type { LawId } from '@mp/shared';
import { useGame } from '../game/GameContext';
import type { StateV } from '../game/types';
import { n0 } from '../lib/format';
import { Meter, Tip } from './ui';
import { Icon } from './icons';
import { InternalAudience } from './InternalAudience';

type PolV = NonNullable<StateV['politics']>;
type ParlV = NonNullable<PolV['parliament']>;

function Hemicycle({ p }: { p: ParlV }) {
  const total = 100;
  const rows = 5;
  const radii = Array.from({ length: rows }, (_, i) => 58 + i * 17);
  const circ = radii.reduce((a, r) => a + r, 0);
  const pts: { x: number; y: number; t: number }[] = [];
  let n = 0;
  radii.forEach((r, i) => {
    const k = i === rows - 1 ? total - n : Math.round((total * r) / circ);
    for (let j = 0; j < k; j++) {
      const t = Math.PI * (1 - (j + 0.5) / k);
      pts.push({ x: 160 + r * Math.cos(t), y: 150 - r * Math.sin(t), t });
    }
    n += k;
  });
  pts.sort((a, b) => b.t - a.t);
  const colors: string[] = [];
  for (const x of p.parties) for (let i = 0; i < x.seats; i++) colors.push(x.color);
  return (
    <svg className="hemicycle" viewBox="28 18 264 140" role="img" aria-label={p.parties.map((x) => `${x.name} ${x.seats}`).join(', ')}>
      {pts.map((q, i) => (
        <circle key={i} cx={q.x.toFixed(1)} cy={q.y.toFixed(1)} r={4.6} fill={colors[i] ?? 'none'} className="seat" />
      ))}
      <text x="160" y="150" textAnchor="middle" className="hemi-n">
        {p.cabinetSeats}
      </text>
    </svg>
  );
}

function ApprovalPill({ v }: { v: number }) {
  const c = v >= 25 ? 'pos' : v <= -25 ? 'neg' : v < 0 ? 'warn' : '';
  const w = v >= 25 ? 'satisfeitos' : v <= -25 ? 'furiosos' : v < 0 ? 'insatisfeitos' : 'neutros';
  return (
    <span className={`pill ${c}`}>
      {w} {v}
    </span>
  );
}

export function PoliticsPanel({ s }: { s: StateV }) {
  const g = useGame();
  const v = s.politics;
  const [talk, setTalk] = useState<{ party?: string; group?: string } | null>(null);
  if (!v) return null;
  const me = s.isPlayer;
  const act = (a: Parameters<typeof g.act>[0]) => void g.act(a);
  return (
    <section className="politics">
      <div className="pol-persona">
        <p className="small">
          <b>{v.government}</b>
          {v.embodied ? ` · ${v.embodied}` : ''}. {me ? v.persona : ''}
        </p>
        {me && (
          <div className="pol-chips">
            <Tip tip={<span className="bd">Capital político: rende todo mês (mais com legitimidade e estabilidade). Gasto em leis, decretos, gabinetes, acordos, banimentos.</span>}>
              <span className="chip">
                <Icon name="legitimacy" /> Capital político <b>{v.capital}</b>
              </span>
            </Tip>
            <Tip tip={<span className="bd">Iniciativas: quantas ações políticas grandes cabem neste ano. Duas, mais uma com legitimidade alta, um ministro brilhante ou em guerra; no máximo cinco.</span>}>
              <span className={`chip ${v.initiatives && v.initiatives.left === 0 ? 'neg' : ''}`}>
                <Icon name="calendar" /> Iniciativas <b>{v.initiatives?.left}</b>/{v.initiatives?.max}
              </span>
            </Tip>
            <span className="chip">
              <Icon name="crown" /> {v.governors.kind === 'cabinet' ? 'Governa' : 'Círculo do poder'}: <b>{v.governors.names.join(' + ') || '—'}</b>
            </span>
          </div>
        )}
      </div>

      {me && (v.demand || v.vetoes.length > 0 || v.promises.length > 0 || v.pledges.length > 0) && (
        <div className="pol-agenda">
          <h4>Agenda</h4>
          {v.demand && (
            <div className="agenda-card demand">
              <span className="eyebrow">
                Exigência de {v.demand.by} · prazo {v.demand.until} ({v.demand.monthsLeft} meses)
              </span>
              <span>
                {v.demand.law} → <b>{v.demand.to}</b>
              </span>
              <span className="small quiet">Cumprida: confiança e apoio da base. Ignorada: o governo se volta contra você.</span>
            </div>
          )}
          {v.vetoes.map((x) => (
            <div key={x.label} className="agenda-card veto">
              <span className="eyebrow">Veto de {x.by}</span>
              <span>{x.label}</span>
            </div>
          ))}
          {v.promises.map((x) => (
            <div key={x.what + x.to} className="agenda-card promise">
              <span className="eyebrow">
                Sua promessa a {x.to} · até {x.until}
              </span>
              <span>{x.what}</span>
            </div>
          ))}
          {v.pledges.map((x) => (
            <div key={x.what + x.by} className="agenda-card pledge">
              <span className="eyebrow">
                Compromisso de {x.by} · até {x.until}
              </span>
              <span>{x.what}</span>
            </div>
          ))}
        </div>
      )}

      <h4>Grupos de interesse</h4>
      <ul className="pol-groups">
        {v.groups.map((x) => (
          <li key={x.id} className={`pol-group${x.banned ? ' banned' : ''}`}>
            <div className="pg-head">
              <span className="pg-name">
                <b>{x.name}</b>
                {x.inPower && <span className="tag">no poder</span>}
                {x.declining && <span className="tag">em declínio</span>}
                {x.repressed && <span className="tag neg">reprimidos</span>}
                {x.banned && <span className="tag neg">banidos</span>}
                <small>
                  {x.typeName}
                  {x.leader ? ` · ${x.leader}` : ''}
                </small>
              </span>
              <ApprovalPill v={x.approval} />
            </div>
            <div className="pg-meter">
              <Meter value={x.clout} max={50} tone="gilt" label={`Influência de ${x.name}`} />
              <span className="small num">{x.clout}%</span>
            </div>
            <p className="small quiet pg-line">
              {x.votes !== undefined ? `vota ${x.votes}%` : 'sem voto'}
              {x.prefers ? ` · prefere ${x.prefers}` : ''}
              {x.presses ? <span className="neg"> · alimenta {x.presses}</span> : null}
              {me && x.target !== undefined && x.target !== x.approval ? ` · tende a ${x.target}` : ''}
            </p>
            {me && x.parts && (
              <details className="pg-why">
                <summary className="small">Por quê</summary>
                <p className="small quiet">
                  {Object.entries(x.parts)
                    .map(([k, n]) => `${k} ${n > 0 ? '+' : ''}${n}`)
                    .join(' · ')}
                </p>
              </details>
            )}
            {me && (
              <div className="row gap wrap">
                {!x.banned && (
                  <button className="btn small" onClick={() => setTalk({ group: x.id })}>
                    <Icon name="audience" /> Conversar
                  </button>
                )}
                {!x.banned && (
                  <button className="btn small ghost" onClick={() => act({ type: 'politics.repress', group: x.id })}>
                    Reprimir ({v.costs?.repress})
                  </button>
                )}
                <button className="btn small ghost danger" onClick={() => act({ type: 'politics.ban', group: x.id, ban: !x.banned })}>
                  {x.banned ? `Legalizar (${v.costs?.unban})` : `Banir (${v.costs?.ban})`}
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>

      {v.parliament && <Chamber p={v.parliament} pol={v} isPlayer={me} onTalk={(party) => setTalk({ party })} />}

      <h4>Leis</h4>
      <ul className="pol-laws">
        {v.laws.map((l) => (
          <li key={l.id} className="pol-law">
            <div className="row between">
              <b>{l.name}</b>
            </div>
            <div className="law-steps" role="img" aria-label={`${l.name}: ${l.levels[l.level]}`}>
              {l.levels.map((x, i) => (
                <span key={x} className={i === l.level ? 'on' : ''}>
                  {x}
                </span>
              ))}
            </div>
            {me && (
              <div className="law-acts">
                {[l.down, l.up].map((a, k) =>
                  a ? (
                    <div key={k} className="law-act">
                      {a.veto ? (
                        <>
                          {a.canDecree ? (
                            <button className="btn small danger" onClick={() => act({ type: 'politics.decree', law: l.id as LawId, direction: k ? 1 : -1 })}>
                              Decretar: {a.to} ({a.decreeCost})
                            </button>
                          ) : (
                            <button className="btn small" disabled>
                              {k ? '→' : '←'} {a.to}
                            </button>
                          )}
                          <span className="small neg">vetado por {a.veto}</span>
                        </>
                      ) : (
                        <>
                          <button className="btn small" onClick={() => act({ type: 'reform.propose', reform: l.id as LawId, direction: k ? 1 : -1 })}>
                            {k ? '→' : '←'} {a.to}
                          </button>
                          {a.vote ? (
                            <Tip tip={<span className="bd">{a.vote.parties.map((x) => `${x.name} ${x.seats}: ${x.vote === 'yes' ? 'sim' : 'não'} (${x.why})`).join('; ')}</span>}>
                              <span className={`small ${a.vote.passes ? 'pos' : 'neg'}`}>
                                {a.vote.yes}–{a.vote.no} {a.vote.passes ? '✓' : '✗'}
                              </span>
                            </Tip>
                          ) : (
                            <span className="small quiet">sem veto</span>
                          )}
                        </>
                      )}
                    </div>
                  ) : null,
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {me && (
        <p className="small quiet">
          Propor uma lei custa {v.costs?.law} de capital e uma iniciativa; com câmara, passa com mais de 50 votos. Um veto do governo só se contorna negociando{v.mode === 'hard' ? ' ou trocando o governo pelas urnas' : ' ou por decreto'}.
          {v.warBlocked ? ` Guerra: ${v.warBlocked}` : ''}
        </p>
      )}
      {talk && createPortal(<InternalAudience with={talk} onClose={() => setTalk(null)} />, document.querySelector('.game') ?? document.body)}
    </section>
  );
}

function Chamber({ p, pol, isPlayer, onTalk }: { p: ParlV; pol: PolV; isPlayer: boolean; onTalk: (party: string) => void }) {
  const g = useGame();
  const others = p.options.filter((o) => !o.current);
  const act = (a: Parameters<typeof g.act>[0]) => void g.act(a);
  return (
    <section className="parliament">
      <h4>
        <Icon name="government" /> Câmara
      </h4>
      <Hemicycle p={p} />
      <p className="small">
        Gabinete: <b>{p.cabinet || '—'}</b>, {p.cabinetSeats} de 100 cadeiras {p.majority ? <span className="pos">(maioria)</span> : <span className="neg">(minoria: pode cair)</span>}. Próxima eleição em {p.nextElection} ({p.nextElectionIn} meses).
      </p>
      {isPlayer && p.pending && (
        <div className="formation">
          <p className="small">
            <b>Quem forma o governo?</b> Nenhum partido tem maioria. Uma coalizão governa com folga; uma minoria governa, mas cai com facilidade.
          </p>
          <div className="row gap wrap">
            {p.options.map((o) => (
              <button key={o.name} className={`btn small ${o.majority ? 'primary' : ''}`} onClick={() => act({ type: 'parliament.cabinet', parties: o.parties })}>
                {o.name} ({o.seats})
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="pol-parties">
        {p.parties.map((x) => (
          <li key={x.id} className={`pol-party${x.inCabinet ? ' gov' : ''}${x.banned ? ' banned' : ''}`}>
            <span className="sw" style={{ background: x.color }} />
            <span className="pp-name">
              <b>{x.name}</b>
              {x.inCabinet && <span className="tag gilt">governo</span>}
              {x.preferred && <span className="tag">seu preferido</span>}
              {x.banned && <span className="tag neg">banido</span>}
              <small>
                {x.fullName !== x.name ? `${x.fullName} · ` : ''}
                {x.family}
                {x.leader ? ` · ${x.leader}` : ''}
                {isPlayer ? ` · confiança ${x.trust}` : ''}
                {x.base.length ? ` · base: ${x.base.join(', ')}` : ''}
              </small>
            </span>
            <span className="pp-seats num">
              {x.seats}
              {x.swing ? <small className={x.swing > 0 ? 'pos' : 'neg'}> {x.swing > 0 ? '+' : ''}{x.swing}</small> : null}
            </span>
            {isPlayer && (
              <span className="row gap wrap pp-acts">
                {!x.banned && (
                  <button className="btn small" onClick={() => onTalk(x.id)}>
                    <Icon name="audience" /> Conversar
                  </button>
                )}
                {!x.banned && !x.preferred && (
                  <button className="btn small ghost" onClick={() => act({ type: 'politics.prefer', party: x.id })}>
                    Preferir
                  </button>
                )}
                <button className="btn small ghost danger" onClick={() => act({ type: 'politics.ban', party: x.id, ban: !x.banned })}>
                  {x.banned ? 'Legalizar' : 'Banir'}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {isPlayer && (
        <>
          <div className="row gap wrap parl-actions">
            <Tip tip={<span className="bd">Novas eleições já ({pol.costs?.dissolve} de capital e uma iniciativa). Serve para trocar uma câmara hostil, com risco de piorar.</span>}>
              <button className="btn small" disabled={!!p.dissolveWait || p.pending} onClick={() => act({ type: 'parliament.dissolve' })}>
                Convocar eleições{p.dissolveWait ? ` (em ${p.dissolveWait} m)` : ''}
              </button>
            </Tip>
            {p.constitutional && !p.pending && others.length > 0 && (
              <select
                className="small"
                value=""
                disabled={!!p.dismissWait}
                onChange={(e) => {
                  const o = others.find((x) => x.name === e.target.value);
                  if (o) act({ type: 'parliament.cabinet', parties: o.parties });
                }}
                aria-label="Trocar o gabinete"
              >
                <option value="">{p.dismissWait ? `Trocar gabinete (em ${p.dismissWait} m)` : `Trocar gabinete (${pol.costs?.cabinet})…`}</option>
                {others.map((o) => (
                  <option key={o.name} value={o.name}>
                    {o.name} ({o.seats}
                    {o.majority ? '' : ', minoria'})
                  </option>
                ))}
              </select>
            )}
            {p.backed ? (
              <span className="small quiet">Candidatos oficiais desta eleição: {p.backed}.</span>
            ) : (
              <select
                className="small"
                value=""
                onChange={(e) => e.target.value && act({ type: 'parliament.back', party: e.target.value })}
                aria-label="Candidatos oficiais"
              >
                <option value="">Candidatos oficiais ({n0(p.backCost)})…</option>
                {p.parties
                  .filter((x) => !x.banned)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            )}
          </div>
          <label className="check small">
            <input type="checkbox" checked={p.auto} onChange={(e) => g.act({ type: 'settings.set', settings: { autoPolitics: e.target.checked } }, { quiet: true })} /> Política automática: o gabinete se forma sozinho depois de eleições e quedas
          </label>
          <details className="forecast-votes">
            <summary className="small">Se a eleição fosse hoje</summary>
            <ul className="plain small">
              {p.parties
                .filter((x) => !x.banned)
                .map((x) => (
                  <li key={x.id}>
                    <b>{x.name}</b> ~{x.forecast}% dos votos{x.why?.length ? `: ${x.why.join('; ')}` : ''}
                  </li>
                ))}
            </ul>
            <p className="small quiet">Só votam os grupos que o sufrágio admite. Com voto distrital, os partidos grandes ganham mais cadeiras do que votos.</p>
          </details>
        </>
      )}
    </section>
  );
}
