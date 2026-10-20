import { useEffect, useState } from 'react';
import type { Settings } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { Modal } from './ui';
import { Sec } from './visual';
import { MODELS } from './ModelPicker';
import { FeatureRequestForm } from './FeatureRequest';
import { AiLine, SaveLine } from './Session';
import { summarize } from '../lib/aiLog';

export const PRESETS: { id: string; label: string; r: number; f: number; v: number; note: string }[] = [
  { id: 'aventura', label: 'Aventura', r: 25, f: 40, v: 60, note: 'O mundo cede mais e muda depressa.' },
  { id: 'cronica', label: 'Crônica', r: 50, f: 60, v: 50, note: 'Equilíbrio entre história e invenção.' },
  { id: 'historiador', label: 'Historiador', r: 75, f: 85, v: 40, note: 'Rivais duros, mundo fiel a 1840.' },
  { id: 'caos', label: 'Caos', r: 50, f: 10, v: 90, note: 'Ninguém sabe onde isto vai parar.' },
];

export function SettingsModal() {
  const g = useGame();
  const cur = useView((e) => e.settings(), []);
  const [s, setS] = useState<Settings | undefined>(cur);
  useEffect(() => {
    if (cur && !s) setS(cur);
  }, [cur, s]);
  if (!s) return null;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });
  const apply = async () => {
    // offline the models stay 'off' (the server is down); otherwise the choices here are saved with the game
    const { models, ...rest } = s;
    await g.act({ type: 'settings.set', settings: g.llm.online ? { ...rest, models } : rest });
    g.setOverlay(null);
  };
  const setModelOf = (fn: keyof Settings['models'], v: string) => setS({ ...s, models: { ...s.models, [fn]: v as never } });
  return (
    <Modal title="Configurações da partida" onClose={() => g.setOverlay(null)} className="settings">
      {/* spec 0.10.0 adm-2: rules of the game, AI and appearance; the ruler's automation lives in Administração */}
      <Sec>Partida</Sec>
      <div className="presets row gap wrap">
        {PRESETS.map((p) => (
          <button key={p.id} className={`preset ${s.resistance === p.r && s.historicalFidelity === p.f && s.volatility === p.v ? 'on' : ''}`} onClick={() => setS({ ...s, resistance: p.r, historicalFidelity: p.f, volatility: p.v })} title={p.note}>
            {p.label}
          </button>
        ))}
      </div>
      <Slider label="Resistência do Mundo" hint="Quanto o mundo complica sua ambição." value={s.resistance} onChange={(v) => set('resistance', v)} />
      <Slider label="Fidelidade Histórica" hint="Quanto as IAs seguem os caminhos reais." value={s.historicalFidelity} onChange={(v) => set('historicalFidelity', v)} />
      <Slider label="Volatilidade" hint="Reviravoltas, mortes súbitas e crises." value={s.volatility} onChange={(v) => set('volatility', v)} />
      <div className="field-row">
        <span>Ritmo do Diretor</span>
        <span className="seg">
          {(
            [
              ['monthly', 'Mensal'],
              ['quarterly', 'Trimestral'],
              ['yearly', 'Anual'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={s.directorPace === k ? 'on' : ''} onClick={() => set('directorPace', k)}>
              {l}
            </button>
          ))}
        </span>
      </div>
      <div className="field-row">
        <span>Detalhe econômico</span>
        <span className="seg">
          <button className={s.economyDetail === 'simple' ? 'on' : ''} onClick={() => set('economyDetail', 'simple')}>
            Simples
          </button>
          <button className={s.economyDetail === 'full' ? 'on' : ''} onClick={() => set('economyDetail', 'full')}>
            Completo
          </button>
        </span>
      </div>
      <p className="small quiet eco-mode-desc">
        {s.economyDetail === 'full'
          ? 'Completo: você escolhe cada obra. As prioridades de Infraestrutura e Indústria viram verba: em Alta custam 2/mês e deixam as obras do tipo 25% mais rápidas e 15% mais baratas; em Mínima economizam e atrasam.'
          : 'Simples: o governo inicia obras sozinho com o tesouro, guiado pelas prioridades do orçamento, e avisa a cada obra iniciada. Você ainda pode investir à mão.'}
      </p>
      <label className="toggle">
        <input type="checkbox" checked={!!s.totalAnnexation} onChange={(e) => set('totalAnnexation', e.target.checked)} />
        <span>Permitir anexação total</span>
        <span className="small quiet"> — com a capital e 75% do território inimigo ocupados e placar alto, a mesa de paz oferece engolir o Estado inteiro, a um custo enorme de infâmia</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={s.scenes !== false} onChange={(e) => set('scenes', e.target.checked)} />
        <span>Cenas ilustradas</span>
        <span className="small quiet"> — nos grandes momentos do seu país, uma gravura com um texto curto</span>
      </label>
      <div className="field-row">
        <span>Balanço</span>
        <span className="seg">
          <button className={(s.reviewEvery ?? 12) === 12 ? 'on' : ''} onClick={() => set('reviewEvery', 12)}>
            Anual
          </button>
          <button className={s.reviewEvery === 6 ? 'on' : ''} onClick={() => set('reviewEvery', 6)}>
            Semestral
          </button>
        </span>
      </div>
      <label className="toggle">
        <input type="checkbox" checked={s.reviewOpen !== false} onChange={(e) => set('reviewOpen', e.target.checked)} />
        <span>Abrir o balanço sozinho</span>
        <span className="small quiet"> — em janeiro (e em julho, no semestral), o que cada decisão custou e rendeu; os antigos ficam no Diário</span>
      </label>
      <Sec>IA</Sec>
      {g.llm.online && (
        <fieldset className="models">
          <legend>Modelos de IA</legend>
          <p className="small quiet">Opus é o mais capaz e o mais lento; Haiku, o mais rápido. Dá para trocar também no meio de uma conversa.</p>
          {(
            [
              ['director', 'Diretor e Crônica'],
              ['advisor', 'Sessão de governo'],
              ['audience', 'Audiências'],
              ['routine', 'Rotina (textos curtos)'],
            ] as const
          ).map(([fn, label]) => (
            <label key={fn} className="field-row">
              <span>{label}</span>
              <select value={s.models[fn] ?? s.models.director} onChange={(e) => setModelOf(fn, e.target.value)}>
                {MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} — {m.note}
                  </option>
                ))}
                <option value="off">Desligado</option>
              </select>
            </label>
          ))}
        </fieldset>
      )}
      <label className="toggle">
        <input type="checkbox" checked={s.showAiAmbitions} onChange={(e) => set('showAiAmbitions', e.target.checked)} />
        <span>Mostrar ambições das IAs</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={s.showAiCost} onChange={(e) => set('showAiCost', e.target.checked)} />
        <span>Mostrar custo de IA</span>
      </label>
      {s.showAiCost && <AiCostLine />}
      <Sec>Aparência e sessão</Sec>
      <div className="field-row">
        <span>Tema</span>
        <span className="seg">
          {(
            [
              ['auto', 'Sistema'],
              ['light', 'Claro'],
              ['dark', 'Escuro'],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={g.theme === k ? 'on' : ''} onClick={() => g.setTheme(k)}>
              {l}
            </button>
          ))}
        </span>
      </div>
      <AiLine />
      <SaveLine />
      <p className="small quiet">Guerra, política e economia automáticas e as expedições com aliados ficam em Administração, no painel do seu Estado.</p>
      <FeatureRequestForm />
      <footer className="row gap between">
        <span className="row gap">
          <button className="btn small ghost" onClick={() => (g.setOverlay(null), g.setConfirmExit('load'))}>
            Carregar outro jogo
          </button>
          <button className="btn small ghost" onClick={() => (g.setOverlay(null), g.setConfirmExit(true))}>
            Menu inicial
          </button>
          <button className="btn small ghost" onClick={() => void g.exportFile()} title="Baixa a partida como arquivo .json (para guardar ou levar a outro computador)">
            Exportar arquivo
          </button>
        </span>
        <span className="row gap">
          <button className="btn small ghost" onClick={() => g.setOverlay(null)}>
            Cancelar
          </button>
          <button className="btn small primary" onClick={apply}>
            Aplicar
          </button>
        </span>
      </footer>
    </Modal>
  );
}

