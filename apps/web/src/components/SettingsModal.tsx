import { useEffect, useState } from 'react';
import type { Settings } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { Modal } from './ui';
import { MODELS } from './ModelPicker';
import { FeatureRequestForm } from './FeatureRequest';
import { AiLine, SaveLine } from './Session';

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
      {g.llm.online && (
        <fieldset className="models">
          <legend>Modelos de IA</legend>
          <p className="small quiet">Opus é o mais capaz e o mais lento; Haiku, o mais rápido. Dá para trocar também no meio de uma conversa.</p>
          {(
            [
              ['director', 'Diretor e Intervenção'],
              ['advisor', 'Conselheiro'],
              ['audience', 'Audiências'],
              ['chronicle', 'Crônica anual'],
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
        <input type="checkbox" checked={s.autoWar} onChange={(e) => set('autoWar', e.target.checked)} />
        <span>Guerra automática</span>
        <span className="small quiet"> — a IA aloca as frentes; você só decide a paz</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={!!s.autoPolitics} onChange={(e) => set('autoPolitics', e.target.checked)} />
        <span>Política interna automática</span>
        <span className="small quiet"> — depois de eleições e quedas de gabinete, o governo se forma sozinho; você ainda propõe reformas e pode convocar eleições</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={!!s.overseasExpeditions} onChange={(e) => set('overseasExpeditions', e.target.checked)} />
        <span>Expedições ultramarinas com aliados</span>
        <span className="small quiet"> — nas guerras de um aliado, suas tropas podem desembarcar além-mar (até 35% do exército); nas suas guerras, sempre podem</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={!!s.totalAnnexation} onChange={(e) => set('totalAnnexation', e.target.checked)} />
        <span>Permitir anexação total</span>
        <span className="small quiet"> — com a capital e 75% do território inimigo ocupados e placar alto, a mesa de paz oferece engolir o Estado inteiro, a um custo enorme de infâmia</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={s.showAiAmbitions} onChange={(e) => set('showAiAmbitions', e.target.checked)} />
        <span>Mostrar ambições das IAs</span>
      </label>
      <label className="toggle">
        <input type="checkbox" checked={s.showAiCost} onChange={(e) => set('showAiCost', e.target.checked)} />
        <span>Mostrar custo de IA</span>
      </label>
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
      <FeatureRequestForm />
      <footer className="row gap between">
        <span className="row gap">
          <button className="btn small ghost" onClick={() => (g.setOverlay(null), g.setConfirmExit(true))}>
            Voltar ao menu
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
