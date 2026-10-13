import { useGame } from '../game/GameContext';
import { n0, n1, ordinal, signed } from '../lib/format';
import type { StateTab } from '../game/types';
import { Breakdown, Swatch, Tip } from './ui';
import { Icon } from './icons';
import { Flag } from './Flag';
import { useIsMobile } from '../lib/mobile';
import { LlmActivity } from './LlmActivity';
import { AlertsBell } from './AlertsSheet';
import { ADVANCE_NOTES } from '../lib/advance';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';

export function TopBar() {
  const g = useGame();
  const mobile = useIsMobile();
  const t = g.views.top;
  const stabSum = Object.values(t.stabilityBreakdown ?? {}).reduce((a, b) => a + b, 0);
  // phones: the country and its numbers live in the strip above the bottom bar (thumb reach); up here only the date
  // and the alerts remain
  if (mobile)
    return (
      <header className="topbar is-mobile slim">
        <span className="tb-date" aria-live="polite">
          {t.date}
        </span>
        <TopChips />
      </header>
    );
  return (
    <header className="topbar">
      <button className="tb-state" onClick={() => g.setPanel({ kind: 'state', id: t.player })} title="Abrir o painel do seu Estado">
        <Flag flag={t.flag} size={16} />
        <span className="tb-name">{t.name}</span>
      </button>
      <span className="tb-date" aria-live="polite">
        {t.date}
      </span>
      <div className="tb-stats">
        <Tip
          tip={
            <span className="bd-pair">
              <Breakdown title={`Receita ${n0(t.income)}/mês`} rows={t.incomeBreakdown} signedRows={false} />
              <Breakdown title={`Despesa ${n0(t.expenses)}/mês`} rows={t.expenseBreakdown} signedRows={false} />
              {t.debt > 0 && <span className="bd-note">Dívida: {n0(t.debt)}</span>}
            </span>
          }
        >
          <span className="stat">
            <span className="k"><Icon name="treasury" /><span className="k-t">Tesouro</span></span>
            <span className="v">{n0(t.treasury)}</span>
            <span className={`d ${t.monthlyNet >= 0 ? 'pos' : 'neg'}`}>{signed(t.monthlyNet)}/mês</span>
          </span>
        </Tip>
        <Tip tip={<Breakdown title="Estabilidade por mês" rows={t.stabilityBreakdown} total={stabSum} />}>
          <span className="stat">
            <span className="k"><Icon name="stability" /><span className="k-t">Estabilidade</span></span>
            <span className={`v ${t.stability < 0 ? 'neg' : ''}`}>{n0(t.stability)}</span>
          </span>
        </Tip>
        <Tip tip={<Breakdown title={`${ordinal(t.prestigeRank)} em Poder. Toque para os rankings. Prestígio ${t.prestige}, por ano, sem guerra:`} rows={t.prestigeYearly} total={Object.values(t.prestigeYearly ?? {}).reduce((a, v) => a + v, 0)} />}>
          <span className="stat" role="button" tabIndex={0} onClick={() => g.setPanel({ kind: 'powers' })} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), g.setPanel({ kind: 'powers' }))}>
            <span className="k"><Icon name="crown" /><span className="k-t">Poder</span></span>
            <span className="v">{ordinal(t.prestigeRank)}</span>
          </span>
        </Tip>
        <Tip tip={<span className="bd">Pontos de pesquisa por mês, divididos entre produção, militar e sociedade. Toque para escolher o que pesquisar.</span>}>
          <span className="stat" role="button" tabIndex={0} onClick={() => g.setPanel({ kind: 'state', id: t.player, tab: 'research' })} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), g.setPanel({ kind: 'state', id: t.player, tab: 'research' }))}>
            <span className="k"><Icon name="research" /><span className="k-t">Pesquisa</span></span>
            <span className="v">{n0(t.research)}</span>
          </span>
        </Tip>
        <Tip tip={<span className="bd">Infâmia acumulada por conquistas e exigências; deixa os vizinhos desconfiados.</span>}>
          <span className="stat">
            <span className="k"><Icon name="infamy" /><span className="k-t">Infâmia</span></span>
            <span className={`v ${t.infamy >= 50 ? 'neg' : ''}`}>{n0(t.infamy)}</span>
          </span>
        </Tip>
        {t.atWar && (
          <Tip tip={<span className="bd">Em guerra. A exaustão sobe a cada mês de combate e pesa na estabilidade.</span>}>
            <span className="stat war">
              <span className="k"><Icon name="exhaustion" /><span className="k-t">Exaustão</span></span>
              <span className="v">{t.warExhaustion}</span>
            </span>
          </Tip>
        )}
      </div>
      <AlertsBell />
      <TopChips />
      {!mobile && <div className="tb-actions">
        {g.advancing ? (
          <button className="btn" onClick={g.stopAdvance}>
            Parar
          </button>
        ) : (
          <>
            <button className="btn tb-year" onClick={() => g.advance('year')} title={`Avança até 12 meses. ${ADVANCE_NOTES.year}`}>
              <span className="long">Avançar </span>12 meses
            </button>
            <button className="btn" onClick={() => g.advance('until')} title={`Avançar até algo acontecer (tecla Enter). ${ADVANCE_NOTES.until}`}>
              <span className="long">Avançar até algo acontecer</span>
              <span className="short">Até algo acontecer</span> <kbd>Enter</kbd>
            </button>
          </>
        )}
        <button className="btn primary" disabled={g.advancing} onClick={() => g.advance('turn')} title="Tecla Espaço">
          Fim do turno <kbd>Espaço</kbd>
        </button>
      </div>}
    </header>
  );
}

