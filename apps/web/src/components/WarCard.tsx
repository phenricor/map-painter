import { useEffect, useState } from 'react';
import type { FrontPosture, PeaceTerm } from '@mp/shared';
import { useGame } from '../game/GameContext';
import type { FrontV, WarV } from '../game/types';
import { POSTURE_PT, n0 } from '../lib/format';
import { Breakdown, Tip } from './ui';

export function WarCard({ war, interactive }: { war: WarV; interactive: boolean }) {
  const g = useGame();
  const mine = !!war.playerSide && interactive;
  const score = Math.round(war.myScore);
  const scorePct = Math.max(0, Math.min(100, (score + 100) / 2));
  return (
    <article className="war-card">
      <header>
        <h3>{war.name}</h3>
        <p className="small quiet">
          Desde {war.started} ({war.months} meses){war.civil ? ' · guerra civil' : ''}
        </p>
        <p className="sides">
          <span>{war.attackers.map((a) => a.name).join(', ')}</span>
          <span className="vs">contra</span>
          <span>{war.defenders.map((a) => a.name).join(', ')}</span>
        </p>
      </header>
      <Tip
        tip={
          <span className="bd">
            Placar de guerra do {war.playerSide ? 'seu lado' : 'atacante'}: {score > 0 ? '+' : ''}
            {score}. Exaustão: {Object.entries(war.exhaustion).map(([k, v]) => `${k} ${v}`).join(', ')}
          </span>
        }
      >
        <div className="score">
          <span className="score-bar">
            <span className="score-mid" />
            <span className={`score-fill ${score >= 0 ? 'pos' : 'neg'}`} style={score >= 0 ? { left: '50%', width: `${scorePct - 50}%` } : { left: `${scorePct}%`, width: `${50 - scorePct}%` }} />
          </span>
          <span className="num">
            {score > 0 ? '+' : ''}
            {score}
          </span>
        </div>
      </Tip>
      <div className="fronts">
        {war.fronts.map((f) => (
          <FrontCard key={f.id} war={war} f={f} interactive={mine && f.mine} />
        ))}
        {war.fronts.length === 0 && <p className="quiet small">Sem frentes terrestres ativas.</p>}
      </div>
      {mine && <PeaceBox war={war} />}
    </article>
  );
}

function FrontCard({ war, f, interactive }: { war: WarV; f: FrontV; interactive: boolean }) {
  const g = useGame();
  const [share, setShare] = useState(f.share ?? 1);
  useEffect(() => setShare(f.share ?? 1), [f.share]);
  const r = f.last;
  const iAmAtt = war.playerSide === 'att';
  const myF = r ? (iAmAtt ? r.attackerForce : r.defenderForce) : 0;
  const thF = r ? (iAmAtt ? r.defenderForce : r.attackerForce) : 0;
  const ratio = myF + thF > 0 ? myF / (myF + thF) : 0.5;
  const tone = f.forecast.includes('vantagem') && !f.forecast.includes('des') ? 'good' : f.forecast === 'equilíbrio' ? 'neutral' : 'bad';
  const commitShare = (v: number) => g.act({ type: 'war.front', warId: war.id, frontId: f.id, share: v }, { quiet: true });
  return (
    <div className="front">
      <div className="front-head">
        <b>{f.name}</b>
        {f.naval && <span className="tag">naval</span>}
        <span className={`forecast ${tone}`}>{f.forecast}</span>
      </div>
      <p className="small quiet">
        {f.attacker} ataca {f.defender} · {f.provinces} províncias na linha
      </p>
      {r && (
        <Tip
          tip={
            <span className="bd-pair">
              <Breakdown title={`${war.playerSide ? 'Nossa força' : f.attacker} ${n0(iAmAtt || !war.playerSide ? r.attackerForce : r.defenderForce)}`} rows={iAmAtt || !war.playerSide ? r.attackerBreakdown : r.defenderBreakdown} multiplier />
              <Breakdown title={`${war.playerSide ? 'Inimigo' : f.defender} ${n0(iAmAtt || !war.playerSide ? r.defenderForce : r.attackerForce)}`} rows={iAmAtt || !war.playerSide ? r.defenderBreakdown : r.attackerBreakdown} multiplier />
              <span className="bd-note">Tropas em milhares; os demais são multiplicadores. Sorte do mês ×{r.noise.toFixed(2)}.</span>
            </span>
          }
        >
          <span className="force">
            <span className="force-bar">
              <span className="mine" style={{ width: `${(war.playerSide ? ratio : r.attackerForce / Math.max(1, r.attackerForce + r.defenderForce)) * 100}%` }} />
            </span>
            <span className="small num">
              {n0(war.playerSide ? myF : r.attackerForce)} × {n0(war.playerSide ? thF : r.defenderForce)}
            </span>
          </span>
        </Tip>
      )}
      {interactive ? (
        <div className="front-orders">
          <label>
            <span className="small">Postura</span>
            <select value={f.posture} onChange={(e) => g.act({ type: 'war.front', warId: war.id, frontId: f.id, posture: e.target.value as FrontPosture })}>
              {(['attack', 'hold', 'siege', 'raid'] as const).map((p) => (
                <option key={p} value={p}>
                  {POSTURE_PT[p]}
                </option>
              ))}
            </select>
          </label>
          <label className="grow">
            <span className="small">Tropas alocadas: {Math.round(share * 100)}%</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={share}
              onChange={(e) => setShare(Number(e.target.value))}
              onPointerUp={(e) => commitShare(Number((e.target as HTMLInputElement).value))}
              onKeyUp={(e) => commitShare(Number((e.target as HTMLInputElement).value))}
            />
          </label>
        </div>
      ) : (
        <p className="small">Postura: {POSTURE_PT[f.posture] ?? f.posture}</p>
      )}
    </div>
  );
}

function PeaceBox({ war }: { war: WarV }) {
  const g = useGame();
  const st = war.suggestedTerms;
  const propose = (terms: PeaceTerm[]) => g.act({ type: 'peace.propose', warId: war.id, terms });
  return (
    <div className="peace">
      <h4>Propor paz</h4>
      {st && st.terms.length > 0 ? (
        <>
          <p className="small">{st.text}</p>
          <p className="small quiet">Custo em placar: {n0(st.cost)} (placar atual {Math.round(war.myScore)})</p>
          <button className="btn small" onClick={() => propose(st.terms as PeaceTerm[])}>
            Propor estes termos
          </button>
        </>
      ) : (
        <p className="small quiet">O placar ainda não sustenta exigências.</p>
      )}
      <button className="btn small ghost" onClick={() => propose([{ kind: 'white_peace' }])}>
        Paz branca
      </button>
    </div>
  );
}
