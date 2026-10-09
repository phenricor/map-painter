// Visual identity of internal politics: one icon and one colour per interest-group type (the same in every country)
// and a round badge with the initial for each party, in the party's own colour.
import type { GroupType } from '@mp/shared';

export const GROUP_COLOR: Record<GroupType, string> = {
  landed: '#86602c',
  clergy: '#7b5ea7',
  military: '#5d7a45',
  capital: '#d6ad3c',
  industry: '#6f7c8a',
  intelligentsia: '#3f8fa8',
  peasantry: '#8f9a3a',
  workers: '#c8693a',
};

const PATHS: Record<GroupType, JSX.Element> = {
  landed: (
    <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 15V4" />
      <path d="M8 4C6.6 3 6.6 1.6 7 1M8 4c1.4-1 1.4-2.4 1-3" />
      <path d="M8 8.5C6.2 8.5 5 7.2 4.6 5.6 6.3 5.7 7.6 6.8 8 8.5zM8 8.5c1.8 0 3-1.3 3.4-2.9-1.7.1-3 1.2-3.4 2.9zM8 12.5c-1.8 0-3-1.3-3.4-2.9 1.7.1 3 1.2 3.4 2.9zM8 12.5c1.8 0 3-1.3 3.4-2.9-1.7.1-3 1.2-3.4 2.9z" />
    </g>
  ),
  clergy: <path d="M8 1.5v13M4 5.5h8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />,
  military: (
    <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M2.5 2.5l8.5 8.5M13.5 2.5L5 11" />
      <path d="M9.3 12.7l3.4-3.4M3.3 9.3l3.4 3.4M11.5 11.5l2 2M4.5 11.5l-2 2" />
    </g>
  ),
  capital: (
    <g fill="none" stroke="currentColor" strokeWidth="1.4">
      <ellipse cx="8" cy="4.2" rx="5" ry="2" />
      <path d="M3 4.2v3.4c0 1.1 2.2 2 5 2s5-.9 5-2V4.2M3 7.6v3.6c0 1.1 2.2 2 5 2s5-.9 5-2V7.6" />
    </g>
  ),
  industry: (
    <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round">
      <path d="M1.5 14.5h13" />
      <path d="M2.5 14.5V8.3l3.6 2.2V8.3l3.6 2.2V2.5h2.6v12" />
    </g>
  ),
  intelligentsia: (
    <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.8 1.8C8.5 2.6 4.6 6.8 3.6 12.6" />
      <path d="M13.8 1.8c-.6 4.4-3.4 7.6-8.2 8.4" />
      <path d="M3.6 12.6l-1.3 2" />
    </g>
  ),
  peasantry: (
    <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M6 11.6C2.6 9.4 2.8 4.6 6.4 2.8c3-1.5 6.6-.1 7.2 2.6-2-1.3-4.9-1.1-6.3.8-1.3 1.8-.9 3.9.6 5" />
      <path d="M6 11.6l-3.2 2.8" />
    </g>
  ),
  workers: (
    <g fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.3 6.7l-6.8 6.8" />
      <path d="M6.6 3.6l2.2-2.1 5.7 5.7-2.2 2.1z" />
    </g>
  ),
};

export function GroupIcon({ type, size = 'md', label }: { type: GroupType; size?: 'sm' | 'md' | 'lg'; label?: string }) {
  return (
    <i className={`gicon ${size}`} style={{ background: GROUP_COLOR[type] }} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox="0 0 16 16">{PATHS[type]}</svg>
    </i>
  );
}

/** the party's initial(s) in its colour: "Saquaremas" → S; two parties with the same initial get two letters */
export function PartyBadge({ name, color, size = 'md', initials }: { name: string; color: string; size?: 'sm' | 'md' | 'lg'; initials?: string }) {
  return (
    <i className={`pbadge ${size}`} style={{ background: color }} aria-hidden>
      {initials ?? name.replace(/^(Partido|Os|As|O|A)\s+/i, '').slice(0, 1).toUpperCase()}
    </i>
  );
}

/** initials for a list of parties: one letter, two where the first letters clash */
export function partyInitials(names: { id: string; name: string }[]): Record<string, string> {
  const strip = (n: string) => n.replace(/^(Partido|Os|As|O|A)\s+/i, '');
  const first = names.map((p) => strip(p.name).slice(0, 1).toUpperCase());
  return Object.fromEntries(names.map((p, i) => [p.id, first.filter((x) => x === first[i]).length > 1 ? strip(p.name).slice(0, 2).replace(/^./, (c) => c.toUpperCase()) : first[i]]));
}
