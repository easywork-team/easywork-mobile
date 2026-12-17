# EasyWork Mobile Agent Guide

This project-local guide follows the AGENTS.md convention and adapts the EAS-6 Landing harness to the React Native application under `mobile/app`.

## Scope

- Work inside `mobile/app` unless repository-level changes are explicitly required.
- Treat Landing, SaaS, and database source as read-only product context.
- Preserve employee, manager, owner, onboarding, invitation, localization, and authentication flows.
- Do not commit dependencies, build output, caches, screenshots, UI dumps, logcat, secrets, environment files, signing files, or private keystores.
- Avoid new dependencies unless existing React Native/Paper/navigation facilities cannot solve the requirement.

## Technical stack

- React Native CLI 0.85.3 with React 19.2.3 and TypeScript 5.8.x; Node.js 22.11+.
- Android compile/target SDK 36, minimum SDK 24, Build Tools 36, Kotlin 2.1.20, Hermes, Fabric/New Architecture, Gradle wrapper, package `com.easywork.mobile`.
- React Navigation 7: native stack and bottom tabs, with `easywork://` and `https://app.ezywork.ge` linking configuration.
- React Native Paper 5 and `StyleSheet`, with tokens in `src/theme` and reusable composition in `src/ui`/`src/components`.
- The EasyWork API (`/api/v1`, contract in `api/openapi.json`, implemented by the NestJS backend) backs authentication (email/password, Google and Apple ID tokens), invitations, onboarding and every employee, manager and owner screen, including pay, payroll and P&L. There are no fixture screens.
- AsyncStorage persists the language and the geofence plan with unsent geofence clock events (no credentials; cleared on sign-out); the refresh token and a pending invitation link live in Keychain/Keystore (`react-native-keychain`).
- Push: `@react-native-firebase/messaging` (FCM token, data messages) and `react-native-notify-kit` (display, actions, permission); geofencing: Expo modules `expo-location` + `expo-task-manager` (Expo SDK 56 for React Native 0.85). See `docs/push.md` and `docs/geofencing.md`.
- i18next/react-i18next with matching English, Georgian, and Russian JSON dictionaries.
- Jest 29, the React Native Jest preset, and react-test-renderer; ESLint 8 with the React Native config; `tsc --noEmit` for type checks.
- EAS profiles exist for remote preview/production delivery; local Android release compilation uses Gradle.

## Architecture

- `App.tsx`: top-level safe-area/Paper/navigation providers, i18n startup, status bar, and link prefixes.
- `src/screens`: user-facing auth, onboarding, invitation, employee, manager, owner, and shared flows.
- `src/navigation`: typed stack/tab route contracts and role-specific navigation composition.
- `src/components`: reusable domain, form, accessibility, status, language, and recovery components.
- `src/ui`: lower-level shared screen, header, list, form, feedback, card, button, and tab-bar composition.
- `src/theme`: React Native Paper theme plus color, spacing, radius, typography, sizing, opacity, and elevation tokens.
- `src/api`: typed HTTP client (`client.ts`: path validation, timeouts, error envelope with extra members such as closure `reasons`, Idempotency-Key, text responses for CSV) and one module per backend area (auth, users, schedule, briefings, notifications, invitations, payroll, staff), plus `tenantScope.ts` (`X-Organization-Id`, cancellation on organization switch) and `hooks.ts` (`useQuery`/`useAction`).
- `src/auth`: session manager (in-memory access token, Keychain refresh token, serialized rotation), secure stores, pending invitation, and the Google/Apple provider seam (`socialAuth.ts`) with its SDK-backed provider (`nativeSocialProvider.ts`, registered in `index.js`).
- `src/runtime`: wiring (`createRuntime`, `appRuntime`), `RuntimeContext`, `WorkspaceContext` (signed-in user + selected organization), the push seam (`push.ts`) with its Firebase/notify-kit glue (`nativePush.ts`), local notifications and notification taps.
- `src/geofence`: geofence time tracking: location seam, shift plan, the agent that records and sends geofence clock events, the native expo-location wiring and the home-screen hook.
- `src/utils`: validation, dates and money formatting, invitation links and notification routing.
- `src/i18n` and `src/locales`: initialization/persistence and locale resources.
- `android`: Gradle application, Kotlin Activity/Application, manifest, resources, and generated native build boundary.
- `ios`: native iOS project; build it only on a supported macOS toolchain.
- `__tests__`: unit and component/integration behavior tests.
- `.openskills`: canonical reusable skills; `scripts/validate-agent-harness.mjs` validates their structure.
- `docs`: mobile architecture/harness and Android verification guidance.

See `docs/api-integration.md` for configuration, session rules and the real-backend smoke test.

## Coding standards

- Use TypeScript function components with explicit props and typed route parameters. Do not introduce new `any` casts when a navigation or domain type can express the contract.
- Keep screens responsible for flow orchestration; keep reusable layout/controls in `src/ui` or `src/components` and pure domain logic in `src/utils`/`src/auth`.
- Preserve role-specific navigation and deep-link behavior. Update route types and linking/manifest declarations together.
- Keep local state local. Do not add global state management for a screen-only concern.
- Put future network calls behind typed service boundaries with cancellation/timeouts, status-aware errors, safe retry, loading, empty, and recovery states. Never silently swallow failures.
- Prevent duplicate async actions, use `finally` to restore state, and clean up timers/subscriptions or guard stale updates.
- Use Paper/theme tokens instead of repeated literal colors/spacing. Support compact (<380dp), standard, and larger Android widths without clipping.
- Use safe areas, scroll bounded screens when content may grow, `FlatList` for large collections, and keyboard-aware layouts/forms.
- Every control needs a suitable role, readable label, optional outcome hint, at least 44dp target, visible disabled/loading state, and non-color-only feedback. Decorative icons must be hidden from accessibility.
- Localize new user-facing copy in all three locale files and preserve key parity. Do not render raw translation keys.
- Confirm destructive actions, associate errors with fields, and provide actionable loading, empty, error, success, and retry feedback.
- Respect secure-data boundaries. Never log credentials/tokens or store real auth secrets in AsyncStorage. Do not add signing credentials.
- Test user-observable behavior and regression boundaries. Avoid brittle snapshot-only coverage and mock only external boundaries.
- Prefer existing dependencies and platform APIs; justify additions with bundle/native/build implications.

