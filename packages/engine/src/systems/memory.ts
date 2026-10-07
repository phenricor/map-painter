// Campaign memory (docs/DECISIONS.md "Memória da campanha"). Every LLM call is stateless: whatever the model
// must remember between calls lives here, owned and capped by the engine, and is rendered back into the
// prompts. The LLM only *proposes* notes; this module validates scope, size and volume before storing them.
import type { MemoryNote, MemoryNoteInput, MemorySource } from '@mp/shared';
import { formatDatePt } from '@mp/shared';
import type { Ctx } from '../ctx';

export const MEMORY_LIMITS = {
  textMax: 280,
  perCall: 4,
  perScope: 10,
  worldScope: 16,
  total: 240,
} as const;

const SCOPE_RE = /^(world|thread|state:[A-Za-z0-9_]+|character:[A-Za-z0-9_.-]+)$/;

/** Ensures the store exists (saves from before v2 that skipped migration, tests building raw states). */
export function memoryStore(ctx: Ctx): { notes: MemoryNote[]; seq: number } {
  if (!ctx.s.memory) ctx.s.memory = { notes: [], seq: 0 };
  return ctx.s.memory;
}

export function scopeValid(ctx: Ctx, scope: string): boolean {
  if (!SCOPE_RE.test(scope)) return false;
  if (scope.startsWith('state:')) return !!ctx.s.states[scope.slice(6)];
  if (scope.startsWith('character:')) return !!ctx.s.characters[scope.slice(10)];
  return true;
}

function clean(text: unknown): string {
  return String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MEMORY_LIMITS.textMax);
}

function capFor(scope: string): number {
  return scope === 'world' || scope === 'thread' ? MEMORY_LIMITS.worldScope : MEMORY_LIMITS.perScope;
}

/** Validates and stores notes. Returns what was kept and why the rest was dropped. */
export function addMemoryNotes(ctx: Ctx, inputs: unknown, source: MemorySource, opts: { pinned?: boolean; allowedScopes?: (scope: string) => boolean } = {}): { added: MemoryNote[]; rejected: string[] } {
  const store = memoryStore(ctx);
  const added: MemoryNote[] = [];
  const rejected: string[] = [];
  if (!Array.isArray(inputs)) return { added, rejected };
  for (const raw of inputs.slice(0, MEMORY_LIMITS.perCall)) {
    const inp = raw as Partial<MemoryNoteInput>;
    const scope = String(inp?.scope ?? '').trim();
    const text = clean(inp?.text);
    if (!text) {
      rejected.push('nota vazia');
      continue;
    }
    if (!scopeValid(ctx, scope)) {
      rejected.push(`escopo inválido: ${scope || '(vazio)'}`);
      continue;
    }
    if (opts.allowedScopes && !opts.allowedScopes(scope)) {
      rejected.push(`escopo não permitido aqui: ${scope}`);
      continue;
    }
    const lower = text.toLowerCase();
    if (store.notes.some((n) => n.scope === scope && n.text.toLowerCase() === lower)) {
      rejected.push('nota repetida');
      continue;
    }
    const note: MemoryNote = { id: `mem_${(store.seq++).toString(36)}`, scope, text, turn: ctx.turn, date: { ...ctx.date }, source };
    if (opts.pinned) note.pinned = true;
    store.notes.push(note);
    added.push(note);
    evict(store, scope);
  }
  if (inputs.length > MEMORY_LIMITS.perCall) rejected.push(`máximo de ${MEMORY_LIMITS.perCall} notas por chamada`);
  return { added, rejected };
}

/** Oldest unpinned notes go first: per scope, then globally. */
function evict(store: { notes: MemoryNote[] }, scope: string): void {
  const inScope = store.notes.filter((n) => n.scope === scope && !n.pinned);
  let excess = inScope.length - capFor(scope);
  for (const n of inScope) {
    if (excess <= 0) break;
    store.notes.splice(store.notes.indexOf(n), 1);
    excess--;
  }
  while (store.notes.length > MEMORY_LIMITS.total) {
    const i = store.notes.findIndex((n) => !n.pinned);
    if (i < 0) break;
    store.notes.splice(i, 1);
  }
}

export function forgetMemory(ctx: Ctx, id: string): boolean {
  const store = memoryStore(ctx);
  const i = store.notes.findIndex((n) => n.id === id);
  if (i < 0) return false;
  store.notes.splice(i, 1);
  return true;
}

export function scopeLabel(ctx: Ctx, scope: string): string {
  if (scope === 'world') return 'Mundo';
  if (scope === 'thread') return 'Fios narrativos em aberto';
  if (scope.startsWith('state:')) return `${ctx.stateName(scope.slice(6))} [${scope.slice(6)}]`;
  if (scope.startsWith('character:')) {
    const ch = ctx.s.characters[scope.slice(10)];
    return ch ? `${ch.name} [${ch.id}]` : scope;
  }
  return scope;
}

/**
 * The slice of memory a prompt needs, as plain text grouped by scope (most recent last, `limit` per scope).
 * Empty string when there is nothing to say.
 */
export function memoryBlock(ctx: Ctx, scopes: string[], limit = 6): string {
  const store = memoryStore(ctx);
  const out: string[] = [];
  for (const scope of [...new Set(scopes)]) {
    const notes = store.notes.filter((n) => n.scope === scope);
    if (!notes.length) continue;
    const pinned = notes.filter((n) => n.pinned);
    const recent = notes.filter((n) => !n.pinned).slice(-Math.max(0, limit - pinned.length));
    out.push(`${scopeLabel(ctx, scope)}:`);
    for (const n of [...pinned, ...recent]) out.push(`- (${formatDatePt(n.date)}${n.pinned ? ', fixada' : ''}) ${n.text}`);
  }
  return out.join('\n');
}

