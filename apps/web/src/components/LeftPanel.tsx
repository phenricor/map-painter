import { useEffect, useState } from 'react';
import { Sheet } from './Sheet';
import { isMobileNow, useIsMobile } from '../lib/mobile';
import { Icon } from './icons';
import { useGame, useView } from '../game/GameContext';
import type { AmbitionV, StateTab } from '../game/types';
import { ambitionFromContent } from '../lib/content';
import { n0, plural, toneOf } from '../lib/format';
import { Meter, Tip } from './ui';
import { StateFlag } from './Flag';
import { PeaceLetterAlert } from './WarFlows';

export function LeftPanel() {
  const g = useGame();
  const mobile = useIsMobile();
  const [open, setOpen] = useState(() => !isMobileNow());
  const alerts = useAlerts();
  const amb = g.views.ambitions.find((a) => a.status === 'active');
  // phones: one sheet at a time — a panel opening closes this one, and opening this closes the panel
  useEffect(() => {
    if (mobile && g.panel) setOpen(false);
  }, [mobile, g.panel]);
  useEffect(() => {
    if (mobile) setOpen(false);
  }, [mobile]);
  const openIt = () => {
    if (mobile) g.setPanel(null);
    setOpen(true);
  };
  const content = (
    <>
      <AmbitionSection />
      <section className="alerts">
        <h3>Alertas</h3>
        {alerts.length === 0 ? <p className="quiet">Nada exige sua atenção agora.</p> : <ul className="alert-list">{alerts}</ul>}
      </section>
      {g.advancing && <p className="quiet small">Avançando o tempo…</p>}
    </>
  );
  if (!open)
    return mobile ? (
      <button className={`amb-chip ${alerts.length ? 'has-alerts' : ''}`} onClick={openIt} aria-label={`Ambição e alertas: ${alerts.length} alerta(s)`}>
        <span className="amb-chip-title">{amb ? amb.title : 'Declarar ambição'}</span>
        {amb && <span className="amb-chip-pct">{Math.round(amb.progress * 100)}%</span>}
        {alerts.length > 0 && <b className="count">{alerts.length}</b>}
      </button>
    ) : (
      <button className="left-tab" onClick={openIt} aria-label="Abrir painel de ambição e alertas">
        <span>Ambição</span>
        {alerts.length > 0 && <b className="count">{alerts.length}</b>}
      </button>
    );
  if (mobile)
    return (
      <Sheet label="Ambição e alertas" onClose={() => setOpen(false)} className="left-sheet">
        {content}
      </Sheet>
    );
  return (
    <aside className="left panel" aria-label="Ambição e alertas">
      <button className="collapse" onClick={() => setOpen(false)} aria-label="Recolher painel" title="Recolher">
        ‹
      </button>
      {content}
    </aside>
  );
}

