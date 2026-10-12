// Spec 0.16.0 cor-1, jor-7, pov-1, cen-1: the court tab, the newspapers, the letters and petitions, the common lives and
// the illustrated scene. The engine decides; these screens only show (and send the player's choices as actions).
import { useEffect, useMemo, useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import type { Engine } from '../engineClient';
import { Portrait } from './Portrait';
import { Vignette } from './Vignettes';
import { Badge, Empty, Info, Meter, Modal, SubTabs, Tip } from './ui';
import { Icon } from './icons';
import { plural } from '../lib/format';

type RoyalV = NonNullable<Awaited<ReturnType<Engine['royal']>>>;
type PressV = NonNullable<Awaited<ReturnType<Engine['press']>>>;
type LivesV = Awaited<ReturnType<Engine['lives']>>;
type LettersV = Awaited<ReturnType<Engine['letters']>>;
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

// ------------------------------------------------------------------------------------------------ jor-7 the newspaper
export function PressPage() {
  const g = useGame();
  const v = useView((e) => e.press(), []);
  const [yi, setYi] = useState(0);
  const [pi, setPi] = useState(0);
  const [facts, setFacts] = useState(false);
  if (!v) return <p className="quiet">Abrindo os jornais…</p>;
  if (!v.editions.length) return <Empty>A primeira edição de Ano-Novo sai em janeiro, sobre o ano que passou.</Empty>;
  const ed = v.editions[Math.min(yi, v.editions.length - 1)];
  const pe = ed.papers[Math.min(pi, ed.papers.length - 1)];
  const t = pe.text;
  const goFact = (fid?: string) => {
    const f = ed.facts.find((x) => x.id === fid);
    if (!f?.ref) return;
    if (f.ref.kind === 'province') g.setPanel({ kind: 'province', id: f.ref.id });
    else if (f.ref.kind === 'state') g.setPanel({ kind: 'state', id: f.ref.id });
    else if (f.ref.kind === 'war') g.setPanel({ kind: 'war', id: f.ref.id });
  };
  return (
    <div className="press-page">
      {v.editions.length > 1 && (
        <SubTabs tabs={v.editions.slice(0, 8).map((x, i) => ({ id: String(i), label: String(x.year) }))} value={String(Math.min(yi, v.editions.length - 1))} onChange={(x) => setYi(Number(x))} />
      )}
      <div className="paperpick" role="group" aria-label="Jornal">
        {ed.papers.map((p, i) => (
          <button key={p.id} className={i === pi ? 'on' : ''} aria-pressed={i === pi} onClick={() => setPi(i)}>
            {p.name}
            <small>{p.linePt}</small>
          </button>
        ))}
      </div>
      <article className="news">
        <header className="news-mast">
          <div className="news-name">{pe.name}</div>
          <div className="news-motto">{pe.motto}</div>
        </header>
        <div className="news-dateline">
          <span>Edição de Ano-Novo</span>
          <span>
            {v.capital}, janeiro de {ed.year + 1}
          </span>
        </div>
        {pe.seized ? (
          <>
            <div className="news-seized">
              Apreendido pela polícia
              <small>A lei de imprensa não deixou circular.</small>
            </div>
            {t && <h2 className="news-head ghosted">{t.head}</h2>}
          </>
        ) : t ? (
          <>
            <h2 className="news-head">{t.head}</h2>
            <p className="news-deck">{t.deck}</p>
            {ed.facts[0] && <Engraving theme={themeOfFact(ed.facts[0].kind)} seed={`${ed.year}${pe.id}`} />}
            {t.sections.map((s) => (
              <section key={s.name}>
                <div className="news-sect">{s.name}</div>
                {s.items.map((it, i) => {
                  const f = ed.facts.find((x) => x.id === it.fact);
                  return (
                    <div key={i} className="news-item">
                      <h4>{it.h}</h4>
                      <p>{it.body}</p>
                      {f?.num && (
                        <button className="fact-chip" onClick={() => goFact(f.id)} disabled={!f.ref}>
                          {f.num} {f.ref ? '›' : ''}
                        </button>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
            {t.voices.length > 0 && (
              <section>
                <div className="news-sect">O que se diz nas ruas</div>
                {t.voices.map((x, i) => (
                  <p key={i} className="news-voice">
                    <q>{x.q}</q> <span className="small">{x.who}</span>
                  </p>
                ))}
              </section>
            )}
            {ed.prices.length > 0 && (
              <section>
                <div className="news-sect">Preços correntes</div>
                <table className="news-prices">
                  <tbody>
                    {ed.prices.map((p) => (
                      <tr key={p.good}>
                        <td>{p.good}</td>
                        <td className={p.change > 0 ? 'bad' : p.change < 0 ? 'good' : ''}>{signedN(Math.round(p.change))}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
            {t.ads.length > 0 && (
              <section>
                <div className="news-sect">Anúncios</div>
                <div className="news-ads">
                  {t.ads.map((a, i) => (
                    <div key={i} className="news-ad">
                      <b>{a.title}</b>
                      <span>{a.body}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        ) : (
          <p className="quiet">A edição está sendo impressa…</p>
        )}
      </article>
      <div className="box">
        <span className="box-head">
          <b>Impacto desta edição</b>
          <span className="small quiet">{pe.seized ? 'apreendido' : `circula ${pe.copies.toLocaleString('pt-BR')} · alcance ${Math.round(pe.reach * 100)}%`}</span>
        </span>
        <span className="small quiet">{pe.why}</span>
        {pe.impact.length ? (
          <ul className="parts">
            {pe.impact.map((x, i) => (
              <li key={i}>
                <span>
                  {x.text}
                  {x.note && <span className="small quiet"> · {x.note}</span>}
                </span>
                <span className={`num ${x.value > 0 ? 'good' : x.value < 0 ? 'bad' : ''}`}>
                  {x.kind === 'lean' ? `${signedN(x.value)}%` : x.kind === 'vote' ? `${signedN(x.value)} no voto` : signedN(x.value)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="small quiet">Sem efeito este ano.</span>
        )}
      </div>
      <button className="btn small" onClick={() => setFacts(true)}>
        Fatos do motor nesta edição
      </button>
      {facts && (
        <Modal title={`Fatos de ${ed.year}`} onClose={() => setFacts(false)}>
          <p className="small quiet">O motor escolhe os fatos pelo tamanho da mudança. O cronista escreve; sem IA, saem frases-modelo.</p>
          <ol className="ed-facts">
            {ed.facts.map((f) => (
              <li key={f.id}>
                {f.text}
                {f.num ? ` (${f.num})` : ''}
                <span className="small quiet"> · peso {Math.round(f.m * 100)}%</span>
              </li>
            ))}
          </ol>
        </Modal>
      )}
    </div>
  );
}

function themeOfFact(kind: string): string {
  return { war: 'embark', peace: 'peace_signing', revolt: 'revolution', regime: 'revolution', court: 'coronation', scandal: 'parliament', poverty: 'famine', shock: 'epidemic', migration: 'port', law: 'parliament', territory: 'crowd', treaty: 'peace_signing', world: 'port', prices: 'port' }[kind] ?? 'parliament';
}

// ------------------------------------------------------------------------------------------------ pov-1 lives
export function LivesPage() {
  const v = useView((e) => e.lives(), []);
  const [open, setOpen] = useState<LivesV['live'][number] | null>(null);
  if (!v) return <p className="quiet">Abrindo as vidas…</p>;
  if (!v.live.length) return <Empty>As vidas começam com a campanha.</Empty>;
  const row = (l: LivesV['live'][number]) => (
    <button key={l.id} className="box tap life-row" onClick={() => setOpen(l)}>
      <Portrait person={{ id: l.id, name: l.name, culture: l.culture, sex: l.sex, role: l.dress === 'rural' ? 'agitator' : 'none' }} size={44} />
      <span>
        <b className="serif">{l.name}</b>
        <span className="small quiet">
          {l.age} anos · {l.job} · {l.abroad ?? l.provinceName}
        </span>
      </span>
      <span>{l.fresh ? <Badge tone="good">novo</Badge> : '›'}</span>
    </button>
  );
  return (
    <div className="lives-page">
      <p className="small quiet">Três pessoas comuns do seu país: uma pobre, uma do meio, uma de fora. Cada uma ganha um capítulo em janeiro.</p>
      {v.live.map(row)}
      {v.ended.length > 0 && (
        <>
          <h4 className="sec">Vidas encerradas</h4>
          {v.ended.slice(0, 6).map(row)}
        </>
      )}
      {open && <LifeModal l={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function LifeModal({ l, onClose }: { l: LivesV['live'][number]; onClose: () => void }) {
  const chapter = l.chapters.at(-1);
  return (
    <Modal title={l.name} onClose={onClose}>
      <div className="life-hd">
        <Portrait person={{ id: l.id, name: l.name, culture: l.culture, sex: l.sex, role: l.dress === 'rural' ? 'agitator' : 'none' }} size={72} />
        <span>
          <b className="serif">{l.name}</b>
          <span className="small quiet">
            {l.age} anos · {l.job} · {l.provinceName}
            {l.abroad ? ` · agora em ${l.abroad}` : ''}
          </span>
          <span className="small quiet">
            {l.literate ? 'sabe ler' : 'não sabe ler'} · {l.married ? (l.sex === 'f' ? 'casada' : 'casado') : l.sex === 'f' ? 'solteira' : 'solteiro'}
            {l.children ? ` · ${plural(l.children, 'filho', 'filhos')}` : ''}
          </span>
        </span>
      </div>
      {chapter && (
        <div className="prose serif">
          <p>{chapter.text}</p>
        </div>
      )}
      <h4 className="sec">Os números por trás</h4>
      <ul className="parts">
        {l.numbers.map((n) => (
          <li key={n.text}>
            <span>{n.text}</span>
            <span className="num">{n.value}</span>
          </li>
        ))}
      </ul>
      <h4 className="sec">A vida</h4>
      <ol className="timeline">
        {l.events.map((e, i) => (
          <li key={i}>
            <span className="num">{e.year}</span> {e.text}
          </li>
        ))}
      </ol>
      {l.letters.length > 0 && (
        <>
          <h4 className="sec">Cartas</h4>
          {l.letters.map((x) => (
            <blockquote key={x.year} className="letter-paper serif">
              {x.text}
            </blockquote>
          ))}
        </>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------------------------------------ pet-1 / let-1 letters
export function LettersPage() {
  const v = useView((e) => e.letters(), []);
  const [open, setOpen] = useState<LettersV['petitions'][number] | null>(null);
  if (!v) return <p className="quiet">Abrindo as cartas…</p>;
  const openP = v.petitions.filter((p) => p.status === 'open');
  const done = v.petitions.filter((p) => p.status !== 'open');
  return (
    <div className="letters-page">
      <h4 className="sec">Ao governo</h4>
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
      <h4 className="sec">Interceptadas e de longe</h4>
      {v.letters.length ? (
        v.letters.slice(0, 10).map((l) => (
          <div key={l.id} className="box letter-row">
            <span className="small quiet">
              {l.year} · de {l.from} para {l.to}
            </span>
            <blockquote className="letter-paper serif">{l.text}</blockquote>
            {l.effect && <span className="small">{l.effect}</span>}
          </div>
        ))
      ) : (
        <Empty>Ainda não há cartas.</Empty>
      )}
      {open && <PetitionModal p={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export function PetitionModal({ p, onClose }: { p: LettersV['petitions'][number]; onClose: () => void }) {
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

/** the alerts these screens add (for useAlerts) */
export function useImmersionAlerts() {
  return useView((e) => e.immersionAlerts(), []);
}

export const NewsIcon = () => <Icon name="news" />;
