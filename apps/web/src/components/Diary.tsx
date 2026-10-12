import { useMemo, useState } from 'react';
import { useGame, useView } from '../game/GameContext';
import { CHRONICLE_KIND_PT, CHRONICLE_KIND_ICON } from '../lib/format';
import { CongressCard } from './RightPanel';
import { Empty, Modal, Tabs } from './ui';
import { Icon } from './icons';
import { AiLogView } from './AiLogView';
import { AudiencesDiary } from './Audiences';
import { LettersPage, LivesPage, PressPage } from './Immersion';

type DTab = 'press' | 'letters' | 'lives' | 'chronicle' | 'timeline' | 'congresses' | 'memory' | 'ai' | 'audiences';
const DTABS: DTab[] = ['press', 'letters', 'lives', 'chronicle', 'timeline', 'congresses', 'memory', 'ai', 'audiences'];

export function Diary() {
  const g = useGame();
  const [tab, setTab] = useState<DTab>(() => (DTABS.includes(g.diaryTab as DTab) ? (g.diaryTab as DTab) : 'press'));
  return (
    <Modal title="Diário" onClose={() => g.setOverlay(null)} wide className="diary">
      <Tabs
        tabs={[
          // spec 0.16.0 pov-1: Jornal · Cartas · Vidas · Anais
          { id: 'press', label: 'Jornal', icon: 'news' },
          { id: 'letters', label: 'Cartas' },
          { id: 'lives', label: 'Vidas', icon: 'people' },
          { id: 'chronicle', label: 'Anais' },
          { id: 'timeline', label: 'Linha do tempo' },
          { id: 'congresses', label: 'Congressos' },
          { id: 'memory', label: 'Memória' },
          { id: 'audiences', label: 'Audiências', icon: 'audience' },
          { id: 'ai', label: 'Registro da IA', icon: 'ai' },
        ]}
        value={tab}
        onChange={setTab}
      />
      <div className="diary-body">
        {tab === 'press' && <PressPage />}
        {tab === 'letters' && <LettersPage />}
        {tab === 'lives' && <LivesPage />}
        {tab === 'chronicle' && <Chronicle />}
        {tab === 'timeline' && <Timeline />}
        {tab === 'congresses' && <Congresses />}
        {tab === 'memory' && <Memory />}
        {tab === 'ai' && <AiLogView />}
        {tab === 'audiences' && <AudiencesDiary />}
      </div>
    </Modal>
  );
}

