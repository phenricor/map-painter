// Alerts out of the ambition (spec 0.5.0 ui-alertas): their own sheet (phones) or pop-over under the bell (desktop),
// grouped in Decidir (by deadline), Guerra and Avisos; notices can be dismissed. The urgent strip under the top bar
// shows what is due within a month, or a war just declared, one item at a time with "+N".
//
// Other screens add rows with useAlerts(): each row says its group, its deadline (months, for the order and the
// strip) and renders its own <li className="alert …">.
import type { ReactNode } from 'react';
import { Bell, Clock } from 'lucide-react';
import { useGame, useView } from '../game/GameContext';
import type { StateTab } from '../game/types';
import { Icon } from './icons';
import { Sheet } from './Sheet';
import { plural } from '../lib/format';
import { useIsMobile } from '../lib/mobile';
import { convHeadline, openConversations } from '../game/conversations';
import { AgentsCard, IncomingCard } from './IncomingCard';
import { PeaceLetterAlert } from './WarFlows';

export type AlertGroup = 'decide' | 'war' | 'notice';
export interface AlertRow {
  key: string;
  group: AlertGroup;
  /** months left to decide (Decidir is ordered by it; ≤ 1 goes to the urgent strip) */
  due?: number;
  /** a war just declared: urgent too */
  urgent?: boolean;
  /** what the urgent strip says */
  title: string;
  sub?: string;
  el: ReactNode;
}

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
/** the month a deadline falls in ("setembro"), from today and the months left */
export function dueMonth(date: { month: number }, months: number): string {
  return MONTHS[(date.month - 1 + Math.max(0, months)) % 12];
}

