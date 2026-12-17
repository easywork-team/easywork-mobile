# Push notifications

The backend pushes every notification it writes to the recipient's iOS and
Android devices through Firebase Cloud Messaging (see "Push" in
the EasyWork backend's README). A push carries no text, only the notification's
`key`, `params` and `destination`. The app renders the text from the same
catalog as the notification list (`notifications.text.*`), so a push reads the
same as the list entry, in the device language.

## Libraries

| Package | Version | Why |
|---|---|---|
| `@react-native-firebase/app`, `@react-native-firebase/messaging` | 27.1.1 (pinned) | FCM token, token refresh, data messages, iOS alert taps. New Architecture TurboModules; Firebase Android SDK 35, Apple SDK 13 (Swift Package Manager). |
| `react-native-notify-kit` | 10.10.1 (pinned) | Shows the notifications the app renders itself (Android pushes, foreground pushes, geofence prompts), action buttons, scheduled reminders, the Android 13+ and iOS permission prompt. It is the maintained, API-compatible fork of Notifee (Notifee was archived in April 2026 and recommends it); Apache-2.0; developed against React Native 0.85.3. |

## How it works

`src/runtime/nativePush.ts` is installed from `index.js`, outside React, so the
background handlers exist before any screen mounts.

- **Token and registration.** `registerPushDevice` runs once the workspace
  opens after sign-in. It asks for notification permission (iOS, Android 13+
  `POST_NOTIFICATIONS`); if the person refuses, nothing is registered
  (`denied`). Otherwise it calls `POST /users/me/push-devices` with the FCM
  token. Registration is an upsert by token, so it also covers a shared phone.
- **Token refresh.** `App.tsx` subscribes `watchPushTokenRefresh`: every token
  Firebase rotates is registered again while someone is signed in.
- **Sign-out.** `signOut` calls `DELETE /users/me/push-devices/{token}` before
  it revokes the session. If the call fails, sign-out still completes.
- **Display.** Android pushes are high-priority data messages; the background
  handler (`setBackgroundMessageHandler`) and the foreground handler
  (`onMessage`) parse them with `parsePushData`, render title and body with
  `pushNotificationText` and show them on the `easywork` channel. iOS shows the
  server's alert itself; in the foreground the app shows it with notify-kit.
- **Taps.** notify-kit presses (foreground, background, cold start through
  `getInitialNotification`) and Firebase's iOS alert taps
  (`onNotificationOpenedApp`, `getInitialNotification`) all go through
  `handleNotificationInteraction`. A push becomes `{ organizationId,
  destination }` in the `pushOpens` buffer (the same buffer type as warm deep
  links, `createLinkBuffer`), which holds it until navigation and the session
  are ready. `App.tsx` then opens `Workspace` with that organization; the
  workspace selects it and opens `routeForDestination(role, destination)`, the
  same route the notification list uses. A tap while signed out is dropped.
- **Geofence prompts** (arrival, auto-start reminder, departure) use the same
  channel and the same tap handling; see [`geofencing.md`](geofencing.md).

## Builds without the Firebase project

The Firebase configuration files belong to the client's Firebase project and
are **not** in the repository (they are git-ignored):

- `android/app/google-services.json`
- `ios/EasyWorkApp/GoogleService-Info.plist`

Without them the app still builds and runs: `android/app/build.gradle` applies
the `com.google.gms.google-services` plugin only when the JSON file exists (it
logs a warning otherwise), `AppDelegate.swift` calls `FirebaseApp.configure()`
only when the plist is in the bundle, and `nativePush.ts` registers no token
source when no Firebase app exists. Push registration then reports
`unavailable`; local notifications (geofence prompts) still work.

## Enabling push (needs the client's Firebase project)

1. **Create the Firebase project and its apps.** Add an Android app and an iOS
   app, both `com.easywork.mobile`. Under Project settings → Cloud Messaging,
   upload an APNs auth key (`.p8`) from the Apple developer account.
2. **Configure the backend.** Create a service account with the *Firebase Cloud
   Messaging API Admin* role and set its JSON, base64-encoded, as
   `FCM_SERVICE_ACCOUNT`.
3. **Add the configuration files to the build** (CI secrets or the build
   machine, never the repository): `android/app/google-services.json`, and
   `ios/EasyWorkApp/GoogleService-Info.plist` added to the `EasyWorkApp`
   target in Xcode (Copy Bundle Resources).
4. **iOS project.** Enable the *Push Notifications* capability and *Background
   Modes → Remote notifications* for `com.easywork.mobile` (the entitlement
   `aps-environment` and `UIBackgroundModes` are already in the project; set
   `aps-environment` to `production` for store builds if Xcode does not do it
   during signing). Run `cd ios && pod install`: React Native Firebase 27 needs
   dynamic frameworks, which the `Podfile` now selects (`USE_FRAMEWORKS`
   overrides it), and pulls the Firebase Apple SDK through Swift Package Manager.
5. **Optional: iOS notification service extension.** iOS shows the server's
   generic alert ("Новое уведомление" / "New notification" /
   "ახალი შეტყობინება" in the recipient's language), marked `mutable-content`.
   To show the real text, add a Notification Service Extension target that
   rewrites `title` and `body` from the bundled catalog JSON and the
   `key`/`params` in `userInfo` (notify-kit ships an `init-nse` generator).
   Without it the generic alert still arrives, and tapping it opens the
   destination.

Verify on a device: sign in as an employee, publish their week as a manager on
the web, and the push arrives within the dispatch interval (5 s by default).
Tap it with the app closed and with it in the background: the shift opens.

## Not verified here

The Android debug build compiles with these libraries (see the verification
notes of the change). The iOS project (Podfile, `AppDelegate.swift`,
entitlements) follows the libraries' documentation but has not been built:
it needs Xcode, CocoaPods and the Firebase files.
