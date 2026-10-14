// Spec 0.5.0 § 5 (usr-1, evt-1..evt-7, evt-13): the Director's congresses have substance, mediations need a dispute,
// slots are coherent (own/target provinces, movement kinds, coast, colonies, offices), the "_alt" variants do not
// name people out of place, and the fallback follows the trigger.
import { describe, expect, it } from 'vitest';
import type { DiploPlay, GameState, StateId } from '@mp/shared';
import { THEMES } from '@mp/shared';
import type { GeneratorTemplate } from '@mp/content';
import { loadContent } from '@mp/content';
import { Ctx, applyEffects, bindingsFor, chooseEvent, convokeCongress, evaluate, fallbackProposals, fillTemplateSlots, intakeProposal, startWar, triggerFamily, validateProposal } from '../src/index';
import type { ProposalItem } from '../src/index';
import { disputeBetween, mediate } from '../src/systems/mediation';
import { fresh, playerAmbition } from './helpers';

const content = loadContent();
const templates = content.generators as GeneratorTemplate[];
const tpl = (id: string) => templates.find((t) => t.id === id)!;

function item(title: string, effects: unknown[], anchors: string[]): ProposalItem {
  return {
    kind: 'opportunity',
    title,
    text: 'As chancelarias discutem a questão e sugerem que as potências se reúnam para tratar dela antes que seja tarde.',
    anchors,
    theme: 'hegemony',
    expiresInTurns: 4,
    choices: [
      { id: 'convene', label: 'Convocar as potências', effects },
      { id: 'no', label: 'Recusar', effects: [] },
    ],
  };
}

describe('usr-1 — the Director convokes congresses with substance', () => {
  it('"Tânger" during a Spanish-Moroccan war opens a peace congress with Spain and Morocco and peace proposals', () => {
    const s = fresh('usr1-tangier', 'ESP');
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'ESP', 'MOR', { kind: 'conquer', by: 'ESP', target: 'MOR' }, 'none', false);
    // spec 0.18.0 paz-12: the congress offers terms within the score against Morocco, which comes from the land Spain holds
    for (const pid of ctx.provincesOf('MOR')) if (pid !== s.states.MOR.capital) s.provinces[pid].controller = 'ESP';
    const res = intakeProposal(ctx, 'req-tangier', { opportunities: [item('Tânger e o Estreito', [['diplo.convokeCongress', 'Tânger e o Estreito', ['GBR', 'FRA']], ['state.treasury', -5]], ['ESP', 'PROV_TANGIER'])] });
    expect(res.rejections).toEqual([]);
    const pe = s.pendingEvents.find((p) => p.event.source === 'director')!;
    expect(pe.event.choices[0].tooltipEffects).toMatch(/Congresso de paz/);
    expect(chooseEvent(ctx, pe.uid, 'convene')).toBeNull();
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.topic === 'Tânger e o Estreito')!;
    expect(c).toBeTruthy();
    expect(c.kind).toBe('war');
    expect(c.warId).toBe(w.id);
    expect(c.members).toContain('ESP');
    expect(c.members).toContain('MOR');
    expect(c.parties).toEqual(['ESP', 'MOR']);
    expect(c.proposals.length).toBeGreaterThanOrEqual(2);
    expect(c.proposals.some((p) => /Paz branca/.test(p.description))).toBe(true);
    expect(c.proposals.some((p) => /Declaração conjunta/.test(p.description))).toBe(false);
  });

  it('a war id in the options ties any topic to that war', () => {
    const s = fresh('usr1-warid', 'GBR');
    const ctx = new Ctx(s);
    const w = startWar(ctx, 'SAR', 'AUS', { kind: 'conquer', by: 'SAR', target: 'AUS' }, 'none', false);
    const res = validateProposal(ctx, { opportunities: [item('A paz da Itália', [['diplo.convokeCongress', 'A paz da Itália', ['FRA'], { war: w.id }]], ['GBR'])] });
    expect(res.rejections).toEqual([]);
  });

  it('a congress with no live war nor treaty under revision is rejected by the validator, with the reason logged', () => {
    const s = fresh('usr1-empty', 'GBR');
    const ctx = new Ctx(s);
    const raw = { opportunities: [item('A harmonia da Europa', [['diplo.convokeCongress', 'A harmonia da Europa', ['GBR', 'FRA']]], ['GBR'])] };
    const v = validateProposal(ctx, raw);
    expect(v.accepted).toEqual([]);
    expect(v.rejections[0].code).toBe('no_substance');
    intakeProposal(ctx, 'req-empty', raw);
    expect(s.director.rejections.some((r) => r.reason.startsWith('no_substance'))).toBe(true);
    expect(s.diplomacy.congresses.some((c) => c.topic === 'A harmonia da Europa')).toBe(false);
  });

  it('the generic proposal is only the re-founding of the concert (no prestige for whoever convoked it)', () => {
    const s = fresh('usr1-generic', 'GBR');
    const ctx = new Ctx(s);
    const c = convokeCongress(ctx, { topic: 'A partilha da África', members: ['FRA', 'PRU'], convokedBy: 'GBR', kind: 'generic' })!;
    expect(c.proposals).toHaveLength(1);
    expect(c.proposals[0].description).toMatch(/^Reafirmar o concerto/);
    expect(JSON.stringify(c.proposals[0].effects)).not.toMatch(/prestige/);
  });
});