export function useAlerts(): { rows: AlertRow[]; decide: AlertRow[]; war: AlertRow[]; notice: AlertRow[]; urgent: AlertRow[]; count: number } {
  const g = useGame();
  const v = g.views;
  const attention = useView((e) => e.attention(), []);
  const agents = useView((e) => e.agents(), []);
  const immersion = useView((e) => e.immersionAlerts(), []);
  const rows: AlertRow[] = [];
  const when = (m: number) => dueMonth(v.top.dateShort, m);
  for (const w of v.wars.filter((w) => w.playerSide)) {
    const score = `Placar ${w.myScore > 0 ? '+' : ''}${Math.round(w.myScore)} · ${plural(w.months, 'mês', 'meses')}`;
    rows.push({
      key: `w${w.id}`,
      group: 'war',
      urgent: w.months <= 1,
      title: w.months <= 1 ? `Guerra declarada: ${w.name}` : w.name,
      sub: score,
      el: (
        <li key={`w${w.id}`} className="alert war">
          <button className="link alert-row" onClick={() => g.setPanel({ kind: 'war', id: w.id })}>
            <span className="ov-ico bad">
              <Icon name="war" />
            </span>
            <span>
              <b>{w.name}</b>
              <span className="small">{score}</span>
            </span>
          </button>
        </li>
      ),
    });
  }
  // a vassal fighting rebels (or any war) the player is not in yet: help is one tap away (spec 0.4.2 § 1)
  for (const w of v.wars.filter((w) => !w.playerSide && w.myVassal && w.join && !w.join.blocked)) {
    const vassal = [...w.attackers, ...w.defenders].find((x) => x.id === w.myVassal);
    const title = w.civil ? `Seu vassalo ${vassal?.name ?? ''} enfrenta rebeldes` : `Seu vassalo ${vassal?.name ?? ''} está em guerra`;
    rows.push({
      key: `v${w.id}`,
      group: 'war',
      title,
      el: (
        <li key={`v${w.id}`} className="alert war">
          <button className="link alert-row" onClick={() => g.setPanel({ kind: 'war', id: w.id })}>
            <span className="ov-ico bad">
              <Icon name="war" />
            </span>
            <span>
              <b>{title}</b>
              <span className="small">{w.name} · toque para entrar na guerra ao lado dele</span>
            </span>
          </button>
        </li>
      ),
    });
  }
  for (const e of v.events) {
    const put = g.isPostponed(e.uid);
    const sub = `${put ? 'Você adiou · ' : ''}${e.expiresIn > 0 ? `decidir até ${when(e.expiresIn)}` : 'decidir este mês'}`;
    rows.push({
      key: `e${e.uid}`,
      group: 'decide',
      due: e.expiresIn,
      title: e.expiresIn > 0 ? `Decida até ${when(e.expiresIn)}` : 'Decida este mês',
      sub: e.title,
      el: (
        <li key={`e${e.uid}`} className="alert event">
          <button className="link alert-row" onClick={() => g.openEvent(e.uid)}>
            <span className={`ov-ico ${e.expiresIn <= 1 ? 'bad' : 'gilt'}`}>
              <Clock size="1.1em" aria-hidden />
            </span>
            <span>
              <b>{e.title}</b>
              <span className={`small ${e.expiresIn <= 1 ? 'neg' : ''}`}>{sub}</span>
            </span>
          </button>
        </li>
      ),
    });
  }
  // letters from other courts: the full card (gains and losses, counter-offer, a peace letter's terms) — spec 0.5.0 § 2
  for (const m of v.incoming) {
    rows.push({
      key: `m${m.id}`,
      group: m.peace ? 'war' : 'decide',
      due: m.expiresIn,
      title: m.expiresIn > 0 ? `Responda até ${when(m.expiresIn)}` : 'Responda este mês',
      sub: `${m.fromName}: ${m.text}`,
      el: m.peace ? <PeaceLetterAlert key={`m${m.id}`} m={m} /> : <IncomingCard key={`m${m.id}`} m={m} />,
    });
  }
  // foreign agents funding a movement at home
  for (const ag of agents ?? []) {
    rows.push({
      key: `ag${ag.id}`,
      group: 'war',
      title: `Agentes de ${ag.byName} financiam ${ag.movementName}`,
      el: <AgentsCard key={`ag${ag.id}`} a={ag} />,
    });
  }
  // spec 0.16.0 jor-5 / pet-1: the yearly edition, and the petitions that ask for an answer
  for (const a of immersion ?? []) {
    rows.push({
      key: `im${a.kind}${a.id}`,
      group: a.kind === 'petition' ? 'decide' : 'notice',
      due: a.months,
      title: a.title,
      sub: a.sub,
      el: (
        <li key={`im${a.kind}${a.id}`} className={`alert ${a.kind === 'petition' ? 'event' : 'news'}`}>
          <button className="link alert-row" onClick={() => g.openDiary(a.kind === 'petition' ? 'letters' : 'press')}>
            <span className="ov-ico gilt">
              <Icon name={a.kind === 'petition' ? 'people' : 'news'} />
            </span>
            <span>
              <b>{a.title}</b>
              <span className="small">{a.sub}</span>
            </span>
          </button>
        </li>
      ),
    });
  }
  for (const c of v.congresses.filter((c) => c.status === 'open')) {
    rows.push({
      key: `c${c.id}`,
      group: 'decide',
      due: Math.max(0, c.rounds - c.round),
      title: `Congresso de ${c.city}`,
      sub: `rodada ${c.round}/${c.rounds}`,
      el: (
        <li key={`c${c.id}`} className="alert congress">
          <button className="link alert-row" onClick={() => g.setPanel({ kind: 'congress', id: c.id })}>
            <span className="ov-ico gilt">
              <Icon name="congress" />
            </span>
            <span>
              <b>Congresso de {c.city}</b>
              <span className="small">
                {c.topic} · rodada {c.round}/{c.rounds}
                {c.member ? '' : ' · sem assento'}
              </span>
            </span>
          </button>
        </li>
      ),
    });
  }
  // an answer that arrived with the conversation closed (ui-audiencias), in the period's voice
  for (const c of openConversations(g.conv.all()).filter((c) => c.unread && c.kind !== 'advisor')) {
    const h = convHeadline(c);
    rows.push({
      key: `conv${c.id}`,
      group: 'decide',
      title: h.title,
      sub: h.sub,
      el: (
        <li key={`conv${c.id}`} className="alert event">
          <button className="link alert-row" onClick={() => (c.kind === 'diplomatic' && c.target ? g.openAudience(c.target) : c.with && g.openInternal({ with: c.with }))}>
            <span className="ov-ico gilt">
              <Icon name="audience" />
            </span>
            <span>
              <b>{h.title}</b>
              <span className="small">{h.sub} · até o fim do mês</span>
            </span>
          </button>
        </li>
      ),
    });
  }
  // what the country asks of you (the Overview's "Pede atenção"): a demand or a promise has a deadline (Decidir);
  // the rest are notices that can be dismissed
  const t = v.top;
  for (const a of attention?.items ?? []) {
    if (a.key === 'war') continue;
    const decide = a.key === 'demand' || a.key === 'cabinet' || a.key.startsWith('promise:');
    const dkey = `${a.key}|${a.title}`;
    if (!decide && g.dismissed.has(dkey)) continue;
    const months = decide && a.value && /^\d+ m$/.test(a.value) ? Number(a.value.split(' ')[0]) : undefined;
    rows.push({
      key: `a${a.key}`,
      group: decide ? 'decide' : 'notice',
      due: decide ? (months ?? (a.key === 'cabinet' ? 0 : 12)) : undefined,
      title: a.title,
      sub: a.text,
      el: (
        <li key={`a${a.key}`} className={`alert att-${a.tone}`}>
          <button className="link alert-row" onClick={() => g.setPanel({ kind: 'state', id: t.player, tab: a.tab as StateTab })}>
            <span className={`ov-ico ${a.tone === 'bad' ? 'bad' : a.tone === 'warn' ? 'warn' : 'gilt'}`}>
              <Icon name={a.icon} />
            </span>
            <span>
              <b>{a.title}</b>
              <span className="small">
                {a.text}
                {months !== undefined ? ` · prazo em ${plural(months, 'mês', 'meses')}` : ''}
              </span>
            </span>
          </button>
          {!decide && (
            <button className="link small alert-dismiss" onClick={() => g.dismiss(dkey)} aria-label={`Dispensar: ${a.title}`}>
              Dispensar
            </button>
          )}
        </li>
      ),
    });
  }
  const decide = rows.filter((r) => r.group === 'decide').sort((a, b) => (a.due ?? 99) - (b.due ?? 99));
  const war = rows.filter((r) => r.group === 'war');
  const notice = rows.filter((r) => r.group === 'notice');
  const urgent = [...decide.filter((r) => r.due !== undefined && r.due <= 1), ...war.filter((r) => r.urgent)];
  return { rows, decide, war, notice, urgent, count: rows.length };
}