function TopChips() {
  const g = useGame();
  const t = g.views.top;
  return (
    <div className="tb-chips">
      {g.views.wars.filter((w) => w.playerSide).length > 0 && (
        <button className="chip war-chip" onClick={() => g.setPanel({ kind: 'state', id: t.player, tab: 'military' })} title="Abrir suas guerras (Estado → Militar)">
          <Icon name="war" /> <span className="chip-t">Em guerra </span>({g.views.wars.filter((w) => w.playerSide).length})
        </button>
      )}
      {t.offers.length > 0 && (
        <button
          className={`chip offer-chip ${t.offers.some((o) => o.expiresIn <= 1) ? 'warn' : ''}`}
          onClick={() => g.setPanel({ kind: 'state', id: t.player, tab: 'economy' })}
          title={`Propostas de investimento: ${t.offers.map((o) => `${o.name} (expira em ${o.expiresIn} m)`).join('; ')}`}
        >
          <Icon name="opportunity" /> <span className="chip-t">Propostas </span>({t.offers.length})
        </button>
      )}
      {g.llm.checked && (!g.llm.online || g.llmDown) && <ReconnectChip />}
      <LlmActivity />
      {g.llm.online && g.llm.totalUsd !== undefined && (
        <Tip tip={<span className="bd">Custo de IA desta partida</span>}>
          <span className="chip">US$ {g.llm.totalUsd.toFixed(2)}</span>
        </Tip>
      )}
    </div>
  );
}

/** ui-9: the "IA offline" chip is a button that checks the server again */
function ReconnectChip() {
  const g = useGame();
  const [busy, setBusy] = useState(false);
  return (
    <Tip tip={<span className="bd">Servidor de IA indisponível. O jogo usa eventos de reserva; audiências, Crônica e prosa dos Anais ficam desligadas. Toque para tentar de novo.</span>}>
      <button
        className="chip reconnect-chip"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await g.reconnect();
          setBusy(false);
        }}
        aria-label="IA offline: reconectar"
      >
        <Icon name="ai" /> <span className="chip-t">IA offline · </span>
        <RefreshCw size="1em" aria-hidden /> {busy ? '…' : 'Reconectar'}
      </button>
    </Tip>
  );
}

/** phones: the player's country above the bottom bar — the name opens it; each number is a door to its tab, with a
 *  trend arrow and a spoken explanation (red always comes with an arrow or icon, never color alone) */
export function CountryStrip() {
  const g = useGame();
  const t = g.views.top;
  const open = (tab?: StateTab) => g.setPanel({ kind: 'state', id: t.player, tab });
  const net = Math.round((t.income - t.expenses) * 10) / 10;
  const months = t.treasuryMonths;
  const stats: { key: string; icon: string; v: string; tab: StateTab; bad?: boolean; arrow?: '▲' | '▼'; label: string }[] = [
    { key: 'treasury', icon: 'treasury', v: n0(t.treasury), tab: 'economy', bad: net < 0, arrow: net < 0 ? '▼' : net > 0 ? '▲' : undefined, label: `Tesouro ${n0(t.treasury)}, ${net < 0 ? `caindo ${n1(-net)} por mês${months !== undefined ? `, zera em ~${months} meses` : ''}` : net > 0 ? `subindo ${n1(net)} por mês` : 'estável'}. Abrir Economia.` },
    { key: 'stability', icon: 'stability', v: n0(t.stability), tab: 'government', bad: t.stability < 0, label: `Estabilidade ${n0(t.stability)}${t.stability < 0 ? ', negativa: revoltas possíveis' : ''}. Abrir a política interna.` },
    { key: 'rank', icon: 'crown', v: ordinal(t.prestigeRank), tab: 'rise', label: `${ordinal(t.prestigeRank)} em Poder. Abrir os rankings.` },
    { key: 'research', icon: 'research', v: n0(t.research), tab: 'research', label: `Pesquisa ${n0(t.research)}. Abrir Pesquisa.` },
    { key: 'infamy', icon: 'infamy', v: n0(t.infamy), tab: 'diplomacy', bad: t.infamy >= 50, label: `Infâmia ${n0(t.infamy)}${t.infamy >= 50 ? ': o mundo pode se unir contra você' : ''}. Abrir Diplomacia.` },
  ];
  if (t.atWar) stats.push({ key: 'war', icon: 'exhaustion', v: String(t.warExhaustion), tab: 'military', bad: true, label: `Exaustão de guerra ${t.warExhaustion}. Abrir Militar.` });
  return (
    <div className="country-strip">
      <button className="cs-open" onClick={() => open()} aria-label={`Abrir ${t.name}`}>
        <Flag flag={t.flag} size={22} />
        <span className="cs-name">{t.name}</span>
        <svg className="cs-up" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M6 15l6-6 6 6" />
        </svg>
      </button>
      <span className="cs-stats">
        {stats.map((x) => (
          <button key={x.key} className={x.bad ? 'neg' : ''} onClick={() => (x.key === 'rank' ? g.setPanel({ kind: 'powers' }) : open(x.tab))} aria-label={x.label} title={x.label}>
            <Icon name={x.icon} /> {x.v}
            {x.arrow && <span className="cs-arrow">{x.arrow}</span>}
          </button>
        ))}
      </span>
    </div>
  );
}
