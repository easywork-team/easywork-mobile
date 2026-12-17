/** Calendar helpers for API dates (`YYYY-MM-DD`, organization-local) and clock times (`HH:MM`). */

const pad = (value: number) => String(value).padStart(2, '0');

/** Today's calendar date on this device. */
export function localDay(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** A calendar date as a local `Date` at midnight (never shifted by UTC parsing). */
export function dayToDate(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

export function addDays(day: string, count: number): string {
  const date = dayToDate(day);
  date.setDate(date.getDate() + count);
  return localDay(date);
}

/** The Monday of the week containing `day` (weeks start on Monday). */
export function mondayOf(day: string): string {
  const offset = (dayToDate(day).getDay() + 6) % 7;
  return addDays(day, -offset);
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

export function localeOf(language: string | undefined): string {
  return language === 'ka' ? 'ka-GE' : language === 'ru' ? 'ru-RU' : 'en-US';
}

export function formatDay(day: string, language: string | undefined, options: Intl.DateTimeFormatOptions): string {
  return dayToDate(day).toLocaleDateString(localeOf(language), options);
}

/** Whole minutes from `fromIso` until `to` (default now), never negative. */
export function minutesSince(fromIso: string, to: Date = new Date()): number {
  return Math.max(0, Math.floor((to.getTime() - Date.parse(fromIso)) / 60000));
}

export function splitMinutes(total: number): { hours: number; minutes: string } {
  const safe = Math.max(0, Math.round(total));
  return { hours: Math.floor(safe / 60), minutes: pad(safe % 60) };
}

/** `HH:MM` of an instant in device-local time. */
export function clockOf(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
