module.exports = {
  preset: '@react-native/jest-preset',
  setupFiles: ['<rootDir>/jest.setup.js'],
  // Shared fakes and fixtures live next to the tests but are not suites themselves.
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/__tests__/support/'],
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|@react-native|@react-navigation|react-native-paper|react-native-vector-icons|@react-native-vector-icons|react-native-safe-area-context|react-native-screens)/)',
  ],
};
