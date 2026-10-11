// Out-of-game note: the player asked for something the game does not offer. The conversation stays in character;
// this box (visibly outside the fiction) offers to file it as a feature request for the developer.
import { useEffect, useState } from 'react';
import { useGame } from '../game/GameContext';
import { Icon } from './icons';

export interface FeatureRequestV {
  summary: string;
  detail: string;
}

export async function fileFeatureRequest(g: ReturnType<typeof useGame>, fr: FeatureRequestV & { source: string; playerText?: string }): Promise<boolean> {
  try {
    const r = await fetch('/api/feedback', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...fr, game: { state: g.views.top.player, date: g.views.top.date, turn: g.views.top.turn } }),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export function FeatureRequestNote({ fr, source, playerText }: { fr: FeatureRequestV; source: string; playerText?: string }) {
  const g = useGame();
  const [summary, setSummary] = useState(fr.summary);
  const [state, setState] = useState<'ask' | 'sent' | 'dismissed' | 'error'>('ask');
  const [detail, setDetail] = useState(fr.detail);
  // spec 0.10.2 ids-1: the note is read by the player, so never an internal id (a movement's "JAP.liberal_55_1067")
  useEffect(() => {
    let live = true;
    void Promise.all([g.engine.humanizeIds(fr.summary), g.engine.humanizeIds(fr.detail)]).then(([a, b]) => {
      if (!live) return;
      setSummary((cur) => (cur === fr.summary ? a : cur));
      setDetail(b);
    });
    return () => {
      live = false;
    };
  }, [fr.summary, fr.detail, g.engine]);
  if (state === 'dismissed') return null;
  if (state === 'sent')
    return (
      <p className="fr-note small quiet" role="status">
        <Icon name="tip" /> Sugestão registrada para o desenvolvimento.
      </p>
    );
  return (
    <div className="fr-note" role="note" aria-label="Fora do jogo">
      <p className="small">
        <Icon name="tip" /> <b>Fora do jogo:</b> isso ainda não existe no map-painter. Registrar como sugestão de recurso?
      </p>
      <textarea rows={2} value={summary} onChange={(e) => setSummary(e.target.value)} aria-label="Resumo da sugestão" />
      <p className="small quiet">{detail}</p>
      <div className="row gap">
        <button
          className="btn tiny primary"
          disabled={!summary.trim()}
          onClick={async () => setState((await fileFeatureRequest(g, { summary, detail, source, playerText })) ? 'sent' : 'error')}
        >
          Registrar sugestão
        </button>
        <button className="btn tiny ghost" onClick={() => setState('dismissed')}>
          Agora não
        </button>
        {state === 'error' && <span className="small neg">O servidor não gravou a sugestão.</span>}
      </div>
    </div>
  );
}

/** Manual entry (Settings): file an idea without going through a conversation. */
export function FeatureRequestForm() {
  const g = useGame();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  return (
    <fieldset className="fr-form">
      <legend>
        <Icon name="tip" /> Sugerir um recurso
      </legend>
      <textarea rows={2} value={text} onChange={(e) => (setText(e.target.value), setSent(false))} placeholder="O que você gostaria que o jogo tivesse?" />
      <div className="row gap">
        <button
          className="btn tiny"
          disabled={!text.trim()}
          onClick={async () => {
            const ok = await fileFeatureRequest(g, { summary: text.trim().slice(0, 160), detail: text.trim(), source: 'manual' });
            if (ok) {
              setText('');
              setSent(true);
            } else g.toast('O servidor não gravou a sugestão.', 'bad');
          }}
        >
          Registrar
        </button>
        {sent && <span className="small quiet">Registrada.</span>}
      </div>
    </fieldset>
  );
}
