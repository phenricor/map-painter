// "Audiências de <mês>" (spec 0.5.0 ui-audiencias): diplomatic audiences, internal audiences and the Advisor, open
// until the end of the month and then read-only in the Diary; the end of turn asks before closing them.
import { useState } from 'react';
import { Hourglass, MessageCircle, Landmark, ScrollText } from 'lucide-react';
import { useGame } from '../game/GameContext';
import { convHeadline, linesOf, openConversations, type Conversation } from '../game/conversations';
import { Sheet } from './Sheet';
import { Modal } from './ui';
import { StateFlag } from './Flag';
import { useIsMobile } from '../lib/mobile';

function monthOf(date: string): string {
  return date.split(' ')[0];
}

export function useMonthConversations() {
  const g = useGame();
  void g.convRev;
  const all = g.conv.all();
  const turn = g.views.top.turn;
  const open = openConversations(all);
  const closed = all.filter((c) => c.status === 'closed' && c.turn === turn).sort((a, b) => b.at - a.at);
  return { open, closed, count: open.length + closed.length, talks: open.filter((c) => c.kind !== 'advisor').length };
}

export function resume(g: ReturnType<typeof useGame>, c: Conversation) {
  if (c.kind === 'diplomatic' && c.target) g.openAudience(c.target);
  else if (c.kind === 'internal' && c.with) g.openInternal({ with: c.with });
  else g.setSheet('session');
}

function Row({ c }: { c: Conversation }) {
  const g = useGame();
  const h = convHeadline(c);
  const Ico = c.awaiting ? Hourglass : c.kind === 'internal' ? Landmark : MessageCircle;
  return (
    <li className={`alert ${h.reply ? 'event' : ''}`}>
      <div className="alert-row">
        <span className={`ov-ico ${h.reply ? 'gilt' : ''}`}>
          <Ico size="1.1em" aria-hidden />
        </span>
        <span>
          <b>
            {c.target && <StateFlag id={c.target} size={12} />} {h.title}
          </b>
          <span className="small">{h.sub}</span>
        </span>
      </div>
      {!c.awaiting && (
        <div className="row gap conv-act">
          <button className={`btn small ${h.reply ? 'primary' : c.kind === 'advisor' ? 'ghost' : ''}`} onClick={() => (g.setSheet(null), resume(g, c))}>
            Retomar
          </button>
        </div>
      )}
    </li>
  );
}

