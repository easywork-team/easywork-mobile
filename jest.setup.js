/* global jest */

const mockStorage = new Map();

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: {
    getItem: jest.fn(key => Promise.resolve(mockStorage.has(key) ? mockStorage.get(key) : null)),
    setItem: jest.fn((key, value) => {
      mockStorage.set(key, value);
      return Promise.resolve();
    }),
    removeItem: jest.fn(key => {
      mockStorage.delete(key);
      return Promise.resolve();
    }),
    clear: jest.fn(() => {
      mockStorage.clear();
      return Promise.resolve();
    }),
  },
}));

// Keychain/Keystore is a native module; tests use an in-memory stand-in at that boundary.
const mockKeychain = new Map();
jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'AccessibleWhenUnlockedThisDeviceOnly' },
  getGenericPassword: jest.fn(async ({ service }) => (mockKeychain.has(service) ? { username: 'u', password: mockKeychain.get(service) } : false)),
  setGenericPassword: jest.fn(async (_username, password, { service }) => { mockKeychain.set(service, password); return true; }),
  resetGenericPassword: jest.fn(async ({ service }) => { mockKeychain.delete(service); return true; }),
}));
