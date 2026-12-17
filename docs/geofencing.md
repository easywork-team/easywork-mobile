# Geofence time tracking

The employee app records arrival and departure at the workplace by geofence
(VISION FR-01). The manual "Start shift" button and the clock-out confirmation
stay available as the fallback.

## Libraries and why

| Package | Version | License |
|---|---|---|
| `expo-location` | 56.0.26 (pinned) | MIT |
| `expo-task-manager` | 56.0.27 (pinned) | MIT |
| `expo` (Expo modules core and autolinking only; no Expo CLI, no Expo Go) | 56.0.24 (pinned) | MIT |

Expo SDK 56 is the release line built for React Native 0.85.3, the version this
app uses. `expo-location` registers geofences with the operating system's own
geofencing (Google Play services `GeofencingClient` on Android, Core Location
region monitoring on iOS), so detection costs almost no battery and works when
the app is closed: `expo-task-manager` starts a headless JS task on Android and
iOS relaunches the app in the background. The same library provides the two-step
permission requests, the location-services check and a position fix with its
accuracy.

Considered and not used:

- `react-native-background-geolocation` (Transistor Software): needs a paid
  licence for Android release builds.
- `@rn-bridge/react-native-geofencing`: single maintainer, no release since
  September 2025, no position accuracy; a second library would be needed for
  coordinates.
- `react-native-geolocation-service`: unmaintained since 2022.
  `@react-native-community/geolocation`: positions only, no geofencing.

Cost: the `expo` package adds Expo's module runtime (expo-modules-core,
expo-constants, expo-asset, expo-font, expo-file-system, expo-keep-awake) to the
native build. `MainApplication`/`MainActivity` use Expo's host factory and
delegate wrapper, `settings.gradle` applies the Expo autolinking settings
plugin, and iOS uses `ExpoAppDelegate` with `use_expo_modules!`. Metro and the
React Native CLI still build and serve the bundle from `index.js`.

## Behaviour

Code: `src/geofence/` (`agent.ts` is the logic, `plan.ts` the shift matching,
`nativeGeofence.ts` the native wiring, `useGeofenceTracking.ts` the home-screen
hook) and `src/components/GeofenceStatusCard.tsx`.

| Situation | What the app does | Server rule it relies on |
|---|---|---|
| Employee home loads | Saves the plan: published, accepted, unfinished shifts from yesterday to 14 days ahead at locations with coordinates (`GET /locations`: `latitude`, `longitude`, `geofenceRadius`), and registers one geofence per such location with the configured radius. With nothing left to watch, geofencing stops. | — |
| Enters a workplace, 2 h before start until the end of a shift | Records a pending clock-in with the crossing time and position and shows "You've arrived at X. Start your shift?" with a **Start shift** button (works without opening the app). A reminder is scheduled for 10 minutes later. The home screen shows "Arrival recorded at HH:MM". | — |
| Taps **Start shift** (notification or home) | `POST /shifts/{id}/clock-events` `{ kind: 'in', source: 'geofence', occurredAt: <arrival>, latitude, longitude, deviceEventId }` with an `Idempotency-Key`. | Geofence clock-in stores the recorded time used for the geofence-bracketed duration. |
| No answer for 10 minutes | The same event is sent automatically (Android: when the reminder fires; iOS: at the next app start, geofence event or foreground, because iOS gives no background run for a timer). The time is still the arrival time. | — |
| Leaves the workplace before the shift starts | The pending arrival is dropped (a coffee before work does not start the shift). | — |
| Leaves after the shift started | Sends any unanswered arrival first, then `{ kind: 'out', source: 'geofence', occurredAt: <exit>, latitude, longitude }` at once, and shows "You've left X. Confirm your hours within 2 hours"; the tap opens the clock-out confirmation. | The server applies the hours minus the location buffer and gives 2 hours to confirm (±15 min) and 24 hours to restore the full duration. |
| Offline, signed-out session not yet restored, locked iPhone (Keychain unavailable) | Events stay on the device (AsyncStorage) and are sent later with the same `deviceEventId` and key, so nothing is recorded twice. A definitive refusal (4xx other than 401/408/429) drops the event. | The server deduplicates by `deviceEventId`. |
| Manual **Start shift** / clock-out confirmation / briefing acknowledgment | Includes `latitude`/`longitude` when location access is allowed and services are on (never asks for permission there). | Stored with the event; manual entries are flagged `manual_entry` for manager review. |
| Location never asked | Card "Turn on automatic clock-in" → asks "while using" first, then "all the time" (Android 11+ opens the settings page; iOS upgrades to Always), then notification permission. | — |
| Location refused or revoked | Card "Location access is off … recorded as a manual entry and reviewed by your manager" with **Open settings**. Geofencing is stopped whenever "always" access is missing (checked on every return to the app). | A manual clock event makes the server flag the shift `manual_entry` in the manager's approvals queue. |
| Location services off | Card "Location services are off" with a button to the system location settings. | — |
| Sign-out | Geofencing stops; the plan and unsent events are deleted. | — |