export function AudiencesBody() {
  const g = useGame();
  const m = useMonthConversations();
  return (
    <section className="audiences-list">
      <h3 className="serif alerts-title">Audiências de {monthOf(g.views.top.date)}</h3>
      <p className="small">Diplomáticas, internas e a Sessão de governo.</p>
      <p className="small quiet">Abertas até o fim do mês. Depois, ficam no Diário.</p>
      {m.open.length ? (
        <ul className="alert-list">
          {m.open.map((c) => (
            <Row key={c.id} c={c} />
          ))}
        </ul>
      ) : (
        <p className="small quiet">Nenhuma conversa aberta. Peça audiência pelo mapa (toque longo num país) ou pelo painel de um Estado.</p>
      )}
      {m.closed.length > 0 && (
        <>
          <p className="mini-h">Encerradas este mês</p>
          <ul className="alert-list">
            {m.closed.map((c) => (
              <li key={c.id} className="alert">
                <div className="alert-row">
                  <span className="ov-ico">
                    <ScrollText size="1.1em" aria-hidden />
                  </span>
                  <span>
                    <b>
                      {c.target && <StateFlag id={c.target} size={12} />} {c.who} · {c.outcome}
                    </b>
                    <span className="small">
                      {c.where} ·{' '}
                      <button className="link small" onClick={() => (g.setSheet(null), g.openDiary('audiences'))}>
                        Ler no Diário
                      </button>
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

export function AudiencesSheet() {
  const g = useGame();
  const mobile = useIsMobile();
  if (g.sheet !== 'audiences') return null;
  if (mobile)
    return (
      <Sheet label="Audiências do mês" onClose={() => g.setSheet(null)} rememberAs="audiences">
        <AudiencesBody />
      </Sheet>
    );
  return (
    <aside className="pop-panel alerts-pop panel" aria-label="Audiências do mês">
      <button className="x panel-x" onClick={() => g.setSheet(null)} aria-label="Fechar">
        ×
      </button>
      <div className="panel-scroll">
        <AudiencesBody />
      </div>
    </aside>
  );
}

/** in the Diplomacy tab: the month's list, when there is one */
export function AudiencesLink() {
  const g = useGame();
  const m = useMonthConversations();
  if (!m.count) return null;
  return (
    <button className="btn small ghost aud-link" onClick={() => g.setSheet('audiences')}>
      <MessageCircle size="1.1em" aria-hidden /> Audiências de {monthOf(g.views.top.date)} · {m.count}
    </button>
  );
}

/** "Encerrar <mês>?" before the end of turn closes open audiences */
export function EndTurnConfirm() {
  const g = useGame();
  if (!g.confirmAdvance) return null;
  const open = openConversations(g.conv.all()).filter((c) => c.kind !== 'advisor');
  const month = monthOf(g.views.top.date);
  const names = open.map((c) => {
    const h = convHeadline(c);
    return (
      <b key={c.id}>
        {c.where}
        {h.reply ? <span className="quiet"> ({c.who} aguarda sua réplica)</span> : null}
      </b>
    );
  });
  return (
    <Modal title={`Encerrar ${month}?`} onClose={() => g.resolveAdvance(false)} className="end-confirm">
      <div className="box warn">
        <span className="small">
          {open.length > 1 ? `${open.length === 2 ? 'Duas' : open.length} audiências terminam sem acordo: ` : 'Uma audiência termina sem acordo: '}
          {names.map((n, i) => (
            <span key={i}>
              {i > 0 ? (i === names.length - 1 ? ' e ' : ', ') : ''}
              {n}
            </span>
          ))}
          . As conversas ficam no Diário.
        </span>
        <div className="row gap">
          <button className="btn small primary" onClick={() => g.resolveAdvance(true)}>
            Encerrar o mês
          </button>
          <button
            className="link small"
            onClick={() => {
              g.resolveAdvance(false);
              g.setSheet('audiences');
            }}
          >
            Voltar às audiências
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** the Diary's tab: past conversations, read only */
export function AudiencesDiary() {
  const g = useGame();
  void g.convRev;
  const past = g.conv
    .all()
    .filter((c) => c.status !== 'open' && linesOf(c).length)
    .sort((a, b) => b.turn - a.turn || b.at - a.at);
  const [open, setOpen] = useState<string | null>(past[0]?.id ?? null);
  if (!past.length) return <p className="quiet">Nenhuma audiência encerrada ainda. As conversas de cada mês chegam aqui quando o mês vira.</p>;
  const months = [...new Set(past.map((c) => c.date))];
  return (
    <div className="aud-diary">
      {months.map((d) => (
        <section key={d}>
          <h3>{d}</h3>
          <ul className="plain">
            {past
              .filter((c) => c.date === d)
              .map((c) => (
                <li key={c.id} className="aud-past">
                  <button className="link" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
                    {c.target && <StateFlag id={c.target} size={12} />} <b>{c.kind === 'advisor' ? 'Sessão de governo' : `${c.who}, ${c.where}`}</b> <span className="small quiet">· {c.outcome ?? 'encerrada'}</span>
                  </button>
                  {open === c.id && (
                    <ol className="aud-transcript">
                      {linesOf(c).map((l, i) => (
                        <li key={i} className={`msg ${l.who}`}>
                          {l.text}
                        </li>
                      ))}
                    </ol>
                  )}
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
