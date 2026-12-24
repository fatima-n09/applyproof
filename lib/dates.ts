import type { Opportunity } from './schema';

const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

/** The user's own calendar date as YYYY-MM-DD. */
export function localDate(now: Date): string {
  const part = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${part(now.getMonth() + 1)}-${part(now.getDate())}`;
}

/** Shows a calendar date without shifting it between time zones. */
export const formatDate = (date: string): string =>
  new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );

export const formatTime = (iso: string): string =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));

export function timeLeft(deadline: string, today: string): string {
  const days = dayNumber(deadline) - dayNumber(today);
  if (days < 0) return 'passed';
  if (days === 0) return 'today';
  return days === 1 ? '1 day left' : `${days} days left`;
}

/** Upcoming deadlines first, then no deadline, then passed ones. Ties go by name. */
export function sortOpportunities(items: Opportunity[], today: string): Opportunity[] {
  const group = ({ deadline }: Opportunity) => (deadline === '' ? 1 : deadline < today ? 2 : 0);
  return [...items].sort(
    (a, b) => group(a) - group(b) || a.deadline.localeCompare(b.deadline) || a.name.localeCompare(b.name),
  );
}
