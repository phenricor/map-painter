// Spec 0.15.0 ali-2/ali-3: calling treaty partners into a war. Each row shows the flag, the name, whether it would
// come ("Entra" / "Recusa") and the Chamar button; the row opens the will, part by part. In a defensive war a
// refusal ends the treaty, so calling one who would refuse asks first.
import { useState } from 'react';
import { useGame } from '../game/GameContext';
import type { WarV } from '../game/types';
import { Modal, STBar, Tip } from './ui';
import { Chip, FlagStack, Sec } from './visual';

export interface WillV {
  S: number;
  T: number;
  parts: Record<string, number>;
  notes: Record<string, string>;
  joins: boolean;
  breaks: boolean;
}

export const WILL_PART_PT: Record<string, string> = {
  obrigacao: 'Obrigação',
  relacao: 'Relação',
  inimigo: 'O inimigo',
  chances: 'Chances',
  alcance: 'Alcance',
  medo: 'Medo',
  cansaco: 'Cansaço',
  favores: 'Favores',
  povo: 'Povo',
  romper: 'Romper',
  promessa: 'Promessa',
};

const sign = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v))}`;

/** the two parts that weigh most, for the tip */
export function willHint(w: WillV): string {
  return Object.entries(w.parts)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 2)
    .map(([k, v]) => `${(WILL_PART_PT[k] ?? k).toLowerCase()} ${sign(v)}`)
    .join(' · ');
}

export function WillChip({ will }: { will: WillV }) {
  return <Chip tone={will.joins ? 'good' : 'bad'}>{will.joins ? 'Entra' : 'Recusa'}</Chip>;
}

/** the will of one partner, part by part */
export function WillModal({ id, name, will, onClose, onCall, callLabel = 'Chamar' }: { id: string; name: string; will: WillV; onClose: () => void; onCall?: () => void; callLabel?: string }) {
  const rows = Object.entries(will.parts).sort((a, b) => b[1] - a[1]);
  return (
    <Modal
      title={`Vontade de ${name}`}
      onClose={onClose}
      footer={
        <footer>
          <button className="btn" onClick={onClose}>
            Fechar
          </button>
          {onCall && (
            <button className="btn primary" onClick={onCall}>
              {callLabel}
            </button>
          )}
        </footer>
      }
    >
      <div className="vk-row">
        <FlagStack ids={[id]} size={18} />
        <STBar S={will.S} T={will.T} label={will.joins ? 'entra' : 'recusa'} />
      </div>
      <div className="will-parts">
        {rows.map(([k, v]) => (
          <div key={k} className="vk-power">
            <span />
            <span>
              {WILL_PART_PT[k] ?? k}
              <span className="small quiet block">{will.notes[k]}</span>
            </span>
            <span className={`num ${v > 0 ? 'good' : v < 0 ? 'bad' : ''}`}>{sign(v)}</span>
          </div>
        ))}
        {!('promessa' in will.parts) && <p className="small quiet">Sem promessa de entrar: uma audiência pode negociar uma (um compromisso de não recusar o chamado).</p>}
      </div>
      <p className="small quiet">{will.breaks ? 'Guerra defensiva: recusar desfaz o tratado e custa prestígio a quem recusa.' : 'Recusar não desfaz o tratado; só esfria a relação.'}</p>
    </Modal>
  );
}

/** the "Chamar aliados" section of a war (Lados) */
export function CallAllies({ war }: { war: WarV }) {
  const g = useGame();
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const rows = war.flow.calls;
  if (!rows.length) return null;
  const call = async (id: string) => {
    setConfirm(null);
    setOpen(null);
    await g.act({ type: 'war.call', war: war.id, ally: id });
  };
  const ask = (r: (typeof rows)[number]) => (r.will.joins || !war.flow.defensive ? void call(r.id) : setConfirm(r.id));
  const sel = rows.find((r) => r.id === open);
  return (
    <div className="call-allies">
      <Sec icon="diplomacy">Chamar aliados · guerra {war.flow.defensive ? 'defensiva' : 'ofensiva'}</Sec>
      {rows.map((r) => (
        <div key={r.id}>
          <div className="vk-power call-row" role="button" tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === 'Enter' && setOpen(r.id)}>
            <FlagStack ids={[r.id]} size={16} />
            <span className="call-name">
              {r.name}
              <Tip tip={willHint(r.will)}>
                <span className="small quiet block">{r.why} ⓘ</span>
              </Tip>
            </span>
            <span className="call-end" onClick={(e) => e.stopPropagation()}>
              {r.state === 'open' && (
                <>
                  <WillChip will={r.will} />
                  <button className={`btn tiny ${r.will.joins ? 'primary' : ''}`} onClick={() => ask(r)}>
                    Chamar
                  </button>
                </>
              )}
              {r.state === 'pending' && <Chip>Aguarda resposta</Chip>}
              {r.state === 'refused' && <Chip tone="bad">Recusou · de novo em {r.retry} {r.retry === 1 ? 'mês' : 'meses'}</Chip>}
            </span>
          </div>
          {confirm === r.id && (
            <div className="call-confirm">
              <p className="small">
                {r.name} recusaria (soma {Math.round(r.will.S)} de {r.will.T}). Numa guerra defensiva, a recusa desfaz a {r.why} com você.
              </p>
              <div className="vk-row">
                <button className="btn small" onClick={() => void call(r.id)}>
                  Chamar mesmo assim
                </button>
                <button className="btn small ghost" onClick={() => setConfirm(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      <p className="small quiet">{war.flow.defensive ? 'Guerra defensiva: quem recusar rompe o tratado com você e perde prestígio.' : 'Guerra ofensiva: quem recusar não rompe o tratado, só esfria a relação.'}</p>
      {sel && <WillModal id={sel.id} name={sel.name} will={sel.will} onClose={() => setOpen(null)} onCall={sel.state === 'open' ? () => ask(sel) : undefined} />}
    </div>
  );
}