function AmbitionSection() {
  const g = useGame();
  const active = g.views.ambitions.find((a) => a.status === 'active');
  const achieved = g.views.ambitions.filter((a) => a.status === 'achieved');
  const [choosing, setChoosing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  if (!active || choosing) return <DeclareAmbition onDone={() => setChoosing(false)} canCancel={!!active} />;
  const a = active;
  const behind = a.progress < a.expected - 0.1;
  return (
    <section className="ambition">
      <h3>Ambição</h3>
      <h2 className="amb-title">{a.title}</h2>
      <Tip
        tip={
          <span className="bd">
            Progresso {Math.round(a.progress * 100)}% · esperado para a data {Math.round(a.expected * 100)}%. Plausibilidade {a.plausibility}/100.
            {a.deadline ? ` Prazo: ${a.deadline}.` : ''}
          </span>
        }
      >
        <span className="amb-progress">
          <Meter value={a.progress * 100} marker={a.expected * 100} tone="gilt" label="Progresso da ambição" />
          <span className={`small ${behind ? 'neg' : ''}`}>
            {Math.round(a.progress * 100)}%{behind ? ' — atrás do esperado' : ''}
          </span>
        </span>
      </Tip>
      <ol className="milestones">
        {a.milestones.map((m, i) => (
          <li key={m.id} className={m.achieved ? 'done' : m.current ? 'current' : 'future'}>
            <span className="ms-dot" aria-label={m.achieved ? 'alcançado' : m.current ? 'marco atual' : 'por vir'}>
              {m.achieved ? '✓' : i + 1}
            </span>
            <div>
              {m.current || m.achieved ? (
                <span className="ms-title">{m.title}</span>
              ) : (
                <button className="ms-title link" onClick={() => setOpen(open === m.id ? null : m.id)} aria-expanded={open === m.id}>
                  {m.title}
                </button>
              )}
              {m.achieved && <span className="ms-date"> — {m.achieved}</span>}
              {(m.current || open === m.id) && !m.achieved && (
                <>
                  <p className="ms-desc">{m.description}</p>
                  {!m.current && m.requires.length > 0 && <p className="small quiet">Depois de: {m.requires.join(', ')}.</p>}
                  <Guide lines={m.guide} />
                  {m.hint && (
                    <p className="ms-hint">
                      <Icon name="tip" /> {m.hint}
                    </p>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ol>
      {a.antagonists.length > 0 && (
        <div className="antagonists">
          <span className="label">Antagonistas</span>
          {a.antagonists.map((x, i) => (
            <button key={i} className="antag" onClick={() => x.state && g.setPanel({ kind: 'state', id: x.state })}>
              {x.state && <StateFlag id={x.state} size={12} />}
              <span>{x.name || x.state}</span>
              {x.attitude && <span className={`att ${toneOf(x.attitude)}`}>{x.attitude}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="row gap">
        <button className="btn small" onClick={() => g.setPanel({ kind: 'advisor' })}>
          Falar com o Conselheiro
        </button>
        <button className="btn small ghost" onClick={() => setChoosing(true)}>
          Trocar ambição
        </button>
      </div>
      {achieved.length > 0 && <p className="quiet small">Alcançada: {achieved.map((x) => x.title).join('; ')}</p>}
    </section>
  );
}

function DeclareAmbition(props: { onDone: () => void; canCancel: boolean }) {
  const g = useGame();
  const me = g.playable.find((p) => p.id === g.views.top.player);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const choose = async (id: string) => {
    const amb = ambitionFromContent(id, g.views.top.player, g.views.top.dateShort);
    if (!amb) return g.toast('Ambição não encontrada no conteúdo.', 'bad');
    const r = await g.act({ type: 'ambition.set', ambition: amb });
    if (r.ok) props.onDone();
  };
  const compile = async () => {
    setSending(true);
    try {
      type Amb = Parameters<typeof g.engine.validateAmbition>[0];
      const context = await g.engine.compileContext(text);
      const ask = async (feedback?: string[]): Promise<Amb> => {
        const { data: j, id } = await g.aiFetch<{ ambition?: { title?: string; milestones?: unknown[] } }>({
          fn: 'director.compile',
          url: '/api/llm/director/compile',
          body: { context, feedback },
          prompt: feedback?.length ? `${text}\n[correção: ${feedback.join('; ')}]` : text,
        });
        g.patchAi(id, { reply: `${j.ambition?.title ?? ''} (${j.ambition?.milestones?.length ?? 0} marcos)` });
        return (j.ambition ?? j) as Amb;
      };
      // the engine compiles the DSL; on error the Director gets the message back once (docs/04 § 2)
      let amb = await ask();
      let v = await g.engine.validateAmbition(amb);
      if (!v.ok) {
        amb = await ask(v.errors);
        v = await g.engine.validateAmbition(amb);
      }
      if (!v.ok) return g.toast(`O Diretor não conseguiu compilar a ambição: ${v.errors[0]}`, 'bad');
      const res = await g.act({ type: 'ambition.set', ambition: amb });
      if (res.ok) props.onDone();
    } catch (e) {
      g.toast(`Falha ao falar com o Diretor: ${(e as Error).message}`, 'bad');
    } finally {
      setSending(false);
    }
  };
  return (
    <section className="ambition declare">
      <h3>Ambição</h3>
      <p className="lede">Toda partida precisa de um roteiro. Declare o que {me?.name ?? 'seu Estado'} quer ser — o mundo vai reagir.</p>
      <ul className="amb-choices">
        {(me?.ambitions ?? []).map((a) => (
          <li key={a.id}>
            <button className="amb-choice" onClick={() => choose(a.id)}>
              <span className="amb-choice-title">{a.title}</span>
              <span className={`tag ${a.historical ? '' : 'alt'}`}>{a.historical ? 'histórica' : 'alternativa'}</span>
              {a.text && <span className="amb-choice-text">{a.text}</span>}
            </button>
          </li>
        ))}
        {(me?.ambitions ?? []).length === 0 && <li className="quiet">Este Estado não tem ambições prontas.</li>}
      </ul>
      <label className="field">
        <span>Escreva sua ambição</span>
        <textarea rows={2} disabled={!g.llm.online || sending} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ex.: uma Sardenha liberal que una a Itália sem guerra contra o Papa" />
      </label>
      {g.llm.online ? (
        <button className="btn small" disabled={!text.trim() || sending} onClick={compile}>
          {sending ? 'O Diretor está compilando…' : 'Enviar ao Diretor'}
        </button>
      ) : (
        <p className="quiet small">Ambições livres exigem o servidor de IA. Escolha uma das prontas acima.</p>
      )}
      {props.canCancel && (
        <button className="btn small ghost" onClick={props.onDone}>
          Manter a ambição atual
        </button>
      )}
    </section>
  );
}

function useAlerts() {
  const g = useGame();
  const v = g.views;
  const attention = useView((e) => e.attention(), []);
  const items: JSX.Element[] = [];
  for (const w of v.wars.filter((w) => w.playerSide)) {
    items.push(
      <li key={`w${w.id}`} className="alert war">
        <button className="link" onClick={() => g.setPanel({ kind: 'war', id: w.id })}>
          <b>{w.name}</b>
          <span className="small">
            Placar {w.myScore > 0 ? '+' : ''}
            {Math.round(w.myScore)} · {plural(w.months, 'mês', 'meses')}
          </span>
        </button>
      </li>,
    );
  }
  // a vassal fighting rebels (or any war) the player is not in yet: help is one tap away (spec 0.4.2 § 1)
  for (const w of v.wars.filter((w) => !w.playerSide && w.myVassal && w.join && !w.join.blocked)) {
    const vassal = [...w.attackers, ...w.defenders].find((x) => x.id === w.myVassal);
    items.push(
      <li key={`v${w.id}`} className="alert war">
        <button className="link" onClick={() => g.setPanel({ kind: 'war', id: w.id })}>
          <b>{w.civil ? `Seu vassalo ${vassal?.name ?? ''} enfrenta rebeldes` : `Seu vassalo ${vassal?.name ?? ''} está em guerra`}</b>
          <span className="small">{w.name} · toque para entrar na guerra ao lado dele</span>
        </button>
      </li>,
    );
  }
  for (const e of v.events) {
    items.push(
      <li key={`e${e.uid}`} className="alert event">
        <button className="link" onClick={() => g.openEvent(e.uid)}>
          <b>{e.title}</b>
          <span className="small">{e.expiresIn > 0 ? `Decidir em ${plural(e.expiresIn, 'mês', 'meses')}` : 'Decidir este mês'}</span>
        </button>
      </li>,
    );
  }
  for (const m of v.incoming) {
    // a peace letter: what accepting and refusing bring, and the way to the table (spec 0.5.0 war-7)
    if (m.peace) {
      items.push(<PeaceLetterAlert key={`m${m.id}`} m={m} />);
      continue;
    }
    items.push(
      <li key={`m${m.id}`} className="alert msg">
        <span>
          <b>{m.fromName}</b>
          <span className="msg-text">{m.text}</span>
          <span className="small quiet">{m.expiresIn > 0 ? `Responder em ${plural(m.expiresIn, 'mês', 'meses')}` : 'Responder este mês'}</span>
        </span>
        <span className="row gap">
          <button className="btn small" onClick={() => g.act({ type: 'diplo.reply', messageId: m.id, accept: true })}>
            Aceitar
          </button>
          <button className="btn small ghost" onClick={() => g.act({ type: 'diplo.reply', messageId: m.id, accept: false })}>
            Recusar
          </button>
        </span>
      </li>,
    );
  }
  for (const c of v.congresses.filter((c) => c.status === 'open')) {
    items.push(
      <li key={`c${c.id}`} className="alert congress">
        <button className="link" onClick={() => g.setPanel({ kind: 'congress', id: c.id })}>
          <b>Congresso de {c.city}</b>
          <span className="small">
            {c.topic} · rodada {c.round}/{c.rounds}
            {c.member ? '' : ' · sem assento'}
          </span>
        </button>
      </li>,
    );
  }
  // what the country asks of you (the Overview's "Pede atenção"): severity color, icon, one line on what to do
  const t = v.top;
  for (const a of attention?.items ?? []) {
    if (a.key === 'war') continue;
    items.push(
      <li key={`a${a.key}`} className={`alert att-${a.tone}`}>
        <button className="link alert-row" onClick={() => g.setPanel({ kind: 'state', id: t.player, tab: a.tab as StateTab })}>
          <span className={`ov-ico ${a.tone === 'bad' ? 'bad' : a.tone === 'warn' ? 'warn' : 'gilt'}`}>
            <Icon name={a.icon} />
          </span>
          <span>
            <b>{a.title}</b>
            <span className="small">{a.text}</span>
          </span>
        </button>
      </li>,
    );
  }
  return items;
}

type GuideLineV = AmbitionV['milestones'][number]['guide'][number];

/** "Como avançar": the milestone condition as a checklist, with where you stand and one-click actions. */
function Guide({ lines }: { lines: GuideLineV[] }) {
  const g = useGame();
  const [done, setDone] = useState<Record<string, string>>({});
  if (!lines.length) return null;
  const run = async (key: string, a: GuideLineV['actions'][number]) => {
    if (a.open?.kind === 'audience') return g.openAudience(a.open.target);
    if (a.open?.kind === 'state') return g.setPanel({ kind: 'state', id: a.open.id, tab: a.open.tab as StateTab | undefined, target: a.open.target });
    if (!a.action) return;
    const r = await g.act(a.action);
    setDone((d) => ({ ...d, [key]: r.text }));
  };
  const item = (l: GuideLineV, k: string) => (
    <li key={k} className={l.ok ? 'ok' : ''}>
      <div className="gl-head">
        <Icon name={l.ok ? 'done' : l.icon} className={l.ok ? 'pos' : ''} />
        <span>{l.text}</span>
        {l.progress && <span className="gl-prog small quiet">{l.need ? `${Math.min(100, Math.round(((l.have ?? 0) / l.need) * 100))}%` : l.progress}</span>}
      </div>
      {l.need !== undefined && !l.ok && (
        <div className="gl-bar">
          <Meter value={Math.min(100, ((l.have ?? 0) / l.need) * 100)} tone="gilt" label={l.text} />
          <span className="small quiet">{l.progress}</span>
        </div>
      )}
      {l.any && <ul className="guide any">{l.any.map((x, i) => item(x, `${k}.${i}`))}</ul>}
      {l.actions.length > 0 && (
        <div className="gl-actions">
          {l.actions.map((a, i) => {
            const key = `${k}:${i}`;
            return (
              <button key={key} className={`btn tiny ${a.action ? '' : 'ghost'}`} onClick={() => run(key, a)} title={a.odds}>
                {done[key] ?? a.label}
                {a.odds && !done[key] && <span className="quiet"> · {a.odds}</span>}
              </button>
            );
          })}
        </div>
      )}
    </li>
  );
  return (
    <div className="guide-box">
      <span className="label">
        <Icon name="target" /> Como avançar
      </span>
      <ul className="guide">{lines.map((l, i) => item(l, String(i)))}</ul>
    </div>
  );
}
