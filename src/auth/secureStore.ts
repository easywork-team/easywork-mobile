import * as Keychain from 'react-native-keychain';
import { SecretStore } from './session';

/**
 * Keystore-backed on Android and Keychain-backed on iOS. The service name
 * includes the API base URL so a token saved for one environment is never
 * sent to another.
 */
export function secureStore(kind: 'refresh' | 'invitation', baseUrl: string): SecretStore {
  const service = `com.easywork.mobile.${kind}.${encodeURIComponent(baseUrl.replace(/\/$/, ''))}`;
  return {
    async read() {
      const credentials = await Keychain.getGenericPassword({ service });
      return credentials ? credentials.password : null;
    },
    async write(value) {
      const result = await Keychain.setGenericPassword(kind, value, {
        service,
        accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
      });
      if (!result) throw new Error('Secure storage unavailable');
    },
    async clear() {
      await Keychain.resetGenericPassword({ service });
    },
  };
}

/** In-memory store for tests and the real-backend smoke script; never used by the app bundle. */
export function memoryStore(initial: string | null = null): SecretStore & { value: string | null } {
  const store = {
    value: initial,
    async read() { return store.value; },
    async write(value: string) { store.value = value; },
    async clear() { store.value = null; },
  };
  return store;
}
