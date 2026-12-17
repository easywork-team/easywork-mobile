# API integration

The app talks to an EasyWork API server under `/api/v1`. The contract is
[`api/openapi.json`](../api/openapi.json) (OpenAPI 3). The EasyWork backend
implements it, on a container or on AWS Lambda, and so can any other server.
This page records how the app is wired and what it expects beyond the schemas.
Every screen (employee, manager and owner) reads and writes the API; there are
no fixtures left in `src/`.

## Configuration

Build configuration is inlined at bundle time by `babel.config.js` from these
environment variables, or from a `.env` file next to it (`.env.example`). None
of them is a secret; restart Metro with `--reset-cache` after changing any of
them.

| Variable | Used for |
|---|---|
| `EASYWORK_API_URL` | The URL in front of `/api/v1`: an origin, optionally with a path prefix (`https://api.example.com`, `https://203.0.113.10/easywork`, an API Gateway URL). Development builds default to `http://127.0.0.1:3000` (on an Android device or emulator run `adb reverse tcp:3000 tcp:3000`). Release builds accept only `https://` and show a "not configured" notice otherwise. Requests time out after 30 s, enough for a serverless database to resume. |
| `EASYWORK_GOOGLE_WEB_CLIENT_ID` | Google OAuth client of type *Web application*. It is the audience of the Google ID token on both platforms, so it must be listed in the backend's `GOOGLE_CLIENT_IDS`. Without it the Google button reports "unavailable". |
| `EASYWORK_GOOGLE_IOS_CLIENT_ID` | Google OAuth client of type *iOS* (bundle id `com.easywork.mobile`). Required on iOS. |
| `EASYWORK_APPLE_SERVICE_ID` | Apple Services ID for Sign in with Apple on Android (web flow). Must be in the backend's `APPLE_CLIENT_IDS`. Without it the Apple button is unavailable on Android. |
| `EASYWORK_APPLE_REDIRECT_URI` | HTTPS return URL registered for that Services ID (Android only). |

On iOS, Apple sign-in is native and its token audience is the bundle id
`com.easywork.mobile`, which must also be in `APPLE_CLIENT_IDS`.

Example: `EASYWORK_API_URL=https://api.easywork.ge EASYWORK_GOOGLE_WEB_CLIENT_ID=123-abc.apps.googleusercontent.com npx react-native start --reset-cache`.

## Session

- `POST /auth/sessions` (`client: 'mobile'`) with email/phone and password, or
  with a Google/Apple ID token. An unknown social identity is registered at once
  (`POST /auth/registrations`) and sent to account-type selection.
- The access token stays in memory; the refresh token is stored with
  `react-native-keychain` under a service name that includes the API origin.
- Refresh (`POST /auth/session-refreshes`) is serialized: concurrent 401s share
  one rotation. Tokens are also refreshed 30 s before expiry.
- After a 401 the request is replayed once only if it is a read, a PUT, or a
  write carrying an `Idempotency-Key`. Other writes refresh the session and
  report the failure instead of risking a second effect.
- A rejected refresh token ends the session and returns to the login screen.
  A network failure keeps the stored token for the next start.
- Sign-out clears local credentials first, then calls `DELETE /auth/session`.

- A refresh answered 401 `session_expired` (absolute session lifetime) signs
  out to the login screen with "Your session expired"; at start-up
  `restore()` reports it as `expired` for the same message.
- 429 `rate_limited` (sign-in, registration, refresh, invitations) is shown
  as "Try again in N min" from `retryAfterSeconds` or `Retry-After`
  (`retryAfterSeconds()` in `client.ts`, `apiErrorMessage`).

## Organization

`GET /users/me` returns the memberships. With one, it is selected
automatically; with several, the user chooses, except that the only
membership whose `organizationStatus` is `active` is preferred. Every tenant
request carries `X-Organization-Id`; switching organization aborts in-flight
requests and remounts the role navigator, so no data crosses tenants. A
selected organization that is `suspended` (403 `organization_suspended`)
shows an explanation instead of the role screens.

Without a membership the workspace shows the latest employer application
(`GET /employer-applications/mine`): under review, approved, or rejected with
the operator's `decisionReason`. The operator console (`/admin/*`) is on the
web only; the app does not call it.

## Onboarding and payout terms

A membership stays `onboarding` (and cannot be scheduled; 409
`employee_onboarding_incomplete`) until the person has a name, a contact, an
IBAN and has accepted the payout terms. The terms are shown with a required,
never pre-checked consent (`PayoutTermsConsent`):

- invitation acceptance sends `acceptPayoutTerms: true` with the IBAN;
- employee onboarding and account settings send it on
  `PUT /users/me/payment-details` while any live membership has
  `payoutTermsAcceptedAt == null`. The server takes it only together with the
  IBAN, so a person whose IBAN is already stored re-enters it to accept.
- Home (employee) and Profile (every role) prompt while a membership is
  onboarding without accepted terms.

Hires offer `payType` `hourly` (`hourlyRate`) or `fixed` (`monthlySalary`, no
hourly rate). Staff details show the pay and what keeps a person onboarding.
Payroll records and periods can be `paid` (`paidAt`); earnings show it with
the fixed salary, overtime hours and Labour Code alerts.

## Writes that must not double

