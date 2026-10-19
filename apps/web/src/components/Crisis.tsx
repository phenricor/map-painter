// Spec 0.10.0 cri-8 (0.19.4: a floating button, CrisisFab): the crises the player is a party to (the step and the
// tension), and the crisis page: the ladder, the balance, the supporters, what backing down costs now, the Foreign
// minister's advice and the four moves, in a fixed footer.
import { useEffect, useState } from 'react';
import type { CrisisChoice } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { StateFlag } from './Flag';
import { Icon } from './icons';
import { Fab, FabMenu, Info, Meter, Modal } from './ui';
import { Gauge, Sec } from './visual';

/** 0.19.4: the crises the player is a party to, as a floating button at the top right of the map (a strip there
 *  covered the other banners). The count is on the button; a tap lists each crisis with its step and tension. */
export function CrisisFab() {
  const plays = useView((e) => e.plays(), []);
  const [list, setList] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const mine = (plays ?? []).filter((p) => p.crisis);
  if (!mine.length) return open ? <CrisisModal playId={open} onClose={() => setOpen(null)} /> : null;
  const hot = mine.some((p) => (p.crisis!.tension ?? 0) > 80);
  return (
    <>
      <Fab label={`Crises em curso: ${mine.length}`} tone="war" pulse badge={mine.length} expanded={list} onClick={() => setList((x) => !x)} className={hot ? 'hot' : ''}>
        <Icon name="crisis" />
      </Fab>
      {list && (
        <FabMenu title="Crises em curso" side="left" onClose={() => setList(false)} className="crisis-menu">
          {mine.map((p) => {
            const c = p.crisis!;
            return (
              <div key={p.id} className="crisis-row">
                <b>
                  {c.other} · {c.steps.find((s) => s.on)?.name}
                </b>
                <span className="row between small">
                  <span>tensão</span>
                  <span className="num">{c.tension} de 100</span>
                </span>
                <Meter value={c.tension ?? 0} max={100} tone="bad" />
                <button
                  type="button"
                  className="btn primary small"
                  onClick={() => {
                    setList(false);
                    setOpen(p.id);
                  }}
                >
                  Abrir ›
                </button>
              </div>
            );
          })}
        </FabMenu>
      )}
      {open && <CrisisModal playId={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function CrisisModal({ playId, onClose }: { playId: string; onClose: () => void }) {
  const g = useGame();
  const plays = useView((e) => e.plays(), []);
  const p = (plays ?? []).find((x) => x.id === playId);
  const c = p?.crisis;
  if (!p || !c) {
    return (
      <Modal title="Crise" onClose={onClose}>
        <p className="small">A crise terminou{p ? `: ${p.status}` : ''}.</p>
      </Modal>
    );
  }
  const act = async (choice: CrisisChoice) => {
    await g.act({ type: 'crisis.act', playId, choice });
  };
  // spec 0.19.0 crs-1: what each way out changes, measured by the engine before the answer
  const [out, setOut] = useState<Awaited<ReturnType<typeof g.engine.crisisOutcomes>>>(null);
  useEffect(() => {
    let alive = true;
    void g.engine.crisisOutcomes(playId).then((x) => alive && setOut(x));
    return () => {
      alive = false;
    };
  }, [playId, g.rev]);
  return (
    <Modal
      title={`Crise com ${c.other}`}
      onClose={onClose}
      className="crisis-modal"
      footer={
        <div className="crisis-moves">
          {c.moves.map((m) => (
            <button key={m.id} className={`btn small ${m.id === c.adviceChoice ? '' : 'ghost'}`} data-primary={m.id === c.adviceChoice ? true : undefined} title={m.fx} onClick={() => void act(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
      }
    >
      <p className="small">
        {p.byName} exige de {p.targetName} {p.demand}.{' '}
        <Info tip={`Peso da exigência ${c.weight}% do alvo. ${c.monthsLeft} meses até a crise se esvaziar sem acordo; ${c.stepMonths} no degrau atual.`} />
      </p>
      <ol className="crisis-ladder" aria-label="Escada da crise">
        {c.steps.map((s) => (
          <li key={s.n} className={s.on ? 'on' : s.done ? 'done' : ''}>
            {s.name}
          </li>
        ))}
      </ol>
      <Gauge value={c.tension} label="Tensão" shown={String(c.tension)} tone={c.tension > 80 ? 'bad' : 'ink'} marks={[{ at: 80, tone: 'bad' }]} />
      <Gauge value={c.mine} label="Nossa parte da força" shown={`${c.mine}%`} tone={c.mine >= 60 ? 'good' : c.mine < 40 ? 'bad' : 'ink'} marks={[{ at: 50, tone: 'ink' }]} />
      <Sec icon="handshake">Lados</Sec>
      <p className="crisis-sides small">
        <span>
          {c.att.map((x) => (
            <StateFlag key={x} id={x} />
          ))}
        </span>
        <span className="quiet">×</span>
        <span>
          {c.def.map((x) => (
            <StateFlag key={x} id={x} />
          ))}
        </span>
      </p>
      <p className="small">
        <b>Recuar agora:</b> prestígio −{c.retreat.prestige}
        {c.retreat.legitimacy ? `, legitimidade −${c.retreat.legitimacy}` : ''}.
      </p>
      <p className="small crisis-advice">
        <Icon name="diplomacy" /> <b>Exterior:</b> {c.advice}
      </p>
      <Sec icon="balance">O que cada saída muda</Sec>
      <ul className="crisis-outcomes small">
        {c.moves.map((m) => {
          const lines = m.id === 'concede' ? out?.concede : m.id === 'compromise' ? out?.compromise.lines : undefined;
          return (
            <li key={m.id}>
              <b>{m.label}:</b> {lines?.length ? lines.join('; ') : m.fx}
              {m.id === 'compromise' && out && <span className={out.compromise.accepts ? 'pos' : 'neg'}> · {c.other} {out.compromise.accepts ? 'aceitaria hoje' : 'recusaria hoje'}</span>}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}
