# EasyWork Mobile

The open-source mobile client of [EasyWork](https://easywork.ge), workforce
management for restaurants, cafés and hotels. It is built with React Native
and runs on iOS and Android. One app serves three roles:

- **Employees:** shifts, availability, clock-in/out with geofencing,
  timesheets, time off and swaps, briefings, pay and rewards, notifications.
- **Managers:** their locations' schedule, timesheet and time-off decisions,
  attendance, penalties and rewards, staff and cash requests.
- **Owners:** organization, locations, staff and invitations, payroll and pay
  periods, P&L and the dashboard.

The app talks to a backend over a documented REST API. It works with the hosted
EasyWork API, or with **any server you write** that implements the same
contract. To use another server, change one URL.

## API contract (Swagger)

The contract is OpenAPI 3: [`api/openapi.json`](api/openapi.json).

- Browse it in Swagger UI:
  **<https://editor.swagger.io/?url=https://raw.githubusercontent.com/easywork-team/easywork-mobile/main/api/openapi.json>**
- Every EasyWork-compatible server also serves its own copy: Swagger UI at
  `<API URL>/api/v1/docs` and the JSON at `<API URL>/api/v1/openapi.json`.

To write your own backend, implement the operations under `/api/v1` from that
spec. The app checks every response body at runtime (`src/api/contract.ts`),
so a server that drifts from the contract fails loudly instead of showing
wrong data. [`docs/api-integration.md`](docs/api-integration.md) describes what
the app expects beyond the schemas:

- the session and refresh flow
- the `X-Organization-Id` tenant header
- `Idempotency-Key` on writes
- error codes and rate-limit handling

## Quick start

Requirements: Node.js 22.11 or later, the React Native toolchain (Android
Studio and/or Xcode with CocoaPods). See
[React Native: set up your environment](https://reactnative.dev/docs/set-up-your-environment).

```sh
npm install
cp .env.example .env          # then set EASYWORK_API_URL (see below)
npm start                     # Metro bundler
npm run android               # or: npm run ios  (after `cd ios && pod install`)
```

## Choosing the server

The backend address is build configuration. It comes from the environment
or from `.env` (see [`.env.example`](.env.example)) and is inlined into the
bundle at build time:

```sh
# the hosted EasyWork API (the ApiUrl printed by the backend deployment)
EASYWORK_API_URL=https://<api-id>.execute-api.eu-central-1.amazonaws.com
# your own server, by name or by address, with an optional path prefix
EASYWORK_API_URL=https://api.example.com
EASYWORK_API_URL=https://203.0.113.10/easywork
```

- The value is the URL in front of `/api/v1`; the app adds `/api/v1/...` to it.
- After changing it, restart Metro with `npx react-native start --reset-cache`,
  then rebuild the app.
- Release builds accept only `https://`. Development builds also accept
  `http://` and, when the URL is empty, default to `http://127.0.0.1:3000`. On an
  Android device or emulator, run `adb reverse tcp:3000 tcp:3000` to reach it.
- Saved sign-ins are stored per server URL, so switching servers never mixes
  accounts.
- The app waits up to 30 s for an answer. A serverless backend can take about
  15 s to wake after a quiet period.

Check a server against the app before you build:

```sh
EASYWORK_SMOKE_API_URL=http://127.0.0.1:3000 npx jest __tests__/smoke
```

This runs the app's own API modules through a complete scenario: registration,
invitation, shifts, clock-in/out, briefings, payroll, and session refresh and
logout.

## Optional integrations

| Feature                   | Configuration                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Google Sign-In            | `EASYWORK_GOOGLE_WEB_CLIENT_ID`, `EASYWORK_GOOGLE_IOS_CLIENT_ID`; the server must accept the web client ID as a token audience                                                                                                        |
| Sign in with Apple        | Native on iOS (bundle ID audience). On Android: `EASYWORK_APPLE_SERVICE_ID`, `EASYWORK_APPLE_REDIRECT_URI`                                                                                                                             |
| Push notifications        | Firebase Cloud Messaging. Add your own `android/app/google-services.json` and `ios/EasyWorkApp/GoogleService-Info.plist` (not in the repository). Without them, push is off. See [`docs/push.md`](docs/push.md) |
| Geofenced clock-in/out    | [`docs/geofencing.md`](docs/geofencing.md)                                                                                                                                                                                            |

Without a sign-in provider configured, email/phone and password sign-in still
works.

## Development

```sh
npm test               # Jest: screens, API modules, i18n parity
npm run lint
npm run typecheck
```

- **Layout:** `src/api/` has one module per API area. `src/runtime/` holds the
  session, tenant scope and push. `src/screens/` has a folder per role, and
  `src/ui/` is the design system.
- **Languages:** English, Georgian and Russian (`src/locales/*.json`, with
  English as the fallback). To add one, add `src/locales/<code>.json` with the
  same keys as `en.json`, register it in `src/i18n/index.ts` and
  `src/components/LanguageSelector.tsx`, and run `npm test`.
- **Invitation links:** `easywork://invite/<token>` and
  `https://app.ezywork.ge/invite/<token>`.
- **Releases:** [`docs/release-cicd.md`](docs/release-cicd.md).

## License

[MIT](LICENSE)
