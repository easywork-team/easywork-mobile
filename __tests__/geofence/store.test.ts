import AsyncStorage from '@react-native-async-storage/async-storage';
import { asyncStorageGeofenceStore } from '../../src/geofence/store';
import { organizationRequester } from '../../src/api/tenantScope';
import { geofenceRequester } from '../../src/runtime/runtime';
import { ids } from '../support/fixtures';
import { signIn, testRuntime } from '../support/render';

const KEY = 'easywork.geofence.v1';

test('the device store round-trips the plan and unsent events and survives a corrupt entry', async () => {
  await AsyncStorage.removeItem(KEY);
  await expect(asyncStorageGeofenceStore.read()).resolves.toEqual({ plans: {}, pending: [] });
  const state = { plans: { [ids.org]: { shifts: [], regions: [] } }, pending: [] };
  await asyncStorageGeofenceStore.write(state);
  await expect(asyncStorageGeofenceStore.read()).resolves.toEqual(state);
  await AsyncStorage.setItem(KEY, '{not json');
  await expect(asyncStorageGeofenceStore.read()).resolves.toEqual({ plans: {}, pending: [] });
  await AsyncStorage.setItem(KEY, JSON.stringify({ plans: 'x', pending: 'y' }));
  await expect(asyncStorageGeofenceStore.read()).resolves.toEqual({ plans: {}, pending: [] });
});

test('background requests carry the organization and restore the stored session first', async () => {
  const first = testRuntime();
  await signIn(first.runtime, first.api);
  // A fresh process (headless task) has only the stored refresh token.
  const { runtime, api } = testRuntime(first.api, first.stores);
  api.post('/auth/session-refreshes', () => ({ accessToken: 'access-2', refreshToken: 'refresh-token-2', expiresIn: 600, tokenType: 'Bearer' }));
  api.get('/shifts', () => ({ items: [] }));
  const requester = await geofenceRequester(runtime)(ids.org);
  await requester!.request('/shifts');
  expect(api.sent('GET', '/shifts')[0].headers['X-Organization-Id']).toBe(ids.org);
  await expect(geofenceRequester(null)(ids.org)).resolves.toBeNull();
  expect(() => organizationRequester(runtime.client, runtime.session, 'not-a-uuid')).toThrow('Invalid organization');
});
