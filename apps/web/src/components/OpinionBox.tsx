// Política › Opinião pública (spec 0.10.0 opi-6): the gauge from pacifist to belligerent, its weight, what moved it in
// the year (in the tip), and the press: a campaign toward firmness or peace, or censorship.
import { useGame, useView } from '../game/GameContext';
import { Info } from './ui';
import { Gauge } from './visual';

const signed = (n: number) => (n > 0 ? `+${n}` : String(n)).replace('.', ',');

export function OpinionBox() {
  const g = useGame();
  const o = useView((e) => e.opinionView(), []);
  if (!o) return null;
  const why = o.parts.length ? o.parts.map((p) => `${signed(p.value)} ${p.text}`).join(' · ') : 'Nada a moveu no último ano.';
  return (
    <div className="pol-box opinion-box">
      <span className="eyebrow">
        Opinião pública{' '}
        <Info tip={`Peso ${String(o.weight).replace('.', ',')} (alfabetização, imprensa e sufrágio). Recuar numa crise custa ×${String(o.retreat).replace('.', ',')}. Volta a 0 aos poucos. No ano: ${why}`} />
      </span>
      <Gauge value={o.value} min={-100} max={100} label="pacifista · belicosa" shown={`${o.word} ${signed(o.value)}`} tone={o.value > 30 ? 'bad' : o.value < -30 ? 'good' : 'ink'} marks={[{ at: 0, tone: 'ink' }]} />
      <div className="row gap wrap">
        {o.campaign ? (
          <button className="btn tiny ghost" onClick={() => void g.act({ type: 'press.campaign', dir: 0 })}>
            Encerrar campanha ({o.campaign.left} m)
          </button>
        ) : (
          <>
            <button className="btn tiny" title="Move a opinião 5 por mês rumo à firmeza, por 6 meses; custa uma parte do tesouro por mês." onClick={() => void g.act({ type: 'press.campaign', dir: 1 })}>
              Campanha pela firmeza
            </button>
            <button className="btn tiny" title="Move a opinião 5 por mês rumo à paz, por 6 meses; custa uma parte do tesouro por mês." onClick={() => void g.act({ type: 'press.campaign', dir: -1 })}>
              Campanha pela paz
            </button>
          </>
        )}
        <button className="btn tiny ghost" disabled={!o.censorship && !!o.censorBlock} title={o.censorship ? 'A opinião volta a pesar inteira.' : (o.censorBlock ?? 'A opinião pesa a metade; a agitação sobe.')} onClick={() => void g.act({ type: 'press.censor', on: !o.censorship })}>
          {o.censorship ? 'Suspender a censura' : 'Censurar'}
        </button>
      </div>
    </div>
  );
}
