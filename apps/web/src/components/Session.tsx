// Session pieces of spec 0.5.0 § 7: the AI line with "Reconectar" (ui-9), "Salvo há X min" with the rotating
// autosaves and "Recarregar o último" (ui-10), the confirmation of "Voltar ao menu", the lost-state box (ui-8) and the
// 1914 screen (ui-7).
import { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save } from 'lucide-react';
import { useGame, useView } from '../game/GameContext';
import { Modal } from './ui';
import { MiniMap } from './visual';
import { content } from '../lib/content';
import { StateSearch } from './StateSearch';

function agoMin(at?: number): string {
  if (!at) return '';
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (m < 1) return 'agora há pouco';
  if (m < 60) return `há ${m} min`;
  const h = Math.round(m / 60);
  return `há ${h} h`;
}

/** re-render every minute ("Salvo há X min") */
function useMinuteTick(): void {
  const [, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);
}

export function AiLine() {
  const g = useGame();
  const [busy, setBusy] = useState(false);
  const off = g.llm.checked && !g.llm.online;
  const go = async () => {
    setBusy(true);
    await g.reconnect();
    setBusy(false);
  };
  return (
    <div className="row between session-line">
      <span className="small">
        <span className={off || g.llmDown ? 'neg' : 'pos'}>●</span> {off ? 'IA offline · usando eventos de reserva' : g.llmDown ? 'A IA falhou duas vezes seguidas · eventos de reserva' : g.llm.checked ? 'IA conectada' : 'Verificando a IA…'}
      </span>
      {(off || g.llmDown) && (
        <button className="btn tiny reconnect" onClick={() => void go()} disabled={busy}>
          <RefreshCw size="1em" aria-hidden /> {busy ? 'Reconectando…' : 'Reconectar'}
        </button>
      )}
    </div>
  );
}

type SaveRow = Awaited<ReturnType<ReturnType<typeof useGame>['campaignSaves']>>[number];