function Chronicle() {
  const chapters = useView((e) => e.chronicle({ kind: 'chapter' }), []);
  const entries = useView((e) => e.chronicle({ minImportance: 2 }), []);
  const g = useGame();
  const year = g.views.top.dateShort.year;
  const byYear = useMemo(() => {
    const m = new Map<number, NonNullable<typeof entries>>();
    for (const e of entries ?? []) {
      if (e.kind === 'chapter') continue;
      if (!m.has(e.year)) m.set(e.year, []);
      m.get(e.year)!.push(e);
    }
    return m;
  }, [entries]);
  if (!chapters || !entries) return <p className="quiet">Abrindo o Diário…</p>;
  const years = [...new Set([...chapters.map((c) => c.year), ...byYear.keys()])].sort((a, b) => b - a);
  if (!years.length) return <Empty>A história ainda não começou. O primeiro capítulo é escrito em dezembro.</Empty>;
  return (
    <div className="chronicle">
      {years.map((y) => {
        const ch = chapters.find((c) => c.year === y);
        const list = byYear.get(y) ?? [];
        return (
          <section key={y} className="chapter">
            <h3>
              {y}
              {y === year && !ch ? <span className="small quiet"> — em curso</span> : null}
            </h3>
            {ch && !ch.fallback && ch.prose && ch.prose !== templateSummary(entries, y) ? (
              <div className="prose serif">
                {ch.prose.split(/\n+/).map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            ) : ch ? (
              <p className="quiet small">Capítulo sem prosa (LLM desligado).</p>
            ) : null}
            <ul className="entries">
              {list.map((e, i) => (
                <li key={i}>
                  <span className="when">{e.date}</span>
                  <span className="serif">{e.text}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** The engine pre-fills a chapter with the year's headlines when no LLM wrote it (systems/chronicle.ts). */
function templateSummary(entries: { year: number; kind: string; importance: number; text: string }[], year: number): string {
  return entries
    .filter((e) => e.year === year && e.kind !== 'chapter' && e.importance >= 2)
    .slice(0, 12)
    .map((e) => e.text)
    .join(' ');
}

function Timeline() {
  const g = useGame();
  const [kind, setKind] = useState('');
  const [state, setState] = useState('');
  const [imp, setImp] = useState(2);
  const list = useView((e) => e.chronicle({ minImportance: imp, kind: kind || undefined, state: state || undefined }), [kind, state, imp]);
  const states = Object.entries(g.views.map.states).sort((a, b) => a[1].name.localeCompare(b[1].name, 'pt'));
  return (
    <div className="timeline">
      <div className="filters row gap wrap">
        <label className="field inline">
          <span>Tipo</span>
          <select value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="">todos</option>
            {Object.entries(CHRONICLE_KIND_PT)
              .filter(([k]) => k !== 'chapter')
              .map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
          </select>
        </label>
        <label className="field inline">
          <span>Estado</span>
          <select value={state} onChange={(e) => setState(e.target.value)}>
            <option value="">todos</option>
            {states.map(([id, s]) => (
              <option key={id} value={id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field inline">
          <span>Relevância</span>
          <select value={imp} onChange={(e) => setImp(Number(e.target.value))}>
            <option value={1}>tudo</option>
            <option value={2}>notável</option>
            <option value={3}>marcante</option>
          </select>
        </label>
      </div>
      {!list ? (
        <p className="quiet">Carregando…</p>
      ) : list.length === 0 ? (
        <Empty>Nada registrado com esses filtros.</Empty>
      ) : (
        <ol className="entries tl">
          {[...list]
            .reverse()
            .filter((e) => e.kind !== 'chapter')
            .map((e, i) => (
              <li key={i} className={`imp${e.importance}`}>
                <span className="when">{e.date}</span>
                <span className="kind">
                  <Icon name={CHRONICLE_KIND_ICON[e.kind] ?? 'dot'} /> {CHRONICLE_KIND_PT[e.kind] ?? e.kind}
                </span>
                <span className="serif">{e.text}</span>
              </li>
            ))}
        </ol>
      )}
    </div>
  );
}

function Congresses() {
  const g = useGame();
  if (!g.views.congresses.length) return <Empty>Nenhum congresso recente. As potências convocam congressos em crises.</Empty>;
  return (
    <div className="congress-list">
      {g.views.congresses.map((c) => (
        <CongressCard key={c.id} c={c} />
      ))}
    </div>
  );
}

const SOURCE_PT: Record<string, string> = { director: 'Diretor', audience: 'audiência', chronicle: 'cronista', player: 'você', engine: 'jogo' };

/** Campaign memory: what the AI remembers between calls. The player can add (pinned) notes and remove any. */
function Memory() {
  const g = useGame();
  const notes = useView((e) => e.memory(), []);
  const [text, setText] = useState('');
  const add = async () => {
    const t = text.trim();
    if (!t) return;
    const r = await g.act({ type: 'memory.note', notes: [{ scope: 'thread', text: t }], pinned: true });
    if (r.ok) setText('');
  };
  if (!notes) return <p className="quiet">Abrindo a memória…</p>;
  return (
    <div className="memory">
      <p className="quiet small">
        A IA não lembra de nada entre uma chamada e outra. Tudo o que ela precisa saber da campanha vem daqui e do registro de eventos. Notas que você escreve ficam fixadas e nunca são descartadas.
      </p>
      <div className="row gap memory-add">
        <label className="field grow">
          <span>Nova nota</span>
          <input id="memory-new" value={text} maxLength={280} onChange={(e) => setText(e.target.value)} placeholder="Ex.: Cavour prometeu Nice e Saboia à França em troca de apoio" />
        </label>
        <button className="btn small" disabled={!text.trim()} onClick={add}>
          Lembrar
        </button>
      </div>
      {notes.length === 0 ? (
        <Empty>Nada registrado ainda. O Diretor, os interlocutores das audiências e o cronista anotam aqui o que querem lembrar.</Empty>
      ) : (
        <ul className="memory-list">
          {notes.map((n) => (
            <li key={n.id} className={n.pinned ? 'pinned' : ''}>
              <div>
                <span className="small quiet">
                  {n.scopeLabel} · {SOURCE_PT[n.source] ?? n.source} · {n.date.month}/{n.date.year}
                  {n.pinned ? ' · fixada' : ''}
                </span>
                <p>{n.text}</p>
              </div>
              <button className="link small" onClick={() => g.act({ type: 'memory.forget', id: n.id })} aria-label={`Esquecer: ${n.text}`}>
                Esquecer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
