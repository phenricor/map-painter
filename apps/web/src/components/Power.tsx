// Spec 0.30.0 — the structures of power on screen (docs/specs/poder/prototipo-0.30.0): the Ambitions sheet with its
// thermometers, an ambition in detail, the sphere accord, the championship and a country in it, a region (local
// government, people, metrics, levers) and a trade region. Built only from the kit (docs/08-ui.md § 10): the block
// shows the essential and a hook; detail and actions open in a modal.
import { useState } from 'react';
import type { PlayerAction } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import type { AmbitionsV } from '../game/types';
import { n0, n1, signed } from '../lib/format';
import { StateFlag } from './Flag';
import { Accordion, Badge, ConfirmButton, Empty, Info, Meter, Modal, SubTabs } from './ui';

const pct = (v: number) => `${Math.round(v * 100)}%`;
const BAND_PT: Record<string, { label: string; tone: 'good' | 'warn' | 'bad' }> = {
  advancing: { label: 'avançando', tone: 'good' },
  risk: { label: 'em risco', tone: 'warn' },
  lost: { label: 'perdendo', tone: 'bad' },
};

type Row = AmbitionsV['list'][number];

/** the thermometer: the goal at 100%, the owner's progress filled, each rival as a flag on the track */
function Thermo({ a }: { a: Pick<Row, 'progress' | 'rivals' | 'title'> }) {
  const at = (v: number) => `${Math.min(100, Math.max(0, v * 100 / 1.2))}%`;
  return (
    <div className="pw-thermo" role="meter" aria-label={`Progresso de ${a.title}`} aria-valuemin={0} aria-valuemax={120} aria-valuenow={Math.round(a.progress * 100)}>
      <span className="pw-track" />
      <span className="pw-fill" style={{ width: at(a.progress) }} />
      <span className="pw-goal" style={{ left: at(1) }} title="meta" />
      {a.rivals.slice(0, 3).map((r) => (
        <span key={r.id} className="pw-mk" style={{ left: at(r.progress) }} title={`${r.name}: ${pct(r.progress)}`}>
          <StateFlag id={r.id} size={12} />
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the Ambitions sheet
export function AmbitionsSheet() {
  const g = useGame();
  const v = g.views.ambitions;
  const [detail, setDetail] = useState<string | null>(null);
  const [table, setTable] = useState(false);
  const [accord, setAccord] = useState<{ target: string; mine?: string } | null>(null);
  const c = v.capacity;
  return (
    <section className="pw-amb">
      <header className="pw-head">
        <h3>Ambições</h3>
        <button className="btn small" onClick={() => setTable(true)}>
          Nova ambição
        </button>
      </header>
      <div className="pw-effort">
        <span className="eyebrow">Esforço</span>
        <Info tip="Cada ambição acima da capacidade dobra o custo da seguinte: dinheiro por mês e estabilidade por ano. Ambições fora do alcance contam em dobro." />
        <span className="num">
          {c.active} {c.active === 1 ? 'ativa' : 'ativas'} · {c.free} {c.free === 1 ? 'gratuita' : 'gratuitas'}
        </span>
        <span className="pw-eff" aria-hidden>
          {Array.from({ length: Math.max(c.active, c.free) }, (_, i) => (
            <i key={i} className={i < c.active ? (i < c.free ? 'on' : 'over') : ''} />
          ))}
        </span>
      </div>
      {c.over > 0 && (
        <p className="small quiet">
          Acima da capacidade: {signed(-c.money)} por mês e {signed(-c.stability)} de estabilidade por ano.
        </p>
      )}
      {v.list.length === 0 && <Empty>Nenhuma ambição declarada. Escolha onde ambicionar em “Nova ambição”.</Empty>}
      {v.list.map((a) => (
        <button key={a.id} className="pw-row" onClick={() => setDetail(a.id)} aria-label={`${a.title}: ${pct(a.progress)}, ${BAND_PT[a.band ?? 'advancing'].label}`}>
          <span className="pw-row-head">
            <b>{a.title}</b>
            {a.mult && a.mult > 1 && <Badge tone="warn">{a.mult}×</Badge>}
            {a.free && <Badge>gratuita</Badge>}
            {a.band && <Badge tone={BAND_PT[a.band].tone}>{BAND_PT[a.band].label}</Badge>}
            <span className="pw-chev">›</span>
          </span>
          <Thermo a={a} />
          <span className="small quiet num">
            {pct(a.progress)} da meta · {signed(Math.round(a.delta * 100), 0)} no ano
            {a.rivals[0] ? ` · ${a.rivals[0].name} ${pct(a.rivals[0].progress)}` : ''}
          </span>
        </button>
      ))}
      <h4 className="eyebrow pw-sub">
        Rivalidades <Info tip="Rivalidade nasce de ambições no mesmo campo sobre a mesma área. Ela pesa nas relações, na aceitação de acordos e na chance de guerra. Um acordo de esferas a encerra sem fracasso." />
      </h4>
      {v.rivals.length === 0 ? (
        <p className="small quiet">Nenhuma: ninguém disputa as suas áreas.</p>
      ) : (
        <ul className="pw-list">
          {v.rivals.map((r) => (
            <li key={r.id}>
              <button className="pw-line" onClick={() => setAccord({ target: r.id })}>
                <StateFlag id={r.id} size={14} />
                <span className="pw-grow">{r.name}</span>
                <span className="small quiet">{r.fields.join(' · ')}</span>
                <Badge tone={r.intensity >= 50 ? 'bad' : r.intensity >= 25 ? 'warn' : 'neutral'}>{r.intensity >= 50 ? 'alta' : r.intensity >= 25 ? 'média' : 'baixa'}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
      <h4 className="eyebrow pw-sub">
        Onde vale ambicionar <Info tip="A tabela é a mesma para todos os países, recalculada todo janeiro: utilidade do campo naquela área, alcance e quem já está lá." />
      </h4>
      <ul className="pw-list">
        {v.table.slice(0, 3).map((t) => (
          <li key={`${t.field}:${t.area.scale}:${t.area.id}:${t.variant}`} className="pw-line static">
            <span className="pw-grow">
              {t.fieldName} · {t.name}
              {t.variant === 'keep' ? ' (manter)' : ''}
            </span>
            <Badge tone={t.utility >= 66 ? 'good' : 'neutral'}>{t.utility >= 66 ? 'alta' : t.utility >= 33 ? 'média' : 'baixa'}</Badge>
          </li>
        ))}
      </ul>
      {v.table.length > 3 && (
        <button className="btn small ghost" onClick={() => setTable(true)}>
          Ver a tabela inteira ({v.table.length})
        </button>
      )}
      {v.ended.length > 0 && (
        <Accordion summary={<span>Histórico de ambições ({v.ended.length})</span>}>
          <ul className="pw-list">
            {v.ended.map((a) => (
              <li key={a.id} className="pw-line static">
                <span className="pw-grow">{a.title}</span>
                <span className="small quiet num">
                  {a.since}–{a.ended}
                </span>
                <Badge tone={a.status === 'achieved' ? 'good' : a.status === 'failed' ? 'bad' : 'neutral'}>{ENDED_PT[a.status] ?? a.status}</Badge>
              </li>
            ))}
          </ul>
        </Accordion>
      )}
      {detail && <AmbitionDetailModal id={detail} onClose={() => setDetail(null)} onAccord={(target, mine) => (setDetail(null), setAccord({ target, mine }))} />}
      {table && <AmbitionTableModal onClose={() => setTable(false)} />}
      {accord && <AccordModal target={accord.target} mine={accord.mine} onClose={() => setAccord(null)} />}
    </section>
  );
}
const ENDED_PT: Record<string, string> = { achieved: 'cumprida', failed: 'fracassada', abandoned: 'abandonada', renounced: 'renunciada', neutralized: 'neutralizada' };

/** AMB-4/AMB-11: one ambition — the thermometer, the history, the levers, the price of failure, abandon or accord */
function AmbitionDetailModal({ id, onClose, onAccord }: { id: string; onClose: () => void; onAccord: (target: string, mine: string) => void }) {
  const g = useGame();
  const d = useView((e) => e.ambitionDetail(id), [id]);
  if (!d) return null;
  const leader = d.rivals.find((r) => r.achieved);
  const goScreen = (screen: string) => {
    onClose();
    if (screen === 'trade') return g.setMode('trade');
    const tab = screen === 'colonies' ? 'colonies' : screen === 'military' ? 'military' : screen === 'research' ? 'research' : screen === 'economy' ? 'economy' : 'diplomacy';
    g.setPanel({ kind: 'state', id: g.views.top.player, tab });
  };
  return (
    <Modal
      title={`Ambição: ${d.title}`}
      onClose={onClose}
      footer={
        <>
          <ConfirmButton className="btn ghost" label={`Abandonar · prestígio ${signed(-d.abandonPrestige, 0)}`} confirm="Abandonar de vez" onConfirm={() => void g.act({ type: 'ambition.abandon', id: d.id }).then(onClose)} />
          {d.accordWith[0] && (
            <button className="btn primary" onClick={() => onAccord(d.accordWith[0].id, d.id)}>
              Propor acordo
            </button>
          )}
        </>
      }
    >
      <p className="eyebrow">
        {d.fieldName} · {d.areaName}
        {d.pretext ? ` · pretexto ${d.pretext}` : ''}
      </p>
      <p className="small">
        Meta: {d.field === 'naval' ? 'frota de 2/3 da maior nesse mar' : d.field === 'commercial' ? 'participação dominante na região' : d.field === 'ascent' ? 'subir de liga' : `${pct(d.target)} da medida na área`}.{' '}
        {d.band && <Badge tone={BAND_PT[d.band].tone}>{BAND_PT[d.band].label}</Badge>}
      </p>
      <Thermo a={d} />
      {leader && (
        <p className="small">
          {leader.name} passou da meta. Se você ficar abaixo de 50% por {d.lostLimit} anos, a ambição é perdida (fracasso). Já são {d.lostYears}.
        </p>
      )}
      {d.history.length > 1 && (
        <>
          <h4 className="eyebrow pw-sub">Termômetro, ano a ano</h4>
          <ul className="pw-hist">
            {d.history.slice(-6).map((h) => (
              <li key={h.year}>
                <span className="num">{h.year}</span>
                <Meter value={Math.min(100, h.value * 100)} tone="gilt" label={`${h.year}: ${pct(h.value)}`} />
                <span className="num small">{pct(h.value)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h4 className="eyebrow pw-sub">Alavancas</h4>
      <ul className="pw-list">
        {d.levers.map((l) => (
          <li key={l.label}>
            <button className="pw-line" onClick={() => goScreen(l.screen)}>
              <span className="pw-grow">{l.label}</span>
              <Badge tone={l.kind === 'quick' ? 'good' : 'neutral'}>{l.kind === 'quick' ? 'rápida' : 'lenta'}</Badge>
              <span className="pw-chev">›</span>
            </button>
          </li>
        ))}
      </ul>
      <h4 className="eyebrow pw-sub">Se fracassar</h4>
      <p className="small">
        Estabilidade {signed(-d.failure.stability)} · pontos de liga {signed(-d.failure.league)} · prestígio {signed(-d.failure.prestige, 0)} · {d.fieldName} em {d.areaName} bloqueado por {d.failure.blockYears} anos.
        {d.failure.stretched ? ' Esticado (acima da capacidade), o dano é maior.' : ''}
      </p>
    </Modal>
  );
}

/** AMB-12: the whole table, with the declaration */
function AmbitionTableModal({ onClose }: { onClose: () => void }) {
  const g = useGame();
  const v = g.views.ambitions;
  const [busy, setBusy] = useState(false);
  const declare = async (t: AmbitionsV['table'][number]) => {
    setBusy(true);
    const r = await g.act({ type: 'ambition.declare', field: t.field, area: t.area, variant: t.variant });
    setBusy(false);
    if (r.ok) onClose();
  };
  const next = v.capacity.active >= v.capacity.free ? v.capacity.nextMult : 0;
  return (
    <Modal title="Onde vale ambicionar" onClose={onClose}>
      <p className="small quiet">
        {next ? `A próxima ambição fica acima da capacidade: custa ${next}× (dinheiro e estabilidade).` : 'A próxima ambição é gratuita.'} Ambições fora do alcance custam o dobro.
      </p>
      <ul className="pw-list">
        {v.table.map((t) => (
          <li key={`${t.field}:${t.area.scale}:${t.area.id}:${t.variant}`} className="pw-decl">
            <span className="pw-grow">
              <b>
                {t.fieldName} · {t.name}
                {t.variant === 'keep' ? ' (manter)' : ''}
              </b>
              <span className="small quiet">
                {' '}
                utilidade {t.utility}
                {t.reach ? '' : ' · fora do alcance'}
              </span>
              {t.occupants.length > 0 && (
                <span className="pw-occ">
                  {t.occupants.slice(0, 4).map((o) => (
                    <StateFlag key={o.id} id={o.id} size={12} />
                  ))}
                </span>
              )}
            </span>
            <Info tip={t.why} />
            <button className="btn small" disabled={busy} onClick={() => declare(t)}>
              Declarar
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

const FORM_PT: Record<'renounce' | 'swap' | 'partition', { label: string; text: string }> = {
  renounce: { label: 'Renúncia compensada', text: 'Você larga uma ambição e pode pagar para fechar.' },
  swap: { label: 'Troca', text: 'Cada lado larga uma ambição.' },
  partition: { label: 'Partilha', text: 'A área é dividida em duas zonas; cada um fica com uma.' },
};

/** AMB-13: the sphere accord — form, terms, the other side's answer today */
export function AccordModal({ target, mine: mine0, onClose }: { target: string; mine?: string; onClose: () => void }) {
  const g = useGame();
  const [form, setForm] = useState<'renounce' | 'swap' | 'partition'>('partition');
  const [mine, setMine] = useState<string | undefined>(mine0);
  const [theirs, setTheirs] = useState<string | undefined>();
  const [pay, setPay] = useState(0);
  const p = useView((e) => e.accordPreview(target, form, mine, theirs, pay || undefined), [target, form, mine, theirs, pay]);
  if (!p) return null;
  const propose = async () => {
    const r = await g.act({ type: 'spheres.propose', target, form, mine: mine ?? p.myOptions[0]?.id, theirs: theirs ?? p.theirOptions[0]?.id, pay: pay || undefined } as PlayerAction);
    if (r.ok) onClose();
  };
  return (
    <Modal
      title={`Acordo de esferas com ${p.target.name}`}
      onClose={onClose}
      footer={
        <button className="btn primary" disabled={!!p.reason} onClick={propose}>
          Propor
        </button>
      }
    >
      <SubTabs tabs={(['partition', 'swap', 'renounce'] as const).map((f) => ({ id: f, label: FORM_PT[f].label }))} value={form} onChange={setForm} />
      <p className="small quiet">{FORM_PT[form].text}</p>
      <div className="field-row">
        <span>Você {form === 'partition' ? 'partilha' : 'larga'}</span>
        <select value={mine ?? p.myOptions[0]?.id ?? ''} onChange={(e) => setMine(e.target.value)}>
          {p.myOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title}
            </option>
          ))}
        </select>
      </div>
      {form !== 'renounce' && (
        <div className="field-row">
          <span>{p.target.name} larga</span>
          <select value={theirs ?? p.theirOptions[0]?.id ?? ''} onChange={(e) => setTheirs(e.target.value)}>
            {p.theirOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </div>
      )}
      {form === 'renounce' && (
        <label className="field-row">
          <span>Pagamento</span>
          <input type="number" min={0} step={100} value={pay} onChange={(e) => setPay(Math.max(0, Number(e.target.value) || 0))} />
        </label>
      )}
      <h4 className="eyebrow pw-sub">Aceitação {p.missing > 0 && <Badge tone="warn">faltam {p.missing}</Badge>}</h4>
      {p.reason ? (
        <p className="small neg">{p.reason}</p>
      ) : (
        <>
          <p className="small num">
            Hoje: {p.S} · Precisa: {p.T}
          </p>
          <ul className="pw-list">
            {p.parts.map((x) => (
              <li key={x.label} className="pw-line static">
                <span className="pw-grow small">{x.label}</span>
                <span className={`num small ${x.value < 0 ? 'neg' : 'pos'}`}>{signed(x.value, 0)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h4 className="eyebrow pw-sub">Se aceitarem</h4>
      <p className="small">
        A rivalidade termina · relações {signed(p.accordRelation, 0)} · as ambições largadas encerram sem fracasso e a área fica fechada a elas por {p.blockYears} anos.
      </p>
    </Modal>
  );
}

// ---------------------------------------------------------------- the championship
export function LeagueBlock() {
  const v = useView((e) => e.league(), []);
  const [tab, setTab] = useState<string>('world');
  const [country, setCountry] = useState<string | null>(null);
  if (!v) return null;
  const t = v.tables.find((x) => (x.kind === 'world' ? 'world' : x.continent) === tab) ?? v.tables[0];
  const me = v.me;
  return (
    <section className="pw-league">
      <h4 className="eyebrow">
        Campeonato das potências · {v.year} <Info tip="Ligas por pontuação: economia, comércio, força, influência, ambições cumpridas e estabilidade (média geométrica). Sobe quem passa do corte e tem uma prova de mérito; cai quem fica abaixo do corte de permanência por dois anos." />
      </h4>
      <p className="small">
        Você: <b>{me.league}</b> · pontos {n1(me.score)}
        {me.up !== undefined ? ` · corte para subir ${n1(me.up)}` : ''}
        {me.keep !== undefined ? ` · permanência ${n1(me.keep)}` : ''}
        {me.below > 0 ? ` · abaixo do corte há ${me.below} ${me.below === 1 ? 'ano' : 'anos'}` : ''}
      </p>
      <SubTabs tabs={v.tables.map((x) => ({ id: x.kind === 'world' ? 'world' : x.continent ?? '', label: x.name }))} value={tab} onChange={setTab} />
      {t ? (
        <ol className="pw-table">
          {t.rows.slice(0, 12).map((r) => (
            <li key={r.id} className={`${r.me ? 'me' : ''}${r.member ? ' member' : ''}`}>
              <button className="pw-line" onClick={() => setCountry(r.id)}>
                <span className="num">{r.pos}º</span>
                <StateFlag id={r.id} size={14} />
                <span className="pw-grow">{r.name}</span>
                <span className="num">{n1(r.score)}</span>
                <span className="pw-chev">›</span>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>A primeira tabela sai em janeiro.</Empty>
      )}
      {country && <LeagueCountryModal id={country} onClose={() => setCountry(null)} />}
    </section>
  );
}

/** LIG-2/LIG-4: one country — score by dimension, cuts, the proof of merit */
export function LeagueCountryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const g = useGame();
  const v = useView((e) => e.leagueCountry(id), [id]);
  if (!v) return null;
  const weakest = v.dims.slice().sort((a, b) => a.value - b.value)[0];
  return (
    <Modal
      title={`Liga: ${v.name}`}
      onClose={onClose}
      footer={
        <button className="btn" onClick={() => (onClose(), g.setPanel({ kind: 'state', id }))}>
          Ver o país
        </button>
      }
    >
      <p className="eyebrow">{v.league}</p>
      <p className="small num">
        Pontos {n1(v.score)}
        {v.penalty ? ` (penalidades ${signed(-v.penalty)})` : ''}
        {v.up !== undefined ? ` · corte para subir ${n1(v.up)}` : ''}
        {v.keep !== undefined ? ` · permanência ${n1(v.keep)}` : ''}
      </p>
      <h4 className="eyebrow pw-sub">Dimensões</h4>
      <ul className="pw-list">
        {v.dims.map((d) => (
          <li key={d.key} className="pw-dim">
            <span>{d.name}</span>
            <Meter value={d.value} tone={d === weakest ? 'bad' : 'ink'} label={d.name} />
            <span className="num small">{n0(d.value)}</span>
          </li>
        ))}
      </ul>
      {weakest && <p className="small quiet">{weakest.name} é a que mais puxa para baixo.</p>}
      {v.up !== undefined && (
        <>
          <h4 className="eyebrow pw-sub">
            Prova de mérito <Badge tone={v.proof.valid ? 'good' : 'warn'}>{v.proof.valid ? 'tem' : 'falta'}</Badge>
          </h4>
          <ul className="pw-list small">
            <li>Vitória com mérito contra um membro da liga de cima (liderando ou como principal combatente).</li>
            <li>Tratado entre iguais: aliança com obrigações dos dois lados com um membro da liga de cima.</li>
            <li>
              Domínio do continente: liderar a liga regional acima do corte por {v.proof.domainNeed} anos seguidos ({v.proof.domainYears} de {v.proof.domainNeed}).
            </li>
          </ul>
          {v.proof.valid && v.proof.kind && <p className="small">Prova válida desde {v.proof.year}{v.proof.with ? ` (${v.proof.with})` : ''}.</p>}
        </>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- a region
export function RegionModal({ region, owner, onClose }: { region: string; owner?: string; onClose: () => void }) {
  const g = useGame();
  const v = useView((e) => e.region(region, owner), [region, owner]);
  const [tab, setTab] = useState<'summary' | 'society' | 'actions'>('summary');
  const [loyalty, setLoyalty] = useState('');
  if (!v) return null;
  const lg = v.localGov;
  const act = (a: PlayerAction) => void g.act(a);
  return (
    <Modal title={`Região: ${v.name}`} onClose={onClose}>
      <p className="eyebrow">
        <StateFlag id={v.owner.id} size={12} /> {v.owner.name} · {v.provinces} {v.provinces === 1 ? 'província' : 'províncias'}
      </p>
      <SubTabs
        tabs={[
          { id: 'summary', label: 'Resumo' },
          { id: 'society', label: 'Sociedade' },
          ...(v.mine ? [{ id: 'actions' as const, label: 'Ações' }] : []),
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'summary' && (
        <>
          {lg && (
            <>
              <h4 className="eyebrow pw-sub">Governo local</h4>
              <p>
                <span className="pw-dot" style={{ background: lg.color }} /> <b>{lg.loyaltyName}</b> · {lg.modeName} <Badge tone={lg.aligned ? 'good' : 'warn'}>{lg.aligned ? 'alinhado' : 'desalinhado'}</Badge>
              </p>
              <p className="small num">
                Com o governo {signed(lg.relCenter, 0)} · com a população {signed(lg.relPop, 0)} · eficiência {pct(lg.efficiency)}
                {lg.next ? ` · próxima troca em ${lg.next}` : ''}
              </p>
              <p className="small quiet">A eficiência pesa na arrecadação, nas ordens, no recrutamento e na escola da região.</p>
            </>
          )}
          <h4 className="eyebrow pw-sub">
            Estabilidade {n0(v.stability)} <Info tip="Entra na estabilidade do país, ponderada pela população da região." />
          </h4>
          <ul className="pw-list">
            {v.causes.map((c) => (
              <li key={c.label} className="pw-line static">
                <span className="pw-grow small">{c.label}</span>
                <span className={`num small ${c.value < 0 ? 'neg' : 'pos'}`}>{signed(c.value, 0)}</span>
              </li>
            ))}
          </ul>
          <h4 className="eyebrow pw-sub">Métricas</h4>
          <ul className="pw-list small">
            <li className="pw-line static">
              <span className="pw-grow">Infraestrutura</span>
              <span className="num">{n1(v.metrics.infrastructure)}</span>
            </li>
            <li className="pw-line static">
              <span className="pw-grow">Produção</span>
              <span className="num">{n0(v.metrics.production)}</span>
            </li>
            <li className="pw-line static">
              <span className="pw-grow">Miséria</span>
              <span className="num">{v.metrics.poverty}%</span>
            </li>
            <li className="pw-line static">
              <span className="pw-grow">Escolaridade</span>
              <span className="num">{v.metrics.literacy}%</span>
            </li>
            <li className="pw-line static">
              <span className="pw-grow">
                Qualidade de vida <Info tip="Cestas atendidas menos miséria. Atrai imigrantes e faz a população crescer." />
              </span>
              <span className="num">{v.metrics.qualityOfLife}</span>
            </li>
          </ul>
        </>
      )}
      {tab === 'society' && (
        <>
          <h4 className="eyebrow pw-sub">Estamentos</h4>
          <p className="small num">{v.estates.map((e) => `${e.name} ${pct(e.share)}`).join(' · ')}</p>
          <h4 className="eyebrow pw-sub">
            Cestas por classe <Info tip="✓ atendida, ½ em parte, ✕ não atendida. Cesta não atendida vira força (agitação) e, onde a classe vota, voz (legitimidade)." />
          </h4>
          <table className="pw-grid">
            <thead>
              <tr>
                <th>Classe</th>
                <th>Bás.</th>
                <th>Cot.</th>
                <th>Lux.</th>
              </tr>
            </thead>
            <tbody>
              {v.classes.map((c) => (
                <tr key={c.id}>
                  <td>
                    {c.name} <span className="quiet num">{pct(c.share)}</span>
                  </td>
                  {(['basic', 'daily', 'luxury'] as const).map((k) => (
                    <td key={k} className="num">
                      {c.basket[k] === undefined ? '—' : c.basket[k]! >= 0.85 ? '✓' : c.basket[k]! >= 0.45 ? '½' : '✕'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <h4 className="eyebrow pw-sub">Povos</h4>
          <ul className="pw-list small">
            {v.cultures.map((c) => (
              <li key={c.id} className="pw-line static">
                <span className="pw-grow">{c.name}</span>
                <span className="num">{pct(c.share)}</span>
                <Badge>{c.status}</Badge>
              </li>
            ))}
          </ul>
        </>
      )}
      {tab === 'actions' && v.mine && v.costs && (
        <ul className="pw-actions">
          <li>
            <span className="pw-grow">
              <b>Obras públicas</b>
              <span className="small quiet"> {signed(-v.costs.works, 0)} por mês · miséria cai, produção +1% · encerrar antes de 6 meses custa agitação</span>
            </span>
            {v.programs.works ? (
              <ConfirmButton className="btn small" label="Encerrar" confirm={`Encerrar: agitação +${v.relief.worksEndUnrest}`} onConfirm={() => act({ type: 'region.works', region, on: false })} />
            ) : (
              <button className="btn small" onClick={() => act({ type: 'region.works', region, on: true })}>
                Começar
              </button>
            )}
          </li>
          <li>
            <span className="pw-grow">
              <b>Socorro e subsídio do pão</b>
              <span className="small quiet"> {signed(-v.costs.relief, 0)} por mês · a cesta básica vale ao menos {pct(v.relief.reliefBasic)}</span>
            </span>
            <button className="btn small" onClick={() => act({ type: 'region.relief', region, on: !v.programs.relief })}>
              {v.programs.relief ? 'Cortar' : 'Dar'}
            </button>
          </li>
          <li>
            <span className="pw-grow">
              <b>Concessão local</b>
              <span className="small quiet"> população {signed(v.fx.concessionRelPop, 0)} · centro {signed(v.fx.concessionRelCenter, 0)}</span>
            </span>
            {v.programs.concession ? (
              <ConfirmButton className="btn small" label="Revogar" confirm="Revogar: população −25 e agitação" onConfirm={() => act({ type: 'localgov.concession', region, revoke: true })} />
            ) : (
              <button className="btn small" onClick={() => act({ type: 'localgov.concession', region })}>
                Conceder
              </button>
            )}
          </li>
          <li>
            <span className="pw-grow">
              <b>Visita oficial</b>
              <span className="small quiet"> {signed(-v.costs.visit, 0)} · população {signed(v.fx.visitRelPop, 0)} por 6 meses</span>
            </span>
            <button className="btn small" disabled={v.programs.visitWait > 0} onClick={() => act({ type: 'localgov.visit', region })}>
              {v.programs.visitWait > 0 ? `Em ${v.programs.visitWait} meses` : 'Visitar'}
            </button>
          </li>
          {lg && lg.mode === 'notables' && (
            <li>
              <span className="pw-grow">
                <b>Acordo com notáveis</b>
                <span className="small quiet"> {signed(-v.costs.deal, 0)} · centro {signed(v.fx.dealRelCenter, 0)} por 5 anos · a escola não avança</span>
              </span>
              <button className="btn small" disabled={v.programs.deal} onClick={() => act({ type: 'localgov.deal', region })}>
                {v.programs.deal ? 'Vigente' : 'Fechar'}
              </button>
            </li>
          )}
          {lg && lg.mode === 'appointed' && (
            <li>
              <span className="pw-grow">
                <b>Trocar governador</b>
                <span className="small quiet"> população {signed(v.fx.replaceRelPop, 0)}</span>
              </span>
              <select value={loyalty} onChange={(e) => setLoyalty(e.target.value)} aria-label="Nova lealdade">
                <option value="">Escolher…</option>
                {v.loyalties
                  .filter((l) => l.id !== lg.loyalty)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                      {l.governing ? ' (governo)' : ''}
                    </option>
                  ))}
              </select>
              <button className="btn small" disabled={!loyalty} onClick={() => act({ type: 'localgov.replace', region, loyalty })}>
                Nomear
              </button>
            </li>
          )}
          <li>
            <span className="pw-grow">
              <b>Estado de sítio</b>
              <span className="small quiet"> agitação {signed(-v.fx.siegeUnrest, 0)} já · população {signed(v.fx.siegeRelPop, 0)} · rancor dos pobres · precisa de tropas</span>
            </span>
            {v.programs.siege ? (
              <button className="btn small" onClick={() => act({ type: 'localgov.siege', region, on: false })}>
                Suspender
              </button>
            ) : (
              <ConfirmButton className="btn small" label="Decretar" confirm="Decretar o sítio" disabled={v.army < 5} onConfirm={() => act({ type: 'localgov.siege', region, on: true })} />
            )}
          </li>
        </ul>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- a trade region
export function TradeRegionModal({ id, onClose }: { id: string; onClose: () => void }) {
  const g = useGame();
  const v = useView((e) => e.tradeRegion(id), [id]);
  const [loanTo, setLoanTo] = useState('');
  if (!v) return null;
  const L = v.levers;
  const act = (a: PlayerAction) => void g.act(a);
  return (
    <Modal title={`Região comercial: ${v.name}`} onClose={onClose}>
      <p className="small num">
        Volume {n0(v.volume)} por mês · margem {n1(v.margin)}%
      </p>
      <h4 className="eyebrow pw-sub">
        Participações <Info tip="A participação vem da força de cada país na região: produção competitiva, frota e portos, tratados, controle do mar e as alavancas. Quem passa de metade domina." />
      </h4>
      <ul className="pw-list">
        {v.shares.map((s) => (
          <li key={s.id} className={`pw-line static ${s.me ? 'me' : ''}`}>
            <StateFlag id={s.id} size={14} />
            <span className="pw-grow">
              {s.name}
              {s.me ? ' · você' : ''}
            </span>
            {v.dominant?.id === s.id && <Badge tone="good">domina</Badge>}
            <span className="num">{pct(s.share)}</span>
          </li>
        ))}
      </ul>
      <p className="small">
        Sua renda aqui: {signed(v.mine.income)} por mês (total do comércio: {signed(v.mine.total)}).
      </p>
      {v.mine.parts && (
        <>
          <h4 className="eyebrow pw-sub">Sua força: de onde vem</h4>
          <ul className="pw-list small">
            {Object.entries(v.mine.parts)
              .filter(([k, x]) => k !== 'total' && typeof x === 'number' && Math.abs(x) > 0.05)
              .map(([k, x]) => (
                <li key={k} className="pw-line static">
                  <span className="pw-grow">{FORCE_PT[k] ?? k}</span>
                  <span className="num">{n1(x as number)}</span>
                </li>
              ))}
          </ul>
        </>
      )}
      <h4 className="eyebrow pw-sub">Alavancas</h4>
      <ul className="pw-actions">
        <li>
          <span className="pw-grow">
            <b>Linha subsidiada</b>
            <span className="small quiet"> {signed(-L.subsidy.cost, 0)} por mês · força {signed(L.subsidy.force)}</span>
          </span>
          <button className="btn small" onClick={() => act({ type: 'trade.subsidy', region: id, on: !L.subsidy.on })}>
            {L.subsidy.on ? 'Encerrar' : 'Subsidiar'}
          </button>
        </li>
        <li>
          <span className="pw-grow">
            <b>Prêmio de exportação</b>
            <span className="small quiet"> {signed(-L.bounty.cost, 0)} por mês · força {signed(L.bounty.force)} · retaliação {L.bounty.retaliation}% ao ano</span>
          </span>
          <button className="btn small" onClick={() => act({ type: 'trade.bounty', region: id, on: !L.bounty.on })}>
            {L.bounty.on ? 'Encerrar' : 'Pagar'}
          </button>
        </li>
        <li>
          <span className="pw-grow">
            <b>Companhia com carta régia</b>
            <span className="small quiet"> capital {n0(L.charter.cost)} · força de {L.charter.from} a {L.charter.max} em {L.charter.years} anos · falência {L.charter.fail}% ao ano</span>
          </span>
          <button className="btn small" disabled={L.charter.on} onClick={() => act({ type: 'trade.charter', region: id })}>
            {L.charter.on ? 'Fundada' : 'Fundar'}
          </button>
        </li>
        {v.owners.length > 0 && (
          <li>
            <span className="pw-grow">
              <b>Empréstimo</b>
              <span className="small quiet"> a quem tem portos aqui · juros e influência · risco de calote</span>
            </span>
            <select value={loanTo} onChange={(e) => setLoanTo(e.target.value)} aria-label="A quem emprestar">
              <option value="">A quem…</option>
              {v.owners.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <button className="btn small" disabled={!loanTo} onClick={() => act({ type: 'trade.loan', to: loanTo, amount: 1000 })}>
              Emprestar 1.000
            </button>
          </li>
        )}
        {v.dominant && v.dominant.id !== g.views.top.player && (
          <li>
            <span className="pw-grow">
              <b>Guerra tarifária contra {v.dominant.name}</b>
              <span className="small quiet"> o comércio entre os dois cai · relações pioram</span>
            </span>
            <ConfirmButton className="btn small" label={v.tariffWars.some((w) => w.id === v.dominant!.id) ? 'Encerrar' : 'Declarar'} confirm="Confirmar" onConfirm={() => act({ type: 'trade.tariffWar', target: v.dominant!.id, on: !v.tariffWars.some((w) => w.id === v.dominant!.id) })} />
          </li>
        )}
      </ul>
      {v.rivalry > 0 && <p className="small quiet">Rivalidade comercial com {v.dominant?.name}: {v.rivalry}. Um acordo de esferas pode garantir uma zona.</p>}
    </Modal>
  );
}
const FORCE_PT: Record<string, string> = { industry: 'Produção competitiva', presence: 'Portos e terras na região', fleet: 'Frota mercante', treaties: 'Tratados comerciais', sea: 'Controle do mar', levers: 'Alavancas e fatores', tariffs: 'Tarifas' };