describe('evt-1 / evt-6 — real mediation; choices keep their promises', () => {
  it('without a dispute, the mediation template is not chosen', () => {
    const s = fresh('evt1-none', 'SWI');
    s.wars = {};
    s.diplomacy.plays = [];
    for (const k of Object.keys(s.worldFlags)) if (k.startsWith('acq:')) delete s.worldFlags[k];
    const ctx = new Ctx(s);
    expect(fillTemplateSlots(ctx, tpl('gen.neutral_mediation'))).toBeUndefined();
    const amb = playerAmbition(s, 'SWI');
    for (let t = 1; t <= 12; t++) {
      s.meta.turn = t;
      const items = fallbackProposals(new Ctx(s), amb, { opportunities: 99, complications: 99 });
      expect(items.some((i) => (i as ProposalItem & { _template?: string })._template === 'gen.neutral_mediation')).toBe(false);
    }
    // and an LLM mediation between two states at peace is rejected
    const v = validateProposal(ctx, { opportunities: [item('Mediar', [['diplo.mediate', 'GBR', 'FRA']], ['SWI'])] });
    expect(v.rejections[0]?.code).toBe('no_substance');
  });

  it('with a dispute, the choice convokes the mediation (a war becomes a peace congress)', () => {
    const s = fresh('evt1-war', 'SWI');
    const ctx = new Ctx(s);
    ctx.setRelation('SWI', 'FRA', 60);
    ctx.setRelation('SWI', 'AUS', -40);
    const w = startWar(ctx, 'AUS', 'FRA', { kind: 'conquer', by: 'AUS', target: 'FRA' }, 'none', false);
    const slots = fillTemplateSlots(ctx, tpl('gen.neutral_mediation'))!;
    expect(slots).toBeTruthy();
    expect(disputeBetween(ctx, slots.$ALLY!, slots.$RIVAL!)?.kind).toBe('war');
    const mediateChoice = tpl('gen.neutral_mediation').choices.find((c) => c.id === 'mediate')!;
    const bound = JSON.parse(JSON.stringify(mediateChoice.effects).replaceAll('"$ALLY"', JSON.stringify(slots.$ALLY)).replaceAll('"$RIVAL"', JSON.stringify(slots.$RIVAL)));
    applyEffects(bound, ctx, 'SWI', { $THIS: 'SWI' }, { source: 'fallback' });
    const c = s.diplomacy.congresses.find((x) => x.status === 'open' && x.warId === w.id)!;
    expect(c).toBeTruthy();
    expect(c.kind).toBe('war');
    expect(c.convokedBy).toBe('SWI');
  });

  it('an open demand ends in a mediated settlement', () => {
    const s = fresh('evt1-play', 'SWI');
    const ctx = new Ctx(s);
    const play: DiploPlay = { id: 'pl_test', by: 'AUS', target: 'SAR', goal: { kind: 'humiliate', by: 'AUS', target: 'SAR' }, demand: 'desculpas públicas', startTurn: 0, deadlineTurn: 3, att: ['AUS'], def: ['SAR'], decided: [], status: 'open' };
    s.diplomacy.plays = [play];
    expect(disputeBetween(ctx, 'SAR', 'AUS')?.kind).toBe('play');
    expect(mediate(ctx, 'SWI', 'SAR', 'AUS')).toBe(true);
    expect(play.status).toBe('compromise');
  });

  it('content: key verbs of the labels (conference, mediation, treaty, regency, commission, autonomy, dismiss, abandon, propose) match the effects', () => {
    const RULES: [RegExp, string[]][] = [
      [/confer[êe]ncia|convocar (o|um) congresso|congresso de paz/, ['diplo.convokeCongress', 'diplo.mediate', 'diplo.convokeCrisis']],
      [/\bmedia(r|ção|dor)/, ['diplo.mediate', 'diplo.convokeCongress', 'event.schedule']],
      [/(assinar|firmar|propor|negociar)\b.*\b(tratado|pacto|acordo de limites)/, ['diplo.treaty']],
      [/regência/, ['state.setRuler', 'character.role']],
      [/comissão/, ['state.reform', 'state.law', 'character.role', 'diplo.treaty']],
      [/autonomia/, ['state.reform', 'state.law']],
      [/\bdemitir|\bdestituir/, ['character.role']],
      [/abandonar os postos/, ['colony.release']],
      [/^propor\b/, ['diplo.treaty', 'diplo.convokeCongress', 'diplo.mediate', 'state.reform', 'state.law']],
    ];
    const names = (effects: unknown[]): Set<string> => {
      const out = new Set<string>();
      for (const e of effects) {
        if (!Array.isArray(e)) continue;
        out.add(String(e[0]));
        if (e[0] === 'as') for (const n of names(e.slice(2))) out.add(n);
      }
      return out;
    };
    const all: { id: string; choices: { label: string; effects: unknown[] }[] }[] = [...templates, ...content.events];
    const bad: string[] = [];
    for (const x of all)
      for (const c of x.choices) {
        const label = c.label.toLowerCase();
        const has = names(c.effects);
        for (const [rx, need] of RULES) if (rx.test(label) && !need.some((n) => has.has(n))) bad.push(`${x.id}: "${c.label}" promete ${rx} sem ${need.join('|')}`);
      }
    expect(bad).toEqual([]);
  });
});

