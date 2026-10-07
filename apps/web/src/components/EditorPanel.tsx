import { useEffect, useMemo, useState } from 'react';
import { GOVERNMENTS, IDEOLOGIES, REFORM_IDS, type EditorNumberField, type EditorOp, type Government, type Ideology, type ReformId } from '@mp/shared';
import { useGame, useView } from '../game/GameContext';
import { content } from '../lib/content';
import { GOVERNMENT_PT, IDEOLOGY_PT } from '../lib/format';
import { Tabs } from './ui';
import { InterventionChat } from './InterventionChat';

type OpKind = 'transfer_province' | 'state_religion' | 'government' | 'ideology' | 'numbers' | 'kill_character' | 'force_peace' | 'reform' | 'movement_strength' | 'create_state';

const OPS: { id: OpKind; label: string }[] = [
  { id: 'transfer_province', label: 'Transferir província' },
  { id: 'state_religion', label: 'Religião oficial' },
  { id: 'government', label: 'Forma de governo' },
  { id: 'ideology', label: 'Ideologia dominante' },
  { id: 'numbers', label: 'Ajustar números' },
  { id: 'kill_character', label: 'Matar personagem' },
  { id: 'force_peace', label: 'Forçar paz' },
  { id: 'reform', label: 'Nível de reforma' },
  { id: 'movement_strength', label: 'Força de movimento' },
  { id: 'create_state', label: 'Criar Estado' },
];

const NUM_FIELDS: { id: EditorNumberField; label: string }[] = [
  { id: 'treasury', label: 'Tesouro' },
  { id: 'debt', label: 'Dívida' },
  { id: 'stability', label: 'Estabilidade' },
  { id: 'legitimacy', label: 'Legitimidade' },
  { id: 'prestige', label: 'Prestígio' },
  { id: 'infamy', label: 'Infâmia' },
  { id: 'armySize', label: 'Exército (mil)' },
  { id: 'armyQuality', label: 'Qualidade do exército' },
  { id: 'navyShips', label: 'Navios' },
  { id: 'techIndustry', label: 'Tecnologia industrial' },
  { id: 'techMilitary', label: 'Tecnologia militar' },
  { id: 'techNaval', label: 'Tecnologia naval' },
  { id: 'techAdmin', label: 'Tecnologia administrativa' },
];

const REFORM_PT: Record<string, string> = {
  suffrage: 'Sufrágio',
  press_freedom: 'Liberdade de imprensa',
  association: 'Liberdade de associação',
  serfdom_abolition: 'Abolição da servidão',
  religious_tolerance: 'Tolerância religiosa',
  public_education: 'Educação pública',
  labor_laws: 'Leis trabalhistas',
  regional_autonomy: 'Autonomia regional',
  constitution: 'Constituição',
};

