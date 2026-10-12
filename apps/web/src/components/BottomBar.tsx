// The phone's bottom bar (spec 0.5.0 ui-barra): the advance button fixed on the right (1/5, only ▶; hold for the long
// advances), the other 4/5 scroll — Alertas and Conselheiro first, then what the moment asks by urgency, then
// Diplomacia, Diário and Mais. The "Mais" sheet holds the advances with where each stops, the AI line, the saves and
// the state search (ui-5, ui-9, ui-10, ui-12).
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, BookOpen, Coins, Ellipsis, FlaskConical, Hand, Landmark, MessageCircle, Play, Search, Square, Swords, Users } from 'lucide-react';
import { useGame, useView } from '../game/GameContext';
import { ADVANCE_NOTES } from '../lib/advance';
import { useAlerts } from './AlertsSheet';
import { useMonthConversations } from './Audiences';
import { CountryStrip } from './TopBar';
import { Sheet } from './Sheet';
import { StateSearch } from './StateSearch';
import { AiLine, SaveLine } from './Session';

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

interface Item {
  id: string;
  label: string;
  icon: ReactNode;
  badge?: string;
  tone?: 'bad' | 'gilt';
  ctx?: boolean;
  on?: boolean;
  run: () => void;
}

export function BottomBar() {
  const g = useGame();
  const t = g.views.top;
  const alerts = useAlerts();
  const month = useMonthConversations();
  const research = useView((e) => e.research(), []);
  const [pop, setPop] = useState(false);
  const hold = useRef(0);
  const held = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  // the row starts over every month (Alertas and Administração always under the thumb)
  useEffect(() => {
    scroller.current?.scrollTo({ left: 0 });
  }, [t.turn]);
  const wars = g.views.wars.filter((w) => w.playerSide);
  const congress = g.views.congresses.find((c) => c.status === 'open' && c.member) ?? g.views.congresses.find((c) => c.status === 'open');
  const toChoose = !!research?.branches.some((b) => (!b.current && b.options.length > 0) || (b.next && !b.next.queued && !b.next.automatic && b.next.why.startsWith('pedida')));
  const net = Math.round(t.monthlyNet);
  const adminOn = g.panel?.kind === 'state' && g.panel.id === t.player && g.panel.tab === 'characters';
  const items: Item[] = [
    { id: 'alerts', label: 'Alertas', icon: <Bell aria-hidden />, badge: alerts.count ? String(alerts.count) : undefined, tone: alerts.urgent.length || wars.length ? 'bad' : 'gilt', on: g.sheet === 'alerts', run: () => g.setSheet(g.sheet === 'alerts' ? null : 'alerts') },
    // spec 0.12.0 ses-1: the advisor became the Administração tab, with the Session at its top
    { id: 'admin', label: 'Administração', icon: <MessageCircle aria-hidden />, on: adminOn, run: () => g.setPanel(adminOn ? null : { kind: 'state', id: t.player, tab: 'characters' }) },
  ];
  // what the moment asks, by urgency
  if (wars.length) {
    const w = wars[0];
    const sc = Math.round(w.myScore);
    items.push({ id: 'war', label: 'Guerra', icon: <Swords aria-hidden />, badge: `${sc > 0 ? '+' : sc < 0 ? '−' : ''}${Math.abs(sc)}`, tone: sc < 0 ? 'bad' : 'gilt', ctx: true, run: () => g.setPanel({ kind: 'war', id: w.id }) });
  }
  // spec 0.15.0 ali-2: treaty partners not yet called into a war of ours, who would come
  const callable = wars.map((w) => ({ w, n: w.flow.calls.filter((c) => c.state === 'open' && c.will.joins).length })).find((x) => x.n > 0);
  if (callable) items.push({ id: 'allies', label: 'Aliados', icon: <Users aria-hidden />, badge: String(callable.n), tone: 'gilt', ctx: true, run: () => g.setPanel({ kind: 'war', id: callable.w.id, tab: 'sides' }) });
  if (t.enemyMobilized && wars.length) items.push({ id: 'mobilize', label: 'Mobilizar', icon: <Users aria-hidden />, badge: '!', tone: 'bad', ctx: true, run: () => g.setPanel({ kind: 'war', id: wars[0].id }) });
  if (congress) items.push({ id: 'congress', label: 'Congresso', icon: <Landmark aria-hidden />, badge: `${congress.round}/${congress.rounds}`, tone: 'gilt', ctx: true, run: () => g.setPanel({ kind: 'congress', id: congress.id }) });
  if (month.talks) items.push({ id: 'audiences', label: 'Audiências', icon: <Hand aria-hidden />, badge: String(month.talks), tone: 'gilt', ctx: true, on: g.sheet === 'audiences', run: () => g.setSheet('audiences') });
  if (toChoose) items.push({ id: 'research', label: 'Pesquisa', icon: <FlaskConical aria-hidden />, badge: '!', tone: 'gilt', ctx: true, run: () => g.setPanel({ kind: 'state', id: t.player, tab: 'research' }) });
  if (net < 0) items.push({ id: 'budget', label: 'Orçamento', icon: <Coins aria-hidden />, badge: `−${Math.abs(net)}`, tone: 'bad', ctx: true, run: () => g.setPanel({ kind: 'state', id: t.player, tab: 'economy' }) });
  items.push(
    { id: 'diplomacy', label: 'Diplomacia', icon: <Search aria-hidden />, run: () => g.setPanel({ kind: 'state', id: t.player, tab: 'diplomacy' }) },
    { id: 'diary', label: 'Diário', icon: <BookOpen aria-hidden />, on: g.overlay === 'diary', run: () => g.openDiary() },
    { id: 'more', label: 'Mais', icon: <Ellipsis aria-hidden />, on: g.sheet === 'more', run: () => g.setSheet(g.sheet === 'more' ? null : 'more') },
  );
  const next = MONTHS[t.dateShort.month % 12];
  const blocking = !!g.blockingEvent;
  const turn = () => {
    if (held.current) return;
    if (g.blockingEvent) return g.openEvent(g.blockingEvent);
    void g.advance('turn');
  };
  return (
    <>
      {pop && (
        <div className="bb-menu-back" onPointerDown={() => setPop(false)}>
          <div className="adv-pop" role="menu" onPointerDown={(e) => e.stopPropagation()}>
            <button role="menuitem" disabled={g.advancing} onClick={() => (setPop(false), turn())}>
              <b>Avançar 1 mês</b>
              <span>vai para {next}</span>
            </button>
            <button role="menuitem" disabled={g.advancing} onClick={() => (setPop(false), void g.advance('until'))}>
              <b>Até algo acontecer</b>
              <span>{ADVANCE_NOTES.until}</span>
            </button>
            <button role="menuitem" disabled={g.advancing} onClick={() => (setPop(false), void g.advance('year'))}>
              <b>12 meses</b>
              <span>{ADVANCE_NOTES.year}</span>
            </button>
          </div>
        </div>
      )}
      <div className="bottom-dock">
        <CountryStrip />
        <nav className="bottombar sbar" aria-label="Barra de baixo">
          <div className="sbar-scroll" ref={scroller}>
            {items.map((i) => (
              <button key={i.id} className={`sbar-item ${i.ctx ? 'ctx' : ''} ${i.on ? 'on' : ''}`} onClick={i.run} aria-pressed={i.on} data-item={i.id} aria-label={i.badge ? `${i.label} (${i.badge})` : i.label}>
                {i.badge && <span className={`badge ${i.tone === 'gilt' ? 'gilt' : ''}`}>{i.badge}</span>}
                {i.icon}
                <span>{i.label}</span>
              </button>
            ))}
          </div>
          {g.advancing ? (
            <button className="bb-play bb-turn working" onClick={g.stopAdvance} aria-label="Parar o avanço">
              <Square aria-hidden />
              <span className="sr-only">Parar</span>
            </button>
          ) : (
            <button
              className={`bb-play bb-turn ${blocking ? 'blocked' : ''}`}
              onPointerDown={() => {
                held.current = false;
                hold.current = window.setTimeout(() => {
                  held.current = true;
                  if (navigator.vibrate) navigator.vibrate(12);
                  setPop(true);
                }, 450);
              }}
              onPointerUp={() => clearTimeout(hold.current)}
              onPointerLeave={() => clearTimeout(hold.current)}
              onContextMenu={(e) => e.preventDefault()}
              onClick={turn}
              aria-label={blocking ? 'Fim do turno: um evento pede decisão' : `Fim do turno: avançar para ${next}`}
              title="Toque para avançar um mês; segure para os avanços longos"
            >
              {blocking ? <b className="bb-bang">!</b> : <Play aria-hidden />}
            </button>
          )}
        </nav>
      </div>
    </>
  );
}

