// Blocs with a name of their own (player request): the leader names its customs union or confederation; nobody else can.
import { describe, expect, it } from 'vitest';
import { Ctx, GameHost, addTreaty, allBlocs, syncBlocs } from '../src/index';

describe('naming a bloc', () => {
  it('the leader names it (logged action); a member that does not lead cannot', () => {
    const h = new GameHost();
    h.newGame({ seed: 'bloc-name', playerState: 'ESP' });
    const ctx = new Ctx(h.state);
    const t = addTreaty(ctx, 'customs_union', ['ESP', 'POR'])!;
    syncBlocs(ctx);
    expect(allBlocs(new Ctx(h.state)).find((b) => b.treatyId === t.id)!.renamable).toBe(true);
    const r = h.act({ type: 'bloc.rename', treatyId: t.id, name: '  Império   Espanhol ' });
    expect(r.ok).toBe(true);
    expect(h.state.diplomacy.treaties.find((x) => x.id === t.id)!.name).toBe('Império Espanhol');
    expect(allBlocs(new Ctx(h.state)).find((b) => b.treatyId === t.id)!.name).toBe('Império Espanhol');
    const u = addTreaty(ctx, 'customs_union', ['FRA', 'ESP'])!;
    expect(h.act({ type: 'bloc.rename', treatyId: u.id, name: 'Outro' }).ok).toBe(false);
    expect(h.act({ type: 'bloc.rename', treatyId: t.id, name: '   ' }).ok).toBe(false);
  });
});
