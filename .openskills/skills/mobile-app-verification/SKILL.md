---
name: mobile-app-verification
description: Verify EasyWork React Native Android changes through static checks, a release build, an authorized ADB device, interactive UI hierarchy inspection, screenshots, viewport checks, and logcat. Load before completing user-facing or Android runtime changes; skip for documentation-only changes.
---

# EasyWork Mobile App Verification

## When to load

Load for final verification of screens, navigation, native configuration, deep links, or Android runtime behavior. Combine with the design skill for visual work and engineering skill for fixes. It is unnecessary for prose-only changes with no executable impact.

## Prerequisites

1. From `mobile/app`, run `npm ci` when dependencies are not known current.
2. Confirm required APIs from source configuration; do not invent a port or replace integration with mock data. This prototype currently uses local mock data and has no runtime API service.
3. Confirm Metro status before starting another instance.
4. Discover devices with `C:\Users\user\AppData\Local\Android\Sdk\platform-tools\adb.exe devices -l`.
5. Require state `device`. Stop and report no device, `unauthorized`, or `offline`. With multiple devices, select a serial and use `-s <serial>` everywhere.
6. For a physical device, reverse Metro with `adb -s <serial> reverse tcp:8081 tcp:8081`. Add API reverse rules only for ports proven by configuration.

## Static and build checks

Run once after implementation, fixing diagnosed failures before one affected rerun:

```bat
npm run harness:validate
npm run lint
npm run typecheck
npm test -- --runInBand
npm run android:release
```

`android:release` is the strongest local production-equivalent Gradle build. The current release build uses the development debug signing config; report that it is not a production-signed artifact.

## Install and launch

Use one controlled development cycle:

```bat
cmd /c "cd /d D:\easywork\easywork\mobile\app && npm.cmd run android"
```

Verify Gradle success, install, Metro connection, package `com.easywork.mobile`, a running process, and no red error overlay or immediate crash. A corrective rebuild is allowed only after a diagnosed fix.

## Interactive ADB workflow

- Clear logs immediately before the tested flow: `adb -s <serial> logcat -c`.
- Launch with `adb shell monkey -p com.easywork.mobile 1` or a proven `am start` command.
- Before each coordinate action, dump the current hierarchy: `adb -s <serial> shell uiautomator dump /sdcard/window.xml`, then pull it to a temporary path and inspect labels/text/bounds.
- Use `input tap`, `input text`, `keyevent 66`, and `keyevent 4` only against the current hierarchy. Never reuse stale coordinates after navigation or a size change.
- Use `exec-out screencap -p` for temporary visual evidence. Do not commit captures or XML.
- Test relevant loading, error, empty, success, primary actions, back behavior, keyboard dismissal, disabled/duplicate-submit behavior, and accessibility labels.
- Deep-link invitations with `adb shell am start -W -a android.intent.action.VIEW -d "easywork://invite/invite-cafe-tbilisi-nino" com.easywork.mobile` when relevant.

## Device sizes

Record `adb shell wm size` and `wm density` before overrides. When safe, test a compact and standard/larger logical size using explicit `wm size`/`wm density`, then restore both with `wm size reset` and `wm density reset`. Confirm restored values. If overrides are unsafe, use responsive tests plus the connected device and report the limitation.

## Runtime evidence and report

After interactions inspect filtered and full `adb logcat -d` for fatal/native crashes, JavaScript exceptions, React warnings, unhandled promises, navigation/layout errors, failed requests, auth failures, and sensitive values. Report serial, model, physical/emulator, Android version, build, package, connectivity rules, screen sizes, screens/flows, logs, failures, network result, and limitations. Delete temporary screenshots, XML, logs, APK/AAB copies, and device dumps.