## Dynamic skills

Canonical skill definitions live under `.openskills/skills`. Install and sync from `mobile/app`:

```bat
npx openskills install ./.openskills/skills --universal --yes
npx openskills sync --yes
npx openskills sync --yes --output .agent/AGENTS.md
npm run harness:validate
```

Load only what the task needs; combine skills when their concerns overlap:

- `.openskills/skills/mobile-design-ux/SKILL.md` (`mobile-design-ux`): load for user-facing hierarchy, styling, responsive behavior, accessibility, interaction states, and screenshot review. Skip for Git-only or non-UI utilities.
- `.openskills/skills/react-native-mobile-engineering/SKILL.md` (`react-native-mobile-engineering`): load for source, state, navigation, async, localization, tests, or Android changes. Skip for Git-only work.
- `.openskills/skills/mobile-app-verification/SKILL.md` (`mobile-app-verification`): load before completing user-facing/runtime/native work and for ADB debugging. Skip for prose-only changes.
- `.openskills/skills/git-workflow/SKILL.md` (`git-workflow`): load before branch, staging, commit, or push operations. Skip when Git is not being mutated.

OpenSkills-generated `.agent` content is compatibility output for supported runtimes; automatic loading is not guaranteed. When unavailable, read this file and the relevant canonical skill files directly.

## AI-agent workflow

1. Verify repository root, current branch, clean worktree, recent history, remotes, and requested base ancestry.
2. Inspect the current architecture and tests before editing; load only relevant skills.
3. Record concrete findings and keep the implementation focused. Preserve existing flows and authentication boundaries.
4. Add or update meaningful behavior tests.
5. Run `npm run harness:validate`, `npm run lint`, and `npm run typecheck`.
6. Run relevant Jest tests, then `npm test -- --runInBand`.
7. Run `npm run android:release` (or document an exact signing/toolchain limitation).
8. For user-facing/runtime changes, use an authorized emulator or physical device. Build/install once, interact with relevant screens, inspect each important UI hierarchy, and check compact/standard/larger behavior where safe.
9. Clear and inspect logcat around tested flows for native/JS errors, warnings, navigation/layout issues, authentication failures, failed network calls, and sensitive output.
10. Restore any temporary device display overrides and remove screenshots, XML, logs, APK/AAB copies, and dumps.
11. Review `git status`, the full diff, staged exact paths, and the cached diff before commit/push.
12. Report every validation result and limitation honestly.

## Completion contract

Never claim completion without reporting:

- files changed;
- lint command/result;
- TypeScript command/result;
- relevant and full test commands/results;
- release/production-equivalent build command/result and signing limitation;
- device/emulator serial, model, Android version, package, and connectivity rules;
- screens, controls, flows, and sizes verified;
- runtime/logcat and failed-network-request results;
- temporary-artifact cleanup, Git status, commit/push results when requested;
- remaining limitations.

<skills_system priority="1">

## Available Skills

<!-- SKILLS_TABLE_START -->
<usage>
When users ask you to perform tasks, check if any of the available skills below can help complete the task more effectively. Skills provide specialized capabilities and domain knowledge.

How to use skills:
- Invoke: `npx openskills read <skill-name>` (run in your shell)
  - For multiple: `npx openskills read skill-one,skill-two`
- The skill content will load with detailed instructions on how to complete the task
- Base directory provided in output for resolving bundled resources (references/, scripts/, assets/)

Usage notes:
- Only use skills listed in <available_skills> below
- Do not invoke a skill that is already loaded in your context
- Each skill invocation is stateless
</usage>

<available_skills>

<skill>
<name>git-workflow</name>
<description>Manage EasyWork mobile Git work safely, including branch verification, dirty trees, base updates, scoped diffs, exact staging, commits, and pushes. Use before any branch, staging, commit, or push operation; skip when no Git mutation is requested.</description>
<location>project</location>
</skill>

<skill>
<name>mobile-app-verification</name>
<description>Verify EasyWork React Native Android changes through static checks, a release build, an authorized ADB device, interactive UI hierarchy inspection, screenshots, viewport checks, and logcat. Load before completing user-facing or Android runtime changes; skip for documentation-only changes.</description>
<location>project</location>
</skill>

<skill>
<name>mobile-design-ux</name>
<description>Review and improve EasyWork React Native mobile visual hierarchy, responsive layouts, accessibility, interaction states, forms, and device screenshots. Use for user-facing screen or reusable UI changes; skip for documentation-only or non-UI utility work.</description>
<location>project</location>
</skill>

<skill>
<name>react-native-mobile-engineering</name>
<description>Engineer EasyWork React Native 0.85 mobile features using the existing React Navigation, Paper, TypeScript, i18next, prototype state, AsyncStorage, Jest, Hermes, and Android architecture. Load for source, test, navigation, state, async, or native changes; skip for Git-only work.</description>
<location>project</location>
</skill>

</available_skills>
<!-- SKILLS_TABLE_END -->

</skills_system>
