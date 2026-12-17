const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
// Limit concurrent transforms to avoid exhausting memory on development hosts.
const config = { maxWorkers: 2 };

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
