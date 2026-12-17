# EasyWork Mobile Agent Harness

The mobile harness follows the local structure introduced by Landing EAS-6 commit `884e21d` (`Add EasyWork landing agent harness`): a project `AGENTS.md`, canonical `.openskills/skills/*/SKILL.md` sources, OpenSkills universal installation/sync, dedicated verification documentation, and an automated harness check. Mobile guidance replaces Landing-specific Next.js, CSS, Playwright, and PR behavior with the actual React Native CLI, Jest, Gradle, ADB, and logcat workflow.

## Setup

Requirements: Node.js 22.11+, npm, JDK compatible with React Native 0.85, Android SDK 36/Build Tools 36, platform-tools/ADB, and an authorized Android device or emulator.

```bat
cd /d D:\easywork\easywork\mobile\app
npm ci
```

No backend is required for current deterministic prototype flows. Authentication and business data are local mocks; language selection is persisted in AsyncStorage.

## Skills and compatibility

Canonical identifiers are `mobile-design-ux`, `git-workflow`, `mobile-app-verification`, and `react-native-mobile-engineering`. Their sources live in `.openskills/skills`. Use the design and engineering pair for UI implementation, add verification before runtime completion, and use Git only for repository operations. Trivial documentation changes do not need all skills.

Install/sync with OpenSkills 1.5.0-compatible commands:

```bat
npx openskills install ./.openskills/skills --universal --yes
npx openskills sync --yes
npx openskills sync --yes --output .agent/AGENTS.md
npm run harness:validate
```

OpenSkills resolves through `npx`; a clean clone needs network access on first use. `.agent/skills` and `.agent/AGENTS.md` are project-local compatibility output. Agents without compatible automatic loading should read `AGENTS.md` and the relevant source skills directly.

## Development and validation

```bat
npm start
npm run android
npm run harness:validate
npm run lint
npm run typecheck
npm test -- --runInBand
npm run android:release
```

The local release task creates a release variant with the repository's development signing configuration. It proves release compilation but is not a production-signed store artifact. Remote EAS production builds use `eas.json` and require authorized Expo credentials.

Use `docs/android-verification.md` for device discovery, connectivity, one controlled install/launch, interactive UI inspection, screen-size checks, screenshots, logcat, cleanup, and reporting.

## Troubleshooting

- `unauthorized` device: unlock it and accept the USB debugging prompt, then rerun `adb devices -l`.
- Metro cannot connect on a physical device: confirm one Metro process and run `adb -s <serial> reverse tcp:8081 tcp:8081`.
- Gradle SDK failure: confirm SDK 36/Build Tools 36 and `android/local.properties` locally; never commit that file.
- OpenSkills cannot resolve: confirm Node/npm and network/cache permissions; source skills remain directly readable.
- Test translation mismatch: add the same key to `en.json`, `ka.json`, and `ru.json`.
- Release signing: do not create or alter production credentials merely to make a local build pass.

Final agent reports must include changed files, all static/test/build results, device identity and size, screens/flows, UI hierarchy/logcat/network results, limitations, and Git outcome when applicable.