Registering geofences makes both platforms report each region's current state
(Android's initial enter/exit trigger, iOS `requestStateForRegion`, also on every
background relaunch). The agent therefore calls the OS only when the set of
regions changes, and counts an exit only after it has seen the device inside
that region; a repeated entry is ignored once an arrival is recorded or the
shift is clocked in. Turning location services off stops geofencing (Android
drops geofences then); they are registered again when it is back on.

Accuracy is read with every fix but not sent: the API contract has no field for
it (`ClockShiftRequest` and the acknowledgment take `latitude`/`longitude` only).

## Gaps against VISION FR-01 (need backend work)

- "After 10 minutes, system auto-confirms clock-in **and flags the shift for
  manager review**": the server has no pending clock-in or flag for an
  unconfirmed geofence arrival, so an auto-confirmed arrival looks like a
  confirmed one.
- "Location permission revoked → **manager notified**": the app shows the
  employee that the shift becomes a manual entry, and the server flags manual
  entries, but no notification is sent to the manager when permission is lost.
- AC-2 (within 60 s in the background): the OS decides delivery. Android
  geofence alerts typically arrive within about 2 minutes (longer when the
  device was stationary); iOS region monitoring is similar.

## Platform set-up

Android (`android/app/src/main/AndroidManifest.xml`): `ACCESS_FINE_LOCATION`,
`ACCESS_COARSE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `POST_NOTIFICATIONS`.
No foreground service is needed for OS geofencing, so expo-location's location
service is removed from the merged manifest, and `SCHEDULE_EXACT_ALARM` (added by
notify-kit) is removed because the reminders are inexact. Google Play requires
the background-location declaration form and a prominent in-app disclosure
before the request: the "Turn on automatic clock-in" card is that disclosure.

iOS (`ios/EasyWorkApp/Info.plist`): `NSLocationWhenInUseUsageDescription`,
`NSLocationAlwaysAndWhenInUseUsageDescription`, `UIBackgroundModes` `location`
(expo-location requires it for geofencing) and `remote-notification`. The usage
strings are English only; translating them needs `InfoPlist.strings` for `ru`
and `ka` added to the Xcode project. App Store review will ask why "Always"
location is needed; the answer is automatic shift clock-in. The iOS project has
not been built here.

## Tests

`__tests__/geofence/` covers the plan, the agent (arrival, confirmation,
10-minute auto-send, departure, offline resend, refusals, sign-out), the native
service mapping (expo-location and expo-task-manager mocked at the module
boundary), and the screens (permission cards, two-step request, coordinates on
manual clock-in/out and briefing acknowledgment, confirming a recorded arrival).

Verify on a device: set a location's coordinates and a 100–150 m radius on the
web, publish a shift for today, allow location "all the time", then walk in and
out (or use the emulator's location controls).
