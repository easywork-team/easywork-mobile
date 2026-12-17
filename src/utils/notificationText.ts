import { i18n as I18n, TFunction } from 'i18next';
import type { ServerNotification } from '../api/notifications';
import { formatDay } from './dates';
import { formatMoney } from './money';

/**
 * Title and body of a notification in the current language, rendered from its
 * catalog `key` and `params` (`notifications.text.<key>.title|body`). The API
 * sends no text. An unknown key gets the generic title and an empty body.
 */
export type NotificationText = { title: string; body: string };

type Params = Record<string, unknown>;

const str = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '');
const num = (value: unknown): number => (typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) || 0 : 0);
/** Blockers of closing a pay period (409 `period_not_closable` and `pay_period.auto_close_blocked`). */
const CLOSURE_REASONS = ['flagged_records', 'pending_timesheets', 'missing_iban'];
const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** `2026-05-11` → "Mon 11.05" / "Пн 11.05" / "ორშ 11.05"; anything else as is. */
function shortDay(value: unknown, language: string | undefined): string {
  const day = str(value);
  if (!isDay(day)) return day;
  const weekday = formatDay(day, language, { weekday: 'short' }).replace(/\.$/, '');
  return `${weekday.charAt(0).toUpperCase()}${weekday.slice(1)} ${day.slice(8, 10)}.${day.slice(5, 7)}`;
}

/** Every value the catalog strings interpolate, derived from the raw params. */
function values(t: TFunction, language: string | undefined, p: Params): Record<string, string> {
  const day = (value: unknown) => shortDay(value, language);
  const times = (from: unknown, to: unknown) => `${str(from)}–${str(to)}`;
  const slot = (date: unknown, from: unknown, to: unknown) => `${day(date)} ${times(from, to)}`;
  const suffix = (value: unknown, separator: string) => (str(value) ? `${separator}${str(value)}` : '');
  const shifts = Array.isArray(p.shifts) ? (p.shifts as Params[]) : [];
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(p)) {
    if (typeof value === 'string' || typeof value === 'number') out[name] = String(value);
  }
  return {
    ...out,
    day: day(p.date),
    slot: slot(p.date, p.startTime, p.endTime),
    previousSlot: slot(p.previousDate, p.previousStartTime, p.previousEndTime),
    clock: times(p.clockIn, p.clockOut),
    theirTimes: times(p.theirStartTime, p.theirEndTime),
    range: str(p.endDate) && str(p.endDate) !== str(p.startDate) ? `${day(p.startDate)} — ${day(p.endDate)}` : day(p.startDate),
    money: formatMoney(t, Math.abs(num(p.amount))),
    signedMoney: formatMoney(t, num(p.amount), { signed: true }),
    netMoney: formatMoney(t, num(p.net)),
    points: String(num(p.points)),
    noteSuffix: suffix(p.note, '. '),
    commentSuffix: suffix(p.comment, '. '),
    commentColon: suffix(p.comment, ': '),
    missedList: (Array.isArray(p.missed) ? p.missed.map(str) : []).join(', '),
    shiftList: shifts.map(s => slot(s.date, s.startTime, s.endTime)).join(', '),
    automaticSuffix: p.automatic === true ? t('notifications.closedAutomaticallySuffix') : '',
    reasonList: (Array.isArray(p.reasons) ? (p.reasons as Params[]) : [])
      .map(r => t(`owner.payroll.closureReason.${CLOSURE_REASONS.includes(str(r.code)) ? str(r.code) : 'other'}`, { count: num(r.count) }))
      .join(', '),
  };
}

export function notificationText(
  t: TFunction,
  i18n: Pick<I18n, 'exists' | 'language'>,
  notification: Pick<ServerNotification, 'key' | 'params'>,
): NotificationText {
  const base = `notifications.text.${notification.key}`;
  if (!notification.key || !i18n.exists(`${base}.title`)) return { title: t('notifications.fallbackTitle'), body: '' };
  const vars = values(t, i18n.language, notification.params);
  return { title: t(`${base}.title`, vars), body: i18n.exists(`${base}.body`) ? t(`${base}.body`, vars) : '' };
}
