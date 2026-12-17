# Android Device Verification

Run these commands from Windows CMD unless noted. Package ID: `com.easywork.mobile`; Metro port: `8081`.

## Discover and prepare

```bat
C:\Users\user\AppData\Local\Android\Sdk\platform-tools\adb.exe devices -l
```

Require one authorized entry in state `device`. If several exist, choose a serial and add `-s SERIAL` to every command. Record model and Android version:

```bat
adb -s SERIAL shell getprop ro.product.model
adb -s SERIAL shell getprop ro.build.version.release
adb -s SERIAL shell wm size
adb -s SERIAL shell wm density
adb -s SERIAL reverse tcp:8081 tcp:8081
```

Current prototype screens need no API reverse rule. Add one only after finding a configured port in source.

## Build, install, and interact

After static validation and `npm run android:release`, perform one controlled development cycle:

```bat
cmd /c "cd /d D:\easywork\easywork\mobile\app && npm.cmd run android"
adb -s SERIAL shell pidof com.easywork.mobile
adb -s SERIAL logcat -c
```

Before each important tap, dump and inspect the current hierarchy:

```bat
adb -s SERIAL shell uiautomator dump /sdcard/window.xml
adb -s SERIAL pull /sdcard/window.xml %TEMP%\easywork-window.xml
adb -s SERIAL exec-out screencap -p > %TEMP%\easywork-screen.png
adb -s SERIAL shell input tap X Y
adb -s SERIAL shell input text "value"
adb -s SERIAL shell input keyevent 66
adb -s SERIAL shell input keyevent 4
```

Do not reuse coordinates after navigation or resizing. Verify the expected heading/accessibility text after each transition. Exercise the identity chooser and at least the affected role flow, primary controls, back behavior, loading/disabled behavior, keyboard interaction, and relevant empty/error/success states. Use deterministic accounts from README.

Invitation deep-link check:

```bat
adb -s SERIAL shell am start -W -a android.intent.action.VIEW -d "easywork://invite/invite-cafe-tbilisi-nino" com.easywork.mobile
```

## Responsive sizes

Record original `wm size` and `wm density`. When safe, use explicit temporary overrides for compact and standard/larger widths, relaunch or rotate only when required, inspect hierarchy/screenshots, then always restore:

```bat
adb -s SERIAL shell wm size reset
adb -s SERIAL shell wm density reset
adb -s SERIAL shell wm size
adb -s SERIAL shell wm density
```

If the physical device cannot safely emulate another size, report that limitation and use the connected size plus automated responsive layout tests.

## Logs and cleanup

```bat
adb -s SERIAL logcat -d
adb -s SERIAL shell rm /sdcard/window.xml
```

Inspect for `FATAL EXCEPTION`, native crashes, ReactNativeJS errors/warnings, unhandled promises, red overlays, navigation/layout failures, HTTP failures, authentication failures, and sensitive values. Do not commit full logs. Delete `%TEMP%\easywork-*`, screenshots, XML, and copied APK/AAB files. Report serial/model/version, build, sizes, connectivity, screens/flows/actions, log and network results, failures, and limitations.
