// Builds the save the war-050 e2e loads (spec 0.5.0 § 1): Spain at war with Portugal (a British ultimatum running, a
// Portuguese peace letter, the score against Spain), the Carlist rising, Spain's own demand to Morocco, a French
// demand on Spain that Spain resisted, and an Austro-Sardinian war to intervene in.
// Usage: npx tsx e2e/war-050-save.ts <out.json>
import { writeFileSync } from 'node:fs';
import { Ctx, GameHost, startCivilWar, startPlay, startWar } from '@mp/engine';

const out = process.argv[2] ?? 'war-050-save.json';
const h = new GameHost();
h.newGame({ seed: 'war-050', playerState: 'ESP' });
const s = h.state;
// Britain has a stake in Portugal: declaring on it brings an ultimatum
const G = s.states.GBR;
G.strategy = { ...(G.strategy ?? { expand: 0, industrialize: 0, reform: 0, contain: [] }), align: ['POR'], contain: G.strategy?.contain ?? [], riskTolerance: 2 } as never;
new Ctx(s).setRelation('GBR', 'POR', 50);
new Ctx(s).setRelation('GBR', 'ESP', 0);
s.diplomacy.treaties = s.diplomacy.treaties.filter((t) => !(t.members.includes('GBR') && t.members.includes('POR') && t.type === 'alliance'));
const r = h.act({ type: 'war.declare', target: 'POR', goal: { kind: 'conquer', by: 'ESP', target: 'POR' } });
if (!r.ok) throw new Error(r.text);
const w = Object.values(s.wars).find((x) => x.attackers.includes('ESP') && x.defenders.includes('POR'))!;
w.warScore = -45;
w.exhaustion.ESP = 38;
w.exhaustion.POR = 64;
// a Portuguese letter: its demands, with the score against Spain
const ctx = new Ctx(s);
const porProvince = ctx.provincesOf('ESP').find((p) => ctx.adjacency(p).some((n) => s.provinces[n]?.owner === 'POR') && p !== s.states.ESP.capital);
s.diplomacy.incoming.push({ id: 'msg-e2e-peace', from: 'POR', to: 'ESP', action: 'propose_peace', turn: s.meta.turn, expiresTurn: s.meta.turn + 3, text: 'Portugal propõe a paz.', params: { war: w.id, terms: [...(porProvince ? [{ kind: 'province', province: porProvince, to: 'POR' }] : []), { kind: 'indemnity' }], winner: 'def' } });
// the Carlists rise
const carl = s.movements['ESP.carlists'];
if (carl) {
  carl.strength = 70;
  const cw = startCivilWar(new Ctx(s), 'ESP', carl.id);
  if (cw) cw.warScore = 0;
}
// Spain demands from Morocco (deadline far), France demands from Spain (resisted)
// Morocco strong enough not to yield at once (ratio between the thresholds), so the deadline flow is visible
s.states.MOR.army.size *= 4;
const p1 = startPlay(new Ctx(s), 'ESP', 'MOR', { kind: 'humiliate', by: 'ESP', target: 'MOR' });
if (p1) p1.deadlineTurn = s.meta.turn + 2;
startPlay(new Ctx(s), 'FRA', 'ESP', { kind: 'humiliate', by: 'FRA', target: 'ESP' });
const pe = s.pendingEvents.find((x) => x.event.id === 'system.play_demand');
if (pe) h.act({ type: 'event.choose', uid: pe.uid, choiceId: 'resist' });
// someone else's war
startWar(new Ctx(s), 'AUS', 'SAR', { kind: 'conquer', by: 'AUS', target: 'SAR' }, 'core', true);
// only the ultimatum stays pending (the rest would stack modals on load)
s.pendingEvents = s.pendingEvents.filter((x) => x.event.id === 'system.war_ultimatum');
writeFileSync(out, JSON.stringify(h.save()));
console.log(JSON.stringify({ out, wars: Object.values(s.wars).map((x) => x.name), events: s.pendingEvents.map((x) => x.event.id), ultimatums: w.ultimatums?.map((u) => u.by) }));