Clock events (`deviceEventId` + `Idempotency-Key`), timesheet submission,
timesheet corrections, briefing acknowledgments, timesheet decisions, advances,
staff penalties and points, cash requests and cash decisions send an
`Idempotency-Key` that is kept for retries of the same attempt. Other writes
(time-off and staff-request decisions, location manager assignment, reward
policy) are refused or idempotent on the server when repeated.

## Screens and endpoints

| Area | Screens | Endpoints |
|---|---|---|
| Employee pay | Earnings tab, Points and penalties, home pay/points cards | `GET /pay-periods`, `GET /payroll-records` (own record with `lineItems`, `categories`, `accrued`, `projected`), `GET /reward-progress`, `GET /staff-adjustments` |
| Manager day | Manager home, Late arrivals | `GET /shifts`, `GET /attendance-alerts`, `PATCH /attendance-alerts/:id`, `GET /timesheets`, `GET /time-off-requests`, `GET /cash-requests` |
| Approvals | Approvals, Timesheet detail, Time off | `POST /shifts/:id/timesheet-decisions` (overtime needs `overtimeAcknowledged`), `PATCH /shifts/:id/timesheet`, `GET /time-off-requests/:id` (coverage warnings), `POST /time-off-requests/:id/decisions`, `GET /swap-requests?status=pending_manager`, `POST /swap-requests/:id/decisions` |
| Staff | Employees (manager and owner), Employee detail | `GET /staff`, `GET /staff/:id`, `POST /staff-requests` (hire / dismiss), `POST /staff-adjustments`, `PATCH /organizations/current/reward-policy`, `POST /invitations` (owner; the link is shared through the OS share sheet) |
| Cash | Cash request, owner approvals | `POST /cash-requests`, `GET /cash-requests`, `POST /cash-requests/:id/decisions` |
| Owner | Home, Location detail, Manager assignment, Approvals | `GET /financial-summaries`, `GET /dashboard`, `GET /locations[/:id]`, `PATCH /locations/:id { managerId }`, `GET /staff-requests`, `POST /staff-requests/:id/decisions` |
| Payroll | Payroll, Employee payroll detail | `GET /payroll-records[/:membershipId]`, `POST /pay-periods/:id/closure` (409 `period_not_closable` lists `reasons`), `GET /pay-periods/:id/payroll-export` (CSV, opened in the share sheet), `POST /advances` |
| Briefings | Owner briefings | `GET /briefings` (completion stats), `GET /briefings/:id/acknowledgments`, `GET /briefings/:id/compliance-export` (CSV, share sheet) |

The app never starts a bank payout: the payroll screen closes the period and
exports the CSV that is uploaded to the bank ("Payout via bank: export the CSV").

## Social sign-in

`index.js` registers `createNativeSocialProvider(bundledSocialConfig())`
(`src/auth/nativeSocialProvider.ts`) behind the `src/auth/socialAuth.ts` seam:

- Google: `@react-native-google-signin/google-signin` (17.0.0) is configured
  with the web client id (and the iOS client id on iOS); on Android it checks
  Play services first. The returned `idToken` goes to `POST /auth/sessions`
  `{ provider, idToken }`; `registrationRequired` continues with
  `POST /auth/registrations` with the same token.
- Apple: `@invertase/react-native-apple-authentication` (2.5.1). iOS 13+ uses
  the native sheet (`identityToken`); Android uses Apple's web flow with the
  Services ID and redirect URI.
- A dismissed sheet is a cancellation, not an error.

Native set-up that cannot be verified without a device build:

1. iOS: replace `com.googleusercontent.apps.REPLACE_WITH_IOS_CLIENT_ID_PREFIX`
   in `ios/EasyWorkApp/Info.plist` with the reversed iOS client id, run
   `cd ios && pod install`, and enable the *Sign in with Apple* capability for
   `com.easywork.mobile` in the Apple developer account (the entitlement is in
   `ios/EasyWorkApp/EasyWorkApp.entitlements`).
2. Android: register the debug and release signing SHA-1 fingerprints on an
   Android OAuth client for package `com.easywork.mobile` in the same Google
   Cloud project as the web client; no manifest change is needed. For Apple,
   register the redirect URI on the Services ID.
3. Backend: `GOOGLE_CLIENT_IDS` must contain the web client id;
   `APPLE_CLIENT_IDS` must contain `com.easywork.mobile` and the Services ID.

## Push and geofencing

- Push (FCM): `src/runtime/push.ts` and `src/runtime/nativePush.ts`; set-up and
  the Firebase files the client must provide are in [`push.md`](push.md).
- Geofence clock events (`POST /shifts/:id/clock-events`, `source: 'geofence'`),
  coordinates on manual clock events and briefing acknowledgments:
  [`geofencing.md`](geofencing.md).

## Tests

Screen and API tests fake only `fetch` (`__tests__/support/fakeApi.ts`), the
Keychain native module (`jest.setup.js`), in the social provider test the two
sign-in SDK modules, and in the push and geofence tests the Firebase,
notify-kit, expo-location and expo-task-manager modules (or the location and
notification seams, `__tests__/support/geofenceFakes.ts`). The real-backend smoke test runs the same modules
against a live API as an owner, a manager and an employee (timesheet approval,
refused and successful period closure, advance, penalty and points, payroll
record, staff request and cash decisions, manager assignment, financial
summary, CSV exports):

```sh
EASYWORK_SMOKE_API_URL=http://127.0.0.1:3200 npx jest __tests__/smoke
```
