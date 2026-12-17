# Mobile Release CI/CD

This project publishes the React Native app with Expo EAS from a manually triggered GitHub Actions workflow.

## Release Targets

- iOS bundle identifier: `com.easywork.mobile`
- App Store Connect app ID: `6790132527`
- Android application ID: `com.easywork.mobile`
- iOS release target: TestFlight through App Store Connect
- Android release target: Google Play internal testing
- Optional tester distribution: Firebase App Distribution for pre-store Android/iOS builds

## One-Time Account Setup

1. Create an Expo account and install the EAS CLI locally when you need interactive setup:

   ```sh
   cd mobile/app
   npx eas-cli@latest login
   ```

2. Link this project to Expo:

   ```sh
   cd mobile/app
   npx eas-cli@latest init
   ```

   Commit the `extra.eas.projectId` value that EAS adds to `app.json`.

3. Create an Expo access token and save it in the GitHub repository as a secret named `EXPO_TOKEN`.

   If you have the token in your clipboard or shell, set it with GitHub CLI:

   ```sh
   gh secret set EXPO_TOKEN --repo gerrardenok/easywork
   ```

   Verify it is configured:

   ```sh
   gh secret list --repo gerrardenok/easywork
   ```

4. In Apple Developer and App Store Connect:

   - Register the bundle ID `com.easywork.mobile`.
   - Create the App Store Connect app record for EasyWork.
   - Configure EAS iOS credentials with `npx eas-cli@latest credentials -p ios`.
   - Add or create an App Store Connect API key for EAS Submit.

5. In Google Play Console:

   - Create the app with package name `com.easywork.mobile`.
   - Configure the internal testing track and tester list.
   - Create a Google Play service account with release permissions.
   - Upload that service account JSON key to the Android service credentials for this app in the EAS dashboard.

6. Sync the initial store build numbers to EAS remote versioning:

   ```sh
   cd mobile/app
   npx eas-cli@latest build:version:set
   ```

   Set Android and iOS to the current build number `1` unless a store already has a higher build number.

## First Build

Run one interactive build locally after credentials are configured. This confirms EAS signing, store credentials, and native build compatibility before relying on CI:

```sh
cd mobile/app
npx eas-cli@latest build --platform all --profile production
```

After both platforms build successfully, trigger store submission from GitHub Actions.

## Manual Release

The workflow file must be present on the repository default branch before GitHub shows it as a normal manual button in the Actions tab. This repository's default branch is `dev`, so merge the `cicd` branch into `dev` before relying on the UI button.

1. Open GitHub Actions.
2. Select `Mobile Release`.
3. Click `Run workflow`.
4. Choose:
   - `platform`: `all`, `ios`, or `android`
   - `profile`: `production` for TestFlight / Google Play internal testing
   - `submit`: `true` to submit production builds after EAS finishes building

The workflow validates the app with `npm test` and `npm run lint`, then triggers EAS cloud builds with `--no-wait` so GitHub Actions does not burn private-repo minutes while Expo builds the binaries.

You can also trigger the workflow with GitHub CLI after the workflow exists on GitHub:

```sh
gh workflow run "Mobile Release" \
  --repo gerrardenok/easywork \
  --ref dev \
  -f platform=ios \
  -f profile=production \
  -f submit=true
```

The iOS App Store Connect app is available at:

```text
https://appstoreconnect.apple.com/apps/6790132527/testflight/ios
```

If App Store Connect shows `Missing Compliance` for an iOS build, open the build and answer the export compliance questions before adding it to an external testing group. The app declares `ITSAppUsesNonExemptEncryption` as `false` in `Info.plist` so future builds should not repeatedly ask this for normal exempt encryption use.

## Versioning

`eas.json` uses EAS remote versioning with `production.autoIncrement`. EAS increments Android `versionCode` and iOS `buildNumber` for each production build. Update the user-facing app version manually in `app.json`, Android `versionName`, and iOS `MARKETING_VERSION` when starting a new public version line.

## Firebase App Distribution

Firebase App Distribution is optional and useful before store review. Add it after the store pipeline is working by creating a Firebase project, adding Android/iOS apps with the same identifiers, and adding a separate GitHub Actions job or EAS submit step for preview artifacts.
