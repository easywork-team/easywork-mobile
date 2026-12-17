import { TFunction } from 'i18next';

/** `₾12.50`; with `signed`, `+₾12.50` / `−₾12.50`. Amounts are GEL with two decimals. */
export function formatMoney(t: TFunction, amount: number, options: { signed?: boolean } = {}): string {
  const value = `${t('common.currency')}${Math.abs(amount).toFixed(2)}`;
  if (options.signed) return `${amount < 0 ? '−' : '+'}${value}`;
  return amount < 0 ? `−${value}` : value;
}

/** "Fixed salary · ₾1500.00/month" or "Hourly · ₾12.50/h". */
export function payLine(t: TFunction, pay: { payType: 'hourly' | 'fixed'; monthlySalary: number | null; hourlyRate: number }): string {
  return pay.payType === 'fixed'
    ? `${t('manager.employees.payTypes.fixed')} · ${formatMoney(t, pay.monthlySalary ?? 0)}/${t('common.month')}`
    : `${t('manager.employees.payTypes.hourly')} · ${formatMoney(t, pay.hourlyRate)}/${t('common.hour')}`;
}

/** First and last day of the month containing `day` (`YYYY-MM-DD`). */
export function monthRange(day: string): { from: string; to: string } {
  const [year, month] = day.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${day.slice(0, 7)}-01`, to: `${day.slice(0, 7)}-${String(last).padStart(2, '0')}` };
}

/** The month before the one containing `day`. */
export function previousMonthRange(day: string): { from: string; to: string } {
  const [year, month] = day.split('-').map(Number);
  const previous = new Date(Date.UTC(year, month - 2, 1)).toISOString().slice(0, 10);
  return monthRange(previous);
}