/** Intervention panel: a conversation with the Director (default when the LLM is on) or the manual form. */
export function EditorPanel() {
  const g = useGame();
  const [tab, setTab] = useState<'talk' | 'manual'>(g.llm.online ? 'talk' : 'manual');
  const undo = async () => {
    const ok = await g.engine.undoEditor();
    await g.refresh();
    g.toast(ok ? 'Última intervenção desfeita.' : 'Nada para desfazer.', ok ? 'good' : 'neutral');
  };
  return (
    <div className="editor">
      <h2>Intervenção</h2>
      <Tabs
        tabs={[
          { id: 'talk', label: 'Conversar' },
          { id: 'manual', label: 'Manual' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'talk' ? <InterventionChat /> : <ManualEditor />}
    </div>
  );
}

function ManualEditor() {
  const g = useGame();
  const states = g.views.map.states;
  const stateList = useMemo(() => Object.entries(states).sort((a, b) => a[1].name.localeCompare(b[1].name, 'pt')), [states]);
  const c = content();
  const [kind, setKind] = useState<OpKind>('transfer_province');
  const [narrated, setNarrated] = useState(true);
  const [province, setProvince] = useState<string>('');
  const [state, setState] = useState<string>(g.views.top.player);
  const [to, setTo] = useState<string>(g.views.top.player);
  const [religion, setReligion] = useState('catholic');
  const [gov, setGov] = useState<Government>('constitutional_monarchy');
  const [ideo, setIdeo] = useState<Ideology>('liberal');
  const [field, setField] = useState<EditorNumberField>('treasury');
  const [num, setNum] = useState(100);
  const [character, setCharacter] = useState('');
  const [war, setWar] = useState('');
  const [reform, setReform] = useState<ReformId>('constitution');
  const [level, setLevel] = useState(1);
  const [movement, setMovement] = useState('');
  const [newState, setNewState] = useState({ id: 'NEW', name: 'Novo Estado', color: '#8a6f9e', culture: 'north_italian', religion: 'catholic', government: 'constitutional_monarchy' as Government, rulerName: 'Regente' });
  const [pending, setPending] = useState<{ op: EditorOp; summary: string } | null>(null);
  const info = useView((e) => e.stateInfo(state), [state]);
  const selection = g.editorSelection;

  // map picking while the editor is open
  useEffect(() => {
    g.editorPickRef.current = (pid: string) => {
      if (kind === 'create_state') {
        g.setEditorSelection(selection.includes(pid) ? selection.filter((x) => x !== pid) : [...selection, pid]);
      } else {
        setProvince(pid);
        g.setEditorSelection([pid]);
      }
    };
    return () => {
      g.editorPickRef.current = null;
    };
  });
  useEffect(() => () => g.setEditorSelection([]), []);

  const sName = (id: string) => states[id]?.name ?? id;
  const pName = (id: string) => c.province.get(id)?.name ?? id;

  const build = (): { op: EditorOp; summary: string } | string => {
    switch (kind) {
      case 'transfer_province':
        if (!province) return 'Clique numa província no mapa.';
        return { op: { op: 'transfer_province', province, to }, summary: `${pName(province)} passa de ${sName(g.views.map.owner[province])} para ${sName(to)}.` };
      case 'state_religion':
        return { op: { op: 'state_religion', state, religion }, summary: `${sName(state)} adota a religião ${c.religion.get(religion)?.name.toLowerCase()} como oficial.` };
      case 'government':
        return { op: { op: 'government', state, government: gov }, summary: `${sName(state)} torna-se ${GOVERNMENT_PT[gov]}.` };
      case 'ideology':
        return { op: { op: 'ideology', state, ideology: ideo }, summary: `A ideologia ${IDEOLOGY_PT[ideo]} passa a dominar ${sName(state)}.` };
      case 'numbers':
        return { op: { op: 'numbers', state, field, value: num }, summary: `${NUM_FIELDS.find((f) => f.id === field)?.label} de ${sName(state)} passa a ${num}.` };
      case 'kill_character': {
        if (!character) return 'Escolha um personagem.';
        const ch = info?.characters.find((x) => x.id === character);
        return { op: { op: 'kill_character', character }, summary: `${ch?.name ?? character} morre.` };
      }
      case 'force_peace': {
        if (!war) return 'Escolha uma guerra.';
        return { op: { op: 'force_peace', war }, summary: `Fim imediato de: ${g.views.wars.find((w) => w.id === war)?.name}.` };
      }
      case 'reform':
        return { op: { op: 'reform', state, reform, level }, summary: `${REFORM_PT[reform]} em ${sName(state)} vai ao nível ${level}.` };
      case 'movement_strength': {
        if (!movement) return 'Escolha um movimento.';
        return { op: { op: 'movement_strength', movement, strength: num }, summary: `${info?.movements.find((m) => m.id === movement)?.name ?? movement} passa a ter força ${num}.` };
      }
      case 'create_state':
        if (!selection.length) return 'Selecione províncias clicando no mapa.';
        if (!/^[A-Z]{3}$/.test(newState.id)) return 'O código precisa ter 3 letras maiúsculas.';
        return {
          op: { op: 'create_state', ...newState, provinces: selection },
          summary: `Nasce ${newState.name} (${newState.id}) com ${selection.length} província(s): ${selection.slice(0, 5).map(pName).join(', ')}${selection.length > 5 ? '…' : ''}.`,
        };
    }
  };

  const prepare = () => {
    const r = build();
    if (typeof r === 'string') return g.toast(r, 'bad');
    setPending(r);
  };
  const confirm = async () => {
    if (!pending) return;
    const err = await g.engine.editor(pending.op);
    setPending(null);
    await g.refresh();
    if (err) g.toast(`Intervenção recusada: ${err}`, 'bad');
    else {
      g.toast('O mundo mudou.', 'good');
      g.setEditorSelection([]);
      if (narrated && g.llm.online) void retcon();
    }
  };
  /** docs/06 § 1.5: the Director narrates a cause and may add up to 2 complications; offline, nothing changes. */
  const retcon = async () => {
    const req = await g.engine.retconRequest();
    if (!req) return;
    try {
      const r = await fetch('/api/llm/director/retcon', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-mp-game': g.views.top.player },
        body: JSON.stringify({ request: req }),
      });
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { narration?: string; proposal?: unknown };
      if (!j.narration) throw new Error('sem narração');
      await g.act({ type: 'director.retcon', requestId: req.id, narration: j.narration, proposal: j.proposal });
    } catch (e) {
      g.toast(`O Diretor não narrou a intervenção (${(e as Error).message}); ela fica registrada sem causa.`, 'neutral');
    }
  };
  const stateSel = (label: string, value: string, onChange: (v: string) => void) => (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {stateList.map(([id, s]) => (
          <option key={id} value={id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <div className="editor-manual">
      <p className="small quiet">Mude o mundo à mão. Toda intervenção entra na Crônica como fato histórico e pode ser desfeita uma vez.</p>
      <label className="field">
        <span>Operação</span>
        <select
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as OpKind);
            g.setEditorSelection([]);
            setPending(null);
          }}
        >
          {OPS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      {kind === 'transfer_province' && (
        <>
          <p className="pick">{province ? <b>{pName(province)}</b> : 'Clique numa província no mapa.'}</p>
          {stateSel('Novo dono', to, setTo)}
        </>
      )}
      {['state_religion', 'government', 'ideology', 'numbers', 'kill_character', 'reform', 'movement_strength'].includes(kind) && stateSel('Estado', state, setState)}
      {kind === 'state_religion' && (
        <label className="field">
          <span>Religião</span>
          <select value={religion} onChange={(e) => setReligion(e.target.value)}>
            {[...c.religion].map(([id, r]) => (
              <option key={id} value={id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'government' && (
        <label className="field">
          <span>Governo</span>
          <select value={gov} onChange={(e) => setGov(e.target.value as Government)}>
            {GOVERNMENTS.map((x) => (
              <option key={x} value={x}>
                {GOVERNMENT_PT[x]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'ideology' && (
        <label className="field">
          <span>Ideologia</span>
          <select value={ideo} onChange={(e) => setIdeo(e.target.value as Ideology)}>
            {IDEOLOGIES.map((x) => (
              <option key={x} value={x}>
                {IDEOLOGY_PT[x]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'numbers' && (
        <>
          <label className="field">
            <span>Campo</span>
            <select value={field} onChange={(e) => setField(e.target.value as EditorNumberField)}>
              {NUM_FIELDS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Novo valor</span>
            <input type="number" value={num} onChange={(e) => setNum(Number(e.target.value))} />
          </label>
        </>
      )}
      {kind === 'kill_character' && (
        <label className="field">
          <span>Personagem</span>
          <select value={character} onChange={(e) => setCharacter(e.target.value)}>
            <option value="">escolha…</option>
            {(info?.characters ?? []).map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name} ({ch.title || ch.role})
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'force_peace' && (
        <label className="field">
          <span>Guerra</span>
          <select value={war} onChange={(e) => setWar(e.target.value)}>
            <option value="">escolha…</option>
            {g.views.wars.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'reform' && (
        <>
          <label className="field">
            <span>Reforma</span>
            <select value={reform} onChange={(e) => setReform(e.target.value as ReformId)}>
              {REFORM_IDS.map((r) => (
                <option key={r} value={r}>
                  {REFORM_PT[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Nível (0–3)</span>
            <input type="number" min={0} max={3} value={level} onChange={(e) => setLevel(Math.max(0, Math.min(3, Number(e.target.value))))} />
          </label>
        </>
      )}
      {kind === 'movement_strength' && (
        <>
          <label className="field">
            <span>Movimento</span>
            <select value={movement} onChange={(e) => setMovement(e.target.value)}>
              <option value="">escolha…</option>
              {(info?.movements ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (força {m.strength})
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Nova força (0–100)</span>
            <input type="number" min={0} max={100} value={num} onChange={(e) => setNum(Number(e.target.value))} />
          </label>
        </>
      )}
      {kind === 'create_state' && (
        <>
          <p className="pick">{selection.length ? `${selection.length} província(s) selecionada(s): ${selection.slice(0, 4).map(pName).join(', ')}${selection.length > 4 ? '…' : ''}` : 'Clique nas províncias do novo Estado no mapa.'}</p>
          <div className="grid2">
            <label className="field">
              <span>Código</span>
              <input value={newState.id} maxLength={3} onChange={(e) => setNewState({ ...newState, id: e.target.value.toUpperCase() })} />
            </label>
            <label className="field">
              <span>Cor</span>
              <input type="color" value={newState.color} onChange={(e) => setNewState({ ...newState, color: e.target.value })} />
            </label>
          </div>
          <label className="field">
            <span>Nome</span>
            <input value={newState.name} onChange={(e) => setNewState({ ...newState, name: e.target.value })} />
          </label>
          <label className="field">
            <span>Governante</span>
            <input value={newState.rulerName} onChange={(e) => setNewState({ ...newState, rulerName: e.target.value })} />
          </label>
          <div className="grid2">
            <label className="field">
              <span>Cultura</span>
              <select value={newState.culture} onChange={(e) => setNewState({ ...newState, culture: e.target.value })}>
                {[...c.culture].map(([id, x]) => (
                  <option key={id} value={id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Religião</span>
              <select value={newState.religion} onChange={(e) => setNewState({ ...newState, religion: e.target.value })}>
                {[...c.religion].map(([id, x]) => (
                  <option key={id} value={id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="field">
            <span>Governo</span>
            <select value={newState.government} onChange={(e) => setNewState({ ...newState, government: e.target.value as Government })}>
              {GOVERNMENTS.map((x) => (
                <option key={x} value={x}>
                  {GOVERNMENT_PT[x]}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {pending ? (
        <div className="confirm">
          <p className="serif">{pending.summary}</p>
          {g.llm.online && (
            <label className="field">
              <span>Na Crônica</span>
              <select id="editor-narrated" value={narrated ? 'narrated' : 'silent'} onChange={(e) => setNarrated(e.target.value === 'narrated')}>
                <option value="narrated">Narrada: o Diretor inventa uma causa da época e o mundo pode reagir</option>
                <option value="silent">Silenciosa: só o registro da mudança</option>
              </select>
            </label>
          )}
          <div className="row gap">
            <button className="btn primary small" onClick={confirm}>
              Confirmar intervenção
            </button>
            <button className="btn small ghost" onClick={() => setPending(null)}>
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button className="btn small" onClick={prepare}>
          Revisar intervenção
        </button>
      )}
    </div>
  );
}
