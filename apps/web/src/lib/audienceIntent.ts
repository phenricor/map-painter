// The topic an audience should open on (spec 0.5.0 dip-4: "Conversar" on a proposal opens the audience already on
// its subject). Set just before g.openAudience(target); the audience reads it for that target once, at mount.
let intent: { target: string; topic: string; params?: Record<string, unknown> } | null = null;

export function setAudienceIntent(target: string, topic: string, params?: Record<string, unknown>): void {
  intent = { target, topic, params };
}

export function peekAudienceIntent(target: string): { topic: string; params?: Record<string, unknown> } | null {
  return intent && intent.target === target ? intent : null;
}

export function clearAudienceIntent(): void {
  intent = null;
}