export function SaveLine() {
  const g = useGame();
  useMinuteTick();
  const [saves, setSaves] = useState<SaveRow[] | null>(null);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    let live = true;
    g.campaignSaves()
      .then((x) => live && setSaves(x))
      .catch(() => live && setSaves([]));
    return () => {
      live = false;
    };
  }, [g.saveStatus.at]);
  const s = g.saveStatus;
  const lastAt = s.at ?? (saves?.[0] ? new Date(saves[0].updatedAt).getTime() : undefined);
  const lastDate = s.date ?? saves?.[0]?.date;
  const autos = (saves ?? []).filter((x) => x.kind === 'auto');
  const latest = saves?.[0];
  return (
    <div className="save-line">
      {s.failed && (
        <div className="box warn">
          <span className="small">
            <b>Não foi possível salvar.</b> {s.failed} Sua partida segue aberta; tente de novo ou exporte.
          </span>
          <div className="row gap">
            <button className="btn small" onClick={() => void g.save()}>
              Tentar de novo
            </button>
            <button className="link small" onClick={() => void g.exportFile()}>
              Exportar
            </button>
          </div>
        </div>
      )}
      <div className="row between session-line">
        <span className="small">
          <Save size="1em" aria-hidden /> {lastAt ? `Salvo ${agoMin(lastAt)}${lastDate ? ` (${lastDate})` : ''}${s.where === 'browser' ? ', no navegador' : ''}` : 'Ainda não salvo nesta sessão'}
        </span>
        {latest && g.saveStatus.where !== 'browser' && (
          <button className="btn tiny ghost" onClick={() => setAsk(true)}>
            Recarregar o último
          </button>
        )}
      </div>
      {autos.length > 0 && <span className="small quiet">Salvamentos automáticos: {autos.map((a) => a.date).join(' · ')}</span>}
      {ask && latest && (
        <div className="box">
          <span className="small">
            <b>Recarregar {latest.date}?</b> O que aconteceu depois desse salvamento se perde.
          </span>
          <div className="row gap">
            <button className="btn small primary" onClick={() => g.reload(latest.id)}>
              Recarregar
            </button>
            <button className="link small" onClick={() => setAsk(false)}>
              Ficar
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** spec 0.7.0 cmp-3: "Romper o compromisso?" — what the action breaks, with whom, and what it costs */
export function BreakConfirm() {
  const g = useGame();
  const p = g.pendingBreak;
  if (!p) return null;
  return (
    <Modal title={p.breaks.length > 1 ? 'Romper os compromissos?' : 'Romper o compromisso?'} onClose={() => g.resolveBreak(false)} className="cmt-confirm">
      <div className="box warn">
        <ul className="small">
          {p.breaks.map((b, i) => (
            <li key={i}>
              <b>{b.commitment}</b> <span className="quiet">· com {b.with} · {b.source}</span>
              <br />
              <span className="neg">{b.consequence}</span>
            </li>
          ))}
        </ul>
        <p className="small quiet">O outro lado guarda rancor de quem rompe a palavra.</p>
        <div className="row gap">
          <button className="btn small danger" onClick={() => g.resolveBreak(true)}>
            Romper o compromisso
          </button>
          <button className="link small" onClick={() => g.resolveBreak(false)}>
            Voltar
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** "Voltar ao menu?" (ui-10) */
export function ExitConfirm() {
  const g = useGame();
  useMinuteTick();
  if (!g.confirmExit) return null;
  const s = g.saveStatus;
  return (
    <Modal title={g.confirmExit === 'load' ? 'Carregar outro jogo?' : 'Voltar ao menu?'} onClose={() => g.setConfirmExit(false)} className="exit-confirm">
      <div className="box">
        <span className="small">
          {s.at ? `Salvo ${agoMin(s.at)}. ` : ''}A partida é salva agora, ao sair. Nada se perde.
        </span>
        <div className="row gap">
          <button
            className="btn small primary"
            onClick={() => {
              const to = g.confirmExit === 'load' ? 'load' : 'home';
              g.setConfirmExit(false);
              g.exitToMenu(to);
            }}
          >
            {g.confirmExit === 'load' ? 'Ver as partidas salvas' : 'Voltar ao menu'}
          </button>
          <button className="link small" onClick={() => g.setConfirmExit(false)}>
            Ficar
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** ui-8: after the continuity event, real buttons instead of a promise */
export function LostState() {
  const g = useGame();
  const [pick, setPick] = useState(false);
  const t = g.views.top;
  if (!t.gameOver || g.views.events.some((e) => e.id === 'system.continuity')) return null;
  return (
    <div className="lost-box box" role="status">
      <b className="serif">{t.name} deixou de existir</b>
      <span className="small">{t.observer ? 'Você acompanha a história do exílio. O tempo corre normalmente, e a crônica segue.' : 'Seu Estado foi anexado.'}</span>
      {pick ? (
        <StateSearch
          autoFocus
          onPick={(id) => {
            void g.act({ type: 'player.switch', state: id }).then((r) => r.ok && (setPick(false), g.setPanel(null), g.centerOn(id)));
          }}
        />
      ) : (
        <div className="row gap wrap">
          <button className="btn small primary" onClick={() => setPick(true)}>
            Assumir outro Estado
          </button>
          <button className="btn small ghost" onClick={() => g.setConfirmExit(true)}>
            Voltar ao menu
          </button>
        </div>
      )}
    </div>
  );
}

/** ui-7: December 1914 — the ambition, the map of 1840 against now, the numbers, the chronicle; continue or export */
export function EndScreen() {
  const g = useGame();
  const t = g.views.top;
  const chapters = useView((e) => e.chronicle({ kind: 'chapter' }), []);
  const wars = useView((e) => e.chronicle({ kind: 'war.', state: g.views.top.player, limit: 2000 }), []);
  const c = content();
  const me = t.player;
  const then = useMemo(() => c.bundle.provinces.filter((p) => p.owner === me).map((p) => p.id), [me]);
  const now = useMemo(() => Object.keys(g.views.map.owner).filter((p) => g.views.map.owner[p] === me), [g.views.map.owner, me]);
  const prestige0 = c.bundle.states.find((s) => s.id === me)?.prestige;
  const amb = g.views.ambitions.find((a) => a.status === 'active') ?? g.views.ambitions.find((a) => a.status === 'achieved');
  const done = amb ? amb.milestones.filter((m) => m.achieved).length : 0;
  const focus = [...new Set([...then, ...now])];
  const declared = (wars ?? []).filter((w) => w.kind === 'war.declared').length;
  const color = g.views.map.states[me]?.color ?? t.color;
  return (
    <Modal title="" onClose={() => g.setEndOpen(false)} className="end-screen">
      <div className="end-body">
        <span className="kicker">{t.date}</span>
        <h2 className="serif">
          {t.name}, 1840–{t.dateShort.year}
        </h2>
        {amb ? (
          <p className="serif">
            “{amb.title}”: <b>{amb.status === 'achieved' ? 'cumprida' : done ? 'em curso' : 'por cumprir'}</b>, {done} de {amb.milestones.length} marcos.
          </p>
        ) : (
          <p className="serif">Sem ambição declarada: a história seguiu seu próprio curso.</p>
        )}
        <div className="map-cmp">
          <figure>
            <MiniMap focus={focus.length ? focus : then} fill={(id) => (then.includes(id) ? color : undefined)} label="O território em 1840" />
            <figcaption>1840</figcaption>
          </figure>
          <figure>
            <MiniMap focus={focus.length ? focus : then} fill={(id) => (now.includes(id) ? color : undefined)} label={`O território em ${t.dateShort.year}`} />
            <figcaption>{t.dateShort.year}</figcaption>
          </figure>
        </div>
        <div className="kv end-kv">
          <span>províncias</span>
          <span className="num">
            {then.length} → {now.length}
          </span>
          <span>prestígio</span>
          <span className="num">
            {prestige0 !== undefined ? `${Math.round(prestige0)} → ` : ''}
            {t.prestige}
          </span>
          <span>guerras declaradas</span>
          <span className="num">{declared}</span>
          <span>capítulos dos anais</span>
          <span className="num">{chapters?.length ?? '…'}</span>
        </div>
        <div className="row gap wrap end-actions">
          <button
            className="btn primary"
            onClick={() => {
              g.setEndOpen(false);
              g.openDiary('chronicle');
            }}
          >
            Ler a crônica
          </button>
          <button className="btn" onClick={() => void g.exportFile()}>
            Exportar
          </button>
          <button className="btn ghost" onClick={() => g.setEndOpen(false)}>
            Continuar jogando
          </button>
        </div>
      </div>
    </Modal>
  );
}