/** "Mais": search, Diário and the month's audiences, the advances with where each stops, AI, saves, the rest */
export function MoreSheet() {
  const g = useGame();
  const month = useMonthConversations();
  if (g.sheet !== 'more') return null;
  const close = () => g.setSheet(null);
  return (
    <Sheet label="Mais" onClose={close} className="more-sheet" rememberAs="more">
      <div className="more-menu">
        <StateSearch />
        <div className="row gap wrap">
          <button className="btn small ghost" onClick={() => (close(), g.openDiary())}>
            <BookOpen size="1em" aria-hidden /> Diário
          </button>
          <button className="btn small ghost" onClick={() => g.setSheet('audiences')}>
            <MessageCircle size="1em" aria-hidden /> Audiências do mês{month.count ? ` · ${month.count}` : ''}
          </button>
        </div>
        <ul className="more-adv">
          <li>
            <button className="btn small" disabled={g.advancing} onClick={() => (close(), void g.advance('turn'))}>
              Avançar 1 mês
            </button>
          </li>
          <li>
            <button className="btn small" disabled={g.advancing} onClick={() => (close(), void g.advance('until'))}>
              Avançar até algo acontecer
            </button>
            <span className="small quiet">{ADVANCE_NOTES.until}</span>
          </li>
          <li>
            <button className="btn small" disabled={g.advancing} onClick={() => (close(), void g.advance('year'))}>
              Avançar 12 meses
            </button>
            <span className="small quiet">{ADVANCE_NOTES.year}</span>
          </li>
        </ul>
        <hr />
        <AiLine />
        <hr />
        <SaveLine />
        <hr />
        <div className="row gap wrap">
          <button className="link small" onClick={() => g.setPanel({ kind: 'powers' })}>
            Rankings
          </button>
          <button className="link small" onClick={() => g.setPanel({ kind: 'editor' })}>
            Intervenção
          </button>
          <button className="link small" onClick={() => (close(), g.setOverlay('settings'))}>
            Configurações
          </button>
          <button className="link small" onClick={() => void g.save()}>
            Salvar
          </button>
          <button className="link small" onClick={() => void g.exportFile()}>
            Exportar arquivo
          </button>
          <button className="link small" onClick={() => g.setConfirmExit(true)}>
            Voltar ao menu
          </button>
        </div>
      </div>
    </Sheet>
  );
}
