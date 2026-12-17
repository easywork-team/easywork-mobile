/**
 * Public build configuration inlined at bundle time. Only non-secret values
 * belong here (an API origin and OAuth client identifiers). Each comes from the
 * environment, else from a `.env` file next to this one (see `.env.example`).
 * Restart Metro with `--reset-cache` after changing any of them.
 */
const { existsSync, readFileSync } = require('fs');
const { join } = require('path');
const INLINED = {
  __EASYWORK_API_URL__: 'EASYWORK_API_URL',
  __EASYWORK_GOOGLE_WEB_CLIENT_ID__: 'EASYWORK_GOOGLE_WEB_CLIENT_ID',
  __EASYWORK_GOOGLE_IOS_CLIENT_ID__: 'EASYWORK_GOOGLE_IOS_CLIENT_ID',
  __EASYWORK_APPLE_SERVICE_ID__: 'EASYWORK_APPLE_SERVICE_ID',
  __EASYWORK_APPLE_REDIRECT_URI__: 'EASYWORK_APPLE_REDIRECT_URI',
};

/** `KEY=value` lines of `.env` (comments and blank lines ignored; optional quotes). */
function dotenv() {
  const file = join(__dirname, '.env');
  if (!existsSync(file)) return {};
  const entries = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (match) entries[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return entries;
}

module.exports = function (api) {
  const file = dotenv();
  const values = Object.fromEntries(Object.entries(INLINED).map(([identifier, variable]) => [identifier, process.env[variable] || file[variable] || '']));
  api.cache.using(() => JSON.stringify(values));
  return {
    presets: ['module:@react-native/babel-preset'],
    plugins: [function ({ types }) {
      return {
        visitor: {
          ReferencedIdentifier(path) {
            if (Object.prototype.hasOwnProperty.call(values, path.node.name)) {
              path.replaceWith(types.stringLiteral(values[path.node.name]));
            }
          },
        },
      };
    }],
  };
};
