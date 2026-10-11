// Spec 0.10.0 gue-6: the punitive war and peace on screen. The limits card on the limited state's Military tab (the
// counters, the reparations, the secret rearmament with its yearly risk) and the revanchism it feels; the war's
// Conduta sub-tab (the order to devastate, the month's preview, the provinces laid waste); the province's ruin.
import { useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { n0, n1 } from '../lib/format';
import { Info, Meter, Peek, Tip } from './ui';
import { Icon } from './icons';
import { Chip, Chips, Sec } from './visual';

/** gue-6 "No Estado limitado": the block shows the caps; the detail goes to the modal */
export function LimitsCard({ id, mine }: { id: string; mine: boolean }) {
  const v = useView((e) => e.limits(id), [id]);
  if (!v) return null;
  const t = v.treaty;
  return (
    <>
      {t && (
        <Peek className="lim-card" title={`Limitações do tratado${t.until ? `, até ${t.until}` : ''}`} wide detail={() => <LimitsDetail id={id} mine={mine} />}>
          <Icon name="lock" />
          <span className="lim-line">
            <b>Limitado{t.until ? ` até ${t.until}` : ''}</b>
            <span className="small quiet">
              {[t.army && `exército ${n0(t.army.now)} de ${n0(t.army.cap)} mil`, t.navy && `${t.navy.now} de ${t.navy.cap} navios`, t.reparations && `reparações ${t.reparations.pct}% do PIB`].filter(Boolean).join(' · ')}
            </span>
          </span>
          {v.secretRearm && <span className="k-badge warn">rearmando</span>}
        </Peek>
      )}
      {v.revanchism.length > 0 && (
        <p className="small lim-rev">
          Revanchismo: {v.revanchism.slice(0, 3).map((r) => `${r.name} ${r.value}`).join(' · ')} <Info tip="A vontade de revanche contra quem impôs uma paz dura, limites ou devastação. Cai 2 por ano; acima de 30 mantém o pretexto de revanche, acima de 60 empurra ao rearmamento." label="Sobre o revanchismo" />
        </p>
      )}
    </>
  );
}

function LimitsDetail({ id, mine }: { id: string; mine: boolean }) {
  const g = useGame();
  const v = useView((e) => e.limits(id), [id]);
  const t = v?.treaty;
  if (!v || !t) return <p className="quiet">Carregando…</p>;
  return (
    <div className="lim-detail">
      <p className="small">Garantidores: {t.guarantors.map((x) => x.name).join(', ') || '—'}. O tratado cai se nenhum deles for mais grande potência.</p>
      <ul className="place-list">
        {t.army && (
          <li>
            <span>Exército</span>
            <Meter value={t.army.now} max={Math.max(t.army.cap, t.army.now)} tone={t.army.now > t.army.cap ? 'bad' : 'gilt'} label={`Exército: ${n0(t.army.now)} de ${n0(t.army.cap)} mil`} />
            <b className="num">
              {n0(t.army.now)}/{n0(t.army.cap)}
            </b>
            <span className="small quiet">mil · sem mobilização</span>
          </li>
        )}
        {t.navy && (
          <li>
            <span>Marinha</span>
            <Meter value={t.navy.now} max={Math.max(t.navy.cap, t.navy.now)} tone={t.navy.now > t.navy.cap ? 'bad' : 'gilt'} label={`Marinha: ${t.navy.now} de ${t.navy.cap} navios`} />
            <b className="num">
              {t.navy.now}/{t.navy.cap}
            </b>
            <span className="small quiet">navios</span>
          </li>
        )}
      </ul>
      {t.demilitarized && <p className="small">Desmilitarizadas: {t.demilitarized.join(', ')} — sem fortaleza, quartel nem tropas.</p>}
      {t.reparations && <p className="small">Reparações: {t.reparations.pct}% do PIB por ano aos garantidores; o que faltar no tesouro vira dívida.</p>}
      {t.discovered && <p className="small neg">O rearmamento foi descoberto: os garantidores têm pretexto de guerra.</p>}
      {mine && (
        <>
          <Sec>Rearmar em segredo</Sec>
          <p className="small">
            Passa do teto às escondidas. Risco de descoberta: <b>{v.risk}% ao ano</b> (sobe 5 pontos a cada 10% acima do teto). Descoberto, abre-se uma crise com os garantidores e a infâmia sobe 10.
          </p>
          <button className={`btn small ${v.secretRearm ? '' : 'primary'}`} onClick={() => void g.act({ type: 'limits.rearm', on: !v.secretRearm })}>
            {v.secretRearm ? 'Voltar aos limites' : 'Rearmar em segredo'}
          </button>
        </>
      )}
    </div>
  );
}

/** gue-6 Guerra › Conduta: the order, its preview, the provinces laid waste (the block; the list goes to the accordion) */
export function ConductBox({ warId }: { warId: string }) {
  const g = useGame();
  const v = useView((e) => e.conduct(warId), [warId]);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  if (!v) return <p className="small quiet">Carregando…</p>;
  const pv = v.preview;
  const just = pv.targets.length > 0 && pv.targets.every((t) => t.ok);
  const chosen = Object.keys(pick).filter((k) => pick[k]);
  return (
    <div className="conduct">
      <p className="small">
        Devastar arruína o que você ocupa: infraestrutura, indústria e desenvolvimento caem mês a mês, você saqueia, e o inimigo desce nos rankings.{' '}
        <Info tip="Justificada quando você se defende de quem declarou a guerra, revida uma devastação, tem causa de revanche ou de violação de tratado, ou impõe uma decisão de congresso. Sem isso, a infâmia triplica e o prestígio cai. Vizinhos e potências com interesse na região se irritam. O inimigo guarda revanchismo." label="Sobre devastar" />
      </p>
      {v.order ? (
        <div className="vk-box">
          <span className="small">
            <Icon name="swords" /> Ordem em vigor: {v.order.all ? 'todo o território ocupado' : `${v.order.provinces} províncias`}.
          </span>
          <button className="btn small" onClick={() => void g.act({ type: 'war.devastate', warId, on: false })}>
            Parar a devastação
          </button>
        </div>
      ) : pv.provinces === 0 ? (
        <p className="small quiet">Você não ocupa terra inimiga nesta guerra.</p>
      ) : null}
      {pv.provinces > 0 && (
        <>
          <Chips>
            <Chip icon="province">{pv.provinces} ocupadas</Chip>
            <Chip icon="treasury">
              saque até {n1(pv.lootCap)} {pv.looted ? `(já ${n1(pv.looted)})` : ''}
            </Chip>
            <Chip icon="infamy" tone={just ? undefined : 'bad'}>
              infâmia +{pv.infamyYear}/ano
            </Chip>
          </Chips>
          <p className={`small ${just ? 'pos' : 'neg'}`}>{pv.targets.map((t) => `${t.name}: ${t.ok ? `justificada (${t.why})` : t.why}`).join(' · ')}</p>
          {!v.order && (
            <div className="row gap wrap">
              <Tip tip="Todo o território inimigo que você ocupa, enquanto durar a guerra.">
                <button className="btn small primary" onClick={() => void g.act({ type: 'war.devastate', warId, on: true, all: true })}>
                  Devastar tudo
                </button>
              </Tip>
              <button className="btn small" disabled={!chosen.length} onClick={() => void g.act({ type: 'war.devastate', warId, on: true, provinces: chosen })}>
                Devastar as marcadas ({chosen.length})
              </button>
            </div>
          )}
          <details className="conduct-list">
            <summary>Províncias ocupadas ({v.occupied.length})</summary>
            <ul className="terms">
              {v.occupied.map((p) => (
                <li key={p.id}>
                  <label className={`term ${pick[p.id] || p.ordered ? 'on' : ''}`}>
                    <input type="checkbox" checked={!!pick[p.id] || p.ordered} disabled={!!v.order} onChange={() => setPick((x) => ({ ...x, [p.id]: !x[p.id] }))} />
                    <span className="term-label">
                      {p.name} <span className="small quiet">({p.ownerName})</span>
                    </span>
                    <span className="small num">
                      inf {p.infrastructure} · ind {p.industry} · des {p.development}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      {(v.mine.length > 0 || v.theirs.length > 0) && (
        <>
          <Sec>Devastadas nesta guerra</Sec>
          {v.mine.length > 0 && <p className="small">Por você: {v.mine.map((p) => `${p.name}${p.months ? ` (${p.months} m)` : ''}`).join(', ')}.</p>}
          {v.theirs.map((t) => (
            <p key={t.id} className="small neg">
              Por {t.name}: {t.provinces.join(', ')}.
            </p>
          ))}
        </>
      )}
    </div>
  );
}

/** gue-1/gue-3 on the province panel: the order here, who lays it waste, the peak to rebuild to */
export function ProvinceRuin({ pid }: { pid: string }) {
  const g = useGame();
  const v = useView((e) => e.provinceRuin(pid), [pid]);
  if (!v) return null;
  return (
    <div className="vk-box prov-ruin">
      {v.devastatedBy && (
        <span className="small neg">
          <Icon name="swords" /> Devastada por {v.devastatedBy.name} há {v.devastatedBy.months} meses.
        </span>
      )}
      {v.peak && v.rebuild && (
        <span className="small">
          Já teve infraestrutura {v.peak.infrastructure}, indústria {v.peak.industry} e desenvolvimento {v.peak.development}: reconstruir até lá custa {v.rebuild.cost}% e leva {v.rebuild.time}% do tempo.
        </span>
      )}
      {v.can && (
        <div className="row gap wrap">
          <button className={`btn small ${v.can.on ? '' : 'primary'}`} onClick={() => void g.act(v.can!.on ? { type: 'war.devastate', warId: v.can!.warId, on: false } : { type: 'war.devastate', warId: v.can!.warId, on: true, provinces: [pid] })}>
            {v.can.on ? 'Parar a devastação' : 'Devastar'}
          </button>
          <span className={`small ${v.can.justified.ok ? 'pos' : 'neg'}`}>{v.can.justified.ok ? `justificada: ${v.can.justified.why}` : v.can.justified.why}</span>
        </div>
      )}
    </div>
  );
}