describe('evt-2 to evt-5 — coherent slots', () => {
  it('200 fallback draws: no development in foreign provinces, no movement of a kind outside the list, nothing naval for a landlocked state', () => {
    const players: StateId[] = ['SAR', 'PRU', 'SWI', 'BAV', 'ESP', 'GBR', 'AUS', 'RUS', 'OTT', 'POR', 'DEN', 'SAX', 'NLD', 'SRB', 'SIC', 'HUN'].filter((p) => content.ambitions.some((a) => a.state === p));
    const DEV = new Set(['province.development', 'province.industry', 'province.infrastructure', 'province.literacy']);
    let n = 0;
    const seenTemplates = new Set<string>();
    for (const P of players) {
      const s: GameState = fresh(`evt2-${P}`, P);
      const amb = playerAmbition(s, P);
      // a little history so the slots have something to work with (a lost war, a strong movement)
      s.states[P].flags.lost_war = 0;
      for (let t = 1; t <= 16; t++) {
        s.meta.turn = t;
        const ctx = new Ctx(s);
        const coastal = evaluate(['coastal', P], ctx);
        for (const it of fallbackProposals(ctx, amb, { opportunities: 99, complications: 99 }, t % 4 === 0 ? { kind: 'peace', detail: 'lost' } : undefined)) {
          n++;
          const t0 = tpl((it as ProposalItem & { _template?: string })._template!);
          seenTemplates.add(t0.id);
          for (const c of it.choices)
            for (const e of c.effects as unknown[][]) {
              if (DEV.has(String(e[0]))) expect(s.provinces[ctx.resolveProvince(String(e[1]))].owner, `${t0.id}: ${e[0]} em ${e[1]}`).toBe(P);
              if (String(e[0]).startsWith('movement.') && t0.movementKinds) expect(t0.movementKinds, `${t0.id}: ${s.movements[String(e[1])].kind}`).toContain(s.movements[String(e[1])].kind);
              if (e[0] === 'state.navy' || e[0] === 'colony.release') expect(coastal, `${t0.id} para ${P} sem costa`).toBe(true);
            }
          if (t0.themes.includes('naval')) expect(coastal, `${t0.id} (naval) para ${P} sem costa`).toBe(true);
        }
      }
    }
    expect(n).toBeGreaterThanOrEqual(200);
    expect(seenTemplates.size).toBeGreaterThanOrEqual(20);
  });

  it('"Demitir" replaces the head of government (character.role none clears the office and names a substitute)', () => {
    const s = fresh('evt5-dismiss', 'GBR');
    const ctx = new Ctx(s);
    const before = s.states.GBR.headOfGovernment!;
    expect(before).toBeTruthy();
    const slots = fillTemplateSlots(ctx, tpl('gen.minister_scandal'))!;
    expect(slots.$MINISTER).toBe(before);
    const dismiss = tpl('gen.minister_scandal').choices.find((c) => c.id === 'dismiss')!;
    const bound = JSON.parse(JSON.stringify(dismiss.effects).replaceAll('"$MINISTER"', JSON.stringify(before)));
    applyEffects(bound, ctx, 'GBR', { $THIS: 'GBR' }, { source: 'fallback' });
    const after = s.states.GBR.headOfGovernment!;
    expect(after).toBeTruthy();
    expect(after).not.toBe(before);
    expect(s.characters[before].role).toBe('none');
    expect(s.characters[after].role).toBe('head_of_government');
    expect(s.characters[after].died).toBeFalsy();
  });

  it('"Abandonar os postos" gives the colony back to the natives', () => {
    // find a state with an overseas province that can be given up
    const s = fresh('evt4-colony', 'GBR');
    const ctx = new Ctx(s);
    const P = ['GBR', 'POR', 'ESP', 'NLD', 'FRA'].find((x) => {
      s.meta.playerState = x;
      return !!fillTemplateSlots(new Ctx(s), tpl('gen.colonial_revolt'));
    })!;
    expect(P).toBeTruthy();
    const slots = fillTemplateSlots(new Ctx(s), tpl('gen.colonial_revolt'))!;
    const pid = slots.$COLONY_PROVINCE!;
    expect(s.provinces[pid].owner).toBe(P);
    const abandon = tpl('gen.colonial_revolt').choices.find((c) => c.id === 'abandon')!;
    const bound = JSON.parse(JSON.stringify(abandon.effects).replaceAll('"$COLONY_PROVINCE"', JSON.stringify(pid)));
    applyEffects(bound, new Ctx(s), P, { $THIS: P }, { source: 'fallback' });
    expect(s.provinces[pid].owner).not.toBe(P);
    expect(s.states[s.provinces[pid].owner].flags.native).toBeDefined();
    void ctx;
  });

  it('development effects proposed for a foreign province are rejected', () => {
    const s = fresh('evt2-foreign', 'SAR');
    const ctx = new Ctx(s);
    const milan = ctx.resolveProvince('PROV_MILAN');
    expect(s.provinces[milan].owner).not.toBe('SAR');
    const v = validateProposal(ctx, { opportunities: [item('Uma ferrovia em Milão', [['province.infrastructure', milan, 1], ['state.treasury', -10]], ['SAR'])] });
    expect(v.rejections[0]?.code).toBe('no_substance');
  });
});