/** spec 0.10.0 adm-2 / llm-1: what the AI cost and how long it took in this game (from the AI log) */
function AiCostLine() {
  const g = useGame();
  const sum = summarize(g.aiLog());
  const calls = sum.reduce((a, x) => a + x.calls, 0);
  if (!calls) return <p className="small quiet">Nenhuma chamada de IA nesta partida ainda.</p>;
  const usd = sum.reduce((a, x) => a + (x.usd || x.usdEstimate), 0);
  const times = g.aiLog().filter((e) => e.outcome === 'ok' && e.ms !== undefined).map((e) => e.ms!).sort((a, b) => a - b);
  const med = times.length ? times[Math.floor(times.length / 2)] : 0;
  return (
    <p className="small quiet">
      Nesta partida: {calls} chamadas · mediana {med < 1000 ? `${med} ms` : `${(med / 1000).toFixed(1)} s`} · US$ {usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}. Detalhes no Diário, em Registro da IA.
    </p>
  );
}

function Slider(props: { label: string; hint: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="slider">
      <span className="row between">
        <span>{props.label}</span>
        <span className="num">{props.value}</span>
      </span>
      <input type="range" min={0} max={100} step={5} value={props.value} onChange={(e) => props.onChange(Number(e.target.value))} />
      <span className="small quiet">{props.hint}</span>
    </label>
  );
}
