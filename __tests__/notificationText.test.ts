import i18n, { initI18n } from '../src/i18n';
import { notificationText } from '../src/utils/notificationText';

const render = (language: string, key: string, params: Record<string, unknown>) => {
  const t = i18n.getFixedT(language);
  return notificationText(t, { exists: ((k: string) => i18n.exists(k, { lng: language })) as typeof i18n.exists, language }, { key, params });
};

describe('notification text', () => {
  beforeAll(async () => { await initI18n(); });

  test('renders title and body from key and params in each language', () => {
    const shift = { shiftId: 'x', locationName: 'Rustaveli', date: '2026-05-11', startTime: '08:00', endTime: '16:00' };
    expect(render('ru', 'shift.assigned', shift)).toEqual({ title: 'Новая смена', body: 'Rustaveli: Пн 11.05 08:00–16:00' });
    expect(render('en', 'shift.assigned', shift)).toEqual({ title: 'New shift', body: 'Rustaveli: Mon 11.05 08:00–16:00' });
    expect(render('ka', 'shift.assigned', shift).title).toBe('ახალი ცვლა');
  });

  test('formats money, optional notes and lists', () => {
    expect(render('ru', 'payroll_adjustment.fine', { amount: -12, reason: 'Опоздание' }).body).toBe('−₾12.00 — Опоздание');
    expect(render('ru', 'cash.rejected', { amount: 40, comment: 'Закупка', note: null }).body).toBe('₾40.00 — Закупка');
    expect(render('en', 'cash.rejected', { amount: 40, comment: 'Supplies', note: 'Next week' }).body).toBe('₾40.00 — Supplies. Next week');
    expect(render('en', 'briefing.overdue', { title: 'Fire safety', missed: ['Nino', 'Luka'], missedCount: 2 }).body)
      .toBe('Fire safety: not completed by Nino, Luka');
    expect(render('ru', 'time_off.approved', { startDate: '2026-05-11', endDate: '2026-05-12', note: null }).body).toBe('Пн 11.05 — Вт 12.05');
  });

  test('an unknown key gets the generic title and no body', () => {
    expect(render('ru', 'unknown.key', {})).toEqual({ title: 'Уведомление', body: '' });
    expect(render('en', 'shift', {})).toEqual({ title: 'Notification', body: '' });
    expect(render('ka', '', {}).body).toBe('');
  });
});