describe('evt-7 — coherent "_alt" variants', () => {
  it('content: the "_alt" variants name no fixed historical character outside the allowed list', () => {
    const TITLES = new Set(['Paxá', 'Conde', 'Duque', 'Príncipe', 'Arquiduque', 'Rainha', 'Barão', 'Lord', 'Lorde', 'Sultão', 'Imperatriz', 'Infante', 'Infanta', 'Princesa', 'Grão', 'Sir', 'Visconde', 'Marquês', 'Bei', 'Emir', 'Papa', 'Rei', 'Czar', 'Tsar', 'Khan', 'Imperador', 'Duquesa', 'Arquiduquesa', 'Rani', 'Shah', 'Xá']);
    const places = new Set<string>();
    for (const st of content.states) for (const w of st.name.split(/\s+/)) places.add(w);
    for (const p of content.provinces) for (const w of p.name.split(/\s+/)) places.add(w);
    const surnames = new Set(['Cavour', 'Pašić', 'Princip', 'Hötzendorf', 'Berchtold', 'Bruck', 'Bismarck', 'Garibaldi']);
    for (const c of [...content.characters, ...content.waiting]) {
      const ws = c.name
        .split(/\s+/)
        .map((w) => w.replace(/[,.]/g, ''))
        .filter((w) => w.length >= 4 && /^\p{Lu}/u.test(w) && !TITLES.has(w) && !/^[IVXL]+$/.test(w));
      const last = ws[ws.length - 1];
      if (last && !places.has(last)) surnames.add(last);
    }
    const ALLOWED: Record<string, string[]> = {
      'scripted.oriental_crisis_1840_alt': ['Reşid', 'Ibrahim'],
      'scripted.bonapartist_coup_alt': ['Bonaparte', 'Cavaignac'],
      'scripted.austro_prussian_rivalry_alt': ['Bismarck'],
      'scripted.expedition_of_the_thousand_alt': ['Garibaldi', 'Crispi', 'Pilo'],
      'scripted.ems_dispatch_alt': ['Carlos'],
    };
    const bad: string[] = [];
    for (const e of content.events) {
      if (!e.id.endsWith('_alt') && !e.variantOf) continue;
      const text = `${e.title} ${e.text} ${e.choices.map((c) => c.label).join(' ')}`;
      for (const name of surnames) {
        if (!new RegExp(`(^|[^\\p{L}])${name}($|[^\\p{L}])`, 'u').test(text)) continue;
        if (!(ALLOWED[e.id] ?? []).includes(name)) bad.push(`${e.id}: ${name}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('triggers check the facts: score for Berlin, a lost war for the Commune, a live heir for Sarajevo', () => {
    const ev = (id: string) => content.events.find((e) => e.id === id)!;
    expect(JSON.stringify(ev('scripted.congress_of_berlin').trigger)).toMatch(/"warScore","RUS","OTT"/);
    expect(JSON.stringify(ev('scripted.paris_commune_alt').trigger)).toMatch(/lostWarRecently/);
    expect(JSON.stringify(ev('scripted.first_balkan_war_alt').trigger)).toMatch(/\["atWar","OTT"\]/);
    expect(JSON.stringify(ev('scripted.sarajevo_alt').trigger)).toMatch(/\["characterAlive","\$HEIR"\]/);
    // Berlin does not fire on a war that has barely begun
    const s = fresh('evt7-berlin', 'GBR');
    const ctx = new Ctx(s);
    startWar(ctx, 'RUS', 'OTT', { kind: 'conquer', by: 'RUS', target: 'OTT' }, 'none', false);
    s.meta.date = { year: 1877, month: 6 };
    const host = ['PRU', 'AUS', 'FRA', 'GBR'].find((x) => !ctx.atWar(x))!;
    expect(evaluate(ev('scripted.congress_of_berlin').trigger, ctx, bindingsFor(ctx, host))).toBe(false);
    s.wars[Object.keys(s.wars).find((k) => s.wars[k].attackers.includes('RUS') && s.wars[k].defenders.includes('OTT'))!].warScore = 40;
    expect(evaluate(ev('scripted.congress_of_berlin').trigger, ctx, bindingsFor(ctx, host))).toBe(true);
  });

  it('Sarajevo kills the heir and turns the ultimatum into an event with a deadline', () => {
    const s = fresh('evt7-sarajevo', 'GBR');
    const ctx = new Ctx(s);
    const who = ctx.liveStates().find((x) => s.states[x].heir && !s.characters[s.states[x].heir!]?.died)!;
    const heir = s.states[who].heir!;
    const def = content.events.find((e) => e.id === 'scripted.sarajevo_alt')!;
    const ult = def.choices.find((c) => c.id === 'ultimatum')!;
    expect(JSON.stringify(ult.effects)).not.toMatch(/declareWar/);
    applyEffects(ult.effects, ctx, who, bindingsFor(ctx, who), { source: 'scripted' });
    expect(s.characters[heir].died).toBeTruthy();
    expect(s.states[who].flags.sarajevo_ultimatum).toBeDefined();
    expect(s.worldFlags[`sched:scripted.sarajevo_alt_reply:${who}`]).toBe(s.meta.turn + 2);
    const reply = content.events.find((e) => e.id === 'scripted.sarajevo_alt_reply')!;
    expect(reply.choices.find((c) => c.default)!.id).toBe('accept');
    expect(reply.choices.some((c) => JSON.stringify(c.effects).includes('diplo.declareWar'))).toBe(true);
  });
});

describe('evt-13 — the fallback follows the trigger', () => {
  it('a defeat trigger picks a template of the "defeat" family', () => {
    const P = 'SAR';
    const s = fresh('evt13-defeat', P);
    s.meta.turn = 10;
    s.states[P].flags.lost_war = 9;
    s.worldFlags[`beaten:${P}:AUS`] = 9;
    const ctx = new Ctx(s);
    ctx.setRelation(P, 'AUS', -50);
    const amb = playerAmbition(s, P);
    const defeat = new Set(templates.filter((t) => t.families?.includes('defeat')).map((t) => t.id));
    expect(triggerFamily({ kind: 'peace', detail: 'lost' })).toBe('defeat');
    for (let t = 10; t < 16; t++) {
      s.meta.turn = t;
      const items = fallbackProposals(new Ctx(s), amb, { opportunities: 99, complications: 99 }, { kind: 'peace', detail: 'lost' });
      const opp = items.find((i) => i.kind === 'opportunity')!;
      expect(defeat.has((opp as ProposalItem & { _template?: string })._template!), (opp as ProposalItem & { _template?: string })._template).toBe(true);
    }
  });

  it('the editor trigger maps to the kind of change', () => {
    expect(triggerFamily({ kind: 'editor', detail: 'transfer_province: Milão passou de Áustria para Sardenha' })).toBe('editor_borders');
    expect(triggerFamily({ kind: 'editor', detail: 'government: França tornou-se república' })).toBe('editor_regime');
    expect(triggerFamily({ kind: 'editor', detail: 'numbers: Prússia: tesouro passa a 10' })).toBe('editor');
    expect(triggerFamily({ kind: 'agenda' })).toBeUndefined();
  });

  it('content: at least 3 opportunities and 3 complications per ambition theme', () => {
    for (const th of THEMES) {
      expect(templates.filter((t) => t.kind === 'opportunity' && t.themes.includes(th)).length, `${th} oportunidades`).toBeGreaterThanOrEqual(3);
      expect(templates.filter((t) => t.kind === 'complication' && t.themes.includes(th)).length, `${th} complicações`).toBeGreaterThanOrEqual(3);
    }
  });

  it('content: every template compiles, opportunities can be declined for free, conditions and kinds are valid', () => {
    const s = fresh('evt13-compile', 'PRU');
    const ctx = new Ctx(s);
    const res = validateProposal(ctx, {});
    expect(res.rejections).toEqual([]);
    for (const t of templates) {
      expect(t.choices.length, t.id).toBeGreaterThanOrEqual(2);
      if (t.kind === 'opportunity') expect(t.choices.some((c) => c.effects.length === 0), `${t.id}: recusar sem custo`).toBe(true);
      expect(t.choices.filter((c) => c.default).length, `${t.id}: uma escolha padrão`).toBe(1);
      for (const k of t.movementKinds ?? []) expect(['liberal', 'nationalist', 'socialist', 'reactionary', 'clerical', 'separatist', 'pan_national'], t.id).toContain(k);
      for (const k of Object.keys(t.requires ?? {})) expect(['THIS', ...t.slots, 'RULER', 'HEIR', 'MINISTER', 'ANTAGONIST', 'RIVAL', 'ALLY', 'MOVEMENT', 'OWN_PROVINCE', 'TARGET_PROVINCE', 'COLONY_PROVINCE'], `${t.id}: ${k}`).toContain(k);
      const text = `${t.title} ${t.text} ${t.choices.map((c) => c.label).join(' ')}`;
      for (const m of text.matchAll(/\{([A-Z_]+)\}/g)) expect(['STATE', 'CAPITAL', 'YEAR', ...t.slots], `${t.id}: {${m[1]}}`).toContain(m[1]);
      // the slots used in effects are declared
      for (const m of JSON.stringify(t.choices).matchAll(/"\$([A-Z_]+)"/g)) expect(['THIS', 'PLAYER', ...t.slots], `${t.id}: $${m[1]}`).toContain(m[1]);
    }
  });
});