function Group(props: { title: string; rows: AlertRow[]; empty: string }) {
  return (
    <>
      <p className="mini-h">{props.title}</p>
      {props.rows.length ? <ul className="alert-list">{props.rows.map((r) => r.el)}</ul> : <p className="small quiet">{props.empty}</p>}
    </>
  );
}

export function AlertsBody() {
  const a = useAlerts();
  return (
    <section className="alerts alerts-sheet">
      <div className="row between">
        <h3 className="serif alerts-title">Alertas</h3>
        <span className="small quiet">{a.count}</span>
      </div>
      <Group title="Decidir" rows={a.decide} empty="Nada com prazo agora." />
      <Group title="Guerra" rows={a.war} empty="Em paz." />
      <Group title="Avisos" rows={a.notice} empty="Nenhum aviso." />
    </section>
  );
}

/** phones: a sheet; desktop: a pop-over under the bell of the top bar */
export function AlertsSheet() {
  const g = useGame();
  const mobile = useIsMobile();
  if (g.sheet !== 'alerts') return null;
  if (mobile)
    return (
      <Sheet label="Alertas" onClose={() => g.setSheet(null)} className="alerts-sheet-wrap" rememberAs="alerts">
        <AlertsBody />
      </Sheet>
    );
  return (
    <aside className="pop-panel alerts-pop panel" aria-label="Alertas">
      <button className="x panel-x" onClick={() => g.setSheet(null)} aria-label="Fechar alertas">
        ×
      </button>
      <div className="panel-scroll">
        <AlertsBody />
      </div>
    </aside>
  );
}

/** the bell of the desktop top bar */
export function AlertsBell() {
  const g = useGame();
  const a = useAlerts();
  const hot = a.urgent.length > 0;
  return (
    <button className={`chip bell-chip ${hot ? 'hot' : ''}`} onClick={() => g.setSheet(g.sheet === 'alerts' ? null : 'alerts')} aria-label={`Alertas: ${a.count}`} aria-pressed={g.sheet === 'alerts'} title="Alertas">
      <Bell size="1.1em" aria-hidden /> {a.count > 0 && <b className={`bell-n ${hot ? '' : 'gilt'}`}>{a.count}</b>}
    </button>
  );
}

/** the strip under the top bar: what is due within a month, or a war just declared (one item, "+N") */
export function UrgentStrip() {
  const g = useGame();
  const a = useAlerts();
  const first = a.urgent[0];
  if (!first || g.sheet === 'alerts') return null;
  return (
    <button className="urgent-strip" onClick={() => g.setSheet('alerts')} aria-label={`Urgente: ${first.title}. Abrir os alertas.`}>
      <span className="ov-ico bad">
        <Clock size="1.1em" aria-hidden />
      </span>
      <span className="urgent-t">
        <b>{first.title}</b>
        {first.sub && <span>{first.sub}</span>}
      </span>
      {a.urgent.length > 1 && <span className="urgent-more">+{a.urgent.length - 1}</span>}
    </button>
  );
}
