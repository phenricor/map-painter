import type { GameDate, Month } from './types';

export const START_DATE: GameDate = { year: 1840, month: 1 };
export const END_DATE: GameDate = { year: 1914, month: 12 };

export const MONTHS_PT = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export function dateToIndex(d: GameDate): number {
  return d.year * 12 + (d.month - 1);
}
export function indexToDate(i: number): GameDate {
  return { year: Math.floor(i / 12), month: ((i % 12) + 1) as Month };
}
export function addMonths(d: GameDate, n: number): GameDate {
  return indexToDate(dateToIndex(d) + n);
}
export function monthsBetween(a: GameDate, b: GameDate): number {
  return dateToIndex(b) - dateToIndex(a);
}
export function compareDates(a: GameDate, b: GameDate): number {
  return dateToIndex(a) - dateToIndex(b);
}
export function parseYearMonth(s: string): GameDate {
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m) throw new Error(`Invalid YYYY-MM date: ${s}`);
  const month = Number(m[2]);
  if (month < 1 || month > 12) throw new Error(`Invalid month in ${s}`);
  return { year: Number(m[1]), month: month as Month };
}
export function formatDatePt(d: GameDate): string {
  return `${MONTHS_PT[d.month - 1]} de ${d.year}`;
}
export function formatDateShort(d: GameDate): string {
  return `${String(d.month).padStart(2, '0')}/${d.year}`;
}
export function quarterKey(d: GameDate): string {
  return `${d.year}Q${Math.floor((d.month - 1) / 3) + 1}`;
}
export function ageAt(born: GameDate, at: GameDate): number {
  return Math.floor(monthsBetween(born, at) / 12);
}
