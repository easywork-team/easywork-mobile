import i18n, { initI18n } from '../src/i18n';
import { parsePushData, pushNotificationText } from '../src/runtime/push';

/** The FCM data payload exactly as the backend dispatcher sends it. */
const payload = {
  notificationId: '0b5c3f0e-8a4d-4a9b-9a59-6f9f9d1b2c3d',
  organizationId: '7d1f2e3a-1111-4b2c-8d3e-9f0a1b2c3d4e',
  type: 'shift.assigned',
  key: 'shift.assigned',
  severity: 'info',
  params: JSON.stringify({ shiftId: 'x', locationName: 'Rustaveli', date: '2026-05-11', startTime: '08:00', endTime: '16:00' }),
  destination: JSON.stringify({ kind: 'shift', id: 'x' }),
  createdAt: '2026-05-10T09:00:00.000Z',
};

describe('push payload', () => {
  beforeAll(async () => { await initI18n(); });

  test('is parsed into a notification with its organization and destination', () => {
    expect(parsePushData(payload)).toEqual({
      id: payload.notificationId,
      organizationId: payload.organizationId,
      type: 'shift.assigned',
      key: 'shift.assigned',
      severity: 'info',
      params: { shiftId: 'x', locationName: 'Rustaveli', date: '2026-05-11', startTime: '08:00', endTime: '16:00' },
      destination: { kind: 'shift', id: 'x' },
      createdAt: '2026-05-10T09:00:00.000Z',
    });
    expect(parsePushData({ ...payload, destination: '', params: 'not json' })).toMatchObject({ destination: null, params: {} });
  });

  test('anything that is not an EasyWork notification is ignored', () => {
    expect(parsePushData(undefined)).toBeNull();
    expect(parsePushData({ title: 'marketing' })).toBeNull();
    expect(parsePushData({ ...payload, key: '' })).toBeNull();
  });

  test('renders the same text as the in-app list, in the device language', () => {
    const push = parsePushData(payload)!;
    const text = (language: string) => pushNotificationText(i18n.getFixedT(language), { exists: ((k: string) => i18n.exists(k, { lng: language })) as typeof i18n.exists, language }, push);
    expect(text('ru')).toEqual({ title: 'Новая смена', body: 'Rustaveli: Пн 11.05 08:00–16:00' });
    expect(text('en')).toEqual({ title: 'New shift', body: 'Rustaveli: Mon 11.05 08:00–16:00' });
  });
});
