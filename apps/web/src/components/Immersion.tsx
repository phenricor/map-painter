// Spec 0.16.0 cor-1, pet-1, cen-1: the court tab, the petitions and the illustrated scene. The engine decides; these
// screens only show (and send the player's choices as actions).
import { useEffect, useMemo, useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import type { Engine } from '../engineClient';
import { Portrait } from './Portrait';
import { Vignette } from './Vignettes';
import { Badge, Empty, Info, Meter, Modal, Tip } from './ui';
import { plural } from '../lib/format';

type RoyalV = NonNullable<Awaited<ReturnType<Engine['royal']>>>;
type PetitionV = Awaited<ReturnType<Engine['petitions']>>[number];
type SceneV = Awaited<ReturnType<Engine['scenes']>>[number];

const signedN = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;

// ------------------------------------------------------------------------------------------------ engravings (cen-3)
const ENGR = import.meta.glob('../../../../packages/content/engravings/*.jpg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const ENGR_CREDITS = Object.values(import.meta.glob('../../../../packages/content/engravings/credits.json', { eager: true, import: 'default' }))[0] as Record<string, { theme: string; title: string; source: string; license: string }> | undefined;
const VIGNETTE_OF: Record<string, string> = { embark: 'ship', battle: 'battle', peace_signing: 'palace', revolution: 'street', coronation: 'court', wedding: 'church', funeral: 'church', crowd: 'street', railway: 'factory', epidemic: 'street', famine: 'countryside', parliament: 'parliament', factory: 'factory', field: 'countryside', port: 'port' };

/** cen-3: a real engraving of the theme when there is one (the same for the same key), else the project's vignette */
export function Engraving({ theme, seed, caption }: { theme: string; seed: string; caption?: string }) {
  const options = useMemo(() => Object.entries(ENGR_CREDITS ?? {}).filter(([, c]) => c.theme === theme), [theme]);
  if (options.length) {
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
    const [id, c] = options[h % options.length];
    const url = Object.entries(ENGR).find(([p]) => p.endsWith(`/${id}.jpg`))?.[1];
    if (url)
      return (
        <figure className="engraving">
          <img src={url} alt={c.title} loading="lazy" draggable={false} />
          <figcaption className="small quiet">
            {caption ?? c.title} · <Tip tip={`${c.license}. ${c.source}`}>crédito</Tip>
          </figcaption>
        </figure>
      );
  }
  return (
    <figure className="engraving vignette-fig">
      <Vignette image={VIGNETTE_OF[theme] ?? 'countryside'} />
      {caption && <figcaption className="small quiet">{caption}</figcaption>}
    </figure>
  );
}

// ------------------------------------------------------------------------------------------------ cor-1 the Corte tab
export function CourtTab({ id }: { id: string }) {
  const g = useGame();
  const v = useView((e) => e.royal(id), [id]);
  const [esteem, setEsteem] = useState(false);
  const [wed, setWed] = useState<RoyalV['marriages'][number] | null>(null);
  const [region, setRegion] = useState('');
  if (!v) return <p className="quiet pad">Abrindo a corte…</p>;
  const isPlayer = id === g.views.top.player;
  const act = async (a: Parameters<typeof g.act>[0]) => {
    const r = await g.act(a);
    g.toast(r.text, r.ok ? 'good' : 'bad');
  };
  return (
    <div className="court-tab">
      {v.ruler && (
        <div className="court-ruler">
          <Portrait person={v.ruler} size={64} />
          <div>
            <b className="serif court-name">{v.ruler.name}</b>
            <span className="small quiet">
              {v.ruler.title} · {v.ruler.age} anos · saúde {v.ruler.health >= 70 ? 'boa' : v.ruler.health >= 40 ? 'regular' : 'frágil'}
            </span>
            {v.ruler.traits.length > 0 && (
              <span className="chips">
                {v.ruler.traits.map((t) => (
                  <span key={t} className="chip small">
                    {t}
                  </span>
                ))}
              </span>
            )}
          </div>
        </div>
      )}
      <button className="box court-esteem tap" onClick={() => setEsteem(true)}>
        <span className="box-head">
          <b>Estima pública</b>
          <span className="small quiet">como o povo vê {v.monarchy ? 'a Coroa' : 'o governo'} ›</span>
        </span>
        <span className="esteem-line">
          <span className="serif esteem-num">{v.esteem.value}</span> <span className="quiet">{v.esteem.word}</span>
          {v.esteem.before !== undefined && <span className="small quiet"> · há 6 meses: {v.esteem.before}</span>}
        </span>
        <Meter value={v.esteem.value} max={100} tone={v.esteem.value >= v.esteem.high ? 'good' : v.esteem.value <= v.esteem.low ? 'bad' : 'gilt'} marker={v.esteem.before} label="Estima pública" />
      </button>
      {v.moments.map((m, i) => (
        <div key={i} className={`box court-moment ${m.tone}`}>
          <b className="serif">{m.title}</b>
          <span className="small">{m.text}</span>
        </div>
      ))}
      {v.monarchy && (
        <>
          <h4 className="sec">Família</h4>
          {v.consort || v.family.length ? (
            <ul className="court-family">
              {v.family.map((c) => (
                <li key={c.id} className="court-person">
                  <Portrait person={c} size={40} />
                  <span>
                    <b>{c.name}</b>
                    <span className="small quiet">
                      {c.rel} · {plural(c.age, 'ano', 'anos')}
                      {c.house ? ` · de ${c.house}` : ''}
                    </span>
                  </span>
                  {c.heir && <Badge tone="good">herdeiro</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <Empty>Sem família na corte.</Empty>
          )}
          {v.abroad.length > 0 && (
            <>
              <h4 className="sec">
                Em outras cortes <Info tip={`Um parente casado em outra casa reinante é um laço: relação +${v.ties[0]?.value ?? 12} com aquele Estado, e um canal nas audiências.`} />
              </h4>
              <ul className="court-family">
                {v.abroad.map((c) => (
                  <li key={c.id} className="court-person">
                    <Portrait person={c} size={40} />
                    <span>
                      <b>{c.name}</b>
                      <span className="small quiet">em {c.atName}</span>
                    </span>
                    <button className="btn tiny" onClick={() => g.setPanel({ kind: 'state', id: c.at })}>
                      ›
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {isPlayer && v.marriages.length > 0 && (
            <>
              <h4 className="sec">Casamentos</h4>
              {v.marriages.map((m) => (
                <button key={m.person.id} className="box tap row-between court-wed" onClick={() => setWed(m)}>
                  <span>
                    <b>{m.person.name}</b> <span className="small quiet">{m.person.rel.toLowerCase()} · {m.person.age} anos</span>
                  </span>
                  <span className="small">{plural(m.suitors.length, 'pretendente', 'pretendentes')} ›</span>
                </button>
              ))}
            </>
          )}
        </>
      )}
      {isPlayer && (
        <>
          <h4 className="sec">
            Agenda pública <span className="small quiet">{v.agendaNext > 0 ? `· próxima em ${plural(v.agendaNext, 'mês', 'meses')}` : '· uma por trimestre'}</span>
          </h4>
          {v.away > 0 && <p className="small warn">O governante está em viagem: audiências fechadas por {plural(v.away, 'mês', 'meses')}.</p>}
          <div className="purpose-opts">
            {v.agenda.map((a) => (
              <div key={a.id} className={`purpose-opt agenda-opt ${a.blocked ? 'off' : ''}`}>
                <span className="purpose-name">
                  <b>{a.name}</b> <span className="small quiet">{plural(a.months, 'mês', 'meses')} · tesouro −{a.cost}</span>
                </span>
                <span className="purpose-fx">
                  {a.effects.map((x) => (
                    <span key={x.text} className={x.good ? 'good' : 'bad'}>
                      {x.text}
                    </span>
                  ))}
                </span>
                <span className="agenda-do">
                  {a.needsRegion && (
                    <select value={region} onChange={(e) => setRegion(e.target.value)} aria-label="Região da viagem">
                      <option value="">região…</option>
                      {v.regions.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  )}
                  {a.blocked ? (
                    <Tip tip={a.blocked}>
                      <button className="btn small" disabled>
                        Fazer
                      </button>
                    </Tip>
                  ) : (
                    <button className="btn small" disabled={a.needsRegion && !region} onClick={() => act({ type: 'court.agenda', action: a.id, region: a.needsRegion ? region : undefined })}>
                      Fazer
                    </button>
                  )}
                </span>
              </div>
            ))}
          </div>
        </>
      )}
      {esteem && <EsteemModal v={v} onClose={() => setEsteem(false)} />}
      {wed && <MarriageModal m={wed} onClose={() => setWed(null)} />}
    </div>
  );
}

function EsteemModal({ v, onClose }: { v: RoyalV; onClose: () => void }) {
  return (
    <Modal title="Estima pública" onClose={onClose}>
      <p className="esteem-line">
        <span className="serif esteem-num">{v.esteem.value}</span> <span className="quiet">{v.esteem.word}</span>
        <span className="small quiet"> · alvo {v.esteem.target}, anda 1 por mês</span>
      </p>
      <h4 className="sec">O que pesa</h4>
      <ul className="parts">
        {v.esteem.parts.map((p) => (
          <li key={p.key + p.text}>
            <span>
              {p.text}
              {p.note && <span className="small quiet"> · {p.note}</span>}
            </span>
            <span className={`num ${p.key === 'base' ? '' : p.value > 0 ? 'good' : 'bad'}`}>{p.key === 'base' ? p.value : signedN(p.value)}</span>
          </li>
        ))}
        <li className="total">
          <b>Alvo</b>
          <b className="num">{v.esteem.target}</b>
        </li>
      </ul>
      <h4 className="sec">O que a estima faz</h4>
      <ul className="parts">
        {v.esteem.effects.map((e) => (
          <li key={e.text} className={e.active ? '' : 'quiet'}>
            <span>{e.text}</span>
            <span className="num">{e.active ? 'em vigor' : '—'}</span>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

function MarriageModal({ m, onClose }: { m: RoyalV['marriages'][number]; onClose: () => void }) {
  const g = useGame();
  const [pick, setPick] = useState<string>(m.suitors[0]?.id ?? '');
  const chosen = m.suitors.find((x) => x.id === pick);
  const go = async () => {
    if (!chosen) return;
    const r = await g.act({ type: 'court.match', ours: m.person.id, theirs: chosen.id });
    g.toast(r.text, r.ok ? 'good' : 'bad');
    if (r.ok && chosen.house !== 'noble') g.openAudience(chosen.house);
    if (r.ok) onClose();
  };
  return (
    <Modal
      title={`Casamento de ${m.person.name}`}
      onClose={onClose}
      footer={
        <footer>
          <span className="small quiet grow">{chosen?.house === 'noble' ? 'Celebra-se já.' : 'Abre uma audiência com a casa.'}</span>
          <button className="btn primary" disabled={!chosen} onClick={go}>
            {chosen?.house === 'noble' ? 'Casar' : 'Propor'}
          </button>
        </footer>
      }
    >
      <p className="small quiet">Cada pretendente traz uma casa, um laço e um risco. O motor calcula os efeitos; a negociação é uma audiência.</p>
      <div className="purpose-opts">
        {m.suitors.map((x) => (
          <label key={x.id} className={`purpose-opt ${pick === x.id ? 'on' : ''}`}>
            <input type="radio" name="suitor" checked={pick === x.id} onChange={() => setPick(x.id)} />
            <span className="purpose-name">
              <b>{x.name}</b> <span className="small quiet">{x.houseName}{x.house !== 'noble' ? ` · ${x.age} anos` : ''}</span>
            </span>
            <span className="purpose-fx">
              {x.effects.map((e) => (
                <span key={e.text} className={e.value > 0 ? 'good' : e.value < 0 ? 'bad' : ''}>
                  {e.text} {e.value ? signedN(e.value) : ''}
                </span>
              ))}
            </span>
          </label>
        ))}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ pet-1 petitions
export function PetitionsPage() {
  const v = useView((e) => e.petitions(), []);
  const [open, setOpen] = useState<PetitionV | null>(null);
  if (!v) return <p className="quiet">Abrindo as petições…</p>;
  const openP = v.filter((p) => p.status === 'open');
  const done = v.filter((p) => p.status !== 'open');
  return (
    <div className="petitions-page">
      {openP.length || done.length ? null : <Empty>Nenhuma petição por enquanto.</Empty>}
      {openP.map((p) => (
        <button key={p.id} className="box tap row-between petition-row" onClick={() => setOpen(p)}>
          <span>
            <b className="serif">{p.title}</b>
            <span className="small quiet">
              {p.signatures.toLocaleString('pt-BR')} assinaturas · {plural(p.monthsLeft, 'mês', 'meses')} para responder
            </span>
          </span>
          <Badge tone="warn">responder</Badge>
        </button>
      ))}
      {done.slice(0, 8).map((p) => (
        <div key={p.id} className="box row-between quiet">
          <span>
            <b className="serif">{p.title}</b>
            <span className="small">{p.statusPt}</span>
          </span>
        </div>
      ))}
      {open && <PetitionModal p={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function PetitionModal({ p, onClose }: { p: PetitionV; onClose: () => void }) {
  const g = useGame();
  const [pick, setPick] = useState<string>('');
  const opt = p.options.find((o) => o.answer === pick);
  const go = async () => {
    if (!opt) return;
    const r = await g.act({ type: 'petition.answer', petition: p.id, answer: opt.answer });
    g.toast(r.text, r.ok ? 'good' : 'bad');
    if (r.ok && opt.answer === 'receive' && p.group) g.openInternal({ with: { group: p.group } });
    if (r.ok) onClose();
  };
  return (
    <Modal
      title={p.title}
      onClose={onClose}
      footer={
        <footer>
          <span className="small quiet grow">Sem resposta em {plural(p.monthsLeft, 'mês', 'meses')}, conta como arquivada.</span>
          <button className="btn primary" disabled={!opt || !!opt.blocked} onClick={go}>
            Responder
          </button>
        </footer>
      }
    >
      <blockquote className="letter-paper serif">
        {p.text ?? `Os abaixo-assinados, ${p.from.name.toLowerCase()}, vêm respeitosamente expor ao governo o que segue e pedir providências.`}
      </blockquote>
      <h4 className="sec">Por que escreveram</h4>
      <ul className="parts">
        {p.why.map((w) => (
          <li key={w.text}>
            <span>{w.text}</span>
            <span className="num">{w.num}</span>
          </li>
        ))}
      </ul>
      <h4 className="sec">Resposta</h4>
      <div className="purpose-opts">
        {p.options.map((o) => (
          <label key={o.answer} className={`purpose-opt ${pick === o.answer ? 'on' : ''} ${o.blocked ? 'off' : ''}`}>
            <input type="radio" name="answer" checked={pick === o.answer} disabled={!!o.blocked} onChange={() => setPick(o.answer)} />
            <span className="purpose-name">
              <b>{o.label}</b>
              {o.blocked && <span className="small quiet"> · {o.blocked}</span>}
            </span>
            <span className="purpose-fx">
              {o.effects.map((e) => (
                <span key={e.text} className={e.good ? 'good' : 'bad'}>
                  {e.text}
                </span>
              ))}
            </span>
          </label>
        ))}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ cen-1 the scene
/** opens over the map when the month just played has a scene the player has not seen */
export function SceneOverlay() {
  const g = useGame();
  const turn = g.views.top.turn;
  const scenes = useView((e) => e.scenes(), [turn]);
  const [seen, setSeen] = useState<Set<string> | null>(null);
  const [cur, setCur] = useState<SceneV | null>(null);
  useEffect(() => {
    if (!scenes) return;
    // what was there when the game opened is not news
    if (!seen) {
      setSeen(new Set(scenes.map((x) => x.id)));
      return;
    }
    if (cur) return;
    const fresh = scenes.find((x) => !seen.has(x.id));
    if (fresh) setCur(fresh);
  }, [scenes, seen, cur]);
  // Esc closes the scene before anything under it
  useEffect(() => {
    if (!cur) return;
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setSeen((s) => new Set([...(s ?? []), cur.id]));
      setCur(null);
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [cur]);
  if (!cur) return null;
  const close = () => {
    setSeen((s) => new Set([...(s ?? []), cur.id]));
    setCur(null);
  };
  return (
    <div className="scene-overlay" role="dialog" aria-modal="true" aria-label={cur.title}>
      <div className="scene-card">
        <div className="scene-art">
          <Engraving theme={cur.theme} seed={cur.id} />
        </div>
        <div className="scene-txt">
          <div className="scene-where">
            {cur.where} · {cur.date}
          </div>
          <h2 className="serif">{cur.title}</h2>
          {(cur.text ?? '').split(/\n+/).map((p, i) => (
            <p key={i} className="serif">
              {p}
            </p>
          ))}
          <div className="scene-facts">
            {cur.facts.map((f) => (
              <span key={f}>{f}</span>
            ))}
          </div>
        </div>
        <div className="scene-go">
          <button className="btn primary" onClick={close}>
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}

